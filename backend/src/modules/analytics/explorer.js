'use strict';
/* Analytics 360 (owner 6.58): one read model behind /admin → التحليلات and the MCP analytics
 * tools. Everything is computed with SQL over the operational tables (visits, tracking_events,
 * hub_leads, payment_records); nothing is sampled, estimated or produced by AI.
 *
 *  - Days are Riyadh days (Asia/Riyadh), the owner's business day.
 *  - Bots are excluded. A visit = a session (Hub tracking setting session_minutes).
 *  - "Bounce" = a visit with at most one page view and no click, form start or WhatsApp click.
 *  - Duration = last activity minus start of the visit (a one-page visit counts 0 seconds).
 *  - Leads count once (no spam, no duplicates). With a traffic filter (source, page, device…)
 *    only leads whose visit matches it are counted; manual leads without a visit then drop out.
 *  - Money = collected (confirmed payments minus refunds) in SAR, by payment date.
 *  - Channel is derived from utm_medium, utm_source, click ids, referrer and affiliate touches
 *    with fixed rules (CHANNEL below), documented in docs/admin/ANALYTICS.md. */
const { query } = require('../../db/pool');
const { requirePerm, can } = require('../../core/actor');
const { HttpError } = require('../../lib/http');
const { CATALOG } = require('../site/catalog');
const { visitorJourney } = require('./journey');

const TZ = 'Asia/Riyadh';
const fail = (s, m) => { throw new HttpError(s, m, s === 404 ? 'not_found' : 'bad_request'); };
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const D0 = `($1::date::timestamp AT TIME ZONE '${TZ}')`;
const D1 = `(($2::date + 1)::timestamp AT TIME ZONE '${TZ}')`;
const DAY = (col) => `(${col} AT TIME ZONE '${TZ}')::date`;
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
const CHANNELS = ['direct', 'organic', 'ai', 'social', 'email', 'paid', 'campaign', 'affiliate', 'referral'];
const KIND = (col) => `CASE WHEN ${col} ~ '^/landing(/|$)' THEN 'landing' WHEN ${col} ~ '^/affiliate(/|$)' THEN 'affiliate'
  WHEN ${col} ~ '^/(ar|en)/blog(/|$)' THEN 'blog' ELSE 'site' END`;

function today() { return new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10); }  // Riyadh is UTC+3 all year
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
function range(f) {
  const to = f.to ? String(f.to) : today();
  const from = f.from ? String(f.from) : addDays(to, -29);
  for (const d of [from, to]) if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d))) fail(400, 'from/to must be YYYY-MM-DD');
  if (from > to) fail(400, 'from is after to');
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
  if (days > 732) fail(400, 'range is limited to two years');
  return { from, to, days, prev: { from: addDays(from, -days), to: addDays(from, -1) } };
}

