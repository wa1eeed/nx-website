'use strict';
/* Hub users, sessions and API tokens (D-09, D-10). */
const crypto = require('crypto');
const { query, tx } = require('../db/pool');
const { hashPassword, verifyPassword } = require('../lib/auth');
const { HttpError } = require('../lib/http');
const { sha256, requirePerm } = require('./actor');
const { audit } = require('./audit');
const SEC = require('./security');
const { seal, open } = require('./secrets');

const SESSION_DAYS = 14;

async function createUser({ email, full_name, password, roles = [], status = 'active', is_system = false }, actor) {
  if (actor) requirePerm(actor, 'users.manage');
  return tx(async (db) => {
    const pw = password ? await hashPassword(password) : null;
    const { rows } = await db.query(`INSERT INTO users(email, full_name, password_hash, status, is_system, email_verified_at)
      VALUES ($1,$2,$3,$4,$5, now()) ON CONFLICT ((lower(email))) DO UPDATE SET full_name=EXCLUDED.full_name,
      password_hash=COALESCE(EXCLUDED.password_hash, users.password_hash), updated_at=now() RETURNING *`,
      [String(email).toLowerCase(), full_name, pw, status, is_system]);
    for (const r of roles) await db.query('INSERT INTO user_roles(user_id, role_key) VALUES ($1,$2) ON CONFLICT DO NOTHING', [rows[0].id, r]);
    if (actor) await audit(db, actor, 'user.upsert', { entityType: 'user', entityId: rows[0].id, after: { email, roles } });
    return rows[0];
  });
}

async function createToken({ userId, name, scopes = [], expiresAt = null, rawToken, clientType = 'custom' }, actor) {
  if (actor) requirePerm(actor, 'users.manage');
  const token = rawToken || `nxh_${crypto.randomBytes(24).toString('base64url')}`;
  return tx(async (db) => {
    const { rows } = await db.query(`INSERT INTO api_tokens(user_id, name, token_hash, scopes, expires_at, client_type) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (token_hash) DO UPDATE SET scopes=EXCLUDED.scopes, client_type=EXCLUDED.client_type RETURNING id`, [userId, name, sha256(token), scopes, expiresAt, clientType]);
    if (actor) await audit(db, actor, 'api_token.create', { entityType: 'api_token', entityId: rows[0].id, after: { name, scopes, client_type: clientType, expires_at: expiresAt } });
    return { id: rows[0].id, token };
  });
}

