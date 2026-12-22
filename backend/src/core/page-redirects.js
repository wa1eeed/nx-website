'use strict';
/* Page redirects (owner 6.155): when any page — landing, site solution/
 * sector/service, blog article — is archived or deleted, the owner may pick
 * an internal alternative URL; the old path then answers 301 to it, keeping
 * its search value. With no alternative it answers 410 (gone for good, the
 * honest signal that drops it from the index faster than 404). The registry
 * row outlives the page record, so permanent deletion changes nothing.
 * Publishing/restoring the page again clears its row. */
const { query } = require('../db/pool');
const { HttpError } = require('../lib/http');
const fail = (status, msg, code) => { throw new HttpError(status, msg, code); };

/** Normalise an internal path: leading slash, trailing slash, no query/hash. */
function normPath(p) {
  let s = String(p == null ? '' : p).trim();
  if (!s) return null;
  try {
    if (/^https?:\/\//i.test(s)) {
      const u = new URL(s);
      if (!['nx.sa', 'www.nx.sa'].includes(u.hostname)) fail(400, 'redirect target must be an internal nx.sa path, not an external URL', 'bad_request');
      s = u.pathname;
    }
  } catch (e) { if (e instanceof HttpError) throw e; fail(400, `invalid redirect target: ${p}`, 'bad_request'); }
  s = s.split(/[?#]/)[0];
  try { s = decodeURIComponent(s); } catch (_) { fail(400, `invalid redirect target: ${p}`, 'bad_request'); }
  if (!s.startsWith('/') || s.startsWith('//') || s.includes('\\') || /\s/.test(s)) {
    fail(400, 'redirect target must be an internal path like /ar/solutions/commerce/', 'bad_request');
  }
  if (!s.endsWith('/')) s += '/';
  return s.toLowerCase();
}

/** Validate the optional alternative chosen at archive/delete time. */
async function checkTarget(db, fromPath, toPath) {
  const to = normPath(toPath);
  if (!to) return null; // no alternative: 410
  if (to === fromPath) fail(400, 'redirect target cannot be the page itself', 'bad_request');
  const { rows } = await db.query('SELECT to_path FROM page_redirects WHERE from_path=$1', [to]);
  if (rows[0]) fail(400, `redirect target ${to} is itself ${rows[0].to_path ? 'redirected' : 'gone (410)'}; pick a live page`, 'bad_request');
  return to;
}

/** Record (or replace) the fate of a removed path. toPath null/empty = 410. */
async function record(db, actor, { fromPath, toPath, kind, reason }) {
  const from = normPath(fromPath);
  const to = await checkTarget(db, from, toPath);
  await db.query(`INSERT INTO page_redirects(from_path, to_path, kind, reason, created_by)
    VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (from_path) DO UPDATE SET to_path=$2, kind=$3, reason=$4, created_by=$5, updated_at=now()`,
    [from, to, kind, reason ? String(reason).slice(0, 500) : null, (actor && actor.label) || null]);
  return { from_path: from, to_path: to, status: to ? 301 : 410 };
}

/** The page is live again: its path must stop redirecting/410ing. */
async function clear(db, fromPath) {
  const from = normPath(fromPath);
  if (from) await db.query('DELETE FROM page_redirects WHERE from_path=$1', [from]);
}

/** Public lookup: {to_path} for 301, {to_path:null} for 410, null if live/unknown. */
async function lookup(path) {
  const from = normPath(path);
  if (!from) return null;
  const { rows } = await query('SELECT from_path, to_path, kind FROM page_redirects WHERE from_path=$1', [from]);
  return rows[0] || null;
}

module.exports = { normPath, checkTarget, record, clear, lookup };
