// HTML for the blog pages. They reuse the site's design system (nx.css),
// header and footer, and add a small blog stylesheet (bx-* classes).
import { config, CATEGORIES } from './config.js';
import { esc } from './markdown.js';

export const T = {
  ar: {
    dir: 'rtl', locale: 'ar_SA', other: 'en',
    home: 'الرئيسية', blog: 'المدونة', blogName: 'مدونة NX',
    heroTitle: 'رؤى عملية <span class="g">للتحول الرقمي</span>',
    heroLede: 'مقالات واضحة عن التحول الرقمي والتقنية المالية والربط الحكومي وتجربة العملاء، يكتبها فريق NX من واقع بناء المنصات للشركات في السوق السعودي.',
    metaDesc: 'مدونة NX Solutions: مقالات عملية عن التحول الرقمي والتقنية المالية والربط الحكومي والامتثال وتجربة العملاء للشركات في السعودية.',
    all: 'الكل', read: 'اقرأ المقال',
    minRead: (m) => (m === 1 ? 'دقيقة قراءة' : m === 2 ? 'دقيقتا قراءة' : m <= 10 ? `${m} دقائق قراءة` : `${m} دقيقة قراءة`),
    updated: 'آخر تحديث', toc: 'محتوى المقال', share: 'شارك المقال', copy: 'نسخ الرابط', copied: 'تم النسخ', readFull: 'اقرأ المقال كاملاً:',
    faq: 'أسئلة شائعة', related: 'مقالات ذات صلة', empty: 'المقالات الأولى في الطريق. تابعنا قريباً.',
    author: 'فريق NX Solutions', latest: 'أحدث مقال',
    summary: 'باختصار', takeaways: 'أهم النقاط', topics: 'نكتب عن',
    search: 'ابحث في المقالات', noResults: 'لا توجد مقالات تطابق بحثك.', latestH: 'أحدث المقالات',
    follow: 'تابع NX', followText: 'محتوى يومي عن التقنية والأعمال في السعودية على حساباتنا.',
    listen: 'استمع للمقال', pause: 'إيقاف مؤقت', resume: 'متابعة الاستماع',
    askAi: 'اسأل الذكاء الاصطناعي عن هذا المقال', askPrompt: 'لخّص لي أهم ما في هذا المقال وكيف أطبقه في منشأتي:',
    shareNative: 'مشاركة', top: 'للأعلى', shareCard: 'شارك',
    allH: 'جميع المقالات', more: 'عرض المزيد', results: 'نتائج البحث', count: (n) => (n === 1 ? 'مقال واحد' : n === 2 ? 'مقالان' : n <= 10 ? `${n} مقالات` : `${n} مقالاً`),
    listenMin: (m) => `استمع للمقال · ${m === 1 ? 'دقيقة' : m === 2 ? 'دقيقتان' : m <= 10 ? `${m} دقائق` : `${m} دقيقة`}`, speed: 'سرعة التشغيل', audioNote: 'نسخة صوتية من المقال',
    podcast: 'بودكاست المقال', podcastListen: 'استمع للحلقة', podcastNote: 'حلقة بودكاست عن هذا المقال',
    about: 'عن NX Solutions',
    aboutText: 'NX Solutions شركة تقنية سعودية، شريك المنشآت والشركات الناشئة في بناء منصاتها الرقمية وتطويرها وتجهيزها للامتثال التنظيمي، لتنمو أعمالها بثقة.',
    aboutLink: 'تعرّف على حلولنا',
    preview: 'معاينة: هذه الصفحة غير منشورة ولا يراها الزوار.',
    cta: { title: 'تفكر في خطوتك الرقمية القادمة؟', text: 'فريق NX يساعدك تختار الحل المناسب وتبنيه بمعايير السوق السعودي، من الفكرة إلى الإطلاق.', label: 'ابدأ مشروعك', href: '/ar/#contact' },
    notFound: 'هذا المقال غير موجود أو تم نقله.', back: 'العودة للمدونة',
    dateFmt: new Intl.DateTimeFormat('ar-SA-u-nu-latn-ca-gregory', { day: 'numeric', month: 'long', year: 'numeric' }),
  },
  en: {
    dir: 'ltr', locale: 'en_US', other: 'ar',
    home: 'Home', blog: 'Blog', blogName: 'NX Blog',
    heroTitle: 'Practical insight for <span class="g">digital transformation</span>',
    heroLede: 'Clear, practical articles on digital transformation, fintech, government integration and customer experience, written by the NX team from building platforms for businesses in Saudi Arabia.',
    metaDesc: 'The NX Solutions blog: practical articles on digital transformation, fintech, government integration, compliance and customer experience for businesses in Saudi Arabia.',
    all: 'All', read: 'Read article', minRead: (m) => `${m} min read`,
    updated: 'Updated', toc: 'In this article', share: 'Share', copy: 'Copy link', copied: 'Copied', readFull: 'Read the full article:',
    faq: 'FAQ', related: 'Related articles', empty: 'Our first articles are on their way. Check back soon.',
    author: 'NX Solutions Team', latest: 'Latest article',
    summary: 'In short', takeaways: 'Key takeaways', topics: 'We write about',
    search: 'Search articles', noResults: 'No articles match your search.', latestH: 'Latest articles',
    follow: 'Follow NX', followText: 'Daily insight on technology and business in Saudi Arabia on our channels.',
    listen: 'Listen to this article', pause: 'Pause', resume: 'Resume',
    askAi: 'Ask AI about this article', askPrompt: 'Summarise the key points of this article and how I can apply them in my business:',
    shareNative: 'Share', top: 'Top', shareCard: 'Share',
    allH: 'All articles', more: 'Show more', results: 'Search results', count: (n) => (n === 1 ? '1 article' : `${n} articles`),
    listenMin: (m) => `Listen · ${m} min`, speed: 'Playback speed', audioNote: 'Audio version of this article',
    podcast: 'Article podcast', podcastListen: 'Listen to the episode', podcastNote: 'Podcast episode about this article',
    about: 'About NX Solutions',
    aboutText: 'NX Solutions is a Saudi technology company that partners with enterprises and startups to build, evolve and make their digital platforms compliance-ready, so their business grows with confidence.',
    aboutLink: 'Explore our solutions',
    preview: 'Preview: this page is not published and visitors cannot see it.',
    cta: { title: 'Planning your next digital move?', text: 'The NX team helps you choose the right solution and build it to Saudi market standards, from idea to launch.', label: 'Start your project', href: '/en/#contact' },
    notFound: 'This article does not exist or has moved.', back: 'Back to the blog',
    dateFmt: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
  },
};

