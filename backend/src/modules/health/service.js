'use strict';
/* Platform health (owner 6.84): one honest picture of what the Hub depends on.
 *  - publicHandler: GET /api/health for Coolify and the external monitor. It pings
 *    the database with a short timeout and answers only ok, version, uptime and
 *    the database state. No environment name, no configuration, no secrets.
 *  - snapshot: the «حالة المنصة» page data (database, migrations, R2, Buffer
 *    channels, blog connection, last content run per stream, last errors).
 *  - bootCheck: non-blocking self-check log lines at start-up, then failure
 *    notices through the existing notification rules, deduplicated per failure
 *    per Riyadh day by the outbox idempotency key. A dead database cannot store
 *    a notice, so that case is left to the external monitor (HEALTH_MONITORING.md). */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pool, query } = require('../../db/pool');
const { requirePerm } = require('../../core/actor');
const { emit } = require('../../core/events');
const AS = require('../notifications/alert-settings');

const VERSION = require('../../../package.json').version;
const MIGRATIONS_DIR = path.join(__dirname, '..', '..', 'db', 'migrations');
const STREAM_AR = { blog: 'كتابة المقالات', blog_social: 'نشر المقالات في السوشال', social: 'محتوى السوشال ميديا' };

/** Ping the database, giving up after timeoutMs so a hung database answers 503 fast. */
async function pingDb(timeoutMs = 2000, p = pool) {
  const started = Date.now();
  let client = null; let timer = null; let timedOut = false;
  const connecting = p.connect();
  try {
    client = await Promise.race([
      connecting,
      new Promise((_, reject) => { timer = setTimeout(() => { timedOut = true; reject(new Error('database ping timed out')); }, timeoutMs); }),
    ]);
    await client.query({ text: 'SELECT 1', query_timeout: timeoutMs });
    client.release();
    return { ok: true, latency_ms: Date.now() - started };
  } catch (e) {
    if (client) client.release(e);
    else if (timedOut) connecting.then(c => c.release()).catch(() => {}); // a late client must not leak
    return { ok: false, latency_ms: Date.now() - started, error: e.message };
  } finally { if (timer) clearTimeout(timer); }
}

/** GET /api/health. Mounted early in app.js, before rate limiting and module mounts. */
async function publicHandler(_req, res) {
  const db = await pingDb();
  res.set('Cache-Control', 'no-store');
  res.status(db.ok ? 200 : 503).json({
    ok: db.ok, service: 'nx-business-hub', version: VERSION,
    uptime_seconds: Math.floor(process.uptime()), db: db.ok ? 'ok' : 'down',
    pool: { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount },
    time: new Date().toISOString(),
  });
}

async function migrationsState() {
  const files = fs.readdirSync(MIGRATIONS_DIR).filter(f => /^\d{3}_[a-z0-9_]+\.sql$/.test(f)).sort()
    .map(f => f.replace(/\.sql$/, ''));
  let applied = [];
  try { applied = (await query('SELECT version FROM schema_migrations ORDER BY version')).rows.map(r => r.version); }
  catch (_) { /* table missing before the first migrate run: everything is pending */ }
  const done = new Set(applied);
  return { total: files.length, applied: files.filter(f => done.has(f)).length,
    pending: files.filter(f => !done.has(f)), latest: applied.length ? applied[applied.length - 1] : null };
}

const runView = (r) => (r ? { id: Number(r.id), stream: r.stream, status: r.status, origin: r.origin,
  created_at: r.created_at, finished_at: r.finished_at, claimed_by: r.claimed_by,
  error: r.error || r.fire_error || null } : null);

