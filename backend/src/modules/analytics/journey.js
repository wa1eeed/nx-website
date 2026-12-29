'use strict';
/* Visitor journey read model, shared verbatim by the super-admin panel
 * (/admin, platform tenant) and the tenant panel (/app, own tenant) so both
 * dialogs render the same shape from the same code.
 *
 * Sessions: a visit row is a session when tracking sessionizes correctly.
 * Legacy tenant-storefront rows recorded one visit per page view, so
 * consecutive rows from the same visitor inside the session window with the
 * same source/device are grouped back into one session here; consecutive
 * views of the same page collapse into one line with a count. Duration is
 * last activity minus start, and null (rendered «—») when only one instant
 * was ever recorded — never a misleading zero.
 *
 * Counters are Riyadh days: today, last 7 days, last 30 days, last 90 days,
 * plus the all-time total. Only recorded data is shown: no inferred
 * location or language beyond what the visit rows carry. */
const { query } = require('../../db/pool');
const { HttpError } = require('../../lib/http');

const TZ = 'Asia/Riyadh';
const SESSION_MINUTES = 30;
const fail = (s, m) => { throw new HttpError(s, m, s === 404 ? 'not_found' : 'bad_request'); };
const NORM = (col) => `NULLIF(split_part(split_part(${col}, '?', 1), '#', 1), '')`;
const SOURCE = `lower(COALESCE(NULLIF(v.utm_source,''), NULLIF(v.referrer_host,''), 'direct'))`;
const DEVICE = `CASE WHEN v.ua ~* '(ipad|tablet)' THEN 'tablet' WHEN v.ua ~* '(mobi|android|iphone)' THEN 'mobile' ELSE 'desktop' END`;
const BROWSER = `CASE WHEN v.ua ~* 'edg/' THEN 'Edge' WHEN v.ua ~* '(opr/|opera)' THEN 'Opera' WHEN v.ua ~* 'samsungbrowser' THEN 'Samsung Internet'
  WHEN v.ua ~* '(crios|chrome/)' THEN 'Chrome' WHEN v.ua ~* '(fxios|firefox/)' THEN 'Firefox' WHEN v.ua ~* 'safari/' THEN 'Safari' ELSE 'Other' END`;
const OS = `CASE WHEN v.ua ~* '(iphone|ipad|ipod)' THEN 'iOS' WHEN v.ua ~* 'android' THEN 'Android' WHEN v.ua ~* 'windows' THEN 'Windows'
  WHEN v.ua ~* '(mac os|macintosh)' THEN 'macOS' WHEN v.ua ~* 'linux' THEN 'Linux' ELSE 'Other' END`;
const AI_RE = '(chatgpt|openai|perplexity|claude|gemini|copilot|you\\.com|phind)';
const SOCIAL_RE = '(facebook|instagram|^t\\.co$|twitter|^x\\.com$|linkedin|lnkd\\.in|tiktok|snapchat|youtube|pinterest|reddit|whatsapp|telegram|threads)';
const SEARCH_RE = '(google\\.|bing\\.|yahoo\\.|duckduckgo|yandex|baidu|ecosia|naver|search\\.brave)';
const CHANNEL = `CASE
  WHEN EXISTS (SELECT 1 FROM attribution_touchpoints t WHERE t.visit_id = v.id) THEN 'affiliate'
  WHEN lower(COALESCE(v.utm_medium,'')) ~ '^(cpc|ppc|paid|paid[_-]?social|paidsearch|display|cpm|ads?|banner)$'
    OR v.click_ids ?| array['gclid','fbclid','ttclid','msclkid','twclid'] THEN 'paid'
  WHEN lower(COALESCE(v.utm_medium,'')) ~ '^(e-?mail|newsletter)$' THEN 'email'
  WHEN lower(COALESCE(v.utm_source,'')) ~ '${AI_RE}' OR COALESCE(v.referrer_host,'') ~* '${AI_RE}' THEN 'ai'
  WHEN lower(COALESCE(v.utm_medium,'')) ~ '^(social|social[_-]?media|sm|organic[_-]?social)$' OR lower(COALESCE(v.utm_source,'')) ~ '${SOCIAL_RE}'
    OR COALESCE(v.referrer_host,'') ~* '${SOCIAL_RE}' THEN 'social'
  WHEN NULLIF(v.utm_source,'') IS NOT NULL THEN 'campaign'
  WHEN COALESCE(v.referrer_host,'') ~* '${SEARCH_RE}' THEN 'organic'
  WHEN NULLIF(v.referrer_host,'') IS NOT NULL THEN 'referral'
  ELSE 'direct' END`;

