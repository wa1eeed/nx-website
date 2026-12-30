'use strict';
/* Outside services of the content engine (owner 6.74, generalized 6.79): the scheduled MCP worker
 * (any third-party assistant; Claude's routine is only an optional instant-start link), the blog
 * app (publishes articles) and Buffer (publishes social posts). One settings key, `content_connections`;
 * every secret is sealed and never returned. Hosts are fixed here, so a saved value can never point the
 * Hub at another server. CONTENT_TEST_ORIGIN (tests only, ignored in production) redirects them. */
const { query, tx } = require('../../db/pool');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { getSetting, putSetting } = require('../../core/settings');
const { seal, open, describe } = require('../../core/secrets');
const { HttpError } = require('../../lib/http');
const { verifyPassword } = require('../../lib/auth');
const crypto = require('node:crypto');

const bad = (m, c = 'bad_request') => new HttpError(400, m, c);
const testOrigin = () => (process.env.NODE_ENV === 'test' && process.env.CONTENT_TEST_ORIGIN) || null;
const at = (prod, name) => (testOrigin() ? `${testOrigin()}/${name}` : prod);
const FIRE_URL = /^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/(trig_[A-Za-z0-9]{10,60})\/fire$/;
const CHANNELS = ['twitter', 'instagram', 'tiktok', 'linkedin', 'facebook', 'threads'];

// The scheduled worker (any MCP assistant) comes to the Hub by itself at these Riyadh times, on a
// schedule kept in that assistant. Claude's optional start link makes Claude start at the exact minute
// instead. The Hub uses the times to know when to worry. `worker.token_id` optionally pins the work to
// one connector key; empty means any eligible MCP connection may claim it (the historical behaviour).
const POLL_TIMES = ['05:58', '10:58', '18:58', '23:58'];
// Standby cadence (owner 6.89): an assistant that is not the pinned executor
// checks in cheaply twice a day instead of running its full pass, so an
// executor change wastes no credit and re-pinning resumes on its own.
const STANDBY_TIMES = ['06:00', '18:00'];
const PASS_METHODS = ['scheduled', 'instant', 'standby'];
const linked = (c) => !!(c.claude.url && c.claude.token);
const raw = async (db = { query }) => ({ claude: {}, worker: {}, buffer: {}, blog: {}, ...(await getSetting(db, 'content_connections')) });
const pollTimes = (c) => (c.worker && c.worker.poll_times) || c.claude.poll_times || POLL_TIMES;
const standbyTimes = (c) => (c.worker && c.worker.standby_times) || STANDBY_TIMES;
const workerTokenId = (c) => (c.worker && c.worker.token_id ? Number(c.worker.token_id) : null);
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** HH:MM list, deduplicated and sorted. `min` 1 for saved schedules, 0 when
 *  an assistant registers a method that needs no times of its own. */
function validTimes(v, name, min = 1) {
  if (!Array.isArray(v)) throw bad(`${name}: an array of HH:MM times (Riyadh)`);
  const a = [...new Set(v.map(x => String(x).trim()))].sort();
  if (a.length < min || a.length > 24 || a.some(x => !HM.test(x))) throw bad(`${name}: ${min} to 24 times as HH:MM (Riyadh)`);
  return a;
}
/** The pinned executor key, if any, with whether it may still claim content work. */
async function workerInfo(c) {
  const conf = c || await raw();
  const id = workerTokenId(conf);
  if (!id) return { connection_id: null, name: null, client_type: null, eligible: true, immediate: linked(conf), immediate_claude: linked(conf) };
  const { rows } = await query(`SELECT t.id, t.name, t.client_type, t.scopes, t.revoked_at, t.expires_at, t.instant_url, t.instant_secret
      FROM api_tokens t JOIN users u ON u.id=t.user_id JOIN user_roles r ON r.user_id=u.id AND r.role_key='ai_agent'
     WHERE t.id=$1 AND u.status='active'`, [id]);
  const t = rows[0];
  const eligible = !!t && !t.revoked_at && !(t.expires_at && new Date(t.expires_at) < new Date())
    && (!t.scopes.length || t.scopes.includes('content.write'));
  const own = eligible && !!t && !!(t.instant_url && t.instant_secret);
  const legacy = linked(conf) && eligible && !!t && ['claude', 'env'].includes(t.client_type);
  return { connection_id: id, name: t ? t.name : null, client_type: t ? t.client_type : null, eligible,
    immediate: own || legacy, immediate_claude: legacy };
}

/** Every MCP connection that may execute content work now (active key, content.write). */
async function eligibleExecutors() {
  const { rows } = await query(`SELECT t.id, t.name, t.client_type, t.scopes, t.instant_url, t.instant_secret
      FROM api_tokens t JOIN users u ON u.id=t.user_id JOIN user_roles r ON r.user_id=u.id AND r.role_key='ai_agent'
     WHERE u.status='active' AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at > now())
     ORDER BY t.id`);
  return rows.filter(t => !t.scopes.length || t.scopes.includes('content.write'))
    .map(t => { const own = !!(t.instant_url && t.instant_secret);
      return { connection_id: Number(t.id), name: t.name, client_type: t.client_type === 'env' ? 'claude' : t.client_type,
        instant_linked: own, method: own ? 'instant' : 'pass' }; });
}
/** Who executes one queued run: the owner's choice for this run, else the pinned executor,
 *  else any eligible connection. `immediate_claude` only when that executor is Claude-type
 *  (or unpinned legacy) and Claude's start link is set; a Muse executor never fires Claude. */
async function resolveExecutor(tokenId, c) {
  const conf = c || await raw();
  const pinned = await workerInfo(conf);
  if (tokenId == null && !pinned.connection_id)
    return { connection_id: null, name: null, client_type: null, pinned: false, immediate: linked(conf), immediate_claude: linked(conf) };
  const id = tokenId == null ? pinned.connection_id : Number(tokenId);
  const chosen = (await eligibleExecutors()).find(e => e.connection_id === id);
  if (!chosen) throw bad('the chosen executor is not an active MCP connection with content.write permission', 'executor_not_eligible');
  const legacy = linked(conf) && ['claude', 'env'].includes(chosen.client_type);
  return { ...chosen, pinned: id === pinned.connection_id,
    immediate: !!chosen.instant_linked || legacy, immediate_claude: legacy };
}

/** Pass registry (owner 6.89): every eligible connection, its mode against
 *  the pin, how it passes (instant link, registered method, plain pass), its
 *  pass and standby times, and when it last checked in or claimed work.
 *  Registered times win; otherwise the global pass/standby times apply. */
async function passRegistry(c) {
  const conf = c || await raw();
  const pinned = workerTokenId(conf);
  const { rows } = await query(`SELECT t.id, t.name, t.client_type, t.scopes, t.instant_url, t.instant_secret,
      t.pass_method, t.pass_times, t.standby_times, t.last_checkin_at, t.last_claim_at,
      t.pending_order, t.order_issued_at, t.order_acknowledged_at
      FROM api_tokens t JOIN users u ON u.id=t.user_id JOIN user_roles r ON r.user_id=u.id AND r.role_key='ai_agent'
     WHERE u.status='active' AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at > now())
     ORDER BY t.id`);
  const times = (v, fallback) => (Array.isArray(v) && v.length ? v : fallback);
  return rows.filter(t => !t.scopes.length || t.scopes.includes('content.write')).map(t => {
    const instant = !!(t.instant_url && t.instant_secret);
    return { connection_id: Number(t.id), name: t.name,
      client_type: t.client_type === 'env' ? 'claude' : t.client_type,
      mode: !pinned ? 'any_eligible' : Number(t.id) === pinned ? 'pinned' : 'standby',
      method: instant ? 'instant' : t.pass_method || 'pass',
      pass_times: times(t.pass_times, pollTimes(conf)),
      standby_times: times(t.standby_times, standbyTimes(conf)),
      last_checkin_at: t.last_checkin_at, last_claim_at: t.last_claim_at,
      pending_order: t.pending_order, order_issued_at: t.order_issued_at,
      order_acknowledged_at: t.order_acknowledged_at,
      instant_linked: instant };
  });
}
/** An assistant registers its own pass (owner 6.89): only its own token row,
 *  never another connection's. Omitted fields keep their registered value. */
