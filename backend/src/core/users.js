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

async function login(email, password, ip) {
  const u = (await query('SELECT * FROM users WHERE lower(email)=lower($1)', [email])).rows[0];
  const okPw = await verifyPassword(password, u && u.password_hash);
  if (!u || !okPw || u.is_system) throw new HttpError(401, 'Invalid email or password', 'unauthorized');
  if (u.status !== 'active') throw new HttpError(403, 'Account is not active', 'inactive');
  const token = crypto.randomBytes(32).toString('base64url');
  await query(`INSERT INTO user_sessions(token_hash, user_id, scope, expires_at, ip_hash) VALUES ($1,$2,'admin', now() + interval '${SESSION_DAYS} days', $3)`,
    [sha256(token), u.id, ip ? sha256(ip).slice(0, 32) : null]);
  return { token, user: u };
}
async function sessionUser(token) {
  if (!token) return null;
  const { rows } = await query(`SELECT u.* FROM user_sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.expires_at > now() AND u.status='active'`, [sha256(token)]);
  return rows[0] || null;
}
const logout = (token) => query('DELETE FROM user_sessions WHERE token_hash=$1', [sha256(token || '')]);

module.exports = { createUser, createToken, ensureMcpTokenFromEnv, login, sessionUser, logout, SESSION_DAYS };
