'use strict';
/* Company operations (owner 6.170, polished 6.171, executor pass 6.173, source links 6.174): «الامتثال والتشغيل» (records, licences,
 * subscriptions, contracts/obligations with expiry countdowns) and
 * «فرص المناقصات» (tender opportunities + the owner's binding MCP search
 * instructions). One service for the panel, REST and MCP: permissions are
 * checked here, every mutation is audited in its transaction, and no record
 * is ever seeded — the panel's starter templates only prefill a form. */
const { pool, tx } = require('../../db/pool');
const { HttpError, bad } = require('../../lib/http');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');

const CATEGORIES = ['records', 'subscriptions', 'obligations'];
const CYCLES = ['', 'once', 'monthly', 'quarterly', 'semiannual', 'annual', 'biennial', 'other'];
const COMPLIANCE_STATUS = ['active', 'pending', 'archived', 'cancelled'];
const TENDER_TYPES = ['competition', 'direct_purchase', 'other'];
const TENDER_STATUS = ['new', 'reviewing', 'interested', 'preparing', 'submitted', 'won', 'lost', 'excluded', 'expired'];
const EXECUTOR_CADENCES = ['daily', 'weekly', 'custom'];

const txt = (v, max = 2000) => (v == null ? '' : String(v).trim().slice(0, max));
const has = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined;
function oneOf(v, allowed, name) { if (!allowed.includes(v)) bad(`${name} must be one of: ${allowed.join(', ')}`); return v; }
function optUrl(v, name) {
  const s = txt(v, 2000); if (!s) return '';
  let u; try { u = new URL(s); } catch (_) { bad(`${name} must be a valid URL`); }
  if (!['http:', 'https:'].includes(u.protocol)) bad(`${name} must start with http:// or https://`);
  return s;
}
function optDate(v, name) {
  if (v == null || v === '') return null;
  const s = String(v).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s + 'T00:00:00Z'))) bad(`${name} must be a date (YYYY-MM-DD)`);
  return s;
}
function optTs(v, name) {
  if (v == null || v === '') return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) bad(`${name} must be an ISO date/time`);
  return d.toISOString();
}
function optMoney(v, name) {
  if (v == null || v === '') return null;
  const s = String(v).trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) bad(`${name} must be a non-negative amount`);
  return s;
}
function optInt(v, name, min, max) {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) bad(`${name} must be an integer between ${min} and ${max}`);
  return n;
}
function strArr(v, name, maxItems = 100) {
  if (v == null || v === '') return [];
  const a = Array.isArray(v) ? v : String(v).split(/[\n,،]/);
  const out = a.map(x => txt(x, 500)).filter(Boolean);
  if (out.length > maxItems) bad(`${name} has too many items (max ${maxItems})`);
  return out;
}
const currency = (v) => { const s = txt(v || 'SAR', 3).toUpperCase(); if (!/^[A-Z]{3}$/.test(s)) bad('currency must be a 3-letter code'); return s; };

// "Today" for countdowns is the Riyadh calendar day, wherever the server is.
const riyadhToday = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const dayDiff = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 864e5);

function urgencyOf(item, today = riyadhToday()) {
  if (['archived', 'cancelled'].includes(item.status)) return { days_remaining: null, urgency: 'closed' };
  if (!item.expiry_date) return { days_remaining: null, urgency: 'no-date' };
  const days = dayDiff(today, String(item.expiry_date).slice(0, 10));
  const reminder = Number(item.reminder_days == null ? 30 : item.reminder_days);
  const urgency = days < 0 ? 'expired' : days <= Math.max(reminder, 30) ? 'urgent' : days <= 90 ? 'soon' : 'ok';
  return { days_remaining: days, urgency };
}

/* ---------------- compliance ---------------- */
const C_COLS = `id, category, item_type, title, issuer, reference_number,
  issue_date::text AS issue_date, expiry_date::text AS expiry_date, reminder_days,
  amount::text AS amount, currency, billing_cycle, plan, status, responsible, url,
  document_url, notes, auto_renew, created_by, updated_by, created_at, updated_at`;
const decorateC = (r) => ({ ...r, ...urgencyOf(r) });

function normalizeCompliance(input, base = {}) {
  const pick = (k, fn, dflt) => (has(input, k) ? fn(input[k]) : (base[k] !== undefined ? base[k] : dflt));
  const out = {
    category: pick('category', v => oneOf(txt(v), CATEGORIES, 'category'), 'records'),
    item_type: pick('item_type', v => txt(v, 120), ''),
    title: pick('title', v => txt(v, 300), ''),
    issuer: pick('issuer', v => txt(v, 300), ''),
    reference_number: pick('reference_number', v => txt(v, 200), ''),
    issue_date: pick('issue_date', v => optDate(v, 'issue_date'), null),
    expiry_date: pick('expiry_date', v => optDate(v, 'expiry_date'), null),
    reminder_days: pick('reminder_days', v => optInt(v, 'reminder_days', 0, 3650), 30),
    amount: pick('amount', v => optMoney(v, 'amount'), null),
    currency: pick('currency', currency, 'SAR'),
    billing_cycle: pick('billing_cycle', v => oneOf(txt(v), CYCLES, 'billing_cycle'), ''),
    plan: pick('plan', v => txt(v, 200), ''),
    status: pick('status', v => oneOf(txt(v), COMPLIANCE_STATUS, 'status'), 'active'),
    responsible: pick('responsible', v => txt(v, 200), ''),
    url: pick('url', v => optUrl(v, 'url'), ''),
    document_url: pick('document_url', v => optUrl(v, 'document_url'), ''),
    notes: pick('notes', v => txt(v, 5000), ''),
    auto_renew: pick('auto_renew', v => !!v, false),
  };
  if (out.reminder_days == null) out.reminder_days = 30;
  if (!out.title) bad('title is required');
  if (out.issue_date && out.expiry_date && out.expiry_date < out.issue_date) bad('expiry_date must not be before issue_date');
  return out;
}
const C_FIELDS = ['category', 'item_type', 'title', 'issuer', 'reference_number', 'issue_date', 'expiry_date',
  'reminder_days', 'amount', 'currency', 'billing_cycle', 'plan', 'status', 'responsible', 'url', 'document_url', 'notes', 'auto_renew'];