// Traffic filters → SQL on the visit alias `v`. Dates are always $1/$2 so one WHERE serves both periods.
const FILTER_KEYS = ['source', 'medium', 'campaign', 'content', 'term', 'channel', 'path', 'entry', 'device', 'country', 'kind', 'lang', 'visitor'];
function filters(f) {
  const args = []; const w = [];
  const p = (v) => { args.push(v); return `$${args.length + 2}`; };
  const str = (k, max = 200) => (f[k] == null || f[k] === '' ? null : String(f[k]).slice(0, max));
  const eqLower = (expr, v) => (v === '(none)' ? `NULLIF(${expr},'') IS NULL` : `lower(${expr}) = lower(${p(v)})`);
  if (str('source')) w.push(`${SOURCE} = lower(${p(str('source'))})`);
  if (str('medium')) w.push(eqLower('v.utm_medium', str('medium')));
  if (str('campaign')) w.push(eqLower('v.utm_campaign', str('campaign')));
  if (str('content')) w.push(eqLower('v.utm_content', str('content')));
  if (str('term')) w.push(eqLower('v.utm_term', str('term')));
  if (str('channel')) { if (!CHANNELS.includes(str('channel'))) fail(400, `channel must be one of ${CHANNELS.join(', ')}`); w.push(`(${CHANNEL}) = ${p(str('channel'))}`); }
  if (str('path', 300)) { const x = p(str('path', 300));
    w.push(`(${NORM('v.landing_path')} = ${x} OR EXISTS (SELECT 1 FROM tracking_events e2 WHERE e2.visit_id = v.id AND e2.type = 'page_view' AND ${NORM('e2.path')} = ${x}))`); }
  if (str('entry', 300)) w.push(`${NORM('v.landing_path')} = ${p(str('entry', 300))}`);
  if (str('device')) { if (!['mobile', 'desktop', 'tablet'].includes(str('device'))) fail(400, 'device must be mobile, desktop or tablet'); w.push(`(${DEVICE}) = ${p(str('device'))}`); }
  if (str('country')) w.push(str('country') === '(none)' ? 'v.country IS NULL' : `v.country = upper(${p(str('country', 2))})`);
  if (str('kind')) { if (!['site', 'landing', 'affiliate', 'blog'].includes(str('kind'))) fail(400, 'kind must be site, landing, affiliate or blog'); w.push(`(${KIND(NORM("COALESCE(v.landing_path,'')"))}) = ${p(str('kind'))}`); }
  if (str('lang')) { if (!['ar', 'en'].includes(str('lang'))) fail(400, 'lang must be ar or en'); w.push(`v.landing_path ~ ${p(`^/${str('lang')}(/|$)`)}`); }
  if (str('visitor')) { if (!/^[0-9a-f-]{36}$/.test(str('visitor'))) fail(400, 'invalid visitor id'); w.push(`v.visitor_id = ${p(str('visitor'))}::uuid`); }
  const active = Object.fromEntries(FILTER_KEYS.filter(k => str(k, 300)).map(k => [k, str(k, 300)]));
  return { args, where: w.length ? ' AND ' + w.join(' AND ') : '', any: w.length > 0, active };
}
const VISITS = (fl) => `FROM visits v WHERE NOT v.is_bot AND v.started_at >= ${D0} AND v.started_at < ${D1}${fl.where}`;
const LEADS = (fl) => `FROM hub_leads l WHERE l.status <> 'spam' AND l.duplicate_of IS NULL AND l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.created_at >= ${D0} AND l.created_at < ${D1}
  ${fl.any ? `AND EXISTS (SELECT 1 FROM visits v WHERE v.id = l.visit_id${fl.where})` : ''}`;

