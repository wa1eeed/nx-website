'use strict';
/* Orbit White Label sections (owner 2027-01-01; realistic screens revamp
 * same day after owner said the illustrative examples were plain): the third
 * white-label product. Orbit is a comprehensive control system with the
 * business website built in, for companies and commercial activities:
 * automating the website and social channels, growing reach and customer
 * acquisition, and visibility in search engines and AI answer engines. It is
 * NOT an ERP and copy must never imply accounting/inventory/HR. Official Orbit colours: deep institutional
 * navy, white/blue-grey, official petrol, one restrained gold accent
 * (plum/lime rejected by owner 2027-01-01 as unprofessional).
 * Every screen is a labelled simulation with sample data: a named sample
 * business, avatars, status pills, timelines, charts and notifications.
 * No side rail/menu in any simulation (owner 2027-01-01): a rail implies
 * this is the platform's actual shape; examples illustrate the feature only,
 * and the screen content fills the full frame width. */
const S = require('./shared');
const { T, RICH, HEADING, list, esc, inline, icon, pointsList } = S;

const L = {
  ar: { live: 'مباشر', sample: 'محاكاة توضيحية ببيانات تجريبية',
    steps: ['موقع', 'محتوى', 'تواصل', 'سمعة', 'عميل'],
    biz: 'مجموعة الأفق للخدمات', sector: 'منشأة تجريبية · خدمات أعمال', domain: 'ofuq.example.sa',
    today: 'اليوم', visits: 'زيارات الموقع', reqCount: 'طلبات واردة', rating: 'تقييم قوقل',
    chartT: 'الانتشار آخر 30 يومًا', activity: 'آخر النشاط',
    acts: [['star', 'تقييم جديد 5 نجوم على قوقل', 'قبل 12 دقيقة'], ['chat', 'منشور مجدول بانتظار اعتمادك', 'اليوم 20:30'], ['target', 'طلب حجز جديد من الموقع', 'قبل ساعة']],
    postOk: 'منشور بانتظار اعتمادك', review: 'تقييم قوقل جديد مع مسودة رد', order: 'طلب جديد من موقعك',
    siteT: 'موقع منشأتك', siteHero: 'خدمات أعمال تصل عميلك أينما كان', siteSub: 'صفحات خدمات وحجز وطلب في مكان واحد، بهوية منشأتك وعلى دومينك.',
    doors: [['خدماتك', '12 صفحة جاهزة'], ['حجز', 'مواعيد مباشرة'], ['طلب', 'نموذج واحد']],
    book: 'احجز موعدك', seoOk: 'مهيأ لمحركات البحث والذكاء',
    contentT: 'المحتوى والمدونة', draft: 'مسودة', reviewS: 'اعتمادك', published: 'منشور',
    artTitle: 'دليل عميلك قبل اختيار الخدمة المناسبة', artMeta: 'مقال · 6 دقائق قراءة · مجدول الأحد 09:00',
    seoScore: 'جاهزية الظهور', words: '1,240 كلمة',
    socialT: 'النشر الاجتماعي', approve: 'اعتماد', edit: 'تعديل', scheduled: 'مجدول 20:30',
    postText: 'منشأتك حاضرة كل يوم: موقع محدث ومنشورات منتظمة دون فريق تسويق.',
    channels: ['منصة اجتماعية', 'منصة مهنية', 'خرائط قوقل'],
    week: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'],
    repT: 'سمعة قوقل', reviews: '214 تقييمًا', stars: 'تقييم جديد على ملف نشاطك في قوقل',
    repName: 'عميل تجريبي', repText: 'تعامل راقٍ ورد سريع، أنصح فيهم.',
    repReply: 'مسودة رد جاهزة لاعتمادك، وتحليل شكاوى يوضح ما يحتاج إصلاحًا.',
    themes: [['سرعة الرد', 86], ['جودة الخدمة', 78], ['الانتظار', 34]],
    noAuto: 'لا ينشر رد دون اعتمادك',
    reqT: 'طلبات وحجوزات ومنتجات',
    reqs: [['طلب خدمة', 'من صفحة الخدمات', 'جديد', 'قبل 8 دقائق'], ['حجز موعد', 'غدًا 10:30 صباحًا', 'مؤكد', 'قبل ساعة'], ['طلب منتج', 'من متجر الموقع', 'قيد التجهيز', 'أمس']],
    classified: 'كلها في لوحة تحكم واحدة، ومصدر كل عميل معروف',
    analyticsT: 'تحليلات الانتشار', reads: 'قراءات المحتوى',
    funnel: [['زوار الموقع', '18,420'], ['قرأوا المحتوى', '5,210'], ['أرسلوا طلبًا', '86']],
    seoT: 'الظهور في البحث والذكاء',
    seoRows: [['محرك بحث', 'صفحتك تظهر لعميل يبحث عن خدمتك'], ['محرك إجابة', 'استشهد بمحتواك في إجابته'], ['وكيل عميل', 'قرأ خدماتك وأرسل طلبًا']],
    machine: 'مقروء للبشر ومحركات البحث والوكلاء',
    trackingT: 'روابط متتبعة', clicks: 'نقرة', leads: 'عميل محتمل',
    linkRows: [['ofuq.example.sa/go/post', '412', '18'], ['ofuq.example.sa/go/review', '268', '11'], ['ofuq.example.sa/go/offer', '195', '9']],
    source: 'مصدر كل عميل معروف من أول نقرة' },
  en: { live: 'Live', sample: 'Illustrative simulation, sample data',
    steps: ['Site', 'Content', 'Social', 'Reputation', 'Customer'],
    biz: 'Ofuq Services Group', sector: 'Sample business · business services', domain: 'ofuq.example.sa',
    today: 'Today', visits: 'Site visits', reqCount: 'Incoming requests', rating: 'Google rating',
    chartT: 'Growth, last 30 days', activity: 'Latest activity',
    acts: [['star', 'New 5-star Google review', '12 min ago'], ['chat', 'Scheduled post awaiting your approval', 'Today 20:30'], ['target', 'New booking request from the site', '1 hour ago']],
    postOk: 'Post awaiting your approval', review: 'New Google review with a reply draft', order: 'New request from your site',
    siteT: 'Your business website', siteHero: 'Business services that reach your customer anywhere', siteSub: 'Service pages, booking and requests in one place, in your identity on your domain.',
    doors: [['Services', '12 ready pages'], ['Booking', 'Live slots'], ['Request', 'One form']],
    book: 'Book your slot', seoOk: 'Ready for search and AI engines',
    contentT: 'Content and blog', draft: 'Draft', reviewS: 'Your approval', published: 'Published',
    artTitle: 'Your customer guide to choosing the right service', artMeta: 'Article · 6 min read · scheduled Sun 09:00',
    seoScore: 'Visibility readiness', words: '1,240 words',
    socialT: 'Social publishing', approve: 'Approve', edit: 'Edit', scheduled: 'Scheduled 20:30',
    postText: 'Your business present every day: an updated site and regular posts, no marketing team needed.',
    channels: ['Social platform', 'Professional network', 'Google Maps'],
    week: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'],
    repT: 'Google reputation', reviews: '214 reviews', stars: 'New review on your Google business profile',
    repName: 'Sample customer', repText: 'Polite service and a fast reply. Recommended.',
    repReply: 'A reply draft ready for your approval, plus complaint analysis showing what to fix.',
    themes: [['Reply speed', 86], ['Service quality', 78], ['Waiting time', 34]],
    noAuto: 'No reply is published without your approval',
    reqT: 'Requests, bookings and products',
    reqs: [['Service request', 'From the services page', 'New', '8 min ago'], ['Booking', 'Tomorrow 10:30', 'Confirmed', '1 hour ago'], ['Product order', 'From the site store', 'Preparing', 'Yesterday']],
    classified: 'All in one control panel, every customer source known',
    analyticsT: 'Growth analytics', reads: 'Content reads',
    funnel: [['Site visitors', '18,420'], ['Read the content', '5,210'], ['Sent a request', '86']],
    seoT: 'Search and AI visibility',
    seoRows: [['Search engine', 'Your page shows for a searching customer'], ['Answer engine', 'Cited your content in its answer'], ['Customer agent', 'Read your services and sent a request']],
    machine: 'Readable by people, search engines and agents',
    trackingT: 'Tracked links', clicks: 'clicks', leads: 'leads',
    linkRows: [['ofuq.example.sa/go/post', '412', '18'], ['ofuq.example.sa/go/review', '268', '11'], ['ofuq.example.sa/go/offer', '195', '9']],
    source: 'Every customer source known from the first click' },
};
const t = (ctx) => L[ctx.lang === 'en' ? 'en' : 'ar'];
const frame = (ctx, title, inner, cls = '') => `<figure class="obx-frame ${cls}">
<div class="obx-bar"><span></span><span></span><span></span><b>${esc(title)}</b><em class="obx-live"><i></i>${t(ctx).live}</em></div>
<div class="obx-body"><div class="obx-screen">${inner}</div></div>
<figcaption class="obx-sample">${icon('shield')}${t(ctx).sample}</figcaption></figure>`;
const avatar = (name, tone) => `<span class="obx-av obx-av-${tone}" aria-hidden="true">${esc(name.trim().slice(0, 1))}</span>`;
const spark = (cls = '') => `<svg class="obx-spark ${cls}" viewBox="0 0 320 96" preserveAspectRatio="none" aria-hidden="true">
<defs><linearGradient id="obxg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17808C" stop-opacity=".45"/><stop offset="1" stop-color="#17808C" stop-opacity="0"/></linearGradient></defs>
<path d="M0 78 L40 70 L80 74 L120 56 L160 60 L200 42 L240 34 L280 20 L320 12 L320 96 L0 96 Z" fill="url(#obxg)"/>
<path class="obx-spark-line" d="M0 78 L40 70 L80 74 L120 56 L160 60 L200 42 L240 34 L280 20 L320 12" fill="none" stroke="#17808C" stroke-width="3" stroke-linecap="round"/>
<circle cx="280" cy="20" r="5" fill="#081C30" stroke="#17808C" stroke-width="3"/></svg>`;
const kpi = (label, value, delta, count) => `<div class="obx-kpi"><small>${esc(label)}</small>
<b class="mono"${count ? ` data-isx-count="${count}"` : ''}>${esc(value)}</b><em class="obx-delta">${esc(delta)}</em></div>`;