async function complianceSummary(actor) {
  requirePerm(actor, 'compliance.read');
  const { rows } = await pool.query(`SELECT ${C_COLS} FROM compliance_items ORDER BY expiry_date ASC NULLS LAST, id`);
  const items = rows.map(decorateC);
  const live = items.filter(i => i.urgency !== 'closed');
  const by = (u) => live.filter(i => i.urgency === u);
  const dated = live.filter(i => i.days_remaining != null).sort((a, b) => a.days_remaining - b.days_remaining);
  const next = dated.find(i => i.days_remaining >= 0) || dated[0] || null;
  const urgentItems = [...by('expired'), ...by('urgent')].sort((a, b) => a.days_remaining - b.days_remaining);
  return {
    total: live.length,
    by_category: Object.fromEntries(CATEGORIES.map(c => [c, live.filter(i => i.category === c).length])),
    expired: by('expired').length, urgent: by('urgent').length, soon: by('soon').length,
    ok: by('ok').length, no_date: by('no-date').length,
    health: by('expired').length ? 'expired' : by('urgent').length ? 'urgent' : by('soon').length ? 'soon' : live.length ? 'ok' : 'empty',
    next_expiry: next ? { id: next.id, title: next.title, category: next.category, expiry_date: next.expiry_date, days_remaining: next.days_remaining, urgency: next.urgency } : null,
    urgent_items: urgentItems.slice(0, 5).map(i => ({ id: i.id, title: i.title, category: i.category, expiry_date: i.expiry_date, days_remaining: i.days_remaining, urgency: i.urgency })),
  };
}

async function listCompliance(actor, q = {}) {
  requirePerm(actor, 'compliance.read');
  const args = []; let w = 'true';
  if (q.category) { args.push(oneOf(txt(q.category), CATEGORIES, 'category')); w += ` AND category=$${args.length}`; }
  if (q.status) { args.push(oneOf(txt(q.status), COMPLIANCE_STATUS, 'status')); w += ` AND status=$${args.length}`; }
  if (q.q) { args.push('%' + txt(q.q, 200) + '%'); w += ` AND (title ILIKE $${args.length} OR issuer ILIKE $${args.length} OR reference_number ILIKE $${args.length} OR item_type ILIKE $${args.length})`; }
  const { rows } = await pool.query(`SELECT ${C_COLS} FROM compliance_items WHERE ${w} ORDER BY expiry_date ASC NULLS LAST, id`, args);
  let items = rows.map(decorateC);
  if (q.urgency) items = items.filter(i => i.urgency === txt(q.urgency));
  const rank = { expired: 0, urgent: 1, soon: 2, ok: 3, 'no-date': 4, closed: 5 };
  if (q.sort === 'title') items.sort((a, b) => a.title.localeCompare(b.title, 'ar'));
  else if (q.sort === 'newest') items.sort((a, b) => b.id - a.id);
  else items.sort((a, b) => (rank[a.urgency] - rank[b.urgency]) || ((a.days_remaining ?? 1e9) - (b.days_remaining ?? 1e9)));
  return { ok: true, items, total: items.length, summary: await complianceSummary(actor) };
}

async function getComplianceRow(db, id) {
  const { rows } = await db.query(`SELECT ${C_COLS} FROM compliance_items WHERE id=$1`, [id]);
  if (!rows[0]) throw new HttpError(404, 'compliance item not found', 'not_found');
  return rows[0];
}
async function upsertCompliance(actor, input = {}) {
  requirePerm(actor, 'compliance.write');
  return tx(async (db) => {
    let existing = null;
    if (input.id) existing = await getComplianceRow(db, Number(input.id));
    else if (txt(input.reference_number) && input.category) {
      const { rows } = await db.query(`SELECT ${C_COLS} FROM compliance_items WHERE category=$1 AND reference_number=$2 ORDER BY id LIMIT 1`,
        [txt(input.category), txt(input.reference_number)]);
      existing = rows[0] || null;
    }
    const v = normalizeCompliance(input, existing || {});
    const vals = C_FIELDS.map(f => v[f]);
    let row;
    if (existing) {
      const sets = C_FIELDS.map((f, i) => `${f}=$${i + 1}`).join(', ');
      row = (await db.query(`UPDATE compliance_items SET ${sets}, updated_by=$${C_FIELDS.length + 1}, updated_at=now() WHERE id=$${C_FIELDS.length + 2} RETURNING ${C_COLS}`,
        [...vals, actor.label, existing.id])).rows[0];
    } else {
      row = (await db.query(`INSERT INTO compliance_items(${C_FIELDS.join(', ')}, created_by, updated_by)
        VALUES (${C_FIELDS.map((_, i) => '$' + (i + 1)).join(', ')}, $${C_FIELDS.length + 1}, $${C_FIELDS.length + 1}) RETURNING ${C_COLS}`,
        [...vals, actor.label])).rows[0];
    }
    await audit(db, actor, existing ? 'compliance.update' : 'compliance.create',
      { entityType: 'compliance_item', entityId: row.id, before: existing || undefined, after: decorateC(row) });
    return { ok: true, created: !existing, item: decorateC(row) };
  });
}
async function deleteCompliance(actor, id) {
  requirePerm(actor, 'compliance.write');
  return tx(async (db) => {
    const existing = await getComplianceRow(db, Number(id));
    await db.query('DELETE FROM compliance_items WHERE id=$1', [existing.id]);
    await audit(db, actor, 'compliance.delete', { entityType: 'compliance_item', entityId: existing.id, before: decorateC(existing) });
    return { ok: true, deleted: existing.id };
  });
}

/* ---------------- tenders ---------------- */
const T_COLS = `id, title, entity, source, external_ref, source_url, dedupe_key, tender_type,
  activity, region, description, scope, requirements, documents, eligibility,
  published_at, questions_deadline, submission_deadline, opening_at,
  document_price::text AS document_price, estimated_value::text AS estimated_value, currency,
  fit_score, score_reasons, risks, next_step, status, read_at, created_by, updated_by, created_at, updated_at`;
