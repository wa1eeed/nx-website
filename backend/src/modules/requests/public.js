'use strict';
/* POST /api/hub/webhooks/resend: Resend Inbound (event email.received) for customer replies to
 * request emails. Raw body for the Svix signature (secret in /admin → الإعدادات → البريد,
 * sealed; RESEND_INBOUND_SECRET as env fallback). Unsigned or badly signed calls get 401. */
const express = require('express');
const rateLimit = require('express-rate-limit');
const RQ = require('./service');

const router = express.Router();
router.post('/api/hub/webhooks/resend', rateLimit({ windowMs: 60e3, max: 120, standardHeaders: true, legacyHeaders: false }),
  express.raw({ type: '*/*', limit: '256kb' }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const out = await RQ.inbound(req.headers, Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '');
      return res.status(out.status).json({ ok: out.status === 200, outcome: out.outcome || null });
    } catch (e) {
      console.error('[requests] inbound email failed:', e.message);
      return res.status(500).json({ ok: false });   // Resend retries
    }
  });
module.exports = router;
