'use strict';
/* Actors and permissions (D-09, D-10, Spec §22, §52, §56).
 * Every service call receives an actor. Services — not routes or UI — decide
 * what the actor may do, so admin UI, MCP and REST share one set of rules. */
const crypto = require('crypto');
const { HttpError } = require('../lib/http');

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

async function permissionsOfUser(db, userId) {
  const { rows } = await db.query(
    `SELECT DISTINCT rp.permission_key AS k FROM user_roles ur
       JOIN role_permissions rp ON rp.role_key = ur.role_key WHERE ur.user_id = $1`, [userId]);
  return new Set(rows.map(r => r.k));
}
async function rolesOfUser(db, userId) {
  const { rows } = await db.query('SELECT role_key FROM user_roles WHERE user_id=$1', [userId]);
  return rows.map(r => r.role_key);
}

async function userActor(db, user, channel = 'admin') {
  return {
    type: 'user', id: String(user.id), userId: user.id, label: user.email, channel,
    roles: await rolesOfUser(db, user.id),
    permissions: await permissionsOfUser(db, user.id),
  };
}

// API token → actor. Effective permissions = user's permissions ∩ token scopes.
async function tokenActor(db, rawToken, channel = 'mcp') {
  if (!rawToken) return null;
  // One indexed lookup including roles/permissions (owner 6.145): auth used to
  // be three sequential pool queries, tripling queue time when the pool was
  // saturated and pushing MCP past client timeouts.
  const { rows } = await db.query(
    `SELECT t.*, u.email, u.status AS user_status,
       COALESCE((SELECT array_agg(DISTINCT ur.role_key) FROM user_roles ur WHERE ur.user_id = t.user_id), '{}') AS roles,
       COALESCE((SELECT array_agg(DISTINCT rp.permission_key) FROM user_roles ur
                   JOIN role_permissions rp ON rp.role_key = ur.role_key WHERE ur.user_id = t.user_id), '{}') AS user_perms
       FROM api_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = $1 AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at > now())`,
    [sha256(rawToken)]);
  const t = rows[0];
  if (!t || t.user_status !== 'active') return null;
  const userPerms = new Set(t.user_perms || []);
  const perms = new Set(t.scopes.length ? t.scopes.filter(s => userPerms.has(s)) : userPerms);
  db.query('UPDATE api_tokens SET last_used_at = now() WHERE id = $1', [t.id]).catch(() => {});
  return {
    type: 'api_token', id: String(t.id), userId: t.user_id, tokenId: t.id,
    label: `${t.name} (${t.email})`, channel, ratePerMin: t.rate_per_min, tokenName: t.name, clientType: t.client_type || 'custom',
    roles: t.roles || [], permissions: perms,
  };
}

const systemActor = (label = 'system') => ({
  type: 'system', id: label, label, channel: 'system', roles: ['super_admin'], permissions: new Set(['*']),
});
const publicActor = () => ({ type: 'public', id: null, label: 'public', channel: 'public', roles: [], permissions: new Set() });

const can = (actor, perm) => !!actor && (actor.permissions.has('*') || actor.permissions.has(perm));
function requirePerm(actor, perm) {
  if (!can(actor, perm)) throw new HttpError(403, `Missing permission: ${perm}`, 'forbidden');
}
const actorKey = (a) => `${a.type}:${a.id}`;

module.exports = { sha256, userActor, tokenActor, systemActor, publicActor, can, requirePerm, actorKey, permissionsOfUser };
