'use strict';
const MU = require('../../core/media-url');
/* Affiliate program public routes (Spec §34–§37; D-14 paths on nx.sa):
 *   /affiliate/ , /affiliate/en/            program page (SSR, indexable)
 *   /affiliate/terms/ , /affiliate/en/terms/ current terms version
 *   /affiliate/register|login|forgot|reset  account pages (portal script)
 *   /affiliate/verify?token=                 email verification (no JS needed)
 *   /affiliate/dashboard                     affiliate portal (signed in)
 *   /api/aff/*                               portal API, session cookie nx_aff (scope affiliate)
 * Staff sessions (nx_hub) never open the portal and affiliate sessions never open /admin. */
const express = require('express');
const siteShell = require('../../core/site-shell');
const fs = require('fs');
const path = require('path');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const config = require('../../config');
const users = require('../../core/users');
const { HttpError } = require('../../lib/http');
const A = require('./service');
const P = require('./page');
const TP = require('../tracking/public');
const { esc } = require('../landing/html');

const router = express.Router({ strict: true });
const COOKIE = 'nx_aff';
router.use(['/affiliate', '/api/aff'], cookieParser());
const ASSETS = path.join(__dirname, 'assets');
const langOf = (req) => (req.query.lang === 'en' ? 'en' : 'ar');
const htmlHeaders = { 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
const appHeaders = { ...htmlHeaders, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' https: data:; media-src 'self' https://media.nx.sa https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" };

router.get('/affiliate', (req, res) => res.redirect(301, '/affiliate/'));
router.get('/affiliate/en', (req, res) => res.redirect(301, '/affiliate/en/'));
router.get(['/affiliate/', '/affiliate/en/'], async (req, res, next) => {
  try { res.set({ ...htmlHeaders, 'Cache-Control': 'no-cache' /* owner 6.143: offer edits show immediately */ }).send(MU.rewrite(await P.renderProgram(req.path.startsWith('/affiliate/en') ? 'en' : 'ar'))); } catch (e) { next(e); }
});
router.get(['/affiliate/terms/', '/affiliate/en/terms/'], async (req, res, next) => {
  try { res.set({ ...htmlHeaders, 'Cache-Control': 'public, max-age=60' }).send(await P.renderTerms(req.path.startsWith('/affiliate/en') ? 'en' : 'ar')); } catch (e) { next(e); }
});
router.get(/^\/affiliate\/_preview\/([A-Za-z0-9_-]{20,64})\/(en\/)?$/, async (req, res, next) => {
  try {
    const content = await A.draftForPreview(req.params[0]);
    if (!content) return res.status(404).set({ ...htmlHeaders, 'X-Robots-Tag': 'noindex' }).send('Preview link expired or not found.');
    res.set({ ...htmlHeaders, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }).send(MU.rewrite(await P.renderProgram(req.params[1] ? 'en' : 'ar', { content, preview: true })));
  } catch (e) { next(e); }
});
router.get('/affiliate/_a/:file', (req, res) => {
  const t = { 'affiliate.js': 'text/javascript; charset=utf-8', 'affiliate.css': 'text/css; charset=utf-8' }[req.params.file];
  if (!t) return res.status(404).end();
  res.set({ 'Content-Type': t, 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' }).send(fs.readFileSync(path.join(ASSETS, req.params.file)));
});

const TITLES = { register: ['التقديم على برنامج التسويق بالعمولة', 'Apply to the affiliate program'], login: ['دخول المسوقين', 'Affiliate sign in'],
  forgot: ['استعادة كلمة المرور', 'Forgot password'], reset: ['كلمة مرور جديدة', 'New password'], dashboard: ['لوحة المسوق', 'Affiliate dashboard'],
  verify: ['تأكيد البريد الإلكتروني', 'Email confirmation'] };
const { LPX_FONTS, pageCss } = require('../landing/render');
// Asset version is a content fingerprint (owner 6.116): any affiliate.js/css
// change busts browser cache automatically, no manual bump to forget.
const AUTH_V = (() => { const h = require('crypto').createHash('sha256');
  for (const f of ['affiliate.js', 'affiliate.css']) h.update(fs.readFileSync(path.join(ASSETS, f)));
  return h.digest('hex').slice(0, 12); })();
// Account pages (register, sign in, recovery) use the campaign design system in a split layout
// (owner 6.24); the dashboard keeps the site header and footer.
function appPage(view, L, extra = '') {
  const [ar, en] = TITLES[view];
  const title = L === 'en' ? en : ar;
  const head = `<!doctype html><html lang="${L}" dir="${L === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · NX Solutions</title><meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#050B18">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>`;
  const root = `<div id="aff" data-view="${view}" data-lang="${L}"${extra}><p class="aff-boot">${L === 'en' ? 'Loading…' : 'جار التحميل…'}</p></div>
<noscript><p class="aff-boot">${L === 'en' ? 'Please enable JavaScript to use the affiliate portal.' : 'فعّل JavaScript لاستخدام بوابة المسوقين.'}</p></noscript>`;
  if (view !== 'dashboard') {
    return `${head}${LPX_FONTS}${pageCss()}<link rel="stylesheet" href="/affiliate/_a/affiliate.css?v=${AUTH_V}"><link rel="icon" type="image/png" href="/assets/images/favicon.png"></head>
<body class="lpx lp-anim lpx-auth">${root}
<script src="/affiliate/_a/affiliate.js?v=${AUTH_V}" defer></script></body></html>`;
  }
  // The site header/footer; no analytics on these private pages. The other language keeps the view.
  const site = siteShell.chrome(L, { switchTo: `/affiliate/${view}${L === 'en' ? '' : '?lang=en'}`, analytics: false });
  return `${head}${site.head}<link rel="stylesheet" href="/affiliate/_a/affiliate.css?v=${AUTH_V}"><link rel="icon" type="image/png" href="/assets/images/favicon.png"></head>
<body class="aff-site">${site.bodyOpen}<div class="aff-wrap">${root}</div>
${site.footer}
${site.script}
<script src="/affiliate/_a/affiliate.js?v=${AUTH_V}" defer></script></body></html>`;
}
// '/affiliate/login/' (trailing slash) is a common hand-typed form: redirect, keeping the query.
router.get(/^\/affiliate\/(register|login|forgot|dashboard|reset)\/$/, (req, res) => {
  const q = req.originalUrl.indexOf('?');
  res.redirect(301, req.path.slice(0, -1) + (q >= 0 ? req.originalUrl.slice(q) : ''));
});
for (const view of ['register', 'login', 'forgot', 'dashboard']) {
  router.get(`/affiliate/${view}`, (req, res) => res.set(appHeaders).send(appPage(view, langOf(req))));
}
router.get('/affiliate/reset', (req, res) => res.set(appHeaders).send(appPage('reset', langOf(req), ` data-token="${esc(String(req.query.token || '').slice(0, 100))}"`)));
router.get('/affiliate/verify', async (req, res) => {
  res.set(appHeaders);
  let L = langOf(req);
  try {
    const r = await A.verifyEmail(String(req.query.token || ''));
    L = r.lang || L;
    // owner 6.24: the confirmation link signs the applicant in and opens the dashboard
    const token = r.userId ? await A.signInFromVerify(r.userId, req.ip, req.get('user-agent')) : null;
    if (token) {
      res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.secureCookies, path: '/', maxAge: users.SESSION_DAYS * 864e5 });
      return res.redirect(303, `/affiliate/dashboard?welcome=1${L === 'en' ? '&lang=en' : ''}`);
    }
    return res.redirect(303, `/affiliate/login${L === 'en' ? '?lang=en' : ''}`);
  } catch (e) {
    res.status(400).send(appPage('verify', L, ' data-state="invalid"'));
  }
});

// ---------------- API ----------------
const api = express.Router();
api.use(express.json({ limit: '16kb' }));
api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); if (req.method !== 'GET' && !TP.sameOrigin(req)) return res.status(403).json({ ok: false, error: 'Forbidden', code: 'forbidden' }); next(); });
const J = (fn) => async (req, res, next) => { try { res.json(await fn(req, res)); } catch (e) { next(e); } };
const authLimiter = rateLimit({ windowMs: 15 * 60e3, max: 20, standardHeaders: true, legacyHeaders: false });
// Recovery has its own per-IP bucket (owner 6.122) so forgot/reset/resend
// abuse cannot lock a marketer out of sign-in, and vice versa. The service
// adds a per-account throttle for reset links.
const recoveryLimiter = rateLimit({ windowMs: 15 * 60e3, max: 20, standardHeaders: true, legacyHeaders: false });

