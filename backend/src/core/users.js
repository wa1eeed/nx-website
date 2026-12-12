'use strict';
/* Hub users, sessions and API tokens (D-09, D-10). */
const crypto = require('crypto');
const { query, tx } = require('../db/pool');
const { hashPassword, verifyPassword } = require('../lib/auth');
const { HttpError } = require('../lib/http');
const { sha256, requirePerm } = require('./actor');
const { audit } = require('./audit');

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

async function createToken({ userId, name, scopes = [], expiresAt = null, rawToken }, actor) {
  if (actor) requirePerm(actor, 'users.manage');
  const token = rawToken || `nxh_${crypto.randomBytes(24).toString('base64url')}`;
  return tx(async (db) => {
    const { rows } = await db.query(`INSERT INTO api_tokens(user_id, name, token_hash, scopes, expires_at) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (token_hash) DO UPDATE SET scopes=EXCLUDED.scopes, revoked_at=NULL RETURNING id`, [userId, name, sha256(token), scopes, expiresAt]);
    if (actor) await audit(db, actor, 'api_token.create', { entityType: 'api_token', entityId: rows[0].id, after: { name, scopes } });
    return { id: rows[0].id, token };
  });
}

// MCP_TOKEN in the environment → a system "AI agent" identity with the ai_agent role,
// so the connector works on first deploy exactly like the blog's (D-10).
// MCP_TOKEN_SCOPES narrows it further; add landing.publish there only if publishing via AI is wanted.
async function ensureMcpTokenFromEnv() {
  const raw = String(process.env.MCP_TOKEN || '').trim().replace(/^['"]|['"]$/g, '');
  if (!raw) return null;
  const u = await createUser({ email: 'mcp-agent@system.nx.sa', full_name: 'MCP agent', roles: ['ai_agent'], is_system: true });
  const extra = String(process.env.MCP_EXTRA_ROLES || '').split(',').map(s => s.trim()).filter(Boolean);
  for (const r of extra) await query('INSERT INTO user_roles(user_id, role_key) VALUES ($1,$2) ON CONFLICT DO NOTHING', [u.id, r]);
  const scopes = String(process.env.MCP_TOKEN_SCOPES || '').split(',').map(s => s.trim()).filter(Boolean);
  await createToken({ userId: u.id, name: 'env MCP_TOKEN', scopes, rawToken: raw });
  return u.id;
}

// ADMIN_EMAIL + ADMIN_PASSWORD → a Hub super_admin for /admin on first deploy (no terminal).
// Idempotent; while ADMIN_PASSWORD is set it is re-asserted each boot (same rule as the legacy bootstrap).
async function ensureHubAdminFromEnv() {
  const email = String(process.env.ADMIN_EMAIL || '').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || !password) return null;
  if (password.length < 10) { console.warn('[hub-admin] ADMIN_PASSWORD shorter than 10 characters, skipping'); return null; }
  const u = await createUser({ email, full_name: process.env.ADMIN_NAME || 'NX Admin', password, roles: ['super_admin'] });
  await query(`UPDATE users SET status='active' WHERE id=$1`, [u.id]);
  return u.id;
}

// Sessions are scoped: an admin session never opens the affiliate portal and vice versa (Spec §35, §52).
const AFFILIATE_LOGIN_STATUSES = ['pending_approval', 'active', 'suspended'];
const PORTAL_ROLES = ['affiliate', 'customer'];
async function login(email, password, ip, scope = 'admin') {
  const u = (await query('SELECT * FROM users WHERE lower(email)=lower($1)', [email])).rows[0];
  const okPw = await verifyPassword(password, u && u.password_hash);
  if (!u || !okPw || u.is_system) throw new HttpError(401, 'Invalid email or password', 'unauthorized');
  const roles = (await query('SELECT role_key FROM user_roles WHERE user_id=$1', [u.id])).rows.map(r => r.role_key);
  if (scope === 'admin') {
    if (!roles.some(r => !PORTAL_ROLES.includes(r))) throw new HttpError(401, 'Invalid email or password', 'unauthorized');
    if (u.status !== 'active') throw new HttpError(403, 'Account is not active', 'inactive');
  } else {
    if (!roles.includes('affiliate')) throw new HttpError(401, 'Invalid email or password', 'unauthorized');
    if (!u.email_verified_at) throw new HttpError(403, 'Please verify your email first', 'email_unverified');
    if (!AFFILIATE_LOGIN_STATUSES.includes(u.status)) throw new HttpError(403, 'Account is not active', 'inactive');
  }
  const token = crypto.randomBytes(32).toString('base64url');
  await query(`INSERT INTO user_sessions(token_hash, user_id, scope, expires_at, ip_hash) VALUES ($1,$2,$3, now() + interval '${SESSION_DAYS} days', $4)`,
    [sha256(token), u.id, scope, ip ? sha256(ip).slice(0, 32) : null]);
  return { token, user: u };
}
async function sessionUser(token, scope = 'admin') {
  if (!token) return null;
  const statuses = scope === 'admin' ? ['active'] : AFFILIATE_LOGIN_STATUSES;
  const { rows } = await query(`SELECT u.* FROM user_sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.scope=$2 AND s.expires_at > now() AND u.status = ANY($3)`, [sha256(token), scope, statuses]);
  return rows[0] || null;
}
const logout = (token) => query('DELETE FROM user_sessions WHERE token_hash=$1', [sha256(token || '')]);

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
  const { rows } = await query(`SELECT u.id, u.email, u.full_name, u.phone, u.lang, u.status, u.is_system, u.created_at,
      COALESCE((SELECT array_agg(role_key ORDER BY role_key) FROM user_roles WHERE user_id=u.id), '{}') AS roles
    FROM users u ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY u.created_at DESC LIMIT ${lim}`, args);
  return { items: rows };
}
async function updateUser(actor, id, { full_name, status, roles, password } = {}) {
  requirePerm(actor, 'users.manage');
  if (status != null && !STATUSES.includes(status)) throw new HttpError(400, `status must be one of ${STATUSES.join(', ')}`, 'bad_request');
  if (password != null && String(password).length < 10) throw new HttpError(400, 'password must be at least 10 characters', 'bad_request');
  if (String(id) === String(actor.userId) && ((status && status !== 'active') || (roles && !roles.includes('super_admin') && actor.roles.includes('super_admin'))))
    throw new HttpError(400, 'you cannot suspend yourself or remove your own super_admin role', 'bad_request');
  return tx(async (db) => {
    const before = (await db.query('SELECT id, email, full_name, status FROM users WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!before) throw new HttpError(404, 'user not found', 'not_found');
    const beforeRoles = (await db.query('SELECT role_key FROM user_roles WHERE user_id=$1 ORDER BY role_key', [id])).rows.map(r => r.role_key);
    const pw = password != null ? await hashPassword(String(password)) : null;
    await db.query(`UPDATE users SET full_name=COALESCE($2, full_name), status=COALESCE($3, status), password_hash=COALESCE($4, password_hash), updated_at=now() WHERE id=$1`,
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
  const { rows } = await query(`SELECT t.id, t.name, t.scopes, t.rate_per_min, t.last_used_at, t.expires_at, t.revoked_at, t.created_at, u.email AS user_email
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

module.exports = { createUser, createToken, ensureMcpTokenFromEnv, ensureHubAdminFromEnv, login, sessionUser, logout, SESSION_DAYS,
  listRoles, listUsers, updateUser, listTokens, revokeToken, STATUSES };
