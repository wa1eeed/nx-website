'use strict';
/* Site page documents (owner 6.28, D-22).
 *
 * A site page keeps the main site's own hand-written design, so its body is a list of
 * blocks of site markup (one per top-level section of the page) rather than landing
 * components. Blocks are checked, not trusted: no scripts, inline handlers, frames,
 * embedded documents, base/meta/link tags or script URLs (checkHtml). Everything around
 * the blocks is generated: the head from structured fields, the header and footer from
 * the site chrome (core/site-shell), scripts only from an allow-list.
 *
 * doc = {
 *   head: { title, description, keywords, og_title, og_description, og_image,
 *           twitter_title, twitter_description, robots, jsonld: [objects] },
 *   body_class, nav_active,           // body class (page styles) and the nav link to mark
 *   blocks: [{ id, label, html }],    // the page content, in order
 *   scripts: [src],                   // extra scripts after nx.js (allow-listed)
 *   styles: [href],                   // extra stylesheets after nx.css: /assets/css/*.css only (page redesigns)
 * } */
const { esc } = require('../landing/html');

const VOID = new Set(['area', 'br', 'col', 'hr', 'img', 'input', 'source', 'track', 'wbr', 'base', 'embed', 'link', 'meta', 'param', 'keygen']);
const FORBIDDEN_TAGS = new Set(['script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'base', 'meta', 'link',
  'noscript', 'template', 'portal', 'xml', 'math', 'title', 'head', 'body', 'html']);
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'xlink:href', 'background', 'cite', 'data', 'srcset', 'ping']);
const SCRIPT_OK = [/^\/assets\/js\/[a-z0-9-]+\.js(\?v=[\w.-]{1,20})?$/, /^https:\/\/desk\.zoho\.sa\/portal\/api\/feedbackwidget\/\d+\?orgId=\d+&displayType=iframe$/];
const STYLE_OK = /^\/assets\/css\/[a-z0-9-]+\.css(\?v=[\w.-]{1,20})?$/;
const LIMITS = { blocks: 60, blockBytes: 120000, label: 80 };
const HEAD_FIELDS = { title: [10, 120], description: [50, 320], keywords: [0, 400], og_title: [0, 160], og_description: [0, 320], og_image: [0, 400],
  twitter_title: [0, 160], twitter_description: [0, 320], robots: [0, 60] };

const TAG_RE = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/g;
const ATTR_RE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
const decode = (s) => String(s).replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/&#(\d+);?/g, (_, d) => String.fromCharCode(Number(d))).replace(/&colon;/gi, ':').replace(/&tab;|&newline;/gi, '').replace(/&amp;/g, '&');

function attrsOf(raw) {
  const out = []; let m; ATTR_RE.lastIndex = 0;
  while ((m = ATTR_RE.exec(raw || ''))) out.push([m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '']);
  return out;
}
const badUrl = (v) => { const u = decode(v).replace(/[\u0000-\u0020\u007f]+/g, '').toLowerCase(); return /^(javascript|vbscript|data|file):/.test(u) && !/^data:image\/(png|jpe?g|gif|webp);base64,/.test(u); };