api.post('/register', authLimiter, J((req) => A.register(req.body || {})));
api.post('/login', authLimiter, J(async (req, res) => {
  const b = req.body || {};
  const { token, user } = await users.login(String(b.email || ''), String(b.password || ''), req.ip, 'affiliate');
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: config.secureCookies, path: '/', maxAge: users.SESSION_DAYS * 864e5 });
  return { ok: true, lang: user.lang };
}));
api.post('/resend', recoveryLimiter, J((req) => A.resendVerification((req.body || {}).email, (req.body || {}).lang)));
api.post('/forgot', recoveryLimiter, J((req) => A.requestReset((req.body || {}).email, (req.body || {}).lang)));
api.post('/reset', recoveryLimiter, J((req) => A.resetPassword((req.body || {}).token, (req.body || {}).password, (req.body || {}).lang)));
api.get('/terms', J(async () => { const t = await A.currentTerms(); return t ? { version: t.version, ar: t.lang_ar, en: t.lang_en } : null; }));
api.get('/options', J(async (req) => {
  const st = await A.programSettings();
  const pol = (await require('../../db/pool').query('SELECT window_days FROM attribution_policies WHERE is_current')).rows[0];
  const GEO = require('../../core/geo');
  // owner 6.26: the country and dialling code start on the visitor's country (local IP lookup)
  return { channels: A.CHANNELS, account_types: st.allow_account_types, attribution_days: pol ? Number(pol.window_days) : null,
    approval_mode: st.approval_mode, countries: GEO.COUNTRIES, geo: await GEO.geoOf(req.ip) };
}));