async function kpis(fl, from, to) {
  const a = [from, to, ...fl.args];
  const V = VISITS(fl);
  const [t, ld, pay] = await Promise.all([
    query(`WITH sv AS (SELECT v.id, v.visitor_id, v.started_at, v.last_activity_at ${V}),
      ev AS (SELECT e.visit_id, count(*) FILTER (WHERE e.type = 'page_view')::int AS pv,
        count(*) FILTER (WHERE e.type IN ('cta_click','form_start','whatsapp_click','form_submit','outbound_click'))::int AS act,
        count(*) FILTER (WHERE e.type = 'cta_click')::int AS cta, count(*) FILTER (WHERE e.type = 'whatsapp_click')::int AS wa,
        count(*) FILTER (WHERE e.type = 'form_start')::int AS fs, count(*) FILTER (WHERE e.type = 'form_submit')::int AS fsub
        FROM tracking_events e WHERE e.visit_id IN (SELECT id FROM sv) AND NOT e.is_bot GROUP BY 1)
      SELECT count(*)::int AS visits, count(DISTINCT sv.visitor_id)::int AS visitors,
        count(DISTINCT sv.visitor_id) FILTER (WHERE vi.first_seen_at >= ${D0})::int AS new_visitors,
        COALESCE(sum(CASE WHEN COALESCE(ev.pv,0) > 0 THEN ev.pv ELSE 1 END), 0)::int AS page_views,
        count(*) FILTER (WHERE COALESCE(ev.pv, 0) <= 1 AND COALESCE(ev.act, 0) = 0)::int AS bounces,
        round(avg(EXTRACT(EPOCH FROM sv.last_activity_at - sv.started_at)) FILTER (WHERE sv.last_activity_at > sv.started_at))::int AS avg_duration,
        COALESCE(sum(ev.cta), 0)::int AS cta_clicks, COALESCE(sum(ev.wa), 0)::int AS whatsapp_clicks,
        COALESCE(sum(ev.fs), 0)::int AS form_starts, COALESCE(sum(ev.fsub), 0)::int AS form_submits
      FROM sv LEFT JOIN ev ON ev.visit_id = sv.id LEFT JOIN visitors vi ON vi.id = sv.visitor_id`, a),
    query(`SELECT count(*)::int AS leads, count(*) FILTER (WHERE l.status IN ('qualified','converted'))::int AS qualified,
        count(*) FILTER (WHERE l.status = 'converted')::int AS customers, count(*) FILTER (WHERE l.source = 'form')::int AS form_leads,
        count(*) FILTER (WHERE l.source = 'whatsapp')::int AS whatsapp_leads, count(*) FILTER (WHERE l.affiliate_profile_id IS NOT NULL)::int AS affiliate_leads, count(*) FILTER (WHERE l.visit_id IS NOT NULL)::int AS leads_with_visit ${LEADS(fl)}`, a),
    query(`SELECT count(*)::int AS payments, COALESCE(sum(pr.amount - (SELECT COALESCE(sum(x.amount),0) FROM refund_records x WHERE x.payment_id = pr.id)), 0) AS collected
      FROM payment_records pr LEFT JOIN opportunities o ON o.id = pr.opportunity_id LEFT JOIN hub_leads l ON l.id = COALESCE(pr.lead_id, o.lead_id)
      WHERE pr.currency = 'SAR' AND pr.status IN ('confirmed','partially_refunded','refunded','reversed') AND pr.paid_at BETWEEN $1::date AND $2::date
      ${fl.any ? `AND EXISTS (SELECT 1 FROM visits v WHERE v.id = l.visit_id${fl.where})` : ''}`, a),
  ]);
  const x = t.rows[0]; const l = ld.rows[0];
  return { visits: x.visits, visitors: x.visitors, new_visitors: x.new_visitors, returning_visitors: Math.max(0, x.visitors - x.new_visitors),
    page_views: x.page_views, pages_per_visit: x.visits ? Math.round((x.page_views / x.visits) * 10) / 10 : null,
    bounces: x.bounces, bounce_rate: pct(x.bounces, x.visits), avg_duration_seconds: x.avg_duration,
    cta_clicks: x.cta_clicks, whatsapp_clicks: x.whatsapp_clicks, form_starts: x.form_starts, form_submits: x.form_submits,
    ...l, visitor_to_lead: pct(l.leads_with_visit, x.visitors), lead_to_customer: pct(l.customers, l.leads),
    payments: pay.rows[0].payments, collected: String(pay.rows[0].collected), currency: 'SAR' };
}

// Page labels: site catalog name, landing page name, or the last <title> the page reported.
async function labeller() {
  const site = new Map(CATALOG.map(c => [c.path, c.name]));
  const lp = new Map((await query(`SELECT slug, COALESCE(NULLIF(internal_name,''), slug) AS name FROM landing_pages`)).rows.map(r => [`/landing/${r.slug}/`, r.name]));
  return (path, title) => {
    if (!path) return null;
    const p = path.endsWith('/') ? path : path + '/';
    if (site.has(p)) return site.get(p);
    if (lp.has(p)) return lp.get(p);
    if (p === '/landing/') return 'مركز العروض /landing';
    if (/^\/affiliate\/$/.test(p)) return 'برنامج المسوقين /affiliate';
    return title || null;
  };
}

