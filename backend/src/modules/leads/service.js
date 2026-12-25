'use strict';
const VC = require('../../core/visit-context');
/* Leads, customers, opportunities, referrals and interaction references
 * (Spec §43–§46; plan business rule 2 "lead attribution lock").
 *
 *  - A form submission is validated and stored first; the lead, the referral and
 *    the notifications follow from the stored record (§45 steps 1–8). Email is
 *    never the only copy of a request.
 *  - Lead lock: when a lead is registered while the visitor has a valid affiliate
 *    attribution, a referral is created and the attribution is locked to it. A
 *    locked attribution never expires off its opportunity (§42 rules 8–10).
 *  - A WhatsApp click is a click, not a lead (§46). It gets a reference code that
 *    the customer's prepared message carries; staff link the conversation to a lead
 *    in /admin with that code, and the lead locks if the click happened inside the
 *    attribution window.
 *  - Referral status never becomes successful here: that needs a confirmed payment
 *    (§43, §47, milestone M6). */
const crypto = require('crypto');
const { query, tx } = require('../../db/pool');
const { requirePerm, can } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { emit } = require('../../core/events');
const { getSetting } = require('../../core/settings');
const { FORMATS } = require('../../core/schema');
const { HttpError } = require('../../lib/http');
const F = require('../forms/service');
const RS = require('../notifications/reminder-settings');
const T = require('../tracking/service');

const fail = (s, m, c, d) => { const e = new HttpError(s, m, c); if (d) e.details = d; throw e; };
const DEFAULT_LEADS = { max_submissions_per_10min: 5, min_fill_ms: 2500, duplicate_window_days: 30, whatsapp_ref_days: 30 };
const STATUSES = ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'unqualified', 'converted', 'lost', 'spam'];
const PRIORITIES = ['high', 'normal', 'low'];
const OPEN = ['new', 'contacted', 'qualified', 'proposal', 'negotiation'];
const OPEN_SQL = `('new','contacted','qualified','proposal','negotiation')`;
const PIPELINE = ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'converted'];
const SRC_AR = { form: 'نموذج', whatsapp: 'واتساب', phone: 'اتصال', email: 'بريد', manual: 'يدوي', referral: 'إحالة', event: 'فعالية', mcp: 'وكيل ذكاء اصطناعي' };
const SOURCES = ['form', 'whatsapp', 'phone', 'email', 'manual', 'referral', 'event', 'mcp'];
const moneyOrNull = (v) => (v == null || v === '' ? null : Number(v));
function parseMoney(v, field) {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) fail(400, `${field} must be a number of 0 or more`, 'bad_request');
  return Math.round(n * 100) / 100;
}
const REF_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const refCode = (prefix) => prefix + Array.from(crypto.randomBytes(6), b => REF_CHARS[b % REF_CHARS.length]).join('');
const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
const leadsSettings = async (db = { query }) => ({ ...DEFAULT_LEADS, ...(await getSetting(db, 'hub_leads')) });
const cleanText = (v, max) => { if (v == null) return null; const s = String(v).replace(/[\u0000-\u0008\u000b-\u001f<>]/g, '').trim(); return s ? s.slice(0, max) : null; };
function normPhone(v) {
  if (!v) return null;
  let p = String(v).replace(/[\s()-]/g, '').replace(/^00/, '+');
  if (/^05\d{8}$/.test(p)) p = '+966' + p.slice(1);
  return FORMATS.phone(p) ? p : null;
}

async function activity(db, leadId, actorLabel, kind, body, data = {}) {
  await db.query(`INSERT INTO lead_activities(lead_id, actor_label, kind, body, data) VALUES ($1,$2,$3,$4,$5)`,
    [leadId, actorLabel || 'system', kind, body ? String(body).slice(0, 4000) : null, data]);
}

/**
 * One person, one truth (owner 6.130): a lead still "new" (جديد، لم يتواصل بعد)
 * leaves that stage the moment any documented handling happens anywhere —
 * a request worked/answered/closed, an email sent to them, a logged call or
 * meeting. Request handling used to move only the request, so closed
 * requests sat beside leads still labelled "new, not contacted yet".
 * Only ever advances new → contacted: a further stage (qualified, proposal,
 * negotiation, converted, lost…) is never regressed or overwritten, and
 * closing one request never closes the person (they may have other work).
 */
async function markContacted(db, leadId, actorLabel, why) {
  if (!leadId) return false;
  const r = await db.query(`UPDATE hub_leads SET status='contacted', stage_changed_at=now(),
      first_response_at=COALESCE(first_response_at, now()), updated_at=now()
    WHERE id=$1 AND status='new' AND deleted_at IS NULL AND merged_into_id IS NULL RETURNING id`, [leadId]);
  if (r.rows[0]) {
    await activity(db, leadId, actorLabel, 'status', why || 'تم التواصل معه.', { from: 'new', to: 'contacted', via: 'handled' });
    return true;
  }
  // Already past "new": still stamp the first response if it was never recorded.
  await db.query(`UPDATE hub_leads SET first_response_at=COALESCE(first_response_at, now())
    WHERE id=$1 AND deleted_at IS NULL AND merged_into_id IS NULL
      AND status IN ('contacted','qualified','proposal','negotiation','converted')`, [leadId]);
  return false;
}

// ---------- marketing touches stored on the lead (§44 first / last touch) ----------
async function touches(db, visitorId, visitId) {
  if (!visitorId) return { first: null, last: null, linkId: null, campaignId: null };
  const v = (await db.query('SELECT first_source, last_source FROM visitors WHERE id=$1', [visitorId])).rows[0] || {};
  const visit = visitId ? (await db.query(`SELECT v.*, l.campaign_id FROM visits v LEFT JOIN tracking_links l ON l.id=v.link_id WHERE v.id=$1`, [visitId])).rows[0] : null;
  return { first: v.first_source || null, last: v.last_source || null, linkId: visit ? visit.link_id : null, campaignId: visit ? visit.campaign_id : null };
}

async function findCustomer(db, email, phone) {
  if (!email && !phone) return null;
  const { rows } = await db.query(`SELECT * FROM customers WHERE deleted_at IS NULL AND (($1::text IS NOT NULL AND lower(email)=lower($1)) OR ($2::text IS NOT NULL AND phone=$2)) ORDER BY id LIMIT 1`, [email, phone]);
  return rows[0] || null;
}
async function findDuplicate(db, email, phone, days, excludeId = null) {
  if (!email && !phone) return null;
  // prefer a still-open lead over an older closed one, so a repeat contact joins the
  // live record instead of spawning another duplicate next to it
  // An archived lead matches however old it is (owner 6.93): a returning person
  // reactivates their archived record instead of spawning a duplicate beside it.
  const { rows } = await db.query(`SELECT * FROM hub_leads WHERE status <> 'spam' AND duplicate_of IS NULL AND deleted_at IS NULL AND merged_into_id IS NULL AND ($3::bigint IS NULL OR id <> $3)
      AND (($1::text IS NOT NULL AND lower(email)=lower($1)) OR ($2::text IS NOT NULL AND phone=$2))
      AND (GREATEST(created_at, updated_at,
             COALESCE((SELECT max(s.created_at) FROM form_submissions s WHERE s.lead_id=hub_leads.id), created_at))
           > now() - make_interval(days => $4) OR archived_at IS NOT NULL)
      ORDER BY (status IN ('new','contacted','qualified','proposal','negotiation') AND archived_at IS NULL) DESC,
        (status IN ('new','contacted','qualified','proposal','negotiation')) DESC, created_at LIMIT 1`, [email, phone, excludeId, days]);
  return rows[0] || null;
}

// Email and phone can point at two DIFFERENT people (shared family phone,
// mistyped email). OR-matching them into one record would hand one person's
// history to another (owner 6.126): intake detects the split and keeps the
// new contact separate for staff to merge deliberately.
async function identitySplit(db, email, phone, days) {
  if (!email || !phone) return null;
  const byEmail = await findDuplicate(db, email, null, days);
  const byPhone = await findDuplicate(db, null, phone, days);
  return byEmail && byPhone && Number(byEmail.id) !== Number(byPhone.id) ? { byEmail, byPhone } : null;
}

// ---------- lead lock / referral (§42 rules 8–10, §43) ----------
/**
 * Lock the lead to the visitor's affiliate attribution.
 * contactAt = when the customer actually made contact (form submit time, or the
 * WhatsApp click time for a manually linked conversation). The contact must be
 * inside the attribution window; a later expiry does not undo the lock.
 */