// Each meta item is isolated so Arabic, English and numbers never reorder.
const meta = (parts) => parts.filter(Boolean).map((x) => `<span class="bx-mi">${x}</span>`).join('<span class="bx-dot"> · </span>');

export const ORG = {
  '@type': 'Organization',
  name: 'NX Solutions',
  url: config.siteUrl,
  logo: { '@type': 'ImageObject', url: `${config.siteUrl}/assets/images/logo.png` },
  sameAs: [
    'https://x.com/nx_saudi',
    'https://www.instagram.com/nx.saudi',
    'https://www.tiktok.com/@nx.saudi',
    'https://www.snapchat.com/add/nx.saudi',
  ],
};


const IC = {
  wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.7 11.8 11.8 0 004.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 001.8-1.2 2.2 2.2 0 00.1-1.3c0-.1-.2-.2-.4-.3z"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L2 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg>',
  li: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4.98 3.5a2.5 2.5 0 11-.02 5 2.5 2.5 0 01.02-5zM3 9h4v12H3zM9 9h3.8v1.7h.1c.5-1 1.8-2 3.7-2 4 0 4.7 2.6 4.7 6V21h-4v-5.6c0-1.3 0-3-1.9-3s-2.1 1.4-2.1 2.9V21H9z"/></svg>',
  tg: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21.9 4.6l-3 14.3c-.2 1-.8 1.3-1.7.8l-4.6-3.4-2.2 2.1c-.2.2-.5.5-1 .5l.4-4.7 8.5-7.7c.4-.3-.1-.5-.6-.2L7.2 12.9 2.7 11.5c-1-.3-1-1 .2-1.5l17.6-6.8c.8-.3 1.6.2 1.4 1.4z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5L12 13l8.5-6.5"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 001.5.9l10.4-6.5a1 1 0 000-1.8L9.5 4.6A1 1 0 008 5.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  ig: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>',
  tt: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.6 3c.4 2.1 1.7 3.6 3.9 3.9v3.1a7.6 7.6 0 01-3.9-1.2v6.4A6.3 6.3 0 1110.3 9v3.2a3.1 3.1 0 102.2 3V3z"/></svg>',
  sc: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5c3 0 5.2 2.3 5.2 5.3v2.6c.6.3 1.4.1 1.8-.1.6-.2 1 .5.4.9-.6.4-1.6.8-2.1 1 .5 1.7 2 3.3 3.8 3.8.5.2.4.8-.1.9-.8.2-1.6.3-2 .6-.3.3-.2 1.1-.7 1.2-.7.1-1.4-.3-2.5 0-1.2.3-2 1.6-3.8 1.6s-2.6-1.3-3.8-1.6c-1.1-.3-1.8.1-2.5 0-.5-.1-.4-.9-.7-1.2-.4-.3-1.2-.4-2-.6-.5-.1-.6-.7-.1-.9 1.8-.5 3.3-2.1 3.8-3.8-.5-.2-1.5-.6-2.1-1-.6-.4-.2-1.1.4-.9.4.2 1.2.4 1.8.1V7.8c0-3 2.2-5.3 5.2-5.3z"/></svg>',
};

const SOCIAL = [
  ['x', 'X', 'https://x.com/nx_saudi'],
  ['ig', 'Instagram', 'https://www.instagram.com/nx.saudi'],
  ['tt', 'TikTok', 'https://www.tiktok.com/@nx.saudi'],
  ['sc', 'Snapchat', 'https://www.snapchat.com/add/nx.saudi'],
];