async function overview(actor, f = {}) {
  requirePerm(actor, 'analytics.read');
  const r = range(f); const fl = filters(f);
  const a = [r.from, r.to, ...fl.args];
  const V = VISITS(fl);
  const label = await labeller();
  const compare = f.compare !== 'none';
  const [cur, prev, series, prevSeries, channels, pages, entries, sources, referrers, devices, browsers, os, countries, cities, langs, heat, purchaseAttribution] = await Promise.all([
    kpis(fl, r.from, r.to),
    compare ? kpis(fl, r.prev.from, r.prev.to) : null,
    query(`WITH d AS (SELECT generate_series($1::date, $2::date, interval '1 day')::date AS k),
      vv AS (SELECT ${DAY('v.started_at')} AS k, count(*)::int AS visits, count(DISTINCT v.visitor_id)::int AS visitors ${V} GROUP BY 1),
      pv AS (SELECT k, sum(n)::int AS n FROM (
        SELECT ${DAY('e.at')} AS k, count(*)::int AS n FROM tracking_events e JOIN visits v ON v.id = e.visit_id
        WHERE e.type = 'page_view' AND NOT e.is_bot AND v.id IN (SELECT v.id ${V}) GROUP BY 1
        UNION ALL SELECT ${DAY('v.started_at')}, count(*)::int FROM visits v
        WHERE v.id IN (SELECT v.id ${V}) AND NOT EXISTS (SELECT 1 FROM tracking_events e2 WHERE e2.visit_id = v.id AND e2.type = 'page_view') GROUP BY 1) u GROUP BY k),
      ll AS (SELECT ${DAY('l.created_at')} AS k, count(*)::int AS leads ${LEADS(fl)} GROUP BY 1)
      SELECT d.k::text AS day, COALESCE(vv.visits,0) AS visits, COALESCE(vv.visitors,0) AS visitors, COALESCE(pv.n,0) AS page_views, COALESCE(ll.leads,0) AS leads
      FROM d LEFT JOIN vv ON vv.k = d.k LEFT JOIN pv ON pv.k = d.k LEFT JOIN ll ON ll.k = d.k ORDER BY d.k`, a),
    compare ? query(`WITH d AS (SELECT generate_series($1::date, $2::date, interval '1 day')::date AS k),
      vv AS (SELECT ${DAY('v.started_at')} AS k, count(*)::int AS visits ${V} GROUP BY 1)
      SELECT d.k::text AS day, COALESCE(vv.visits,0) AS visits FROM d LEFT JOIN vv ON vv.k = d.k ORDER BY d.k`, [r.prev.from, r.prev.to, ...fl.args]) : null,
    query(`SELECT ${CHANNEL} AS key, count(*)::int AS visits, count(DISTINCT v.visitor_id)::int AS visitors,
        count(DISTINCT l.id)::int AS leads ${V.replace('FROM visits v', `FROM visits v LEFT JOIN hub_leads l ON l.visit_id = v.id AND l.status <> 'spam' AND l.duplicate_of IS NULL AND l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.created_at >= ${D0} AND l.created_at < ${D1}`)} GROUP BY 1 ORDER BY 2 DESC`, a),
    // every page viewed (site, landing, affiliate, blog) with views, visitors, entries and the leads of visits that saw it
    query(`WITH sv AS (SELECT v.id, v.visitor_id, v.started_at, ${NORM('v.landing_path')} AS entry ${V}),
      pv AS (SELECT ${NORM('e.path')} AS path, e.visit_id, e.at, e.data->>'title' AS title FROM tracking_events e
        WHERE e.type = 'page_view' AND NOT e.is_bot AND e.visit_id IN (SELECT id FROM sv)
        UNION ALL SELECT sv.entry, sv.id, sv.started_at, NULL FROM sv WHERE sv.entry IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM tracking_events e WHERE e.visit_id = sv.id AND e.type = 'page_view' AND ${NORM('e.path')} = sv.entry)),
      lv AS (SELECT DISTINCT l.visit_id, l.id FROM hub_leads l WHERE l.status <> 'spam' AND l.duplicate_of IS NULL AND l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.created_at >= ${D0} AND l.created_at < ${D1} AND l.visit_id IN (SELECT id FROM sv))
      SELECT pv.path, ${KIND('pv.path')} AS kind, count(*)::int AS views, count(DISTINCT pv.visit_id)::int AS visits,
        count(DISTINCT sv.visitor_id)::int AS visitors, (SELECT count(*)::int FROM sv s2 WHERE s2.entry = pv.path) AS entries,
        count(DISTINCT lv.id)::int AS leads, (array_agg(pv.title ORDER BY pv.at DESC) FILTER (WHERE pv.title IS NOT NULL))[1] AS title, max(pv.at) AS last_at
      FROM pv JOIN sv ON sv.id = pv.visit_id LEFT JOIN lv ON lv.visit_id = pv.visit_id WHERE pv.path IS NOT NULL
      GROUP BY pv.path ORDER BY views DESC, visitors DESC LIMIT 200`, a),
    // entry pages: where visits start, with bounce and duration
    query(`WITH sv AS (SELECT v.id, ${NORM('v.landing_path')} AS entry, EXTRACT(EPOCH FROM v.last_activity_at - v.started_at) AS dur ${V}),
      ev AS (SELECT e.visit_id, count(*) FILTER (WHERE e.type = 'page_view')::int AS pv,
        count(*) FILTER (WHERE e.type IN ('cta_click','form_start','whatsapp_click','form_submit','outbound_click'))::int AS act
        FROM tracking_events e WHERE e.visit_id IN (SELECT id FROM sv) GROUP BY 1)
      SELECT sv.entry AS path, ${KIND('sv.entry')} AS kind, count(*)::int AS visits,
        count(*) FILTER (WHERE COALESCE(ev.pv,0) <= 1 AND COALESCE(ev.act,0) = 0)::int AS bounces, round(avg(sv.dur) FILTER (WHERE sv.dur > 0))::int AS avg_duration,
        (SELECT count(*)::int FROM hub_leads l WHERE l.status <> 'spam' AND l.duplicate_of IS NULL AND l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.created_at >= ${D0} AND l.created_at < ${D1} AND l.visit_id = ANY(array_agg(sv.id))) AS leads
      FROM sv LEFT JOIN ev ON ev.visit_id = sv.id WHERE sv.entry IS NOT NULL GROUP BY sv.entry ORDER BY visits DESC LIMIT 100`, a),
    // full UTM breakdown: source / medium / campaign / content / term (the client builds the drill-down tree)
    query(`SELECT ${SOURCE} AS source, COALESCE(NULLIF(lower(v.utm_medium),''), '(none)') AS medium, COALESCE(NULLIF(v.utm_campaign,''), '(none)') AS campaign,
        COALESCE(NULLIF(v.utm_content,''), '(none)') AS content, COALESCE(NULLIF(v.utm_term,''), '(none)') AS term,
        count(*)::int AS visits, count(DISTINCT v.visitor_id)::int AS visitors,
        (SELECT count(*)::int FROM hub_leads l WHERE l.status <> 'spam' AND l.duplicate_of IS NULL AND l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.created_at >= ${D0} AND l.created_at < ${D1} AND l.visit_id = ANY(array_agg(v.id))) AS leads,
        ((SELECT count(*)::int FROM tracking_events e WHERE e.type = 'page_view' AND e.visit_id = ANY(array_agg(v.id))) + (SELECT count(*)::int FROM visits v2 WHERE v2.id = ANY(array_agg(v.id)) AND NOT EXISTS (SELECT 1 FROM tracking_events e2 WHERE e2.visit_id = v2.id AND e2.type = 'page_view'))) AS page_views,
        mode() WITHIN GROUP (ORDER BY ${NORM('v.landing_path')}) AS top_entry, max(v.started_at) AS last_at
      ${V} GROUP BY 1,2,3,4,5 ORDER BY visits DESC LIMIT 300`, a),
    query(`SELECT lower(v.referrer_host) AS host, count(*)::int AS visits, count(DISTINCT v.visitor_id)::int AS visitors ${V} AND NULLIF(v.referrer_host,'') IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 50`, a),
    query(`SELECT ${DEVICE} AS key, count(*)::int AS visits ${V} GROUP BY 1 ORDER BY 2 DESC`, a),
    query(`SELECT ${BROWSER} AS key, count(*)::int AS visits ${V} GROUP BY 1 ORDER BY 2 DESC`, a),
    query(`SELECT ${OS} AS key, count(*)::int AS visits ${V} GROUP BY 1 ORDER BY 2 DESC`, a),
    query(`SELECT COALESCE(v.country, '(none)') AS key, count(*)::int AS visits, count(DISTINCT v.visitor_id)::int AS visitors ${V} GROUP BY 1 ORDER BY 2 DESC LIMIT 50`, a),
    query(`SELECT v.country, v.city AS key, count(*)::int AS visits ${V} AND v.city IS NOT NULL GROUP BY 1,2 ORDER BY 3 DESC LIMIT 30`, a),
    query(`SELECT CASE WHEN v.landing_path ~ '^/ar(/|$)' THEN 'ar' WHEN v.landing_path ~ '^/en(/|$)' THEN 'en' ELSE 'other' END AS key, count(*)::int AS visits ${V} GROUP BY 1 ORDER BY 2 DESC`, a),
    query(`SELECT EXTRACT(ISODOW FROM v.started_at AT TIME ZONE '${TZ}')::int AS dow, EXTRACT(HOUR FROM v.started_at AT TIME ZONE '${TZ}')::int AS hour, count(*)::int AS visits ${V} GROUP BY 1,2`, a),
    // Owner decision 2026-12-30 (6.181): commission attribution stays first
    // valid touch (90 days) exactly as before. Beside it, an analytics-only
    // last-touch reading per confirmed purchase in the period: the latest
    // recorded non-bot visit of the same visitor on or before the payment
    // date (paid_at is a date, so no intra-day order is claimed). Read-only
    // over recorded rows; nothing here feeds commission or attribution.
    query(`WITH pays AS (
        SELECT pr.currency,
          pr.amount - (SELECT COALESCE(sum(x.amount),0) FROM refund_records x WHERE x.payment_id = pr.id) AS collected,
          r.id AS referral_id, ap.display_name AS first_affiliate_name, aa.code_used AS first_code,
          lower(COALESCE(NULLIF(fv.utm_source,''), NULLIF(l.first_touch->>'utm_source',''),
            NULLIF(fv.referrer_host,''), NULLIF(l.first_touch->>'referrer_host',''),
            CASE WHEN fv.id IS NOT NULL OR l.first_touch IS NOT NULL THEN 'direct' ELSE '(unknown)' END)) AS first_source,
          COALESCE(NULLIF(lower(fv.utm_medium),''), NULLIF(lower(l.first_touch->>'utm_medium'),''), '(none)') AS first_medium,
          COALESCE(NULLIF(fv.utm_campaign,''), NULLIF(l.first_touch->>'utm_campaign',''), '(none)') AS first_campaign,
          lower(COALESCE(NULLIF(lv.utm_source,''), NULLIF(lv.referrer_host,''),
            CASE WHEN lv.id IS NOT NULL THEN 'direct' ELSE '(unknown)' END)) AS last_source,
          COALESCE(NULLIF(lower(lv.utm_medium),''), '(none)') AS last_medium,
          COALESCE(NULLIF(lv.utm_campaign,''), '(none)') AS last_campaign,
          lv.id IS NOT NULL AS has_last_visit
        FROM payment_records pr
        LEFT JOIN opportunities o ON o.id = pr.opportunity_id
        LEFT JOIN hub_leads l ON l.id = COALESCE(pr.lead_id, o.lead_id)
        LEFT JOIN referrals r ON r.id = COALESCE(pr.referral_id,
          (SELECT rr.id FROM referrals rr WHERE rr.lead_id = l.id))
        LEFT JOIN affiliate_profiles ap ON ap.id = r.profile_id
        LEFT JOIN affiliate_attributions aa ON aa.id = r.attribution_id
        LEFT JOIN visits fv ON fv.id = aa.visit_id
        LEFT JOIN LATERAL (
          SELECT v.id, v.utm_source, v.utm_medium, v.utm_campaign, v.referrer_host
          FROM visits v
          WHERE v.visitor_id = l.visitor_id AND NOT v.is_bot
            AND v.started_at < ((pr.paid_at + 1)::timestamp AT TIME ZONE '${TZ}')
          ORDER BY v.started_at DESC, v.id DESC LIMIT 1) lv ON true
        WHERE pr.status IN ('confirmed','partially_refunded','refunded','reversed')
          AND pr.paid_at BETWEEN $1::date AND $2::date
          ${fl.any ? `AND EXISTS (SELECT 1 FROM visits v WHERE v.id = l.visit_id${fl.where})` : ''})
      SELECT currency, first_affiliate_name, first_code, first_source, first_medium, first_campaign,
        last_source, last_medium, last_campaign,
        count(*)::int AS purchases, COALESCE(sum(collected),0) AS collected,
        count(*) FILTER (WHERE referral_id IS NOT NULL)::int AS with_referral,
        count(*) FILTER (WHERE has_last_visit)::int AS with_last_visit,
        count(*) FILTER (WHERE has_last_visit AND first_source <> '(unknown)'
          AND (first_source, first_campaign) IS DISTINCT FROM (last_source, last_campaign))::int AS source_changed
      FROM pays
      GROUP BY currency, first_affiliate_name, first_code, first_source, first_medium, first_campaign,
        last_source, last_medium, last_campaign
      ORDER BY purchases DESC, collected DESC LIMIT 50`, a),
  ]);
  const ps = prevSeries ? prevSeries.rows : [];
  return {
    range: { from: r.from, to: r.to, days: r.days, timezone: TZ }, compare_range: compare ? r.prev : null, filters: fl.active,
    kpis: cur, previous: prev,
    series: series.rows.map((d, i) => ({ ...d, prev_visits: ps[i] ? ps[i].visits : null, prev_day: ps[i] ? ps[i].day : null })),
    channels: channels.rows,
    pages: pages.rows.map(p => ({ ...p, label: label(p.path, p.title) })),
    entry_pages: entries.rows.map(p => ({ ...p, label: label(p.path), bounce_rate: pct(p.bounces, p.visits) })),
    sources: sources.rows,
    // Analytics-only last-touch reading beside the first-referral basis
    // (owner 6.181). `first_*` is the locked first valid touch the
    // commission already follows; `last_*` never changes it.
    purchase_attribution: {
      rows: purchaseAttribution.rows.map(x => ({ ...x, collected: String(x.collected) })),
      totals: purchaseAttribution.rows.reduce((t, x) => ({
        purchases: t.purchases + x.purchases, with_referral: t.with_referral + x.with_referral,
        with_last_visit: t.with_last_visit + x.with_last_visit, source_changed: t.source_changed + x.source_changed,
      }), { purchases: 0, with_referral: 0, with_last_visit: 0, source_changed: 0 }),
      truncated: purchaseAttribution.rows.length >= 50,
    },
    referrers: referrers.rows, devices: devices.rows, browsers: browsers.rows, os: os.rows, countries: countries.rows, cities: cities.rows, languages: langs.rows,
    heatmap: heat.rows,
    truncated: { pages: pages.rows.length >= 200, entry_pages: entries.rows.length >= 100, sources: sources.rows.length >= 300, referrers: referrers.rows.length >= 50 },
    recent: (await visits(actor, { ...f, limit: 12 })).items,
    notes: [
      'الأيام بتوقيت الرياض، والبوتات مستبعدة. الزيارة جلسة واحدة، والارتداد زيارة بصفحة واحدة وبلا نقرة أو بدء نموذج.',
      'صفحات الموقع تسجّل كل مشاهدة منذ 15 ديسمبر 2026؛ قبلها كانت تُسجّل فقط الزيارات التي تحمل معاملات حملة أو كود مسوّق، فأرقام ما قبلها ناقصة بطبيعتها.',
      'عند تفعيل فلتر زيارات، العملاء المحتملون والمبالغ يُحسبون فقط إذا طابقت زيارة العميل نفسه الفلتر.',
      'متوسط مدة الجلسة يُحسب من الجلسات المقاسة فقط (أكثر من لحظة واحدة)؛ الجلسة بلحظة واحدة لا تدخل المتوسط.',
      'العمولة لأول إحالة صحيحة خلال 90 يومًا كما هي. «آخر مصدر قبل الشراء» قراءة تحليلية فقط: آخر زيارة مسجلة للزائر نفسه في يوم الشراء أو قبله (تاريخ الشراء مسجل باليوم فقط)، ولا تغيّر العمولة ولا إسنادها.',
    ],
  };
}