async function lockReferral(db, lead, attribution, { contactAt = new Date(), actorLabel = 'system', review = null } = {}) {
  if (!attribution) return { outcome: 'none' };
  if (attribution.status === 'invalid' || attribution.status === 'tracked') return { outcome: 'none', reason: 'attribution not valid' };
  const deadline = attribution.locked_at
    ? Math.max(new Date(attribution.expires_at).getTime(),
        new Date(attribution.locked_at).getTime() + (attribution.window_days || 0) * 864e5)
    : new Date(attribution.expires_at).getTime();
  if (new Date(contactAt).getTime() > deadline) return { outcome: 'none', reason: 'contact after the attribution window' };
  const exists = (await db.query('SELECT id FROM referrals WHERE lead_id=$1', [lead.id])).rows[0];
  if (exists) return { outcome: 'exists', referralId: Number(exists.id) };
  const profile = (await db.query(`SELECT p.*, u.email AS user_email, u.phone AS user_phone FROM affiliate_profiles p LEFT JOIN users u ON u.id=p.user_id WHERE p.id=$1`, [attribution.profile_id])).rows[0];
  if (!profile) return { outcome: 'none' };
  let status = 'interested_lead'; let reason = null;
  if (lead.customer_id) {
    // Another affiliate already referred this customer: the first referral stands (§42).
    const prior = (await db.query(`SELECT r.* FROM referrals r WHERE r.customer_id=$1 AND r.status NOT IN ('rejected','cancelled','reversed') ORDER BY r.created_at LIMIT 1`, [lead.customer_id])).rows[0];
    if (prior && Number(prior.profile_id) !== Number(profile.id)) {
      await activity(db, lead.id, actorLabel, 'referral', 'العميل مُحال سابقاً من مسوق آخر؛ بقيت الإحالة الأولى.', { referral_id: Number(prior.id), outcome: 'kept_existing' });
      return { outcome: 'kept_existing', referralId: Number(prior.id) };
    }
    const cust = (await db.query('SELECT created_at FROM customers WHERE id=$1', [lead.customer_id])).rows[0];
    if (cust && new Date(cust.created_at) < new Date(attribution.touched_at)) { status = 'under_review'; reason = 'existing customer before the affiliate touch'; }
  }
  if (review && status === 'interested_lead') { status = 'under_review'; reason = review; }
  if (profile.status !== 'active') { status = 'under_review'; reason = `affiliate status is ${profile.status}`; }
  if (profile.user_email && lead.email && profile.user_email.toLowerCase() === String(lead.email).toLowerCase()) { status = 'under_review'; reason = 'possible self-referral (same email as the affiliate)'; }
  const digits = (v) => String(v || '').replace(/\D/g, '').slice(-9);
  if (profile.user_phone && lead.phone && digits(profile.user_phone) && digits(profile.user_phone) === digits(lead.phone)) { status = 'under_review'; reason = 'possible self-referral (same phone as the affiliate)'; }
  const { rows } = await db.query(`INSERT INTO referrals(profile_id, attribution_id, lead_id, customer_id, policy_version, status, status_reason, site_offer_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [profile.id, attribution.id, lead.id, lead.customer_id || null, attribution.policy_version, status, reason, attribution.site_offer_id || null]);
  await db.query(`UPDATE affiliate_attributions SET locked_at=COALESCE(locked_at, now()), updated_at=now() WHERE id=$1`, [attribution.id]);
  await db.query(`UPDATE hub_leads SET affiliate_profile_id=$2, attribution_id=$3, updated_at=now() WHERE id=$1`, [lead.id, profile.id, attribution.id]);
  await activity(db, lead.id, actorLabel, 'referral', `سُجّلت إحالة للمسوق ${profile.display_name} (${status})`, { referral_id: Number(rows[0].id), profile_id: Number(profile.id), policy_version: attribution.policy_version, reason });
  await emit(db, 'referral.registered', { aggregateType: 'referral', aggregateId: rows[0].id,
    payload: { referral_id: Number(rows[0].id), lead_id: Number(lead.id), profile_id: Number(profile.id), status }, idempotencyKey: `referral.registered:${rows[0].id}` });
  return { outcome: 'registered', referralId: Number(rows[0].id), status };
}

/** Insert a lead (or attach to a recent duplicate) and run the lock. Inside a transaction. */
async function intake(db, input, actorLabel) {
  const st = await leadsSettings(db);
  const email = input.email ? String(input.email).toLowerCase() : null;
  const phone = input.phone || null;
  // Serialize intakes for the same identity (owner 6.126): two simultaneous
  // submits must not both miss the duplicate check and create two leads.
  // Locks are taken in a fixed order (email, then phone) to avoid deadlock.
  if (email) await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['lead-email:' + email]);
  if (phone) await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['lead-phone:' + phone]);
  const split = input.forceNew ? null : await identitySplit(db, email, phone, st.duplicate_window_days);
  const dup = split ? split.byEmail : await findDuplicate(db, email, phone, st.duplicate_window_days);
  if (dup && OPEN.includes(dup.status) && !input.forceNew && !split) {
    if (dup.archived_at) {
      // Returning lead (owner 6.93): unarchive instead of silently absorbing the
      // new request into a hidden record.
      await db.query('UPDATE hub_leads SET archived_at=NULL, archived_by=NULL, archive_reason=NULL WHERE id=$1', [dup.id]);
      await activity(db, dup.id, actorLabel, 'note', 'أُعيد تفعيله بطلب جديد: كان مؤرشفاً وعاد العميل للتواصل، فخرج من الأرشيف.', { reactivated: true, source: input.source });
      dup.archived_at = null; dup.archived_by = null; dup.archive_reason = null;
    }
    await activity(db, dup.id, actorLabel, 'duplicate', `أرسل مرة أخرى عبر ${SRC_AR[input.source] || input.source}`, { source: input.source, page_id: input.pageId || null, data: input.extra || {} });
    if (input.notes) await activity(db, dup.id, actorLabel, 'note', input.notes);
    await db.query(`UPDATE hub_leads SET updated_at=now(), last_touch=COALESCE($2, last_touch),
      email=COALESCE(email, $3), phone=COALESCE(phone, $4), company=COALESCE(company, $5) WHERE id=$1`,
      [dup.id, input.lastTouch || null, email, phone, cleanText(input.company, 160)]);
    let lock = { outcome: 'none' };
    if (input.enteredCode) await db.query('UPDATE hub_leads SET entered_code=COALESCE(entered_code,$2), entered_code_result=COALESCE(entered_code_result,$3) WHERE id=$1', [dup.id, input.enteredCode, input.enteredCodeResult || null]);
    if (!dup.attribution_id && input.attribution) lock = await lockReferral(db, dup, input.attribution, { contactAt: input.contactAt, actorLabel, review: input.referralReview });
    return { lead: dup, duplicate: true, lock };
  }
  const customer = await findCustomer(db, email, phone);
  const { rows } = await db.query(`INSERT INTO hub_leads(ref_code, source, name, email, phone, company, interest, message, customer_id, page_id, campaign_id, link_id,
      visitor_id, visit_id, first_touch, last_touch, duplicate_of, created_by, assigned_to, entered_code, entered_code_result,
      priority, next_step, expected_value, stage_changed_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,now()) RETURNING *`,
  [refCode('NX-L-'), input.source, cleanText(input.name, 160), email, phone, cleanText(input.company, 160), cleanText(input.interest, 160), cleanText(input.message, 4000),
    customer ? customer.id : null, input.pageId || null, input.campaignId || null, input.linkId || null, input.visitorId || null, input.visitId || null,
    input.firstTouch || null, input.lastTouch || null, dup ? dup.id : null, actorLabel, input.assignedTo || null, input.enteredCode || null, input.enteredCodeResult || null,
    PRIORITIES.includes(input.priority) ? input.priority : 'normal', cleanText(input.nextStep, 500), input.expectedValue != null ? input.expectedValue : null]);
  const lead = rows[0];
  await activity(db, lead.id, actorLabel, 'created', `سُجّل عميل محتمل عبر ${SRC_AR[input.source] || input.source}`, { page_id: input.pageId || null, form: input.formKey || null });
  if (dup) await activity(db, lead.id, actorLabel, 'duplicate', `تكرار محتمل للسجل ${dup.ref_code}${OPEN.includes(dup.status) ? '' : ' (مغلق)'}`, { lead_id: Number(dup.id) });
  if (split) await activity(db, lead.id, actorLabel, 'duplicate',
    `تعارض هوية: البريد يطابق ${split.byEmail.ref_code} والجوال يطابق ${split.byPhone.ref_code}؛ أُبقي هذا التواصل منفصلاً حتى يدمجه الموظفون يدوياً.`,
    { identity_conflict: true, email_lead_id: Number(split.byEmail.id), phone_lead_id: Number(split.byPhone.id) });
  if (input.notes) await activity(db, lead.id, actorLabel, 'note', input.notes);
  if (customer) await activity(db, lead.id, actorLabel, 'customer', `مطابق لعميل قائم #${customer.id}`, { customer_id: Number(customer.id) });
  if (input.enteredCode) await activity(db, lead.id, actorLabel, 'referral', `أدخل العميل كود الإحالة ${input.enteredCode}: ${CODE_RESULT_AR[input.enteredCodeResult] || 'لم يُتحقق منه'}`, { code: input.enteredCode, result: input.enteredCodeResult || null });
  const lock = await lockReferral(db, lead, input.attribution, { contactAt: input.contactAt, actorLabel, review: input.referralReview });
  await emit(db, 'lead.created', { aggregateType: 'lead', aggregateId: lead.id,
    payload: { lead_id: Number(lead.id), ref_code: lead.ref_code, source: lead.source, page_id: lead.page_id && Number(lead.page_id), referral: lock.outcome === 'registered' },
    idempotencyKey: `lead.created:${lead.id}` });
  return { lead, duplicate: false, lock };
}

// What happened to a code typed on a form (hub_leads.entered_code_result).
const CODE_RESULT_AR = { referral_review: 'فُتحت إحالة قيد المراجعة للمسوق صاحب الكود', matched_existing: 'يطابق المسوق الذي جاء العميل عن طريق رابطه',
  other_affiliate: 'لمسوق آخر، والإحالة تبقى لصاحب أول زيارة صالحة', invalid: 'كود غير صالح أو غير نشط', not_tracked: 'لم يُحتسب (رفض التتبع أو زيارة آلية)' };
function codeResult(aff) {
  if (!aff) return 'not_tracked';
  switch (aff.outcome) {
    case 'attributed': return 'referral_review';
    case 'repeat': return 'matched_existing';
    case 'kept_existing': return 'other_affiliate';
    case 'invalid': return 'invalid';
    default: return 'not_tracked';
  }
}

// ---------- public form submission (§45) ----------
/**
 * Marketing source of a submission (owner 6.83): UTM values from the page address the form was
 * sent from, gaps filled from the visit, plus the visit's external referring host. Captured
 * server-side and stored on the request itself. Best effort only: any failure returns empty
 * values and never blocks or breaks the public form.
 */
const SOURCE_SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
async function submissionSource(input, visitId) {
  const src = { utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null, utm_term: null, utm_id: null, referrer_host: null, source_section: null, source_cta: null };
  try {
    const q = input.query || {};
    for (const k of T.UTM) src[k] = cleanText(Array.isArray(q[k]) ? q[k][0] : q[k], 200);
    // Section that held the form and last CTA clicked before it (measurement pass,
    // 2026-12-24): short validated slugs only, never free text from the browser.
    const b = input.body || {};
    if (SOURCE_SLUG.test(String(b._section || ''))) src.source_section = String(b._section);
    if (SOURCE_SLUG.test(String(b._cta || ''))) src.source_cta = String(b._cta);
    // The form endpoint passes no referrer of its own (the HTTP Referer is the landing
    // page itself), so fall back to the session referrer the browser journey carries
    // (_ctx.referrer, owner 6.50) when no visit recorded one. Opted-out visitors send
    // no journey and stay empty.
    const ref = input.referrer || (!input.optedOut && b._ctx && typeof b._ctx === 'object' ? b._ctx.referrer : null);
    if (ref) {
      try { const h = new URL(ref).hostname.toLowerCase(); if (h && h !== input.ownHost) src.referrer_host = h.slice(0, 120); } catch (_) { /* not a URL */ }
    }
    if (visitId && (T.UTM.some(k => !src[k]) || !src.referrer_host)) {
      const v = (await query(`SELECT ${T.UTM.join(', ')}, referrer_host FROM visits WHERE id=$1`, [visitId])).rows[0];
      if (v) { for (const k of T.UTM) src[k] = src[k] || v[k] || null; src.referrer_host = src.referrer_host || v.referrer_host || null; }
    }
  } catch (_) { /* source capture must never break the form */ }
  return src;
}
/** Page id from the source path (/landing/<slug>) when the form did not carry one. Best effort. */
async function pageIdFromPath(path) {
  try {
    const m = /^\/landing\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(String(path || ''));
    if (!m) return null;
    const p = (await query('SELECT id FROM landing_pages WHERE slug=$1', [m[1]])).rows[0];
    return p ? Number(p.id) : null;
  } catch (_) { return null; }
}
/**
 * input: { key, body, visitorId, optedOut, ip, ua, pageId, path, query, referrer, ownHost }
 * Returns { ok, message, redirect, visitorId } or throws 422 with field errors.
 */
// The client-supplied _page is a claim, not a fact (owner 6.126): it counts
// only when that page is published AND its published document actually
// carries this form. Otherwise the submission is still accepted as a lead,
// but with no page attribution, campaign or page interest attached.
async function boundPageId(pageId, formKey) {
  if (!pageId) return null;
  const p = (await query('SELECT status, published_snapshot AS doc FROM landing_pages WHERE id=$1', [pageId])).rows[0];
  if (!p || p.status !== 'published') return null;
  const sections = (p.doc && p.doc.sections) || [];
  return sections.some(s => s.type === 'lead_form' && s.props && s.props.form_key === formKey) ? pageId : null;
}
async function submitForm(input) {
  const form = (await query(`SELECT * FROM forms WHERE key=$1 AND status='active'`, [String(input.key || '')])).rows[0];
  if (!form) fail(404, 'form not found', 'not_found');
  const body = input.body || {};
  const st = await leadsSettings();
  const ipH = T.ipHash(input.ip);
  if (ipH) {
    const n = Number((await query(`SELECT count(*) FROM form_submissions WHERE ip_hash=$1 AND created_at > now() - interval '10 minutes'`, [ipH])).rows[0].count);
    if (n >= st.max_submissions_per_10min) fail(429, form.lang === 'en' ? 'Too many submissions. Please try again later.' : 'عدد كبير من المحاولات، حاول بعد قليل.', 'rate_limited');
  }
  const { data, consent, errors } = F.validateSubmission(form, body);
  if (Object.keys(errors).length) fail(422, form.lang === 'en' ? 'Please check the highlighted fields.' : 'راجع الحقول المحددة.', 'invalid_submission', { fields: errors });

  // spam signals: honeypot, too-fast fill, automated client. Spam is stored and answered like success.
  const elapsed = Number(body._t);
  const spamReason = (body._hp && String(body._hp).trim()) ? 'honeypot'
    : (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < st.min_fill_ms) ? 'filled too fast'
      : T.isBot(input.ua) ? 'automated client' : null;
  const claimedPageId = Number.isInteger(input.pageId) ? input.pageId : await pageIdFromPath(input.path);
  const pageId = await boundPageId(claimedPageId, form.key);
  // Client idempotency key (owner 6.126): a retried/double submit returns the
  // first request instead of creating a second request + duplicate contact.
  const idemKey = /^[A-Za-z0-9_-]{8,80}$/.test(String(body._idem || input.idempotencyKey || ''))
    ? String(body._idem || input.idempotencyKey) : null;
  if (idemKey) {
    const prior = (await query('SELECT ref_code FROM form_submissions WHERE form_id=$1 AND idempotency_key=$2', [form.id, idemKey])).rows[0];
    if (prior) {
      const s2 = form.settings || {};
      return { ok: true, duplicate: true, ref: prior.ref_code, visitorId: input.visitorId || null,
        message: s2.success_message || (form.lang === 'en' ? 'Thank you. We will contact you soon.' : 'شكرا لك، سنتواصل معك قريبا.'),
        redirect: s2.thank_you_path || null };
    }
  }
  const settings = form.settings || {};
  const done = { ok: true, message: settings.success_message || (form.lang === 'en' ? 'Thank you. We will contact you soon.' : 'شكرا لك، سنتواصل معك قريبا.'), redirect: settings.thank_you_path || null };
  if (spamReason) {
    const src = await submissionSource(input, null);
    await query(`INSERT INTO form_submissions(form_id, form_version, page_id, data, consent, is_spam, spam_reason, ip_hash, ref_code, status, source_path,
        utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_id, referrer_host, idempotency_key, source_section, source_cta)
      VALUES ($1,$2,$3,$4,$5,true,$6,$7,$8,'spam',$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
      ON CONFLICT (form_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING`,
    [form.id, form.version, pageId, data, consent, spamReason, ipH, refCode('NX-R-'), cleanText(input.path, 300),
      src.utm_source, src.utm_medium, src.utm_campaign, src.utm_content, src.utm_term, src.utm_id, src.referrer_host, idemKey, src.source_section, src.source_cta]);
    return { ...done, visitorId: null };
  }
  // the conversion event also opens/continues the visit and keeps the visitor id
  const fieldCode = typeof data.referral_code === 'string' && data.referral_code.trim() ? data.referral_code.trim().toUpperCase().slice(0, 40) : null;
  // A ?ref= carried on the form address itself, with no prior landing touch,
  // attributes the same way a typed code does (owner 6.126): first valid
  // touch wins, and a referral created from this claim alone opens under
  // review. An existing attribution to the same marketer stays clean.
  const urlRef = !fieldCode && typeof (input.query || {}).ref === 'string' && input.query.ref.trim()
    ? input.query.ref.trim().toUpperCase().slice(0, 40) : null;
  const typedCode = fieldCode || urlRef;
  const tr = await T.record({ visitorId: input.visitorId, optedOut: input.optedOut, query: input.query || {}, path: input.path, referrer: input.referrer, ownHost: input.ownHost,
    pageId, eventType: 'form_submit', eventData: { form: form.key }, ip: input.ip, ua: input.ua, navigation: false, typedCode });
  const typedResult = typedCode ? codeResult(tr.affiliate) : null;
  const extra = {}; for (const [k, v] of Object.entries(data)) if (!F.LEAD_KEYS.includes(k)) extra[k] = v;
  const src = await submissionSource(input, tr.visitId);   // owner 6.83, before the transaction so it can never abort it
  const out = await tx(async (db) => {
    if (idemKey) {
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`form-idem:${form.id}:${idemKey}`]);
      const prior = (await db.query('SELECT ref_code, lead_id FROM form_submissions WHERE form_id=$1 AND idempotency_key=$2', [form.id, idemKey])).rows[0];
      if (prior) return { duplicate: true, request: prior.ref_code, lead: { id: prior.lead_id, ref_code: prior.ref_code } };
    }
    const ctx = VC.build(input.optedOut ? {} : body._ctx, input.ua, input.acceptLanguage);   // owner 6.50
    const sub = (await db.query(`INSERT INTO form_submissions(form_id, form_version, page_id, visitor_id, visit_id, data, consent, ip_hash, ref_code, source_path, context,
        utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_id, referrer_host, idempotency_key, source_section, source_cta)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING id, ref_code`,
    [form.id, form.version, pageId, tr.visitorId, tr.visitId, data, consent, ipH, refCode('NX-R-'), cleanText(input.path, 300), ctx,
      src.utm_source, src.utm_medium, src.utm_campaign, src.utm_content, src.utm_term, src.utm_id, src.referrer_host, idemKey, src.source_section, src.source_cta])).rows[0];
    const tc = await touches(db, tr.visitorId, tr.visitId);
    const page = pageId ? (await db.query('SELECT campaign_id FROM campaign_pages WHERE page_id=$1 ORDER BY campaign_id LIMIT 1', [pageId])).rows[0] : null;
    const attribution = tr.visitorId ? await T.activeAttribution(db, tr.visitorId) : null;
    const r = await intake(db, {
      source: 'form', name: data.name, email: data.email, phone: data.phone, company: data.company, message: data.message,
      interest: data.interest || settings.interest || null, extra, formKey: form.key,
      pageId, campaignId: (page && page.campaign_id) || tc.campaignId, linkId: tc.linkId, visitorId: tr.visitorId, visitId: tr.visitId,
      firstTouch: tc.first, lastTouch: tc.last, attribution, contactAt: new Date(),
      enteredCode: typedCode, enteredCodeResult: typedResult,
      // a referral that exists only because of a typed code is opened under review (owner 6.34, rule §6)
      referralReview: typedResult === 'referral_review'
        ? (urlRef ? 'referral code arrived on the form address with no prior landing touch: confirm with the customer before it counts'
                  : 'referral code typed on the site form: confirm with the customer before it counts') : null,
    }, 'public:form');
    await db.query('UPDATE form_submissions SET lead_id=$2, duplicate=$3 WHERE id=$1', [sub.id, r.lead.id, !!r.duplicate]);
    // the answers stay on the request and on the customer's timeline, also for a known customer (owner 6.49)
    if (Object.keys(extra).length) await activity(db, r.lead.id, 'public:form', 'note', null, { form: form.key, answers: extra, request: sub.ref_code });
    await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, body, data) VALUES ($1,'public:form','received',$2,$3)`,
      [sub.id, r.duplicate ? `known customer: joined lead ${r.lead.ref_code}` : null, { form: form.key, lead_id: Number(r.lead.id), duplicate: !!r.duplicate }]);
    // one notice per request (new or known customer)
    await emit(db, 'request.received', { aggregateType: 'request', aggregateId: sub.id,
      payload: { submission_id: Number(sub.id), lead_id: Number(r.lead.id), form: form.key, duplicate: !!r.duplicate }, idempotencyKey: `request.received:${sub.id}` });
    return { ...r, request: sub.ref_code };
  });
  return { ...done, visitorId: tr.visitorId, ref: out.request || out.lead.ref_code, lead_ref: out.lead.ref_code };
}

// ---------- WhatsApp click → reference code (§46) ----------
async function whatsappClick(input) {
  const contact = await getSetting({ query }, 'hub_contact');
  if (!contact.whatsapp) fail(409, 'WhatsApp number is not configured', 'not_configured');
  const pageId = Number.isInteger(input.pageId) ? input.pageId : null;
  const tr = await T.record({ visitorId: input.visitorId, optedOut: input.optedOut, query: input.query || {}, path: input.path, referrer: input.referrer, ownHost: input.ownHost,
    pageId, eventType: 'whatsapp_click', eventData: { goal: 'whatsapp_inquiry' }, ip: input.ip, ua: input.ua, navigation: false });
  const lang = input.lang === 'en' ? 'en' : 'ar';
  const base = cleanText(input.message, 400) || (lang === 'en' ? 'Hello, I would like to know more.' : 'السلام عليكم، أرغب في الاستفسار.');
  let code = null;
  if (!tr.bot) {
    code = await tx(async (db) => {
      const attribution = tr.visitorId ? await T.activeAttribution(db, tr.visitorId) : null;
      for (let i = 0; i < 5; i++) {
        const c = refCode('NX-WA-');
        const r = await db.query(`INSERT INTO interaction_refs(code, channel, visitor_id, visit_id, page_id, attribution_id, profile_id) VALUES ($1,'whatsapp',$2,$3,$4,$5,$6)
          ON CONFLICT (code) DO NOTHING RETURNING code`, [c, tr.visitorId, tr.visitId, pageId, attribution ? attribution.id : null, attribution ? attribution.profile_id : null]);
        if (r.rows[0]) return c;
      }
      return null;
    });
  }
  const text = code ? `${base}\n\n${lang === 'en' ? 'Reference' : 'رقم المرجع'}: ${code}` : base;
  return { url: `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(text)}`, ref: code, visitorId: tr.visitorId };
}

// ---------- admin: leads ----------
const presentLead = (l) => ({
  id: Number(l.id), ref_code: l.ref_code, source: l.source, status: l.status, name: l.name, email: l.email, phone: l.phone, company: l.company,
  interest: l.interest, message: l.message, customer_id: l.customer_id && Number(l.customer_id), page_id: l.page_id && Number(l.page_id), page_slug: l.page_slug || null,
  campaign_id: l.campaign_id && Number(l.campaign_id), link_id: l.link_id && Number(l.link_id), visitor_id: l.visitor_id, visit_id: l.visit_id && Number(l.visit_id),
  first_touch: l.first_touch, last_touch: l.last_touch, affiliate_profile_id: l.affiliate_profile_id && Number(l.affiliate_profile_id), affiliate_name: l.affiliate_name || null,
  attribution_id: l.attribution_id && Number(l.attribution_id), referral_id: l.referral_id && Number(l.referral_id), referral_status: l.referral_status || null,
  assigned_to: l.assigned_to && Number(l.assigned_to), assigned_email: l.assigned_email || null, duplicate_of: l.duplicate_of && Number(l.duplicate_of),
  created_by: l.created_by, created_at: l.created_at, updated_at: l.updated_at,
  entered_code: l.entered_code || null, entered_code_result: l.entered_code_result || null,
  priority: l.priority || 'normal', next_follow_up_at: l.next_follow_up_at || null,
  next_step: l.next_step || null, lost_reason: l.lost_reason || null,
  expected_value: moneyOrNull(l.expected_value), first_response_at: l.first_response_at || null, stage_changed_at: l.stage_changed_at || null,
  follow_up_overdue: !!(l.next_follow_up_at && OPEN.includes(l.status) && !l.archived_at && new Date(l.next_follow_up_at) <= new Date()),
  is_fresh: OPEN.includes(l.status) && !l.archived_at && (Date.now() - new Date(l.created_at).getTime()) < 48 * 3600e3,
  is_stale: OPEN.includes(l.status) && !l.deleted_at && !l.merged_into_id && !l.archived_at && ((l.next_follow_up_at && new Date(l.next_follow_up_at) <= new Date()) || (Date.now() - new Date(l.updated_at).getTime()) > 7 * 86400e3),
  merged_into_id: l.merged_into_id && Number(l.merged_into_id),
  deleted_at: l.deleted_at || null, deleted_by: l.deleted_by || null, delete_reason: l.delete_reason || null,
  archived_at: l.archived_at || null, archived_by: l.archived_by || null, archive_reason: l.archive_reason || null,
  customer_name: l.customer_name || null, customer_status: l.customer_status || null, customer_deleted: !!l.customer_deleted_at,
  ...(l.answers !== undefined ? { answers: l.answers || {}, form_key: l.form_key || null } : {}),
});
const LEAD_SELECT = `SELECT l.*, p.slug AS page_slug, ap.display_name AS affiliate_name, r.id AS referral_id, r.status AS referral_status, u.email AS assigned_email,
    cu.name AS customer_name, cu.status AS customer_status, cu.deleted_at AS customer_deleted_at
  FROM hub_leads l LEFT JOIN landing_pages p ON p.id=l.page_id LEFT JOIN affiliate_profiles ap ON ap.id=l.affiliate_profile_id
  LEFT JOIN referrals r ON r.lead_id=l.id LEFT JOIN users u ON u.id=l.assigned_to LEFT JOIN customers cu ON cu.id=l.customer_id`;

function leadFilters(f = {}) {
  const args = []; const where = [f.deleted === '1' ? 'l.deleted_at IS NOT NULL'
    : f.archived === '1' ? 'l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.archived_at IS NOT NULL'
    : 'l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.archived_at IS NULL'];
  if (f.priority && PRIORITIES.includes(f.priority)) { args.push(f.priority); where.push(`l.priority=$${args.length}`); }
  if (f.followup === 'due') where.push(`l.status IN ${OPEN_SQL} AND l.next_follow_up_at IS NOT NULL AND l.next_follow_up_at <= now()`);
  else if (f.followup === 'stale') where.push(`l.status IN ${OPEN_SQL} AND ((l.next_follow_up_at IS NOT NULL AND l.next_follow_up_at <= now()) OR l.updated_at < now() - interval '7 days')`);
  if (f.status && STATUSES.includes(f.status)) { args.push(f.status); where.push(`l.status=$${args.length}`); }
  else if (f.status === 'open') where.push(`l.status IN ${OPEN_SQL}`);
  else where.push(`l.status <> 'spam'`);
  if (f.source && SOURCES.includes(f.source)) { args.push(f.source); where.push(`l.source=$${args.length}`); }
  if (f.page && /^\d+$/.test(String(f.page))) { args.push(Number(f.page)); where.push(`l.page_id=$${args.length}`); }
  if (f.assigned === 'me' && f.userId) { args.push(f.userId); where.push(`l.assigned_to=$${args.length}`); }
  else if (f.assigned === 'none') where.push('l.assigned_to IS NULL');
  else if (f.assigned != null && /^\d+$/.test(String(f.assigned))) { args.push(Number(f.assigned)); where.push(`l.assigned_to=$${args.length}`); }
  if (f.affiliate === 'yes') where.push('l.affiliate_profile_id IS NOT NULL');
  if (f.form && /^[a-z0-9-]{1,60}$/.test(String(f.form))) { args.push(String(f.form)); where.push(`EXISTS (SELECT 1 FROM form_submissions fs JOIN forms ff ON ff.id=fs.form_id WHERE fs.lead_id=l.id AND fs.deleted_at IS NULL AND ff.key=$${args.length})`); }
  if (f.code === 'yes') where.push('l.entered_code IS NOT NULL');
  else if (f.code && /^[a-z_]{3,20}$/.test(String(f.code))) { args.push(String(f.code)); where.push(`l.entered_code_result=$${args.length}`); }
  if (f.service && /^[a-z0-9_-]{1,40}$/.test(String(f.service))) { args.push(String(f.service)); where.push(`EXISTS (SELECT 1 FROM form_submissions fs WHERE fs.lead_id=l.id AND fs.deleted_at IS NULL AND fs.data->>'service'=$${args.length})`); }
  if (f.from && !isNaN(Date.parse(f.from))) { args.push(f.from); where.push(`l.created_at >= $${args.length}::timestamptz`); }
  if (f.to && !isNaN(Date.parse(f.to))) { args.push(f.to); where.push(`l.created_at < $${args.length}::timestamptz + interval '1 day'`); }
  if (f.q) { args.push(`%${String(f.q).slice(0, 80)}%`); const i = args.length; where.push(`(l.name ILIKE $${i} OR l.email ILIKE $${i} OR l.phone ILIKE $${i} OR l.company ILIKE $${i} OR l.ref_code ILIKE $${i})`); }
  return { args, where: where.length ? 'WHERE ' + where.join(' AND ') : '' };
}
async function listLeads(actor, f = {}) {
  requirePerm(actor, 'leads.read');
  if (f.deleted === '1') requirePerm(actor, 'settings.manage'); // the trash is owner-only
  const { args, where } = leadFilters({ ...f, userId: actor.userId });
  const limit = Math.min(Math.max(parseInt(f.limit, 10) || 50, 1), 200);
  const offset = Math.max(parseInt(f.offset, 10) || 0, 0);
  const total = Number((await query(`SELECT count(*) FROM hub_leads l ${where}`, args)).rows[0].count);
  // with a form filter (site requests page) each row carries that form's latest answers
  const sel = f.form && /^[a-z0-9-]{1,60}$/.test(String(f.form))
    ? LEAD_SELECT.replace('SELECT l.*,', 'SELECT l.*, la.data AS answers, la.form_key,').replace('FROM hub_leads l', 'FROM hub_leads l LEFT JOIN LATERAL (SELECT fs.data, ff.key AS form_key FROM form_submissions fs JOIN forms ff ON ff.id=fs.form_id WHERE fs.lead_id=l.id AND fs.deleted_at IS NULL ORDER BY fs.created_at DESC LIMIT 1) la ON true')
    : LEAD_SELECT;
  const order = f.sort === 'priority' ? `CASE l.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, l.created_at DESC` : 'l.created_at DESC';
  const { rows } = await query(`${sel} ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`, args);
  const counts = (await query(`SELECT status, count(*)::int AS n FROM hub_leads WHERE deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NULL GROUP BY status`)).rows;
  const archivedCount = Number((await query(`SELECT count(*)::int AS n FROM hub_leads WHERE deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NOT NULL`)).rows[0].n);
  return { items: rows.map(presentLead), total, archived_count: archivedCount,
    counts: { ...Object.fromEntries(counts.map(c => [c.status, c.n])), archived: archivedCount } };
}
async function getLeadRow(db, ref, { allowDeleted = false } = {}) {
  const l = (await db.query(`${LEAD_SELECT} WHERE l.id::text=$1 OR l.ref_code=upper($1)`, [String(ref)])).rows[0];
  if (!l || ((l.deleted_at || l.merged_into_id) && !allowDeleted)) fail(404, 'lead not found', 'not_found');
  return l;
}
const presentReminder = (r) => ({ id: Number(r.id), lead_id: Number(r.lead_id), due_at: r.due_at, body: r.body || null,
  done_at: r.done_at || null, notified_at: r.notified_at || null, created_by: r.created_by || null, created_at: r.created_at });

/** Explainable priority suggestion from source, company, interest, freshness,
 *  staleness, stage and expected value. A suggestion only; nothing is changed. */
function prioritySuggestion(l) {
  const reasons = []; let score = 0;
  const add = (n, why) => { score += n; reasons.push(why); };
  if (l.source === 'referral') add(2, 'جاء عن طريق إحالة، وهذا النوع من العملاء غالبا جاد.');
  else if (l.source === 'whatsapp' || l.source === 'phone') add(1, 'تواصل مباشر من العميل، ويدل على اهتمام فعلي.');
  else if (l.source === 'event') add(1, 'قابلناه في فعالية، والمتابعة السريعة مهمة قبل أن ينسى.');
  if (l.company) add(1, 'لديه منشأة، فالطلب غالبا لعمل قائم وليس استفسارا عاما.');
  if (l.interest) add(1, 'حدد الخدمة أو المنتج الذي يريده.');
  const ageMs = Date.now() - new Date(l.created_at).getTime();
  if (OPEN.includes(l.status) && ageMs < 48 * 3600e3) add(2, 'وصل حديثا، والرد السريع يرفع فرصة التحويل.');
  else if (OPEN.includes(l.status) && ageMs < 7 * 86400e3) add(1, 'وصل خلال الأسبوع الماضي وما زال حديثا.');
  if (l.next_follow_up_at && OPEN.includes(l.status) && new Date(l.next_follow_up_at) <= new Date()) add(2, 'موعد متابعته فات ويحتاج تحركا الآن.');
  else if (OPEN.includes(l.status) && (Date.now() - new Date(l.updated_at).getTime()) > 7 * 86400e3) add(1, 'لا حركة عليه منذ أكثر من 7 أيام ويحتاج متابعة.');
  if (['proposal', 'negotiation'].includes(l.status)) add(2, 'في مرحلة متقدمة من البيع، فهو قريب من القرار.');
  const v = moneyOrNull(l.expected_value);
  if (v != null && v >= 10000) add(2, 'قيمته المتوقعة مرتفعة.');
  else if (v != null && v >= 3000) add(1, 'قيمته المتوقعة جيدة.');
  const suggested = score >= 3 ? 'high' : score >= 1 ? 'normal' : 'low';
  if (!reasons.length) reasons.push('لا توجد مؤشرات قوية حتى الآن، فالأولوية العادية أو المنخفضة تكفي.');
  return { suggested, reasons };
}

async function getLead(actor, ref) {
  requirePerm(actor, 'leads.read');
  const l = await getLeadRow({ query }, ref, { allowDeleted: can(actor, 'settings.manage') });
  const acts = (await query('SELECT * FROM lead_activities WHERE lead_id=$1 ORDER BY at, id', [l.id])).rows;
  const subs = (await query(`SELECT s.id, s.created_at, s.data, s.consent, f.key AS form_key, f.name AS form_name FROM form_submissions s JOIN forms f ON f.id=s.form_id WHERE s.lead_id=$1 AND s.deleted_at IS NULL ORDER BY s.created_at`, [l.id])).rows;
  const refs = (await query('SELECT code, channel, created_at, linked_by, linked_at FROM interaction_refs WHERE lead_id=$1', [l.id])).rows;
  const referral = l.referral_id ? (await query(`SELECT r.*, ap.display_name FROM referrals r JOIN affiliate_profiles ap ON ap.id=r.profile_id WHERE r.id=$1`, [l.referral_id])).rows[0] : null;
  const opps = (await query('SELECT * FROM opportunities WHERE lead_id=$1 ORDER BY id', [l.id])).rows;
  const reminders = (await query('SELECT * FROM lead_reminders WHERE lead_id=$1 ORDER BY done_at NULLS FIRST, due_at, id', [l.id])).rows;
  const dups = (await query(`SELECT id, ref_code, status, created_at FROM hub_leads WHERE duplicate_of=$1 OR id=$2 OR id=$3`, [l.id, l.duplicate_of || 0, l.merged_into_id || 0])).rows;
  // merge candidates: live leads sharing this email or phone
  const candidates = (await query(`SELECT id, ref_code, status, created_at, email, phone FROM hub_leads
    WHERE id<>$1 AND deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NULL AND status<>'spam'
      AND (($2::text IS NOT NULL AND lower(email)=lower($2)) OR ($3::text IS NOT NULL AND phone=$3))
    ORDER BY created_at LIMIT 10`, [l.id, l.email, l.phone])).rows;
  return { ...presentLead(l),
    activities: acts.map(a => ({ id: Number(a.id), at: a.at, actor: a.actor_label, kind: a.kind, body: a.body, data: a.data })),
    submissions: subs.map(s => ({ id: Number(s.id), at: s.created_at, form_key: s.form_key, form_name: s.form_name, data: s.data, consent: s.consent })),
    interaction_refs: refs,
    referral: referral && { id: Number(referral.id), status: referral.status, status_reason: referral.status_reason, profile_id: Number(referral.profile_id), affiliate_name: referral.display_name,
      policy_version: referral.policy_version, locked_at: referral.locked_at, opportunity_id: referral.opportunity_id && Number(referral.opportunity_id) },
    opportunities: opps.map(o => ({ id: Number(o.id), title: o.title, interest: o.interest, status: o.status, value: moneyOrNull(o.value), customer_id: Number(o.customer_id), created_at: o.created_at })),
    reminders: reminders.map(presentReminder),
    priority_suggestion: prioritySuggestion(l),
    related: dups.filter(d => Number(d.id) !== Number(l.id)).map(d => ({ id: Number(d.id), ref_code: d.ref_code, status: d.status, created_at: d.created_at })),
    duplicate_candidates: candidates.map(d => ({ id: Number(d.id), ref_code: d.ref_code, status: d.status, created_at: d.created_at,
      match: l.email && d.email && d.email.toLowerCase() === l.email.toLowerCase() ? 'email' : 'phone' })),
  };
}

// Referral follows the sales outcome up to "in progress"; never to successful (needs payment, M6).
const REFERRAL_ON_LEAD = { qualified: ['interested_lead', 'qualified'], proposal: [['interested_lead', 'qualified'], 'in_progress'],
  negotiation: [['interested_lead', 'qualified'], 'in_progress'], spam: [null, 'rejected'], unqualified: [null, 'rejected'], lost: [null, 'cancelled'],
  new: [['cancelled', 'rejected'], 'interested_lead'], contacted: [['cancelled', 'rejected'], 'interested_lead'] };
async function followReferral(db, leadId, leadStatus, actorLabel) {
  const map = REFERRAL_ON_LEAD[leadStatus];
  if (!map) return;
  const [from, to] = map;
  const r = (await db.query(`SELECT * FROM referrals WHERE lead_id=$1`, [leadId])).rows[0];
  if (!r || ['successful', 'reversed', 'awaiting_payment', 'under_review'].includes(r.status) || r.status === to) return;
  if (from && !(Array.isArray(from) ? from.includes(r.status) : r.status === from)) return;
  // Reopening only undoes a referral the lead outcome itself closed; an
  // admin-reviewed rejection/cancellation stands (owner 6.125).
  if (to === 'interested_lead' && !/^lead marked /.test(r.status_reason || '')) return;
  await db.query(`UPDATE referrals SET status=$2, status_reason=$3, updated_at=now() WHERE id=$1`, [r.id, to, `lead marked ${leadStatus}`]);
  await activity(db, leadId, actorLabel, 'referral', `الإحالة: ${r.status} ← ${to}`, { referral_id: Number(r.id) });
}

async function updateLead(actor, ref, input = {}) {
  requirePerm(actor, 'leads.write');
  return tx(async (db) => {
    const l = await getLeadRow(db, ref);
    await db.query('SELECT id FROM hub_leads WHERE id=$1 FOR UPDATE', [l.id]);
    const changes = {};
    const lostReason = cleanText(input.reason != null ? input.reason : input.lost_reason, 500);
    if (input.status !== undefined && input.status !== l.status) {
      if (!STATUSES.includes(input.status)) fail(400, `status must be one of ${STATUSES.join(', ')}`, 'bad_request');
      if (input.status === 'converted') fail(400, 'use convert to turn a lead into a customer and opportunity', 'bad_request');
      if (l.status === 'converted') fail(409, 'a converted lead cannot change status', 'conflict');
      if (input.status === 'lost' && !lostReason && !l.lost_reason) fail(400, 'lost reason is required: say why this lead was lost', 'bad_request');
      changes.status = input.status;
      changes.stage_changed_at = new Date();
      if (!l.first_response_at && ['contacted', 'qualified', 'proposal', 'negotiation'].includes(input.status)) changes.first_response_at = new Date();
      if (input.status === 'lost') changes.lost_reason = lostReason || l.lost_reason;
      await activity(db, l.id, actor.label, 'status', input.status === 'lost' ? (lostReason || l.lost_reason) : (input.reason ? cleanText(input.reason, 500) : null), { from: l.status, to: input.status });
      await followReferral(db, l.id, input.status, actor.label);
    } else if (input.lost_reason !== undefined || (lostReason && l.status === 'lost')) {
      changes.lost_reason = lostReason;
    }
    if (input.next_step !== undefined) {
      changes.next_step = cleanText(input.next_step, 500);
      await activity(db, l.id, actor.label, 'note', changes.next_step ? `الخطوة القادمة: ${changes.next_step}` : 'أُلغيت الخطوة القادمة.', { next_step: changes.next_step });
    }
    if (input.expected_value !== undefined) {
      changes.expected_value = parseMoney(input.expected_value, 'expected_value');
      await activity(db, l.id, actor.label, 'note', changes.expected_value != null ? `القيمة المتوقعة: ${changes.expected_value} ريال.` : 'أُلغيت القيمة المتوقعة.', { expected_value: changes.expected_value });
    }
    if (input.assigned_to !== undefined) {
      const uid = input.assigned_to === null || input.assigned_to === '' ? null : Number(input.assigned_to);
      if (uid !== null) {
        const u = (await db.query(`SELECT u.id, u.email FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN role_permissions rp ON rp.role_key=ur.role_key
          WHERE u.id=$1 AND u.status='active' AND rp.permission_key='leads.write' LIMIT 1`, [uid])).rows[0];
        if (!u) fail(400, 'assignee must be an active user who can work on leads', 'bad_request');
        await activity(db, l.id, actor.label, 'assign', `أُسند إلى ${u.email}`, { user_id: uid });
      } else await activity(db, l.id, actor.label, 'assign', 'أُلغي الإسناد', {});
      changes.assigned_to = uid;
    }
    if (input.priority !== undefined) {
      if (!PRIORITIES.includes(input.priority)) fail(400, `priority must be one of ${PRIORITIES.join(', ')}`, 'bad_request');
      changes.priority = input.priority;
      await activity(db, l.id, actor.label, 'note', `الأولوية: ${input.priority}`, { priority: input.priority });
    }
    if (input.next_follow_up_at !== undefined) {
      const at = input.next_follow_up_at === null || input.next_follow_up_at === '' ? null : new Date(input.next_follow_up_at);
      if (at && isNaN(at)) fail(400, 'next_follow_up_at must be a valid date', 'bad_request');
      changes.next_follow_up_at = at;
      await activity(db, l.id, actor.label, 'note', at ? 'حُدد موعد المتابعة القادمة.' : 'أُلغي موعد المتابعة.', { next_follow_up_at: at ? at.toISOString() : null });
    }
    for (const k of ['name', 'company', 'interest']) if (input[k] !== undefined) changes[k] = cleanText(input[k], 160);
    if (input.email !== undefined) { const e = input.email ? String(input.email).trim().toLowerCase() : null; if (e && !FORMATS.email(e)) fail(400, 'invalid email', 'bad_request'); changes.email = e; }
    if (input.phone !== undefined) { const p = input.phone ? normPhone(input.phone) : null; if (input.phone && !p) fail(400, 'invalid phone', 'bad_request'); changes.phone = p; }
    if (!Object.keys(changes).length) return getLead(actor, l.id);
    const keys = Object.keys(changes);
    await db.query(`UPDATE hub_leads SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(', ')}, updated_at=now() WHERE id=$1`, [l.id, ...keys.map(k => changes[k])]);
    await audit(db, actor, 'lead.update', { entityType: 'lead', entityId: l.id, before: Object.fromEntries(keys.map(k => [k, l[k]])), after: changes });
    return null;
  }).then(r => r || getLead(actor, ref));
}
async function addNote(actor, ref, body) {
  requirePerm(actor, 'leads.write');
  const text = cleanText(body, 4000);
  if (!text) fail(400, 'note is empty', 'bad_request');
  const l = await getLeadRow({ query }, ref);
  await activity({ query }, l.id, actor.label, 'note', text);
  return getLead(actor, l.id);
}

/** Lead → customer (matched or new) + opportunity; the referral moves to in_progress. */
async function convertLead(actor, ref, input = {}) {
  requirePerm(actor, 'leads.write'); requirePerm(actor, 'customers.write');
  await tx(async (db) => {
    const l = await getLeadRow(db, ref);
    await db.query('SELECT id FROM hub_leads WHERE id=$1 FOR UPDATE', [l.id]);
    if (['spam', 'converted'].includes(l.status)) fail(409, `lead is ${l.status}`, 'conflict');
    let customerId = l.customer_id;
    if (customerId && l.customer_deleted_at) customerId = null; // deleted customer: convert creates or matches a live one
    if (input.customer_id) {
      const c = (await db.query('SELECT id FROM customers WHERE id=$1 AND deleted_at IS NULL', [Number(input.customer_id)])).rows[0];
      if (!c) fail(404, 'customer not found', 'not_found');
      customerId = c.id;
    }
    if (!customerId) {
      const match = await findCustomer(db, l.email, l.phone);
      if (match) customerId = match.id;
      else {
        const name = cleanText(input.customer_name, 160) || l.company || l.name || l.email || l.phone;
        customerId = (await db.query(`INSERT INTO customers(kind, name, company_name, email, phone, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
          [l.company ? 'company' : 'person', name, l.company, l.email, l.phone, actor.label])).rows[0].id;
      }
    }
    const title = cleanText(input.title, 200) || `${l.interest || 'Opportunity'} · ${l.company || l.name || l.ref_code}`;
    const given = parseMoney(input.value !== undefined ? input.value : input.expected_value, 'value');
    const value = given !== undefined && given !== null ? given : moneyOrNull(l.expected_value);
    const opp = (await db.query(`INSERT INTO opportunities(customer_id, lead_id, title, interest, value, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [customerId, l.id, title, l.interest, value, actor.label])).rows[0];
    await db.query(`UPDATE hub_leads SET status='converted', customer_id=$2, expected_value=$3,
        stage_changed_at=now(), first_response_at=COALESCE(first_response_at, now()), updated_at=now() WHERE id=$1`, [l.id, customerId, value]);
    const r = (await db.query('SELECT * FROM referrals WHERE lead_id=$1', [l.id])).rows[0];
    if (r && ['interested_lead', 'qualified', 'under_review'].includes(r.status)) {
      // under_review stays under review (a person must decide); otherwise the deal is in progress
      const next = r.status === 'under_review' ? 'under_review' : 'in_progress';
      await db.query(`UPDATE referrals SET status=$2, customer_id=$3, opportunity_id=$4, updated_at=now() WHERE id=$1`, [r.id, next, customerId, opp.id]);
      await activity(db, l.id, actor.label, 'referral', `الإحالة: ${r.status} ← ${next}`, { referral_id: Number(r.id), opportunity_id: Number(opp.id) });
    }
    await activity(db, l.id, actor.label, 'opportunity', `تحوّل إلى عميل #${customerId} وفرصة تجارية #${opp.id}${value != null ? ` بقيمة ${value} ريال` : ''}`, { customer_id: Number(customerId), opportunity_id: Number(opp.id), value });
    await audit(db, actor, 'lead.convert', { entityType: 'lead', entityId: l.id, after: { customer_id: Number(customerId), opportunity_id: Number(opp.id), value } });
  });
  return getLead(actor, ref);
}

