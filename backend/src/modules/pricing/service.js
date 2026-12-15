'use strict';
/* Prices and packages (owner 6.71). One record per priced service, edited in /admin → الإعدادات →
 * الأسعار والباقات. Pages show only the LIVE packages of the service a pricing section names.
 * Someone with pricing.publish (the owner) saves straight to live; anyone with pricing.write only
 * (Claude through MCP, a marketing editor) saves a draft that waits for pricing.publish. Every change
 * is a numbered revision, written with its audit row in the same transaction. */
const { query, tx } = require('../../db/pool');
const { HttpError } = require('../../lib/http');
const { requirePerm, can } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { validate } = require('../../core/schema');

const s = (max) => ({ type: 'string', minLength: 1, maxLength: max });
const list = (item, max) => ({ type: 'array', maxItems: max, items: item });
const PLAN = { type: 'object', required: ['key', 'name'], properties: {
  key: { type: 'string', pattern: '^[a-z0-9]+(-[a-z0-9]+)*$', maxLength: 40 },
  name: s(60), name_en: s(60),
  price: { type: 'string', pattern: '^[0-9][0-9,.]*$', maxLength: 20, description: 'Digits only, e.g. 5,900. Leave out with custom: true.' },
  custom: { type: 'boolean', description: 'Price set per project ("حسب النطاق").' },
  from: { type: 'boolean', description: 'Show "يبدأ من / Starts at" before the price.' },
  period: s(40), period_en: s(40),
  highlight: { type: 'boolean', description: 'The recommended package.' },
  features: list(s(160), 14), features_en: list(s(160), 14),
  note: s(300), note_en: s(300),
} };
const SERVICE = { type: 'object', required: ['name', 'plans'], properties: {
  name: s(80), name_en: s(80), currency: { type: 'string', enum: ['SAR'] },
  note: s(400), note_en: s(400),
  plans: { type: 'array', minItems: 1, maxItems: 6, items: PLAN },
} };

function clean(input) {
  const v = { name: input.name, name_en: input.name_en, currency: 'SAR', note: input.note, note_en: input.note_en, plans: input.plans };
  for (const k of Object.keys(v)) if (v[k] === undefined || v[k] === '' || v[k] === null) delete v[k];
  v.currency = 'SAR';
  if (Array.isArray(v.plans)) v.plans = v.plans.map((p) => {
    const o = {};
    for (const [k, x] of Object.entries(p || {})) {
      if (x === undefined || x === null || x === '' || x === false) continue;
      if (Array.isArray(x)) { const a = x.map(t => String(t).trim()).filter(Boolean); if (a.length) o[k] = a; continue; }
      o[k] = typeof x === 'string' ? x.trim() : x;
    }
    if (o.custom) { delete o.price; delete o.from; delete o.period; delete o.period_en; }
    return o;
  });
  return v;
}
function check(v) {
  const errs = validate(SERVICE, v, '$');
  const keys = new Set();
  (v.plans || []).forEach((p, i) => {
    if (!p.custom && !p.price) errs.push(`$.plans[${i}]: give a price, or mark it custom ("حسب النطاق")`);
    if (keys.has(p.key)) errs.push(`$.plans[${i}].key "${p.key}" is used twice`);
    keys.add(p.key);
  });
  if ((v.plans || []).filter(p => p.highlight).length > 1) errs.push('$.plans: only one package can be highlighted');
  if (errs.length) throw new HttpError(400, errs.join('; '), 'bad_request');
  return v;
}

const present = (r, pages) => ({ key: r.key, status: r.status, live: r.live, draft: r.draft, draft_by: r.draft_by, draft_at: r.draft_at,
  published_by: r.published_by, published_at: r.published_at, updated_at: r.updated_at, ...(pages ? { pages } : {}) });

async function addRevision(db, actor, key, action, snapshot) {
  await db.query(`INSERT INTO pricing_revisions(key, rev, action, snapshot, created_by)
    VALUES ($1, COALESCE((SELECT max(rev) FROM pricing_revisions WHERE key=$1), 0) + 1, $2, $3, $4)`, [key, action, snapshot || null, actor.label || 'system']);
}
// Landing pages whose pricing section shows this service.
async function pagesUsing(db, key) {
  return (await db.query(`SELECT id, slug, lang, status, internal_name FROM landing_pages
    WHERE status <> 'archived' AND EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(doc->'sections','[]'::jsonb)) sec
      WHERE sec->>'type' = 'pricing' AND sec->'props'->>'service' = $1) ORDER BY id`, [key])).rows;
}
const bump = () => require('../landing/service').bumpCache();

async function listServices(actor, { status } = {}) {
  requirePerm(actor, 'pricing.read');
  const { rows } = await query(`SELECT * FROM pricing_services ${status === 'all' ? '' : `WHERE status = 'active'`} ORDER BY key`);
  const out = [];
  for (const r of rows) out.push(present(r, await pagesUsing({ query }, r.key)));
  return { items: out, note: 'Pages show only "live" packages. A "draft" is a proposal waiting for someone with pricing.publish in /admin → الإعدادات → الأسعار والباقات.' };
}
async function getService(actor, key) {
  requirePerm(actor, 'pricing.read');
  const r = (await query('SELECT * FROM pricing_services WHERE key=$1', [key])).rows[0];
  if (!r) throw new HttpError(404, `priced service "${key}" not found`, 'not_found');
  return present(r, await pagesUsing({ query }, key));
}

