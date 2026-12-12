'use strict';
/* Renderer unit tests for component behaviour that needs no database (landing component library). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { REGISTRY } = require('../src/modules/landing/components/library');

const cta = { label: 'قدّم طلبك الآن', action: 'link', href: '/affiliate/register' };
const hero = (variant, extra = {}) => REGISTRY.get('hero').render({ headline: 'عنوان الصفحة الرئيسي', subheadline: 'سطر داعم', primary_cta: cta, ...extra }, { variant }, { lang: 'ar' });

test('hero: split or showcase without a visual falls back to centered (no empty column)', () => {
  assert.match(hero('split'), /lp-hero-centered/);
  assert.doesNotMatch(hero('split'), /lp-hero-media/);
  assert.match(hero('showcase'), /lp-hero-centered/);
});

test('hero: split with visual_steps renders the numbered journey beside the text', () => {
  const html = hero('split', { visual_title: 'رحلة الإحالة', visual_steps: [{ title: 'زيارة عبر رابطك' }, { title: 'عمولتك', text: 'على المبلغ المحصّل' }] });
  assert.match(html, /lp-hero-split/);
  assert.match(html, /<figure class="lp-journey"/);
  assert.match(html, /01<\/span>.*زيارة عبر رابطك/s);
  assert.match(html, /02<\/span>.*عمولتك/s);
});

test('knowledge-sourced components use the page language fields (label_en on English pages)', () => {
  const entry = { key: 'stat.x', kind: 'statistic', data: { value: '150+', label: 'نظام ومنصة', label_en: 'Systems shipped', as_of: 'ديسمبر 2026', as_of_en: 'December 2026' } };
  const knowledge = new Map([['stat.x', entry]]);
  const render = (lang) => REGISTRY.get('stats').render({ items: [{ source: 'stat.x' }] }, { variant: 'band' }, { lang, knowledge });
  assert.match(render('en'), /Systems shipped/);
  assert.match(render('en'), /December 2026/);
  assert.doesNotMatch(render('en'), /نظام ومنصة/);
  assert.match(render('ar'), /نظام ومنصة/);
});

test('quality gate: urgency detector matches whole words only ("depends on" is not "ends on")', () => {
  const { URGENCY } = require('../src/modules/landing/quality');
  assert.equal(URGENCY.test('The cost depends on the number of sources.'), false);
  assert.equal(URGENCY.test('We are in a rush; hurrying is not urgency copy.'), false);
  assert.equal(URGENCY.test('The offer ends on 31 March.'), true);
  assert.equal(URGENCY.test('Hurry, places are going fast.'), true);
  assert.equal(URGENCY.test('عرض محدود'), true);
});