function heroScreen(ctx) {
  const x = t(ctx);
  const screen = frame(ctx, x.domain, `<div class="obx-id"><span class="obx-orbit" aria-hidden="true"><i></i></span>
<div><b>${esc(x.biz)}</b><small>${esc(x.sector)}</small></div><span class="obx-dom mono">${esc(x.domain)}</span></div>
<div class="obx-kpis">${kpi(x.visits, '18,420', '+24%', 18420)}${kpi(x.reqCount, '86', '+12%', 86)}${kpi(x.rating, '4.8', '214')}</div>
<div class="obx-chart"><div class="obx-chart-h"><b>${esc(x.chartT)}</b><small>${esc(x.today)}</small></div>${spark()}</div>
<div class="obx-acts"><b class="obx-acts-t">${esc(x.activity)}</b>${x.acts.map(([ic, tx, when], i) =>
    `<div class="obx-act" style="--d:${i * 0.18}s"><span class="obx-act-ic">${icon(ic)}</span><p>${esc(tx)}</p><small>${esc(when)}</small></div>`).join('')}</div>`, 'obx-hero-frame');
  const cards = [[x.postOk, 'check'], [x.review, 'star'], [x.order, 'target']]
    .map(([label, ic], i) => `<div class="obx-float obx-float-${i}" aria-hidden="true">${icon(ic)}<span>${esc(label)}</span></div>`).join('');
  const line = `<ol class="obx-line" aria-label="${esc(x.steps.join(' → '))}">${x.steps.map((s, i) => `<li style="--d:${i * 0.35}s"><i></i><span>${esc(s)}</span></li>`).join('')}</ol>`;
  return `<div class="obx-hero">${screen}${cards}${line}</div>`;
}

