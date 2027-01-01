'use strict';
/* Automated Personal Website sections (owner 2027-01-01): the second of the
 * three white-label products, built like iSales but its own design — deep
 * emerald with mint and gold, an editorial personal-presence feel. Each
 * variant simulates the real screen for that feature (personal site, articles
 * in the owner's name, social publishing behind an approval gate, an agent
 * answering from approved knowledge, classified requests/opportunities,
 * analytics, tracked links, MCP for agents). Sample data, labelled
 * illustrative; no real personal data is shown. Server-rendered and readable
 * without JS; landing.js adds reveal, counters and typing. */
const S = require('./shared');
const { T, RICH, HEADING, list, esc, inline, icon, pointsList } = S;

const L = {
  ar: { live: 'مباشر', sample: 'محاكاة توضيحية ببيانات تجريبية',
    steps: ['موقع', 'مقال', 'منشور', 'رد', 'فرصة'],
    name: 'اسمك هنا', role: 'رائد أعمال وباني منصات', domain: 'yourname.sa',
    caps: ['بناء المنصات', 'أتمتة العمليات', 'الشراكات'],
    articlePub: 'نُشر مقال جديد باسمك', postOk: 'منشور بانتظار اعتمادك', opp: 'فرصة شراكة جديدة',
    siteT: 'موقعك الشخصي', doors: [['شراكة', 'باب مفتوح'], ['تعاون', 'باب مفتوح'], ['تواصل', 'نموذج واحد']],
    articlesT: 'مقالات باسمك', draft: 'مسودة', review: 'مراجعتك', published: 'منشور',
    artTitle: 'كيف تبني حضورك الرقمي دون فريق محتوى؟',
    socialT: 'النشر الاجتماعي', approve: 'اعتماد', edit: 'تعديل', scheduled: 'مجدول 20:30',
    postText: 'الحضور الرقمي لا يحتاج فريقًا كاملًا، يحتاج نظامًا يعمل كل يوم.',
    agentT: 'وكيل موقعك', q: 'هل تقبل شراكات في قطاع اللوجستيات؟',
    a: 'نعم، عبر شركته يعمل على أنظمة اللوجستيات والتتبع. أترك طلبك وسيراجعه بنفسه.',
    fromKb: 'من معرفة معتمدة منك فقط', noInvent: 'لا يخترع إجابات عنك',
    reqT: 'طلبات وفرص', reqs: [['شراكة', 'شركة لوجستيات تطلب اجتماعًا'], ['تعاون', 'منصة تطلب تكاملًا'], ['استشارة', 'سؤال عن الأتمتة']],
    classified: 'مصنفة وجاهزة لقرارك',
    analyticsT: 'تحليلات الحضور', visits: 'زيارات الموقع', reads: 'قراءات المقالات', reqCount: 'طلبات واردة',
    trackingT: 'روابط متتبعة', linkRow: 'رابط مقال في منشور', source: 'المصدر معروف لكل طلب',
    mcpT: 'وكلاء يقرؤون موقعك', mcpRows: [['وكيل عميل', 'قرأ قدراتك'], ['وكيل شريك', 'أرسل طلبًا منظمًا'], ['محرك إجابة', 'استشهد بمقالك']],
    machine: 'مقروء للبشر والوكلاء معًا' },
  en: { live: 'Live', sample: 'Illustrative simulation, sample data',
    steps: ['Site', 'Article', 'Post', 'Reply', 'Opportunity'],
    name: 'Your name here', role: 'Entrepreneur and platform builder', domain: 'yourname.sa',
    caps: ['Platform building', 'Operations automation', 'Partnerships'],
    articlePub: 'New article published in your name', postOk: 'Post awaiting your approval', opp: 'New partnership opportunity',
    siteT: 'Your personal site', doors: [['Partnership', 'Open door'], ['Collaboration', 'Open door'], ['Contact', 'One form']],
    articlesT: 'Articles in your name', draft: 'Draft', review: 'Your review', published: 'Published',
    artTitle: 'How to build a digital presence without a content team',
    socialT: 'Social publishing', approve: 'Approve', edit: 'Edit', scheduled: 'Scheduled 20:30',
    postText: 'A digital presence does not need a full team. It needs a system that works every day.',
    agentT: 'Your site agent', q: 'Do you accept partnerships in logistics?',
    a: 'Yes — through his company he works on logistics and tracking systems. Leave your request and he will review it himself.',
    fromKb: 'From knowledge you approved only', noInvent: 'It never invents answers about you',
    reqT: 'Requests and opportunities', reqs: [['Partnership', 'Logistics company requesting a meeting'], ['Collaboration', 'Platform requesting an integration'], ['Consulting', 'Question about automation']],
    classified: 'Classified and ready for your decision',
    analyticsT: 'Presence analytics', visits: 'Site visits', reads: 'Article reads', reqCount: 'Incoming requests',
    trackingT: 'Tracked links', linkRow: 'Article link in a post', source: 'Every request carries its source',
    mcpT: 'Agents read your site', mcpRows: [['Customer agent', 'Read your capabilities'], ['Partner agent', 'Sent a structured request'], ['Answer engine', 'Cited your article']],
    machine: 'Readable by people and agents alike' },
};
const t = (ctx) => L[ctx.lang === 'en' ? 'en' : 'ar'];
const frame = (ctx, title, inner, cls = '') => `<figure class="psx-frame ${cls}">
<div class="psx-bar"><span></span><span></span><span></span><b>${esc(title)}</b><em class="psx-live"><i></i>${t(ctx).live}</em></div>
<div class="psx-screen">${inner}</div><figcaption class="psx-sample">${t(ctx).sample}</figcaption></figure>`;

