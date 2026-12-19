'use strict';
/* R2 media lifecycle (owner decision 6.99).
 *
 * Rule: R2 keeps only files that are displayed or approved. While a page is
 * being developed, trial uploads are shown in drafts for approval; once the
 * owner approves/publishes, anything no live document references any more is
 * an orphan and is deleted, so unapproved trials never accumulate in R2.
 *
 * How it works:
 *  - References are collected from live documents only: landing page working
 *    copies + published snapshots, site pages (working + live), the landing
 *    hub, content items (blog/social), and approved knowledge entries.
 *    Old landing revisions are deliberately NOT references: keeping every
 *    revision's media would keep every trial forever. A rollback to an old
 *    revision can therefore point at a deleted file; the orphan grace period
 *    and the owner-confirmed delete are the safeguard.
 *  - refresh() marks registered files orphaned when unreferenced and active
 *    again when referenced. It runs after landing page updates/publishes
 *    (replacement cleanup + approval cleanup) and on demand from /admin.
 *  - Deletion is never automatic: an owner (settings.manage) confirms in
 *    /admin, references are re-checked at delete time, recent uploads are
 *    protected by a grace period, the R2 object is removed, the registry row
 *    is kept as deleted, and every deletion is audited.
 *  - Objects in R2 under the Hub prefix that were never registered (e.g. a
 *    signed upload that was never completed into the library) are reported
 *    as unregistered orphans and can be deleted the same way. Blog files
 *    live under blog/ in the same bucket and are out of scope here; they are
 *    owned by the blog app. */
const { query, tx } = require('../../db/pool');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { HttpError } = require('../../lib/http');
const MU = require('../../core/media-url');

const GRACE_HOURS = 24; // a fresh upload may not be placed in a document yet
const fail = (m, s = 400) => { throw new HttpError(s, m, s === 400 ? 'bad_request' : 'conflict'); };

