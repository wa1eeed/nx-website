'use strict';
/* Owner 6.152: every selectable site-offer page (solutions/sectors/services,
 * ar + en) carries complete SEO/GEO/AEO + social-share metadata: title,
 * description, canonical + hreflang pair, OG/Twitter with a verified
 * 1200x630 image, Service/SoftwareApplication (or collection) + Breadcrumb
 * + FAQ schema, and is listed in sitemap.xml and llms.txt. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const { CATALOG } = require('../src/modules/site/catalog');
const PAGES = CATALOG.filter(c => ['solutions', 'sectors', 'services'].includes(c.section));

function imageDims(file) {
  const b = fs.readFileSync(file);
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  }
  let i = 2;
  while (i < b.length - 9) {
    if (b[i] !== 0xff) { i++; continue; }
    if (b[i + 1] === 0xc0 || b[i + 1] === 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

test('site offer pages: complete meta, OG 1200x630, schema and FAQ', () => {
  assert.equal(PAGES.length, 60);
  for (const p of PAGES) {
    const html = fs.readFileSync(path.join(ROOT, p.path, 'index.html'), 'utf8');
    const lang = p.path.slice(1, 3);
    const other = lang === 'ar' ? 'en' : 'ar';
    const pair = p.path.replace(/^\/(ar|en)\//, `/${other}/`);
    const at = (cond, msg) => assert.ok(cond, `${p.path}: ${msg}`);
    at(/<title>[^<]{10,}<\/title>/.test(html), 'title');
    const desc = (/<meta name="description" content="([^"]*)"/.exec(html) || [])[1] || '';
    at(desc.length >= 70, `meta description (${desc.length} chars)`);
    at(html.includes(`rel="canonical" href="https://nx.sa${p.path}"`), 'canonical is itself');
    at(html.includes(`hreflang="${lang}" href="https://nx.sa${p.path}"`), 'hreflang self');
    at(html.includes(`hreflang="${other}" href="https://nx.sa${pair}"`), 'hreflang pair');
    at(html.includes('hreflang="x-default"'), 'hreflang x-default');
    for (const k of ['og:type', 'og:url', 'og:title', 'og:description', 'og:site_name', 'og:locale', 'og:locale:alternate',
      'og:image', 'og:image:secure_url', 'og:image:type', 'og:image:width', 'og:image:height', 'og:image:alt']) {
      at(html.includes(`property="${k}"`), k);
    }
    at(html.includes('property="og:image:width" content="1200"'), 'og width 1200');
    at(html.includes('property="og:image:height" content="630"'), 'og height 630');
    for (const k of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image', 'twitter:image:alt']) {
      at(html.includes(`name="${k}"`), k);
      at(!html.includes(`property="${k}"`), `${k} not duplicated as property`);
    }
    at(html.includes('name="twitter:card" content="summary_large_image"'), 'twitter large card');
    const og = (/<meta property="og:image" content="([^"]*)"/.exec(html) || [])[1];
    if (/^https:\/\/nx\.sa\/assets\//.test(og)) {
      const local = path.join(ROOT, new URL(og).pathname);
      at(fs.existsSync(local), `og:image file exists (${og})`);
      assert.deepEqual(imageDims(local), [1200, 630], `${p.path}: og:image is really 1200x630`);
    } else {
      // Owner-designed share images live on R2 media (binary cannot travel
      // through the GitHub snapshot push); each must be registered as a
      // static share image in the media lifecycle, which also keeps it
      // from ever being orphaned. Dimensions were verified 1200x630 at
      // upload/registration (owner 6.154/6.156).
      const lifecycle = fs.readFileSync(path.join(ROOT, 'backend/src/modules/media/lifecycle.js'), 'utf8');
      at(lifecycle.includes(`'${og}'`), `og:image registered static share image (${og})`);
      at(/-1200x630-[0-9a-f]+\.jpg$/.test(og), `og:image is a 1200x630 jpg (${og})`);
    }
    const types = []; let faq = 0;
    for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      const d = JSON.parse(m[1]); // throws on invalid JSON-LD
      types.push(d['@type']);
      if (d['@type'] === 'FAQPage') faq = (d.mainEntity || []).length;
      if (['Service', 'SoftwareApplication'].includes(d['@type'])) {
        at(d.name && d.description && d.url && d.provider && d.areaServed, 'service schema fields');
        at(d.image === og, 'service schema image is the share image');
        at(d.inLanguage === lang, 'service schema inLanguage');
      }
    }
    at(types.some(t => ['Service', 'SoftwareApplication', 'CollectionPage', 'ItemList'].includes(t)), `service/collection schema (${types})`);
    at(types.includes('BreadcrumbList'), 'breadcrumb schema');
    at(faq >= 3, `FAQ schema with >=3 questions (${faq})`);
    at((html.match(/<h1[\s>]/g) || []).length === 1, 'exactly one h1');
  }
});

test('site offer pages are in sitemap.xml and llms.txt', () => {
  const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  const llms = fs.readFileSync(path.join(ROOT, 'llms.txt'), 'utf8');
  for (const p of PAGES) {
    assert.ok(sitemap.includes(`<loc>https://nx.sa${p.path}</loc>`), `${p.path} in sitemap`);
    assert.ok(llms.includes(`https://nx.sa${p.path}`), `${p.path} in llms.txt`);
  }
});

test('llms files stay in sync with current services and sitemap has no empty entries', () => {
  const llms = fs.readFileSync(path.join(ROOT, 'llms.txt'), 'utf8');
  const full = fs.readFileSync(path.join(ROOT, 'llms-full.txt'), 'utf8');
  const wellKnown = fs.readFileSync(path.join(ROOT, '.well-known/llms.txt'), 'utf8');
  assert.equal(wellKnown, llms, '.well-known/llms.txt mirrors llms.txt');
  for (const t of [llms, full]) {
    assert.ok(t.includes('تهيئة خدماتك ومنتجاتك لوكلاء العملاء'), 'agent-ready Arabic name in llms');
    assert.ok(t.includes('https://nx.sa/ar/services/agent-ready/'), 'agent-ready ar url in llms');
    assert.ok(t.includes('https://nx.sa/en/services/agent-ready/'), 'agent-ready en url in llms');
    assert.ok(!t.includes('machine-readable catalogue'), 'no catalogue-confined wording');
    assert.ok(!t.includes('كتالوج مقروء'), 'no catalogue-confined Arabic wording');
    assert.ok(!t.includes('استقبال وكلاء العملاء —'), 'no old service name');
    assert.ok(!t.includes('/landing/agent-ready'), 'agent-ready landing merged into service page (6.180)');
    assert.ok(t.includes('فحص الجاهزية') && t.includes('readiness assessment'), 'agent-ready scopes named in llms');
  }
  assert.ok(full.includes('NX Agent-Ready (تهيئة خدماتك ومنتجاتك لوكلاء العملاء) —'), 'full positioning covers agent-ready');
  const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  assert.equal((sitemap.match(/<url>/g) || []).length, (sitemap.match(/<loc>/g) || []).length, 'every sitemap entry has a loc');
});
