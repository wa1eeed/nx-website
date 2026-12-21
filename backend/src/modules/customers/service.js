'use strict';
/* Customers & opportunities (Spec §44 foundation, §32 Customers section; owner 6.90).
 * A customer exists only after a lead is converted (leads service). Here the owner
 * can see the full picture (opportunities, leads, request history, payments), edit
 * contact details, set a status (active / inactive / blocked), keep notes, and
 * soft-delete with a reason. Deletion is settings.manage only, audited, blocked
 * while open opportunities or live payments exist, and never deletes leads,
 * requests. */
const { query, tx } = require('../../db/pool');
const { requirePerm, can } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { FORMATS } = require('../../core/schema');
const { HttpError } = require('../../lib/http');

const STATUSES = ['active', 'inactive', 'blocked'];
const fail = (s, m, c = 'bad_request') => { throw new HttpError(s, m, c); };
const clean = (v, max) => { if (v == null) return null; const t = String(v).replace(/[\u0000-\u0008\u000b-\u001f<>]/g, '').trim(); return t ? t.slice(0, max) : null; };
function normPhone(v) {
  if (!v) return null;
  let p = String(v).replace(/[\s()-]/g, '').replace(/^00/, '+');
  if (/^05\d{8}$/.test(p)) p = '+966' + p.slice(1);
  return FORMATS.phone(p) ? p : null;
}
const present = (c) => ({
  id: Number(c.id), kind: c.kind, name: c.name, company_name: c.company_name, email: c.email, phone: c.phone,
  status: c.status || 'active', notes: c.notes || null, created_at: c.created_at, updated_at: c.updated_at || null,
  deleted_at: c.deleted_at || null, deleted_by: c.deleted_by || null, delete_reason: c.delete_reason || null,
});

async function listCustomers(actor, { q, status, deleted } = {}) {
  requirePerm(actor, 'customers.read');
  if (deleted === '1') requirePerm(actor, 'settings.manage'); // the trash is owner-only
  const args = []; const where = [deleted === '1' ? 'c.deleted_at IS NOT NULL' : 'c.deleted_at IS NULL'];
  if (status && STATUSES.includes(status)) { args.push(status); where.push(`c.status=$${args.length}`); }
  if (q) { args.push(`%${String(q).slice(0, 80)}%`); where.push(`(c.name ILIKE $${args.length} OR c.company_name ILIKE $${args.length} OR c.email ILIKE $${args.length} OR c.phone ILIKE $${args.length})`); }
  const { rows } = await query(`SELECT c.*, (SELECT count(*)::int FROM opportunities o WHERE o.customer_id=c.id) AS opportunities,
      (SELECT count(*)::int FROM opportunities o WHERE o.customer_id=c.id AND o.status='open') AS open_opportunities,
      (SELECT count(*)::int FROM form_submissions s JOIN hub_leads l ON l.id=s.lead_id WHERE l.customer_id=c.id AND s.deleted_at IS NULL) AS requests,
      (SELECT ap.display_name FROM referrals r JOIN affiliate_profiles ap ON ap.id=r.profile_id WHERE r.customer_id=c.id ORDER BY r.id LIMIT 1) AS affiliate_name
    FROM customers c WHERE ${where.join(' AND ')} ORDER BY c.created_at DESC LIMIT 300`, args);
  const counts = (await query(`SELECT status, count(*)::int AS n FROM customers WHERE deleted_at IS NULL GROUP BY status`)).rows;
  return { items: rows.map(c => ({ ...present(c), opportunities: c.opportunities, open_opportunities: c.open_opportunities, requests: c.requests, affiliate_name: c.affiliate_name })),
    counts: Object.fromEntries(counts.map(x => [x.status, x.n])) };
}

async function customerRow(db, id, { allowDeleted = false } = {}) {
  const c = (await db.query('SELECT * FROM customers WHERE id=$1', [Number(id) || 0])).rows[0];
  if (!c || (c.deleted_at && !allowDeleted)) fail(404, 'customer not found', 'not_found');
  return c;
}

