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
    updated: 'آخر تحديث', toc: 'محتوى المقال', share: 'شارك المقال', copy: 'نسخ الرابط', copied: 'تم النسخ',
    faq: 'أسئلة شائعة', related: 'مقالات ذات صلة', empty: 'المقالات الأولى في الطريق. تابعنا قريباً.',
    author: 'فريق NX Solutions', latest: 'أحدث مقال',
    summary: 'باختصار', takeaways: 'أهم النقاط', topics: 'نكتب عن',
    about: 'عن NX Solutions',
    aboutText: 'NX Solutions شركة سعودية مقرها الرياض، الشريك التقني للتحول الرقمي للمنشآت والشركات: نبني المنصات الرقمية ونطوّرها، ونربطها بالأنظمة الحكومية والمالية، بمعايير الامتثال في المملكة.',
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
    updated: 'Updated', toc: 'In this article', share: 'Share', copy: 'Copy link', copied: 'Copied',
    faq: 'FAQ', related: 'Related articles', empty: 'Our first articles are on their way. Check back soon.',
    author: 'NX Solutions Team', latest: 'Latest article',
    summary: 'In short', takeaways: 'Key takeaways', topics: 'We write about',
    about: 'About NX Solutions',
    aboutText: 'NX Solutions is a Riyadh-based technology partner for the digital transformation of Saudi businesses. We build and modernise digital platforms and connect them to government and financial systems, to Saudi compliance standards.',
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

const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

export const fmtDate = (lang, d) => {
  const x = new Date(d);
  return isNaN(x) ? '' : T[lang].dateFmt.format(x);
};

export const catLabel = (lang, key) => (CATEGORIES[key] ? CATEGORIES[key][lang] : '');

export const postUrl = (lang, slug) => `/${lang}/blog/${slug}/`;
export const abs = (p) => (/^https?:/.test(p) ? p : config.siteUrl + p);