// MCP_TOKEN in the environment → a system "AI agent" identity with the ai_agent role,
// so the connector works on first deploy exactly like the blog's (D-10).
// MCP_TOKEN_SCOPES narrows it further; add landing.publish there only if publishing via AI is wanted.
const MCP_AGENT_EMAIL = 'mcp-agent@system.nx.sa';
const mcpAgent = () => createUser({ email: MCP_AGENT_EMAIL, full_name: 'MCP agent', roles: ['ai_agent'], is_system: true });
async function ensureMcpTokenFromEnv() {
  const raw = String(process.env.MCP_TOKEN || '').trim().replace(/^['"]|['"]$/g, '');
  if (!raw) return null;
  const u = await mcpAgent();
  const extra = String(process.env.MCP_EXTRA_ROLES || '').split(',').map(s => s.trim()).filter(Boolean);
  for (const r of extra) await query('INSERT INTO user_roles(user_id, role_key) VALUES ($1,$2) ON CONFLICT DO NOTHING', [u.id, r]);
  // The env key is Claude's connection (owner, 2026-12-18). Once its row
  // exists, boot never rewrites its name, scopes, expiry or revocation:
  // edits and إلغاء from «اتصالات MCP» are permanent, and a restart does
  // not resurrect a revoked Claude key. MCP_TOKEN_SCOPES only seeds the
  // first creation.
  const { rows } = await query('SELECT id, client_type FROM api_tokens WHERE token_hash=$1', [sha256(raw)]);
  if (rows[0]) {
    if (rows[0].client_type === 'env')
      await query(`UPDATE api_tokens SET client_type='claude' WHERE id=$1`, [rows[0].id]);
    return u.id;
  }
  const scopes = String(process.env.MCP_TOKEN_SCOPES || '').split(',').map(s => s.trim()).filter(Boolean);
  await createToken({ userId: u.id, name: 'Claude', scopes, rawToken: raw, clientType: 'claude' });
  return u.id;
}

// ADMIN_EMAIL + ADMIN_PASSWORD → a Hub super_admin for /admin on first deploy (no terminal).
// Creates the account once. It does not overwrite a password changed in the panel, unless
// ADMIN_PASSWORD_RESET=true (break-glass recovery: also clears the lock and two-factor).
async function ensureHubAdminFromEnv() {
  const email = String(process.env.ADMIN_EMAIL || '').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || !password) return null;
  if (password.length < 10) { console.warn('[hub-admin] ADMIN_PASSWORD shorter than 10 characters, skipping'); return null; }
  const existing = (await query('SELECT id, password_hash FROM users WHERE lower(email)=lower($1)', [email])).rows[0];
  const reset = /^(1|true|yes)$/i.test(String(process.env.ADMIN_PASSWORD_RESET || ''));
  if (existing && existing.password_hash && !reset) {
    await query('INSERT INTO user_roles(user_id, role_key) VALUES ($1, $2) ON CONFLICT DO NOTHING', [existing.id, 'super_admin']);
    return existing.id;
  }
  const u = await createUser({ email, full_name: process.env.ADMIN_NAME || 'NX Admin', password, roles: ['super_admin'] });
  await query(`UPDATE users SET status='active', failed_logins=0, locked_until=NULL, password_changed_at=now()
    ${reset ? ', totp_secret=NULL, totp_pending_secret=NULL, totp_enabled_at=NULL, totp_last_step=NULL' : ''} WHERE id=$1`, [u.id]);
  if (reset) {
    await query('DELETE FROM user_sessions WHERE user_id=$1', [u.id]);
    await query('DELETE FROM user_recovery_codes WHERE user_id=$1', [u.id]);
    await audit({ query }, { type: 'system', id: null, label: 'env ADMIN_PASSWORD_RESET', channel: 'system' }, 'auth.break_glass_reset', { entityType: 'user', entityId: u.id });
    console.warn('[hub-admin] ADMIN_PASSWORD_RESET applied. Remove it from the environment now.');
  }
  return u.id;
}

// Sessions are scoped: an admin session never opens the affiliate portal and vice versa (Spec §35, §52).
const AFFILIATE_LOGIN_STATUSES = ['pending_approval', 'active', 'suspended'];
const PORTAL_ROLES = ['affiliate', 'customer'];
const userAct = (u, channel) => ({ type: 'user', id: String(u.id), label: u.email, channel });
const pubAct = (channel) => ({ type: 'public', id: null, label: 'public', channel });
const MFA_PENDING_MINUTES = 10;

async function newSession(db, u, scope, ip, ua, { mfaPending = false } = {}) {
  const token = crypto.randomBytes(32).toString('base64url');
  const ttl = mfaPending ? `${MFA_PENDING_MINUTES} minutes` : `${SESSION_DAYS} days`;
  await db.query(`INSERT INTO user_sessions(token_hash, user_id, scope, expires_at, ip_hash, ua, mfa_pending) VALUES ($1,$2,$3, now() + interval '${ttl}', $4, $5, $6)`,
    [sha256(token), u.id, scope, ip ? sha256(ip).slice(0, 32) : null, ua ? String(ua).slice(0, 200) : null, mfaPending]);
  return token;
}

/**
 * Password step. Unknown emails cost the same bcrypt time as wrong passwords; failures count
 * per account and lock it for a growing period (security policy). Admin users with two-factor
 * get a short "pending" session that only /auth/mfa accepts.
 */
async function login(email, password, ip, scope = 'admin', ua = null) {
  const channel = scope === 'admin' ? 'admin' : 'affiliate';
  const p = await SEC.policy();
  const u = (await query('SELECT * FROM users WHERE lower(email)=lower($1)', [email])).rows[0];
  if (u && u.locked_until && new Date(u.locked_until) > new Date()) {
    await SEC.dummyHash().then(h => verifyPassword(password, h));
    await audit({ query }, userAct(u, channel), 'auth.login_blocked', { entityType: 'user', entityId: u.id, meta: { scope } });
    throw new HttpError(429, 'Too many failed attempts. Try again later.', 'locked');
  }
  const okPw = await verifyPassword(password, (u && u.password_hash) || await SEC.dummyHash());
  if (!u || !okPw || u.is_system) {
    if (u && !u.is_system) {
      const n = (await query('UPDATE users SET failed_logins=failed_logins+1 WHERE id=$1 RETURNING failed_logins', [u.id])).rows[0].failed_logins;
      const mins = SEC.lockMinutesFor(n, p);
      if (mins) await query(`UPDATE users SET locked_until=now() + make_interval(mins => $2) WHERE id=$1`, [u.id, mins]);
      await audit({ query }, userAct(u, channel), mins ? 'auth.locked' : 'auth.login_failed', { entityType: 'user', entityId: u.id, meta: { scope, failures: n, lock_minutes: mins || undefined } });
    } else {
      await audit({ query }, pubAct(channel), 'auth.login_failed', { meta: { scope, unknown_account: true } });
    }
    throw new HttpError(401, 'Invalid email or password', 'unauthorized');
  }
  const roles = (await query('SELECT role_key FROM user_roles WHERE user_id=$1', [u.id])).rows.map(r => r.role_key);
  if (scope === 'admin') {
    if (!roles.some(r => !PORTAL_ROLES.includes(r))) throw new HttpError(401, 'Invalid email or password', 'unauthorized');
    if (u.status !== 'active') throw new HttpError(403, 'Account is not active', 'inactive');
  } else {
    if (!roles.includes('affiliate')) throw new HttpError(401, 'Invalid email or password', 'unauthorized');
    if (!u.email_verified_at) throw new HttpError(403, 'Please verify your email first', 'email_unverified');
    if (!AFFILIATE_LOGIN_STATUSES.includes(u.status)) throw new HttpError(403, 'Account is not active', 'inactive');
  }
  await query('UPDATE users SET failed_logins=0, locked_until=NULL WHERE id=$1', [u.id]);
  const mfa = scope === 'admin' && !!u.totp_enabled_at;
  const token = await newSession({ query }, u, scope, ip, ua, { mfaPending: mfa });
  if (!mfa) await audit({ query }, userAct(u, channel), 'auth.login', { entityType: 'user', entityId: u.id, meta: { scope } });
  return { token, user: u, mfa_required: mfa };
}

/** Second step: a TOTP code or a recovery code. Replaces the pending session with a full one. */
async function completeMfa(pendingToken, code, ip, ua) {
  return tx(async (db) => {
    const s = (await db.query(`SELECT s.token_hash, s.mfa_attempts, u.* FROM user_sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token_hash=$1 AND s.scope='admin' AND s.mfa_pending AND s.expires_at > now() AND u.status='active' FOR UPDATE OF s, u`, [sha256(pendingToken || '')])).rows[0];
    if (!s) throw new HttpError(401, 'Sign in again', 'unauthorized');
    const c = String(code || '').trim();
    let ok = false, method = 'totp';
    const st = SEC.verifyTotp(open(s.totp_secret), c, s.totp_last_step);
    if (st != null) { ok = true; await db.query('UPDATE users SET totp_last_step=$2 WHERE id=$1', [s.id, st]); }
    else if (/^[a-z0-9]{5}-?[a-z0-9]{5}$/i.test(c)) {
      const r = await db.query('UPDATE user_recovery_codes SET used_at=now() WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL RETURNING id', [s.id, SEC.hashCode(c)]);
      if (r.rows[0]) { ok = true; method = 'recovery_code'; }
    }
    if (!ok) {
      const n = s.mfa_attempts + 1;
      if (n >= 5) await db.query('DELETE FROM user_sessions WHERE token_hash=$1', [s.token_hash]);
      else await db.query('UPDATE user_sessions SET mfa_attempts=$2 WHERE token_hash=$1', [s.token_hash, n]);
      await audit(db, userAct(s, 'admin'), 'auth.mfa_failed', { entityType: 'user', entityId: s.id, meta: { attempts: n } });
      throw new HttpError(401, n >= 5 ? 'Too many wrong codes. Sign in again.' : 'Invalid code', n >= 5 ? 'unauthorized' : 'invalid_code');
    }
    await db.query('DELETE FROM user_sessions WHERE token_hash=$1', [s.token_hash]);
    const token = await newSession(db, s, 'admin', ip, ua);
    await audit(db, userAct(s, 'admin'), 'auth.login', { entityType: 'user', entityId: s.id, meta: { scope: 'admin', mfa: method } });
    return { token, user: s };
  });
}

async function sessionUser(token, scope = 'admin') {
  if (!token) return null;
  const statuses = scope === 'admin' ? ['active'] : AFFILIATE_LOGIN_STATUSES;
  const idle = scope === 'admin' ? (await SEC.policy()).idle_minutes : SESSION_DAYS * 1440;
  const { rows } = await query(`SELECT u.*, s.last_seen_at AS session_last_seen FROM user_sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.scope=$2 AND s.expires_at > now() AND NOT s.mfa_pending
      AND s.last_seen_at > now() - make_interval(mins => $4) AND u.status = ANY($3)`, [sha256(token), scope, statuses, idle]);
  const u = rows[0];
  if (u && Date.now() - new Date(u.session_last_seen).getTime() > 60e3) await query('UPDATE user_sessions SET last_seen_at=now() WHERE token_hash=$1', [sha256(token)]);
  return u || null;
}
const logout = (token) => query('DELETE FROM user_sessions WHERE token_hash=$1', [sha256(token || '')]);

// ---- own account: password, sessions, two-factor ----
async function changePassword(actor, currentToken, { current_password, new_password } = {}) {
  const u = (await query('SELECT * FROM users WHERE id=$1', [actor.userId])).rows[0];
  if (!u || !(await verifyPassword(String(current_password || ''), u.password_hash))) throw new HttpError(400, 'current password is wrong', 'bad_request');
  const problem = SEC.passwordProblem(new_password, u.email); if (problem) throw new HttpError(400, problem, 'weak_password');
  if (await verifyPassword(String(new_password), u.password_hash)) throw new HttpError(400, 'choose a password you have not used here', 'bad_request');
  const pw = await hashPassword(String(new_password));
  return tx(async (db) => {
    await db.query('UPDATE users SET password_hash=$2, password_changed_at=now(), updated_at=now() WHERE id=$1', [u.id, pw]);
    const r = await db.query('DELETE FROM user_sessions WHERE user_id=$1 AND token_hash<>$2', [u.id, sha256(currentToken || '')]);
    await audit(db, actor, 'auth.password_change', { entityType: 'user', entityId: u.id, meta: { other_sessions_ended: r.rowCount } });
    return { ok: true, other_sessions_ended: r.rowCount };
  });
}
async function listSessions(actor, currentToken) {
  const { rows } = await query(`SELECT token_hash, scope, created_at, last_seen_at, expires_at, ua FROM user_sessions
    WHERE user_id=$1 AND NOT mfa_pending AND expires_at > now() ORDER BY last_seen_at DESC LIMIT 50`, [actor.userId]);
  const cur = sha256(currentToken || '');
  return { items: rows.map(r => ({ id: r.token_hash.slice(0, 12), scope: r.scope, created_at: r.created_at, last_seen_at: r.last_seen_at, expires_at: r.expires_at, ua: r.ua, current: r.token_hash === cur })) };
}
async function endSession(actor, currentToken, id) {
  const cur = sha256(currentToken || '');
  return tx(async (db) => {
    const r = id === 'others'
      ? await db.query('DELETE FROM user_sessions WHERE user_id=$1 AND token_hash<>$2', [actor.userId, cur])
      : await db.query('DELETE FROM user_sessions WHERE user_id=$1 AND token_hash<>$2 AND left(token_hash, 12)=$3', [actor.userId, cur, String(id || '').slice(0, 12)]);
    await audit(db, actor, 'auth.sessions_end', { entityType: 'user', entityId: actor.userId, meta: { ended: r.rowCount } });
    return { ok: true, ended: r.rowCount };
  });
}
async function mfaStatus(userId) {
  const u = (await query('SELECT totp_enabled_at FROM users WHERE id=$1', [userId])).rows[0] || {};
  const left = (await query('SELECT count(*)::int AS n FROM user_recovery_codes WHERE user_id=$1 AND used_at IS NULL', [userId])).rows[0].n;
  const p = await SEC.policy();
  return { enabled: !!u.totp_enabled_at, enabled_at: u.totp_enabled_at || null, recovery_codes_left: left, required: p.require_2fa_admin };
}
async function mfaSetup(actor) {
  const QR = require('qrcode');
  const u = (await query('SELECT email, totp_enabled_at FROM users WHERE id=$1', [actor.userId])).rows[0];
  if (u.totp_enabled_at) throw new HttpError(409, 'two-factor is already on', 'conflict');
  const secret = SEC.newTotpSecret();
  await query('UPDATE users SET totp_pending_secret=$2 WHERE id=$1', [actor.userId, seal(secret)]);
  const uri = SEC.otpauthUri(secret, u.email);
  return { secret, otpauth_uri: uri, qr: await QR.toDataURL(uri, { margin: 1, width: 220, errorCorrectionLevel: 'M' }) };
}
async function issueRecoveryCodes(db, userId) {
  const codes = SEC.newRecoveryCodes();
  await db.query('DELETE FROM user_recovery_codes WHERE user_id=$1', [userId]);
  for (const c of codes) await db.query('INSERT INTO user_recovery_codes(user_id, code_hash) VALUES ($1,$2)', [userId, SEC.hashCode(c)]);
  return codes;
}
async function mfaEnable(actor, { code } = {}) {
  return tx(async (db) => {
    const u = (await db.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [actor.userId])).rows[0];
    if (u.totp_enabled_at) throw new HttpError(409, 'two-factor is already on', 'conflict');
    const secret = open(u.totp_pending_secret); if (!secret) throw new HttpError(400, 'start the setup first', 'bad_request');
    const st = SEC.verifyTotp(secret, code); if (st == null) throw new HttpError(400, 'invalid code: check the time on your phone and try again', 'invalid_code');
    await db.query('UPDATE users SET totp_secret=$2, totp_pending_secret=NULL, totp_enabled_at=now(), totp_last_step=$3 WHERE id=$1', [u.id, seal(secret), st]);
    const codes = await issueRecoveryCodes(db, u.id);
    await audit(db, actor, 'auth.mfa_enable', { entityType: 'user', entityId: u.id });
    return { ok: true, recovery_codes: codes };
  });
}
async function verifyOwnSecondFactor(db, u, { password, code }) {
  if (!(await verifyPassword(String(password || ''), u.password_hash))) throw new HttpError(400, 'password is wrong', 'bad_request');
  const st = SEC.verifyTotp(open(u.totp_secret), code, u.totp_last_step);
  if (st == null) throw new HttpError(400, 'invalid code', 'invalid_code');
  await db.query('UPDATE users SET totp_last_step=$2 WHERE id=$1', [u.id, st]);
}
async function mfaDisable(actor, body = {}) {
  return tx(async (db) => {
    const u = (await db.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [actor.userId])).rows[0];
    if (!u.totp_enabled_at) throw new HttpError(409, 'two-factor is off', 'conflict');
    await verifyOwnSecondFactor(db, u, body);
    await db.query('UPDATE users SET totp_secret=NULL, totp_enabled_at=NULL, totp_last_step=NULL WHERE id=$1', [u.id]);
    await db.query('DELETE FROM user_recovery_codes WHERE user_id=$1', [u.id]);
    await audit(db, actor, 'auth.mfa_disable', { entityType: 'user', entityId: u.id });
    return { ok: true };
  });
}
async function mfaNewRecoveryCodes(actor, body = {}) {
  return tx(async (db) => {
    const u = (await db.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [actor.userId])).rows[0];
    if (!u.totp_enabled_at) throw new HttpError(409, 'two-factor is off', 'conflict');
    await verifyOwnSecondFactor(db, u, body);
    const codes = await issueRecoveryCodes(db, u.id);
    await audit(db, actor, 'auth.mfa_recovery_codes', { entityType: 'user', entityId: u.id });
    return { ok: true, recovery_codes: codes };
  });
}
/** An administrator resets another user's two-factor (lost phone). The user enrols again. */
async function resetUserMfa(actor, id) {
  requirePerm(actor, 'users.manage');
  if (String(id) === String(actor.userId)) throw new HttpError(400, 'use your own account page for your two-factor', 'bad_request');
  return tx(async (db) => {
    const r = await db.query('UPDATE users SET totp_secret=NULL, totp_pending_secret=NULL, totp_enabled_at=NULL, totp_last_step=NULL, failed_logins=0, locked_until=NULL WHERE id=$1 RETURNING id', [id]);
    if (!r.rows[0]) throw new HttpError(404, 'user not found', 'not_found');
    await db.query('DELETE FROM user_recovery_codes WHERE user_id=$1', [id]);
    await db.query('DELETE FROM user_sessions WHERE user_id=$1', [id]);
    await audit(db, actor, 'auth.mfa_reset', { entityType: 'user', entityId: id });
    return { ok: true };
  });
}
async function unlockUser(actor, id) {
  requirePerm(actor, 'users.manage');
  return tx(async (db) => {
    const r = await db.query('UPDATE users SET failed_logins=0, locked_until=NULL WHERE id=$1 RETURNING id', [id]);
    if (!r.rows[0]) throw new HttpError(404, 'user not found', 'not_found');
    await audit(db, actor, 'auth.unlock', { entityType: 'user', entityId: id });
    return { ok: true };
  });
}

