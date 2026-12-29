'use strict';
/* Notifications (Spec §51, §53). Business events arrive through the outbox; rules
 * (editable in /admin) decide who hears about them and on which channel.
 *  - in_app: rows in `notifications` for every active user holding a rule role.
 *  - email:  via services/mailer (Resend). Each (event, rule, recipient) delivery
 *            is logged once; a failed send throws so the outbox retries it, and
 *            recipients that already got it are skipped on the retry.
 * Team emails go only to the recipients the rule configures (roles, extra
 * addresses, assignee; MAIL_ADMIN when an active email rule resolves to
 * nobody) and carry the details the team needs to act. Owner 6.136: admin
 * notification email has no CTA button (the in-app notice keeps its link),
 * and CRM notices are re-checked at delivery time so a lead/request that
 * was deleted, archived or merged after the event was queued is suppressed.
 * Marketer-facing emails are separate and carry no customer data. */
const { query, tx } = require('../../db/pool');
const { on } = require('../../core/events');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { FORMATS } = require('../../core/schema');
const { HttpError } = require('../../lib/http');
const mailer = require('../../services/mailer');
const RS = require('./reminder-settings');
const AS = require('./alert-settings');
const config = require('../../config');
// readable Arabic text for notices (journey test): statuses in words, amounts as "1,150.00 ريال"
const REF_AR = { interested_lead: 'عميل مهتم', under_review: 'قيد المراجعة', qualified: 'مؤهل', in_progress: 'قيد التنفيذ', awaiting_payment: 'بانتظار الدفع', successful: 'ناجحة', rejected: 'مرفوضة', cancelled: 'ملغاة', reversed: 'معكوسة' };
const amt = (v, c) => `${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${c === 'SAR' ? 'ريال' : c}`;

const fail = (s, m, c) => { throw new HttpError(s, m, c); };
const EVENT_TYPES = ['request.received', 'request.reply', 'request.stale', 'request.email_problem', 'lead.created', 'lead.stale', 'lead.reminder', 'lead.reply', 'lead.email_problem', 'referral.registered', 'affiliate.registered', 'payment.recorded', 'referral.successful', 'commission.created', 'withdrawal.requested', 'withdrawal.approved', 'withdrawal.rejected', 'withdrawal.paid', 'withdrawal.cancelled', 'content.problem', 'content.review', 'command.done', 'executor.changed', 'health.problem', 'backup.problem', 'media.orphan_expiring'];
const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
// Owner 6.137: instead of a button, every admin email ends with a plain note
// naming the dashboard section and page where the details live.
function whereNote(type, link) {
  const l = String(link || '');
  const W = (section, page) => `يمكنك الاطلاع على التفاصيل عبر قسم ${section}، صفحة ${page}.`;
  if (l.includes('/content/blog') && l.includes('tab=runs')) return W('المحتوى', 'المدونة، تبويب سجل التشغيل');
  if (l.includes('/content/social') && l.includes('tab=runs')) return W('المحتوى', 'السوشال ميديا، تبويب سجل التشغيل');
  if (l.includes('/content/blog') && l.includes('tab=social')) return W('المحتوى', 'المدونة، تبويب نشر المقالات في السوشال');
  if (l.includes('/content/blog') && l.includes('tab=guides')) return W('المحتوى', 'المدونة، تبويب التعليمات');
  if (l.includes('/content/social') && l.includes('tab=guides')) return W('المحتوى', 'السوشال ميديا، تبويب التعليمات');
  if (l.includes('/content/blog')) return W('المحتوى', 'المدونة');
  if (l.includes('/content/social')) return W('المحتوى', 'السوشال ميديا');
  if (l.includes('/commands')) return W('المحتوى', 'الأوامر');
  if (l.includes('/ai')) return W('النظام', 'الذكاء الاصطناعي واتصالات MCP');
  if (l.includes('/requests')) return W('المبيعات', 'الطلبات');
  if (l.includes('/leads')) return W('المبيعات', 'إدارة العملاء المحتملين');
  if (l.includes('/affiliates')) return W('شركاء التسويق', 'المسوقون');
  if (l.includes('/payments')) return W('المالية', 'المدفوعات');
  if (l.includes('/commissions')) return W('المالية', 'العمولات');
  if (l.includes('/payouts')) return W('المالية', 'الصرف والسحب');
  if (l.includes('/media')) return W('المحتوى', 'مكتبة الوسائط، تبويب الملفات اليتيمة');
  if (l.includes('/health')) return W('النظام', 'حالة المنصة');
  return W('النظرة العامة', 'الإشعارات');
}
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Delivery-time suppression (owner 6.136): producers already skip deleted /
// archived / merged records, but an event can sit in the outbox (or retry
// after a failed send) while the record is deleted or archived. Re-check
// here so no admin email or in-app notice is delivered for it afterwards.
const leadGone = (l) => !l || !!l.deleted_at || !!l.archived_at || !!l.merged_into_id;
async function requestGone(submissionId) {
  if (!submissionId) return true;
  const r = (await query(`SELECT s.deleted_at, l.deleted_at AS lead_deleted_at, l.archived_at AS lead_archived_at, l.merged_into_id
    FROM form_submissions s LEFT JOIN hub_leads l ON l.id=s.lead_id WHERE s.id=$1`, [submissionId])).rows[0];
  return !r || !!r.deleted_at || !!r.lead_deleted_at || !!r.lead_archived_at || !!r.merged_into_id;
}

