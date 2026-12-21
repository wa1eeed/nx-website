'use strict';
/* Test harness: a throwaway PostgreSQL database per run (real DB, no mocks). */
const { Client } = require('pg');
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL || 'postgres://nx:nx@localhost/postgres';
const NAME = `nx_hub_test_${process.pid}_${Date.now()}`;
const base = new URL(ADMIN_URL);
base.pathname = `/${NAME}`;
process.env.DATABASE_URL = base.toString();
process.env.NODE_ENV = 'test';
process.env.SITE_URL = 'https://nx.sa';
// A test run must never reach a live external service, whatever the shell or a
// local backend/.env carries: clear inherited opt-ins and credentials before
// any app code (and its dotenv load) runs. Tests that exercise an outside
// call stub it or redirect it to a local fake and set what they need
// themselves (CONTENT_TEST_ORIGIN, TAP_API_BASE, R2_ENDPOINT).
// RESEND_API_KEY is blanked rather than deleted so dotenv
// cannot refill it from backend/.env; the mailer then simply skips sending
// unless a test stubs mailer.send.
delete process.env.CONTENT_TEST_ORIGIN;
delete process.env.TAP_API_BASE;
delete process.env.R2_ENDPOINT;
process.env.RESEND_API_KEY = '';

async function createDb() {
  const c = new Client({ connectionString: ADMIN_URL }); await c.connect();
  await c.query(`CREATE DATABASE ${NAME}`); await c.end();
}
async function dropDb() {
  const c = new Client({ connectionString: ADMIN_URL }); await c.connect();
  await c.query(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`); await c.end();
}
// A form that meets the NX request form standard of the landing design guide (owner 6.61).
function standardForm(key, extra = {}) {
  return { key, name: 'Demo', lang: 'ar', fields: [
    { key: 'name', type: 'text', label: 'الاسم', required: true, width: 'half' },
    { key: 'phone', type: 'phone', label: 'رقم الجوال', required: true, width: 'half' },
    { key: 'email', type: 'email', label: 'البريد الإلكتروني', required: true },
    { key: 'business', type: 'select', label: 'نوع النشاط', options: [{ value: 'retail', label: 'تجزئة' }, { value: 'other', label: 'آخر' }] }],
  settings: { submit_label: 'اطلب العرض', success_message: 'وصلنا طلبك. سيتواصل معك مختص خلال يوم عمل.', interest: 'عرض توضيحي' }, ...extra };
}
const PRIVACY = 'بياناتك للتواصل بشأن طلبك فقط. [سياسة الخصوصية](/ar/legal/privacy/)';

// Owner 6.148: publish gate enforces SEO/AEO/GEO + 1200x630 share image.
// Test fixtures that publish a page complete those fields through here.
const SHARE_IMAGE = 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/landing/test-og-1200x630.jpg';
async function ensureShareImage(pool) {
  await pool.query(`INSERT INTO media_assets(url, kind, alt_ar, alt_en, width, height, bytes, source, created_by)
    VALUES ($1, 'image', 'صورة مشاركة اختبار', 'Test share image', 1200, 630, 100000, 'test', 'test')
    ON CONFLICT (url) DO NOTHING`, [SHARE_IMAGE]);
}
function compliantLanding(doc) {
  const d = { ...doc };
  d.summary = d.summary || 'صفحة اختبار تشرح الخدمة ولمن هي والقيمة التي تقدمها بوضوح للعميل في السعودية، مع دعوة واضحة للبدء.';
  d.seo = { secondary_keywords: ['خدمة اختبار'], semantic_keywords: ['قيمة واضحة'], long_tail_keywords: ['كيف أبدأ مع الخدمة'],
    search_intent: 'commercial', related_queries: ['هل تناسبني الخدمة'], internal_links: ['/landing/'],
    unique_value: 'قيمة اختبار واضحة.', schema_type: 'Service', breadcrumb_label: 'خدمة اختبار', ...(d.seo || {}) };
  d.social = { og_title: (d.seo && d.seo.title) || 'خدمة اختبار من NX', og_description: (d.seo && d.seo.description) || d.summary,
    image: SHARE_IMAGE, image_alt: 'صورة مشاركة اختبار', x_card: 'summary_large_image', ...(d.social || {}) };
  if (!d.social.image) d.social.image = SHARE_IMAGE;
  d.card = { cover: SHARE_IMAGE, cover_alt: 'صورة مشاركة اختبار', summary: 'خدمة اختبار بقيمة واضحة للعميل.', ...(d.card || {}) };
  d.sections = [...(d.sections || [])];
  if (!d.sections.some(x => x.type === 'faq')) d.sections.push({ id: 'faq', type: 'faq', purpose: 'objection_handling',
    props: { heading: 'أسئلة شائعة', items: [
      { q: 'هل تناسبني الخدمة؟', a: 'نحدد ذلك في الاستشارة.' }, { q: 'كيف أبدأ؟', a: 'اطلب الاستشارة أولا.' },
      { q: 'من يملك البيانات؟', a: 'بياناتك ملكك بالكامل.' }] } });
  return d;
}

module.exports = { createDb, dropDb, NAME, standardForm, PRIVACY, SHARE_IMAGE, ensureShareImage, compliantLanding };
