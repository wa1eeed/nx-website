'use strict';
/* Public MCP requests (owner 6.170): "Your Tech Assistant by NX".
 * A customer of an AI agent (Muse / ChatGPT / Claude) starts a smart-form
 * session, answers adaptively, approves a summary explicitly, and the
 * request is created through the SAME path as a site request:
 * form_submissions first (NX-R- reference), then leads.intake (deduplicated
 * person), then the request.received event. Source is 'mcp'.
 *
 * Owner decision 2026-12-25: no OTP in v1. Spam is bounded by rate limits,
 * duplicate guards and content checks; the request is stored with
 * contact_verified=false so admin shows it as unverified (غير موثّق).
 * Nothing here reads admin data; tracking needs reference + token. */
const crypto = require('crypto');
const { query, tx } = require('../../db/pool');
const { emit } = require('../../core/events');
const { HttpError } = require('../../lib/http');
const L = require('../leads/service');
const T = require('../tracking/service');
const PM = require('./settings');

const fail = (s, m, c, d) => { const e = new HttpError(s, m, c); if (d) e.details = d; throw e; };
const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const clean = (v, max) => { if (v == null) return null; const s = String(v).replace(/[\u0000-\u0008\u000b-\u001f<>]/g, '').trim(); return s ? s.slice(0, max) : null; };
const REF_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const refCode = (prefix) => prefix + Array.from(crypto.randomBytes(6), b => REF_CHARS[b % REF_CHARS.length]).join('');

/* Adaptive form (owner left the field list open): start short, ask budget
 * and size only as optional qualifiers. Required: what they need, their
 * sector/activity, name, and one contact channel. */
const QUESTIONS = [
  { key: 'request_type', required: true, ar: 'وش تحتاج؟ استشارة، عرض سعر، أو خدمة محددة؟', en: 'What do you need: a consultation, a quote, or a specific service?', options: ['consultation', 'quote', 'service'] },
  { key: 'sector', required: true, ar: 'وش نشاط شركتك أو قطاعها؟', en: 'What is your company activity or sector?' },
  { key: 'need', required: true, ar: 'اشرح احتياجك والمشكلة اللي تبغى تحلها باختصار', en: 'Briefly describe your need and the problem you want solved' },
  { key: 'name', required: true, ar: 'وش اسمك؟', en: 'What is your name?' },
  { key: 'contact', required: true, ar: 'رقم جوالك أو بريدك للتواصل؟', en: 'Your mobile number or email for contact?' },
  { key: 'company', required: false, ar: 'اسم الشركة؟ (اختياري)', en: 'Company name? (optional)' },
  { key: 'size', required: false, ar: 'حجم العمل تقريبًا: فروع أو مستخدمون أو طلبات؟ (اختياري)', en: 'Approximate size: branches, users or orders? (optional)' },
  { key: 'budget', required: false, ar: 'ميزانية تقريبية استرشادية؟ (اختياري، لا تلزمك بشيء)', en: 'Indicative budget range? (optional, not binding)' },
  { key: 'city', required: false, ar: 'المدينة؟ (اختياري)', en: 'City? (optional)' },
  { key: 'start_time', required: false, ar: 'متى تبغى تبدأ؟ (اختياري)', en: 'When do you want to start? (optional)' },
  { key: 'referral_code', required: false, ar: 'عندك كود إحالة مسوّق؟ (اختياري)', en: 'Do you have a marketer referral code? (optional)' },
];

async function startSession({ lang = 'ar', platform = null, offer = null, ip = null } = {}) {
  const cfg = await PM.getSettings();
  const token = 'nxps_' + crypto.randomBytes(24).toString('base64url');
  const data = offer ? { offer: clean(offer, 200) } : {};
  await query(`INSERT INTO public_mcp_sessions(token_hash, lang, platform, data, ip_hash)
    VALUES ($1,$2,$3,$4,$5)`,
  [sha256(token), lang === 'en' ? 'en' : 'ar', clean(platform, 40), data, T.ipHash(ip)]);
  return {
    session_token: token, expires_in_minutes: 60,
    questions: QUESTIONS.filter(q => cfg.show_referral || q.key !== 'referral_code').map(q => ({ key: q.key, required: q.required, question: lang === 'en' ? q.en : q.ar, ...(q.options ? { options: q.options } : {}) })),
    instruction: lang === 'en'
      ? 'Ask one question at a time, skip what the customer already answered, then show a full summary and submit only after their explicit approval.'
      : 'اسأل سؤالًا واحدًا في كل مرة، وتخطَّ ما أجاب عنه العميل، ثم اعرض ملخصًا كاملًا ولا ترسل إلا بعد موافقته الصريحة.',
  };
}

