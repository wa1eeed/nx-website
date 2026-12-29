'use strict';
/* Requests inbox (owner 6.49). Every valid submission of any form is a request with its own
 * reference (NX-R-XXXXXX), status, assignee, notes and an email conversation with the customer.
 * A request always belongs to the customer's lead (a known customer is joined, never dropped),
 * so lead, attribution and referral rules stay in the leads module.
 *
 * Email: replies go out through Resend (services/mailer) from the customer sender in
 * /admin → الإعدادات → البريد; answers come back through Resend Inbound (webhook
 * email.received, Svix signature) and are matched by the reference in the subject, else by
 * the customer's address. The platform itself, with email notices to the owner, is
 * the only system of record: no copy is sent to any external CRM (owner 6.90). */
const crypto = require('crypto');
const { query, tx } = require('../../db/pool');
const { emit } = require('../../core/events');
const { requirePerm, can, systemActor } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { getSetting } = require('../../core/settings');
const { open } = require('../../core/secrets');
const { HttpError } = require('../../lib/http');
const mailer = require('../../services/mailer');
const VC = require('../../core/visit-context');
const RS = require('../notifications/reminder-settings');
const pick = (o, ks) => Object.fromEntries(ks.filter(k => o && o[k] !== undefined && o[k] !== '').map(k => [k, o[k]]));

const fail = (s, m, c = 'bad_request') => { throw new HttpError(s, m, c); };
const STATUSES = ['new', 'in_progress', 'replied', 'waiting', 'done', 'closed', 'spam'];
const OPEN = ['new', 'in_progress', 'replied', 'waiting'];
// Any status past "new" means a person handled this request, so the lead
// behind it can no longer read "new, not contacted yet" (owner 6.130).
const HANDLED = ['in_progress', 'replied', 'waiting', 'done', 'closed'];
const REQ_AR = { in_progress: 'قيد المتابعة', replied: 'تم الرد', waiting: 'بانتظار العميل', done: 'مكتمل', closed: 'مغلق' };
async function syncLeadContacted(db, leadId, refCode, toStatus, actorLabel) {
  if (!leadId || !HANDLED.includes(toStatus)) return;
  await require('../leads/service').markContacted(db, leadId, actorLabel,
    `تُعامل مع الطلب ${refCode || ''} (${REQ_AR[toStatus] || toStatus}): خرج من «جديد» إلى «تم التواصل».`);
}
const REF_RE = /NX-R-[A-Z0-9]{6}/;
const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
const clean = (v, max) => { if (v == null) return null; const s = String(v).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim(); return s ? s.slice(0, max) : null; };
const SITE_FORM_AR = { 'contact-page': 'صفحة تواصل معنا', 'start-project': 'نموذج ابدأ مشروعك', contact: 'نموذج ابدأ مشروعك', product: 'طلب منتج' };

// ---------- follow-up reminder: a request still "new" after one business day ----------
// Business days are Sunday to Thursday in Asia/Riyadh (fixed UTC+3, no daylight saving).
// The deadline is the same Riyadh time on the next business day: a request that arrives
// Sunday morning is due a first answer by Monday morning, one that arrives Thursday by
// Sunday. A request that arrives on the weekend (Friday or Saturday) counts from the
// start of Sunday, so its deadline is the start of Monday and the team gets Sunday first.
const RIYADH_OFFSET_MS = 3 * 3600e3;
const riyadhWall = (date) => new Date(new Date(date).getTime() + RIYADH_OFFSET_MS); // read with getUTC*
const isBusinessWall = (wall) => wall.getUTCDay() <= 4; // 0 Sunday .. 4 Thursday
function followUpDeadline(createdAt, businessDays = 1) {
  const wall = riyadhWall(createdAt);
  if (!isBusinessWall(wall)) { // weekend arrival: count from the start of Sunday
    wall.setUTCDate(wall.getUTCDate() + (7 - wall.getUTCDay()));
    wall.setUTCHours(0, 0, 0, 0);
  }
  for (let n = Math.max(1, businessDays); n > 0; n--) {
    do { wall.setUTCDate(wall.getUTCDate() + 1); } while (!isBusinessWall(wall));
  }
  return new Date(wall.getTime() - RIYADH_OFFSET_MS);
}
const followUpDue = (createdAt, now = new Date(), businessDays = 1) => followUpDeadline(createdAt, businessDays) <= now;
/** Latest creation time that is already due at `now` (the deadline never moves backwards
 *  as the creation time grows, so a binary search finds the exact cut-off for SQL). */
function followUpCutoff(now = new Date(), businessDays = 1) {
  let lo = now.getTime() - 10 * 86400e3; let hi = now.getTime();
  while (hi - lo > 1000) { const mid = Math.floor((lo + hi) / 2); if (followUpDeadline(mid, businessDays) <= now) lo = mid; else hi = mid; }
  return new Date(lo);
}
const riyadhDate = (date) => riyadhWall(date).toISOString().slice(0, 10);
/**
 * Raise one reminder notice (request.stale) for every request still "new" past
 * its deadline (configured request_new_business_days, default 1) or past its
 * follow-up date. Called from the server tick every minute; delivery follows
 * the editable notification rules (in-app and email, migration 037).
 * No spam: business days only, at most one per request per Riyadh day,
 * spaced by repeat_days and capped per episode by max_reminders (0 = no cap;
 * owner 6.136). Deleted requests and deleted/archived/merged leads are
 * skipped here and again when the notice is built.
 */
