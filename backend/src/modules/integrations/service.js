'use strict';
/* Outbound webhooks (Spec §18, §53): every subscribed domain event is POSTed, signed, to
 * the endpoints the admin registers (CRM, spreadsheets, automation tools).
 *   header  X-NX-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">  (same scheme as inbound)
 *   header  X-NX-Event: <type>, X-NX-Delivery: <event id>  (receivers dedupe on the event id)
 *   body    { id, type, created_at, data }
 * Delivery runs from the outbox after the operation committed, so a slow or failing
 * receiver never blocks or loses business data; failures retry with backoff.
 * Payloads carry ids and references, never customer contact details or money secrets.
 * Only https URLs whose host resolves to a public address are accepted (no SSRF). */
const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');
const { query, tx } = require('../../db/pool');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { on } = require('../../core/events');
const { HttpError } = require('../../lib/http');

const fail = (s, m, c = 'bad_request') => { throw new HttpError(s, m, c); };
const EVENTS = ['lead.created', 'referral.registered', 'referral.successful', 'affiliate.registered', 'affiliate.approved', 'affiliate.reactivated', 'affiliate.suspended', 'affiliate.rejected', 'affiliate.closed',
  'payment.recorded', 'commission.created', 'payout.recorded', 'withdrawal.requested', 'withdrawal.approved', 'withdrawal.rejected', 'withdrawal.paid', 'withdrawal.cancelled', 'landing_page.published', 'campaign.activated', 'campaign.expired'];
const TIMEOUT_MS = 8000;

function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const x = ip.toLowerCase();
  if (x.startsWith('::ffff:')) return privateIp(x.slice(7));
  return x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80');
}
async function checkUrl(raw) {
  let u; try { u = new URL(String(raw)); } catch (_) { fail(400, 'url is not valid'); }
  if (u.protocol !== 'https:') fail(400, 'only https URLs are allowed');
  if (u.username || u.password) fail(400, 'credentials in the URL are not allowed');
  if (u.port && u.port !== '443') fail(400, 'only the default https port is allowed');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) fail(400, 'internal hosts are not allowed');
  const addrs = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => [])).map(a => a.address);
  if (!addrs.length) fail(400, 'the host does not resolve');
  if (addrs.some(privateIp)) fail(400, 'the host resolves to a private address');
  return u.toString();
}
// test hook: lets tests deliver to a local receiver without weakening the production check
let urlCheck = checkUrl;
const _setUrlCheck = (fn) => { urlCheck = fn || checkUrl; };

const present = (e) => ({ id: Number(e.id), name: e.name, url: e.url, events: e.events, active: e.active, created_by: e.created_by, created_at: e.created_at, updated_at: e.updated_at,
  ...(e.sent != null ? { sent: Number(e.sent), failed: Number(e.failed) } : {}) });
