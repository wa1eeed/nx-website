'use strict';
/* Owner 6.144: a hung email send inside the outbox transaction, with the
 * worker ticking every 3s and no overlap guard, could exhaust the pg pool
 * and hang every query including MCP auth. Guard the fixes. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('mailer send has a fetch timeout', () => {
  const s = read('src/services/mailer.js');
  assert.ok((s.match(/AbortSignal\.timeout\(15000\)/g) || []).length >= 2, 'send + receiving fetch both timed');
});
test('pg pool fails fast instead of queueing forever', () => {
  const s = read('src/db/pool.js');
  assert.match(s, /connectionTimeoutMillis: 5000/);
  assert.match(s, /statement_timeout: 30000/);
});
test('events worker and server tick are single-flight; listen precedes bootstrap', () => {
  assert.match(read('src/core/events.js'), /if \(running\) return;/);
  const srv = read('src/server.js');
  assert.match(srv, /if \(ticking\) return;/);
  assert.ok(srv.indexOf('app.listen') < srv.indexOf('ensureHubAdminFromEnv()'), 'listen before env bootstrap');
});
