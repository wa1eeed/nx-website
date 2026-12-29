'use strict';
/* NX Tracking & Attribution engine (Spec §39–§43, §52, §55; plan business rule 1).
 *
 *  - First-party visitor id (cookie nx_vid, random UUID). No fingerprinting (§41).
 *  - Visits = sessions (30 min inactivity). A short-link click and the landing page
 *    it opens are ONE visit (§40).
 *  - Marketing attribution (utm/click ids, first + last source) is separate from
 *    affiliate attribution (§39).
 *  - Affiliate attribution: First Valid Affiliate Touch, window from the CURRENT
 *    policy version, stored on the attribution (D-13). Other affiliates' touches
 *    while active are recorded as touchpoints only; repeats never extend (§42).
 *  - URL parameters never decide money: codes, affiliate status and page eligibility
 *    are checked here; bots, suspicious bursts, self-referrals and opted-out
 *    visitors never create an attribution (§39, §52). */
const crypto = require('crypto');
const config = require('../../config');
const { query, tx } = require('../../db/pool');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { getSetting, putSetting } = require('../../core/settings');
const { HttpError } = require('../../lib/http');
const { geoOf } = require('../../core/geo');

const fail = (s, m, c) => { throw new HttpError(s, m, c); };
const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id'];
const CLICK_IDS = ['gclid', 'fbclid', 'ttclid', 'msclkid', 'twclid', 'click_id', 'sub_id', 'tracking_id'];
const RESERVED = new Set([...UTM, ...CLICK_IDS, 'ref', 'affiliate_id']);
const BOT_UA = /bot|crawl|spider|slurp|facebookexternalhit|facebot|whatsapp|telegram|slack|discord|linkedinbot|embedly|preview|headless|lighthouse|pagespeed|curl|wget|python|httpclient|okhttp|java\/|go-http|axios|node-fetch|postman|monitor|uptime|pingdom|scan/i;
const DEFAULT_TRACKING = { session_minutes: 30, suspicious_clicks_per_hour: 20, visitor_cookie_days: 180 };