function validateAnswers(a) {
  const errors = {};
  const out = {};
  out.request_type = ['consultation', 'quote', 'service'].includes(a.request_type) ? a.request_type : null;
  if (!out.request_type) errors.request_type = 'required: consultation, quote or service';
  out.sector = clean(a.sector, 160); if (!out.sector) errors.sector = 'required';
  out.need = clean(a.need, 2000); if (!out.need || out.need.length < 10) errors.need = 'required, at least 10 characters';
  out.name = clean(a.name, 160); if (!out.name) errors.name = 'required';
  const contact = clean(a.contact, 160);
  const email = contact && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) ? contact.toLowerCase() : null;
  let phone = null;
  if (contact && !email) {
    let p = contact.replace(/[\s()-]/g, '').replace(/^00/, '+');
    if (/^05\d{8}$/.test(p)) p = '+966' + p.slice(1);
    if (/^\+[1-9]\d{7,14}$/.test(p)) phone = p;
  }
  if (!email && !phone) errors.contact = 'a valid mobile number or email is required';
  out.email = email; out.phone = phone;
  for (const k of ['company', 'size', 'budget', 'city', 'start_time', 'offer']) out[k] = clean(a[k], 200);
  out.referral_code = a.referral_code && a._show_referral !== false ? clean(a.referral_code, 40).toUpperCase() : null;
  return { out, errors };
}

