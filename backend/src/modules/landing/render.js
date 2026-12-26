'use strict';
/* Server-side rendering of landing pages, the hub and the sitemap (Spec §05, §13–§17, §55).
 * Output is identical for every visitor and every query string, so it is cache-safe:
 * tracking happens in a separate beacon, never in the cached HTML (R-55-05/06). */
const { REGISTRY } = require('./components/library');
const { esc, inline, icon } = require('./html');
const { ctaHref } = require('./components/shared');
const siteShell = require('../../core/site-shell');
const MU = require('../../core/media-url');
const M = require('./components/motion');

// Asset version is a content hash of the landing CSS/JS, computed at boot: any change to
// those files busts browser/CDN caches automatically. A manual version number was not bumped
// when the simulation CSS shipped (owner 6.103), so visitors kept a day-old cached page.css
// and the simulation rendered unstyled.
const ASSET_V = (() => { const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
  const h = crypto.createHash('sha256');
  for (const f of ['landing.css', 'page.css', 'landing.js']) { try { h.update(fs.readFileSync(path.join(__dirname, 'assets', f))); } catch { /* asset missing: hash of the rest */ } }
  return h.digest('hex').slice(0, 12); })();
// The campaign design system plus the identity tokens generated from the landing design guide (owner 6.61).
// The stamp changes whenever the guide is saved, and saving also clears the page cache, so pages pick it up.
const pageCss = () => `\n<link rel="stylesheet" href="/landing/_a/page.css?v=${ASSET_V}">\n<link rel="stylesheet" href="/landing/_a/identity.css?v=${ASSET_V}.${require('../guide/service').cssStamp()}">`;
// Landing pages have their own type system (owner 6.18): Arabic display Alexandria + IBM Plex Sans Arabic,
// Latin Sora + Inter, mono JetBrains Mono. The site stylesheet (nx.css) is not loaded on campaign pages.
const LPX_FONTS = '<link href="https://fonts.googleapis.com/css2?family=Alexandria:wght@500;600;700;800&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Sora:wght@500;600;700;800&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">';
// Configured ad/analytics pixels (§19). Loaded by landing.js only after the visitor accepts
// the consent banner; never in previews. IDs are validated when saved (settings).
const PIXEL_KEYS = ['ga4', 'gtm', 'meta', 'tiktok', 'snapchat', 'x', 'linkedin'];
function pixelAttr(ctx) {
  if (ctx.preview || !ctx.pixels) return '';
  const on = {}; for (const k of PIXEL_KEYS) if (ctx.pixels[k]) on[k] = String(ctx.pixels[k]);
  return Object.keys(on).length ? ` data-lp-px="${esc(JSON.stringify(on))}"` : '';
}
const I18N = {
  ar: { home: 'الرئيسية', hub: 'حلول وعروض NX', all: 'الكل', byPriority: 'الأبرز', byLatest: 'الأحدث', search: 'ابحث في الحلول', searchBtn: 'بحث', featured: 'حملات مميزة',
    prev: 'السابق', next: 'التالي', page: 'صفحة', noResults: 'لا توجد صفحات مطابقة.', expired: 'انتهى هذا العرض. يمكنك استعراض عروضنا الحالية.',
    privacy: 'سياسة الخصوصية', terms: 'الشروط والأحكام', preview: 'معاينة خاصة، غير منشورة', skip: 'تخطَّ إلى المحتوى', other: 'English',
    partnerK: 'برنامج شركاء NX', partnerH: 'تعرف منشآت تحتاج هذا الحل؟', partnerT: 'سوّق هذا العرض برابطك الخاص، واحصل على عمولة عن كل عميل تحيله ويدفع.', partnerJoin: 'انضم لبرنامج الشركاء', partnerLink: 'لديك حساب؟ احصل على رابط هذا العرض', rights: 'جميع الحقوق محفوظة' },
  en: { home: 'Home', hub: 'NX solutions & offers', all: 'All', byPriority: 'Top', byLatest: 'Latest', search: 'Search solutions', searchBtn: 'Search', featured: 'Featured campaigns',
    prev: 'Previous', next: 'Next', page: 'Page', noResults: 'No matching pages.', expired: 'This offer has ended. Browse our current offers.',
    privacy: 'Privacy policy', terms: 'Terms', preview: 'Private preview, not published', skip: 'Skip to content', other: 'العربية',
    partnerK: 'NX Partner Program', partnerH: 'Know businesses that need this?', partnerT: 'Promote this offer with your own link and earn a commission on every referred client who pays.', partnerJoin: 'Join the partner program', partnerLink: 'Have an account? Get this offer\'s link', rights: 'All rights reserved' },
};
const hubPath = (lang) => (lang === 'en' ? '/landing/en/' : '/landing/');
const pagePath = (slug) => `/landing/${slug}/`;
const jsonld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

