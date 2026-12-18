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
const T = require('../tracking/service');

const fail = (s, m, c, d) => { const e = new HttpError(s, m, c); if (d) e.details = d; throw e; };
const DEFAULT_LEADS = { max_submissions_per_10min: 5, min_fill_ms: 2500, duplicate_window_days: 30, whatsapp_ref_days: 30 };
const STATUSES = ['new', 'contacted', 'qualified', 'unqualified', 'converted', 'lost', 'spam'];
const OPEN = ['new', 'contacted', 'qualified'];
const SRC_AR = { form: 'نموذج', whatsapp: 'واتساب', phone: 'اتصال', email: 'بريد', manual: 'يدوي' };
const SOURCES = ['form', 'whatsapp', 'phone', 'email', 'manual'];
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

// ---------- marketing touches stored on the lead (§44 first / last touch) ----------
async function touches(db, visitorId, visitId) {
  if (!visitorId) return { first: null, last: null, linkId: null, campaignId: null };
  const v = (await db.query('SELECT first_source, last_source FROM visitors WHERE id=$1', [visitorId])).rows[0] || {};
  const visit = visitId ? (await db.query(`SELECT v.*, l.campaign_id FROM visits v LEFT JOIN tracking_links l ON l.id=v.link_id WHERE v.id=$1`, [visitId])).rows[0] : null;
  return { first: v.first_source || null, last: v.last_source || null, linkId: visit ? visit.link_id : null, campaignId: visit ? visit.campaign_id : null };
}