const spamLike = (a, threshold = 3) => {
  const text = `${a.need || ''} ${a.name || ''} ${a.company || ''}`;
  const links = (text.match(/https?:\/\//gi) || []).length;
  return links >= threshold ? 'link spam' : null;
};


/* Confirmation / success / status cards for in-chat rendering. The host
 * (Muse / ChatGPT / Claude) owns the frame; NX owns the words and order. */
const FIELD_LABELS = {
  ar: { request_type: 'نوع الطلب', sector: 'النشاط', need: 'الاحتياج', name: 'الاسم', contact: 'التواصل', company: 'الشركة', size: 'حجم العمل', budget: 'الميزانية التقريبية', city: 'المدينة', start_time: 'وقت البدء', offer: 'الخدمة المختارة' },
  en: { request_type: 'Request type', sector: 'Sector', need: 'Need', name: 'Name', contact: 'Contact', company: 'Company', size: 'Size', budget: 'Indicative budget', city: 'City', start_time: 'Start time', offer: 'Chosen service' },
};
const TYPE_LABELS = { ar: { consultation: 'استشارة', quote: 'عرض سعر', service: 'خدمة محددة' },
  en: { consultation: 'Consultation', quote: 'Quote', service: 'Specific service' } };
function confirmationCard(answers = {}, lang = 'ar') {
  const L = FIELD_LABELS[lang] || FIELD_LABELS.ar;
  const rows = Object.keys(L).filter(k => answers[k]).map(k => ({
    label: L[k], value: k === 'request_type' ? (TYPE_LABELS[lang][answers[k]] || answers[k]) : String(answers[k]).slice(0, 300) }));
  return { type: 'confirmation', headline: lang === 'en' ? 'Review before sending' : 'راجع طلبك قبل الإرسال',
    rows, recipient: 'NX Solutions',
    actions: [{ id: 'confirm', label: lang === 'en' ? 'Send request' : 'أرسل الطلب', kind: 'tool', tool: 'submit_request' },
      { id: 'edit', label: lang === 'en' ? 'Edit answers' : 'عدّل الإجابات', kind: 'reply' }] };
}
function successCard(ref, lang = 'ar', cfg = null) {
  return { type: 'success', headline: lang === 'en' ? 'Your request reached NX' : 'وصل طلبك إلى NX',
    ref, status_label: lang === 'en' ? 'Received' : 'استُلم طلبك',
    steps: (lang === 'en' ? ['Received', 'In progress', 'We replied', 'Done'] : ['استُلم طلبك', 'قيد المعالجة', 'تم الرد عليك', 'منجز'])
      .map((label, i) => ({ key: ['new', 'in_progress', 'replied', 'done'][i], label, done: i === 0 })),
    next_step: cfg ? (lang === 'en' ? cfg.response_time_en : cfg.response_time_ar)
      : (lang === 'en' ? 'Keep your reference and tracking token; NX replies on the contact you gave.'
        : 'احتفظ برقم الطلب ورمز المتابعة، وبيوصلك رد NX على وسيلة التواصل اللي عطيتنا.'),
    actions: [{ id: 'track', label: lang === 'en' ? 'Track your request' : 'تابع طلبك', kind: 'tool', tool: 'track_request' },
      { id: 'ask', label: lang === 'en' ? 'Ask about another need' : 'اسأل عن احتياج آخر', kind: 'tool', tool: 'ask_and_recommend' }] };
}

async function submit({ session_token, answers = {}, summary_shown = false, consent_confirmed = false, platform = null, ip = null, lang = 'ar' } = {}) {
  const cfg = await PM.getSettings();
  if (!summary_shown || !consent_confirmed) {
    fail(422, lang === 'en'
      ? 'Show the customer a full summary first and submit only after their explicit approval.'
      : 'اعرض على العميل ملخصًا كاملًا أولًا، ولا ترسل إلا بعد موافقته الصريحة.', 'consent_required', { presentation: confirmationCard(answers, lang) });
  }
  const session = (await query(`SELECT * FROM public_mcp_sessions WHERE token_hash=$1 AND expires_at > now()`,
    [sha256(session_token || '')])).rows[0];
  if (!session) fail(410, lang === 'en' ? 'Session expired. Start again.' : 'انتهت الجلسة، ابدأ من جديد.', 'session_expired');
  if (session.submitted_ref) return { ok: true, duplicate: true, ref: session.submitted_ref, presentation: successCard(session.submitted_ref, lang, cfg) };
  const merged = { ...(session.data || {}), ...answers, _show_referral: cfg.show_referral };
  const { out: a, errors } = validateAnswers(merged);
  if (Object.keys(errors).length) fail(422, lang === 'en' ? 'Missing or invalid answers.' : 'إجابات ناقصة أو غير صحيحة.', 'invalid_answers', { fields: errors });

  const ipH = T.ipHash(ip);
  if (ipH) {
    const n = Number((await query(`SELECT count(*) FROM form_submissions WHERE ip_hash=$1 AND channel='mcp' AND created_at > now() - interval '10 minutes'`, [ipH])).rows[0].count);
    if (n >= cfg.max_requests_10min) fail(429, lang === 'en' ? 'Too many requests. Please try again later.' : 'عدد كبير من الطلبات، حاول بعد قليل.', 'rate_limited');
  }
  const form = (await query(`SELECT * FROM forms WHERE key='mcp-request'`)).rows[0];
  if (!form) fail(503, 'public MCP request form is not installed', 'not_installed');
  const plat = clean(platform || session.platform, 40) || 'agent';
  const data = {
    name: a.name, email: a.email, phone: a.phone, company: a.company,
    interest: a.offer || a.sector, message: a.need,
    request_type: a.request_type, sector: a.sector, size: a.size, budget: a.budget,
    city: a.city, start_time: a.start_time, offer: a.offer,
    channel: 'mcp', platform: plat, contact_verified: false,
    ...(a.referral_code ? { referral_code: a.referral_code } : {}),
  };
  const consent = { summary_shown: true, consent_confirmed: true, at: new Date().toISOString(), channel: 'mcp', platform: plat };
  const spam = spamLike(a, cfg.spam_link_threshold);
  const trackingToken = 'nxt_' + crypto.randomBytes(24).toString('base64url');

  const result = await tx(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['public-mcp-session:' + session.id]);
    const fresh = (await db.query('SELECT submitted_ref FROM public_mcp_sessions WHERE id=$1 FOR UPDATE', [session.id])).rows[0];
    if (fresh && fresh.submitted_ref) return { duplicate: true, ref: fresh.submitted_ref };
    const sub = (await db.query(`INSERT INTO form_submissions(form_id, form_version, data, consent, is_spam, spam_reason, ip_hash, ref_code, status, source_path,
        channel, contact_verified, tracking_token_hash, utm_source, utm_medium, utm_campaign, idempotency_key)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'/mcp/public','mcp',false,$10,'mcp','agent',$11,$12) RETURNING id, ref_code`,
    [form.id, form.version, data, consent, !!spam, spam, ipH, refCode('NX-R-'), spam ? 'spam' : 'new',
      sha256(trackingToken), plat, 'mcp-session-' + session.id])).rows[0];
    await db.query('UPDATE public_mcp_sessions SET submitted_ref=$2, data=$3 WHERE id=$1', [session.id, sub.ref_code, merged]);
    if (spam) return { ref: sub.ref_code, spam: true };
    const r = await L.intake(db, {
      source: 'mcp', name: a.name, email: a.email, phone: a.phone, company: a.company,
      message: a.need, interest: a.offer || a.sector, formKey: 'mcp-request',
      extra: { request_type: a.request_type, sector: a.sector, size: a.size, budget: a.budget, city: a.city, start_time: a.start_time, platform: plat, contact_verified: false },
      enteredCode: a.referral_code, enteredCodeResult: a.referral_code ? 'not_tracked' : null,
      notes: 'طلب عبر مساعدك التقني من NX (MCP عام) — غير موثّق: لا تحقق OTP في النسخة الأولى.',
    }, 'public:mcp');
    await db.query('UPDATE form_submissions SET lead_id=$2, duplicate=$3 WHERE id=$1', [sub.id, r.lead.id, !!r.duplicate]);
    await db.query(`INSERT INTO request_events(submission_id, actor_label, kind, body, data) VALUES ($1,'public:mcp','received',$2,$3)`,
      [sub.id, r.duplicate ? `known customer: joined lead ${r.lead.ref_code}` : null,
        { form: 'mcp-request', lead_id: Number(r.lead.id), duplicate: !!r.duplicate, platform: plat, contact_verified: false }]);
    await emit(db, 'request.received', { aggregateType: 'request', aggregateId: sub.id,
      payload: { submission_id: Number(sub.id), lead_id: Number(r.lead.id), form: 'mcp-request', duplicate: !!r.duplicate, channel: 'mcp', platform: plat },
      idempotencyKey: `request.received:${sub.id}` });
    return { ref: sub.ref_code, lead_ref: r.lead.ref_code, duplicate_customer: !!r.duplicate };
  });

  if (result.duplicate) return { ok: true, duplicate: true, ref: result.ref, presentation: successCard(result.ref, lang, cfg) };
  return {
    ok: true, ref: result.ref, tracking_token: result.spam ? null : trackingToken,
    lead_ref: result.lead_ref || null, duplicate_customer: !!result.duplicate_customer,
    display_text: lang === 'en' ? 'Your request reached NX.' : 'وصل طلبك إلى NX.',
    presentation: successCard(result.ref, lang, cfg),
    message: lang === 'en'
      ? 'Your request reached NX. Keep your reference and tracking token to follow it here.'
      : 'وصل طلبك إلى NX. احتفظ برقم الطلب ورمز المتابعة لمتابعته من هنا.',
  };
}

