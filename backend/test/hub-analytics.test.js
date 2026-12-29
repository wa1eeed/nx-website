'use strict';
/* M7: unified analytics (§19, §54), campaigns, customers, outbound webhooks (§18, §53),
 * marketing pixels behind consent (§27), MCP analytics tools (§22). */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const crypto = require('crypto');

let pool, server, base, users, L, sys, IG, pageId, page2;
const cookies = {};
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const MOBILE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function client(ua = UA) {
  const jar = {};
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const take = (r) => { for (const c of r.headers.getSetCookie()) { const kv = c.split(';')[0]; const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; } return r; };
  const call = async (method, p, body, h = {}) => {
    const r = take(await fetch(base + p, { method, redirect: 'manual', headers: { 'user-agent': ua, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'document', ...h, cookie: cookie() }, body: body ? JSON.stringify(body) : undefined }));
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (_) {}
    return { status: r.status, json, text };
  };
  return { get: (p, h) => call('GET', p, null, h), post: (p, b, h) => call('POST', p, b || {}, h), beacon: (b) => call('POST', '/t/e', b, { 'sec-fetch-dest': 'empty' }) };
}
async function as(who, method, path, body) {
  const r = await fetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: cookies[who] }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const owner = (m, p, b) => as('owner', m, p, b);
async function login(who, email, pw) {
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  cookies[who] = r.headers.get('set-cookie').split(';')[0];
}
const doc = (title) => ({ summary: 'صفحة اختبار للتحليلات تشرح الخدمة ولمن هي والقيمة التي تقدمها بوضوح للعميل في السعودية.', conversion: { primary_goal: 'book_demo' },
  seo: { title: `${title} | NX`, description: 'صفحة اختبار للتحليلات في منصة NX، تشرح الخدمة ولمن هي والقيمة التي تقدمها، مع دعوة واضحة لحجز عرض توضيحي.', primary_keyword: 'اختبار التحليلات' },
  strategy: { objective: 'حجز عروض', icp: 'شركات', awareness_level: 'solution_aware', primary_conversion_goal: 'book_demo', traffic_source: 'paid_search', copy_framework: 'PAS', pain_points: ['x'], value_proposition: 'y' },
  card: { summary: 'نظام متكامل لإدارة شركات الشحن والطرود في السعودية.' },
  sections: [
    { id: 'hero', type: 'hero', purpose: 'attention', props: { headline: `عنوان ${title} للاختبار`, subheadline: 'وصف.', primary_cta: { label: 'اطلب عرضا توضيحيا للمنصة', action: 'form', href: 'demo', goal: 'book_demo' } } },
    { id: 'demo', type: 'lead_form', purpose: 'conversion', props: { heading: 'اطلب عرضا توضيحيا', form_key: 'demo', privacy_note: H.PRIVACY } }] });
async function publish(slug) {
  const p = await L.createPage(sys, { slug, lang: 'ar', page_type: 'saas', internal_name: slug, doc: H.compliantLanding(doc(slug)) });
  await L.submitQualityReview(sys, p.id, { scores: { offer: 13, hook: 9, audience: 9, content: 13, design: 9, cta: 14, trust: 8, seo: 9, performance: 5 } });
  await L.publishPage(sys, p.id, { pair_override_reason: 'test fixture: single-language page' });
  return Number(p.id);
}

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} }); await H.ensureShareImage(pool);
  require('../src/services/mailer').send = async () => ({ ok: true });
  const app = require('../src/app');
  users = require('../src/core/users');
  L = require('../src/modules/landing/service');
  IG = require('../src/modules/integrations/service');
  sys = require('../src/core/actor').systemActor('test');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  await users.createUser({ email: 'mkt@nx.test', full_name: 'Marketing', password: 'mkt-pass-1234', roles: ['marketing_manager'] });
  await users.createUser({ email: 'sales@nx.test', full_name: 'Sales', password: 'sales-pass-1234', roles: ['sales_agent'] });
  await pool.query(`UPDATE users SET status='active'`);
  await login('owner', 'owner@nx.test', 'owner-pass-123'); await login('mkt', 'mkt@nx.test', 'mkt-pass-1234'); await login('sales', 'sales@nx.test', 'sales-pass-1234');
  await owner('POST', '/forms', H.standardForm('demo'));
  pageId = await publish('analytics-a');
  page2 = await publish('analytics-b');
});
test.after(async () => { IG._setUrlCheck(null); server.close(); await pool.end(); await H.dropDb(); });