// Visit feed: newest first, with the ordered trail of pages and what happened in the visit.
async function visits(actor, f = {}) {
  requirePerm(actor, 'analytics.read');
  const r = range(f); const fl = filters(f);
  const limit = Math.min(100, Math.max(1, parseInt(f.limit, 10) || 30));
  const a = [r.from, r.to, ...fl.args];
  let before = '';
  if (f.before) { if (!/^\d+$/.test(String(f.before))) fail(400, 'before must be a visit id'); a.push(Number(f.before)); before = ` AND v.id < $${a.length}`; }
  a.push(limit);
  const label = await labeller();
  const rows = (await query(`SELECT v.id, v.visitor_id, v.started_at, v.last_activity_at, EXTRACT(EPOCH FROM v.last_activity_at - v.started_at)::int AS duration,
      ${NORM('v.landing_path')} AS entry, v.referrer_host, v.utm_source, v.utm_medium, v.utm_campaign, v.utm_content, v.utm_term, ${SOURCE} AS source, ${CHANNEL} AS channel,
      ${DEVICE} AS device, ${BROWSER} AS browser, ${OS} AS os, v.country, v.city, v.link_id, tl.code AS link_code,
      EXISTS (SELECT 1 FROM visits p WHERE p.visitor_id = v.visitor_id AND p.started_at < v.started_at) AS returning,
      (SELECT json_agg(json_build_object('path', ${NORM('e.path')}, 'at', e.at, 'title', e.data->>'title') ORDER BY e.at) FROM tracking_events e WHERE e.visit_id = v.id AND e.type = 'page_view') AS trail,
      (SELECT json_object_agg(t.type, t.n) FROM (SELECT e.type, count(*)::int AS n FROM tracking_events e WHERE e.visit_id = v.id AND e.type <> 'page_view' GROUP BY 1) t) AS actions,
      (SELECT json_agg(json_build_object('id', l.id, 'status', l.status) ORDER BY l.id) FROM hub_leads l WHERE l.visit_id = v.id AND l.status <> 'spam') AS leads,
      (SELECT ac.code FROM attribution_touchpoints t JOIN affiliate_codes ac ON upper(ac.code) = upper(t.code_raw) WHERE t.visit_id = v.id ORDER BY t.at LIMIT 1) AS affiliate_code
    FROM visits v LEFT JOIN tracking_links tl ON tl.id = v.link_id
    WHERE NOT v.is_bot AND v.started_at >= ${D0} AND v.started_at < ${D1}${fl.where}${before}
    ORDER BY v.id DESC LIMIT $${a.length}`, a)).rows;
  const showLeads = can(actor, 'leads.read');
  const items = rows.map(v => {
    const trail = (v.trail || []).filter(t => t.path);
    if (!trail.length && v.entry) trail.push({ path: v.entry, at: v.started_at, title: null });
    return { id: Number(v.id), visitor_id: v.visitor_id, started_at: v.started_at, last_activity_at: v.last_activity_at, duration_seconds: v.duration,
      entry: v.entry, entry_label: label(v.entry), source: v.source, channel: v.channel, referrer_host: v.referrer_host,
      utm: { source: v.utm_source, medium: v.utm_medium, campaign: v.utm_campaign, content: v.utm_content, term: v.utm_term },
      link_code: v.link_code, affiliate_code: v.affiliate_code, device: v.device, browser: v.browser, os: v.os, country: v.country, city: v.city, returning: v.returning,
      pages: trail.map(t => ({ path: t.path, label: label(t.path, t.title), at: t.at })), page_count: trail.length,
      actions: v.actions || {}, leads: showLeads ? (v.leads || []) : (v.leads || []).map(() => ({})) };
  });
  return { range: { from: r.from, to: r.to, timezone: TZ }, filters: fl.active, items, next_before: items.length === limit ? items[items.length - 1].id : null };
}

// One visitor's whole journey — shared read model (modules/analytics/
// journey.js, same as NX Orbit): grouped sessions, summary card data and
// Riyadh-day counters. Duration is null when unmeasured, never zero.
async function journey(actor, visitorId, f = {}) {
  requirePerm(actor, 'analytics.read');
  return visitorJourney({ tenantId: null, tenantScoped: false, visitorId,
    label: await labeller(), showLeads: can(actor, 'leads.read'),
    limit: f.limit, offset: f.offset });
}

module.exports = { overview, visits, journey, CHANNELS };