const langOf = (path) => {
  const p = String(path || '');
  if (/(^|\/)ar(\/|$)/.test(p)) return 'ar';
  if (/(^|\/)en(\/|$)/.test(p)) return 'en';
  return null;
};
const mode = (rows, key) => {
  const counts = new Map();
  for (const r of rows) { const v = r[key]; if (v) counts.set(v, (counts.get(v) || 0) + 1); }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
};

/* Group raw visit rows (oldest first) into sessions. Rows merge when they
 * start within the session window of the previous row's last activity and
 * carry the same source identity and device — the signature of the legacy
 * one-row-per-page-view recording. A new marketing source stays its own
 * session, exactly like the tracking engine. */
function groupSessions(rows, eventsByVisit, label) {
  const sessions = [];
  for (const v of rows) {
    const last = sessions[sessions.length - 1];
    const gap = last ? (new Date(v.started_at) - new Date(last.last_activity_at)) / 1000 : Infinity;
    const sameIdentity = last && last.source === v.source && last.channel === v.channel
      && (last.utm.campaign || null) === (v.utm_campaign || null)
      && (last.utm.medium || null) === (v.utm_medium || null)
      && last.device === v.device && last.browser === v.browser && last.os === v.os;
    if (last && sameIdentity && gap <= SESSION_MINUTES * 60 && gap >= -SESSION_MINUTES * 60) {
      last.visit_ids.push(Number(v.id));
      if (new Date(v.last_activity_at) > new Date(last.last_activity_at)) last.last_activity_at = v.last_activity_at;
      last._rows.push(v);
    } else {
      sessions.push({
        id: Number(v.id), visit_ids: [Number(v.id)],
        started_at: v.started_at, last_activity_at: v.last_activity_at,
        entry: v.entry, entry_label: label ? label(v.entry) : v.entry,
        source: v.source, channel: v.channel, referrer_host: v.referrer_host,
        utm: { source: v.utm_source, medium: v.utm_medium, campaign: v.utm_campaign, content: v.utm_content, term: v.utm_term },
        device: v.device, browser: v.browser, os: v.os,
        country: v.country, city: v.city, bot: v.is_bot, _rows: [v],
      });
    }
  }
  for (const s of sessions) {
    const events = s.visit_ids.flatMap(id => eventsByVisit.get(id) || [])
      .sort((a, b) => new Date(a.at) - new Date(b.at));
    // Pages: recorded page views in order; legacy rows without events
    // contribute their landing path. Consecutive repeats collapse.
    const rawPages = [];
    for (const v of s._rows) {
      const evs = (eventsByVisit.get(Number(v.id)) || []).filter(e => e.type === 'page_view' && e.path);
      if (evs.length) rawPages.push(...evs.map(e => ({ path: e.path, label: e.label, at: e.at })));
      else if (v.entry) rawPages.push({ path: v.entry, label: label ? label(v.entry) : v.entry, at: v.started_at });
    }
    rawPages.sort((a, b) => new Date(a.at) - new Date(b.at));
    const pages = [];
    for (const p of rawPages) {
      const prev = pages[pages.length - 1];
      if (prev && prev.path === p.path) { prev.count += 1; prev.last_at = p.at; }
      else pages.push({ ...p, count: 1, last_at: p.at });
    }
    s.pages = pages;
    s.page_count = rawPages.length;
    s.unique_pages = new Set(rawPages.map(p => p.path)).size;
    s.events = events.filter(e => e.type !== 'page_view');
    const span = Math.round((new Date(s.last_activity_at) - new Date(s.started_at)) / 1000);
    const lastEventAt = events.length ? new Date(events[events.length - 1].at) : null;
    const measured = Math.max(span, lastEventAt ? Math.round((lastEventAt - new Date(s.started_at)) / 1000) : 0);
    s.duration_seconds = measured > 0 ? measured : null;
    delete s._rows;
  }
  return sessions.reverse(); // newest first, like both panels always showed
}

