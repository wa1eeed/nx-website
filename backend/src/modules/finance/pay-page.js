'use strict';
/* GET /pay/return — where Tap sends the customer after the hosted payment page.
 * Shows the result in the site's own header/footer. The status shown (and applied) is
 * re-read from Tap with the secret key; the redirect itself is never proof of payment. */
const express = require('express');
const { query } = require('../../db/pool');
const siteShell = require('../../core/site-shell');
const T = require('./tap');

const router = express.Router();
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const COPY = {
  ar: { title: 'حالة الدفع', ok: ['تم استلام دفعتك', 'شكرا لك. وصلتنا الدفعة بنجاح، وسيتواصل معك فريق NX قريبا.'], test: ['تمت عملية تجريبية', 'هذه دفعة في البيئة التجريبية، ولم يُخصم أي مبلغ فعلي.'],
    fail: ['لم تكتمل عملية الدفع', 'لم يُخصم أي مبلغ. يمكنك المحاولة مرة أخرى من نفس رابط الدفع، أو التواصل معنا.'], wait: ['جار التحقق من الدفع', 'لم يصلنا تأكيد الدفع بعد. سيصلك بريد عند اكتماله، ويمكنك تحديث الصفحة بعد قليل.'],
    unknown: ['لم نجد عملية الدفع', 'تأكد من الرابط، أو تواصل معنا وسنساعدك.'], ref: 'مرجع الدفعة', contact: 'تواصل معنا', home: 'الصفحة الرئيسية' },
  en: { title: 'Payment status', ok: ['Payment received', 'Thank you. Your payment went through, and the NX team will be in touch shortly.'], test: ['Test payment completed', 'This was a test-mode payment; no money was charged.'],
    fail: ['Payment not completed', 'Nothing was charged. You can try again from the same payment link, or contact us.'], wait: ['Checking your payment', 'We have not received the payment confirmation yet. You will get an email once it completes; refresh this page in a moment.'],
    unknown: ['Payment not found', 'Please check the link, or contact us and we will help.'], ref: 'Payment reference', contact: 'Contact us', home: 'Home' },
};
router.get(['/pay/return', '/pay/return/'], async (req, res) => {
  const L = req.query.lang === 'en' ? 'en' : 'ar'; const c = COPY[L];
  const id = String(req.query.tap_id || '');
  let state = 'unknown'; let ref = null;
  try {
    const row = /^chg_[A-Za-z0-9]{6,80}$/.test(id) ? (await query(`SELECT g.*, p.ref FROM gateway_charges g JOIN payment_records p ON p.id=g.payment_id WHERE g.provider='tap' AND g.charge_id=$1`, [id])).rows[0] : null;
    if (row) {
      ref = row.ref;
      const secret = T.secretOf(await T.raw(), row.mode);
      const ch = await T.tapFetch(secret, 'GET', `/charges/${encodeURIComponent(id)}`);
      const outcome = await T.applyCharge(row, ch, `return:tap:${id}`).catch(() => null);
      const st = String(ch.status || '').toUpperCase();
      state = st === 'CAPTURED' ? (row.mode === 'live' ? 'ok' : 'test') : outcome === 'failed' ? 'fail' : 'wait';
    }
  } catch (e) { console.warn('[tap] return lookup:', e.message); state = id ? 'wait' : 'unknown'; }
  const [h1, p] = c[state];
  const site = siteShell.chrome(L, { switchTo: `/pay/return?${new URLSearchParams({ ...(id ? { tap_id: id } : {}), ...(L === 'ar' ? { lang: 'en' } : {}) })}`, analytics: false });
  res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' });
  res.send(`<!doctype html><html lang="${L}" dir="${L === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.title)} · NX Solutions</title><meta name="robots" content="noindex, nofollow">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>${site.head}<link rel="icon" type="image/png" href="/assets/images/favicon.png"></head>
<body>${site.bodyOpen}
<header class="phero"><div class="wrap"><h1>${esc(h1)}</h1><p>${esc(p)}</p>${ref ? `<p>${esc(c.ref)}: <b dir="ltr">${esc(ref)}</b></p>` : ''}
<p><a class="btn btn-primary" href="/${L}/contact/">${esc(c.contact)}</a> <a class="btn" href="/${L}/">${esc(c.home)}</a></p></div></header>
${site.footer}
${site.script}
</body></html>`);
});
module.exports = { router };
