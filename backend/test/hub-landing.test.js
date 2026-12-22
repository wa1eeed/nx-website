'use strict';
/* End-to-end tests for M1 (platform) + M2 (landing engine), mapped to Spec §29 scenarios. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, app, server, base, users, events, L, K, migrate;
let aiToken, managerToken, editorToken;

const page1 = (over = {}) => ({
  summary: 'نظام NX Logistic يدير شحنات شركات الطرود من الاستلام حتى التسليم في لوحة واحدة، مع تتبع لحظي وتكامل مع شركات النقل في السعودية.',
  conversion: { primary_goal: 'book_demo' },
  strategy: { objective: 'حجز عروض توضيحية من شركات الشحن', icp: 'شركات الشحن والطرود في السعودية', awareness_level: 'solution_aware',
    primary_conversion_goal: 'book_demo', pain_points: ['تتبع يدوي'], objections: ['صعوبة الانتقال'], value_proposition: 'تشغيل أوضح',
    traffic_source: 'paid_social', copy_framework: 'PAS' },
  seo: { title: 'نظام إدارة شركات الشحن والطرود | NX Logistic', description: 'نظام سحابي لإدارة شحنات شركات الطرود في السعودية: استلام وتوزيع وتتبع لحظي وتقارير تشغيل، مع ربط بشركات النقل. احجز عرضا توضيحيا.', primary_keyword: 'نظام إدارة شركات الشحن',
    secondary_keywords: ['نظام تتبع شحنات'], semantic_keywords: ['تتبع لحظي', 'توزيع الطرود'], long_tail_keywords: ['كيف أدير شحنات شركتي من لوحة واحدة'],
    search_intent: 'commercial', related_queries: ['هل يدعم الربط مع شركات النقل'], internal_links: ['/ar/sectors/logistics/', '/landing/'],
    unique_value: 'إدارة الشحنة من الاستلام حتى التسليم في لوحة واحدة.', schema_type: 'Service', breadcrumb_label: 'نظام إدارة الشحن' },
  social: { og_title: 'نظام إدارة شركات الشحن', og_description: 'استلام وتوزيع وتتبع لحظي لشحنات شركات الطرود في السعودية من لوحة واحدة.', image: 'https://media.nx.sa/landing/og-logistics.png', image_alt: 'لوحة نظام NX Logistic', x_card: 'summary_large_image' },
  card: { cover: 'https://media.nx.sa/landing/logistics.png', cover_alt: 'لوحة التحكم', summary: 'إدارة شحنات شركات الطرود من الاستلام حتى التسليم.', cta_label: 'اكتشف النظام' },
  design: { art_direction: 'premium_saas', color_scheme: 'light', accent: 'sky', navigation: 'minimal', sticky_mobile_cta: { label: 'احجز عرضا', action: 'anchor', href: 'final' } },
  sections: [
    { id: 'hero', type: 'hero', variant: 'split', purpose: 'attention', props: { headline: 'أدر شحنات شركتك من الاستلام حتى التسليم في لوحة واحدة', subheadline: 'نظام **NX Logistic** لشركات الشحن والطرود.', primary_cta: { label: 'احجز عرضا توضيحيا للمنصة', action: 'anchor', href: 'final', goal: 'book_demo' }, image: { src: 'https://media.nx.sa/landing/hero.png', alt: 'لوحة التحكم', width: 1200, height: 800 } } },
    { id: 'pains', type: 'pain_points', purpose: 'problem_recognition', props: { heading: 'أين تضيع الشحنات؟', items: [{ title: 'تتبع يدوي', text: 'جداول متفرقة' }, { title: 'تأخير التسليم', text: 'لا رؤية لحظية' }] } },
    { id: 'proof', type: 'testimonials', purpose: 'trust_building', props: { heading: 'ماذا يقول عملاؤنا', items: [{ source: 'testimonial.demo-client' }] } },
    { id: 'faq', type: 'faq', purpose: 'objection_handling', props: { heading: 'أسئلة شائعة', items: [{ q: 'هل يدعم الربط مع شركات النقل؟', a: 'نعم عبر واجهات برمجية.' }, { q: 'كم يستغرق التشغيل؟', a: 'يعتمد على حجم العمليات.' }, { q: 'من يملك البيانات؟', a: 'البيانات ملك شركتك بالكامل.' }] } },
    { id: 'final', type: 'cta_banner', variant: 'primary', purpose: 'conversion', props: { heading: 'جاهز لرؤية النظام على بياناتك؟', primary_cta: { label: 'احجز عرضا توضيحيا للمنصة', action: 'whatsapp', message: 'أرغب في عرض توضيحي لنظام NX Logistic', goal: 'book_demo' } } },
  ],
  ...over,
});
const REVIEW = { offer: 13, hook: 9, audience: 9, content: 13, design: 9, cta: 14, trust: 8, seo: 9, performance: 5 };

async function mcp(token, method, params = {}) {
  const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return { status: r.status, body: r.status === 200 ? await r.json() : null };
}
async function call(token, name, args) {
  const { body } = await mcp(token, 'tools/call', { name, arguments: args });
  const res = body.result;
  return { isError: !!res.isError, data: res.structuredContent || JSON.parse(res.content[0].text) };
}
const get = (path, opts) => fetch(base + path, { redirect: 'manual', ...opts });

test.before(async () => {
  await H.createDb();
  ({ migrate } = require('../src/db/migrate'));
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  app = require('../src/app');
  users = require('../src/core/users');
  events = require('../src/core/events');
  L = require('../src/modules/landing/service');
  K = require('../src/modules/knowledge/service');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const ai = await users.createUser({ email: 'ai@test', full_name: 'AI', roles: ['ai_agent'], is_system: true });
  aiToken = (await users.createToken({ userId: ai.id, name: 'ai' })).token;
  const mgr = await users.createUser({ email: 'mgr@test', full_name: 'Manager', password: 'secret-pass-1', roles: ['marketing_manager'] });
  managerToken = (await users.createToken({ userId: mgr.id, name: 'mgr' })).token;
  const ed = await users.createUser({ email: 'ed@test', full_name: 'Editor', roles: ['marketing_editor'] });
  editorToken = (await users.createToken({ userId: ed.id, name: 'ed', scopes: ['landing.read', 'landing.write', 'landing.publish'] })).token;
  await pool.query(`INSERT INTO settings(key, value) VALUES ('hub_contact', '{"whatsapp":"966500000000","email":"hello@nx.sa"}')`);
  await pool.query(`INSERT INTO media_assets(url, kind, alt_ar, width, height, bytes, source, created_by)
    VALUES ('https://media.nx.sa/landing/og-logistics.png', 'image', 'لوحة نظام NX Logistic', 1200, 630, 100000, 'test', 'test')`);  // owner 6.56: an MCP identity reads the landing design guide before it may create pages
  for (const t of [aiToken, managerToken]) assert.equal((await call(t, 'get_landing_design_guide', {})).isError, false);
});
test.after(async () => { server && server.close(); events.stopWorker(); await pool.end(); await H.dropDb(); });

test('migrations are idempotent and versioned', async () => {
  const again = await migrate(pool, { log: () => {} });
  assert.deepEqual(again, []);
  const v = (await pool.query('SELECT version FROM schema_migrations ORDER BY 1')).rows.map(r => r.version);
  assert.deepEqual(v.slice(0, 2), ['001_hub_core', '002_landing_engine']);
  assert.deepEqual(v, [...v].sort(), 'applied in order');
});

test('MCP: auth, initialize, tools filtered by permission, resources, prompts', async () => {
  assert.equal((await mcp('wrong-token', 'initialize')).status, 403);
  const init = await mcp(aiToken, 'initialize', { protocolVersion: '2025-06-18' });
  assert.equal(init.body.result.serverInfo.name, 'nx-business-hub');
  const names = (await mcp(aiToken, 'tools/list')).body.result.tools.map(t => t.name);
  assert.ok(names.includes('create_landing_page'));
  assert.ok(names.includes('publish_landing_page'), 'D-23: the default AI identity may publish (the quality gate still applies)');
  assert.ok(!names.includes('confirm_payment') && !names.includes('approve_commission') && !names.includes('create_payment_record_draft'), 'D-23: finance stays read-only for the AI');
  const edNames = (await mcp(editorToken, 'tools/list')).body.result.tools.map(t => t.name);
  assert.ok(!edNames.includes('publish_landing_page'), 'a token scope cannot exceed the role: an editor never sees publish');
  const mgrNames = (await mcp(managerToken, 'tools/list')).body.result.tools.map(t => t.name);
  assert.ok(mgrNames.includes('publish_landing_page'));
  const resources = (await mcp(aiToken, 'resources/list')).body.result.resources;
  assert.equal(resources.filter(r => r.uri.startsWith('nx://standards/')).length, 15);
  const wf = await mcp(aiToken, 'resources/read', { uri: 'nx://standards/LANDING_PAGE_PUBLISHING_WORKFLOW' });
  assert.match(wf.body.result.contents[0].text, /Publishing Workflow/);
  const pr = await mcp(aiToken, 'prompts/get', { name: 'create_landing_campaign', arguments: { brief: 'logistics' } });
  assert.match(pr.body.result.messages[0].content.text, /LANDING_PAGE_PUBLISHING_WORKFLOW/);
});

test('S29-01/S29-18: create a full page via MCP; gate blocks unsupported claims; a role without landing.publish cannot publish', async () => {
  const c = await call(aiToken, 'create_landing_page', { slug: 'logistics-management-system', lang: 'ar', page_type: 'saas', internal_name: 'NX Logistic', doc: page1(), idempotency_key: 'k1' });
  assert.equal(c.isError, false, JSON.stringify(c.data));
  assert.equal(c.data.status, 'draft');
  const replay = await call(aiToken, 'create_landing_page', { slug: 'logistics-management-system', lang: 'ar', page_type: 'saas', internal_name: 'NX Logistic', doc: page1(), idempotency_key: 'k1' });
  assert.equal(replay.data.idempotent_replay, true);

  let v = await call(aiToken, 'validate_landing_page', { page: 'logistics-management-system' });
  assert.equal(v.data.publishing_readiness, 'blocked');
  assert.ok(v.data.critical_issues.some(i => /Unsupported claim/.test(i)));

  // the testimonial must exist AND be approved by a person
  const prop = await call(aiToken, 'propose_knowledge_entry', { key: 'testimonial.demo-client', kind: 'testimonial', title: 'Client', data: { quote: 'وفّر علينا الكثير', author: 'مدير عمليات' } });
  assert.equal(prop.data.status, 'needs_confirmation');
  v = await call(aiToken, 'validate_landing_page', { page: 'logistics-management-system' });
  assert.ok(v.data.critical_issues.some(i => /not approved|needs_confirmation/.test(i)));
  await K.setStatus(require('../src/core/actor').systemActor('test'), 'testimonial.demo-client', 'approved');
  v = await call(aiToken, 'validate_landing_page', { page: 'logistics-management-system' });
  assert.equal(v.data.critical_issues.length, 0, JSON.stringify(v.data.critical_issues));
  assert.equal(v.data.publishing_readiness, 'needs_editorial_review');

  const r = await call(aiToken, 'submit_quality_review', { page: 'logistics-management-system', scores: REVIEW });
  assert.equal(r.data.overall_quality_score, 89);
  assert.equal(r.data.publishing_readiness, 'ready');
  const denied = await call(editorToken, 'publish_landing_page', { page: 'logistics-management-system' });
  assert.equal(denied.isError, true);
  assert.equal(denied.data.code, 'forbidden');
});

test('S29-05/06/10/11/12/17/21: publish returns URL; live SSR page, hub, sitemap, meta, JSON-LD, RTL — no redeploy', async () => {
  const p = await call(managerToken, 'publish_landing_page', { page: 'logistics-management-system', pair_override_reason: 'test fixture: single-language page' });
  assert.equal(p.isError, false, JSON.stringify(p.data));
  assert.equal(p.data.url, 'https://nx.sa/landing/logistics-management-system/');
  const res = await get('/landing/logistics-management-system/');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /<html lang="ar" dir="rtl">/);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.match(html, /<link rel="canonical" href="https:\/\/nx\.sa\/landing\/logistics-management-system\/">/);
  assert.match(html, /<meta name="robots" content="index, follow/);
  assert.match(html, /property="og:image" content="https:\/\/pub-c9deab024d154a8e802f9651f954ec00\.r2\.dev\/landing\/og-logistics\.png"/, 'old media.nx.sa link served on the blog public URL');
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
  const types = ld['@graph'].map(n => n['@type']);
  for (const t of ['Organization', 'WebPage', 'BreadcrumbList', 'FAQPage']) assert.ok(types.includes(t), t);
  assert.match(html, /وفّر علينا الكثير/, 'testimonial text comes from the knowledge base');
  assert.match(html, /href="https:\/\/wa\.me\/966500000000\?text=/, 'WhatsApp CTA uses the approved number');
  const hub = await (await get('/landing/')).text();
  assert.match(hub, /href="\/landing\/logistics-management-system\/"/);
  assert.match(hub, /"@type":"CollectionPage"/);
  const sm = await (await get('/landing/sitemap.xml')).text();
  assert.match(sm, /<loc>https:\/\/nx\.sa\/landing\/logistics-management-system\/<\/loc>/);
  assert.doesNotMatch(sm, /[?&](ref|utm_[a-z]+)=/);
});

test('R-55: tracking params do not change HTML; redirects keep UTM and ref', async () => {
  const a = await (await get('/landing/logistics-management-system/')).text();
  const b = await (await get('/landing/logistics-management-system/?utm_source=x&utm_campaign=q1&ref=NX-A1048')).text();
  assert.equal(a, b);
  const r = await get('/landing/logistics-management-system?utm_source=x&ref=NX-A1048');
  assert.equal(r.status, 301);
  assert.equal(r.headers.get('location'), '/landing/logistics-management-system/?utm_source=x&ref=NX-A1048');
});

test('S29-02/07/17: second page with a different design; unlisted not in hub; English LTR', async () => {
  const doc = page1({
    design: { art_direction: 'bold_promotional', color_scheme: 'dark', accent: 'gold', typography: 'editorial', navigation: 'none' },
    sections: [
      { id: 'hero', type: 'hero', variant: 'problem', purpose: 'attention', props: { problem: 'Insurance brokers lose renewals in spreadsheets.', headline: 'Run your insurance brokerage on one platform', subheadline: 'Quotes, policies and renewals.', primary_cta: { label: 'Book a platform demo', action: 'anchor', href: 'cta', goal: 'book_demo' } } },
      { id: 'steps', type: 'how_it_works', variant: 'timeline', purpose: 'value_demonstration', props: { heading: 'How it works', steps: [{ title: 'Connect', text: 'Import' }, { title: 'Quote', text: 'Compare' }] } },
      { id: 'faq', type: 'faq', purpose: 'objection_handling', props: { heading: 'Questions', items: [
        { q: 'Does it fit our brokerage?', a: 'It is shaped to your workflow.' }, { q: 'Who owns the data?', a: 'Your company owns it.' },
        { q: 'How do we start?', a: 'With a scoped demo and a fixed quote.' }] } },
      { id: 'cta', type: 'cta_banner', variant: 'split', purpose: 'conversion', props: { heading: 'See it with your data', primary_cta: { label: 'Book a platform demo', action: 'link', href: '/en/contact/' } } },
    ],
    seo: { ...page1().seo, title: 'Insurance broker platform for Saudi brokers | NX', description: 'A platform for Saudi insurance brokers to manage quotes, policies and renewals in one place, built for local compliance. Book a demo today.', primary_keyword: 'insurance broker platform Saudi Arabia' },
  });
  const c = await call(managerToken, 'create_landing_page', { slug: 'insurance-broker-platform', lang: 'en', page_type: 'industry', internal_name: 'IBP', visibility: 'unlisted', doc });
  assert.equal(c.isError, false, JSON.stringify(c.data));
  await call(managerToken, 'submit_quality_review', { page: 'insurance-broker-platform', scores: REVIEW });
  const p = await call(managerToken, 'publish_landing_page', { page: 'insurance-broker-platform', pair_override_reason: 'test fixture: single-language page' });
  assert.equal(p.isError, false, JSON.stringify(p.data));
  const html = await (await get('/landing/insurance-broker-platform/')).text();
  assert.match(html, /<html lang="en" dir="ltr">/);
  assert.match(html, /lp-art-bold_promotional lp-scheme-dark lp-accent-gold/);
  assert.match(html, /lp-hero-problem/);
  const hubEn = await (await get('/landing/en/')).text();
  assert.doesNotMatch(hubEn, /insurance-broker-platform/, 'unlisted pages stay out of the hub');
  const v = await call(managerToken, 'validate_landing_page', { page: 'insurance-broker-platform' });
  assert.ok(v.data.improvement_opportunities.some(w => /orphan/.test(w)));
});

test('S29-03/04: batch edit + reorder via MCP, optimistic concurrency, preview shows draft, live unchanged until republish', async () => {
  const pg = (await call(aiToken, 'get_landing_page', { page: 'logistics-management-system' })).data;
  const u = await call(aiToken, 'update_landing_page', { page: pg.id, expected_version: pg.version, operations: [
    { op: 'update_section', id: 'hero', props: { headline: 'اجعل كل شحنة مرئية من الاستلام حتى التسليم' } },
    { op: 'reorder_sections', order: ['hero', 'faq', 'pains', 'proof', 'final'] },
    { op: 'set', key: 'design', value: { accent: 'brand' } },
  ] });
  assert.equal(u.isError, false, JSON.stringify(u.data));
  assert.deepEqual(u.data.doc.sections.map(s => s.id), ['hero', 'faq', 'pains', 'proof', 'final']);
  assert.equal(u.data.has_unpublished_changes, true);
  const stale = await call(aiToken, 'update_landing_page', { page: pg.id, expected_version: pg.version, operations: [{ op: 'remove_section', id: 'faq' }] });
  assert.equal(stale.data.code, 'version_conflict');
  const live = await (await get('/landing/logistics-management-system/')).text();
  assert.doesNotMatch(live, /اجعل كل شحنة مرئية/, 'live page keeps the published snapshot');
  const pv = await call(aiToken, 'preview_landing_page', { page: pg.id });
  const prev = await get(new URL(pv.data.preview_url).pathname);
  assert.equal(prev.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(prev.headers.get('cache-control'), 'no-store');
  assert.match(await prev.text(), /اجعل كل شحنة مرئية/);
  assert.equal((await get('/landing/_preview/not-a-real-token/')).status, 404);
  // the old review does not cover the new version
  const v = await call(aiToken, 'validate_landing_page', { page: pg.id });
  assert.equal(v.data.publishing_readiness, 'needs_editorial_review');
});

test('S29-19: revisions and rollback (with republish)', async () => {
  const revs = (await call(managerToken, 'get_landing_page_revisions', { page: 'logistics-management-system' })).data.revisions;
  const published = revs.find(r => r.reason === 'publish');
  const rb = await call(managerToken, 'rollback_landing_page', { page: 'logistics-management-system', rev_no: published.rev_no });
  assert.equal(rb.isError, false, JSON.stringify(rb.data));
  assert.deepEqual(rb.data.doc.sections.map(s => s.id), ['hero', 'pains', 'proof', 'faq', 'final']);
  await call(managerToken, 'submit_quality_review', { page: 'logistics-management-system', scores: REVIEW });
  const p = await call(managerToken, 'publish_landing_page', { page: 'logistics-management-system' });
  assert.equal(p.isError, false);
  const after = (await call(managerToken, 'get_landing_page_revisions', { page: 'logistics-management-system' })).data.revisions;
  assert.ok(after.some(r => r.reason === 'rollback'));
});

test('R-06-07/R-27-03: no HTML/JS injection, unsafe links rejected, output escaped', async () => {
  const bad = await call(aiToken, 'update_landing_page', { page: 'logistics-management-system', operations: [{ op: 'update_section', id: 'hero', props: { headline: '<script>alert(1)</script> عنوان طويل' } }] });
  assert.equal(bad.data.code, 'invalid_document');
  const js = await call(aiToken, 'update_landing_page', { page: 'logistics-management-system', operations: [{ op: 'update_section', id: 'final', props: { primary_cta: { label: 'اطلب عرض سعر', action: 'link', href: 'javascript:alert(1)' } } }] });
  assert.equal(js.data.code, 'invalid_document');
  const css = await call(aiToken, 'update_landing_page', { page: 'logistics-management-system', operations: [{ op: 'set', key: 'design', value: { custom_css: 'body{}' } }] });
  assert.equal(css.data.code, 'invalid_document');
  const img = await call(aiToken, 'update_landing_page', { page: 'logistics-management-system', operations: [{ op: 'update_section', id: 'hero', props: { image: { src: 'https://evil.example/x.png', alt: 'x x x' } } }] });
  assert.equal(img.data.code, 'invalid_document');
});

test('S29-11: unpublish removes from hub and sitemap; slug rename keeps a 301', async () => {
  await call(managerToken, 'update_landing_page', { page: 'logistics-management-system', settings: { slug: 'logistics-platform' } });
  const r = await get('/landing/logistics-management-system/?utm_source=x');
  assert.equal(r.status, 301);
  assert.equal(r.headers.get('location'), '/landing/logistics-platform/?utm_source=x');
  await call(managerToken, 'unpublish_landing_page', { page: 'logistics-platform' });
  assert.equal((await get('/landing/logistics-platform/')).status, 404);
  assert.doesNotMatch(await (await get('/landing/sitemap.xml')).text(), /logistics-platform/);
  assert.doesNotMatch(await (await get('/landing/')).text(), /logistics-platform/);
});

test('R-21-05/R-10-04: urgency needs a real expiry; expiry + scheduling run in the lifecycle', async () => {
  const doc = page1({ sections: [...page1().sections.slice(0, 1), page1().sections[3], { id: 'deal', type: 'offer', purpose: 'decision', props: { heading: 'خصم الإطلاق', deadline_label: 'ساري حتى نهاية الشهر', cta: { label: 'اطلب عرض سعر لشركتك', action: 'anchor', href: 'hero' } } }, page1().sections[4]] });
  const c = await call(managerToken, 'create_landing_page', { slug: 'launch-offer', lang: 'ar', page_type: 'limited_time', internal_name: 'Launch', doc });
  let v = await call(managerToken, 'validate_landing_page', { page: c.data.id });
  assert.ok(v.data.critical_issues.some(i => /expiry/.test(i)));
  const future = new Date(Date.now() + 864e5).toISOString();
  await call(managerToken, 'update_landing_page', { page: c.data.id, settings: { expires_at: future } });
  await call(managerToken, 'submit_quality_review', { page: c.data.id, scores: REVIEW });
  const s = await call(managerToken, 'schedule_landing_page', { page: c.data.id, publish_at: new Date(Date.now() + 3600e3).toISOString(), pair_override_reason: 'test fixture: single-language page' });
  assert.equal(s.data.status, 'scheduled');
  assert.equal((await get('/landing/launch-offer/')).status, 404, 'scheduled page is not live yet');
  await pool.query(`UPDATE landing_pages SET publish_at = now() - interval '1 minute' WHERE id=$1`, [c.data.id]);
  assert.deepEqual(await L.runLifecycle(), ['launch-offer']);
  assert.equal((await get('/landing/launch-offer/')).status, 200);
  await pool.query(`UPDATE landing_pages SET expires_at = now() - interval '1 minute' WHERE id=$1`, [c.data.id]);
  await L.runLifecycle();
  const exp = await get('/landing/launch-offer/');
  assert.equal(exp.status, 200);
  assert.equal(exp.headers.get('x-robots-tag'), 'noindex');
  assert.match(await exp.text(), /انتهى هذا العرض/);
  assert.doesNotMatch(await (await get('/landing/')).text(), /launch-offer/);
});

test('hub management: categories, featured, hub copy; reserved slugs', async () => {
  const cat = await call(managerToken, 'manage_campaign_categories', { action: 'upsert', slug: 'logistics', name_ar: 'اللوجستيات', name_en: 'Logistics' });
  assert.equal(cat.isError, false);
  const h = await call(managerToken, 'update_landing_hub', { lang: 'ar', content: { title: 'حلول NX للشركات' } });
  assert.equal(h.data.content.title, 'حلول NX للشركات');
  assert.match(await (await get('/landing/')).text(), /حلول NX للشركات/);
  const r = await call(managerToken, 'create_landing_page', { slug: 'en', lang: 'ar', page_type: 'saas', internal_name: 'x' });
  assert.equal(r.isError, true);
  const noPerm = await call(editorToken, 'update_landing_hub', { lang: 'ar', content: { title: 'x' } });
  assert.equal(noPerm.isError, true);
});

test('admin REST uses the same services (S61-I2) and audit is append-only (S61-I6)', async () => {
  const login = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'mgr@test', password: 'secret-pass-1' }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const list = await (await fetch(`${base}/api/hub/landing/pages?lang=ar`, { headers: { cookie } })).json();
  assert.ok(list.items.some(p => p.slug === 'logistics-platform'), 'page created through MCP is visible in the admin API');
  assert.equal((await fetch(`${base}/api/hub/landing/pages`)).status, 401);
  const audits = (await pool.query(`SELECT channel, action, actor_label FROM audit_logs WHERE entity_type='landing_page'`)).rows;
  assert.ok(audits.some(a => a.channel === 'mcp' && a.action === 'landing_page.create'));
  assert.ok(audits.some(a => a.action === 'landing_page.publish' && /mgr/.test(a.actor_label)));
  await assert.rejects(pool.query('DELETE FROM audit_logs'), /append-only/);
  await assert.rejects(pool.query('UPDATE landing_page_revisions SET note = $1', ['x']), /append-only/);
});

test('domain events: outbox, idempotent handlers, dedupe and retries (R-53-02)', async () => {
  let calls = 0; let flaky = 0;
  events.on('test.happened', 'counter', async () => { calls++; });
  events.on('test.happened', 'flaky', async () => { flaky++; if (flaky === 1) throw new Error('boom'); });
  const { tx } = require('../src/db/pool');
  const id1 = await tx(db => events.emit(db, 'test.happened', { idempotencyKey: 'evt-1' }));
  const id2 = await tx(db => events.emit(db, 'test.happened', { idempotencyKey: 'evt-1' }));
  assert.ok(id1); assert.equal(id2, null, 'duplicate event is not emitted twice');
  await events.runOnce(pool);
  let ev = (await pool.query('SELECT * FROM domain_events WHERE id=$1', [id1])).rows[0];
  assert.equal(ev.status, 'pending'); assert.equal(calls, 1);
  await pool.query('UPDATE domain_events SET next_attempt_at=now() WHERE id=$1', [id1]);
  await events.runOnce(pool);
  ev = (await pool.query('SELECT * FROM domain_events WHERE id=$1', [id1])).rows[0];
  assert.equal(ev.status, 'done');
  assert.equal(calls, 1, 'a handler that succeeded is not re-run on retry');
  assert.equal(flaky, 2);
  const published = (await pool.query(`SELECT count(*)::int AS n FROM domain_events WHERE type='landing_page.published'`)).rows[0].n;
  assert.ok(published >= 3);
});

// ---- campaign URL rule (owner 6.22) ----
test('Campaign URLs: key from the title or keyword, -en pair for translations, key is the utm_campaign', async () => {
  const S = require('../src/modules/landing/slug');
  assert.equal(S.slugify('The Best ZATCA Fatoora Integration Page for 2026 now'), 'zatca-fatoora-integration-2026');
  assert.equal(S.slugify('نظام الفوترة'), '', 'Arabic-only text gives no key');
  assert.equal(S.campaignKey({ lang: 'en', slug: 'zatca-fatoora-integration-en' }), 'zatca-fatoora-integration');
  assert.equal(S.campaignKey({ lang: 'ar', slug: 'zatca-fatoora-integration' }), 'zatca-fatoora-integration');
  assert.equal(S.pairSlug({ lang: 'ar', slug: 'shipping-system' }, 'en'), 'shipping-system-en');
  assert.ok(S.slugWarnings({ lang: 'ar', slug: 'page' }).length, 'one-word key warned');
  assert.ok(S.slugWarnings({ lang: 'ar', slug: 'zatca-offer-2026' }).some(w => /years/.test(w)));
  assert.deepEqual(S.slugWarnings({ lang: 'ar', slug: 'zatca-fatoora-integration' }), []);
  assert.ok(S.slugWarnings({ lang: 'en', slug: 'zatca-e-invoicing' }, [{ lang: 'ar', slug: 'zatca-fatoora-integration' }]).some(w => /zatca-fatoora-integration-en/.test(w)));

  // no slug given: the key comes from the English primary keyword, then the internal name
  const a = await call(aiToken, 'create_landing_page', { lang: 'ar', page_type: 'saas', internal_name: 'Fleet tracking for shipping companies', doc: page1() });
  assert.equal(a.isError, false, JSON.stringify(a.data));
  assert.equal(a.data.slug, 'fleet-tracking-shipping-companies');
  assert.equal(a.data.campaign_key, 'fleet-tracking-shipping-companies');
  const e = await call(aiToken, 'create_landing_page', { lang: 'en', page_type: 'saas', internal_name: 'Fleet tracking EN', translation_of: a.data.id, doc: page1({ seo: { ...page1().seo, primary_keyword: 'fleet tracking' } }) });
  assert.equal(e.isError, false, JSON.stringify(e.data));
  assert.equal(e.data.slug, 'fleet-tracking-shipping-companies-en', 'translation gets the -en pair');
  assert.equal(e.data.campaign_key, 'fleet-tracking-shipping-companies', 'both languages share one campaign key');
  const none = await call(aiToken, 'create_landing_page', { lang: 'ar', page_type: 'saas', internal_name: 'صفحة', doc: page1({ seo: { ...page1().seo, primary_keyword: 'كلمة' } }) });
  assert.equal(none.isError, true, 'no Latin words anywhere: the author must write the key');
});

test('AR/EN pair: first publish blocked without the pair, scaffold draft unblocks, override recorded, republish only warns', async () => {
  const c = await call(managerToken, 'create_landing_page', { slug: 'pair-rule-check', lang: 'ar', page_type: 'saas', internal_name: 'Pair check', doc: page1() });
  assert.equal(c.isError, false, JSON.stringify(c.data));
  await call(managerToken, 'submit_quality_review', { page: c.data.id, scores: REVIEW });
  const blocked = await call(managerToken, 'publish_landing_page', { page: c.data.id });
  assert.equal(blocked.isError, true); assert.equal(blocked.data.code, 'pair_missing');
  assert.match(blocked.data.error, /pair-rule-check-en/);
  const listed = (await call(managerToken, 'search_landing_pages', { q: 'pair-rule-check' })).data.items.find(x => x.slug === 'pair-rule-check');
  assert.equal(listed.pair_missing, true); assert.equal(listed.pair_slug, 'pair-rule-check-en');
  const q = await call(managerToken, 'validate_landing_page', { page: c.data.id });
  assert.equal(q.data.pair_missing, true);
  assert.ok(q.data.improvement_opportunities.some(i => /no English pair/.test(i)));

  // scaffold: linked draft, pair slug, structure copied, title marked for translation
  const pair = await call(managerToken, 'create_landing_pair_draft', { page: c.data.id });
  assert.equal(pair.isError, false, JSON.stringify(pair.data));
  assert.equal(pair.data.slug, 'pair-rule-check-en'); assert.equal(pair.data.lang, 'en'); assert.equal(pair.data.status, 'draft');
  assert.equal(pair.data.translation_group, c.data.translation_group);
  assert.match(pair.data.doc.seo.title, /يحتاج ترجمة/);
  assert.deepEqual(pair.data.doc.sections.map(x => x.id), c.data.doc.sections.map(x => x.id));
  assert.equal((await call(managerToken, 'create_landing_pair_draft', { page: c.data.id })).data.code, 'pair_exists');
  const pub = await call(managerToken, 'publish_landing_page', { page: c.data.id });
  assert.equal(pub.isError, false, JSON.stringify(pub.data));
  assert.equal(pub.data.pair.slug, 'pair-rule-check-en'); assert.equal(pub.data.pair_missing, false);

  // intentional single-language page: override reason is required and audited
  const solo = await call(managerToken, 'create_landing_page', { slug: 'pair-override-check', lang: 'ar', page_type: 'saas', internal_name: 'Solo', doc: page1() });
  await call(managerToken, 'submit_quality_review', { page: solo.data.id, scores: REVIEW });
  assert.equal((await call(managerToken, 'publish_landing_page', { page: solo.data.id })).data.code, 'pair_missing');
  const over = await call(managerToken, 'publish_landing_page', { page: solo.data.id, pair_override_reason: 'حملة محلية بالعربية فقط' });
  assert.equal(over.isError, false, JSON.stringify(over.data));
  const aud = (await pool.query(`SELECT meta FROM audit_logs WHERE entity_type='landing_page' AND entity_id=$1 AND action='landing_page.publish'`, [String(solo.data.id)])).rows;
  assert.ok(aud.some(r => r.meta.pair_override_reason === 'حملة محلية بالعربية فقط' && r.meta.pair_missing_slug === 'pair-override-check-en'), JSON.stringify(aud));

  // already published without a pair: republish is never blocked, it warns
  const pg = (await call(managerToken, 'get_landing_page', { page: solo.data.id })).data;
  assert.equal(pg.pair_missing, true); assert.ok(pg.first_published_at);
  await call(managerToken, 'update_landing_page', { page: solo.data.id, expected_version: pg.version, operations: [{ op: 'update_section', id: 'hero', props: { headline: 'عنوان محدّث للصفحة العربية' } }] });
  await call(managerToken, 'submit_quality_review', { page: solo.data.id, scores: REVIEW });
  const re = await call(managerToken, 'publish_landing_page', { page: solo.data.id });
  assert.equal(re.isError, false, JSON.stringify(re.data));
  assert.match(re.data.pair_warning, /no English pair/);
});

test('permanent landing deletion is owner-only with slug confirmation (6.151)', async () => {
  const owner = await users.createUser({ email: 'owner@test', full_name: 'Owner', password: 'secret-pass-1', roles: ['super_admin'] });
  const ownerToken = (await users.createToken({ userId: owner.id, name: 'owner' })).token;
  const c = await call(managerToken, 'create_landing_page', { slug: 'delete-me-check', lang: 'ar', page_type: 'saas', internal_name: 'Delete me', doc: page1() });
  assert.equal(c.isError, false, JSON.stringify(c.data));
  // non-owner refused even with correct confirmation
  const denied = await call(managerToken, 'delete_landing_page', { page: c.data.id, confirm_slug: 'delete-me-check', reason: 'test' });
  assert.equal(denied.isError, true); assert.equal(denied.data.code, 'forbidden');
  // wrong slug / missing reason refused
  assert.equal((await call(ownerToken, 'delete_landing_page', { page: c.data.id, confirm_slug: 'wrong', reason: 'test' })).isError, true);
  assert.equal((await call(ownerToken, 'delete_landing_page', { page: c.data.id, confirm_slug: 'delete-me-check', reason: ' ' })).isError, true);
  // published pages must be unpublished/archived first
  await pool.query(`UPDATE landing_pages SET status='published' WHERE id=$1`, [c.data.id]);
  const live = await call(ownerToken, 'delete_landing_page', { page: c.data.id, confirm_slug: 'delete-me-check', reason: 'test' });
  assert.equal(live.isError, true); assert.equal(live.data.code, 'conflict');
  await pool.query(`UPDATE landing_pages SET status='archived' WHERE id=$1`, [c.data.id]);
  const del = await call(ownerToken, 'delete_landing_page', { page: c.data.id, confirm_slug: 'delete-me-check', reason: 'owner asked to remove it' });
  assert.equal(del.isError, false, JSON.stringify(del.data));
  assert.equal(del.data.deleted, 'delete-me-check'); assert.ok(del.data.revisions_deleted >= 1);
  assert.equal((await pool.query('SELECT count(*)::int n FROM landing_pages WHERE id=$1', [c.data.id])).rows[0].n, 0);
  assert.equal((await pool.query('SELECT count(*)::int n FROM landing_page_revisions WHERE page_id=$1', [c.data.id])).rows[0].n, 0);
  const aud = (await pool.query(`SELECT meta FROM audit_logs WHERE entity_type='landing_page' AND entity_id=$1 AND action='landing_page.delete'`, [String(c.data.id)])).rows;
  assert.equal(aud.length, 1); assert.equal(aud[0].meta.reason, 'owner asked to remove it');
});