/** Everything the health page shows. Each section degrades on its own. */
async function snapshot() {
  const C = require('../content/connections');
  const S = require('../content/service');
  const db = await pingDb();
  const out = { version: VERSION, uptime_seconds: Math.floor(process.uptime()), checked_at: new Date().toISOString(),
    db: { state: db.ok ? 'ok' : 'bad', latency_ms: db.latency_ms },
    migrations: null, storage: null, buffer: null, blog: null, streams: [], errors: [], sync: null, backup: null, checks: [] };
  const check = (key, label, state, detail) => out.checks.push({ key, label, state, detail });

  check('db', 'قاعدة البيانات', out.db.state, db.ok ? `تستجيب خلال ${db.latency_ms} مللي ثانية.` : 'لا تستجيب. تحقق من خدمة قاعدة البيانات في Coolify.');
  if (!db.ok) { out.overall = 'bad'; return out; }

  out.migrations = await migrationsState();
  check('migrations', 'تحديثات قاعدة البيانات', out.migrations.pending.length ? 'bad' : 'ok',
    out.migrations.pending.length ? `تحديثات لم تُطبق بعد: ${out.migrations.pending.join('، ')}. أعد نشر خدمة اللوحة.`
      : `كل التحديثات مطبقة (${out.migrations.applied} من ${out.migrations.total}).`);

  const conf = await C.raw();
  const streams = [];
  for (const key of S.STREAMS) {
    const s = await S.stream(key);
    const last = (await query('SELECT * FROM content_runs WHERE stream=$1 ORDER BY id DESC LIMIT 1', [key])).rows[0];
    const lastOk = (await query("SELECT * FROM content_runs WHERE stream=$1 AND status='done' ORDER BY id DESC LIMIT 1", [key])).rows[0];
    streams.push({ key, label: STREAM_AR[key], enabled: s.enabled, last_run: runView(last), last_done: runView(lastOk) });
  }
  out.streams = streams;
  const anyEnabled = streams.some(s => s.enabled);
  const needsBlog = streams.some(s => s.enabled && s.key !== 'social');
  const needsBuffer = streams.some(s => s.enabled && s.key !== 'blog');

  const storage = require('../media/storage');
  const eff = await storage.effective();
  const r2Ready = await storage.isReady();
  out.storage = { state: r2Ready ? 'ok' : anyEnabled ? 'bad' : 'todo', configured: r2Ready, source: eff.source, bucket: eff.bucket, folder: eff.prefix };
  check('storage', 'تخزين الملفات R2', out.storage.state,
    r2Ready ? 'مفاتيح التخزين مضبوطة.' : 'مفاتيح التخزين غير مضبوطة. أضفها من الإعدادات ثم التخزين والوسائط.');

  const channels = (conf.buffer.channels || []).filter(c => c.enabled)
    .map(c => ({ service: c.service, name: c.name, disconnected: !!c.disconnected }));
  const disconnected = channels.filter(c => c.disconnected);
  out.buffer = { state: !conf.buffer.api_key || !channels.length ? (needsBuffer ? 'bad' : 'todo') : disconnected.length ? 'bad' : 'ok',
    configured: !!conf.buffer.api_key, channels, checked_at: conf.buffer.checked_at || null };
  check('buffer', 'Buffer وقنوات السوشال', out.buffer.state,
    !conf.buffer.api_key ? 'مفتاح Buffer غير مضبوط.'
      : !channels.length ? 'لا توجد قناة مفعلة في Buffer.'
        : disconnected.length ? `قنوات مفصولة في Buffer: ${disconnected.map(c => c.name || c.service).join('، ')}. أعد ربطها في Buffer ثم اختبر الاتصال.`
          : `${channels.length} قناة مفعلة ومتصلة.`);

  const blogKeys = (await query(`SELECT count(*)::int AS n FROM blog_keys WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())`)).rows[0].n;
  out.blog = { state: conf.blog.token ? 'ok' : needsBlog ? 'bad' : 'todo', configured: !!conf.blog.token, assistant_keys: blogKeys };
  check('blog', 'ربط المدونة', out.blog.state,
    conf.blog.token ? `المفتاح الأساسي مضبوط، ومفاتيح مساعدين فعالة: ${blogKeys}.` : 'مفتاح المدونة الأساسي غير مضبوط.');

  const backup = await require('../backup/service').healthSummary();
  out.backup = backup;
  check('backup', 'النسخ الاحتياطي', backup.state, backup.detail);

  const E = require('../content/engine').state;
  out.sync = { at: E.syncedAt, error: E.syncError };
  check('sync', 'المزامنة مع المدونة وBuffer', E.syncError ? 'bad' : 'ok',
    E.syncError ? `آخر مزامنة فشلت: ${E.syncError}` : E.syncedAt ? 'آخر مزامنة ناجحة.' : 'لم تتم مزامنة بعد منذ تشغيل الخدمة.');

  for (const s of streams) {
    if (!s.enabled) continue;
    const failed = s.last_run && ['failed', 'missed'].includes(s.last_run.status);
    check(`stream:${s.key}`, s.label, failed ? 'warn' : 'ok',
      !s.last_run ? 'يعمل، ولم تبدأ أول تشغيلة بعد.'
        : failed ? 'آخر تشغيلة لم تكتمل. التفاصيل في سجل القسم، وقد وصلك إشعار بها.'
          : 'آخر تشغيلة سليمة أو جارية.');
  }

  const runErrors = (await query(`SELECT * FROM content_runs WHERE status IN ('failed','missed') ORDER BY id DESC LIMIT 5`)).rows
    .map(r => ({ kind: 'run', stream: r.stream, label: STREAM_AR[r.stream] || r.stream, status: r.status,
      at: r.finished_at || r.created_at, error: r.error || r.fire_error || 'لم تكتمل التشغيلة في وقتها.' }));
  const itemErrors = (await query(`SELECT * FROM content_items WHERE status='failed' ORDER BY updated_at DESC LIMIT 5`)).rows
    .map(r => ({ kind: 'item', stream: r.stream, label: STREAM_AR[r.stream] || r.stream, status: r.status,
      at: r.updated_at, title: r.title || null, channel: r.channel, error: r.error || 'فشل النشر.' }));
  out.errors = [...runErrors, ...itemErrors].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 8);

  out.alerts = { settings: await AS.getAlertSettings(),
    last_email_at: (await query(`SELECT max(d.sent_at) AS at FROM notification_deliveries d
      JOIN domain_events e ON e.id=d.event_id
      WHERE e.type='health.problem' AND d.channel='email' AND d.status='sent'`)).rows[0].at };
  out.overall = out.checks.some(c => c.state === 'bad') ? 'bad' : out.checks.some(c => ['warn', 'todo'].includes(c.state)) ? 'warn' : 'ok';
  return out;
}

