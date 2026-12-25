'use strict';
/* Public MCP "Your Tech Assistant by NX" (owner 6.170): closed public tools,
 * browse/ask/recommend from published content only, smart request form with
 * explicit consent, no OTP (unverified in admin), tracking by ref + token.
 * Throwaway test DB; blog RSS stubbed to a local fake; no live service. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

let pool, server, base, blogServer;
const call = async (name, args = {}) => {
  const r = await fetch(`${base}/mcp/public`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const j = await r.json();
  return { status: r.status, result: j.result, error: j.error, data: j.result && j.result.structuredContent };
};
const rpc = async (method, params = {}) => {
  const r = await fetch(`${base}/mcp/public`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return { status: r.status, json: await r.json() };
};

test.before(async () => {
  await H.createDb();
  // Local fake blog RSS: ask_and_recommend must cite articles without network.
  blogServer = http.createServer((_req, res) => {
    res.setHeader('content-type', 'application/rss+xml');
    res.end(`<?xml version="1.0"?><rss version="2.0"><channel>
      <item><title>نظام حجوزات للعيادات يقلل الغياب</title><link>https://blog.nx.sa/ar/blog/clinic-booking/</link>
      <description>كيف يقلل نظام الحجوزات الذكي غياب مرضى العيادات بالتذكير والدفع المسبق</description></item>
      <item><title>اشتر الآن وادفع لاحقاً: كيف يرفع مبيعات متجرك؟</title><link>https://blog.nx.sa/ar/blog/bnpl/</link>
      <description>كيف يؤثر اشتر الآن وادفع لاحقاً على مبيعات متجرك وسلته ومرتجعاته</description></item>
    </channel></rss>`);
  });
  await new Promise(r => blogServer.listen(0, r));
  process.env.PUBLIC_MCP_BLOG_RSS_URL = `http://127.0.0.1:${blogServer.address().port}/rss.xml`;
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  const app = require('../src/app');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  // One published offer + one draft that must never appear publicly.
  const doc = JSON.stringify({ summary: 'نظام حجوزات ذكي للعيادات والصالونات', card: { summary: 'حجوزات ودفع وتذكير', cover: 'https://example.test/og.jpg' } });
  await pool.query(`INSERT INTO landing_pages(slug, lang, page_type, internal_name, service_name, status, visibility, doc, published_snapshot, published_at)
    VALUES ('clinic-booking-test','ar','offer','Clinic booking','نظام حجوزات العيادات','published','public',$1,$1,now()),
           ('secret-draft-test','ar','offer','Secret draft','مسودة سرية','draft','public',$1,NULL,NULL)`, [doc]);
});
test.after(async () => { server.close(); blogServer.close(); await pool.end(); await H.dropDb(); });

test('isolation: exactly the closed public tools, no admin tool reachable', async () => {
  const { json } = await rpc('tools/list');
  const names = json.result.tools.map(t => t.name).sort();
  assert.deepEqual(names, ['ask_and_recommend', 'compare_offers', 'get_offer', 'list_offers', 'list_sectors',
    'list_services', 'search_site', 'start_request', 'submit_request', 'track_request']);
  const admin = await call('list_leads', {});
  assert.ok(admin.error, 'admin tool must be unknown on the public server');
  const init = await rpc('initialize', { protocolVersion: '2025-06-18' });
  assert.match(init.json.result.serverInfo.title, /مساعدك التقني من NX/);
  assert.match(init.json.result.instructions, /lowest cost/);
});

test('browse: services, sectors and published offers only (draft hidden)', async () => {
  const services = await call('list_services', { lang: 'ar' });
  assert.equal(services.data.services.length, 5);
  const sectors = await call('list_sectors', { lang: 'ar' });
  assert.ok(sectors.data.sectors.length >= 10);
  const offers = await call('list_offers', { lang: 'ar' });
  assert.ok(offers.data.offers.some(o => o.id === 'clinic-booking-test'));
  assert.ok(!offers.data.offers.some(o => o.id === 'secret-draft-test'), 'draft must not appear');
  const one = await call('get_offer', { lang: 'ar', id: 'clinic-booking-test' });
  assert.equal(one.data.offer.name, 'نظام حجوزات العيادات');
});

test('ask_and_recommend cites offers and blog articles', async () => {
  const r = await call('ask_and_recommend', { lang: 'ar', question: 'عندي عيادة وأبغى نظام حجوزات يقلل الغياب' });
  assert.ok(r.data.sources.length >= 1);
  assert.ok(r.data.sources.some(s => s.source === 'offer' || s.source === 'article'));
  assert.ok(r.data.sources.every(s => s.url), 'every source carries its link');
});

test('arabic matching: proclitics and interrogatives never bury the core term', async () => {
  for (const question of ['كيف نربط بالنفاذ؟', 'كيف أربط للنفاذ؟', 'ربط نفاذ', 'ونفاذ كيف يرتبط؟']) {
    const r = await call('ask_and_recommend', { lang: 'ar', question });
    assert.ok(r.data.sources.length >= 1, question);
    assert.notEqual(r.data.sources[0].source, 'article', `blog must not lead for: ${question}`);
    assert.match(`${r.data.sources[0].name} ${r.data.sources[0].summary || ''}`, /نفاذ/, `top hit is about Nafath: ${question}`);
    assert.ok(!r.data.sources.some(s => /اشتر الآن/.test(s.name)), `«كيف» article must not rank: ${question}`);
  }
  const found = await call('search_site', { lang: 'ar', q: 'كيف نربط بالنفاذ؟' });
  assert.ok(found.data.results.length >= 1);
  assert.match(`${found.data.results[0].name} ${found.data.results[0].summary || ''}`, /نفاذ/);
});

test('request flow: consent gate, create unverified mcp request, track, duplicate session', async () => {
  const start = await call('start_request', { lang: 'ar', platform: 'muse', offer: 'نظام حجوزات العيادات' });
  assert.ok(start.data.session_token);
  assert.ok(start.data.questions.find(q => q.key === 'budget' && q.required === false), 'budget optional');
  const answers = { request_type: 'quote', sector: 'عيادات', need: 'نحتاج نظام حجوزات لعيادة أسنان مع تذكير ودفع مسبق',
    name: 'عميل اختبار', contact: '0551234567', company: 'عيادة الاختبار' };
  const refused = await call('submit_request', { lang: 'ar', session_token: start.data.session_token, answers, summary_shown: false, consent_confirmed: false });
  assert.equal(refused.data.code, 'consent_required');
  const sent = await call('submit_request', { lang: 'ar', session_token: start.data.session_token, answers,
    summary_shown: true, consent_confirmed: true, platform: 'muse' });
  assert.match(sent.data.ref, /^NX-R-/);
  assert.ok(sent.data.tracking_token);

  const sub = (await pool.query('SELECT * FROM form_submissions WHERE ref_code=$1', [sent.data.ref])).rows[0];
  assert.equal(sub.channel, 'mcp');
  assert.equal(sub.contact_verified, false);
  assert.equal(sub.utm_source, 'mcp');
  assert.ok(sub.lead_id, 'request joined a lead through intake');
  const lead = (await pool.query('SELECT * FROM hub_leads WHERE id=$1', [sub.lead_id])).rows[0];
  assert.equal(lead.source, 'mcp');
  const evt = (await pool.query(`SELECT count(*) FROM domain_events WHERE type='request.received' AND aggregate_id=$1`, [String(sub.id)])).rows[0];
  assert.equal(Number(evt.count), 1, 'same request.received event as site requests');

  const again = await call('submit_request', { lang: 'ar', session_token: start.data.session_token, answers,
    summary_shown: true, consent_confirmed: true, platform: 'muse' });
  assert.equal(again.data.duplicate, true);
  assert.equal(again.data.ref, sent.data.ref);

  const tracked = await call('track_request', { lang: 'ar', ref: sent.data.ref, tracking_token: sent.data.tracking_token });
  assert.equal(tracked.data.status, 'new');
  assert.equal(tracked.data.status_label, 'استُلم طلبك');
  const wrong = await call('track_request', { lang: 'ar', ref: sent.data.ref, tracking_token: 'nxt_wrong' });
  assert.equal(wrong.data.code, 'not_found');
});

test('admin request view labels the MCP request unverified', async () => {
  const { systemActor } = require('../src/core/actor');
  const R = require('../src/modules/requests/service');
  const list = await R.list(systemActor('test'), {});
  const item = list.items.find(i => i.channel === 'mcp');
  assert.ok(item, 'mcp request visible in the same inbox');
  assert.equal(item.contact_verified, false);
  assert.match(item.source.title, /غير موثّق/);
  assert.equal(item.source.label, 'وكيل ذكاء اصطناعي');
});

test('presentation: cards, actions, confirmation, success and status shapes', async () => {
  const offers = await call('list_offers', { lang: 'ar' });
  const pres = offers.data.presentation;
  assert.equal(pres.type, 'card_list');
  assert.match(pres.brand.name, /مساعدك التقني من NX/);
  const card = pres.cards.find(c => c.title === 'نظام حجوزات العيادات');
  assert.ok(card && card.url && card.image, 'card carries title, link and public image');
  assert.equal(card.price_label, null, 'no published price is never invented');
  assert.ok(card.actions.some(a => a.label === 'اطلب الخدمة' && a.tool === 'start_request'));
  assert.ok(card.selling_headline.includes('نظام حجوزات العيادات'), 'selling headline from published content');
  assert.ok(card.sector_badge, 'sector badge present');
  assert.ok(card.highlights.length >= 1 && card.highlights.length <= 3 && card.chips.length === card.highlights.length);
  assert.equal(card.simulation.label, 'محاكاة توضيحية');
  assert.equal(card.simulation.illustrative, true);
  assert.ok(card.simulation.rows.length >= 3 && card.simulation.rows.every(r => r.label && r.status));
  assert.match(card.reason, /ليش يناسبك؟/);
  assert.equal(card.popularity_badge, undefined, 'no most-requested badge without real request volume');
  assert.ok(pres.actions.some(a => a.label === 'اسأل عن احتياج آخر'));
  assert.ok(pres.actions.some(a => a.label === 'تابع طلبك'));

  const rec = await call('ask_and_recommend', { lang: 'ar', question: 'عندي عيادة وأبغى نظام حجوزات' });
  assert.equal(rec.data.presentation.type, 'recommendation');
  assert.ok(rec.data.presentation.cards[0].reason, 'recommendation card explains why it fits');

  const start = await call('start_request', { lang: 'ar', platform: 'muse' });
  assert.equal(start.data.presentation.type, 'request_form');
  const answers = { request_type: 'quote', sector: 'عيادات', need: 'نحتاج نظام حجوزات مع تذكير ودفع',
    name: 'عميل بطاقة', contact: '0559876543' };
  const refused = await call('submit_request', { lang: 'ar', session_token: start.data.session_token, answers,
    summary_shown: false, consent_confirmed: false });
  const conf = refused.data.details.presentation;
  assert.equal(conf.type, 'confirmation');
  assert.ok(conf.rows.some(r => r.label === 'الاحتياج'));
  assert.ok(conf.actions.some(a => a.label === 'أرسل الطلب'));

  const sent = await call('submit_request', { lang: 'ar', session_token: start.data.session_token, answers,
    summary_shown: true, consent_confirmed: true, platform: 'muse' });
  assert.equal(sent.data.presentation.type, 'success');
  assert.equal(sent.data.presentation.ref, sent.data.ref);
  assert.ok(sent.data.presentation.next_step);
  assert.equal(sent.data.presentation.steps.length, 4);
  assert.equal(sent.data.presentation.steps[0].done, true);
  const tracked = await call('track_request', { lang: 'ar', ref: sent.data.ref, tracking_token: sent.data.tracking_token });
  assert.equal(tracked.data.presentation.type, 'status');
  assert.ok(tracked.data.presentation.steps.length >= 4);
});

test('settings: saved connector settings drive the public server', async () => {
  const PM = require('../src/modules/public-requests/settings');
  await PM.saveSettings(pool, { ...PM.DEFAULTS, name_ar: 'مساعدك التقني التجريبي', show_prices: false,
    show_referral: false, response_time_ar: 'نرد خلال يوم عمل.', tools_enabled: PM.ALL_TOOLS.filter(t => t !== 'search_site') });
  const init = await rpc('initialize', { protocolVersion: '2025-06-18' });
  assert.match(init.json.result.serverInfo.title, /مساعدك التقني التجريبي/);
  assert.ok(init.json.result.serverInfo.icons.some(i => i.src.endsWith('nx-tech-assistant-connector-icon-v2-512.png') && i.sizes[0] === '512x512'), 'connector icon sizes in serverInfo');
  const list = await rpc('tools/list');
  assert.ok(!list.json.result.tools.some(t => t.name === 'search_site'), 'disabled tool hidden');
  assert.ok(list.json.result.tools.every(t => t.title && t.annotations), 'tools carry titles and annotations');
  const hidden = await call('search_site', { lang: 'ar', q: 'حجوزات' });
  assert.ok(hidden.result.isError, 'disabled tool refuses calls');
  const start = await call('start_request', { lang: 'ar' });
  assert.ok(!start.data.questions.some(q => q.key === 'referral_code'), 'referral question hidden by settings');
  const stats = await PM.stats();
  assert.ok(stats.total >= 2 && stats.last_at, 'basic stats without customer data');
  await PM.saveSettings(pool, { ...PM.DEFAULTS, enabled: false });
  const off = await call('list_offers', { lang: 'ar' });
  assert.ok(off.result.isError, 'connector off switch refuses every tool');
  await PM.saveSettings(pool, PM.DEFAULTS);
  const back = await call('list_offers', { lang: 'ar' });
  assert.ok(!back.result.isError, 'connector back on');
});