const clean = (v, max = 200) => (v == null ? null : String(v).replace(/[\u0000-\u001f<>"'`]/g, '').trim().slice(0, max) || null);
const ipHash = (ip) => (ip ? crypto.createHash('sha256').update(config.ipSalt + '|' + ip).digest('hex').slice(0, 32) : null);
const isBot = (ua) => !ua || BOT_UA.test(ua);
const isUuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const normCode = (v) => { const c = clean(v, 40); return c ? c.toUpperCase() : null; };
async function trackingSettings(db = { query }) { return { ...DEFAULT_TRACKING, ...(await getSetting(db, 'hub_tracking')) }; }

let allowCache = { at: 0, keys: new Set() };
async function customAllowlist() {
  if (Date.now() - allowCache.at < 30e3) return allowCache.keys;
  const { rows } = await query('SELECT key FROM tracking_parameters WHERE active');
  allowCache = { at: Date.now(), keys: new Set(rows.map(r => r.key)) };
  return allowCache.keys;
}

/** Split a query object into utm / click ids / allowlisted custom params / ref. Unknown keys are dropped. */
async function parseParams(q = {}) {
  const pick = (k) => clean(Array.isArray(q[k]) ? q[k][0] : q[k]);
  const utm = {}; const clickIds = {}; const custom = {};
  for (const k of UTM) { const v = pick(k); if (v) utm[k] = v; }
  for (const k of CLICK_IDS) { const v = pick(k); if (v) clickIds[k] = v; }
  const allow = await customAllowlist();
  for (const k of Object.keys(q)) if (allow.has(k) && !RESERVED.has(k)) { const v = pick(k); if (v) custom[k] = v; }
  return { utm, clickIds, custom, ref: normCode(pick('ref')) };
}
const hasTracking = (p) => !!(p.ref || Object.keys(p.utm).length || Object.keys(p.clickIds).length || Object.keys(p.custom).length);

function sourceOf(p, referrerHost) {
  const s = { ...p.utm, ...(Object.keys(p.clickIds).length ? { click_ids: p.clickIds } : {}) };
  if (referrerHost) s.referrer_host = referrerHost;
  return Object.keys(s).length ? s : null;
}
function referrerHost(ref, ownHost) {
  try { const h = new URL(ref).hostname.toLowerCase(); return h && h !== ownHost ? h.slice(0, 120) : null; } catch (_) { return null; }
}

// ---------- visitors & visits ----------
async function ensureVisitor(db, visitorId) {
  const id = isUuid(visitorId) ? visitorId : crypto.randomUUID();
  await db.query(`INSERT INTO visitors(id) VALUES ($1) ON CONFLICT (id) DO UPDATE SET last_seen_at = now()`, [id]);
  return id;
}
async function currentVisit(db, visitorId, minutes) {
  const { rows } = await db.query(`SELECT * FROM visits WHERE visitor_id=$1 AND last_activity_at > now() - make_interval(mins => $2) ORDER BY last_activity_at DESC LIMIT 1`, [visitorId, minutes]);
  return rows[0] || null;
}
/** A new marketing source (utm / click id / link) starts a new visit; otherwise the open visit continues. */
async function touchVisit(db, { visitorId, params, path, refHost, linkId, pageId, bot, ipH, ua, minutes, ip }) {
  const open = visitorId ? await currentVisit(db, visitorId, minutes) : null;
  const newSource = Object.keys(params.utm).length || Object.keys(params.clickIds).length;
  const sameSource = open && (!newSource || UTM.every(k => (params.utm[k] || null) === (open[k] || null)));
  if (open && sameSource && (!linkId || open.link_id === linkId || !open.link_id)) {
    await db.query(`UPDATE visits SET last_activity_at=now(), link_id=COALESCE(link_id,$2), page_id=COALESCE(page_id,$3) WHERE id=$1`, [open.id, linkId || null, pageId || null]);
    return { visit: open, created: false };
  }
  // coarse location for analytics, from the bundled local database (no external call; the IP is not stored)
  const geo = bot ? null : await geoOf(ip);
  const { rows } = await db.query(`INSERT INTO visits(visitor_id, landing_path, referrer_host, ${UTM.join(', ')}, click_ids, custom_params, link_id, page_id, is_bot, ip_hash, ua, country, city)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
  [visitorId || null, clean(path, 300), refHost, ...UTM.map(k => params.utm[k] || null), params.clickIds, params.custom, linkId || null, pageId || null, !!bot, ipH, clean(ua, 300),
    geo && geo.country ? clean(geo.country, 2) : null, geo && geo.city ? clean(geo.city, 80) : null]);
  if (visitorId) {
    const src = sourceOf(params, refHost);
    if (src) await db.query(`UPDATE visitors SET first_source=COALESCE(first_source,$2), last_source=$2 WHERE id=$1`, [visitorId, src]);
  }
  return { visit: rows[0], created: true };
}

// ---------- affiliate attribution ----------
async function currentPolicy(db = { query }) {
  return (await db.query('SELECT * FROM attribution_policies WHERE is_current')).rows[0];
}
async function pageEligible(db, pageId, profileId = null) {
  if (!pageId) return { ok: true };
  const p = (await db.query('SELECT status, published_snapshot AS doc FROM landing_pages WHERE id=$1', [pageId])).rows[0];
  if (!p) return { ok: true };
  if (p.status !== 'published') return { ok: false, reason: `page is ${p.status}` };
  const a = (p.doc && p.doc.affiliate) || {};   // the LIVE (published) settings decide, not the draft
  if (a.enabled === false) return { ok: false, reason: 'affiliate marketing disabled for this page' };
  const now = Date.now();
  if (a.eligible_from && Date.parse(a.eligible_from) > now) return { ok: false, reason: 'campaign eligibility not started' };
  if (a.eligible_until && Date.parse(a.eligible_until) < now) return { ok: false, reason: 'campaign eligibility ended' };
  // Restricted audience (§38): when a page lists groups/affiliates, only they attribute there.
  if (profileId) {
    const acc = (await db.query(`SELECT count(*)::int AS n, bool_or(x.profile_id = $2 OR m.profile_id IS NOT NULL) AS ok
      FROM page_affiliate_access x LEFT JOIN affiliate_group_members m ON m.group_id = x.group_id AND m.profile_id = $2 WHERE x.page_id=$1`, [pageId, profileId])).rows[0];
    if (acc.n > 0 && !acc.ok) return { ok: false, reason: 'page is limited to other affiliates' };
  }
  return { ok: true };
}

/**
 * Apply one affiliate touch. Returns { outcome, attribution_id?, reason? }.
 * Outcomes: attributed | repeat | kept_existing | invalid | bot | suspicious | opted_out.
 */
async function affiliateTouch(db, { visitorId, visitId, code, linkId, pageId, path, bot, suspicious, optedOut, sessionUserId, ipH }) {
  // Site offer (owner 6.152): the tracked link's offer, else the offer whose
  // site page this touch landed on (only while it is open to marketers).
  let siteOfferId = null;
  if (linkId) siteOfferId = ((await db.query('SELECT site_offer_id FROM tracking_links WHERE id=$1', [linkId])).rows[0] || {}).site_offer_id || null;
  if (!siteOfferId && path) siteOfferId = ((await db.query('SELECT id FROM site_offers WHERE path=$1 AND show_in_portal', [String(path).split('?')[0]])).rows[0] || {}).id || null;
  const log = async (outcome, extra = {}) => {
    await db.query(`INSERT INTO attribution_touchpoints(visitor_id, visit_id, code_raw, profile_id, attribution_id, outcome, reason, link_id, page_id, site_offer_id, ip_hash)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [visitorId || null, visitId || null, code, extra.profile_id || null, extra.attribution_id || null, outcome, extra.reason || null, linkId || null, pageId || null, siteOfferId, ipH]);
    return { outcome, ...extra };
  };
  if (bot) return log('bot', { reason: 'automated traffic' });
  if (optedOut || !visitorId) return log('opted_out', { reason: 'visitor declined tracking' });
  const c = (await db.query(`SELECT c.id, c.code, c.status AS code_status, p.id AS profile_id, p.status, p.user_id
    FROM affiliate_codes c JOIN affiliate_profiles p ON p.id=c.profile_id WHERE upper(c.code)=$1`, [code])).rows[0];
  if (!c || c.code_status === 'retired') return log('invalid', { reason: 'unknown or retired code' });
  if (c.status !== 'active') return log('invalid', { profile_id: c.profile_id, reason: `affiliate is ${c.status}` });
  if (sessionUserId && c.user_id && String(sessionUserId) === String(c.user_id)) return log('invalid', { profile_id: c.profile_id, reason: 'self-referral' });
  const elig = await pageEligible(db, pageId, c.profile_id);
  if (!elig.ok) return log('invalid', { profile_id: c.profile_id, reason: elig.reason });
  if (suspicious) return log('suspicious', { profile_id: c.profile_id, reason: 'click burst from one network' });

  // serialize per visitor (two tabs at once must not create two attributions)
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['attr:' + visitorId]);
  // Free the visitor when the standing attribution can no longer earn (owner
  // 6.126): its window ended, its marketer is no longer active (a suspended/
  // closed marketer must not block other marketers), or it locked to a
  // referral more than one window ago (a lock protects that referral, it does
  // not capture the visitor permanently). Locked referrals are untouched.
  await db.query(`UPDATE affiliate_attributions a SET status='expired',
      status_reason=CASE WHEN a.locked_at IS NOT NULL THEN 'locked attribution window ended'
                         WHEN p.status <> 'active' THEN 'affiliate no longer active: attribution released'
                         ELSE 'window ended' END, updated_at=now()
    FROM affiliate_profiles p
    WHERE p.id=a.profile_id AND a.visitor_id=$1 AND a.status='active'
      AND ((a.locked_at IS NULL AND (a.expires_at <= now() OR p.status <> 'active'))
        OR (a.locked_at IS NOT NULL AND a.locked_at + make_interval(days => a.window_days) <= now()
            AND a.expires_at <= now()))`, [visitorId]);
  const active = (await db.query(`SELECT * FROM affiliate_attributions WHERE visitor_id=$1 AND status='active'`, [visitorId])).rows[0];
  if (active) {
    if (String(active.profile_id) === String(c.profile_id) && visitId && String(active.visit_id) === String(visitId)) return { outcome: 'repeat', profile_id: c.profile_id, attribution_id: active.id, reason: 'same click (short link to page)' };
    if (String(active.profile_id) === String(c.profile_id)) return log('repeat', { profile_id: c.profile_id, attribution_id: active.id, reason: 'same affiliate; window not extended' });
    return log('kept_existing', { profile_id: c.profile_id, attribution_id: active.id, reason: 'first valid touch already active for another affiliate' });
  }
  const pol = await currentPolicy(db);
  const { rows } = await db.query(`INSERT INTO affiliate_attributions(visitor_id, profile_id, code_id, code_used, policy_id, policy_version, window_days, expires_at, visit_id, link_id, page_id, site_offer_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7, now() + make_interval(days => $7), $8,$9,$10,$11) RETURNING id, expires_at`,
  [visitorId, c.profile_id, c.id, c.code, pol.id, pol.version, pol.window_days, visitId || null, linkId || null, pageId || null, siteOfferId]);
  return log('attributed', { profile_id: c.profile_id, attribution_id: rows[0].id, expires_at: rows[0].expires_at });
}

async function suspiciousBurst(db, ipH, code, limit) {
  if (!ipH || !code) return false;
  const { rows } = await db.query(`SELECT count(*)::int AS n FROM attribution_touchpoints WHERE ip_hash=$1 AND upper(code_raw)=$2 AND at > now() - interval '1 hour'`, [ipH, code]);
  return rows[0].n >= limit;
}

/**
 * The single entry point used by /go, landing pages and the beacon.
 * input: { visitorId, optedOut, query, path, referrer, ownHost, linkId, pageId, linkParams, linkCode,
 *          eventType, eventData, ip, ua, sessionUserId, navigation }
 * Returns { visitorId, visitId, affiliate }.
 */
async function record(input) {
  const st = await trackingSettings();
  const params = await parseParams(input.query || {});
  if (input.linkParams) { // link params are authoritative; incoming utm fills gaps only
    for (const [k, v] of Object.entries(input.linkParams)) {
      if (UTM.includes(k)) params.utm[k] = v; else if (CLICK_IDS.includes(k)) params.clickIds[k] = v; else params.custom[k] = v;
    }
  }
  const code = input.linkCode || params.ref; // an affiliate link's own code wins over ?ref
  const bot = isBot(input.ua);
  const ipH = ipHash(input.ip);
  const refHost = referrerHost(input.referrer, input.ownHost);
  return tx(async (db) => {
    let visitorId = null;
    if (!input.optedOut && !bot) visitorId = await ensureVisitor(db, input.visitorId);
    const { visit } = await touchVisit(db, { visitorId, params, path: input.path, refHost, linkId: input.linkId, pageId: input.pageId, bot, ipH, ua: input.ua, minutes: st.session_minutes, ip: input.ip });
    let affiliate = null;
    if (code && input.navigation !== false) {
      const suspicious = await suspiciousBurst(db, ipH, code, st.suspicious_clicks_per_hour);
      affiliate = await affiliateTouch(db, { visitorId, visitId: visit.id, code, linkId: input.linkId, pageId: input.pageId, path: input.path, bot, suspicious, optedOut: input.optedOut, sessionUserId: input.sessionUserId, ipH });
    } else if (input.typedCode) {
      // A code the customer typed on a site form (owner 6.34). Same checks and first-valid-touch rule as a
      // link; the caller opens the resulting referral UNDER REVIEW, never as an automatic one.
      const typed = normCode(input.typedCode);
      if (typed) {
        const suspicious = await suspiciousBurst(db, ipH, typed, st.suspicious_clicks_per_hour);
        affiliate = { ...(await affiliateTouch(db, { visitorId, visitId: visit.id, code: typed, pageId: input.pageId, path: input.path, bot, suspicious, optedOut: input.optedOut, sessionUserId: input.sessionUserId, ipH })), typed: true, code: typed };
      }
    }
    if (input.eventType) {
      await db.query(`INSERT INTO tracking_events(type, visitor_id, visit_id, page_id, link_id, path, data, is_bot, suspicious, ip_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [input.eventType, visitorId, visit.id, input.pageId || null, input.linkId || null, clean(input.path, 300), input.eventData || {}, bot, !!(affiliate && affiliate.outcome === 'suspicious'), ipH]);
    }
    return { visitorId, visitId: Number(visit.id), affiliate, bot };
  });
}

/** Public check for a code typed on a site form: true only for an active code of an active marketer. Reveals nothing else. */
async function codeIsValid(code) {
  const c = normCode(code);
  if (!c || !/^[A-Z0-9_-]{2,40}$/.test(c)) return false;
  const r = (await query(`SELECT 1 FROM affiliate_codes c JOIN affiliate_profiles p ON p.id=c.profile_id
    WHERE upper(c.code)=$1 AND c.status <> 'retired' AND p.status='active'`, [c])).rows[0];
  return !!r;
}

/** Expire attributions whose window ended (lifecycle job). Locked ones stay with their opportunity. */
async function expireAttributions() {
  const { rowCount } = await query(`UPDATE affiliate_attributions a SET status='expired',
      status_reason=CASE WHEN a.locked_at IS NOT NULL THEN 'locked attribution window ended'
                         WHEN p.status <> 'active' THEN 'affiliate no longer active: attribution released'
                         ELSE 'window ended' END, updated_at=now()
    FROM affiliate_profiles p
    WHERE p.id=a.profile_id AND a.status='active'
      AND ((a.locked_at IS NULL AND (a.expires_at <= now() OR p.status <> 'active'))
        OR (a.locked_at IS NOT NULL AND a.locked_at + make_interval(days => a.window_days) <= now()
            AND a.expires_at <= now()))`);
  return rowCount;
}

/** The visitor's attribution right now (M4 uses it to lock leads). */
async function activeAttribution(db, visitorId) {
  if (!isUuid(visitorId)) return null;
  // A locked attribution stays usable for its referral's window after the
  // lock, not forever (owner 6.126).
  const { rows } = await db.query(`SELECT * FROM affiliate_attributions WHERE visitor_id=$1 AND status='active'
    AND (expires_at > now() OR (locked_at IS NOT NULL AND locked_at + make_interval(days => window_days) > now()))`, [visitorId]);
  return rows[0] || null;
}

// ---------- links (admin + MCP) ----------
const LINK_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const newLinkCode = () => Array.from(crypto.randomBytes(6), b => LINK_CODE_CHARS[b % LINK_CODE_CHARS.length]).join('');
function checkDestination(d) {
  const v = String(d || '').trim();
  // site paths only: no scheme, no protocol-relative, no backslashes or control chars (open-redirect guard §40)
  if (!/^\/(?![\/\\])[^\s\\<>"'`]*$/.test(v) || v.length > 500) fail(400, 'الوجهة يجب أن تكون مسارًا داخل nx.sa يبدأ بـ / مثل /ar/contact/ أو / للصفحة الرئيسية، دون روابط خارجية', 'bad_request');
  return v;
}
async function checkLinkParams(p = {}) {
  if (typeof p !== 'object' || Array.isArray(p)) fail(400, 'params must be an object', 'bad_request');
  const allow = await customAllowlist();
  const out = {};
  for (const [k, v] of Object.entries(p)) {
    if (k === 'ref' || k === 'affiliate_id') fail(400, 'set the affiliate with affiliate_code, not a URL parameter', 'bad_request');
    if (!UTM.includes(k) && !CLICK_IDS.includes(k) && !allow.has(k)) fail(400, `parameter "${k}" is not allowed (add it to the custom tracking parameters first)`, 'bad_request');
    const c = clean(v); if (c) out[k] = c;
  }
  return out;
}
async function resolvePage(db, ref) {
  if (ref == null || ref === '') return null;
  const p = (await db.query(/^\d+$/.test(String(ref)) ? 'SELECT id, slug, lang FROM landing_pages WHERE id=$1' : 'SELECT id, slug, lang FROM landing_pages WHERE slug=$1', [ref])).rows[0];
  if (!p) fail(404, `landing page ${ref} not found`, 'not_found');
  return p;
}
async function resolveAffiliateCode(db, code) {
  if (!code) return null;
  const c = (await db.query(`SELECT c.id, c.code, c.status, p.status AS profile_status FROM affiliate_codes c JOIN affiliate_profiles p ON p.id=c.profile_id WHERE upper(c.code)=$1`, [normCode(code)])).rows[0];
  if (!c || c.status === 'retired') fail(400, 'unknown affiliate code', 'bad_request');
  return c;
}
const presentLink = (l) => ({ id: Number(l.id), code: l.code, short_url: `${siteUrl()}/go/${l.code}`, name: l.name, destination: l.destination, page_id: l.page_id && Number(l.page_id), site_offer_id: l.site_offer_id && Number(l.site_offer_id),
  campaign_id: l.campaign_id && Number(l.campaign_id), affiliate_code: l.affiliate_code || null, params: l.params, channel: l.channel, status: l.status,
  expires_at: l.expires_at, created_by: l.created_by, created_at: l.created_at, updated_at: l.updated_at,
  ...(l.clicks != null ? { clicks: Number(l.clicks), human_clicks: Number(l.human_clicks), visits: Number(l.visits || 0) } : {}) });
const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
const LINK_SELECT = `SELECT l.*, ac.code AS affiliate_code,
  (SELECT count(*) FROM tracking_events e WHERE e.link_id=l.id AND e.type='short_link_click') AS clicks,
  (SELECT count(*) FROM tracking_events e WHERE e.link_id=l.id AND e.type='short_link_click' AND NOT e.is_bot AND NOT e.suspicious) AS human_clicks,
  (SELECT count(*) FROM visits v WHERE v.link_id=l.id AND NOT v.is_bot) AS visits
  FROM tracking_links l LEFT JOIN affiliate_codes ac ON ac.id=l.affiliate_code_id`;

async function createLink(actor, input = {}) {
  requirePerm(actor, 'tracking.write');
  if (!input.name || !String(input.name).trim()) fail(400, 'اسم الرابط مطلوب', 'bad_request');
  return tx(async (db) => {
    let page = await resolvePage(db, input.page);
    let siteOffer = null;
    if (input.site_offer_id) {
      siteOffer = (await db.query('SELECT id, path FROM site_offers WHERE id=$1', [Number(input.site_offer_id) || 0])).rows[0];
      if (!siteOffer) fail(404, `site offer ${input.site_offer_id} not found`, 'not_found');
    }
    const destination = checkDestination(input.destination || (page ? `/landing/${page.slug}/` : siteOffer ? siteOffer.path : null));
    // A destination that is a landing page's own URL links to that page, so its stats include the link.
    if (!page) { const m = /^\/landing\/([a-z0-9-]+)\/$/.exec(destination); if (m) page = (await db.query('SELECT id, slug, lang FROM landing_pages WHERE slug=$1', [m[1]])).rows[0] || null; }
    const aff = await resolveAffiliateCode(db, input.affiliate_code);
    const params = await checkLinkParams(input.params);
    // A link to a campaign page is named after the campaign key unless told otherwise (owner 6.22).
    if (page && params && !params.utm_campaign) params.utm_campaign = require('../landing/slug').campaignKey(page);
    const expires = input.expires_at ? new Date(input.expires_at) : null;
    if (expires && isNaN(expires)) fail(400, 'invalid expires_at', 'bad_request');
    let row;
    for (let i = 0; i < 6 && !row; i++) {
      const code = input.code ? String(input.code) : newLinkCode();
      if (!/^[A-Za-z0-9]{4,16}$/.test(code)) fail(400, 'code must be 4-16 letters/digits', 'bad_request');
      const r = await db.query(`INSERT INTO tracking_links(code, name, destination, page_id, site_offer_id, campaign_id, affiliate_code_id, params, channel, expires_at, created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (code) DO NOTHING RETURNING *`,
      [code, clean(input.name, 160), destination, page ? page.id : null, siteOffer ? siteOffer.id : null, input.campaign_id || null, aff ? aff.id : null, params, clean(input.channel, 60), expires, actor.label]);
      row = r.rows[0];
      if (!row && input.code) fail(409, 'this short code is taken', 'conflict');
    }
    await audit(db, actor, 'tracking_link.create', { entityType: 'tracking_link', entityId: row.id, after: { code: row.code, destination, params, affiliate: aff && aff.code } });
    return presentLink({ ...row, affiliate_code: aff && aff.code });
  });
}
async function getLink(actor, ref) {
  requirePerm(actor, 'tracking.read');
  const l = (await query(`${LINK_SELECT} WHERE ${/^\d+$/.test(String(ref)) ? 'l.id=$1' : 'l.code=$1'}`, [String(ref)])).rows[0];
  if (!l) fail(404, 'link not found', 'not_found');
  const history = (await query('SELECT before, after, changed_by, changed_at FROM tracking_link_history WHERE link_id=$1 ORDER BY id DESC', [l.id])).rows;
  return { ...presentLink(l), history };
}
async function listLinks(actor, f = {}) {
  requirePerm(actor, 'tracking.read');
  const args = []; const where = [];
  if (f.status) { args.push(f.status); where.push(`l.status=$${args.length}`); }
  if (f.page) { args.push(String(f.page)); where.push(`l.page_id = (SELECT id FROM landing_pages WHERE id::text=$${args.length} OR slug=$${args.length})`); }
  if (f.q) { args.push(`%${String(f.q).slice(0, 80)}%`); where.push(`(l.name ILIKE $${args.length} OR l.code ILIKE $${args.length} OR l.destination ILIKE $${args.length})`); }
  const limit = Math.min(Math.max(parseInt(f.limit, 10) || 100, 1), 500);
  const { rows } = await query(`${LINK_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY l.created_at DESC LIMIT ${limit}`, args);
  return { items: rows.map(presentLink) };
}
async function updateLink(actor, ref, input = {}) {
  requirePerm(actor, 'tracking.write');
  return tx(async (db) => {
    const l = (await db.query(`SELECT * FROM tracking_links WHERE ${/^\d+$/.test(String(ref)) ? 'id=$1' : 'code=$1'} FOR UPDATE`, [String(ref)])).rows[0];
    if (!l) fail(404, 'link not found', 'not_found');
    const next = { name: l.name, destination: l.destination, params: l.params, status: l.status, expires_at: l.expires_at, channel: l.channel };
    if (input.name) next.name = clean(input.name, 160);
    if (input.destination) next.destination = checkDestination(input.destination);
    if (input.params) next.params = await checkLinkParams(input.params);
    if (input.status) { if (!['active', 'paused', 'archived'].includes(input.status)) fail(400, 'invalid status', 'bad_request'); next.status = input.status; }
    if (input.expires_at !== undefined) next.expires_at = input.expires_at ? new Date(input.expires_at) : null;
    if (input.channel !== undefined) next.channel = clean(input.channel, 60);
    if (input.affiliate_code !== undefined) fail(400, 'the affiliate of a link cannot change (create a new link)', 'bad_request');
    const before = { name: l.name, destination: l.destination, params: l.params, status: l.status, expires_at: l.expires_at, channel: l.channel };
    const { rows } = await db.query(`UPDATE tracking_links SET name=$2, destination=$3, params=$4, status=$5, expires_at=$6, channel=$7, updated_at=now() WHERE id=$1 RETURNING *`,
      [l.id, next.name, next.destination, next.params, next.status, next.expires_at, next.channel]);
    await db.query('INSERT INTO tracking_link_history(link_id, before, after, changed_by) VALUES ($1,$2,$3,$4)', [l.id, before, next, actor.label]);
    await audit(db, actor, 'tracking_link.update', { entityType: 'tracking_link', entityId: l.id, before, after: next });
    return presentLink(rows[0]);
  });
}

/** Tracking URL builder (§39): canonical URL + params; never encodes personal data. */
async function buildUrl(actor, input = {}) {
  requirePerm(actor, 'tracking.read');
  const page = await resolvePage({ query }, input.page);
  const dest = checkDestination(input.destination || (page ? `/landing/${page.slug}/` : null));
  const params = await checkLinkParams(input.params || {});
  const u = new URL(siteUrl() + dest);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  if (input.affiliate_code) u.searchParams.set('ref', (await resolveAffiliateCode({ query }, input.affiliate_code)).code);
  return { url: u.toString(), canonical: siteUrl() + dest, note: 'Tracking parameters never change the page content or its canonical URL.' };
}

/**
 * Pages a tracking link can point to, grouped by site section (owner 6.57): published landing (offer)
 * pages first, then every section of the main site (home, services, solutions, sectors, work,
 * contact, legal) from the site catalog plus any imported page outside it, then other public Hub
 * pages. The static site serves every catalog page today, so all of them are valid destinations
 * whether or not they were imported into the Hub. Optional lang = ar | en.
 */
async function linkDestinations(actor, { lang } = {}) {
  requirePerm(actor, 'tracking.read');
  const L = ['ar', 'en'].includes(lang) ? lang : null;
  const { CATALOG } = require('../site/catalog');
  const landing = (await query(`SELECT slug, lang, COALESCE(NULLIF(published_snapshot->'seo'->>'title', ''), internal_name) AS title FROM landing_pages WHERE status='published' ${L ? 'AND lang=$1' : ''} ORDER BY published_at DESC NULLS LAST, id DESC LIMIT 500`, L ? [L] : [])).rows;
  const sections = (await query('SELECT key, name_ar, name_en FROM site_sections ORDER BY position')).rows;
  const imported = (await query('SELECT path, section_key AS section, name FROM site_pages')).rows;
  const known = new Set(CATALOG.map(c => c.path));
  const site = [...CATALOG, ...imported.filter(r => !known.has(r.path))].filter(c => !L || c.path.startsWith(`/${L}/`));
  const groups = [{ key: 'landing', name: 'صفحات الهبوط (العروض)', name_en: 'Landing pages (offers)',
    pages: landing.map(p => ({ path: `/landing/${p.slug}/`, name: p.title, lang: p.lang, page: p.slug })) }];
  for (const s of sections) {
    groups.push({ key: s.key, name: s.name_ar, name_en: s.name_en,
      pages: site.filter(c => c.section === s.key).map(c => ({ path: c.path, name: c.name, lang: c.path.slice(1, 3) })) });
  }
  const other = [{ path: '/landing/', name: 'فهرس العروض', lang: 'ar' }, { path: '/affiliate/', name: 'برنامج التسويق بالعمولة', lang: 'ar' },
    { path: '/affiliate/en/', name: 'Affiliate program', lang: 'en' }].filter(p => !L || p.lang === L);
  groups.push({ key: 'hub', name: 'صفحات عامة أخرى', name_en: 'Other public pages', pages: other });
  return { groups: groups.filter(g => g.pages.length),
    note: 'Pass a landing page as page (keeps per-page stats) or any other path as destination to create_tracking_link / build_tracking_url.' };
}

/** Stats for a page or link over a period (human traffic only unless include_bots). */
async function stats(actor, { page, link, days = 30 } = {}) {
  requirePerm(actor, 'tracking.read');
  const d = Math.min(Math.max(parseInt(days, 10) || 30, 1), 365);
  const args = [d]; let f = '';
  if (page) { const p = await resolvePage({ query }, page); args.push(p.id); f = ` AND page_id=$2`; }
  else if (link) { const l = (await query(`SELECT id FROM tracking_links WHERE ${/^\d+$/.test(String(link)) ? 'id=$1' : 'code=$1'}`, [String(link)])).rows[0]; if (!l) fail(404, 'link not found', 'not_found'); args.push(l.id); f = ` AND link_id=$2`; }
  const visits = (await query(`SELECT count(*)::int AS visits, count(DISTINCT visitor_id)::int AS visitors, count(*) FILTER (WHERE is_bot)::int AS bot_visits FROM visits WHERE started_at > now() - make_interval(days => $1)${f}`, args)).rows[0];
  const events = (await query(`SELECT type, count(*) FILTER (WHERE NOT is_bot AND NOT suspicious)::int AS n, count(*) FILTER (WHERE is_bot OR suspicious)::int AS filtered FROM tracking_events WHERE at > now() - make_interval(days => $1)${f} GROUP BY type ORDER BY type`, args)).rows;
  const sources = (await query(`SELECT COALESCE(utm_source, referrer_host, 'direct') AS source, count(*)::int AS visits FROM visits WHERE NOT is_bot AND started_at > now() - make_interval(days => $1)${f} GROUP BY 1 ORDER BY 2 DESC LIMIT 15`, args)).rows;
  const affiliate = (await query(`SELECT outcome, count(*)::int AS n FROM attribution_touchpoints WHERE at > now() - make_interval(days => $1)${f} GROUP BY outcome ORDER BY outcome`, args)).rows;
  return { days: d, ...visits, events, sources, affiliate_touches: affiliate };
}

// ---------- settings: policy versions & custom params ----------
async function getTrackingConfig(actor) {
  requirePerm(actor, 'tracking.read');
  return {
    policies: (await query('SELECT * FROM attribution_policies ORDER BY version DESC')).rows,
    parameters: (await query('SELECT * FROM tracking_parameters ORDER BY key')).rows,
    settings: await trackingSettings(),
    standard_parameters: { utm: UTM, click_ids: CLICK_IDS, affiliate: ['ref'] },
  };
}
/** A new window/model is a NEW policy version; existing attributions keep theirs (D-13). */
async function setPolicy(actor, { window_days, model = 'first_valid_touch', note } = {}) {
  requirePerm(actor, 'settings.manage');
  const w = parseInt(window_days, 10);
  if (!Number.isInteger(w) || w < 1 || w > 365) fail(400, 'window_days must be 1..365', 'bad_request');
  if (!['first_valid_touch', 'last_touch'].includes(model)) fail(400, 'model must be first_valid_touch or last_touch', 'bad_request');
  // Owner decision 2026-12-30 (6.181): last_touch is an analytics-only
  // reading (آخر مصدر قبل الشراء in التحليلات → المصادر والحملات). It is
  // never a commission model: attribution and commission stay on the first
  // valid touch and its window, so selecting it here changes nothing.
  if (model !== 'first_valid_touch') fail(400, 'last_touch is analytics-only (last source before purchase in Analytics → Sources & campaigns); commission attribution stays first_valid_touch and is not changed by this setting', 'not_supported');
  return tx(async (db) => {
    await db.query('LOCK TABLE attribution_policies IN EXCLUSIVE MODE');
    const cur = (await db.query('SELECT * FROM attribution_policies WHERE is_current')).rows[0];
    await db.query('UPDATE attribution_policies SET is_current=false WHERE is_current');
    const { rows } = await db.query(`INSERT INTO attribution_policies(version, model, window_days, is_current, note, created_by) VALUES ($1,$2,$3,true,$4,$5) RETURNING *`,
      [(cur ? cur.version : 0) + 1, model, w, clean(note, 300), actor.label]);
    await audit(db, actor, 'attribution_policy.create', { entityType: 'attribution_policy', entityId: rows[0].version, before: cur && { version: cur.version, window_days: cur.window_days }, after: { version: rows[0].version, window_days: w, model } });
    return rows[0];
  });
}
async function manageParameter(actor, { action, key, description } = {}) {
  requirePerm(actor, 'tracking.write');
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(key || '')) fail(400, 'key must be lowercase letters, digits or _', 'bad_request');
  if (RESERVED.has(key)) fail(400, `${key} is a standard parameter already`, 'bad_request');
  return tx(async (db) => {
    let row;
    if (action === 'upsert') row = (await db.query(`INSERT INTO tracking_parameters(key, description, created_by) VALUES ($1,$2,$3) ON CONFLICT (key) DO UPDATE SET description=$2, active=true RETURNING *`, [key, clean(description, 200), actor.label])).rows[0];
    else if (action === 'deactivate') row = (await db.query(`UPDATE tracking_parameters SET active=false WHERE key=$1 RETURNING *`, [key])).rows[0];
    else fail(400, 'action must be upsert or deactivate', 'bad_request');
    if (!row) fail(404, 'parameter not found', 'not_found');
    await audit(db, actor, `tracking_parameter.${action}`, { entityType: 'tracking_parameter', entityId: key, after: row });
    allowCache.at = 0;
    return row;
  });
}
async function updateTrackingSettings(actor, input = {}) {
  requirePerm(actor, 'settings.manage');
  const cur = await trackingSettings();
  const next = { ...cur };
  const int = (k, lo, hi) => { if (input[k] !== undefined) { const v = parseInt(input[k], 10); if (!Number.isInteger(v) || v < lo || v > hi) fail(400, `${k} must be ${lo}..${hi}`, 'bad_request'); next[k] = v; } };
  int('session_minutes', 5, 240); int('suspicious_clicks_per_hour', 3, 1000); int('visitor_cookie_days', 30, 395);
  return tx(async (db) => { await putSetting(db, 'hub_tracking', next); await audit(db, actor, 'settings.hub_tracking', { entityType: 'setting', entityId: 'hub_tracking', before: cur, after: next }); return next; });
}

/** Evidence for one visitor (admin dispute handling §42). */
async function visitorTrail(actor, visitorId) {
  requirePerm(actor, 'referrals.read');
  if (!isUuid(visitorId)) fail(400, 'invalid visitor id', 'bad_request');
  return {
    visitor: (await query('SELECT * FROM visitors WHERE id=$1', [visitorId])).rows[0] || null,
    attributions: (await query(`SELECT a.*, c.code FROM affiliate_attributions a JOIN affiliate_codes c ON c.id=a.code_id WHERE visitor_id=$1 ORDER BY touched_at`, [visitorId])).rows,
    touchpoints: (await query('SELECT at, code_raw, outcome, reason, link_id, page_id FROM attribution_touchpoints WHERE visitor_id=$1 ORDER BY at', [visitorId])).rows,
    visits: (await query(`SELECT id, started_at, landing_path, referrer_host, utm_source, utm_medium, utm_campaign, link_id, page_id FROM visits WHERE visitor_id=$1 ORDER BY started_at`, [visitorId])).rows,
  };
}

module.exports = {
  UTM, CLICK_IDS, parseParams, hasTracking, isBot, ipHash, isUuid, record, codeIsValid, expireAttributions, activeAttribution, currentPolicy,
  createLink, getLink, listLinks, updateLink, buildUrl, linkDestinations, stats, getTrackingConfig, setPolicy, manageParameter, updateTrackingSettings,
  visitorTrail, checkDestination, trackingSettings,
};