/** Every media-bucket URL inside a JSON/text value, canonicalised. */
function extractUrls(value, out = new Set()) {
  if (value == null) return out;
  if (typeof value === 'string') {
    for (const base of [MU.publicUrl(), ...MU.oldUrls()]) {
      let i = value.indexOf(base + '/');
      while (i !== -1) {
        const m = /^[^\s"'<>)\\\]]+/.exec(value.slice(i));
        if (m) out.add(MU.canonical(m[0].replace(/[.,;]+$/, '')));
        i = value.indexOf(base + '/', i + base.length);
      }
    }
    return out;
  }
  if (Array.isArray(value)) { for (const v of value) extractUrls(v, out); return out; }
  if (typeof value === 'object') { for (const v of Object.values(value)) extractUrls(v, out); }
  return out;
}

/** URLs referenced by live documents (see header for what counts). */
async function collectReferences(db = { query }) {
  const refs = new Set();
  const take = (rows, fields) => { for (const r of rows) for (const f of fields) extractUrls(r[f], refs); };
  take((await db.query('SELECT doc, published_snapshot FROM landing_pages')).rows, ['doc', 'published_snapshot']);
  take((await db.query('SELECT content FROM landing_hub')).rows, ['content']);
  take((await db.query('SELECT doc, live_doc FROM site_pages')).rows, ['doc', 'live_doc']);
  take((await db.query("SELECT text, media, data FROM content_items WHERE status <> 'cancelled'")).rows, ['text', 'media', 'data']);
  take((await db.query("SELECT data, body FROM knowledge_entries WHERE status = 'approved'")).rows, ['data', 'body']);
  return refs;
}

/** Mark registered files orphaned/active from current references. Returns counts. */
async function refresh(db = { query }, reason = 'unreferenced') {
  const refs = await collectReferences(db);
  const rows = (await db.query("SELECT id, url, lifecycle_status FROM media_assets WHERE lifecycle_status <> 'deleted'")).rows;
  let orphaned = 0, reactivated = 0;
  for (const r of rows) {
    const referenced = refs.has(MU.canonical(r.url));
    if (!referenced && r.lifecycle_status === 'active') {
      await db.query("UPDATE media_assets SET lifecycle_status='orphaned', orphaned_at=now(), orphan_reason=$2 WHERE id=$1", [r.id, reason]);
      orphaned++;
    } else if (referenced && r.lifecycle_status === 'orphaned') {
      await db.query("UPDATE media_assets SET lifecycle_status='active', orphaned_at=NULL, orphan_reason=NULL WHERE id=$1", [r.id]);
      reactivated++;
    }
  }
  return { referenced: refs.size, registered: rows.length, orphaned, reactivated };
}

/** Fire-and-forget refresh after a landing change; never breaks the change itself. */
function refreshSoon(reason) {
  setImmediate(() => refresh({ query }, reason).catch(() => { /* surfaced by the next admin scan */ }));
}

/**
 * Orphan report for /admin: registered orphans plus unregistered R2 objects
 * under the Hub prefix. Each entry says whether it is past the grace period
 * and therefore deletable.
 */
async function report(actor) {
  requirePerm(actor, 'settings.manage');
  const S = require('./storage');
  const summary = await refresh({ query }, 'admin scan');
  const refs = await collectReferences({ query });
  const graceMs = GRACE_HOURS * 3600e3;
  const now = Date.now();
  const registered = (await query(
    `SELECT id, url, kind, bytes, source, created_by, created_at, orphaned_at, orphan_reason, page_id
       FROM media_assets WHERE lifecycle_status='orphaned' ORDER BY created_at`)).rows
    .map(r => ({ ...r, registered: true, age_hours: Math.floor((now - new Date(r.created_at)) / 3600e3),
      deletable: now - new Date(r.created_at) > graceMs }));
  let unregistered = [], storageReady = false, listError = null;
  try {
    const c = await S.effective();
    storageReady = !!(c.accessKeyId && c.secretAccessKey && (c.accountId || c.endpoint));
    if (storageReady) {
      const known = new Set((await query('SELECT url FROM media_assets')).rows.map(r => MU.canonical(r.url)));
      const objects = await S.listObjects(c.prefix + '/');
      unregistered = objects
        .map(o => ({ key: o.key, url: `${c.publicUrl}/${o.key}`, bytes: o.bytes, created_at: o.lastModified, registered: false,
          age_hours: Math.floor((now - new Date(o.lastModified)) / 3600e3),
          deletable: now - new Date(o.lastModified) > graceMs }))
        .filter(o => !known.has(o.url) && !refs.has(o.url));
    }
  } catch (e) { listError = e.message; }
  const all = [...registered, ...unregistered];
  return { summary, grace_hours: GRACE_HOURS, storage_ready: storageReady, list_error: listError,
    orphans: all, total_bytes: all.reduce((n, o) => n + Number(o.bytes || 0), 0),
    deletable: all.filter(o => o.deletable).length };
}

/**
 * Delete confirmed orphans from R2. Owner-only, explicit confirmation and a
 * reason are required, references are re-checked immediately before each
 * deletion, and the grace period is enforced unless the owner forces it with
 * the same confirmation (recorded in the audit log).
 */
async function deleteOrphans(actor, x = {}) {
  requirePerm(actor, 'settings.manage');
  if (x.confirm !== true) fail('deletion needs explicit confirmation');
  const reason = String(x.reason || '').trim().slice(0, 300);
  if (!reason) fail('deletion needs a reason');
  const ids = [...new Set((x.ids || []).map(Number).filter(Number.isInteger))].slice(0, 200);
  const keys = [...new Set((x.keys || []).map(String))].slice(0, 200);
  if (!ids.length && !keys.length) fail('nothing selected');
  const S = require('./storage');
  const c = await S.effective();
  if (!(c.accessKeyId && c.secretAccessKey && (c.accountId || c.endpoint))) fail('storage is not configured', 503);
  const refs = await collectReferences({ query });
  const graceMs = GRACE_HOURS * 3600e3;
  const deleted = [], skipped = [];
  const targets = [];
  if (ids.length) {
    const rows = (await query('SELECT * FROM media_assets WHERE id = ANY($1)', [ids])).rows;
    for (const r of rows) targets.push({ id: r.id, url: r.url, created_at: r.created_at, status: r.lifecycle_status });
    for (const id of ids) if (!rows.some(r => Number(r.id) === id)) skipped.push({ id, why: 'not found' });
  }
  for (const key of keys) targets.push({ key, url: `${c.publicUrl}/${key}`, created_at: null, status: 'unregistered' });
  for (const t of targets) {
    const url = MU.canonical(t.url);
    // Safety re-check at delete time: a file referenced by any live document
    // is never deleted, whatever the earlier report said.
    if (refs.has(url)) { skipped.push({ url, why: 'referenced by a live document' }); continue; }
    if (t.status === 'deleted') { skipped.push({ url, why: 'already deleted' }); continue; }
    if (t.created_at && Date.now() - new Date(t.created_at) <= graceMs && x.force !== true) {
      skipped.push({ url, why: `inside the ${GRACE_HOURS}h grace period` }); continue;
    }
    const key = t.key || url.slice(c.publicUrl.length + 1);
    if (!key.startsWith(c.prefix + '/') || key.includes('..')) { skipped.push({ url, why: 'outside the Hub folder' }); continue; }
    await S.deleteObject(key);
    await tx(async (db) => {
      if (t.id) await db.query("UPDATE media_assets SET lifecycle_status='deleted', deleted_at=now(), deleted_by=$2 WHERE id=$1", [t.id, actor.label]);
      await audit(db, actor, 'media.delete_orphan', { entityType: 'media_asset', entityId: t.id || key,
        before: { url, registered: !!t.id }, meta: { reason, forced: x.force === true } });
    });
    deleted.push(url);
  }
  return { deleted, skipped };
}

module.exports = { extractUrls, collectReferences, refresh, refreshSoon, report, deleteOrphans, GRACE_HOURS };
