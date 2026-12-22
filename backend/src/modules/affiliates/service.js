'use strict';
/* NX Affiliate Program (Spec §33–§38, §42, §52).
 *  - Affiliates are Hub users with the `affiliate` role and an affiliate profile.
 *    The internal id (profile id) is separate from the public code NX-A####,
 *    and the code is never a credential (§36).
 *  - Onboarding: register → verify email → pending_approval → (admin approves, or
 *    auto-approve when the admin chose it) → active with a code (§35).
 *  - A changed code keeps resolving as an alias so published links and past
 *    referrals survive; suspended affiliates stop attributing new visits (§36, §52).
 *  - The portal shows an affiliate only their own numbers; referred customers are
 *    masked (§37). Commission figures arrive with the payments module (M6). */
const crypto = require('crypto');
const { query, tx } = require('../../db/pool');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { emit } = require('../../core/events');
const { getSetting, putSetting } = require('../../core/settings');
const { FORMATS } = require('../../core/schema');
const { HttpError } = require('../../lib/http');
const { hashPassword, verifyPassword } = require('../../lib/auth');
const config = require('../../config');
const { sha256 } = require('../../core/actor');
const mailer = require('../../services/mailer');

const fail = (s, m, c, d) => { const e = new HttpError(s, m, c); if (d) e.details = d; throw e; };
const STATUSES = ['pending_verification', 'pending_approval', 'active', 'suspended', 'rejected', 'closed'];
const ACCOUNT_TYPES = ['individual', 'company', 'institution'];
const CHANNELS = ['website', 'blog', 'social_media', 'youtube', 'podcast', 'email', 'whatsapp', 'community', 'consulting', 'events', 'paid_ads', 'other'];
const DEFAULTS = { approval_mode: 'manual', code_prefix: 'NX-A', allow_account_types: ACCOUNT_TYPES, max_links_per_affiliate: 100 };
// Allowed admin transitions (§35). Reactivation = suspended/rejected → active.
const TRANSITIONS = {
  pending_verification: ['pending_approval', 'rejected', 'closed'],
  pending_approval: ['active', 'rejected', 'closed'],
  active: ['suspended', 'closed'],
  suspended: ['active', 'closed'],
  rejected: ['active', 'closed'],
  closed: [],
};
const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
const programSettings = async (db = { query }) => ({ ...DEFAULTS, ...(await getSetting(db, 'hub_affiliate')) });
const clean = (v, max) => { if (v == null) return null; const s = String(v).replace(/[\u0000-\u001f<>]/g, '').trim(); return s ? s.slice(0, max) : null; };
// Legal texts keep their paragraph structure (owner 6.119); only control chars other than tab/newline and angle brackets go.
const cleanText = (v, max) => { if (v == null) return null; const s = String(v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, '').trim(); return s ? s.slice(0, max) : null; };
const mask = (name) => { const s = String(name || '').trim(); if (!s) return '—'; const parts = s.split(/\s+/); return parts.map(p => [...p][0] + '•••').join(' '); };

// Every marketer email uses the branded customer frame (owner 6.122), the
// same design family as the team notice template: logo, navy title card,
// one button. The plain-text part carries the same words and the raw link.
function mail(to, lang, title, lines, cta) {
  const ar = lang !== 'en';
  const body = lines.filter(Boolean).join('\n\n');
  return mailer.send({ to, subject: title,
    text: [title, '', body, cta ? `\n${cta.url}` : ''].join('\n'),
    html: mailer.customerLayout({ ar, title, body, cta: cta || null, site: siteUrl(),
      logo: `${siteUrl()}/assets/images/logo.png` }) });
}
// Reset-link lifetime: RESET_TOKEN_MINUTES (documented in CONFIGURATION.md),
// clamped so a typo can neither kill recovery nor leave links alive for days.
const resetTokenMinutes = () => {
  const n = Number(config.resetTokenMinutes);
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 5), 1440) : 60;
};

// One-time tokens: 32 random bytes, only the SHA-256 hash is stored, issuing
// a new one supersedes every earlier unused token of the same purpose.
async function newToken(db, userId, purpose, minutes) {
  const raw = crypto.randomBytes(32).toString('base64url');
  await db.query(`UPDATE user_tokens SET used_at=now() WHERE user_id=$1 AND purpose=$2 AND used_at IS NULL`, [userId, purpose]);
  await db.query(`INSERT INTO user_tokens(token_hash, user_id, purpose, expires_at) VALUES ($1,$2,$3, now() + make_interval(mins => $4))`, [sha256(raw), userId, purpose, minutes]);
  return raw;
}
async function useToken(db, raw, purpose) {
  const t = (await db.query(`SELECT * FROM user_tokens WHERE token_hash=$1 AND purpose=$2 FOR UPDATE`, [sha256(String(raw || '')), purpose])).rows[0];
  if (!t || t.used_at || new Date(t.expires_at) <= new Date()) fail(400, 'This link is invalid or has expired.', 'invalid_token');
  await db.query(`UPDATE user_tokens SET used_at=now() WHERE token_hash=$1`, [t.token_hash]);
  return t;
}

async function currentTerms(db = { query }) {
  return (await db.query(`SELECT * FROM affiliate_terms WHERE is_current`)).rows[0] || null;
}

async function newCode(db, prefix) {
  for (let digits = 4; digits <= 6; digits++) {
    for (let i = 0; i < 20; i++) {
      const n = crypto.randomInt(10 ** (digits - 1), 10 ** digits);
      const code = `${prefix}${n}`;
      const hit = (await db.query('SELECT 1 FROM affiliate_codes WHERE upper(code)=upper($1)', [code])).rows[0];
      if (!hit) return code;
    }
  }
  fail(500, 'could not allocate an affiliate code', 'internal');
}

async function setStatusTx(db, profile, to, reason, actorLabel) {
  const from = profile.status;
  await db.query(`UPDATE affiliate_profiles SET status=$2, status_reason=$3, reviewed_by=$4, reviewed_at=now(), updated_at=now() WHERE id=$1`, [profile.id, to, reason, actorLabel]);
  if (profile.user_id) await db.query(`UPDATE users SET status=$2, updated_at=now() WHERE id=$1`, [profile.user_id, to]);
  await db.query(`INSERT INTO affiliate_status_history(profile_id, from_status, to_status, reason, actor_label) VALUES ($1,$2,$3,$4,$5)`, [profile.id, from, to, reason, actorLabel]);
  let code = (await db.query(`SELECT code FROM affiliate_codes WHERE profile_id=$1 AND status='active'`, [profile.id])).rows[0];
  if (to === 'active' && !code) {
    const st = await programSettings(db);
    const c = await newCode(db, st.code_prefix);
    await db.query(`INSERT INTO affiliate_codes(profile_id, code) VALUES ($1,$2)`, [profile.id, c]);
    code = { code: c };
  }
  // A marketer who stops being active releases their UNLOCKED attributions at
  // once (owner 6.126): those visitors may be attributed by another marketer
  // instead of being blocked until the window ends. Attributions already
  // locked to a referral, and the referrals/commissions themselves, stand.
  if (['suspended', 'closed', 'rejected'].includes(to)) {
    await db.query(`UPDATE affiliate_attributions SET status='expired',
        status_reason=$2, updated_at=now()
      WHERE profile_id=$1 AND status='active' AND locked_at IS NULL`,
      [profile.id, `affiliate ${to}: attribution released`]);
  }
  // rejected / closed accounts are signed out; suspended ones keep read-only portal access to their history
  if ((to === 'closed' || to === 'rejected') && profile.user_id) await db.query(`DELETE FROM user_sessions WHERE user_id=$1`, [profile.user_id]);
  await emit(db, `affiliate.${to === 'active' ? (from === 'suspended' || from === 'rejected' ? 'reactivated' : 'approved') : to}`, {
    aggregateType: 'affiliate', aggregateId: profile.id, payload: { profile_id: Number(profile.id), from, to, reason } });
  return code ? code.code : null;
}