async function remindStale(now = new Date()) {
  if (!isBusinessWall(riyadhWall(now))) return 0;
  const st = await RS.getReminderSettings();
  if (!st.enabled) return 0;
  const candidates = (await query(`SELECT s.id, s.created_at, s.status, s.next_follow_up_at FROM form_submissions s
    JOIN hub_leads l ON l.id=s.lead_id
    WHERE s.deleted_at IS NULL AND l.deleted_at IS NULL AND l.archived_at IS NULL AND l.merged_into_id IS NULL AND (
      (s.status='new' AND s.created_at < $1) OR (s.status IN ('new','in_progress','replied','waiting') AND s.next_follow_up_at IS NOT NULL AND s.next_follow_up_at <= $2))
    ORDER BY s.created_at LIMIT 200`,
  [new Date(now.getTime() - 23 * 3600e3), now])).rows.filter(r => (r.status === 'new' && followUpDue(r.created_at, now, st.request_new_business_days)) || (r.next_follow_up_at && new Date(r.next_follow_up_at) <= now));
  let sent = 0;
  for (const c of candidates) {
    const raised = await tx(async (db) => {
      const r = (await db.query(`SELECT s.id, s.status, s.created_at, s.next_follow_up_at, s.deleted_at,
          l.deleted_at AS lead_deleted_at, l.archived_at AS lead_archived_at, l.merged_into_id
        FROM form_submissions s JOIN hub_leads l ON l.id=s.lead_id WHERE s.id=$1 FOR UPDATE OF s`, [c.id])).rows[0];
      const byDate = r && r.next_follow_up_at && new Date(r.next_follow_up_at) <= now && OPEN.includes(r.status);
      const byAge = r && r.status === 'new' && followUpDue(r.created_at, now, st.request_new_business_days);
      if (!r || r.deleted_at || r.lead_deleted_at || r.lead_archived_at || r.merged_into_id || (!byDate && !byAge)) return false;
      const anchor = byDate ? new Date(r.next_follow_up_at).toISOString() : new Date(r.created_at).toISOString();
      if (!await RS.canRemind(db, 'request.stale', r.id, anchor, now, st)) return false;
      const evId = await emit(db, 'request.stale', { aggregateType: 'request', aggregateId: r.id,
        payload: { submission_id: Number(r.id), kind: byDate ? 'follow_up' : 'new', anchor, business_days: st.request_new_business_days,
          deadline: byDate ? new Date(r.next_follow_up_at).toISOString() : followUpDeadline(r.created_at, st.request_new_business_days).toISOString() },
        idempotencyKey: `request.stale:${r.id}:${riyadhDate(now)}` });
      if (!evId) return false; // already reminded today
      await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, body) VALUES ($1,'system','reminder',$2)`,
        [r.id, byDate ? 'تذكير بالمتابعة: حان موعد المتابعة المحدد لهذا الطلب.' : 'تذكير بالمتابعة: الطلب ما زال جديداً ومر عليه أكثر من يوم عمل دون رد.']);
      return true;
    });
    if (raised) sent++;
  }
  return sent;
}

const SELECT = `SELECT s.*, f.key AS form_key, f.name AS form_name, f.lang AS form_lang, f.fields AS form_fields, f.settings AS form_settings,
    p.slug AS page_slug, COALESCE(NULLIF(p.doc->'seo'->>'title',''), p.internal_name) AS page_title, l.ref_code AS lead_ref, l.name AS lead_name, l.email AS lead_email, l.phone AS lead_phone, l.company AS lead_company,
    l.status AS lead_status, l.deleted_at AS lead_deleted_at, l.customer_id AS lead_customer_id, cu.name AS customer_name, cu.status AS customer_status, cu.deleted_at AS customer_deleted_at, ap.display_name AS affiliate_name, u.email AS assigned_email,
    (SELECT count(*)::int FROM request_messages m WHERE m.submission_id=s.id AND m.direction='in') AS replies_in,
    (SELECT max(m.created_at) FROM request_messages m WHERE m.submission_id=s.id) AS last_message_at
  FROM form_submissions s JOIN forms f ON f.id=s.form_id
  LEFT JOIN landing_pages p ON p.id=s.page_id LEFT JOIN hub_leads l ON l.id=s.lead_id
  LEFT JOIN affiliate_profiles ap ON ap.id=l.affiliate_profile_id LEFT JOIN users u ON u.id=s.assigned_to LEFT JOIN customers cu ON cu.id=l.customer_id`;

/** Where the customer was when they sent it: a landing page, a site page, or a site wizard. */
function sourceOf(r) {
  const d = r.data || {};
  // Public MCP request (owner 6.170): no OTP in v1, so it is labelled
  // unverified wherever the source shows.
  if (r.channel === 'mcp' || r.form_key === 'mcp-request') return { kind: 'mcp', path: null,
    title: `مساعدك التقني من NX${d.platform ? ` (${d.platform})` : ''} — غير موثّق`, label: 'وكيل ذكاء اصطناعي' };
  if (r.page_id) return { kind: 'landing', path: `/landing/${r.page_slug}/`, title: r.page_title || r.page_slug, label: 'صفحة هبوط' };
  const path = r.source_path || null;
  const sf = d.site_form ? SITE_FORM_AR[d.site_form] || d.site_form : null;
  if (r.form_key === 'site-request') return { kind: 'site', path, title: sf || 'نموذج الموقع', label: 'الموقع' };
  return { kind: path && path.startsWith('/landing/') ? 'landing' : 'site', path, title: r.form_name, label: 'نموذج' };
}
/** Request type: the service/product asked for. */
function typeOf(r) {
  const d = r.data || {}; const st = r.form_settings || {};
  if (d.interest && SITE_VALUES.service[d.interest]) return SITE_VALUES.service[d.interest];
  return clean(d.interest, 160) || clean(st.interest, 160) || (d.service && (SITE_VALUES.service[d.service] || clean(d.service, 60)))
    || (r.form_key === 'site-request' ? (d.site_form === 'contact-page' ? 'رسالة من صفحة تواصل معنا' : 'طلب من الموقع') : r.form_name);
}
// the site wizard sends codes in free-text fields: show them as words
const SITE_VALUES = {
  service: { launch: 'تطوير المنصات والأنظمة', grow: 'تحديث الأنظمة القائمة', auto: 'أتمتة العمليات', connect: 'الربط الحكومي والامتثال', scale: 'الجاهزية للاستثمار والتوسع', unsure: 'غير متأكد' },
  sector: { fintech: 'تقنية مالية', proptech: 'عقارات', healthtech: 'صحة', insurtech: 'تأمين', ecommerce: 'تجارة إلكترونية', ondemand: 'حسب الطلب', logistics: 'لوجستيات', other: 'قطاع آخر' },
  stage: { pre: 'قبل الإطلاق', live: 'منصة قائمة', invest: 'تحضير لاستثمار' },
  best_time: { morning: 'صباحاً', noon: 'ظهراً', afternoon: 'عصراً', evening: 'مساءً', any: 'أي وقت' },
  site_form: SITE_FORM_AR,
};
const optLabel = (field, v) => { const o = (field.options || []).find(x => x.value === v); if (o) return o.label; const m = SITE_VALUES[field.key === 'interest' ? 'service' : field.key]; return m && m[v] ? m[v] : v; };
/** Answers in form order with their labels (option values shown as their labels). */
function answers(r) {
  const d = r.data || {}; const out = [];
  const seen = new Set();
  for (const f of r.form_fields || []) {
    if (f.type === 'consent') continue;
    const v = d[f.key]; seen.add(f.key);
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue;
    out.push({ key: f.key, label: f.label, value: Array.isArray(v) ? v.map(x => optLabel(f, x)).join('، ') : typeof v === 'boolean' ? (v ? 'نعم' : 'لا') : String(optLabel(f, v)) });
  }
  for (const [k, v] of Object.entries(d)) if (!seen.has(k) && v != null && v !== '' && !k.startsWith('_')) out.push({ key: k, label: k, value: String(v) });
  return out;
}
function present(r, full = false) {
  const d = r.data || {};
  const base = {
    id: Number(r.id), ref_code: r.ref_code, status: r.status, created_at: r.created_at, updated_at: r.updated_at,
    form: { key: r.form_key, name: r.form_name, lang: r.form_lang }, type: typeOf(r), source: sourceOf(r),
    channel: r.channel || 'form', contact_verified: r.contact_verified !== false,
    customer: { name: d.name || r.lead_name || null, company: d.company || r.lead_company || null, email: d.email || r.lead_email || null, phone: d.phone || r.lead_phone || null },
    message: clean(d.message, full ? 4000 : 220),
    lead: r.lead_id ? { id: Number(r.lead_id), ref_code: r.lead_ref, status: r.lead_status, deleted: !!r.lead_deleted_at } : null,
    linked_customer: r.lead_customer_id ? { id: Number(r.lead_customer_id), name: r.customer_name || null, status: r.customer_status || 'active', deleted: !!r.customer_deleted_at } : null,
    next_follow_up_at: r.next_follow_up_at || null,
    follow_up_overdue: !!(r.next_follow_up_at && OPEN.includes(r.status) && new Date(r.next_follow_up_at) <= new Date()),
    deleted_at: r.deleted_at || null, deleted_by: r.deleted_by || null, delete_reason: r.delete_reason || null, purged_at: r.purged_at || null,
    known_customer: !!r.duplicate, affiliate_name: r.affiliate_name || null,
    assigned_to: r.assigned_to && Number(r.assigned_to), assigned_email: r.assigned_email || null,
    replies_in: r.replies_in || 0, last_message_at: r.last_message_at || null, reply_unread_at: r.reply_unread_at || null,
    follow_up_due: r.status === 'new' && followUpDue(r.created_at),
    utm: Object.fromEntries(['utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id'].filter(k => r[k]).map(k => [k, r[k]])),
    referrer_host: r.referrer_host || null,
    source_section: r.source_section || null, source_cta: r.source_cta || null,
  };
  return full ? { ...base, answers: answers(r), consent: r.consent || {} } : base;
}

function filters(f = {}, userId) {
  const args = []; const where = [f.status === 'spam' ? 's.lead_id IS NULL' : 's.lead_id IS NOT NULL',
    f.deleted === '1' ? 's.deleted_at IS NOT NULL' : 's.deleted_at IS NULL'];
  if (f.followup === 'due') where.push(`s.status IN ('new','in_progress','replied','waiting') AND s.next_follow_up_at IS NOT NULL AND s.next_follow_up_at <= now()`);
  else if (f.followup === 'set') where.push('s.next_follow_up_at IS NOT NULL');
  if (f.unread === '1' || f.unread === 'yes') where.push('s.reply_unread_at IS NOT NULL');
  if (f.status === 'open') where.push(`s.status IN ('new','in_progress','replied','waiting')`);
  else if (STATUSES.includes(f.status)) { args.push(f.status); where.push(`s.status=$${args.length}`); }
  else where.push(`s.status <> 'spam'`);
  if (f.form && /^[a-z0-9-]{1,60}$/.test(String(f.form))) { args.push(String(f.form)); where.push(`f.key=$${args.length}`); }
  if (f.source === 'landing') where.push(`(s.page_id IS NOT NULL OR s.source_path LIKE '/landing/%')`);
  else if (f.source === 'site') where.push(`s.page_id IS NULL AND (s.source_path IS NULL OR s.source_path NOT LIKE '/landing/%')`);
  if (f.assigned === 'me' && userId) { args.push(userId); where.push(`s.assigned_to=$${args.length}`); }
  else if (f.assigned === 'none') where.push('s.assigned_to IS NULL');
  // age buckets for the list filter (Riyadh days): today, last 7 days, older than 7 days,
  // and "stale": still new past the one-business-day follow-up deadline
  if (f.age === 'today') { const w = riyadhWall(new Date()); w.setUTCHours(0, 0, 0, 0);
    args.push(new Date(w.getTime() - RIYADH_OFFSET_MS)); where.push(`s.created_at >= $${args.length}`); }
  else if (f.age === 'week') where.push(`s.created_at >= now() - interval '7 days'`);
  else if (f.age === 'older') where.push(`s.created_at < now() - interval '7 days'`);
  else if (f.age === 'stale') { args.push(followUpCutoff()); where.push(`s.status='new' AND s.created_at <= $${args.length}`); }
  if (f.from && !isNaN(Date.parse(f.from))) { args.push(f.from); where.push(`s.created_at >= $${args.length}::timestamptz`); }
  if (f.to && !isNaN(Date.parse(f.to))) { args.push(f.to); where.push(`s.created_at < $${args.length}::timestamptz + interval '1 day'`); }
  if (f.q) { args.push(`%${String(f.q).slice(0, 80)}%`); const i = args.length;
    where.push(`(s.ref_code ILIKE $${i} OR s.data->>'name' ILIKE $${i} OR s.data->>'email' ILIKE $${i} OR s.data->>'phone' ILIKE $${i} OR s.data->>'company' ILIKE $${i} OR l.ref_code ILIKE $${i})`); }
  return { args, where: 'WHERE ' + where.join(' AND ') };
}

async function list(actor, f = {}) {
  requirePerm(actor, 'leads.read');
  if (f.deleted === '1') requirePerm(actor, 'settings.manage'); // the trash is owner-only
  const { args, where } = filters(f, actor.userId);
  const limit = Math.min(Math.max(parseInt(f.limit, 10) || 50, 1), 200);
  const offset = Math.max(parseInt(f.offset, 10) || 0, 0);
  const from = `FROM form_submissions s JOIN forms f ON f.id=s.form_id LEFT JOIN hub_leads l ON l.id=s.lead_id`;
  const total = Number((await query(`SELECT count(*) ${from} ${where}`, args)).rows[0].count);
  const rows = (await query(`${SELECT} ${where} ORDER BY (s.reply_unread_at IS NOT NULL) DESC, COALESCE(s.reply_unread_at, s.created_at) DESC LIMIT ${limit} OFFSET ${offset}`, args)).rows;
  const forms = (await query(`SELECT f.key, f.name, count(s.id)::int AS n FROM forms f LEFT JOIN form_submissions s ON s.form_id=f.id AND s.status<>'spam' AND s.lead_id IS NOT NULL AND s.deleted_at IS NULL GROUP BY f.key, f.name ORDER BY n DESC, f.name`)).rows;
  return { items: rows.map(r => present(r)), total, forms };
}

/**
 * New-request email notice configuration, surfaced honestly in the UI (owner 6.90):
 * who receives it (rule roles + extra addresses) and whether mail sending is set up.
 * Without a mail provider the in-app notice still works, but no email leaves.
 */
async function notifyStatus() {
  const rule = (await query(`SELECT roles, emails, active FROM notification_rules WHERE event_type='request.received' AND channel='email'`)).rows[0];
  let recipients = [];
  if (rule && rule.active) {
    const users = rule.roles && rule.roles.length
      ? (await query(`SELECT DISTINCT email FROM users u JOIN user_roles ur ON ur.user_id=u.id WHERE u.status='active' AND ur.role_key = ANY($1)`, [rule.roles])).rows.map(r => r.email) : [];
    recipients = [...new Set([...users, ...(rule.emails || [])])];
  }
  await mailer.effective().catch(() => null);
  const mail = mailer.status();
  return { rule_active: !!(rule && rule.active), recipients, extra_emails: (rule && rule.emails) || [], mail_configured: !!mail.configured, mail_from: mail.from || null };
}
async function stats(actor, { days = 30 } = {}) {
  requirePerm(actor, 'leads.read');
  const d = Math.min(Math.max(parseInt(days, 10) || 30, 1), 365);
  const base = `FROM form_submissions s JOIN forms f ON f.id=s.form_id WHERE s.lead_id IS NOT NULL AND s.deleted_at IS NULL AND s.status<>'spam' AND s.created_at > now() - make_interval(days => $1)`;
  const t = (await query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE s.status='new')::int AS new,
      count(*) FILTER (WHERE s.status IN ('in_progress','replied','waiting'))::int AS working,
      count(*) FILTER (WHERE s.status='done')::int AS done, count(*) FILTER (WHERE s.duplicate)::int AS known,
      count(*) FILTER (WHERE s.page_id IS NOT NULL OR s.source_path LIKE '/landing/%')::int AS from_landing ${base}`, [d])).rows[0];
  const byForm = (await query(`SELECT f.key, f.name, count(*)::int AS n ${base} GROUP BY f.key, f.name ORDER BY n DESC LIMIT 6`, [d])).rows;
  const openAll = Number((await query(`SELECT count(*) FROM form_submissions WHERE lead_id IS NOT NULL AND deleted_at IS NULL AND status IN ('new','in_progress','replied','waiting')`)).rows[0].count);
  const unread = Number((await query(`SELECT count(*) FROM form_submissions WHERE lead_id IS NOT NULL AND deleted_at IS NULL AND reply_unread_at IS NOT NULL`)).rows[0].count);
  const stale = Number((await query(`SELECT count(*) FROM form_submissions WHERE lead_id IS NOT NULL AND deleted_at IS NULL AND status='new' AND created_at <= $1`, [followUpCutoff()])).rows[0].count);
  const followupsDue = Number((await query(`SELECT count(*) FROM form_submissions WHERE lead_id IS NOT NULL AND deleted_at IS NULL AND status IN ('new','in_progress','replied','waiting') AND next_follow_up_at IS NOT NULL AND next_follow_up_at <= now()`)).rows[0].count);
  return { days: d, ...t, open: openAll, unread_replies: unread, stale, followups_due: followupsDue, by_form: byForm, notify: await notifyStatus() };
}