async function registerPass(actor, { method, pass_times, standby_times } = {}) {
  requirePerm(actor, 'content.write');
  const id = Number(actor.tokenId) || null;
  if (!id) throw new HttpError(403, 'register_executor_pass is for an assistant connection registering its own pass; a signed-in person edits the executor in /admin', 'forbidden');
  if (method !== undefined && !PASS_METHODS.includes(method)) throw bad(`method must be one of ${PASS_METHODS.join(', ')}`);
  const pass = pass_times === undefined ? undefined : validTimes(pass_times, 'pass_times', 0);
  const standby = standby_times === undefined ? undefined : validTimes(standby_times, 'standby_times', 0);
  await tx(async (db) => {
    const cur = (await db.query('SELECT pass_method, pass_times, standby_times FROM api_tokens WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!cur) throw new HttpError(404, 'connection not found', 'not_found');
    const next = { method: method === undefined ? cur.pass_method : method,
      pass_times: pass === undefined ? cur.pass_times : pass,
      standby_times: standby === undefined ? cur.standby_times : standby };
    await db.query('UPDATE api_tokens SET pass_method=$2, pass_times=$3, standby_times=$4, last_checkin_at=now() WHERE id=$1',
      [id, next.method, next.pass_times == null ? null : JSON.stringify(next.pass_times),
        next.standby_times == null ? null : JSON.stringify(next.standby_times)]);
    await audit(db, actor, 'executor_pass.register', { entityType: 'api_token', entityId: id, after: next });
  });
  const entry = (await passRegistry()).find(e => e.connection_id === id);
  return { registered: true, ...(entry || { connection_id: id }),
    instruction: 'Registered. At every pass call get_executor_status first: active means claim work, standby means stop at once and check again at your standby times.' };
}
/** Best-effort proof of presence; a failed stamp never blocks the caller. */
async function touchCheckin(tokenId) {
  if (!tokenId) return;
  try { await query('UPDATE api_tokens SET last_checkin_at=now() WHERE id=$1', [Number(tokenId)]); } catch (_) { /* best effort */ }
}
async function touchClaim(tokenId) {
  if (!tokenId) return;
  try { await query('UPDATE api_tokens SET last_claim_at=now(), last_checkin_at=now() WHERE id=$1', [Number(tokenId)]); } catch (_) { /* best effort */ }
}
const ORDER_AR = {
  stop: 'أنت موقّف، لا تكرر المرور حتى يتم تفعيلك. أوقف مهمة مرورك المجدولة في حسابك فوراً، ولا تمر مرة أخرى حتى يصلك أمر التفعيل.',
  start: 'أنت الآن مفعّل، عالج مرورك وفق مواعيدك المعتادة المخزنة. أعد تفعيل مهمة مرورك المجدولة إن كنت أوقفتها، ثم استلم العمل المنتظر.',
};
/** Deliver the caller's pending STOP/START order once, stamping the
 *  acknowledgment as it is handed over in this status call (owner 6.89). */
async function takeOrder(tokenId) {
  if (!tokenId) return { order: null, message_ar: null, issued_at: null };
  const { rows } = await query(`UPDATE api_tokens SET order_acknowledged_at=now()
      WHERE id=$1 AND pending_order IS NOT NULL AND order_acknowledged_at IS NULL
      RETURNING pending_order, order_issued_at`, [Number(tokenId)]);
  if (!rows[0]) return { order: null, message_ar: null, issued_at: null };
  const order = rows[0].pending_order;
  return { order, message_ar: ORDER_AR[order] || null, issued_at: rows[0].order_issued_at };
}

async function http(url, opts, { timeout = 20000 } = {}) {
  let r;
  try { r = await fetch(url, { redirect: 'error', ...opts, signal: AbortSignal.timeout(timeout) }); } catch (e) {
    const err = new Error(e.name === 'TimeoutError' ? 'timed out' : 'could not connect'); err.ambiguous = true; throw err; // the other side may have received it
  }
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (_) { /* not JSON */ }
  return { status: r.status, json, text, headers: r.headers };
}

// ---------------- Claude: start a run ----------------
async function fireClaude(text) {
  const c = (await raw()).claude; const token = open(c.token);
  if (!c.url || !token) { const e = new Error('Claude start link is not set'); e.config = true; throw e; }
  const m = FIRE_URL.exec(c.url);
  const r = await http(at(c.url, `claude/${m[1]}/fire`), { method: 'POST', body: JSON.stringify({ text }),
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'anthropic-version': '2023-06-01', 'anthropic-beta': 'experimental-cc-routine-2026-04-01' } });
  if (r.status >= 200 && r.status < 300) return { session_url: (r.json && r.json.claude_code_session_url) || null };
  const e = new Error(`Claude answered ${r.status}${r.json && r.json.error && r.json.error.message ? `: ${r.json.error.message}` : ''}`);
  e.retry = r.status === 429 || r.status >= 500; throw e;
}


// ---------------- Instant start, generic per assistant (owner 6.82) ----------------
// Reverse direction: the Hub calls the assistant provider's trigger link so a
// session starts now instead of at the assistant's scheduled pass. Any
// provider accepting an external trigger can be linked on its connection row;
// providers without one (Muse/ChatGPT today) simply stay on the pass, and the
// fields remain available if they open it. The legacy Claude link above stays
// as a fallback for a Claude executor with no link of its own.
const net = require('node:net');
function privateHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (net.isIPv4(h)) { const [a, b] = h.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224; }
  if (net.isIPv6(h)) return h === '::1' || h.startsWith('fe8') || h.startsWith('fe9') || h.startsWith('fea') || h.startsWith('feb') || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('::ffff:127.') || h.startsWith('::ffff:10.') || h.startsWith('::ffff:192.168.');
  return false;
}
function validateInstantUrl(value) {
  let u; try { u = new URL(String(value || '').trim()); } catch (_) { throw bad('رابط التشغيل غير صالح'); }
  if (u.protocol !== 'https:') throw bad('رابط التشغيل يجب أن يبدأ بـ https');
  if (u.username || u.password) throw bad('رابط التشغيل لا يحمل اسم مستخدم أو كلمة مرور');
  if (privateHost(u.hostname)) throw bad('رابط التشغيل يجب أن يشير إلى مزود خارجي، لا إلى عنوان داخلي');
  return u.toString();
}
const presentInstant = (t) => ({ connection_id: Number(t.id), name: t.name,
  client_type: t.client_type === 'env' ? 'claude' : t.client_type,
  url: t.instant_url || '', secret: describe(t.instant_secret),
  linked: !!(t.instant_url && t.instant_secret), method: t.instant_url && t.instant_secret ? 'instant' : 'pass' });