function headTags({ ctx, title, description, canonical, robots, og, alternates = [], ld = [], chromeHead = null, extraCss = '' }) {
  const L = ctx.lang;
  // Every public page shares with an image: the page's own, or the site cover.
  // Dimensions are declared only when verified (registered media or the known
  // site cover); declaring 1200x630 for a different image misleads crawlers.
  if (!og.image) og = { ...og, image: `${ctx.siteUrl || 'https://nx.sa'}/assets/images/og-cover.png`, imageAlt: og.imageAlt || 'NX Solutions', imageWidth: 1200, imageHeight: 630 };
  const ogType = /\.png(\?|$)/i.test(og.image || '') ? 'image/png' : /\.jpe?g(\?|$)/i.test(og.image || '') ? 'image/jpeg' : null;
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description || '')}">
<meta name="robots" content="${robots}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
${alternates.map(a => `<link rel="alternate" hreflang="${a.lang}" href="${esc(a.href)}">`).join('\n')}
<meta property="og:type" content="website">
<meta property="og:site_name" content="NX Solutions">
<meta property="og:locale" content="${L === 'ar' ? 'ar_SA' : 'en_US'}">
${alternates.some(a => a.lang !== L && a.lang !== 'x-default') ? `<meta property="og:locale:alternate" content="${L === 'ar' ? 'en_US' : 'ar_SA'}">\n` : ''}<meta property="og:title" content="${esc(og.title)}">
<meta property="og:description" content="${esc(og.description || '')}">
${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ''}
${og.image ? `<meta property="og:image" content="${esc(og.image)}">\n<meta property="og:image:secure_url" content="${esc(og.image)}">${ogType ? `\n<meta property="og:image:type" content="${ogType}">` : ''}${og.imageWidth && og.imageHeight ? `\n<meta property="og:image:width" content="${og.imageWidth}">\n<meta property="og:image:height" content="${og.imageHeight}">` : ''}${og.imageAlt ? `\n<meta property="og:image:alt" content="${esc(og.imageAlt)}">` : ''}` : ''}
<meta name="twitter:card" content="${og.card || (og.image ? 'summary_large_image' : 'summary')}">
<meta name="twitter:title" content="${esc(og.title)}">
<meta name="twitter:description" content="${esc(og.description || '')}">
${og.image ? `<meta name="twitter:image" content="${esc(og.image)}">${og.imageAlt ? `\n<meta name="twitter:image:alt" content="${esc(og.imageAlt)}">` : ''}` : ''}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preconnect" href="${esc(MU.publicUrl())}">
${chromeHead || `<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/nx.css">`}
<link rel="stylesheet" href="/landing/_a/landing.css?v=${ASSET_V}">${extraCss}
<link rel="icon" type="image/png" href="/assets/images/favicon.png">
${ld.map(jsonld).join('\n')}`;
}

function siteHeader(ctx, { cta, navigation = 'minimal', homeHref }) {
  const t = I18N[ctx.lang];
  const ctaHtml = navigation === 'minimal' && cta && cta.label && cta.href
    ? `<a class="btn btn-primary lp-head-cta" href="${esc(cta.href)}" data-lp-cta="header">${esc(cta.label)}</a>` : '';
  return `<a class="lp-skip" href="#main">${t.skip}</a>