async function describe(ev) {
  const p = ev.payload || {};
  if (ev.type === 'request.received') {
    const R = require('../requests/service');
    const r = (await query(`SELECT s.id FROM form_submissions s WHERE s.id=$1`, [p.submission_id])).rows[0];
    if (!r) return null;
    const q = await R.get(require('../../core/actor').systemActor('notifications'), r.id).catch(() => null);
    if (!q || q.deleted_at || await requestGone(p.submission_id)) return null;
    const c = q.customer; const v = q.visit || {}; const ss = v.session || {}; const dv = v.device || {};
    const dur = (n) => (n == null ? null : n < 60 ? `${n} ث` : n < 3600 ? `${Math.round(n / 60)} د` : `${Math.round(n / 3600)} س`);
    const DEVN = { mobile: 'جوال', tablet: 'جهاز لوحي', desktop: 'كمبيوتر' };
    const rows = [['رقم الطلب', q.ref_code], ['نوع الطلب', q.type], ['المصدر', `${q.source.label}: ${q.source.title}`], ['الصفحة', q.source.path ? siteUrl() + q.source.path : null],
      ['الاسم', c.name], ['المنشأة', c.company], ['الجوال', c.phone], ['البريد', c.email],
      ...q.answers.filter(a => !['name', 'email', 'phone', 'company', 'message', 'interest'].includes(a.key)).slice(0, 8).map(a => [a.label, a.value]),
      ['المسوق', q.affiliate_name], ['عميل سابق', q.known_customer ? `نعم، أُضيف إلى سجله ${q.lead ? q.lead.ref_code : ''}` : null]];
    const answers = q.answers.filter(a => !['name', 'email', 'phone', 'company', 'message', 'interest', 'site_form'].includes(a.key)).slice(0, 10).map(a => [a.label, a.value]);
    const sections = [
      { title: 'تفاصيل الطلب', rows: [['رقم الطلب', q.ref_code], ['نوع الطلب', q.type], ...answers] },
      { title: 'من أين وصل', rows: [['المصدر', `${q.source.label}: ${q.source.title}`], ['الصفحة', q.source.path ? siteUrl() + q.source.path : null],
        ['القناة', v.channel ? v.channel.label : null], ['صفحة الدخول', ss.landing || (v.visit && v.visit.landing_path) || null],
        ['الجهاز', [DEVN[dv.type], dv.os, dv.browser].filter(Boolean).join(' · ') || null], ['داخل تطبيق', dv.in_app || null],
        ['المسوق', q.affiliate_name], ['عميل سابق', q.known_customer ? `نعم، أُضيف إلى سجله ${q.lead ? q.lead.ref_code : ''}` : null]] },
    ];
    const pagesN = (v.pages || []).length;
    const stats = [['قبل الإرسال', dur(ss.secs_before_submit)], ['صفحات تصفحها', pagesN ? String(pagesN) : null], ['زياراته', v.visitor ? String(v.visitor.visits) : null], ['الجهاز', DEVN[dv.type] || null]];
    return { title: `طلب جديد ${q.ref_code}: ${q.type}`, mailTitle: `طلب جديد: ${q.type}`, body: `${c.name || 'عميل'}${c.company ? ` من ${c.company}` : ''} أرسل طلباً من ${q.source.title}.`,
      link: `/admin/#/requests/${q.id}`, assigned: null, extraEmails: [], rows, sections, stats, customer: c, quote: q.message,
      badge: `${q.known_customer ? 'عميل سابق' : 'طلب جديد'} · ${q.ref_code}`, subject: `طلب جديد ${q.ref_code}: ${q.type}${c.name ? ` · ${c.name}` : ''}` };
  }
  if (ev.type === 'request.reply') {
    const R = require('../requests/service');
    const q = await R.get(require('../../core/actor').systemActor('notifications'), p.submission_id).catch(() => null);
    if (!q || q.deleted_at || await requestGone(p.submission_id)) return null;
    const m = q.messages.find(x => x.id === p.message_id) || q.messages.filter(x => x.direction === 'in').pop();
    if (!m) return null;
    const c = q.customer;
    return { title: `رد من العميل على ${q.ref_code}: ${c.name || m.from || 'عميل'}`, mailTitle: `${c.name || 'العميل'} رد على رسالتك`,
      body: `رد على الطلب ${q.ref_code} (${q.type}). الرد ظاهر في صفحة الطلب وأُعيد فتحه.`,
      link: `/admin/#/requests/${q.id}`, assigned: q.assigned_to || null, extraEmails: [], customer: c, quote: m.body || '(رسالة بدون نص)', quoteTitle: 'رد العميل',
      sections: [{ title: 'الطلب', rows: [['رقم الطلب', q.ref_code], ['نوع الطلب', q.type], ['الموضوع', m.subject], ['من', m.from], ['المسؤول', q.assigned_email]] }],
      badge: `رد جديد · ${q.ref_code}`, subject: `رد من ${c.name || m.from || 'العميل'} على ${q.ref_code}` };
  }
  if (ev.type === 'request.email_problem') {
    const R = require('../requests/service');
    const q = await R.get(require('../../core/actor').systemActor('notifications'), p.submission_id).catch(() => null);
    if (!q || q.deleted_at || await requestGone(p.submission_id)) return null;
    const m = q.messages.find(x => x.id === p.message_id) || {};
    const what = R.EV_AR[p.type] || p.type; const c = q.customer;
    const why = (m.delivery && ((m.delivery.bounced && m.delivery.bounced.message) || (m.delivery.failed && m.delivery.failed.reason))) || m.error || null;
    return { title: `رسالتنا لم تصل إلى ${c.name || c.email || 'العميل'} (${q.ref_code})`, mailTitle: what,
      body: `رسالة الطلب ${q.ref_code} إلى ${c.email || ''}: ${what}. تواصل مع العميل بالجوال أو واتساب، أو تحقق من عنوانه.`,
      link: `/admin/#/requests/${q.id}`, assigned: q.assigned_to || null, extraEmails: [], customer: c,
      sections: [{ title: 'الرسالة', rows: [['رقم الطلب', q.ref_code], ['الموضوع', m.subject], ['إلى', m.to], ['ما حدث', what], ['السبب', why]] }],
      badge: `تنبيه بريد · ${q.ref_code}`, subject: `${what}: ${q.ref_code}` };
  }
  if (ev.type === 'media.orphan_expiring') {
    return { title: 'ملف وسائط يتيم سيُحذف تلقائيًا قريبًا', mailTitle: 'تنبيه حذف ملف يتيم',
      body: `ملف لا ترتبط به أي صفحة حية سيُحذف من R2 بعد ${p.days_left || 7} أيام ما لم تحتفظ به من مكتبة الوسائط، تبويب الملفات اليتيمة.`,
      link: '/admin/#/media?tab=orphans', assigned: null, extraEmails: [],
      sections: [{ title: 'الملف', rows: [['الرابط', p.url], ['الأيام المتبقية', p.days_left]] }],
      badge: 'تنبيه وسائط', subject: 'ملف يتيم سيُحذف تلقائيًا من R2 قريبًا' };
  }
  if (ev.type === 'lead.stale') {
    const l = (await query(`SELECT ref_code, name, company, interest, status, assigned_to, next_follow_up_at, deleted_at, archived_at, merged_into_id FROM hub_leads WHERE id=$1`, [p.lead_id])).rows[0];
    if (leadGone(l) || !['new', 'contacted', 'qualified', 'proposal', 'negotiation'].includes(l.status)) return null;
    const byDate = p.kind === 'follow_up';
    return { title: `تذكير بمتابعة العميل المحتمل ${l.ref_code}`, mailTitle: 'عميل محتمل يحتاج متابعة',
      body: byDate ? `حان موعد متابعة ${l.name || 'عميل محتمل'}${l.company ? ` من ${l.company}` : ''}. افتح ملفه وحدّث حالته أو موعد المتابعة.`
        : `لا حركة على ${l.name || 'عميل محتمل'}${l.company ? ` من ${l.company}` : ''} منذ أكثر من ${p.idle_days || 7} أيام. افتح ملفه وتابعه أو أغلقه.`,
      link: `/admin/#/leads/${p.lead_id}`, assigned: l.assigned_to, extraEmails: [],
      sections: [{ title: 'العميل المحتمل', rows: [['المرجع', l.ref_code], ['الاسم', l.name], ['المنشأة', l.company], ['مهتم بـ', l.interest]] }],
      badge: `تذكير متابعة · ${l.ref_code}`, subject: `تذكير: متابعة العميل المحتمل ${l.ref_code}` };
  }
  if (ev.type === 'lead.reply') {
    const l = (await query(`SELECT ref_code, name, company, assigned_to, deleted_at, archived_at, merged_into_id FROM hub_leads WHERE id=$1`, [p.lead_id])).rows[0];
    const m = (await query(`SELECT from_addr, subject, body_text FROM lead_messages WHERE id=$1`, [p.message_id])).rows[0];
    if (leadGone(l) || !m) return null;
    return { title: `رد بالبريد من ${l.name || m.from_addr || 'عميل محتمل'} (${l.ref_code})`, mailTitle: `${l.name || 'العميل'} رد على رسالتك`,
      body: `رد ${l.name || 'العميل المحتمل'}${l.company ? ` من ${l.company}` : ''} على رسالتك بالبريد. الرد ظاهر في تبويب المراسلات في ملفه.`,
      link: `/admin/#/leads/${p.lead_id}`, assigned: l.assigned_to, extraEmails: [], quote: m.body_text || '(رسالة بدون نص)', quoteTitle: 'رد العميل',
      sections: [{ title: 'العميل المحتمل', rows: [['المرجع', l.ref_code], ['الاسم', l.name], ['المنشأة', l.company], ['الموضوع', m.subject], ['من', m.from_addr]] }],
      badge: `رد جديد · ${l.ref_code}`, subject: `رد من ${l.name || m.from_addr || 'عميل محتمل'} على رسالتك` };
  }
  if (ev.type === 'lead.email_problem') {
    const l = (await query(`SELECT ref_code, name, email, assigned_to, deleted_at, archived_at, merged_into_id FROM hub_leads WHERE id=$1`, [p.lead_id])).rows[0];
    const o = (await query(`SELECT subject, to_addr, error, delivery FROM outbound_emails WHERE id=$1`, [p.outbound_id])).rows[0];
    if (leadGone(l) || !o) return null;
    const R = require('../requests/service'); const what = R.EV_AR[p.type] || p.type;
    return { title: `رسالتنا لم تصل إلى ${l.name || o.to_addr} (${l.ref_code})`, mailTitle: what,
      body: `رسالة إلى ${o.to_addr}: ${what}. تواصل مع العميل بالجوال أو واتساب، أو تحقق من عنوانه.`,
      link: `/admin/#/leads/${p.lead_id}`, assigned: l.assigned_to, extraEmails: [],
      sections: [{ title: 'الرسالة', rows: [['المرجع', l.ref_code], ['الموضوع', o.subject], ['إلى', o.to_addr], ['ما حدث', what], ['السبب', o.error]] }],
      badge: `تنبيه بريد · ${l.ref_code}`, subject: `${what}: ${l.ref_code}` };
  }
  if (ev.type === 'lead.reminder') {
    const r = (await query(`SELECT r.body AS reminder_body, r.due_at, r.done_at, l.ref_code, l.name, l.company, l.interest, l.assigned_to, l.deleted_at, l.archived_at, l.merged_into_id
      FROM lead_reminders r JOIN hub_leads l ON l.id=r.lead_id WHERE r.id=$1`, [p.reminder_id])).rows[0];
    if (!r || r.done_at || leadGone(r)) return null;
    const due = new Date(r.due_at).toLocaleString('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' });
    return { title: `تذكير بمتابعة العميل المحتمل ${r.ref_code}`, mailTitle: 'حان موعد تذكير متابعة',
      body: `حان موعد التذكير الخاص بـ${r.name || 'عميل محتمل'}${r.company ? ` من ${r.company}` : ''}${r.reminder_body ? `: ${r.reminder_body}` : ''}. افتح ملفه وتابعه أو حدّث التذكير.`,
      link: `/admin/#/leads/${p.lead_id}`, assigned: r.assigned_to, extraEmails: [],
      sections: [{ title: 'العميل المحتمل', rows: [['المرجع', r.ref_code], ['الاسم', r.name], ['المنشأة', r.company], ['مهتم بـ', r.interest], ['موعد التذكير', due], ['نص التذكير', r.reminder_body]] }],
      badge: `تذكير متابعة · ${r.ref_code}`, subject: `تذكير: متابعة العميل المحتمل ${r.ref_code}` };
  }
  if (ev.type === 'request.stale') {
    const R = require('../requests/service');
    const q = await R.get(require('../../core/actor').systemActor('notifications'), p.submission_id).catch(() => null);
    if (!q || q.deleted_at || await requestGone(p.submission_id) || (p.kind !== 'follow_up' && q.status !== 'new')) return null; // answered, moved on, deleted or archived since the reminder was raised
    const c = q.customer;
    const arrived = new Date(q.created_at).toLocaleString('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' });
    return { title: `تذكير: الطلب ${q.ref_code} ما زال بلا رد`, mailTitle: 'طلب ما زال بانتظار أول رد',
      body: p.kind === 'follow_up' ? `حان موعد متابعة طلب ${c.name || 'عميل'}${c.company ? ` من ${c.company}` : ''}. افتح الطلب وتابع العميل أو حدّث موعد المتابعة.` : `طلب ${c.name || 'عميل'}${c.company ? ` من ${c.company}` : ''} وصل منذ أكثر من ${p.business_days || 1} يوم عمل وما زال جديداً. افتح الطلب ورد على العميل أو حدّث حالته.`,
      link: `/admin/#/requests/${q.id}`, assigned: q.assigned_to || null, extraEmails: [], customer: c, quote: q.message,
      sections: [{ title: 'الطلب', rows: [['رقم الطلب', q.ref_code], ['نوع الطلب', q.type], ['وصل في', arrived], ['الحالة', 'جديد'], ['المسؤول', q.assigned_email]] }],
      badge: `تذكير متابعة · ${q.ref_code}`, subject: `تذكير: الطلب ${q.ref_code} ما زال بلا رد${c.name ? ` · ${c.name}` : ''}` };
  }
  if (ev.type === 'lead.created') {
    const l = (await query(`SELECT l.ref_code, l.source, l.interest, l.assigned_to, l.deleted_at, l.archived_at, l.merged_into_id, p.slug, (SELECT f.settings FROM form_submissions s JOIN forms f ON f.id=s.form_id WHERE s.lead_id=l.id ORDER BY s.id LIMIT 1) AS form_settings
      FROM hub_leads l LEFT JOIN landing_pages p ON p.id=l.page_id WHERE l.id=$1`, [p.lead_id])).rows[0];
    if (leadGone(l)) return null;
    const where = l.slug ? ` · /landing/${l.slug}/` : '';
    return { title: `عميل محتمل جديد ${l.ref_code}`, body: `المصدر: ${l.source}${where}${l.interest ? ` · ${l.interest}` : ''}${p.referral ? ' · عن طريق مسوق' : ''}`,
      link: `/admin/#/leads/${p.lead_id}`, assigned: l.assigned_to, extraEmails: ((l.form_settings || {}).notify_emails || []) };
  }
  if (ev.type === 'referral.registered') {
    const r = (await query(`SELECT r.status, ap.display_name, l.ref_code, l.deleted_at, l.archived_at, l.merged_into_id FROM referrals r JOIN affiliate_profiles ap ON ap.id=r.profile_id JOIN hub_leads l ON l.id=r.lead_id WHERE r.id=$1`, [p.referral_id])).rows[0];
    if (leadGone(r)) return null;
    return { title: `إحالة جديدة من ${r.display_name}`, body: `العميل المحتمل ${r.ref_code} · الحالة: ${REF_AR[r.status] || r.status}`, link: `/admin/#/leads/${p.lead_id}`, extraEmails: [] };
  }
  if (ev.type === 'affiliate.registered') {
    const a = (await query(`SELECT ap.*, u.email, u.full_name, u.email_verified_at FROM affiliate_profiles ap
      LEFT JOIN users u ON u.id = ap.user_id WHERE ap.id=$1`, [p.profile_id])).rows[0];
    if (!a) return null;
    const TYPE_AR = { individual: 'فرد', company: 'شركة', institution: 'جهة / مؤسسة' };
    const CH_AR = { website: 'موقع إلكتروني', blog: 'مدونة', social_media: 'التواصل الاجتماعي', youtube: 'YouTube', podcast: 'بودكاست',
      email: 'بريد / نشرات', whatsapp: 'واتساب', community: 'مجتمعات رقمية', consulting: 'استشارات وعلاقات مهنية', events: 'فعاليات', paid_ads: 'إعلانات مدفوعة', other: 'أخرى' };
    const STATUS_AR = { pending_verification: 'بانتظار تأكيد البريد', pending_approval: 'بانتظار المراجعة', active: 'نشط',
      suspended: 'موقوف', rejected: 'مرفوض', closed: 'مغلق' };
    const status = STATUS_AR[a.status] || a.status;
    const channels = (a.channels || []).map(c => CH_AR[c] || c);
    const place = [a.city, a.country].filter(Boolean).join('، ');
    const next = a.status === 'pending_verification'
      ? 'أُرسل إليه رابط تأكيد البريد؛ بعد التأكيد يصبح الطلب بانتظار مراجعتك واعتمادك.'
      : a.status === 'pending_approval' ? 'أكّد بريده والطلب بانتظار مراجعتك واعتمادك.'
      : `حالة الطلب الآن: ${status}.`;
    return { title: `طلب انضمام جديد لبرنامج المسوقين: ${a.display_name}`,
      mailTitle: 'طلب انضمام جديد لبرنامج المسوقين',
      body: `سجّل ${a.display_name} في برنامج التسويق بالعمولة. ${next}`,
      link: `/admin/#/affiliates/${p.profile_id}`, extraEmails: [],
      customer: { name: a.full_name || a.display_name, company: a.company_name, phone: a.phone, email: a.email },
      stats: [['نوع الحساب', TYPE_AR[a.account_type] || a.account_type], ['المكان', place || null],
        ['قنوات التسويق', channels.length ? String(channels.length) : null], ['الحالة', status]],
      sections: [
        { title: 'بيانات المسوق', rows: [['الاسم', a.full_name || a.display_name], ['الجهة', a.company_name],
          ['نوع الحساب', TYPE_AR[a.account_type] || a.account_type], ['البريد الإلكتروني', a.email],
          ['تأكيد البريد', a.email_verified_at ? 'مؤكد' : 'بانتظار التأكيد'], ['الجوال', a.phone],
          ['الدولة', a.country], ['المدينة', a.city], ['لغة الرسائل', a.lang === 'en' ? 'English' : 'العربية'],
          ['إصدار الشروط المقبول', a.terms_version]] },
        { title: 'كيف سيسوّق', rows: [['قنوات التسويق', channels.join('، ') || null], ['الموقع', a.website],
          ['حساباته', (a.social_profiles || []).join(' · ') || null]] },
      ],
      quote: a.experience || null, quoteTitle: 'خبرته كما كتبها',
      badge: `مسوق جديد · ${status}`,
      subject: `طلب انضمام مسوق جديد: ${a.display_name}` };
  }
  // Finance notices carry references and amounts only, never customer contact details.
  if (ev.type === 'payment.recorded') {
    const x = (await query(`SELECT ref, amount, currency, recorded_by FROM payment_records WHERE id=$1`, [p.payment_id])).rows[0];
    if (!x) return null;
    return { title: `دفعة جديدة بانتظار التأكيد ${x.ref}`, body: `${amt(x.amount, x.currency)} · سجّلها ${x.recorded_by}`, link: `/admin/#/payments/${p.payment_id}`, extraEmails: [] };
  }
  if (ev.type === 'referral.successful') {
    const x = (await query(`SELECT ap.display_name, pr.ref FROM referrals r JOIN affiliate_profiles ap ON ap.id=r.profile_id LEFT JOIN payment_records pr ON pr.id=$2 WHERE r.id=$1`, [p.referral_id, p.payment_id])).rows[0];
    if (!x) return null;
    return { title: `إحالة ناجحة للمسوق ${x.display_name}`, body: `بعد تأكيد الدفعة ${x.ref || ''}`, link: `/admin/#/payments/${p.payment_id}`, extraEmails: [] };
  }
  if (ev.type === 'commission.created') {
    const x = (await query(`SELECT c.ref, c.amount, c.currency, c.status, ap.display_name FROM commission_records c JOIN affiliate_profiles ap ON ap.id=c.profile_id WHERE c.id=$1`, [p.commission_id])).rows[0];
    if (!x) return null;
    return { title: x.amount == null ? `عمولة تحتاج إعداد قاعدة ${x.ref}` : `عمولة جديدة ${x.ref} بانتظار الاعتماد`,
      body: `${x.display_name}${x.amount == null ? ' · لا توجد قاعدة عمولة معتمدة تنطبق على هذه الدفعة' : ` · ${amt(x.amount, x.currency)}`}`, link: `/admin/#/commissions/${p.commission_id}`, extraEmails: [] };
  }
  if (ev.type.startsWith('withdrawal.')) {
    const x = (await query(`SELECT w.ref, w.amount, w.currency, w.status, w.review_reason, ap.display_name
      FROM withdrawal_requests w JOIN affiliate_profiles ap ON ap.id=w.profile_id WHERE w.id=$1`, [p.withdrawal_id])).rows[0];
    if (!x) return null;
    const titles = { 'withdrawal.requested': `طلب سحب جديد ${x.ref} من ${x.display_name}`,
      'withdrawal.approved': `تمت الموافقة على طلب السحب ${x.ref}`,
      'withdrawal.rejected': `تم رفض طلب السحب ${x.ref}`,
      'withdrawal.paid': `تم صرف طلب السحب ${x.ref}`,
      'withdrawal.cancelled': `ألغى المسوق طلب السحب ${x.ref}` };
    return { title: titles[ev.type], body: `${x.display_name} · ${amt(x.amount, x.currency)}${x.review_reason ? ` · ${x.review_reason}` : ''}`,
      link: `/admin/#/payouts`, extraEmails: [] };
  }
  if (['content.problem', 'content.review', 'command.done', 'executor.changed'].includes(ev.type)) return require('../content/notices').describe(ev.type, p);
  if (ev.type === 'backup.problem') return { title: 'فشل النسخ الاحتياطي لقاعدة البيانات', body: `${p.detail || ''} افتح صفحة حالة المنصة، بطاقة النسخ الاحتياطي، لمعرفة السبب وإصلاحه ثم اضغط «نسخ الآن».`.trim(),
    link: '/admin/#/health', extraEmails: [], badge: 'تنبيه النسخ الاحتياطي' };
  if (ev.type === 'health.problem') {
    if (Array.isArray(p.checks) && p.checks.length > 1) return {
      title: `تنبيه حالة المنصة: ${p.checks.length} مشاكل`,
      body: `${p.checks.map(c => `${c.label}: ${c.detail || ''}`).join(' · ')} افتح صفحة حالة المنصة لمعرفة التفاصيل وطريقة الإصلاح.`.trim(),
      link: '/admin/#/health', extraEmails: [], badge: 'تنبيه حالة المنصة',
      sections: [{ title: 'المشاكل الحالية', rows: p.checks.map(c => [c.label, c.detail || '']) }] };
    return { title: `تنبيه حالة المنصة: ${p.label || 'فحص فاشل'}`, body: `${p.detail || ''} افتح صفحة حالة المنصة لمعرفة التفاصيل وطريقة الإصلاح.`.trim(),
      link: '/admin/#/health', extraEmails: [], badge: 'تنبيه حالة المنصة' };
  }
  return null;
}

