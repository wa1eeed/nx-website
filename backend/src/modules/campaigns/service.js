'use strict';
/* Campaigns (Spec §32, §38-06, §54): a campaign groups landing pages and products around
 * one objective and period, with an optional cost for ROI. Pages stay separate entities
 * (many-to-many through campaign_pages / campaign_products). */
const { query, tx } = require('../../db/pool');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { emit } = require('../../core/events');
const { HttpError } = require('../../lib/http');
const M = require('../../lib/money');

const fail = (s, m, c = 'bad_request') => { throw new HttpError(s, m, c); };
const STATUSES = ['draft', 'active', 'paused', 'ended'];
const clean = (v, max) => { if (v == null) return null; const s = String(v).replace(/[\u0000-\u001f<>]/g, ' ').trim(); return s ? s.slice(0, max) : null; };
const ts = (v, f) => { if (v == null || v === '') return null; const d = new Date(v); if (isNaN(d)) fail(400, `${f} must be a date`); return d.toISOString(); };

async function get(db, ref) {
  const c = (await db.query(/^\d+$/.test(String(ref)) ? 'SELECT * FROM campaigns WHERE id=$1' : 'SELECT * FROM campaigns WHERE slug=$1', [String(ref)])).rows[0];
  if (!c) fail(404, 'campaign not found', 'not_found');
  return c;
}
async function present(db, c) {
  const pages = (await db.query(`SELECT p.id, p.slug, p.internal_name, p.status, p.lang FROM campaign_pages cp JOIN landing_pages p ON p.id=cp.page_id WHERE cp.campaign_id=$1 ORDER BY p.id`, [c.id])).rows;
  const products = (await db.query(`SELECT pr.id, pr.slug, pr.name_ar, pr.name_en FROM campaign_products cp JOIN products pr ON pr.id=cp.product_id WHERE cp.campaign_id=$1 ORDER BY pr.id`, [c.id])).rows;
  return { id: Number(c.id), slug: c.slug, name: c.name, objective: c.objective, status: c.status, starts_at: c.starts_at, ends_at: c.ends_at, strategy: c.strategy,
    cost_amount: c.cost_amount, currency: c.currency, created_at: c.created_at, updated_at: c.updated_at,
    pages: pages.map(p => ({ ...p, id: Number(p.id) })), products };
}
async function listCampaigns(actor, { status } = {}) {
  requirePerm(actor, 'campaigns.read');
  const { rows } = await query(`SELECT c.*, (SELECT count(*)::int FROM campaign_pages cp WHERE cp.campaign_id=c.id) AS pages
    FROM campaigns c ${status ? 'WHERE c.status=$1' : ''} ORDER BY c.updated_at DESC`, status ? [status] : []);
  return { items: rows.map(c => ({ id: Number(c.id), slug: c.slug, name: c.name, objective: c.objective, status: c.status, starts_at: c.starts_at, ends_at: c.ends_at, cost_amount: c.cost_amount, currency: c.currency, pages: c.pages, updated_at: c.updated_at })) };
}
async function getCampaign(actor, ref) { requirePerm(actor, 'campaigns.read'); return present({ query }, await get({ query }, ref)); }
async function saveCampaign(actor, ref, input = {}) {
  requirePerm(actor, 'campaigns.write');
  return tx(async (db) => {
    const prev = ref ? await get(db, ref) : null;
    const n = { slug: prev ? prev.slug : String(input.slug || '').trim().toLowerCase(), name: input.name !== undefined ? clean(input.name, 160) : prev && prev.name,
      objective: input.objective !== undefined ? clean(input.objective, 500) : prev && prev.objective, status: input.status || (prev ? prev.status : 'draft'),
      starts_at: input.starts_at !== undefined ? ts(input.starts_at, 'starts_at') : prev && prev.starts_at, ends_at: input.ends_at !== undefined ? ts(input.ends_at, 'ends_at') : prev && prev.ends_at,
      strategy: input.strategy !== undefined ? input.strategy : prev ? prev.strategy : {}, currency: String(input.currency || (prev && prev.currency) || 'SAR').toUpperCase(),
      cost_amount: input.cost_amount !== undefined ? (input.cost_amount === null || input.cost_amount === '' ? null : M.fromHalalas(M.toHalalas(input.cost_amount, 'cost_amount'))) : prev && prev.cost_amount };
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(n.slug) || n.slug.length > 80) fail(400, 'slug must be lowercase letters, digits and dashes');
    if (!n.name) fail(400, 'name is required');
    if (!STATUSES.includes(n.status)) fail(400, `status must be one of ${STATUSES.join(', ')}`);
    if (n.starts_at && n.ends_at && n.ends_at < n.starts_at) fail(400, 'ends_at is before starts_at');
    if (typeof n.strategy !== 'object' || Array.isArray(n.strategy) || JSON.stringify(n.strategy).length > 20000) fail(400, 'strategy must be an object');
    if (!/^[A-Z]{3}$/.test(n.currency)) fail(400, 'currency must be a 3-letter code');
    let id;
    if (prev) {
      await db.query(`UPDATE campaigns SET name=$2, objective=$3, status=$4, starts_at=$5, ends_at=$6, strategy=$7, cost_amount=$8, currency=$9, updated_at=now() WHERE id=$1`,
        [prev.id, n.name, n.objective, n.status, n.starts_at, n.ends_at, n.strategy, n.cost_amount, n.currency]);
      id = prev.id;
    } else {
      if ((await db.query('SELECT 1 FROM campaigns WHERE slug=$1', [n.slug])).rows[0]) fail(409, 'slug already used', 'conflict');
      id = (await db.query(`INSERT INTO campaigns(slug, name, objective, status, starts_at, ends_at, strategy, cost_amount, currency) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [n.slug, n.name, n.objective, n.status, n.starts_at, n.ends_at, n.strategy, n.cost_amount, n.currency])).rows[0].id;
    }
    if (input.page_ids !== undefined) {
      const ids = [...new Set((input.page_ids || []).map(Number).filter(Number.isInteger))];
      if (ids.length && Number((await db.query('SELECT count(*) FROM landing_pages WHERE id = ANY($1::bigint[])', [ids])).rows[0].count) !== ids.length) fail(400, 'unknown page in page_ids');
      await db.query('DELETE FROM campaign_pages WHERE campaign_id=$1', [id]);
      for (const p of ids) await db.query('INSERT INTO campaign_pages(campaign_id, page_id) VALUES ($1,$2)', [id, p]);
    }
    if (input.product_ids !== undefined) {
      const ids = [...new Set((input.product_ids || []).map(Number).filter(Number.isInteger))];
      if (ids.length && Number((await db.query('SELECT count(*) FROM products WHERE id = ANY($1::int[])', [ids])).rows[0].count) !== ids.length) fail(400, 'unknown product in product_ids');
      await db.query('DELETE FROM campaign_products WHERE campaign_id=$1', [id]);
      for (const p of ids) await db.query('INSERT INTO campaign_products(campaign_id, product_id) VALUES ($1,$2)', [id, p]);
    }
    await audit(db, actor, prev ? 'campaign.update' : 'campaign.create', { entityType: 'campaign', entityId: id, before: prev && { status: prev.status, name: prev.name, cost: prev.cost_amount }, after: n });
    if (n.status === 'active' && (!prev || prev.status !== 'active')) await emit(db, 'campaign.activated', { aggregateType: 'campaign', aggregateId: id, payload: { campaign_id: Number(id), slug: n.slug } });
    return present(db, await get(db, id));
  });
}
module.exports = { STATUSES, listCampaigns, getCampaign, saveCampaign };
