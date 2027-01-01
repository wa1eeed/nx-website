'use strict';
/* iSales White Label journey sections (owner 2027-01-01): one customer story told
 * section by section — discover, draft, send, open, click, reply, deal. Each variant
 * is a faithful simulation of the real internal screen, labelled illustrative with
 * sample data, to be swapped for real screenshots once a demo login exists.
 * Server-rendered and readable without JS; landing.js adds reveal, counters, typing. */
const S = require('./shared');
const { T, RICH, HEADING, list, esc, inline, icon, head, pointsList } = S;

const L = {
  ar: { live: 'مباشر', sample: 'محاكاة توضيحية ببيانات تجريبية', realShot: 'لقطة حقيقية من منصة iSales بأرقام مجمعة، وبقية الشاشة محاكاة توضيحية',
    funnelAlt: 'قمع رسائل حملة حقيقي في iSales: مستهدفة، طلعت، وصلت، انفتحت، انضغطت، ردت', insightsAlt: 'نشاط آخر 30 يومًا في iSales: عملاء محتملون وفرص ورسائل مرسلة وردود بأرقام مجمعة', opened: 'فُتحت الرسالة الآن', reply: 'رد عميل جديد', deal: 'صفقة جديدة',
    journey: ['اكتشاف', 'صياغة', 'إرسال', 'فتح', 'نقر', 'رد', 'صفقة'],
    cmd: 'مركز القيادة', attention: 'ما يحتاج انتباهك اليوم', pipeline: 'قيمة خط المبيعات', replies: 'ردود جديدة', sent: 'أُرسلت', openRate: 'نسبة الفتح',
    fit: 'ملاءمة', missing: 'ناقصة التواصل', qualified: 'مؤهلة',
    cols: ['جديدة', 'تواصلنا', 'مهتمة', 'تفاوض', 'صفقة'],
    draftMsg: 'لاحظنا توسعكم الأخير في الرياض، ونقترح جلسة قصيرة نعرض فيها كيف تدار حجوزاتكم من مكان واحد.',
    source: 'المصدر موثق', claim: 'ادعاء مدعوم برابط وتاريخ', approve: 'اعتماد قبل الإرسال',
    track: ['أُنشئت', 'اعتُمدت', 'أُرسلت', 'وصلت', 'فُتحت', 'نُقر الرابط'],
    inbox: [['مهتم', 'نعم، أرسلوا التفاصيل'], ['يحتاج مراجعة', 'من المسؤول عن التنفيذ؟'], ['رد آلي', 'خارج المكتب حتى الأحد']],
    stopped: 'توقفت المتابعات الآلية بعد الرد',
    rev: [['قيمة العقود السنوية', 486, ' ألف'], ['متوسط الصفقة', 42, ' ألف'], ['نسبة الفوز', 31, '%']],
    ab: 'اختبار A/B', abA: 'النسخة أ', abB: 'النسخة ب', wa: 'واتساب بصيغ نبرة جاهزة', health: 'صحة الإرسال' },
  en: { live: 'Live', sample: 'Illustrative simulation, sample data', realShot: 'Real iSales screenshot with aggregated numbers; the rest of the screen is an illustrative simulation',
    funnelAlt: 'Real campaign message funnel in iSales: targeted, sent, delivered, opened, clicked, replied', insightsAlt: 'Last-30-days activity in iSales: leads, opportunities, sent messages and replies, aggregated', opened: 'Message opened just now', reply: 'New customer reply', deal: 'New deal',
    journey: ['Discover', 'Draft', 'Send', 'Open', 'Click', 'Reply', 'Deal'],
    cmd: 'Command center', attention: 'Needs your attention today', pipeline: 'Open pipeline value', replies: 'New replies', sent: 'Sent', openRate: 'Open rate',
    fit: 'Fit', missing: 'Missing contact', qualified: 'Qualified',
    cols: ['New', 'Contacted', 'Interested', 'Negotiating', 'Deal'],
    draftMsg: 'We noticed your recent expansion in Riyadh and suggest a short session on running bookings from one place.',
    source: 'Verified source', claim: 'Claim backed by link and date', approve: 'Approval before sending',
    track: ['Created', 'Approved', 'Sent', 'Delivered', 'Opened', 'Link clicked'],
    inbox: [['Interested', 'Yes, send the details'], ['Needs review', 'Who owns delivery?'], ['Auto-reply', 'Out of office until Sunday']],
    stopped: 'Automated follow-ups stopped after the reply',
    rev: [['Annual contract value', 486, 'k'], ['Average deal', 42, 'k'], ['Win rate', 31, '%']],
    ab: 'A/B test', abA: 'Version A', abB: 'Version B', wa: 'WhatsApp with ready tone formats', health: 'Sending health' },
};
const t = (ctx) => L[ctx.lang === 'en' ? 'en' : 'ar'];
const frame = (ctx, title, inner, cls = '', caption) => `<figure class="isx-frame ${cls}">
<div class="isx-bar"><span></span><span></span><span></span><b>${esc(title)}</b><em class="isx-live"><i></i>${t(ctx).live}</em></div>
<div class="isx-screen">${inner}</div><figcaption class="isx-sample">${caption || t(ctx).sample}</figcaption></figure>`;
/* Two real, aggregated-only screenshots (owner 2027-01-01): campaign funnel and
 * 30-day insights, cropped so no company name or email can appear. Everything
 * else stays a labelled simulation. */