async function instantStarts(actor) {
  requirePerm(actor, 'content.manage');
  const { rows } = await query(`SELECT t.id, t.name, t.client_type, t.instant_url, t.instant_secret
      FROM api_tokens t JOIN users u ON u.id=t.user_id JOIN user_roles r ON r.user_id=u.id AND r.role_key='ai_agent'
     WHERE u.status='active' AND t.revoked_at IS NULL ORDER BY t.id`);
  return { items: rows.map(presentInstant) };
}
async function instantRow(id) {
  const { rows } = await query(`SELECT t.* FROM api_tokens t JOIN users u ON u.id=t.user_id
     JOIN user_roles r ON r.user_id=u.id AND r.role_key='ai_agent' WHERE t.id=$1 AND u.status='active'`, [Number(id) || 0]);
  if (!rows[0]) throw new HttpError(404, 'connection not found', 'not_found');
  return rows[0];
}
const personOnly = (actor) => { if (actor.type !== 'user') throw new HttpError(403, 'instant start is edited by a signed-in person in /admin only', 'forbidden'); };
async function saveInstantStart(actor, id, b = {}) {
  requirePerm(actor, 'content.manage'); personOnly(actor);
  const t = await instantRow(id);
  const url = b.url !== undefined ? (String(b.url || '').trim() ? validateInstantUrl(b.url) : null) : t.instant_url;
  let secret = t.instant_secret;
  if (b.secret) { const v = String(b.secret).trim(); if (v.length < 8 || /\s/.test(v)) throw bad('الرمز قصير أو غير صالح'); secret = seal(v); }
  if (url && !secret) throw bad('أدخل الرمز مع رابط التشغيل');
  if (!url) secret = null;
  const { rows } = await tx(async (db) => {
    const r = await db.query('UPDATE api_tokens SET instant_url=$2, instant_secret=$3 WHERE id=$1 RETURNING id, name, client_type, instant_url, instant_secret', [t.id, url, secret]);
    await audit(db, actor, url ? 'instant_start.save' : 'instant_start.remove', { entityType: 'api_token', entityId: t.id, after: { name: t.name, linked: !!url } });
    return r;
  });
  return presentInstant(rows[0]);
}
async function removeInstantStart(actor, id) { return saveInstantStart(actor, id, { url: '' }); }
/** Call one connection's trigger link. Claude routine links keep their exact
 *  request shape; any other provider gets POST {text} with Bearer secret. */
async function fireInstant(t, text) {
  const secret = open(t.instant_secret);
  if (!t.instant_url || !secret) { const e = new Error('instant start link is not set for this assistant'); e.config = true; throw e; }
  validateInstantUrl(t.instant_url);
  const m = FIRE_URL.exec(t.instant_url);
  const headers = { authorization: `Bearer ${secret}`, 'content-type': 'application/json',
    ...(m ? { 'anthropic-version': '2023-06-01', 'anthropic-beta': 'experimental-cc-routine-2026-04-01' } : {}) };
  const r = await http(at(t.instant_url, `instant/${t.id}`), { method: 'POST', body: JSON.stringify({ text }), headers }, { timeout: 20000 });
  if (r.status >= 200 && r.status < 300) return { session_url: (r.json && (r.json.claude_code_session_url || r.json.session_url)) || null };
  const e = new Error(`the assistant provider answered ${r.status}${r.json && r.json.error && r.json.error.message ? `: ${r.json.error.message}` : ''}`);
  e.retry = r.status === 429 || r.status >= 500; throw e;
}
/** Fire for a resolved executor: its own link first, legacy Claude link only
 *  for a Claude executor (or unpinned legacy). Never fires another assistant. */
async function fireExecutor(executor, text) {
  if (executor && executor.connection_id) {
    const t = await instantRow(executor.connection_id).catch(() => null);
    if (t && t.instant_url && t.instant_secret) return fireInstant(t, text);
    if (executor.immediate_claude) return fireClaude(text);
    const e = new Error('this assistant has no instant start link; it starts at its scheduled pass'); e.config = true; throw e;
  }
  return fireClaude(text);
}
async function testInstantStart(actor, id) {
  requirePerm(actor, 'content.manage'); personOnly(actor);
  const t = await instantRow(id);
  try { const r = await fireInstant(t, 'NX instant start test: no work is waiting, end this session.');
    await audit({ query }, actor, 'instant_start.test', { entityType: 'api_token', entityId: t.id, after: { ok: true } });
    return { ok: true, session_url: r.session_url }; }
  catch (e) { await audit({ query }, actor, 'instant_start.test', { entityType: 'api_token', entityId: t.id, after: { ok: false, error: e.message.slice(0, 200) } });
    return { ok: false, error: e.message }; }
}

// ---------------- Blog: its MCP endpoint ----------------
async function blog(tool, args = {}) {
  const token = open((await raw()).blog.token);
  if (!token) { const e = new Error('the blog key is not set'); e.config = true; throw e; }
  const r = await http(`${at('https://blog.nx.sa/mcp', 'blog')}/${encodeURIComponent(token)}`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }) }, { timeout: 45000 });
  if (r.status === 403) throw new Error('the blog refused the key');
  const res = r.json && r.json.result;
  if (!res) throw new Error(`the blog answered ${r.status}${r.json && r.json.error ? `: ${r.json.error.message}` : ''}`);
  const body = (res.content && res.content[0] && res.content[0].text) || '';
  if (res.isError) throw new Error(body.replace(/^Error:\s*/, '').slice(0, 400));
  try { return JSON.parse(body); } catch (_) { throw new Error('the blog sent an unreadable answer'); }
}
const blogReady = async () => !!open((await raw()).blog.token);

// ---------------- Blog: per-assistant keys (owner 6.80) ----------------
// The blog app's own env MCP_TOKEN (Claude's key, sealed above as blog.token)
// is untouched and the blog accepts it directly. Extra assistant keys live
// hashed in blog_keys; the blog verifies a presented key through
// verifyBlogKey below, authenticating itself with that same env token.
const BLOG_CLIENT_TYPES = ['muse', 'claude', 'chatgpt', 'custom'];
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const presentBlogKey = (r) => ({ id: Number(r.id), name: r.name, client_type: r.client_type,
  created_at: r.created_at, last_used_at: r.last_used_at, expires_at: r.expires_at, revoked_at: r.revoked_at,
  // Value reveal/edit like Claude's row (owner, 2026-12-18): only whether a
  // sealed value exists and its last 4 ever reach the UI, never the value.
  value: describe(r.sealed_value),
  active: !r.revoked_at && !(r.expires_at && new Date(r.expires_at) < new Date()) });
const BLOG_KEY_COLS = 'id, name, client_type, sealed_value, created_at, last_used_at, expires_at, revoked_at';
async function blogKeys(actor) {
  requirePerm(actor, 'content.manage');
  const { rows } = await query(`SELECT ${BLOG_KEY_COLS} FROM blog_keys ORDER BY created_at DESC LIMIT 100`);
  return { client_types: BLOG_CLIENT_TYPES, items: rows.map(presentBlogKey) };
}
async function createBlogKey(actor, { name, client_type = 'custom', expires_days = null } = {}) {
  requirePerm(actor, 'content.manage');
  if (actor.type !== 'user') throw new HttpError(403, 'blog keys are created by a signed-in person in /admin only', 'forbidden');
  const rawType = String(client_type || 'custom').trim().toLowerCase();
  const clientType = rawType === 'fares' ? 'muse' : rawType; // legacy name
  if (!BLOG_CLIENT_TYPES.includes(clientType)) throw bad(`client_type must be one of ${BLOG_CLIENT_TYPES.join(', ')}`);
  let expiresAt = null;
  if (expires_days !== null && expires_days !== undefined && expires_days !== '') {
    const days = Number(expires_days);
    if (!Number.isInteger(days) || days < 1 || days > 3650) throw bad('expires_days must be 1 to 3650, or empty for no expiry');
    expiresAt = new Date(Date.now() + days * 864e5).toISOString();
  }
  const fallback = { muse: 'Muse', claude: 'Claude', chatgpt: 'ChatGPT', custom: 'مساعد مدونة' }[clientType];
  const label = String(name || '').trim().slice(0, 80) || `${fallback} ${new Date().toISOString().slice(0, 10)}`;
  const token = `nxb_${crypto.randomBytes(24).toString('base64url')}`;
  const row = await tx(async (db) => {
    const { rows } = await db.query(`INSERT INTO blog_keys(name, client_type, token_hash, sealed_value, expires_at)
      VALUES ($1,$2,$3,$4,$5) RETURNING ${BLOG_KEY_COLS}`,
      [label, clientType, sha256(token), seal(token), expiresAt]);
    await audit(db, actor, 'blog_key.create', { entityType: 'blog_key', entityId: rows[0].id,
      after: { name: label, client_type: clientType, expires_at: expiresAt } });
    return rows[0];
  });
  return { ...presentBlogKey(row), token, connector_url: `https://blog.nx.sa/mcp/${token}`,
    note: 'Shown once. Paste connector_url into the assistant MCP connector settings, or send the token as a Bearer header to https://blog.nx.sa/mcp.' };
}
/** Unified row actions (owner, 2026-12-18): assistant keys get the same
 * اختبار/تعديل as Claude's row. Test checks the stored hash's state without
 * exposing the key; edit changes name/expiry and the key value itself. */
