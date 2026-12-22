'use strict';
/* Landing pages — the single business-logic layer used by the admin API, the
 * public renderer and the MCP server (Spec §20, §32: one backend, one set of rules). */
const crypto = require('crypto');
const { query, tx } = require('../../db/pool');
const { HttpError } = require('../../lib/http');
const { requirePerm, can, actorKey } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { emit } = require('../../core/events');
const { getSetting } = require('../../core/settings');
const { hash, clone } = require('../../core/util');
const { validateDoc, emptyDoc, PAGE_TYPES } = require('./doc');
const { applyOperations } = require('./operations');
const { programmaticChecks, validateReview, CATEGORIES, approvedOnly } = require('./quality');
const config = require('../../config');
const PR = require('../../core/page-redirects');

const RESERVED = new Set(['en', 'ar', '_preview', '_a', 'page', 'category', 'sitemap-xml', 'admin', 'api', 'search']);
const SETTINGS_FIELDS = ['slug', 'internal_name', 'service_name', 'page_type', 'visibility', 'indexable', 'priority', 'category', 'expires_at', 'expiry_behavior', 'expiry_redirect', 'lang'];
const LIVE_FIELDS = new Set(['slug', 'visibility', 'indexable', 'expires_at', 'expiry_behavior', 'expiry_redirect']);

const SLUG = require('./slug');
const fail = (status, msg, code) => { throw new HttpError(status, msg, code); };
const siteUrl = () => (process.env.SITE_URL || config.publicOrigin || 'https://nx.sa').replace(/\/$/, '');

// Owner 6.141: card title = service name (per-language row), never the hero
// marketing headline. Sensible default from the slug when none is given.
function defaultServiceName(slug, lang, internalName) {
  const s = String(slug || '');
  const known = [
    [/(zatca|fatoora)/, 'الربط مع الفوترة الإلكترونية وZATCA', 'ZATCA e-invoicing integration'],
    [/due-diligence/, 'الفحص نافي الجهالة Due Diligence', 'Due Diligence readiness'],
    [/(technology-partner|smart-website|digital-entity|corporate-website)/, 'تأسيس الكيان الرقمي ومواقع الشركات', 'Digital entity & corporate websites'],
    [/(booking|clinic|salon|appointment)/, 'نظام الحجوزات والمواعيد', 'Booking & appointments system'],
  ];
  for (const [re, ar, en] of known) if (re.test(s)) return lang === 'en' ? en : ar;
  return String(internalName || s).slice(0, 120);
}
const cleanServiceName = (v, slug, lang, internalName) =>
  (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : defaultServiceName(slug, lang, internalName));

// ---- render cache (invalidated by every write) ----
let cacheGen = 0;
const bumpCache = () => { cacheGen++; };
const cacheGeneration = () => cacheGen;

function checkSlug(slug) {
  if (typeof slug !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 80) fail(400, 'slug must be lowercase words joined by hyphens (max 80)', 'bad_request');
  if (RESERVED.has(slug)) fail(400, `slug "${slug}" is reserved`, 'bad_request');
  return slug;
}
function checkDoc(doc) {
  const errs = validateDoc(doc);
  if (errs.length) throw Object.assign(new HttpError(422, `Invalid page document: ${errs.slice(0, 12).join('; ')}`, 'invalid_document'), { details: errs });
}

async function categoryId(db, slug) {
  if (slug == null || slug === '') return null;
  const r = await db.query('SELECT id FROM landing_categories WHERE slug=$1', [slug]);
  if (!r.rows[0]) fail(400, `unknown category "${slug}" (manage_campaign_categories to add it)`, 'bad_request');
  return r.rows[0].id;
}

async function pageRow(db, ref, { lock = false } = {}) {
  const byId = /^[0-9]+$/.test(String(ref));
  const { rows } = await db.query(`SELECT * FROM landing_pages WHERE ${byId ? 'id' : 'slug'} = $1 ${lock ? 'FOR UPDATE' : ''}`, [byId ? Number(ref) : String(ref)]);
  if (!rows[0]) fail(404, `landing page "${ref}" not found`, 'not_found');
  return rows[0];
}

async function nextRev(db, pageId) {
  const { rows } = await db.query('SELECT COALESCE(MAX(rev_no),0)+1 AS n FROM landing_page_revisions WHERE page_id=$1', [pageId]);
  return rows[0].n;
}
async function addRevision(db, page, reason, actor, note) {
  const n = await nextRev(db, page.id);
  await db.query(`INSERT INTO landing_page_revisions(page_id, rev_no, reason, snapshot, note, created_by) VALUES ($1,$2,$3,$4,$5,$6)`,
    [page.id, n, reason, { doc: page.doc, settings: settingsOf(page) }, note || null, actor.label]);
  return n;
}
const settingsOf = (p) => ({ slug: p.slug, lang: p.lang, page_type: p.page_type, internal_name: p.internal_name, service_name: p.service_name || null, visibility: p.visibility,
  indexable: p.indexable, category_id: p.category_id, expires_at: p.expires_at, expiry_behavior: p.expiry_behavior });

function urls(p) {
  return { url: `${siteUrl()}/landing/${p.slug}/`, hub_url: `${siteUrl()}${p.lang === 'en' ? '/landing/en/' : '/landing/'}` };
}
function present(p, { full = true } = {}) {
  const out = {
    id: Number(p.id), slug: p.slug, lang: p.lang, page_type: p.page_type, internal_name: p.internal_name, service_name: p.service_name || defaultServiceName(p.slug, p.lang, p.internal_name), status: p.status,
    visibility: p.visibility, indexable: p.indexable, featured: p.featured, featured_rank: p.featured_rank, priority: p.priority,
    category_id: p.category_id == null ? null : Number(p.category_id), translation_group: p.translation_group, version: p.version,
    publish_at: p.publish_at, published_at: p.published_at, expires_at: p.expires_at, expiry_behavior: p.expiry_behavior,
    has_unpublished_changes: p.published_snapshot ? hash(p.published_snapshot) !== hash(p.doc) : p.status !== 'draft' ? false : null,
    published_revision_no: p.published_revision_no, updated_at: p.updated_at, campaign_key: SLUG.campaignKey(p), ...urls(p),
    first_published_at: p.first_published_at || null,
    // AR/EN pair (owner: every landing page ships both languages). pair is filled by
    // getPage/listPages/publishPage; pair_slug is the slug the other language should have.
    pair_slug: SLUG.pairSlug(p, p.lang === 'ar' ? 'en' : 'ar'),
    ...(p._pair !== undefined ? { pair: p._pair, pair_missing: !p._pair } : {}),
  };
  if (full) out.doc = p.doc;
  else out.title = out.service_name;
  return out;
}

