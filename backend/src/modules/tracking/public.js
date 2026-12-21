'use strict';
/* Public tracking endpoints (Spec §39–§41, §52, §55):
 *   GET  /go/:code   branded short link → 302 to a site path (server-side attribution)
 *   POST /t/e        first-party beacon from landing pages (page views, CTA clicks)
 * Visitor id lives in the first-party cookie nx_vid. Visitors who opted out
 * (cookie nx_track=0) or send Global Privacy Control get no id and no attribution. */
const express = require('express');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const { isSiteHost } = require('../../middleware');
const config = require('../../config');
const { query } = require('../../db/pool');
const T = require('./service');
const users = require('../../core/users');

const VID = 'nx_vid';
const router = express.Router();
router.use(cookieParser());

function privacy(req) {
  return { optedOut: req.cookies.nx_track === '0' || req.get('sec-gpc') === '1', visitorId: T.isUuid(req.cookies[VID]) ? req.cookies[VID] : null };
}
async function setVisitorCookie(res, visitorId) {
  if (!visitorId) return;
  const st = await T.trackingSettings();
  res.cookie(VID, visitorId, { httpOnly: true, sameSite: 'lax', secure: config.secureCookies, path: '/', maxAge: st.visitor_cookie_days * 864e5 });
}
async function sessionUserId(req) {
  // signed-in staff or affiliate (portal) — used for the self-referral check (§52)
  try { const u = (await users.sessionUser(req.cookies.nx_hub)) || (await users.sessionUser(req.cookies.nx_aff, 'affiliate')); return u ? u.id : null; } catch (_) { return null; }
}
const ownHost = () => { try { return new URL(process.env.SITE_URL || 'https://nx.sa').hostname; } catch (_) { return 'nx.sa'; } };
// A real top-level navigation (not an <img>/<iframe>/fetch used for cookie stuffing §52).
const isNavigation = (req) => { const d = req.get('sec-fetch-dest'); return !d || d === 'document'; };