api.use(async (req, res, next) => {
  try {
    const u = await users.sessionUser(req.cookies[COOKIE], 'affiliate');
    if (!u) throw new HttpError(401, 'Sign in required', 'unauthorized');
    req.affUser = u; next();
  } catch (e) { next(e); }
});
api.post('/logout', J(async (req, res) => { await users.logout(req.cookies[COOKIE]); res.clearCookie(COOKIE, { path: '/' }); return { ok: true }; }));
api.get('/me', J((req) => A.portalMe(req.affUser.id)));
api.get('/overview', J((req) => A.portalOverview(req.affUser.id, req.query)));
api.get('/library', J((req) => A.portalLibrary(req.affUser.id, req.query.lang)));
api.get('/links', J((req) => A.portalLinks(req.affUser.id)));
api.post('/links', J((req) => A.portalCreateLink(req.affUser.id, req.body || {})));
api.patch('/links/:id', J((req) => A.portalSetLinkStatus(req.affUser.id, req.params.id, (req.body || {}).status)));
api.get('/commissions', J((req) => A.portalCommissions(req.affUser.id)));
api.get('/wallet', J((req) => A.portalWallet(req.affUser.id)));
api.put('/wallet', J((req) => A.portalSavePayoutDetails(req.affUser.id, req.body || {})));
api.put('/wallet/payout-details', J((req) => A.portalSavePayoutDetails(req.affUser.id, req.body || {})));
api.post('/withdrawals', J((req) => A.portalCreateWithdrawal(req.affUser.id, req.body || {})));
api.post('/withdrawals/:id/cancel', J((req) => A.portalCancelWithdrawal(req.affUser.id, req.params.id)));
api.get('/referrals', J((req) => A.portalReferrals(req.affUser.id)));
api.patch('/profile', J((req) => A.portalUpdateProfile(req.affUser.id, req.body || {})));
api.get('/contract', J((req) => A.portalContract(req.affUser.id)));
api.post('/contract/sign', J((req) => A.portalSignContract(req.affUser.id, req.body || {}, { ip: req.ip, userAgent: req.get('user-agent') })));
api.post('/password', J((req) => A.portalChangePassword(req.affUser.id, req.body || {}, req.cookies[COOKIE])));
api.use((err, req, res, _next) => {
  const status = err.status && err.status < 600 ? err.status : 500;
  if (status >= 500) console.error('[aff]', err);
  res.status(status).json({ ok: false, error: status >= 500 ? 'Server error' : err.message, code: err.code || 'error', ...(err.details && status < 500 ? { details: err.details } : {}) });
});
router.use('/api/aff', api);

module.exports = router;
