// The blog borrows the live site's header, footer, fonts, analytics and CSS
// version from the site's own contact pages (nx.sa/{lang}/contact/), refreshed
// every few minutes, so any change to the site's navigation shows up on the
// blog with no copy to update. shell/{lang}.html is the bundled fallback.
import fs from 'node:fs';
import path from 'node:path';
import { config, APP_DIR, LANGS } from './config.js';

const pick = (html, re) => (re.exec(html) || [])[0] || '';
const cached = (lang) => path.join(config.cacheDir, `${lang}-contact.html`);

function pageHtml(lang) {
  const candidates = config.dev
    ? [path.join(config.localRepoRoot, lang, 'contact', 'index.html')]
    : [cached(lang), path.join(APP_DIR, 'shell', `${lang}.html`)];
  for (const f of candidates) if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8');
  return null;
}

// Fetch the live contact pages; returns true when the header/footer changed.
export async function refreshShell() {
  if (config.dev) return false;
  let changed = false;
  fs.mkdirSync(config.cacheDir, { recursive: true });
  for (const lang of LANGS) {
    try {
      const res = await fetch(`${config.siteUrl}/${lang}/contact/`, { signal: AbortSignal.timeout(15_000), headers: { 'user-agent': 'NX-Blog/1.0' } });
      if (!res.ok) continue;
      const html = await res.text();
      if (!html.includes('<nav class="bar"') || !html.includes('<footer>')) continue;
      const old = fs.existsSync(cached(lang)) ? fs.readFileSync(cached(lang), 'utf8') : '';
      if (old !== html) { fs.writeFileSync(cached(lang), html); changed = true; }
    } catch (e) {
      console.warn(`[shell] could not refresh ${lang}: ${e.message}`);
    }
  }
  return changed;
}

function fromPage(lang) {
  const html = pageHtml(lang);
  if (!html) return null;
  const head = pick(html, /<head>[\s\S]*?<\/head>/);

  let nav = pick(html, /<nav class="bar"[\s\S]*?<\/nav>/);
  nav = nav
    .replace(/\s+class="active"/g, '')
    .replace(/(<span class="lang" onclick="location\.href=')[^']*(')/, '$1__LANG_SWITCH__$2')
    // the Hub-served contact page renders the switch as a link (CSP-safe)
    .replace(/(<a class="lang" href=")[^"]*(")/, '$1__LANG_SWITCH__$2');

  return {
    gtmHead: pick(head, /<!-- Google Tag Manager -->[\s\S]*?<!-- End Google Tag Manager -->/),
    gtmBody: pick(html, /<!-- Google Tag Manager \(noscript\) -->[\s\S]*?<!-- End Google Tag Manager \(noscript\) -->/),
    fonts: pick(head, /<link href="https:\/\/fonts\.googleapis\.com\/css2[^>]*>/),
    css: pick(head, /<link rel="stylesheet" href="\/assets\/css\/nx\.css[^>]*>/),
    icons: (head.match(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*>/g) || []).join('\n'),
    theme: pick(head, /<meta name="theme-color"[^>]*>/),
    nav,
    footer: pick(html, /<footer>[\s\S]*?<\/footer>/),
    script: pick(html, /<script src="\/assets\/js\/nx\.js[^>]*><\/script>/),
  };
}

const FALLBACK = {
  ar: {
    nav: `<nav class="bar" id="bar"><div class="wrap bar-in"><a href="/ar/" class="logo"><img src="/assets/images/logo.png" alt="NX Solutions" class="logo-img" width="132" height="40"></a><div class="nav-drawer"><div class="nav-links"><a href="/ar/"><span class="nt">الرئيسية</span></a><a href="/ar/solutions/"><span class="nt">الحلول</span></a><a href="/ar/blog/"><span class="nt">المدونة</span></a><a href="/ar/contact/"><span class="nt">تواصل معنا</span></a></div><div class="nav-cta"><span class="lang" onclick="location.href='__LANG_SWITCH__'">EN</span></div></div></div></nav>`,
    footer: '<footer><div class="wrap"><div class="copy"><span>© NX Solutions</span></div></div></footer>',
  },
  en: {
    nav: `<nav class="bar" id="bar"><div class="wrap bar-in"><a href="/en/" class="logo"><img src="/assets/images/logo.png" alt="NX Solutions" class="logo-img" width="132" height="40"></a><div class="nav-drawer"><div class="nav-links"><a href="/en/"><span class="nt">Home</span></a><a href="/en/solutions/"><span class="nt">Solutions</span></a><a href="/en/blog/"><span class="nt">Blog</span></a><a href="/en/contact/"><span class="nt">Contact</span></a></div><div class="nav-cta"><span class="lang" onclick="location.href='__LANG_SWITCH__'">ع</span></div></div></div></nav>`,
    footer: '<footer><div class="wrap"><div class="copy"><span>© NX Solutions</span></div></div></footer>',
  },
};

export function loadShell(lang) {
  const s = fromPage(lang) || {};
  return {
    gtmHead: s.gtmHead || '',
    gtmBody: s.gtmBody || '',
    fonts: s.fonts || '<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">',
    css: s.css || '<link rel="stylesheet" href="/assets/css/nx.css">',
    icons: s.icons || '<link rel="icon" type="image/png" href="/assets/images/favicon.png">',
    theme: s.theme || '<meta name="theme-color" content="#136B7E">',
    nav: s.nav || FALLBACK[lang].nav,
    footer: s.footer || FALLBACK[lang].footer,
    script: s.script || '<script src="/assets/js/nx.js" defer></script>',
  };
}
