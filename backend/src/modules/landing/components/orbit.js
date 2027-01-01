'use strict';
/* Orbit White Label sections (owner 2027-01-01): the third white-label
 * product. Orbit is a comprehensive control system with the business
 * website built in, for companies and commercial activities: automating the
 * website and social channels, growing reach and customer acquisition, and
 * visibility in search engines and AI answer engines. It is NOT an ERP and
 * copy must never imply accounting/inventory/HR. Deep plum with lilac and
 * one lime accent, orbit rings around the control screen. Sample data,
 * labelled illustrative. */
const S = require('./shared');
const { T, RICH, HEADING, list, esc, inline, icon, pointsList } = S;

const L = {
  ar: { live: 'مباشر', sample: 'محاكاة توضيحية ببيانات تجريبية',
    steps: ['موقع', 'محتوى', 'تواصل', 'سمعة', 'عميل'],
    biz: 'اسم منشأتك هنا', sector: 'نشاطك التجاري', domain: 'yourbusiness.sa',
    caps: ['موقع مدمج', 'نشر مؤتمت', 'سمعة قوقل'],
    postOk: 'منشور بانتظار اعتمادك', review: 'تقييم قوقل جديد مع مسودة رد', order: 'طلب جديد من موقعك',
    siteT: 'موقع منشأتك', doors: [['خدماتك', 'صفحات جاهزة'], ['حجز', 'مواعيد مباشرة'], ['طلب', 'نموذج واحد']],
    contentT: 'المحتوى والمدونة', draft: 'مسودة', reviewS: 'اعتمادك', published: 'منشور',
    artTitle: 'دليل عميلك قبل اختيار الخدمة المناسبة',
    socialT: 'النشر الاجتماعي', approve: 'اعتماد', edit: 'تعديل', scheduled: 'مجدول 20:30',
    postText: 'منشأتك حاضرة كل يوم: موقع محدث ومنشورات منتظمة دون فريق تسويق.',
    repT: 'سمعة قوقل', stars: 'تقييم جديد على ملف نشاطك في قوقل',
    repReply: 'مسودة رد جاهزة لاعتمادك، وتحليل شكاوى يوضح ما يحتاج إصلاحًا.',
    noAuto: 'لا ينشر رد دون اعتمادك',
    reqT: 'طلبات وحجوزات ومنتجات', reqs: [['طلب', 'طلب خدمة من الموقع'], ['حجز', 'موعد غدًا صباحًا'], ['منتج', 'طلب شراء جديد']],
    classified: 'كلها في لوحة تحكم واحدة',
    analyticsT: 'تحليلات الانتشار', visits: 'زيارات الموقع', reads: 'قراءات المحتوى', reqCount: 'طلبات واردة',
    seoT: 'الظهور في البحث والذكاء', seoRows: [['محرك بحث', 'صفحتك تظهر لعميل يبحث'], ['محرك إجابة', 'استشهد بمحتواك'], ['وكيل عميل', 'قرأ خدماتك وأرسل طلبًا']],
    machine: 'مقروء للبشر ومحركات البحث والوكلاء',
    trackingT: 'روابط متتبعة', linkRow: 'رابط منشور في منصة اجتماعية', source: 'مصدر كل عميل معروف' },
  en: { live: 'Live', sample: 'Illustrative simulation, sample data',
    steps: ['Site', 'Content', 'Social', 'Reputation', 'Customer'],
    biz: 'Your business name', sector: 'Your commercial activity', domain: 'yourbusiness.sa',
    caps: ['Built-in website', 'Automated publishing', 'Google reputation'],
    postOk: 'Post awaiting your approval', review: 'New Google review with a reply draft', order: 'New request from your site',
    siteT: 'Your business website', doors: [['Services', 'Ready pages'], ['Booking', 'Live slots'], ['Request', 'One form']],
    contentT: 'Content and blog', draft: 'Draft', reviewS: 'Your approval', published: 'Published',
    artTitle: 'Your customer guide to choosing the right service',
    socialT: 'Social publishing', approve: 'Approve', edit: 'Edit', scheduled: 'Scheduled 20:30',
    postText: 'Your business present every day: an updated site and regular posts, no marketing team needed.',
    repT: 'Google reputation', stars: 'New review on your Google business profile',
    repReply: 'A reply draft ready for your approval, plus complaint analysis showing what to fix.',
    noAuto: 'No reply is published without your approval',
    reqT: 'Requests, bookings and products', reqs: [['Request', 'Service request from the site'], ['Booking', 'Appointment tomorrow morning'], ['Product', 'New purchase request']],
    classified: 'All in one control panel',
    analyticsT: 'Growth analytics', visits: 'Site visits', reads: 'Content reads', reqCount: 'Incoming requests',
    seoT: 'Search and AI visibility', seoRows: [['Search engine', 'Your page shows for a searching customer'], ['Answer engine', 'Cited your content'], ['Customer agent', 'Read your services and sent a request']],
    machine: 'Readable by people, search engines and agents',
    trackingT: 'Tracked links', linkRow: 'Post link on a social platform', source: 'Every customer source is known' },
};
const t = (ctx) => L[ctx.lang === 'en' ? 'en' : 'ar'];
const frame = (ctx, title, inner, cls = '') => `<figure class="obx-frame ${cls}">
<div class="obx-bar"><span></span><span></span><span></span><b>${esc(title)}</b><em class="obx-live"><i></i>${t(ctx).live}</em></div>
<div class="obx-screen">${inner}</div><figcaption class="obx-sample">${t(ctx).sample}</figcaption></figure>`;

