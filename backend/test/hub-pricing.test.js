'use strict';
/* Owner 6.71: prices and packages live in /admin → الإعدادات → الأسعار والباقات, one record per service.
 * The owner saves straight to live; Claude (MCP) and editors only propose drafts; pages show live packages. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base, aiToken, adminCookie, editorCookie;
async function call(name, args = {}) {
  const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${aiToken}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const res = (await r.json()).result;
  return { isError: !!res.isError, data: res.structuredContent || JSON.parse(res.content[0].text) };
}
const req = (cookie) => async (method, path, body) => {
  const r = await fetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};
async function login(email, password) {
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
  return r.headers.get('set-cookie').split(';')[0];
}

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  const users = require('../src/core/users');
  server = require('../src/app').listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const ai = await users.createUser({ email: 'ai@nx.test', full_name: 'AI', roles: ['ai_agent'], is_system: true });
  aiToken = (await users.createToken({ userId: ai.id, name: 'claude' })).token;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'Maple-grove-6612', roles: ['super_admin'] });
  await users.createUser({ email: 'editor@nx.test', full_name: 'Editor', password: 'Maple-grove-6613', roles: ['marketing_editor'] });
  adminCookie = await login('owner@nx.test', 'Maple-grove-6612');
  editorCookie = await login('editor@nx.test', 'Maple-grove-6613');
});
test.after(async () => { server.close(); require('../src/core/events').stopWorker(); await pool.end(); await H.dropDb(); });

test('the smart website prices the owner agreed are live from the migration', async () => {
  const r = await req(adminCookie)('GET', '/pricing');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const svc = r.json.items.find(i => i.key === 'smart-website');
  assert.ok(svc && svc.live, 'seeded and live');
  assert.deepEqual(svc.live.plans.map(p => [p.key, p.price || 'custom']), [['presence', '5,900'], ['smart', '14,900'], ['enterprise', 'custom']]);
  assert.ok(svc.live.plans[0].features.includes('حتى 10 صفحات رئيسية وفرعية'));
});

test('Claude proposes a draft; pages keep the live prices until the owner publishes', async () => {
  const plans = [{ key: 'presence', name: 'الحضور الذكي', price: '6,500', from: true, features: ['تصميم مخصص'] }];
  const p = await call('propose_pricing', { key: 'smart-website', name: 'الموقع الرسمي الذكي', plans });
  assert.equal(p.isError, false, JSON.stringify(p.data));
  assert.equal(p.data.draft.plans[0].price, '6,500');
  assert.equal(p.data.live.plans[0].price, '5,900', 'live unchanged');
  const g = await call('get_pricing', { key: 'smart-website' });
  assert.equal(g.data.draft_by.length > 0, true);
  // Claude has no way to publish
  const tools = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${aiToken}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }).then(r => r.json());
  assert.ok(!tools.result.tools.some(t => /publish_pricing/.test(t.name)));
  // an editor proposes too, and cannot publish
  const ed = await req(editorCookie)('POST', '/pricing', { key: 'booking-system', name: 'نظام الحجوزات', plans: [{ key: 'basic', name: 'أساسية', price: '3000', from: true }] });
  assert.equal(ed.status, 200, JSON.stringify(ed.json));
  assert.equal(ed.json.live, null); assert.ok(ed.json.draft);
  assert.equal((await req(editorCookie)('POST', '/pricing/booking-system/publish')).status, 403);
  // the owner publishes Claude's proposal
  const pub = await req(adminCookie)('POST', '/pricing/smart-website/publish');
  assert.equal(pub.status, 200, JSON.stringify(pub.json));
  assert.equal(pub.json.live.plans[0].price, '6,500'); assert.equal(pub.json.draft, null);
  // and rejects the editor's brand-new service, which leaves nothing behind
  const dis = await req(adminCookie)('POST', '/pricing/booking-system/discard');
  assert.equal(dis.json.removed, true);
  const h = await req(adminCookie)('GET', '/pricing/smart-website/history');
  assert.deepEqual(h.json.items.slice(0, 3).map(x => x.action), ['publish', 'propose', 'seed']);
});

test('the owner saves straight to live; bad prices are refused', async () => {
  const bad = await req(adminCookie)('POST', '/pricing', { key: 'smart-website', name: 'x', plans: [{ key: 'a', name: 'أ' }] });
  assert.equal(bad.status, 400); assert.match(bad.json.error, /give a price, or mark it custom/);
  const two = await req(adminCookie)('POST', '/pricing', { key: 'smart-website', name: 'x', plans: [{ key: 'a', name: 'أ', price: '1', highlight: true }, { key: 'b', name: 'ب', custom: true, highlight: true }] });
  assert.equal(two.status, 400); assert.match(two.json.error, /only one package can be highlighted/);
  const ok = await req(adminCookie)('POST', '/pricing', { key: 'smart-website', name: 'الموقع الرسمي الذكي', plans: [
    { key: 'presence', name: 'الحضور الذكي', price: '5,900', from: true, features: ['تصميم مخصص', ''] }, { key: 'enterprise', name: 'الشركات', custom: true, price: '99' }] });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.live.plans[1].price, undefined, 'a by-scope package keeps no number');
  assert.deepEqual(ok.json.live.plans[0].features, ['تصميم مخصص']);
});

test('a page shows the live packages of its service; the gate blocks a service with no live prices', async () => {
  const L = require('../src/modules/landing/service');
  const { REGISTRY } = require('../src/modules/landing/components/library');
  const { programmaticChecks } = require('../src/modules/landing/quality');
  const cta = { label: 'اطلب استشارة مجانية لموقعك', action: 'link', href: '/ar/contact/' };
  const doc = { sections: [{ id: 'prices', type: 'pricing', props: { heading: 'الباقات', service: 'smart-website', cta } }] };
  const ctx = await L.renderContext({ query: (...a) => pool.query(...a) }, { id: 1, lang: 'ar', slug: 'x', translation_group: '00000000-0000-0000-0000-000000000000' }, doc);
  const html = REGISTRY.get('pricing').render(doc.sections[0].props, doc.sections[0], ctx);
  assert.match(html, /يبدأ من<\/small> <span class="mono">5,900/);
  const gate = (d, c) => programmaticChecks({ slug: 'x', lang: 'ar' }, d, { knowledgeAll: new Map(), contact: {}, siteUrl: 'https://nx.sa', publishedSlugs: new Set(), otherKeywords: new Map(), forms: new Map(), ...c });
  assert.ok(!gate(doc, { pricing: ctx.pricing }).blocking.some(b => b.id === 'pricing:prices'));
  const missing = { sections: [{ id: 'prices', type: 'pricing', props: { service: 'no-such-service', cta } }] };
  assert.ok(gate(missing, { pricing: new Map() }).blocking.some(b => b.id === 'pricing:prices'));
});