async function row(db, ref, { allowDeleted = false } = {}) {
  const r = (await db.query(`${SELECT} WHERE s.id::text=$1 OR s.ref_code=upper($1)`, [String(ref)])).rows[0];
  if (!r || !r.lead_id || (r.deleted_at && !allowDeleted)) fail(404, 'request not found', 'not_found');
  return r;
}
const parseFollowUp = (v) => {
  if (v === null || v === '') return null;
  const d = new Date(v);
  if (isNaN(d)) fail(400, 'next_follow_up_at must be a valid date');
  return d;
};
const SEARCH = /(^|\.)(google|bing|yahoo|duckduckgo|yandex|baidu|ecosia)\./;
const SOCIAL = /(^|\.)(facebook|instagram|t\.co|twitter|x|linkedin|lnkd|tiktok|snapchat|youtube|whatsapp|wa\.me|reddit|pinterest)\./;
/** How the customer arrived, in words: campaign, tracking link, search, social, another site or direct. */
function channelOf(v, link) {
  if (link) return { kind: 'link', label: `رابط تتبع: ${link}` };
  if (v.utm_source || v.utm_campaign) return { kind: 'campaign', label: `حملة: ${[v.utm_source, v.utm_medium, v.utm_campaign].filter(Boolean).join(' / ')}` };
  const ids = Object.keys(v.click_ids || {});
  if (ids.includes('gclid')) return { kind: 'ads', label: 'إعلان Google' };
  if (ids.includes('fbclid')) return { kind: 'ads', label: 'Meta (فيسبوك أو إنستغرام)' };
  if (ids.includes('ttclid')) return { kind: 'ads', label: 'إعلان TikTok' };
  const h = v.referrer_host || '';
  if (!h) return { kind: 'direct', label: 'زيارة مباشرة (رابط محفوظ أو مكتوب)' };
  if (SEARCH.test(h + '.')) return { kind: 'search', label: `بحث: ${h}` };
  if (SOCIAL.test(h + '.')) return { kind: 'social', label: `تواصل اجتماعي: ${h}` };
  return { kind: 'referral', label: `من موقع آخر: ${h}` };
}
/** Visit context (owner 6.50): the browser's session trail plus what the Hub tracked for this visitor. */
async function visitOf(r) {
  const ctx = r.context || {};
  const out = { device: ctx.device || {}, lang: ctx.lang || null, tz: ctx.tz || null, session: ctx.session || {}, pages: ctx.pages || [],
    submitted_on: r.source_path || null, visit: null, visitor: null, events: [] };
  if (r.visit_id) {
    const v = (await query(`SELECT v.*, t.name AS link_name, t.code AS link_code FROM visits v LEFT JOIN tracking_links t ON t.id=v.link_id WHERE v.id=$1`, [r.visit_id])).rows[0];
    if (v) out.visit = { started_at: v.started_at, landing_path: v.landing_path, referrer_host: v.referrer_host,
      utm: Object.fromEntries(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].filter(k => v[k]).map(k => [k, v[k]])),
      click_ids: Object.keys(v.click_ids || {}), link: v.link_name ? { name: v.link_name, code: v.link_code } : null,
      secs_before_submit: Math.max(0, Math.round((new Date(r.created_at) - new Date(v.started_at)) / 1000)),
      channel: channelOf({ ...v, referrer_host: v.referrer_host || (ctx.session || {}).referrer_host || null }, v.link_name) };
  }
  if (r.visitor_id) {
    const vr = (await query(`SELECT first_seen_at, first_source, (SELECT count(*)::int FROM visits WHERE visitor_id=$1 AND started_at <= $2) AS visits
      FROM visitors WHERE id=$1`, [r.visitor_id, r.created_at])).rows[0];
    if (vr) out.visitor = { first_seen_at: vr.first_seen_at, visits: vr.visits, first_source: vr.first_source || null,
      days_since_first: Math.max(0, Math.floor((new Date(r.created_at) - new Date(vr.first_seen_at)) / 864e5)) };
    out.events = (await query(`SELECT e.at, e.type, e.path, e.data, p.slug FROM tracking_events e LEFT JOIN landing_pages p ON p.id=e.page_id
      WHERE e.visitor_id=$1 AND e.at <= $2::timestamptz + interval '5 seconds' AND e.type IN ('page_view','cta_click','whatsapp_click','scroll_depth','form_start','form_submit')
      ORDER BY e.at DESC LIMIT 60`, [r.visitor_id, r.created_at])).rows.reverse()
      .map(e => ({ at: e.at, type: e.type, path: e.path || (e.slug ? `/landing/${e.slug}/` : null), depth: e.data && e.data.depth ? Number(e.data.depth) : null, label: e.data && (e.data.label || e.data.cta || e.data.form) ? String(e.data.label || e.data.cta || e.data.form).slice(0, 80) : null }));
  }
  // device fallback (owner 6.53): requests sent before the browser context existed, or without a
  // User-Agent on the form post, take the device of the tracked visit (or the visitor's latest one)
  if (!out.device.type) {
    const ua = (await query(`SELECT ua FROM visits WHERE ua IS NOT NULL AND ua<>'' AND (id=$1 OR visitor_id=$2) AND started_at <= $3::timestamptz + interval '5 seconds'
      ORDER BY (id=$1) DESC NULLS LAST, started_at DESC LIMIT 1`, [r.visit_id || 0, r.visitor_id || null, r.created_at])).rows[0];
    out.device = { ...pick(out.device, ['screen', 'viewport', 'touch']), ...VC.refine(VC.device(ua ? ua.ua : ''), out.device) };
  }
  if (!out.visit && out.session.referrer_host !== undefined) out.channel = channelOf({ referrer_host: out.session.referrer_host }, null);
  else if (out.visit) out.channel = out.visit.channel;
  // a marketer's referral (ref code or marketer link) is the channel that matters most (journey test)
  if (r.affiliate_name && (!out.channel || ['direct', 'referral', 'social'].includes(out.channel.kind))) {
    const via = out.channel && out.channel.kind !== 'direct' ? ` عبر ${out.channel.label.replace(/^[^:]+:\s*/, '')}` : '';
    out.channel = { kind: 'affiliate', label: `مسوق بالعمولة: ${r.affiliate_name}${via}` };
  }
  return out;
}

