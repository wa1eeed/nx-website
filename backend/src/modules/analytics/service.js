'use strict';
/* Unified analytics (Spec §19, §54). Read-only SQL over the operational tables; no
 * separate store, no sampling, no AI. Funnel:
 *   visits → page views → CTA clicks / WhatsApp clicks → form starts → leads (form + manual)
 *   → qualified → customers → opportunities → confirmed payments (collected) → commissions.
 * Rules (§54):
 *  - bots and spam/duplicate leads are excluded; each lead counts once;
 *  - money is collected money only (confirmed payments minus refunds); there is no
 *    contract-value field, so "contracted" is not mixed in;
 *  - two attribution views are labelled separately: page/source = where the lead
 *    converted (lead-source model); affiliate = the locked referral (first valid touch).
 *  - conversion rates are computed from real counts; nothing is assumed (§12). */
const { query } = require('../../db/pool');
const { requirePerm, can } = require('../../core/actor');
const { HttpError } = require('../../lib/http');
const M = require('../../lib/money');

const fail = (s, m) => { throw new HttpError(s, m, 'bad_request'); };
const H = (v) => (v == null ? 0 : M.toHalalas(String(v)));
const S = (h) => M.fromHalalas(h);
const DEVICE = `CASE WHEN v.ua ~* '(ipad|tablet)' THEN 'tablet' WHEN v.ua ~* '(mobi|android|iphone)' THEN 'mobile' ELSE 'desktop' END`;
const SOURCE = `COALESCE(NULLIF(v.utm_source,''), NULLIF(v.referrer_host,''), 'direct')`;
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

function range(f) {
  const today = new Date().toISOString().slice(0, 10);
  const to = f.to ? String(f.to) : today;
  const from = f.from ? String(f.from) : new Date(Date.parse(to) - 29 * 864e5).toISOString().slice(0, 10);
  for (const d of [from, to]) if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d))) fail(400, 'from/to must be YYYY-MM-DD');
  if (from > to) fail(400, 'from is after to');
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > 731) fail(400, 'range is limited to two years');
  return { from, to };
}

// Build reusable WHERE fragments for each entity from one filter set.
async function scope(f) {
  const r = range(f);
  const args = [r.from, r.to];
  const p = (v) => { args.push(v); return `$${args.length}`; };
  let pageId = null;
  if (f.page) {
    const pg = (await query(/^\d+$/.test(String(f.page)) ? 'SELECT id FROM landing_pages WHERE id=$1' : 'SELECT id FROM landing_pages WHERE slug=$1', [String(f.page)])).rows[0];
    if (!pg) throw new HttpError(404, 'page not found', 'not_found');
    pageId = Number(pg.id);
  }
  const campaignId = f.campaign ? Number(f.campaign) || 0 : null;
  const affiliateId = f.affiliate ? Number(f.affiliate) || 0 : null;
  const productId = f.product ? Number(f.product) || 0 : null;
  const source = f.source ? String(f.source).slice(0, 120) : null;
  const visit = []; const lead = []; const pay = [];
  if (pageId) { const x = p(pageId); visit.push(`v.page_id = ${x}`); lead.push(`l.page_id = ${x}`); }
  if (campaignId) { const x = p(campaignId);
    visit.push(`v.page_id IN (SELECT page_id FROM campaign_pages WHERE campaign_id = ${x})`);
    lead.push(`(l.campaign_id = ${x} OR l.page_id IN (SELECT page_id FROM campaign_pages WHERE campaign_id = ${x}))`); }
  if (affiliateId) { const x = p(affiliateId);
    visit.push(`EXISTS (SELECT 1 FROM attribution_touchpoints t WHERE t.visit_id = v.id AND t.profile_id = ${x} AND t.outcome IN ('attributed','repeat'))`);
    lead.push(`EXISTS (SELECT 1 FROM referrals rr WHERE rr.lead_id = l.id AND rr.profile_id = ${x})`); }
  if (source) { const x = p(source);
    visit.push(`${SOURCE} = ${x}`);
    lead.push(`EXISTS (SELECT 1 FROM visits v WHERE v.id = l.visit_id AND ${SOURCE} = ${x})`); }
  if (productId) pay.push(`pr.product_id = ${p(productId)}`);
  return { ...r, args, pageId, campaignId, affiliateId, productId, source,
    visitWhere: visit.length ? ' AND ' + visit.join(' AND ') : '',
    leadWhere: lead.length ? ' AND ' + lead.join(' AND ') : '',
    payWhere: pay.length ? ' AND ' + pay.join(' AND ') : '' };
}
// payments joined to their lead (directly or through the opportunity) so lead filters apply
const PAY_FROM = `FROM payment_records pr LEFT JOIN opportunities o ON o.id = pr.opportunity_id
  LEFT JOIN hub_leads l ON l.id = COALESCE(pr.lead_id, o.lead_id)`;