// ---------------- public: registration & account recovery ----------------
const REG_FIELDS = ['full_name', 'email', 'password', 'phone', 'phone_country', 'account_type', 'company_name', 'country', 'city', 'channels', 'website', 'social_profiles', 'experience', 'accept_terms', 'accept_privacy', 'lang'];
async function register(input = {}) {
  const lang = input.lang === 'en' ? 'en' : 'ar';
  const en = lang === 'en';
  const st = await programSettings();
  const errors = {};
  const full = clean(input.full_name, 120);
  const email = String(input.email || '').trim().toLowerCase();
  const password = String(input.password || '');
  if (!full || full.length < 3) errors.full_name = en ? 'Enter your full name' : 'أدخل الاسم الكامل';
  if (!FORMATS.email(email) || email.length > 160) errors.email = en ? 'Enter a valid email' : 'أدخل بريدا إلكترونيا صحيحا';
  if (require('../../core/security').passwordProblem(password, email)) errors.password = en ? 'At least 10 characters, not a common password, and not containing your email name' : 'عشرة أحرف على الأقل، ليست كلمة شائعة، ولا تحتوي اسم بريدك';
  // owner 6.26: dialling code chosen from a list (default from the visitor's IP) plus the national number
  const GEO = require('../../core/geo');
  const { parsePhoneNumberFromString } = require('libphonenumber-js/max');
  const dialIso = GEO.isCountry(String(input.phone_country || '').toUpperCase()) ? String(input.phone_country).toUpperCase() : 'SA';
  let phone = String(input.phone || '').replace(/[\s()-]/g, '').replace(/^00/, '+');
  const parsed = phone ? parsePhoneNumberFromString(phone, dialIso) : null;
  if (parsed && parsed.isValid()) phone = parsed.number;
  else errors.phone = en ? 'Enter a valid mobile number for the selected country' : 'أدخل رقم جوال صحيحا للدولة المختارة';
  const countryIso = String(input.country || '').toUpperCase();
  if (!GEO.isCountry(countryIso)) errors.country = en ? 'Choose your country' : 'اختر دولتك';
  const city = clean(input.city, 80);
  if (!city || city.length < 2) errors.city = en ? 'Enter your city' : 'أدخل مدينتك';
  const type = ACCOUNT_TYPES.includes(input.account_type) ? input.account_type : null;
  if (!type || !st.allow_account_types.includes(type)) errors.account_type = en ? 'Choose an account type' : 'اختر نوع الحساب';
  const company = clean(input.company_name, 160);
  if (type && type !== 'individual' && !company) errors.company_name = en ? 'Enter the company name' : 'أدخل اسم الجهة';
  const channels = (Array.isArray(input.channels) ? input.channels : input.channels ? String(input.channels).split(',') : []).map(String).filter(c => CHANNELS.includes(c));
  if (!channels.length) errors.channels = en ? 'Choose at least one channel' : 'اختر قناة واحدة على الأقل';
  const website = clean(input.website, 300);
  if (website && !FORMATS.https(website)) errors.website = en ? 'Use a full https:// address' : 'استخدم رابطا كاملا يبدأ بـ https://';
  const social = (Array.isArray(input.social_profiles) ? input.social_profiles : String(input.social_profiles || '').split(/[\s,]+/)).map(s => String(s).trim()).filter(Boolean).slice(0, 6);
  if (social.some(s => !FORMATS.https(s))) errors.social_profiles = en ? 'Use full https:// links' : 'استخدم روابط كاملة تبدأ بـ https://';
  const yes = (v) => v === true || ['on', 'true', '1', 'yes'].includes(String(v).toLowerCase());
  if (!yes(input.accept_terms)) errors.accept_terms = en ? 'Please accept the program terms' : 'يلزم قبول شروط البرنامج';
  if (!yes(input.accept_privacy)) errors.accept_privacy = en ? 'Please accept the privacy policy' : 'يلزم قبول سياسة الخصوصية';
  const terms = await currentTerms();
  if (!terms) fail(503, en ? 'Registration is not open yet.' : 'التسجيل غير متاح حاليا.', 'registration_closed');
  if (Object.keys(errors).length) fail(422, en ? 'Please check the highlighted fields.' : 'راجع الحقول المحددة.', 'invalid_registration', { fields: errors });

  const existing = (await query(`SELECT u.*, EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role_key='affiliate') AS is_aff FROM users u WHERE lower(email)=$1`, [email])).rows[0];
  if (existing) {
    // Same answer whether or not the address exists (no account discovery). An
    // unverified applicant gets a fresh verification link.
    if (existing.is_aff && !existing.email_verified_at) {
      const raw = await tx((db) => newToken(db, existing.id, 'verify_email', 48 * 60));
      await mail(email, lang, en ? 'Confirm your email' : 'تأكيد بريدك الإلكتروني', [en ? 'Confirm your email to continue your NX affiliate application.' : 'أكّد بريدك الإلكتروني لاستكمال طلب الانضمام لبرنامج NX للتسويق بالعمولة.'],
        { label: en ? 'Confirm email' : 'تأكيد البريد', url: `${siteUrl()}/affiliate/verify?token=${raw}` });
    }
    return { ok: true };
  }
  const pw = await hashPassword(password);
  const raw = await tx(async (db) => {
    const u = (await db.query(`INSERT INTO users(email, full_name, password_hash, phone, lang, status) VALUES ($1,$2,$3,$4,$5,'pending_verification') RETURNING id`, [email, full, pw, phone, lang])).rows[0];
    await db.query(`INSERT INTO user_roles(user_id, role_key) VALUES ($1,'affiliate')`, [u.id]);
    const p = (await db.query(`INSERT INTO affiliate_profiles(user_id, display_name, status, account_type, company_name, country, city, phone, website, channels, social_profiles, experience, lang, terms_version, terms_accepted_at, privacy_accepted_at)
      VALUES ($1,$2,'pending_verification',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13, now(), now()) RETURNING id`,
    [u.id, company && type !== 'individual' ? company : full, type, company, countryIso, city, phone, website, channels, social, clean(input.experience, 1000), lang, terms.version])).rows[0];
    await db.query(`INSERT INTO affiliate_status_history(profile_id, to_status, reason, actor_label) VALUES ($1,'pending_verification','registered','public:register')`, [p.id]);
    await emit(db, 'affiliate.registered', { aggregateType: 'affiliate', aggregateId: p.id, payload: { profile_id: Number(p.id) } });
    return newToken(db, u.id, 'verify_email', 48 * 60);
  });
  await mail(email, lang, en ? 'Confirm your email' : 'تأكيد بريدك الإلكتروني',
    [en ? `Hi ${full}, thanks for applying to the NX affiliate program. Confirm your email to send your application for review.` : `مرحبا ${full}، شكرا لتقديمك على برنامج NX للتسويق بالعمولة. أكّد بريدك الإلكتروني ليصل طلبك للمراجعة.`],
    { label: en ? 'Confirm email' : 'تأكيد البريد', url: `${siteUrl()}/affiliate/verify?token=${raw}` });
  return { ok: true };
}

async function verifyEmail(raw) {
  const st = await programSettings();
  const out = await tx(async (db) => {
    const t = await useToken(db, raw, 'verify_email');
    await db.query(`UPDATE users SET email_verified_at=COALESCE(email_verified_at, now()) WHERE id=$1`, [t.user_id]);
    const p = (await db.query(`SELECT * FROM affiliate_profiles WHERE user_id=$1 FOR UPDATE`, [t.user_id])).rows[0];
    if (!p) fail(400, 'This link is invalid or has expired.', 'invalid_token');
    if (p.status !== 'pending_verification') return { status: p.status, lang: p.lang, userId: t.user_id };
    await setStatusTx(db, p, 'pending_approval', 'email verified', 'public:verify');
    if (st.approval_mode === 'auto') {
      const p2 = (await db.query(`SELECT * FROM affiliate_profiles WHERE id=$1`, [p.id])).rows[0];
      const code = await setStatusTx(db, p2, 'active', 'auto-approved (program setting)', 'system:auto-approve');
      return { status: 'active', code, lang: p.lang, userId: t.user_id };
    }
    return { status: 'pending_approval', lang: p.lang, userId: t.user_id };
  });
  return out;
}

// The confirmation link proves the applicant owns the mailbox, so it also signs them in and the
// dashboard opens straight away (owner 6.24). Only statuses that may sign in get a session.
async function signInFromVerify(userId, ip, ua) {
  const users = require('../../core/users');
  const u = (await query('SELECT * FROM users WHERE id=$1', [userId])).rows[0];
  if (!u || !u.email_verified_at || !users.AFFILIATE_LOGIN_STATUSES.includes(u.status)) return null;
  return tx(async (db) => {
    const token = await users.newSession(db, u, 'affiliate', ip, ua);
    await audit(db, { type: 'user', id: String(u.id), label: u.email, channel: 'affiliate' }, 'auth.login', { entityType: 'user', entityId: u.id, meta: { scope: 'affiliate', via: 'email_verification_link' } });
    return token;
  });
}

// Sends a new confirmation link to an unverified applicant. Same answer for every address
// (no account discovery); rate-limited at the route.
async function resendVerification(email, lang = 'ar') {
  const en = lang === 'en';
  const e = String(email || '').trim().toLowerCase();
  if (!FORMATS.email(e)) return { ok: true };
  const u = (await query(`SELECT u.* FROM users u JOIN user_roles r ON r.user_id=u.id AND r.role_key='affiliate' WHERE lower(u.email)=$1 AND u.email_verified_at IS NULL`, [e])).rows[0];
  if (!u) return { ok: true };
  const raw = await tx((db) => newToken(db, u.id, 'verify_email', 48 * 60));
  await mail(e, u.lang || lang, en ? 'Confirm your email' : 'تأكيد بريدك الإلكتروني', [en ? 'Confirm your email to continue your NX affiliate application.' : 'أكّد بريدك الإلكتروني لاستكمال طلب الانضمام لبرنامج NX للتسويق بالعمولة.'],
    { label: en ? 'Confirm email' : 'تأكيد البريد', url: `${siteUrl()}/affiliate/verify?token=${raw}` });
  return { ok: true };
}