const STATUS_AR = { new: 'استُلم طلبك', in_progress: 'قيد المعالجة', replied: 'تم الرد عليك', waiting: 'بانتظار ردك', done: 'منجز', closed: 'مغلق', spam: 'استُلم طلبك' };
const STATUS_EN = { new: 'Received', in_progress: 'In progress', replied: 'We replied', waiting: 'Waiting for your reply', done: 'Done', closed: 'Closed', spam: 'Received' };

async function track({ ref, tracking_token, lang = 'ar' } = {}) {
  const row = (await query(`SELECT ref_code, status, created_at, updated_at FROM form_submissions
    WHERE ref_code=$1 AND channel='mcp' AND tracking_token_hash=$2 AND deleted_at IS NULL`,
  [clean(ref, 40), sha256(tracking_token || '')])).rows[0];
  // Uniform answer: never reveal whether the reference exists.
  if (!row) fail(404, lang === 'en' ? 'No request matches that reference and token.' : 'لا يوجد طلب يطابق هذا الرقم والرمز.', 'not_found');
  const labels = lang === 'en' ? STATUS_EN : STATUS_AR;
  const status = row.status === 'spam' ? 'new' : row.status;
  const steps = ['new', 'in_progress', 'replied', 'done'].map(k => ({ key: k, label: labels[k], done: ['new','in_progress','replied','done'].indexOf(k) <= ['new','in_progress','replied','done'].indexOf(status === 'waiting' ? 'replied' : status) }));
  return { ref: row.ref_code, status, status_label: labels[row.status] || row.status,
    received_at: row.created_at, updated_at: row.updated_at,
    display_text: labels[row.status] || row.status,
    presentation: { type: 'status', headline: lang === 'en' ? 'Your request status' : 'حالة طلبك', ref: row.ref_code,
      status_label: labels[row.status] || row.status, steps,
      actions: [{ id: 'ask', label: lang === 'en' ? 'Ask about another need' : 'اسأل عن احتياج آخر', kind: 'tool', tool: 'ask_and_recommend' }] } };
}

module.exports = { QUESTIONS, startSession, submit, track, validateAnswers, confirmationCard, successCard };
