'use strict';
/* Featured offers carousel on the public hub (DB-free: renderHub is pure). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { renderHub } = require('../src/modules/landing/render');

const mk = (i) => ({ id: i, slug: `offer-${i}`, title: `عرض ${i}`, summary: 'ملخص', category_id: null, card: { summary: `ملخص العرض ${i}` } });
const hub = (over = {}) => renderHub({
  lang: 'ar', hub: { title: 'عروض NX', intro: 'مقدمة' }, pages: [mk(1)], featured: [], latest: [],
  all: 1, categories: [], q: '', category: '', sort: 'priority', page: 1, totalPages: 1, total: 1,
  ctx: { siteUrl: 'https://nx.sa' }, ...over,
});
const cards = (html) => (html.match(/class="lpx-hcard"/g) || []).length;
const featSection = (html) => { const m = html.match(/<section class="lp-s lpx-hub-feat"[\s\S]*?<\/section>/); return m ? m[0] : ''; };

test('featured carousel shows every featured offer (up to 6) as same-size cards, even with few offers total', () => {
  const featured = [1, 2, 3, 4, 5, 6, 7].map(mk);
  const html = hub({ featured, total: 2, all: 2 });
  const sec = featSection(html);
  assert.ok(sec, 'featured section renders without the old total>3 condition');
  assert.match(sec, /data-lpx-feat/);
  assert.match(sec, /عروض مميزة/);
  assert.equal((sec.match(/class="lpx-hcard"/g) || []).length, 6, 'capped at 6 cards');
  assert.ok(!html.includes('lpx-hcard-big'), 'no big spotlight card variant');
  assert.ok(!html.includes('lpx-hub-feat-grid'), 'old spotlight grid is gone');
  for (let i = 1; i <= 6; i++) assert.ok(sec.includes(`/landing/offer-${i}/`), `offer ${i} in carousel`);
  assert.ok(!sec.includes('/landing/offer-7/'), '7th featured offer is not in the carousel');
});

test('carousel has arrows, dots and a keyboard-focusable track when more than one offer is featured', () => {
  const sec = featSection(hub({ featured: [mk(1), mk(2), mk(3)] }));
  assert.match(sec, /data-feat-prev[^>]*aria-label="العرض المميز السابق"/);
  assert.match(sec, /data-feat-next[^>]*aria-label="العرض المميز التالي"/);
  assert.equal((sec.match(/data-feat-dot=/g) || []).length, 3);
  assert.match(sec, /class="lpx-feat-track"[^>]*tabindex="0"[^>]*role="region"/);
});

test('a single featured offer renders one card with no arrows or dots', () => {
  const sec = featSection(hub({ featured: [mk(1)] }));
  assert.equal((sec.match(/class="lpx-hcard"/g) || []).length, 1);
  assert.ok(!sec.includes('data-feat-prev') && !sec.includes('data-feat-dot'));
});

test('featured section hides when filtered and when nothing is featured', () => {
  assert.equal(featSection(hub({ featured: [mk(1)], q: 'بحث' })), '');
  assert.equal(featSection(hub({ featured: [mk(1)], sort: 'latest' })), '');
  assert.equal(featSection(hub({ featured: [mk(1)], page: 2, totalPages: 2 })), '');
  assert.equal(featSection(hub({ featured: [] })), '');
});

test('english hub labels the carousel controls in English', () => {
  const sec = featSection(hub({ lang: 'en', featured: [mk(1), mk(2)] }));
  assert.match(sec, /Featured offers/);
  assert.match(sec, /aria-label="Previous featured offer"/);
  assert.match(sec, /aria-label="Go to featured offer 1 of 2"/);
});

test('carousel CSS is scroll-snap, RTL-aware and respects reduced motion; JS wires arrows/dots', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/page.css'), 'utf8');
  assert.match(css, /\.lpx-feat-track\{[^}]*overflow-x:auto[^}]*scroll-snap-type:x/);
  assert.match(css, /\.lpx-feat-track>\.lpx-hcard\{[^}]*scroll-snap-align:start/);
  assert.match(css, /\[dir=rtl\] \.lpx-feat-btn\[data-feat-next\] svg\{transform:scaleX\(-1\)\}/);
  assert.match(css, /@media\(prefers-reduced-motion:no-preference\)\{\.lpx-feat-track\{scroll-behavior:smooth\}\}/);
  assert.ok(!css.includes('lpx-hcard-big'), 'big-card CSS removed');
  const js = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/landing.js'), 'utf8');
  assert.match(js, /\[data-lpx-feat\]/);
  assert.match(js, /behavior: RM \? 'auto' : 'smooth'/);
});

test('admin list exposes featured badge, filter, quick toggle, rank edit and the explanation', () => {
  const admin = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.js'), 'utf8');
  assert.match(admin, /function featuredHow\(\)/);
  assert.match(admin, /كيف يعمل قسم «عروض مميزة»؟/);
  assert.match(admin, /الحد الأقصى ست صفحات لكل لغة/);
  assert.match(admin, /h\('option', \{ value: 'true' \}, 'المميزة'\), h\('option', \{ value: 'false' \}, 'غير المميزة'\)/);
  assert.match(admin, /badge\('featured', `مميزة/);
  assert.match(admin, /pagesTable\(list\.items, \{ featured: true, enhance: true \}\)/);
});

test('every hub card button is unified «تفاصيل العرض» / "Offer details" (owner 6.142)', () => {
  const custom = (i, label) => ({ ...mk(i), card: { summary: `ملخص ${i}`, cta_label: label } });
  const ar = hub({ pages: [custom(1, 'اكتشف النظام'), mk(2)], featured: [custom(3, 'ابدأ الآن')] });
  const arCtas = [...ar.matchAll(/class="lpx-hcard-cta"[^>]*>([^<]+)/g)].map(m => m[1].trim());
  assert.equal(arCtas.length, 3, 'featured carousel + full list cards');
  assert.deepEqual([...new Set(arCtas)], ['تفاصيل العرض']);
  assert.ok(!ar.includes('اكتشف النظام') && !ar.includes('ابدأ الآن'), 'stored per-card labels are ignored');
  const en = hub({ lang: 'en', pages: [custom(1, 'Explore now')], featured: [mk(2)] });
  const enCtas = [...en.matchAll(/class="lpx-hcard-cta"[^>]*>([^<]+)/g)].map(m => m[1].trim());
  assert.deepEqual([...new Set(enCtas)], ['Offer details']);
  // The affiliate public carousel reuses the same card: same unified button.
  const aff = fs.readFileSync(path.join(__dirname, '../src/modules/affiliates/page.js'), 'utf8');
  assert.match(aff, /open: 'تفاصيل العرض'/);
  assert.match(aff, /open: 'Offer details'/);
  assert.ok(!aff.includes('افتح العرض') && !aff.includes('Open the offer'));
});
