'use strict';
/* Tap Payments (https://developers.tap.company) — hosted payment links for pending
 * payment records, verified webhooks, and the customer return page.
 *
 *  Settings (settings key `tap`, secrets sealed at rest, managed in /admin → Settings → Payments):
 *    mode 'test' | 'live', and per mode: public_key, secret_key (sk_test_… / sk_live_…).
 *  Create:   POST {TAP_API_BASE}/charges  (Bearer secret key, source src_all = Tap hosted page)
 *  Webhook:  POST /api/hub/payments/webhooks/tap — header `hashstring` = HMAC-SHA256(secret key,
 *            x_id…x_amount…x_currency…x_gateway_reference…x_payment_reference…x_status…x_created…).
 *            The charge is then re-read from Tap (GET /charges/{id}) and that answer is what counts.
 *  Return:   GET /pay/return?tap_id=chg_… — tells the customer what happened; never proof of payment.
 *
 *  Live CAPTURED with the exact amount and currency confirms the payment through the same
 *  business logic as a finance user. Test-mode charges are recorded but never confirm a
 *  payment (no commission can come from a test card). */
const crypto = require('crypto');
const express = require('express');
const { query, tx } = require('../../db/pool');
const { requirePerm, systemActor } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { getSetting, putSetting } = require('../../core/settings');
const { seal, open, describe } = require('../../core/secrets');
const { HttpError } = require('../../lib/http');
const F = require('./service');

const fail = (s, m, c = 'bad_request') => { throw new HttpError(s, m, c); };
const apiBase = () => (process.env.TAP_API_BASE || 'https://api.tap.company/v2').replace(/\/$/, '');
const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
const THREE_DECIMALS = new Set(['BHD', 'KWD', 'OMR', 'JOD']);
const fmtAmount = (amount, currency) => Number(amount).toFixed(THREE_DECIMALS.has(String(currency).toUpperCase()) ? 3 : 2);
const KEY_RE = { test: { public_key: /^pk_test_[A-Za-z0-9]{8,120}$/, secret_key: /^sk_test_[A-Za-z0-9]{8,120}$/ }, live: { public_key: /^pk_live_[A-Za-z0-9]{8,120}$/, secret_key: /^sk_live_[A-Za-z0-9]{8,120}$/ } };
const FAILED = new Set(['FAILED', 'DECLINED', 'CANCELLED', 'ABANDONED', 'VOID', 'TIMEDOUT', 'RESTRICTED', 'UNKNOWN', 'REVERSED']);

async function raw(db = { query }) { return getSetting(db, 'tap'); }
function present(s) {
  const side = (m) => ({ public_key: (s[m] && s[m].public_key) || '', secret_key: describe(s[m] && s[m].secret_key) });
  const ready = (m) => !!(s[m] && s[m].public_key && open(s[m].secret_key));
  return { enabled: !!s.enabled, mode: s.mode === 'live' ? 'live' : 'test', test: side('test'), live: side('live'), ready: { test: ready('test'), live: ready('live') },
    webhook_url: `${siteUrl()}/api/hub/payments/webhooks/tap`, return_url: `${siteUrl()}/pay/return`, updated_at: s.updated_at || null, updated_by: s.updated_by || null };
}
async function getConfig(actor) { requirePerm(actor, 'settings.manage'); return present(await raw()); }
async function saveConfig(actor, input = {}) {
  requirePerm(actor, 'settings.manage');
  return tx(async (db) => {
    const cur = await raw(db);
    const next = { enabled: input.enabled === undefined ? !!cur.enabled : !!input.enabled, mode: input.mode === undefined ? (cur.mode || 'test') : input.mode,
      test: { ...(cur.test || {}) }, live: { ...(cur.live || {}) } };
    if (!['test', 'live'].includes(next.mode)) fail(400, 'mode must be test or live');
    for (const m of ['test', 'live']) {
      const v = input[m] || {};
      if (v.public_key !== undefined) { const k = String(v.public_key || '').trim(); if (k && !KEY_RE[m].public_key.test(k)) fail(400, `${m} public key must start with pk_${m}_`); next[m].public_key = k; }
      if (v.secret_key !== undefined && v.secret_key !== '') { const k = String(v.secret_key).trim(); if (!KEY_RE[m].secret_key.test(k)) fail(400, `${m} secret key must start with sk_${m}_`); next[m].secret_key = seal(k); }
      if (v.clear_secret) next[m].secret_key = null;
    }
    if (next.enabled) {
      const s = next[next.mode];
      if (!s.public_key || !open(s.secret_key)) fail(400, `add the ${next.mode} keys before enabling payments in ${next.mode} mode`);
    }
    next.updated_at = new Date().toISOString(); next.updated_by = actor.label;
    await putSetting(db, 'tap', next);
    await audit(db, actor, 'settings.tap', { entityType: 'settings', entityId: 'tap', before: { enabled: !!cur.enabled, mode: cur.mode || 'test' }, after: { enabled: next.enabled, mode: next.mode,
      keys_changed: ['test', 'live'].filter(m => input[m] && (input[m].secret_key || input[m].public_key !== undefined || input[m].clear_secret)) } });
    return present(next);
  });
}