// Save a service. pricing.publish saves straight to live (unless publish:false); pricing.write alone saves a draft.
async function saveService(actor, input = {}) {
  requirePerm(actor, 'pricing.write');
  const key = String(input.key || '');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(key) || key.length > 60) throw new HttpError(400, 'key must be lowercase words joined by hyphens, e.g. smart-website', 'bad_request');
  const v = check(clean(input));
  const live = input.publish !== false && can(actor, 'pricing.publish');
  return tx(async (db) => {
    const before = (await db.query('SELECT * FROM pricing_services WHERE key=$1 FOR UPDATE', [key])).rows[0];
    let row;
    if (live) {
      row = (await db.query(`INSERT INTO pricing_services(key, live, draft, draft_by, draft_at, published_by, published_at) VALUES ($1,$2,NULL,NULL,NULL,$3,now())
        ON CONFLICT (key) DO UPDATE SET live=$2, draft=NULL, draft_by=NULL, draft_at=NULL, published_by=$3, published_at=now(), updated_at=now() RETURNING *`, [key, v, actor.label])).rows[0];
      bump();
    } else {
      row = (await db.query(`INSERT INTO pricing_services(key, draft, draft_by, draft_at) VALUES ($1,$2,$3,now())
        ON CONFLICT (key) DO UPDATE SET draft=$2, draft_by=$3, draft_at=now(), updated_at=now() RETURNING *`, [key, v, actor.label])).rows[0];
    }
    await audit(db, actor, live ? 'pricing.publish' : 'pricing.propose', { entityType: 'pricing_service', entityId: key, before: before ? present(before) : null, after: present(row) });
    await addRevision(db, actor, key, live ? 'publish' : 'propose', v);
    return present(row);
  });
}
async function publishDraft(actor, key) {
  requirePerm(actor, 'pricing.publish');
  return tx(async (db) => {
    const cur = (await db.query('SELECT * FROM pricing_services WHERE key=$1 FOR UPDATE', [key])).rows[0];
    if (!cur) throw new HttpError(404, `priced service "${key}" not found`, 'not_found');
    if (!cur.draft) throw new HttpError(409, 'there is no proposal to publish', 'conflict');
    const row = (await db.query(`UPDATE pricing_services SET live=draft, draft=NULL, draft_by=NULL, draft_at=NULL, published_by=$2, published_at=now(), updated_at=now()
      WHERE key=$1 RETURNING *`, [key, actor.label])).rows[0];
    await audit(db, actor, 'pricing.publish', { entityType: 'pricing_service', entityId: key, before: { live: cur.live }, after: { live: row.live } });
    await addRevision(db, actor, key, 'publish', row.live);
    bump();
    return present(row);
  });
}
async function discardDraft(actor, key) {
  requirePerm(actor, 'pricing.publish');
  return tx(async (db) => {
    const cur = (await db.query('SELECT * FROM pricing_services WHERE key=$1 FOR UPDATE', [key])).rows[0];
    if (!cur) throw new HttpError(404, `priced service "${key}" not found`, 'not_found');
    if (!cur.draft) return present(cur);
    if (!cur.live) {   // a brand-new service that was only ever proposed: nothing live to keep
      await db.query('DELETE FROM pricing_services WHERE key=$1', [key]);
    } else await db.query('UPDATE pricing_services SET draft=NULL, draft_by=NULL, draft_at=NULL, updated_at=now() WHERE key=$1', [key]);
    await audit(db, actor, 'pricing.discard', { entityType: 'pricing_service', entityId: key, before: { draft: cur.draft }, after: null });
    await addRevision(db, actor, key, 'discard', cur.draft);
    return cur.live ? present({ ...cur, draft: null, draft_by: null, draft_at: null }) : { key, removed: true };
  });
}
async function setStatus(actor, key, status) {
  requirePerm(actor, 'pricing.publish');
  if (!['active', 'archived'].includes(status)) throw new HttpError(400, 'status must be active or archived', 'bad_request');
  return tx(async (db) => {
    const cur = (await db.query('SELECT * FROM pricing_services WHERE key=$1 FOR UPDATE', [key])).rows[0];
    if (!cur) throw new HttpError(404, `priced service "${key}" not found`, 'not_found');
    if (status === 'archived') {
      const used = await pagesUsing(db, key);
      if (used.some(p => p.status === 'published')) throw new HttpError(409, `published pages still show these prices: ${used.filter(p => p.status === 'published').map(p => p.slug).join(', ')}`, 'conflict');
    }
    const row = (await db.query('UPDATE pricing_services SET status=$2, updated_at=now() WHERE key=$1 RETURNING *', [key, status])).rows[0];
    await audit(db, actor, `pricing.${status === 'archived' ? 'archive' : 'activate'}`, { entityType: 'pricing_service', entityId: key, before: { status: cur.status }, after: { status } });
    await addRevision(db, actor, key, status === 'archived' ? 'archive' : 'activate', row.live);
    bump();
    return present(row);
  });
}
async function history(actor, key) {
  requirePerm(actor, 'pricing.read');
  const { rows } = await query('SELECT rev, action, snapshot, created_by, created_at FROM pricing_revisions WHERE key=$1 ORDER BY rev DESC LIMIT 100', [key]);
  return { key, items: rows };
}

// For rendering and the quality gate: live packages of active services, by key.
async function liveMap(db, keys) {
  if (!keys.length) return new Map();
  const { rows } = await db.query(`SELECT key, live FROM pricing_services WHERE key = ANY($1) AND status = 'active' AND live IS NOT NULL`, [keys]);
  return new Map(rows.map(r => [r.key, r.live]));
}

module.exports = { listServices, getService, saveService, publishDraft, discardDraft, setStatus, history, liveMap, SERVICE, PLAN };