async function listEndpoints(actor) {
  requirePerm(actor, 'integrations.manage');
  const { rows } = await query(`SELECT e.*, (SELECT count(*) FROM webhook_deliveries d WHERE d.endpoint_id=e.id AND d.status='sent') AS sent,
    (SELECT count(*) FROM webhook_deliveries d WHERE d.endpoint_id=e.id AND d.status='failed') AS failed FROM webhook_endpoints e ORDER BY e.id`);
  return { items: rows.map(present), events: EVENTS };
}
async function saveEndpoint(actor, id, input = {}) {
  requirePerm(actor, 'integrations.manage');
  const name = String(input.name || '').trim().slice(0, 120);
  return tx(async (db) => {
    const prev = id ? (await db.query('SELECT * FROM webhook_endpoints WHERE id=$1', [Number(id) || 0])).rows[0] : null;
    if (id && !prev) fail(404, 'endpoint not found', 'not_found');
    const next = { name: name || (prev && prev.name), url: input.url !== undefined ? await urlCheck(input.url) : prev && prev.url,
      events: input.events !== undefined ? [...new Set((input.events || []).map(String))] : prev && prev.events, active: input.active !== undefined ? !!input.active : prev ? prev.active : true };
    if (!next.name) fail(400, 'name is required');
    if (!next.url) fail(400, 'url is required');
    if (!next.events || !next.events.length) fail(400, 'choose at least one event');
    const bad = next.events.filter(e => !EVENTS.includes(e)); if (bad.length) fail(400, `unknown event ${bad.join(', ')}`);
    let secret = null; let row;
    if (prev) {
      if (input.rotate_secret) secret = 'whsec_' + crypto.randomBytes(24).toString('base64url');
      row = (await db.query(`UPDATE webhook_endpoints SET name=$2, url=$3, events=$4, active=$5, secret=COALESCE($6, secret), updated_at=now() WHERE id=$1 RETURNING *`,
        [prev.id, next.name, next.url, next.events, next.active, secret])).rows[0];
    } else {
      secret = 'whsec_' + crypto.randomBytes(24).toString('base64url');
      row = (await db.query(`INSERT INTO webhook_endpoints(name, url, secret, events, active, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [next.name, next.url, secret, next.events, next.active, actor.label])).rows[0];
    }
    await audit(db, actor, prev ? 'webhook.update' : 'webhook.create', { entityType: 'webhook_endpoint', entityId: row.id, before: prev && { url: prev.url, events: prev.events, active: prev.active }, after: { ...next, secret_rotated: !!secret } });
    // the secret is returned once (creation / rotation) and never again
    return { ...present(row), ...(secret ? { secret } : {}) };
  });
}
async function deleteEndpoint(actor, id) {
  requirePerm(actor, 'integrations.manage');
  return tx(async (db) => {
    const e = (await db.query('DELETE FROM webhook_endpoints WHERE id=$1 RETURNING *', [Number(id) || 0])).rows[0];
    if (!e) fail(404, 'endpoint not found', 'not_found');
    await audit(db, actor, 'webhook.delete', { entityType: 'webhook_endpoint', entityId: e.id, before: { url: e.url, events: e.events } });
    return { ok: true };
  });
}
async function listDeliveries(actor, id) {
  requirePerm(actor, 'integrations.manage');
  const { rows } = await query(`SELECT id, event_id, event_type, status, attempts, response_code, last_error, sent_at, created_at FROM webhook_deliveries WHERE endpoint_id=$1 ORDER BY id DESC LIMIT 100`, [Number(id) || 0]);
  return { items: rows.map(r => ({ ...r, id: Number(r.id) })) };
}

function sign(secret, body, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
}
async function post(endpoint, ev) {
  const body = JSON.stringify({ id: ev.id, type: ev.type, created_at: ev.occurred_at || ev.created_at, data: ev.payload || {} });
  await urlCheck(endpoint.url); // re-check at send time (DNS may have changed)
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(endpoint.url, { method: 'POST', redirect: 'manual', signal: ctl.signal,
      headers: { 'content-type': 'application/json', 'user-agent': 'NX-Hub-Webhooks/1', 'x-nx-event': ev.type, 'x-nx-delivery': String(ev.id), 'x-nx-signature': sign(endpoint.secret, body) }, body });
    return { ok: r.status >= 200 && r.status < 300, code: r.status };
  } catch (e) { return { ok: false, code: null, error: e.name === 'AbortError' ? 'timeout' : e.message }; } finally { clearTimeout(timer); }
}
async function deliver(ev) {
  const eps = (await query(`SELECT * FROM webhook_endpoints WHERE active AND $1 = ANY(events)`, [ev.type])).rows;
  let failed = null;
  for (const ep of eps) {
    const d = (await query(`INSERT INTO webhook_deliveries(endpoint_id, event_id, event_type) VALUES ($1,$2,$3) ON CONFLICT (endpoint_id, event_id) DO UPDATE SET attempts=webhook_deliveries.attempts RETURNING *`, [ep.id, ev.id, ev.type])).rows[0];
    if (d.status === 'sent') continue;
    let r; try { r = await post(ep, ev); } catch (e) { r = { ok: false, error: e.message }; }
    await query(`UPDATE webhook_deliveries SET status=$2, attempts=attempts+1, response_code=$3, last_error=$4, sent_at=CASE WHEN $2='sent' THEN now() END WHERE id=$1`,
      [d.id, r.ok ? 'sent' : 'failed', r.code || null, r.ok ? null : String(r.error || `HTTP ${r.code}`).slice(0, 300)]);
    if (!r.ok) failed = new Error(`webhook ${ep.id} failed`);
  }
  if (failed) throw failed; // outbox retries; endpoints already sent are skipped
}
for (const t of EVENTS) on(t, 'webhooks', deliver);

async function sendTest(actor, id) {
  requirePerm(actor, 'integrations.manage');
  const ep = (await query('SELECT * FROM webhook_endpoints WHERE id=$1', [Number(id) || 0])).rows[0];
  if (!ep) fail(404, 'endpoint not found', 'not_found');
  const r = await post(ep, { id: crypto.randomUUID(), type: 'test.ping', created_at: new Date().toISOString(), payload: { message: 'NX Hub webhook test' } });
  return { ok: r.ok, response_code: r.code || null, error: r.ok ? null : r.error || `HTTP ${r.code}` };
}
module.exports = { EVENTS, listEndpoints, saveEndpoint, deleteEndpoint, listDeliveries, sendTest, sign, privateIp, checkUrl, _setUrlCheck };