async function getCustomer(actor, id) {
  requirePerm(actor, 'customers.read');
  const c = await customerRow({ query }, id, { allowDeleted: can(actor, 'settings.manage') });
  const opps = (await query(`SELECT o.*, l.ref_code AS lead_ref, r.id AS referral_id, r.status AS referral_status, ap.display_name AS affiliate_name, ap.id AS affiliate_id
    FROM opportunities o LEFT JOIN hub_leads l ON l.id=o.lead_id LEFT JOIN referrals r ON r.opportunity_id=o.id LEFT JOIN affiliate_profiles ap ON ap.id=r.profile_id
    WHERE o.customer_id=$1 ORDER BY o.id DESC`, [c.id])).rows;
  const leads = (await query(`SELECT id, ref_code, source, status, created_at, deleted_at, merged_into_id FROM hub_leads WHERE customer_id=$1 ORDER BY id DESC`, [c.id])).rows;
  // request history through every linked lead, including a deleted lead's requests
  // (deleting a lead keeps its requests; deleting a request hides only that request)
  const requests = (await query(`SELECT s.id, s.ref_code, s.status, s.created_at, s.duplicate, f.name AS form_name, l.id AS lead_id, l.ref_code AS lead_ref, l.deleted_at AS lead_deleted_at
    FROM form_submissions s JOIN forms f ON f.id=s.form_id JOIN hub_leads l ON l.id=s.lead_id
    WHERE l.customer_id=$1 AND s.deleted_at IS NULL ORDER BY s.created_at DESC LIMIT 100`, [c.id])).rows;
  const payments = can(actor, 'payments.read') ? (await query(`SELECT id, ref, amount, currency, status, paid_at, opportunity_id FROM payment_records WHERE customer_id=$1 ORDER BY id DESC`, [c.id])).rows : null;
  return { ...present(c),
    opportunities: opps.map(o => ({ id: Number(o.id), title: o.title, interest: o.interest, status: o.status, lead_id: o.lead_id && Number(o.lead_id), lead_ref: o.lead_ref,
      referral_id: o.referral_id && Number(o.referral_id), referral_status: o.referral_status, affiliate_name: o.affiliate_name, affiliate_id: o.affiliate_id && Number(o.affiliate_id), created_at: o.created_at })),
    leads: leads.map(l => ({ id: Number(l.id), ref_code: l.ref_code, source: l.source, status: l.status, created_at: l.created_at, deleted: !!l.deleted_at, merged: !!l.merged_into_id })),
    requests: requests.map(r => ({ id: Number(r.id), ref_code: r.ref_code, status: r.status, created_at: r.created_at, form_name: r.form_name,
      lead_id: Number(r.lead_id), lead_ref: r.lead_ref, lead_deleted: !!r.lead_deleted_at })),
    payments: payments && payments.map(p => ({ ...p, id: Number(p.id), opportunity_id: p.opportunity_id && Number(p.opportunity_id) })) };
}

async function updateCustomer(actor, id, input = {}) {
  requirePerm(actor, 'customers.write');
  await tx(async (db) => {
    const c = await customerRow(db, id);
    const changes = {};
    if (input.name !== undefined) { const v = clean(input.name, 160); if (!v) fail(400, 'name is required'); changes.name = v; }
    if (input.company_name !== undefined) changes.company_name = clean(input.company_name, 160);
    if (input.kind !== undefined) { if (!['person', 'company'].includes(input.kind)) fail(400, 'kind must be person or company'); changes.kind = input.kind; }
    if (input.status !== undefined) { if (!STATUSES.includes(input.status)) fail(400, `status must be one of ${STATUSES.join(', ')}`); changes.status = input.status; }
    if (input.notes !== undefined) changes.notes = clean(input.notes, 4000);
    if (input.email !== undefined) { const e = input.email ? String(input.email).trim().toLowerCase() : null; if (e && !FORMATS.email(e)) fail(400, 'invalid email'); changes.email = e; }
    if (input.phone !== undefined) { const p = input.phone ? normPhone(input.phone) : null; if (input.phone && !p) fail(400, 'invalid phone'); changes.phone = p; }
    if (!Object.keys(changes).length) return;
    const keys = Object.keys(changes);
    await db.query(`UPDATE customers SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(', ')}, updated_at=now() WHERE id=$1`, [c.id, ...keys.map(k => changes[k])]);
    await audit(db, actor, 'customer.update', { entityType: 'customer', entityId: c.id, before: Object.fromEntries(keys.map(k => [k, c[k]])), after: changes });
  });
  return getCustomer(actor, id);
}