/**
 * Merge a duplicate lead into the record that stays (owner 6.90). Requests and
 * WhatsApp references move to the kept lead; activities are append-only, so both
 * timelines get a merge note instead of rewritten rows. The merged lead is marked
 * (merged_into_id) and leaves every list, but its history stays readable by the owner.
 * Blocked when attribution or money would be ambiguous: two referrals, two different
 * customers, or a converted source (its opportunity belongs to that record).
 */
async function mergeLead(actor, ref, input = {}) {
  requirePerm(actor, 'leads.write');
  if (!input.into) fail(400, 'into (the lead that stays) is required', 'bad_request');
  const targetId = await tx(async (db) => {
    const src = await getLeadRow(db, ref);
    const dst = await getLeadRow(db, input.into);
    if (Number(src.id) === Number(dst.id)) fail(400, 'a lead cannot merge into itself', 'bad_request');
    await db.query('SELECT id FROM hub_leads WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE', [[src.id, dst.id]]);
    if (src.status === 'converted') fail(409, 'a converted lead cannot be merged away; merge the other record into it', 'conflict');
    if (dst.archived_at) fail(409, 'the lead that stays is archived; unarchive it before merging into it', 'conflict');
    if (src.customer_id && dst.customer_id && Number(src.customer_id) !== Number(dst.customer_id)) fail(409, 'both leads belong to different customers', 'conflict');
    const refs = (await db.query('SELECT id, lead_id FROM referrals WHERE lead_id = ANY($1::bigint[])', [[src.id, dst.id]])).rows;
    if (refs.length > 1) fail(409, 'both leads have a referral; resolve the attribution first', 'conflict');
    const moved = (await db.query('UPDATE form_submissions SET lead_id=$2, updated_at=now() WHERE lead_id=$1 RETURNING id', [src.id, dst.id])).rows.length;
    await db.query('UPDATE interaction_refs SET lead_id=$2 WHERE lead_id=$1', [src.id, dst.id]);
    // Correspondence and reminders follow the person (owner 6.126): a merge
    // must not strand the customer's emails or the team's follow-ups on the
    // merged-away record.
    const movedMail = (await db.query('UPDATE lead_messages SET lead_id=$2 WHERE lead_id=$1 RETURNING id', [src.id, dst.id])).rows.length;
    const movedOut = (await db.query('UPDATE outbound_emails SET lead_id=$2 WHERE lead_id=$1 RETURNING id', [src.id, dst.id])).rows.length;
    const movedRem = (await db.query('UPDATE lead_reminders SET lead_id=$2 WHERE lead_id=$1 AND done_at IS NULL RETURNING id', [src.id, dst.id])).rows.length;
    await db.query('UPDATE email_events SET lead_id=$2 WHERE lead_id=$1', [src.id, dst.id]);
    await db.query('UPDATE opportunities SET lead_id=$2, updated_at=now() WHERE lead_id=$1', [src.id, dst.id]);
    if (refs.length && Number(refs[0].lead_id) === Number(src.id)) await db.query('UPDATE referrals SET lead_id=$2, updated_at=now() WHERE id=$1', [refs[0].id, dst.id]);
    const rank = { high: 0, normal: 1, low: 2 };
    const followUp = [src.next_follow_up_at, dst.next_follow_up_at].filter(Boolean).sort((a, b) => new Date(a) - new Date(b))[0] || null;
    await db.query(`UPDATE hub_leads SET name=COALESCE(name,$2), email=COALESCE(email,$3), phone=COALESCE(phone,$4),
        company=COALESCE(company,$5), interest=COALESCE(interest,$6), customer_id=COALESCE(customer_id,$7),
        affiliate_profile_id=COALESCE(affiliate_profile_id,$8), attribution_id=COALESCE(attribution_id,$9),
        priority=$10, next_follow_up_at=$11, updated_at=now() WHERE id=$1`,
      [dst.id, src.name, src.email, src.phone, src.company, src.interest, src.customer_id, src.affiliate_profile_id, src.attribution_id,
        rank[src.priority || 'normal'] < rank[dst.priority || 'normal'] ? src.priority : (dst.priority || 'normal'), followUp]);
    await db.query('UPDATE hub_leads SET merged_into_id=$2, duplicate_of=$2, updated_at=now() WHERE id=$1', [src.id, dst.id]);
    await activity(db, dst.id, actor.label, 'duplicate', `دُمج السجل المكرر ${src.ref_code} في هذا السجل، ونُقلت ${moved} من طلباته إليه.`, { merged_from: Number(src.id), requests_moved: moved, messages_moved: movedMail + movedOut, reminders_moved: movedRem });
    await activity(db, src.id, actor.label, 'duplicate', `دُمج هذا السجل في ${dst.ref_code}.`, { merged_into: Number(dst.id), requests_moved: moved });
    await audit(db, actor, 'lead.merge', { entityType: 'lead', entityId: src.id, before: { ref_code: src.ref_code }, after: { merged_into: Number(dst.id), requests_moved: moved } });
    return dst.id;
  });
  return getLead(actor, targetId);
}