function decorateT(r) {
  const days = r.submission_deadline
    ? dayDiff(riyadhToday(), new Date(new Date(r.submission_deadline).getTime() + 3 * 3600e3).toISOString().slice(0, 10)) : null;
  return { ...r, unread: !r.read_at, days_to_deadline: days, deadline_urgency: days == null ? 'no-date' : days < 0 ? 'expired' : days <= 7 ? 'urgent' : days <= 30 ? 'soon' : 'ok' };
}
const dedupeKeyOf = (v) => {
  const src = txt(v.source, 200).toLowerCase(); const ref = txt(v.external_ref, 200).toLowerCase();
  if (src && ref) return `ref:${src}:${ref}`;
  const url = txt(v.source_url, 2000).toLowerCase().replace(/\/+$/, '');
  return url ? `url:${url}` : null;
};
function normalizeTender(input, base = {}) {
  const pick = (k, fn, dflt) => (has(input, k) ? fn(input[k]) : (base[k] !== undefined ? base[k] : dflt));
  const out = {
    title: pick('title', v => txt(v, 500), ''),
    entity: pick('entity', v => txt(v, 300), ''),
    source: pick('source', v => txt(v, 200), ''),
    external_ref: pick('external_ref', v => txt(v, 200), ''),
    source_url: pick('source_url', v => optUrl(v, 'source_url'), ''),
    tender_type: pick('tender_type', v => oneOf(txt(v), TENDER_TYPES, 'tender_type'), 'competition'),
    activity: pick('activity', v => txt(v, 300), ''),
    region: pick('region', v => txt(v, 200), ''),
    description: pick('description', v => txt(v, 20000), ''),
    scope: pick('scope', v => txt(v, 20000), ''),
    requirements: pick('requirements', v => strArr(v, 'requirements'), []),
    documents: pick('documents', v => strArr(v, 'documents'), []),
    eligibility: pick('eligibility', v => txt(v, 10000), ''),
    published_at: pick('published_at', v => optTs(v, 'published_at'), null),
    questions_deadline: pick('questions_deadline', v => optTs(v, 'questions_deadline'), null),
    submission_deadline: pick('submission_deadline', v => optTs(v, 'submission_deadline'), null),
    opening_at: pick('opening_at', v => optTs(v, 'opening_at'), null),
    document_price: pick('document_price', v => optMoney(v, 'document_price'), null),
    estimated_value: pick('estimated_value', v => optMoney(v, 'estimated_value'), null),
    currency: pick('currency', currency, 'SAR'),
    fit_score: pick('fit_score', v => optInt(v, 'fit_score', 0, 100), null),
    score_reasons: pick('score_reasons', v => strArr(v, 'score_reasons', 50), []),
    risks: pick('risks', v => strArr(v, 'risks', 50), []),
    next_step: pick('next_step', v => txt(v, 2000), ''),
    status: pick('status', v => oneOf(txt(v), TENDER_STATUS, 'status'), 'new'),
  };
  if (!out.title) bad('title is required');
  out.dedupe_key = dedupeKeyOf(out);
  return out;
}
const T_FIELDS = ['title', 'entity', 'source', 'external_ref', 'source_url', 'dedupe_key', 'tender_type', 'activity',
  'region', 'description', 'scope', 'requirements', 'documents', 'eligibility', 'published_at', 'questions_deadline',
  'submission_deadline', 'opening_at', 'document_price', 'estimated_value', 'currency', 'fit_score',
  'score_reasons', 'risks', 'next_step', 'status'];
const jsonCols = new Set(['requirements', 'documents', 'score_reasons', 'risks']);
const tVal = (f, v) => (jsonCols.has(f) ? JSON.stringify(v || []) : v);