async function get(actor) {
  requirePerm(actor, 'content.manage');
  return snapshot();
}

/** Default notice rules, seeded idempotently so no migration is needed. An owner
 * who switches a rule off in الإعدادات keeps it off: ON CONFLICT does nothing. */
async function ensureRules() {
  await query(`INSERT INTO notification_rules(event_type, channel, roles) VALUES
    ('health.problem', 'in_app', ARRAY['super_admin', 'marketing_manager']),
    ('health.problem', 'email', ARRAY['super_admin'])
    ON CONFLICT (event_type, channel) DO NOTHING`);
}

/** Emit one notice per failing check, at most once per distinct failure per
 * cooldown window (owner 6.175; default 24h = the previous once-a-day).
 * With the digest on, only the first newly-emitted notice carries the email
 * and it lists every currently failing check; the rest are in-app only.
 * Stream run failures are excluded: content.problem already reported them. */
async function checkAndNotify(snap, now = Date.now()) {
  const s = snap || await snapshot();
  const failing = s.checks.filter(c => c.state === 'bad' && c.key !== 'db');
  if (!failing.length) return { snapshot: s, notified: [] };
  await ensureRules();
  const settings = await AS.getAlertSettings();
  const bucket = AS.cooldownBucket(now, settings);
  const items = failing.map(c => ({ ...c,
    fingerprint: crypto.createHash('sha256').update(`${c.key}:${c.detail}`).digest('hex').slice(0, 12) }));
  for (const c of items) c.idempotencyKey = `health.problem:${c.key}:${c.fingerprint}:${bucket}`;
  const existing = new Set((await query(
    'SELECT idempotency_key FROM domain_events WHERE idempotency_key = ANY($1)',
    [items.map(c => c.idempotencyKey)])).rows.map(r => r.idempotency_key));
  const fresh = items.filter(c => !existing.has(c.idempotencyKey));
  const notified = [];
  for (const [i, c] of fresh.entries()) {
    const carriesEmail = settings.health_email_enabled && (!settings.health_digest || i === 0);
    const id = await emit({ query }, 'health.problem', {
      aggregateType: 'health', aggregateId: c.key,
      payload: { key: c.key, label: c.label, detail: c.detail, fingerprint: c.fingerprint,
        email_suppressed: !carriesEmail,
        ...(carriesEmail && settings.health_digest && failing.length > 1
          ? { checks: failing.map(x => ({ key: x.key, label: x.label, detail: x.detail })) } : {}) },
      idempotencyKey: c.idempotencyKey,
    });
    if (id) notified.push(c.key);
  }
  return { snapshot: s, notified };
}

/** Boot self-check: log lines only, never blocks or fails the boot, no secret values. */
async function bootCheck(log = console.log) {
  try {
    const { snapshot: s, notified } = await checkAndNotify();
    log(`[health] version ${s.version}, uptime ${s.uptime_seconds}s, overall ${s.overall}`);
    log(`[health] database ${s.db.state}${s.db.state === 'ok' ? ` (${s.db.latency_ms}ms)` : ''}` +
      (s.migrations ? `, migrations ${s.migrations.applied}/${s.migrations.total} applied${s.migrations.pending.length ? `, pending: ${s.migrations.pending.join(', ')}` : ''}` : ''));
    if (s.storage) log(`[health] R2 storage ${s.storage.configured ? 'configured' : 'not configured'}`);
    if (s.buffer) log(`[health] Buffer ${s.buffer.configured ? 'configured' : 'not configured'}, ${s.buffer.channels.length} enabled channel(s), ${s.buffer.channels.filter(c => c.disconnected).length} disconnected`);
    if (s.blog) log(`[health] blog connection ${s.blog.configured ? 'configured' : 'not configured'}, ${s.blog.assistant_keys} assistant key(s) active`);
    if (notified.length) log(`[health] failure notices sent for: ${notified.join(', ')}`);
    return s;
  } catch (e) {
    console.error('[health] self-check failed:', e.message);
    return null;
  }
}

module.exports = { pingDb, publicHandler, snapshot, get, checkAndNotify, bootCheck, ensureRules, VERSION };
