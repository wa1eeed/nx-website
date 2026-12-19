'use strict';
/* Affiliate-facing finance emails (Spec §51): sent from the outbox after the money
 * operation committed, so a mail failure never loses data. No customer details. */
const { on } = require('../../core/events');
const { query } = require('../../db/pool');

const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
async function affiliate(profileId) {
  return (await query(`SELECT p.display_name, p.lang, p.notify_email, u.email FROM affiliate_profiles p JOIN users u ON u.id=p.user_id WHERE p.id=$1`, [profileId])).rows[0];
}
on('referral.successful', 'affiliate-email', async (ev) => {
  const a = await affiliate(ev.payload.profile_id);
  if (!a || a.notify_email === false || !a.email) return;
  const en = a.lang === 'en'; const ref = `R-${String(ev.payload.referral_id).padStart(5, '0')}`;
  const r = await require('../affiliates/service').mail(a.email, a.lang, en ? `Referral ${ref} is successful` : `إحالتك ${ref} أصبحت ناجحة`,
    [en ? 'The customer you referred made a confirmed payment.' : 'أكمل العميل الذي أحلته دفعة مؤكدة.',
      en ? 'The commission (if a rule applies) appears in your dashboard for review and approval.' : 'تظهر العمولة (إذا انطبقت قاعدة عمولة) في لوحتك بانتظار المراجعة والاعتماد.'],
    { label: en ? 'Open my commissions' : 'عمولاتي', url: `${siteUrl()}/affiliate/dashboard${en ? '?lang=en' : ''}#commissions` });
  if (r && r.ok === false && !r.skipped) throw new Error('affiliate email failed');
});
on('payout.recorded', 'affiliate-email', async (ev) => {
  const a = await affiliate(ev.payload.profile_id);
  if (!a || a.notify_email === false || !a.email) return;
  const po = (await query('SELECT ref, amount, currency, paid_at, reference FROM payout_records WHERE id=$1', [ev.payload.payout_id])).rows[0];
  if (!po) return;
  const en = a.lang === 'en'; const day = po.paid_at instanceof Date ? po.paid_at.toISOString().slice(0, 10) : po.paid_at;
  const r = await require('../affiliates/service').mail(a.email, a.lang, en ? `Payout ${po.ref}: ${po.amount} ${po.currency}` : `تم صرف ${po.amount} ${po.currency} (${po.ref})`,
    [en ? `Transferred on ${day}. Bank reference: ${po.reference}.` : `حُوّل المبلغ بتاريخ ${day}. مرجع التحويل: ${po.reference}.`],
    { label: en ? 'Open my commissions' : 'عمولاتي', url: `${siteUrl()}/affiliate/dashboard${en ? '?lang=en' : ''}#commissions` });
  if (r && r.ok === false && !r.skipped) throw new Error('affiliate email failed');
});
for (const kind of ['approved', 'rejected']) {
  on(`withdrawal.${kind}`, 'affiliate-email', async (ev) => {
    const a = await affiliate(ev.payload.profile_id);
    if (!a || a.notify_email === false || !a.email) return;
    const w = (await query('SELECT ref, amount, currency, review_reason FROM withdrawal_requests WHERE id=$1', [ev.payload.withdrawal_id])).rows[0];
    if (!w) return;
    const en = a.lang === 'en';
    const r = await require('../affiliates/service').mail(a.email, a.lang,
      en ? `Withdrawal ${w.ref} ${kind}` : kind === 'approved' ? `تمت الموافقة على طلب السحب ${w.ref}` : `تم رفض طلب السحب ${w.ref}`,
      [en ? `Amount: ${w.amount} ${w.currency}.` : `المبلغ: ${w.amount} ${w.currency}.`,
        ...(kind === 'approved'
          ? [en ? 'The transfer will be made to your saved bank account; you will get another message with the bank reference.' : 'سيُحوّل المبلغ إلى حسابك البنكي المحفوظ، وستصلك رسالة أخرى بمرجع التحويل.']
          : [en ? 'The amount is back in your available balance.' : 'عاد المبلغ إلى رصيدك المتاح للسحب.', ...(w.review_reason ? [w.review_reason] : [])])],
      { label: en ? 'Open my wallet' : 'محفظتي', url: `${siteUrl()}/affiliate/dashboard${en ? '?lang=en' : ''}#wallet` });
    if (r && r.ok === false && !r.skipped) throw new Error('affiliate email failed');
  });
}