// Forgot password (owner 6.122). The answer is identical for every address
// (unknown, unverified, rejected, closed, throttled): no account discovery.
// Only accounts that may sign in (email confirmed, pending/active/suspended)
// get a link. Per-account throttle on top of the route's per-IP limiter: at
// most one link a minute and three an hour, so nobody can flood a marketer's
// inbox or keep invalidating the link they are about to use. A throttled
// request sends nothing and leaves the previous link alive.
async function requestReset(email, lang = 'ar') {
  const e = String(email || '').trim().toLowerCase();
  if (!FORMATS.email(e)) return { ok: true };
  const u = (await query(`SELECT u.* FROM users u JOIN user_roles r ON r.user_id=u.id AND r.role_key='affiliate'
    WHERE lower(u.email)=$1 AND u.email_verified_at IS NOT NULL AND u.status IN ('pending_approval','active','suspended')`, [e])).rows[0];
  if (!u) return { ok: true };
  const minutes = resetTokenMinutes();
  const raw = await tx(async (db) => {
    await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [u.id]);
    const recent = (await db.query(`SELECT count(*) FILTER (WHERE created_at > now() - interval '1 minute')::int AS last_minute,
        count(*) FILTER (WHERE created_at > now() - interval '1 hour')::int AS last_hour
      FROM user_tokens WHERE user_id=$1 AND purpose='reset_password'`, [u.id])).rows[0];
    if (recent.last_minute >= 1 || recent.last_hour >= 3) return null;
    const token = await newToken(db, u.id, 'reset_password', minutes);
    await audit(db, { type: 'user', id: String(u.id), label: u.email, channel: 'affiliate' },
      'auth.password_reset_requested', { entityType: 'user', entityId: u.id, meta: { expires_minutes: minutes } });
    return token;
  });
  if (!raw) return { ok: true };
  const en = (u.lang || lang) === 'en';
  const url = `${siteUrl()}/affiliate/reset?token=${raw}${en ? '&lang=en' : ''}`;
  const m = mailer.passwordResetMail({ lang: en ? 'en' : 'ar', name: u.full_name, url, minutes,
    site: siteUrl(), logo: `${siteUrl()}/assets/images/logo.png` });
  await mailer.send({ to: u.email, subject: m.subject, html: m.html, text: m.text });
  return { ok: true };   // same answer for every address
}
// The token is checked and consumed inside the transaction that changes the
// password: single use even under concurrent submits, expired or superseded
// links refused, a weak or reused password does not burn the link. Success
// ends every session and every other reset link, and is audited.
async function resetPassword(raw, password, lang = 'ar') {
  const en = lang === 'en';
  const invalid = () => fail(400, en ? 'This link is invalid or has expired. Request a new one.' : 'هذا الرابط غير صالح أو منتهي. اطلب رابطًا جديدًا.', 'invalid_token');
  if (!raw || String(raw).length > 200) invalid();
  const pw = await hashPassword(String(password || ''));
  await tx(async (db) => {
    const t = (await db.query(`SELECT * FROM user_tokens WHERE token_hash=$1 AND purpose='reset_password' FOR UPDATE`,
      [sha256(String(raw))])).rows[0];
    if (!t || t.used_at || new Date(t.expires_at) <= new Date()) invalid();
    const u = (await db.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [t.user_id])).rows[0];
    if (!u || u.status === 'closed') invalid();
    const problem = require('../../core/security').passwordProblem(password, u.email);
    if (problem) fail(422, problem, 'weak_password');
    if (await verifyPassword(String(password), u.password_hash))
      fail(422, en ? 'Choose a password you have not used here.' : 'اختر كلمة مرور لم تستخدمها هنا من قبل.', 'weak_password');
    await db.query(`UPDATE user_tokens SET used_at=now() WHERE user_id=$1 AND purpose='reset_password' AND used_at IS NULL`, [u.id]);
    await db.query(`UPDATE users SET password_hash=$2, password_changed_at=now(), failed_logins=0, locked_until=NULL, updated_at=now() WHERE id=$1`, [u.id, pw]);
    const ended = await db.query(`DELETE FROM user_sessions WHERE user_id=$1`, [u.id]);
    await audit(db, { type: 'user', id: String(u.id), label: u.email, channel: 'affiliate' },
      'auth.password_reset', { entityType: 'user', entityId: u.id, meta: { sessions_ended: ended.rowCount } });
  });
  return { ok: true };
}

// ---------------- shared stats ----------------
async function profileStats(profileId, { days = 90 } = {}) {
  const d = Math.min(Math.max(parseInt(days, 10) || 90, 1), 730);
  const tp = (await query(`SELECT count(*)::int AS clicks, count(DISTINCT visitor_id)::int AS visitors FROM attribution_touchpoints
    WHERE profile_id=$1 AND outcome IN ('attributed','repeat','kept_existing') AND at > now() - make_interval(days => $2)`, [profileId, d])).rows[0];
  const active = (await query(`SELECT count(*)::int AS n FROM affiliate_attributions WHERE profile_id=$1 AND status='active'`, [profileId])).rows[0].n;
  const ref = (await query(`SELECT count(*) FILTER (WHERE status NOT IN ('rejected','cancelled','reversed'))::int AS leads,
      count(*) FILTER (WHERE status='successful')::int AS successful, count(*) FILTER (WHERE status IN ('qualified','in_progress','awaiting_payment'))::int AS in_progress
    FROM referrals WHERE profile_id=$1 AND created_at > now() - make_interval(days => $2)`, [profileId, d])).rows[0];
  return { days: d, clicks: tp.clicks, unique_visitors: tp.visitors, active_attributions: active, interested_leads: ref.leads, referrals_in_progress: ref.in_progress,
    successful_referrals: ref.successful, conversion_rate: tp.visitors ? Math.round((ref.leads / tp.visitors) * 1000) / 10 : 0,
    // commission balances come from the append-only ledger (all time, per currency): pending / approved / payable / paid / reversed
    commissions: await require('../finance/service').balances({ query }, profileId) };
}
async function pageBreakdown(profileId, days = 90) {
  const { rows } = await query(`SELECT p.id, p.slug, COALESCE(NULLIF(btrim(p.service_name),''), p.internal_name) AS title,
      (SELECT count(*)::int FROM attribution_touchpoints t WHERE t.profile_id=$1 AND t.page_id=p.id AND t.outcome IN ('attributed','repeat','kept_existing') AND t.at > now() - make_interval(days => $2)) AS clicks,
      (SELECT count(*)::int FROM referrals r JOIN hub_leads l ON l.id=r.lead_id WHERE r.profile_id=$1 AND l.page_id=p.id AND r.status NOT IN ('rejected','cancelled','reversed') AND r.created_at > now() - make_interval(days => $2)) AS leads
    FROM landing_pages p WHERE p.status IN ('published','expired') ORDER BY p.published_at DESC`, [profileId, days]);
  return rows.filter(r => r.clicks || r.leads).map(r => ({ page_id: Number(r.id), slug: r.slug, title: r.title, clicks: r.clicks, leads: r.leads }));
}

// ---------------- admin ----------------
const presentProfile = (p) => ({
  id: Number(p.id), user_id: p.user_id && Number(p.user_id), display_name: p.display_name, email: p.email || null, phone: p.phone, status: p.status, status_reason: p.status_reason,
  code: p.code || null, account_type: p.account_type, company_name: p.company_name, country: p.country, city: p.city || null, website: p.website, channels: p.channels, social_profiles: p.social_profiles,
  experience: p.experience, lang: p.lang, terms_version: p.terms_version, terms_accepted_at: p.terms_accepted_at, email_verified: !!p.email_verified_at,
  reviewed_by: p.reviewed_by, reviewed_at: p.reviewed_at, created_at: p.created_at,
  ...(p.referrals != null ? { referrals: Number(p.referrals), clicks: Number(p.clicks) } : {}),
});
const PROFILE_SELECT = `SELECT p.*, u.email, u.email_verified_at, (SELECT code FROM affiliate_codes c WHERE c.profile_id=p.id AND c.status='active') AS code
  FROM affiliate_profiles p LEFT JOIN users u ON u.id=p.user_id`;