async function get(actor, ref) {
  requirePerm(actor, 'leads.read');
  const r = await row({ query }, ref, { allowDeleted: can(actor, 'settings.manage') });
  const events = (await query('SELECT * FROM request_events WHERE submission_id=$1 ORDER BY at, id', [r.id])).rows;
  const messages = (await query('SELECT * FROM request_messages WHERE submission_id=$1 ORDER BY created_at, id', [r.id])).rows;
  const others = (await query(`SELECT s.id, s.ref_code, s.status, s.created_at, f.name AS form_name FROM form_submissions s JOIN forms f ON f.id=s.form_id
    WHERE s.lead_id=$1 AND s.id<>$2 AND s.status<>'spam' AND s.deleted_at IS NULL ORDER BY s.created_at DESC LIMIT 20`, [r.lead_id, r.id])).rows;
  // duplicate warning: other requests from the same person (same email or phone) on other leads
  const person = (await query(`SELECT s.id, s.ref_code, s.status, s.created_at, f.name AS form_name, l.ref_code AS lead_ref
    FROM form_submissions s JOIN forms f ON f.id=s.form_id LEFT JOIN hub_leads l ON l.id=s.lead_id
    WHERE s.id<>$1 AND (s.lead_id IS NULL OR s.lead_id<>$2) AND s.status<>'spam' AND s.deleted_at IS NULL AND s.lead_id IS NOT NULL
      AND (($3::text IS NOT NULL AND lower(s.data->>'email')=lower($3)) OR ($4::text IS NOT NULL AND s.data->>'phone'=$4))
    ORDER BY s.created_at DESC LIMIT 20`, [r.id, r.lead_id, (r.data || {}).email || r.lead_email || null, (r.data || {}).phone || r.lead_phone || null])).rows;
  const touch = (await query(`SELECT first_touch, last_touch, entered_code, entered_code_result FROM hub_leads WHERE id=$1`, [r.lead_id])).rows[0] || {};
  await mailer.effective().catch(() => null); // a settings-only key must count before the cache warms
  const mail = mailer.status();
  const visit = await visitOf(r);
  return { ...present(r, true), visit,
    attribution: { first_touch: touch.first_touch || null, last_touch: touch.last_touch || null, entered_code: touch.entered_code || null, entered_code_result: touch.entered_code_result || null },
    events: events.map(e => ({ id: Number(e.id), at: e.at, actor: e.actor_label, kind: e.kind, body: e.body, data: e.data })),
    messages: messages.map(m => ({ id: Number(m.id), direction: m.direction, from: m.from_addr, to: m.to_addr, subject: m.subject, body: m.body_text, status: m.status, error: m.error, by: m.sent_by, at: m.created_at, delivery: m.delivery || {}, last_event: m.last_event || null })),
    other_requests: others.map(o => ({ id: Number(o.id), ref_code: o.ref_code, status: o.status, created_at: o.created_at, form_name: o.form_name })),
    person_requests: person.map(o => ({ id: Number(o.id), ref_code: o.ref_code, status: o.status, created_at: o.created_at, form_name: o.form_name, lead_ref: o.lead_ref })),
    can_email: !!(present(r).customer.email && mail.configured), statuses: STATUSES };
}

async function update(actor, ref, x = {}) {
  requirePerm(actor, 'leads.write');
  await tx(async (db) => {
    const r = await row(db, ref);
    if (x.status !== undefined && x.status !== r.status) {
      if (!STATUSES.includes(x.status)) fail(400, `status must be one of ${STATUSES.join(', ')}`);
      await db.query('UPDATE form_submissions SET status=$2, is_spam=($2=\'spam\'), reply_unread_at=NULL, updated_at=now() WHERE id=$1', [r.id, x.status]);
      await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, body, data) VALUES ($1,$2,'status',$3,$4)`, [r.id, actor.label, clean(x.note, 2000), { from: r.status, to: x.status }]);
      await syncLeadContacted(db, r.lead_id, r.ref_code, x.status, actor.label);
    }
    if (x.assigned_to !== undefined) {
      const uid = x.assigned_to == null || x.assigned_to === '' ? null : Number(x.assigned_to);
      if (uid !== null) {
        const ok = (await db.query(`SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN role_permissions rp ON rp.role_key=ur.role_key WHERE u.id=$1 AND u.status='active' AND rp.permission_key='leads.write'`, [uid])).rows[0];
        if (!ok) fail(400, 'assignee must be an active user who can work on leads');
      }
      await db.query('UPDATE form_submissions SET assigned_to=$2, updated_at=now() WHERE id=$1', [r.id, uid]);
      await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, data) VALUES ($1,$2,'assign',$3)`, [r.id, actor.label, { to: uid }]);
    }
    if (x.next_follow_up_at !== undefined) {
      const at = parseFollowUp(x.next_follow_up_at);
      await db.query('UPDATE form_submissions SET next_follow_up_at=$2, updated_at=now() WHERE id=$1', [r.id, at]);
      await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, body, data) VALUES ($1,$2,'follow_up',$3,$4)`,
        [r.id, actor.label, at ? 'حُدد موعد المتابعة القادمة.' : 'أُلغي موعد المتابعة.', { next_follow_up_at: at ? at.toISOString() : null }]);
    }
    await audit(db, actor, 'request.update', { entityType: 'request', entityId: r.id, before: { status: r.status, assigned_to: r.assigned_to, next_follow_up_at: r.next_follow_up_at || null }, after: { status: x.status, assigned_to: x.assigned_to, next_follow_up_at: x.next_follow_up_at } });
  });
  return get(actor, ref);
}

/**
 * Bulk status / assignment for the requests list. Deleted requests are skipped,
 * every changed request keeps its own timeline event, and the batch is audited.
 */
async function bulkUpdate(actor, x = {}) {
  requirePerm(actor, 'leads.write');
  const ids = [...new Set((Array.isArray(x.ids) ? x.ids : []).map(Number).filter(Number.isInteger))].slice(0, 100);
  if (!ids.length) fail(400, 'ids is required');
  if (x.status !== undefined && !STATUSES.includes(x.status)) fail(400, `status must be one of ${STATUSES.join(', ')}`);
  if (x.status === undefined && x.assigned_to === undefined) fail(400, 'nothing to update');
  const uid = x.assigned_to === undefined ? undefined : (x.assigned_to == null || x.assigned_to === '' ? null : Number(x.assigned_to));
  return tx(async (db) => {
    if (uid) {
      const ok = (await db.query(`SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN role_permissions rp ON rp.role_key=ur.role_key WHERE u.id=$1 AND u.status='active' AND rp.permission_key='leads.write'`, [uid])).rows[0];
      if (!ok) fail(400, 'assignee must be an active user who can work on leads');
    }
    const rows = (await db.query(`SELECT id, ref_code, lead_id, status, assigned_to FROM form_submissions WHERE id = ANY($1::bigint[]) AND lead_id IS NOT NULL AND deleted_at IS NULL FOR UPDATE`, [ids])).rows;
    for (const r of rows) {
      if (x.status !== undefined && x.status !== r.status) {
        await db.query("UPDATE form_submissions SET status=$2, is_spam=($2='spam'), reply_unread_at=NULL, updated_at=now() WHERE id=$1", [r.id, x.status]);
        await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, data) VALUES ($1,$2,'status',$3)`, [r.id, actor.label, { from: r.status, to: x.status, bulk: true }]);
        await syncLeadContacted(db, r.lead_id, r.ref_code, x.status, actor.label);
      }
      if (uid !== undefined && uid !== (r.assigned_to && Number(r.assigned_to))) {
        await db.query('UPDATE form_submissions SET assigned_to=$2, updated_at=now() WHERE id=$1', [r.id, uid]);
        await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, data) VALUES ($1,$2,'assign',$3)`, [r.id, actor.label, { to: uid, bulk: true }]);
      }
    }
    await audit(db, actor, 'request.bulk_update', { entityType: 'request', meta: { ids: rows.map(r => Number(r.id)), status: x.status, assigned_to: uid } });
    return { updated: rows.length, skipped: ids.length - rows.length };
  });
}

// Spam false-positive recovery (owner 6.126): staff release a submission the
// filters caught; it then runs the normal intake (dedupe, referral rules do
// not apply — no live attribution is claimed for a recovered submission) and
// joins the requests inbox as a new request.
async function releaseSpam(actor, ref) {
  requirePerm(actor, 'leads.write');
  const LD = require('../leads/service');
  const out = await tx(async (db) => {
    const s = (await db.query(`SELECT s.*, f.key AS form_key, f.settings AS form_settings FROM form_submissions s
      JOIN forms f ON f.id=s.form_id WHERE s.id::text=$1 OR s.ref_code=upper($1) FOR UPDATE OF s`, [String(ref)])).rows[0];
    if (!s) fail(404, 'request not found', 'not_found');
    if (s.status !== 'spam' || s.lead_id) fail(409, 'this request is not held as spam', 'conflict');
    const d = s.data || {};
    const r = await LD.intake(db, { source: 'form', name: d.name, email: d.email, phone: d.phone,
      company: d.company, message: d.message,
      interest: d.interest || (s.form_settings || {}).interest || null,
      pageId: s.page_id, formKey: s.form_key, contactAt: s.created_at }, actor.label);
    await db.query(`UPDATE form_submissions SET status='new', is_spam=false, lead_id=$2, duplicate=$3, updated_at=now() WHERE id=$1`,
      [s.id, r.lead.id, !!r.duplicate]);
    await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, body, data) VALUES ($1,$2,'received',$3,$4)`,
      [s.id, actor.label, `released from spam (${s.spam_reason || 'filter'}) by staff`, { lead_id: Number(r.lead.id), duplicate: !!r.duplicate }]);
    await emit(db, 'request.received', { aggregateType: 'request', aggregateId: s.id,
      payload: { submission_id: Number(s.id), lead_id: Number(r.lead.id), form: s.form_key, duplicate: !!r.duplicate },
      idempotencyKey: `request.received:${s.id}` });
    await audit(db, actor, 'request.release_spam', { entityType: 'request', entityId: s.id,
      before: { status: 'spam', spam_reason: s.spam_reason }, after: { status: 'new', lead_id: Number(r.lead.id) } });
    return s.id;
  });
  return get(actor, String(out));
}