function counters(sessions, now = new Date()) {
  const riyadhDay = (d) => new Date(new Date(d).getTime() + 3 * 3600e3).toISOString().slice(0, 10);
  const today = riyadhDay(now);
  const since = (days) => riyadhDay(new Date(now.getTime() - (days - 1) * 864e5));
  const inRange = (from) => sessions.filter(s => riyadhDay(s.started_at) >= from).length;
  return {
    total: sessions.length,
    today: sessions.filter(s => riyadhDay(s.started_at) === today).length,
    last_7_days: inRange(since(7)),
    last_30_days: inRange(since(30)),
    last_90_days: inRange(since(90)),
    page_views: sessions.reduce((a, s) => a + s.page_count, 0),
    active_days: new Set(sessions.map(s => riyadhDay(s.started_at))).size,
    timezone: TZ,
  };
}

/* tenantId: the business whose visits are read (platform tenant for admin).
 * label(path, title): optional page labeller. showLeads: permission gate. */
async function visitorJourney({ tenantId, visitorId, label = null, showLeads = true, limit = 20, offset = 0, tenantScoped = true }) {
  const scope = tenantScoped ? 'tenant_id=$1 AND ' : '';
  const scopeArgs = tenantScoped ? [tenantId] : [];
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(visitorId))) fail(400, 'invalid visitor id');
  const rows = (await query(
    `SELECT v.id, v.started_at, v.last_activity_at, ${NORM('v.landing_path')} AS entry,
       v.referrer_host, v.utm_source, v.utm_medium, v.utm_campaign, v.utm_content, v.utm_term,
       ${SOURCE} AS source, ${CHANNEL} AS channel, ${DEVICE} AS device,
       ${BROWSER} AS browser, ${OS} AS os, v.country, v.city, v.is_bot
     FROM visits v WHERE ${scope.replace('tenant_id', 'v.tenant_id')}v.visitor_id=$${scopeArgs.length + 1}
     ORDER BY v.started_at ASC LIMIT 2000`, [...scopeArgs, visitorId])).rows;
  if (!rows.length) fail(404, 'visitor not found');
  const vi = (await query(
    'SELECT id, first_seen_at, last_seen_at, first_source, last_source FROM visitors WHERE id=$1',
    [visitorId])).rows[0] || { id: visitorId };
  const ev = (await query(
    `SELECT e.visit_id, e.at, e.type, ${NORM('e.path')} AS path, e.data
       FROM tracking_events e WHERE e.visit_id = ANY($1::bigint[])
      ORDER BY e.at LIMIT 5000`, [rows.map(v => v.id)])).rows;
  const byVisit = new Map();
  for (const e of ev) {
    const k = Number(e.visit_id);
    if (!byVisit.has(k)) byVisit.set(k, []);
    byVisit.get(k).push({ at: e.at, type: e.type, path: e.path,
      label: e.type === 'page_view' ? (label ? label(e.path, e.data && e.data.title) : (e.data && e.data.title) || e.path) : null,
      detail: e.type === 'cta_click' ? ((e.data || {}).cta || (e.data || {}).goal || null)
        : e.type === 'scroll_depth' ? `${(e.data || {}).depth}%`
        : e.type === 'form_start' ? (e.data || {}).form || null : null });
  }
  const sessions = groupSessions(rows, byVisit, label);
  const leads = showLeads ? (await query(
    `SELECT id, status, source, created_at, visit_id, customer_id FROM hub_leads
      WHERE ${scope}visitor_id=$${scopeArgs.length + 1} AND status <> 'spam' ORDER BY id`,
    [...scopeArgs, visitorId])).rows : [];
  const first = sessions[sessions.length - 1];
  const latest = sessions[0];
  const lim = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const off = Math.max(0, parseInt(offset, 10) || 0);
  return {
    visitor: { id: vi.id, first_seen_at: first.started_at, last_seen_at: latest.last_activity_at,
      first_source: vi.first_source, last_source: vi.last_source, visits: sessions.length },
    summary: {
      source: latest.source, channel: latest.channel, referrer_host: latest.referrer_host,
      campaign: latest.utm.campaign, medium: latest.utm.medium,
      first_channel: first.channel, first_source: first.source,
      device: mode(rows, 'device'), browser: mode(rows, 'browser'), os: mode(rows, 'os'),
      country: mode(rows, 'country'), city: mode(rows, 'city'),
      language: langOf(latest.entry) || langOf(first.entry),
      returning: sessions.length > 1,
      leads: leads.length,
      customer_id: (leads.find(l => l.customer_id) || {}).customer_id || null,
    },
    counters: counters(sessions),
    visits: sessions.slice(off, off + lim),
    pagination: { limit: lim, offset: off, total_sessions: sessions.length,
      has_more: off + lim < sessions.length },
    leads,
  };
}

module.exports = { visitorJourney, groupSessions, counters, SESSION_MINUTES };
