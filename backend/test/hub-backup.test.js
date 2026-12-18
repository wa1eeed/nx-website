'use strict';
/* Daily database backup (owner 6.85): guarded failure without a bucket,
 * mocked R2 upload with size verification, retention pruning, audited manual
 * run, scheduler gating, deduplicated failure notices, admin-only routes.
 * One test uses the real pg_dump against the throwaway database. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

let pool, server, base, adminCookie, editorCookie, backup, admin;
const q1 = async (sql, a) => (await pool.query(sql, a)).rows[0];
const objects = new Map();
const mockR2 = {
  put: async (c, key, buf) => { objects.set(`${c.bucket}/${key}`, Buffer.from(buf)); },
  head: async (c, key) => objects.get(`${c.bucket}/${key}`).length,
  del: async (c, key) => { objects.delete(`${c.bucket}/${key}`); },
};
const fakeDump = async (file) => fs.writeFileSync(file, Buffer.from('PGDMP-fake-dump-bytes'));

test.before(async () => {
  delete process.env.BACKUP_R2_BUCKET;
  delete process.env.BACKUP_R2_ACCESS_KEY_ID;
  delete process.env.BACKUP_R2_SECRET_ACCESS_KEY;
  delete process.env.BACKUP_R2_ACCOUNT_ID;
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  backup = require('../src/modules/backup/service');
  admin = require('../src/core/actor').systemActor('owner@test');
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
  editorCookie = await login('editor@test', 'editor-pass-12');
});
test.after(async () => { server.close(); require('../src/core/events').stopWorker(); await pool.end(); await H.dropDb(); });

test('missing bucket is a recorded failure with one deduplicated notice, never a fake success', async () => {
  const r = await backup.runNow(admin, { dump: fakeDump, ...mockR2 });
  assert.equal(r.status, 'failed');
  assert.match(r.error, /backup bucket is not set/);
  const row = await q1('SELECT * FROM db_backups WHERE id=$1', [r.id]);
  assert.equal(row.status, 'failed');
  assert.equal(row.trigger, 'manual');
  assert.ok(row.finished_at);
  assert.equal(objects.size, 0, 'nothing uploaded');
  const again = await backup.runNow(admin, { dump: fakeDump, ...mockR2 });
  assert.equal(again.status, 'failed');
  assert.equal((await q1("SELECT count(*)::int AS n FROM domain_events WHERE type='backup.problem'")).n, 1, 'same failure, same day, one notice');
  assert.equal((await q1("SELECT count(*)::int AS n FROM notification_rules WHERE event_type='backup.problem'")).n, 2);
  await require('../src/core/events').runOnce(pool);
  const note = await q1("SELECT * FROM notifications WHERE type='backup.problem'");
  assert.ok(note, 'in-app notice delivered');
  assert.match(note.title, /النسخ الاحتياطي/);
  assert.equal(note.link, '/admin/#/health');
  assert.ok((await q1("SELECT count(*)::int AS n FROM audit_logs WHERE action='backup.run'")).n >= 2, 'manual runs audited');
});

test('settings validate and the backup card data is admin only', async () => {
  await assert.rejects(() => backup.saveSettings(admin, { retention: 0 }), /between 1 and 90/);
  await assert.rejects(() => backup.saveSettings(admin, { bucket: 'Bad_Bucket!' }), /invalid bucket/);
  const editor = { type: 'user', id: '9', label: 'editor@test', channel: 'admin', roles: [], permissions: new Set(['content.manage']) };
  await assert.rejects(() => backup.status(editor), /Missing permission/);
  await assert.rejects(() => backup.runNow(editor, { dump: fakeDump, ...mockR2 }), /Missing permission/);
  assert.equal((await fetch(`${base}/api/hub/backup`)).status, 401);
  assert.equal((await fetch(`${base}/api/hub/backup`, { headers: { cookie: editorCookie } })).status, 403);
  const r = await fetch(`${base}/api/hub/backup`, { headers: { cookie: adminCookie } });
  assert.equal(r.status, 200);
  const s = await r.json();
  assert.equal(s.settings.retention, 14);
  assert.equal(s.settings.enabled, true);
  assert.equal(s.configured.ready, false);
  assert.ok(s.last && s.last.status === 'failed');
});

test('mocked upload succeeds, verifies size, records sha256 and prunes to retention', async () => {
  process.env.BACKUP_R2_ACCOUNT_ID = 'a'.repeat(32);
  process.env.BACKUP_R2_ACCESS_KEY_ID = 'test-access-key';
  process.env.BACKUP_R2_SECRET_ACCESS_KEY = 'test-secret-key';
  await backup.saveSettings(admin, { bucket: 'nx-backups', prefix: 'db-backups', retention: 2, enabled: true });
  const st = await backup.status(admin);
  assert.equal(st.configured.bucket, 'nx-backups');
  assert.equal(st.configured.same_as_media_bucket, false);
  const runs = [];
  for (let i = 0; i < 3; i++) runs.push(await backup.runNow(admin, { dump: fakeDump, ...mockR2 }));
  assert.ok(runs.every(r => r.status === 'success'));
  assert.match(runs[0].object_key, /^db-backups\/nx-hub-\d{8}-\d{6}-[0-9a-f]{12}\.dump$/);
  assert.ok(!JSON.stringify(runs).includes('r2.dev'), 'no public URL for a backup');
  const row = await q1('SELECT * FROM db_backups WHERE id=$1', [runs[2].id]);
  assert.equal(Number(row.bytes), Buffer.from('PGDMP-fake-dump-bytes').length);
  assert.match(row.sha256, /^[0-9a-f]{64}$/);
  assert.equal((await q1('SELECT status FROM db_backups WHERE id=$1', [runs[0].id])).status, 'pruned');
  assert.equal(objects.size, 2, 'retention keeps the last 2 objects');
  const after = await backup.status(admin);
  assert.equal(after.last_success.id, runs[2].id);
  assert.equal(after.last.status, 'success');
});

test('real pg_dump dumps the throwaway database when only R2 is mocked', async (t) => {
  if (!backup.pgDumpAvailable().ok) return t.skip('pg_dump not installed in this environment');
  let captured = null;
  const r = await backup.runNow(admin, {
    put: async (c, key, buf) => { captured = Buffer.from(buf); objects.set(`${c.bucket}/${key}`, captured); },
    head: mockR2.head, del: mockR2.del,
  });
  assert.equal(r.status, 'success', r.error || '');
  assert.equal(captured.subarray(0, 5).toString(), 'PGDMP', 'custom-format dump');
  assert.ok(r.bytes > 1000);
});

test('scheduler gates on Riyadh time, enable switch and one attempt per day', async () => {
  const beforeRun = new Date('2026-12-18T23:00:00Z'); // 02:00 Riyadh next day
  assert.deepEqual(await backup.tick(beforeRun), { ran: false, reason: 'before run time' });
  await pool.query(`INSERT INTO db_backups(status, trigger, started_at) VALUES ('success', 'scheduled', now())`);
  const afterRun = new Date(Date.now() + 60e3);
  const riyadhHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', hour12: false }).format(afterRun));
  if (riyadhHour >= 4) assert.equal((await backup.tick(afterRun)).reason, 'already attempted today');
  await backup.saveSettings(admin, { enabled: false });
  assert.deepEqual(await backup.tick(afterRun), { ran: false, reason: 'disabled' });
  await backup.saveSettings(admin, { enabled: true });
});

test('health snapshot carries the backup check and the panel card is wired', async () => {
  const snap = await require('../src/modules/health/service').snapshot();
  const check = snap.checks.find(c => c.key === 'backup');
  assert.ok(check, 'backup check present');
  assert.equal(check.label, 'النسخ الاحتياطي');
  const src = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.js'), 'utf8');
  assert.ok(src.includes('النسخ الاحتياطي'));
  assert.ok(src.includes("api('GET', '/backup')"));
  assert.ok(src.includes("api('POST', '/backup/run')"));
  assert.ok(src.includes('نسخ الآن'));
  const dockerfile = fs.readFileSync(path.join(__dirname, '../Dockerfile'), 'utf8');
  assert.ok(dockerfile.includes('postgresql16-client'), 'pg_dump client in the Hub image');
});