// Deleted-request lead visibility (owner 6.135): deleting a person's last
// live request must not leave them in the leads pipeline. The lead is
// auto-archived (reversible, history kept) unless a guard says the person
// still matters operationally: a linked customer / converted stage, an
// opportunity, money (invoice or open/paid commission), a live referral,
// or a manually created lead (known outside the form). Restoring a request
// unarchives only a lead this rule archived (marker prefix), never one a
// person archived deliberately.
const AUTO_ARCHIVE_MARKER = 'auto:all-requests-deleted';
async function syncLeadAfterRequestDelete(db, actor, leadId, refCode) {
  if (!leadId) return false;
  const l = (await db.query('SELECT * FROM hub_leads WHERE id=$1 FOR UPDATE', [leadId])).rows[0];
  if (!l || l.deleted_at || l.merged_into_id || l.archived_at) return false;
  const live = Number((await db.query(`SELECT count(*)::int AS n FROM form_submissions
    WHERE lead_id=$1 AND deleted_at IS NULL AND status<>'spam'`, [leadId])).rows[0].n);
  if (live > 0) return false;
  if (l.customer_id || l.status === 'converted' || l.source === 'manual') return false;
  const guard = (await db.query(`SELECT
    EXISTS (SELECT 1 FROM opportunities WHERE lead_id=$1) AS opp,
    EXISTS (SELECT 1 FROM invoices i WHERE i.lead_id=$1
      OR i.opportunity_id IN (SELECT id FROM opportunities WHERE lead_id=$1)) AS inv,
    EXISTS (SELECT 1 FROM commission_records c JOIN referrals r ON r.id=c.referral_id
      WHERE r.lead_id=$1 AND c.status IN ('pending','under_review','approved','payable','paid')) AS comm,
    EXISTS (SELECT 1 FROM referrals WHERE lead_id=$1
      AND status NOT IN ('rejected','cancelled','reversed')) AS ref`, [leadId])).rows[0];
  if (guard.opp || guard.inv || guard.comm || guard.ref) return false;
  const reason = `${AUTO_ARCHIVE_MARKER} — أُرشف تلقائيًا: حُذف آخر طلب حي له (${refCode || ''}) فلا يظهر في العملاء المحتملين. استعادة الطلب تعيده.`;
  await db.query('UPDATE hub_leads SET archived_at=now(), archived_by=$2, archive_reason=$3, updated_at=now() WHERE id=$1',
    [leadId, actor.label, reason]);
  const remindersCancelled = await require('../leads/service').cancelLeadReminders(db, leadId);
  await db.query(`INSERT INTO lead_activities(lead_id, actor_label, kind, body, data) VALUES ($1,$2,'note',$3,$4)`,
    [leadId, actor.label, 'أُرشف تلقائيًا لأن آخر طلب حي له حُذف؛ استعادة الطلب تعيده إلى المتابعة.',
     JSON.stringify({ auto_archived: true, via: 'request_delete', request: refCode || null })]);
  await audit(db, actor, 'lead.auto_archive', { entityType: 'lead', entityId: leadId,
    before: { ref_code: l.ref_code, status: l.status }, after: { archived: true, via: 'request_delete', request: refCode || null, reminders_cancelled: remindersCancelled } });
  return true;
}
async function syncLeadAfterRequestRestore(db, actor, leadId, refCode) {
  if (!leadId) return false;
  const l = (await db.query('SELECT * FROM hub_leads WHERE id=$1 FOR UPDATE', [leadId])).rows[0];
  if (!l || !l.archived_at || !String(l.archive_reason || '').startsWith(AUTO_ARCHIVE_MARKER)) return false;
  await db.query('UPDATE hub_leads SET archived_at=NULL, archived_by=NULL, archive_reason=NULL, updated_at=now() WHERE id=$1', [leadId]);
  await db.query(`INSERT INTO lead_activities(lead_id, actor_label, kind, body, data) VALUES ($1,$2,'note',$3,$4)`,
    [leadId, actor.label, 'أُعيد إلى المتابعة لأن طلبه استُعيد من المحذوفات.',
     JSON.stringify({ auto_unarchived: true, via: 'request_restore', request: refCode || null })]);
  await audit(db, actor, 'lead.auto_unarchive', { entityType: 'lead', entityId: leadId,
    after: { archived: false, via: 'request_restore', request: refCode || null } });
  return true;
}
// Trash retention (owner 6.135): soft-deleted requests/leads/customers stay
// restorable in the trash for 90 days. After that their personal data is
// anonymised irreversibly (append-only audit/activity skeletons and money
// records stay, so finance and audit history never break) and restore is
// refused. Money-carrying leads/customers cannot be soft-deleted in the
// first place, so nothing financial is ever anonymised by this sweep.
const TRASH_RETENTION_DAYS = 90;
async function purgeExpiredTrash(now = new Date()) {
  const cutoff = new Date(now.getTime() - TRASH_RETENTION_DAYS * 86400e3);
  return tx(async (db) => {
    const reqs = (await db.query(`UPDATE form_submissions
      SET data='{}'::jsonb, consent='{}'::jsonb, ip_hash=NULL, purged_at=now(), updated_at=now()
      WHERE deleted_at IS NOT NULL AND deleted_at < $1 AND purged_at IS NULL RETURNING id`, [cutoff])).rows;
    for (const r of reqs) {
      await db.query(`UPDATE request_messages SET from_addr=NULL, to_addr=NULL, subject=NULL, body_text=NULL WHERE submission_id=$1`, [r.id]);
    }
    const leads = (await db.query(`UPDATE hub_leads
      SET name=NULL, email=NULL, phone=NULL, company=NULL, interest=NULL, message=NULL,
          first_touch=NULL, last_touch=NULL, purged_at=now(), updated_at=now()
      WHERE deleted_at IS NOT NULL AND deleted_at < $1 AND purged_at IS NULL RETURNING id`, [cutoff])).rows;
    const customers = (await db.query(`UPDATE customers
      SET name='[purged]', company_name=NULL, email=NULL, phone=NULL, notes=NULL, purged_at=now(), updated_at=now()
      WHERE deleted_at IS NOT NULL AND deleted_at < $1 AND purged_at IS NULL RETURNING id`, [cutoff])).rows;
    const total = reqs.length + leads.length + customers.length;
    if (total) await audit(db, systemActor('system'), 'trash.purge', { entityType: 'trash', entityId: null,
      after: { requests: reqs.length, leads: leads.length, customers: customers.length, retention_days: TRASH_RETENTION_DAYS } });
    return { requests: reqs.length, leads: leads.length, customers: customers.length };
  });
}
/**
 * Soft delete (owner 6.90, lead visibility 6.135): settings.manage only,
 * reason required, audited. Hides the request everywhere; deleting the
 * person's last live request auto-archives the lead (guards above), and
 * restoring the request brings an auto-archived lead back.
 */
