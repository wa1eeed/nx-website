'use strict';
/* iSales White Label draft documents: schema-valid, journey complete,
 * no displayed prices, SEO/AEO/GEO fields filled (owner 2027-01-01). */
const test = require('node:test');
const assert = require('node:assert');
const { validateDoc } = require('../src/modules/landing/doc');
const { renderPage } = require('../src/modules/landing/render');

for (const lang of ['ar', 'en']) {
  const doc = require(`../src/modules/landing/pages/isales-white-label.${lang}.json`);
  test(`isales ${lang}: valid document, one hero, full journey, no prices`, () => {
    assert.deepStrictEqual(validateDoc(doc), []);
    assert.strictEqual(doc.sections.filter(s => s.type === 'hero').length, 1);
    assert.strictEqual(doc.sections[0].variant, 'isales');
    const variants = doc.sections.filter(s => s.type === 'isales_journey').map(s => s.variant);
    assert.deepStrictEqual(variants, ['targeting', 'drafting', 'campaigns', 'tracking', 'inbox', 'pipeline', 'revenue', 'white_label']);
    assert.ok(!doc.sections.some(s => s.type === 'pricing'), 'no pricing section');
    const text = JSON.stringify(doc.sections);
    assert.ok(!/\b(299|599|999|149|399|799|1499)\b/.test(text), 'no displayed price figures');
    assert.ok(/A\/B/.test(text) && /واتساب|WhatsApp/.test(text), 'A/B and WhatsApp named');
    assert.ok(doc.summary && doc.seo.title && doc.seo.description && doc.seo.primary_keyword);
    // Owner-approved naming (2027-01-01): automated sales & marketing, brand + own domain.
    const all = JSON.stringify(doc);
    assert.ok(!all.includes('منصة بيع باسمك') && !all.includes('sales platform under your name'), 'retired phrasing gone');
    assert.ok(!all.includes('خلف الستار') && !all.includes('behind the scenes'), 'owner removed behind-the-scenes phrasing');
    assert.ok(doc.social.image && doc.card.cover, 'share image and card cover set');
    assert.ok(lang === 'ar'
      ? doc.sections[0].props.headline === 'منصة تحمل علامتك التجارية، على دومينك الخاص'
        && doc.seo.breadcrumb_label === 'نظام المبيعات والتسويق الآلي'
      : doc.sections[0].props.headline === 'A platform under your brand, on your own domain'
        && doc.seo.breadcrumb_label === 'Automated Sales & Marketing System');
    assert.ok(doc.sections.some(s => s.type === 'faq' && s.props.items.length >= 3));
    assert.deepStrictEqual(doc.sections.find(s => s.type === 'lead_form').props.visible_fields, ['name', 'phone', 'email', 'message'], 'short form: name, phone, email, optional details');
    assert.ok(doc.sections.some(s => s.type === 'lead_form' && s.props.form_key === (lang === 'ar' ? 'site-request' : 'site-request-en')));
  });
  test(`isales ${lang}: renders preview with journey screen and form`, () => {
    const page = { id: 0, lang, slug: 'isales-white-label', internal_name: 'iSales', indexable: false, updated_at: Date.now() };
    const ctx = { lang, siteUrl: 'https://nx.sa', preview: true, knowledge: new Map(), pricing: new Map(),
      forms: new Map([[lang === 'ar' ? 'site-request' : 'site-request-en', { key: lang === 'ar' ? 'site-request' : 'site-request-en', status: 'active', lang, settings: {},
        fields: [{ key: 'name', type: 'text', label: 'Name', required: true }] }]]),
      pageId: 0, pagePath: '/landing/isales-white-label/' };
    const html = renderPage(page, doc, ctx);
    assert.ok(html.includes('isx-hero') && html.includes('isx-journey'));
    assert.ok(html.includes(`data-lp-form="${lang === 'ar' ? 'site-request' : 'site-request-en'}"`));
    assert.strictEqual((html.match(/<h1/g) || []).length, 1);
    assert.ok(html.includes('noindex'));
  });
}