/**
 * Soft delete (owner 6.90): settings.manage only, reason required, audited.
 * The lead leaves the lists; its requests stay in the requests inbox, and a
 * linked customer is not deleted.
 */
/**
 * Cancel every open follow-up alarm for a lead leaving operational life
 * (owner 6.136): personal reminders are closed, the follow-up date is
 * cleared so unarchiving/restoring cannot resurrect an overdue alarm, and
 * unread in-app notices for the lead and its requests are marked read.
 * Automatic stale notices are additionally suppressed at delivery time in
 * the notifications module, covering events queued before the delete/archive.
 */
async function cancelLeadReminders(db, leadId) {
  const closed = (await db.query(`UPDATE lead_reminders SET done_at=now()
    WHERE lead_id=$1 AND done_at IS NULL RETURNING id`, [leadId])).rows.length;
  await db.query('UPDATE hub_leads SET next_follow_up_at=NULL WHERE id=$1', [leadId]);
  await db.query(`UPDATE notifications SET read_at=now() WHERE read_at IS NULL AND (
    link=$1 OR link IN (SELECT '/admin/#/requests/' || id FROM form_submissions WHERE lead_id=$2))`,
  [`/admin/#/leads/${leadId}`, leadId]);
  return closed;
}
// Money attached to a lead (owner 6.126): invoices/payments through its
// customer/opportunity, and commissions through its referral.
async function leadMoney(db, leadId) {
  const r = (await db.query(`SELECT
    (SELECT count(*)::int FROM invoices i WHERE i.lead_id=$1 OR i.opportunity_id IN (SELECT id FROM opportunities WHERE lead_id=$1)) AS invoices,
    (SELECT COALESCE(sum(i.total - COALESCE((SELECT sum(p.amount) FROM payment_records p WHERE p.invoice_id=i.id AND p.status IN ('confirmed','partially_refunded')),0)
        + COALESCE((SELECT sum(x.amount) FROM refund_records x JOIN payment_records p ON p.id=x.payment_id WHERE p.invoice_id=i.id),0)),0)
       FROM invoices i WHERE i.status <> 'void' AND (i.lead_id=$1 OR i.opportunity_id IN (SELECT id FROM opportunities WHERE lead_id=$1))) AS outstanding,
    (SELECT count(*)::int FROM commission_records c JOIN referrals r ON r.id=c.referral_id
       WHERE r.lead_id=$1 AND c.status IN ('pending','under_review','approved','payable')) AS open_commissions,
    (SELECT count(*)::int FROM commission_records c JOIN referrals r ON r.id=c.referral_id
       WHERE r.lead_id=$1 AND c.status='paid') AS paid_commissions`, [leadId])).rows[0];
  return { invoices: r.invoices, outstanding: Number(r.outstanding) || 0,
    openCommissions: r.open_commissions, paidCommissions: r.paid_commissions };
}
async function deleteLead(actor, ref, x = {}) {
  requirePerm(actor, 'settings.manage');
  const reason = cleanText(x.reason, 500);
  if (!reason) fail(400, 'delete reason is required', 'bad_request');
  await tx(async (db) => {
    const l = await getLeadRow(db, ref, { allowDeleted: true });
    if (l.deleted_at) fail(409, 'lead is already deleted', 'conflict');
    // A record carrying money is never deleted, even softly (owner 6.126):
    // archive it instead so invoices/commissions stay findable.
    const money = await leadMoney(db, l.id);
    if (money.invoices || money.openCommissions || money.paidCommissions)
      fail(409, `this lead carries money (${money.invoices} invoice(s), ${money.openCommissions} open and ${money.paidCommissions} paid commission(s)); archive it instead of deleting`, 'money_attached');
    await db.query('UPDATE hub_leads SET deleted_at=now(), deleted_by=$2, delete_reason=$3, updated_at=now() WHERE id=$1', [l.id, actor.label, reason]);
    const remindersCancelled = await cancelLeadReminders(db, l.id);
    await activity(db, l.id, actor.label, 'note', `حُذف السجل (حذف ناعم): ${reason}`, { deleted: true });
    await audit(db, actor, 'lead.delete', { entityType: 'lead', entityId: l.id, before: { ref_code: l.ref_code, status: l.status }, after: { deleted: true, reason, reminders_cancelled: remindersCancelled } });
  });
  return { ok: true };
}
async function restoreLead(actor, ref) {
  requirePerm(actor, 'settings.manage');
  await tx(async (db) => {
    const l = await getLeadRow(db, ref, { allowDeleted: true });
    if (!l.deleted_at) fail(409, 'lead is not deleted', 'conflict');
    if (l.purged_at) fail(409, 'this record was purged after 90 days in the trash and can no longer be restored', 'purged');
    // Restoring must not resurrect a duplicate beside the live record that
    // replaced it while it was deleted (owner 6.126).
    const clash = (await db.query(`SELECT ref_code FROM hub_leads WHERE id<>$1 AND deleted_at IS NULL
        AND merged_into_id IS NULL AND status <> 'spam' AND duplicate_of IS NULL
        AND (($2::text IS NOT NULL AND lower(email)=lower($2)) OR ($3::text IS NOT NULL AND phone=$3))
      ORDER BY id LIMIT 1`, [l.id, l.email, l.phone])).rows[0];
    if (clash) fail(409, `a live lead ${clash.ref_code} already carries this email/phone; merge or keep this record deleted`, 'duplicate');
    await db.query('UPDATE hub_leads SET deleted_at=NULL, deleted_by=NULL, delete_reason=NULL, updated_at=now() WHERE id=$1', [l.id]);
    await activity(db, l.id, actor.label, 'note', 'استُعيد السجل من المحذوفات.', { restored: true });
    await audit(db, actor, 'lead.restore', { entityType: 'lead', entityId: l.id, after: { deleted: false } });
  });
  return getLead(actor, ref);
}