const screens = {
  site(ctx) {
    const x = t(ctx);
    return frame(ctx, x.siteT, `<div class="obx-site">
<div class="obx-site-nav"><span class="obx-orbit obx-orbit-s" aria-hidden="true"><i></i></span><b>${esc(x.biz)}</b>
<span class="obx-site-links" aria-hidden="true"><i></i><i></i><i></i></span><span class="obx-site-cta">${esc(x.book)}</span></div>
<p class="obx-site-hero">${esc(x.siteHero)}</p><p class="obx-site-sub">${esc(x.siteSub)}</p>
<div class="obx-doors">${x.doors.map(([k, v], i) => `<div style="--d:${i * 0.18}s"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>
<p class="obx-note">${icon('globe')}${esc(x.seoOk)}<span class="obx-dom mono">${esc(x.domain)}</span></p></div>`, '');
  },
  content(ctx) {
    const x = t(ctx);
    return frame(ctx, x.contentT, `<div class="obx-editor">
<div class="obx-ed-main"><p class="obx-art" data-isx-type="${esc(x.artTitle)}">${esc(x.artTitle)}</p>
<p class="obx-meta">${esc(x.artMeta)} · ${esc(x.words)}</p>
<div class="obx-lines" aria-hidden="true"><i style="--w:96%"></i><i style="--w:88%"></i><i style="--w:92%"></i><i style="--w:64%"></i></div></div>
<div class="obx-ring" role="img" aria-label="${esc(x.seoScore)} 92%"><svg viewBox="0 0 84 84"><circle cx="42" cy="42" r="36" class="obx-ring-bg"/><circle cx="42" cy="42" r="36" class="obx-ring-fg"/></svg><b class="mono">92%</b><small>${esc(x.seoScore)}</small></div></div>
<ol class="obx-flow">${[x.draft, x.reviewS, x.published].map((s, i) => `<li style="--d:${i * 0.4}s"><i></i><span>${esc(s)}</span></li>`).join('')}</ol>`, '');
  },
  social(ctx) {
    const x = t(ctx);
    return frame(ctx, x.socialT, `<div class="obx-week" aria-hidden="true">${x.week.map((d, i) =>
      `<div class="${i === 2 ? 'is-on' : ''}"><small>${esc(d)}</small>${i === 2 ? `<span class="obx-week-dot">${icon('chat')}</span><b class="mono">20:30</b>` : '<i></i>'}</div>`).join('')}</div>
<div class="obx-postcard"><div class="obx-post-h">${avatar(x.biz, 0)}<div><b>${esc(x.biz)}</b><small>${esc(x.channels.join(' · '))}</small></div>
<span class="obx-tag">${esc(x.scheduled)}</span></div>
<p class="obx-post">${esc(x.postText)}</p>
<div class="obx-post-img" aria-hidden="true"><span class="obx-orbit" ><i></i></span></div></div>
<div class="obx-gate"><span class="obx-btn is-on">${icon('check')}${esc(x.approve)}</span>
<span class="obx-btn">${esc(x.edit)}</span><small class="mono">${esc(x.scheduled)}</small></div>`, '');
  },
  reputation(ctx) {
    const x = t(ctx);
    return frame(ctx, x.repT, `<div class="obx-rep-h"><span class="obx-g" aria-hidden="true">G</span>
<div><b>${esc(x.biz)}</b><small>${esc(x.reviews)}</small></div>
<span class="obx-stars" aria-label="4.8">${icon('star')}${icon('star')}${icon('star')}${icon('star')}${icon('star')}<b class="mono">4.8</b></span></div>
<div class="obx-review">${avatar(x.repName, 1)}<div><b>${esc(x.repName)}</b><small>${esc(x.stars)}</small><p>${esc(x.repText)}</p></div></div>
<p class="obx-a">${esc(x.repReply)}</p>
<div class="obx-themes">${x.themes.map(([k, v], i) => `<div style="--d:${i * 0.15}s"><small>${esc(k)}</small><span class="obx-meter"><i style="--w:${v}%"></i></span><b class="mono">${v}%</b></div>`).join('')}</div>
<p class="obx-note">${icon('shield')}${esc(x.noAuto)}</p>`, '');
  },
  requests(ctx) {
    const x = t(ctx);
    return frame(ctx, x.reqT, `<div class="obx-inbox">${x.reqs.map(([tag, msg, st, when], i) =>
      `<div class="obx-req" style="--d:${i * 0.2}s">${avatar(tag, i)}<div class="obx-req-t"><b>${esc(tag)}</b><p>${esc(msg)}</p></div>
<span class="obx-pill obx-pill-${i}">${esc(st)}</span><small>${esc(when)}</small></div>`).join('')}</div>
<p class="obx-note">${icon('check')}${esc(x.classified)}</p>`, '');
  },
  analytics(ctx) {
    const x = t(ctx);
    return frame(ctx, x.analyticsT, `<div class="obx-kpis">${kpi(x.visits, '18,420', '+24%', 18420)}${kpi(x.reads, '5,210', '+18%', 5210)}${kpi(x.reqCount, '86', '+12%', 86)}</div>
<div class="obx-chart obx-chart-l"><div class="obx-chart-h"><b>${esc(x.chartT)}</b><small>${esc(x.today)}</small></div>${spark()}</div>
<div class="obx-funnel">${x.funnel.map(([k, v], i) => `<div style="--w:${100 - i * 26}%;--d:${i * 0.15}s"><small>${esc(k)}</small><b class="mono">${esc(v)}</b></div>`).join('')}</div>`, '', 0);
  },
  seo(ctx) {
    const x = t(ctx);
    return frame(ctx, x.seoT, `<div class="obx-serp"><small class="mono">${esc(x.domain)}</small>
<b>${esc(x.biz)} — ${esc(x.siteHero)}</b><p>${esc(x.siteSub)}</p></div>
${x.seoRows.map(([who, what], i) => `<div class="obx-req" style="--d:${i * 0.2}s"><span class="obx-tag">${esc(who)}</span><p>${esc(what)}</p>${icon('check')}</div>`).join('')}
<p class="obx-note">${icon('globe')}${esc(x.machine)}<span class="obx-tag mono">llms.txt</span></p>`, '');
  },
  tracking(ctx) {
    const x = t(ctx);
    return frame(ctx, x.trackingT, `<div class="obx-links">${x.linkRows.map(([u, c, l], i) =>
      `<div class="obx-linkrow" style="--d:${i * 0.18}s">${icon('link')}<span class="mono">${esc(u)}</span>
<b class="mono">${esc(c)}</b><small>${esc(x.clicks)}</small><b class="mono obx-leads">${esc(l)}</b><small>${esc(x.leads)}</small></div>`).join('')}</div>
<div class="obx-bars" aria-hidden="true">${[42, 58, 50, 72, 64, 88, 100].map((h, i) => `<span style="--h:${h}%;--d:${i * 0.12}s"></span>`).join('')}</div>
<p class="obx-note">${icon('target')}${esc(x.source)}</p>`, '', 5);
  },
};

/* All 23 Orbit modules (registry in nx-orbit saas/service.js MODULES),
 * grouped by the value they sell, not listed as bare names (owner
 * 2027-01-01: the landing page must sell; every feature shows what the
 * business gains). Honest activation limits stay in the note. */
const MODULE_GROUPS = {
  ar: [
    ['بيع واستقبال عملاء', [
      ['wrench','الخدمات','صفحات خدمات تبيع عنك وتستقبل الطلب مباشرة'],
      ['gift','المنتجات الرقمية','بع ملفات ودورات وقوالب بتسليم فوري'],
      ['truck','المنتجات الملموسة','منتجاتك معروضة بطلب واضح حتى باب العميل'],
      ['clock','الاشتراكات','دخل متكرر يجدد نفسه دون مطاردة'],
      ['calendar','الحجوزات','مواعيد تمتلئ وحدها وتذكير يقلل الغياب'],
      ['doc','النماذج','كل طلب يصلك مصنفًا جاهزًا للمتابعة'],
      ['users','العملاء والعملاء المحتملون','لا عميل يضيع بين الرسائل والملفات'],
      ['wallet','المالية والفواتير','فواتير ومدفوعات مرتبطة بكل طلب، بوابة دفع بمفاتيح منشأتك'],
    ]],
    ['محتوى وانتشار واستحواذ', [
      ['doc','المدونة','مقالات تجيب عميلك من بحث قوقل وإجابات الذكاء'],
      ['calendar','تقويم المحتوى','خطة نشر شهر كامل تراها وتتحكم فيها'],
      ['chat','السوشال ميديا','حضور يومي مؤتمت باعتمادك قبل النشر'],
      ['star','سمعة قوقل','تقييمات تتحول إلى ثقة وردود جاهزة لاعتمادك'],
      ['layers','مكتبة الصور والمقاطع','أصول منشأتك جاهزة لكل منشور وصفحة'],
      ['target','الحملات التسويقية','حملات تعرف مصدر كل عميل جلبته'],
      ['users','شركاء التسويق','مسوقون يبيعون عنك بعمولة على نتيجة مؤكدة'],
      ['link','روابط التتبع','اعرف أي قناة تستحق ميزانيتك فعلًا'],
    ]],
    ['ذكاء وتحكم وقياس', [
      ['chart','التحليلات والإحصاءات','قراراتك على أرقام انتشارك لا على انطباع'],
      ['bolt','ربط مساعد الذكاء','مساعدك الذكي يشتغل على منصتك بأدوات آمنة'],
      ['cog','تصميم الصفحة بالذكاء','واجهة تتجدد بذوق نشاطك دون مصمم كل مرة'],
      ['shield','مركز التحقق والرصد','تحقق من حساب أو ادعاء قبل أن تبني عليه'],
      ['chat','المراسلات','ردود عملائك ومتابعتها من مكان واحد'],
      ['layers','التكاملات والبكسلات','قياس إعلاناتك وربط أدواتك الحالية'],
      ['bolt','الأوامر','مهام متكررة تنفذ بضغطة بدل خطوات يدوية'],
    ]],
  ],
  en: [
    ['Sell and receive customers', [
      ['wrench','Services','Service pages that sell for you and take the request directly'],
      ['gift','Digital products','Sell files, courses and templates with instant delivery'],
      ['truck','Physical products','Your products presented with a clear path to the customer door'],
      ['clock','Subscriptions','Recurring revenue that renews itself, no chasing'],
      ['calendar','Bookings','Appointments that fill themselves, reminders that cut no-shows'],
      ['doc','Forms','Every request arrives classified and ready to follow up'],
      ['users','Customers & leads','No customer lost between messages and files'],
      ['wallet','Finance & invoices','Invoices and payments tied to every order, gateway on your own keys'],
    ]],
    ['Content, reach and acquisition', [
      ['doc','Blog','Articles that bring customers from Google search and AI answers'],
      ['calendar','Content calendar','A full month of publishing you can see and control'],
      ['chat','Social media','Daily automated presence, approved by you before publishing'],
      ['star','Google Business reputation','Reviews turned into trust, reply drafts ready for your approval'],
      ['layers','Media library','Your photos and clips ready for every post and page'],
      ['target','Marketing campaigns','Campaigns where you know the source of every customer'],
      ['users','Affiliate marketing','Marketers selling for you, commission on confirmed results'],
      ['link','Tracking links','Know which channel truly deserves your budget'],
    ]],
    ['Intelligence, control and measurement', [
      ['chart','Analytics & statistics','Decisions on your growth numbers, not impressions'],
      ['bolt','AI connection (MCP)','Your AI assistant works on your platform through safe tools'],
      ['cog','AI page design','A storefront that refreshes in your brand taste, no designer each time'],
      ['shield','Verification center','Verify an account or claim before you build on it'],
      ['chat','Email center','Customer replies and follow-up from one place'],
      ['layers','Integrations & pixels','Measure your ads and connect the tools you already use'],
      ['bolt','Commands','Repetitive tasks done in one press instead of manual steps'],
    ]],
  ],
};
const MODULE_NOTE = {
  ar: 'الوحدات تفعّل حسب باقتك وحجم منشأتك، ولا تدفع عن وحدة لا تستخدمها. ربط سمعة قوقل المباشر يكتمل بعد اعتماد قوقل لواجهة ملف النشاط، وحتى يكتمل تعمل الاستيرادات اليدوية وروابط التقييم ومسودات الرد. بوابات الدفع تربط بمفاتيح منشأتك، ومركز التحقق يعمل ضمن حدود الحصص المتاحة.',
  en: 'Modules activate by your plan and business size; you do not pay for a module you do not use. The live Google reputation connection completes after Google approves the Business Profile API; until then manual import, review links and reply drafts work. Payment gateways connect with your own keys, and the verification center runs within available quotas.',
};
function modulesSection(p, ctx) {
  const lang = ctx.lang === 'en' ? 'en' : 'ar';
  const groups = MODULE_GROUPS[lang].map(([title, items]) => `<div class="obx-mod-group">
<h3>${esc(title)}</h3><div class="obx-mod-grid">${items.map(([ic, name, gain], i) =>
    `<article class="obx-mod" style="--d:${(i % 4) * 0.08}s">${icon(ic)}<div><b>${esc(name)}</b><p>${esc(gain)}</p></div></article>`).join('')}</div></div>`).join('');
  return `<div class="wrap obx-modules">
${p.eyebrow ? `<p class="eyebrow">${esc(p.eyebrow)}</p>` : ''}<h2>${esc(p.heading)}</h2>
${p.intro ? `<p class="lp-intro">${inline(p.intro)}</p>` : ''}${groups}
<p class="obx-note">${icon('shield')}${esc(MODULE_NOTE[lang])}</p></div>`;
}

function register(def) {
  def({
    type: 'orbit_journey', category: 'persuasion',
    variants: Object.keys(screens),
    description: 'Orbit White Label section: copy beside a realistic simulation of that feature screen (no side rail or menu — feature illustration only, not the platform shape; sample business, avatars, status pills, timelines, charts, notifications): built-in business website on the client domain, content and blog editor with visibility score, automated social publishing behind an approval gate with a week calendar, Google reputation with reviews, reply drafts and complaint themes, requests/bookings/products inbox in one panel, growth analytics with chart and funnel, search and AI answer visibility with llms, tracked links with clicks and leads. Orbit is a website and growth control system for businesses, not an ERP. Sample data, labelled illustrative.',
    schema: { type: 'object', required: ['heading'], properties: {
      eyebrow: T(60), heading: HEADING, intro: RICH(400), points: list(RICH(180), 6, 0) } },
    render: (p, s, ctx) => `<div class="wrap obx-sec obx-sec-${s.variant}">
<div class="obx-copy">${p.eyebrow ? `<p class="eyebrow">${esc(p.eyebrow)}</p>` : ''}<h2>${esc(p.heading)}</h2>
${p.intro ? `<p class="lp-intro">${inline(p.intro)}</p>` : ''}${pointsList(p.points)}</div>
<div class="obx-vis" data-isx-reveal>${screens[s.variant](ctx)}</div></div>`,
  });
  def({
    type: 'orbit_modules', category: 'persuasion', variants: ['grid'],
    description: 'All 23 Orbit modules grouped by selling value (sell/receive, content/reach/acquisition, intelligence/control/measurement), each with icon, module name and the gain for the business, plus honest activation limits. Orbit is a website and growth control system, not an ERP; no side rail.',
    schema: { type: 'object', required: ['heading'], properties: { eyebrow: T(60), heading: HEADING, intro: RICH(400) } },
    render: (p, s, ctx) => modulesSection(p, ctx),
  });
}

module.exports = { register, heroScreen, MODULE_GROUPS };