const PAY_OK = `pr.status IN ('confirmed','partially_refunded','refunded','reversed') AND pr.paid_at BETWEEN $1::date AND $2::date`;
const REFUNDED = `(SELECT COALESCE(sum(x.amount),0) FROM refund_records x WHERE x.payment_id = pr.id)`;
const REFUNDED_NET = `(SELECT COALESCE(sum(x.eligible_net_amount),0) FROM refund_records x WHERE x.payment_id = pr.id)`;
const leadFilterForPay = (sc) => (sc.leadWhere ? `AND l.id IS NOT NULL ${sc.leadWhere}` : '');

async function funnel(actor, f = {}) {
  requirePerm(actor, 'analytics.read');
  const sc = await scope(f);
  const V = `FROM visits v WHERE NOT v.is_bot AND v.started_at >= $1::date AND v.started_at < $2::date + 1 ${sc.visitWhere}`;
  const vis = (await query(`SELECT count(*)::int AS visits, count(DISTINCT v.visitor_id)::int AS visitors ${V}`, sc.args)).rows[0];
  const ev = (await query(`SELECT e.type, count(*)::int AS n FROM tracking_events e JOIN visits v ON v.id = e.visit_id
    WHERE NOT e.is_bot AND e.at >= $1::date AND e.at < $2::date + 1 ${sc.visitWhere} GROUP BY e.type`, sc.args)).rows;
  const evn = Object.fromEntries(ev.map(r => [r.type, r.n]));
  const L = `FROM hub_leads l WHERE l.status <> 'spam' AND l.duplicate_of IS NULL AND l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.created_at >= $1::date AND l.created_at < $2::date + 1 ${sc.leadWhere}`;
  const ld = (await query(`SELECT count(*)::int AS leads, count(*) FILTER (WHERE l.status IN ('qualified','converted'))::int AS qualified,
      count(*) FILTER (WHERE l.status = 'converted')::int AS customers, count(*) FILTER (WHERE l.source = 'form')::int AS form_leads,
      count(*) FILTER (WHERE l.source = 'whatsapp')::int AS whatsapp_leads, count(*) FILTER (WHERE l.affiliate_profile_id IS NOT NULL)::int AS affiliate_leads,
      (SELECT count(*)::int FROM opportunities o WHERE o.lead_id IN (SELECT l.id ${L})) AS opportunities,
      (SELECT count(*)::int FROM referrals r WHERE r.status = 'successful' AND r.lead_id IN (SELECT l.id ${L})) AS successful_referrals ${L}`, sc.args)).rows[0];
  const money = (await query(`SELECT pr.currency, count(*)::int AS payments, sum(pr.amount) AS gross, sum(${REFUNDED}) AS refunded,
      sum(pr.amount - ${REFUNDED}) AS collected, sum(pr.eligible_net_amount - ${REFUNDED_NET}) AS net_collected
    ${PAY_FROM} WHERE ${PAY_OK} ${sc.payWhere} ${leadFilterForPay(sc)} GROUP BY pr.currency ORDER BY pr.currency`, sc.args)).rows;
  const com = can(actor, 'commissions.read') ? (await query(`SELECT c.currency,
      sum(c.amount) FILTER (WHERE c.status IN ('pending','under_review','approved','payable')) AS due,
      sum(c.amount) FILTER (WHERE c.status = 'paid') AS paid, count(*) FILTER (WHERE c.amount IS NULL AND c.status = 'under_review')::int AS needs_rule
    FROM commission_records c JOIN payment_records pr ON pr.id = c.payment_id LEFT JOIN opportunities o ON o.id = pr.opportunity_id
    LEFT JOIN hub_leads l ON l.id = COALESCE(pr.lead_id, o.lead_id)
    WHERE pr.paid_at BETWEEN $1::date AND $2::date ${sc.payWhere} ${leadFilterForPay(sc)} GROUP BY c.currency`, sc.args)).rows : null;
  const main = money.find(m => m.currency === 'SAR') || money[0];
  const netH = main ? H(main.net_collected) : 0; const colH = main ? H(main.collected) : 0;
  let roi = null;
  if (sc.campaignId) {
    const c = (await query('SELECT cost_amount, currency FROM campaigns WHERE id=$1', [sc.campaignId])).rows[0];
    if (c && c.cost_amount != null && H(c.cost_amount) > 0 && main && main.currency === c.currency) {
      const comH = com ? H((com.find(x => x.currency === c.currency) || {}).due) + H((com.find(x => x.currency === c.currency) || {}).paid) : 0;
      roi = { cost: c.cost_amount, currency: c.currency, net_revenue: S(netH), commissions: S(comH), roi_percent: pct(netH - comH - H(c.cost_amount), H(c.cost_amount)) };
    }
  }
  const affCom = com && com.length ? com.reduce((s, x) => s + H(x.due) + H(x.paid), 0) : 0;
  const affCustomers = (await query(`SELECT count(*)::int AS n FROM referrals r JOIN hub_leads l ON l.id = r.lead_id
    WHERE r.status = 'successful' AND l.created_at >= $1::date AND l.created_at < $2::date + 1 ${sc.leadWhere}`, sc.args)).rows[0].n;
  return {
    range: { from: sc.from, to: sc.to }, filters: { page: sc.pageId, campaign: sc.campaignId, affiliate: sc.affiliateId, product: sc.productId, source: sc.source },
    traffic: { visits: vis.visits, unique_visitors: vis.visitors, page_views: evn.page_view || 0, cta_clicks: evn.cta_click || 0, whatsapp_clicks: evn.whatsapp_click || 0,
      form_starts: evn.form_start || 0, form_submits: evn.form_submit || 0, short_link_clicks: evn.short_link_click || 0 },
    leads: ld,
    money: money.map(m => ({ currency: m.currency, payments: m.payments, gross: m.gross, refunded: m.refunded, collected: m.collected, net_collected: m.net_collected })),
    commissions: com && com.map(c => ({ currency: c.currency, due: c.due || '0.00', paid: c.paid || '0.00', needs_rule: c.needs_rule })),
    rates: {
      visitor_to_lead: pct(ld.leads, vis.visitors), lead_to_qualified: pct(ld.qualified, ld.leads), lead_to_customer: pct(ld.customers, ld.leads),
      form_abandonment: evn.form_start ? pct(Math.max(0, (evn.form_start || 0) - (evn.form_submit || 0)), evn.form_start) : null,
      cta_click_rate: pct(evn.cta_click || 0, evn.page_view || 0),
      revenue_per_visitor: main && vis.visitors ? S(Math.round(colH / vis.visitors)) : null, revenue_per_lead: main && ld.leads ? S(Math.round(colH / ld.leads)) : null,
      affiliate_acquisition_cost: com && affCustomers ? S(Math.round(affCom / affCustomers)) : null, currency: main ? main.currency : null },
    roi,
    note_codes: ['exclusions', 'collected_money', 'attribution_models', ...(sc.productId ? ['product_payments_only'] : [])],
    notes: [
      'Bots, spam and duplicate leads are excluded. Each lead counts once.',
      'Money is collected money: confirmed payments minus refunds, by payment date. There is no contract value in the Hub, so nothing contracted is mixed in.',
      'Page and source views use the lead-source model (where the lead converted). Affiliate views use the locked referral (first valid touch, 90-day policy).',
      ...(sc.productId ? ['The product filter applies to payments only: leads and traffic are not linked to a product.'] : []),
    ],
  };
}