async function listAffiliates(actor, f = {}) {
  requirePerm(actor, 'affiliates.read');
  const args = []; const where = [];
  if (f.status && STATUSES.includes(f.status)) { args.push(f.status); where.push(`p.status=$${args.length}`); }
  if (f.q) { args.push(`%${String(f.q).slice(0, 80)}%`); const i = args.length; where.push(`(p.display_name ILIKE $${i} OR u.email ILIKE $${i} OR p.company_name ILIKE $${i} OR EXISTS (SELECT 1 FROM affiliate_codes c WHERE c.profile_id=p.id AND c.code ILIKE $${i}))`); }
  const sql = `SELECT p.*, u.email, u.email_verified_at, (SELECT code FROM affiliate_codes c WHERE c.profile_id=p.id AND c.status='active') AS code,
      (SELECT count(*) FROM referrals r WHERE r.profile_id=p.id) AS referrals,
      (SELECT count(*) FROM attribution_touchpoints t WHERE t.profile_id=p.id AND t.outcome IN ('attributed','repeat','kept_existing')) AS clicks
    FROM affiliate_profiles p LEFT JOIN users u ON u.id=p.user_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.created_at DESC LIMIT 500`;
  const items = (await query(sql, args)).rows.map(presentProfile);
  const counts = (await query(`SELECT status, count(*)::int AS n FROM affiliate_profiles GROUP BY status`)).rows;
  return { items, counts: Object.fromEntries(counts.map(c => [c.status, c.n])) };
}
async function profileRow(db, ref) {
  const p = (await db.query(`${PROFILE_SELECT} WHERE p.id::text=$1 OR EXISTS (SELECT 1 FROM affiliate_codes c WHERE c.profile_id=p.id AND upper(c.code)=upper($1))`, [String(ref)])).rows[0];
  if (!p) fail(404, 'affiliate not found', 'not_found');
  return p;
}
async function getAffiliate(actor, ref) {
  requirePerm(actor, 'affiliates.read');
  const p = await profileRow({ query }, ref);
  const codes = (await query(`SELECT code, status, created_at FROM affiliate_codes WHERE profile_id=$1 ORDER BY created_at`, [p.id])).rows;
  const history = (await query(`SELECT at, from_status, to_status, reason, actor_label FROM affiliate_status_history WHERE profile_id=$1 ORDER BY at, id`, [p.id])).rows;
  const referrals = (await query(`SELECT r.id, r.status, r.status_reason, r.created_at, r.policy_version, l.ref_code, l.id AS lead_id, l.interest, pg.slug
    FROM referrals r JOIN hub_leads l ON l.id=r.lead_id LEFT JOIN landing_pages pg ON pg.id=l.page_id WHERE r.profile_id=$1 ORDER BY r.created_at DESC LIMIT 200`, [p.id])).rows;
  const touches = (await query(`SELECT outcome, count(*)::int AS n FROM attribution_touchpoints WHERE profile_id=$1 GROUP BY outcome`, [p.id])).rows;
  return { ...presentProfile(p), codes, history, stats: await profileStats(p.id), pages: await pageBreakdown(p.id),
    touch_outcomes: Object.fromEntries(touches.map(t => [t.outcome, t.n])),
    referrals: referrals.map(r => ({ id: Number(r.id), status: r.status, status_reason: r.status_reason, created_at: r.created_at, policy_version: r.policy_version, lead_id: Number(r.lead_id), lead_ref: r.ref_code, interest: r.interest, page_slug: r.slug })) };
}
async function setAffiliateStatus(actor, ref, { status, reason } = {}) {
  requirePerm(actor, 'affiliates.manage');
  if (!STATUSES.includes(status)) fail(400, `status must be one of ${STATUSES.join(', ')}`, 'bad_request');
  const why = clean(reason, 500);
  if (['rejected', 'suspended', 'closed'].includes(status) && !why) fail(400, 'a reason is required', 'bad_request');
  const out = await tx(async (db) => {
    const p = await profileRow(db, ref);
    await db.query('SELECT id FROM affiliate_profiles WHERE id=$1 FOR UPDATE', [p.id]);
    if (!TRANSITIONS[p.status].includes(status)) fail(409, `cannot change ${p.status} → ${status}`, 'conflict');
    const code = await setStatusTx(db, p, status, why, actor.label);
    await audit(db, actor, 'affiliate.status', { entityType: 'affiliate', entityId: p.id, before: { status: p.status }, after: { status, reason: why, code } });
    return { p, code };
  });
  const { p, code } = out;
  if (p.email && ['active', 'rejected', 'suspended', 'closed'].includes(status)) {
    const en = p.lang === 'en';
    const msgs = {
      active: [en ? 'Your NX affiliate account is active' : 'تم تفعيل حسابك في برنامج NX للتسويق بالعمولة',
        [en ? `Your referral code is ${code}. Sign in to get your links for every eligible landing page.` : `كود الإحالة الخاص بك هو ${code}. سجّل الدخول لتحصل على روابطك لكل صفحات الهبوط المتاحة للتسويق.`]],
      rejected: [en ? 'Your NX affiliate application' : 'طلبك في برنامج NX للتسويق بالعمولة', [en ? 'We reviewed your application and cannot approve it at this time.' : 'راجعنا طلبك ولا يمكننا الموافقة عليه حاليا.', why || '']],
      closed: [en ? 'Your NX affiliate account is closed' : 'تم إغلاق حسابك في برنامج NX للتسويق بالعمولة', [en ? 'Your affiliate account has been closed. Past referrals and earned commissions are kept in our records; contact us about any amount due to you.' : 'أُغلق حسابك في برنامج التسويق بالعمولة. إحالاتك السابقة وعمولاتك المستحقة محفوظة في سجلاتنا، وتواصل معنا بشأن أي مبلغ مستحق لك.', why || '']],
      suspended: [en ? 'Your NX affiliate account is suspended' : 'تم إيقاف حسابك في برنامج NX للتسويق بالعمولة', [en ? 'New visits through your links are not attributed while the account is suspended. Your past referrals are kept.' : 'لا تُنسب الزيارات الجديدة عبر روابطك خلال الإيقاف، وتبقى إحالاتك السابقة محفوظة.', why || '']],
    }[status];
    await mail(p.email, p.lang, msgs[0], msgs[1].filter(Boolean), status === 'active' ? { label: en ? 'Open the affiliate portal' : 'دخول بوابة المسوقين', url: `${siteUrl()}/affiliate/login` } : null);
  }
  return getAffiliate(actor, p.id);
}
async function changeCode(actor, ref, { code } = {}) {
  requirePerm(actor, 'affiliates.manage');
  const c = String(code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(c) || c.length < 4 || c.length > 24) fail(400, 'code: 4–24 letters/digits with optional hyphens, e.g. NX-A1048', 'bad_request');
  const id = await tx(async (db) => {
    const p = await profileRow(db, ref);
    if (p.status !== 'active') fail(409, 'only active affiliates have a code', 'conflict');
    const exists = (await db.query('SELECT profile_id FROM affiliate_codes WHERE upper(code)=$1', [c])).rows[0];
    if (exists) fail(409, 'this code is already used (codes are never reused)', 'conflict');
    // the old code stays valid as an alias: published links and past referrals keep working (§36)
    await db.query(`UPDATE affiliate_codes SET status='alias' WHERE profile_id=$1 AND status='active'`, [p.id]);
    await db.query(`INSERT INTO affiliate_codes(profile_id, code) VALUES ($1,$2)`, [p.id, c]);
    await audit(db, actor, 'affiliate.code_change', { entityType: 'affiliate', entityId: p.id, before: { code: p.code }, after: { code: c } });
    return p.id;
  });
  return getAffiliate(actor, id);
}
async function retireCode(actor, ref, { code } = {}) {
  requirePerm(actor, 'affiliates.manage');
  await tx(async (db) => {
    const p = await profileRow(db, ref);
    const r = await db.query(`UPDATE affiliate_codes SET status='retired' WHERE profile_id=$1 AND upper(code)=upper($2) AND status='alias' RETURNING code`, [p.id, String(code || '')]);
    if (!r.rows[0]) fail(400, 'only an alias (old) code can be retired', 'bad_request');
    await audit(db, actor, 'affiliate.code_retire', { entityType: 'affiliate', entityId: p.id, after: { code: r.rows[0].code } });
  });
  return getAffiliate(actor, ref);
}

async function listReferrals(actor, f = {}) {
  requirePerm(actor, 'referrals.read');
  const args = []; const where = [];
  if (f.status) { args.push(String(f.status)); where.push(`r.status=$${args.length}`); }
  if (f.affiliate) { args.push(String(f.affiliate)); where.push(`(r.profile_id::text=$${args.length} OR EXISTS (SELECT 1 FROM affiliate_codes c WHERE c.profile_id=r.profile_id AND upper(c.code)=upper($${args.length})))`); }
  const { rows } = await query(`SELECT r.*, ap.display_name, l.ref_code, l.interest, l.status AS lead_status, pg.slug
    FROM referrals r JOIN affiliate_profiles ap ON ap.id=r.profile_id JOIN hub_leads l ON l.id=r.lead_id LEFT JOIN landing_pages pg ON pg.id=l.page_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY r.created_at DESC LIMIT 500`, args);
  return { items: rows.map(r => ({ id: Number(r.id), status: r.status, status_reason: r.status_reason, affiliate_id: Number(r.profile_id), affiliate_name: r.display_name,
    lead_id: Number(r.lead_id), lead_ref: r.ref_code, lead_status: r.lead_status, interest: r.interest, page_slug: r.slug, policy_version: r.policy_version,
    locked_at: r.locked_at, opportunity_id: r.opportunity_id && Number(r.opportunity_id), created_at: r.created_at })) };
}
// Admin resolves disputes / reviews (§42 admin handling). Never sets successful (needs payment, M6).
// Transition matrix (owner 6.126): review may move a referral forward through
// the open stages or close it, and may reopen a closed referral back to an
// open stage for a second look — but never backwards between open stages
// (that would rewrite sales history), and never out of successful/reversed/
// awaiting_payment, which change only through payments/invoices.
const REVIEW_TARGETS = ['interested_lead', 'qualified', 'in_progress', 'rejected', 'cancelled'];
const REVIEW_MATRIX = {
  under_review: REVIEW_TARGETS,
  interested_lead: ['qualified', 'in_progress', 'rejected', 'cancelled'],
  qualified: ['in_progress', 'rejected', 'cancelled'],
  in_progress: ['rejected', 'cancelled'],
  rejected: ['interested_lead', 'qualified', 'in_progress'],
  cancelled: ['interested_lead', 'qualified', 'in_progress'],
};
async function reviewReferral(actor, id, { status, reason } = {}) {
  requirePerm(actor, 'referrals.manage');
  if (!REVIEW_TARGETS.includes(status)) fail(400, `status must be one of ${REVIEW_TARGETS.join(', ')} (successful needs a confirmed payment)`, 'bad_request');
  const why = clean(reason, 500);
  if (!why) fail(400, 'a reason is required', 'bad_request');
  await tx(async (db) => {
    const r = (await db.query('SELECT * FROM referrals WHERE id=$1 FOR UPDATE', [Number(id)])).rows[0];
    if (!r) fail(404, 'referral not found', 'not_found');
    if (['successful', 'reversed', 'awaiting_payment'].includes(r.status)) fail(409, `referral is ${r.status}; change it through payments`, 'conflict');
    if (r.status !== status && !(REVIEW_MATRIX[r.status] || []).includes(status))
      fail(409, `referral cannot move ${r.status} → ${status} in review`, 'conflict');
    await db.query(`UPDATE referrals SET status=$2, status_reason=$3, updated_at=now() WHERE id=$1`, [r.id, status, why]);
    await db.query(`INSERT INTO lead_activities(lead_id, actor_label, kind, body, data) VALUES ($1,$2,'referral',$3,$4)`, [r.lead_id, actor.label, `مراجعة الإحالة: ${r.status} ← ${status}`, { referral_id: Number(r.id), reason: why }]);
    await audit(db, actor, 'referral.review', { entityType: 'referral', entityId: r.id, before: { status: r.status }, after: { status, reason: why } });
  });
  return (await listReferrals(actor, {})).items.find(x => x.id === Number(id));
}