// Cut text at a word boundary.
function clip(text, max) {
  const x = String(text || '').replace(/\s+/g, ' ').trim();
  if (x.length <= max) return x;
  const cut = x.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,،.؛:;]+$/, '')}…`;
}

// UTM convention (owner 6.98, same as the Hub): share buttons tag the article
// link utm_source=<platform>, utm_medium=share-button, utm_campaign=<article slug>,
// so shared visits are attributed in analytics. Canonical/og URLs stay clean.
function taggedShare(url, source) {
  try {
    const u = new URL(abs(url));
    const seg = u.pathname.split('/').filter(Boolean);
    const campaign = seg[seg.length - 1] || 'blog';
    if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', source);
    if (!u.searchParams.has('utm_medium')) u.searchParams.set('utm_medium', 'share-button');
    if (!u.searchParams.has('utm_campaign')) u.searchParams.set('utm_campaign', campaign);
    return u.toString();
  } catch (_) { return abs(url); }
}

// What a shared article says: title, a real summary and the link.
// The link preview (image, title, description) comes from the og: tags.
function shareMsg(lang, d, url) {
  const t = T[lang];
  const link = taggedShare(url, 'copy');
  const title = String(d.title || '');
  const sum = clip(d.summary || d.description, 340);
  return {
    link, title, sum,
    wa: `*${title}*\n\n${sum}\n\n${t.readFull}\n${taggedShare(url, 'whatsapp')}`,
    x: `${title}\n\n${clip(d.description || sum, Math.max(60, 250 - title.length))}`,
    tg: `${title}\n\n${sum}`,
    mailBody: `${sum}\n\n${t.readFull}\n${taggedShare(url, 'email')}`,
    native: `${title}\n\n${sum}\n\n${t.readFull}\n${taggedShare(url, 'native')}`,
    nativeLink: taggedShare(url, 'native'),
  };
}

const enc = encodeURIComponent;
const waHref = (m) => `https://wa.me/?text=${enc(m.wa)}`;