async function listTenders(actor, q = {}) {
  requirePerm(actor, 'tenders.read');
  const args = []; let w = 'true';
  if (q.status) { args.push(oneOf(txt(q.status), TENDER_STATUS, 'status')); w += ` AND status=$${args.length}`; }
  if (q.source) { args.push(txt(q.source, 200)); w += ` AND source=$${args.length}`; }
  if (q.tender_type) { args.push(oneOf(txt(q.tender_type), TENDER_TYPES, 'tender_type')); w += ` AND tender_type=$${args.length}`; }
  if (q.region) { args.push(txt(q.region, 200)); w += ` AND region=$${args.length}`; }
  if (q.entity) { args.push(txt(q.entity, 300)); w += ` AND entity=$${args.length}`; }
  if (q.min_score != null && q.min_score !== '') { args.push(optInt(q.min_score, 'min_score', 0, 100)); w += ` AND fit_score >= $${args.length}`; }
  if (q.q) { args.push('%' + txt(q.q, 200) + '%'); w += ` AND (title ILIKE $${args.length} OR entity ILIKE $${args.length} OR activity ILIKE $${args.length} OR external_ref ILIKE $${args.length})`; }
  const order = q.sort === 'deadline' ? 'submission_deadline ASC NULLS LAST, fit_score DESC NULLS LAST'
    : q.sort === 'newest' ? 'id DESC' : 'fit_score DESC NULLS LAST, submission_deadline ASC NULLS LAST';
  const { rows } = await pool.query(`SELECT ${T_COLS} FROM tender_opportunities WHERE ${w} ORDER BY ${order} LIMIT 500`, args);
  let items = rows.map(decorateT);
  if (q.deadline_days != null && q.deadline_days !== '') {
    const d = optInt(q.deadline_days, 'deadline_days', -3650, 3650);
    items = d < 0 ? items.filter(i => i.days_to_deadline != null && i.days_to_deadline < 0)
      : items.filter(i => i.days_to_deadline != null && i.days_to_deadline >= 0 && i.days_to_deadline <= d);
  }
  const facet = async (col) => (await pool.query(
    `SELECT DISTINCT ${col} AS v FROM tender_opportunities WHERE ${col}<>'' ORDER BY ${col}`)).rows.map(r => r.v);
  const [sources, regions, entities] = await Promise.all([facet('source'), facet('region'), facet('entity')]);
  const counts = Object.fromEntries(TENDER_STATUS.map(s => [s, items.filter(i => i.status === s).length]));
  return { ok: true, items, total: items.length, sources, regions, entities, counts,
    summary: await tenderSummary(actor),
    closing_soon: items.filter(i => i.days_to_deadline != null && i.days_to_deadline >= 0 && i.days_to_deadline <= 7
      && !['won', 'lost', 'excluded', 'expired', 'submitted'].includes(i.status)).length };
}
async function getTenderRow(db, id) {
  const { rows } = await db.query(`SELECT ${T_COLS} FROM tender_opportunities WHERE id=$1`, [id]);
  if (!rows[0]) throw new HttpError(404, 'tender opportunity not found', 'not_found');
  return rows[0];
}
async function getTender(actor, id) {
  requirePerm(actor, 'tenders.read');
  const row = await getTenderRow(pool, Number(id));
  const notes = (await pool.query('SELECT id, tender_id, body, author, created_at FROM tender_notes WHERE tender_id=$1 ORDER BY created_at DESC, id DESC', [row.id])).rows;
  return { ok: true, item: decorateT(row), notes };
}
async function upsertTender(actor, input = {}) {
  requirePerm(actor, 'tenders.write');
  return tx(async (db) => {
    let existing = null;
    if (input.id) existing = await getTenderRow(db, Number(input.id));
    else {
      const key = dedupeKeyOf({ source: input.source, external_ref: input.external_ref, source_url: input.source_url });
      const url = txt(input.source_url, 2000).toLowerCase().replace(/\/+$/, '');
      if (key || url) existing = (await db.query(
        `SELECT ${T_COLS} FROM tender_opportunities
          WHERE ($1::text IS NOT NULL AND dedupe_key=$1)
             OR ($2::text <> '' AND lower(rtrim(source_url, '/'))=$2)
          ORDER BY id LIMIT 1`, [key, url])).rows[0] || null;
    }
    const v = normalizeTender(input, existing || {});
    // A deduped re-import must not reset the owner's pipeline decision.
    if (existing && !has(input, 'status')) v.status = existing.status;
    const vals = T_FIELDS.map(f => tVal(f, v[f]));
    let row;
    try {
      if (existing) {
        const sets = T_FIELDS.map((f, i) => `${f}=$${i + 1}`).join(', ');
        row = (await db.query(`UPDATE tender_opportunities SET ${sets}, updated_by=$${T_FIELDS.length + 1}, updated_at=now() WHERE id=$${T_FIELDS.length + 2} RETURNING ${T_COLS}`,
          [...vals, actor.label, existing.id])).rows[0];
      } else {
        row = (await db.query(`INSERT INTO tender_opportunities(${T_FIELDS.join(', ')}, created_by, updated_by)
          VALUES (${T_FIELDS.map((_, i) => '$' + (i + 1)).join(', ')}, $${T_FIELDS.length + 1}, $${T_FIELDS.length + 1}) RETURNING ${T_COLS}`,
          [...vals, actor.label])).rows[0];
      }
    } catch (e) {
      if (e.code === '23505') throw new HttpError(409, 'another opportunity already carries this source/reference or URL', 'duplicate');
      throw e;
    }
    await audit(db, actor, existing ? 'tender.update' : 'tender.create',
      { entityType: 'tender_opportunity', entityId: row.id, before: existing || undefined, after: decorateT(row) });
    return { ok: true, created: !existing, deduped: !!existing && !input.id, item: decorateT(row) };
  });
}
async function updateTenderStatus(actor, id, status) {
  requirePerm(actor, 'tenders.write');
  const s = oneOf(txt(status), TENDER_STATUS, 'status');
  return tx(async (db) => {
    const existing = await getTenderRow(db, Number(id));
    const row = (await db.query(`UPDATE tender_opportunities SET status=$1, updated_by=$2, updated_at=now() WHERE id=$3 RETURNING ${T_COLS}`,
      [s, actor.label, existing.id])).rows[0];
    await audit(db, actor, 'tender.status', { entityType: 'tender_opportunity', entityId: row.id, before: { status: existing.status }, after: { status: s } });
    return { ok: true, item: decorateT(row) };
  });
}
async function deleteTender(actor, id) {
  requirePerm(actor, 'tenders.manage');
  return tx(async (db) => {
    const existing = await getTenderRow(db, Number(id));
    const notes = (await db.query('SELECT count(*)::int AS n FROM tender_notes WHERE tender_id=$1', [existing.id])).rows[0].n;
    await db.query('DELETE FROM tender_opportunities WHERE id=$1', [existing.id]);
    await audit(db, actor, 'tender.delete', { entityType: 'tender_opportunity', entityId: existing.id, before: decorateT(existing), meta: { notes_deleted: notes } });
    return { ok: true, deleted: existing.id };
  });
}
async function addTenderNote(actor, id, body) {
  requirePerm(actor, 'tenders.write');
  const text = txt(body, 5000);
  if (!text) bad('note body is required');
  return tx(async (db) => {
    const tender = await getTenderRow(db, Number(id));
    const note = (await db.query('INSERT INTO tender_notes(tender_id, body, author) VALUES ($1,$2,$3) RETURNING id, tender_id, body, author, created_at',
      [tender.id, text, actor.label])).rows[0];
    await audit(db, actor, 'tender.note', { entityType: 'tender_opportunity', entityId: tender.id, after: { note_id: note.id } });
    return { ok: true, note };
  });
}
async function deleteTenderNote(actor, id, noteId) {
  requirePerm(actor, 'tenders.manage');
  return tx(async (db) => {
    const tender = await getTenderRow(db, Number(id));
    const { rows } = await db.query('DELETE FROM tender_notes WHERE id=$1 AND tender_id=$2 RETURNING id, body', [Number(noteId), tender.id]);
    if (!rows[0]) throw new HttpError(404, 'note not found', 'not_found');
    await audit(db, actor, 'tender.note_delete', { entityType: 'tender_opportunity', entityId: tender.id, before: rows[0] });
    return { ok: true, deleted: rows[0].id };
  });
}


/* ---------------- tender summary, read state, executor pass (owner 6.173) ---------------- */