/**
 * Archive (owner 6.93): the reversible default for dead, paused or
 * handled-duplicate leads. leads.write, reason required for audit clarity,
 * audited, and the timeline records it. Archived leads leave the operational
 * lists, board, metrics and reminders; a new contact reactivates them (intake).
 * Converted leads may be archived (a closed record parked away); deleted or
 * merged records may not. Deletion stays settings.manage for erroneous records.
 */
async function archiveLead(actor, ref, x = {}) {
  requirePerm(actor, 'leads.write');
  const reason = cleanText(x.reason, 500);
  if (!reason) fail(400, 'archive reason is required', 'bad_request');
  await tx(async (db) => {
    const l = await getLeadRow(db, ref, { allowDeleted: true });
    await db.query('SELECT id FROM hub_leads WHERE id=$1 FOR UPDATE', [l.id]);
    if (l.deleted_at) fail(409, 'a deleted lead cannot be archived; restore it first', 'conflict');
    if (l.merged_into_id) fail(409, 'a merged lead cannot be archived', 'conflict');
    if (l.archived_at) fail(409, 'lead is already archived', 'conflict');
    // Archiving hides a record from operational lists: not while money is
    // still owed on it or a commission is still open (owner 6.126). Settled
    // records archive freely.
    const money = await leadMoney(db, l.id);
    if (money.outstanding > 0 || money.openCommissions)
      fail(409, `this lead still has ${money.outstanding.toFixed(2)} outstanding and ${money.openCommissions} open commission(s); settle them before archiving`, 'money_attached');
    await db.query('UPDATE hub_leads SET archived_at=now(), archived_by=$2, archive_reason=$3, updated_at=now() WHERE id=$1', [l.id, actor.label, reason]);
    const remindersCancelled = await cancelLeadReminders(db, l.id);
    await activity(db, l.id, actor.label, 'note', `أُرشف السجل: ${reason}`, { archived: true });
    await audit(db, actor, 'lead.archive', { entityType: 'lead', entityId: l.id, before: { ref_code: l.ref_code, status: l.status }, after: { archived: true, reason, reminders_cancelled: remindersCancelled } });
  });
  return getLead(actor, ref);
}
async function unarchiveLead(actor, ref) {
  requirePerm(actor, 'leads.write');
  await tx(async (db) => {
    const l = await getLeadRow(db, ref, { allowDeleted: true });
    await db.query('SELECT id FROM hub_leads WHERE id=$1 FOR UPDATE', [l.id]);
    if (l.deleted_at || l.merged_into_id) fail(409, 'a deleted or merged lead cannot be unarchived', 'conflict');
    if (!l.archived_at) fail(409, 'lead is not archived', 'conflict');
    await db.query('UPDATE hub_leads SET archived_at=NULL, archived_by=NULL, archive_reason=NULL, updated_at=now() WHERE id=$1', [l.id]);
    await activity(db, l.id, actor.label, 'note', 'أُخرج السجل من الأرشيف وعاد إلى قوائم المتابعة.', { archived: false });
    await audit(db, actor, 'lead.unarchive', { entityType: 'lead', entityId: l.id, after: { archived: false } });
  });
  return getLead(actor, ref);
}