async function breakdown(actor, f = {}) {
  requirePerm(actor, 'analytics.read');
  const by = String(f.by || 'page');
  const sc = await scope(f);
  const V = `FROM visits v WHERE NOT v.is_bot AND v.started_at >= $1::date AND v.started_at < $2::date + 1 ${sc.visitWhere}`;
  const Lw = `l.status <> 'spam' AND l.duplicate_of IS NULL AND l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.created_at >= $1::date AND l.created_at < $2::date + 1 ${sc.leadWhere}`;
  let rows;
  if (by === 'page') {
    rows = (await query(`WITH vv AS (SELECT COALESCE(v.page_id, 0) AS k, count(*)::int AS visits, count(DISTINCT v.visitor_id)::int AS visitors ${V} GROUP BY 1),
      ll AS (SELECT COALESCE(l.page_id, 0) AS k, count(*)::int AS leads, count(*) FILTER (WHERE l.status='converted')::int AS customers FROM hub_leads l WHERE ${Lw} GROUP BY 1),
      mm AS (SELECT COALESCE(l.page_id, 0) AS k, sum(pr.amount - ${REFUNDED}) AS collected ${PAY_FROM} WHERE ${PAY_OK} ${sc.payWhere} ${leadFilterForPay(sc)} GROUP BY 1)
      SELECT NULLIF(COALESCE(vv.k, ll.k, mm.k), 0) AS key, p.slug AS label, COALESCE(vv.visits,0) AS visits, COALESCE(vv.visitors,0) AS visitors, COALESCE(ll.leads,0) AS leads,
        COALESCE(ll.customers,0) AS customers, COALESCE(mm.collected,0) AS collected
      FROM vv FULL JOIN ll ON ll.k = vv.k FULL JOIN mm ON mm.k = COALESCE(vv.k, ll.k)
      LEFT JOIN landing_pages p ON p.id = COALESCE(vv.k, ll.k, mm.k) ORDER BY visits DESC, leads DESC LIMIT 50`, sc.args)).rows;
  } else if (by === 'source' || by === 'device') {
    const K = by === 'source' ? SOURCE : DEVICE;
    rows = (await query(`WITH vv AS (SELECT ${K} AS k, count(*)::int AS visits, count(DISTINCT v.visitor_id)::int AS visitors ${V} GROUP BY 1),
      ll AS (SELECT ${K} AS k, count(*)::int AS leads, count(*) FILTER (WHERE l.status='converted')::int AS customers FROM hub_leads l JOIN visits v ON v.id = l.visit_id WHERE ${Lw} GROUP BY 1)
      SELECT COALESCE(vv.k, ll.k) AS key, COALESCE(vv.k, ll.k) AS label, COALESCE(vv.visits,0) AS visits, COALESCE(vv.visitors,0) AS visitors, COALESCE(ll.leads,0) AS leads, COALESCE(ll.customers,0) AS customers, NULL AS collected
      FROM vv FULL JOIN ll ON ll.k = vv.k ORDER BY visits DESC LIMIT 50`, sc.args)).rows;
  } else if (by === 'affiliate') {
    rows = (await query(`SELECT ap.id AS key, ap.display_name AS label,
        (SELECT count(*)::int FROM attribution_touchpoints t WHERE t.profile_id = ap.id AND t.outcome IN ('attributed','repeat') AND t.at >= $1::date AND t.at < $2::date + 1) AS visits,
        (SELECT count(DISTINCT t.visitor_id)::int FROM attribution_touchpoints t WHERE t.profile_id = ap.id AND t.outcome IN ('attributed','repeat') AND t.at >= $1::date AND t.at < $2::date + 1) AS visitors,
        (SELECT count(*)::int FROM referrals r JOIN hub_leads l ON l.id = r.lead_id WHERE r.profile_id = ap.id AND ${Lw}) AS leads,
        (SELECT count(*)::int FROM referrals r JOIN hub_leads l ON l.id = r.lead_id WHERE r.profile_id = ap.id AND r.status = 'successful' AND ${Lw}) AS customers,
        (SELECT COALESCE(sum(pr.amount - ${REFUNDED}),0) FROM payment_records pr JOIN referrals r ON r.id = pr.referral_id WHERE r.profile_id = ap.id AND ${PAY_OK} ${sc.payWhere}) AS collected,
        ${can(actor, 'commissions.read') ? `(SELECT COALESCE(sum(c.amount),0) FROM commission_records c JOIN payment_records pr ON pr.id = c.payment_id WHERE c.profile_id = ap.id AND c.status <> 'reversed' AND pr.paid_at BETWEEN $1::date AND $2::date)` : 'NULL'} AS commissions
      FROM affiliate_profiles ap WHERE ap.status IN ('active','suspended') ${sc.affiliateId ? `AND ap.id = $${sc.args.indexOf(sc.affiliateId) + 1}` : ''}
      ORDER BY visits DESC LIMIT 50`, sc.args)).rows;
  } else if (by === 'campaign') {
    rows = (await query(`SELECT c.id AS key, c.name AS label,
        (SELECT count(*)::int FROM visits v WHERE NOT v.is_bot AND v.page_id IN (SELECT page_id FROM campaign_pages WHERE campaign_id = c.id) AND v.started_at >= $1::date AND v.started_at < $2::date + 1) AS visits,
        (SELECT count(DISTINCT v.visitor_id)::int FROM visits v WHERE NOT v.is_bot AND v.page_id IN (SELECT page_id FROM campaign_pages WHERE campaign_id = c.id) AND v.started_at >= $1::date AND v.started_at < $2::date + 1) AS visitors,
        (SELECT count(*)::int FROM hub_leads l WHERE (l.campaign_id = c.id OR l.page_id IN (SELECT page_id FROM campaign_pages WHERE campaign_id = c.id)) AND l.status <> 'spam' AND l.duplicate_of IS NULL AND l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.created_at >= $1::date AND l.created_at < $2::date + 1) AS leads,
        (SELECT count(*)::int FROM hub_leads l WHERE (l.campaign_id = c.id OR l.page_id IN (SELECT page_id FROM campaign_pages WHERE campaign_id = c.id)) AND l.status = 'converted' AND l.created_at >= $1::date AND l.created_at < $2::date + 1) AS customers,
        (SELECT COALESCE(sum(pr.amount - ${REFUNDED}),0) ${PAY_FROM} WHERE ${PAY_OK} AND (l.campaign_id = c.id OR l.page_id IN (SELECT page_id FROM campaign_pages WHERE campaign_id = c.id))) AS collected,
        c.cost_amount AS cost
      FROM campaigns c ORDER BY visits DESC LIMIT 50`, [sc.from, sc.to])).rows;
  } else if (by === 'day') {
    rows = (await query(`WITH d AS (SELECT generate_series($1::date, $2::date, interval '1 day')::date AS k),
      vv AS (SELECT v.started_at::date AS k, count(*)::int AS visits, count(DISTINCT v.visitor_id)::int AS visitors ${V} GROUP BY 1),
      ll AS (SELECT l.created_at::date AS k, count(*)::int AS leads, count(*) FILTER (WHERE l.status='converted')::int AS customers FROM hub_leads l WHERE ${Lw} GROUP BY 1),
      mm AS (SELECT pr.paid_at AS k, sum(pr.amount - ${REFUNDED}) AS collected ${PAY_FROM} WHERE ${PAY_OK} ${sc.payWhere} ${leadFilterForPay(sc)} GROUP BY 1)
      SELECT d.k::text AS key, d.k::text AS label, COALESCE(vv.visits,0) AS visits, COALESCE(vv.visitors,0) AS visitors, COALESCE(ll.leads,0) AS leads, COALESCE(ll.customers,0) AS customers, COALESCE(mm.collected,0) AS collected
      FROM d LEFT JOIN vv ON vv.k = d.k LEFT JOIN ll ON ll.k = d.k LEFT JOIN mm ON mm.k = d.k ORDER BY d.k`, sc.args)).rows;
  } else fail(400, 'by must be page, source, device, affiliate, campaign or day');
  return { by, range: { from: sc.from, to: sc.to }, items: rows.map(r => ({ key: r.key == null ? null : String(r.key), label: r.label || (r.key == null ? '—' : String(r.key)),
    visits: Number(r.visits), unique_visitors: Number(r.visitors), leads: Number(r.leads), customers: Number(r.customers),
    visitor_to_lead: pct(Number(r.leads), Number(r.visitors)), collected: r.collected == null ? null : String(r.collected),
    ...(r.commissions !== undefined ? { commissions: r.commissions == null ? null : String(r.commissions) } : {}), ...(r.cost !== undefined ? { cost: r.cost } : {}) })) };
}