async function findCustomer(db, email, phone) {
  if (!email && !phone) return null;
  const { rows } = await db.query(`SELECT * FROM customers WHERE ($1::text IS NOT NULL AND lower(email)=lower($1)) OR ($2::text IS NOT NULL AND phone=$2) ORDER BY id LIMIT 1`, [email, phone]);
  return rows[0] || null;
}
async function findDuplicate(db, email, phone, days, excludeId = null) {
  if (!email && !phone) return null;
  const { rows } = await db.query(`SELECT * FROM hub_leads WHERE status <> 'spam' AND duplicate_of IS NULL AND ($3::bigint IS NULL OR id <> $3)
      AND (($1::text IS NOT NULL AND lower(email)=lower($1)) OR ($2::text IS NOT NULL AND phone=$2))
      AND created_at > now() - make_interval(days => $4) ORDER BY created_at LIMIT 1`, [email, phone, excludeId, days]);
  return rows[0] || null;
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
  if (new Date(contactAt) > new Date(attribution.expires_at)) return { outcome: 'none', reason: 'contact after the attribution window' };
  const exists = (await db.query('SELECT id FROM referrals WHERE lead_id=$1', [lead.id])).rows[0];
  if (exists) return { outcome: 'exists', referralId: Number(exists.id) };
  const profile = (await db.query(`SELECT p.*, u.email AS user_email FROM affiliate_profiles p LEFT JOIN users u ON u.id=p.user_id WHERE p.id=$1`, [attribution.profile_id])).rows[0];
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
  const { rows } = await db.query(`INSERT INTO referrals(profile_id, attribution_id, lead_id, customer_id, policy_version, status, status_reason)
    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [profile.id, attribution.id, lead.id, lead.customer_id || null, attribution.policy_version, status, reason]);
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
  const dup = await findDuplicate(db, email, phone, st.duplicate_window_days);
  if (dup && OPEN.includes(dup.status)) {
    await activity(db, dup.id, actorLabel, 'duplicate', `أرسل مرة أخرى عبر ${SRC_AR[input.source] || input.source}`, { source: input.source, page_id: input.pageId || null, data: input.extra || {} });
    await db.query('UPDATE hub_leads SET updated_at=now(), last_touch=COALESCE($2, last_touch) WHERE id=$1', [dup.id, input.lastTouch || null]);
    let lock = { outcome: 'none' };
    if (input.enteredCode) await db.query('UPDATE hub_leads SET entered_code=COALESCE(entered_code,$2), entered_code_result=COALESCE(entered_code_result,$3) WHERE id=$1', [dup.id, input.enteredCode, input.enteredCodeResult || null]);
    if (!dup.attribution_id && input.attribution) lock = await lockReferral(db, dup, input.attribution, { contactAt: input.contactAt, actorLabel, review: input.referralReview });
    return { lead: dup, duplicate: true, lock };
  }
  const customer = await findCustomer(db, email, phone);
  const { rows } = await db.query(`INSERT INTO hub_leads(ref_code, source, name, email, phone, company, interest, message, customer_id, page_id, campaign_id, link_id,
      visitor_id, visit_id, first_touch, last_touch, duplicate_of, created_by, assigned_to, entered_code, entered_code_result)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING *`,
  [refCode('NX-L-'), input.source, cleanText(input.name, 160), email, phone, cleanText(input.company, 160), cleanText(input.interest, 160), cleanText(input.message, 4000),
    customer ? customer.id : null, input.pageId || null, input.campaignId || null, input.linkId || null, input.visitorId || null, input.visitId || null,
    input.firstTouch || null, input.lastTouch || null, dup ? dup.id : null, actorLabel, input.assignedTo || null, input.enteredCode || null, input.enteredCodeResult || null]);
  const lead = rows[0];
  await activity(db, lead.id, actorLabel, 'created', `سُجّل عميل محتمل عبر ${SRC_AR[input.source] || input.source}`, { page_id: input.pageId || null, form: input.formKey || null });
  if (dup) await activity(db, lead.id, actorLabel, 'duplicate', `تكرار محتمل للسجل ${dup.ref_code} (مغلق)`, { lead_id: Number(dup.id) });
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
async function submissionSource(input, visitId) {
  const src = { utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null, utm_term: null, utm_id: null, referrer_host: null };
  try {
    const q = input.query || {};
    for (const k of T.UTM) src[k] = cleanText(Array.isArray(q[k]) ? q[k][0] : q[k], 200);
    if (input.referrer) {
      try { const h = new URL(input.referrer).hostname.toLowerCase(); if (h && h !== input.ownHost) src.referrer_host = h.slice(0, 120); } catch (_) { /* not a URL */ }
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
  const pageId = Number.isInteger(input.pageId) ? input.pageId : await pageIdFromPath(input.path);
  const settings = form.settings || {};
  const done = { ok: true, message: settings.success_message || (form.lang === 'en' ? 'Thank you. We will contact you soon.' : 'شكرا لك، سنتواصل معك قريبا.'), redirect: settings.thank_you_path || null };
  if (spamReason) {
    const src = await submissionSource(input, null);
    await query(`INSERT INTO form_submissions(form_id, form_version, page_id, data, consent, is_spam, spam_reason, ip_hash, ref_code, status, source_path,
        utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_id, referrer_host)
      VALUES ($1,$2,$3,$4,$5,true,$6,$7,$8,'spam',$9,$10,$11,$12,$13,$14,$15,$16)`,
    [form.id, form.version, pageId, data, consent, spamReason, ipH, refCode('NX-R-'), cleanText(input.path, 300),
      src.utm_source, src.utm_medium, src.utm_campaign, src.utm_content, src.utm_term, src.utm_id, src.referrer_host]);
    return { ...done, visitorId: null };
  }
  // the conversion event also opens/continues the visit and keeps the visitor id
  const typedCode = typeof data.referral_code === 'string' && data.referral_code.trim() ? data.referral_code.trim().toUpperCase().slice(0, 40) : null;
  const tr = await T.record({ visitorId: input.visitorId, optedOut: input.optedOut, query: input.query || {}, path: input.path, referrer: input.referrer, ownHost: input.ownHost,
    pageId, eventType: 'form_submit', eventData: { form: form.key }, ip: input.ip, ua: input.ua, navigation: false, typedCode });
  const typedResult = typedCode ? codeResult(tr.affiliate) : null;
  const extra = {}; for (const [k, v] of Object.entries(data)) if (!F.LEAD_KEYS.includes(k)) extra[k] = v;
  const src = await submissionSource(input, tr.visitId);   // owner 6.83, before the transaction so it can never abort it
  const out = await tx(async (db) => {
    const ctx = VC.build(input.optedOut ? {} : body._ctx, input.ua, input.acceptLanguage);   // owner 6.50
    const sub = (await db.query(`INSERT INTO form_submissions(form_id, form_version, page_id, visitor_id, visit_id, data, consent, ip_hash, ref_code, source_path, context,
        utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_id, referrer_host)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id, ref_code`,
    [form.id, form.version, pageId, tr.visitorId, tr.visitId, data, consent, ipH, refCode('NX-R-'), cleanText(input.path, 300), ctx,
      src.utm_source, src.utm_medium, src.utm_campaign, src.utm_content, src.utm_term, src.utm_id, src.referrer_host])).rows[0];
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
      referralReview: typedResult === 'referral_review' ? 'referral code typed on the site form: confirm with the customer before it counts' : null,
    }, 'public:form');
    await db.query('UPDATE form_submissions SET lead_id=$2, duplicate=$3 WHERE id=$1', [sub.id, r.lead.id, !!r.duplicate]);
    // the answers stay on the request and on the customer's timeline, also for a known customer (owner 6.49)
    if (Object.keys(extra).length) await activity(db, r.lead.id, 'public:form', 'note', null, { form: form.key, answers: extra, request: sub.ref_code });
    await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, body, data) VALUES ($1,'public:form','received',$2,$3)`,
      [sub.id, r.duplicate ? `known customer: joined lead ${r.lead.ref_code}` : null, { form: form.key, lead_id: Number(r.lead.id), duplicate: !!r.duplicate }]);
    // one notice per request (new or known customer); also drives the CRM copy (Zoho)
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
  ...(l.answers !== undefined ? { answers: l.answers || {}, form_key: l.form_key || null } : {}),
});
const LEAD_SELECT = `SELECT l.*, p.slug AS page_slug, ap.display_name AS affiliate_name, r.id AS referral_id, r.status AS referral_status, u.email AS assigned_email
  FROM hub_leads l LEFT JOIN landing_pages p ON p.id=l.page_id LEFT JOIN affiliate_profiles ap ON ap.id=l.affiliate_profile_id
  LEFT JOIN referrals r ON r.lead_id=l.id LEFT JOIN users u ON u.id=l.assigned_to`;

