'use strict';
/* Health monitoring (owner 6.84): public /api/health, the «حالة المنصة» data,
 * boot self-check logs and deduplicated failure notices. Real database. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

let pool, server, base, adminCookie, health;
const q1 = async (sql, a) => (await pool.query(sql, a)).rows[0];

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  health = require('../src/modules/health/service');
  server = require('../src/app').listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const users = require('../src/core/users');
  await users.createUser({ email: 'owner@test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  await users.createUser({ email: 'editor@test', full_name: 'Editor', password: 'editor-pass-12', roles: ['marketing_editor'] });
  const login = async (email, password) => {
    const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
    assert.equal(r.status, 200, `login ${email}`);
    return r.headers.get('set-cookie').split(';')[0];
  };
  adminCookie = await login('owner@test', 'owner-pass-123');
  test.editorCookie = await login('editor@test', 'editor-pass-12');
});
test.after(async () => { server.close(); require('../src/core/events').stopWorker(); await pool.end(); await H.dropDb(); });

test('GET /api/health is public, pings the database and exposes nothing else', async () => {
  const r = await fetch(`${base}/api/health`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const j = await r.json();
  assert.deepEqual(Object.keys(j).sort(), ['db', 'ok', 'service', 'time', 'uptime_seconds', 'version']);
  assert.equal(j.ok, true);
  assert.equal(j.db, 'ok');
  assert.equal(j.service, 'nx-business-hub');
  assert.equal(j.version, require('../package.json').version);
  assert.ok(Number.isInteger(j.uptime_seconds) && j.uptime_seconds >= 0);
  assert.ok(!('env' in j));
});

test('pingDb fails fast when the database refuses or hangs', async () => {
  const refusing = { connect: async () => { throw new Error('connection refused'); } };
  assert.equal((await health.pingDb(100, refusing)).ok, false);
  const hanging = { connect: () => new Promise(() => {}) };
  const started = Date.now();
  const r = await health.pingDb(50, hanging);
  assert.equal(r.ok, false);
  assert.ok(Date.now() - started < 1000, 'ping gave up at its timeout');
  const badQuery = { connect: async () => ({ query: async () => { throw new Error('boom'); }, release() {} }) };
  assert.equal((await health.pingDb(100, badQuery)).ok, false);
});

test('health page data needs content.manage and covers every dependency', async () => {
  assert.equal((await fetch(`${base}/api/hub/health`)).status, 401);
  assert.equal((await fetch(`${base}/api/hub/health`, { headers: { cookie: test.editorCookie } })).status, 403);
  const r = await fetch(`${base}/api/hub/health`, { headers: { cookie: adminCookie } });
  assert.equal(r.status, 200);
  const s = await r.json();
  assert.equal(s.db.state, 'ok');
  assert.equal(s.migrations.pending.length, 0);
  assert.equal(s.migrations.applied, s.migrations.total);
  assert.deepEqual(s.streams.map(x => x.key), ['blog', 'blog_social', 'social']);
  assert.ok(s.streams.every(x => 'last_run' in x && 'enabled' in x));
  assert.ok(Array.isArray(s.errors));
  for (const key of ['db', 'migrations', 'storage', 'buffer', 'blog', 'sync'])
    assert.ok(s.checks.some(c => c.key === key), `check ${key} present`);
  assert.ok(!JSON.stringify(s).includes('api_key'), 'no secret fields in the snapshot');
});

test('failure notices are deduplicated and reach the in-app inbox', async () => {
  const { putSetting } = require('../src/core/settings');
  await putSetting({ query: pool.query.bind(pool) }, 'content_connections', {
    claude: {}, worker: {}, blog: {},
    buffer: { api_key: 'sealed-secret-value', channels: [{ id: '1', service: 'twitter', name: 'NX', enabled: true, disconnected: true }] },
  });
  const first = await health.checkAndNotify();
  assert.deepEqual(first.notified, ['buffer']);
  const second = await health.checkAndNotify();
  assert.deepEqual(second.notified, [], 'same failure on the same day is not sent twice');
  assert.equal((await q1("SELECT count(*)::int AS n FROM domain_events WHERE type='health.problem'")).n, 1);
  assert.equal((await q1("SELECT count(*)::int AS n FROM notification_rules WHERE event_type='health.problem'")).n, 2);
  await require('../src/core/events').runOnce(pool);
  const note = await q1("SELECT * FROM notifications WHERE type='health.problem'");
  assert.ok(note, 'in-app notice delivered');
  assert.match(note.title, /تنبيه حالة المنصة/);
  assert.equal(note.link, '/admin/#/health');
  assert.ok(!note.body.includes('sealed-secret-value'));
});

test('boot self-check logs the dependencies and no secret values', async () => {
  const lines = [];
  const s = await health.bootCheck((m) => lines.push(m));
  assert.ok(s);
  const text = lines.join('\n');
  assert.match(text, /\[health\] database ok/);
  assert.match(text, /migrations \d+\/\d+ applied/);
  assert.match(text, /\[health\] R2 storage (not )?configured/);
  assert.match(text, /\[health\] Buffer configured, 1 enabled channel\(s\), 1 disconnected/);
  assert.match(text, /\[health\] blog connection not configured/);
  assert.ok(!text.includes('sealed-secret-value'));
});

test('the panel has the حالة المنصة page wired in nav and routes', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.js'), 'utf8');
  assert.ok(src.includes("'#/health', 'حالة المنصة'"));
  assert.ok(src.includes('viewHealth'));
  assert.ok(src.includes("api('GET', '/health')"));
});
