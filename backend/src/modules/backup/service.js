'use strict';
/* Daily database backup (owner 6.85), run from inside the Hub container.
 * pg_dump (PostgreSQL 16 client in backend/Dockerfile) writes a custom-format
 * compressed dump to a temp file; it is uploaded over the S3 API to a PRIVATE
 * R2 bucket (separate bucket/prefix setting, never a public URL) and verified
 * by size. Retention keeps the last N successful backups (default 14) and
 * deletes older objects. Every attempt is a db_backups row. Guarded: missing
 * pg_dump, missing bucket or missing R2 credentials record a failed row, log
 * a [backup] line and send a deduplicated backup.problem notice. Success is
 * only recorded after the upload is verified. Restore: docs/admin/BACKUP_RESTORE.md.
 * Credentials reuse the media storage settings/env, overridable per backup by
 * BACKUP_R2_ACCOUNT_ID / BACKUP_R2_ACCESS_KEY_ID / BACKUP_R2_SECRET_ACCESS_KEY. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { AwsClient } = require('aws4fetch');
const { pool, query, tx } = require('../../db/pool');
const config = require('../../config');
const { requirePerm, systemActor } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { getSetting, putSetting } = require('../../core/settings');
const { emit } = require('../../core/events');
const { HttpError } = require('../../lib/http');

const fail = (m, s = 400) => { throw new HttpError(s, m, s === 400 ? 'bad_request' : 'unavailable'); };
const DEFAULTS = { enabled: true, retention: 14, bucket: '', prefix: 'db-backups' };
const RUN_AT = { hour: 3, minute: 30 };   // Asia/Riyadh, once a day, with catch-up
const LOCK_KEY = 728_501;                  // advisory lock: one backup at a time

async function settings(db = { query }) {
  const s = { ...DEFAULTS, ...((await getSetting(db, 'backup')) || {}) };
  return {
    enabled: s.enabled !== false,
    retention: Math.min(90, Math.max(1, Number(s.retention) || DEFAULTS.retention)),
    bucket: String(s.bucket || process.env.BACKUP_R2_BUCKET || '').trim(),
    prefix: String(s.prefix || process.env.BACKUP_R2_PREFIX || DEFAULTS.prefix).trim().replace(/^\/|\/$/g, ''),
  };
}

/** Effective R2 target for backups. Bucket must be named explicitly (setting or
 * BACKUP_R2_BUCKET) so a dump can never land in the public media bucket by
 * accident; only the credentials fall back to the media storage ones. */
async function target() {
  const s = await settings();
  const media = await require('../media/storage').effective();
  const c = {
    accountId: process.env.BACKUP_R2_ACCOUNT_ID || media.accountId || '',
    accessKeyId: process.env.BACKUP_R2_ACCESS_KEY_ID || media.accessKeyId || '',
    secretAccessKey: process.env.BACKUP_R2_SECRET_ACCESS_KEY || media.secretAccessKey || '',
    endpoint: (process.env.BACKUP_R2_ENDPOINT || media.endpoint || '').replace(/\/$/, ''),
    bucket: s.bucket, prefix: s.prefix, mediaBucket: media.bucket,
  };
  c.ready = !!(c.bucket && c.accessKeyId && c.secretAccessKey && (c.accountId || c.endpoint));
  c.missing = !c.bucket ? 'backup bucket is not set (admin card «النسخ الاحتياطي» or BACKUP_R2_BUCKET)'
    : !(c.accessKeyId && c.secretAccessKey && (c.accountId || c.endpoint)) ? 'R2 credentials are not configured (media storage settings or BACKUP_R2_* variables)'
    : null;
  return c;
}

let dumpCheck = { at: 0, ok: false, version: null };
function pgDumpAvailable() {
  if (Date.now() - dumpCheck.at < 60e3) return dumpCheck;
  const r = spawnSync(process.env.PG_DUMP_PATH || 'pg_dump', ['--version'], { encoding: 'utf8', timeout: 5000 });
  dumpCheck = { at: Date.now(), ok: r.status === 0, version: r.status === 0 ? String(r.stdout).trim() : null };
  return dumpCheck;
}

