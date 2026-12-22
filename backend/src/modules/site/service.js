'use strict';
/* Site pages (owner 6.28, roadmap D-22): the main site's own pages under /admin and MCP.
 * Import a static page → edit its draft → private preview → publish. Every saved version is kept
 * (site_page_revisions, append-only); restore copies an old version back into the draft.
 * Permissions: site.read, site.write (import, edit, restore into the draft), site.publish. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { query, tx } = require('../../db/pool');
const { requirePerm, sha256 } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { HttpError } = require('../../lib/http');
const siteShell = require('../../core/site-shell');
const D = require('./doc');
const { CATALOG, SECTIONS, sectionOf } = require('./catalog');
const { getSetting } = require('../../core/settings');
const PR = require('../../core/page-redirects');

const fail = (status, msg, code) => { throw new HttpError(status, msg, code); };
const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
const PATH_RE = /^\/(ar|en)\/([a-z0-9-]+\/)*$/;
const clone = (o) => JSON.parse(JSON.stringify(o));
let gen = 1;
const cache = new Map();

function normPath(p) {
  let s = String(p || '').trim();
  try { if (/^https?:/.test(s)) s = new URL(s).pathname; } catch (_) { /* keep */ }
  if (!s.startsWith('/')) s = '/' + s;
  if (!s.endsWith('/')) s += '/';
  return s.toLowerCase();
}
const otherLang = (p) => p.replace(/^\/(ar|en)\//, (_, l) => `/${l === 'ar' ? 'en' : 'ar'}/`);
const inCatalog = (p) => CATALOG.find(c => c.path === p);

function statusOf(r) {
  if (!r) return 'not_imported';
  if (r.live_version == null) return 'draft';
  return r.version > r.live_version ? 'changed' : 'published';
}
function present(r, { withDoc = false } = {}) {
  const out = { id: Number(r.id), path: r.path, lang: r.lang, section: r.section_key, name: r.name, status: statusOf(r),
    version: r.version, live_version: r.live_version, published_at: r.published_at, published_by: r.published_by,
    updated_at: r.updated_at, updated_by: r.updated_by, url: `${siteUrl()}${r.path}` };
  if (withDoc) {
    out.doc = r.doc;
    out.blocks = (r.doc.blocks || []).map(b => ({ id: b.id, label: b.label, bytes: Buffer.byteLength(b.html) }));
  }
  return out;
}
async function findPage(db, ref, { lock = false } = {}) {
  const byId = /^\d+$/.test(String(ref));
  const { rows } = await db.query(`SELECT * FROM site_pages WHERE ${byId ? 'id=$1' : 'path=$1'}${lock ? ' FOR UPDATE' : ''}`, [byId ? Number(ref) : normPath(ref)]);
  if (!rows[0]) fail(404, `no imported site page ${ref}; list_site_pages shows every page and import_site_page brings one in`, 'not_found');
  return rows[0];
}
async function revision(db, page, kind, doc, actor, note) {
  await db.query('INSERT INTO site_page_revisions(page_id, version, kind, doc, note, actor) VALUES ($1,$2,$3,$4,$5,$6)',
    [page.id, page.version, kind, JSON.stringify(doc), note || null, actor.label || actor.id || null]);
}

/** Every page of the site by section, imported or not. */
async function listPages(actor, { section, lang } = {}) {
  requirePerm(actor, 'site.read');
  const { rows } = await query('SELECT id, path, lang, section_key, name, version, live_version, published_at, published_by, updated_at, updated_by FROM site_pages');
  const gone = new Map((await query("SELECT from_path, to_path FROM page_redirects WHERE kind='site'")).rows.map(r => [r.from_path, r.to_path]));
  const byPath = new Map(rows.map(r => [r.path, r]));
  const sections = (await query('SELECT * FROM site_sections ORDER BY position')).rows;
  const extra = rows.filter(r => !inCatalog(r.path)).map(r => ({ path: r.path, section: r.section_key, name: r.name }));
  const all = [...CATALOG, ...extra].filter(c => (!section || c.section === section) && (!lang || c.path.startsWith(`/${lang}/`)));
  const pages = all.map(c => { const r = byPath.get(c.path); const base = r ? present(r) : { path: c.path, lang: c.path.slice(1, 3), section: c.section, name: c.name, status: 'not_imported', url: `${siteUrl()}${c.path}` }; return gone.has(c.path) ? { ...base, status: gone.get(c.path) ? 'redirected' : 'gone', redirect_to: gone.get(c.path) } : base; });
  const count = (k, s) => pages.filter(p => p.section === k && (!s || p.status === s)).length;
  return {
    sections: sections.filter(s => !section || s.key === section).map(s => ({ key: s.key, name: s.name_ar, name_en: s.name_en,
      pages: count(s.key), imported: count(s.key) - count(s.key, 'not_imported'), published: count(s.key, 'published') + count(s.key, 'changed') })),
    pages,
    note: 'A page is served by the Hub only once published AND its path is routed to the Hub in nginx (docs/admin/SITE_PAGES.md). Until then the static page stays live.',
  };
}

async function getPage(actor, ref) {
  requirePerm(actor, 'site.read');
  const r = await findPage({ query }, ref);
  const out = present(r, { withDoc: true });
  out.has_draft_changes = statusOf(r) === 'changed';
  out.translation = inCatalog(otherLang(r.path)) ? otherLang(r.path) : null;
  return out;
}

async function staticHtml(p) {
  const local = path.join(__dirname, '..', '..', '..', '..', p, 'index.html');
  if (fs.existsSync(local)) return fs.readFileSync(local, 'utf8');
  const res = await fetch(`${siteUrl()}${p}`, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'NX-Hub/1.0 (site import)', accept: 'text/html' } });
  if (!res.ok) fail(502, `could not read ${p} from the live site (HTTP ${res.status})`, 'upstream');
  return res.text();
}