// Share links for one article. kind: 'row' (labelled buttons) or 'icons'.
function shareLinks(lang, url, d, kind = 'icons') {
  const t = T[lang];
  const m = shareMsg(lang, d, url);
  const items = [
    ['wa', 'WhatsApp', waHref(m)],
    ['x', 'X', `https://twitter.com/intent/tweet?url=${enc(taggedShare(url, 'x'))}&amp;text=${enc(m.x)}`],
    ['li', 'LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${enc(taggedShare(url, 'linkedin'))}`],
    ['tg', 'Telegram', `https://t.me/share/url?url=${enc(taggedShare(url, 'telegram'))}&amp;text=${enc(m.tg)}`],
    ['mail', lang === 'ar' ? 'البريد' : 'Email', `mailto:?subject=${enc(m.title)}&amp;body=${enc(m.mailBody)}`],
  ];
  const links = items.map(([k, label, href]) => `<a class="bx-s bx-s-${k}" href="${href}" target="_blank" rel="noopener" aria-label="${esc(label)}" title="${esc(label)}">${IC[k]}${kind === 'row' ? `<span>${esc(label)}</span>` : ''}</a>`).join('');
  return `${links}<button type="button" class="bx-s bx-copy" data-url="${esc(m.link)}" data-copied="${esc(t.copied)}" aria-label="${esc(t.copy)}" title="${esc(t.copy)}">${IC.copy}${kind === 'row' ? `<span>${esc(t.copy)}</span>` : ''}</button>${nativeBtn(t, m, kind === 'row' ? t.shareNative : null)}`;
}

function nativeBtn(t, m, label, aria) {
  return `<button type="button" class="bx-s bx-native" data-url="${esc(m.nativeLink || m.link)}" data-title="${esc(m.title)}" data-text="${esc(m.native)}" aria-label="${esc(aria || t.shareNative)}" title="${esc(aria || t.shareNative)}" hidden>${IC.share}${label ? `<span>${esc(label)}</span>` : ''}</button>`;
}

function followBand(lang) {
  const t = T[lang];
  return `<section class="bx-follow"><div class="wrap"><div class="bx-follow-in">
  <div><b>${esc(t.follow)}</b><p>${esc(t.followText)}</p></div>
  <div class="bx-follow-links">${SOCIAL.map(([k, label, href]) => `<a href="${href}" target="_blank" rel="noopener me" aria-label="${label}" title="${label}">${IC[k]}</a>`).join('')}</div>
</div></div></section>`;
}

const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

export const fmtDate = (lang, d) => {
  const x = new Date(d);
  return isNaN(x) ? '' : T[lang].dateFmt.format(x);
};

export const catLabel = (lang, key) => (CATEGORIES[key] ? CATEGORIES[key][lang] : '');

export const postUrl = (lang, slug) => `/${lang}/blog/${slug}/`;
export const abs = (p) => (/^https?:/.test(p) ? p : config.siteUrl + p);

function head({ lang, shell, title, ogTitle, description, canonical, alternates, image, imageMeta = '', type, noindex, jsonld, assetsV, extraMeta = '' }) {
  const t = T[lang];
  const alt = (alternates || []).map((a) => `<link rel="alternate" hreflang="${a.lang}" href="${abs(a.href)}">`).join('\n');
  const xdef = (alternates || []).length > 1 ? `\n<link rel="alternate" hreflang="x-default" href="${abs((alternates.find((a) => a.lang === 'ar') || alternates[0]).href)}">` : '';
  const img = image ? abs(image) : `${config.siteUrl}/assets/images/og-cover.png`;
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${t.dir}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${noindex ? '<meta name="robots" content="noindex, nofollow">' : `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">\n${shell.gtmHead}`}
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${canonical ? `<link rel="canonical" href="${abs(canonical)}">` : ''}
${alt}${xdef}
<meta property="og:type" content="${type || 'website'}">
${extraMeta}
<meta property="og:site_name" content="NX Solutions">
<meta property="og:locale" content="${t.locale}">
<meta property="og:title" content="${esc(ogTitle || title)}">
<meta property="og:description" content="${esc(description)}">
${canonical ? `<meta property="og:url" content="${abs(canonical)}">` : ''}
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:secure_url" content="${esc(img)}">
${imageMeta}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@nx_saudi">
<meta name="twitter:title" content="${esc(ogTitle || title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(img)}">
<link rel="alternate" type="application/rss+xml" title="${esc(t.blogName)}" href="${config.siteUrl}/${lang}/blog/rss.xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${shell.fonts}
${shell.css}
<link rel="stylesheet" href="/${lang}/blog/_a/blog.css?v=${assetsV}">
${shell.icons}
${shell.theme}
${(jsonld || []).map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>`;
}

function bodyOpen({ lang, shell, switchTo, noindex }) {
  const nav = shell.nav
    .replace('__LANG_SWITCH__', switchTo)
    .replace(`href="/${lang}/blog/"`, `href="/${lang}/blog/" class="active"`);
  return `<body class="p-work p-blog">
${noindex ? '' : shell.gtmBody}
${nav}`;
}

function bodyClose({ lang, shell, assetsV, preview }) {
  return `${preview ? `<div class="bx-preview" role="status">${esc(T[lang].preview)}</div>` : ''}
${shell.footer}
${shell.script}
<script src="/${lang}/blog/_a/blog.js?v=${assetsV}" defer></script>
</body>
</html>
`;
}

function ctaBlock(lang, cta) {
  const c = { ...T[lang].cta, ...(cta || {}) };
  return `<section class="sec bx-cta-sec"><div class="wrap"><div class="cta rv">
  <h2>${esc(c.title)}</h2>
  <p>${esc(c.text)}</p>
  <a href="${esc(c.href)}" class="btn btn-primary">${esc(c.label)} ${ARROW}</a>
</div></div></section>`;
}

function card(lang, p, { big, feat, cls = '' } = {}) {
  const t = T[lang];
  const url = postUrl(lang, p.slug);
  const sm = shareMsg(lang, p.data, url);
  const cover = p.data.cover
    ? `<img src="${esc(p.data.cover)}" alt="${esc(p.data.coverAlt || p.data.title)}" width="1200" height="630" ${big || feat ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`
    : '<span class="bx-noimg" aria-hidden="true">NX</span>';
  const search = `${p.data.title} ${p.data.description} ${p.data.summary || ''} ${(p.data.tags || []).join(' ')} ${catLabel(lang, p.data.category)}`.toLowerCase();
  return `<article class="bx-card${big ? ' bx-card-big' : ''}${feat ? ' bx-card-feat' : ''}${cls}" data-search="${esc(search)}">
  <a class="bx-cover" href="${url}" tabindex="-1" aria-hidden="true">${cover}</a>
  <div class="bx-card-body">
    <a class="bx-pill" href="/${lang}/blog/c/${esc(p.data.category)}/">${esc(catLabel(lang, p.data.category))}</a>
    <h${big || feat ? 2 : 3} class="bx-card-title"><a href="${url}">${esc(p.data.title)}</a></h${big || feat ? 2 : 3}>
    <p class="bx-card-desc">${esc(big || feat ? (p.data.summary || p.data.description) : p.data.description)}</p>
    <div class="bx-card-foot">
      <span class="bx-meta mono">${meta([esc(fmtDate(lang, p.data.date)), esc(t.minRead(p.minutes))])}</span>
      <span class="bx-card-share">
        <a class="bx-s bx-s-wa" href="${waHref(sm)}" target="_blank" rel="noopener" aria-label="WhatsApp" title="WhatsApp">${IC.wa}</a>
        ${nativeBtn(t, sm, null, t.shareCard)}
        <button type="button" class="bx-s bx-copy" data-url="${esc(taggedShare(url, 'copy'))}" data-copied="${esc(t.copied)}" aria-label="${esc(t.copy)}" title="${esc(t.copy)}">${IC.copy}</button>
      </span>
    </div>
    ${big || feat ? `<a class="btn btn-primary bx-read" href="${url}">${esc(t.read)} ${ARROW}</a>` : ''}
  </div>
</article>`;
}

// Compact row for the "latest" list beside the featured article.
function mini(lang, p) {
  const t = T[lang];
  const url = postUrl(lang, p.slug);
  const img = p.data.cover
    ? `<img src="${esc(p.data.cover)}" alt="" width="1200" height="630" loading="lazy" decoding="async">`
    : '<span class="bx-noimg" aria-hidden="true">NX</span>';
  return `<article class="bx-mini">
  <a class="bx-mini-img" href="${url}" tabindex="-1" aria-hidden="true">${img}</a>
  <div class="bx-mini-b">
    <span class="bx-mini-cat">${esc(catLabel(lang, p.data.category))}</span>
    <h3><a href="${url}">${esc(p.data.title)}</a></h3>
    <span class="bx-meta mono">${meta([esc(fmtDate(lang, p.data.date)), esc(t.minRead(p.minutes))])}</span>
  </div>
</article>`;
}

const PAGE = 9; // cards shown in "All articles" before "Show more"

export function indexPage({ lang, shell, posts, category, categoriesUsed, catCounts = {}, total, catLangs, assetsV }) {
  const t = T[lang];
  const base = `/${lang}/blog/`;
  const canonical = category ? `${base}c/${category}/` : base;
  const title = category ? `${catLabel(lang, category)} | ${t.blogName}` : `${t.blogName} | NX Solutions`;
  const chip = (href, label, n, on) => `<a class="chip${on ? ' on' : ''}" href="${href}"${on ? ' aria-current="page"' : ''}>${esc(label)}<span class="bx-chip-n">${n}</span></a>`;
  const chips = [chip(base, t.all, total ?? posts.length, !category)]
    .concat(categoriesUsed.map((k) => chip(`${base}c/${k}/`, catLabel(lang, k), catCounts[k] || 0, k === category)))
    .join('');

  // Home: featured article beside the next four, then every article in a grid
  // (the first five are hidden there until the reader searches).
  const topN = category ? 0 : Math.min(posts.length, 5);
  const [first, ...next] = posts.slice(0, topN);
  const top = !topN ? '' : `<section class="bx-top${next.length ? '' : ' bx-top-solo'}">
  <div class="bx-top-main">${card(lang, first, { big: !next.length, feat: Boolean(next.length) })}</div>
  ${next.length ? `<aside class="bx-top-side" aria-label="${esc(t.latestH)}">
    <div class="bx-side-h">${esc(t.latestH)}</div>
    ${next.map((p) => mini(lang, p)).join('\n')}
  </aside>` : ''}
</section>`;
  const rest = posts.length - topN;
  let shown = 0;
  const gridCards = posts.map((p, i) => {
    const dup = i < topN;
    const more = !dup && shown++ >= PAGE;
    return card(lang, p, { cls: `${dup ? ' bx-dup' : ''}${more ? ' bx-more' : ''}` });
  }).join('\n');
  const gridHead = category ? `${catLabel(lang, category)}` : t.allH;
  const list = !posts.length
    ? `<p class="bx-empty">${esc(t.empty)}</p>`
    : `${top}
<section class="bx-all${rest ? '' : ' bx-all-empty'}">
  <div class="bx-sec-h"><h2 data-l-search="${esc(t.results)}" data-l-default="${esc(gridHead)}">${esc(gridHead)}</h2><span class="mono bx-count" data-n="${category ? posts.length : rest}">${esc(t.count(category ? posts.length : rest))}</span></div>
  <div class="bx-grid">${gridCards}</div>
  ${rest > PAGE ? `<div class="bx-more-wrap"><button type="button" class="btn btn-ghost bx-more-btn">${esc(t.more)}</button></div>` : ''}
  <p class="bx-empty bx-noresults" hidden>${esc(t.noResults)}</p>
</section>`;

  const jsonld = [{
    '@context': 'https://schema.org', '@type': 'Blog', name: t.blogName, url: abs(canonical), inLanguage: lang,
    publisher: ORG,
    blogPost: posts.slice(0, 20).map((p) => ({ '@type': 'BlogPosting', headline: p.data.title, url: abs(postUrl(lang, p.slug)), datePublished: p.data.date, image: p.data.cover || undefined })),
  }, breadcrumbs(lang, category ? [[t.blog, base], [catLabel(lang, category), canonical]] : [[t.blog, base]])];

  return head({
    lang, shell, title, description: t.metaDesc, canonical, assetsV, jsonld,
    alternates: category
      ? (catLangs || [lang]).map((l) => ({ lang: l, href: `/${l}/blog/c/${category}/` }))
      : [{ lang: 'ar', href: '/ar/blog/' }, { lang: 'en', href: '/en/blog/' }],
  }) + bodyOpen({ lang, shell, switchTo: category && (catLangs || []).includes(t.other) ? `/${t.other}/blog/c/${category}/` : `/${t.other}/blog/` }) + `
<header class="phero bx-hero">
  <div class="wrap">
    <div class="crumb"><a href="/${lang}/">${esc(t.home)}</a> / ${category ? `<a href="${base}">${esc(t.blog)}</a> / ${esc(catLabel(lang, category))}` : esc(t.blog)}</div>
    <div class="bx-hero-grid">
      <div>
        <span class="eyebrow">${esc(t.blogName)}</span>
        <h1>${category ? esc(catLabel(lang, category)) : t.heroTitle}</h1>
        <p>${esc(t.heroLede)}</p>
      </div>
      <label class="bx-search">${IC.search}<input type="search" placeholder="${esc(t.search)}" aria-label="${esc(t.search)}" autocomplete="off" enterkeyhint="search"></label>
    </div>
    ${categoriesUsed.length > 1 || category ? `<nav class="bx-chips" aria-label="${esc(t.topics)}">${chips}</nav>` : ''}
  </div>
</header>
<main class="sec bx-list"><div class="wrap">
${list}
</div></main>
${followBand(lang)}
${ctaBlock(lang)}
` + bodyClose({ lang, shell, assetsV });
}

function breadcrumbs(lang, items) {
  const t = T[lang];
  const all = [[t.home, `/${lang}/`], ...items];
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: all.map(([name, href], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(href) })),
  };
}

// Natural-voice audio of the article (MP3 on R2), made when it is published.
function audioPlayer(t, d) {
  const mins = Math.max(1, Math.round((d.audioSeconds || 0) / 60));
  return `<div class="bx-audio" data-l-play="${esc(t.listen)}" data-l-pause="${esc(t.pause)}">
  <button type="button" class="bx-audio-btn" aria-label="${esc(t.listen)}"><span class="bx-audio-i">${IC.play}</span><span class="bx-audio-t">${esc(t.listenMin(mins))}</span></button>
  <div class="bx-audio-bar" hidden>
    <span class="bx-audio-time mono">0:00</span>
    <input type="range" class="bx-audio-seek" min="0" max="${d.audioSeconds || 100}" value="0" step="1" aria-label="${esc(t.listen)}">
    <span class="bx-audio-dur mono">${Math.floor((d.audioSeconds || 0) / 60)}:${String((d.audioSeconds || 0) % 60).padStart(2, '0')}</span>
    <button type="button" class="bx-audio-rate mono" aria-label="${esc(t.speed)}" title="${esc(t.speed)}">1×</button>
  </div>
  <audio preload="none" src="${esc(d.audio)}"></audio>
</div>`;
}

// Manually uploaded podcast episode: an unmistakable audio strip at the
// top of the article, before the cover and body. Big round play button,
// visible waveform bars that dance while playing, duration and progress
// shown from the start, so nobody mistakes it for a picture. Reuses the
// bx-audio player wiring in blog.js.
const WAVE = [38,55,72,48,86,64,95,58,76,44,68,90,52,80,62,100,70,46,84,56,74,42,66,92,50,78,60,88,54,72,40,64,82,48,58,36];
function podcastPlayer(t, d) {
  const secs = Math.max(0, Math.round(Number(d.podcastSeconds) || 0));
  const dur = secs ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : '0:00';
  const title = d.podcastTitle || d.title;
  const bars = WAVE.map((h, i) => `<span style="--h:${h}%;--d:${(i % 9) * 90}ms"></span>`).join('');
  return `<section class="bx-podcast" aria-label="${esc(t.podcast)}">
  <div class="bx-audio bx-podcast-player" data-l-play="${esc(t.podcastListen)}" data-l-pause="${esc(t.pause)}">
    <button type="button" class="bx-audio-btn bx-podcast-play" aria-label="${esc(t.podcastListen)}"><span class="bx-podcast-ring" aria-hidden="true"></span><span class="bx-audio-i">${IC.play}</span></button>
    <div class="bx-podcast-main">
      <div class="bx-podcast-head"><span class="bx-podcast-kicker"><span class="bx-podcast-dot" aria-hidden="true"></span>${esc(t.podcast)} · ${dur}</span><b>${esc(title)}</b></div>
      <div class="bx-wave" aria-hidden="true">${bars}</div>
      <div class="bx-audio-bar bx-podcast-bar">
        <span class="bx-audio-time mono">0:00</span>
        <input type="range" class="bx-audio-seek" min="0" max="${secs || 100}" value="0" step="1" aria-label="${esc(t.podcastListen)}">
        <span class="bx-audio-dur mono">${dur}</span>
        <button type="button" class="bx-audio-rate mono" aria-label="${esc(t.speed)}" title="${esc(t.speed)}">1×</button>
      </div>
    </div>
    <audio preload="metadata" src="${esc(d.podcastUrl)}"></audio>
  </div>
</section>`;
}
export function postPage({ lang, shell, post, rendered, translation, related, assetsV, preview }) {
  const t = T[lang];
  const d = post.data;
  const url = postUrl(lang, post.slug);
  const sm = shareMsg(lang, d, url);
  const alternates = [{ lang, href: url }];
  if (translation) alternates.push({ lang: translation.lang, href: postUrl(translation.lang, translation.slug) });

  const jsonld = [{
    '@context': 'https://schema.org', '@type': 'BlogPosting',
    headline: d.title, description: d.description, abstract: d.summary || undefined, inLanguage: lang,
    image: d.cover ? { '@type': 'ImageObject', url: abs(d.cover), width: 1200, height: 630, caption: d.coverAlt || d.title } : undefined,
    isPartOf: { '@type': 'Blog', name: t.blogName, url: abs(`/${lang}/blog/`) },
    about: catLabel(lang, d.category),
    datePublished: d.date, dateModified: d.updated || d.date,
    author: d.author ? { '@type': 'Person', name: d.author, worksFor: ORG } : ORG,
    publisher: ORG,
    mainEntityOfPage: abs(url), wordCount: rendered.words,
    articleSection: catLabel(lang, d.category), keywords: (d.tags || []).join(', ') || undefined,
    audio: d.podcastUrl ? {
      '@type': 'AudioObject', contentUrl: d.podcastUrl, encodingFormat: 'audio/mpeg', name: d.podcastTitle || d.title,
      description: t.podcastNote, inLanguage: lang, duration: d.podcastSeconds ? `PT${Math.floor(d.podcastSeconds / 60)}M${Math.round(d.podcastSeconds % 60)}S` : undefined,
    } : d.audio ? {
      '@type': 'AudioObject', contentUrl: d.audio, encodingFormat: 'audio/mpeg', name: d.title,
      description: t.audioNote, inLanguage: lang, duration: d.audioSeconds ? `PT${Math.floor(d.audioSeconds / 60)}M${d.audioSeconds % 60}S` : undefined,
    } : undefined,
  }, breadcrumbs(lang, [[t.blog, `/${lang}/blog/`], [catLabel(lang, d.category), `/${lang}/blog/c/${d.category}/`], [d.title, url]])];
  for (const v of rendered.videos || []) {
    jsonld.push({
      '@context': 'https://schema.org', '@type': 'VideoObject',
      name: v.title || d.title, description: d.description, inLanguage: lang,
      thumbnailUrl: abs(v.poster), contentUrl: abs(v.src), uploadDate: d.date || undefined,
      publisher: ORG,
    });
  }
  if (Array.isArray(d.faq) && d.faq.length) {
    jsonld.push({
      '@context': 'https://schema.org', '@type': 'FAQPage',
      mainEntity: d.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    });
  }

  const toc = rendered.toc.filter((h) => h.depth === 2);
  const tocHtml = toc.length > 1
    ? `<div class="bx-toc"><b>${esc(t.toc)}</b><ol>${toc.map((h) => `<li><a href="#${h.id}">${esc(h.text)}</a></li>`).join('')}</ol></div>`
    : '';

  const takeaways = Array.isArray(d.takeaways) ? d.takeaways.filter(Boolean) : [];
  const summaryHtml = d.summary || takeaways.length
    ? `<aside class="bx-summary" aria-label="${esc(t.summary)}">
        <b>${esc(t.summary)}</b>
        ${d.summary ? `<p>${esc(d.summary)}</p>` : ''}
        ${takeaways.length ? `<ul>${takeaways.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      </aside>`
    : '';
  const aboutHtml = `<section class="bx-about" aria-label="${esc(t.about)}">
      <img src="/assets/images/logo.png" alt="NX Solutions" width="96" height="52" loading="lazy">
      <div><b>${esc(t.about)}</b><p>${esc(t.aboutText)}</p><a href="/${lang}/solutions/">${esc(t.aboutLink)} ${ARROW}</a></div>
    </section>`;

  const faqHtml = Array.isArray(d.faq) && d.faq.length
    ? `<section class="bx-faq" aria-labelledby="faq-h"><h2 id="faq-h">${esc(t.faq)}</h2>${d.faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>`
    : '';

  const relatedHtml = related.length
    ? `<section class="sec bx-related"><div class="wrap"><div class="sec-head"><span class="eyebrow">${esc(t.related)}</span></div><div class="bx-grid">${related.map((p) => card(lang, p)).join('')}</div></div></section>`
    : '';

  const updated = d.updated && String(d.updated).slice(0, 10) !== String(d.date).slice(0, 10)
    ? `${esc(t.updated)} ${esc(fmtDate(lang, d.updated))}` : '';

  return head({
    lang, shell, title: `${d.title} | ${t.blogName}`, ogTitle: d.title, description: d.description,
    canonical: preview ? null : url, alternates: preview ? [] : alternates,
    image: d.shareImage || d.ogImage || d.cover, type: 'article',
    imageMeta: d.cover ? [
      `<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">`,
      `<meta property="og:image:type" content="${/\.png($|\?)/i.test(d.shareImage || d.ogImage || d.cover) ? 'image/png' : 'image/jpeg'}">`,
      d.coverAlt ? `<meta property="og:image:alt" content="${esc(d.coverAlt)}">\n<meta name="twitter:image:alt" content="${esc(d.coverAlt)}">` : '',
    ].filter(Boolean).join('\n') : '', noindex: preview, jsonld: preview ? [] : jsonld, assetsV,
    extraMeta: preview ? '' : [
      d.date ? `<meta property="article:published_time" content="${esc(d.date)}">` : '',
      `<meta property="article:modified_time" content="${esc(d.updated || d.date || '')}">`,
      `<meta property="article:section" content="${esc(catLabel(lang, d.category))}">`,
      ...(d.tags || []).map((x) => `<meta property="article:tag" content="${esc(x)}">`),
      `<meta property="article:author" content="${esc(d.author || 'NX Solutions')}">`,
      `<link rel="alternate" type="text/markdown" title="Markdown" href="${abs(url)}index.md">`,
    ].filter(Boolean).join('\n'),
  }) + bodyOpen({ lang, shell, noindex: preview, switchTo: translation ? postUrl(translation.lang, translation.slug) : `/${t.other}/blog/` }) + `
<header class="phero bx-post-hero">
  <div class="wrap">
    <div class="crumb rv in"><a href="/${lang}/">${esc(t.home)}</a> / <a href="/${lang}/blog/">${esc(t.blog)}</a> / <a href="/${lang}/blog/c/${esc(d.category)}/">${esc(catLabel(lang, d.category))}</a></div>
    <a class="eyebrow rv in" href="/${lang}/blog/c/${esc(d.category)}/">${esc(catLabel(lang, d.category))}</a>
    <h1 class="rv in">${esc(d.title)}</h1>
    <p class="rv in">${esc(d.description)}</p>
    <div class="bx-meta mono rv in">${meta([esc(d.author || t.author), d.date ? `<time datetime="${esc(d.date)}">${esc(fmtDate(lang, d.date))}</time>` : '', esc(t.minRead(rendered.minutes)), d.date && updated ? updated : ''])}</div>
    ${d.podcastUrl ? podcastPlayer(t, d) : ''}
    <div class="bx-actions rv in">
      ${!d.podcastUrl && d.audio ? audioPlayer(t, d) : ''}
      <div class="bx-share-row">${shareLinks(lang, url, d)}</div>
    </div>
  </div>
</header>
<div class="bx-progress" aria-hidden="true"><span></span></div>
<main class="bx-post">
  <div class="wrap">
    ${d.cover ? `<figure class="bx-hero-img rv in"><img src="${esc(d.cover)}" alt="${esc(d.coverAlt || d.title)}" width="1200" height="630" fetchpriority="high"></figure>` : ''}
    <div class="bx-layout">
      <article class="bx-article">
        ${summaryHtml}
        ${rendered.html}
        ${faqHtml}
        ${(d.tags || []).length ? `<div class="bx-tags">${d.tags.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div>` : ''}
        <section class="bx-share-end" aria-label="${esc(t.share)}">
          <b>${esc(t.share)}</b>
          <div class="bx-share-row bx-share-labels">${shareLinks(lang, url, d, 'row')}</div>
        </section>
        <section class="bx-ask" aria-label="${esc(t.askAi)}">
          <b>${esc(t.askAi)}</b>
          <div>${[
            ['ChatGPT', 'https://chatgpt.com/?q='],
            ['Claude', 'https://claude.ai/new?q='],
            ['Perplexity', 'https://www.perplexity.ai/search?q='],
          ].map(([n, h]) => `<a href="${h}${encodeURIComponent(`${t.askPrompt} ${abs(url)}`)}" target="_blank" rel="noopener nofollow">${n}</a>`).join('')}</div>
        </section>
        ${aboutHtml}
      </article>
      <aside class="bx-side">
        ${tocHtml}
        <div class="bx-share"><b>${esc(t.share)}</b>
          <div class="bx-share-row">${shareLinks(lang, url, d)}</div>
        </div>
      </aside>
    </div>
  </div>
</main>
${ctaBlock(lang, d.cta)}
${relatedHtml}
<nav class="bx-mbar" aria-label="${esc(t.share)}">
  <a class="bx-s bx-s-wa" href="${waHref(sm)}" target="_blank" rel="noopener" aria-label="WhatsApp">${IC.wa}<span>WhatsApp</span></a>
  ${nativeBtn(t, sm, t.shareNative)}
  <button type="button" class="bx-s bx-copy bx-mbar-copy" data-url="${esc(taggedShare(url, 'copy'))}" data-copied="${esc(t.copied)}" aria-label="${esc(t.copy)}">${IC.copy}<span>${esc(t.copy)}</span></button>
  ${(d.podcastUrl || d.audio) ? `<button type="button" class="bx-s bx-mbar-listen" aria-label="${esc(t.listen)}">${IC.play}<span>${esc(t.listen)}</span></button>` : ''}
  <button type="button" class="bx-s bx-top" aria-label="${esc(t.top)}">${IC.up}<span>${esc(t.top)}</span></button>
</nav>
` + bodyClose({ lang, shell, assetsV, preview });
}

export function notFoundPage({ lang, shell, assetsV }) {
  const t = T[lang];
  return head({ lang, shell, title: `${t.blogName}`, description: t.metaDesc, noindex: true, assetsV })
    + bodyOpen({ lang, shell, noindex: true, switchTo: `/${t.other}/blog/` }) + `
<header class="phero bx-hero"><div class="wrap">
  <span class="eyebrow">404</span>
  <h1>${esc(t.notFound)}</h1>
  <p><a class="btn btn-primary" href="/${lang}/blog/">${esc(t.back)} ${ARROW}</a></p>
</div></header>
` + bodyClose({ lang, shell, assetsV });
}