// Social/messaging preview crawlers: /go is disallowed in robots.txt and sent
// with X-Robots-Tag noindex, so several platforms drop the preview image when
// a tracked short link is shared. For a preview crawler only, answer with the
// destination landing page's own Open Graph tags (canonical = the clean page
// URL) plus a refresh to the tracked destination. Humans still get the 302
// with attribution; crawlers never attribute (bot outcome in tracking).
const PREVIEW_UA = /facebookexternalhit|facebot|twitterbot|whatsapp|telegrambot|linkedinbot|slackbot|discordbot|embedly|pinterest|skypeuripreview/i;
const escAttr = (v) => String(v || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
async function previewHtml(dest, target) {
  const m = /^\/landing\/([a-z0-9-]+)\/?$/.exec(dest || '');
  if (!m) return null;
  const row = (await query(`SELECT slug, lang, published_snapshot AS doc FROM landing_pages
    WHERE slug=$1 AND status='published' AND visibility='public' AND published_snapshot IS NOT NULL`, [m[1]])).rows[0];
  if (!row) return null;
  const doc = row.doc || {}; const social = doc.social || {}; const seo = doc.seo || {};
  const site = (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
  const canonical = `${site}/landing/${row.slug}/`;
  const title = social.og_title || seo.title || row.slug;
  const description = social.og_description || seo.description || doc.summary || '';
  const image = social.image || (doc.card && doc.card.cover) || `${site}/assets/images/og-cover.png`;
  const type = /\.png(\?|$)/i.test(image) ? 'image/png' : /\.jpe?g(\?|$)/i.test(image) ? 'image/jpeg' : null;
  const dims = (await query('SELECT width, height FROM media_assets WHERE url=$1', [image])).rows[0]
    || (image.endsWith('/assets/images/og-cover.png') ? { width: 1200, height: 630 } : null);
  return `<!doctype html><html lang="${row.lang}" dir="${row.lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<title>${escAttr(title)}</title><meta name="description" content="${escAttr(description)}">
<link rel="canonical" href="${escAttr(canonical)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="NX Solutions">
<meta property="og:locale" content="${row.lang === 'ar' ? 'ar_SA' : 'en_US'}">
<meta property="og:title" content="${escAttr(title)}"><meta property="og:description" content="${escAttr(description)}">
<meta property="og:url" content="${escAttr(canonical)}">
<meta property="og:image" content="${escAttr(image)}"><meta property="og:image:secure_url" content="${escAttr(image)}">${type ? `\n<meta property="og:image:type" content="${type}">` : ''}
${dims && dims.width && dims.height ? `<meta property="og:image:width" content="${dims.width}"><meta property="og:image:height" content="${dims.height}">` : ''}${social.image_alt ? `\n<meta property="og:image:alt" content="${escAttr(social.image_alt)}">` : ''}
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escAttr(title)}">
<meta name="twitter:description" content="${escAttr(description)}"><meta name="twitter:image" content="${escAttr(image)}">
<meta http-equiv="refresh" content="0;url=${escAttr(target)}"></head>
<body><a href="${escAttr(target)}">${escAttr(title)}</a></body></html>`;
}

const notFound = (res) => res.status(404).set({ 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8' })
  .send('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="robots" content="noindex"><title>NX</title><body style="font-family:sans-serif;padding:4rem 1.5rem;text-align:center"><p>هذا الرابط غير متاح.</p><p><a href="/landing/">استعرض حلول NX</a></p></body></html>');

router.get('/go/:code', rateLimit({ windowMs: 60e3, max: 120, standardHeaders: true, legacyHeaders: false }), async (req, res, next) => {
  try {
    if (!/^[A-Za-z0-9]{4,16}$/.test(req.params.code)) return notFound(res);
    const l = (await query(`SELECT l.*, ac.code AS affiliate_code, ap.status AS affiliate_status FROM tracking_links l LEFT JOIN affiliate_codes ac ON ac.id=l.affiliate_code_id LEFT JOIN affiliate_profiles ap ON ap.id=ac.profile_id WHERE l.code=$1`, [req.params.code])).rows[0];
    if (!l || l.status === 'archived') return notFound(res);
    const dest = T.checkDestination(l.destination); // re-checked at redirect time (open-redirect guard)
    const live = l.status === 'active' && (!l.expires_at || new Date(l.expires_at) > new Date());
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    if (!live) return res.redirect(302, dest);
    if (PREVIEW_UA.test(req.get('user-agent') || '')) {
      const html = await previewHtml(dest, dest).catch(() => null);
      if (html) return res.set({ 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex' }).status(200).send(html);
    }
    const pv = privacy(req);
    const out = await T.record({
      visitorId: pv.visitorId, optedOut: pv.optedOut, query: req.query, path: dest, referrer: req.get('referer'), ownHost: ownHost(),
      linkId: l.id, pageId: l.page_id, linkParams: l.params, linkCode: l.affiliate_code, eventType: 'short_link_click',
      ip: req.ip, ua: req.get('user-agent'), sessionUserId: await sessionUserId(req), navigation: isNavigation(req),
    });
    await setVisitorCookie(res, out.visitorId);
    // keep UTM / custom params / affiliate code on the destination (§40), link values first
    const u = new URL(dest, 'https://x.invalid');
    const incoming = await T.parseParams(req.query);
    const merged = { ...incoming.utm, ...incoming.clickIds, ...incoming.custom, ...l.params };
    for (const [k, v] of Object.entries(merged)) u.searchParams.set(k, v);
    if (l.affiliate_code && l.affiliate_status === 'active') u.searchParams.set('ref', l.affiliate_code); // suspended/closed: link still lands, attribution does not (6.125)
    else if (incoming.ref) u.searchParams.set('ref', incoming.ref);
    return res.redirect(302, u.pathname + u.search + u.hash);
  } catch (e) { return next(e); }
});

/** Same-origin guard for browser POSTs (beacon, forms, WhatsApp refs). */
function sameOrigin(req) {
  const site = req.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  const origin = req.get('origin');
  if (origin) { try { if (!isSiteHost(req, new URL(origin).host)) return false; } catch (_) { return false; } }
  return true;
}

const BEACON_TYPES = new Set(['page_view', 'cta_click', 'scroll_depth', 'outbound_click', 'form_start']);
router.post('/t/e', rateLimit({ windowMs: 60e3, max: 90, standardHeaders: true, legacyHeaders: false }), express.json({ limit: '4kb' }), async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    if (!sameOrigin(req)) return res.status(403).end();
    const b = req.body || {};
    if (!BEACON_TYPES.has(b.type)) return res.status(400).end();
    const qs = {};
    try { for (const [k, v] of new URLSearchParams(String(b.query || '').slice(0, 1500))) qs[k] = v; } catch (_) {}
    const pageId = Number.isInteger(b.page_id) ? b.page_id : null;
    const data = {};
    if (b.type === 'cta_click') { data.cta = String(b.cta || '').slice(0, 40); data.goal = String(b.goal || '').slice(0, 40); data.action = String(b.action || '').slice(0, 20); }
    if (b.type === 'scroll_depth') { const d = parseInt(b.depth, 10); if (![25, 50, 75, 100].includes(d)) return res.status(400).end(); data.depth = d; }
    if (b.type === 'page_view' && b.title) data.title = String(b.title).replace(/[\u0000-\u001f<>"'`]/g, '').trim().slice(0, 140);
    if (b.type === 'form_start') data.form = String(b.form || '').replace(/[^a-z0-9-]/g, '').slice(0, 60);
    const pv = privacy(req);
    const out = await T.record({
      visitorId: pv.visitorId, optedOut: pv.optedOut, query: qs, path: String(b.path || '').slice(0, 300), referrer: b.referrer, ownHost: ownHost(),
      pageId, eventType: b.type, eventData: data, ip: req.ip, ua: req.get('user-agent'), sessionUserId: await sessionUserId(req),
      navigation: b.type === 'page_view', // only a page view can carry an affiliate touch
    });
    await setVisitorCookie(res, out.visitorId);
    return res.status(204).end();
  } catch (e) { return next(e); }
});

// Opt-out / opt-in of tracking cookies (privacy page link). Not a tracking event.
router.post('/t/consent', express.urlencoded({ extended: false }), express.json({ limit: '1kb' }), (req, res) => {
  const allow = String((req.body || {}).allow) === 'true' || String((req.body || {}).allow) === '1';
  res.set('Cache-Control', 'no-store');
  if (allow) res.clearCookie('nx_track', { path: '/' });
  else { res.cookie('nx_track', '0', { httpOnly: false, sameSite: 'lax', secure: config.secureCookies, path: '/', maxAge: 395 * 864e5 }); res.clearCookie(VID, { path: '/' }); }
  res.status(204).end();
});

// Unsubscribe from team emails (owner 6.55). GET shows a confirmation button (link scanners must not
// unsubscribe anyone); POST, from that button or a mail client's one-click (RFC 8058), records it.
const unsubPage = (state) => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>إلغاء الاشتراك | NX Solutions</title><style>body{margin:0;font-family:Tajawal,Tahoma,Arial,sans-serif;background:#EEF2F7;color:#0A1A2F;display:grid;place-items:center;min-height:100vh}
main{background:#fff;max-width:440px;margin:20px;padding:32px;border-radius:18px;box-shadow:0 10px 30px rgba(11,37,69,.08);text-align:center}h1{font-size:1.35rem;margin:.2rem 0 .6rem}p{color:#5B6878;line-height:1.8}
button{font:inherit;font-weight:700;background:#205295;color:#fff;border:0;border-radius:12px;padding:.8rem 1.6rem;cursor:pointer}a{color:#205295}</style></head><body><main>
<img src="/assets/images/logo.png" alt="NX Solutions" height="40"><h1>${state === 'done' ? 'تم إلغاء اشتراكك' : state === 'bad' ? 'الرابط غير صالح' : 'إلغاء الاشتراك في رسائلنا'}</h1>
${state === 'done' ? '<p>لن تصلك رسائل جماعية منا بعد الآن. ردودنا على طلباتك تبقى كما هي.</p><p lang="en" dir="ltr">You are unsubscribed from our emails.</p>'
    : state === 'bad' ? '<p>تأكد أنك فتحت الرابط كاملاً من الرسالة.</p>'
      : '<p>اضغط الزر لإيقاف رسائلنا الجماعية إلى بريدك. ردودنا على طلباتك لا تتأثر.</p><form method="post"><button type="submit">إلغاء الاشتراك</button></form>'}
<p><a href="/ar/">nx.sa</a></p></main></body></html>`;
router.get('/t/u/:token', (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'" });
  res.send(unsubPage(require('../email/service').leadOfToken(req.params.token) ? 'ask' : 'bad'));
});
router.post('/t/u/:token', express.urlencoded({ extended: false }), rateLimit({ windowMs: 60e3, max: 20, standardHeaders: true, legacyHeaders: false }), async (req, res, next) => {
  try {
    const r = await require('../email/service').unsubscribe(req.params.token);
    res.set({ 'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" });
    res.status(r.ok ? 200 : 400).send(unsubPage(r.ok ? 'done' : 'bad'));
  } catch (e) { next(e); }
});

/** Server-side touch for a landing page request that carries tracking params (no JS needed). */
async function landingTouch(req, res, pageId) {
  const params = await T.parseParams(req.query);
  if (!T.hasTracking(params)) return false;
  const c = req.cookies || {};
  const pv = { optedOut: c.nx_track === '0' || req.get('sec-gpc') === '1', visitorId: T.isUuid(c[VID]) ? c[VID] : null };
  const out = await T.record({
    visitorId: pv.visitorId, optedOut: pv.optedOut, query: req.query, path: (req.baseUrl || '') + req.path, referrer: req.get('referer'), ownHost: ownHost(),
    pageId, ip: req.ip, ua: req.get('user-agent'), sessionUserId: (c.nx_hub || c.nx_aff) ? await sessionUserId(req) : null,
    navigation: isNavigation(req),
  });
  await setVisitorCookie(res, out.visitorId);
  return true;
}

module.exports = { router, landingTouch, VID, privacy, setVisitorCookie, ownHost, sameOrigin };
