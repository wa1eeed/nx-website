'use strict';
/* Owner 6.145: MCP must fail fast with a structured log and a diagnostics
 * endpoint instead of hanging to the client's timeout. Historic cause:
 * endpoint had no try/catch (Express 4 async rejection = hung request),
 * auth was three sequential pool queries, and no request deadline existed. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('withTimeout rejects slow work and passes fast work', async () => {
  const { withTimeout, McpTimeout } = require('../src/mcp/server');
  assert.equal(await withTimeout(Promise.resolve(7), 1000, 'x'), 7);
  await assert.rejects(withTimeout(new Promise(r => setTimeout(r, 200)), 20, 'mcp auth'),
    e => e instanceof McpTimeout && e.code === 'mcp_timeout' && e.status === 503);
});

test('endpoint bounds auth and requests, catches errors, logs without secrets', () => {
  const s = read('src/mcp/server.js');
  assert.match(s, /AUTH_TIMEOUT_MS = 8000/);
  assert.match(s, /CALL_TIMEOUT_MS = 35000/);
  assert.match(s, /query_timeout: 5000/);
  assert.match(s, /event: 'auth_error'/);
  assert.match(s, /event: 'request'/);
  assert.ok(!/logMcp\([^)]*(raw|authorization|arguments)/i.test(s), 'no token/args in logs');
  assert.match(s, /router\.get\('\/health', healthEndpoint\)/);
  assert.ok(s.indexOf("router.get('/health'") < s.indexOf("router.all('/:token'"), 'health before token route');
});

test('token auth is a single query including roles and permissions', () => {
  const s = read('src/core/actor.js');
  const body = s.slice(s.indexOf('async function tokenActor'), s.indexOf('const systemActor'));
  assert.equal((body.match(/await db\.query/g) || []).length, 1);
  assert.match(body, /array_agg\(DISTINCT ur\.role_key\)/);
  assert.match(body, /array_agg\(DISTINCT rp\.permission_key\)/);
});

test('pool safeguards: bounded size, idle-in-transaction timeout, queue watchdog', () => {
  const s = read('src/db/pool.js');
  assert.match(s, /PG_POOL_MAX/);
  assert.match(s, /idle_in_transaction_session_timeout: 60000/);
  assert.match(s, /event: 'queueing'/);
  assert.match(read('src/modules/health/service.js'), /waiting: pool\.waitingCount/);
});

test('protocol handshake: initialize negotiates, notification is silent, tools/list shape', async () => {
  const { handleOne } = require('../src/mcp/server');
  const actor = { tokenId: 1, permissions: new Set(['*']) };
  for (const v of ['2025-11-25', '2025-06-18', '2025-03-26']) {
    const r = await handleOne({ id: 1, method: 'initialize', params: { protocolVersion: v } }, actor);
    assert.equal(r.jsonrpc, '2.0'); assert.equal(r.id, 1);
    assert.equal(r.result.protocolVersion, v);
    assert.ok(r.result.capabilities.tools);
  }
  const fallback = await handleOne({ id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, actor);
  assert.equal(fallback.result.protocolVersion, '2025-11-25');
  assert.equal(await handleOne({ method: 'notifications/initialized', params: {} }, actor), null);
  const list = await handleOne({ id: 3, method: 'tools/list', params: {} }, actor);
  assert.ok(list.result.tools.length > 100);
  for (const t of list.result.tools) { assert.ok(t.name && t.inputSchema); }
  const ping = await handleOne({ id: 4, method: 'ping', params: {} }, actor);
  assert.deepEqual(ping.result, {});
  const unknown = await handleOne({ id: 5, method: 'nope/nope', params: {} }, actor);
  assert.equal(unknown.error.code, -32601);
});
