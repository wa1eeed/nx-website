'use strict';
/* Email center (owner 6.55): the team emails one customer, a segment or everyone from /admin, in the
 * branded customer template (mailer.customerLayout). Every email is a row in outbound_emails and is
 * tracked through every Resend event (requests.trackEvent matches it by provider id). Bulk sends go
 * through the outbox one recipient at a time, skip anyone who unsubscribed, and carry a one-click
 * unsubscribe link (RFC 8058). Request replies keep living in request_messages and are counted here. */
const crypto = require('crypto');
const { query, tx } = require('../../db/pool');
const { on, emit } = require('../../core/events');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { getSetting } = require('../../core/settings');
const { HttpError } = require('../../lib/http');
const config = require('../../config');
const mailer = require('../../services/mailer');

const fail = (s, m, c = 'bad_request') => { throw new HttpError(s, m, c); };
const clean = (v, max) => { if (v == null) return null; const s = String(v).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim(); return s ? s.slice(0, max) : null; };
const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
const MAX_RECIPIENTS = 5000;

// ---------- unsubscribe tokens: lead id + HMAC, no table ----------
const sig = (id) => crypto.createHmac('sha256', config.sessionSecret).update(`unsub:${id}`).digest('base64url').slice(0, 24);
const unsubToken = (leadId) => `${Number(leadId)}.${sig(Number(leadId))}`;
function leadOfToken(tok) {
  const m = /^(\d{1,12})\.([A-Za-z0-9_-]{24})$/.exec(String(tok || ''));
  if (!m) return null;
  const a = Buffer.from(m[2]); const b = Buffer.from(sig(Number(m[1])));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? Number(m[1]) : null;
}
const unsubUrl = (leadId) => `${siteUrl()}/t/u/${unsubToken(leadId)}`;
async function unsubscribe(tok) {
  const id = leadOfToken(tok); if (!id) return { ok: false };
  // Opt-out is per address (owner 6.126): every lead sharing it is opted
  // out, and a future lead with the same address inherits it.
  const lead = (await query('SELECT email FROM hub_leads WHERE id=$1', [id])).rows[0];
  if (lead && lead.email) {
    await query(`INSERT INTO email_optouts(email, source, lead_id) VALUES (lower($1),'unsubscribe',$2)
      ON CONFLICT (email) DO NOTHING`, [lead.email, id]);
    await query(`UPDATE hub_leads SET email_opt_out_at=COALESCE(email_opt_out_at, now())
      WHERE lower(email)=lower($1)`, [lead.email]);
  } else {
    await query(`UPDATE hub_leads SET email_opt_out_at=COALESCE(email_opt_out_at, now()) WHERE id=$1`, [id]);
  }
  await query(`INSERT INTO lead_activities(lead_id, actor_label, kind, body) VALUES ($1,'customer','note',$2)`, [id, 'ألغى العميل الاشتراك في رسائل البريد من رابط الإلغاء']);
  return { ok: true };
}

// ---------- rendering ----------
const fill = (s, lead) => String(s || '').replace(/\{\{\s*(name|الاسم)\s*\}\}/g, (lead && lead.name) || '').replace(/\s{2,}/g, ' ').replace(/ ([،,.!؟?])/g, '$1');
async function render({ lang = 'ar', subject, body, cta, ref, refLabel, leadId, unsub }) {
  const contact = (await getSetting({ query }, 'hub_contact')) || {};
  const m = (await getSetting({ query }, 'mail')) || {};
  const replyAddr = /<([^>]+)>/.exec(m.customer_from || '') ? /<([^>]+)>/.exec(m.customer_from)[1] : (contact.email || 'hello@nx.sa');
  const html = mailer.customerLayout({ ar: lang !== 'en', title: subject, body, cta, ref, refLabel, site: siteUrl(), logo: `${siteUrl()}/assets/images/logo.png`,
    contact: { email: contact.email || replyAddr, whatsapp: contact.whatsapp || '' }, unsubscribeUrl: unsub && leadId ? unsubUrl(leadId) : null });
  const text = [body, cta && cta.url ? `\n${cta.label || ''} ${cta.url}` : '', '\n—\nNX Solutions · nx.sa', unsub && leadId ? `\n${lang === 'en' ? 'Unsubscribe' : 'إلغاء الاشتراك'}: ${unsubUrl(leadId)}` : ''].join('');
  return { html, text };
}

