'use strict';
/* Reveal a saved secret in /admin (owner 6.52). Only a signed-in person with settings.manage, after
 * re-entering their password; never an API token or MCP. Every reveal is audited (the id, never the
 * value) and rate limited by the route. The value is returned once and not cached by the page. */
const { query } = require('../db/pool');
const { getSetting } = require('./settings');
const { open } = require('./secrets');
const { audit } = require('./audit');
const { requirePerm } = require('./actor');
const { verifyPassword } = require('../lib/auth');
const { HttpError } = require('../lib/http');

const SECRETS = {
  'mail.api_key': ['mail', ['api_key']],
  'mail.inbound_secret': ['mail', ['inbound_secret']],
  'storage.secret_access_key': ['storage', ['secret_access_key']],
  'ai_claude.api_key': ['ai_claude', ['api_key']],
  'content.claude.token': ['content_connections', ['claude', 'token']],
  'content.buffer.api_key': ['content_connections', ['buffer', 'api_key']],
  'content.blog.token': ['content_connections', ['blog', 'token']],
  'tap.test.secret_key': ['tap', ['test', 'secret_key']],
  'tap.live.secret_key': ['tap', ['live', 'secret_key']],
};

async function reveal(actor, { id, password } = {}) {
  requirePerm(actor, 'settings.manage');
  if (actor.type !== 'user' || !actor.userId) throw new HttpError(403, 'secrets can be revealed only by a person signed in to /admin', 'forbidden');
  const def = SECRETS[String(id || '')];
  if (!def) throw new HttpError(400, `id must be one of ${Object.keys(SECRETS).join(', ')}`, 'bad_request');
  const u = (await query(`SELECT password_hash FROM users WHERE id=$1 AND status='active'`, [actor.userId])).rows[0];
  if (!u || !(await verifyPassword(String(password || ''), u.password_hash))) {
    await audit({ query }, actor, 'settings.secret_reveal_denied', { entityType: 'settings', entityId: id });
    throw new HttpError(400, 'password is wrong', 'bad_request');
  }
  const s = (await getSetting({ query }, def[0])) || {};
  const sealed = def[1].reduce((o, k) => (o ? o[k] : undefined), s);
  const value = sealed ? open(sealed) : null;
  if (!value) throw new HttpError(404, 'nothing saved for this key', 'not_found');
  await audit({ query }, actor, 'settings.secret_reveal', { entityType: 'settings', entityId: id });
  return { id, value };
}
module.exports = { reveal, SECRETS };