/** Connection for pg_dump through PG* environment, never argv (no password in ps). */
function pgEnv() {
  const u = new URL(config.databaseUrl);
  const env = { ...process.env, PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, '')) || 'postgres' };
  const socketDir = u.searchParams.get('host');
  if (socketDir && socketDir.startsWith('/')) env.PGHOST = socketDir;
  else if (u.hostname) env.PGHOST = u.hostname;
  if (u.port) env.PGPORT = u.port;
  if (u.username) env.PGUSER = decodeURIComponent(u.username);
  if (u.password) env.PGPASSWORD = decodeURIComponent(u.password);
  const ssl = u.searchParams.get('sslmode');
  if (ssl) env.PGSSLMODE = ssl;
  return env;
}

function runPgDump(file) {
  return new Promise((resolve, reject) => {
    const bin = process.env.PG_DUMP_PATH || 'pg_dump';
    const child = spawn(bin, ['-Fc', '--no-owner', '--no-acl', '-f', file], { env: pgEnv() });
    let err = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), 30 * 60e3);
    child.stderr.on('data', d => { err = (err + d).slice(-2000); });
    child.on('error', e => { clearTimeout(timer); reject(new Error(e.code === 'ENOENT' ? `pg_dump is not installed in the Hub image (${bin} not found)` : `pg_dump failed to start: ${e.message}`)); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`pg_dump exited with code ${code}: ${err.trim().split('\n').pop() || 'no output'}`));
    });
  });
}

const s3 = (c) => new AwsClient({ accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, service: 's3', region: 'auto' });
const objectUrl = (c, key) => `${c.endpoint || `https://${c.accountId}.r2.cloudflarestorage.com`}/${c.bucket}/${key}`;
async function putObject(c, key, buf) {
  const r = await s3(c).fetch(objectUrl(c, key), { method: 'PUT', body: buf,
    headers: { 'content-type': 'application/octet-stream', 'cache-control': 'private, no-store' } });
  if (!r.ok) fail(`R2 rejected the backup upload (HTTP ${r.status}) ${(await r.text().catch(() => '')).slice(0, 160)}`, 502);
}
async function headObject(c, key) {
  const r = await s3(c).fetch(objectUrl(c, key), { method: 'HEAD' });
  if (!r.ok) fail(`backup upload could not be verified on R2 (HTTP ${r.status})`, 502);
  return Number(r.headers.get('content-length') || 0);
}
async function deleteObject(c, key) {
  const r = await s3(c).fetch(objectUrl(c, key), { method: 'DELETE' });
  if (!r.ok && r.status !== 404) fail(`R2 rejected deleting an old backup (HTTP ${r.status})`, 502);
}

const riyadhDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(d);
const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');

async function notifyProblem(detail) {
  try {
    await query(`INSERT INTO notification_rules(event_type, channel, roles) VALUES
      ('backup.problem', 'in_app', ARRAY['super_admin']), ('backup.problem', 'email', ARRAY['super_admin'])
      ON CONFLICT (event_type, channel) DO NOTHING`);
    const fingerprint = crypto.createHash('sha256').update(detail).digest('hex').slice(0, 12);
    await emit({ query }, 'backup.problem', {
      aggregateType: 'backup', aggregateId: 'db',
      payload: { detail },
      idempotencyKey: `backup.problem:${fingerprint}:${riyadhDay()}`,
    });
  } catch (e) { console.error('[backup] could not send failure notice:', e.message); }
}

async function prune(c, retention, deps) {
  const { rows } = await query(
    `SELECT id, object_key FROM db_backups WHERE status='success' ORDER BY started_at DESC, id DESC OFFSET $1`, [retention]);
  for (const r of rows) {
    try {
      if (r.object_key) await deps.del(c, r.object_key);
      await query(`UPDATE db_backups SET status='pruned' WHERE id=$1`, [r.id]);
    } catch (e) { console.error(`[backup] could not prune backup ${r.id}:`, e.message); }
  }
  return rows.length;
}

/** One backup attempt. deps are injectable for tests (dump, put, head, del).
 * Returns the finished row view; failures are recorded, not thrown, except a
 * concurrent run which answers 409 to a manual caller. */