async function tapFetch(secret, method, path, body) {
  const r = await fetch(apiBase() + path, { method, signal: AbortSignal.timeout(20000),
    headers: { authorization: `Bearer ${secret}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch (_) {}
  if (!r.ok) {
    const msg = (j.errors && j.errors[0] && (j.errors[0].description || j.errors[0].code)) || j.message || `HTTP ${r.status}`;
    fail(r.status >= 500 ? 502 : 400, `Tap: ${msg}`, 'gateway_error');
  }
  return j;
}
// Saudi mobile numbers only (05XXXXXXXX, 9665XXXXXXXX); anything else is left to the hosted page.
const saPhone = (d) => { const m = /^(?:966|0)?(5\d{8})$/.exec(d); return m ? m[1] : null; };
const secretOf = (s, mode) => open(s[mode] && s[mode].secret_key);

/** Issue a Tap hosted payment link for a pending payment record. */
async function createCharge(actor, paymentId, { lang } = {}) {
  requirePerm(actor, 'payments.record');
  const s = await raw();
  if (!s.enabled) fail(400, 'Tap payments are not enabled (Settings → Payments)');
  const mode = s.mode === 'live' ? 'live' : 'test';
  const secret = secretOf(s, mode); if (!secret) fail(400, `Tap ${mode} secret key is missing`);
  const p = (await query(`SELECT p.*, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone FROM payment_records p JOIN customers c ON c.id=p.customer_id WHERE p.id=$1`, [Number(paymentId) || 0])).rows[0];
  if (!p) fail(404, 'payment not found', 'not_found');
  if (p.status !== 'pending') fail(409, 'payment links are only issued for pending payments', 'conflict');
  if (!p.customer_email) fail(400, 'the customer needs an email address for a Tap payment link');
  const [first, ...rest] = String(p.customer_name || 'Customer').trim().split(/\s+/);
  const phone = String(p.customer_phone || '').replace(/\D/g, '');
  const body = {
    amount: Number(p.amount), currency: p.currency, threeDSecure: true, save_card: false,
    description: `NX Solutions ${p.ref}${p.invoice_ref ? ` · ${p.invoice_ref}` : ''}`.slice(0, 200),
    customer: { first_name: first.slice(0, 60), last_name: rest.join(' ').slice(0, 60) || undefined, email: p.customer_email,
      ...(saPhone(phone) ? { phone: { country_code: '966', number: saPhone(phone) } } : {}) },
    source: { id: 'src_all' },
    reference: { transaction: p.ref, order: p.ref },
    metadata: { payment_ref: p.ref, hub: 'nx' },
    redirect: { url: `${siteUrl()}/pay/return${lang === 'en' ? '?lang=en' : ''}` },
    post: { url: `${siteUrl()}/api/hub/payments/webhooks/tap` },
  };
  const ch = await tapFetch(secret, 'POST', '/charges', body);
  if (!ch.id || !ch.transaction || !ch.transaction.url) fail(502, 'Tap did not return a payment link', 'gateway_error');
  return tx(async (db) => {
    const row = (await db.query(`INSERT INTO gateway_charges(payment_id, provider, mode, charge_id, status, amount, currency, payment_url, created_by, last_payload)
      VALUES ($1,'tap',$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [p.id, mode, ch.id, ch.status || 'INITIATED', String(p.amount), p.currency, ch.transaction.url, actor.label, ch])).rows[0];
    await db.query(`INSERT INTO payment_history(payment_id, action, from_status, to_status, detail, actor_label) VALUES ($1,'gateway_link',NULL,NULL,$2,$3)`,
      [p.id, { provider: 'tap', mode, charge_id: ch.id }, actor.label]);
    await audit(db, actor, 'payment.gateway_link', { entityType: 'payment', entityId: p.id, after: { provider: 'tap', mode, charge_id: ch.id } });
    return presentCharge(row);
  });
}
const presentCharge = (c) => ({ id: Number(c.id), provider: c.provider, mode: c.mode, charge_id: c.charge_id, status: c.status, amount: c.amount, currency: c.currency,
  payment_url: c.payment_url, created_by: c.created_by, created_at: c.created_at, updated_at: c.updated_at });
async function listCharges(actor, paymentId) {
  requirePerm(actor, 'payments.read');
  return { items: (await query('SELECT * FROM gateway_charges WHERE payment_id=$1 ORDER BY id DESC', [Number(paymentId) || 0])).rows.map(presentCharge) };
}