async function recipients(rule, info) {
  const users = rule.roles.length ? (await query(`SELECT DISTINCT u.id, u.email FROM users u JOIN user_roles ur ON ur.user_id=u.id WHERE u.status='active' AND ur.role_key = ANY($1)`, [rule.roles])).rows : [];
  if (rule.to_assigned && info.assigned) {
    const a = (await query(`SELECT id, email FROM users WHERE id=$1 AND status='active'`, [info.assigned])).rows[0];
    if (a && !users.some(u => Number(u.id) === Number(a.id))) users.push(a);
  }
  return users;
}

/** Owner 6.175: email-only suppression. The in-app notice is always recorded;
 * health digest/cooldown and per-stream missed-run controls silence email. */
async function emailSuppressed(ev) {
  const p = ev.payload || {};
  if (ev.type === 'health.problem') {
    if (p.email_suppressed) return true;
    return !(await AS.getAlertSettings()).health_email_enabled;
  }
  if (ev.type === 'content.problem' && ['missed', 'failed'].includes(p.what) && p.stream) {
    const S = require('../content/service');
    if (!S.STREAMS.includes(p.stream)) return false;
    const st = (await S.stream(p.stream)).settings;
    if (st.missed_email_enabled === false) return true;
    const hours = Number(st.missed_email_cooldown_hours) || 24;
    const last = (await query(`SELECT max(d.sent_at) AS at FROM notification_deliveries d
      JOIN domain_events e ON e.id=d.event_id
      WHERE e.type='content.problem' AND e.payload->>'stream'=$1
        AND e.payload->>'what' IN ('missed','failed')
        AND d.channel='email' AND d.status='sent'`, [p.stream])).rows[0].at;
    return !!last && Date.now() - new Date(last).getTime() < hours * 3600e3;
  }
  return false;
}