// Stale-lead reminder (owner 6.90, settings 6.136), mirroring request.stale:
// an open lead whose follow-up date has passed, or idle longer than the
// configured lead_idle_days (default 7), raises lead.stale on business days
// (Sunday to Thursday, fixed UTC+3), at most once per Riyadh day, spaced by
// repeat_days and capped per stale episode by max_reminders (0 = no cap).
// Deleted, archived and merged leads never raise it.
const RIYADH_OFFSET_MS = 3 * 3600e3;
async function remindStaleLeads(now = new Date()) {
  const wall = new Date(now.getTime() + RIYADH_OFFSET_MS);
  if (wall.getUTCDay() > 4) return 0;
  const st = await RS.getReminderSettings();
  if (!st.enabled) return 0;
  const day = wall.toISOString().slice(0, 10);
  const candidates = (await query(`SELECT id FROM hub_leads
    WHERE deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NULL AND status IN ('new','contacted','qualified','proposal','negotiation')
      AND ((next_follow_up_at IS NOT NULL AND next_follow_up_at <= $1) OR updated_at < $1::timestamptz - make_interval(days => $2))
    ORDER BY updated_at LIMIT 200`, [now, st.lead_idle_days])).rows;
  let sent = 0;
  for (const c of candidates) {
    const raised = await tx(async (db) => {
      const l = (await db.query('SELECT id, status, next_follow_up_at, updated_at, deleted_at, merged_into_id, archived_at FROM hub_leads WHERE id=$1 FOR UPDATE', [c.id])).rows[0];
      const byDate = l && l.next_follow_up_at && new Date(l.next_follow_up_at) <= now;
      const byAge = l && (now.getTime() - new Date(l.updated_at).getTime()) > st.lead_idle_days * 86400e3;
      if (!l || l.deleted_at || l.merged_into_id || l.archived_at || !OPEN.includes(l.status) || (!byDate && !byAge)) return false;
      const anchor = byDate ? new Date(l.next_follow_up_at).toISOString() : new Date(l.updated_at).toISOString();
      if (!await RS.canRemind(db, 'lead.stale', l.id, anchor, now, st)) return false;
      const evId = await emit(db, 'lead.stale', { aggregateType: 'lead', aggregateId: l.id,
        payload: { lead_id: Number(l.id), kind: byDate ? 'follow_up' : 'idle', anchor, idle_days: st.lead_idle_days },
        idempotencyKey: `lead.stale:${l.id}:${day}` });
      if (!evId) return false;
      await activity(db, l.id, 'system', 'note', byDate ? 'تذكير بالمتابعة: حان موعد المتابعة المحدد لهذا العميل المحتمل.' : `تذكير بالمتابعة: لا حركة على هذا العميل المحتمل منذ أكثر من ${st.lead_idle_days} أيام.`, { reminder: true });
      return true;
    });
    if (raised) sent++;
  }
  return sent;
}

