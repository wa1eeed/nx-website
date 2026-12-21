'use strict';
/* Owner 6.147: every landing gets distinct art. Calendar hero, light simulation
 * console and per-sector icons must render and validate. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validateDoc } = require('../src/modules/landing/doc');
const { REGISTRY } = require('../src/modules/landing/components/library');

const doc = { sections: [
  { id: 'hero', type: 'hero', variant: 'calendar', props: { headline: 'حجوزات تمشي وحدها', subheadline: 'نظام واحد', visual_title: 'التقويم المباشر',
    visual_steps: [{ title: 'اختيار', text: 'متاح لحظيا' }, { title: 'تثبيت', text: 'عربون' }],
    primary_cta: { label: 'اطلب استشارة', action: 'anchor', href: 'final', goal: 'book_consultation' } } },
  { id: 'sim', type: 'simulation', variant: 'light_console', props: { heading: 'محاكاة', scenes: [
    { label: 'اختيار', title: 'اختيار الموعد', text: 'يرى المتاح', screen_title: 'صفحة الحجز', fields: [{ label: 'الموعد', value: 'متاح' }], rows: [{ label: 'تم', state: 'done' }], log: ['فتح الصفحة'] },
    { label: 'تثبيت', title: 'تثبيت الحجز', text: 'عربون', screen_title: 'التأكيد', fields: [{ label: 'الحالة', value: 'مؤكد' }] }] } },
  { id: 'sectors', type: 'use_cases', variant: 'cards', props: { heading: 'قطاعات', items: [
    { industry: 'شاليهات', icon: 'home', title: 'ليالٍ بلا تصادم', text: 'تقويم لحظي' },
    { industry: 'عيادات', icon: 'medical', title: 'مواعيد بلا ازدحام', text: 'تذكيرات' }] } },
] };

test('distinct landing art validates and renders (owner 6.147)', () => {
  assert.deepEqual(validateDoc(doc), []);
  const ctx = { lang: 'ar' };
  const hero = REGISTRY.get('hero').render(doc.sections[0].props, doc.sections[0], ctx);
  assert.match(hero, /lp-hero-calendar/); assert.match(hero, /lp-cal-grid/); assert.match(hero, /lp-cal-slot is-live/);
  const sim = REGISTRY.get('simulation').render(doc.sections[1].props, doc.sections[1], ctx);
  assert.match(sim, /lpx-sim2-light/);
  const sectors = REGISTRY.get('use_cases').render(doc.sections[2].props, doc.sections[2], ctx);
  assert.match(sectors, /lp-sector-ic/); assert.equal((sectors.match(/lp-sector-ic/g) || []).length, 2);
  const css = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/page.css'), 'utf8');
  assert.match(css, /\.lpx-sim2-light\{background:linear-gradient\(165deg,#fff/);
  assert.match(css, /prefers-reduced-motion:no-preference\)\{\s*\.lp-anim \.lp-cal/);
});
