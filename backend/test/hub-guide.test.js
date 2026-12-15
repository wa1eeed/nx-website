'use strict';
/* Owner 6.56: the landing design guide. One owner-edited, versioned set of rules that every AI
 * client must read (MCP gate) and only a signed-in person can change. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base, aiToken, adminCookie, G, users;
async function mcp(method, params = {}) {
  const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${aiToken}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return r.json();
}
async function call(name, args = {}) {
  const res = (await mcp('tools/call', { name, arguments: args })).result;
  return { isError: !!res.isError, data: res.structuredContent || JSON.parse(res.content[0].text) };
}
async function admin(method, path, body) {
  const r = await fetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: adminCookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const NEW_PAGE = { lang: 'ar', page_type: 'saas', internal_name: 'Guide gate test', slug: 'guide-gate-test' };

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  const app = require('../src/app');
  users = require('../src/core/users');
  G = require('../src/modules/guide/service');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const ai = await users.createUser({ email: 'ai@nx.test', full_name: 'AI', roles: ['ai_agent'], is_system: true });
  aiToken = (await users.createToken({ userId: ai.id, name: 'claude' })).token;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'Maple-grove-6612', roles: ['super_admin'] });
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@nx.test', password: 'Maple-grove-6612' }) });
  adminCookie = r.headers.get('set-cookie').split(';')[0];
});
test.after(async () => { server.close(); require('../src/core/events').stopWorker(); await pool.end(); await H.dropDb(); });

test('the built-in guide carries the owner rules and is editable by a person in /admin', async () => {
  const g = await admin('GET', '/landing-guide');
  assert.equal(g.status, 200);
  assert.equal(g.json.version, 0); assert.equal(g.json.builtin, true); assert.equal(g.json.editable, true);
  const text = JSON.stringify(g.json.content);
  for (const needle of ['الأصفر', 'r2.dev', '-en', 'التسويق بالعمولة', 'لا يختار Claude', 'H1', 'SEO']) assert.ok(text.includes(needle), needle);
  assert.ok(g.json.stats.must > 10 && g.json.stats.never >= 3);
});

test('MCP: create_landing_page is refused until the current guide is read; reading it unlocks creation', async () => {
  const tools = (await mcp('tools/list')).result.tools;
  assert.ok(tools.some(t => t.name === 'get_landing_design_guide'));
  assert.match(tools.find(t => t.name === 'create_landing_page').description, /get_landing_design_guide/);
  assert.match((await mcp('initialize', { protocolVersion: '2025-06-18' })).result.instructions, /MANDATORY.*get_landing_design_guide/);

  const refused = await call('create_landing_page', NEW_PAGE);
  assert.equal(refused.isError, true); assert.equal(refused.data.code, 'design_guide_not_read');
  assert.equal(refused.data.details.current_version, 0);
  assert.match(refused.data.error, /get_landing_standards/);
  assert.equal((await call('duplicate_landing_page', { page: 1, slug: 'guide-gate-copy' })).data.code, 'design_guide_not_read');

  const guide = await call('get_landing_design_guide');
  assert.equal(guide.isError, false); assert.equal(guide.data.mandatory, true); assert.equal(guide.data.version, 0);
  assert.match(guide.data.text, /\[MUST · إلزامي\]/); assert.match(guide.data.text, /\[NEVER · ممنوع\]/);
  const ok = await call('create_landing_page', NEW_PAGE);
  assert.equal(ok.isError, false, JSON.stringify(ok.data));

  // also served by get_landing_standards (index and by name) and as a resource
  const idx = await call('get_landing_standards');
  assert.equal(idx.data.design_guide.version, 0); assert.match(idx.data.how_to, /design_guide/);
  assert.equal((await call('get_landing_standards', { name: 'LANDING_DESIGN_GUIDE' })).data.name, 'LANDING_DESIGN_GUIDE');
  assert.ok((await mcp('resources/list')).result.resources.some(r => r.uri === 'nx://guide/landing-design'));
  assert.match((await mcp('resources/read', { uri: 'nx://guide/landing-design' })).result.contents[0].text, /NX landing design guide/);
  assert.match((await mcp('prompts/get', { name: 'create_landing_campaign', arguments: { brief: 'x' } })).result.messages[0].content.text, /get_landing_design_guide/);
});

test('saving makes a new version with a change summary; MCP must read the new version; AI identities cannot edit', async () => {
  const g = (await admin('GET', '/landing-guide')).json;
  const content = JSON.parse(JSON.stringify(g.content));
  content.sections[0].rules.push({ level: 'never', text: 'لا تستخدم صور بشر مولّدة بالذكاء الاصطناعي.', on: true });
  content.sections[1].rules[0].text += ' (محدّث)';
  content.sections[1].rules[1].on = false;
  content.sections[2].rules.push({ level: 'must', text: '   ', on: true }); // empty line is dropped
  const bad = await admin('PUT', '/landing-guide', { content: { sections: [] }, expected_version: 0 });
  assert.equal(bad.status, 400);
  const saved = await admin('PUT', '/landing-guide', { content, note: 'قاعدة الصور', expected_version: 0 });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  assert.equal(saved.json.version, 1); assert.equal(saved.json.updated_by, 'owner@nx.test');
  const stale = await admin('PUT', '/landing-guide', { content, expected_version: 0 });
  assert.equal(stale.status, 409); assert.equal(stale.json.code, 'version_conflict');

  const hist = (await admin('GET', '/landing-guide/versions')).json;
  assert.equal(hist.current, 1);
  const v1 = hist.items.find(v => v.version === 1);
  assert.equal(v1.changes.added.length, 1); assert.equal(v1.changes.edited.length, 2); assert.equal(v1.changes.removed.length, 0);
  assert.equal(v1.note, 'قاعدة الصور');
  const audit = await pool.query(`SELECT action FROM audit_logs WHERE entity_type='landing_guide' ORDER BY id`);
  assert.deepEqual(audit.rows.map(r => r.action), ['landing_guide.save']);

  // disabled rules are not shown to AI; the new rule is
  const md = (await admin('GET', '/landing-guide/versions/1')).json.markdown;
  assert.ok(md.includes('لا تستخدم صور بشر') && !md.includes(g.content.sections[1].rules[1].text));

  // the AI's earlier read was of version 0: creation is refused again until it reads version 1
  const refused = await call('create_landing_page', { ...NEW_PAGE, slug: 'guide-gate-two' });
  assert.equal(refused.data.code, 'design_guide_not_read'); assert.equal(refused.data.details.read_version, 0);
  await call('get_landing_design_guide');
  assert.equal((await call('create_landing_page', { ...NEW_PAGE, slug: 'guide-gate-two' })).isError, false);

  // no MCP tool edits the guide, and the service refuses any non-person identity
  assert.ok(!(await mcp('tools/list')).result.tools.some(t => /guide/.test(t.name) && t.name !== 'get_landing_design_guide'));
  const { tokenActor } = require('../src/core/actor');
  const actor = await tokenActor({ query: (t, p) => pool.query(t, p) }, aiToken);
  actor.permissions.add('settings.manage');
  await assert.rejects(G.save(actor, { content }), (e) => e.status === 403);
  await assert.rejects(G.restore(actor, 0), (e) => e.status === 403);
});

test('restore brings back an older version as a new one; enforcement can be switched off in settings', async () => {
  const r = await admin('POST', '/landing-guide/versions/0/restore', {});
  assert.equal(r.status, 200); assert.equal(r.json.version, 2); assert.equal(r.json.restored_from, 0);
  const again = await admin('POST', '/landing-guide/versions/2/restore', {});
  assert.equal(again.status, 400);

  assert.equal((await admin('PUT', '/landing-guide/settings', { enforce: true, read_valid_hours: 999 })).status, 400);
  const off = await admin('PUT', '/landing-guide/settings', { enforce: false, read_valid_hours: 12 });
  assert.equal(off.status, 200); assert.deepEqual(off.json.settings, { enforce: false, read_valid_hours: 12 });
  assert.equal((await call('create_landing_page', { ...NEW_PAGE, slug: 'guide-gate-three' })).isError, false, 'no gate while enforcement is off');
  await admin('PUT', '/landing-guide/settings', { enforce: true, read_valid_hours: 24 });
});
