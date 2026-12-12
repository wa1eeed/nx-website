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

const notFound = (res) => res.status(404).set({ 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8' })
  .send('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="robots" content="noindex"><title>NX</title><body style="font-family:sans-serif;padding:4rem 1.5rem;text-align:center"><p>هذا الرابط غير متاح.</p><p><a href="/landing/">استعرض حلول NX</a></p></body></html>');

router.get('/go/:code', rateLimit({ windowMs: 60e3, max: 120, standardHeaders: true, legacyHeaders: false }), async (req, res, next) => {
  try {
    if (!/^[A-Za-z0-9]{4,16}$/.test(req.params.code)) return notFound(res);
    const l = (await query(`SELECT l.*, ac.code AS affiliate_code FROM tracking_links l LEFT JOIN affiliate_codes ac ON ac.id=l.affiliate_code_id WHERE l.code=$1`, [req.params.code])).rows[0];
    if (!l || l.status === 'archived') return notFound(res);
    const dest = T.checkDestination(l.destination); // re-checked at redirect time (open-redirect guard)
    const live = l.status === 'active' && (!l.expires_at || new Date(l.expires_at) > new Date());
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    if (!live) return res.redirect(302, dest);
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
    if (l.affiliate_code) u.searchParams.set('ref', l.affiliate_code);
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