test('§54 funnel: real counts from visits, events, leads and confirmed payments; bots and spam excluded', async () => {
  // 3 human visitors on page A (one mobile, one from google), 1 bot, 1 on page B
  const v1 = client(); await v1.get('/landing/analytics-a/?utm_source=google&utm_medium=cpc&utm_campaign=launch');
  await v1.beacon({ type: 'page_view', page_id: pageId, path: '/landing/analytics-a/', query: 'utm_source=google&utm_medium=cpc&utm_campaign=launch' });
  await v1.beacon({ type: 'cta_click', page_id: pageId, action: 'form', goal: 'book_demo', cta: 'اطلب' });
  assert.equal((await v1.beacon({ type: 'form_start', page_id: pageId, form: 'demo' })).status, 204);
  assert.equal((await v1.beacon({ type: 'scroll_depth', page_id: pageId, depth: 75 })).status, 204);
  assert.equal((await v1.beacon({ type: 'scroll_depth', page_id: pageId, depth: 33 })).status, 400, 'only 25/50/75/100 milestones');
  const sub = await v1.post('/landing/_form/demo', { name: 'عميل', phone: '0551000103', email: 'a1@corp.example', _page: String(pageId) }, { accept: 'application/json' });
  assert.equal(sub.status, 200, sub.text);
  const v2 = client(MOBILE); await v2.get('/landing/analytics-a/');
  await v2.beacon({ type: 'page_view', page_id: pageId, path: '/landing/analytics-a/' });
  await v2.beacon({ type: 'form_start', page_id: pageId, form: 'demo' }); // abandons
  const v3 = client(); await v3.get('/landing/analytics-a/'); await v3.beacon({ type: 'page_view', page_id: pageId, path: '/landing/analytics-a/' });
  await v3.post('/landing/_form/demo', { name: 'مزعج', phone: '0551000104', email: 'spam@corp.example', _page: String(pageId) }, { accept: 'application/json' });
  await pool.query(`UPDATE hub_leads SET status='spam' WHERE email='spam@corp.example'`);
  const bot = client('Googlebot/2.1 (+http://www.google.com/bot.html)'); await bot.get('/landing/analytics-a/?utm_source=google');
  await bot.beacon({ type: 'page_view', page_id: pageId, path: '/landing/analytics-a/' });
  const v4 = client(); await v4.get('/landing/analytics-b/'); await v4.beacon({ type: 'page_view', page_id: page2, path: '/landing/analytics-b/' });

  // convert lead 1 and confirm a payment for it
  const lead = (await pool.query(`SELECT id, ref_code FROM hub_leads WHERE email='a1@corp.example'`)).rows[0];
  assert.equal((await owner('POST', `/leads/${lead.ref_code}/convert`, { title: 'صفقة' })).status, 200);
  const o = (await pool.query('SELECT id, customer_id FROM opportunities WHERE lead_id=$1', [lead.id])).rows[0];
  const today = new Date().toISOString().slice(0, 10);
  const p = await owner('POST', '/payments', { customer_id: Number(o.customer_id), opportunity_id: Number(o.id), amount: '1150.00', tax_amount: '150', method: 'bank_transfer', paid_at: today });
  assert.equal((await owner('POST', `/payments/${p.json.id}/confirm`, {})).status, 200);
  assert.equal((await owner('POST', `/payments/${p.json.id}/refund`, { amount: '115.00', reason: 'partial' })).status, 200);

  const f = (await owner('GET', `/analytics/funnel?page=${pageId}`)).json;
  assert.equal(f.traffic.visits, 3, 'bot visit excluded');
  assert.ok((await pool.query('SELECT count(*)::int AS n FROM visits WHERE is_bot')).rows[0].n >= 1, 'the bot visit exists but is not counted');
  assert.equal((await pool.query('SELECT landing_path FROM visits ORDER BY id LIMIT 1')).rows[0].landing_path, '/landing/analytics-a/', 'full landing path kept');
  assert.equal(f.traffic.unique_visitors, 3);
  assert.equal(f.traffic.cta_clicks, 1);
  assert.equal(f.traffic.form_starts, 2);
  assert.equal(f.leads.leads, 1, 'spam lead excluded');
  assert.equal(f.leads.customers, 1);
  assert.equal(f.leads.opportunities, 1);
  assert.equal(f.money[0].collected, '1035.00', 'collected = confirmed minus refunds');
  assert.equal(f.money[0].gross, '1150.00');
  assert.equal(f.rates.visitor_to_lead, 33.3);
  assert.equal(f.rates.form_abandonment, Math.round(Math.max(0, f.traffic.form_starts - f.traffic.form_submits) / f.traffic.form_starts * 1000) / 10);
  assert.ok(f.notes.length >= 3);
  const all = (await owner('GET', '/analytics/funnel')).json;
  assert.equal(all.traffic.visits, 4, 'both pages, no bot');

  const bySrc = (await owner('GET', '/analytics/breakdown?by=source')).json.items;
  assert.equal(bySrc.find(x => x.key === 'google').leads, 1);
  assert.equal(bySrc.find(x => x.key === 'direct').visits, 3);
  const byDev = (await owner('GET', '/analytics/breakdown?by=device')).json.items;
  assert.equal(byDev.find(x => x.key === 'mobile').visits, 1);
  const bp = await owner('GET', '/analytics/breakdown?by=page'); assert.equal(bp.status, 200, JSON.stringify(bp.json)); const byPage = bp.json.items;
  assert.equal(byPage.find(x => x.key === String(pageId)).collected, '1035.00');
  const byDay = (await owner('GET', '/analytics/breakdown?by=day&from=' + today + '&to=' + today)).json.items;
  assert.equal(byDay.length, 1); assert.equal(byDay[0].visits, 4);
  const eng = (await owner('GET', `/analytics/page?page=${pageId}`)).json;
  assert.equal(eng.scroll_depth.find(s => s.depth === 75).visits, 1);
  assert.equal(eng.cta_clicks[0].goal, 'book_demo');
  assert.equal(eng.utm[0].campaign, 'launch');
  assert.equal((await owner('GET', '/analytics/breakdown?by=nope')).status, 400);
  assert.equal((await owner('GET', '/analytics/funnel?from=2025-13-01')).status, 400);
  assert.equal((await as('sales', 'GET', '/analytics/funnel')).status, 200, 'sales has analytics.read');
  assert.equal((await as('sales', 'GET', '/analytics/funnel')).json.commissions, null, 'no commission figures without commissions.read');
});

