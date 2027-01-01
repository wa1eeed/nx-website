'use strict';
/* Orbit White Label documents: schema-valid, every feature section,
 * no displayed prices, SEO/AEO/GEO fields filled (owner 2027-01-01). */
const test = require('node:test');
const assert = require('node:assert');
const { validateDoc } = require('../src/modules/landing/doc');
const { renderPage } = require('../src/modules/landing/render');

for (const lang of ['ar', 'en']) {
  const doc = require(`../src/modules/landing/pages/orbit-white-label.${lang}.json`);
  test(`orbit ${lang}: valid document, one hero, all features, merged package`, () => {
    assert.deepStrictEqual(validateDoc(doc), []);
    assert.strictEqual(doc.sections.filter(s => s.type === 'hero').length, 1);
    assert.strictEqual(doc.sections[0].variant, 'orbit');
    const variants = doc.sections.filter(s => s.type === 'orbit_journey').map(s => s.variant);
    assert.deepStrictEqual(variants, ['site', 'content', 'social', 'reputation', 'requests', 'analytics', 'seo', 'tracking']);
    assert.ok(!doc.sections.some(s => s.type === 'pricing'), 'no pricing section');
    const text = JSON.stringify(doc.sections);
    assert.ok(!/\b(299|599|999|149|399|799|1499)\b/.test(text), 'no displayed price figures');
    assert.ok(/llms/.test(text), 'llms named'); assert.ok(!/ERP/.test(JSON.stringify(doc.seo)+doc.summary.replace('ليس نظام ERP','').replace('Not an ERP system','')), 'no ERP positioning');
    assert.ok(doc.summary && doc.seo.title && doc.seo.description && doc.seo.primary_keyword);
    const all = JSON.stringify(doc);
    assert.ok(!all.includes('نظام التحكم الشامل') && !all.includes('Website & Growth Control'), 'retired service name gone');
    assert.ok(!all.includes('خلف الستار') && !all.includes('behind the scenes'), 'no behind-the-scenes phrasing');
    assert.ok(!all.includes('Business Hub'), 'Business Hub name retired live (merged 2027-01-01)');
    assert.ok(doc.sections.some(s => s.id === 'full-operation-package') && doc.sections.some(s => s.id === 'package-countdown'), 'transferred package + countdown present');
    assert.ok(all.includes('4,900') && all.includes('9,800'), 'package price shown');
    assert.ok(doc.sections.some(s => s.id === 'pains') && doc.sections.some(s => s.id === 'nx-extras'), 'pain opening + record/tender extras present');
    assert.ok(doc.social.image && doc.card.cover, 'share image and card cover set');
    assert.ok(lang === 'ar'
      ? doc.sections[0].props.headline === 'موقع منشأتك وتواصلها وانتشارها، في لوحة تحكم واحدة'
        && doc.seo.breadcrumb_label === 'منصة NX Orbit لموقع منشأتك وانتشارها'
      : doc.sections[0].props.headline === 'Your business site, social and growth, in one control panel'
        && doc.seo.breadcrumb_label === 'NX Orbit Platform for Your Business Website & Growth');
    assert.ok(doc.sections.some(s => s.type === 'faq' && s.props.items.length >= 3));
    assert.ok(doc.sections.some(s => s.type === 'orbit_modules'), 'all-modules selling grid present');
    assert.deepStrictEqual(doc.sections.find(s => s.type === 'lead_form').props.visible_fields, ['name', 'phone', 'email', 'message'], 'short form: name, phone, email, optional details');
    assert.ok(doc.sections.some(s => s.type === 'lead_form' && s.props.form_key === (lang === 'ar' ? 'site-request' : 'site-request-en')));
  });
  test(`orbit ${lang}: renders preview with hero screen and form`, () => {
    const page = { id: 0, lang, slug: 'orbit-white-label', internal_name: 'Orbit White Label', indexable: false, updated_at: Date.now() };
    const ctx = { lang, siteUrl: 'https://nx.sa', preview: true, knowledge: new Map(), pricing: new Map(),
      forms: new Map([[lang === 'ar' ? 'site-request' : 'site-request-en', { key: lang === 'ar' ? 'site-request' : 'site-request-en', status: 'active', lang, settings: {},
        fields: [{ key: 'name', type: 'text', label: 'Name', required: true }] }]]),
      pageId: 0, pagePath: '/landing/orbit-white-label/' };
    const html = renderPage(page, doc, ctx);
    assert.ok(html.includes('obx-hero') && html.includes('obx-line'));
    assert.ok(!html.includes('obx-rail'), 'no side rail/menu in simulations (owner 2027-01-01)');
    assert.strictEqual((html.match(/class="obx-mod"/g) || []).length, 23, 'all 23 Orbit modules rendered with selling gains');
    assert.ok(html.includes(`data-lp-form="${lang === 'ar' ? 'site-request' : 'site-request-en'}"`));
    assert.strictEqual((html.match(/<h1/g) || []).length, 1);
    assert.ok(html.includes('noindex'));
  });
}