// ---------- AR/EN pair ----------
// The pair is the other-language page in the same translation group, or (for pages
// created independently) the page holding the expected pair slug (<key> / <key>-en).
// Archived pages do not count: an archived translation is not a pair.
async function pairOf(db, page) {
  const other = page.lang === 'ar' ? 'en' : 'ar';
  const want = SLUG.pairSlug(page, other);
  const { rows } = await db.query(
    `SELECT id, slug, lang, status FROM landing_pages
      WHERE id<>$1 AND lang=$2 AND status<>'archived' AND (translation_group=$3 OR slug=$4)
      ORDER BY (translation_group=$3) DESC, id LIMIT 1`, [page.id, other, page.translation_group, want]);
  const r = rows[0];
  return r ? { id: Number(r.id), slug: r.slug, lang: r.lang, status: r.status } : null;
}
const pairMissingText = (page) => page.lang === 'ar'
  ? `This Arabic page has no English pair. Create the English version first (expected slug "${SLUG.pairSlug(page, 'en')}", linked with translation_of), or publish with pair_override_reason and the reason is recorded.`
  : `This English page has no Arabic pair. Create the Arabic version first (expected slug "${SLUG.pairSlug(page, 'ar')}", linked with translation_of), or publish with pair_override_reason and the reason is recorded.`;

// ---------- reads ----------
async function getPage(actor, ref) {
  requirePerm(actor, 'landing.read');
  const page = await pageRow({ query }, ref);
  page._pair = await pairOf({ query }, page);
  return present(page);
}

async function listPages(actor, f = {}) {
  requirePerm(actor, 'landing.read');
  const where = []; const args = [];
  const add = (sql, v) => { args.push(v); where.push(sql.replace('?', `$${args.length}`)); };
  if (f.status) add('status = ?', f.status);
  if (f.lang) add('lang = ?', f.lang);
  if (f.visibility) add('visibility = ?', f.visibility);
  if (f.featured != null && f.featured !== '') add('featured = ?', f.featured === true || f.featured === 'true' || f.featured === 1 || f.featured === '1');
  if (f.page_type) add('page_type = ?', f.page_type);
  if (f.category) add('category_id = (SELECT id FROM landing_categories WHERE slug = ?)', f.category);
  if (f.q) add(`(slug ILIKE ? OR service_name ILIKE $${args.length + 1} OR internal_name ILIKE $${args.length + 1} OR doc::text ILIKE $${args.length + 1})`, `%${String(f.q).slice(0, 80)}%`);
  const limit = Math.min(Math.max(parseInt(f.limit || 25, 10), 1), 100);
  const offset = Math.max(parseInt(f.offset || 0, 10), 0);
  const sql = `SELECT *, count(*) OVER() AS total FROM landing_pages ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY updated_at DESC LIMIT ${limit} OFFSET ${offset}`;
  const { rows } = await query(sql, args);
  const total = rows[0] ? Number(rows[0].total) : 0;
  // Pair status for the list badge: one extra scan, matched by group or pair slug.
  const all = (await query(`SELECT id, slug, lang, status, translation_group FROM landing_pages WHERE status<>'archived'`)).rows;
  for (const r of rows) {
    const other = r.lang === 'ar' ? 'en' : 'ar';
    const want = SLUG.pairSlug(r, other);
    const m = all.find(x => Number(x.id) !== Number(r.id) && x.lang === other && x.translation_group === r.translation_group)
      || all.find(x => Number(x.id) !== Number(r.id) && x.lang === other && x.slug === want);
    r._pair = m ? { id: Number(m.id), slug: m.slug, lang: m.lang, status: m.status } : null;
  }
  return { total, limit, offset, next_offset: offset + rows.length < total ? offset + rows.length : null, items: rows.map(r => present(r, { full: false })) };
}