// Page detail (§19): engagement that only makes sense per page.
async function pageEngagement(actor, f = {}) {
  requirePerm(actor, 'analytics.read');
  if (!f.page) fail(400, 'page is required');
  const sc = await scope(f);
  const E = `FROM tracking_events e JOIN visits v ON v.id = e.visit_id WHERE NOT e.is_bot AND e.at >= $1::date AND e.at < $2::date + 1 ${sc.visitWhere}`;
  const scroll = (await query(`SELECT (e.data->>'depth')::int AS depth, count(DISTINCT e.visit_id)::int AS visits ${E} AND e.type='scroll_depth' GROUP BY 1 ORDER BY 1`, sc.args)).rows;
  const ctas = (await query(`SELECT COALESCE(e.data->>'cta','') AS cta, COALESCE(e.data->>'goal','') AS goal, count(*)::int AS clicks ${E} AND e.type='cta_click' GROUP BY 1,2 ORDER BY 3 DESC LIMIT 20`, sc.args)).rows;
  const refs = (await query(`SELECT COALESCE(NULLIF(v.referrer_host,''),'direct') AS referrer, count(*)::int AS visits FROM visits v WHERE NOT v.is_bot AND v.started_at >= $1::date AND v.started_at < $2::date + 1 ${sc.visitWhere} GROUP BY 1 ORDER BY 2 DESC LIMIT 15`, sc.args)).rows;
  const utm = (await query(`SELECT COALESCE(v.utm_source,'') AS source, COALESCE(v.utm_medium,'') AS medium, COALESCE(v.utm_campaign,'') AS campaign, count(*)::int AS visits
    FROM visits v WHERE NOT v.is_bot AND v.started_at >= $1::date AND v.started_at < $2::date + 1 ${sc.visitWhere} AND v.utm_source IS NOT NULL GROUP BY 1,2,3 ORDER BY 4 DESC LIMIT 15`, sc.args)).rows;
  return { range: { from: sc.from, to: sc.to }, scroll_depth: scroll, cta_clicks: ctas, referrers: refs, utm };
}