function hashString(c) {
  const ref = c.reference || {};
  return `x_id${c.id}x_amount${fmtAmount(c.amount, c.currency)}x_currency${c.currency}x_gateway_reference${ref.gateway || ''}x_payment_reference${ref.payment || ''}x_status${c.status}x_created${(c.transaction && c.transaction.created) || ''}`;
}
function validHash(c, header, secret) {
  if (!secret || !header) return false;
  const a = Buffer.from(crypto.createHmac('sha256', secret).update(hashString(c)).digest('hex'));
  const b = Buffer.from(String(header));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Apply the gateway's (re-read) charge to our records. Returns an outcome string. */
async function applyCharge(row, ch, source) {
  const status = String(ch.status || '').toUpperCase();
  await query(`UPDATE gateway_charges SET status=$2, last_payload=$3, updated_at=now() WHERE id=$1`, [row.id, status, ch]);
  const p = (await query('SELECT id, status, amount, currency FROM payment_records WHERE id=$1', [row.payment_id])).rows[0];
  const actor = systemActor('webhook:tap');
  const note = (action, detail) => query(`INSERT INTO payment_history(payment_id, action, from_status, to_status, detail, actor_label) VALUES ($1,$2,NULL,NULL,$3,$4)`, [row.payment_id, action, detail, actor.label]);
  if (status === 'CAPTURED') {
    if (row.mode !== 'live') { await note('gateway_test_captured', { charge_id: row.charge_id, note: 'test mode: recorded only, the payment is not confirmed' }); return 'test_captured'; }
    if (p.status !== 'pending') return 'already_' + p.status;
    if (fmtAmount(ch.amount, ch.currency) !== fmtAmount(p.amount, p.currency) || String(ch.currency).toUpperCase() !== p.currency) {
      await note('gateway_mismatch', { charge_id: row.charge_id, charged: `${ch.amount} ${ch.currency}`, expected: `${p.amount} ${p.currency}` }); return 'amount_mismatch';
    }
    await query(`UPDATE payment_records SET provider='tap', external_reference=$2, method='payment_gateway', updated_at=now() WHERE id=$1 AND status='pending' AND (external_reference IS NULL OR external_reference=$2)`, [p.id, row.charge_id]);
    await F.confirmPayment(actor, p.id, { note: `Tap charge ${row.charge_id} captured` }, { trustedSource: true, source });
    return 'confirmed';
  }
  if (FAILED.has(status)) { await note('gateway_failed', { charge_id: row.charge_id, status, mode: row.mode }); return 'failed'; }
  return 'status_' + status.toLowerCase();
}

const router = express.Router();
router.post('/api/hub/payments/webhooks/tap', express.json({ limit: '256kb' }), async (req, res) => {
  const body = req.body || {};
  const id = String(body.id || '');
  if (!/^chg_[A-Za-z0-9]{6,80}$/.test(id)) return res.status(400).json({ ok: false, error: 'charge id required' });
  const row = (await query(`SELECT * FROM gateway_charges WHERE provider='tap' AND charge_id=$1`, [id])).rows[0];
  if (!row) return res.status(200).json({ ok: true, ignored: true }); // not one of ours: acknowledge, do nothing
  const s = await raw(); const secret = secretOf(s, row.mode);
  if (!validHash(body, req.get('hashstring'), secret)) return res.status(401).json({ ok: false, error: 'bad signature' });
  let fresh;
  try {
    fresh = await tapFetch(secret, 'GET', `/charges/${encodeURIComponent(id)}`); // the gateway's own answer, not the posted body
    if (fresh.id !== id) throw new Error('charge lookup mismatch');
  } catch (e) { return res.status(502).json({ ok: false, error: e.message }); } // Tap retries later
  // One processing per charge state as Tap reports it (a forged or early post cannot burn the real one).
  const eventId = `${id}:${String(fresh.status || '').toUpperCase()}`;
  const ins = await query(`INSERT INTO inbound_webhooks(provider, event_id, event_type, payload) VALUES ('tap',$1,$2,$3) ON CONFLICT (provider, event_id) DO NOTHING RETURNING id`, [eventId, `charge.${String(fresh.status || '').toLowerCase()}`, body]);
  if (!ins.rows[0]) return res.json({ ok: true, duplicate: true });
  const done = (outcome, detail) => query(`UPDATE inbound_webhooks SET outcome=$2, detail=$3 WHERE id=$1`, [ins.rows[0].id, outcome, detail ? String(detail).slice(0, 500) : null]);
  try {
    const outcome = await applyCharge(row, fresh, `webhook:tap:${eventId}`);
    await done(outcome === 'confirmed' || outcome === 'test_captured' || outcome === 'failed' ? 'processed' : 'ignored', outcome);
    res.json({ ok: true, outcome });
  } catch (e) {
    await done('error', e.message);
    res.status(e.status && e.status < 500 ? 200 : 500).json({ ok: false, error: e.message });
  }
});

module.exports = { router, getConfig, saveConfig, createCharge, listCharges, hashString, validHash, applyCharge, tapFetch, raw, secretOf, fmtAmount };