function head({ lang, shell, title, description, canonical, alternates, image, type, noindex, jsonld, assetsV, extraMeta = '' }) {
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
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${canonical ? `<meta property="og:url" content="${abs(canonical)}">` : ''}
<meta property="og:image" content="${esc(img)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@nx_saudi">
<meta name="twitter:title" content="${esc(title)}">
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

function card(lang, p, { big } = {}) {
  const t = T[lang];
  const cover = p.data.cover
    ? `<img src="${esc(p.data.cover)}" alt="${esc(p.data.coverAlt || p.data.title)}" loading="lazy" decoding="async">`
    : `<span class="bx-noimg" aria-hidden="true">NX</span>`;
  return `<a class="bx-card${big ? ' bx-card-big' : ''}" href="${postUrl(lang, p.slug)}">
  <span class="bx-cover">${cover}</span>
  <span class="bx-card-body">
    <span class="eyebrow">${esc(catLabel(lang, p.data.category))}</span>
    <span class="bx-card-title">${esc(p.data.title)}</span>
    <span class="bx-card-desc">${esc(p.data.description)}</span>
    <span class="bx-meta mono">${meta([esc(fmtDate(lang, p.data.date)), esc(t.minRead(p.minutes))])}</span>
    ${big ? `<span class="bx-more">${esc(t.read)} ${ARROW}</span>` : ''}
  </span>
</a>`;
}

export function indexPage({ lang, shell, posts, category, categoriesUsed, catLangs, assetsV }) {
  const t = T[lang];
  const base = `/${lang}/blog/`;
  const canonical = category ? `${base}c/${category}/` : base;
  const title = category ? `${catLabel(lang, category)} | ${t.blogName}` : `${t.blogName} | NX Solutions`;
  const chips = [`<a class="chip${category ? '' : ' on'}" href="${base}">${esc(t.all)}</a>`]
    .concat(Object.keys(CATEGORIES).map((k) => (categoriesUsed.includes(k)
      ? `<a class="chip${k === category ? ' on' : ''}" href="${base}c/${k}/">${esc(catLabel(lang, k))}</a>`
      : `<span class="chip bx-chip-soon">${esc(catLabel(lang, k))}</span>`)))
    .join('');
  const [first, ...rest] = posts;
  const list = !posts.length
    ? `<p class="bx-empty">${esc(t.empty)}</p>`
    : `${category ? '' : `<div class="bx-feature rv">${card(lang, first, { big: true })}</div>`}
<div class="bx-grid rv-stagger">${(category ? posts : rest).map((p, i) => card(lang, p).replace('<a class="bx-card"', `<a style="--i:${i}" class="bx-card"`)).join('\n')}</div>`;

  const jsonld = [{
    '@context': 'https://schema.org', '@type': 'Blog', name: t.blogName, url: abs(canonical), inLanguage: lang,
    publisher: ORG,
  }, breadcrumbs(lang, category ? [[t.blog, base], [catLabel(lang, category), canonical]] : [[t.blog, base]])];

  return head({
    lang, shell, title, description: t.metaDesc, canonical, assetsV, jsonld,
    alternates: category
      ? (catLangs || [lang]).map((l) => ({ lang: l, href: `/${l}/blog/c/${category}/` }))
      : [{ lang: 'ar', href: '/ar/blog/' }, { lang: 'en', href: '/en/blog/' }],
  }) + bodyOpen({ lang, shell, switchTo: category && (catLangs || []).includes(t.other) ? `/${t.other}/blog/c/${category}/` : `/${t.other}/blog/` }) + `
<header class="phero bx-hero">
  <div class="wrap">
    <div class="crumb rv in"><a href="/${lang}/">${esc(t.home)}</a> / ${category ? `<a href="${base}">${esc(t.blog)}</a> / ${esc(catLabel(lang, category))}` : esc(t.blog)}</div>
    <span class="eyebrow rv in">${esc(t.blogName)}</span>
    <h1 class="rv in">${category ? esc(catLabel(lang, category)) : t.heroTitle}</h1>
    <p class="rv in">${esc(t.heroLede)}</p>
    <nav class="bx-chips rv in" aria-label="${esc(t.topics)}"><span class="bx-chips-l">${esc(t.topics)}</span>${chips}</nav>
  </div>
</header>
<main class="sec bx-list"><div class="wrap">
${list}
</div></main>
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

export function postPage({ lang, shell, post, rendered, translation, related, assetsV, preview }) {
  const t = T[lang];
  const d = post.data;
  const url = postUrl(lang, post.slug);
  const share = encodeURIComponent(abs(url));
  const shareText = encodeURIComponent(d.title);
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
  }, breadcrumbs(lang, [[t.blog, `/${lang}/blog/`], [catLabel(lang, d.category), `/${lang}/blog/c/${d.category}/`], [d.title, url]])];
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
    lang, shell, title: `${d.title} | ${t.blogName}`, description: d.description,
    canonical: preview ? null : url, alternates: preview ? [] : alternates,
    image: d.cover, type: 'article', noindex: preview, jsonld: preview ? [] : jsonld, assetsV,
    extraMeta: preview ? '' : [
      d.date ? `<meta property="article:published_time" content="${esc(d.date)}">` : '',
      `<meta property="article:modified_time" content="${esc(d.updated || d.date || '')}">`,
      `<meta property="article:section" content="${esc(catLabel(lang, d.category))}">`,
      ...(d.tags || []).map((x) => `<meta property="article:tag" content="${esc(x)}">`),
      `<meta property="article:author" content="${esc(d.author || 'NX Solutions')}">`,
      `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`,
      d.coverAlt ? `<meta property="og:image:alt" content="${esc(d.coverAlt)}">` : '',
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
  </div>
</header>
<main class="bx-post">
  <div class="wrap">
    ${d.cover ? `<figure class="bx-hero-img rv in"><img src="${esc(d.cover)}" alt="${esc(d.coverAlt || d.title)}" width="1200" height="630" fetchpriority="high"></figure>` : ''}
    <div class="bx-layout">
      <article class="bx-article">
        ${summaryHtml}
        ${rendered.html}
        ${faqHtml}
        ${(d.tags || []).length ? `<div class="bx-tags">${d.tags.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div>` : ''}
        ${aboutHtml}
      </article>
      <aside class="bx-side">
        ${tocHtml}
        <div class="bx-share"><b>${esc(t.share)}</b>
          <div class="bx-share-row">
            <a href="https://twitter.com/intent/tweet?url=${share}&amp;text=${shareText}" target="_blank" rel="noopener" aria-label="X"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L2 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg></a>
            <a href="https://www.linkedin.com/sharing/share-offsite/?url=${share}" target="_blank" rel="noopener" aria-label="LinkedIn"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M4.98 3.5a2.5 2.5 0 11-.02 5 2.5 2.5 0 01.02-5zM3 9h4v12H3zM9 9h3.8v1.7h.1c.5-1 1.8-2 3.7-2 4 0 4.7 2.6 4.7 6V21h-4v-5.6c0-1.3 0-3-1.9-3s-2.1 1.4-2.1 2.9V21H9z"/></svg></a>
            <a href="https://wa.me/?text=${shareText}%20${share}" target="_blank" rel="noopener" aria-label="WhatsApp"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.7 11.8 11.8 0 004.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 001.8-1.2 2.2 2.2 0 00.1-1.3c0-.1-.2-.2-.4-.3z"/></svg></a>
            <button type="button" class="bx-copy" data-copied="${esc(t.copied)}" aria-label="${esc(t.copy)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/></svg></button>
          </div>
        </div>
      </aside>
    </div>
  </div>
</main>
${ctaBlock(lang, d.cta)}
${relatedHtml}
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