async function deleteRequest(actor, ref, x = {}) {
  requirePerm(actor, 'settings.manage');
  const reason = clean(x.reason, 500);
  if (!reason) fail(400, 'delete reason is required');
  await tx(async (db) => {
    const r = await row(db, ref, { allowDeleted: true });
    if (r.deleted_at) fail(409, 'request is already deleted', 'conflict');
    await db.query('UPDATE form_submissions SET deleted_at=now(), deleted_by=$2, delete_reason=$3, reply_unread_at=NULL, next_follow_up_at=NULL, updated_at=now() WHERE id=$1', [r.id, actor.label, reason]);
    await db.query(`UPDATE notifications SET read_at=now() WHERE read_at IS NULL AND link=$1`, [`/admin/#/requests/${r.id}`]);
    await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, body) VALUES ($1,$2,'delete',$3)`, [r.id, actor.label, reason]);
    await audit(db, actor, 'request.delete', { entityType: 'request', entityId: r.id, before: { ref_code: r.ref_code, status: r.status }, after: { deleted: true, reason } });
    await syncLeadAfterRequestDelete(db, actor, r.lead_id, r.ref_code);
  });
  return { ok: true };
}
async function restoreRequest(actor, ref) {
  requirePerm(actor, 'settings.manage');
  await tx(async (db) => {
    const r = await row(db, ref, { allowDeleted: true });
    if (!r.deleted_at) fail(409, 'request is not deleted', 'conflict');
    if (r.purged_at) fail(409, 'this record was purged after 90 days in the trash and can no longer be restored', 'purged');
    await db.query('UPDATE form_submissions SET deleted_at=NULL, deleted_by=NULL, delete_reason=NULL, updated_at=now() WHERE id=$1', [r.id]);
    await db.query(`INSERT INTO request_events(submission_id, actor_label, kind) VALUES ($1,$2,'restore')`, [r.id, actor.label]);
    await audit(db, actor, 'request.restore', { entityType: 'request', entityId: r.id, after: { deleted: false } });
    await syncLeadAfterRequestRestore(db, actor, r.lead_id, r.ref_code);
  });
  return get(actor, ref);
}
async function attention(actor) {
  requirePerm(actor, 'leads.read');
  const r = (await query(`SELECT count(*) FILTER (WHERE status='new')::int AS new, count(*) FILTER (WHERE reply_unread_at IS NOT NULL)::int AS unread_replies,
      count(*) FILTER (WHERE status='new' AND created_at <= $1)::int AS stale
    FROM form_submissions WHERE lead_id IS NOT NULL AND deleted_at IS NULL AND status<>'spam'`, [followUpCutoff()])).rows[0];
  return r;
}
/** Staff opened the request: its customer reply is no longer "new". */
async function markSeen(actor, ref) {
  requirePerm(actor, 'leads.read');
  const r = await row({ query }, ref);
  if (r.reply_unread_at) await query('UPDATE form_submissions SET reply_unread_at=NULL WHERE id=$1', [r.id]);
  await query(`UPDATE notifications SET read_at=now() WHERE read_at IS NULL AND user_id=$1 AND link=$2`, [actor.userId || 0, `/admin/#/requests/${r.id}`]).catch(() => {});
  return { ok: true };
}
async function addNote(actor, ref, body) {
  requirePerm(actor, 'leads.write');
  const text = clean(body, 4000); if (!text) fail(400, 'note is empty');
  await tx(async (db) => {
    const r = await row(db, ref);
    await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, body) VALUES ($1,$2,'note',$3)`, [r.id, actor.label, text]);
    await db.query('UPDATE form_submissions SET updated_at=now() WHERE id=$1', [r.id]);
    await audit(db, actor, 'request.note', { entityType: 'request', entityId: r.id });
  });
  return get(actor, ref);
}

// ---------- email to the customer (Resend) ----------
const escH = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
async function mailSettings() { return (await getSetting({ query }, 'mail')) || {}; }

async function sendEmail(actor, ref, x = {}) {
  requirePerm(actor, 'leads.write');
  const r = await row({ query }, ref);
  const p = present(r);
  const to = p.customer.email; if (!to) fail(400, 'this customer left no email address');
  const body = clean(x.body, 8000); if (!body) fail(400, 'message is empty');
  const lang = r.form_lang === 'en' ? 'en' : 'ar';
  let subject = clean(x.subject, 180) || (lang === 'en' ? `Your request to NX Solutions` : 'طلبك لدى NX Solutions');
  if (!subject.includes(r.ref_code)) subject = `${subject} [${r.ref_code}]`;
  const m = await mailSettings();
  const from = m.customer_from || undefined; const replyTo = m.inbound_address || undefined;
  // the branded customer template (owner 6.55), same frame as the team notices
  const tpl = await require('../email/service').render({ lang, subject: subject.replace(` [${r.ref_code}]`, ''), body, ref: r.ref_code });
  const res = await mailer.send({ to, subject, text: body, html: tpl.html, from, replyTo, headers: { 'X-NX-Request': r.ref_code } });
  await tx(async (db) => {
    await db.query(`INSERT INTO request_messages(submission_id, direction, from_addr, to_addr, subject, body_text, provider_id, status, error, sent_by) VALUES ($1,'out',$2,$3,$4,$5,$6,$7,$8,$9)`,
      [r.id, mailer.brandFrom(from || mailer.status().from), to, subject, body, res.id || null, res.ok ? 'sent' : 'failed', res.ok ? null : String(res.error || res.status || (res.skipped ? 'email is not configured' : 'failed')).slice(0, 300), actor.label]);
    await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, body, data) VALUES ($1,$2,'email_out',$3,$4)`, [r.id, actor.label, subject, { ok: !!res.ok }]);
    if (res.ok) await db.query('UPDATE form_submissions SET reply_unread_at=NULL WHERE id=$1', [r.id]);
    if (res.ok && ['new', 'in_progress'].includes(r.status)) {
      await db.query(`UPDATE form_submissions SET status='replied', updated_at=now() WHERE id=$1`, [r.id]);
      await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, data) VALUES ($1,$2,'status',$3)`, [r.id, 'system', { from: r.status, to: 'replied' }]);
    }
    if (res.ok) await syncLeadContacted(db, r.lead_id, r.ref_code, 'replied', actor.label);
    await audit(db, actor, 'request.email', { entityType: 'request', entityId: r.id, after: { subject, ok: !!res.ok, ...(res.fallback ? { fallback: res.fallback } : {}) } });
  });
  if (!res.ok) fail(502, `${mailer.describeError(res)} الرسالة محفوظة كفاشلة في المراسلات، ومسودتك باقية كما هي.`, 'mail_failed');
  if (res.id) await reconcileEmailEvents(res.id).catch(() => {});
  return get(actor, ref);
}

// ---------- inbound replies (Resend Inbound → POST /api/hub/webhooks/resend) ----------
/** Svix signature: v1,<base64 HMAC-SHA256(secret, "id.timestamp.body")>, secret "whsec_<base64>". */
// ---------- delivery story of outgoing emails (owner 6.52): every Resend email.* event ----------
const EV_AR = { 'email.sent': 'أُرسلت الرسالة', 'email.delivered': 'وصلت الرسالة إلى بريد العميل', 'email.opened': 'فتح العميل الرسالة', 'email.clicked': 'ضغط العميل رابطاً في الرسالة',
  'email.bounced': 'ارتدّت الرسالة (لم تصل)', 'email.complained': 'العميل علّم الرسالة كبريد مزعج', 'email.delivery_delayed': 'تأخر تسليم الرسالة', 'email.failed': 'فشل إرسال الرسالة',
  'email.suppressed': 'لم تُرسل: العنوان في قائمة الحظر لدى Resend', 'email.scheduled': 'جُدولت الرسالة' };
const PROBLEM = new Set(['email.bounced', 'email.complained', 'email.failed', 'email.suppressed']);
async function trackEvent(ev, svixId) {
  const d = ev.data || {}; const type = String(ev.type).slice(0, 60);
  const at = !isNaN(Date.parse(ev.created_at)) ? new Date(ev.created_at) : new Date();
  const emailId = d.email_id ? String(d.email_id).slice(0, 120) : null;
  // keep the event fields, never a message body
  const keep = { click: d.click ? { link: clean(d.click.link, 500), at: d.click.timestamp || null, ua: clean(d.click.userAgent, 200) } : undefined,
    bounce: d.bounce ? { type: clean(d.bounce.type, 40), sub_type: clean(d.bounce.subType, 60), message: clean(d.bounce.message, 500) } : undefined,
    failed: d.failed ? { reason: clean(d.failed.reason, 300) } : undefined, tags: d.tags && typeof d.tags === 'object' ? d.tags : undefined };
  return tx(async (db) => {
    const m = emailId ? (await db.query(`SELECT rm.id, rm.submission_id, rm.delivery, s.lead_id FROM request_messages rm JOIN form_submissions s ON s.id=rm.submission_id WHERE rm.provider_id=$1 AND rm.direction='out' FOR UPDATE OF rm`, [emailId])).rows[0] : null;
    // emails from the email center (owner 6.55) are tracked the same way, in outbound_emails
    const ob = !m && emailId ? (await db.query(`SELECT id, delivery, lead_id, subject FROM outbound_emails WHERE provider_id=$1 FOR UPDATE`, [emailId])).rows[0] : null;
    const ins = await db.query(`INSERT INTO email_events(svix_id, type, email_id, recipient, subject, submission_id, message_id, outbound_id, lead_id, data, occurred_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      ON CONFLICT (svix_id) DO NOTHING RETURNING id`, [svixId, type, emailId, clean(Array.isArray(d.to) ? d.to.join(', ') : d.to, 300), clean(d.subject, 300) || (ob && ob.subject) || null, m ? m.submission_id : null, m ? m.id : null, ob ? ob.id : null, (ob && ob.lead_id) || (m && m.lead_id) || null, keep, at]);
    if (!ins.rows[0]) return { status: 200, outcome: 'duplicate' };
    if (!m && !ob) return { status: 200, outcome: 'logged' };
    const dl = { ...((m || ob).delivery || {}) }; const iso = at.toISOString(); let first = false;
    // first time only, judged before this event is folded in: a second click on a new link is a
    // new link for the message timeline, but not a second "first click" on the lead (owner 6.123)
    const fresh = { 'email.delivered': !dl.delivered_at, 'email.opened': !dl.opened_at, 'email.clicked': !dl.clicked_at };
    const once = (k) => { if (!dl[k]) { dl[k] = iso; first = true; } };
    if (type === 'email.sent') once('sent_at');
    else if (type === 'email.delivered') once('delivered_at');
    else if (type === 'email.opened') { dl.opens = (dl.opens || 0) + 1; once('opened_at'); }
    else if (type === 'email.clicked') { const link = keep.click && keep.click.link; dl.clicks = Array.isArray(dl.clicks) ? dl.clicks : [];
      if (!dl.clicks.some(c => c.link === link)) { dl.clicks.push({ link, at: iso }); first = true; } if (!dl.clicked_at) dl.clicked_at = iso; dl.clicks = dl.clicks.slice(-20); }
    else if (type === 'email.bounced') { dl.bounced = { ...(keep.bounce || {}), at: iso }; first = true; }
    else if (type === 'email.complained') once('complained_at');
    else if (type === 'email.delivery_delayed') once('delayed_at');
    else if (type === 'email.failed') { dl.failed = { ...(keep.failed || {}), at: iso }; first = true; }
    else if (type === 'email.suppressed') once('suppressed_at');
    else if (type === 'email.scheduled') once('scheduled_at');
    const failedNow = ['email.bounced', 'email.failed', 'email.suppressed'].includes(type);
    if (ob) {
      await db.query(`UPDATE outbound_emails SET delivery=$2, last_event=$3${failedNow ? ", status='failed', error=COALESCE($4, error)" : ''} WHERE id=$1`,
        failedNow ? [ob.id, dl, type, (keep.bounce && keep.bounce.message) || (keep.failed && keep.failed.reason) || EV_AR[type]] : [ob.id, dl, type]);
      // a complaint is an unsubscribe: no more team emails to that address
      if (type === 'email.complained') {
        // Opt-out is per address (owner 6.126), not per lead.
        const addr = clean(Array.isArray(d.to) ? d.to[0] : d.to, 300);
        if (addr) await db.query(`INSERT INTO email_optouts(email, source, lead_id) VALUES (lower($1),'complaint',$2)
          ON CONFLICT (email) DO NOTHING`, [addr, ob.lead_id]);
        await db.query(`UPDATE hub_leads SET email_opt_out_at=COALESCE(email_opt_out_at, now())
          WHERE ($1::bigint IS NOT NULL AND id=$1) OR ($2::text IS NOT NULL AND lower(email)=lower($2))`, [ob.lead_id, addr]);
      }
      if (first && PROBLEM.has(type) && ob.lead_id) {
        await db.query(`INSERT INTO lead_activities(lead_id, actor_label, kind, body) VALUES ($1,'Resend','note',$2)`, [ob.lead_id, EV_AR[type]]);
        await emit(db, 'lead.email_problem', { aggregateType: 'lead', aggregateId: ob.lead_id, payload: { lead_id: Number(ob.lead_id), outbound_id: Number(ob.id), type }, idempotencyKey: `lead.email_problem:${ob.id}:${type}` });
      }
      // the good news lands on the lead timeline too, once per message (owner 6.123): first
      // delivered / opened / clicked, with the subject (and the link) so several emails stay apart
      if (fresh[type] && ob.lead_id) {
        const extra = type === 'email.clicked' && keep.click && keep.click.link ? `: ${keep.click.link}` : ob.subject ? `: ${ob.subject}` : '';
        await db.query(`INSERT INTO lead_activities(lead_id, actor_label, kind, body, data) VALUES ($1,'Resend','event',$2,$3)`,
          [ob.lead_id, `${EV_AR[type]}${extra}`, { email_event: type, outbound_id: Number(ob.id) }]);
      }
      return { status: 200, outcome: 'tracked' };
    }
    await db.query(`UPDATE request_messages SET delivery=$2, last_event=$3${failedNow ? ", status='failed', error=COALESCE($4, error)" : ''} WHERE id=$1`,
      failedNow ? [m.id, dl, type, (keep.bounce && keep.bounce.message) || (keep.failed && keep.failed.reason) || EV_AR[type]] : [m.id, dl, type]);
    if (first && EV_AR[type]) {
      const extra = type === 'email.clicked' && keep.click ? keep.click.link : type === 'email.bounced' && keep.bounce ? keep.bounce.message : type === 'email.failed' && keep.failed ? keep.failed.reason : null;
      await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, body, data) VALUES ($1,'Resend','email_event',$2,$3)`, [m.submission_id, extra ? `${EV_AR[type]}: ${extra}` : EV_AR[type], { type, message_id: Number(m.id) }]);
    }
    if (first && PROBLEM.has(type)) await emit(db, 'request.email_problem', { aggregateType: 'request', aggregateId: m.submission_id, payload: { submission_id: Number(m.submission_id), message_id: Number(m.id), type }, idempotencyKey: `request.email_problem:${m.id}:${type}` });
    return { status: 200, outcome: 'tracked' };
  });
}
// Delivery events can arrive before the send path stores the provider id
// (owner 6.126): they are logged unmatched, then replayed here once the id
// is known, so delivered/opened/clicked are never lost to that race.
async function reconcileEmailEvents(emailId) {
  if (!emailId) return 0;
  const rows = (await query(`SELECT svix_id, type, recipient, subject, data, occurred_at FROM email_events
    WHERE email_id=$1 AND type <> 'email.received' AND message_id IS NULL AND outbound_id IS NULL ORDER BY id`,
    [String(emailId)])).rows;
  let n = 0;
  for (const r of rows) {
    await query('DELETE FROM email_events WHERE svix_id=$1', [r.svix_id]);
    const d = r.data || {};
    const out = await trackEvent({ type: r.type, created_at: r.occurred_at,
      data: { email_id: String(emailId), to: r.recipient ? [r.recipient] : [], subject: r.subject,
        click: d.click, bounce: d.bounce, failed: d.failed, tags: d.tags } }, r.svix_id);
    if (out.outcome === 'tracked') n++;
  }
  return n;
}
/** Recent Resend events for /admin → البريد (troubleshooting, owner 6.123): each row says where it
 * came from (request reply, email center/campaign, lead reply, or honestly unmatched — an unmatched
 * event may be a team notice or mail sent outside the Hub, never assumed to be a team notice) and
 * links to the lead, request, message and campaign it belongs to, with the click link or the
 * bounce/failure reason when Resend sent one. */