function leadFilters(f = {}) {
  const args = []; const where = [];
  if (f.status && STATUSES.includes(f.status)) { args.push(f.status); where.push(`l.status=$${args.length}`); }
  else if (f.status === 'open') where.push(`l.status IN ('new','contacted','qualified')`);
  else where.push(`l.status <> 'spam'`);
  if (f.source && SOURCES.includes(f.source)) { args.push(f.source); where.push(`l.source=$${args.length}`); }
  if (f.page && /^\d+$/.test(String(f.page))) { args.push(Number(f.page)); where.push(`l.page_id=$${args.length}`); }
  if (f.assigned === 'me' && f.userId) { args.push(f.userId); where.push(`l.assigned_to=$${args.length}`); }
  else if (f.assigned === 'none') where.push('l.assigned_to IS NULL');
  if (f.affiliate === 'yes') where.push('l.affiliate_profile_id IS NOT NULL');
  if (f.form && /^[a-z0-9-]{1,60}$/.test(String(f.form))) { args.push(String(f.form)); where.push(`EXISTS (SELECT 1 FROM form_submissions fs JOIN forms ff ON ff.id=fs.form_id WHERE fs.lead_id=l.id AND ff.key=$${args.length})`); }
  if (f.code === 'yes') where.push('l.entered_code IS NOT NULL');
  else if (f.code && /^[a-z_]{3,20}$/.test(String(f.code))) { args.push(String(f.code)); where.push(`l.entered_code_result=$${args.length}`); }
  if (f.service && /^[a-z0-9_-]{1,40}$/.test(String(f.service))) { args.push(String(f.service)); where.push(`EXISTS (SELECT 1 FROM form_submissions fs WHERE fs.lead_id=l.id AND fs.data->>'service'=$${args.length})`); }
  if (f.from && !isNaN(Date.parse(f.from))) { args.push(f.from); where.push(`l.created_at >= $${args.length}::timestamptz`); }
  if (f.to && !isNaN(Date.parse(f.to))) { args.push(f.to); where.push(`l.created_at < $${args.length}::timestamptz + interval '1 day'`); }
  if (f.q) { args.push(`%${String(f.q).slice(0, 80)}%`); const i = args.length; where.push(`(l.name ILIKE $${i} OR l.email ILIKE $${i} OR l.phone ILIKE $${i} OR l.company ILIKE $${i} OR l.ref_code ILIKE $${i})`); }
  return { args, where: where.length ? 'WHERE ' + where.join(' AND ') : '' };
}
async function listLeads(actor, f = {}) {
  requirePerm(actor, 'leads.read');
  const { args, where } = leadFilters({ ...f, userId: actor.userId });
  const limit = Math.min(Math.max(parseInt(f.limit, 10) || 50, 1), 200);
  const offset = Math.max(parseInt(f.offset, 10) || 0, 0);
  const total = Number((await query(`SELECT count(*) FROM hub_leads l ${where}`, args)).rows[0].count);
  // with a form filter (site requests page) each row carries that form's latest answers
  const sel = f.form && /^[a-z0-9-]{1,60}$/.test(String(f.form))
    ? LEAD_SELECT.replace('SELECT l.*,', 'SELECT l.*, la.data AS answers, la.form_key,').replace('FROM hub_leads l', 'FROM hub_leads l LEFT JOIN LATERAL (SELECT fs.data, ff.key AS form_key FROM form_submissions fs JOIN forms ff ON ff.id=fs.form_id WHERE fs.lead_id=l.id ORDER BY fs.created_at DESC LIMIT 1) la ON true')
    : LEAD_SELECT;
  const { rows } = await query(`${sel} ${where} ORDER BY l.created_at DESC LIMIT ${limit} OFFSET ${offset}`, args);
  const counts = (await query(`SELECT status, count(*)::int AS n FROM hub_leads GROUP BY status`)).rows;
  return { items: rows.map(presentLead), total, counts: Object.fromEntries(counts.map(c => [c.status, c.n])) };
}
async function getLeadRow(db, ref) {
  const l = (await db.query(`${LEAD_SELECT} WHERE l.id::text=$1 OR l.ref_code=upper($1)`, [String(ref)])).rows[0];
  if (!l) fail(404, 'lead not found', 'not_found');
  return l;
}
async function getLead(actor, ref) {
  requirePerm(actor, 'leads.read');
  const l = await getLeadRow({ query }, ref);
  const acts = (await query('SELECT * FROM lead_activities WHERE lead_id=$1 ORDER BY at, id', [l.id])).rows;
  const subs = (await query(`SELECT s.id, s.created_at, s.data, s.consent, f.key AS form_key, f.name AS form_name FROM form_submissions s JOIN forms f ON f.id=s.form_id WHERE s.lead_id=$1 ORDER BY s.created_at`, [l.id])).rows;
  const refs = (await query('SELECT code, channel, created_at, linked_by, linked_at FROM interaction_refs WHERE lead_id=$1', [l.id])).rows;
  const referral = l.referral_id ? (await query(`SELECT r.*, ap.display_name FROM referrals r JOIN affiliate_profiles ap ON ap.id=r.profile_id WHERE r.id=$1`, [l.referral_id])).rows[0] : null;
  const opps = (await query('SELECT * FROM opportunities WHERE lead_id=$1 ORDER BY id', [l.id])).rows;
  const dups = (await query(`SELECT id, ref_code, status, created_at FROM hub_leads WHERE duplicate_of=$1 OR id=$2`, [l.id, l.duplicate_of || 0])).rows;
  return { ...presentLead(l),
    activities: acts.map(a => ({ id: Number(a.id), at: a.at, actor: a.actor_label, kind: a.kind, body: a.body, data: a.data })),
    submissions: subs.map(s => ({ id: Number(s.id), at: s.created_at, form_key: s.form_key, form_name: s.form_name, data: s.data, consent: s.consent })),
    interaction_refs: refs,
    referral: referral && { id: Number(referral.id), status: referral.status, status_reason: referral.status_reason, profile_id: Number(referral.profile_id), affiliate_name: referral.display_name,
      policy_version: referral.policy_version, locked_at: referral.locked_at, opportunity_id: referral.opportunity_id && Number(referral.opportunity_id) },
    opportunities: opps.map(o => ({ id: Number(o.id), title: o.title, interest: o.interest, status: o.status, customer_id: Number(o.customer_id), created_at: o.created_at })),
    related: dups.filter(d => Number(d.id) !== Number(l.id)).map(d => ({ id: Number(d.id), ref_code: d.ref_code, status: d.status, created_at: d.created_at })),
  };
}