async function runBackup(actor, trigger = 'scheduled', deps = {}) {
  const d = { dump: runPgDump, put: putObject, head: headObject, del: deleteObject, ...deps };
  const client = await pool.connect();
  let id = null;
  try {
    const lock = (await client.query('SELECT pg_try_advisory_lock($1) AS ok', [LOCK_KEY])).rows[0].ok;
    if (!lock) fail('a backup is already running', 409);
    const s = await settings();
    const c = await target();
    await tx(async (db) => {
      const ins = await db.query(
        `INSERT INTO db_backups(status, trigger, bucket, created_by) VALUES ('running', $1, $2, $3) RETURNING id`,
        [trigger, c.bucket || null, actor && actor.label ? actor.label : null]);
      id = Number(ins.rows[0].id);
      if (trigger === 'manual') await audit(db, actor, 'backup.run', { entityType: 'db_backup', entityId: id, after: { trigger } });
    });
    const tmp = path.join(os.tmpdir(), `nx-backup-${id}-${crypto.randomBytes(4).toString('hex')}.dump`);
    try {
      if (!pgDumpAvailable().ok && !deps.dump) throw new Error('pg_dump is not installed in the Hub image (add postgresql16-client to backend/Dockerfile and redeploy)');
      if (!c.ready) throw new Error(c.missing);
      if (c.bucket === c.mediaBucket) console.error('[backup] warning: backup bucket equals the public media bucket; use a separate private bucket');
      await d.dump(tmp);
      const buf = fs.readFileSync(tmp);
      if (!buf.length) throw new Error('pg_dump produced an empty file');
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      const key = `${c.prefix}/nx-hub-${stamp()}-${crypto.randomBytes(6).toString('hex')}.dump`;
      await d.put(c, key, buf);
      const stored = await d.head(c, key);
      if (stored !== buf.length) throw new Error(`backup size mismatch on R2 (sent ${buf.length}, stored ${stored})`);
      await query(`UPDATE db_backups SET status='success', object_key=$2, bytes=$3, sha256=$4, finished_at=now() WHERE id=$1`,
        [id, key, buf.length, sha256]);
      console.log(`[backup] success: ${key} (${buf.length} bytes, sha256 ${sha256.slice(0, 12)}...)`);
      await prune(c, s.retention, d).catch(e => console.error('[backup] retention prune failed:', e.message));
      return { id, status: 'success', object_key: key, bucket: c.bucket, bytes: buf.length, sha256 };
    } catch (e) {
      const error = String(e.message || e).slice(0, 500);
      await query(`UPDATE db_backups SET status='failed', error=$2, finished_at=now() WHERE id=$1`, [id, error]).catch(() => {});
      console.error(`[backup] failed (${trigger}): ${error}`);
      await notifyProblem(error);
      return { id, status: 'failed', error };
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
    client.release();
  }
}

/** Scheduler tick, called every minute from server.js. Runs once per Riyadh
 * day at or after 03:30 (catch-up after downtime); a failed day is not retried
 * automatically, the notice and the admin card say what to fix. */
async function tick(now = new Date()) {
  const s = await settings();
  if (!s.enabled) return { ran: false, reason: 'disabled' };
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const mins = Number(parts.find(p => p.type === 'hour').value) * 60 + Number(parts.find(p => p.type === 'minute').value);
  if (mins < RUN_AT.hour * 60 + RUN_AT.minute) return { ran: false, reason: 'before run time' };
  const last = (await query(`SELECT started_at FROM db_backups WHERE trigger='scheduled' ORDER BY started_at DESC LIMIT 1`)).rows[0];
  if (last && riyadhDay(new Date(last.started_at)) === riyadhDay(now)) return { ran: false, reason: 'already attempted today' };
  const r = await runBackup(systemActor('backup-scheduler'), 'scheduled');
  return { ran: true, ...r };
}

const rowView = (r) => (r ? { id: Number(r.id), status: r.status, trigger: r.trigger, bucket: r.bucket,
  object_key: r.object_key, bytes: r.bytes == null ? null : Number(r.bytes), sha256: r.sha256,
  error: r.error, created_by: r.created_by, started_at: r.started_at, finished_at: r.finished_at } : null);

async function status(actor) {
  requirePerm(actor, 'settings.manage');
  const s = await settings();
  const c = await target();
  const dump = pgDumpAvailable();
  const recent = (await query('SELECT * FROM db_backups ORDER BY started_at DESC, id DESC LIMIT 10')).rows.map(rowView);
  const lastSuccess = (await query(`SELECT * FROM db_backups WHERE status IN ('success','pruned') ORDER BY started_at DESC LIMIT 1`)).rows[0];
  return {
    settings: s,
    configured: { ready: c.ready && dump.ok, bucket: c.bucket || null, prefix: c.prefix,
      same_as_media_bucket: !!c.bucket && c.bucket === c.mediaBucket,
      credentials_ready: !!(c.accessKeyId && c.secretAccessKey && (c.accountId || c.endpoint)),
      pg_dump_ready: dump.ok, pg_dump_version: dump.version, missing: !dump.ok ? 'pg_dump is not installed in the Hub image' : c.missing },
    schedule: 'daily at 03:30 Asia/Riyadh',
    last: recent[0] || null,
    last_success: rowView(lastSuccess),
    recent,
  };
}

async function saveSettings(actor, x = {}) {
  requirePerm(actor, 'settings.manage');
  const cur = await settings();
  const next = { ...cur };
  if (x.enabled !== undefined) next.enabled = !!x.enabled;
  if (x.retention !== undefined) {
    const n = Number(x.retention);
    if (!Number.isInteger(n) || n < 1 || n > 90) fail('retention must be a whole number between 1 and 90');
    next.retention = n;
  }
  if (x.bucket !== undefined) {
    const v = String(x.bucket || '').trim();
    if (v && !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(v)) fail('invalid bucket name');
    next.bucket = v;
  }
  if (x.prefix !== undefined) {
    const v = String(x.prefix || '').trim().replace(/^\/|\/$/g, '');
    if (v && !/^[a-z0-9][a-z0-9/_-]{0,60}$/.test(v)) fail('invalid folder');
    next.prefix = v || DEFAULTS.prefix;
  }
  await tx(async (db) => {
    await putSetting(db, 'backup', next);
    await audit(db, actor, 'settings.backup', { entityType: 'settings', entityId: 'backup', before: cur, after: next });
  });
  return status(actor);
}

async function runNow(actor, deps) {
  requirePerm(actor, 'settings.manage');
  const r = await runBackup(actor, 'manual', deps);
  return { ...r, status_now: await status(actor) };
}

/** One line for the «حالة المنصة» checks. Never throws. */
async function healthSummary() {
  try {
    const s = await settings();
    if (!s.enabled) return { state: 'todo', detail: 'النسخ الاحتياطي اليومي متوقف من بطاقة النسخ الاحتياطي في هذه الصفحة.' };
    const last = (await query('SELECT * FROM db_backups ORDER BY started_at DESC, id DESC LIMIT 1')).rows[0];
    const ok = (await query(`SELECT finished_at FROM db_backups WHERE status IN ('success','pruned') ORDER BY started_at DESC LIMIT 1`)).rows[0];
    if (last && last.status === 'failed') return { state: 'warn', detail: `آخر محاولة نسخ احتياطي فشلت: ${last.error || 'سبب غير مسجل'}. التفاصيل في بطاقة النسخ الاحتياطي.` };
    if (!ok) return { state: 'warn', detail: 'لا توجد نسخة احتياطية ناجحة بعد. اضبط حاوية خاصة في بطاقة النسخ الاحتياطي ثم اضغط «نسخ الآن».' };
    const ageH = (Date.now() - new Date(ok.finished_at || ok.started_at).getTime()) / 36e5;
    if (ageH > 36) return { state: 'warn', detail: 'آخر نسخة احتياطية ناجحة أقدم من يوم ونصف. تحقق من بطاقة النسخ الاحتياطي.' };
    return { state: 'ok', detail: 'آخر نسخة احتياطية ناجحة حديثة، وتعمل النسخة اليومية في الثالثة والنصف فجراً بتوقيت الرياض.' };
  } catch (_) {
    return { state: 'warn', detail: 'تعذر قراءة حالة النسخ الاحتياطي.' };
  }
}

module.exports = { settings, target, pgDumpAvailable, runBackup, tick, status, saveSettings, runNow, healthSummary, DEFAULTS, RUN_AT };