async function getProgram(actor) {
  requirePerm(actor, 'affiliates.read');
  const terms = (await query(`SELECT version, is_current, created_by, created_at, lang_ar, lang_en, contract_ar, contract_en FROM affiliate_terms ORDER BY created_at DESC`)).rows;
  const ct = require('./contract-template');
  return { settings: await programSettings(), page: await getSetting({ query }, 'affiliate_page'), terms, channels: CHANNELS,
    contract_defaults: { ar: ct.CONTRACT_AR, en: ct.CONTRACT_EN } };
}
async function updateProgram(actor, input = {}) {
  requirePerm(actor, 'settings.manage');
  const cur = await programSettings();
  const next = { ...cur };
  if (input.approval_mode !== undefined) {
    if (!['manual', 'auto'].includes(input.approval_mode)) fail(400, 'approval_mode must be manual or auto', 'bad_request');
    next.approval_mode = input.approval_mode;
  }
  if (input.allow_account_types !== undefined) {
    const t = (input.allow_account_types || []).filter(x => ACCOUNT_TYPES.includes(x));
    if (!t.length) fail(400, 'at least one account type', 'bad_request');
    next.allow_account_types = t;
  }
  if (input.max_links_per_affiliate !== undefined) {
    const n = Number(input.max_links_per_affiliate);
    if (!Number.isInteger(n) || n < 1 || n > 1000) fail(400, 'max_links_per_affiliate must be 1-1000', 'bad_request');
    next.max_links_per_affiliate = n;
  }
  const PG = require('./page');
  await tx(async (db) => {
    if (input.page !== undefined) {
      const before = await getSetting(db, 'affiliate_page');
      const merged = PG.mergePage(before, input.page);
      const errs = PG.validatePage(merged);
      if (errs.length) fail(400, 'Invalid page content: ' + errs.slice(0, 5).join('; '), 'bad_request');
      await putSetting(db, 'affiliate_page', merged);
      await audit(db, actor, 'affiliate.page_update', { entityType: 'setting', entityId: 'affiliate_page', before, after: merged });
    }
    await putSetting(db, 'hub_affiliate', next);
    await audit(db, actor, 'settings.hub_affiliate', { entityType: 'setting', entityId: 'hub_affiliate', before: cur, after: next });
  });
  require('./page').bump();
  return getProgram(actor);
}
async function publishTerms(actor, { version, lang_ar, lang_en, contract_ar, contract_en } = {}) {
  requirePerm(actor, 'settings.manage');
  const v = String(version || '').trim();
  if (!/^[0-9A-Za-z.-]{1,20}$/.test(v)) fail(400, 'version: e.g. 2 or 2026-01', 'bad_request');
  const ar = cleanText(lang_ar, 40000); const en = cleanText(lang_en, 40000);
  if (!ar || ar.length < 50 || !en || en.length < 50) fail(400, 'Arabic and English terms are required', 'bad_request');
  // Agreement text is versioned with the terms (owner 6.119). Omitted/blank
  // keeps the built-in agreement template; signed snapshots never change.
  const cAr = cleanText(contract_ar, 60000); const cEn = cleanText(contract_en, 60000);
  if ((cAr && cAr.length < 50) || (cEn && cEn.length < 50) || (!!cAr !== !!cEn)) fail(400, 'Arabic and English contract text are both required when editing the contract', 'bad_request');
  await tx(async (db) => {
    if ((await db.query('SELECT 1 FROM affiliate_terms WHERE version=$1', [v])).rows[0]) fail(409, 'this version exists; terms are never edited in place', 'conflict');
    await db.query(`UPDATE affiliate_terms SET is_current=false WHERE is_current`);
    await db.query(`INSERT INTO affiliate_terms(version, lang_ar, lang_en, contract_ar, contract_en, is_current, created_by) VALUES ($1,$2,$3,$4,$5,true,$6)`, [v, ar, en, cAr, cEn, actor.label]);
    await audit(db, actor, 'affiliate.terms_publish', { entityType: 'affiliate_terms', entityId: v, after: { contract_customised: !!cAr } });
  });
  require('./page').bump();
  return getProgram(actor);
}

// ---------------- /affiliate page: draft, preview, publish (MCP and admin) ----------------
// Claude edits a draft (setting affiliate_page_draft); a private preview link renders it with noindex;
// publishing copies it to the live content (setting affiliate_page). The admin form edits live content.
const DRAFT = 'affiliate_page_draft';
const readDraft = async (db) => { const d = await getSetting(db, DRAFT); return d && d.content ? d : null; };
async function getAffiliatePage(actor) {
  requirePerm(actor, 'affiliates.read');
  const PG = require('./page');
  const draft = await readDraft({ query });
  const editable = (L) => { const c = PG.COPY[L]; return { hero_headline: c.headline, hero_subheadline: c.sub,
    sections: { how: { heading: c.how, steps: c.steps.map(([title, text]) => ({ title, text })) }, rules: { heading: c.rules }, promote: { heading: c.promote },
      portal: { heading: c.portal, items: c.portalItems.map(([icon, title, text]) => ({ icon, title, text })) }, commission: { heading: c.commission, default_text: c.commissionDefault },
      faq: { heading: c.faq, default_items: c.faqItems('{days}').map(([q, a]) => ({ q, a })) }, start: { heading: c.final, text: c.finalText } } }; };
  return { live: (await getSetting({ query }, 'affiliate_page')) || {}, draft: draft ? { content: draft.content, updated_by: draft.updated_by, updated_at: draft.updated_at } : null,
    defaults: { ar: editable('ar'), en: editable('en') }, builtin_sections: PG.BUILTIN, custom_section_types: PG.CUSTOM_TYPES,
    urls: { ar: `${siteUrl()}/affiliate/`, en: `${siteUrl()}/affiliate/en/` },
    notes: 'Referral rules (window days, lock, success on confirmed payment, fraud) are generated from live configuration and cannot be rewritten. Commission and payout text must be approved by the management.' };
}
async function updateAffiliatePage(actor, input = {}) {
  requirePerm(actor, 'settings.manage');
  const PG = require('./page');
  return tx(async (db) => {
    const d = await readDraft(db);
    const base = d ? d.content : (await getSetting(db, 'affiliate_page')) || {};
    const merged = PG.mergePage(base, input);
    const errs = PG.validatePage(merged);
    if (errs.length) fail(400, 'Invalid page content: ' + errs.slice(0, 8).join('; '), 'bad_request', { errors: errs });
    await putSetting(db, DRAFT, { content: merged, updated_by: actor.label, updated_at: new Date().toISOString(), previews: (d && d.previews) || [] });
    await audit(db, actor, 'affiliate.page_draft', { entityType: 'setting', entityId: DRAFT, before: d ? d.content : base, after: merged });
    return { draft: merged, status: 'draft', next: 'preview_affiliate_page to review, publish_affiliate_page to go live' };
  });
}
async function previewAffiliatePage(actor, { hours = 168 } = {}) {
  requirePerm(actor, 'affiliates.read');
  return tx(async (db) => {
    const d = await readDraft(db);
    if (!d) fail(409, 'there is no draft; update_affiliate_page first (the live page is at /affiliate/)', 'conflict');
    const token = crypto.randomBytes(24).toString('base64url');
    const exp = new Date(Date.now() + Math.min(Math.max(Number(hours) || 168, 1), 720) * 3600e3).toISOString();
    const previews = [...(d.previews || []).filter(x => x.expires_at > new Date().toISOString()), { hash: sha256(token), expires_at: exp }].slice(-20);
    await putSetting(db, DRAFT, { ...d, previews });
    await audit(db, actor, 'affiliate.page_preview_link', { entityType: 'setting', entityId: DRAFT, after: { expires_at: exp } });
    return { preview_url: { ar: `${siteUrl()}/affiliate/_preview/${token}/`, en: `${siteUrl()}/affiliate/_preview/${token}/en/` }, expires_at: exp, note: 'Private, noindex, shows the current draft.' };
  });
}
async function draftForPreview(token) {
  const d = await readDraft({ query });
  if (!d || !token) return null;
  const h = sha256(String(token)); const now = new Date().toISOString();
  return (d.previews || []).some(x => x.hash === h && x.expires_at > now) ? d.content : null;
}
async function publishAffiliatePage(actor) {
  requirePerm(actor, 'landing.publish');
  requirePerm(actor, 'settings.manage');
  const PG = require('./page');
  const out = await tx(async (db) => {
    const d = await readDraft(db);
    if (!d) fail(409, 'there is no draft to publish', 'conflict');
    const errs = PG.validatePage(d.content);
    if (errs.length) fail(400, 'Invalid page content: ' + errs.slice(0, 8).join('; '), 'bad_request');
    const before = await getSetting(db, 'affiliate_page');
    await putSetting(db, 'affiliate_page', d.content);
    await db.query('DELETE FROM settings WHERE key=$1', [DRAFT]);
    await audit(db, actor, 'affiliate.page_publish', { entityType: 'setting', entityId: 'affiliate_page', before, after: d.content });
    return { status: 'published', urls: { ar: `${siteUrl()}/affiliate/`, en: `${siteUrl()}/affiliate/en/` } };
  });
  PG.bump();
  return out;
}
async function discardAffiliateDraft(actor) {
  requirePerm(actor, 'settings.manage');
  return tx(async (db) => {
    const d = await readDraft(db);
    if (!d) return { status: 'no_draft' };
    await db.query('DELETE FROM settings WHERE key=$1', [DRAFT]);
    await audit(db, actor, 'affiliate.page_draft_discard', { entityType: 'setting', entityId: DRAFT, before: d.content });
    return { status: 'discarded' };
  });
}

// ---------------- portal (the affiliate's own data only) ----------------
async function portalProfile(userId) {
  const p = (await query(`${PROFILE_SELECT} WHERE p.user_id=$1`, [userId])).rows[0];
  if (!p) fail(403, 'not an affiliate account', 'forbidden');
  return p;
}
async function portalMe(userId) {
  const p = await portalProfile(userId);
  const terms = await currentTerms();
  const details = await require('../finance/service').payoutDetailsRow({ query }, p.id);
  const contract = terms ? (await query('SELECT id FROM affiliate_contracts WHERE profile_id=$1 AND terms_version=$2', [p.id, terms.version])).rows[0] : null;
  return { ...presentProfile(p), payout_details_set: !!details, terms_current: terms ? terms.version : null, needs_terms: !!terms && terms.version !== p.terms_version, contract_signed: !!contract };
}
// Wallet & withdrawals (finance module owns the money rules; here we only
// resolve the signed-in affiliate to their own profile).
const portalActor = (userId, p) => ({ type: 'user', id: String(userId), label: `affiliate:${p.id}`, channel: 'affiliate' });
async function portalWallet(userId) {
  const p = await portalProfile(userId);
  return require('../finance/service').portalWallet(p.id, p.status);
}
async function portalSavePayoutDetails(userId, input = {}) {
  const p = await portalProfile(userId);
  const F = require('../finance/service');
  const payout_details = await F.savePayoutDetails(portalActor(userId, p), p.id, input);
  return { payout_details, payout_details_set: true, wallet: await F.portalWallet(p.id, p.status) };
}
async function portalCreateWithdrawal(userId, input = {}) {
  const p = await portalProfile(userId);
  return require('../finance/service').createWithdrawal(portalActor(userId, p), p.id, p.status, input);
}
async function portalCancelWithdrawal(userId, id) {
  const p = await portalProfile(userId);
  return require('../finance/service').cancelWithdrawal(portalActor(userId, p), p.id, id);
}
async function portalOverview(userId, { days } = {}) {
  const p = await portalProfile(userId);
  return { code: p.code, status: p.status, stats: await profileStats(p.id, { days }), pages: await pageBreakdown(p.id, Math.min(Math.max(parseInt(days, 10) || 90, 1), 730)) };
}
// The page's ready-made posts with the partner's own link filled in ({link}, or appended).
function shareKit(kit, link) {
  if (!kit || !link) return null;
  const out = {};
  for (const [k, v] of Object.entries(kit)) {
    if (typeof v !== 'string' || !v.trim()) continue;
    out[k] = k === 'email_subject' ? v : (v.includes('{link}') ? v.split('{link}').join(link) : `${v.trimEnd()}\n${link}`);
  }
  return Object.keys(out).length ? out : null;
}

