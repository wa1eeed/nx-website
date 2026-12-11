'use strict';
const crypto = require('crypto');
// Canonical JSON (sorted keys) — jsonb does not preserve key order, hashes must not depend on it.
function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
const hash = (v) => crypto.createHash('sha256').update(stable(v)).digest('hex');
const clone = (v) => JSON.parse(JSON.stringify(v));
module.exports = { stable, hash, clone };
