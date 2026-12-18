'use strict';
/* Owner 6.80: per-assistant blog connector keys. Claude's blog key (sealed in
 * content_connections) is untouched; assistant keys are hashed in blog_keys
 * and verified by the blog app through the Hub. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base, adminCookie;
const BLOG_TOKEN = 'test-blog-env-token-0123456789';
async function admin(method, path, body) {
  const r = await fetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: adminCookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
async function verify(caller, token) {
  const r = await fetch(base + '/api/hub/content/blog-key/verify', { method: 'POST',
    headers: { 'content-type': 'application/json', ...(caller ? { authorization: `Bearer ${caller}` } : {}) },
    body: JSON.stringify({ token }) });
  return { status: r.status, json: await r.json().catch(() => null) };
}

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  const app = require('../src/app');
  const users = require('../src/core/users');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'Maple-grove-6612', roles: ['super_admin'] });
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@nx.test', password: 'Maple-grove-6612' }) });
  adminCookie = r.headers.get('set-cookie').split(';')[0];
  // Claude's existing blog key, as the owner saved it in the panel.
  const saved = await admin('PUT', '/content/connections', { blog: { token: BLOG_TOKEN } });
  assert.equal(saved.status, 200);
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('blog keys: create shows the key once, list never does, verify accepts and stamps last use', async () => {
  const created = await admin('POST', '/content/blog-keys', { name: 'فارس', client_type: 'muse' });
  assert.equal(created.status, 200);
  assert.match(created.json.token, /^nxb_[A-Za-z0-9_-]+$/);
  assert.equal(created.json.connector_url, `https://blog.nx.sa/mcp/${created.json.token}`);
  assert.equal(created.json.active, true);

  const list = await admin('GET', '/content/blog-keys');
  assert.equal(list.status, 200);
  assert.deepEqual(list.json.client_types, ['muse', 'claude', 'chatgpt', 'custom']);
  const item = list.json.items.find((x) => x.id === created.json.id);
  assert.ok(item && item.name === 'فارس' && item.client_type === 'muse' && item.active);
  assert.ok(!JSON.stringify(list.json).includes(created.json.token), 'list must not leak the key');

  const ok = await verify(BLOG_TOKEN, created.json.token);
  assert.equal(ok.status, 200);
  assert.deepEqual({ ok: ok.json.ok, name: ok.json.name, client_type: ok.json.client_type },
    { ok: true, name: 'فارس', client_type: 'muse' });
  const after = await admin('GET', '/content/blog-keys');
  assert.ok(after.json.items.find((x) => x.id === created.json.id).last_used_at, 'last use stamped');

  // The blog must prove itself with its own env token; anyone else is refused.
  assert.equal((await verify('wrong-caller', created.json.token)).status, 403);
  assert.equal((await verify(null, created.json.token)).status, 403);
  // Unknown or malformed keys simply do not verify.
  assert.deepEqual((await verify(BLOG_TOKEN, 'nxb_doesnotexist000000')).json, { ok: false });
  assert.deepEqual((await verify(BLOG_TOKEN, BLOG_TOKEN)).json, { ok: false });
});

test('blog keys: revoke stops only that key; Claude blog key setting is untouched', async () => {
  const a = await admin('POST', '/content/blog-keys', { name: 'ChatGPT العمل', client_type: 'chatgpt', expires_days: 30 });
  const b = await admin('POST', '/content/blog-keys', { name: 'مساعد آخر', client_type: 'custom' });
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.ok(a.json.expires_at);

  const revoked = await admin('POST', `/content/blog-keys/${a.json.id}/revoke`);
  assert.equal(revoked.status, 200);
  assert.equal(revoked.json.active, false);
  assert.deepEqual((await verify(BLOG_TOKEN, a.json.token)).json, { ok: false });
  assert.equal((await verify(BLOG_TOKEN, b.json.token)).json.ok, true, 'the other key still works');
  assert.equal((await admin('POST', `/content/blog-keys/${a.json.id}/revoke`)).status, 404);

  const conn = await admin('GET', '/content/connections');
  assert.equal(conn.json.blog.token.set, true, "Claude's blog key stays connected");

  const audit = await pool.query(`SELECT action FROM audit_logs WHERE entity_type='blog_key' ORDER BY id`);
  assert.ok(audit.rows.some((r) => r.action === 'blog_key.create'));
  assert.ok(audit.rows.some((r) => r.action === 'blog_key.revoke'));
});

test('blog keys: legacy fares type maps to muse', async () => {
  const r = await admin('POST', '/content/blog-keys', { name: 'قديم', client_type: 'fares' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.client_type, 'muse');
});

test('blog keys: validation rejects bad type and bad expiry', async () => {
  assert.equal((await admin('POST', '/content/blog-keys', { client_type: 'robot' })).status, 400);
  assert.equal((await admin('POST', '/content/blog-keys', { client_type: 'muse', expires_days: 0 })).status, 400);
  assert.equal((await admin('POST', '/content/blog-keys', { client_type: 'muse', expires_days: 99999 })).status, 400);
});

test('blog keys: unified row actions test and edit name/expiry', async () => {
  const created = await admin('POST', '/content/blog-keys', { name: 'قابل للتعديل', client_type: 'muse' });
  assert.equal(created.status, 200);
  const id = created.json.id;

  const t1 = await admin('POST', `/content/blog-keys/${id}/test`);
  assert.equal(t1.status, 200);
  assert.equal(t1.json.ok, true); assert.equal(t1.json.status, 'active');
  assert.ok(!JSON.stringify(t1.json).includes(created.json.token), 'test must not leak the key');
  assert.equal((await admin('POST', '/content/blog-keys/999999/test')).status, 404);

  const edited = await admin('POST', `/content/blog-keys/${id}`, { name: 'اسم جديد', expires_days: 30 });
  assert.equal(edited.status, 200, JSON.stringify(edited.json));
  assert.equal(edited.json.name, 'اسم جديد');
  assert.ok(edited.json.expires_at && new Date(edited.json.expires_at) > new Date());
  // Key still verifies after the edit; clearing expiry keeps it active.
  assert.equal((await verify(BLOG_TOKEN, created.json.token)).json.ok, true);
  const cleared = await admin('POST', `/content/blog-keys/${id}`, { expires_days: null });
  assert.equal(cleared.json.expires_at, null);
  assert.equal(cleared.json.name, 'اسم جديد', 'name kept when omitted');
  assert.equal((await admin('POST', `/content/blog-keys/${id}`, { name: '  ' })).status, 400);
  assert.equal((await admin('POST', `/content/blog-keys/${id}`, { expires_days: 0 })).status, 400);

  await admin('POST', `/content/blog-keys/${id}/revoke`);
  const t2 = await admin('POST', `/content/blog-keys/${id}/test`);
  assert.equal(t2.json.ok, false); assert.equal(t2.json.status, 'revoked');

  const audit = await pool.query(`SELECT action FROM audit_logs WHERE entity_type='blog_key' AND action='blog_key.update'`);
  assert.ok(audit.rows.length >= 2, 'edits audited');
});

test('blog keys: value reveal and replace like Claude row; legacy key stores sealed on paste', async () => {
  const created = await admin('POST', '/content/blog-keys', { name: 'قابل للإظهار', client_type: 'muse' });
  assert.equal(created.status, 200);
  const id = created.json.id;
  assert.equal(created.json.value.set, true, 'new keys store a sealed value');
  assert.equal(created.json.value.last4, created.json.token.slice(-4));

  // Reveal needs the owner's password; wrong password is refused and audited.
  assert.equal((await admin('POST', `/content/blog-keys/${id}/reveal`, { password: 'wrong' })).status, 400);
  const revealed = await admin('POST', `/content/blog-keys/${id}/reveal`, { password: 'Maple-grove-6612' });
  assert.equal(revealed.status, 200, JSON.stringify(revealed.json));
  assert.equal(revealed.json.value, created.json.token);

  // Replace the value (connector URL form): new verifies, old does not.
  const replacement = 'nxb_replacementValueForTest123456';
  const replaced = await admin('POST', `/content/blog-keys/${id}`, { token: `https://blog.nx.sa/mcp/${replacement}` });
  assert.equal(replaced.status, 200, JSON.stringify(replaced.json));
  assert.equal(replaced.json.value.last4, replacement.slice(-4));
  assert.deepEqual((await verify(BLOG_TOKEN, created.json.token)).json, { ok: false }, 'old value rejected');
  assert.equal((await verify(BLOG_TOKEN, replacement)).json.ok, true, 'new value accepted');
  assert.equal((await admin('POST', `/content/blog-keys/${id}/reveal`, { password: 'Maple-grove-6612' })).json.value, replacement);
  assert.equal((await admin('POST', `/content/blog-keys/${id}`, { token: 'not-a-key' })).status, 400);

  // Legacy key (issued before sealed storage): no value to reveal until the
  // current value is pasted once, which stores it without changing the key.
  const legacy = await admin('POST', '/content/blog-keys', { name: 'قديم بلا قيمة', client_type: 'custom' });
  await pool.query('UPDATE blog_keys SET sealed_value=NULL WHERE id=$1', [legacy.json.id]);
  const listed = (await admin('GET', '/content/blog-keys')).json.items.find((x) => x.id === legacy.json.id);
  assert.equal(listed.value.set, false);
  assert.equal((await admin('POST', `/content/blog-keys/${legacy.json.id}/reveal`, { password: 'Maple-grove-6612' })).status, 404);
  const stored = await admin('POST', `/content/blog-keys/${legacy.json.id}`, { token: legacy.json.token });
  assert.equal(stored.status, 200, JSON.stringify(stored.json));
  assert.equal(stored.json.value.set, true);
  assert.equal((await verify(BLOG_TOKEN, legacy.json.token)).json.ok, true, 'same key still works');
  assert.equal((await admin('POST', `/content/blog-keys/${legacy.json.id}/reveal`, { password: 'Maple-grove-6612' })).json.value, legacy.json.token);

  const audit = await pool.query(`SELECT action FROM audit_logs WHERE entity_type='blog_key' AND action LIKE 'blog_key.reveal%'`);
  assert.ok(audit.rows.some((r) => r.action === 'blog_key.reveal'));
  assert.ok(audit.rows.some((r) => r.action === 'blog_key.reveal_denied'));
});