/** Problems in a block of site markup ([] when it is safe and balanced). */
function checkHtml(html) {
  const errs = [];
  if (typeof html !== 'string' || !html.trim()) return ['empty markup'];
  if (Buffer.byteLength(html) > LIMITS.blockBytes) errs.push(`larger than ${LIMITS.blockBytes} bytes`);
  const stack = []; let m; TAG_RE.lastIndex = 0; let last = 0;
  while ((m = TAG_RE.exec(html))) {
    const between = html.slice(last, m.index); last = TAG_RE.lastIndex;
    if (/<[a-zA-Z/!?]/.test(between)) errs.push('malformed tag near: ' + between.slice(between.search(/<[a-zA-Z/!?]/), 40));
    if (m[0].startsWith('<!--')) continue;
    const [, close, rawName, rawAttrs, self] = m; const name = rawName.toLowerCase();
    if (FORBIDDEN_TAGS.has(name)) { errs.push(`<${name}> is not allowed`); continue; }
    if (close) {
      if (VOID.has(name)) continue;
      const top = stack.pop();
      if (top !== name) { errs.push(`</${name}> does not close <${top || 'nothing'}>`); break; }
      continue;
    }
    for (const [a, v] of attrsOf(rawAttrs)) {
      if (/^on/.test(a)) errs.push(`inline handler ${a} on <${name}>`);
      else if (a === 'srcdoc' || a === 'formaction') errs.push(`${a} is not allowed`);
      else if (URL_ATTRS.has(a) && badUrl(v)) errs.push(`unsafe URL in ${a} on <${name}>`);
      else if (a === 'style' && /expression\s*\(|javascript:|behavior\s*:|-moz-binding|@import/i.test(decode(v))) errs.push(`unsafe style on <${name}>`);
    }
    if (!VOID.has(name) && !self) stack.push(name);
  }
  if (/<[a-zA-Z/!?]/.test(html.slice(last))) errs.push('malformed tag near the end');
  if (stack.length) errs.push(`unclosed <${stack[stack.length - 1]}>`);
  return [...new Set(errs)].slice(0, 10);
}

/** Split markup into its top-level elements: [{ tag, id, html }]. Text between elements is ignored. */
function splitTop(html) {
  const out = []; let depth = 0; let start = -1; let tag = null; let id = null; let m; TAG_RE.lastIndex = 0;
  while ((m = TAG_RE.exec(html))) {
    if (m[0].startsWith('<!--')) continue;
    const [, close, rawName, rawAttrs, self] = m; const name = rawName.toLowerCase();
    if (close) { if (VOID.has(name)) continue; depth--; if (depth === 0 && start >= 0) { out.push({ tag, id, html: html.slice(start, TAG_RE.lastIndex) }); start = -1; } continue; }
    if (depth === 0) { start = m.index; tag = name; id = (attrsOf(rawAttrs).find(([a]) => a === 'id') || [])[1] || null; }
    if (VOID.has(name) || self) { if (depth === 0) { out.push({ tag, id, html: html.slice(start, TAG_RE.lastIndex) }); start = -1; } continue; }
    depth++;
  }
  return out;
}

const text = (h) => decode(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const meta = (html, key, attr = 'name') => { const m = new RegExp(`<meta\\s+${attr}="${key}"\\s+content="([^"]*)"`, 'i').exec(html); return m ? decode(m[1]) : ''; };

/** A static page of the site → document. Throws with the reasons when the page cannot be taken over as is. */
function fromStatic(html) {
  const head = (/<head>([\s\S]*?)<\/head>/i.exec(html) || [])[1] || '';
  const body = (/<body([^>]*)>([\s\S]*?)<\/body>/i.exec(html) || []);
  if (!head || !body[2]) throw new Error('not a full site page (no head or body)');
  const bodyClass = ((/class="([^"]*)"/.exec(body[1] || '') || [])[1] || '').trim();
  const navEnd = body[2].search(/<\/nav>/i); const footStart = body[2].search(/<footer>/i);
  if (!/<nav class="bar"/.test(body[2]) || navEnd < 0 || footStart < 0) throw new Error('the page has no site header (nav.bar) or footer');
  // the site's one inline handler pattern becomes a data attribute that nx.js handles
  const content = body[2].slice(navEnd + 6, footStart).replace(/\sonerror="this\.style\.display='none'"/g, ' data-hide-on-error');
  const GENERIC = new Set(['sec', 'section', 'wrap', 'rv', 'rv-stagger', 'container', 'sec-head', 'eyebrow', 'kicker', 'lead']);
  const blocks = splitTop(content).map((b, i) => {
    const h = (/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(b.html) || [])[1];
    // no id: name the block after its first meaningful class (hero, trust, band...)
    const cls = [...b.html.matchAll(/class="([^"]+)"/g)].flatMap(x => x[1].split(/\s+/)).find(c => !GENERIC.has(c) && /^[a-z][a-z0-9-]*$/.test(c));
    const id = (b.id || cls || `${b.tag}-${i + 1}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^[^a-z]+/, '').slice(0, 40) || `block-${i + 1}`;
    return { id, label: (text(h) || text(b.html).slice(0, 60) || id).slice(0, LIMITS.label), html: b.html.trim() };
  });
  const seen = new Set(); for (const b of blocks) { while (seen.has(b.id)) b.id = `${b.id}-x`; seen.add(b.id); }
  const scripts = [...body[2].slice(footStart).matchAll(/<script\s+src="([^"]+)"[^>]*><\/script>/g)].map(x => decode(x[1]))
    .filter(s => !/^\/assets\/js\/nx\.js(\?|$)/.test(s));
  const inline = [...content.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/gi)].length + [...body[2].slice(footStart).matchAll(/<script(?![^>]*\bsrc=)[^>]*>/gi)].length;
  const jsonld = [...head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(x => JSON.parse(x[1]));
  // the page's own stylesheets (not nx.css, which the site chrome loads) come along; inline <style> must move to a file first
  const styles = [...head.matchAll(/<link\s+rel="stylesheet"\s+href="(\/assets\/css\/[^"]+)"[^>]*>/g)].map(x => decode(x[1]))
    .filter(s => !/^\/assets\/css\/nx\.css(\?|$)/.test(s));
  const inlineStyles = [...head.matchAll(/<style[\s>]/gi)].length;
  const doc = {
    head: { title: decode((/<title>([\s\S]*?)<\/title>/.exec(head) || [])[1] || '').trim(), description: meta(head, 'description'), keywords: meta(head, 'keywords'),
      og_title: meta(head, 'og:title', 'property'), og_description: meta(head, 'og:description', 'property'), og_image: meta(head, 'og:image', 'property'),
      twitter_title: meta(head, 'twitter:title'), twitter_description: meta(head, 'twitter:description'), robots: meta(head, 'robots'), jsonld },
    body_class: bodyClass, nav_active: null, blocks, scripts,
  };
  if (styles.length) doc.styles = styles;
  for (const k of Object.keys(doc.head)) if (doc.head[k] === '') delete doc.head[k];
  const errs = validate(doc);
  if (inline) errs.unshift(`${inline} inline script(s) in the page: move them into /assets/js first`);
  if (inlineStyles) errs.unshift(`${inlineStyles} inline <style> block(s) in the page head: move them into /assets/css first`);
  if (errs.length) { const e = new Error('the page cannot be imported as is: ' + errs.join('; ')); e.problems = errs; throw e; }
  return doc;
}

/** Problems in a whole document ([] when valid). */
function validate(doc) {
  const errs = [];
  if (!doc || typeof doc !== 'object') return ['document must be an object'];
  const h = doc.head || {};
  for (const [k, [min, max]] of Object.entries(HEAD_FIELDS)) {
    const v = h[k];
    if (v == null) { if (min) errs.push(`head.${k} is required`); continue; }
    if (typeof v !== 'string' || v.length < min || v.length > max) errs.push(`head.${k} must be text of ${min} to ${max} characters`);
  }
  if (h.og_image && !/^https:\/\/[^\s"<>]+$/.test(h.og_image)) errs.push('head.og_image must be an https URL');
  if (h.jsonld != null && (!Array.isArray(h.jsonld) || h.jsonld.length > 8 || h.jsonld.some(x => !x || typeof x !== 'object' || Array.isArray(x)))) errs.push('head.jsonld must be a list of up to 8 objects');
  for (const k of Object.keys(h)) if (!HEAD_FIELDS[k] && k !== 'jsonld') errs.push(`head.${k} is not a known field`);
  if (doc.body_class != null && !/^[a-z0-9 _-]{0,80}$/.test(doc.body_class)) errs.push('body_class: lowercase class names only');
  if (doc.nav_active != null && !/^\/(ar|en)\/[a-z0-9/#-]*$/.test(doc.nav_active)) errs.push('nav_active must be a site path');
  if (!Array.isArray(doc.blocks) || !doc.blocks.length || doc.blocks.length > LIMITS.blocks) errs.push(`blocks: 1 to ${LIMITS.blocks} required`);
  const ids = new Set();
  for (const [i, b] of (Array.isArray(doc.blocks) ? doc.blocks : []).entries()) {
    if (!b || !/^[a-z][a-z0-9-]{0,39}$/.test(b.id || '')) { errs.push(`blocks[${i}].id must be lowercase letters, digits and hyphens`); continue; }
    if (ids.has(b.id)) errs.push(`blocks[${i}].id "${b.id}" is used twice`); ids.add(b.id);
    if (typeof b.label !== 'string' || !b.label.trim() || b.label.length > LIMITS.label) errs.push(`blocks.${b.id}.label: 1 to ${LIMITS.label} characters`);
    for (const e of checkHtml(b.html)) errs.push(`blocks.${b.id}: ${e}`);
    for (const k of Object.keys(b)) if (!['id', 'label', 'html'].includes(k)) errs.push(`blocks.${b.id}.${k} is not a known field`);
  }
  if (doc.scripts != null && (!Array.isArray(doc.scripts) || doc.scripts.length > 8)) errs.push('scripts: up to 8');
  for (const s of Array.isArray(doc.scripts) ? doc.scripts : []) if (typeof s !== 'string' || !SCRIPT_OK.some(re => re.test(s))) errs.push(`script not allowed: ${String(s).slice(0, 80)} (only /assets/js/*.js and the Zoho Desk widget)`);
  if (doc.styles != null && (!Array.isArray(doc.styles) || doc.styles.length > 4)) errs.push('styles: up to 4');
  for (const s of Array.isArray(doc.styles) ? doc.styles : []) if (typeof s !== 'string' || !STYLE_OK.test(s) || /\/nx\.css/.test(s)) errs.push(`stylesheet not allowed: ${String(s).slice(0, 80)} (only /assets/css/*.css besides nx.css)`);
  for (const k of Object.keys(doc)) if (!['head', 'body_class', 'nav_active', 'blocks', 'scripts', 'styles'].includes(k)) errs.push(`${k} is not a known field`);
  return errs.slice(0, 20);
}

// Tracking (owner 6.38): ids come from /admin settings (hub_pixels), validated there. Search
// ownership tokens become <meta> tags; analytics and ad ids go to nx-consent.js, which applies
// Google Consent Mode (denied by default) and loads ad pixels only after the visitor accepts.
const PX_KEYS = ['ga4', 'gtm', 'meta', 'tiktok', 'snapchat', 'x', 'linkedin'];
const CONSENT_JS = '/assets/js/nx-consent.js?v=1';
function trackingFor(s) {
  if (!s || typeof s !== 'object') return null;
  const px = {}; for (const k of PX_KEYS) if (s[k]) px[k] = String(s[k]);
  return { px: Object.keys(px).length ? px : null, google: s.google_verification || '', bing: s.bing_verification || '' };
}
const ldJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

/** Full HTML of a site page. site = core/site-shell chrome(); alternates = [{lang, href}] (absolute). */
function render(doc, { lang, canonical, alternates = [], site, preview = false, tags: track = null }) {
  const h = doc.head || {};
  const L = lang === 'en' ? 'en' : 'ar';
  const robots = preview ? 'noindex, nofollow' : (h.robots || '');
  const tags = [
    `<title>${esc(h.title)}</title>`,
    `<meta name="description" content="${esc(h.description)}">`,
    h.keywords ? `<meta name="keywords" content="${esc(h.keywords)}">` : '',
    robots ? `<meta name="robots" content="${esc(robots)}">` : '',
    preview ? '' : `<link rel="canonical" href="${esc(canonical)}">`,
    `<meta property="og:title" content="${esc(h.og_title || h.title)}">`,
    `<meta property="og:description" content="${esc(h.og_description || h.description)}">`,
    h.og_image ? `<meta property="og:image" content="${esc(h.og_image)}">` : '',
    ...alternates.map(a => `<link rel="alternate" hreflang="${esc(a.lang)}" href="${esc(a.href)}">`),
    '<meta property="og:type" content="website">',
    `<meta property="og:url" content="${esc(canonical)}">`,
    '<meta property="og:site_name" content="NX Solutions">',
    `<meta property="og:locale" content="${L === 'ar' ? 'ar_SA' : 'en_US'}">`,
    `<meta property="og:locale:alternate" content="${L === 'ar' ? 'en_US' : 'ar_SA'}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${esc(h.twitter_title || h.og_title || h.title)}">`,
    `<meta name="twitter:description" content="${esc(h.twitter_description || h.og_description || h.description)}">`,
    h.og_image ? `<meta name="twitter:image" content="${esc(h.og_image)}">` : '',
    ...(preview ? [] : (h.jsonld || []).map(o => `<script type="application/ld+json">${ldJson(o)}</script>`)),
    track && track.google ? `<meta name="google-site-verification" content="${esc(track.google)}">` : '',
    track && track.bing ? `<meta name="msvalidate.01" content="${esc(track.bing)}">` : '',
  ].filter(Boolean).join('\n');
  const px = !preview && track && track.px;
  return `<!DOCTYPE html>
<html lang="${L}" dir="${L === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${tags}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${site.head}
${(doc.styles || []).map(s => `<link rel="stylesheet" href="${esc(s)}">`).join('\n')}
<link rel="icon" type="image/png" sizes="32x32" href="/assets/images/favicon.png?v=119">
<link rel="apple-touch-icon" sizes="180x180" href="/assets/images/apple-touch-icon.png?v=119">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#136B7E">
</head>
<body${doc.body_class ? ` class="${esc(doc.body_class)}"` : ''}${px ? ` data-nx-px="${esc(JSON.stringify(px))}"` : ''}>
${preview ? '<div role="status" style="position:fixed;inset-inline:0;bottom:0;z-index:99;padding:.5rem 1rem;background:#0A1A2F;color:#fff;font:600 13px/1.4 system-ui;text-align:center">معاينة خاصة · Private preview</div>\n' : ''}${site.bodyOpen}
${(doc.blocks || []).map(b => `<!-- block: ${esc(b.id)} -->\n${b.html}`).join('\n\n')}

${site.footer}
${site.script}
${(doc.scripts || []).map(s => `<script src="${esc(s)}" defer></script>`).join('\n')}${px ? `\n<script src="${CONSENT_JS}" defer></script>` : ''}
</body>
</html>`;
}

module.exports = { fromStatic, validate, checkHtml, splitTop, render, trackingFor, LIMITS, SCRIPT_OK, STYLE_OK };