// Asia/Riyadh calendar boundaries for "added today / this week / this
// month": today starts at Riyadh midnight, the week on Sunday (Saudi week),
// the month on the 1st. Returned as UTC instants for created_at comparison.
function summaryBoundaries(now = new Date()) {
  const riyadh = new Date(now.getTime() + 3 * 3600e3);
  const y = riyadh.getUTCFullYear(), m = riyadh.getUTCMonth(), d = riyadh.getUTCDate();
  const midnight = (yy, mm, dd) => new Date(Date.UTC(yy, mm, dd) - 3 * 3600e3);
  return {
    today_start: midnight(y, m, d).toISOString(),
    week_start: midnight(y, m, d - riyadh.getUTCDay()).toISOString(),
    month_start: midnight(y, m, 1).toISOString(),
  };
}
async function tenderSummary(actor, now = new Date()) {
  requirePerm(actor, 'tenders.read');
  const b = summaryBoundaries(now);
  const { rows } = await pool.query(
    `SELECT count(*)::int AS total,
       count(*) FILTER (WHERE read_at IS NULL)::int AS unread,
       count(*) FILTER (WHERE created_at >= $1)::int AS today,
       count(*) FILTER (WHERE created_at >= $2)::int AS week,
       count(*) FILTER (WHERE created_at >= $3)::int AS month
     FROM tender_opportunities`, [b.today_start, b.week_start, b.month_start]);
  const newest = (await pool.query(
    `SELECT id, title, entity, source, tender_type, fit_score, status, read_at, created_at
       FROM tender_opportunities ORDER BY created_at DESC, id DESC LIMIT 1`)).rows[0] || null;
  return { ...rows[0], newest: newest ? { ...newest, unread: !newest.read_at } : null };
}
async function tenderAttention(actor) {
  requirePerm(actor, 'tenders.read');
  const { rows } = await pool.query(
    'SELECT count(*)::int AS unread FROM tender_opportunities WHERE read_at IS NULL');
  return { ok: true, unread: rows[0].unread };
}
async function markTenderRead(actor, id) {
  requirePerm(actor, 'tenders.write');
  return tx(async (db) => {
    const existing = await getTenderRow(db, Number(id));
    let row = existing;
    if (!existing.read_at) {
      row = (await db.query(
        `UPDATE tender_opportunities SET read_at=now() WHERE id=$1 RETURNING ${T_COLS}`, [existing.id])).rows[0];
      await audit(db, actor, 'tender.read', { entityType: 'tender_opportunity', entityId: row.id, after: { read_at: row.read_at } });
    }
    const unread = (await db.query(
      'SELECT count(*)::int AS n FROM tender_opportunities WHERE read_at IS NULL')).rows[0].n;
    return { ok: true, item: decorateT(row), unread };
  });
}
async function markAllTendersRead(actor) {
  requirePerm(actor, 'tenders.write');
  return tx(async (db) => {
    const { rows } = await db.query(
      'UPDATE tender_opportunities SET read_at=now() WHERE read_at IS NULL RETURNING id');
    if (rows.length) {
      await audit(db, actor, 'tender.read_all',
        { entityType: 'tender_opportunity', entityId: null, meta: { marked: rows.length } });
    }
    return { ok: true, marked: rows.length, unread: 0 };
  });
}

/* The executor («المنفذ») refresh cadence the owner sets in the tenders
 * settings tab: daily / weekly / custom every N hours. The Hub cannot wake
 * an assistant by itself — whenever an executor passes (its own scheduled
 * pass, any chat), it checks due_now here; if due it searches per the
 * binding instructions, upserts what it finds, then records the pass. */
const executorIntervalHours = (row) => (row.executor_cadence === 'weekly' ? 168
  : row.executor_cadence === 'custom' ? Number(row.executor_interval_hours || 24) : 24);
function executorStatusOf(row, now = new Date()) {
  const enabled = row ? row.executor_enabled !== false : true;
  const cadence = row && EXECUTOR_CADENCES.includes(row.executor_cadence) ? row.executor_cadence : 'daily';
  const interval = row ? executorIntervalHours({ ...row, executor_cadence: cadence }) : 24;
  const lastRun = row && row.executor_last_run_at ? new Date(row.executor_last_run_at) : null;
  const nextDue = lastRun ? new Date(lastRun.getTime() + interval * 3600e3) : null;
  const requestedAt = row && row.executor_requested_at ? new Date(row.executor_requested_at) : null;
  const pendingRequest = requestedAt ? { requested_at: requestedAt.toISOString(),
    requested_by: row.executor_requested_by || null, note: txt(row.executor_request_note, 1000) } : null;
  // An owner pass request makes the refresh due immediately, cadence aside
  // (even while the cadence toggle is off — the owner explicitly asked).
  const dueNow = !!pendingRequest || (enabled && (!nextDue || nextDue.getTime() <= now.getTime()));
  return {
    enabled, cadence,
    interval_hours: row ? Number(row.executor_interval_hours || 24) : 24,
    effective_interval_hours: interval,
    last_run_at: lastRun ? lastRun.toISOString() : null,
    last_found: row && row.executor_last_found != null ? Number(row.executor_last_found) : null,
    last_added: row && row.executor_last_added != null ? Number(row.executor_last_added) : null,
    last_summary: row ? txt(row.executor_last_summary, 2000) : '',
    last_sources_checked: row && Array.isArray(row.executor_last_sources) ? row.executor_last_sources : [],
    last_by: row ? row.executor_last_by || null : null,
    next_due_at: nextDue ? nextDue.toISOString() : null,
    due_now: dueNow,
    pending_request: pendingRequest,
    overdue: !!(enabled && nextDue && nextDue.getTime() < now.getTime()),
    updated_at: row ? row.executor_updated_at || null : null,
    updated_by: row ? row.executor_updated_by || null : null,
  };
}
const EXECUTOR_COLS = `executor_enabled, executor_cadence, executor_interval_hours,
  executor_last_run_at, executor_last_found, executor_last_added, executor_last_summary,
  executor_last_by, executor_last_sources, executor_updated_at, executor_updated_by,
  executor_requested_at, executor_requested_by, executor_request_note`;
