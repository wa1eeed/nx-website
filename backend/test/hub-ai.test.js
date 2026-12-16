'use strict';
/* Claude API from /admin: sealed key, draft-only toolset, a job runs the MCP tools as the
 * requesting user (minus publishing) and records steps, page and summary. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base, users, AI, owner;
const cookies = {};
async function as(method, path, body) {
  const r = await fetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: cookies.owner }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const M = (id, created_at, o = {}) => ({ id, display_name: id.toUpperCase(), created_at, lifecycle: 'active', capabilities: { effort: { supported: true } }, ...o });
const list = [M('claude-opus-5-5', '2026-09-01'), M('claude-new-9', '2027-01-01'), M('claude-old-1', '2024-01-01', { lifecycle: 'retired' }), M('claude-basic-3', '2025-01-01', { capabilities: { effort: { supported: false } } })];
let LIST = async function* () { yield* list; };
test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  users = require('../src/core/users'); AI = require('../src/modules/ai/service');
  AI.setClient(() => ({ models: { list: () => LIST() } }));
  server = require('../src/app').listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  owner = await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  await pool.query(`UPDATE users SET status='active'`);
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@nx.test', password: 'owner-pass-123' }) });
  cookies.owner = r.headers.get('set-cookie').split(';')[0];
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('Claude settings: key validated and sealed, enabling needs a key', async () => {
  assert.equal((await as('PUT', '/settings/claude', { enabled: true })).status, 400);
  assert.equal((await as('PUT', '/settings/claude', { api_key: 'not-a-key' })).status, 400);
  const key = 'sk-ant-api03-' + 'k'.repeat(40);
  const r = await as('PUT', '/settings/claude', { api_key: key, enabled: true, model: 'claude-opus-5-5', effort: 'high' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.api_key, { set: true, last4: 'kkkk' });
  assert.ok(!JSON.stringify((await pool.query(`SELECT value FROM settings WHERE key='ai_claude'`)).rows[0].value).includes(key));
  assert.equal((await as('PUT', '/settings/claude', { model: 'gpt-4' })).status, 400);
});

test('a job writes a draft through the MCP tools, never with publish tools', async () => {
  const { userActor } = require('../src/core/actor');
  const actor = await userActor(pool, owner);
  const scoped = AI.scopedActor(actor);
  assert.ok(!scoped.permissions.has('landing.publish'), 'no publishing from the Claude API');
  let seenTools; let turn = 0;
  const fake = { beta: { messages: { stream: (req) => ({ finalMessage: async () => {
    seenTools = req.tools.map(t => t.name); turn++;
    if (turn === 1) return { stop_reason: 'tool_use', usage: { input_tokens: 100, output_tokens: 20 }, content: [{ type: 'tool_use', id: 'tu_1', name: 'create_landing_page',
      input: { slug: 'claude-draft-test', lang: 'ar', page_type: 'service', internal_name: 'مسودة من Claude' } }, { type: 'tool_use', id: 'tu_2', name: 'publish_landing_page', input: { page: 'claude-draft-test' } }] };
    return { stop_reason: 'end_turn', usage: { input_tokens: 50, output_tokens: 10 }, content: [{ type: 'text', text: 'أنشأت المسودة claude-draft-test.' }] };
  } }) } } };
  const job = (await pool.query(`INSERT INTO ai_jobs(kind, input, model, created_by) VALUES ('landing_draft', $1, 'claude-opus-5-5', 'owner') RETURNING id`, [{ brief: 'نظام شحن للشركات', lang: 'ar' }])).rows[0];
  await AI.runJob(job.id, actor, { client: fake });
  const j = (await pool.query('SELECT * FROM ai_jobs WHERE id=$1', [job.id])).rows[0];
  assert.equal(j.status, 'done', j.error);
  assert.ok(seenTools.includes('create_landing_page') && !seenTools.includes('publish_landing_page'));
  const p = (await pool.query(`SELECT id, status FROM landing_pages WHERE slug='claude-draft-test'`)).rows[0];
  assert.equal(p.status, 'draft'); assert.equal(Number(j.page_id), Number(p.id));
  assert.equal(j.summary, 'أنشأت المسودة claude-draft-test.');
  assert.equal(j.usage.input_tokens, 150);
  assert.deepEqual(j.steps.map(s => [s.tool, s.ok]), [['create_landing_page', true], ['publish_landing_page', false]].filter(x => x[0] !== 'publish_landing_page'));
});

test('the model list comes from Anthropic: a new model shows by itself, unusable ones do not, an outage keeps the last list', async () => {
  let c = (await as('GET', '/settings/claude?refresh=1')).json; assert.equal(c.models_live, true); assert.deepEqual(c.models.map(m => m.id), ['claude-new-9', 'claude-opus-5-5']);
  assert.equal((await as('PUT', '/settings/claude', { model: 'claude-old-1' })).status, 400); assert.equal((await as('PUT', '/settings/claude', { model: 'claude-new-9' })).json.model, 'claude-new-9');
  LIST = async function* () { throw new Error('down'); }; c = (await as('GET', '/settings/claude?refresh=1')).json; assert.equal(c.models_live, false); assert.match(c.models_error, /down/); assert.ok(c.models.some(m => m.id === 'claude-new-9'));
  assert.equal(c.usage_month[0].input_tokens, 150); assert.equal(c.usage_month[0].jobs, 1);
});
