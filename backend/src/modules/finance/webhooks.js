'use strict';
/* Payment provider webhooks (Spec §48). Provider-neutral:
 *   POST /api/hub/payments/webhooks/:provider
 *   header  X-NX-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">
 *   secret  env PAYMENT_WEBHOOK_SECRET_<PROVIDER> (uppercase); no secret = provider disabled
 *   body    { "id": "<provider event id>", "type": "payment.confirmed" | "payment.failed" | "payment.refunded",
 *             "data": { "external_reference": "...", "amount": "100.00", "refund_reference": "...", "reason": "..." } }
 * The payment record must already exist (created in /admin with the same provider +
 * external_reference, e.g. when a payment link is issued): a webhook never invents a
 * customer or opportunity. Each event id is processed once (replay-safe). Confirmation
 * runs the SAME business logic as a manual confirmation. A redirect or "thank you" page
 * is never treated as proof of payment. Provider-specific adapters can map their own
 * payload/signature to this shape later. */
const crypto = require('crypto');
const express = require('express');
const { query } = require('../../db/pool');
const { systemActor } = require('../../core/actor');
const F = require('./service');

const router = express.Router();
const TOLERANCE_S = 300;
const secretFor = (provider) => process.env[`PAYMENT_WEBHOOK_SECRET_${provider.toUpperCase()}`] || '';

function verify(provider, raw, header, now = Math.floor(Date.now() / 1000)) {
  const secret = secretFor(provider);
  if (!secret) return 'provider not configured';
  const parts = Object.fromEntries(String(header || '').split(',').map(x => x.trim().split('=')).filter(x => x.length === 2));
  const t = Number(parts.t);
  if (!t || !parts.v1) return 'missing signature';
  if (Math.abs(now - t) > TOLERANCE_S) return 'stale signature';
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  const a = Buffer.from(expected); const b = Buffer.from(String(parts.v1));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return 'bad signature';
  return null;
}

router.post('/api/hub/payments/webhooks/:provider', express.raw({ type: '*/*', limit: '256kb' }), async (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();
  if (!/^[a-z0-9_]{2,30}$/.test(provider) || provider === 'manual') return res.status(404).json({ ok: false, error: 'Not found' });
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  const bad = verify(provider, raw, req.get('x-nx-signature'));
  if (bad) return res.status(bad === 'provider not configured' ? 404 : 401).json({ ok: false, error: bad });
  let ev; try { ev = JSON.parse(raw); } catch (_) { return res.status(400).json({ ok: false, error: 'invalid JSON' }); }
  const id = String(ev.id || '').slice(0, 200); const type = String(ev.type || '');
  if (!id) return res.status(400).json({ ok: false, error: 'event id required' });
  const ins = await query(`INSERT INTO inbound_webhooks(provider, event_id, event_type, payload) VALUES ($1,$2,$3,$4) ON CONFLICT (provider, event_id) DO NOTHING RETURNING id`, [provider, id, type, ev]);
  if (!ins.rows[0]) return res.json({ ok: true, duplicate: true });
  const done = (outcome, detail) => query(`UPDATE inbound_webhooks SET outcome=$2, detail=$3 WHERE id=$1`, [ins.rows[0].id, outcome, detail ? String(detail).slice(0, 500) : null]);
  try {
    const d = ev.data || {};
    const p = (await query(`SELECT id, status FROM payment_records WHERE provider=$1 AND external_reference=$2`, [provider, String(d.external_reference || '')])).rows[0];
    if (!p) { await done('ignored', 'no payment record with this external_reference'); return res.json({ ok: true, ignored: true }); }
    const actor = systemActor(`webhook:${provider}`);
    const opts = { trustedSource: true, source: `webhook:${provider}:${id}` };
    if (type === 'payment.confirmed') await F.confirmPayment(actor, p.id, { note: `provider event ${id}` }, opts);
    else if (type === 'payment.failed') await F.failPayment(actor, p.id, { reason: d.reason || `provider event ${id}` }, opts);
    else if (type === 'payment.refunded') await F.refundPayment(actor, p.id, { amount: d.amount, reason: d.reason || `provider refund ${id}`, external_reference: d.refund_reference || id }, opts);
    else { await done('ignored', `unsupported type ${type}`); return res.json({ ok: true, ignored: true }); }
    await done('processed');
    res.json({ ok: true });
  } catch (e) {
    await done('error', e.message);
    // 4xx business errors are final (no retry storm); unexpected errors ask the provider to retry
    res.status(e.status && e.status < 500 ? 200 : 500).json({ ok: e.status && e.status < 500, error: e.message });
  }
});

module.exports = { router, verify };
