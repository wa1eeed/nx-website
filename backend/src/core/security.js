'use strict';
/* Platform security controls (docs/SECURITY.md):
 *  - security policy (settings key `security`, managed in /admin → الإعدادات → الأمان)
 *  - password policy
 *  - TOTP (RFC 6238, SHA-1, 30 s, 6 digits) with replay protection
 *  - single-use recovery codes (stored as SHA-256 hashes)
 * No third-party crypto: node:crypto only. */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { query } = require('../db/pool');
const { getSetting } = require('./settings');

const DEFAULT_POLICY = Object.freeze({
  require_2fa_admin: false, // every control-panel user must enrol in two-factor authentication
  idle_minutes: 720,        // admin session ends after this much inactivity (absolute limit: 14 days)
  lock_after: 5,            // failed passwords before a temporary lock
  lock_minutes: 15,         // first lock; doubles on each further lock, capped at 24 h
});
const LIMITS = { idle_minutes: [15, 10080], lock_after: [3, 20], lock_minutes: [1, 1440] };

let cache = { at: 0, value: null };
async function policy() {
  if (cache.value && Date.now() - cache.at < 30e3) return cache.value;
  const s = (await getSetting({ query }, 'security')) || {};
  const v = { ...DEFAULT_POLICY };
  if (typeof s.require_2fa_admin === 'boolean') v.require_2fa_admin = s.require_2fa_admin;
  for (const k of Object.keys(LIMITS)) { const n = parseInt(s[k], 10); if (Number.isFinite(n)) v[k] = Math.min(Math.max(n, LIMITS[k][0]), LIMITS[k][1]); }
  cache = { at: Date.now(), value: v };
  return v;
}
const invalidate = () => { cache = { at: 0, value: null }; };

/** Lock length for the n-th consecutive failure, or 0 when no lock applies. */
function lockMinutesFor(failures, p) {
  if (failures < p.lock_after || failures % p.lock_after !== 0) return 0;
  const k = failures / p.lock_after;
  return Math.min(p.lock_minutes * 2 ** (k - 1), 1440);
}

// ---- passwords ----
const COMMON = new Set(['password', 'password1', 'password123', '1234567890', '12345678910', 'qwertyuiop', 'qwerty12345', 'iloveyou12', 'admin12345',
  'administrator', 'letmein123', 'welcome123', 'nxsolutions', 'nx123456789', 'p@ssw0rd123', 'passw0rd123', '0123456789', 'abcdefghij', 'aaaaaaaaaa']);
/** Returns an English problem description, or null when the password is acceptable. */
function passwordProblem(pw, email) {
  const s = String(pw || '');
  if (s.length < 10) return 'password must be at least 10 characters';
  if (Buffer.byteLength(s) > 72) return 'password must be at most 72 bytes'; // bcrypt input limit
  if (COMMON.has(s.toLowerCase())) return 'this password is too common';
  if (/^(.)\1+$/.test(s)) return 'password cannot be one repeated character';
  const local = String(email || '').split('@')[0].toLowerCase();
  if (local.length >= 4 && s.toLowerCase().includes(local)) return 'password must not contain your email name';
  return null;
}
// Same cost as real hashes, so an unknown email takes as long as a wrong password.
let dummy = null;
const dummyHash = async () => (dummy = dummy || await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 12));

// ---- TOTP ----
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(buf) {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function unbase32(s) {
  const clean = String(s || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, val = 0; const out = [];
  for (const ch of clean) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
const newTotpSecret = () => base32(crypto.randomBytes(20));
function totpAt(secret, step) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', unbase32(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0');
}
const currentStep = (now = Date.now()) => Math.floor(now / 30000);
/** Accepts the code for the current step ±1 if that step is newer than lastStep. Returns the step or null. */
function verifyTotp(secret, code, lastStep = null, now = Date.now()) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c) || !secret) return null;
  const cur = currentStep(now);
  for (const st of [cur - 1, cur, cur + 1]) {
    if (lastStep != null && st <= Number(lastStep)) continue;
    const a = Buffer.from(totpAt(secret, st)), b = Buffer.from(c);
    if (crypto.timingSafeEqual(a, b)) return st;
  }
  return null;
}
const otpauthUri = (secret, account, issuer = 'NX Business Hub') =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

// ---- recovery codes ----
const hashCode = (c) => crypto.createHash('sha256').update('nx-recovery|' + String(c).toLowerCase().replace(/[^a-z0-9]/g, '')).digest('hex');
function newRecoveryCodes(n = 10) {
  return Array.from({ length: n }, () => { const r = crypto.randomBytes(5).toString('hex'); return `${r.slice(0, 5)}-${r.slice(5)}`; });
}

module.exports = { DEFAULT_POLICY, LIMITS, policy, invalidate, lockMinutesFor, passwordProblem, dummyHash,
  base32, unbase32, newTotpSecret, totpAt, currentStep, verifyTotp, otpauthUri, hashCode, newRecoveryCodes };