/** Bring a static page of the site under the Hub as a draft (replace: re-import over the draft). */
async function importPage(actor, { path: p, replace = false, note } = {}) {
  requirePerm(actor, 'site.write');
  const pth = normPath(p);
  if (!PATH_RE.test(pth)) fail(400, 'path must look like /ar/ or /en/services/grow/', 'bad_request');
  const section = (inCatalog(pth) || {}).section || sectionOf(pth);
  if (!section) fail(400, `unknown site section for ${pth}; sections: ${SECTIONS.join(', ')}`, 'bad_request');
  let doc;
  try { doc = D.fromStatic(await staticHtml(pth)); } catch (e) { if (e instanceof HttpError) throw e; fail(422, e.message, 'unprocessable'); }
  if (!doc.nav_active) doc.nav_active = null;
  const name = (inCatalog(pth) || {}).name || doc.head.title.slice(0, 90);
  return tx(async (db) => {
    const { rows } = await db.query('SELECT * FROM site_pages WHERE path=$1 FOR UPDATE', [pth]);
    let page;
    if (rows[0]) {
      if (!replace) fail(409, `${pth} is already imported (id ${rows[0].id}); pass replace:true to re-import the static page over the draft`, 'conflict');
      page = (await db.query('UPDATE site_pages SET doc=$2, version=version+1, updated_at=now(), updated_by=$3 WHERE id=$1 RETURNING *', [rows[0].id, JSON.stringify(doc), actor.label])).rows[0];
    } else {
      page = (await db.query('INSERT INTO site_pages(path, lang, section_key, name, doc, updated_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
        [pth, pth.slice(1, 3), section, name, JSON.stringify(doc), actor.label])).rows[0];
    }
    await revision(db, page, 'import', doc, actor, note || 'imported from the static site');
    await audit(db, actor, 'site.page_import', { entityType: 'site_page', entityId: String(page.id), after: { path: pth, version: page.version, blocks: doc.blocks.length } });
    return { ...present(page, { withDoc: true }), next: 'preview_site_page to compare it with the live page, update_site_page to edit, publish_site_page when approved' };
  });
}

