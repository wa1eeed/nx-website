'use strict';
/* Campaign media registry (Spec §17, §22). Files live on R2 (bucket nx-media, public URL in core/media-url.js); the Hub
 * stores the approved URL, alt text and size. Shared by MCP and the admin panel. */
const { query, tx } = require('../../db/pool');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { FORMATS } = require('../../core/schema');
const { HttpError } = require('../../lib/http');
const L = require('../landing/service');

const KINDS = ['image', 'video', 'document'];
function dim(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, 'width/height must be positive integers', 'bad_request');
  return n;
}

async function register(actor, x = {}, source = actor.channel || 'api', opts = {}) {
  requirePerm(actor, 'media.write');
  const S = require('./storage');
  // Links on an old public address of the bucket (e.g. media.nx.sa) are stored on the current one.
  if (x.url) x = { ...x, url: S.canonicalUrl(x.url) };
  if (!x.url || !FORMATS.media(String(x.url))) throw new HttpError(400, 'url must be on the media bucket (R2) or a site /assets/ path', 'bad_request');
  if (!KINDS.includes(x.kind)) throw new HttpError(400, `kind must be one of ${KINDS.join(', ')}`, 'bad_request');
  if (x.kind === 'image' && !x.alt_ar && !x.alt_en) throw new HttpError(400, 'images need alt text', 'bad_request');
  const w = dim(x.width), h = dim(x.height);
  // A file on our bucket must exist (e.g. after a get_media_upload_url PUT); size is recorded.
  const bytes = opts.stored ? undefined : await S.objectBytes(x.url);
  if (bytes === null) throw new HttpError(400, 'that file is not on R2: upload it first (get_media_upload_url, upload_media_base64 or import_media_from_url)', 'bad_request');
  const row = await tx(async (db) => {
    const pageId = x.page ? (await L.pageRow(db, x.page)).id : null;
    const { rows } = await db.query(`INSERT INTO media_assets(url, kind, alt_ar, alt_en, width, height, page_id, source, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (url) DO UPDATE SET alt_ar=COALESCE($3, media_assets.alt_ar), alt_en=COALESCE($4, media_assets.alt_en), width=COALESCE($5, media_assets.width), height=COALESCE($6, media_assets.height), page_id=COALESCE($7, media_assets.page_id) RETURNING *`,
      [x.url, x.kind, x.alt_ar || null, x.alt_en || null, w, h, pageId, source, actor.label]);
    await audit(db, actor, 'media.register', { entityType: 'media_asset', entityId: rows[0].id, after: { url: x.url } });
    return rows[0];
  });
  if (bytes) { await query('UPDATE media_assets SET bytes=$2 WHERE id=$1', [row.id, bytes]); row.bytes = bytes; }
  return row;
}

async function list(actor, x = {}) {
  requirePerm(actor, 'landing.read');
  const args = []; let where = '';
  if (x.page) { args.push((await L.pageRow({ query }, x.page)).id); where += ` AND page_id=$${args.length}`; }
  if (x.kind) { args.push(String(x.kind)); where += ` AND kind=$${args.length}`; }
  const limit = Math.min(Math.max(parseInt(x.limit, 10) || 50, 1), 200);
  // Displayed/approved tab (owner 6.100): orphaned and deleted records live
  // in the orphan tab, never as empty cards here or in media pickers.
  const lifecycle = ['active', 'orphaned', 'deleted'].includes(x.lifecycle) ? x.lifecycle : 'active';
  args.push(lifecycle);
  const rows = (await query(`SELECT * FROM media_assets WHERE lifecycle_status=$${args.length} ${where} ORDER BY created_at DESC LIMIT ${limit}`, args)).rows;
  const MU = require('../../core/media-url');
  const usage = await require('./lifecycle').collectUsage({ query }).catch(() => new Map());
  return { items: rows.map(r => ({ ...r, usages: usage.get(MU.canonical(r.url)) || [] })) };
}

module.exports = { register, list, KINDS };
