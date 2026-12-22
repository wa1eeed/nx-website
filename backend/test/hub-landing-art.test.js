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

test('auction showcase clones plate-market simulations (owner 6.150)', () => {
  const d = { sections: [
    { id:'hero', type:'hero', variant:'auction', props:{ headline:'منصة مزادات باسمك', subheadline:'سوق جاهز',
      primary_cta:{label:'اطلب عرضا',action:'anchor',href:'final',goal:'book_demo'} } },
    ...['rail','market','account','deal','wallet','admin','rules','plates','calculator'].map(v => ({
      id:'auc-'+v, type:'auction_showcase', variant:v,
      props:{ heading:'محاكاة '+v, note:'أمثلة توضيحية', items:[
        {label:'مزاد',title:'مزاد مباشر',text:'عربون محجوز',value:'45,000',meta:'L26-1',state:'gold'},
        {label:'بيع',title:'بيع مباشر',text:'ضغطة واحدة',value:'240,000',meta:'L26-2',state:'green'}] } })),
  ]};
  assert.deepEqual(validateDoc(d), []);
  const ctx = { lang:'ar' };
  const hero = REGISTRY.get('hero').render(d.sections[0].props, d.sections[0], ctx);
  assert.match(hero, /lp-hero-auction/); assert.match(hero, /data-lp-auc-hero/); assert.match(hero, /lp-plate/);
  for (const s of d.sections.slice(1)) {
    const html = REGISTRY.get('auction_showcase').render(s.props, s, ctx);
    assert.match(html, /lp-auc/, s.variant);
  }
  const rail = REGISTRY.get('auction_showcase').render(d.sections[1].props, d.sections[1], ctx);
  assert.match(rail, /data-lp-auc-rail/);
  const calc = REGISTRY.get('auction_showcase').render(d.sections[9].props, d.sections[9], ctx);
  assert.match(calc, /data-lp-auc-calc/); assert.match(calc, /90,000/);
  const css = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/page.css'), 'utf8');
  assert.match(css, /\.lp-auc-screen\{background:#fff;border:2px solid #0A1A2F/);
  assert.match(css, /@keyframes lpAucNudge/);
  const js = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/landing.js'), 'utf8');
  assert.match(js, /data-lp-auc-hero/); assert.match(js, /data-lp-auc-calc/);
});