async function tenderExecutorStatus(actor) {
  requirePerm(actor, 'tenders.read');
  const { rows } = await pool.query(`SELECT ${EXECUTOR_COLS} FROM tender_settings WHERE id=1`);
  return { ok: true, executor: executorStatusOf(rows[0]) };
}
async function saveTenderExecutor(actor, input = {}) {
  requirePerm(actor, 'tenders.manage');
  const cur = (await tenderExecutorStatus(actor)).executor;
  const enabled = has(input, 'enabled') ? !!input.enabled : cur.enabled;
  const cadence = has(input, 'cadence') ? oneOf(txt(input.cadence), EXECUTOR_CADENCES, 'cadence') : cur.cadence;
  let interval = has(input, 'interval_hours')
    ? optInt(input.interval_hours, 'interval_hours', 1, 720) : cur.interval_hours;
  if (interval == null) interval = 24;
  return tx(async (db) => {
    const row = (await db.query(
      `UPDATE tender_settings SET executor_enabled=$1, executor_cadence=$2, executor_interval_hours=$3,
         executor_updated_by=$4, executor_updated_at=now()
       WHERE id=1 RETURNING ${EXECUTOR_COLS}`,
      [enabled, cadence, interval, actor.label])).rows[0];
    const executor = executorStatusOf(row);
    await audit(db, actor, 'tender.executor_settings',
      { entityType: 'tender_settings', entityId: 1, before: cur, after: executor });
    return { ok: true, executor };
  });
}
async function recordTenderExecutorPass(actor, input = {}) {
  requirePerm(actor, 'tenders.write');
  const found = optInt(input.found_count, 'found_count', 0, 100000);
  const added = optInt(input.added_count, 'added_count', 0, 100000);
  if (found == null || added == null) bad('found_count and added_count are required');
  if (added > found) bad('added_count must not exceed found_count');
  const summary = txt(input.summary, 2000);
  const sourcesChecked = strArr(input.sources_checked, 'sources_checked', 100);
  return tx(async (db) => {
    const row = (await db.query(
      `UPDATE tender_settings SET executor_last_run_at=now(), executor_last_found=$1,
         executor_last_added=$2, executor_last_summary=$3, executor_last_by=$4, executor_last_sources=$5,
         executor_requested_at=NULL, executor_requested_by=NULL, executor_request_note=''
       WHERE id=1 RETURNING ${EXECUTOR_COLS}`,
      [found, added, summary, actor.label, JSON.stringify(sourcesChecked)])).rows[0];
    const executor = executorStatusOf(row);
    await audit(db, actor, 'tender.executor_pass',
      { entityType: 'tender_settings', entityId: 1, after: { found_count: found, added_count: added, summary, sources_checked: sourcesChecked } });
    return { ok: true, executor };
  });
}

/* ---------------- tender search instructions ---------------- */

/* Owner pass request («اطلب مرور المنفذ الآن»): recorded in the panel, makes
 * the refresh due immediately; the executor picks it up on its next pass or
 * conversation — the platform cannot wake an assistant instantly. Recording
 * the pass clears it. */
async function requestTenderExecutorPass(actor, input = {}) {
  requirePerm(actor, 'tenders.manage');
  const note = txt(input.note, 1000);
  return tx(async (db) => {
    const row = (await db.query(
      `UPDATE tender_settings SET executor_requested_at=now(), executor_requested_by=$1, executor_request_note=$2
       WHERE id=1 RETURNING ${EXECUTOR_COLS}`, [actor.label, note])).rows[0];
    const executor = executorStatusOf(row);
    await audit(db, actor, 'tender.executor_request',
      { entityType: 'tender_settings', entityId: 1, after: executor.pending_request });
    return { ok: true, executor };
  });
}
async function cancelTenderExecutorRequest(actor) {
  requirePerm(actor, 'tenders.manage');
  return tx(async (db) => {
    const cur = (await db.query(`SELECT ${EXECUTOR_COLS} FROM tender_settings WHERE id=1`)).rows[0];
    const before = executorStatusOf(cur).pending_request;
    const row = (await db.query(
      `UPDATE tender_settings SET executor_requested_at=NULL, executor_requested_by=NULL, executor_request_note=''
       WHERE id=1 RETURNING ${EXECUTOR_COLS}`)).rows[0];
    const executor = executorStatusOf(row);
    if (before) await audit(db, actor, 'tender.executor_request_cancel',
      { entityType: 'tender_settings', entityId: 1, before });
    return { ok: true, executor, cancelled: !!before };
  });
}

/* Owner 6.174 source links: extra websites the owner adds as search sources.
 * Cumulative semantics — written instructions + structured fields + EVERY
 * enabled source link run together on each pass; a source only adds where to
 * look, it never overrides the written scope (IT/telecom only, direct
 * purchase included, dedupe). source_links NULL means never saved: the
 * built-in defaults below show; once the owner saves an explicit list
 * (add/edit/toggle/delete) it is stored as-is, so deleting a default sticks. */
const DEFAULT_SOURCE_LINKS = [
  { name: 'منصة اعتماد', url: 'https://tenders.etimad.sa', enabled: true, note: 'منافسات وشراء الجهات الحكومية' },
  { name: 'منصة تنافُس', url: 'https://tanafos.sa', enabled: true, note: 'منافسات القطاع غير الربحي' },
  { name: 'منصة فرصة', url: 'https://forsah.sa', enabled: true, note: 'فرص القطاع الخاص وغير الربحي' },
];
function normalizeSourceUrl(v) {
  let s = txt(v, 2000);
  if (!s) bad('source url is required');
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:\/\//i.test(s)) bad('source url must start with http:// or https://');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u; try { u = new URL(s); } catch (_) { bad('source url must be a valid URL'); }
  if (!['http:', 'https:'].includes(u.protocol)) bad('source url must start with http:// or https://');
  if (!u.hostname.includes('.')) bad('source url must be a website address');
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
  u.hash = '';
  if ((u.protocol === 'https:' && u.port === '443') || (u.protocol === 'http:' && u.port === '80')) u.port = '';
  let path = u.pathname.replace(/\/+$/, '');
  return u.protocol + '//' + u.host + path + u.search;
}
function normalizeSourceLinks(v) {
  if (v == null) return [];
  if (!Array.isArray(v)) bad('source_links must be an array');
  if (v.length > 50) bad('source_links has too many items (max 50)');
  const seen = new Set(); const out = [];
  for (const item of v) {
    const it = typeof item === 'string' ? { url: item } : (item || {});
    const url = normalizeSourceUrl(it.url);
    const key = url.replace(/^https?:\/\//, '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name: txt(it.name, 200) || new URL(url).hostname, url,
      enabled: it.enabled === undefined ? true : !!it.enabled, note: txt(it.note, 500) });
  }
  return out;
}
const presentSourceLinks = (row) => (row && Array.isArray(row.source_links)
  ? { source_links: row.source_links, source_links_is_default: false }
  : { source_links: DEFAULT_SOURCE_LINKS.map(x => ({ ...x })), source_links_is_default: true });