/** Manual lead (WhatsApp conversation, phone call, email) — optionally linked by reference code. */
async function createLead(actor, input = {}) {
  requirePerm(actor, 'leads.write');
  const source = input.source || 'manual';
  if (!SOURCES.includes(source) || source === 'form') fail(400, 'source must be whatsapp, phone, email, manual, referral or event', 'bad_request');
  if (input.priority !== undefined && !PRIORITIES.includes(input.priority)) fail(400, `priority must be one of ${PRIORITIES.join(', ')}`, 'bad_request');
  const expectedValue = parseMoney(input.expected_value, 'expected_value');
  const email = input.email ? String(input.email).trim().toLowerCase() : null;
  if (email && !FORMATS.email(email)) fail(400, 'invalid email', 'bad_request');
  const phone = input.phone ? normPhone(input.phone) : null;
  if (input.phone && !phone) fail(400, 'invalid phone', 'bad_request');
  if (!email && !phone) fail(400, 'email or phone is required', 'bad_request');
  const st = await leadsSettings();
  const out = await tx(async (db) => {
    let ref = null;
    if (input.ref_code) {
      ref = (await db.query(`SELECT * FROM interaction_refs WHERE code=upper($1) FOR UPDATE`, [String(input.ref_code).trim()])).rows[0];
      if (!ref) fail(404, 'reference code not found', 'not_found');
      if (ref.lead_id) fail(409, 'this reference code is already linked to a lead', 'conflict');
      if (Date.now() - new Date(ref.created_at).getTime() > st.whatsapp_ref_days * 864e5) fail(409, `reference code is older than ${st.whatsapp_ref_days} days`, 'conflict');
    }
    const attribution = ref && ref.attribution_id ? (await db.query('SELECT * FROM affiliate_attributions WHERE id=$1', [ref.attribution_id])).rows[0] : null;
    const tc = ref ? await touches(db, ref.visitor_id, ref.visit_id) : {};
    const r = await intake(db, {
      source, name: input.name, email, phone, company: input.company, interest: input.interest, message: input.message,
      pageId: ref ? ref.page_id : null, campaignId: tc.campaignId, linkId: tc.linkId, visitorId: ref ? ref.visitor_id : null, visitId: ref ? ref.visit_id : null,
      firstTouch: tc.first, lastTouch: tc.last, attribution, contactAt: ref ? ref.created_at : new Date(),
      assignedTo: can(actor, 'leads.write') && actor.userId ? actor.userId : null,
      forceNew: !!(input.force_new || input.forceNew), notes: cleanText(input.notes, 4000),
      nextStep: input.next_step, expectedValue: expectedValue === undefined ? null : expectedValue, priority: input.priority,
    }, actor.label);
    if (ref) {
      await db.query(`UPDATE interaction_refs SET lead_id=$2, linked_by=$3, linked_at=now() WHERE id=$1`, [ref.id, r.lead.id, actor.label]);
      await activity(db, r.lead.id, actor.label, 'whatsapp', `رُبطت محادثة واتساب بالمرجع ${ref.code}`, { code: ref.code, clicked_at: ref.created_at });
    }
    await audit(db, actor, 'lead.create', { entityType: 'lead', entityId: r.lead.id, after: { source, ref_code: ref ? ref.code : null, duplicate: r.duplicate, referral: r.lock.outcome } });
    return r;
  });
  return { ...(await getLead(actor, out.lead.id)), duplicate: out.duplicate, lock: out.lock.outcome };
}

// ---------- pipeline: duplicate check, contact events, reminders, board, metrics, drafts ----------
/** Live leads sharing this email or phone, for the create form warning. */
async function checkDuplicate(actor, input = {}) {
  requirePerm(actor, 'leads.read');
  const email = input.email ? String(input.email).trim().toLowerCase() : null;
  if (email && !FORMATS.email(email)) fail(400, 'invalid email', 'bad_request');
  const phone = input.phone ? normPhone(input.phone) : null;
  if (input.phone && !phone) fail(400, 'invalid phone', 'bad_request');
  if (!email && !phone) fail(400, 'email or phone is required', 'bad_request');
  const { rows } = await query(`SELECT id, ref_code, name, status, email, phone, created_at FROM hub_leads
    WHERE deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NULL AND status <> 'spam'
      AND (($1::text IS NOT NULL AND lower(email)=lower($1)) OR ($2::text IS NOT NULL AND phone=$2))
    ORDER BY created_at DESC LIMIT 10`, [email, phone]);
  return { matches: rows.map(r => {
    const byEmail = !!(email && r.email && r.email.toLowerCase() === email);
    const byPhone = !!(phone && r.phone === phone);
    return { id: Number(r.id), ref_code: r.ref_code, name: r.name, status: r.status,
      match: byEmail && byPhone ? 'both' : byEmail ? 'email' : 'phone', created_at: r.created_at };
  }) };
}

const EVENT_CHANNELS = ['call', 'meeting', 'whatsapp', 'email'];
/** Log a contact that already happened (call, meeting, WhatsApp, email). */
async function logEvent(actor, ref, input = {}) {
  requirePerm(actor, 'leads.write');
  if (!EVENT_CHANNELS.includes(input.channel)) fail(400, `channel must be one of ${EVENT_CHANNELS.join(', ')}`, 'bad_request');
  const outcome = cleanText(input.outcome, 160);
  const body = cleanText(input.body, 4000);
  if (!outcome && !body) fail(400, 'outcome or body is required', 'bad_request');
  const CH_AR = { call: 'مكالمة', meeting: 'اجتماع', whatsapp: 'واتساب', email: 'بريد' };
  const leadId = await tx(async (db) => {
    const l = await getLeadRow(db, ref);
    await activity(db, l.id, actor.label, 'event', body || `${CH_AR[input.channel]}: ${outcome}`, { channel: input.channel, outcome });
    await markContacted(db, l.id, actor.label, `تواصل موثق (${CH_AR[input.channel]}): خرج من «جديد» إلى «تم التواصل».`);
    await audit(db, actor, 'lead.event', { entityType: 'lead', entityId: l.id, after: { channel: input.channel, outcome } });
    return l.id;
  });
  return getLead(actor, leadId);
}

async function createReminder(actor, ref, input = {}) {
  requirePerm(actor, 'leads.write');
  const due = input.due_at ? new Date(input.due_at) : null;
  if (!due || isNaN(due)) fail(400, 'due_at must be a valid date', 'bad_request');
  const body = cleanText(input.body, 1000);
  return tx(async (db) => {
    const l = await getLeadRow(db, ref);
    const r = (await db.query('INSERT INTO lead_reminders(lead_id, due_at, body, created_by) VALUES ($1,$2,$3,$4) RETURNING *',
      [l.id, due, body, actor.label])).rows[0];
    await activity(db, l.id, actor.label, 'note', `أُضيف تذكير${body ? `: ${body}` : ''}`, { reminder_id: Number(r.id), due_at: due.toISOString() });
    await audit(db, actor, 'lead.reminder.create', { entityType: 'lead', entityId: l.id, after: { reminder_id: Number(r.id), due_at: due.toISOString(), body } });
    return presentReminder(r);
  });
}

async function updateReminder(actor, ref, rid, input = {}) {
  requirePerm(actor, 'leads.write');
  if (!/^\d+$/.test(String(rid))) fail(404, 'reminder not found', 'not_found');
  return tx(async (db) => {
    const l = await getLeadRow(db, ref);
    const r = (await db.query('SELECT * FROM lead_reminders WHERE id=$1 AND lead_id=$2 FOR UPDATE', [Number(rid), l.id])).rows[0];
    if (!r) fail(404, 'reminder not found', 'not_found');
    let note = null;
    if (input.done === true) {
      await db.query('UPDATE lead_reminders SET done_at=now() WHERE id=$1', [r.id]);
      note = 'أُنجز التذكير.';
    } else if (input.done === false) {
      await db.query('UPDATE lead_reminders SET done_at=NULL, notified_at=NULL WHERE id=$1', [r.id]);
      note = 'أُعيد فتح التذكير.';
    } else if (input.snooze_days !== undefined) {
      const days = Number(input.snooze_days);
      if (!Number.isInteger(days) || days < 1 || days > 365) fail(400, 'snooze_days must be an integer between 1 and 365', 'bad_request');
      await db.query(`UPDATE lead_reminders SET due_at=now() + make_interval(days => $2), done_at=NULL, notified_at=NULL WHERE id=$1`, [r.id, days]);
      note = `أُجّل التذكير ${days} يوم.`;
    } else if (input.due_at !== undefined) {
      const due = input.due_at ? new Date(input.due_at) : null;
      if (!due || isNaN(due)) fail(400, 'due_at must be a valid date', 'bad_request');
      await db.query('UPDATE lead_reminders SET due_at=$2, done_at=NULL, notified_at=NULL WHERE id=$1', [r.id, due]);
      note = 'غُيّر موعد التذكير.';
    } else fail(400, 'done, snooze_days or due_at is required', 'bad_request');
    const out = (await db.query('SELECT * FROM lead_reminders WHERE id=$1', [r.id])).rows[0];
    await activity(db, l.id, actor.label, 'note', note, { reminder_id: Number(r.id), due_at: new Date(out.due_at).toISOString(), done: !!out.done_at });
    await audit(db, actor, 'lead.reminder.update', { entityType: 'lead', entityId: l.id, after: { reminder_id: Number(r.id), done: !!out.done_at, due_at: new Date(out.due_at).toISOString() } });
    return presentReminder(out);
  });
}

/** Raise one lead.reminder notice per due reminder. Deleted, merged and archived leads are skipped. */
async function remindDueReminders(now = new Date()) {
  const candidates = (await query(`SELECT r.id FROM lead_reminders r JOIN hub_leads l ON l.id=r.lead_id
    WHERE r.done_at IS NULL AND r.notified_at IS NULL AND r.due_at <= $1
      AND l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.archived_at IS NULL
    ORDER BY r.due_at LIMIT 200`, [now])).rows;
  let sent = 0;
  for (const c of candidates) {
    const raised = await tx(async (db) => {
      const r = (await db.query(`SELECT r.*, l.deleted_at, l.merged_into_id, l.archived_at FROM lead_reminders r JOIN hub_leads l ON l.id=r.lead_id
        WHERE r.id=$1 FOR UPDATE OF r`, [c.id])).rows[0];
      if (!r || r.done_at || r.notified_at || new Date(r.due_at) > now || r.deleted_at || r.merged_into_id || r.archived_at) return false;
      const evId = await emit(db, 'lead.reminder', { aggregateType: 'lead', aggregateId: r.lead_id,
        payload: { lead_id: Number(r.lead_id), reminder_id: Number(r.id), due_at: new Date(r.due_at).toISOString(), body: r.body || null },
        idempotencyKey: `lead.reminder:${r.id}:${new Date(r.due_at).toISOString()}` });
      await db.query('UPDATE lead_reminders SET notified_at=$2 WHERE id=$1', [r.id, now]);
      if (!evId) return false;
      await activity(db, r.lead_id, 'system', 'note', `حان موعد التذكير${r.body ? `: ${r.body}` : ''}`, { reminder_id: Number(r.id), reminder: true });
      return true;
    });
    if (raised) sent++;
  }
  return sent;
}

const BOARD_STAGES = ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'converted', 'lost'];
/** Kanban board: one column per stage, honoring the list filters except status. */
async function board(actor, f = {}) {
  requirePerm(actor, 'leads.read');
  const { status, limit, offset, sort, archived, deleted, ...rest } = f;
  const { args, where } = leadFilters({ ...rest, userId: actor.userId });
  const stages = [];
  for (const stage of BOARD_STAGES) {
    const a = [...args, stage];
    const w = `${where} AND l.status=$${a.length}`;
    const agg = (await query(`SELECT count(*)::int AS n, COALESCE(sum(l.expected_value), 0) AS value FROM hub_leads l ${w}`, a)).rows[0];
    const { rows } = await query(`${LEAD_SELECT} ${w}
      ORDER BY CASE l.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, l.updated_at DESC LIMIT 100`, a);
    stages.push({ stage, count: agg.n, value: Number(agg.value), items: rows.map(presentLead) });
  }
  const archivedCount = Number((await query(`SELECT count(*)::int AS n FROM hub_leads WHERE deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NOT NULL`)).rows[0].n);
  return { stages, archived_count: archivedCount };
}

/** Funnel, first response, won by source, stale count and open pipeline value.
 *  Funnel, first response and won cover leads created in the period; stale and
 *  open pipeline value are the current state. */
