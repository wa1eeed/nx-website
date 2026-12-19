'use strict';
/* Public conversion endpoints (Spec §45, §46):
 *   POST /landing/_form/:key   lead form submission (fetch JSON, or a plain HTML form without JS)
 *   GET  /landing/_form/_code  is a typed referral code valid? ({ valid })
 *   POST /t/wa                 WhatsApp click → reference code + wa.me URL (a click, not a lead)
 * Both are same-origin only and rate limited; the visitor cookie is kept. */
const express = require('express');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const { isSiteHost } = require('../../middleware');
const TP = require('../tracking/public');
const svc = require('./service');
const T = require('../tracking/service');

const router = express.Router();
router.use(['/landing/_form', '/t/wa'], cookieParser());
const limiter = (max) => rateLimit({ windowMs: 60e3, max, standardHeaders: true, legacyHeaders: false });
const wantsJson = (req) => req.is('application/json') || /application\/json/.test(req.get('accept') || '');
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safePath = (p) => (typeof p === 'string' && /^\/(?![\/\\])[^\s\\<>"'`]{0,300}$/.test(p) ? p : null);
function refPath(req) {
  try { const u = new URL(req.get('referer') || ''); return isSiteHost(req, u.host) ? u.pathname + u.search : null; } catch (_) { return null; }
}
function page(lang, title, body, back) {
  const ar = lang !== 'en';
  return `<!doctype html><html lang="${ar ? 'ar' : 'en'}" dir="${ar ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><link rel="stylesheet" href="/assets/css/nx.css"></head>
<body style="padding:4rem 1.5rem;max-width:40rem;margin:auto"><h1 style="font-size:1.5rem">${esc(title)}</h1>${body}<p style="margin-top:2rem"><a class="btn btn-primary" href="${esc(back || '/landing/')}">${ar ? 'العودة' : 'Back'}</a></p></body></html>`;
}

// Live check for the referral code field on site forms (owner 6.34). Answers only valid true/false:
// no marketer name or status leaks, and it is rate limited like the form itself.
router.get('/landing/_form/_code', limiter(30), async (req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  try { return res.json({ valid: await T.codeIsValid(String(req.query.c || '').slice(0, 40)) }); } catch (e) { return next(e); }
});

router.post('/landing/_form/:key', limiter(20), express.json({ limit: '24kb' }), express.urlencoded({ extended: false, limit: '24kb' }), async (req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  if (!TP.sameOrigin(req)) return res.status(403).json({ ok: false, error: 'Forbidden', code: 'forbidden' });
  const b = req.body || {};
  const back = safePath(b._path) || refPath(req);
  const lang = b._lang === 'en' ? 'en' : 'ar';
  try {
    const pv = TP.privacy(req);
    let query = {};
    try { const u = new URL(back || '/', 'https://x.invalid'); query = Object.fromEntries(u.searchParams); } catch (_) {}
    const out = await svc.submitForm({
      key: req.params.key, body: b, visitorId: pv.visitorId, optedOut: pv.optedOut, ip: req.ip, ua: req.get('user-agent'), acceptLanguage: req.get('accept-language'),
      pageId: /^\d+$/.test(String(b._page || '')) ? Number(b._page) : null, path: back ? back.split('?')[0] : null, query, referrer: null, ownHost: TP.ownHost(),
      idempotencyKey: req.get('idempotency-key') || null,
    });
    await TP.setVisitorCookie(res, out.visitorId);
    if (wantsJson(req)) return res.json({ ok: true, message: out.message, redirect: out.redirect, ref: out.ref || null });
    if (out.redirect) return res.redirect(303, out.redirect);
    return res.send(page(lang, lang === 'en' ? 'Thank you' : 'شكرا لك', `<p>${esc(out.message)}</p>`, back));
  } catch (e) {
    if (!e.status || e.status >= 500) return next(e);
    if (wantsJson(req)) return res.status(e.status).json({ ok: false, error: e.message, code: e.code, ...(e.details ? { details: e.details } : {}) });
    const list = e.details && e.details.fields ? `<ul>${Object.values(e.details.fields).map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : '';
    return res.status(e.status).send(page(lang, e.message, list, back));
  }
});

router.post('/t/wa', limiter(30), express.json({ limit: '4kb' }), async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!TP.sameOrigin(req)) return res.status(403).end();
  try {
    const b = req.body || {};
    const qs = {};
    try { for (const [k, v] of new URLSearchParams(String(b.query || '').slice(0, 1500))) qs[k] = v; } catch (_) {}
    const pv = TP.privacy(req);
    const out = await svc.whatsappClick({ visitorId: pv.visitorId, optedOut: pv.optedOut, query: qs, path: String(b.path || '').slice(0, 300), ownHost: TP.ownHost(),
      pageId: Number.isInteger(b.page_id) ? b.page_id : null, message: b.message, lang: b.lang, ip: req.ip, ua: req.get('user-agent') });
    await TP.setVisitorCookie(res, out.visitorId);
    return res.json({ url: out.url, ref: out.ref });
  } catch (e) {
    if (e.status && e.status < 500) return res.status(e.status).json({ ok: false, code: e.code });
    return next(e);
  }
});

module.exports = router;
