'use strict';
/* Owner 6.148: the guide's SEO/AEO/GEO + share-image MUST rules are enforced
 * by the publish gate, not left as warnings. Regression for smart-booking
 * sharing without a preview image (1120x630 declared as 1200x630). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { programmaticChecks } = require('../src/modules/landing/quality');
const { imageDimensions } = require('../src/modules/media/storage');

const IMG = 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/landing/x/og.jpg';
const doc = (over = {}) => ({
  summary: 'نظام حجوزات ذكي من NX يدير المواعيد من أول نقرة حتى التحصيل، بتقويم لحظي وعربون وتفويض وتذكيرات.',
  conversion: { primary_goal: 'book_consultation' },
  strategy: { objective: 'طلبات استشارة', icp: 'أنشطة حجوزات', awareness_level: 'solution_aware', primary_conversion_goal: 'book_consultation',
    pain_points: ['عدم حضور'], objections: ['التكلفة'], value_proposition: 'حجز مثبّت بالدفع', traffic_source: 'mixed', copy_framework: 'PAS' },
  seo: { title: 'نظام حجوزات ذكي للشاليهات والعيادات | NX', description: 'نظام حجوزات ذكي: تقويم لحظي، عربون وتفويض مبلغ، إلغاء واسترداد متدرج، تقسيم مدفوعات وتذكيرات. استشارة مجانية.',
    primary_keyword: 'نظام حجوزات ذكي', secondary_keywords: ['نظام حجز شاليهات'], semantic_keywords: ['عربون حجز'],
    long_tail_keywords: ['كيف أقلل عدم الحضور'], search_intent: 'commercial', related_queries: ['هل يناسب نشاطي'],
    internal_links: ['/ar/sectors/booking/'], unique_value: 'حجز مثبّت بالدفع.', schema_type: 'Service', breadcrumb_label: 'نظام حجوزات ذكي' },
  social: { og_title: 'حجوزاتك تمشي وحدها', og_description: 'تقويم لحظي وعربون وتفويض وتذكيرات في نظام واحد.', image: IMG, image_alt: 'لوحة نظام حجوزات ذكي', x_card: 'summary_large_image' },
  card: { cover: IMG, cover_alt: 'لوحة نظام حجوزات ذكي', summary: 'حجز مثبّت بالدفع يحميك من عدم الحضور.' },
  sections: [
    { id: 'hero', type: 'hero', variant: 'centered', purpose: 'attention', props: { headline: 'حجوزاتك تمشي وحدها من أول نقرة حتى التحصيل', subheadline: 'تقويم لحظي وعربون وتذكيرات.', primary_cta: { label: 'اطلب استشارة مجانية', action: 'anchor', href: 'final' } } },
    { id: 'faq', type: 'faq', purpose: 'objection_handling', props: { heading: 'أسئلة شائعة', items: [
      { q: 'هل يناسب نشاطي؟', a: 'نعم، يتشكل على وحدة حجزك.' }, { q: 'كيف يعمل العربون؟', a: 'يدفع العميل جزءا يثبّت الموعد.' },
      { q: 'من يملك النظام؟', a: 'الكود والبيانات ملكك.' }] } },
    { id: 'final', type: 'cta_banner', variant: 'primary', purpose: 'conversion', props: { heading: 'ابدأ باستشارة مجانية', primary_cta: { label: 'اطلب استشارة مجانية', action: 'anchor', href: 'hero' } } },
  ],
  ...over,
});
const page = { slug: 'smart-booking', lang: 'ar', indexable: true, visibility: 'public', page_type: 'consultation_booking', service_name: 'نظام حجوزات ذكي' };
const ctx = (media) => ({ knowledgeAll: new Map(), contact: {}, siteUrl: 'https://nx.sa', publishedSlugs: new Set(),
  otherKeywords: new Map(), forms: new Map(), mediaByUrl: new Map(media ? [[IMG, media]] : []) });

test('SEO/AEO/GEO + share image: compliant page passes the gate', () => {
  const r = programmaticChecks(page, doc(), ctx({ url: IMG, width: 1200, height: 630, bytes: 115557 }));
  assert.deepEqual(r.blocking, [], JSON.stringify(r.blocking));
});

test('share image: wrong dimensions, unregistered, or WebP block publishing', () => {
  const wrong = programmaticChecks(page, doc(), ctx({ url: IMG, width: 1120, height: 630, bytes: 70277 }));
  assert.ok(wrong.blocking.some(b => b.id === 'social_image_dimensions' && /1120x630/.test(b.message)));
  const unreg = programmaticChecks(page, doc(), ctx(null));
  assert.ok(unreg.blocking.some(b => b.id === 'social_image_registered'));
  const webp = doc(); webp.social = { ...webp.social, image: IMG.replace('.jpg', '.webp') };
  const r = programmaticChecks(page, webp, ctx({ url: IMG, width: 1200, height: 630, bytes: 1000 }));
  assert.ok(r.blocking.some(b => b.id === 'social_image_format'));
  const cardOnly = doc(); cardOnly.social = { ...cardOnly.social, image: undefined };
  assert.ok(programmaticChecks(page, cardOnly, ctx(null)).blocking.some(b => b.id === 'social_image'),
    'a hub card cover alone is not a share image');
});

test('SEO/AEO/GEO: missing strategy fields, summary or FAQ block publishing', () => {
  const bare = doc({ seo: { title: doc().seo.title, description: doc().seo.description } });
  const ids = programmaticChecks(page, bare, ctx({ url: IMG, width: 1200, height: 630, bytes: 1 })).blocking.map(b => b.id);
  for (const id of ['seo_keyword', 'seo_secondary_keywords', 'seo_internal_links', 'seo_schema_type']) assert.ok(ids.includes(id), id);
  const noFaq = doc(); noFaq.sections = noFaq.sections.filter(s => s.type !== 'faq');
  assert.ok(programmaticChecks(page, noFaq, ctx({ url: IMG, width: 1200, height: 630, bytes: 1 })).blocking.some(b => b.id === 'faq'));
  const noSummary = doc({ summary: undefined });
  assert.ok(programmaticChecks(page, noSummary, ctx({ url: IMG, width: 1200, height: 630, bytes: 1 })).blocking.some(b => b.id === 'summary'));
});

test('image dimensions are measured from bytes, not declared', () => {
  const png = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'images', 'og-cover.png'));
  assert.deepEqual(imageDimensions(png, 'image/png'), { width: 1200, height: 630 });
  assert.equal(imageDimensions(Buffer.from('not an image'), 'image/jpeg'), null);
});