// Auto-generated marketing kit + materials (owner 6.112): a newly published landing
// page appears in the offers library with ready texts and media derived from its own
// document, no manual affiliate setup. Explicit affiliate.share_kit/assets win.
function generatedShareKit({ lang, title, summary, audience }) {
  const en = lang === 'en';
  const sum = String(summary || '').trim();
  const aud = audience ? String(audience).trim() : '';
  const clip = (txt, max) => txt.length <= max ? txt : txt.slice(0, max - 1).trimEnd() + '…';
  if (en) return {
    whatsapp: `Hello, if you are looking for a solution that truly fits your business, take a look at this from NX: ${title}.${sum ? ' ' + sum : ''} You can request a free consultation here:\n{link}`,
    x: clip(`${title} — from NX Solutions.${sum ? ' ' + sum : ''}`, 240) + '\n{link}',
    tiktok_snap: `Hook (first 3 seconds): "Still running your business the hard way?"\nShow the problem, then the result: ${title}.${sum ? ' ' + sum : ''}\nCaption: ${title} from NX Solutions. Link in bio 👆\n#Business #SaudiArabia #NXSolutions\n{link}`,
    instagram: `${title} ✨\n${sum}\n${aud ? 'For: ' + aud + '\n' : ''}Link in bio, or DM us for details 👇\n{link}\n#Business #Entrepreneurship #SaudiArabia #NXSolutions`,
    other: `${title} — NX Solutions\n${sum}${aud ? '\nFor: ' + aud : ''}\nDetails and a free consultation:\n{link}`,
    linkedin: `${title}\n${sum}${aud ? '\nFor: ' + aud : ''}\nDetails and a free consultation:\n{link}`,
    email_subject: title,
    email_body: `Hello,\n\n${title} from NX Solutions. ${sum}\n\nDetails and a free consultation:\n{link}\n\nBest regards` };
  return {
    whatsapp: `السلام عليكم، إذا كنت تبحث عن حل يناسب أعمالك فعلًا، اطّلع على هذا العرض من NX: ${title}.${sum ? ' ' + sum : ''} يمكنك طلب استشارة مجانية من هنا:\n{link}`,
    x: clip(`${title} — من NX Solutions.${sum ? ' ' + sum : ''}`, 240) + '\n{link}',
    tiktok_snap: `بداية الفيديو (أول 3 ثوانٍ): «لسا تدير أعمالك بالطريقة الصعبة؟»\nاعرض المشكلة ثم النتيجة: ${title}.${sum ? ' ' + sum : ''}\nوصف المنشور: ${title} من NX Solutions. الرابط في البايو 👆\n#أعمال #ريادة_أعمال #السعودية #NX\n{link}`,
    instagram: `${title} ✨\n${sum}\n${aud ? 'الفئة المستهدفة: ' + aud + '\n' : ''}الرابط في البايو، أو راسلنا للتفاصيل 👇\n{link}\n#أعمال #ريادة_أعمال #السعودية #NX`,
    other: `${title} — NX Solutions\n${sum}${aud ? '\nالفئة المستهدفة: ' + aud : ''}\nالتفاصيل وطلب استشارة مجانية:\n{link}`,
    linkedin: `${title}\n${sum}${aud ? '\nالفئة المستهدفة: ' + aud : ''}\nالتفاصيل وطلب استشارة مجانية:\n{link}`,
    email_subject: title,
    email_body: `السلام عليكم،\n\n${title} من NX Solutions. ${sum}\n\nالتفاصيل وطلب استشارة مجانية:\n{link}\n\nمع التحية` };
}
function deriveAssets(doc, lang) {
  const en = lang === 'en'; const out = []; const seen = new Set();
  const add = (src, label, kind) => { if (typeof src === 'string' && /^https?:\/\//.test(src) && !seen.has(src)) { seen.add(src); out.push({ src, label, kind: kind || (/\.(mp4|webm)(\?|$)/i.test(src) ? 'video' : 'image') }); } };
  const card = doc.card || {}; const social = doc.social || {};
  add(social.image, en ? 'Share image (OG)' : 'صورة المشاركة', 'image');
  add(card.cover, en ? 'Offer cover' : 'غلاف العرض', 'image');
  const walk = (v) => { if (!v || out.length >= 8) return;
    if (typeof v === 'string') { if (/\.(mp4|webm)(\?|$)/i.test(v)) add(v, en ? 'Offer video' : 'فيديو العرض', 'video'); return; }
    if (Array.isArray(v)) return v.forEach(walk);
    if (typeof v === 'object') Object.values(v).forEach(walk); };
  walk(doc.sections || []);
  return out;
}
// The portal language is the one language switch (owner 6.122): when a
// language is requested, items are only that language's offers, so an
// English portal never renders an Arabic offer (or vice versa). `pairs`
// maps an other-language slug/page id to its pair in the requested
// language, so a deep link kept across a header language switch opens the
// converted offer instead of the mixed-language one. No language (internal
// link creation) returns every eligible offer.
async function portalLibrary(userId, lang = null) {
  const wanted = lang === 'en' ? 'en' : lang === 'ar' ? 'ar' : null;
  const p = await portalProfile(userId);
  const { rows } = await query(`SELECT p.id, p.slug, p.lang, p.expires_at, p.published_snapshot AS doc, p.internal_name, p.service_name, c.name_ar, c.name_en
    FROM landing_pages p LEFT JOIN landing_categories c ON c.id=p.category_id
    WHERE p.status='published' AND p.visibility='public' AND (p.expires_at IS NULL OR p.expires_at > now()) ORDER BY p.priority DESC, p.published_at DESC`);
  const now = Date.now();
  const stats = new Map((await pageBreakdown(p.id, 90)).map(s => [s.page_id, s]));
  // restricted pages (§38): listed only for their chosen groups / affiliates
  const acc = (await query(`SELECT x.page_id, bool_or(x.profile_id = $1 OR m.profile_id IS NOT NULL) AS ok FROM page_affiliate_access x
    LEFT JOIN affiliate_group_members m ON m.group_id = x.group_id AND m.profile_id = $1 GROUP BY x.page_id`, [p.id])).rows;
  const restricted = new Set(acc.map(x => Number(x.page_id))); const allowed = new Set(acc.filter(x => x.ok).map(x => Number(x.page_id)));
  const F = require('../finance/service');
  const items = [];
  const bySlug = new Map(rows.map(r => [r.slug, r]));
  const eligible = rows.filter((r) => {
    const a = (r.doc || {}).affiliate || {};
    if (a.enabled === false) return false;
    if (a.eligible_from && Date.parse(a.eligible_from) > now) return false;
    if (a.eligible_until && Date.parse(a.eligible_until) < now) return false;
    if (restricted.has(Number(r.id)) && !allowed.has(Number(r.id))) return false;
    return true;
  });
  const eligibleSlugs = new Set(eligible.map(r => r.slug));
  const pairs = {};
  if (wanted) for (const r of eligible) {
    if (r.lang === wanted) continue;
    const pairSlug = r.lang === 'en' ? r.slug.replace(/-en$/, '') : `${r.slug}-en`;
    const pair = bySlug.get(pairSlug);
    if (pair && pair.lang === wanted && eligibleSlugs.has(pairSlug)) { pairs[r.slug] = pairSlug; pairs[String(r.id)] = pairSlug; }
  }
  for (const r of eligible) {
    if (wanted && r.lang !== wanted) continue;
    const doc = r.doc || {}; const a = doc.affiliate || {};
    const hero = (doc.sections || []).find(s => s.type === 'hero');
    const card = doc.card || {};
    const url = `${siteUrl()}/landing/${r.slug}/`;
    const pairSlug = r.lang === 'en' ? r.slug.replace(/-en$/, '') : `${r.slug}-en`;
    const pair = bySlug.get(pairSlug);
    const commParts = await F.pageCommissionParts(p.id, Number(r.id), wanted || r.lang);
    items.push({ page_id: Number(r.id), slug: r.slug, lang: r.lang, pair_slug: pair && pair.lang !== r.lang ? pairSlug : null, title: r.service_name || r.internal_name, service_name: r.service_name || r.internal_name, cover: card.cover || null, cover_alt: card.cover_alt || '',
      summary: card.summary || doc.summary || '', audience: a.audience || (doc.strategy && doc.strategy.icp) || null, category: r.lang === 'en' ? r.name_en : r.name_ar, campaign_type: card.campaign_type_label || null,
      expires_at: r.expires_at, eligible_until: a.eligible_until || null, marketing_notes: a.marketing_notes || null, terms: a.terms || null,
      preview_url: url, affiliate_link: p.code && p.status === 'active' ? `${url}?ref=${encodeURIComponent(p.code)}` : null,
      og_image: (doc.social && doc.social.image) || card.cover || null,
      share_kit: shareKit({ ...generatedShareKit({ lang: r.lang, title: r.service_name || r.internal_name, summary: card.summary || doc.summary || '', audience: a.audience || (doc.strategy && doc.strategy.icp) || null }), ...(a.share_kit || {}) }, p.code && p.status === 'active' ? `${url}?ref=${encodeURIComponent(p.code)}` : null),
      assets: [...(a.assets || []).map(x => ({ src: x.src, label: x.label, kind: x.kind || (/\.(mp4|webm)(\?|$)/i.test(x.src) ? 'video' : 'image') })),
        ...deriveAssets(doc, r.lang).filter(x => !(a.assets || []).some(y => y.src === x.src))],
      commission: await F.pageCommissionInfo(p.id, Number(r.id), wanted || r.lang), commission_headline: commParts.headline, commission_note: commParts.note,
      stats: stats.get(Number(r.id)) || { clicks: 0, leads: 0 } });
  }
  // Site offers (owner 6.152): selected site solution/sector/service pages,
  // same card shape as landing offers; the tracked link is the site page URL
  // carrying the marketer code (attribution stamps the offer, see tracking).
  const SO = require('../site/offers');
  const siteRows = [...(wanted && wanted !== 'ar' ? [] : await SO.portalOffers('ar')),
    ...(wanted && wanted !== 'en' ? [] : await SO.portalOffers('en'))];
  const siteByPath = new Map(siteRows.map(r => [r.path, r]));
  for (const r of siteRows) {
    const url = `${siteUrl()}${r.path}`;
    const link = p.code && p.status === 'active' ? `${url}?ref=${encodeURIComponent(p.code)}` : null;
    const pair = siteByPath.get(SO.pairPath(r.path));
    if (wanted && r.lang !== wanted && pair) { pairs[`site-${r.id}`] = `site-${pair.id}`; continue; }
    if (wanted && r.lang !== wanted) continue;
    const commParts = await F.siteOfferCommissionParts(p.id, r.id, wanted || r.lang);
    const st = (await query(`SELECT
      (SELECT count(*)::int FROM attribution_touchpoints WHERE site_offer_id=$1 AND profile_id=$2 AND outcome IN ('attributed','repeat','kept_existing')) AS clicks,
      (SELECT count(*)::int FROM referrals WHERE site_offer_id=$1 AND profile_id=$2) AS leads`, [r.id, p.id])).rows[0];
    items.push({ page_id: null, site_offer_id: r.id, slug: `site-${r.id}`, lang: r.lang,
      pair_slug: pair && pair.lang !== r.lang ? `site-${pair.id}` : null,
      title: r.service_name, service_name: r.service_name, cover: r.image_url, cover_alt: r.service_name,
      summary: r.summary || '', audience: null, category: r.section_label, campaign_type: null,
      expires_at: null, eligible_until: null, marketing_notes: null, terms: null,
      preview_url: url, affiliate_link: link, og_image: r.image_url,
      share_kit: shareKit(generatedShareKit({ lang: r.lang, title: r.service_name, summary: r.summary || '', audience: null }), link),
      assets: r.image_url ? [{ src: r.image_url, label: r.lang === 'en' ? 'Offer image' : 'صورة العرض', kind: 'image' }] : [],
      commission: await F.siteOfferCommissionInfo(p.id, r.id, wanted || r.lang),
      commission_headline: commParts.headline, commission_note: commParts.note,
      stats: { clicks: st.clicks, leads: st.leads } });
  }
  return { code: p.code, status: p.status, lang: wanted, items, pairs };
}
// Self-service short links (§40): only for pages in the affiliate's own library, always
// carrying the affiliate's current code. Created through the tracking service so /go,
// bots, history and stats behave exactly like admin links.
async function portalLinks(userId) {
  const p = await portalProfile(userId);
  const T = require('../tracking/service');
  const { rows } = await query(`SELECT l.id FROM tracking_links l JOIN affiliate_codes c ON c.id=l.affiliate_code_id
    WHERE c.profile_id=$1 AND l.status <> 'archived' ORDER BY l.created_at DESC LIMIT 200`, [p.id]);
  const sys = require('../../core/actor').systemActor(`affiliate:${p.id}`);
  const items = [];
  const bySlug = new Map(rows.map(r => [r.slug, r]));
  for (const r of rows) { const l = await T.getLink(sys, r.id); delete l.history; delete l.created_by; items.push(l); }
  return { items };
}
async function portalCreateLink(userId, input = {}) {
  const p = await portalProfile(userId);
  if (p.status !== 'active' || !p.code) fail(403, 'Your account must be active to create links', 'inactive');
  const lib = await portalLibrary(userId);
  const page = input.site_offer_id
    ? lib.items.find(x => x.site_offer_id === Number(input.site_offer_id))
    : lib.items.find(x => x.page_id === Number(input.page_id));
  if (!page) fail(422, 'This page is not open to affiliates', 'bad_request');
  const st = await programSettings();
  const n = Number((await query(`SELECT count(*) FROM tracking_links l JOIN affiliate_codes c ON c.id=l.affiliate_code_id WHERE c.profile_id=$1 AND l.status='active'`, [p.id])).rows[0].count);
  if (n >= st.max_links_per_affiliate) fail(422, `You can keep up to ${st.max_links_per_affiliate} active links. Pause one first.`, 'limit');
  const channel = CHANNELS.includes(input.channel) ? input.channel : null;
  const label = clean(input.name, 120) || `${page.slug}${channel ? ' · ' + channel : ''}`;
  const params = { utm_source: 'affiliate', utm_medium: channel || 'referral',
    utm_campaign: page.site_offer_id ? `site-offer-${page.site_offer_id}` : require('../landing/slug').campaignKey(page) };
  const T = require('../tracking/service');
  const l = await T.createLink(require('../../core/actor').systemActor(`affiliate:${p.id}`),
    { name: label, page: page.page_id, site_offer_id: page.site_offer_id || null, affiliate_code: p.code, params, channel });
  delete l.created_by; return l;
}
async function portalSetLinkStatus(userId, linkId, status) {
  const p = await portalProfile(userId);
  if (!['active', 'paused'].includes(status)) fail(400, 'status must be active or paused', 'bad_request');
  const own = (await query(`SELECT l.id FROM tracking_links l JOIN affiliate_codes c ON c.id=l.affiliate_code_id WHERE l.id=$1 AND c.profile_id=$2`, [Number(linkId) || 0, p.id])).rows[0];
  if (!own) fail(404, 'link not found', 'not_found');
  if (status === 'active' && p.status !== 'active') fail(403, 'Your account must be active', 'inactive');
  const T = require('../tracking/service');
  const l = await T.updateLink(require('../../core/actor').systemActor(`affiliate:${p.id}`), own.id, { status });
  delete l.created_by; return l;
}
// ---------- groups and per-page audience (§38) ----------
async function listGroups(actor) {
  requirePerm(actor, 'affiliates.read');
  const { rows } = await query(`SELECT g.*, array_remove(array_agg(m.profile_id ORDER BY m.profile_id), NULL) AS members FROM affiliate_groups g
    LEFT JOIN affiliate_group_members m ON m.group_id=g.id GROUP BY g.id ORDER BY g.name`);
  return { items: rows.map(g => ({ id: Number(g.id), key: g.key, name: g.name, members: g.members.map(Number), created_at: g.created_at })) };
}
async function saveGroup(actor, input = {}) {
  requirePerm(actor, 'affiliates.manage');
  const name = clean(input.name, 80); if (!name) fail(400, 'name is required', 'bad_request');
  const key = String(input.key || '').trim().toLowerCase();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(key)) fail(400, 'key must be lowercase letters, digits and dashes', 'bad_request');
  const members = [...new Set((input.members || []).map(Number).filter(Number.isInteger))];
  return tx(async (db) => {
    if (members.length) { const n = Number((await db.query('SELECT count(*) FROM affiliate_profiles WHERE id = ANY($1::bigint[])', [members])).rows[0].count); if (n !== members.length) fail(400, 'unknown affiliate in members', 'bad_request'); }
    const g = (await db.query(`INSERT INTO affiliate_groups(key, name) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET name=EXCLUDED.name RETURNING id`, [key, name])).rows[0];
    const before = (await db.query('SELECT profile_id FROM affiliate_group_members WHERE group_id=$1', [g.id])).rows.map(r => Number(r.profile_id));
    await db.query('DELETE FROM affiliate_group_members WHERE group_id=$1', [g.id]);
    for (const m of members) await db.query('INSERT INTO affiliate_group_members(group_id, profile_id) VALUES ($1,$2)', [g.id, m]);
    await audit(db, actor, 'affiliate_group.save', { entityType: 'affiliate_group', entityId: g.id, before: { members: before }, after: { key, name, members } });
    return { id: Number(g.id), key, name, members };
  });
}
async function getPageAudience(actor, pageId) {
  requirePerm(actor, 'affiliates.read');
  const { rows } = await query('SELECT group_id, profile_id FROM page_affiliate_access WHERE page_id=$1', [Number(pageId) || 0]);
  return { page_id: Number(pageId), mode: rows.length ? 'restricted' : 'all', group_ids: rows.filter(r => r.group_id).map(r => Number(r.group_id)), affiliate_ids: rows.filter(r => r.profile_id).map(r => Number(r.profile_id)) };
}
async function setPageAudience(actor, pageId, input = {}) {
  requirePerm(actor, 'affiliates.manage');
  const groups = input.mode === 'all' ? [] : [...new Set((input.group_ids || []).map(Number).filter(Number.isInteger))];
  const profs = input.mode === 'all' ? [] : [...new Set((input.affiliate_ids || []).map(Number).filter(Number.isInteger))];
  if (input.mode === 'restricted' && !groups.length && !profs.length) fail(400, 'choose at least one group or affiliate, or set mode to all', 'bad_request');
  await tx(async (db) => {
    if (!(await db.query('SELECT 1 FROM landing_pages WHERE id=$1', [Number(pageId) || 0])).rows[0]) fail(404, 'page not found', 'not_found');
    const before = await getPageAudience(actor, pageId);
    await db.query('DELETE FROM page_affiliate_access WHERE page_id=$1', [pageId]);
    for (const g of groups) await db.query('INSERT INTO page_affiliate_access(page_id, group_id) VALUES ($1,$2)', [pageId, g]);
    for (const x of profs) await db.query('INSERT INTO page_affiliate_access(page_id, profile_id) VALUES ($1,$2)', [pageId, x]);
    await audit(db, actor, 'landing.affiliate_audience', { entityType: 'landing_page', entityId: pageId, before, after: { group_ids: groups, affiliate_ids: profs } });
  });
  return getPageAudience(actor, pageId);
}
async function portalCommissions(userId) {
  const p = await portalProfile(userId);
  return require('../finance/service').portalCommissions(p.id);
}
async function portalReferrals(userId) {
  const p = await portalProfile(userId);
  const { rows } = await query(`SELECT r.id, r.status, r.created_at, r.updated_at, l.name, l.interest, pg.slug,
      COALESCE(pg.published_snapshot->'card'->>'title', pg.internal_name) AS page_title
    FROM referrals r JOIN hub_leads l ON l.id=r.lead_id LEFT JOIN landing_pages pg ON pg.id=l.page_id WHERE r.profile_id=$1 ORDER BY r.created_at DESC LIMIT 500`, [p.id]);
  // no customer contact details, company or messages (§37): masked name + interest only
  return { items: rows.map(r => ({ reference: `R-${String(r.id).padStart(5, '0')}`, status: r.status, customer: mask(r.name), interest: r.interest, page_slug: r.slug, page_title: r.page_title, created_at: r.created_at, updated_at: r.updated_at })) };
}
async function portalUpdateProfile(userId, input = {}) {
  const p = await portalProfile(userId);
  const ch = {};
  if (input.channels !== undefined) { const c = (input.channels || []).map(String).filter(x => CHANNELS.includes(x)); if (!c.length) fail(422, 'channels', 'bad_request'); ch.channels = c; }
  if (input.website !== undefined) { const w = clean(input.website, 300); if (w && !FORMATS.https(w)) fail(422, 'website must start with https://', 'bad_request'); ch.website = w; }
  if (input.social_profiles !== undefined) { const s = (input.social_profiles || []).map(x => String(x).trim()).filter(Boolean).slice(0, 6); if (s.some(x => !FORMATS.https(x))) fail(422, 'links must start with https://', 'bad_request'); ch.social_profiles = s; }
  if (input.phone !== undefined) { let ph = String(input.phone || '').replace(/[\s()-]/g, '').replace(/^00/, '+'); if (/^05\d{8}$/.test(ph)) ph = '+966' + ph.slice(1); if (!FORMATS.phone(ph)) fail(422, 'phone', 'bad_request'); ch.phone = ph; }
  if (input.notify_email !== undefined) ch.notify_email = !!input.notify_email;
  if (input.lang !== undefined) ch.lang = input.lang === 'en' ? 'en' : 'ar';
  if (input.accept_terms === true) { const t = await currentTerms(); if (t) { ch.terms_version = t.version; ch.terms_accepted_at = new Date(); } }
  const keys = Object.keys(ch);
  if (keys.length) await query(`UPDATE affiliate_profiles SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(', ')}, updated_at=now() WHERE id=$1`, [p.id, ...keys.map(k => ch[k])]);
  return portalMe(userId);
}
// Signed-in password change (owner 6.122): same policy as registration and
// reset (email-name and reuse refused), every other session ends, any
// outstanding reset link dies, and the change is audited. The current
// session stays signed in.
async function portalChangePassword(userId, { current, password } = {}, currentToken = '') {
  const u = (await query('SELECT * FROM users WHERE id=$1', [userId])).rows[0];
  if (!u || !(await verifyPassword(String(current || ''), u.password_hash))) fail(403, 'current password is wrong', 'forbidden');
  const problem = require('../../core/security').passwordProblem(password, u.email);
  if (problem) fail(422, problem, 'weak_password');
  if (await verifyPassword(String(password), u.password_hash)) fail(422, 'choose a password you have not used here', 'weak_password');
  const pw = await hashPassword(String(password));
  return tx(async (db) => {
    await db.query('UPDATE users SET password_hash=$2, password_changed_at=now(), updated_at=now() WHERE id=$1', [userId, pw]);
    await db.query(`UPDATE user_tokens SET used_at=now() WHERE user_id=$1 AND purpose='reset_password' AND used_at IS NULL`, [userId]);
    const ended = await db.query('DELETE FROM user_sessions WHERE user_id=$1 AND token_hash<>$2', [userId, sha256(currentToken || '')]);
    await audit(db, { type: 'user', id: String(userId), label: u.email, channel: 'affiliate' },
      'auth.password_change', { entityType: 'user', entityId: userId, meta: { other_sessions_ended: ended.rowCount } });
    return { ok: true, other_sessions_ended: ended.rowCount };
  });
}

// ---------------- electronic contract (owner 6.113, refined 6.119) ----------------
const COMPANY = { name_ar: 'شركة ان اكس سوليوشنز', name_en: 'NX Solutions', site: 'nx.sa', email: 'hello@nx.sa', city_ar: 'الرياض، المملكة العربية السعودية', city_en: 'Riyadh, Saudi Arabia' };
const ID_TYPES = ['national_id', 'iqama', 'passport'];
function validIdNumber(type, raw) {
  const v = String(raw || '').replace(/[\s-]/g, '').toUpperCase();
  if (v.length > 10) return null; // owner 6.119: the ID field is at most ten characters
  if (type === 'national_id') return /^1\d{9}$/.test(v) ? v : null;
  if (type === 'iqama') return /^2\d{9}$/.test(v) ? v : null;
  if (type === 'passport') return /^[A-Z0-9]{5,10}$/.test(v) ? v : null;
  return null;
}
// The marketer sees their own ID in full in their contract (owner 6.119).
// It stays sealed at rest and is decrypted only for the owner's own portal
// response; audit records keep the masked form.
const presentContract = (r) => {
  if (!r) return null;
  const full = require('../../core/secrets').open(r.id_number_sealed);
  return { id: Number(r.id), terms_version: r.terms_version, nationality: r.nationality, id_type: r.id_type,
    id_number: full || ('••••••' + r.id_last4), id_masked: '••••••' + r.id_last4, snapshot: r.snapshot, signed_at: r.signed_at };
};
async function portalContract(userId) {
  const p = await portalProfile(userId);
  const terms = await currentTerms();
  const rows = (await query('SELECT * FROM affiliate_contracts WHERE profile_id=$1 ORDER BY signed_at DESC', [p.id])).rows;
  const current = terms ? rows.find(r => r.terms_version === terms.version) : null;
  const F = require('../finance/service');
  const details = await F.payoutDetailsRow({ query }, p.id);
  const contractText = require('./contract-template').resolveContract(terms);
  return { company: COMPANY, profile: presentProfile(p),
    payout_details: details ? { beneficiary_name: details.beneficiary_name, bank_name: details.bank_name, iban_masked: '••••' + details.iban_last4 } : null,
    terms: terms ? { version: terms.version, ar: terms.lang_ar, en: terms.lang_en } : null,
    contract_text: contractText,
    contract: presentContract(current), previous_contracts: rows.filter(r => !current || r.id !== current.id).map(presentContract),
    needs_signing: !!terms && !current };
}
async function portalSignContract(userId, input = {}, meta = {}) {
  const p = await portalProfile(userId);
  const nationality = String(input.nationality || '').toUpperCase();
  if (!require('../../core/geo').isCountry(nationality)) fail(422, 'nationality', 'bad_request', { nationality: 'اختر الجنسية' });
  const idType = String(input.id_type || '');
  if (!ID_TYPES.includes(idType)) fail(422, 'id_type', 'bad_request', { id_type: 'اختر نوع الهوية' });
  const idNumber = validIdNumber(idType, input.id_number);
  if (!idNumber) fail(422, 'id_number', 'bad_request', { id_number: idType === 'passport' ? 'رقم جواز غير صحيح: خمس إلى عشر خانات' : 'رقم هوية غير صحيح: عشر خانات كحد أقصى' });
  const secrets = require('../../core/secrets');
  return tx(async (db) => {
    const terms = await currentTerms(db);
    if (!terms) fail(503, 'terms unavailable', 'unavailable');
    const existing = (await db.query('SELECT * FROM affiliate_contracts WHERE profile_id=$1 AND terms_version=$2', [p.id, terms.version])).rows[0];
    if (existing) return { contract: presentContract(existing), already_signed: true };
    const signedAt = new Date();
    const contractText = require('./contract-template').resolveContract(terms);
    // Immutable snapshot: parties, agreement text, annexed terms and the
    // signing date are frozen here. The full ID number is not duplicated in
    // plaintext JSON; it lives sealed in id_number_sealed.
    const snapshot = { company: COMPANY, marketer: { name: p.display_name, email: p.email, phone: p.phone, code: p.code,
      account_type: p.account_type, company_name: p.company_name, country: p.country, city: p.city },
      nationality, id_type: idType, id_masked: '••••••' + idNumber.slice(-4), signed_at: signedAt.toISOString(),
      terms_version: terms.version, contract_ar: contractText.ar, contract_en: contractText.en,
      terms_ar: terms.lang_ar, terms_en: terms.lang_en };
    const r = (await db.query(`INSERT INTO affiliate_contracts(profile_id, terms_version, nationality, id_type, id_number_sealed, id_last4, snapshot, signed_at, ip, user_agent)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [p.id, terms.version, nationality, idType, secrets.seal(idNumber), idNumber.slice(-4), JSON.stringify(snapshot), signedAt,
       String(meta.ip || '').slice(0, 64) || null, String(meta.userAgent || '').slice(0, 300) || null])).rows[0];
    await db.query('UPDATE affiliate_profiles SET terms_version=$2, terms_accepted_at=now(), updated_at=now() WHERE id=$1', [p.id, terms.version]);
    await audit(db, portalActor(userId, p), 'affiliate.contract_sign', { entityType: 'affiliate_contract', entityId: r.id,
      after: { terms_version: terms.version, nationality, id_type: idType, id_masked: snapshot.id_masked } });
    return { contract: presentContract(r), already_signed: false };
  });
}

module.exports = { resetTokenMinutes, shareKit, generatedShareKit, deriveAssets, mail, STATUSES, CHANNELS, ACCOUNT_TYPES, REG_FIELDS, register, verifyEmail, signInFromVerify, resendVerification, requestReset, resetPassword, profileStats, listAffiliates, getAffiliate, setAffiliateStatus,
  getAffiliatePage, updateAffiliatePage, previewAffiliatePage, draftForPreview, publishAffiliatePage, discardAffiliateDraft,
  changeCode, retireCode, listReferrals, reviewReferral, getProgram, updateProgram, publishTerms, currentTerms, programSettings,
  portalMe, portalOverview, portalLibrary, portalCommissions, portalWallet, portalSavePayoutDetails, portalCreateWithdrawal, portalCancelWithdrawal, listGroups, saveGroup, getPageAudience, setPageAudience, portalLinks, portalCreateLink, portalSetLinkStatus, portalReferrals, portalUpdateProfile, portalChangePassword, portalContract, portalSignContract, validIdNumber, COMPANY };