// ---------- audience ----------
function audienceWhere(f = {}) {
  const args = []; const w = [`l.email IS NOT NULL`, `l.email <> ''`, `l.email_opt_out_at IS NULL`,
    `NOT EXISTS (SELECT 1 FROM email_optouts o WHERE o.email=lower(l.email))`, `l.status <> 'spam'`, `l.duplicate_of IS NULL`, `l.deleted_at IS NULL`, `l.merged_into_id IS NULL`, `l.archived_at IS NULL`];
  const add = (sql, v) => { args.push(v); w.push(sql.replace('$?', `$${args.length}`)); };
  const statuses = (Array.isArray(f.statuses) ? f.statuses : f.statuses ? String(f.statuses).split(',') : []).filter(s => /^[a-z_]{2,20}$/.test(s));
  if (statuses.length) add(`l.status = ANY($?::text[])`, statuses);
  if (f.source && /^[a-z]{2,12}$/.test(f.source)) add(`l.source = $?`, f.source);
  if (f.form && /^[a-z0-9-]{1,60}$/.test(f.form)) add(`EXISTS (SELECT 1 FROM form_submissions s JOIN forms ff ON ff.id=s.form_id WHERE s.lead_id=l.id AND ff.key=$?)`, f.form);
  if (f.converted === 'yes' || f.converted === true) w.push('l.customer_id IS NOT NULL');
  if (f.converted === 'no') w.push('l.customer_id IS NULL');
  if (f.affiliate === 'yes') w.push('l.affiliate_profile_id IS NOT NULL');
  if (f.from && !isNaN(Date.parse(f.from))) add(`l.created_at >= $?::date`, f.from);
  if (f.to && !isNaN(Date.parse(f.to))) add(`l.created_at < ($?::date + 1)`, f.to);
  return { args, where: `WHERE ${w.join(' AND ')}` };
}
async function recipients(kind, aud) {
  if (kind === 'single') {
    const l = (await query(`SELECT id, name, email, email_opt_out_at FROM hub_leads WHERE id=$1 AND deleted_at IS NULL AND merged_into_id IS NULL`, [Number(aud.lead_id) || 0])).rows[0];
    if (!l) fail(404, 'customer not found', 'not_found');
    if (!l.email) fail(400, 'this customer has no email address');
    return [l];
  }
  const { args, where } = audienceWhere(kind === 'all' ? {} : aud);
  return (await query(`SELECT DISTINCT ON (lower(l.email)) l.id, l.name, l.email FROM hub_leads l ${where} ORDER BY lower(l.email), l.created_at DESC LIMIT ${MAX_RECIPIENTS + 1}`, args)).rows;
}
async function audience(actor, f = {}) {
  requirePerm(actor, 'leads.read');
  const kind = ['single', 'segment', 'all'].includes(f.kind) ? f.kind : 'segment';
  const list = await recipients(kind, f);
  const opted = Number((await query(`SELECT count(*) FROM hub_leads WHERE email_opt_out_at IS NOT NULL`)).rows[0].count);
  return { count: Math.min(list.length, MAX_RECIPIENTS), capped: list.length > MAX_RECIPIENTS, opted_out: opted, sample: list.slice(0, 6).map(l => ({ id: Number(l.id), name: l.name, email: l.email })) };
}

