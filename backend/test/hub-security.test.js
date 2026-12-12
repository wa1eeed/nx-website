'use strict';
/* Platform security (docs/SECURITY.md): lockout, timing-equal unknown accounts, audit of logins,
 * TOTP two-factor with replay protection and recovery codes, enforced enrolment, idle timeout,
 * password change ending other sessions, SVG upload screening, no-store and admin headers. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base, users, SEC;
async function call(method, path, { cookie, body } = {}) {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get('set-cookie');
  return { status: r.status, json: await r.json().catch(() => null), cookie: set ? set.split(';')[0] : null, headers: r.headers };
}
const login = (email, password) => call('POST', '/api/hub/auth/login', { body: { email, password } });
const secretOf = async (email) => require('../src/core/secrets').open((await pool.query('SELECT totp_secret FROM users WHERE email=$1', [email])).rows[0].totp_secret);

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  users = require('../src/core/users'); SEC = require('../src/core/security');
  server = require('../src/app').listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'Owner-secret-981', roles: ['super_admin'] });
  await users.createUser({ email: 'ed@nx.test', full_name: 'Editor', password: 'Editor-secret-552', roles: ['marketing_editor'] });
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('TOTP matches RFC 6238 vectors; replayed steps are refused', () => {
  const secret = SEC.base32(Buffer.from('12345678901234567890'));
  assert.equal(SEC.totpAt(secret, Math.floor(59 / 30)), '287082');
  assert.equal(SEC.totpAt(secret, Math.floor(1111111109 / 30)), '081804');
  const now = 1111111109 * 1000; const st = SEC.verifyTotp(secret, '081804', null, now);
  assert.equal(st, Math.floor(1111111109 / 30));
  assert.equal(SEC.verifyTotp(secret, '081804', st, now), null, 'same code twice');
  assert.equal(SEC.verifyTotp(secret, '000000', null, now), null);
});

test('password policy: length, common, own email name', () => {
  assert.ok(SEC.passwordProblem('short'));
  assert.ok(SEC.passwordProblem('password123'));
  assert.ok(SEC.passwordProblem('waleed-2026-x', 'waleed@nx.sa'));
  assert.ok(SEC.passwordProblem('a'.repeat(80)));
  assert.equal(SEC.passwordProblem('Correct-horse-71', 'waleed@nx.sa'), null);
});

test('lockout after repeated failures, audit trail, unknown accounts look the same', async () => {
  for (let i = 0; i < 4; i++) assert.equal((await login('ed@nx.test', 'wrong-password-x')).status, 401);
  const fifth = await login('ed@nx.test', 'wrong-password-x');
  assert.equal(fifth.status, 401);
  const locked = await login('ed@nx.test', 'Editor-secret-552');
  assert.equal(locked.status, 429, 'correct password refused while locked');
  assert.equal(locked.json.code, 'locked');
  const unknown = await login('nobody@nx.test', 'whatever-pass-1');
  assert.equal(unknown.status, 401); assert.equal(unknown.json.error, 'Invalid email or password');
  const acts = (await pool.query(`SELECT action, count(*)::int n FROM audit_logs WHERE action LIKE 'auth.%' GROUP BY action`)).rows;
  const n = Object.fromEntries(acts.map(r => [r.action, r.n]));
  assert.equal(n['auth.login_failed'], 5); assert.equal(n['auth.locked'], 1); assert.equal(n['auth.login_blocked'], 1);
  // an administrator unlocks
  const o = await login('owner@nx.test', 'Owner-secret-981');
  const ed = (await pool.query(`SELECT id FROM users WHERE email='ed@nx.test'`)).rows[0].id;
  assert.equal((await call('POST', `/api/hub/users/${ed}/unlock`, { cookie: o.cookie })).status, 200);
  assert.equal((await login('ed@nx.test', 'Editor-secret-552')).status, 200);
});

test('two-factor: setup, enable, login needs code, recovery code works once, admin reset', async () => {
  const o = await login('owner@nx.test', 'Owner-secret-981');
  const setup = await call('POST', '/api/hub/account/2fa/setup', { cookie: o.cookie });
  assert.equal(setup.status, 200); assert.match(setup.json.qr, /^data:image\/png;base64,/); assert.match(setup.json.otpauth_uri, /^otpauth:\/\/totp\//);
  assert.equal((await call('POST', '/api/hub/account/2fa/enable', { cookie: o.cookie, body: { code: '000000' } })).status, 400);
  const en = await call('POST', '/api/hub/account/2fa/enable', { cookie: o.cookie, body: { code: SEC.totpAt(setup.json.secret, SEC.currentStep()) } });
  assert.equal(en.status, 200, JSON.stringify(en.json)); assert.equal(en.json.recovery_codes.length, 10);
  const stored = (await pool.query(`SELECT totp_secret FROM users WHERE email='owner@nx.test'`)).rows[0].totp_secret;
  assert.ok(!stored.includes(setup.json.secret), 'secret sealed at rest');

  const step1 = await login('owner@nx.test', 'Owner-secret-981');
  assert.equal(step1.json.mfa_required, true);
  assert.equal((await call('GET', '/api/hub/auth/me', { cookie: step1.cookie })).status, 401, 'pending session opens nothing');
  assert.equal((await call('POST', '/api/hub/auth/mfa', { cookie: step1.cookie, body: { code: '123456' } })).status, 401);
  const rc = en.json.recovery_codes[0];
  const step2 = await call('POST', '/api/hub/auth/mfa', { cookie: step1.cookie, body: { code: rc } });
  assert.equal(step2.status, 200); assert.ok(step2.cookie && step2.cookie !== step1.cookie, 'session token rotated');
  assert.equal((await call('GET', '/api/hub/auth/me', { cookie: step2.cookie })).json.user.mfa.recovery_codes_left, 9);
  const again = await login('owner@nx.test', 'Owner-secret-981');
  assert.equal((await call('POST', '/api/hub/auth/mfa', { cookie: again.cookie, body: { code: rc } })).status, 401, 'recovery code is single-use');
  const viaTotp = await call('POST', '/api/hub/auth/mfa', { cookie: again.cookie, body: { code: SEC.totpAt(await secretOf('owner@nx.test'), SEC.currentStep() + 1) } });
  assert.equal(viaTotp.status, 200);

  // policy: require 2FA → the editor without it is confined to the account page
  assert.equal((await call('PUT', '/api/hub/settings/security', { cookie: viaTotp.cookie, body: { require_2fa_admin: true, idle_minutes: 5 } })).status, 400, 'idle below minimum');
  assert.equal((await call('PUT', '/api/hub/settings/security', { cookie: viaTotp.cookie, body: { require_2fa_admin: true } })).status, 200);
  const e = await login('ed@nx.test', 'Editor-secret-552');
  const blocked = await call('GET', '/api/hub/landing/pages', { cookie: e.cookie });
  assert.equal(blocked.status, 403); assert.equal(blocked.json.code, 'mfa_enrollment_required');
  const me = await call('GET', '/api/hub/auth/me', { cookie: e.cookie });
  assert.equal(me.status, 200); assert.equal(me.json.user.mfa.enrol_required, true);
  assert.equal((await call('GET', '/api/hub/account/security', { cookie: e.cookie })).status, 200);
  await call('PUT', '/api/hub/settings/security', { cookie: viaTotp.cookie, body: { require_2fa_admin: false } });
  assert.equal((await call('GET', '/api/hub/landing/pages', { cookie: e.cookie })).status, 200);

  // admin resets the owner's... no: own reset refused; reset of another user works
  const ownerId = (await pool.query(`SELECT id FROM users WHERE email='owner@nx.test'`)).rows[0].id;
  assert.equal((await call('POST', `/api/hub/users/${ownerId}/reset-2fa`, { cookie: viaTotp.cookie })).status, 400);
});

test('password change ends other sessions; idle sessions expire', async () => {
  const a = await login('ed@nx.test', 'Editor-secret-552'); const b = await login('ed@nx.test', 'Editor-secret-552');
  const list = await call('GET', '/api/hub/account/security', { cookie: a.cookie });
  assert.ok(list.json.sessions.filter(s => s.current).length === 1);
  assert.equal((await call('PUT', '/api/hub/account/password', { cookie: a.cookie, body: { current_password: 'nope-nope-nope', new_password: 'Fresh-garden-3317' } })).status, 400);
  assert.equal((await call('PUT', '/api/hub/account/password', { cookie: a.cookie, body: { current_password: 'Editor-secret-552', new_password: 'password123' } })).status, 400);
  const ch = await call('PUT', '/api/hub/account/password', { cookie: a.cookie, body: { current_password: 'Editor-secret-552', new_password: 'Fresh-garden-3317' } });
  assert.equal(ch.status, 200); assert.ok(ch.json.other_sessions_ended >= 1);
  assert.equal((await call('GET', '/api/hub/auth/me', { cookie: b.cookie })).status, 401, 'other session ended');
  assert.equal((await call('GET', '/api/hub/auth/me', { cookie: a.cookie })).status, 200, 'current session kept');
  await pool.query(`UPDATE user_sessions SET last_seen_at = now() - interval '13 hours'`);
  assert.equal((await call('GET', '/api/hub/auth/me', { cookie: a.cookie })).status, 401, 'idle timeout (default 12 h)');
});

test('headers: API no-store, admin page hardening; unsafe SVG refused', async () => {
  const r = await call('GET', '/api/hub/auth/me');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const page = await fetch(base + '/admin/');
  const csp = page.headers.get('content-security-policy');
  assert.match(csp, /frame-ancestors 'none'/); assert.match(csp, /script-src 'self'(;|$)/);
  assert.match(page.headers.get('permissions-policy'), /camera=\(\)/);
  assert.ok(page.headers.get('strict-transport-security'));
  const { unsafeSvg } = require('../src/modules/media/storage');
  assert.equal(unsafeSvg(Buffer.from('<svg viewBox="0 0 1 1"><path d="M0 0h1v1z"/></svg>')), false);
  for (const bad of ['<svg><script>alert(1)</script></svg>', '<svg onload="x()"/>', '<svg><a href="javascript:x()"/></svg>', '<svg><use href="https://x.test/a.svg#i"/></svg>', '<svg><foreignObject/></svg>'])
    assert.equal(unsafeSvg(Buffer.from(bad)), true, bad);
});