/* Hero visual: the personal site itself in an editorial frame, floating
 * live cards for article/post/opportunity, and the presence line under it. */
function heroScreen(ctx) {
  const x = t(ctx);
  const screen = frame(ctx, x.domain, `<div class="psx-id"><span class="psx-avatar" aria-hidden="true"></span>
<div><b>${esc(x.name)}</b><small>${esc(x.role)}</small></div></div>
<ul class="psx-caps">${x.caps.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
<div class="psx-doors">${x.doors.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>`, 'psx-hero-frame');
  const cards = [[x.articlePub, 'doc'], [x.postOk, 'check'], [x.opp, 'bolt']]
    .map(([label, ic], i) => `<div class="psx-float psx-float-${i}" aria-hidden="true">${icon(ic)}<span>${esc(label)}</span></div>`).join('');
  const line = `<ol class="psx-line" aria-label="${esc(x.steps.join(' → '))}">${x.steps.map((s, i) => `<li style="--d:${i * 0.35}s"><i></i><span>${esc(s)}</span></li>`).join('')}</ol>`;
  return `<div class="psx-hero">${screen}${cards}${line}</div>`;
}

const screens = {
  site(ctx) {
    const x = t(ctx);
    return frame(ctx, x.siteT, `<div class="psx-id"><span class="psx-avatar" aria-hidden="true"></span>
<div><b>${esc(x.name)}</b><small>${esc(x.role)}</small></div><span class="psx-dom mono">${esc(x.domain)}</span></div>
<ul class="psx-caps">${x.caps.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
<div class="psx-doors">${x.doors.map(([k, v], i) => `<div style="--d:${i * 0.18}s"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>`);
  },
  articles(ctx) {
    const x = t(ctx);
    return frame(ctx, x.articlesT, `<p class="psx-art" data-isx-type="${esc(x.artTitle)}">${esc(x.artTitle)}</p>
<ol class="psx-flow">${[x.draft, x.review, x.published].map((s, i) => `<li style="--d:${i * 0.4}s"><i></i><span>${esc(s)}</span></li>`).join('')}</ol>
<p class="psx-note">${icon('doc')}${esc(x.articlePub)}</p>`);
  },
  social(ctx) {
    const x = t(ctx);
    return frame(ctx, x.socialT, `<p class="psx-post">${esc(x.postText)}</p>
<div class="psx-gate"><span class="psx-btn is-on">${icon('check')}${esc(x.approve)}</span>
<span class="psx-btn">${esc(x.edit)}</span><small class="mono">${esc(x.scheduled)}</small></div>`);
  },
  agent(ctx) {
    const x = t(ctx);
    return frame(ctx, x.agentT, `<p class="psx-q">${esc(x.q)}</p>
<p class="psx-a" data-isx-type="${esc(x.a)}">${esc(x.a)}</p>
<p class="psx-note">${icon('shield')}${esc(x.fromKb)}</p>
<p class="psx-note">${icon('lock')}${esc(x.noInvent)}</p>`);
  },
  requests(ctx) {
    const x = t(ctx);
    return frame(ctx, x.reqT, `${x.reqs.map(([tag, msg], i) => `<div class="psx-req" style="--d:${i * 0.2}s"><span class="psx-tag">${esc(tag)}</span><p>${esc(msg)}</p></div>`).join('')}
<p class="psx-note">${icon('check')}${esc(x.classified)}</p>`);
  },
  analytics(ctx) {
    const x = t(ctx);
    const rows = [[x.visits, 12480], [x.reads, 3920], [x.reqCount, 47]];
    return frame(ctx, x.analyticsT, `<div class="psx-kpis">${rows.map(([k, v]) => `<div class="psx-kpi"><small>${esc(k)}</small><b class="mono" data-isx-count="${v}">${v}</b></div>`).join('')}</div>
<div class="psx-bars" aria-hidden="true">${[38, 52, 44, 66, 58, 82, 96].map((h, i) => `<span style="--h:${h}%;--d:${i * 0.12}s"></span>`).join('')}</div>`);
  },
  tracking(ctx) {
    const x = t(ctx);
    return frame(ctx, x.trackingT, `<div class="psx-link"><span class="mono">yourname.sa/go/article</span><b class="mono">318</b></div>
<p class="psx-note">${icon('link')}${esc(x.linkRow)}</p>
<p class="psx-note">${icon('target')}${esc(x.source)}</p>`);
  },
  mcp(ctx) {
    const x = t(ctx);
    return frame(ctx, x.mcpT, `${x.mcpRows.map(([who, what], i) => `<div class="psx-req" style="--d:${i * 0.2}s"><span class="psx-tag">${esc(who)}</span><p>${esc(what)}</p></div>`).join('')}
<p class="psx-note">${icon('globe')}${esc(x.machine)}</p>`);
  },
};

function register(def) {
  def({
    type: 'personal_journey', category: 'persuasion',
    variants: Object.keys(screens),
    description: 'Automated Personal Website section: copy beside a simulation of that feature screen (personal site on the owner domain, articles published in the owner name, social publishing behind an approval gate, an agent answering from approved knowledge only, classified requests and opportunities, presence analytics, tracked links, MCP readability for agents). Sample data, labelled illustrative, no real personal data.',
    schema: { type: 'object', required: ['heading'], properties: {
      eyebrow: T(60), heading: HEADING, intro: RICH(400), points: list(RICH(180), 6, 0) } },
    render: (p, s, ctx) => `<div class="wrap psx-sec psx-sec-${s.variant}">
<div class="psx-copy">${p.eyebrow ? `<p class="eyebrow">${esc(p.eyebrow)}</p>` : ''}<h2>${esc(p.heading)}</h2>
${p.intro ? `<p class="lp-intro">${inline(p.intro)}</p>` : ''}${pointsList(p.points)}</div>
<div class="psx-vis" data-isx-reveal>${screens[s.variant](ctx)}</div></div>`,
  });
}

module.exports = { register, heroScreen };