<header class="lp-top"><div class="wrap lp-top-in"><a class="lp-logo" href="${esc(homeHref)}" aria-label="NX Solutions"><img src="/assets/images/logo.png" alt="NX Solutions" width="110" height="60"></a>${ctaHtml}</div></header>`;
}

function themeClasses(design = {}) {
  return ['lp', `lp-art-${design.art_direction || 'enterprise_corporate'}`, `lp-scheme-${design.color_scheme || 'light'}`,
    `lp-accent-${design.accent || 'brand'}`, `lp-type-${design.typography || 'standard'}`, `lp-density-${design.density || 'comfortable'}`,
    `lp-corners-${design.corners || 'soft'}`, design.animation === 'none' ? 'lp-noanim' : 'lp-anim'].join(' ');
}

function renderSections(sections, ctx) {
  return sections.map(s => {
    const c = REGISTRY.get(s.type);
    if (!c) return '';
    const inner = c.render(s.props || {}, s, ctx);
    if (!inner) return '';
    const st = s.style || {};
    const cls = ['lp-s', `lp-s-${s.type}`, `lp-bg-${st.background || 'auto'}`, `lp-al-${st.align || 'auto'}`, `lp-sp-${st.spacing || 'md'}`,
      ...(st.hide_on || []).map(h => `lp-hide-${h}`)].join(' ');
    return `<section id="${esc(s.id)}" class="${cls}" data-lp-section="${esc(s.type)}"${s.purpose ? ` data-lp-purpose="${esc(s.purpose)}"` : ''}>${inner}</section>`;
  }).join('\n');
}

function organization(siteUrl) {
  return { '@type': 'Organization', '@id': `${siteUrl}/#organization`, name: 'NX Solutions', url: `${siteUrl}/`, logo: `${siteUrl}/assets/images/logo.png` };
}