async function metrics(actor, f = {}) {
  requirePerm(actor, 'leads.read');
  const days = Math.min(Math.max(parseInt(f.days, 10) || 30, 1), 365);
  const cohort = (await query(`SELECT id, status, source, created_at, first_response_at, expected_value FROM hub_leads
    WHERE deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NULL AND status <> 'spam'
      AND created_at > now() - make_interval(days => $1)`, [days])).rows;
  const ids = cohort.map(l => l.id);
  const reachedIdx = new Map();
  for (const l of cohort) {
    let idx = PIPELINE.indexOf(l.status);
    reachedIdx.set(String(l.id), idx >= 0 ? idx : 0);
  }
  if (ids.length) {
    const trans = (await query(`SELECT lead_id, data->>'to' AS to_status FROM lead_activities
      WHERE kind='status' AND lead_id = ANY($1::bigint[])`, [ids])).rows;
    for (const t of trans) {
      const idx = PIPELINE.indexOf(t.to_status);
      const k = String(t.lead_id);
      if (idx > (reachedIdx.get(k) ?? 0)) reachedIdx.set(k, idx);
    }
  }
  const funnel = PIPELINE.map((stage, i) => {
    const reached = cohort.filter(l => (reachedIdx.get(String(l.id)) ?? 0) >= i).length;
    return { stage, reached, conversion_from_previous: null };
  });
  const conversions = [];
  for (let i = 1; i < funnel.length; i++) {
    const prev = funnel[i - 1].reached;
    const rate = prev ? Math.round((funnel[i].reached / prev) * 1000) / 10 : null;
    funnel[i].conversion_from_previous = rate;
    conversions.push({ from: funnel[i - 1].stage, to: funnel[i].stage, rate });
  }
  const hours = cohort.filter(l => l.first_response_at)
    .map(l => (new Date(l.first_response_at) - new Date(l.created_at)) / 3600e3)
    .filter(h => Number.isFinite(h) && h >= 0).sort((a, b) => a - b);
  const round2 = (n) => Math.round(n * 100) / 100;
  const firstResponse = hours.length ? {
    count: hours.length,
    avg_hours: round2(hours.reduce((a, b) => a + b, 0) / hours.length),
    median_hours: round2(hours.length % 2 ? hours[(hours.length - 1) / 2] : (hours[hours.length / 2 - 1] + hours[hours.length / 2]) / 2),
  } : { count: 0, avg_hours: null, median_hours: null };
  const won = new Map();
  for (const l of cohort) {
    if (l.status !== 'converted') continue;
    const w = won.get(l.source) || { source: l.source, count: 0, value: 0 };
    w.count++; w.value += moneyOrNull(l.expected_value) || 0;
    won.set(l.source, w);
  }
  const stale = (await query(`SELECT count(*)::int AS n FROM hub_leads
    WHERE deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NULL AND status IN ${OPEN_SQL}
      AND ((next_follow_up_at IS NOT NULL AND next_follow_up_at <= now()) OR updated_at < now() - interval '7 days')`)).rows[0].n;
  const open = (await query(`SELECT count(*)::int AS n, COALESCE(sum(expected_value), 0) AS value FROM hub_leads
    WHERE deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NULL AND status IN ${OPEN_SQL}`)).rows[0];
  return { days, funnel, conversions, first_response: firstResponse,
    won_by_source: [...won.values()].sort((a, b) => b.count - a.count),
    stale_count: stale, open_count: open.n, open_pipeline_value: Number(open.value) };
}

/** Three Arabic follow-up drafts to review and send by hand. Nothing is sent. */
async function draftTemplates(actor, ref) {
  requirePerm(actor, 'leads.read');
  const l = await getLeadRow({ query }, ref);
  const name = l.name || 'أستاذنا الكريم';
  const interest = l.interest || 'طلبك';
  const company = l.company ? ` في ${l.company}` : '';
  const drafts = [
    { key: 'first_contact', title: 'أول تواصل', body:
      `السلام عليكم ${name}، معك فريق NX Solutions. وصلنا طلبك بخصوص ${interest}${company}، وشكرا لثقتك. هل يناسبك اتصال قصير اليوم أو غدا لنفهم احتياجك بدقة ونقترح عليك الحل المناسب؟` },
    { key: 'gentle_follow_up', title: 'متابعة لطيفة', body:
      `السلام عليكم ${name}، أتابع معك بخصوص ${interest}. هل ما زال الموضوع قائما لديك؟ يسعدنا أن نرسل لك ملخصا مختصرا بالخيارات والتكلفة التقريبية، أو نحدد موعدا يناسبك للحديث.` },
    { key: 'proposal_follow_up', title: 'متابعة بعد العرض', body:
      `السلام عليكم ${name}، أردت التأكد من وصول عرضنا بخصوص ${interest}، ومعرفة رأيك فيه. إن رغبت في تعديل أي بند أو مناقشة التفاصيل، فأنا جاهز في الوقت الذي يناسبك.` },
  ];
  return { drafts, note: 'هذه مسودات للمراجعة والتعديل قبل الإرسال، ولا تُرسل تلقائيا.' };
}

async function lookupRef(actor, code) {
  requirePerm(actor, 'leads.read');
  const r = (await query(`SELECT i.*, p.slug AS page_slug, ap.display_name AS affiliate_name, a.expires_at AS attribution_expires_at, a.status AS attribution_status
    FROM interaction_refs i LEFT JOIN landing_pages p ON p.id=i.page_id LEFT JOIN affiliate_profiles ap ON ap.id=i.profile_id
    LEFT JOIN affiliate_attributions a ON a.id=i.attribution_id WHERE i.code=upper($1)`, [String(code).trim()])).rows[0];
  if (!r) fail(404, 'reference code not found', 'not_found');
  return { code: r.code, channel: r.channel, clicked_at: r.created_at, page_slug: r.page_slug, lead_id: r.lead_id && Number(r.lead_id),
    affiliate: r.profile_id ? { profile_id: Number(r.profile_id), name: r.affiliate_name, attribution_status: r.attribution_status,
      within_window: r.attribution_expires_at ? new Date(r.created_at) <= new Date(r.attribution_expires_at) : false } : null };
}

const csvCell = (v) => { const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
async function exportLeads(actor, f = {}) {
  requirePerm(actor, 'leads.read');
  if (f.deleted === '1') requirePerm(actor, 'settings.manage');
  const { args, where } = leadFilters({ ...f, userId: actor.userId });
  const { rows } = await query(`${LEAD_SELECT} ${where} ORDER BY l.created_at DESC LIMIT 10000`, args);
  const cols = ['ref_code', 'created_at', 'status', 'source', 'name', 'email', 'phone', 'company', 'interest', 'page_slug', 'affiliate_name', 'referral_status', 'assigned_email', 'utm_source', 'utm_medium', 'utm_campaign'];
  const lines = [cols.join(',')];
  for (const r of rows) {
    const t = r.first_touch || {};
    lines.push(cols.map(c => csvCell(c === 'created_at' ? new Date(r.created_at).toISOString() : c.startsWith('utm_') ? t[c] : r[c])).join(','));
  }
  await audit({ query }, actor, 'lead.export', { entityType: 'lead', meta: { count: rows.length, filters: f } });
  return '﻿' + lines.join('\r\n');
}

/** Aggregates only — safe for MCP (no personal data). */
async function leadStats(actor, { days = 30, page } = {}) {
  requirePerm(actor, 'analytics.read');
  const d = Math.min(Math.max(parseInt(days, 10) || 30, 1), 365);
  const args = [d]; let pf = '';
  if (page) { const p = (await query(/^\d+$/.test(String(page)) ? 'SELECT id FROM landing_pages WHERE id=$1' : 'SELECT id FROM landing_pages WHERE slug=$1', [page])).rows[0]; if (!p) fail(404, 'page not found', 'not_found'); args.push(p.id); pf = ` AND page_id=$2`; }
  const byStatus = (await query(`SELECT status, count(*)::int AS n FROM hub_leads WHERE deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NULL AND created_at > now() - make_interval(days => $1)${pf} GROUP BY status`, args)).rows;
  const bySource = (await query(`SELECT source, count(*)::int AS n FROM hub_leads WHERE deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NULL AND created_at > now() - make_interval(days => $1) AND status<>'spam'${pf} GROUP BY source`, args)).rows;
  const byPage = (await query(`SELECT p.slug, count(*)::int AS n FROM hub_leads l JOIN landing_pages p ON p.id=l.page_id WHERE l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.archived_at IS NULL AND l.created_at > now() - make_interval(days => $1) AND l.status<>'spam'${pf.replace('page_id', 'l.page_id')} GROUP BY p.slug ORDER BY n DESC LIMIT 20`, args)).rows;
  const subs = (await query(`SELECT count(*) FILTER (WHERE NOT is_spam)::int AS valid, count(*) FILTER (WHERE is_spam)::int AS spam FROM form_submissions WHERE deleted_at IS NULL AND created_at > now() - make_interval(days => $1)${pf}`, args)).rows[0];
  const wa = (await query(`SELECT count(*)::int AS n FROM tracking_events WHERE type='whatsapp_click' AND NOT is_bot AND at > now() - make_interval(days => $1)${pf}`, args)).rows[0].n;
  const referrals = (await query(`SELECT count(*)::int AS n FROM referrals r JOIN hub_leads l ON l.id=r.lead_id WHERE r.created_at > now() - make_interval(days => $1)${pf.replace('page_id', 'l.page_id')}`, args)).rows[0].n;
  return { days: d, leads_by_status: Object.fromEntries(byStatus.map(r => [r.status, r.n])), leads_by_source: Object.fromEntries(bySource.map(r => [r.source, r.n])),
    leads_by_page: byPage, form_submissions: subs, whatsapp_clicks: wa, referrals_registered: referrals,
    note: 'Aggregates only. A WhatsApp click is not a lead; leads from WhatsApp are registered by staff with the reference code.' };
}

/** Site requests page (owner 6.34): headline numbers for leads that came through the site request form. */
async function siteRequestStats(actor, { days = 30 } = {}) {
  requirePerm(actor, 'leads.read');
  const d = Math.min(Math.max(parseInt(days, 10) || 30, 1), 365);
  const base = `FROM hub_leads l WHERE l.status<>'spam' AND l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.archived_at IS NULL AND l.created_at > now() - make_interval(days => $1)
    AND EXISTS (SELECT 1 FROM form_submissions fs JOIN forms ff ON ff.id=fs.form_id WHERE fs.lead_id=l.id AND fs.deleted_at IS NULL AND ff.key='site-request')`;
  const t = (await query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE l.status='new')::int AS new,
      count(*) FILTER (WHERE l.status IN ('new','contacted','qualified','proposal','negotiation'))::int AS open,
      count(*) FILTER (WHERE l.entered_code IS NOT NULL)::int AS with_code,
      count(*) FILTER (WHERE l.affiliate_profile_id IS NOT NULL)::int AS referred,
      count(*) FILTER (WHERE l.status='converted')::int AS converted ${base}`, [d])).rows[0];
  const group = async (key) => (await query(`SELECT la.v AS value, count(*)::int AS n ${base.replace('FROM hub_leads l', `FROM hub_leads l JOIN LATERAL (SELECT fs.data->>'${key}' AS v FROM form_submissions fs WHERE fs.lead_id=l.id ORDER BY fs.created_at DESC LIMIT 1) la ON la.v IS NOT NULL`)} GROUP BY la.v ORDER BY n DESC`, [d])).rows;
  const codes = (await query(`SELECT l.entered_code_result AS value, count(*)::int AS n ${base} AND l.entered_code IS NOT NULL GROUP BY 1 ORDER BY n DESC`, [d])).rows;
  return { days: d, ...t, by_service: await group('service'), by_sector: await group('sector'), by_stage: await group('stage'), code_results: codes };
}

async function listAssignees(actor) {
  requirePerm(actor, 'leads.read');
  const { rows } = await query(`SELECT DISTINCT u.id, u.email, u.full_name AS name FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN role_permissions rp ON rp.role_key=ur.role_key
    WHERE u.status='active' AND rp.permission_key='leads.write' ORDER BY u.email`);
  return rows.map(r => ({ id: Number(r.id), email: r.email, name: r.name }));
}

async function getLeadSettings(actor) { requirePerm(actor, 'leads.read'); return leadsSettings(); }
async function updateLeadSettings(actor, input = {}) {
  requirePerm(actor, 'settings.manage');
  const { putSetting } = require('../../core/settings');
  const cur = await leadsSettings();
  const next = { ...cur };
  const lim = { max_submissions_per_10min: [1, 100], min_fill_ms: [0, 30000], duplicate_window_days: [1, 365], whatsapp_ref_days: [1, 365] };
  for (const [k, [lo, hi]] of Object.entries(lim)) {
    if (input[k] === undefined) continue;
    const n = Number(input[k]);
    if (!Number.isInteger(n) || n < lo || n > hi) fail(400, `${k} must be an integer between ${lo} and ${hi}`, 'bad_request');
    next[k] = n;
  }
  return tx(async (db) => { await putSetting(db, 'hub_leads', next); await audit(db, actor, 'settings.hub_leads', { entityType: 'setting', entityId: 'hub_leads', before: cur, after: next }); return next; });
}

module.exports = { STATUSES, SOURCES, PRIORITIES, OPEN, PIPELINE, BOARD_STAGES, submitForm, whatsappClick, intake, lockReferral, listLeads, getLead, updateLead, addNote, convertLead, mergeLead, deleteLead, restoreLead, archiveLead, unarchiveLead, remindStaleLeads, createLead, checkDuplicate, logEvent, markContacted, createReminder, updateReminder, remindDueReminders, cancelLeadReminders, board, metrics, draftTemplates, prioritySuggestion, lookupRef, exportLeads, leadStats, siteRequestStats,
  listAssignees, getLeadSettings, updateLeadSettings, leadsSettings };