test('campaigns group pages; ROI only from a recorded cost; customers view and opportunity status', async () => {
  const c = await as('mkt', 'POST', '/campaigns', { slug: 'launch-2026', name: 'إطلاق', objective: 'حجز عروض', status: 'active', page_ids: [pageId], cost_amount: '500' });
  assert.equal(c.status, 200, JSON.stringify(c.json));
  assert.equal(c.json.pages.length, 1); assert.equal(c.json.cost_amount, '500.00');
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM domain_events WHERE type='campaign.activated'`)).rows[0].n, 1);
  assert.equal((await as('mkt', 'POST', '/campaigns', { slug: 'launch-2026', name: 'x' })).status, 409);
  assert.equal((await as('mkt', 'POST', '/campaigns', { slug: 'bad', name: 'x', cost_amount: '1.234' })).status, 400, 'money precision');
  const f = (await owner('GET', `/analytics/funnel?campaign=${c.json.id}`)).json;
  assert.equal(f.traffic.visits, 3, 'campaign scope = its pages');
  assert.ok(f.roi, 'ROI shown when a real cost is recorded');
  assert.equal(f.roi.net_revenue, '900.00', 'eligible net after refund (1000 - 100)');
  assert.equal(f.roi.roi_percent, 80);
  const noCost = await as('mkt', 'POST', '/campaigns', { slug: 'organic', name: 'عضوي', page_ids: [page2] });
  assert.equal((await owner('GET', `/analytics/funnel?campaign=${noCost.json.id}`)).json.roi, null, 'no invented cost, no ROI');
  const byC = (await owner('GET', '/analytics/breakdown?by=campaign')).json.items;
  assert.equal(byC.find(x => x.label === 'إطلاق').cost, '500.00');

  const list = (await as('sales', 'GET', '/customers')).json.items;
  assert.equal(list.length, 1);
  const cu = (await as('sales', 'GET', `/customers/${list[0].id}`)).json;
  assert.equal(cu.opportunities.length, 1); assert.equal(cu.payments, null, 'sales cannot read payments');
  assert.equal((await as('sales', 'POST', `/opportunities/${cu.opportunities[0].id}/status`, { status: 'won' })).status, 200);
  assert.equal((await as('mkt', 'POST', `/opportunities/${cu.opportunities[0].id}/status`, { status: 'lost' })).status, 403);
  assert.equal((await owner('GET', `/customers/${list[0].id}`)).json.payments.length, 1);
  assert.equal((await owner('GET', '/payments/customer-lookup?q=عميل')).json.items.length, 1, 'payment dialog lookup');
});

test('§53 outbound webhooks: signed, deduplicated, retried; SSRF and secrets guarded', async () => {
  assert.equal((await owner('POST', '/integrations/webhooks', { name: 'x', url: 'http://example.com/h', events: ['lead.created'] })).status, 400, 'https only');
  assert.equal((await owner('POST', '/integrations/webhooks', { name: 'x', url: 'https://127.0.0.1/h', events: ['lead.created'] })).status, 400, 'private IP refused');
  assert.equal((await owner('POST', '/integrations/webhooks', { name: 'x', url: 'https://localhost/h', events: ['lead.created'] })).status, 400);
  assert.equal((await owner('POST', '/integrations/webhooks', { name: 'x', url: 'https://user:pw@example.com/h', events: ['lead.created'] })).status, 400);
  assert.ok(IG.privateIp('10.1.2.3') && IG.privateIp('169.254.169.254') && IG.privateIp('::1') && IG.privateIp('::ffff:192.168.1.1') && !IG.privateIp('8.8.8.8'));
  assert.equal((await as('mkt', 'GET', '/integrations/webhooks')).status, 403, 'integrations.manage only');

  // local receiver: tests swap only the URL check, signing and delivery are the production code
  const got = []; let fail = true;
  const rx = http.createServer((req, res) => { let b = ''; req.on('data', d => { b += d; }); req.on('end', () => { got.push({ h: req.headers, b });
    if (fail) { fail = false; res.writeHead(500); res.end(); } else { res.writeHead(200); res.end('ok'); } }); });
  await new Promise(r => rx.listen(0, r)); rx.unref();
  const url = `http://127.0.0.1:${rx.address().port}/hook`;
  IG._setUrlCheck(async (u) => u);
  await pool.query('ALTER TABLE webhook_endpoints DROP CONSTRAINT webhook_endpoints_url_check'); // test database only: lets the local http receiver in
  const ep = await owner('POST', '/integrations/webhooks', { name: 'CRM', url, events: ['lead.created', 'campaign.activated'] });
  assert.equal(ep.status, 200, JSON.stringify(ep.json));
  assert.match(ep.json.secret, /^whsec_/);
  assert.equal((await owner('GET', '/integrations/webhooks')).json.items[0].secret, undefined, 'secret never listed');
  await pool.query(`UPDATE domain_events SET status='done' WHERE status='pending'`); // ignore earlier events

  const v = client(); await v.get('/landing/analytics-b/');
  await v.post('/landing/_form/demo', { name: 'جديد', phone: '0551000105', email: 'hook@corp.example', _page: String(page2) }, { accept: 'application/json' });
  const { runOnce } = require('../src/core/events');
  await runOnce(pool);
  assert.equal(got.length, 1, 'first attempt'); 
  let d = (await owner('GET', `/integrations/webhooks/${ep.json.id}/deliveries`)).json.items;
  assert.equal(d[0].status, 'failed'); assert.equal(d[0].response_code, 500);
  await pool.query(`UPDATE domain_events SET next_attempt_at=now() WHERE type='lead.created' AND status='pending'`);
  await runOnce(pool);
  assert.equal(got.length, 2, 'retried after failure');
  d = (await owner('GET', `/integrations/webhooks/${ep.json.id}/deliveries`)).json.items;
  assert.equal(d[0].status, 'sent'); assert.equal(d[0].attempts, 2);
  const last = got[1];
  assert.equal(last.h['x-nx-event'], 'lead.created');
  const [t, v1] = last.h['x-nx-signature'].split(',').map(x => x.split('=')[1]);
  assert.equal(v1, crypto.createHmac('sha256', ep.json.secret).update(`${t}.${last.b}`).digest('hex'), 'HMAC signature verifies');
  const body = JSON.parse(last.b);
  assert.equal(body.type, 'lead.created'); assert.equal(last.h['x-nx-delivery'], String(body.id));
  assert.ok(!last.b.includes('hook@corp.example'), 'no contact details in the payload');
  await runOnce(pool);
  assert.equal(got.length, 2, 'not re-sent once delivered');
  const tst = await owner('POST', `/integrations/webhooks/${ep.json.id}/test`);
  assert.equal(tst.json.ok, true); assert.equal(got.at(-1).h['x-nx-event'], 'test.ping');
  const rot = await owner('PUT', `/integrations/webhooks/${ep.json.id}`, { rotate_secret: true });
  assert.ok(rot.json.secret && rot.json.secret !== ep.json.secret);
  assert.equal((await owner('DELETE', `/integrations/webhooks/${ep.json.id}`)).status, 200);
  assert.ok((await pool.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action LIKE 'webhook.%'`)).rows[0].n >= 3);
  IG._setUrlCheck(null); rx.close();
});

test('§27 pixels load only on published pages, after consent; ids validated', async () => {
  assert.equal((await owner('PUT', '/settings/pixels', { ga4: 'not-an-id' })).status, 400);
  assert.equal((await as('mkt', 'PUT', '/settings/pixels', { ga4: 'G-ABC1234' })).status, 403);
  const ok = await owner('PUT', '/settings/pixels', { ga4: 'G-ABC1234', meta: '123456789012345' });
  assert.equal(ok.status, 200); assert.equal(ok.json.tiktok, '');
  const html = (await client().get('/landing/analytics-a/')).text;
  assert.match(html, /data-lp-px="[^"]*G-ABC1234/);
  assert.ok(!/googletagmanager\.com\/gtag/.test(html), 'no pixel script in the HTML before consent');
  await owner('PUT', '/settings/pixels', {});
  assert.ok(!/data-lp-px/.test((await client().get('/landing/analytics-a/')).text), 'cleared');
});

test('§22 MCP analytics and campaign tools follow the same permissions', async () => {
  const ai = await users.createUser({ email: 'ai@nx.test', full_name: 'AI', roles: ['ai_agent'], is_system: true });
  const token = (await users.createToken({ userId: ai.id, name: 'ai' })).token;
  const rpc = async (method, params) => (await (await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json());
  const names = (await rpc('tools/list', {})).result.tools.map(t => t.name);
  for (const n of ['get_campaign_analytics', 'get_analytics_breakdown', 'get_page_engagement', 'compare_landing_pages', 'list_campaigns', 'create_campaign']) assert.ok(names.includes(n), n);
  const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
  const f = await call('get_campaign_analytics', { page: 'analytics-a' });
  assert.ok(!f.isError, JSON.stringify(f));
  assert.equal(f.structuredContent.leads.leads, 1);
  const cmp = await call('compare_landing_pages', { pages: ['analytics-a', 'analytics-b'] });
  assert.equal(cmp.structuredContent.items.length, 2);
  const bad = await call('create_campaign', { slug: 'ai-camp', name: 'AI', cost_amount: 12.5 });
  assert.ok(bad.isError, 'money must be a decimal string');
});

test('owner 6.58 analytics 360: every site page view keeps its path; UTM drill-down, trail, journey and filters', async () => {
  // the owner's case: an email from iSales opens a service page with full UTM, then the visitor browses on
  const v = client(MOBILE);
  const q = 'utm_source=isales&utm_medium=email&utm_campaign=muqawil&utm_content=first';
  assert.equal((await v.beacon({ type: 'page_view', path: '/ar/services/launch/', query: q, referrer: '', title: 'NX Launch' })).status, 204);
  await v.beacon({ type: 'page_view', path: '/ar/contact/', query: '', referrer: 'https://nx.sa/ar/services/launch/', title: 'تواصل' });
  // a plain visit (no campaign parameters) on the site is recorded too
  const p = client();
  await p.beacon({ type: 'page_view', path: '/en/', query: '', referrer: 'https://www.google.com/', title: 'Home' });
  const o = await owner('GET', '/analytics/overview');
  assert.equal(o.status, 200, JSON.stringify(o.json));
  const page = o.json.pages.find(x => x.path === '/ar/services/launch/');
  assert.ok(page, 'the visited service page is listed with its full path');
  assert.equal(page.kind, 'site'); assert.match(page.label, /NX Build/); assert.equal(page.entries, 1); // catalog name wins over the reported title
  const src = o.json.sources.find(x => x.source === 'isales');
  assert.deepEqual([src.medium, src.campaign, src.content, src.visits, src.top_entry], ['email', 'muqawil', 'first', 1, '/ar/services/launch/']);
  assert.ok(o.json.channels.find(c => c.key === 'email'), 'utm_medium=email is the email channel');
  assert.ok(o.json.channels.find(c => c.key === 'organic'), 'google referrer is organic search');
  assert.ok(o.json.kpis.page_views >= 3); assert.ok(o.json.previous, 'previous period for comparison');
  assert.ok(o.json.series.length === 30 && o.json.range.timezone === 'Asia/Riyadh');
  // filtered: only the iSales visit, with its ordered trail
  const f = await owner('GET', '/analytics/visits?source=ISALES&content=first');
  assert.equal(f.json.items.length, 1);
  const it = f.json.items[0];
  assert.deepEqual(it.pages.map(x => x.path), ['/ar/services/launch/', '/ar/contact/']);
  assert.equal(it.channel, 'email'); assert.equal(it.device, 'mobile'); assert.equal(it.utm.campaign, 'muqawil');
  const byPath = await owner('GET', '/analytics/overview?path=/ar/contact/&compare=none');
  assert.equal(byPath.json.kpis.visits, 1); assert.equal(byPath.json.previous, null);
  const j = await owner('GET', `/analytics/visitors/${it.visitor_id}`);
  assert.equal(j.status, 200); assert.equal(j.json.visits[0].events.filter(e => e.type === 'page_view').length, 2);
  assert.equal((await owner('GET', '/analytics/overview?channel=nope')).status, 400);
  assert.equal((await as('sales', 'GET', '/analytics/visitors/' + it.visitor_id)).status, 200, 'sales agents have analytics.read');
  // MCP
  const ai = (await pool.query(`SELECT id FROM users WHERE email='ai@nx.test'`)).rows[0];
  const token = (await users.createToken({ userId: ai.id, name: 'ai2' })).token;
  const rpc = async (method, params) => (await (await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json());
  const r = (await rpc('tools/call', { name: 'list_recent_visits', arguments: { campaign: 'muqawil' } })).result;
  assert.ok(!r.isError, JSON.stringify(r)); assert.equal(r.structuredContent.items[0].entry, '/ar/services/launch/');
  const s = (await rpc('tools/call', { name: 'get_site_analytics', arguments: { kind: 'site' } })).result;
  assert.ok(!s.isError, JSON.stringify(s));
});

test('owner 6.83 landing performance: visits, requests, conversion and sources per published page; source captured on the request', async () => {
  const pageC = await publish('analytics-c'); // published, no traffic yet: honest empty state
  // a request that carries UTM in the page address but no page id: page resolved from the path,
  // source stored on the request itself
  const v = client();
  const sub = await v.post('/landing/_form/demo', { name: 'مصدر', phone: '0551000106', email: 'src@corp.example',
    _path: '/landing/analytics-c/?utm_source=tiktok&utm_medium=social&utm_campaign=launch2' }, { accept: 'application/json' });
  assert.equal(sub.status, 200, sub.text);
  const row = (await pool.query(`SELECT page_id, source_path, utm_source, utm_medium, utm_campaign FROM form_submissions WHERE data->>'email'='src@corp.example'`)).rows[0];
  assert.equal(Number(row.page_id), pageC, 'page resolved server-side from the source path');
  assert.equal(row.source_path, '/landing/analytics-c/');
  assert.deepEqual([row.utm_source, row.utm_medium, row.utm_campaign], ['tiktok', 'social', 'launch2']);
  // a visitor who arrived from a referring site: the referring host is kept on the request
  const v2 = client();
  await v2.beacon({ type: 'page_view', page_id: pageC, path: '/landing/analytics-c/', referrer: 'https://www.google.com/search?q=nx' });
  await v2.post('/landing/_form/demo', { name: 'محيل', phone: '0551000107', email: 'ref@corp.example', _page: String(pageC), _path: '/landing/analytics-c/' }, { accept: 'application/json' });
  const row2 = (await pool.query(`SELECT utm_source, referrer_host FROM form_submissions WHERE data->>'email'='ref@corp.example'`)).rows[0];
  assert.equal(row2.utm_source, null);
  assert.equal(row2.referrer_host, 'www.google.com', 'referring host copied from the visit');

  const d = (await owner('GET', '/analytics/landing-performance')).json;
  const a = d.items.find(i => i.slug === 'analytics-a');
  assert.equal(a.visits, 3, 'bot page view excluded');
  assert.equal(a.submissions, 2);
  assert.equal(a.conversion_rate, 66.7);
  const g = a.sources.find(s => s.source === 'google');
  assert.deepEqual([g.medium, g.campaign, g.visits, g.submissions], ['cpc', 'launch', 1, 1]);
  assert.equal(a.sources.find(s => s.source === 'direct').visits, 2);
  const c = d.items.find(i => i.slug === 'analytics-c');
  assert.equal(c.visits, 1); assert.equal(c.submissions, 2); assert.equal(c.conversion_rate, 200);
  assert.equal(c.sources.find(s => s.source === 'tiktok').submissions, 1);
  assert.equal(c.sources.find(s => s.source === 'www.google.com').submissions, 1);
  assert.ok(d.totals.pages >= 3 && d.totals.submissions >= 4);
  // a period with no data: pages still listed, rate is null, never an invented number
  const old = (await owner('GET', '/analytics/landing-performance?from=2020-01-01&to=2020-01-31')).json;
  assert.ok(old.items.length >= 3);
  assert.ok(old.items.every(i => i.visits === 0 && i.submissions === 0 && i.conversion_rate === null && i.has_data === false && i.sources.length === 0));
  assert.equal(old.totals.conversion_rate, null);
  assert.equal((await owner('GET', '/analytics/landing-performance?from=2025-13-01')).status, 400);

  await pool.query(`UPDATE settings SET value = value || '{"max_submissions_per_10min":100}'::jsonb WHERE key='hub_leads'`);
  // measurement pass (2026-12-24): section + last CTA stored on the request, and the
  // session referrer from the browser journey fills referrer_host with no recorded visit
  const v3 = client();
  const sub3 = await v3.post('/landing/_form/demo', { name: 'قسم', phone: '0551000108', email: 'cta@corp.example',
    _page: String(pageC), _path: '/landing/analytics-c/', _section: 'consult', _cta: 'sticky',
    _ctx: { referrer: 'https://www.linkedin.com/feed/', landing: '/landing/analytics-c/' } }, { accept: 'application/json' });
  assert.equal(sub3.status, 200, sub3.text);
  const row3 = (await pool.query(`SELECT source_section, source_cta, referrer_host FROM form_submissions WHERE data->>'email'='cta@corp.example'`)).rows[0];
  assert.deepEqual([row3.source_section, row3.source_cta, row3.referrer_host], ['consult', 'sticky', 'www.linkedin.com']);
  // a hostile/free-text section or CTA value is dropped, never stored
  const v4 = client();
  await v4.post('/landing/_form/demo', { name: 'خبيث', phone: '0551000109', email: 'bad@corp.example',
    _page: String(pageC), _path: '/landing/analytics-c/', _section: '<script>x</script>', _cta: 'a b c' }, { accept: 'application/json' });
  const row4 = (await pool.query(`SELECT source_section, source_cta FROM form_submissions WHERE data->>'email'='bad@corp.example'`)).rows[0];
  assert.deepEqual([row4.source_section, row4.source_cta], [null, null]);
  // and both fields ride the request detail the owner reads
  const reqs = (await owner('GET', '/requests?limit=50')).json;
  const mine = (reqs.items || []).find(r => r.source_cta === 'sticky');
  assert.ok(mine && mine.source_section === 'consult', 'request list carries section + CTA');
});
