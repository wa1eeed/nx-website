'use strict';
/* The site's own header (nav.bar), footer, fonts, CSS and nx.js for Hub pages that
 * belong to the main site (/landing hub, /affiliate). Same approach as the blog
 * (blog/src/shell.js): borrowed from the live contact pages ({SITE_URL}/{lang}/contact/)
 * and refreshed every few minutes, so a change to the site's navigation shows up here
 * with nothing to copy. src/core/shell/{lang}.html is the bundled fallback; in
 * development the repository's own /ar and /en pages are used. */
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
function start() {
  if (timer || process.env.NODE_ENV !== 'production') return;
  refresh();
  timer = setInterval(refresh, REFRESH_MS); timer.unref();
}

const fallback = {};
/**
 * The site chrome for one language. switchTo = the same page in the other language;
 * active = a nav href to mark as current. Analytics (GTM) only on indexable pages.
 */
function chrome(lang, { switchTo, active, analytics = true } = {}) {
  const L = lang === 'en' ? 'en' : 'ar';
  const s = live[L] || fallback[L] || (fallback[L] = parse(localHtml(L)) || {});
  let nav = (s.nav || '').replace('__LANG_SWITCH__', switchTo || (L === 'en' ? '/ar/' : '/en/'));
  if (active) nav = nav.replace(`href="${active}"`, `href="${active}" class="active"`);
  return {
    head: [s.fonts || '', s.css || '<link rel="stylesheet" href="/assets/css/nx.css">', analytics ? s.gtmHead || '' : ''].filter(Boolean).join('\n'),
    bodyOpen: [analytics ? s.gtmBody || '' : '', nav].filter(Boolean).join('\n'),
    footer: s.footer || '',
    script: s.script || '<script src="/assets/js/nx.js" defer></script>',
    // analytics only, for pages that draw their own chrome (the campaign design system)
    gtmHead: analytics ? s.gtmHead || '' : '', gtmBody: analytics ? s.gtmBody || '' : '',
  };
}

module.exports = { chrome, refresh, start, parse };
