'use strict';
/* The site's own header (nav.bar), footer, fonts, CSS and nx.js for Hub pages that
 * belong to the main site (/landing hub, /affiliate, published site pages).
 * Source: src/core/shell/{lang}.html, shipped in the Hub image (in development the
 * repository's own /ar and /en contact pages). It is NOT fetched from the live site any
 * more: once /{lang}/contact/ became a Hub-published page, fetching it fed the Hub its
 * own cached chrome back, so an old footer could never be replaced (2026-12-13).
 * The footer builder (hub-content/footer-v2) updates the shell files with the pages. */
const fs = require('fs');
const path = require('path');

const LANGS = ['ar', 'en'];
const REFRESH_MS = 10 * 60 * 1000;
const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
const pick = (html, re) => (re.exec(html) || [])[0] || '';
const live = {}; // lang -> parsed chrome from the live site
let timer = null;

function localHtml(lang) {
  const files = [path.join(__dirname, '..', '..', '..', lang, 'contact', 'index.html'), path.join(__dirname, 'shell', `${lang}.html`)];
  if (process.env.NODE_ENV === 'production') files.shift();
  for (const f of files) if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8');
  return '';
}

function parse(html) {
  if (!html.includes('<nav class="bar"') || !html.includes('<footer>')) return null;
  const head = pick(html, /<head>[\s\S]*?<\/head>/);
  const nav = pick(html, /<nav class="bar"[\s\S]*?<\/nav>/)
    .replace(/\s+class="active"/g, '')
    // inline onclick would be blocked by the Hub's CSP: a real link instead
    .replace(/<span class="lang" onclick="location\.href='[^']*'">([^<]*)<\/span>/, '<a class="lang" href="__LANG_SWITCH__">$1</a>');
  return {
    gtmHead: pick(head, /<!-- Google Tag Manager -->[\s\S]*?<!-- End Google Tag Manager -->/),
    gtmBody: pick(html, /<!-- Google Tag Manager \(noscript\) -->[\s\S]*?<!-- End Google Tag Manager \(noscript\) -->/),
    css: pick(head, /<link rel="stylesheet" href="\/assets\/css\/nx\.css[^>]*>/),
    fonts: pick(head, /<link href="https:\/\/fonts\.googleapis\.com\/css2[^>]*>/),
    nav,
    footer: pick(html, /<footer>[\s\S]*?<\/footer>/),
    script: pick(html, /<script src="\/assets\/js\/nx\.js[^>]*><\/script>/),
  };
}

async function refresh() {
  for (const lang of LANGS) {
    try {
      const res = await fetch(`${siteUrl()}/${lang}/contact/`, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'NX-Hub/1.0' } });
      if (!res.ok) continue;
      const p = parse(await res.text());
      if (p && p.nav && p.footer) live[lang] = p;
    } catch (e) { console.warn(`[site-shell] could not refresh ${lang}: ${e.message}`); }
  }
}
// Live refresh is off: see the note at the top. refresh() stays for manual use/tests only.
function start() {}

const fallback = {};
/**
 * The site chrome for one language. switchTo = the same page in the other language;
 * active = a nav href to mark as current. Analytics (GTM) only on indexable pages.
 */
function chrome(lang, { switchTo, active, analytics = true, cta = null } = {}) {
  const L = lang === 'en' ? 'en' : 'ar';
  const s = live[L] || fallback[L] || (fallback[L] = parse(localHtml(L)) || {});
  let nav = (s.nav || '').replace('__LANG_SWITCH__', switchTo || (L === 'en' ? '/ar/' : '/en/'));
  if (active) nav = nav.replace(`href="${active}"`, `href="${active}" class="active"`);
  // Contextual header CTA (owner 6.106): pages like /affiliate replace the project button
  // with their own actions; the language switch stays. cta = [{href,label,primary?,aff?}]
  if (cta && cta.length) {
    const escA = (x) => String(x).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const btns = cta.map(b => `<a href="${escA(b.href)}" class="btn ${b.primary ? 'btn-primary' : 'btn-ghost nav-login'}${b.aff ? ' aff-head-cta' : ''}"${b.aff ? ' data-aff-cta' : ''}>${escA(b.label)}</a>`).join('');
    nav = nav.replace(/<a href="\/(?:ar|en)\/#contact" class="btn btn-primary">[\s\S]*?<\/a>/, btns);
  }
  return {
    head: [s.fonts || '', s.css || '<link rel="stylesheet" href="/assets/css/nx.css">',
      // Compact affiliate header actions (owner 6.109): the register/login pair must
      // sit inside the main menu without crowding its sections.
      cta && cta.some(b => b.aff) ? '<style>nav.bar a.aff-head-cta{padding:.42rem .85rem;font-size:.85rem;line-height:1.25;white-space:nowrap;border-radius:999px}nav.bar a.aff-head-cta+.aff-head-cta{margin-inline-start:.45rem}@media(max-width:1100px){nav.bar a.aff-head-cta{padding:.38rem .7rem;font-size:.8rem}}@media(max-width:640px){nav.bar a.aff-head-cta{padding:.34rem .6rem;font-size:.76rem}nav.bar a.aff-head-cta+.aff-head-cta{margin-inline-start:.3rem}}</style>' : '',
      analytics ? s.gtmHead || '' : ''].filter(Boolean).join('\n'),
    bodyOpen: [analytics ? s.gtmBody || '' : '', nav].filter(Boolean).join('\n'),
    footer: s.footer || '',
    script: s.script || '<script src="/assets/js/nx.js" defer></script>',
    // analytics only, for pages that draw their own chrome (the campaign design system)
    gtmHead: analytics ? s.gtmHead || '' : '', gtmBody: analytics ? s.gtmBody || '' : '',
  };
}

module.exports = { chrome, refresh, start, parse };