async function saveTenderSourceLinks(actor, input = {}) {
  requirePerm(actor, 'tenders.manage');
  const links = normalizeSourceLinks(has(input, 'source_links') ? input.source_links : input);
  const curRow = (await pool.query('SELECT source_links FROM tender_settings WHERE id=1')).rows[0];
  const before = presentSourceLinks(curRow);
  return tx(async (db) => {
    const row = (await db.query(
      `UPDATE tender_settings SET source_links=$1, source_links_updated_by=$2, source_links_updated_at=now()
       WHERE id=1 RETURNING source_links, source_links_updated_at, source_links_updated_by`,
      [JSON.stringify(links), actor.label])).rows[0];
    await audit(db, actor, 'tender.source_links',
      { entityType: 'tender_settings', entityId: 1, before, after: { source_links: links } });
    return { ok: true, source_links: links, source_links_is_default: false,
      updated_at: row.source_links_updated_at, updated_by: row.source_links_updated_by };
  });
}

/* Owner 6.171 defaults: shown (and binding via MCP) until the owner saves
 * his own settings; saving never loses them silently — a partial save starts
 * from these defaults, and owner-saved settings are never overwritten. */
const DEFAULT_SETTINGS = {
  instructions: [
    'ابحث عن فرص المناقصات والشراء المباشر في المملكة العربية السعودية، واقتصر حصراً على فرص تقنية المعلومات والاتصالات: تطوير الأنظمة والمنصات الرقمية والمواقع والتطبيقات، الربط والتكامل مع الجهات والمنصات الحكومية، الحوسبة السحابية والاستضافة، الأمن السيبراني، البيانات والذكاء الاصطناعي، الدعم والتشغيل والصيانة التقنية، والتحول الرقمي.',
    'ابحث في جميع المنصات المشهورة في السعودية: منصة اعتماد، منصة تنافُس (tanafos.sa) الخاصة بمنافسات القطاع غير الربحي، بوابات المناقصات في الجهات الحكومية والجامعات والشركات الكبرى، والغرف التجارية، وأي منصة سعودية معروفة لفرص القطاعين العام وغير الربحي والخاص.',
    'الفرص ليست مناقصات فقط: سجّل أيضاً فرص الشراء المباشر وطلبات عروض الأسعار متى كانت ضمن تقنية المعلومات والاتصالات.',
    'تفادَ تكرار المنافسات: قبل إضافة أي فرصة راجع الفرص المسجلة (list_tender_opportunities)، وسجّل كل فرصة برقمها في المصدر ورابطها حتى تُحدَّث بدل أن تتكرر؛ وإذا ظهرت الفرصة نفسها في أكثر من منصة فسجّلها مرة واحدة واذكر المصادر الأخرى في الوصف.',
    'سجّل الفرصة كاملة كما يذكرها المصدر: العنوان والجهة والنوع (مناقصة/شراء مباشر/أخرى) والنشاط والمدينة أو المنطقة والمواعيد وقيمة الوثائق والقيمة التقديرية إن ذُكرت والمتطلبات والمستندات والأهلية، واحسب درجة الملاءمة مع أسبابها والمخاطر والخطوة التالية. لا تخترع قيمة أو موعداً أو شرطاً غير مذكور.',
  ].join('\n'),
  include_keywords: ['تقنية المعلومات', 'الاتصالات', 'تطوير أنظمة', 'منصة رقمية', 'موقع إلكتروني', 'تطبيق جوال', 'ربط وتكامل', 'تحول رقمي', 'حوسبة سحابية', 'أمن سيبراني', 'ذكاء اصطناعي', 'دعم فني وتشغيل'],
  exclude_keywords: ['إنشاءات', 'مقاولات', 'توريد أجهزة فقط', 'أثاث', 'نظافة', 'إعاشة', 'حراسات أمنية', 'تشجير'],
  activities: ['تقنية المعلومات', 'الاتصالات', 'تطوير البرمجيات والمنصات', 'التحول الرقمي', 'الأمن السيبراني', 'البيانات والذكاء الاصطناعي'],
  regions: ['كل مناطق المملكة العربية السعودية'],
  sources: ['منصة اعتماد', 'منصة تنافُس tanafos.sa (منافسات القطاع غير الربحي)', 'بوابات مناقصات الجهات الحكومية', 'الغرف التجارية السعودية', 'منصات المناقصات السعودية المعروفة للقطاعين العام والخاص'],
  min_estimated_value: null, max_estimated_value: null, min_days_to_deadline: 5,
  scoring_guidance: 'درجة الملاءمة من 100: تطابق النشاط مع قدرات NX في تقنية المعلومات والاتصالات أولاً، ثم قدرة NX على التنفيذ وحدها دون شركاء، وكفاية الوقت قبل إغلاق التقديم، ووضوح المتطلبات، وحجم الفرصة مقابل جهد التقديم والتنفيذ. اخفض الدرجة عند اشتراط خبرات أو شهادات أو تصنيفات لا تملكها NX، أو موعد ضيق، أو قيمة وثائق عالية مقابل فرصة ضعيفة.',
  exclusions: 'استبعد كل ما هو خارج تقنية المعلومات والاتصالات مهما بدا مناسباً، والمقاولات والإنشاءات والتوريدات غير التقنية، والفرص المنتهية أو التي أُغلق تقديمها، والمكررة المسجلة من قبل.',
  required_output_fields: ['title', 'entity', 'tender_type', 'source', 'external_ref', 'source_url', 'activity', 'region', 'submission_deadline', 'description', 'requirements', 'fit_score', 'score_reasons', 'next_step'],
};
const settingsUntouched = (row) => !row || (!row.updated_by && !txt(row.instructions));
const S_COLS = `instructions, include_keywords, exclude_keywords, activities, regions, sources,
  min_estimated_value::text AS min_estimated_value, max_estimated_value::text AS max_estimated_value,
  min_days_to_deadline, scoring_guidance, exclusions, required_output_fields, updated_at, updated_by,
  source_links, source_links_updated_at, source_links_updated_by, ${EXECUTOR_COLS}`;