const SHOTS = { 'isales-funnel.jpg': 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/landing/isales-white-label/2027/01/isales-funnel-edee6f1d.jpg',
  'isales-insights.jpg': 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/landing/isales-white-label/2027/01/isales-insights-f0ad8556.jpg' };
const shot = (file, alt, w, h) => `<img class="isx-shot" src="${SHOTS[file]}" alt="${esc(alt)}" width="${w}" height="${h}" loading="lazy" decoding="async">`;

/* Hero visual: command-center screen in an elegant frame, floating live cards,
 * and the journey line moving under it. */
function heroScreen(ctx) {
  const x = t(ctx);
  const rows = [[x.attention, '3'], [x.replies, '5'], [x.sent, '128'], [x.openRate, '46%']]
    .map(([k, v]) => `<div class="isx-kpi"><small>${esc(k)}</small><b class="mono">${esc(v)}</b></div>`).join('');
  const screen = frame(ctx, x.cmd, `<div class="isx-kpis">${rows}</div>
<div class="isx-funnel" aria-hidden="true">${[92, 74, 58, 41, 26].map((w, i) => `<span style="--w:${w}%;--d:${i * 0.18}s"></span>`).join('')}</div>
<p class="isx-pipe"><small>${esc(x.pipeline)}</small><b class="mono" data-isx-count="486">486</b></p>`, 'isx-hero-frame');
  const cards = [[x.opened, 'check'], [x.reply, 'chat'], [x.deal, 'bolt']]
    .map(([label, ic], i) => `<div class="isx-float isx-float-${i}" aria-hidden="true">${icon(ic)}<span>${esc(label)}</span></div>`).join('');
  const line = `<ol class="isx-journey" aria-label="${esc(x.journey.join(' → '))}">${x.journey.map((s, i) => `<li style="--d:${i * 0.35}s"><i></i><span>${esc(s)}</span></li>`).join('')}</ol>`;
  return `<div class="isx-hero">${screen}${cards}${line}</div>`;
}

const screens = {
  targeting(ctx) {
    const x = t(ctx);
    const cards = [['شركة أ', 94, x.qualified], ['شركة ب', 87, x.qualified], ['شركة ج', 72, x.missing], ['شركة د', 65, x.qualified]]
      .map(([n, f, s], i) => `<div class="isx-co" style="--d:${i * 0.15}s"><b>${esc(ctx.lang === 'en' ? 'Company ' + 'ABCD'[i] : n)}</b><span class="isx-fit"><i style="--w:${f}%"></i></span><small>${x.fit} <span class="mono">${f}</span> · ${esc(s)}</small></div>`).join('');
    return frame(ctx, ctx.lang === 'en' ? 'Targeting' : 'الاستهداف', `<div class="isx-cos">${cards}</div>`);
  },
  pipeline(ctx) {
    const x = t(ctx);
    return frame(ctx, ctx.lang === 'en' ? 'Sales pipeline' : 'خط المبيعات',
      `<div class="isx-cols">${x.cols.map((c, i) => `<div class="isx-col"><small>${esc(c)}</small>${i < 4 ? `<span class="isx-card${i === 2 ? ' isx-moving' : ''}"></span>` : `<span class="isx-card isx-won">${icon('check')}</span>`}</div>`).join('')}</div>`);
  },
  drafting(ctx) {
    const x = t(ctx);
    return frame(ctx, ctx.lang === 'en' ? 'AI drafting' : 'الصياغة بالذكاء',
      `<p class="isx-msg" data-isx-type="${esc(x.draftMsg)}">${esc(x.draftMsg)}</p>
<p class="isx-claim">${icon('shield')}<span><b>${esc(x.source)}</b><small>${esc(x.claim)}</small></span></p>
<p class="isx-approve">${icon('check')}${esc(x.approve)}</p>`);
  },
  tracking(ctx) {
    const x = t(ctx);
    return frame(ctx, ctx.lang === 'en' ? 'Message tracking' : 'تتبع الرسالة',
      `${shot('isales-funnel.jpg', x.funnelAlt, 1200, 390)}
<ol class="isx-track">${x.track.map((s, i) => `<li style="--d:${i * 0.3}s"><i></i><span>${esc(s)}</span></li>`).join('')}</ol>`, '', x.realShot);
  },
  inbox(ctx) {
    const x = t(ctx);
    return frame(ctx, ctx.lang === 'en' ? 'Reply inbox' : 'صندوق الردود',
      `${x.inbox.map(([tag, msg], i) => `<div class="isx-reply" style="--d:${i * 0.2}s"><span class="isx-tag">${esc(tag)}</span><p>${esc(msg)}</p></div>`).join('')}
<p class="isx-stopped">${icon('check')}${esc(x.stopped)}</p>`);
  },
  revenue(ctx) {
    const x = t(ctx);
    return frame(ctx, ctx.lang === 'en' ? 'Revenue and return' : 'الإيراد والعائد',
      `<div class="isx-rev">${x.rev.map(([k, v, suf]) => `<div><small>${esc(k)}</small><b class="mono" data-isx-count="${v}" data-isx-suf="${esc(suf)}">${v}${esc(suf)}</b></div>`).join('')}</div>
${shot('isales-insights.jpg', x.insightsAlt, 1200, 319)}`, '', x.realShot);
  },
  campaigns(ctx) {
    const x = t(ctx);
    return frame(ctx, ctx.lang === 'en' ? 'Campaigns' : 'الحملات',
      `<p class="isx-ab-t">${esc(x.ab)}</p><div class="isx-ab"><div><small>${esc(x.abA)}</small><span><i style="--w:64%"></i></span><b class="mono">64%</b></div>
<div class="is-on"><small>${esc(x.abB)}</small><span><i style="--w:81%"></i></span><b class="mono">81%</b></div></div>
<p class="isx-wa">${icon('chat')}${esc(x.wa)}</p><p class="isx-wa">${icon('shield')}${esc(x.health)} <b class="mono">98%</b></p>`);
  },
  white_label(ctx) {
    const en = ctx.lang === 'en';
    return frame(ctx, en ? 'Your identity' : 'بهويتك',
      `<div class="isx-brand"><span class="isx-brand-logo">${en ? 'Your logo' : 'شعارك'}</span><span class="isx-brand-dom mono">sales.yourcompany.sa</span></div>
<div class="isx-kpis">${[[en ? 'Domain' : 'الدومين', en ? 'Yours' : 'لك'], [en ? 'Hosting' : 'التشغيل', 'NX'], [en ? 'First year' : 'السنة الأولى', en ? 'Included' : 'ضمن الباقة'], [en ? 'Code' : 'الكود', en ? 'Separate option' : 'خيار منفصل']]
        .map(([k, v]) => `<div class="isx-kpi"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>`);
  },
};

function register(def) {
  def({
    type: 'isales_journey', category: 'persuasion',
    variants: Object.keys(screens),
    description: 'iSales White Label journey section: copy beside a faithful simulation of the real internal screen for that stage (targeting cards gathering, pipeline columns with a moving card, drafting message typing itself with claim sources, tracking timeline lighting point by point, reply inbox classifying, revenue counters rising, campaigns with A/B and WhatsApp, white-label identity). Sample data, labelled illustrative, except two real aggregated-only screenshots (campaign funnel in tracking, 30-day insights in revenue) cropped to show no company name or email.',
    schema: { type: 'object', required: ['heading'], properties: {
      eyebrow: T(60), heading: HEADING, intro: RICH(400), points: list(RICH(180), 6, 0) } },
    render: (p, s, ctx) => `<div class="wrap isx-sec isx-sec-${s.variant}">
<div class="isx-copy">${p.eyebrow ? `<p class="eyebrow">${esc(p.eyebrow)}</p>` : ''}<h2>${esc(p.heading)}</h2>
${p.intro ? `<p class="lp-intro">${inline(p.intro)}</p>` : ''}${pointsList(p.points)}</div>
<div class="isx-vis" data-isx-reveal>${screens[s.variant](ctx)}</div></div>`,
  });
}

module.exports = { register, heroScreen };