// Structured data only for what is visible on the page (Spec §14).
function pageJsonLd(page, doc, ctx, canonical) {
  const site = ctx.siteUrl;
  const t = I18N[page.lang];
  const hero = (doc.sections || []).find(s => s.type === 'hero');
  const name = hero ? hero.props.headline : page.internal_name;
  const description = (doc.seo && doc.seo.description) || doc.summary || '';
  const graph = [organization(site),
    { '@type': 'WebPage', '@id': `${canonical}#webpage`, url: canonical, name: (doc.seo && doc.seo.title) || name, description,
      inLanguage: page.lang, isPartOf: { '@id': `${site}/#website` }, publisher: { '@id': `${site}/#organization` },
      ...((doc.social && doc.social.image) ? { primaryImageOfPage: { '@type': 'ImageObject', url: doc.social.image, width: 1200, height: 630 } } : {}),
      ...(page.published_at ? { datePublished: new Date(page.first_published_at || page.published_at).toISOString() } : {}),
      dateModified: new Date(page.updated_at || Date.now()).toISOString() },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: t.home, item: `${site}/${page.lang}/` },
      { '@type': 'ListItem', position: 2, name: t.hub, item: `${site}${hubPath(page.lang)}` },
      { '@type': 'ListItem', position: 3, name: (doc.seo && doc.seo.breadcrumb_label) || name, item: canonical }] },
  ];
  const type = doc.seo && doc.seo.schema_type;
  if (type && type !== 'WebPage') {
    const node = { '@type': type, name, description, provider: { '@id': `${site}/#organization` }, url: canonical,
      ...(page.service_name ? { serviceType: page.service_name } : {}),
      areaServed: { '@type': 'Country', name: 'Saudi Arabia' },
      ...((doc.social && doc.social.image) ? { image: doc.social.image } : {}) };
    if (type === 'SoftwareApplication') node.applicationCategory = 'BusinessApplication';
    const offers = [];
    for (const s of doc.sections || []) {
      if (s.type !== 'pricing') continue;
      for (const pl of s.props.plans || []) {
        const e = ctx.knowledge.get(pl.source);
        const d = e && e.data;
        if (d && d.price != null && /^[0-9.]+$/.test(String(d.price))) offers.push({ '@type': 'Offer', name: d.plan || e.title, price: String(d.price), priceCurrency: d.currency || 'SAR', url: canonical });
      }
    }
    if (offers.length && type !== 'Service') node.offers = offers;
    graph.push(node);
  }
  const faq = (doc.sections || []).filter(s => s.type === 'faq').flatMap(s => s.props.items || []);
  if (faq.length) graph.push({ '@type': 'FAQPage', mainEntity: faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a.replace(/\*\*|\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') } })) });
  return { '@context': 'https://schema.org', '@graph': graph };
}

// The header sits over a dark stage when the page opens on a cinematic hero (optionally after a ticker/announcement).
function darkTop(doc) {
  for (const s of doc.sections || []) {
    if (s.type === 'hero') return s.variant === 'cinematic';
    if (!['announcement_bar', 'ticker'].includes(s.type)) return false;
  }
  return false;
}

function stickyCta(design, ctx) {
  const s = design && design.sticky_mobile_cta;
  if (!s || !s.label) return '';
  const href = s.action && s.action !== 'link' ? ctaHref({ action: s.action, href: s.href, message: s.message }, ctx) : s.href;
  if (!href) return '';
  return `<div class="lp-sticky" role="region" aria-label="CTA"><a class="btn btn-primary" href="${esc(href)}" data-lp-cta="sticky">${esc(s.label)}</a></div>`;
}

// Campaign footer band for marketers: every page that is open to affiliates says so, and
// links to the program (or straight to the campaign in the partner's marketing library).
function partnerBand(doc, ctx) {
  const a = doc.affiliate || {};
  if (a.enabled === false || a.hide_banner === true || ctx.preview === 'affiliate') return '';
  const t = I18N[ctx.lang];
  const L = ctx.lang === 'en' ? 'en/' : '';
  const H = t.partnerH; const T = t.partnerT; const linkLabel = t.partnerLink;
  return `<section class="lpx-partner" aria-label="${esc(t.partnerK)}"><div class="wrap lpx-partner-in"><div><p class="eyebrow">${esc(t.partnerK)}</p><h2>${esc(H)}</h2><p>${esc(T)}</p></div><div class="lpx-partner-ctas"><a class="btn btn-primary" href="/affiliate/${L}" data-lp-cta="partner_join">${esc(t.partnerJoin)}${icon('arrow', 'lp-ic lp-ic-arrow')}</a><a class="lpx-partner-link" href="/affiliate/dashboard${ctx.lang === 'en' ? '?lang=en' : ''}#library" data-lp-cta="partner_link">${esc(linkLabel)}</a></div></div></section>`;
}

function renderPage(page, doc, ctx) {
  const L = page.lang;
  const t = I18N[L];
  const canonical = `${ctx.siteUrl}${pagePath(page.slug)}`;
  const seo = doc.seo || {};
  const social = doc.social || {};
  const hero = (doc.sections || []).find(s => s.type === 'hero');
  const title = seo.title || (hero && hero.props.headline) || page.internal_name;
  const description = seo.description || doc.summary || '';
  const indexable = !ctx.preview && page.indexable && !ctx.expired;
  const alternates = ctx.preview ? [] : (ctx.translations || []).map(tr => ({ lang: tr.lang, href: `${ctx.siteUrl}${pagePath(tr.slug)}` }));
  if (!ctx.preview) {
    alternates.unshift({ lang: L, href: canonical });
    const ar = alternates.find(a => a.lang === 'ar');
    alternates.push({ lang: 'x-default', href: (ar || alternates[0]).href });
  }
  const design = doc.design || {};
  const banner = ctx.preview ? `<div class="lp-preview-bar">${t.preview}</div>`
    : ctx.expired ? `<div class="lp-expired"><div class="wrap"><p>${t.expired}</p><a class="btn btn-ghost" href="${hubPath(L)}">${t.hub}</a></div></div>` : '';
  return `<!doctype html>
<html lang="${L}" dir="${L === 'ar' ? 'rtl' : 'ltr'}">
<head>
${headTags({ ctx, title, description, canonical: ctx.preview ? null : canonical,
    robots: indexable ? 'index, follow, max-image-preview:large' : 'noindex, nofollow',
    og: { title: social.og_title || title, description: social.og_description || description, image: social.image || (doc.card && doc.card.cover), imageAlt: social.image_alt, card: social.x_card,
      imageWidth: ctx.socialImage && ctx.socialImage.url === social.image ? Number(ctx.socialImage.width) || null : null,
      imageHeight: ctx.socialImage && ctx.socialImage.url === social.image ? Number(ctx.socialImage.height) || null : null },
    alternates, ld: ctx.preview ? [] : [pageJsonLd(page, doc, ctx, canonical)],
    chromeHead: LPX_FONTS, extraCss: pageCss() })}
</head>
<body class="${themeClasses(design)} lpx${darkTop(doc) ? ' lpx-darktop' : ''}" data-lp-page="${page.id}" data-lp-lang="${L}"${pixelAttr(ctx)}>
<div class="lpx-progress" aria-hidden="true"><span></span></div>
${banner}
${design.navigation === 'none' ? siteHeader(ctx, { navigation: 'none', homeHref: hubPath(L) }) : siteHeader(ctx, { cta: design.header_cta, navigation: 'minimal', homeHref: hubPath(L) })}
<main id="main">
${renderSections(doc.sections || [], ctx)}
</main>
${partnerBand(doc, ctx)}
${stickyCta(design, ctx)}
<script src="/landing/_a/landing.js?v=${ASSET_V}" defer></script>
</body>
</html>`;
}

// ---------- Hub ----------
// The public offers hub (/landing, /landing/en/) in the campaign design system (owner 6.23). It speaks to
// customers, not marketers (owner 6.25): solutions, products and services as offers, with a contact CTA.
const HUBX = {
  ar: { eyebrow: 'عروض NX', count: 'عرض متاح الآن', cats: 'مجالات', results: (n, q) => `${n} نتيجة لـ "${q}"`,
    emptyH: 'عروض جديدة في الطريق', emptyT: 'نجهّز عروضاً جديدة على حلول NX ومنتجاتها وخدماتها. إن كنت تبحث عن حل محدد فتواصل معنا.', clear: 'عرض كل العروض',
    list: 'كل العروض', newest: 'جديد', featured: 'عروض مميزة', contact: 'تواصل معنا', offerDetails: 'تفاصيل العرض',
    featPrev: 'العرض المميز السابق', featNext: 'العرض المميز التالي', featGo: (n, total) => `الانتقال إلى العرض المميز ${n} من ${total}`,
    endK: 'لم تجد ما تبحث عنه؟', endH: 'أخبرنا بالتحدي، ونقترح عليك الحل المناسب', endT: 'فريق NX Solutions يساعدك في اختيار الحل أو المنتج أو الخدمة الأنسب لمنشأتك.' },
  en: { eyebrow: 'NX offers', count: 'offers available now', cats: 'areas', results: (n, q) => `${n} results for "${q}"`,
    emptyH: 'New offers are on the way', emptyT: 'New offers on NX solutions, products and services are being prepared. Looking for something specific? Talk to us.', clear: 'Show all offers',
    list: 'All offers', newest: 'New', featured: 'Featured offers', contact: 'Contact us', offerDetails: 'Offer details',
    featPrev: 'Previous featured offer', featNext: 'Next featured offer', featGo: (n, total) => `Go to featured offer ${n} of ${total}`,
    endK: 'Not finding what you need?', endH: 'Tell us the challenge and we will suggest the right solution', endT: 'The NX Solutions team helps you choose the solution, product or service that fits your business.' },
};
// Every hub card is the same size, in the featured carousel and in the full list alike, and every
// card carries the same entry button (owner 6.142): «تفاصيل العرض» / "Offer details". A stored
// per-card cta_label no longer changes it.
function hubCard(p, lang, cats, { isNew = false } = {}) {
  const c = p.card || {};
  const cat = p.category_id && cats.get(p.category_id);
  // Site offers (owner 6.152) carry their own href (the site page) and section
  // label; landing offers link to /landing/<slug>/ as before.
  const href = p.href || pagePath(p.slug);
  const meta = [c.campaign_type_label, p.category_label || (cat && (lang === 'ar' ? cat.name_ar : cat.name_en))].filter(Boolean);
  return `<article class="lpx-hcard">
  <a class="lpx-hcard-media" href="${esc(href)}" tabindex="-1" aria-hidden="true">${c.cover ? `<img src="${esc(c.cover)}" alt="" loading="lazy" width="1200" height="630">` : `<span class="lpx-hcard-ph">${icon('layers')}</span>`}${isNew ? `<span class="lpx-hcard-new">${HUBX[lang].newest}</span>` : ''}</a>
  <div class="lpx-hcard-body">
    ${meta.length ? `<p class="lpx-hcard-meta">${meta.map(m => `<span>${esc(m)}</span>`).join('')}</p>` : ''}
    <h3><a href="${esc(href)}">${esc(p.title)}</a></h3>
    <p>${esc(c.summary || p.summary || '')}</p>
    <a class="lpx-hcard-cta" href="${esc(href)}">${esc(HUBX[lang].offerDetails)} ${icon('arrow', 'lp-ic lp-ic-arrow')}</a>
  </div></article>`;
}

function renderHub({ lang, hub, pages, featured, latest = [], all, categories, q, category, sort, page, totalPages, total, ctx }) {
  const t = I18N[lang]; const x = HUBX[lang];
  const cats = new Map(categories.map(c => [Number(c.id), c]));
  const base = hubPath(lang);
  const site = siteShell.chrome(lang, { switchTo: hubPath(lang === 'ar' ? 'en' : 'ar'), analytics: !ctx.preview });
  const qs = (over) => {
    const p = new URLSearchParams();
    const v = { q, category, sort, page, ...over };
    if (v.q) p.set('q', v.q);
    if (v.category) p.set('category', v.category);
    if (v.sort === 'latest') p.set('sort', 'latest');
    if (v.page && v.page > 1) p.set('page', v.page);
    const s = p.toString();
    return base + (s ? `?${s}` : '');
  };
  const filtered = !!(q || category || page > 1 || sort === 'latest');
  const canonical = `${ctx.siteUrl}${filtered && !q ? qs({}) : base}`;
  const other = lang === 'ar' ? 'en' : 'ar';
  const ld = { '@context': 'https://schema.org', '@graph': [organization(ctx.siteUrl),
    { '@type': 'CollectionPage', '@id': `${canonical}#webpage`, url: canonical, name: hub.seo_title || hub.title, description: hub.seo_description || hub.intro, inLanguage: lang },
    { '@type': 'ItemList', itemListElement: pages.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${ctx.siteUrl}${p.href || pagePath(p.slug)}`, name: p.title })) }] };
  const newIds = new Set(latest.slice(0, 2).map(p => Number(p.id)));
  const usedCats = categories.filter(c => c.used);
  const deck = latest.filter(p => p.card && p.card.cover).slice(0, 3);
  const h1 = M.headline({ headline: hub.title || t.hub, highlight: hub.highlight });
  // Featured offers: a scroll-snap carousel of every featured page (the query caps it at 6,
  // ordered by featured_rank), shown whenever at least one exists and the list is unfiltered.
  // Arrows and dots are revealed by landing.js; without JS the track still swipes and scrolls.
  const feat = !filtered ? featured.slice(0, 6) : [];
  const featSection = feat.length ? `<section class="lp-s lpx-hub-feat" data-lpx-feat aria-labelledby="lpx-feat-title"><div class="wrap">
  <div class="lpx-feat-head"><h2 class="eyebrow" id="lpx-feat-title">${x.featured}</h2>${feat.length > 1 ? `<div class="lpx-feat-nav">
    <button class="lpx-feat-btn" type="button" data-feat-prev aria-label="${esc(x.featPrev)}" aria-controls="lpx-feat-track">${icon('arrow')}</button>
    <button class="lpx-feat-btn" type="button" data-feat-next aria-label="${esc(x.featNext)}" aria-controls="lpx-feat-track">${icon('arrow')}</button></div>` : ''}</div>
  <div class="lpx-feat">
    <div class="lpx-feat-track" id="lpx-feat-track" tabindex="0" role="region" aria-labelledby="lpx-feat-title">${feat.map(p => hubCard(p, lang, cats, { isNew: newIds.has(Number(p.id)) })).join('')}</div>
    ${feat.length > 1 ? `<div class="lpx-feat-dots">${feat.map((p, i) => `<button class="lpx-feat-dot${i === 0 ? ' is-on' : ''}" type="button" data-feat-dot="${i}" aria-label="${esc(x.featGo(i + 1, feat.length))}"${i === 0 ? ' aria-current="true"' : ''}></button>`).join('')}</div>` : ''}
  </div>
</div></section>` : '';
  return `<!doctype html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
${headTags({ ctx, title: hub.seo_title || hub.title, description: hub.seo_description || hub.intro, canonical,
    robots: q ? 'noindex, follow' : 'index, follow, max-image-preview:large',
    og: { title: hub.seo_title || hub.title, description: hub.seo_description || hub.intro, image: hub.og_image || `${ctx.siteUrl}/assets/images/og-cover.png` },
    alternates: filtered ? [] : [{ lang, href: `${ctx.siteUrl}${base}` }, { lang: other, href: `${ctx.siteUrl}${hubPath(other)}` }, { lang: 'x-default', href: `${ctx.siteUrl}/landing/` }],
    ld: [ld], chromeHead: [site.head, LPX_FONTS].filter(Boolean).join('\n'), extraCss: pageCss() })}
</head>
<body class="${themeClasses({})} lpx lpx-darktop lpx-hub lpx-sitechrome" data-lp-lang="${lang}">
<a class="lp-skip" href="#main">${t.skip}</a>
${site.bodyOpen}
<div class="lpx-progress" aria-hidden="true"><span></span></div>
<main id="main">
<section class="lp-s lpx-hub-hero"><div class="wrap lpx-hub-hero-in">
  <div class="lpx-hub-text">
    <p class="eyebrow">${esc(hub.eyebrow || x.eyebrow)}</p>
    <h1>${h1}</h1>
    ${hub.intro ? `<p class="lp-sub">${inline(hub.intro)}</p>` : ''}
    <form class="lpx-search" role="search" action="${base}" method="get"><label class="lp-sr" for="lp-q">${t.search}</label>${icon('target', 'lp-ic')}<input id="lp-q" name="q" type="search" value="${esc(q || '')}" placeholder="${t.search}" maxlength="80"><button class="btn btn-primary" type="submit">${t.searchBtn}</button></form>
    <ul class="lpx-hub-facts"><li><b class="mono">${all == null ? total : all}</b> ${esc(x.count)}</li>${usedCats.length ? `<li><b class="mono">${usedCats.length}</b> ${esc(x.cats)}</li>` : ''}</ul>
    ${hub.cta && hub.cta.label && hub.cta.href ? `<p class="lp-hub-cta"><a class="btn btn-ghost" href="${esc(hub.cta.href)}" data-lp-cta="hub">${esc(hub.cta.label)}</a></p>` : ''}
  </div>
  <div class="lpx-deck" aria-hidden="true">${deck.length ? deck.map((p, i) => `<div class="lpx-deck-c"><img src="${esc(p.card.cover)}" alt="" width="1200" height="630"${i ? ' loading="lazy"' : ''}><span>${esc(p.title)}</span></div>`).join('')
    : `<div class="lpx-deck-c lpx-deck-ph">${icon('layers')}</div><div class="lpx-deck-c lpx-deck-ph">${icon('target')}</div><div class="lpx-deck-c lpx-deck-ph">${icon('bolt')}</div>`}</div>
</div></section>
${usedCats.length ? `<section class="lp-s lp-s-ticker" aria-hidden="true"><div class="lpx-ticker"><div class="lpx-ticker-in"><ul>${usedCats.map(c => `<li>${esc(lang === 'ar' ? c.name_ar : c.name_en)}</li><li class="lpx-dot"></li>`).join('')}</ul><ul>${usedCats.map(c => `<li>${esc(lang === 'ar' ? c.name_ar : c.name_en)}</li><li class="lpx-dot"></li>`).join('')}</ul></div></div></section>` : ''}
${featSection}
<section class="lp-s lpx-hub-list" id="all"><div class="wrap">
  <div class="lpx-hub-bar"><h2>${q ? esc(x.results(total, q)) : x.list}</h2>
  <nav class="lpx-chips" aria-label="categories"><a href="${qs({ category: null, page: 1 })}#all"${!category ? ' aria-current="page"' : ''}>${t.all}</a>${categories.map(c => `<a href="${qs({ category: c.slug, page: 1 })}#all"${category === c.slug ? ' aria-current="page"' : ''}>${esc(lang === 'ar' ? c.name_ar : c.name_en)}</a>`).join('')}</nav>
  <span class="lpx-sort"><a href="${qs({ sort: null, page: 1 })}#all"${sort !== 'latest' ? ' aria-current="true"' : ''}>${t.byPriority}</a><a href="${qs({ sort: 'latest', page: 1 })}#all"${sort === 'latest' ? ' aria-current="true"' : ''}>${t.byLatest}</a></span></div>
  ${pages.length ? `<div class="lpx-hcards">${pages.map(p => hubCard(p, lang, cats, { isNew: !p.site_offer && newIds.has(Number(p.id)) })).join('')}</div>`
    : `<div class="lpx-hub-empty">${icon('layers')}<h3>${filtered ? t.noResults : x.emptyH}</h3><p>${filtered ? '' : x.emptyT}</p><p class="lp-ctas">${filtered ? `<a class="btn btn-primary" href="${base}">${x.clear}</a>` : `<a class="btn btn-primary" href="/${lang}/contact/">${x.contact}</a>`}</p></div>`}
  ${totalPages > 1 ? `<nav class="lp-pager" aria-label="pagination">${page > 1 ? `<a rel="prev" href="${qs({ page: page - 1 })}#all">${t.prev}</a>` : ''}${Array.from({ length: totalPages }, (_, i) => i + 1).map(n => n === page ? `<span aria-current="page">${n}</span>` : `<a href="${qs({ page: n })}#all">${n}</a>`).join('')}${page < totalPages ? `<a rel="next" href="${qs({ page: page + 1 })}#all">${t.next}</a>` : ''}</nav>` : ''}
</div></section>
</main>
<section class="lpx-hub-end"><div class="wrap lpx-hub-end-in"><div><p class="eyebrow">${esc(x.endK)}</p><h2>${esc(x.endH)}</h2><p>${esc(x.endT)}</p></div><a class="btn btn-primary" href="/${lang}/contact/" data-lp-cta="hub_contact_end">${esc(x.contact)}${icon('arrow', 'lp-ic lp-ic-arrow')}</a></div></section>
<nav class="lpx-crumbs wrap" aria-label="breadcrumb"><a href="/${lang}/">${t.home}</a><span aria-hidden="true">/</span><span aria-current="page">${esc(t.hub)}</span></nav>
${site.footer}
${site.script}
<script src="/landing/_a/landing.js?v=${ASSET_V}" defer></script>
</body>
</html>`;
}

function renderSitemap(siteUrl, pages, groups, extra = []) {
  const urls = [
    { loc: `${siteUrl}/landing/`, alt: [['ar', '/landing/'], ['en', '/landing/en/']] },
    { loc: `${siteUrl}/landing/en/`, alt: [['ar', '/landing/'], ['en', '/landing/en/']] },
    ...extra,
    ...pages.map(p => ({ loc: `${siteUrl}${pagePath(p.slug)}`, lastmod: new Date(p.updated_at).toISOString(),
      alt: (groups.get(p.translation_group) || []).length > 1 ? groups.get(p.translation_group).map(x => [x.lang, pagePath(x.slug)]) : [] })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.map(u => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}${u.alt.map(([l, h]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${esc(siteUrl + h)}"/>`).join('')}</url>`).join('\n')}
</urlset>`;
}

module.exports = { pageCss, LPX_FONTS, themeClasses, darkTop, partnerBand, organization, renderPage, renderHub, renderSitemap, pageJsonLd, pagePath, hubPath, I18N, ASSET_V, headTags, siteHeader };