async function recentEmailEvents(actor, { limit = 30 } = {}) {
  requirePerm(actor, 'settings.manage');
  const n = Math.min(Math.max(parseInt(limit, 10) || 30, 1), 100);
  const rows = (await query(`SELECT e.id, e.type, e.recipient, e.subject, e.occurred_at, e.received_at, e.data,
      e.submission_id, e.message_id, e.outbound_id, s.ref_code,
      o.lead_id AS outbound_lead_id, o.campaign_id, o.to_addr AS outbound_to, o.subject AS outbound_subject,
      c.name AS campaign_name, c.kind AS campaign_kind,
      l.id AS lead_id, l.ref_code AS lead_ref, l.name AS lead_name
    FROM email_events e
    LEFT JOIN form_submissions s ON s.id=e.submission_id
    LEFT JOIN outbound_emails o ON o.id=e.outbound_id
    LEFT JOIN email_campaigns c ON c.id=o.campaign_id
    LEFT JOIN hub_leads l ON l.id=COALESCE(e.lead_id, o.lead_id, s.lead_id)
    ORDER BY e.id DESC LIMIT ${n}`)).rows;
  return { items: rows.map(r => {
    const d = r.data || {};
    const source = r.type === 'email.received'
      ? (r.submission_id ? 'request_reply' : r.lead_id ? 'lead_reply' : 'unmatched_reply')
      : r.outbound_id ? (r.campaign_kind && r.campaign_kind !== 'single' ? 'campaign' : 'email_center')
      : r.message_id || r.submission_id ? 'request' : 'unmatched';
    const source_label = { request_reply: 'رد على طلب', lead_reply: 'رد على مركز المراسلات', unmatched_reply: 'رد لم يُربط بعميل',
      campaign: 'حملة بريدية', email_center: 'مركز المراسلات', request: 'رسالة طلب',
      unmatched: 'غير مرتبطة برسالة في المنصة (قد تكون إشعار فريق أو بريداً خارجياً)' }[source];
    const reason = (d.bounce && d.bounce.message) || (d.failed && d.failed.reason)
      || (r.type === 'email.suppressed' ? EV_AR['email.suppressed'] : null);
    return { id: Number(r.id), type: r.type, label: EV_AR[r.type] || (r.type === 'email.received' ? 'رد من عميل' : r.type),
      recipient: r.recipient || r.outbound_to || null, subject: r.subject || r.outbound_subject || null,
      at: r.occurred_at || r.received_at, source, source_label,
      link: (d.click && d.click.link) || null, reason: reason || null,
      bounce_type: (d.bounce && [d.bounce.type, d.bounce.sub_type].filter(Boolean).join(' / ')) || null,
      lead: r.lead_id ? { id: Number(r.lead_id), ref_code: r.lead_ref, name: r.lead_name } : null,
      request: r.submission_id ? { id: Number(r.submission_id), ref_code: r.ref_code } : null,
      outbound: r.outbound_id ? { id: Number(r.outbound_id), key: `e${r.outbound_id}` } : null,
      message: r.outbound_id ? { key: `e${r.outbound_id}` } : r.message_id ? { key: `r${r.message_id}` } : null,
      campaign: r.campaign_id ? { id: Number(r.campaign_id), name: r.campaign_name, kind: r.campaign_kind } : null };
  }) };
}
function verifySvix(secret, headers, raw) {
  const id = headers['svix-id']; const ts = headers['svix-timestamp']; const sig = headers['svix-signature'];
  if (!secret || !id || !ts || !sig) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const key = Buffer.from(String(secret).replace(/^whsec_/, ''), 'base64');
  const expected = crypto.createHmac('sha256', key).update(`${id}.${ts}.${raw}`).digest('base64');
  return String(sig).split(' ').some(s => { const v = s.split(',')[1] || ''; const a = Buffer.from(v); const b = Buffer.from(expected); return a.length === b.length && crypto.timingSafeEqual(a, b); });
}
const addrOf = (v) => { const m = /<([^>]+)>/.exec(String(v || '')); return (m ? m[1] : String(v || '')).trim().toLowerCase(); };
async function inbound(headers, raw) {
  const m = await mailSettings();
  const secret = m.inbound_secret ? open(m.inbound_secret) : process.env.RESEND_INBOUND_SECRET;
  if (!verifySvix(secret, headers, raw)) return { status: 401 };
  let ev; try { ev = JSON.parse(raw); } catch (_) { return { status: 400 }; }
  if (!ev || typeof ev.type !== 'string' || !ev.data) return { status: 200, outcome: 'ignored' };
  if (ev.type !== 'email.received') return trackEvent(ev, String(headers['svix-id'] || '').slice(0, 120) || null);
  if (!ev.data.email_id) return { status: 200, outcome: 'ignored' };
  const d = ev.data;
  // body comes from the Received emails API (the webhook carries metadata only)
  let text = null;
  try { const full = await mailer.getReceived(d.email_id);
    if (!full) return { status: 502, outcome: 'body_unavailable' };   // do not ack: Resend retries, body is not lost (6.126)
    text = full.text || (full.html || '').replace(/<[^>]+>/g, ' ');
  } catch (_) { return { status: 502, outcome: 'body_unavailable' }; }
  const from = addrOf(d.from); const subject = clean(d.subject, 300) || '';
  const refM = REF_RE.exec(subject) || REF_RE.exec(text || '');
  let sub = refM ? (await query(`SELECT s.id, s.status, s.lead_id, s.data, l.email AS lead_email FROM form_submissions s
      LEFT JOIN hub_leads l ON l.id=s.lead_id WHERE s.ref_code=$1 AND s.deleted_at IS NULL`, [refM[0]])).rows[0] : null;
  // A reference in the subject is not proof of identity (owner 6.126): the
  // sender must be the customer on that request, else fall through to
  // sender-based matching (their own record, if any).
  if (sub) {
    const expected = addrOf((sub.data || {}).email || sub.lead_email || '');
    if (!expected || !from || expected !== from) sub = null;
  }
  if (!sub && from) sub = (await query(`SELECT id, status, lead_id FROM form_submissions WHERE lower(data->>'email')=$1 AND status<>'spam' AND lead_id IS NOT NULL AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`, [from])).rows[0];
  // a reply to an email-center message (sent from the lead page) may have no request: match the
  // lead itself by its reference in the text, else by sender address, preferring a lead we emailed
  let lead = null;
  if (!sub) {
    const lm = /NX-L-[A-Z0-9]{6}/.exec(subject) || /NX-L-[A-Z0-9]{6}/.exec(text || '');
    if (lm) lead = (await query(`SELECT id, ref_code, name, assigned_to, email FROM hub_leads WHERE ref_code=$1 AND deleted_at IS NULL AND merged_into_id IS NULL`, [lm[0]])).rows[0];
    if (lead && (!from || addrOf(lead.email || '') !== from)) lead = null;   // sender must own the reference (6.126)
    if (!lead && from) lead = (await query(`SELECT l.id, l.ref_code, l.name, l.assigned_to FROM hub_leads l
      WHERE lower(l.email)=$1 AND l.status<>'spam' AND l.deleted_at IS NULL AND l.merged_into_id IS NULL
      ORDER BY EXISTS (SELECT 1 FROM outbound_emails o WHERE o.lead_id=l.id) DESC, l.updated_at DESC LIMIT 1`, [from])).rows[0];
  }
  await query(`INSERT INTO email_events(svix_id, type, email_id, recipient, subject, submission_id, lead_id, occurred_at) VALUES ($1,'email.received',$2,$3,$4,$5,$6,now()) ON CONFLICT (svix_id) DO NOTHING`,
    [String(headers['svix-id'] || '').slice(0, 120) || null, String(d.email_id).slice(0, 120), from, subject, sub ? sub.id : null, lead ? lead.id : (sub ? sub.lead_id : null)]).catch(() => {});
  const body0 = clean(String(text || '').split(/\n(?:On .+wrote:|في .+ كتب:|-{2,}\s*Original Message|>)/)[0], 8000);
  if (!sub && lead) {
    await tx(async (db) => {
      const ins = await db.query(`INSERT INTO lead_messages(lead_id, direction, from_addr, to_addr, subject, body_text, provider_id, status) VALUES ($1,'in',$2,$3,$4,$5,$6,'received')
        ON CONFLICT (provider_id) WHERE provider_id IS NOT NULL DO NOTHING RETURNING id`,
        [lead.id, from, (d.to || []).join(', ').slice(0, 300), subject, body0, String(d.email_id)]);
      if (!ins.rows[0]) return;
      await db.query(`INSERT INTO lead_activities(lead_id, actor_label, kind, body) VALUES ($1,$2,'event',$3)`, [lead.id, from || 'customer', `رد بالبريد: ${subject || '(بلا موضوع)'}`]);
      await db.query(`UPDATE hub_leads SET archived_at=NULL, archived_by=NULL, archive_reason=NULL, updated_at=now() WHERE id=$1 AND archived_at IS NOT NULL AND status NOT IN ('converted','lost','spam')`, [lead.id]);
      await require('../leads/service').markContacted(db, lead.id, 'system', 'رد العميل بالبريد: خرج من «جديد» إلى «تم التواصل».');
      await emit(db, 'lead.reply', { aggregateType: 'lead', aggregateId: lead.id, payload: { lead_id: Number(lead.id), message_id: Number(ins.rows[0].id) }, idempotencyKey: `lead.reply:${ins.rows[0].id}` });
    });
    return { status: 200, outcome: 'matched_lead' };
  }
  if (!sub) return { status: 200, outcome: 'unmatched' };
  // strip the quoted history so the conversation shows the new text
  const body = body0;
  await tx(async (db) => {
    const ins = await db.query(`INSERT INTO request_messages(submission_id, direction, from_addr, to_addr, subject, body_text, provider_id, status) VALUES ($1,'in',$2,$3,$4,$5,$6,'received')
      ON CONFLICT (provider_id) WHERE provider_id IS NOT NULL AND direction='in' DO NOTHING RETURNING id`, [sub.id, from, (d.to || []).join(', ').slice(0, 300), subject, body, String(d.email_id)]);
    if (!ins.rows[0]) return;
    await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, body) VALUES ($1,$2,'email_in',$3)`, [sub.id, from || 'customer', subject]);
    if (sub.lead_id) await db.query(`INSERT INTO lead_activities(lead_id, actor_label, kind, body) VALUES ($1,$2,'event',$3)`, [sub.lead_id, from || 'customer', `رد بالبريد على طلب: ${subject || '(بلا موضوع)'}`]);
    await syncLeadContacted(db, sub.lead_id, null, 'in_progress', 'system');
    await db.query('UPDATE form_submissions SET reply_unread_at=COALESCE(reply_unread_at, now()) WHERE id=$1', [sub.id]);
    await emit(db, 'request.reply', { aggregateType: 'request', aggregateId: sub.id, payload: { submission_id: Number(sub.id), message_id: Number(ins.rows[0].id) }, idempotencyKey: `request.reply:${ins.rows[0].id}` });
    if (['replied', 'waiting', 'done'].includes(sub.status)) {
      await db.query(`UPDATE form_submissions SET status='in_progress', updated_at=now() WHERE id=$1`, [sub.id]);
      await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, data) VALUES ($1,'system','status',$2)`, [sub.id, { from: sub.status, to: 'in_progress' }]);
    } else await db.query('UPDATE form_submissions SET updated_at=now() WHERE id=$1', [sub.id]);
  });
  return { status: 200, outcome: 'matched' };
}