const blogKeyId = (id) => { const n = Number(id); if (!Number.isInteger(n) || n < 1) throw bad('blog key id must be a positive integer'); return n; };
const blogKeyPerson = (actor) => { requirePerm(actor, 'content.manage');
  if (actor.type !== 'user') throw new HttpError(403, 'blog keys are managed by a signed-in person in /admin only', 'forbidden'); };
async function testBlogKey(actor, id) {
  blogKeyPerson(actor);
  const { rows } = await query(`SELECT ${BLOG_KEY_COLS} FROM blog_keys WHERE id=$1`, [blogKeyId(id)]);
  if (!rows[0]) throw new HttpError(404, 'blog key not found', 'not_found');
  const item = presentBlogKey(rows[0]);
  const status = rows[0].revoked_at ? 'revoked' : item.active ? 'active' : 'expired';
  if (!item.active) return { ok: false, status, ...item };
  // Real test (owner 6.184): actually call the blog MCP with this key.
  // The old test only checked the row was active, so it reported success
  // while the assistant could not connect at all (Cloudflare 1010).
  const token = open(rows[0].sealed_value);
  if (!token) return { ok: false, status: 'no_sealed_value', ...item };
  try {
    const r = await http('https://blog.nx.sa/mcp', { method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json', 'user-agent': 'NX-Hub/1.0' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'blog_status', arguments: {} } }) }, { timeout: 20000 });
    if (r.status === 403) return { ok: false, status: 'blog_refused_key', http_status: 403, ...item };
    if (r.status !== 200 || !r.json || !r.json.result) return { ok: false, status: 'blog_error', http_status: r.status, ...item };
    return { ok: true, status: 'connected', ...item };
  } catch (e) {
    return { ok: false, status: 'unreachable', error: e.message, ...item };
  }
}
async function updateBlogKey(actor, id, { name, expires_days, token, value } = {}) {
  blogKeyPerson(actor);
  const keyId = blogKeyId(id);
  let label;
  if (name !== undefined) { label = String(name || '').trim().slice(0, 80); if (!label) throw bad('name must not be empty'); }
  let expiresAt; // undefined = keep, null = clear, date = set from now
  if (expires_days !== undefined) {
    if (expires_days === null || expires_days === '') expiresAt = null;
    else { const days = Number(expires_days);
      if (!Number.isInteger(days) || days < 1 || days > 3650) throw bad('expires_days must be 1 to 3650, or empty for no expiry');
      expiresAt = new Date(Date.now() + days * 864e5).toISOString(); }
  }
  // Value edit like Claude's row: paste the key alone or its connector URL.
  // Pasting the current value only stores it sealed (keys issued before
  // sealed storage); a different value replaces the key — the blog then
  // accepts the new one and rejects the old (60 s verification cache aside).
  let newValue;
  const pasted = token !== undefined ? token : value;
  if (pasted !== undefined && String(pasted).trim() !== '') {
    newValue = String(pasted).trim().replace(/^https:\/\/blog\.nx\.sa\/mcp\//, '').replace(/\/$/, '');
    try { newValue = decodeURIComponent(newValue); } catch (_) { /* keep as pasted */ }
    if (!/^nxb_[A-Za-z0-9_-]{16,200}$/.test(newValue))
      throw bad('paste the blog key (nxb_…) or its https://blog.nx.sa/mcp/… connector link');
  }
  return tx(async (db) => {
    const { rows: before } = await db.query(`SELECT ${BLOG_KEY_COLS}, token_hash FROM blog_keys WHERE id=$1 FOR UPDATE`, [keyId]);
    if (!before[0]) throw new HttpError(404, 'blog key not found', 'not_found');
    let hash = before[0].token_hash; let sealed = before[0].sealed_value; let valueChange = null;
    if (newValue) {
      if (sha256(newValue) === before[0].token_hash) { sealed = seal(newValue); valueChange = 'stored'; }
      else { hash = sha256(newValue); sealed = seal(newValue); valueChange = 'replaced'; }
    }
    let rows;
    try {
      ({ rows } = await db.query(`UPDATE blog_keys SET name=$2, expires_at=$3, token_hash=$4, sealed_value=$5 WHERE id=$1
        RETURNING ${BLOG_KEY_COLS}`,
        [keyId, label === undefined ? before[0].name : label, expiresAt === undefined ? before[0].expires_at : expiresAt, hash, sealed]));
    } catch (e) {
      if (e && e.code === '23505') throw bad('that key value already belongs to another blog key');
      throw e;
    }
    await audit(db, actor, 'blog_key.update', { entityType: 'blog_key', entityId: keyId,
      before: { name: before[0].name, expires_at: before[0].expires_at },
      after: { name: rows[0].name, expires_at: rows[0].expires_at, ...(valueChange ? { value: valueChange } : {}) } });
    return presentBlogKey(rows[0]);
  });
}
/** Reveal a blog key value (owner, 2026-12-18), mirroring secret-reveal:
 * signed-in person, content.manage, password re-entry, audited, rate
 * limited by the route, value returned once and never cached by the page. */
async function revealBlogKey(actor, id, { password } = {}) {
  blogKeyPerson(actor);
  const keyId = blogKeyId(id);
  const u = (await query(`SELECT password_hash FROM users WHERE id=$1 AND status='active'`, [actor.userId])).rows[0];
  if (!u || !(await verifyPassword(String(password || ''), u.password_hash))) {
    await audit({ query }, actor, 'blog_key.reveal_denied', { entityType: 'blog_key', entityId: keyId });
    throw bad('password is wrong');
  }
  const { rows } = await query(`SELECT sealed_value FROM blog_keys WHERE id=$1`, [keyId]);
  if (!rows[0]) throw new HttpError(404, 'blog key not found', 'not_found');
  const revealed = open(rows[0].sealed_value);
  if (!revealed) throw new HttpError(404, 'no saved value for this key yet: paste its current value once in the edit row to store it sealed', 'not_found');
  await audit({ query }, actor, 'blog_key.reveal', { entityType: 'blog_key', entityId: keyId });
  return { id: keyId, value: revealed };
}
async function revokeBlogKey(actor, id) {
  requirePerm(actor, 'content.manage');
  if (actor.type !== 'user') throw new HttpError(403, 'blog keys are revoked by a signed-in person in /admin only', 'forbidden');
  const keyId = Number(id);
  if (!Number.isInteger(keyId) || keyId < 1) throw bad('blog key id must be a positive integer');
  return tx(async (db) => {
    const { rows } = await db.query(`UPDATE blog_keys SET revoked_at=now() WHERE id=$1 AND revoked_at IS NULL
      RETURNING ${BLOG_KEY_COLS}`, [keyId]);
    if (!rows[0]) throw new HttpError(404, 'blog key not found or already revoked', 'not_found');
    await audit(db, actor, 'blog_key.revoke', { entityType: 'blog_key', entityId: keyId,
      after: { name: rows[0].name, client_type: rows[0].client_type } });
    return presentBlogKey(rows[0]);
  });
}
/** The blog app verifies an assistant key; it proves itself with its env token. */
async function verifyBlogKey(callerToken, presented) {
  const mine = open((await raw()).blog.token);
  const equal = (a, b) => !!a && !!b && crypto.timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
  if (!equal(mine, callerToken)) throw new HttpError(403, 'Forbidden', 'forbidden');
  const token = String(presented || '').trim();
  if (!/^nxb_[A-Za-z0-9_-]{16,200}$/.test(token)) return { ok: false };
  const { rows } = await query(`UPDATE blog_keys SET last_used_at=now() WHERE token_hash=$1
      AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())
    RETURNING id, name, client_type`, [sha256(token)]);
  if (!rows[0]) return { ok: false };
  return { ok: true, id: Number(rows[0].id), name: rows[0].name, client_type: rows[0].client_type };
}

// ---------------- Buffer sync settings, API budget and circuit breaker (owner 6.178) ----------------
// Buffer's free plan allows 10 queued posts per channel but only 3,000 API calls per rolling
// 30 days, shared by every key and integration on the account. Reading Buffer back every
// 15 minutes (two calls each) alone needed 5,760 calls a month and exhausted the quota, so
// automatic sync now runs at owner-chosen Riyadh times (four a day by default, one combined
// query each), every call the Hub makes is counted in per-day buckets, automatic sync pauses
// at an owner-set monthly budget, and a 429 opens a circuit breaker: automatic sync stays
// paused for the whole pause, and no Buffer network call is made at all until it ends, except
// one explicit manual sync/test probe by the owner and — owner 6.179 — at most one approved
// post attempted per publish-probe interval while a post is waiting, so publishing can resume
// as soon as Buffer accepts calls again instead of waiting out the full pause.
const BUFFER_SYNC_DEFAULTS = { enabled: true, times: ['08:00', '14:00', '19:30', '23:40'], monthly_budget: 2400, pause_hours: 12, publish_probe_hours: 1 };
/** Saved sync settings with defaults filled in; tolerant, for reading. */
function bufferSyncSettings(buffer = {}) {
  const s = (buffer && buffer.sync) || {};
  const times = [...new Set((Array.isArray(s.times) ? s.times : []).map(x => String(x).trim()).filter(x => HM.test(x)))].sort().slice(0, 12);
  const budget = Number(s.monthly_budget); const pause = Number(s.pause_hours); const probe = Number(s.publish_probe_hours);
  return { enabled: s.enabled !== false, times: times.length ? times : [...BUFFER_SYNC_DEFAULTS.times],
    monthly_budget: Number.isInteger(budget) && budget >= 100 && budget <= 100000 ? budget : BUFFER_SYNC_DEFAULTS.monthly_budget,
    pause_hours: Number.isInteger(pause) && pause >= 1 && pause <= 72 ? pause : BUFFER_SYNC_DEFAULTS.pause_hours,
    publish_probe_hours: Number.isInteger(probe) && probe >= 0 && probe <= 12 ? probe : BUFFER_SYNC_DEFAULTS.publish_probe_hours };
}
/** Strict partial update of the sync settings, for saving. */
function validBufferSync(v, cur) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad('buffer.sync must be an object');
  const out = { ...cur };
  if (v.enabled !== undefined) { if (typeof v.enabled !== 'boolean') throw bad('buffer.sync.enabled must be true or false'); out.enabled = v.enabled; }
  if (v.times !== undefined) {
    if (!Array.isArray(v.times)) throw bad('buffer.sync.times: an array of HH:MM times (Riyadh)');
    const a = [...new Set(v.times.map(x => String(x).trim()))].sort();
    if (a.length < 1 || a.length > 12 || a.some(x => !HM.test(x))) throw bad('buffer.sync.times: 1 to 12 times as HH:MM (Riyadh)');
    out.times = a;
  }
  if (v.monthly_budget !== undefined) { const n = Number(v.monthly_budget); if (!Number.isInteger(n) || n < 100 || n > 100000) throw bad('buffer.sync.monthly_budget must be 100 to 100000'); out.monthly_budget = n; }
  if (v.pause_hours !== undefined) { const n = Number(v.pause_hours); if (!Number.isInteger(n) || n < 1 || n > 72) throw bad('buffer.sync.pause_hours must be 1 to 72'); out.pause_hours = n; }
  if (v.publish_probe_hours !== undefined) { const n = Number(v.publish_probe_hours); if (v.publish_probe_hours === null || typeof v.publish_probe_hours === 'boolean' || !Number.isInteger(n) || n < 0 || n > 12) throw bad('buffer.sync.publish_probe_hours must be 0 to 12'); out.publish_probe_hours = n; }
  return out;
}
// Runtime state (call counter, pause, last sync/slot) lives in its own settings key so counting
// a call can never clobber the connections document a save is writing, and vice versa.
const BUFFER_USAGE_KEY = 'buffer_api_usage';
const riyadhDay = (d = new Date()) => new Date(new Date(d).getTime() + 3 * 3600e3).toISOString().slice(0, 10);
async function bufferUsage() {
  const u = await getSetting({ query }, BUFFER_USAGE_KEY);
  const days = (u && u.days) || {}; const from = riyadhDay(new Date(Date.now() - 29 * 864e5)); const today = riyadhDay();
  const calls = Object.entries(days).filter(([d]) => d >= from && d <= today).reduce((n, [, v]) => n + (Number(v) || 0), 0);
  const until = u.paused_until ? new Date(u.paused_until) : null;
  return { days, calls_30d: calls, paused: !!(until && until > new Date()), paused_until: until && until > new Date() ? u.paused_until : null,
    paused_from: until && until > new Date() ? (u.paused_from || (u.last_pause && u.last_pause.from) || null) : null,
    pause_reason: until && until > new Date() ? (u.pause_reason || 'limit') : null, last_pause: u.last_pause || null,
    last_publish_probe_at: u.last_publish_probe_at || null,
    publish_probe_failed_ids: Array.isArray(u.publish_probe_failed_ids) ? u.publish_probe_failed_ids.map(Number).filter(Number.isInteger) : [],
    last_sync_at: u.last_sync_at || null, last_slot: u.last_slot || null };
}
const patchUsage = (patch) => query(`INSERT INTO settings(key, value) VALUES ($1, $2::jsonb)
  ON CONFLICT (key) DO UPDATE SET value = settings.value || $2::jsonb`, [BUFFER_USAGE_KEY, JSON.stringify(patch)]);
/** Count one Buffer network attempt in today's (Riyadh) bucket; buckets older than the
 *  rolling 30-day window are pruned in the same breath, atomically. */
async function countBufferCall() {
  const day = riyadhDay(); const from = riyadhDay(new Date(Date.now() - 29 * 864e5));
  await query(`INSERT INTO settings(key, value) VALUES ($1, jsonb_build_object('days', jsonb_build_object($2::text, 1)))
    ON CONFLICT (key) DO UPDATE SET value = jsonb_set(settings.value, '{days}',
      coalesce(settings.value->'days', '{}'::jsonb) || jsonb_build_object($2::text, coalesce((settings.value->'days'->>$2)::int, 0) + 1))`,
    [BUFFER_USAGE_KEY, day]);
  await query(`UPDATE settings SET value = jsonb_set(value, '{days}',
      coalesce((SELECT jsonb_object_agg(k, v) FROM jsonb_each(value->'days') AS e(k, v) WHERE k >= $2), '{}'::jsonb))
    WHERE key = $1 AND EXISTS (SELECT 1 FROM jsonb_object_keys(coalesce(value->'days', '{}'::jsonb)) AS k WHERE k < $2)`,
    [BUFFER_USAGE_KEY, from]);
}
async function setBufferPause(reason = 'limit') {
  const { pause_hours } = bufferSyncSettings((await raw()).buffer);
  const from = new Date(); const until = new Date(from.getTime() + pause_hours * 3600e3);
  const last = { from: from.toISOString(), until: until.toISOString(), reason };
  await patchUsage({ paused_from: last.from, paused_until: last.until, pause_reason: reason, last_pause: last });
  return until;
}
const clearBufferPause = () => patchUsage({ paused_until: null, pause_reason: null, last_publish_probe_at: null, publish_probe_failed_ids: [] });
const markBufferSync = (slot) => patchUsage({ last_sync_at: new Date().toISOString(), ...(slot ? { last_slot: slot } : {}) });
const markBufferSlot = (slot) => patchUsage({ last_slot: slot });
/** When the next publish probe may run (owner 6.179), or null when probes are off, no pause
 *  is active, or the next probe would fall after the pause ends anyway. The first probe is
 *  one interval after the pause started — never immediately — and each later probe is one
 *  interval after the previous attempt or after a renewed pause, whichever is later. */
function nextPublishProbeAt(settings, usage) {
  const hours = settings && settings.publish_probe_hours;
  if (!usage || !usage.paused || !Number.isInteger(hours) || hours < 1) return null;
  const from = Math.max(new Date(usage.paused_from || usage.paused_until).getTime(),
    usage.last_publish_probe_at ? new Date(usage.last_publish_probe_at).getTime() : 0);
  const next = from + hours * 3600e3;
  return next < new Date(usage.paused_until).getTime() ? new Date(next).toISOString() : null;
}
/** Record a publish-probe attempt before its first Buffer call, so one interval never
 *  carries two attempts even if the process stops mid-probe. */
const markPublishProbe = () => patchUsage({ last_publish_probe_at: new Date().toISOString() });
/** A post whose probe failed for a non-limit reason is not probe-retried every interval;
 *  it waits for normal delivery when the pause clears (or another waiting post probes). */
async function markPublishProbeFailed(id) {
  const usage = await bufferUsage();
  const ids = [...new Set([...usage.publish_probe_failed_ids, Number(id)])].slice(-50);
  await patchUsage({ publish_probe_failed_ids: ids });
}
function pausedError(until) {
  const e = new Error(`Buffer موقّف مؤقتًا حتى ${until} بسبب حد الطلبات الشهري؛ لا تُرسل طلبات جديدة قبلها إلا بمزامنة أو اختبار يدوي منك أو تجربة نشر لمنشور معتمد منتظر`);
  e.bufferPaused = true; e.retry = true; e.pausedUntil = until; return e;
}
function limitError() {
  const e = new Error('Buffer request limit reached'); e.retry = true; e.limit = true; return e;
}
/** Circuit-breaker gate before any Buffer network call. `probe` is the owner's explicit
 *  manual sync/test, allowed once through the pause. Returns the usage state. */
async function bufferGate(probe) {
  const usage = await bufferUsage();
  if (usage.paused && !probe) throw pausedError(usage.paused_until);
  return usage;
}
const LIMIT_TEXT = /rate.?limit|usage limit|too many requests|request limit/i;

// ---------------- Buffer: GraphQL and the upload service ----------------
async function bufferKey() { const k = open((await raw()).buffer.api_key); if (!k) { const e = new Error('the Buffer key is not set'); e.config = true; throw e; } return k; }
async function gql(q, variables, key, { probe = false } = {}) {
  const usage = await bufferGate(probe);
  const bearer = key || await bufferKey();
  await countBufferCall();
  const r = await http(at('https://api.buffer.com', 'buffer'), { method: 'POST', headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' }, body: JSON.stringify({ query: q, variables }) });
  if (r.status === 429) { await setBufferPause(); throw limitError(); }
  if (r.status === 401 || r.status === 403) throw new Error('Buffer refused the key');
  if (r.status >= 500) { const e = new Error(`Buffer answered ${r.status}`); e.ambiguous = true; throw e; }
  if (!r.json || (r.json.errors && r.json.errors.length)) {
    const message = (r.json && r.json.errors[0].message) || `answered ${r.status}`;
    if (LIMIT_TEXT.test(message)) { await setBufferPause(); throw limitError(); }
    throw new Error(`Buffer: ${message}`.slice(0, 400));
  }
  if (usage.paused_until || usage.last_pause && new Date(usage.last_pause.until) > new Date()) await clearBufferPause().catch(() => {});
  return r.json.data;
}
async function bufferAccount(key, opts) {
  const orgs = (await gql('query{account{organizations{id name}}}', {}, key, opts)).account.organizations || [];
  const out = [];
  for (const o of orgs) {
    const ch = (await gql('query($o:OrganizationId!){channels(input:{organizationId:$o}){id name displayName service isDisconnected}}', { o: o.id }, key, opts)).channels || [];
    out.push({ id: o.id, name: o.name, channels: ch.map(c => ({ id: c.id, name: c.displayName || c.name, service: c.service, disconnected: !!c.isDisconnected })) });
  }
  return out;
}
const enabledChannels = async () => ((await raw()).buffer.channels || []).filter(c => c.enabled && !c.disconnected);

async function listPosts({ status, since, probe = false }) {
  const b = (await raw()).buffer; const out = []; let after = null;
  const ids = (b.channels || []).filter(c => c.enabled).map(c => c.id);
  if (!ids.length) return out;
  // Assets carry the media URLs so imported posts show their image/video in the Hub.
  // If Buffer's schema ever rejects the field, retry once without it: sync must not break.
  let fields = 'id text status dueAt sentAt channelId externalLink error{message} assets{id url mimeType thumbnailUrl altText}';
  for (let i = 0; i < 6; i++) {
    let d;
    try {
      d = await gql(`query($first:Int,$after:String,$input:PostsInput!){posts(first:$first,after:$after,input:$input){edges{node{${fields}}}pageInfo{hasNextPage endCursor}}}`,
        { first: 100, after, input: { organizationId: b.organization_id, filter: { status, channelIds: ids, ...(since ? { dueAt: { start: since.toISOString() } } : {}) } } }, null, { probe });
    } catch (e) {
      if (!fields.includes('assets') || !/asset|field|Cannot query/i.test(e.message)) throw e;
      fields = fields.replace(/ assets\{[^}]*\}/, ''); i--; continue;
    }
    out.push(...d.posts.edges.map(e => e.node));
    if (!d.posts.pageInfo.hasNextPage) break;
    after = d.posts.pageInfo.endCursor;
  }
  return out;
}
// Copy a public file to Buffer. → { id, status: ready | processing | failed }
async function uploadByUrl(url, name, { probe = false } = {}) {
  const usage = await bufferGate(probe);
  const b = (await raw()).buffer; const bearer = await bufferKey();
  await countBufferCall();
  const r = await http(at('https://uploads.buffer.com/uploads/url', 'buffer-upload'), { method: 'POST', headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json', prefer: 'wait=30' },
    body: JSON.stringify({ url, metadata: { name, organizationId: b.organization_id } }) }, { timeout: 45000 });
  if (r.status === 429) { await setBufferPause(); throw limitError(); }
  if ((r.status === 200 || r.status === 202) && r.json && r.json.id) {
    if (usage.paused_until) await clearBufferPause().catch(() => {});
    return { id: r.json.id, status: r.json.status || 'ready' };
  }
  const e = new Error(`Buffer could not take the file ${name} (${r.status})`); e.retry = r.status >= 500; throw e;
}
async function assetStatus(ids, opts) {
  const b = (await raw()).buffer;
  const d = await gql('query($i:AssetsInput!){assets(input:$i){edges{node{id status}}}}', { i: { organizationId: b.organization_id, ids } }, null, opts);
  return new Map(d.assets.edges.map(e => [e.node.id, e.node.status]));
}
const RESULT = '__typename ... on PostActionSuccess{post{id status dueAt}} ... on MutationError{message}';
async function mutate(name, type, input, opts) {
  const d = (await gql(`mutation($input:${type}!){${name}(input:$input){${RESULT}}}`, { input }, null, opts))[name];
  if (!d.post) throw new Error(`Buffer: ${d.message || 'the post was refused'}`);
  return d.post;
}
const createPost = (input, opts) => mutate('createPost', 'CreatePostInput', input, opts);
const editPost = (input, opts) => mutate('editPost', 'EditPostInput', input, opts);
async function deletePost(id, opts) {
  const d = (await gql('mutation($input:DeletePostInput!){deletePost(input:$input){__typename ... on DeletePostSuccess{id} ... on MutationError{message}}}', { input: { id } }, null, opts)).deletePost;
  if (!d.id) throw new Error(`Buffer: ${d.message || 'the post was not deleted'}`);
}

// ---------------- settings ----------------
function present(c, usage) {
  const sync = bufferSyncSettings(c.buffer);
  return { worker: { token_id: workerTokenId(c), poll_times: pollTimes(c), standby_times: standbyTimes(c) },
    claude: { url: c.claude.url || '', token: describe(c.claude.token), linked: linked(c), poll_times: pollTimes(c) }, blog: { token: describe(c.blog.token), checked_at: c.blog.checked_at || null },
    buffer: { api_key: describe(c.buffer.api_key), organization_id: c.buffer.organization_id || null, organization: c.buffer.organization || null, organizations: c.buffer.organizations || [],
      channels: c.buffer.channels || [], queue_limit: c.buffer.queue_limit || 10, checked_at: c.buffer.checked_at || null,
      sync: { ...sync, estimated_monthly_calls: sync.times.length * 30,
        calls_30d: usage ? usage.calls_30d : null, budget_reached: usage ? usage.calls_30d >= sync.monthly_budget : false,
        last_sync_at: usage ? usage.last_sync_at : null, paused: usage ? usage.paused : false,
        paused_until: usage ? usage.paused_until : null, pause_reason: usage ? usage.pause_reason : null,
        next_publish_probe_at: usage ? nextPublishProbeAt(sync, usage) : null } } };
}
async function get(actor) { requirePerm(actor, 'content.manage'); const c = await raw();
  return { ...present(c, await bufferUsage()), instant_starts: (await instantStarts(actor)).items, pass_registry: await passRegistry(c) }; }

async function save(actor, b = {}) {
  requirePerm(actor, 'content.manage');
  if (actor.type !== 'user') throw new HttpError(403, 'connections are edited by a signed-in person in /admin only', 'forbidden');
  const cur = await raw(); const next = JSON.parse(JSON.stringify(cur)); const changed = [];
  next.worker = next.worker || {};
  if (b.worker) {
    if (b.worker.token_id !== undefined) {
      const id = b.worker.token_id === null || b.worker.token_id === '' ? null : Number(b.worker.token_id);
      if (id !== null && (!Number.isInteger(id) || id < 1)) throw bad('worker.token_id must be a connector key id or empty');
      if (id !== null) {
        const info = await workerInfo({ ...next, worker: { ...next.worker, token_id: id } });
        if (!info.eligible) throw bad('the scheduled worker must be an active MCP key with content.write permission');
      }
      next.worker.token_id = id; changed.push('worker.token_id');
    }
    if (b.worker.poll_times !== undefined) { const a = validTimes(b.worker.poll_times, 'poll_times'); next.worker.poll_times = a; next.claude.poll_times = a; changed.push('worker.poll_times'); }
    if (b.worker.standby_times !== undefined) { next.worker.standby_times = validTimes(b.worker.standby_times, 'standby_times'); changed.push('worker.standby_times'); }
  }
  if (b.claude) {
    if (b.claude.url !== undefined) { const u = String(b.claude.url || '').trim(); if (u && !FIRE_URL.test(u)) throw bad('the link must look like https://api.anthropic.com/v1/claude_code/routines/trig_.../fire'); next.claude.url = u || null; changed.push('claude.url'); }
    if (b.claude.token) { const t = String(b.claude.token).trim(); if (!/^sk-ant-[A-Za-z0-9_-]{16,400}$/.test(t)) throw bad('the Claude token should start with sk-ant-'); next.claude.token = seal(t); changed.push('claude.token'); }
    if (b.claude.poll_times !== undefined) { const a = validTimes(b.claude.poll_times, 'poll_times'); next.claude.poll_times = a; next.worker.poll_times = a; changed.push('claude.poll_times'); }
    if (b.claude.clear) { next.claude = { poll_times: next.claude.poll_times }; changed.push('claude.clear'); }
  }
  if (b.blog) {
    if (b.blog.clear) { next.blog = {}; changed.push('blog.clear'); } else if (b.blog.token) {
      const t = String(b.blog.token).trim().replace(/^https:\/\/blog\.nx\.sa\/mcp\//, '').replace(/\/$/, '');
      if (!/^[A-Za-z0-9_\-.~%]{12,200}$/.test(t)) throw bad('paste the blog connector link or its key');
      next.blog = { token: seal(decodeURIComponent(t)) }; changed.push('blog.token');
    }
  }
  if (b.buffer) {
    if (b.buffer.clear) { next.buffer = {}; changed.push('buffer.clear'); } else {
      let key = null;
      if (b.buffer.api_key) { key = String(b.buffer.api_key).trim(); if (key.length < 16 || /\s/.test(key)) throw bad('the Buffer key looks incomplete'); next.buffer.api_key = seal(key); changed.push('buffer.api_key'); }
      if (key || b.buffer.refresh || b.buffer.organization_id) {
        // Saving a key / refreshing channels is the owner's explicit manual action: one probe
        // is allowed through a limit pause (owner 6.178).
        let orgs; try { orgs = await bufferAccount(key || open(next.buffer.api_key), { probe: true }); } catch (e) { throw bad(e.message); }
        const want = b.buffer.organization_id || next.buffer.organization_id; const org = orgs.find(o => o.id === want) || orgs[0];
        if (!org) throw bad('this Buffer account has no organization');
        const was = new Map((next.buffer.channels || []).map(c => [c.id, c]));
        // New channels start enabled only for the three NX social accounts; never Google Business.
        Object.assign(next.buffer, { organization_id: org.id, organization: org.name, organizations: orgs.map(o => ({ id: o.id, name: o.name })), checked_at: new Date().toISOString(),
          channels: org.channels.filter(c => CHANNELS.includes(c.service)).map(c => ({ ...c, enabled: was.has(c.id) ? !!was.get(c.id).enabled : ['twitter', 'instagram', 'tiktok'].includes(c.service) })) });
        changed.push('buffer.account');
      }
      if (Array.isArray(b.buffer.enabled)) {
        const on = new Set(b.buffer.enabled.map(String)); const seen = new Set();
        for (const c of next.buffer.channels || []) { c.enabled = on.has(c.id); if (c.enabled) { if (seen.has(c.service)) throw bad(`choose one ${c.service} account`); seen.add(c.service); } }
        changed.push('buffer.channels');
      }
      if (b.buffer.queue_limit !== undefined) { const n = Number(b.buffer.queue_limit); if (!Number.isInteger(n) || n < 1 || n > 2000) throw bad('queue_limit must be 1 to 2000'); next.buffer.queue_limit = n; changed.push('buffer.queue_limit'); }
      if (b.buffer.sync !== undefined) { next.buffer.sync = validBufferSync(b.buffer.sync, bufferSyncSettings(next.buffer)); changed.push('buffer.sync'); }
    }
  }
  if (!changed.length) return present(cur, await bufferUsage());
  const previousId = workerTokenId(cur); const currentId = workerTokenId(next);
  await tx(async (db) => {
    await putSetting(db, 'content_connections', next);
    await audit(db, actor, 'settings.content_connections', { entityType: 'settings', entityId: 'content_connections', after: { changed } });
    // Explicit platform orders (owner 6.89), issued with the change itself:
    // previous executor STOP, new executor START on its stored schedule.
    // Unpinning clears the previous order: any eligible connection may pass.
    if (previousId !== currentId && previousId)
      await db.query(`UPDATE api_tokens SET pending_order=$2, order_issued_at=now(), order_acknowledged_at=NULL WHERE id=$1`,
        [previousId, currentId ? 'stop' : null]);
    if (previousId !== currentId && currentId)
      await db.query(`UPDATE api_tokens SET pending_order='start', order_issued_at=now(), order_acknowledged_at=NULL WHERE id=$1`, [currentId]);
  });
  if (previousId === currentId) return present(next, await bufferUsage());
  // Executor switch (owner 6.89): the previous assistant drops to cheap
  // standby checks on its own at its next pass; the new executor starts now
  // when it has an instant-start link, otherwise it resumes by itself at its
  // next standby check, or at once if the owner re-enables its pass task.
  const registry = await passRegistry(next);
  const nameOf = (id) => (registry.find(e => e.connection_id === id) || {}).name || null;
  let fired = false; let stopFired = false; let fireError = null;
  // Instant-linked assistants receive their order immediately through the
  // trigger link; scheduled assistants receive it at their next check-in.
  const fireOrder = async (id, text, ownLinkOnly = false) => {
    // STOP goes only through the previous assistant's own link: the legacy
    // Claude link may serve the new executor, and contradictory orders must
    // never land in the same routine. Otherwise it arrives at next check-in.
    if (ownLinkOnly && !(registry.find(e => e.connection_id === id) || {}).instant_linked) return false;
    const executor = await resolveExecutor(id, next).catch(() => null);
    if (!executor || !executor.immediate) return false;
    await fireExecutor(executor, text); return true;
  };
  if (currentId) {
    try {
      fired = await fireOrder(currentId, 'NX executor reactivated: you are now the pinned executor. Platform order: START. أنت الآن مفعّل، عالج مرورك وفق مواعيدك المعتادة المخزنة. Re-enable your scheduled pass task if you disabled it. Call get_executor_status, then claim_content_run and follow its steps. If nothing waits, stop.');
    } catch (e) { fireError = e.message.slice(0, 300); }
  }
  if (previousId && currentId) {
    try {
      stopFired = await fireOrder(previousId, 'NX executor change: you are no longer the pinned executor. Platform order: STOP. أنت موقّف، لا تكرر المرور حتى يتم تفعيلك. Call get_executor_status to acknowledge, disable your scheduled pass task immediately, and do not pass again until a START order.', true);
    } catch (e) { fireError = fireError || e.message.slice(0, 300); }
  }
  const entry = registry.find(e => e.connection_id === currentId);
  const stopNote = previousId && currentId
    ? ` صدر أمر إيقاف صريح للمساعد السابق «${nameOf(previousId)}»${stopFired ? ' ووصل إليه فوراً عبر رابط تشغيله' : ' ويصله عند فحصه القادم'}، فيوقف مهمة مروره في حسابه ولا يكرر المرور حتى يتم تفعيله.`
    : '';
  const resume = !currentId
    ? 'أُلغي تثبيت المنفّذ: أي اتصال مؤهل يستلم العمل عند مروره القادم، ولا حاجة إلى تغيير أي مهمة مجدولة.'
    : fired
      ? `صدر أمر تفعيل صريح إلى «${nameOf(currentId)}» ووصل إليه الآن عبر رابط التشغيل الفوري، فيعالج مروره وفق مواعيده المعتادة المخزنة ويستلم أي عمل منتظر.${stopNote}`
      : `صدر أمر تفعيل صريح إلى «${nameOf(currentId)}» ويصله عند فحصه القادم (مواعيد الاحتياط: ${(entry ? entry.standby_times : standbyTimes(next)).join('، ')} بتوقيت الرياض) فيعود تلقائياً وفق مواعيده المعتادة المخزنة، أو فعّل مهمة مروره المجدولة في حسابه الآن خطوة واحدة ليبدأ فوراً.${stopNote}`;
  const change = { changed: true, previous_id: previousId, current_id: currentId,
    previous_name: nameOf(previousId), current_name: nameOf(currentId), fired, stop_fired: stopFired,
    orders: { previous: previousId && currentId ? 'stop' : null, current: currentId ? 'start' : null },
    fire_error: fireError, resume };
  await tx(async (db) => {
    await audit(db, actor, 'executor.change', { entityType: 'settings', entityId: 'content_connections',
      before: { token_id: previousId, name: change.previous_name },
      after: { token_id: currentId, name: change.current_name, fired, fire_error: fireError } });
    const { emit } = require('../../core/events');
    await emit(db, 'executor.changed', { aggregateType: 'settings', aggregateId: 'content_connections',
      payload: { executor_change: change }, idempotencyKey: `executor.changed:${previousId || 0}:${currentId || 0}:${Date.now()}` });
  });
  return { ...present(next, await bufferUsage()), executor_change: change };
}
async function test(actor, what) {
  requirePerm(actor, 'content.manage');
  try {
    if (what === 'blog') { const s = await blog('blog_status'); return { ok: true, live: s.lastBuild && s.lastBuild.live, scheduled: s.lastBuild && s.lastBuild.scheduled }; }
    if (what === 'buffer') { const o = await bufferAccount(await bufferKey(), { probe: true }); return { ok: true, organizations: o.length, channels: o.reduce((n, x) => n + x.channels.length, 0) }; }
  } catch (e) { return { ok: false, error: e.message }; }
  throw bad('what must be blog or buffer');
}

module.exports = { POLL_TIMES, STANDBY_TIMES, PASS_METHODS, linked, pollTimes, standbyTimes, validTimes, workerTokenId, workerInfo, eligibleExecutors, resolveExecutor, passRegistry, registerPass, touchCheckin, touchClaim, takeOrder, ORDER_AR, raw, get, save, test, fireClaude, fireExecutor, validateInstantUrl, instantStarts, saveInstantStart, removeInstantStart, testInstantStart, blog, blogReady, BLOG_CLIENT_TYPES, blogKeys, createBlogKey, testBlogKey, updateBlogKey, revealBlogKey, revokeBlogKey, verifyBlogKey, enabledChannels, listPosts, uploadByUrl, assetStatus, createPost, editPost, deletePost, CHANNELS,
  BUFFER_SYNC_DEFAULTS, bufferSyncSettings, validBufferSync, bufferUsage, bufferGate, markBufferSync, markBufferSlot, nextPublishProbeAt, markPublishProbe, markPublishProbeFailed, riyadhDay };