// ---- prepared drafts shipped with the Hub image (owner 6.41) ----
// Full page documents written in the repository (backend/site-content/<lang>/<path>.json, '/ar/'
// is ar/index.json) are loaded into the draft in one call, instead of resending large HTML
// through MCP. Nothing goes live until publish_site_page.
const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x));
const CONTENT_DIR = path.join(__dirname, '..', '..', '..', 'site-content');
function contentFile(pth) {
  const rel = pth === `/${pth.slice(1, 3)}/` ? `${pth.slice(1, 3)}/index.json` : `${pth.slice(1, -1)}.json`;
  const f = path.join(CONTENT_DIR, rel);
  if (!f.startsWith(CONTENT_DIR + path.sep)) fail(400, 'bad path', 'bad_request');
  return { f, rel };
}
function listPrepared() {
  const out = [];
  const walk = (d, pre) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) walk(path.join(d, e.name), `${pre}${e.name}/`);
    else if (e.name.endsWith('.json')) out.push(e.name === 'index.json' && pre.split('/').length === 2 ? `/${pre}` : `/${pre}${e.name.slice(0, -5)}/`);
  } };
  walk(CONTENT_DIR, '');
  return out.sort();
}
async function loadPrepared(actor, { path: p, note } = {}) {
  requirePerm(actor, 'site.write');
  const pth = normPath(p);
  if (!PATH_RE.test(pth)) fail(400, 'path must look like /ar/ or /en/services/grow/', 'bad_request');
  const section = (inCatalog(pth) || {}).section || sectionOf(pth);
  if (!section) fail(400, `unknown site section for ${pth}`, 'bad_request');
  const { f, rel } = contentFile(pth);
  if (!fs.existsSync(f)) fail(404, `no prepared draft for ${pth} in this Hub build (site-content/${rel}); prepared: ${listPrepared().join(', ') || 'none'}`, 'not_found');
  let doc;
  try { doc = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { fail(422, `site-content/${rel} is not valid JSON`, 'unprocessable'); }
  if (doc.nav_active === undefined) doc.nav_active = null;
  const errs = D.validate(doc);
  if (errs.length) fail(422, 'Invalid prepared page: ' + errs.join('; '), 'unprocessable');
  const name = (inCatalog(pth) || {}).name || String(doc.head.title).slice(0, 90);
  return tx(async (db) => {
    const { rows } = await db.query('SELECT * FROM site_pages WHERE path=$1 FOR UPDATE', [pth]);
    let page;
    if (rows[0]) {
      if (stable(rows[0].doc) === stable(doc)) return { ...present(rows[0], { withDoc: false }), unchanged: true };
      page = (await db.query('UPDATE site_pages SET doc=$2, version=version+1, updated_at=now(), updated_by=$3 WHERE id=$1 RETURNING *', [rows[0].id, JSON.stringify(doc), actor.label])).rows[0];
    } else {
      page = (await db.query('INSERT INTO site_pages(path, lang, section_key, name, doc, updated_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
        [pth, pth.slice(1, 3), section, name, JSON.stringify(doc), actor.label])).rows[0];
    }
    await revision(db, page, 'save', doc, actor, note || `loaded from site-content/${rel}`);
    await audit(db, actor, 'site.page_load', { entityType: 'site_page', entityId: String(page.id), after: { path: pth, version: page.version, source: `site-content/${rel}`, blocks: doc.blocks.length } });
    return { ...present(page), blocks: doc.blocks.map(b => ({ id: b.id, bytes: Buffer.byteLength(b.html) })), next: 'preview_site_page, then publish_site_page' };
  });
}

function where(blocks, o) {
  if (o.after != null) { const i = blocks.findIndex(b => b.id === o.after); if (i < 0) fail(400, `no block ${o.after}`, 'bad_request'); return i + 1; }
  if (o.before != null) { const i = blocks.findIndex(b => b.id === o.before); if (i < 0) fail(400, `no block ${o.before}`, 'bad_request'); return i; }
  if (o.position != null) return Math.max(0, Math.min(blocks.length, Number(o.position)));
  return blocks.length;
}
function applyOps(doc, ops) {
  const blocks = doc.blocks;
  const at = (id) => { const i = blocks.findIndex(b => b.id === id); if (i < 0) fail(400, `no block ${id}`, 'bad_request'); return i; };
  for (const [n, o] of (ops || []).entries()) {
    if (!o || typeof o !== 'object') fail(400, `operations[${n}] must be an object`, 'bad_request');
    switch (o.op) {
      case 'update_block': {
        const b = blocks[at(o.id)];
        if (o.html != null) b.html = String(o.html).trim();
        if (o.label != null) b.label = String(o.label);
        if (o.new_id != null) b.id = String(o.new_id);
        break;
      }
      case 'replace_text': {
        // exact text replacement inside one block (cheap edits without resending the whole block)
        const b = blocks[at(o.id)];
        const find = String(o.find || ''); if (!find) fail(400, `operations[${n}].find is required`, 'bad_request');
        const hits = b.html.split(find).length - 1;
        if (hits === 0) fail(400, `operations[${n}]: "${find.slice(0, 60)}" not found in block ${o.id}`, 'bad_request');
        if (hits > 1 && !o.all) fail(400, `operations[${n}]: "${find.slice(0, 60)}" occurs ${hits} times in block ${o.id}; pass all:true or a longer text`, 'bad_request');
        b.html = b.html.split(find).join(String(o.replace ?? ''));
        break;
      }
      case 'add_block': {
        const b = o.block || {};
        blocks.splice(where(blocks, o), 0, { id: String(b.id || ''), label: String(b.label || ''), html: String(b.html || '').trim() });
        break;
      }
      case 'remove_block': blocks.splice(at(o.id), 1); break;
      case 'move_block': { const [b] = blocks.splice(at(o.id), 1); blocks.splice(where(blocks, o), 0, b); break; }
      case 'reorder_blocks': {
        const order = Array.isArray(o.order) ? o.order : [];
        if (order.length !== blocks.length || new Set(order).size !== order.length || order.some(id => !blocks.some(b => b.id === id))) fail(400, 'reorder_blocks.order must list every block id once', 'bad_request');
        doc.blocks = order.map(id => blocks.find(b => b.id === id));
        return applyOps(doc, ops.slice(n + 1));
      }
      default: fail(400, `operations[${n}].op must be update_block, replace_text, add_block, remove_block, move_block or reorder_blocks`, 'bad_request');
    }
  }
  return doc;
}

/** Edit the draft in one atomic call. */
async function updatePage(actor, ref, { expected_version, name, head, body_class, nav_active, scripts, styles, operations, note } = {}) {
  requirePerm(actor, 'site.write');
  return tx(async (db) => {
    const r = await findPage(db, ref, { lock: true });
    if (expected_version != null && Number(expected_version) !== r.version) fail(409, `version_conflict: the page is at version ${r.version}`, 'version_conflict');
    let doc = clone(r.doc);
    if (head && typeof head === 'object') {
      doc.head = { ...doc.head };
      for (const [k, v] of Object.entries(head)) { if (v === null) delete doc.head[k]; else doc.head[k] = v; }
    }
    if (body_class !== undefined) doc.body_class = body_class;
    if (nav_active !== undefined) doc.nav_active = nav_active;
    if (scripts !== undefined) doc.scripts = scripts;
    if (styles !== undefined) { if (styles === null || (Array.isArray(styles) && !styles.length)) delete doc.styles; else doc.styles = styles; }
    if (operations) doc = applyOps(doc, operations);
    const errs = D.validate(doc);
    if (errs.length) fail(400, 'Invalid page: ' + errs.join('; '), 'bad_request');
    const newName = name != null ? String(name).trim().slice(0, 120) || r.name : r.name;
    if (JSON.stringify(doc) === JSON.stringify(r.doc) && newName === r.name) return { ...present(r), unchanged: true };
    const page = (await db.query('UPDATE site_pages SET doc=$2, name=$3, version=version+1, updated_at=now(), updated_by=$4 WHERE id=$1 RETURNING *',
      [r.id, JSON.stringify(doc), newName, actor.label])).rows[0];
    await revision(db, page, 'save', doc, actor, note);
    await audit(db, actor, 'site.page_update', { entityType: 'site_page', entityId: String(page.id), after: { version: page.version, operations: (operations || []).map(o => `${o.op}:${o.id || (o.block && o.block.id) || ''}`), head: head ? Object.keys(head) : undefined, note } });
    return present(page, { withDoc: true });
  });
}

async function previewPage(actor, ref, { hours = 168 } = {}) {
  requirePerm(actor, 'site.read');
  return tx(async (db) => {
    const r = await findPage(db, ref);
    const token = crypto.randomBytes(24).toString('base64url');
    const exp = new Date(Date.now() + Math.min(Math.max(Number(hours) || 168, 1), 720) * 3600e3);
    await db.query('DELETE FROM site_page_previews WHERE expires_at < now()');
    await db.query('INSERT INTO site_page_previews(token_hash, page_id, expires_at, created_by) VALUES ($1,$2,$3,$4)', [sha256(token), r.id, exp, actor.label]);
    await audit(db, actor, 'site.page_preview_link', { entityType: 'site_page', entityId: String(r.id), after: { expires_at: exp.toISOString() } });
    return { preview_url: `${siteUrl()}/site/_preview/${token}`, live_url: `${siteUrl()}${r.path}`, version: r.version, expires_at: exp.toISOString(), note: 'Private and noindex; always shows the current draft.' };
  });
}

async function publishPage(actor, ref, { note } = {}) {
  requirePerm(actor, 'site.publish');
  const out = await tx(async (db) => {
    const r = await findPage(db, ref, { lock: true });
    const errs = D.validate(r.doc);
    if (errs.length) fail(400, 'Invalid page: ' + errs.join('; '), 'bad_request');
    if (r.live_version === r.version) return { ...present(r), unchanged: true };
    await PR.clear(db, r.path); // live again: no 301/410 (6.155)
    const page = (await db.query('UPDATE site_pages SET live_doc=doc, live_version=version, published_at=now(), published_by=$2 WHERE id=$1 RETURNING *', [r.id, actor.label])).rows[0];
    await revision(db, page, 'publish', page.doc, actor, note);
    await audit(db, actor, 'site.page_publish', { entityType: 'site_page', entityId: String(page.id), before: { live_version: r.live_version }, after: { live_version: page.live_version, note } });
    return present(page);
  });
  gen++; cache.clear();
  return out;
}

async function discardDraft(actor, ref) {
  requirePerm(actor, 'site.write');
  return tx(async (db) => {
    const r = await findPage(db, ref, { lock: true });
    if (r.live_version == null) fail(409, 'the page was never published; there is no live version to go back to (re-import it with replace:true instead)', 'conflict');
    if (r.version === r.live_version) return { ...present(r), unchanged: true };
    const page = (await db.query('UPDATE site_pages SET doc=live_doc, version=version+1, updated_at=now(), updated_by=$2 WHERE id=$1 RETURNING *', [r.id, actor.label])).rows[0];
    await db.query('UPDATE site_pages SET live_version=version WHERE id=$1', [r.id]);
    page.live_version = page.version;
    await revision(db, page, 'restore', page.doc, actor, 'draft discarded: back to the live version');
    await audit(db, actor, 'site.page_discard_draft', { entityType: 'site_page', entityId: String(page.id), after: { version: page.version } });
    return present(page);
  });
}

async function listRevisions(actor, ref, { limit = 30 } = {}) {
  requirePerm(actor, 'site.read');
  const r = await findPage({ query }, ref);
  const { rows } = await query('SELECT id, version, kind, note, actor, created_at FROM site_page_revisions WHERE page_id=$1 ORDER BY id DESC LIMIT $2',
    [r.id, Math.min(Math.max(Number(limit) || 30, 1), 200)]);
  return { page: present(r), revisions: rows.map(x => ({ ...x, id: Number(x.id) })) };
}

/** Copy an old revision into the draft (publish it to put it live). */
async function restoreRevision(actor, ref, { revision_id, note } = {}) {
  requirePerm(actor, 'site.write');
  return tx(async (db) => {
    const r = await findPage(db, ref, { lock: true });
    const rev = (await db.query('SELECT * FROM site_page_revisions WHERE id=$1 AND page_id=$2', [Number(revision_id), r.id])).rows[0];
    if (!rev) fail(404, `no revision ${revision_id} for this page`, 'not_found');
    const page = (await db.query('UPDATE site_pages SET doc=$2, version=version+1, updated_at=now(), updated_by=$3 WHERE id=$1 RETURNING *', [r.id, JSON.stringify(rev.doc), actor.label])).rows[0];
    await revision(db, page, 'restore', rev.doc, actor, note || `restored from revision ${rev.id} (version ${rev.version})`);
    await audit(db, actor, 'site.page_restore', { entityType: 'site_page', entityId: String(page.id), after: { from_revision: Number(rev.id), version: page.version } });
    return { ...present(page, { withDoc: true }), next: 'publish_site_page to put the restored version live' };
  });
}

// ---- archive / delete / restore (owner 6.155) ----
// Archiving takes the page offline (live version cleared) and records its
// fate in page_redirects: 301 to the owner's chosen internal alternative, or
// 410 with none. The registry is answered by the Hub before nginx can fall
// back to the static file, so even a never-imported catalog page (solutions,
// sectors, services) can be archived/deleted this way. Deleting also removes
// the imported record (owner-only, like landing pages) and any site offer.
async function removeOffer(db, actor, pth) {
  const offer = (await db.query('SELECT id FROM site_offers WHERE path=$1 FOR UPDATE', [pth])).rows[0];
  if (!offer) return;
  await db.query("UPDATE commission_rules SET status='archived', updated_at=now() WHERE site_offer_id=$1 AND status='active'", [offer.id]);
  await db.query('DELETE FROM site_offers WHERE id=$1', [offer.id]);
}
async function archivePage(actor, { path: p, redirect_to, reason } = {}) {
  requirePerm(actor, 'site.publish');
  const pth = normPath(p);
  if (!PATH_RE.test(pth)) fail(400, 'path must look like /ar/sectors/fintech/', 'bad_request');
  const out = await tx(async (db) => {
    const redirect = await PR.record(db, actor, { fromPath: pth, toPath: redirect_to, kind: 'site', reason });
    await db.query('UPDATE site_pages SET live_doc=NULL, live_version=NULL, published_at=NULL, updated_at=now(), updated_by=$2 WHERE path=$1', [pth, actor.label]);
    await removeOffer(db, actor, pth);
    await audit(db, actor, 'site.page_archive', { entityType: 'site_page', entityId: pth, after: { redirect_to: redirect.to_path, redirect_status: redirect.status, reason: reason || null } });
    return { archived: pth, redirect };
  });
  gen++; cache.clear();
  require('../landing/service').bumpCache(); require('../affiliates/page').bump();
  return out;
}
async function deletePage(actor, { path: p, confirm_path, reason, redirect_to } = {}) {
  if (!actor || !(actor.roles || []).includes('super_admin')) fail(403, 'permanent deletion is owner-only (super_admin)', 'forbidden');
  if (!reason || !String(reason).trim()) fail(400, 'a deletion reason is required (recorded in the audit log)', 'bad_request');
  const pth = normPath(p);
  if (confirm_path !== pth) fail(400, `confirmation must type the page path exactly: ${pth}`, 'bad_request');
  const out = await tx(async (db) => {
    const redirect = await PR.record(db, actor, { fromPath: pth, toPath: redirect_to, kind: 'site', reason });
    await removeOffer(db, actor, pth);
    const del = await db.query('DELETE FROM site_pages WHERE path=$1 RETURNING id', [pth]);
    await audit(db, actor, 'site.page_delete', { entityType: 'site_page', entityId: pth,
      before: { imported_id: del.rows[0] ? Number(del.rows[0].id) : null },
      meta: { reason: String(reason).trim(), redirect_to: redirect.to_path, redirect_status: redirect.status } });
    return { deleted: pth, redirect, note: 'The path keeps answering ' + (redirect.to_path ? `301 to ${redirect.to_path}` : '410') + '; the static file in the repo is overridden by the registry until restored.' };
  });
  gen++; cache.clear();
  require('../landing/service').bumpCache(); require('../affiliates/page').bump();
  return out;
}
async function restorePage(actor, { path: p } = {}) {
  requirePerm(actor, 'site.publish');
  const pth = normPath(p);
  await tx(async (db) => {
    await PR.clear(db, pth);
    await audit(db, actor, 'site.page_restore', { entityType: 'site_page', entityId: pth, after: { restored: true } });
  });
  gen++; cache.clear();
  return { restored: pth, note: 'Registry entry removed; the static page (or the imported live version, if republished) answers again.' };
}

// ---- public rendering ----
function renderDoc(r, doc, { preview = false, track = null } = {}) {
  const L = r.lang;
  const other = otherLang(r.path);
  const hasOther = !!inCatalog(other);
  const alternates = hasOther ? [{ lang: L, href: `${siteUrl()}${r.path}` }, { lang: L === 'ar' ? 'en' : 'ar', href: `${siteUrl()}${other}` },
    { lang: 'x-default', href: `${siteUrl()}${L === 'en' ? r.path : other}` }] : [];
  // Analytics: when /admin has tracking ids, the consent layer (nx-consent.js) loads them and the
  // shell's built-in GTM snippet is left out (no double tag); otherwise the shell keeps it.
  const tags = preview ? null : D.trackingFor(track);
  // the site's own GTM container (in the static shell) keeps running under the consent layer
  if (tags && tags.px && !tags.px.gtm) { const g = /GTM-[A-Z0-9]+/.exec(siteShell.chrome(L).gtmHead || ''); if (g) tags.px.gtm = g[0]; }
  const site = { ...siteShell.chrome(L, { switchTo: hasOther ? other : `/${L === 'ar' ? 'en' : 'ar'}/`, active: doc.nav_active || undefined, analytics: !preview && !(tags && tags.px) }) };
  // on the home page itself, the nav's home anchors stay in-page (#services), as on the static page
  if (r.path === `/${L}/`) site.bodyOpen = site.bodyOpen.split(`href="/${L}/#`).join('href="#');
  return D.render(doc, { lang: L, canonical: `${siteUrl()}${r.path}`, alternates, site, preview, tags });
}
/** The published page at this path, or null (then the static site answers). */
async function renderLive(p) {
  const hit = cache.get(p);
  if (hit && hit.gen === gen && Date.now() - hit.at < 60e3) return hit.html;
  const { rows } = await query('SELECT * FROM site_pages WHERE path=$1 AND live_doc IS NOT NULL', [p]);
  const html = rows[0] ? renderDoc(rows[0], rows[0].live_doc, { track: await getSetting({ query }, 'hub_pixels') }) : null;
  cache.set(p, { gen, at: Date.now(), html });
  return html;
}
async function renderPreview(token) {
  const { rows } = await query(`SELECT p.* FROM site_page_previews v JOIN site_pages p ON p.id = v.page_id
     WHERE v.token_hash=$1 AND v.expires_at > now()`, [sha256(String(token || ''))]);
  return rows[0] ? renderDoc(rows[0], rows[0].doc, { preview: true }) : null;
}

/** Settings that change every rendered page (tracking ids) drop the render cache. */
function bumpCache() { gen++; cache.clear(); }

module.exports = { bumpCache, loadPrepared, listPrepared, listPages, getPage, importPage, updatePage, previewPage, publishPage, discardDraft, listRevisions, restoreRevision, archivePage, deletePage, restorePage, renderLive, renderPreview, normPath, PATH_RE };
