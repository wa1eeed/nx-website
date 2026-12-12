'use strict';
/* Marketing knowledge base (Spec §23). The only place a page may take proof,
 * prices, testimonials, statistics, logos or certifications from. New or edited
 * entries are "needs_confirmation" until someone with knowledge.approve confirms them. */
const { query, tx } = require('../../db/pool');
const { HttpError } = require('../../lib/http');
const { requirePerm, can } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { validate } = require('../../core/schema');

const KINDS = ['company_profile', 'brand_guidelines', 'product', 'service', 'feature', 'pricing', 'offer', 'integration', 'industry',
  'persona', 'claim', 'testimonial', 'case_study', 'statistic', 'certification', 'customer_logo', 'faq', 'contact', 'media_asset'];
const s = (max) => ({ type: 'string', minLength: 1, maxLength: max });
// Minimum data each claim-type entry must carry so the renderer never shows half a claim.
const DATA_SCHEMAS = {
  testimonial: { type: 'object', required: ['quote', 'author'], additionalProperties: true, properties: { quote: s(600), author: s(120), role: s(120), company: s(120), permission: s(200) } },
  statistic: { type: 'object', required: ['value', 'label', 'as_of'], additionalProperties: true, properties: { value: s(40), label: s(160), as_of: s(120) } },
  customer_logo: { type: 'object', required: ['name'], additionalProperties: true, properties: { name: s(120), logo: { type: 'string', format: 'media' } } },
  case_study: { type: 'object', required: ['client', 'summary'], additionalProperties: true, properties: { client: s(120), title: s(160), summary: s(600), link: { type: 'string', format: 'link' } } },
  certification: { type: 'object', required: ['name'], additionalProperties: true, properties: { name: s(160), issuer: s(160) } },
  integration: { type: 'object', required: ['name'], additionalProperties: true, properties: { name: s(120), logo: { type: 'string', format: 'media' }, text: s(300) } },
  pricing: { type: 'object', required: ['price', 'currency'], additionalProperties: true, properties: { plan: s(80), price: s(40), currency: s(10), period: s(40), features: { type: 'array', maxItems: 12, items: s(160) }, note: s(300) } },
};

const present = (r) => ({ key: r.key, kind: r.kind, lang: r.lang, title: r.title, body: r.body, data: r.data, status: r.status, source: r.source, approved_by: r.approved_by, approved_at: r.approved_at, updated_at: r.updated_at });

async function list(actor, { kind, status, lang, q, limit = 100 } = {}) {
  requirePerm(actor, 'knowledge.read');
  const where = []; const args = [];
  const add = (sql, v) => { args.push(v); where.push(sql.replace('?', `$${args.length}`)); };
  if (kind) add('kind = ?', kind);
  if (status) add('status = ?', status); else where.push(`status <> 'retired'`);
  if (lang) add('(lang = ? OR lang IS NULL)', lang);
  if (q) add(`(key ILIKE ? OR title ILIKE $${args.length + 1} OR body ILIKE $${args.length + 1} OR data::text ILIKE $${args.length + 1})`, `%${String(q).slice(0, 80)}%`);
  const { rows } = await query(`SELECT * FROM knowledge_entries ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY kind, key LIMIT ${Math.min(+limit || 100, 300)}`, args);
  return { items: rows.map(present), note: 'Only status "approved" entries are verified facts. Anything else needs confirmation and must not be presented as fact.' };
}

async function get(actor, key) {
  requirePerm(actor, 'knowledge.read');
  const r = (await query('SELECT * FROM knowledge_entries WHERE key=$1', [key])).rows[0];
  if (!r) throw new HttpError(404, `knowledge entry "${key}" not found`, 'not_found');
  return present(r);
}

async function upsert(actor, input = {}) {
  requirePerm(actor, 'knowledge.write');
  const { key, kind, lang = null, title, body = null, data = {}, source = null } = input;
  if (!/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(key || '')) throw new HttpError(400, 'key must be lowercase, e.g. product.nx-logistic', 'bad_request');
  if (!KINDS.includes(kind)) throw new HttpError(400, `kind must be one of ${KINDS.join(', ')}`, 'bad_request');
  if (!title) throw new HttpError(400, 'title is required', 'bad_request');
  if (DATA_SCHEMAS[kind]) {
    const errs = validate(DATA_SCHEMAS[kind], data, '$.data');
    if (errs.length) throw new HttpError(400, errs.join('; '), 'bad_request');
  }
  const approveNow = input.approve === true && can(actor, 'knowledge.approve');
  return tx(async (db) => {
    const before = (await db.query('SELECT * FROM knowledge_entries WHERE key=$1 FOR UPDATE', [key])).rows[0];
    const { rows } = await db.query(`INSERT INTO knowledge_entries(key, kind, lang, title, body, data, source, status, approved_by, approved_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (key) DO UPDATE SET kind=$2, lang=$3, title=$4, body=$5, data=$6, source=$7, status=$8, approved_by=$9, approved_at=$10, updated_at=now()
      RETURNING *`, [key, kind, lang, String(title).slice(0, 200), body, data, source, approveNow ? 'approved' : 'needs_confirmation',
      approveNow ? actor.label : null, approveNow ? new Date() : null]);
    await audit(db, actor, before ? 'knowledge.update' : 'knowledge.create', { entityType: 'knowledge_entry', entityId: key, before: before ? present(before) : null, after: present(rows[0]) });
    return present(rows[0]);
  });
}

async function setStatus(actor, key, status) {
  requirePerm(actor, 'knowledge.approve');
  if (!['approved', 'needs_confirmation', 'retired'].includes(status)) throw new HttpError(400, 'invalid status', 'bad_request');
  return tx(async (db) => {
    const { rows } = await db.query(`UPDATE knowledge_entries SET status=$2, approved_by=CASE WHEN $2='approved' THEN $3 ELSE approved_by END,
      approved_at=CASE WHEN $2='approved' THEN now() ELSE approved_at END, updated_at=now() WHERE key=$1 RETURNING *`, [key, status, actor.label]);
    if (!rows[0]) throw new HttpError(404, 'not found', 'not_found');
    await audit(db, actor, `knowledge.${status}`, { entityType: 'knowledge_entry', entityId: key });
    return present(rows[0]);
  });
}

module.exports = { list, get, upsert, setStatus, KINDS, DATA_SCHEMAS };