// Landing page performance (owner 6.83): every published page tied to its visits, form
// submissions (requests) and conversion rate, with the sources behind both. Visits are the
// distinct sessions that viewed the page (page_view events carry the page id, so a session
// viewing two landing pages counts for each); submissions are the stored requests for the
// page, spam excluded. A page with no recorded visits has no rate: null, never an invented
// number. Sources merge visit sources and submission sources (UTM first, then referring
// host; 'direct' when a visit recorded neither, 'unknown' for older requests with no source
// captured at all).
async function landingPerformance(actor, f = {}) {
  requirePerm(actor, 'analytics.read');
  const r = range(f);
  const args = [r.from, r.to];
  const pages = (await query(`SELECT p.id, p.slug, p.lang, p.internal_name, p.published_at,
      COALESCE(v.visits, 0) AS visits, COALESCE(v.page_views, 0) AS page_views, COALESCE(v.visitors, 0) AS visitors,
      COALESCE(s.submissions, 0) AS submissions, COALESCE(s.spam, 0) AS spam_submissions, s.last_submission_at
    FROM landing_pages p
    LEFT JOIN (SELECT e.page_id, count(DISTINCT e.visit_id)::int AS visits, count(*)::int AS page_views,
        count(DISTINCT e.visitor_id)::int AS visitors
      FROM tracking_events e WHERE e.type = 'page_view' AND NOT e.is_bot AND e.page_id IS NOT NULL
        AND e.at >= $1::date AND e.at < $2::date + 1 GROUP BY e.page_id) v ON v.page_id = p.id
    LEFT JOIN (SELECT COALESCE(s.page_id, lp.id) AS page_id,
        count(*) FILTER (WHERE NOT s.is_spam)::int AS submissions,
        count(*) FILTER (WHERE s.is_spam)::int AS spam,
        max(s.created_at) FILTER (WHERE NOT s.is_spam) AS last_submission_at
      FROM form_submissions s
      LEFT JOIN landing_pages lp ON s.page_id IS NULL AND s.source_path IN ('/landing/' || lp.slug, '/landing/' || lp.slug || '/')
      WHERE s.created_at >= $1::date AND s.created_at < $2::date + 1
      GROUP BY COALESCE(s.page_id, lp.id)) s ON s.page_id = p.id
    WHERE p.status = 'published'
    ORDER BY COALESCE(s.submissions, 0) DESC, COALESCE(v.visits, 0) DESC, p.slug`, args)).rows;
  const srcRows = (await query(`WITH vs AS (
      SELECT e.page_id, ${SOURCE} AS source, NULLIF(v.utm_medium, '') AS medium, NULLIF(v.utm_campaign, '') AS campaign,
        count(DISTINCT e.visit_id)::int AS visits, 0 AS submissions
      FROM tracking_events e JOIN visits v ON v.id = e.visit_id
      WHERE e.type = 'page_view' AND NOT e.is_bot AND e.page_id IS NOT NULL
        AND e.at >= $1::date AND e.at < $2::date + 1
      GROUP BY e.page_id, ${SOURCE}, v.utm_medium, v.utm_campaign),
    ss AS (
      SELECT COALESCE(s.page_id, lp.id) AS page_id,
        COALESCE(NULLIF(s.utm_source, ''), NULLIF(v.utm_source, ''), NULLIF(s.referrer_host, ''), NULLIF(v.referrer_host, ''),
          CASE WHEN s.visit_id IS NOT NULL THEN 'direct' ELSE 'unknown' END) AS source,
        COALESCE(NULLIF(s.utm_medium, ''), NULLIF(v.utm_medium, '')) AS medium,
        COALESCE(NULLIF(s.utm_campaign, ''), NULLIF(v.utm_campaign, '')) AS campaign,
        0 AS visits, count(*)::int AS submissions
      FROM form_submissions s
      LEFT JOIN visits v ON v.id = s.visit_id
      LEFT JOIN landing_pages lp ON s.page_id IS NULL AND s.source_path IN ('/landing/' || lp.slug, '/landing/' || lp.slug || '/')
      WHERE NOT s.is_spam AND s.created_at >= $1::date AND s.created_at < $2::date + 1
      GROUP BY COALESCE(s.page_id, lp.id), source, medium, campaign)
    SELECT page_id, source, medium, campaign, sum(visits)::int AS visits, sum(submissions)::int AS submissions
    FROM (SELECT * FROM vs UNION ALL SELECT * FROM ss) u
    WHERE page_id IS NOT NULL
    GROUP BY page_id, source, medium, campaign
    ORDER BY page_id, submissions DESC, visits DESC`, args)).rows;
  const byPage = new Map();
  for (const s of srcRows) {
    const k = Number(s.page_id);
    if (!byPage.has(k)) byPage.set(k, []);
    if (byPage.get(k).length < 5) byPage.get(k).push({ source: s.source, medium: s.medium || null, campaign: s.campaign || null,
      visits: Number(s.visits), submissions: Number(s.submissions) });
  }
  const items = pages.map(p => {
    const visits = Number(p.visits); const submissions = Number(p.submissions);
    return { id: Number(p.id), slug: p.slug, lang: p.lang, name: p.internal_name, path: `/landing/${p.slug}/`,
      published_at: p.published_at, visits, page_views: Number(p.page_views), unique_visitors: Number(p.visitors),
      submissions, spam_submissions: Number(p.spam_submissions), last_submission_at: p.last_submission_at,
      conversion_rate: pct(submissions, visits), has_data: visits > 0 || submissions > 0,
      sources: byPage.get(Number(p.id)) || [] };
  });
  const totals = items.reduce((t, i) => ({ visits: t.visits + i.visits, page_views: t.page_views + i.page_views,
    submissions: t.submissions + i.submissions }), { visits: 0, page_views: 0, submissions: 0 });
  return { range: r, items, totals: { ...totals, pages: items.length,
      pages_with_data: items.filter(i => i.has_data).length, conversion_rate: pct(totals.submissions, totals.visits) },
    notes: [
      'Visits are distinct sessions that viewed the page; page views count every view. Bots are excluded.',
      'Submissions are stored form requests for the page; spam submissions are shown separately and never counted in the rate.',
      'A page with no recorded visits has no conversion rate. Sources come from UTM parameters first, then the referring host.',
    ] };
}

module.exports = { funnel, breakdown, pageEngagement, landingPerformance };