// ---------- sending ----------
async function compose(actor, input = {}) {
  requirePerm(actor, 'leads.write');
  const kind = ['single', 'segment', 'all'].includes(input.kind) ? input.kind : fail(400, 'kind must be single, segment or all');
  const subject = clean(input.subject, 180) || fail(400, 'subject is required');
  const body = clean(input.body, 12000) || fail(400, 'message is empty');
  const lang = input.lang === 'en' ? 'en' : 'ar';
  let cta = null;
  if (input.cta && input.cta.url) {
    let u; try { u = new URL(String(input.cta.url)); } catch (_) { fail(400, 'button link must be a full https:// address'); }
    if (u.protocol !== 'https:') fail(400, 'button link must start with https://');
    cta = { url: u.href.slice(0, 500), label: clean(input.cta.label, 60) || (lang === 'en' ? 'Learn more' : 'اعرف أكثر') };
  }
  const aud = kind === 'segment' ? { statuses: input.statuses, source: input.source, form: input.form, converted: input.converted, affiliate: input.affiliate, from: input.from, to: input.to }
    : kind === 'single' ? { lead_id: Number(input.lead_id) || 0 } : {};
  const list = await recipients(kind, aud);
  if (!list.length) fail(400, 'no recipients match this audience');
  if (list.length > MAX_RECIPIENTS) fail(400, `up to ${MAX_RECIPIENTS} recipients per send; narrow the audience`);
  const name = clean(input.name, 120) || (kind === 'single' ? `رسالة إلى ${list[0].name || list[0].email}` : subject);
  const c = await tx(async (db) => {
    const row = (await db.query(`INSERT INTO email_campaigns(name, subject, body_text, lang, kind, audience, cta, recipients, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [name, subject, body, lang, kind, aud, cta, list.length, actor.label])).rows[0];
    for (const l of list) {
      const o = (await db.query(`INSERT INTO outbound_emails(campaign_id, lead_id, to_addr, to_name, subject, body_text, lang, sent_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [row.id, l.id, l.email, l.name, fill(subject, l), fill(body, l), lang, actor.label])).rows[0];
      if (kind !== 'single') await emit(db, 'email.outbound', { aggregateType: 'outbound_email', aggregateId: o.id, payload: { id: Number(o.id) }, idempotencyKey: `email.outbound:${o.id}` });
      else row.single = Number(o.id);
    }
    await db.query(`INSERT INTO lead_activities(lead_id, actor_label, kind, body) SELECT unnest($1::bigint[]), $2, 'note', $3`, [list.map(l => l.id), actor.label, `بريد من مركز المراسلات: ${subject}`]);
    await audit(db, actor, 'email.send', { entityType: 'email_campaign', entityId: row.id, after: { kind, subject, recipients: list.length } });
    return row;
  });
  if (c.single) { await deliver(c.single); }
  return campaign(actor, c.id);
}
async function deliver(id) {
  const o = (await query(`SELECT o.*, c.kind, c.cta, l.email_opt_out_at FROM outbound_emails o LEFT JOIN email_campaigns c ON c.id=o.campaign_id LEFT JOIN hub_leads l ON l.id=o.lead_id WHERE o.id=$1`, [id])).rows[0];
  if (!o || o.status !== 'queued') return;
  const bulk = o.kind !== 'single';
  const addrOptedOut = bulk && (await query('SELECT 1 FROM email_optouts WHERE email=lower($1)', [o.to_addr])).rows[0];
  if (bulk && (o.email_opt_out_at || addrOptedOut)) { await query(`UPDATE outbound_emails SET status='skipped', error='unsubscribed' WHERE id=$1`, [id]); return finish(o.campaign_id); }
  const m = (await getSetting({ query }, 'mail')) || {};
  const { html, text } = await render({ lang: o.lang, subject: o.subject, body: o.body_text, cta: o.cta, leadId: o.lead_id, unsub: bulk });
  const headers = { 'X-NX-Email': String(o.id) };
  if (bulk && o.lead_id) Object.assign(headers, { 'List-Unsubscribe': `<${unsubUrl(o.lead_id)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
  const res = await mailer.send({ to: o.to_addr, subject: o.subject, text, html, from: m.customer_from || undefined, replyTo: m.inbound_address || undefined, headers });
  await query(`UPDATE outbound_emails SET status=$2, provider_id=$3, error=$4, sent_at=now() WHERE id=$1`,
    [id, res.ok ? 'sent' : 'failed', res.id || null, res.ok ? null : String(res.error || res.status || (res.skipped ? 'email is not configured' : 'failed')).slice(0, 300)]);
  // A permanent rejection (unverified domain, invalid key) will fail every
  // remaining recipient the same way; fail the queued rest at once with the
  // same reason instead of calling Resend once per recipient (owner 6.180).
  if (bulk && mailer.isPermanent(res)) {
    await query(`UPDATE outbound_emails SET status='failed', error=$2, sent_at=now() WHERE campaign_id=$1 AND status='queued'`,
      [o.campaign_id, String(res.error || res.status).slice(0, 300)]);
  }
  // A personal email to one lead is documented contact (owner 6.130); bulk
  // campaign mail is marketing and never moves a lead out of "new".
  if (res.ok && !bulk && o.lead_id) await require('../leads/service').markContacted({ query }, o.lead_id, o.sent_by || 'system',
    'بريد شخصي من مركز المراسلات: خرج من «جديد» إلى «تم التواصل».').catch(() => {});
  // Events that beat the provider-id store are replayed now (owner 6.126).
  if (res.ok && res.id) await require('../requests/service').reconcileEmailEvents(res.id).catch(() => {});
  await finish(o.campaign_id);
  if (!res.ok && !bulk) fail(502, `${mailer.describeError(res)} الرسالة محفوظة كفاشلة في المراسلات، ومسودتك باقية كما هي.`, 'mail_failed');
}
async function finish(campaignId) {
  if (!campaignId) return;
  await query(`UPDATE email_campaigns c SET status = CASE WHEN EXISTS (SELECT 1 FROM outbound_emails WHERE campaign_id=c.id AND status='sent') THEN 'sent' ELSE 'failed' END, finished_at=now()
    WHERE c.id=$1 AND c.status='sending' AND NOT EXISTS (SELECT 1 FROM outbound_emails WHERE campaign_id=c.id AND status='queued')`, [campaignId]);
}
// one recipient per event; a short pause keeps under Resend's default 2 requests per second
on('email.outbound', 'send', async (ev) => { await deliver(Number(ev.payload.id)); if (require('../../config').env === 'production') await new Promise(r => setTimeout(r, 550)); });

// ---------- reading: stats, lists, one message ----------
// every Resend event type is counted (owner 6.123): delayed/suppressed/scheduled included, each
// counted once per message that ever reached that state, so a KPI always matches its list filter
const KPI = `count(*) FILTER (WHERE status IN ('sent','failed')) AS attempted,
  count(*) FILTER (WHERE status='sent') AS sent,
  count(*) FILTER (WHERE delivery ? 'delivered_at') AS delivered,
  count(*) FILTER (WHERE delivery ? 'opened_at') AS opened,
  count(*) FILTER (WHERE delivery ? 'clicked_at') AS clicked,
  count(*) FILTER (WHERE delivery ? 'bounced') AS bounced,
  count(*) FILTER (WHERE delivery ? 'complained_at') AS complained,
  count(*) FILTER (WHERE delivery ? 'delayed_at') AS delayed,
  count(*) FILTER (WHERE delivery ? 'suppressed_at') AS suppressed,
  count(*) FILTER (WHERE delivery ? 'scheduled_at') AS scheduled,
  count(*) FILTER (WHERE status='failed') AS failed,
  COALESCE(sum((delivery->>'opens')::int), 0) AS opens`;
const kpiOf = (c, extra = {}) => kpi({ attempted: c.attempted, sent: c.sent, delivered: c.delivered, opened: c.opened, clicked: c.clicked, bounced: c.bounced, complained: c.complained,
  delayed: c.delayed, suppressed: c.suppressed, scheduled: c.scheduled, failed: c.failed, opens: c.opens, ...extra });
const kpi = (r) => Object.fromEntries(Object.entries(r || {}).map(([k, v]) => [k, Number(v) || 0]));
// all customer emails: the email center's and the replies sent from request pages
const ALL = `(SELECT 'email' AS src, o.id, o.campaign_id, o.lead_id, NULL::bigint AS submission_id, NULL::text AS ref_code, o.to_addr, o.to_name, o.subject, o.status, o.error, o.delivery, o.last_event, o.sent_by, COALESCE(o.sent_at, o.created_at) AS at
    FROM outbound_emails o
  UNION ALL
  SELECT 'request', m.id, NULL, s.lead_id, s.id, s.ref_code, m.to_addr, l.name, m.subject, m.status, m.error, m.delivery, m.last_event, m.sent_by, m.created_at
    FROM request_messages m JOIN form_submissions s ON s.id=m.submission_id LEFT JOIN hub_leads l ON l.id=s.lead_id WHERE m.direction='out') x`;
async function overview(actor, f = {}) {
  requirePerm(actor, 'leads.read');
  const days = Math.min(Math.max(parseInt(f.days, 10) || 30, 1), 365);
  const totals = kpi((await query(`SELECT ${KPI} FROM ${ALL} WHERE at >= now() - ($1 || ' days')::interval`, [days])).rows[0]);
  // replies arrive on a request or straight on the lead (lead_messages, owner 6.94): count both
  const replies = Number((await query(`SELECT (SELECT count(*) FROM request_messages WHERE direction='in' AND created_at >= now() - ($1 || ' days')::interval)
    + (SELECT count(*) FROM lead_messages WHERE direction='in' AND created_at >= now() - ($1 || ' days')::interval) AS n`, [days])).rows[0].n);
  const unsub = Number((await query(`SELECT count(*) FROM hub_leads WHERE email_opt_out_at >= now() - ($1 || ' days')::interval`, [days])).rows[0].count);
  const daily = (await query(`SELECT to_char(date_trunc('day', at AT TIME ZONE 'Asia/Riyadh'), 'YYYY-MM-DD') AS day, count(*) FILTER (WHERE status='sent')::int AS sent,
      count(*) FILTER (WHERE delivery ? 'opened_at')::int AS opened FROM ${ALL} WHERE at >= now() - interval '14 days' GROUP BY 1 ORDER BY 1`)).rows;
  return { days, totals: { ...totals, replies, unsubscribed: unsub }, daily };
}
async function list(actor, f = {}) {
  requirePerm(actor, 'leads.read');
  const args = []; const w = [];
  const add = (sql, v) => { args.push(v); w.push(sql.replace('$?', `$${args.length}`)); };
  if (f.campaign) add('campaign_id = $?', Number(f.campaign) || 0);
  if (f.lead) add('lead_id = $?', Number(f.lead) || 0);
  if (f.q) add(`(to_addr ILIKE $? OR subject ILIKE $? OR to_name ILIKE $?)`.replace(/\$\?/g, `$${args.length + 1}`), `%${String(f.q).slice(0, 80)}%`);
  const S = { delivered: `delivery ? 'delivered_at'`, opened: `delivery ? 'opened_at'`, clicked: `delivery ? 'clicked_at'`, bounced: `(delivery ? 'bounced' OR status='failed')`,
    unopened: `status='sent' AND NOT delivery ? 'opened_at'`, complained: `delivery ? 'complained_at'`, delayed: `delivery ? 'delayed_at'`,
    suppressed: `delivery ? 'suppressed_at'`, scheduled: `delivery ? 'scheduled_at'` };
  if (S[f.state]) w.push(S[f.state]);
  if (f.src === 'email' || f.src === 'request') add('src = $?', f.src);
  const limit = Math.min(Math.max(parseInt(f.limit, 10) || 50, 1), 200); const offset = Math.max(parseInt(f.offset, 10) || 0, 0);
  const where = w.length ? `WHERE ${w.join(' AND ')}` : '';
  const total = Number((await query(`SELECT count(*) FROM ${ALL} ${where}`, args)).rows[0].count);
  const rows = (await query(`SELECT x.*, c.name AS campaign_name, c.kind AS campaign_kind FROM ${ALL} LEFT JOIN email_campaigns c ON c.id=x.campaign_id ${where} ORDER BY at DESC, id DESC LIMIT ${limit} OFFSET ${offset}`, args)).rows;
  return { total, items: rows.map(present) };
}
const present = (r) => ({ key: `${r.src === 'request' ? 'r' : 'e'}${r.id}`, src: r.src, id: Number(r.id), campaign: r.campaign_id ? { id: Number(r.campaign_id), name: r.campaign_name || null, kind: r.campaign_kind || null } : null,
  lead_id: r.lead_id && Number(r.lead_id), request: r.submission_id ? { id: Number(r.submission_id), ref_code: r.ref_code } : null,
  to: r.to_addr, name: r.to_name, subject: r.subject, status: r.status, error: r.error, delivery: r.delivery || {}, last_event: r.last_event, by: r.sent_by, at: r.at });
async function campaigns(actor) {
  requirePerm(actor, 'leads.read');
  const rows = (await query(`SELECT c.*, k.* FROM email_campaigns c LEFT JOIN LATERAL (SELECT ${KPI} FROM outbound_emails WHERE campaign_id=c.id) k ON true WHERE c.kind<>'single' ORDER BY c.id DESC LIMIT 100`)).rows;
  return { items: rows.map(c => ({ id: Number(c.id), name: c.name, subject: c.subject, kind: c.kind, audience: c.audience, status: c.status, recipients: c.recipients, created_by: c.created_by, created_at: c.created_at,
    stats: kpiOf(c) })) };
}
async function campaign(actor, id) {
  requirePerm(actor, 'leads.read');
  const c = (await query(`SELECT c.*, k.* FROM email_campaigns c LEFT JOIN LATERAL (SELECT ${KPI}, count(*) FILTER (WHERE status='queued') AS queued, count(*) FILTER (WHERE status='skipped') AS skipped FROM outbound_emails WHERE campaign_id=c.id) k ON true WHERE c.id=$1`, [Number(id) || 0])).rows[0];
  if (!c) fail(404, 'campaign not found', 'not_found');
  return { id: Number(c.id), name: c.name, subject: c.subject, body: c.body_text, lang: c.lang, kind: c.kind, audience: c.audience, cta: c.cta, status: c.status, recipients: c.recipients, created_by: c.created_by, created_at: c.created_at, finished_at: c.finished_at,
    single: c.kind === 'single' ? Number((await query('SELECT id FROM outbound_emails WHERE campaign_id=$1 LIMIT 1', [c.id])).rows[0].id) : null,
    stats: kpiOf(c, { queued: c.queued, skipped: c.skipped }) };
}
const EV_TYPES = ['email.sent', 'email.delivered', 'email.opened', 'email.clicked', 'email.bounced', 'email.complained', 'email.delivery_delayed', 'email.failed', 'email.suppressed', 'email.scheduled'];
async function message(actor, key) {
  requirePerm(actor, 'leads.read');
  const m = /^([er])(\d{1,12})$/.exec(String(key || '')); if (!m) fail(404, 'email not found', 'not_found');
  const r = (await query(`SELECT x.*, c.name AS campaign_name, c.kind AS campaign_kind FROM ${ALL} LEFT JOIN email_campaigns c ON c.id=x.campaign_id WHERE x.src=$1 AND x.id=$2`, [m[1] === 'r' ? 'request' : 'email', Number(m[2])])).rows[0];
  if (!r) fail(404, 'email not found', 'not_found');
  const body = m[1] === 'r' ? (await query('SELECT body_text, provider_id FROM request_messages WHERE id=$1', [r.id])).rows[0] : (await query('SELECT body_text, provider_id, lang FROM outbound_emails WHERE id=$1', [r.id])).rows[0];
  const lead = r.lead_id ? (await query(`SELECT l.id, l.ref_code, l.name, l.email, l.phone, l.company, l.status, l.created_at, l.email_opt_out_at, l.customer_id,
      (SELECT count(*)::int FROM form_submissions WHERE lead_id=l.id) AS requests FROM hub_leads l WHERE l.id=$1`, [r.lead_id])).rows[0] : null;
  const evs = body.provider_id ? (await query(`SELECT type, occurred_at, data FROM email_events WHERE email_id=$1 AND type = ANY($2::text[]) ORDER BY occurred_at, id`, [body.provider_id, EV_TYPES])).rows : [];
  const replies = r.submission_id ? (await query(`SELECT count(*)::int AS n FROM request_messages WHERE submission_id=$1 AND direction='in' AND created_at > $2`, [r.submission_id, r.at])).rows[0].n : 0;
  return { ...present(r), body: body.body_text, provider_id: body.provider_id || null, replies,
    lead: lead && { id: Number(lead.id), ref_code: lead.ref_code, name: lead.name, email: lead.email, phone: lead.phone, company: lead.company, status: lead.status, created_at: lead.created_at, unsubscribed_at: lead.email_opt_out_at, customer_id: lead.customer_id && Number(lead.customer_id), requests: lead.requests },
    events: evs.map(e => ({ type: e.type, at: e.occurred_at, link: e.data && e.data.click ? e.data.click.link : null, ua: e.data && e.data.click ? e.data.click.ua : null,
      reason: (e.data && e.data.bounce && e.data.bounce.message) || (e.data && e.data.failed && e.data.failed.reason) || null })) };
}
/** The rendered email (for the preview frame in /admin): the stored message or a draft. */
async function html(actor, key, draft) {
  requirePerm(actor, 'leads.read');
  if (draft) return (await render({ lang: draft.lang === 'en' ? 'en' : 'ar', subject: clean(draft.subject, 180) || 'عنوان الرسالة', body: fill(clean(draft.body, 12000) || '', { name: 'سارة' }),
    cta: draft.cta_url ? { url: String(draft.cta_url).slice(0, 500), label: clean(draft.cta_label, 60) } : null, leadId: 1, unsub: draft.kind && draft.kind !== 'single' })).html;
  const m = await message(actor, key);
  const lang = /[؀-ۿ]/.test(m.body || '') ? 'ar' : 'en';
  const c = m.campaign ? (await query('SELECT cta, kind FROM email_campaigns WHERE id=$1', [m.campaign.id])).rows[0] : null;
  return (await render({ lang, subject: m.subject, body: m.body, cta: c && c.cta, ref: m.request ? m.request.ref_code : null, leadId: m.lead_id, unsub: c && c.kind !== 'single' })).html;
}
module.exports = { compose, deliver, audience, overview, list, campaigns, campaign, message, html, render, unsubscribe, unsubToken, leadOfToken };