async function handle(ev) {
  const info = await describe(ev);
  if (!info) return;
  const rules = (await query(`SELECT * FROM notification_rules WHERE event_type=$1 AND active`, [ev.type])).rows;
  let failed = null;
  for (const rule of rules) {
    const users = await recipients(rule, info);
    if (rule.channel === 'in_app') {
      await tx(async (db) => {
        for (const u of users) {
          const ins = await db.query(`INSERT INTO notification_deliveries(event_id, rule_id, channel, recipient, status, attempts, sent_at) VALUES ($1,$2,'in_app',$3,'sent',1,now())
            ON CONFLICT (event_id, rule_id, recipient) DO NOTHING RETURNING id`, [ev.id, rule.id, String(u.id)]);
          if (ins.rows[0]) await db.query(`INSERT INTO notifications(user_id, type, title, body, link) VALUES ($1,$2,$3,$4,$5)`, [u.id, ev.type, info.title, info.body, info.link]);
        }
      });
      continue;
    }
    // email
    if (await emailSuppressed(ev)) continue;
    let emails = [...new Set([...users.map(u => u.email), ...rule.emails, ...info.extraEmails].map(e => String(e).toLowerCase()).filter(e => FORMATS.email(e)))];
    // An active email rule that resolves to nobody (roles emptied, no active
    // holder) must not swallow the notice silently: MAIL_ADMIN is the
    // documented operational fallback. A disabled rule stays disabled.
    if (!emails.length) emails = [...new Set((config.mailAdmin || []).map(e => String(e).toLowerCase()).filter(e => FORMATS.email(e)))];
    for (const to of emails) {
      const d = (await query(`INSERT INTO notification_deliveries(event_id, rule_id, channel, recipient) VALUES ($1,$2,'email',$3)
        ON CONFLICT (event_id, rule_id, recipient) DO UPDATE SET attempts=notification_deliveries.attempts RETURNING *`, [ev.id, rule.id, to])).rows[0];
      if (d.status === 'sent' || d.status === 'skipped') continue;
      // A permanent rejection (unverified domain, invalid key) was already
      // recorded; retrying the event for another recipient must not resend it.
      if (d.status === 'failed' && String(d.last_error || '').startsWith('permanent:')) continue;
      const summary = rule.detail_level === 'summary';
      const mail = { ar: true, title: info.mailTitle || info.title, intro: info.body, rows: summary ? [] : (info.rows || []), quote: summary ? null : (info.quote || null),
        note: whereNote(ev.type, info.link),
        footer: 'وصلك هذا الإشعار من لوحة تحكم NX لأن دورك يستقبل هذا النوع من الإشعارات. تُعدَّل من الإعدادات ← الإشعارات.', brand: 'NX Solutions', logo: `${siteUrl()}/assets/images/logo.png`, badge: info.badge || null,
        customer: summary ? null : (info.customer || null), stats: summary ? null : (info.stats || null), quoteTitle: info.quoteTitle || null, sections: summary ? [] : (info.sections || [{ rows: info.rows || [] }]),
        time: new Date(ev.occurred_at || Date.now()).toLocaleString('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }) };
      const r = await mailer.send({ to, subject: info.subject || info.title, text: mailer.textOf(mail), html: mailer.noticeLayout(mail) });
      const status = r.ok ? 'sent' : r.skipped ? 'skipped' : 'failed';
      const permanent = mailer.isPermanent(r);
      await query(`UPDATE notification_deliveries SET status=$2, attempts=attempts+1, last_error=$3, sent_at=CASE WHEN $2='sent' THEN now() END WHERE id=$1`,
        [d.id, status, r.ok ? null : `${permanent ? 'permanent: ' : ''}${String(r.error || r.status || (r.skipped ? 'mail not configured' : 'failed'))}`.slice(0, 300)]);
      // Only transient failures retry through the outbox; a permanent config
      // rejection (403 domain not verified, invalid key) once burned all 8
      // attempts per notice without any chance of succeeding (owner 6.180).
      if (status === 'failed' && !permanent) failed = new Error(`email to ${to} failed: ${r.error || r.status || 'unknown'}`);
    }
  }
  if (failed) throw failed;   // outbox retries; delivered recipients are skipped next time
}
for (const t of EVENT_TYPES) on(t, 'notifications', handle);

// ---------- user inbox ----------
async function listMine(actor, { unread } = {}) {
  if (!actor.userId) return { items: [], unread: 0 };
  const { rows } = await query(`SELECT * FROM notifications WHERE user_id=$1 ${unread ? 'AND read_at IS NULL' : ''} ORDER BY created_at DESC LIMIT 50`, [actor.userId]);
  const n = Number((await query(`SELECT count(*) FROM notifications WHERE user_id=$1 AND read_at IS NULL`, [actor.userId])).rows[0].count);
  return { items: rows.map(r => ({ id: Number(r.id), type: r.type, title: r.title, body: r.body, link: r.link, read: !!r.read_at, created_at: r.created_at })), unread: n };
}
async function markRead(actor, { ids, all } = {}) {
  if (!actor.userId) return { ok: true };
  if (all) await query(`UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL`, [actor.userId]);
  else if (Array.isArray(ids) && ids.length) await query(`UPDATE notifications SET read_at=now() WHERE user_id=$1 AND id = ANY($2::bigint[]) AND read_at IS NULL`, [actor.userId, ids.map(Number).filter(Number.isInteger)]);
  return listMine(actor);
}

// ---------- rules (admin) ----------
async function listRules(actor) {
  requirePerm(actor, 'notifications.manage');
  await mailer.effective().catch(() => null);
  const rules = (await query(`SELECT * FROM notification_rules ORDER BY event_type, channel`)).rows;
  const log = (await query(`SELECT d.channel, d.recipient, d.status, d.attempts, d.last_error, d.created_at, e.type FROM notification_deliveries d LEFT JOIN domain_events e ON e.id=d.event_id
    WHERE d.channel='email' ORDER BY d.id DESC LIMIT 30`)).rows;
  return { rules: rules.map(r => ({ id: Number(r.id), event_type: r.event_type, channel: r.channel, roles: r.roles, emails: r.emails, to_assigned: r.to_assigned, active: r.active, detail_level: r.detail_level || 'detailed' })),
    event_types: EVENT_TYPES, email: mailer.status(), recent_emails: log, reminder_settings: await RS.getReminderSettings(), health_alert_settings: await AS.getAlertSettings() };
}
async function saveRule(actor, input = {}) {
  requirePerm(actor, 'notifications.manage');
  if (!EVENT_TYPES.includes(input.event_type)) fail(400, `event_type must be one of ${EVENT_TYPES.join(', ')}`, 'bad_request');
  if (!['in_app', 'email'].includes(input.channel)) fail(400, 'channel must be in_app or email', 'bad_request');
  const detail = input.detail_level == null ? 'detailed' : String(input.detail_level);
  if (!['summary', 'detailed'].includes(detail)) fail(400, 'detail_level must be summary or detailed', 'bad_request');
  const roles = Array.isArray(input.roles) ? input.roles.map(String) : [];
  const known = new Set((await query('SELECT key FROM roles')).rows.map(r => r.key));
  for (const r of roles) if (!known.has(r)) fail(400, `unknown role ${r}`, 'bad_request');
  const emails = (Array.isArray(input.emails) ? input.emails : []).map(e => String(e).trim().toLowerCase()).filter(Boolean);
  for (const e of emails) if (!FORMATS.email(e)) fail(400, `invalid email ${e}`, 'bad_request');
  if (input.channel === 'in_app' && emails.length) fail(400, 'in-app rules notify users by role, not email addresses', 'bad_request');
  return tx(async (db) => {
    const before = (await db.query('SELECT * FROM notification_rules WHERE event_type=$1 AND channel=$2', [input.event_type, input.channel])).rows[0] || null;
    const { rows } = await db.query(`INSERT INTO notification_rules(event_type, channel, roles, emails, to_assigned, active, detail_level) VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT (event_type, channel) DO UPDATE SET roles=$3, emails=$4, to_assigned=$5, active=$6, detail_level=$7 RETURNING *`,
    [input.event_type, input.channel, roles, emails, !!input.to_assigned, input.active !== false, detail]);
    await audit(db, actor, 'notification_rule.save', { entityType: 'notification_rule', entityId: rows[0].id, before, after: rows[0] });
  }).then(() => listRules(actor));
}

module.exports = { handle, whereNote, listMine, markRead, listRules, saveRule, saveReminderSettings: RS.saveReminderSettings, saveAlertSettings: AS.saveAlertSettings, emailSuppressed, EVENT_TYPES };