// Referral follows the sales outcome up to "in progress"; never to successful (needs payment, M6).
const REFERRAL_ON_LEAD = { qualified: ['interested_lead', 'qualified'], spam: [null, 'rejected'], unqualified: [null, 'rejected'], lost: [null, 'cancelled'] };
async function followReferral(db, leadId, leadStatus, actorLabel) {
  const map = REFERRAL_ON_LEAD[leadStatus];
  if (!map) return;
  const [from, to] = map;
  const r = (await db.query(`SELECT * FROM referrals WHERE lead_id=$1`, [leadId])).rows[0];
  if (!r || ['successful', 'reversed', 'awaiting_payment'].includes(r.status) || r.status === to) return;
  if (from && r.status !== from) return;
  await db.query(`UPDATE referrals SET status=$2, status_reason=$3, updated_at=now() WHERE id=$1`, [r.id, to, `lead marked ${leadStatus}`]);
  await activity(db, leadId, actorLabel, 'referral', `الإحالة: ${r.status} ← ${to}`, { referral_id: Number(r.id) });
}

async function updateLead(actor, ref, input = {}) {
  requirePerm(actor, 'leads.write');
  return tx(async (db) => {
    const l = await getLeadRow(db, ref);
    await db.query('SELECT id FROM hub_leads WHERE id=$1 FOR UPDATE', [l.id]);
    const changes = {};
    if (input.status !== undefined && input.status !== l.status) {
      if (!STATUSES.includes(input.status)) fail(400, `status must be one of ${STATUSES.join(', ')}`, 'bad_request');
      if (input.status === 'converted') fail(400, 'use convert to turn a lead into a customer and opportunity', 'bad_request');
      if (l.status === 'converted') fail(409, 'a converted lead cannot change status', 'conflict');
      changes.status = input.status;
      await activity(db, l.id, actor.label, 'status', input.reason ? cleanText(input.reason, 500) : null, { from: l.status, to: input.status });
      await followReferral(db, l.id, input.status, actor.label);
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
    if (input.customer_id) {
      const c = (await db.query('SELECT id FROM customers WHERE id=$1', [Number(input.customer_id)])).rows[0];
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
    const opp = (await db.query(`INSERT INTO opportunities(customer_id, lead_id, title, interest, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [customerId, l.id, title, l.interest, actor.label])).rows[0];
    await db.query(`UPDATE hub_leads SET status='converted', customer_id=$2, updated_at=now() WHERE id=$1`, [l.id, customerId]);
    const r = (await db.query('SELECT * FROM referrals WHERE lead_id=$1', [l.id])).rows[0];
    if (r && ['interested_lead', 'qualified', 'under_review'].includes(r.status)) {
      // under_review stays under review (a person must decide); otherwise the deal is in progress
      const next = r.status === 'under_review' ? 'under_review' : 'in_progress';
      await db.query(`UPDATE referrals SET status=$2, customer_id=$3, opportunity_id=$4, updated_at=now() WHERE id=$1`, [r.id, next, customerId, opp.id]);
      await activity(db, l.id, actor.label, 'referral', `الإحالة: ${r.status} ← ${next}`, { referral_id: Number(r.id), opportunity_id: Number(opp.id) });
    }
    await activity(db, l.id, actor.label, 'opportunity', `تحوّل إلى عميل #${customerId} وفرصة تجارية #${opp.id}`, { customer_id: Number(customerId), opportunity_id: Number(opp.id) });
    await audit(db, actor, 'lead.convert', { entityType: 'lead', entityId: l.id, after: { customer_id: Number(customerId), opportunity_id: Number(opp.id) } });
  });
  return getLead(actor, ref);
}

/** Manual lead (WhatsApp conversation, phone call, email) — optionally linked by reference code. */
async function createLead(actor, input = {}) {
  requirePerm(actor, 'leads.write');
  const source = input.source || 'manual';
  if (!SOURCES.includes(source) || source === 'form') fail(400, 'source must be whatsapp, phone, email or manual', 'bad_request');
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
  const byStatus = (await query(`SELECT status, count(*)::int AS n FROM hub_leads WHERE created_at > now() - make_interval(days => $1)${pf} GROUP BY status`, args)).rows;
  const bySource = (await query(`SELECT source, count(*)::int AS n FROM hub_leads WHERE created_at > now() - make_interval(days => $1) AND status<>'spam'${pf} GROUP BY source`, args)).rows;
  const byPage = (await query(`SELECT p.slug, count(*)::int AS n FROM hub_leads l JOIN landing_pages p ON p.id=l.page_id WHERE l.created_at > now() - make_interval(days => $1) AND l.status<>'spam'${pf.replace('page_id', 'l.page_id')} GROUP BY p.slug ORDER BY n DESC LIMIT 20`, args)).rows;
  const subs = (await query(`SELECT count(*) FILTER (WHERE NOT is_spam)::int AS valid, count(*) FILTER (WHERE is_spam)::int AS spam FROM form_submissions WHERE created_at > now() - make_interval(days => $1)${pf}`, args)).rows[0];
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
  const base = `FROM hub_leads l WHERE l.status<>'spam' AND l.created_at > now() - make_interval(days => $1)
    AND EXISTS (SELECT 1 FROM form_submissions fs JOIN forms ff ON ff.id=fs.form_id WHERE fs.lead_id=l.id AND ff.key='site-request')`;
  const t = (await query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE l.status='new')::int AS new,
      count(*) FILTER (WHERE l.status IN ('new','contacted','qualified'))::int AS open,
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

module.exports = { STATUSES, SOURCES, submitForm, whatsappClick, intake, lockReferral, listLeads, getLead, updateLead, addNote, convertLead, createLead, lookupRef, exportLeads, leadStats, siteRequestStats,
  listAssignees, getLeadSettings, updateLeadSettings, leadsSettings };