// ---------- writes ----------
async function withIdempotency(actor, op, key, fn) {
  if (!key) return fn();
  const k = String(key).slice(0, 120);
  const prev = await query('SELECT response FROM idempotency_keys WHERE actor_key=$1 AND operation=$2 AND key=$3', [actorKey(actor), op, k]);
  if (prev.rows[0]) return { ...prev.rows[0].response, idempotent_replay: true };
  const out = await fn();
  await query('INSERT INTO idempotency_keys(key, actor_key, operation, response) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [k, actorKey(actor), op, out]);
  return out;
}

async function createPage(actor, input = {}) {
  requirePerm(actor, 'landing.write');
  return withIdempotency(actor, 'create_landing_page', input.idempotency_key, () => tx(async (db) => {
    if (!['ar', 'en'].includes(input.lang)) fail(400, 'lang must be "ar" or "en"', 'bad_request');
    // Campaign URL rule (owner 6.22): a translation takes the pair slug (<key> / <key>-en); otherwise the
    // slug comes from the input, or from the English primary keyword / internal name.
    const source = input.translation_of ? await pageRow(db, input.translation_of) : null;
    let wanted = input.slug;
    if (!wanted && source) wanted = SLUG.pairSlug(source, input.lang);
    if (!wanted) wanted = SLUG.slugify(((input.doc || {}).seo || {}).primary_keyword) || SLUG.slugify(input.internal_name);
    if (!wanted) fail(400, 'slug is required: 2 to 5 English keywords from the campaign title, e.g. zatca-fatoora-integration', 'bad_request');
    const slug = checkSlug(wanted);
    if (!PAGE_TYPES.includes(input.page_type)) fail(400, `page_type must be one of ${PAGE_TYPES.join(', ')}`, 'bad_request');
    if (!input.internal_name) fail(400, 'internal_name is required', 'bad_request');
    const taken = await db.query('SELECT 1 FROM landing_pages WHERE slug=$1 UNION SELECT 1 FROM landing_redirects WHERE from_slug=$1', [slug]);
    if (taken.rows[0]) fail(409, `slug "${slug}" is already used`, 'conflict');
    const doc = { ...emptyDoc(), ...(input.doc || {}) };
    checkDoc(doc);
    let group = null;
    if (source) {
      const src = source;
      if (src.lang === input.lang) fail(400, 'a translation must be in the other language', 'bad_request');
      group = src.translation_group;
    }
    const { rows } = await db.query(
      `INSERT INTO landing_pages(slug, lang, page_type, internal_name, service_name, visibility, indexable, priority, category_id, doc,
         expires_at, expiry_behavior, created_by, updated_by${group ? ', translation_group' : ''})
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13${group ? ',$14' : ''}) RETURNING *`,
      [slug, input.lang, input.page_type, String(input.internal_name).slice(0, 160), cleanServiceName(input.service_name, slug, input.lang, input.internal_name), input.visibility === 'unlisted' ? 'unlisted' : 'public',
        input.indexable !== false, parseInt(input.priority || 0, 10), await categoryId(db, input.category), doc,
        input.expires_at || null, input.expiry_behavior || 'unlist_and_notice', actor.label, ...(group ? [group] : [])]);
    const page = rows[0];
    await addRevision(db, page, 'create', actor);
    if (Array.isArray(input.product_ids)) for (const pid of input.product_ids) await db.query('INSERT INTO landing_page_products VALUES ($1,$2) ON CONFLICT DO NOTHING', [page.id, pid]);
    await audit(db, actor, 'landing_page.create', { entityType: 'landing_page', entityId: page.id, after: { slug, lang: page.lang } });
    await emit(db, 'landing_page.created', { aggregateType: 'landing_page', aggregateId: page.id, payload: { slug } });
    bumpCache();
    return present(page);
  }));
}

/** update: { expected_version?, settings?: {...}, operations?: [...], doc?: full replacement } */
async function updatePage(actor, ref, input = {}) {
  requirePerm(actor, 'landing.write');
  const out = await tx(async (db) => {
    const page = await pageRow(db, ref, { lock: true });
    if (input.expected_version != null && Number(input.expected_version) !== page.version) {
      fail(409, `version conflict: page is at version ${page.version}, you edited ${input.expected_version}. Re-read it and retry.`, 'version_conflict');
    }
    if (page.status === 'archived') fail(409, 'archived pages are read-only; duplicate or restore it first', 'conflict');
    const before = { settings: settingsOf(page) };
    let doc = page.doc;
    if (input.doc) doc = { ...emptyDoc(), ...input.doc };
    if (input.operations) doc = applyOperations(doc, input.operations);
    checkDoc(doc);

    const s = input.settings || {};
    for (const k of Object.keys(s)) if (!SETTINGS_FIELDS.includes(k)) fail(400, `unknown setting "${k}"`, 'bad_request');
    if (['published', 'scheduled'].includes(page.status) && Object.keys(s).some(k => LIVE_FIELDS.has(k))) requirePerm(actor, 'landing.publish');
    const next = { ...page, doc };
    if (s.slug && s.slug !== page.slug) {
      checkSlug(s.slug);
      const taken = await db.query('SELECT 1 FROM landing_pages WHERE slug=$1 UNION SELECT 1 FROM landing_redirects WHERE from_slug=$1 AND page_id<>$2', [s.slug, page.id]);
      if (taken.rows[0]) fail(409, `slug "${s.slug}" is already used`, 'conflict');
      if (page.first_published_at) await db.query('INSERT INTO landing_redirects(from_slug, page_id) VALUES ($1,$2) ON CONFLICT (from_slug) DO UPDATE SET page_id=EXCLUDED.page_id', [page.slug, page.id]);
      await db.query('DELETE FROM landing_redirects WHERE from_slug=$1', [s.slug]);
      next.slug = s.slug;
    }
    if (s.lang && s.lang !== page.lang) fail(400, 'language cannot change; create a translation instead', 'bad_request');
    if (s.page_type) { if (!PAGE_TYPES.includes(s.page_type)) fail(400, 'invalid page_type', 'bad_request'); next.page_type = s.page_type; }
    if (s.internal_name) next.internal_name = String(s.internal_name).slice(0, 160);
    if (s.service_name !== undefined) next.service_name = cleanServiceName(s.service_name, next.slug, page.lang, next.internal_name);
    if (s.visibility) { if (!['public', 'unlisted'].includes(s.visibility)) fail(400, 'visibility must be public or unlisted', 'bad_request'); next.visibility = s.visibility; }
    if (s.indexable != null) next.indexable = !!s.indexable;
    if (s.priority != null) next.priority = parseInt(s.priority, 10) || 0;
    if (s.category !== undefined) next.category_id = await categoryId(db, s.category);
    if (s.expires_at !== undefined) next.expires_at = s.expires_at || null;
    if (s.expiry_behavior) { if (!['unlist_and_notice', 'redirect', 'archive'].includes(s.expiry_behavior)) fail(400, 'invalid expiry_behavior', 'bad_request'); next.expiry_behavior = s.expiry_behavior; }
    if (s.expiry_redirect !== undefined) next.expiry_redirect = s.expiry_redirect || null;
    if (next.expiry_behavior === 'redirect' && next.expiry_redirect && !/^\/(?!\/)/.test(next.expiry_redirect)) fail(400, 'expiry_redirect must be a site path', 'bad_request');
    if (next.status === 'expired' && next.expires_at && new Date(next.expires_at) > new Date()) next.status = 'published';

    // Owner 6.143: offer-card fields are live metadata, not page content.
    // service_name/category/priority/visibility are columns read directly by
    // the offers hub and marketer portal; the card/affiliate/summary blocks
    // live in the document, so on a published page they are synced into the
    // published snapshot on save — editing them in admin reflects on both
    // offer surfaces immediately, without republishing (and without leaking
    // draft sections/SEO, which still wait for publish).
    let snapshot = page.published_snapshot;
    if (snapshot && ['published', 'expired'].includes(next.status)) {
      snapshot = { ...snapshot, card: doc.card || {}, affiliate: doc.affiliate || {} };
      if (doc.summary !== undefined) snapshot.summary = doc.summary; else delete snapshot.summary;
    }
    const { rows } = await db.query(
      `UPDATE landing_pages SET slug=$2, page_type=$3, internal_name=$4, service_name=$5, visibility=$6, indexable=$7, priority=$8, category_id=$9,
         expires_at=$10, expiry_behavior=$11, expiry_redirect=$12, doc=$13, status=$14, published_snapshot=$16, version=version+1, updated_by=$15, updated_at=now()
       WHERE id=$1 RETURNING *`,
      [page.id, next.slug, next.page_type, next.internal_name, next.service_name || cleanServiceName(null, next.slug, page.lang, next.internal_name), next.visibility, next.indexable, next.priority, next.category_id,
        next.expires_at, next.expiry_behavior, next.expiry_redirect, doc, next.status, actor.label, snapshot]);
    const saved = rows[0];
    const rev = await addRevision(db, saved, 'save', actor, input.note);
    await audit(db, actor, 'landing_page.update', { entityType: 'landing_page', entityId: page.id, before, after: { settings: settingsOf(saved), revision: rev }, meta: { operations: (input.operations || []).map(o => o.op) } });
    await emit(db, 'landing_page.updated', { aggregateType: 'landing_page', aggregateId: page.id, payload: { slug: saved.slug, version: saved.version } });
    bumpCache();
    return present(saved);
  });
  // Media lifecycle (6.99): media replaced/removed by this edit becomes an
  // orphan candidate; deletion stays owner-confirmed in /admin.
  require('../media/lifecycle').refreshSoon('landing update');
  return out;
}

async function duplicatePage(actor, ref, { slug, internal_name, lang } = {}) {
  requirePerm(actor, 'landing.write');
  const src = await pageRow({ query }, ref);
  const out = await createPage(actor, { slug, lang: lang || src.lang, page_type: src.page_type, internal_name: internal_name || `${src.internal_name} (copy)`, service_name: (!lang || lang === src.lang) ? src.service_name : undefined,
    visibility: src.visibility, indexable: src.indexable, doc: clone(src.doc), translation_of: lang && lang !== src.lang ? src.id : undefined });
  await tx(async (db) => audit(db, actor, 'landing_page.duplicate', { entityType: 'landing_page', entityId: out.id, meta: { from: Number(src.id) } }));
  return out;
}

// Scaffold the missing other-language version as a linked draft: same structure and
// metadata, language flipped, pair slug, title marked as needing translation. The
// copy is a starting point only; it still needs translation, review and its own publish.
async function createPairDraft(actor, ref) {
  requirePerm(actor, 'landing.write');
  const src = await pageRow({ query }, ref);
  const existing = await pairOf({ query }, src);
  if (existing) fail(409, `the ${existing.lang} pair already exists: /landing/${existing.slug}/ (${existing.status})`, 'pair_exists');
  const other = src.lang === 'ar' ? 'en' : 'ar';
  const slug = SLUG.pairSlug(src, other);
  if (slug === src.slug) fail(409, `this English page must first be renamed to "${src.slug}-en" so the Arabic pair can take "${src.slug}"`, 'pair_slug_conflict');
  const doc = clone(src.doc);
  if (doc.seo && doc.seo.title) doc.seo = { ...doc.seo, title: `[يحتاج ترجمة] ${doc.seo.title}` };
  const cat = src.category_id ? (await query('SELECT slug FROM landing_categories WHERE id=$1', [src.category_id])).rows[0] : null;
  const products = (await query('SELECT product_id FROM landing_page_products WHERE page_id=$1', [src.id])).rows.map(r => r.product_id);
  const out = await createPage(actor, { slug, lang: other, page_type: src.page_type,
    internal_name: `${src.internal_name} — ${other === 'en' ? 'النسخة الإنجليزية' : 'النسخة العربية'} (يحتاج ترجمة)`.slice(0, 160),
    visibility: src.visibility, indexable: src.indexable, priority: src.priority,
    category: cat ? cat.slug : undefined, doc, translation_of: src.id, product_ids: products });
  await tx(async (db) => audit(db, actor, 'landing_page.create_pair_draft', { entityType: 'landing_page', entityId: out.id, meta: { from: Number(src.id), from_slug: src.slug } }));
  return { ...out, pair: { id: Number(src.id), slug: src.slug, lang: src.lang, status: src.status }, pair_missing: false };
}

// ---------- knowledge / context for checks and rendering ----------
function knowledgeKeys(doc) {
  const keys = new Set();
  for (const s of doc.sections || []) {
    for (const i of (s.props && s.props.items) || []) if (i && i.source) keys.add(i.source);
  }
  return [...keys];
}
async function knowledgeMap(db, doc) {
  const keys = knowledgeKeys(doc);
  if (!keys.length) return new Map();
  const { rows } = await db.query('SELECT key, kind, title, data, status FROM knowledge_entries WHERE key = ANY($1)', [keys]);
  return new Map(rows.map(r => [r.key, r]));
}
async function renderContext(db, page, doc, extra = {}) {
  const all = await knowledgeMap(db, doc);
  const translations = (await db.query(
    `SELECT slug, lang FROM landing_pages WHERE translation_group=$1 AND id<>$2 AND status='published' AND indexable`, [page.translation_group, page.id])).rows;
  const formKeys = [...new Set((doc.sections || []).filter(s => s.type === 'lead_form' && s.props && s.props.form_key).map(s => s.props.form_key))];
  const forms = await require('../forms/service').formsByKeys(db, formKeys);
  const formStd = (await require('../guide/service').liveBlocks()).form; // request form standard (owner 6.61)
  const priceKeys = [...new Set((doc.sections || []).filter(s => s.type === 'pricing' && s.props && s.props.service).map(s => s.props.service))];
  const pricing = await require('../pricing/service').liveMap(db, priceKeys); // owner 6.71: live packages only
  const socialImageUrl = doc && doc.social && doc.social.image;
  const socialImage = socialImageUrl
    ? (await db.query('SELECT url, width, height, bytes FROM media_assets WHERE url=$1', [socialImageUrl])).rows[0] || null
    : null;
  return { formStd, siteUrl: siteUrl(), lang: page.lang, knowledge: approvedOnly(all), knowledgeAll: all, pricing, contact: await getSetting(db, 'hub_contact'), translations,
    pixels: await getSetting(db, 'hub_pixels'), forms, pageId: Number(page.id), pagePath: `/landing/${page.slug}/`, socialImage, ...extra };
}

async function qualityReport(db, page, doc = page.doc) {
  const ctx = await renderContext(db, page, doc);
  ctx.slugPeers = (await db.query(`SELECT slug, lang FROM landing_pages WHERE translation_group=$1 AND id<>$2 AND status<>'archived'`, [page.translation_group, page.id])).rows;
  ctx.publishedSlugs = new Set((await db.query(`SELECT slug FROM landing_pages WHERE status='published'`)).rows.map(r => r.slug));
  ctx.otherKeywords = new Map((await db.query(
    `SELECT lower(trim(doc->'seo'->>'primary_keyword')) AS k, slug FROM landing_pages
      WHERE id<>$1 AND status IN ('published','scheduled') AND doc->'seo'->>'primary_keyword' IS NOT NULL`, [page.id])).rows.map(r => [r.k, r.slug]));
  const mediaUrls = [...new Set([doc.social && doc.social.image, doc.card && doc.card.cover].filter(Boolean))];
  ctx.mediaByUrl = new Map(mediaUrls.length
    ? (await db.query('SELECT url, width, height, bytes FROM media_assets WHERE url = ANY($1)', [mediaUrls])).rows.map(r => [r.url, r])
    : []);
  const checks = programmaticChecks(page, doc, ctx);
  const pair = await pairOf(db, page);
  const docHash = hash(doc);
  const review = (await db.query(`SELECT * FROM landing_quality_reviews WHERE page_id=$1 AND doc_hash=$2 ORDER BY created_at DESC LIMIT 1`, [page.id, docHash])).rows[0];
  const threshold = (await getSetting(db, 'hub_quality')).threshold;
  const critical = [...checks.blocking.map(b => b.message), ...(review ? review.critical_issues : [])];
  const readiness = critical.length ? 'blocked' : !review ? 'needs_editorial_review' : review.total < threshold ? 'below_threshold' : 'ready';
  return {
    page_id: Number(page.id), doc_hash: docHash, threshold,
    overall_quality_score: review ? review.total : null,
    category_scores: review ? review.scores : null, category_max: CATEGORIES,
    critical_issues: critical,
    pair, pair_missing: !pair, pair_slug: SLUG.pairSlug(page, page.lang === 'ar' ? 'en' : 'ar'),
    improvement_opportunities: [...(pair ? [] : [pairMissingText(page)]), ...checks.warnings.map(w => w.message), ...(review ? review.improvements : [])],
    recommended_changes: review ? review.recommended_changes : [],
    validation_results: { blocking: checks.blocking, warnings: checks.warnings, passed_count: checks.passed.length },
    editorial_review: review ? { id: Number(review.id), reviewer: review.reviewer, at: review.created_at } : null,
    publishing_readiness: readiness,
    note: 'The score is an internal quality indicator, not a conversion-rate guarantee.',
  };
}

async function validatePage(actor, ref) {
  requirePerm(actor, 'landing.read');
  return tx(async (db) => qualityReport(db, await pageRow(db, ref)));
}

async function submitQualityReview(actor, ref, input = {}) {
  requirePerm(actor, 'landing.write');
  const { errs, total } = validateReview(input);
  if (errs.length) fail(400, errs.join('; '), 'bad_request');
  return tx(async (db) => {
    const page = await pageRow(db, ref);
    const arr = (v) => (Array.isArray(v) ? v.map(x => String(x).slice(0, 500)).slice(0, 30) : []);
    await db.query(`INSERT INTO landing_quality_reviews(page_id, doc_hash, scores, total, critical_issues, improvements, recommended_changes, reviewer)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [page.id, hash(page.doc), input.scores, total, JSON.stringify(arr(input.critical_issues)),
      JSON.stringify(arr(input.improvements)), JSON.stringify(arr(input.recommended_changes)), actor.label]);
    await audit(db, actor, 'landing_page.quality_review', { entityType: 'landing_page', entityId: page.id, after: { total } });
    return qualityReport(db, page);
  });
}

// ---------- lifecycle ----------
async function publishPage(actor, ref, { publish_at, override_reason, pair_override_reason } = {}) {
  requirePerm(actor, 'landing.publish');
  const out = await tx(async (db) => {
    const page = await pageRow(db, ref, { lock: true });
    if (page.status === 'archived') fail(409, 'archived pages must be restored before publishing', 'conflict');
    await PR.clear(db, `/landing/${page.slug}/`); // live again: no 301/410 (6.155)
    const report = await qualityReport(db, page);
    if (report.publishing_readiness === 'blocked') {
      throw Object.assign(new HttpError(422, `Publishing blocked by the quality gate: ${report.critical_issues.slice(0, 6).join(' | ')}`, 'quality_gate_blocked'), { details: report });
    }
    if (report.publishing_readiness === 'needs_editorial_review') fail(422, 'Submit an editorial quality review for the current version first (submit_quality_review).', 'quality_review_required');
    if (report.publishing_readiness === 'below_threshold' && !override_reason) {
      fail(422, `Editorial score ${report.overall_quality_score} is below the ${report.threshold} target. Improve the page, or publish with an override_reason (recorded in the audit log).`, 'below_threshold');
    }
    if (page.expires_at && new Date(page.expires_at) <= new Date()) fail(409, 'expires_at is in the past; extend it first', 'conflict');
    // AR/EN pair enforcement: a page going live for the first time (publish or
    // schedule) must already have its other-language pair, at least as a draft, so a
    // single-language campaign cannot recur by omission. An intentional exception
    // needs pair_override_reason, recorded in the audit log. A page that has been
    // published before is never blocked (existing single-language pages keep working);
    // it republishes with a pair_warning instead.
    const pair = await pairOf(db, page);
    const pairReason = String(pair_override_reason || '').trim().slice(0, 500);
    let pairWarning = null;
    if (!pair && !page.first_published_at && !pairReason) {
      throw Object.assign(new HttpError(422, pairMissingText(page), 'pair_missing'),
        { details: { missing_lang: page.lang === 'ar' ? 'en' : 'ar', expected_slug: SLUG.pairSlug(page, page.lang === 'ar' ? 'en' : 'ar') } });
    }
    if (!pair && page.first_published_at) pairWarning = pairMissingText(page);
    const when = publish_at ? new Date(publish_at) : null;
    if (publish_at && Number.isNaN(when.getTime())) fail(400, 'invalid publish_at', 'bad_request');
    const scheduled = when && when > new Date(Date.now() + 30e3);
    let rows;
    if (scheduled) {
      ({ rows } = await db.query(`UPDATE landing_pages SET status=CASE WHEN status='published' THEN status ELSE 'scheduled' END, publish_at=$2, version=version+1, updated_at=now(), updated_by=$3 WHERE id=$1 RETURNING *`, [page.id, when, actor.label]));
    } else {
      ({ rows } = await db.query(
        `UPDATE landing_pages SET status='published', published_snapshot=doc, publish_at=NULL, published_at=now(),
           first_published_at=COALESCE(first_published_at, now()), version=version+1, updated_at=now(), updated_by=$2 WHERE id=$1 RETURNING *`,
        [page.id, actor.label]));
    }
    const saved = rows[0];
    const notes = [scheduled ? `scheduled for ${when.toISOString()}` : null, override_reason ? `override: ${override_reason}` : null,
      !pair && pairReason ? `pair override: ${pairReason}` : null].filter(Boolean);
    const rev = await addRevision(db, saved, 'publish', actor, notes.length ? notes.join('; ') : null);
    if (!scheduled) await db.query('UPDATE landing_pages SET published_revision_no=$2 WHERE id=$1', [page.id, rev]);
    // a page already live keeps serving its current snapshot until publish_at
    else await db.query('UPDATE landing_pages SET scheduled_revision_no=$2 WHERE id=$1', [page.id, rev]);
    await audit(db, actor, scheduled ? 'landing_page.schedule' : 'landing_page.publish', { entityType: 'landing_page', entityId: page.id,
      after: { revision: rev, score: report.overall_quality_score, publish_at: scheduled ? when : null },
      meta: { ...(override_reason ? { override_reason } : {}), ...(!pair && pairReason ? { pair_override_reason: pairReason, pair_missing_slug: SLUG.pairSlug(page, page.lang === 'ar' ? 'en' : 'ar') } : {}),
        ...(pairWarning ? { pair_warning: true, pair_missing_slug: SLUG.pairSlug(page, page.lang === 'ar' ? 'en' : 'ar') } : {}) } });
    if (!scheduled) await emit(db, 'landing_page.published', { aggregateType: 'landing_page', aggregateId: page.id, payload: { slug: saved.slug, revision: rev } });
    bumpCache();
    return { ...present({ ...saved, _pair: pair, published_revision_no: scheduled ? saved.published_revision_no : rev }),
      quality: { score: report.overall_quality_score, readiness: report.publishing_readiness }, ...(pairWarning ? { pair_warning: pairWarning } : {}) };
  });
  // Approval cleanup (6.99): on publish, trial media not in the approved
  // version becomes an orphan candidate for owner-confirmed deletion.
  require('../media/lifecycle').refreshSoon('landing publish');
  return out;
}

async function setStatus(actor, ref, to, { reason, redirect_to } = {}) {
  requirePerm(actor, 'landing.publish');
  return tx(async (db) => {
    const page = await pageRow(db, ref, { lock: true });
    const allowed = { draft: ['published', 'scheduled', 'expired'], archived: ['draft', 'published', 'scheduled', 'expired'] };
    if (to === 'restore') {
      if (page.status !== 'archived') fail(409, 'only archived pages can be restored', 'conflict');
    } else if (!allowed[to].includes(page.status)) fail(409, `cannot move a ${page.status} page to ${to}`, 'conflict');
    const status = to === 'restore' ? 'draft' : to;
    const { rows } = await db.query(`UPDATE landing_pages SET status=$2, publish_at=NULL, scheduled_revision_no=NULL, featured=CASE WHEN $2='archived' THEN false ELSE featured END,
      version=version+1, updated_at=now(), updated_by=$3 WHERE id=$1 RETURNING *`, [page.id, status, actor.label]);
    const action = to === 'draft' ? 'unpublish' : to === 'archived' ? 'archive' : 'restore';
    // Owner 6.155: archiving records the path's fate (301 to the chosen
    // internal alternative, else 410); restoring clears it.
    let redirect = null;
    if (to === 'archived') redirect = await PR.record(db, actor, { fromPath: `/landing/${page.slug}/`, toPath: redirect_to, kind: 'landing', reason });
    if (to === 'restore') await PR.clear(db, `/landing/${page.slug}/`);
    await audit(db, actor, `landing_page.${action}`, { entityType: 'landing_page', entityId: page.id, before: { status: page.status }, after: { status }, meta: { ...(reason ? { reason } : {}), ...(redirect ? { redirect_to: redirect.to_path, redirect_status: redirect.status } : {}) } });
    await emit(db, `landing_page.${action === 'restore' ? 'restored' : action === 'archive' ? 'archived' : 'unpublished'}`, { aggregateType: 'landing_page', aggregateId: page.id, payload: { slug: page.slug } });
    bumpCache();
    return { ...present(rows[0]), ...(redirect ? { redirect } : {}) };
  });
}
const unpublishPage = (a, r, o) => setStatus(a, r, 'draft', o);
const archivePage = (a, r, o) => setStatus(a, r, 'archived', o);
const restorePage = (a, r, o) => setStatus(a, r, 'restore', o);

// Permanent deletion (owner 6.151): super_admin (owner) only, typed slug
// confirmation and a recorded reason. A live page must be unpublished or
// archived first, so deletion is never one click from production. The row
// and its revisions/preview tokens/quality reviews/page affiliate access
// cascade away; leads, requests and tracking keep their history with the
// page link nulled (FK SET NULL), and commission rules / AI jobs are
// unlinked explicitly (their FKs have no cascade). Media files the page
// used become orphans for the normal lifecycle cleanup. Audit + event are
// written before the row goes, so the deletion itself stays on record.
async function deletePage(actor, ref, { confirm_slug, reason, redirect_to } = {}) {
  if (!actor || !(actor.roles || []).includes('super_admin')) fail(403, 'permanent deletion is owner-only (super_admin)', 'forbidden');
  if (!reason || !String(reason).trim()) fail(400, 'a deletion reason is required (recorded in the audit log)', 'bad_request');
  const out = await tx(async (db) => {
    const page = await pageRow(db, ref, { lock: true });
    if (confirm_slug !== page.slug) fail(400, `confirmation must type the page slug exactly: ${page.slug}`, 'bad_request');
    if (['published', 'scheduled'].includes(page.status)) fail(409, `cannot delete a ${page.status} page; unpublish or archive it first`, 'conflict');
    const revisions = (await db.query('SELECT count(*)::int AS n FROM landing_page_revisions WHERE page_id=$1', [page.id])).rows[0].n;
    await db.query('UPDATE commission_rules SET page_id=NULL WHERE page_id=$1', [page.id]);
    await db.query('UPDATE ai_jobs SET page_id=NULL WHERE page_id=$1', [page.id]);
    await audit(db, actor, 'landing_page.delete', { entityType: 'landing_page', entityId: page.id,
      before: { slug: page.slug, lang: page.lang, status: page.status, internal_name: page.internal_name, revisions },
      meta: { reason: String(reason).trim() } });
    await emit(db, 'landing_page.deleted', { aggregateType: 'landing_page', aggregateId: page.id, payload: { slug: page.slug, lang: page.lang } });
    // Owner 6.155: the registry row outlives the page, so the deleted path
    // keeps answering 301 (chosen alternative) or 410, never a bare 404.
    const redirect = await PR.record(db, actor, { fromPath: `/landing/${page.slug}/`, toPath: redirect_to, kind: 'landing', reason });
    await db.query('DELETE FROM landing_pages WHERE id=$1', [page.id]);
    bumpCache();
    return { deleted: page.slug, id: Number(page.id), lang: page.lang, revisions_deleted: revisions, redirect,
      note: 'Page and revisions permanently deleted. Leads/requests/tracking history kept unlinked; media files it used become orphans for lifecycle cleanup.' };
  });
  require('../media/lifecycle').refreshSoon('landing delete');
  return out;
}

async function listRevisions(actor, ref, { limit = 30 } = {}) {
  requirePerm(actor, 'landing.read');
  const page = await pageRow({ query }, ref);
  const { rows } = await query(`SELECT rev_no, reason, note, created_by, created_at, snapshot->'settings'->>'slug' AS slug,
      jsonb_array_length(COALESCE(snapshot->'doc'->'sections','[]'::jsonb)) AS sections
    FROM landing_page_revisions WHERE page_id=$1 ORDER BY rev_no DESC LIMIT $2`, [page.id, Math.min(limit, 200)]);
  return { page_id: Number(page.id), published_revision_no: page.published_revision_no, revisions: rows };
}

// Restores a revision's content into the working copy (new revision). With
// publish:true it also goes live (needs landing.publish + passes the gate).
// Leads and analytics reference the page id, so they are untouched (Spec §21).
async function rollbackPage(actor, ref, { rev_no, publish = false, override_reason, pair_override_reason } = {}) {
  requirePerm(actor, publish ? 'landing.publish' : 'landing.write');
  const res = await tx(async (db) => {
    const page = await pageRow(db, ref, { lock: true });
    const r = (await db.query('SELECT * FROM landing_page_revisions WHERE page_id=$1 AND rev_no=$2', [page.id, rev_no])).rows[0];
    if (!r) fail(404, `revision ${rev_no} not found`, 'not_found');
    checkDoc(r.snapshot.doc);
    const { rows } = await db.query(`UPDATE landing_pages SET doc=$2, version=version+1, updated_at=now(), updated_by=$3 WHERE id=$1 RETURNING *`, [page.id, r.snapshot.doc, actor.label]);
    const rev = await addRevision(db, rows[0], 'rollback', actor, `from revision ${rev_no}`);
    await audit(db, actor, 'landing_page.rollback', { entityType: 'landing_page', entityId: page.id, after: { from: rev_no, revision: rev } });
    bumpCache();
    return present(rows[0]);
  });
  if (publish) return publishPage(actor, ref, { override_reason, pair_override_reason });
  return res;
}

async function createPreviewLink(actor, ref, { hours = 168 } = {}) {
  requirePerm(actor, 'landing.read');
  return tx(async (db) => {
    const page = await pageRow(db, ref);
    const token = crypto.randomBytes(24).toString('base64url');
    const exp = new Date(Date.now() + Math.min(Math.max(hours, 1), 720) * 3600e3);
    await db.query('INSERT INTO landing_preview_tokens(token_hash, page_id, created_by, expires_at) VALUES ($1,$2,$3,$4)',
      [crypto.createHash('sha256').update(token).digest('hex'), page.id, actor.label, exp]);
    await audit(db, actor, 'landing_page.preview_link', { entityType: 'landing_page', entityId: page.id, after: { expires_at: exp } });
    return { preview_url: `${siteUrl()}/landing/_preview/${token}/`, expires_at: exp, note: 'Private, noindex, shows the current working copy.' };
  });
}

// ---------- hub & categories ----------
async function getHub(actor) {
  requirePerm(actor, 'landing.read');
  const hub = (await query('SELECT lang, content, updated_at FROM landing_hub ORDER BY lang')).rows;
  const categories = (await query('SELECT id, slug, name_ar, name_en, description_ar, description_en, sort FROM landing_categories ORDER BY sort, id')).rows;
  const featured = (await query(`SELECT id, slug, lang, featured_rank, status FROM landing_pages WHERE featured ORDER BY lang, featured_rank NULLS LAST, id`)).rows;
  return { hub, categories, featured, urls: { ar: `${siteUrl()}/landing/`, en: `${siteUrl()}/landing/en/` } };
}
const HUB_FIELDS = { eyebrow: 60, title: 110, highlight: 60, intro: 400, seo_title: 70, seo_description: 170, og_image: 500, per_page: null, cta: null };
async function updateHub(actor, lang, content = {}) {
  requirePerm(actor, 'hub.manage');
  if (!['ar', 'en'].includes(lang)) fail(400, 'lang must be ar or en', 'bad_request');
  return tx(async (db) => {
    const cur = (await db.query('SELECT content FROM landing_hub WHERE lang=$1 FOR UPDATE', [lang])).rows[0];
    const next = { ...(cur ? cur.content : {}) };
    for (const [k, v] of Object.entries(content)) {
      if (!(k in HUB_FIELDS)) fail(400, `unknown hub field "${k}"`, 'bad_request');
      if (k === 'per_page') { next.per_page = Math.min(Math.max(parseInt(v, 10) || 12, 6), 48); continue; }
      if (k === 'cta') { if (v && (!v.label || !/^\/(?!\/)/.test(v.href || ''))) fail(400, 'cta needs label and a site path href', 'bad_request'); next.cta = v || undefined; continue; }
      if (typeof v !== 'string' || /[<>]/.test(v) || [...v].length > HUB_FIELDS[k]) fail(400, `${k} must be plain text up to ${HUB_FIELDS[k]} characters`, 'bad_request');
      next[k] = v;
    }
    await db.query(`INSERT INTO landing_hub(lang, content, updated_by) VALUES ($1,$2,$3) ON CONFLICT (lang) DO UPDATE SET content=$2, updated_at=now(), updated_by=$3`, [lang, next, actor.label]);
    await audit(db, actor, 'landing_hub.update', { entityType: 'landing_hub', entityId: lang, before: cur ? cur.content : null, after: next });
    bumpCache();
    return { lang, content: next };
  });
}
async function manageCategories(actor, { action, slug, name_ar, name_en, description_ar, description_en, sort } = {}) {
  requirePerm(actor, 'hub.manage');
  return tx(async (db) => {
    if (action === 'list') return (await db.query('SELECT * FROM landing_categories ORDER BY sort, id')).rows;
    checkSlug(slug);
    if (action === 'upsert') {
      if (!name_ar || !name_en) fail(400, 'name_ar and name_en are required', 'bad_request');
      const { rows } = await db.query(`INSERT INTO landing_categories(slug, name_ar, name_en, description_ar, description_en, sort) VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (slug) DO UPDATE SET name_ar=$2, name_en=$3, description_ar=$4, description_en=$5, sort=$6 RETURNING *`,
        [slug, name_ar, name_en, description_ar || null, description_en || null, parseInt(sort || 0, 10)]);
      await audit(db, actor, 'landing_category.upsert', { entityType: 'landing_category', entityId: rows[0].id, after: rows[0] });
      bumpCache();
      return rows[0];
    }
    if (action === 'delete') {
      const r = await db.query('DELETE FROM landing_categories WHERE slug=$1 RETURNING id', [slug]);
      if (!r.rows[0]) fail(404, 'category not found', 'not_found');
      await audit(db, actor, 'landing_category.delete', { entityType: 'landing_category', entityId: r.rows[0].id, before: { slug } });
      bumpCache();
      return { deleted: slug, note: 'Pages in this category are now uncategorised.' };
    }
    fail(400, 'action must be list, upsert or delete', 'bad_request');
  });
}
async function setFeatured(actor, ref, { featured = true, rank } = {}) {
  requirePerm(actor, 'hub.manage');
  return tx(async (db) => {
    const page = await pageRow(db, ref, { lock: true });
    const { rows } = await db.query('UPDATE landing_pages SET featured=$2, featured_rank=$3, updated_at=now() WHERE id=$1 RETURNING *', [page.id, !!featured, featured ? (rank ?? page.featured_rank ?? 99) : null]);
    await audit(db, actor, 'landing_page.featured', { entityType: 'landing_page', entityId: page.id, after: { featured: !!featured, rank } });
    bumpCache();
    return present(rows[0], { full: false });
  });
}
async function reorderFeatured(actor, { lang, order } = {}) {
  requirePerm(actor, 'hub.manage');
  if (!Array.isArray(order) || !order.length) fail(400, 'order must list page ids or slugs', 'bad_request');
  return tx(async (db) => {
    let rank = 1;
    for (const ref of order) {
      const p = await pageRow(db, ref, { lock: true });
      if (lang && p.lang !== lang) fail(400, `${ref} is not a ${lang} page`, 'bad_request');
      await db.query('UPDATE landing_pages SET featured=true, featured_rank=$2 WHERE id=$1', [p.id, rank++]);
    }
    await audit(db, actor, 'landing_hub.reorder_featured', { entityType: 'landing_hub', entityId: lang || '*', after: { order } });
    bumpCache();
    return { ok: true, order };
  });
}
async function updateVisibility(actor, ref, { visibility, indexable } = {}) {
  const settings = {};
  if (visibility !== undefined) settings.visibility = visibility;
  if (indexable !== undefined) settings.indexable = indexable;
  return updatePage(actor, ref, { settings, note: 'visibility change' });
}

// ---------- scheduler (Spec §21: scheduled → published, published → expired) ----------
async function runLifecycle() {
  const changed = [];
  await tx(async (db) => {
    const due = (await db.query(`SELECT * FROM landing_pages WHERE status IN ('scheduled','published') AND publish_at IS NOT NULL AND publish_at <= now() FOR UPDATE SKIP LOCKED`)).rows;
    for (const p of due) {
      const rev = p.scheduled_revision_no;
      const snap = rev ? (await db.query('SELECT snapshot FROM landing_page_revisions WHERE page_id=$1 AND rev_no=$2', [p.id, rev])).rows[0] : null;
      const doc = snap ? snap.snapshot.doc : p.doc;
      await db.query(`UPDATE landing_pages SET status='published', published_snapshot=$2, published_revision_no=$3, scheduled_revision_no=NULL, publish_at=NULL, published_at=now(),
        first_published_at=COALESCE(first_published_at, now()), version=version+1 WHERE id=$1`, [p.id, doc, rev]);
      await audit(db, { type: 'system', id: 'scheduler', label: 'scheduler', channel: 'system' }, 'landing_page.publish', { entityType: 'landing_page', entityId: p.id, after: { scheduled: true, revision: rev } });
      await emit(db, 'landing_page.published', { aggregateType: 'landing_page', aggregateId: p.id, payload: { slug: p.slug, revision: rev, scheduled: true } });
      changed.push(p.slug);
    }
    const exp = (await db.query(`SELECT * FROM landing_pages WHERE status='published' AND expires_at IS NOT NULL AND expires_at <= now() FOR UPDATE SKIP LOCKED`)).rows;
    for (const p of exp) {
      const to = p.expiry_behavior === 'archive' ? 'archived' : 'expired';
      await db.query(`UPDATE landing_pages SET status=$2, featured=false, version=version+1 WHERE id=$1`, [p.id, to]);
      await audit(db, { type: 'system', id: 'scheduler', label: 'scheduler', channel: 'system' }, 'landing_page.expire', { entityType: 'landing_page', entityId: p.id, after: { status: to } });
      await emit(db, 'campaign.expired', { aggregateType: 'landing_page', aggregateId: p.id, payload: { slug: p.slug, status: to }, idempotencyKey: `landing_expired:${p.id}:${new Date(p.expires_at).toISOString()}` });
      changed.push(p.slug);
    }
  });
  if (changed.length) bumpCache();
  return changed;
}

module.exports = {
  getPage, listPages, createPage, updatePage, duplicatePage, createPairDraft, validatePage, submitQualityReview, publishPage,
  unpublishPage, archivePage, restorePage, deletePage, listRevisions, rollbackPage, createPreviewLink,
  getHub, updateHub, manageCategories, setFeatured, reorderFeatured, updateVisibility,
  runLifecycle, renderContext, pageRow, present, siteUrl, defaultServiceName, cacheGeneration, bumpCache, can,
};
