'use strict';
/* Encryption at rest for secrets kept in the settings table (payment keys, AI keys).
 * AES-256-GCM. Key: SETTINGS_ENCRYPTION_KEY if set, else derived from SESSION_SECRET.
 * Secrets are never returned to the browser: only whether they are set and their last 4. */
const crypto = require('crypto');
const config = require('../config');

const key = () => crypto.createHash('sha256').update(`nx-hub-settings|${process.env.SETTINGS_ENCRYPTION_KEY || config.sessionSecret}`).digest();
function seal(plain) {
  if (plain == null || plain === '') return null;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${enc.toString('base64')}`;
}
function open(sealed) {
  if (!sealed) return null;
  const [v, iv, tag, data] = String(sealed).split(':');
  if (v !== 'v1') return null;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
  } catch (_) { return null; }
}
/** What the UI may see about a sealed secret. */
function describe(sealed) {
  const p = open(sealed);
  return p ? { set: true, last4: p.slice(-4) } : { set: false, last4: null };
}
module.exports = { seal, open, describe };