// ---- admin management (Spec §35, §52) ----
const STATUSES = ['pending_verification', 'pending_approval', 'active', 'suspended', 'rejected', 'closed'];
async function listRoles(actor) {
  requirePerm(actor, 'users.manage');
  const { rows } = await query(`SELECT r.key, r.name, r.description, array_remove(array_agg(rp.permission_key ORDER BY rp.permission_key), NULL) AS permissions
    FROM roles r LEFT JOIN role_permissions rp ON rp.role_key=r.key GROUP BY r.key ORDER BY r.key`);
  return { items: rows };
}
async function listUsers(actor, { q, role, limit = 100 } = {}) {
  requirePerm(actor, 'users.manage');
  const args = []; const where = [];
  if (q) { args.push(`%${String(q).slice(0, 80)}%`); where.push(`(u.email ILIKE $${args.length} OR u.full_name ILIKE $${args.length})`); }
  if (role) { args.push(String(role)); where.push(`EXISTS (SELECT 1 FROM user_roles x WHERE x.user_id=u.id AND x.role_key=$${args.length})`); }
  const lim = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500);
  const { rows } = await query(`SELECT u.id, u.email, u.full_name, u.phone, u.lang, u.status, u.is_system, u.created_at, (u.totp_enabled_at IS NOT NULL) AS mfa_enabled, u.locked_until,
      COALESCE((SELECT array_agg(role_key ORDER BY role_key) FROM user_roles WHERE user_id=u.id), '{}') AS roles
    FROM users u ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY u.created_at DESC LIMIT ${lim}`, args);
  return { items: rows };
}
async function updateUser(actor, id, { full_name, status, roles, password } = {}) {
  requirePerm(actor, 'users.manage');
  if (status != null && !STATUSES.includes(status)) throw new HttpError(400, `status must be one of ${STATUSES.join(', ')}`, 'bad_request');
  if (password != null) { const pr = SEC.passwordProblem(password); if (pr) throw new HttpError(400, pr, 'weak_password'); }
  if (String(id) === String(actor.userId) && ((status && status !== 'active') || (roles && !roles.includes('super_admin') && actor.roles.includes('super_admin'))))
    throw new HttpError(400, 'you cannot suspend yourself or remove your own super_admin role', 'bad_request');
  return tx(async (db) => {
    const before = (await db.query('SELECT id, email, full_name, status FROM users WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!before) throw new HttpError(404, 'user not found', 'not_found');
    const beforeRoles = (await db.query('SELECT role_key FROM user_roles WHERE user_id=$1 ORDER BY role_key', [id])).rows.map(r => r.role_key);
    const pw = password != null ? await hashPassword(String(password)) : null;
    await db.query(`UPDATE users SET full_name=COALESCE($2, full_name), status=COALESCE($3, status), password_hash=COALESCE($4, password_hash), password_changed_at=CASE WHEN $4::text IS NULL THEN password_changed_at ELSE now() END, updated_at=now() WHERE id=$1`,
      [id, full_name || null, status || null, pw]);
    if (Array.isArray(roles)) {
      const known = (await db.query('SELECT key FROM roles WHERE key = ANY($1)', [roles])).rows.map(r => r.key);
      const bad = roles.filter(r => !known.includes(r));
      if (bad.length) throw new HttpError(400, `unknown roles: ${bad.join(', ')}`, 'bad_request');
      await db.query('DELETE FROM user_roles WHERE user_id=$1 AND NOT (role_key = ANY($2))', [id, roles]);
      for (const r of roles) await db.query('INSERT INTO user_roles(user_id, role_key) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, r]);
    }
    if (status && status !== 'active') await db.query('DELETE FROM user_sessions WHERE user_id=$1', [id]);
    if (pw) await db.query('DELETE FROM user_sessions WHERE user_id=$1 AND user_id<>$2', [id, actor.userId || 0]);
    const afterRoles = (await db.query('SELECT role_key FROM user_roles WHERE user_id=$1 ORDER BY role_key', [id])).rows.map(r => r.role_key);
    await audit(db, actor, 'user.update', { entityType: 'user', entityId: id,
      before: { ...before, roles: beforeRoles }, after: { full_name, status, roles: afterRoles, password_changed: !!pw } });
    return { id: before.id, roles: afterRoles };
  });
}
async function listTokens(actor) {
  requirePerm(actor, 'users.manage');
  const { rows } = await query(`SELECT t.id, t.name, t.client_type, t.scopes, t.rate_per_min, t.last_used_at, t.expires_at, t.revoked_at, t.created_at, u.email AS user_email
    FROM api_tokens t JOIN users u ON u.id=t.user_id ORDER BY t.created_at DESC LIMIT 200`);
  return { items: rows };
}
async function revokeToken(actor, id) {
  requirePerm(actor, 'users.manage');
  return tx(async (db) => {
    const { rows } = await db.query('UPDATE api_tokens SET revoked_at=now() WHERE id=$1 AND revoked_at IS NULL RETURNING id, name', [id]);
    if (!rows[0]) throw new HttpError(404, 'token not found or already revoked', 'not_found');
    await audit(db, actor, 'api_token.revoke', { entityType: 'api_token', entityId: id, after: { name: rows[0].name } });
    return { ok: true };
  });
}

// MCP connector keys for any third-party assistant (owner 6.79), managed from
// الذكاء الاصطناعي والربط → اتصالات MCP. Every key belongs to the system MCP
// agent (role ai_agent) but carries its own client_type, name, scopes and
// expiry, so Muse, Claude, ChatGPT or a custom assistant can be issued,
// rotated and revoked independently. A new key is shown once, with its ready
// https://nx.sa/mcp/<key> link, and stored hashed. Revocation is permanent,
// also for the MCP_TOKEN key (a restart does not restore it).
const publicMcpUrl = () => `${(process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '')}/mcp`;
const MCP_CLIENT_TYPES = ['muse', 'claude', 'chatgpt', 'custom'];
const envKeyHash = () => process.env.MCP_TOKEN ? sha256(String(process.env.MCP_TOKEN).trim().replace(/^[\'"]|[\'"]$/g, '')) : null;
const MCP_PERMISSION_PRESETS = {
  // Empty scopes mean "everything the ai_agent role may do" (tokenActor).
  full: null,
  content: ['content.read', 'content.write', 'content.approve', 'knowledge.read', 'knowledge.write', 'media.write', 'landing.read', 'analytics.read'],
  landing: ['landing.read', 'landing.write', 'landing.publish', 'hub.manage', 'campaigns.read', 'campaigns.write', 'knowledge.read', 'knowledge.write', 'media.write', 'tracking.read', 'tracking.write', 'forms.read', 'forms.write', 'site.read', 'site.write', 'pricing.read', 'pricing.write', 'analytics.read'],
  read_only: null, // derived below from the ai_agent role's read permissions
};
async function mcpAgentPermissions() {
  const { rows } = await query(`SELECT permission_key FROM role_permissions WHERE role_key='ai_agent' ORDER BY permission_key`);
  return rows.map(r => r.permission_key);
}
async function connectorKeys(actor) {
  requirePerm(actor, 'users.manage');
  const u = await mcpAgent();
  const envHash = process.env.MCP_TOKEN ? sha256(String(process.env.MCP_TOKEN).trim().replace(/^['"]|['"]$/g, '')) : null;
  const { rows } = await query(`SELECT id, name, client_type, scopes, token_hash, last_used_at, expires_at, revoked_at, created_at FROM api_tokens WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100`, [u.id]);
  const allowed = new Set(await mcpAgentPermissions());
  const presetOf = (scopes) => { const set = new Set(scopes || []);
    if (!set.size) return 'full';
    const eq = (arr) => arr.length === set.size && arr.every(x => set.has(x));
    if (eq([...allowed].filter(x => x.endsWith('.read')))) return 'read_only';
    for (const name of ['content', 'landing']) if (eq(MCP_PERMISSION_PRESETS[name].filter(x => allowed.has(x)))) return name;
    return 'custom'; };
  return { mcp_url: publicMcpUrl(), client_types: MCP_CLIENT_TYPES, permission_presets: Object.keys(MCP_PERMISSION_PRESETS),
    items: rows.map(({ token_hash, ...r }) => ({ ...r, id: Number(r.id), client_type: r.client_type === 'env' ? 'claude' : r.client_type, from_env: token_hash === envHash,
      permission_preset: presetOf(r.scopes),
      active: !r.revoked_at && !(r.expires_at && new Date(r.expires_at) < new Date()) })) };
}
async function createConnectorKey(actor, { name, client_type = 'custom', permission_preset = 'full', scopes, expires_days = null, revoke_others = false } = {}) {
  requirePerm(actor, 'users.manage');
  const rawType = String(client_type || 'custom').trim().toLowerCase();
  const clientType = rawType === 'fares' ? 'muse' : rawType; // legacy name
  if (!MCP_CLIENT_TYPES.includes(clientType)) throw new HttpError(400, `client_type must be one of ${MCP_CLIENT_TYPES.join(', ')}`, 'bad_request');
  const preset = String(permission_preset || 'full').trim().toLowerCase();
  if (!(preset in MCP_PERMISSION_PRESETS)) throw new HttpError(400, `permission_preset must be one of ${Object.keys(MCP_PERMISSION_PRESETS).join(', ')}`, 'bad_request');
  const allowed = new Set(await mcpAgentPermissions());
  let effectiveScopes;
  if (Array.isArray(scopes)) {
    effectiveScopes = [...new Set(scopes.map(String))];
    if (effectiveScopes.some(x => !allowed.has(x))) throw new HttpError(400, 'scopes must be permissions of the MCP agent role', 'bad_request');
  } else if (preset === 'full') effectiveScopes = [];
  else if (preset === 'read_only') effectiveScopes = [...allowed].filter(x => x.endsWith('.read'));
  else effectiveScopes = MCP_PERMISSION_PRESETS[preset].filter(x => allowed.has(x));
  let expiresAt = null;
  if (expires_days !== null && expires_days !== undefined && expires_days !== '') {
    const days = Number(expires_days);
    if (!Number.isInteger(days) || days < 1 || days > 3650) throw new HttpError(400, 'expires_days must be 1 to 3650, or empty for no expiry', 'bad_request');
    expiresAt = new Date(Date.now() + days * 864e5).toISOString();
  }
  const u = await mcpAgent();
  const fallback = { muse: 'Muse', claude: 'Claude', chatgpt: 'ChatGPT', custom: 'مساعد MCP' }[clientType];
  const label = String(name || '').trim().slice(0, 80) || `${fallback} ${new Date().toISOString().slice(0, 10)}`;
  const t = await createToken({ userId: u.id, name: label, scopes: effectiveScopes, expiresAt, clientType }, actor);
  if (revoke_others) {
    // Rotation is per connection type: replacing a Claude key never stops
    // Muse or ChatGPT, and never revokes the env key.
    await tx(async (db) => {
      const envHash = envKeyHash();
      const { rows } = await db.query('UPDATE api_tokens SET revoked_at=now() WHERE user_id=$1 AND id<>$2 AND client_type=$3 AND revoked_at IS NULL AND ($4::text IS NULL OR token_hash<>$4) RETURNING id, name', [u.id, t.id, clientType, envHash]);
      for (const r of rows) await audit(db, actor, 'api_token.revoke', { entityType: 'api_token', entityId: r.id, after: { name: r.name, client_type: clientType, reason: 'rotated' } });
    });
  }
  return { id: Number(t.id), name: label, client_type: clientType, permission_preset: preset, scopes: effectiveScopes, expires_at: expiresAt,
    token: t.token, connector_url: `${publicMcpUrl()}/${t.token}`, mcp_url: publicMcpUrl(),
    note: 'Shown once. Paste connector_url into the assistant MCP connector settings, or send the token as a Bearer header to mcp_url.' };
}

/** Unified row actions (owner, 2026-12-18): every connection row gets the
 * same اختبار/تعديل. Test reports state, preset and scheduled-work
 * eligibility without exposing the key; edit changes name, preset and
 * expiry only. Claude's env key row gets the same actions (owner,
 * 2026-12-18): type claude, editable, and revocable like any connection. */
const connectorKeyId = (id) => { const n = Number(id); if (!Number.isInteger(n) || n < 1)
  throw new HttpError(400, 'connector key id must be a positive integer', 'bad_request'); return n; };
async function connectorKeyRow(db, id) {
  const u = await mcpAgent();
  const { rows } = await db.query(`SELECT id, name, client_type, scopes, token_hash, last_used_at, expires_at, revoked_at, created_at
    FROM api_tokens WHERE id=$1 AND user_id=$2`, [id, u.id]);
  if (!rows[0]) throw new HttpError(404, 'connector key not found', 'not_found');
  return rows[0];
}
async function testConnectorKey(actor, id) {
  requirePerm(actor, 'users.manage');
  const r = await connectorKeyRow({ query }, connectorKeyId(id));
  const active = !r.revoked_at && !(r.expires_at && new Date(r.expires_at) < new Date());
  const allowed = new Set(await mcpAgentPermissions());
  const scopes = r.scopes || [];
  const preset = !scopes.length ? 'full'
    : scopes.length === [...allowed].filter(x => x.endsWith('.read')).length && scopes.every(x => x.endsWith('.read')) ? 'read_only'
    : ['content', 'landing'].find(n => { const a = MCP_PERMISSION_PRESETS[n].filter(x => allowed.has(x));
        return a.length === scopes.length && a.every(x => scopes.includes(x)); }) || 'custom';
  return { ok: active, status: r.revoked_at ? 'revoked' : active ? 'active' : 'expired',
    id: Number(r.id), name: r.name, client_type: r.client_type === 'env' ? 'claude' : r.client_type, permission_preset: preset,
    scopes, from_env: r.token_hash === envKeyHash(),
    eligible: active && (!scopes.length || scopes.includes('content.write')),
    last_used_at: r.last_used_at, expires_at: r.expires_at };
}
async function updateConnectorKey(actor, id, { name, permission_preset, expires_days } = {}) {
  requirePerm(actor, 'users.manage');
  if (actor.type !== 'user') throw new HttpError(403, 'connector keys are edited by a signed-in person in /admin only', 'forbidden');
  const keyId = connectorKeyId(id);
  let label;
  if (name !== undefined) { label = String(name || '').trim().slice(0, 80);
    if (!label) throw new HttpError(400, 'name must not be empty', 'bad_request'); }
  let scopes; // undefined = keep
  if (permission_preset !== undefined && permission_preset !== 'custom') {
    const preset = String(permission_preset || '').trim().toLowerCase();
    if (!(preset in MCP_PERMISSION_PRESETS))
      throw new HttpError(400, `permission_preset must be one of ${Object.keys(MCP_PERMISSION_PRESETS).join(', ')}`, 'bad_request');
    const allowed = new Set(await mcpAgentPermissions());
    scopes = preset === 'full' ? [] : preset === 'read_only' ? [...allowed].filter(x => x.endsWith('.read'))
      : MCP_PERMISSION_PRESETS[preset].filter(x => allowed.has(x));
  }
  let expiresAt; // undefined = keep, null = clear, date = set from now
  if (expires_days !== undefined) {
    if (expires_days === null || expires_days === '') expiresAt = null;
    else { const days = Number(expires_days);
      if (!Number.isInteger(days) || days < 1 || days > 3650)
        throw new HttpError(400, 'expires_days must be 1 to 3650, or empty for no expiry', 'bad_request');
      expiresAt = new Date(Date.now() + days * 864e5).toISOString(); }
  }
  return tx(async (db) => {
    const before = await connectorKeyRow(db, keyId);
    const { rows } = await db.query(`UPDATE api_tokens SET name=$2, scopes=$3, expires_at=$4 WHERE id=$1
      RETURNING id, name, client_type, scopes, last_used_at, expires_at, revoked_at, created_at`,
      [keyId, label === undefined ? before.name : label, scopes === undefined ? before.scopes : scopes,
       expiresAt === undefined ? before.expires_at : expiresAt]);
    await audit(db, actor, 'api_token.update', { entityType: 'api_token', entityId: keyId,
      before: { name: before.name, scopes: before.scopes, expires_at: before.expires_at },
      after: { name: rows[0].name, scopes: rows[0].scopes, expires_at: rows[0].expires_at } });
    const r = rows[0];
    return { ...r, id: Number(r.id), from_env: before.token_hash === envKeyHash(),
      active: !r.revoked_at && !(r.expires_at && new Date(r.expires_at) < new Date()) };
  });
}

module.exports = { connectorKeys, createConnectorKey, testConnectorKey, updateConnectorKey, MCP_CLIENT_TYPES, MCP_PERMISSION_PRESETS, createUser, createToken, ensureMcpTokenFromEnv, ensureHubAdminFromEnv, login, completeMfa, sessionUser, logout, SESSION_DAYS,
  changePassword, listSessions, endSession, mfaStatus, mfaSetup, mfaEnable, mfaDisable, mfaNewRecoveryCodes, resetUserMfa, unlockUser,
  listRoles, listUsers, updateUser, listTokens, revokeToken, STATUSES, newSession, AFFILIATE_LOGIN_STATUSES };