/** Customer profile (owner 6.53): every request of a lead with its full request-page data, the
 * conversation across all of them, and the visitor's recent visits. */
async function forLead(actor, leadRef) {
  requirePerm(actor, 'leads.read');
  const l = (await query(`SELECT id, deleted_at, merged_into_id FROM hub_leads WHERE id::text=$1 OR ref_code=upper($1)`, [String(leadRef)])).rows[0];
  if (!l || ((l.deleted_at || l.merged_into_id) && !can(actor, 'settings.manage'))) fail(404, 'lead not found', 'not_found');
  const ids = (await query(`SELECT id FROM form_submissions WHERE lead_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 20`, [l.id])).rows;
  const requests = [];
  for (const x of ids) requests.push(await get(actor, String(x.id)));
  const center = (await query(`SELECT * FROM outbound_emails WHERE lead_id=$1 ORDER BY created_at DESC LIMIT 50`, [l.id])).rows
    .map(o => ({ id: Number(o.id), key: `e${o.id}`, direction: 'out', to: o.to_addr, subject: o.subject, body: o.body_text, status: o.status === 'sent' ? 'sent' : o.status, error: o.error, by: o.sent_by, at: o.sent_at || o.created_at, delivery: o.delivery || {}, last_event: o.last_event, request: null }));
  const leadIn = (await query(`SELECT * FROM lead_messages WHERE lead_id=$1 ORDER BY created_at DESC LIMIT 50`, [l.id])).rows
    .map(o => ({ id: Number(o.id), key: null, direction: 'in', from: o.from_addr, to: o.to_addr, subject: o.subject, body: o.body_text, status: o.status, error: null, by: null, at: o.created_at, delivery: {}, last_event: 'email.received', request: null }));
  const messages = [...requests.flatMap(r => r.messages.map(m => ({ ...m, key: m.direction === 'out' ? `r${m.id}` : null, request: { id: r.id, ref_code: r.ref_code } }))), ...center, ...leadIn]
    .sort((a, b) => (new Date(b.at) - new Date(a.at)) || (b.id - a.id));
  const vids = (await query(`SELECT DISTINCT visitor_id FROM form_submissions WHERE lead_id=$1 AND visitor_id IS NOT NULL`, [l.id])).rows.map(v => v.visitor_id);
  const visits = vids.length ? (await query(`SELECT v.*, t.name AS link_name, (SELECT count(*)::int FROM tracking_events e WHERE e.visit_id=v.id AND e.type='page_view') AS views
      FROM visits v LEFT JOIN tracking_links t ON t.id=v.link_id WHERE v.visitor_id = ANY($1::uuid[]) AND NOT v.is_bot ORDER BY v.started_at DESC LIMIT 15`, [vids])).rows
    .map(v => ({ id: Number(v.id), started_at: v.started_at, last_activity_at: v.last_activity_at, landing_path: v.landing_path, views: v.views,
      secs: Math.max(0, Math.round((new Date(v.last_activity_at) - new Date(v.started_at)) / 1000)),
      channel: channelOf(v, v.link_name), device: VC.device(v.ua) })) : [];
  return { requests, messages, visits };
}

module.exports = { reconcileEmailEvents, releaseSpam, forLead, STATUSES, OPEN, list, stats, get, update, bulkUpdate, deleteRequest, restoreRequest, purgeExpiredTrash, TRASH_RETENTION_DAYS, notifyStatus, addNote, markSeen, attention, remindStale, followUpDeadline, followUpDue, recentEmailEvents, EV_AR, sendEmail, inbound, verifySvix, present, answers };