const presentSettings = (row, isDefault) => {
  const { executor_enabled, executor_cadence, executor_interval_hours, executor_last_run_at,
    executor_last_found, executor_last_added, executor_last_summary, executor_last_by, executor_last_sources,
    executor_updated_at, executor_updated_by, executor_requested_at, executor_requested_by,
    executor_request_note, source_links, ...rest } = row;
  return { ...rest, ...presentSourceLinks(row), is_default: isDefault, executor: executorStatusOf(row) };
};
async function tenderSettings(actor) {
  requirePerm(actor, 'tenders.read');
  const { rows } = await pool.query(`SELECT ${S_COLS} FROM tender_settings WHERE id=1`);
  if (settingsUntouched(rows[0])) {
    return { ok: true, settings: { ...DEFAULT_SETTINGS, ...presentSourceLinks(rows[0]),
      source_links_updated_at: rows[0] ? rows[0].source_links_updated_at || null : null,
      source_links_updated_by: rows[0] ? rows[0].source_links_updated_by || null : null,
      updated_at: null, updated_by: null, is_default: true,
      executor: executorStatusOf(rows[0]) } };
  }
  return { ok: true, settings: presentSettings(rows[0], false) };
}
async function saveTenderSettings(actor, input = {}) {
  requirePerm(actor, 'tenders.manage');
  const cur = (await tenderSettings(actor)).settings;
  const pick = (k, fn) => (has(input, k) ? fn(input[k]) : cur[k]);
  const v = {
    instructions: pick('instructions', x => txt(x, 20000)),
    include_keywords: pick('include_keywords', x => strArr(x, 'include_keywords')),
    exclude_keywords: pick('exclude_keywords', x => strArr(x, 'exclude_keywords')),
    activities: pick('activities', x => strArr(x, 'activities')),
    regions: pick('regions', x => strArr(x, 'regions')),
    sources: pick('sources', x => strArr(x, 'sources')),
    min_estimated_value: pick('min_estimated_value', x => optMoney(x, 'min_estimated_value')),
    max_estimated_value: pick('max_estimated_value', x => optMoney(x, 'max_estimated_value')),
    min_days_to_deadline: pick('min_days_to_deadline', x => optInt(x, 'min_days_to_deadline', 0, 3650)),
    scoring_guidance: pick('scoring_guidance', x => txt(x, 10000)),
    exclusions: pick('exclusions', x => txt(x, 10000)),
    required_output_fields: pick('required_output_fields', x => strArr(x, 'required_output_fields')),
    source_links: has(input, 'source_links') ? normalizeSourceLinks(input.source_links) : null,
  };
  if (v.min_estimated_value && v.max_estimated_value && Number(v.min_estimated_value) > Number(v.max_estimated_value)) {
    bad('min_estimated_value must not exceed max_estimated_value');
  }
  return tx(async (db) => {
    const row = (await db.query(`UPDATE tender_settings SET instructions=$1, include_keywords=$2, exclude_keywords=$3,
      activities=$4, regions=$5, sources=$6, min_estimated_value=$7, max_estimated_value=$8, min_days_to_deadline=$9,
      scoring_guidance=$10, exclusions=$11, required_output_fields=$12, updated_by=$13, updated_at=now(),
      source_links=COALESCE($14::jsonb, source_links),
      source_links_updated_by=CASE WHEN $14::jsonb IS NULL THEN source_links_updated_by ELSE $13 END,
      source_links_updated_at=CASE WHEN $14::jsonb IS NULL THEN source_links_updated_at ELSE now() END
      WHERE id=1 RETURNING ${S_COLS}`,
    [v.instructions, JSON.stringify(v.include_keywords), JSON.stringify(v.exclude_keywords), JSON.stringify(v.activities),
      JSON.stringify(v.regions), JSON.stringify(v.sources), v.min_estimated_value, v.max_estimated_value,
      v.min_days_to_deadline, v.scoring_guidance, v.exclusions, JSON.stringify(v.required_output_fields), actor.label,
      v.source_links === null ? null : JSON.stringify(v.source_links)])).rows[0];
    await audit(db, actor, 'tender.settings', { entityType: 'tender_settings', entityId: 1, before: cur, after: row });
    return { ok: true, settings: presentSettings(row, false) };
  });
}
async function tenderSearchInstructions(actor) {
  const { settings } = await tenderSettings(actor);
  // MCP sees only enabled source links; disabled ones are excluded entirely.
  settings.source_links = (settings.source_links || []).filter(x => x.enabled !== false);
  return { ok: true,
    binding: 'These are the owner\'s binding instructions for searching tender opportunities. Read them BEFORE searching, obey every include/exclude rule, value range, deadline minimum and scoring guidance, and record each found opportunity with upsert_tender_opportunity (it dedupes on source+external_ref or source_url). Never invent an opportunity, a value, a deadline or a requirement: copy only what the source states, and leave unknown fields empty. Executor pass (owner 6.173): settings.executor carries the refresh cadence the owner set (daily/weekly/custom hours), the last pass and next_due_at. Whenever you pass by the Hub and executor.due_now is true, you MUST run the opportunities update in that same pass: search per these instructions, upsert every matching opportunity, then call record_tender_executor_pass with found_count (matching opportunities seen), added_count (newly recorded) and a short summary. If due_now is false and the owner did not ask for a search, do not re-search. If executor.pending_request is set, the owner explicitly asked from the panel for a pass now («اطلب مرور المنفذ الآن», with an optional note): run the update in this same pass regardless of cadence, honour the note, and recording the pass clears the request. Source links (owner 6.174): settings.source_links lists the owner extra source websites — CUMULATIVE, never alternative: on every search/pass you MUST check EVERY enabled source link IN ADDITION TO the written instructions and structured fields, so no source is skipped. Sources only add where to look; they never override the written scope — the IT/telecom-only limit, direct-purchase inclusion, exclusions and dedupe bind results from every source. If a source is unreachable or login-walled, note it in the pass summary and continue with the others; pass sources_checked (the source names/URLs you actually checked) to record_tender_executor_pass.',
    settings };
}

module.exports = {
  CATEGORIES, DEFAULT_SETTINGS, DEFAULT_SOURCE_LINKS, TENDER_STATUS, TENDER_TYPES, EXECUTOR_CADENCES,
  normalizeSourceLinks, normalizeSourceUrl,
  urgencyOf, riyadhToday, summaryBoundaries, executorStatusOf,
  listCompliance, complianceSummary, upsertCompliance, deleteCompliance,
  listTenders, getTender, upsertTender, updateTenderStatus, deleteTender,
  addTenderNote, deleteTenderNote, tenderSettings, saveTenderSettings, tenderSearchInstructions,
  tenderSummary, tenderAttention, markTenderRead, markAllTendersRead,
  tenderExecutorStatus, saveTenderExecutor, recordTenderExecutorPass, saveTenderSourceLinks,
  requestTenderExecutorPass, cancelTenderExecutorRequest,
};