async function deleteCustomer(actor, id, x = {}) {
  requirePerm(actor, 'settings.manage');
  const reason = clean(x.reason, 500);
  if (!reason) fail(400, 'delete reason is required');
  await tx(async (db) => {
    const c = await customerRow(db, id, { allowDeleted: true });
    if (c.deleted_at) fail(409, 'customer is already deleted', 'conflict');
    const open = Number((await db.query(`SELECT count(*) FROM opportunities WHERE customer_id=$1 AND status='open'`, [c.id])).rows[0].count);
    const live = Number((await db.query(`SELECT count(*) FROM payment_records WHERE customer_id=$1 AND status IN ('pending','confirmed','partially_refunded')`, [c.id])).rows[0].count);
    // Money guards (owner 6.126): outstanding invoices and open commissions
    // block deletion too, not only open opportunities/live payments.
    const inv = Number((await db.query(`SELECT count(*) FROM invoices WHERE customer_id=$1 AND status IN ('issued','partially_paid')`, [c.id])).rows[0].count);
    const com = Number((await db.query(`SELECT count(*) FROM commission_records c JOIN referrals r ON r.id=c.referral_id
      WHERE r.customer_id=$1 AND c.status IN ('pending','under_review','approved','payable')`, [c.id])).rows[0].count);
    if (open || live || inv || com) fail(409, `cannot delete: ${open} open opportunities, ${live} live payments, ${inv} outstanding invoices and ${com} open commissions. Close or settle them first.`, 'money_attached');
    await db.query('UPDATE customers SET deleted_at=now(), deleted_by=$2, delete_reason=$3, updated_at=now() WHERE id=$1', [c.id, actor.label, reason]);
    await audit(db, actor, 'customer.delete', { entityType: 'customer', entityId: c.id, before: { name: c.name, status: c.status }, after: { deleted: true, reason } });
  });
  return { ok: true };
}
async function restoreCustomer(actor, id) {
  requirePerm(actor, 'settings.manage');
  await tx(async (db) => {
    const c = await customerRow(db, id, { allowDeleted: true });
    if (!c.deleted_at) fail(409, 'customer is not deleted', 'conflict');
    if (c.purged_at) fail(409, 'this record was purged after 90 days in the trash and can no longer be restored', 'purged');
    const clash = (await db.query(`SELECT id FROM customers WHERE id<>$1 AND deleted_at IS NULL
        AND (($2::text IS NOT NULL AND lower(email)=lower($2)) OR ($3::text IS NOT NULL AND phone=$3)) LIMIT 1`,
      [c.id, c.email, c.phone])).rows[0];
    if (clash) fail(409, `a live customer #${clash.id} already carries this email/phone; restoring would duplicate it`, 'duplicate');
    await db.query('UPDATE customers SET deleted_at=NULL, deleted_by=NULL, delete_reason=NULL, updated_at=now() WHERE id=$1', [c.id]);
    await audit(db, actor, 'customer.restore', { entityType: 'customer', entityId: c.id, after: { deleted: false } });
  });
  return getCustomer(actor, id);
}

// won/lost is a sales outcome; it never makes a referral successful (only a confirmed payment does, §43)
async function setOpportunityStatus(actor, id, status) {
  requirePerm(actor, 'customers.write');
  if (!['open', 'won', 'lost'].includes(status)) throw new HttpError(400, 'status must be open, won or lost', 'bad_request');
  return tx(async (db) => {
    const o = (await db.query('SELECT * FROM opportunities WHERE id=$1 FOR UPDATE', [Number(id) || 0])).rows[0];
    if (!o) throw new HttpError(404, 'opportunity not found', 'not_found');
    await db.query('UPDATE opportunities SET status=$2, updated_at=now() WHERE id=$1', [o.id, status]);
    await audit(db, actor, 'opportunity.status', { entityType: 'opportunity', entityId: o.id, before: { status: o.status }, after: { status } });
    return { id: Number(o.id), status };
  });
}
module.exports = { STATUSES, listCustomers, getCustomer, updateCustomer, deleteCustomer, restoreCustomer, setOpportunityStatus };