function heroScreen(ctx) {
  const x = t(ctx);
  const screen = frame(ctx, x.domain, `<div class="obx-id"><span class="obx-orbit" aria-hidden="true"><i></i></span>
<div><b>${esc(x.biz)}</b><small>${esc(x.sector)}</small></div></div>
<ul class="obx-caps">${x.caps.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
<div class="obx-doors">${x.doors.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>`, 'obx-hero-frame');
  const cards = [[x.postOk, 'check'], [x.review, 'chat'], [x.order, 'target']]
    .map(([label, ic], i) => `<div class="obx-float obx-float-${i}" aria-hidden="true">${icon(ic)}<span>${esc(label)}</span></div>`).join('');
  const line = `<ol class="obx-line" aria-label="${esc(x.steps.join(' → '))}">${x.steps.map((s, i) => `<li style="--d:${i * 0.35}s"><i></i><span>${esc(s)}</span></li>`).join('')}</ol>`;
  return `<div class="obx-hero">${screen}${cards}${line}</div>`;
}

const screens = {
  site(ctx) {
    const x = t(ctx);
    return frame(ctx, x.siteT, `<div class="obx-id"><span class="obx-orbit" aria-hidden="true"><i></i></span>
<div><b>${esc(x.biz)}</b><small>${esc(x.sector)}</small></div><span class="obx-dom mono">${esc(x.domain)}</span></div>
<ul class="obx-caps">${x.caps.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
<div class="obx-doors">${x.doors.map(([k, v], i) => `<div style="--d:${i * 0.18}s"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>`);
  },
  content(ctx) {
    const x = t(ctx);
    return frame(ctx, x.contentT, `<p class="obx-art" data-isx-type="${esc(x.artTitle)}">${esc(x.artTitle)}</p>
<ol class="obx-flow">${[x.draft, x.reviewS, x.published].map((s, i) => `<li style="--d:${i * 0.4}s"><i></i><span>${esc(s)}</span></li>`).join('')}</ol>
<p class="obx-note">${icon('doc')}${esc(x.published)}</p>`);
  },
  social(ctx) {
    const x = t(ctx);
    return frame(ctx, x.socialT, `<p class="obx-post">${esc(x.postText)}</p>
<div class="obx-gate"><span class="obx-btn is-on">${icon('check')}${esc(x.approve)}</span>
<span class="obx-btn">${esc(x.edit)}</span><small class="mono">${esc(x.scheduled)}</small></div>`);
  },
  reputation(ctx) {
    const x = t(ctx);
    return frame(ctx, x.repT, `<p class="obx-q">${esc(x.stars)}</p>
<p class="obx-a">${esc(x.repReply)}</p>
<p class="obx-note">${icon('shield')}${esc(x.noAuto)}</p>`);
  },
  requests(ctx) {
    const x = t(ctx);
    return frame(ctx, x.reqT, `${x.reqs.map(([tag, msg], i) => `<div class="obx-req" style="--d:${i * 0.2}s"><span class="obx-tag">${esc(tag)}</span><p>${esc(msg)}</p></div>`).join('')}
<p class="obx-note">${icon('check')}${esc(x.classified)}</p>`);
  },
  analytics(ctx) {
    const x = t(ctx);
    const rows = [[x.visits, 18420], [x.reads, 5210], [x.reqCount, 86]];
    return frame(ctx, x.analyticsT, `<div class="obx-kpis">${rows.map(([k, v]) => `<div class="obx-kpi"><small>${esc(k)}</small><b class="mono" data-isx-count="${v}">${v}</b></div>`).join('')}</div>
<div class="obx-bars" aria-hidden="true">${[34, 48, 42, 63, 57, 80, 95].map((h, i) => `<span style="--h:${h}%;--d:${i * 0.12}s"></span>`).join('')}</div>`);
  },
  seo(ctx) {
    const x = t(ctx);
    return frame(ctx, x.seoT, `${x.seoRows.map(([who, what], i) => `<div class="obx-req" style="--d:${i * 0.2}s"><span class="obx-tag">${esc(who)}</span><p>${esc(what)}</p></div>`).join('')}
<p class="obx-note">${icon('globe')}${esc(x.machine)}</p>`);
  },
  tracking(ctx) {
    const x = t(ctx);
    return frame(ctx, x.trackingT, `<div class="obx-link"><span class="mono">yourbusiness.sa/go/post</span><b class="mono">412</b></div>
<p class="obx-note">${icon('link')}${esc(x.linkRow)}</p>
<p class="obx-note">${icon('target')}${esc(x.source)}</p>`);
  },
};

function register(def) {
  def({
    type: 'orbit_journey', category: 'persuasion',
    variants: Object.keys(screens),
    description: 'Orbit White Label section: copy beside a simulation of that feature screen (built-in business website on the client domain, content and blog, automated social publishing behind an approval gate, Google reputation with reply drafts, requests/bookings/products in one panel, growth analytics, search and AI answer visibility with llms, tracked links). Orbit is a website and growth control system for businesses, not an ERP. Sample data, labelled illustrative.',
    schema: { type: 'object', required: ['heading'], properties: {
      eyebrow: T(60), heading: HEADING, intro: RICH(400), points: list(RICH(180), 6, 0) } },
    render: (p, s, ctx) => `<div class="wrap obx-sec obx-sec-${s.variant}">
<div class="obx-copy">${p.eyebrow ? `<p class="eyebrow">${esc(p.eyebrow)}</p>` : ''}<h2>${esc(p.heading)}</h2>
${p.intro ? `<p class="lp-intro">${inline(p.intro)}</p>` : ''}${pointsList(p.points)}</div>
<div class="obx-vis" data-isx-reveal>${screens[s.variant](ctx)}</div></div>`,
  });
}

module.exports = { register, heroScreen };
