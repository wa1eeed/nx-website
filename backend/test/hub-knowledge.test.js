'use strict';
/* Owner 6.60: the marketing knowledge base lives in Settings next to the design guide. Every change is a
 * revision; whole sections can be approved at once; MCP keeps proposing (never approving) entries. */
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

test('MCP proposes entries that wait for a person; only approved ones are facts', async () => {
  for (const key of ['stat.a', 'stat.b']) {
    const r = await call('propose_knowledge_entry', { key, kind: 'statistic', title: key, data: { value: '10+', label: 'x', as_of: '2026' } });
    assert.equal(r.isError, false); assert.equal(r.data.status, 'needs_confirmation');
  }
  assert.equal((await call('get_marketing_knowledge', { status: 'approved' })).data.items.length, 0);
  // approving is not an MCP permission
  const admin = req(adminCookie);
  const m = await admin('GET', '/knowledge-meta');
  assert.deepEqual(m.json.counts, { approved: 0, needs_confirmation: 2, retired: 0 });
});

test('bulk approve a section in one call (person with knowledge.approve only)', async () => {
  const editor = req(editorCookie); const admin = req(adminCookie);
  assert.equal((await editor('POST', '/knowledge-bulk/status', { keys: ['stat.a', 'stat.b'], status: 'approved' })).status, 403);
  assert.equal((await admin('POST', '/knowledge-bulk/status', { keys: [], status: 'approved' })).status, 400);
  assert.equal((await admin('POST', '/knowledge-bulk/status', { keys: ['stat.a', 'nope'], status: 'approved' })).status, 404);
  // all or nothing: stat.a stayed pending
  assert.equal((await admin('GET', '/knowledge/stat.a')).json.status, 'needs_confirmation');
  const r = await admin('POST', '/knowledge-bulk/status', { keys: ['stat.a', 'stat.b'], status: 'approved' });
  assert.equal(r.status, 200); assert.equal(r.json.changed, 2);
  const again = await admin('POST', '/knowledge-bulk/status', { keys: ['stat.a', 'stat.b'], status: 'approved' });
  assert.equal(again.json.changed, 0);
  assert.equal((await call('get_marketing_knowledge', { status: 'approved' })).data.items.length, 2);
  const audit = (await pool.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action='knowledge.approved'`)).rows[0].n;
  assert.equal(audit, 2);
});

test('every change is a revision; an edit by MCP sends an approved entry back for confirmation; restore works', async () => {
  const admin = req(adminCookie);
  const edit = await call('propose_knowledge_entry', { key: 'stat.a', kind: 'statistic', title: 'stat.a v2', data: { value: '20+', label: 'x', as_of: '2026' } });
  assert.equal(edit.data.status, 'needs_confirmation');
  const h = await admin('GET', '/knowledge/stat.a/history');
  assert.equal(h.status, 200);
  assert.deepEqual(h.json.revisions.map(r => r.action), ['update', 'approved', 'create']);
  assert.equal(h.json.revisions[2].snapshot.data.value, '10+');
  // restore revision 2 (the approved wording): an approver restores it straight to approved
  const r = await admin('POST', '/knowledge/stat.a/revisions/2/restore', {});
  assert.equal(r.status, 200); assert.equal(r.json.status, 'approved'); assert.equal(r.json.data.value, '10+');
  const h2 = await admin('GET', '/knowledge/stat.a/history');
  assert.equal(h2.json.revisions[0].action, 'restore'); assert.equal(h2.json.revisions[0].rev, 4);
  assert.equal((await admin('POST', '/knowledge/stat.a/revisions/99/restore', {})).status, 404);
});

test('admin saves with a note; status=all lists retired entries; retire keeps history', async () => {
  const admin = req(adminCookie);
  const s = await admin('POST', '/knowledge', { key: 'faq.general.ar', kind: 'faq', lang: 'ar', title: 'أسئلة', data: { items: [{ q: 'س', a: 'ج' }] }, approve: true, note: 'أول نسخة' });
  assert.equal(s.status, 200); assert.equal(s.json.status, 'approved');
  assert.equal((await admin('POST', '/knowledge', { key: 'x.y', kind: 'faq', title: 't', data: [] })).status, 400);
  await admin('POST', '/knowledge/faq.general.ar/status', { status: 'retired' });
  assert.ok(!(await admin('GET', '/knowledge')).json.items.some(e => e.key === 'faq.general.ar'));
  assert.ok((await admin('GET', '/knowledge?status=all')).json.items.some(e => e.key === 'faq.general.ar' && e.status === 'retired'));
  const h = await admin('GET', '/knowledge/faq.general.ar/history');
  assert.deepEqual(h.json.revisions.map(r => [r.action, r.note]), [['retired', null], ['create', 'أول نسخة']]);
});

test('the old /admin knowledge URL redirects into Settings', async () => {
  const js = await (await fetch(`${base}/admin/_a/admin.js`)).text();
  assert.match(js, /'#\/knowledge': 'knowledge'/);
  assert.match(js, /\['knowledge', 'قاعدة المعرفة'/);
});
