'use strict';
/* Customers & opportunities (Spec §44 foundation, §32 Customers section): read views that
 * tie leads, opportunities, referrals and payments together. Creation happens through
 * lead conversion (leads service). */
const { query, tx } = require('../../db/pool');
const { requirePerm, can } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { HttpError } = require('../../lib/http');

async function listCustomers(actor, { q } = {}) {
  requirePerm(actor, 'customers.read');
  const args = []; let where = '';
  if (q) { args.push(`%${String(q).slice(0, 80)}%`); where = 'WHERE c.name ILIKE $1 OR c.company_name ILIKE $1 OR c.email ILIKE $1 OR c.phone ILIKE $1'; }
  const { rows } = await query(`SELECT c.*, (SELECT count(*)::int FROM opportunities o WHERE o.customer_id=c.id) AS opportunities,
      (SELECT count(*)::int FROM opportunities o WHERE o.customer_id=c.id AND o.status='open') AS open_opportunities,
      (SELECT ap.display_name FROM referrals r JOIN affiliate_profiles ap ON ap.id=r.profile_id WHERE r.customer_id=c.id ORDER BY r.id LIMIT 1) AS affiliate_name
    FROM customers c ${where} ORDER BY c.created_at DESC LIMIT 300`, args);
  return { items: rows.map(c => ({ id: Number(c.id), kind: c.kind, name: c.name, company_name: c.company_name, email: c.email, phone: c.phone, opportunities: c.opportunities, open_opportunities: c.open_opportunities, affiliate_name: c.affiliate_name, created_at: c.created_at })) };
}
async function getCustomer(actor, id) {
  requirePerm(actor, 'customers.read');
  const c = (await query('SELECT * FROM customers WHERE id=$1', [Number(id) || 0])).rows[0];
  if (!c) throw new HttpError(404, 'customer not found', 'not_found');
  const opps = (await query(`SELECT o.*, l.ref_code AS lead_ref, r.id AS referral_id, r.status AS referral_status, ap.display_name AS affiliate_name, ap.id AS affiliate_id
    FROM opportunities o LEFT JOIN hub_leads l ON l.id=o.lead_id LEFT JOIN referrals r ON r.opportunity_id=o.id LEFT JOIN affiliate_profiles ap ON ap.id=r.profile_id
    WHERE o.customer_id=$1 ORDER BY o.id DESC`, [c.id])).rows;
  const leads = (await query(`SELECT id, ref_code, source, status, created_at FROM hub_leads WHERE customer_id=$1 ORDER BY id DESC`, [c.id])).rows;
  const payments = can(actor, 'payments.read') ? (await query(`SELECT id, ref, amount, currency, status, paid_at, opportunity_id FROM payment_records WHERE customer_id=$1 ORDER BY id DESC`, [c.id])).rows : null;
  return { id: Number(c.id), kind: c.kind, name: c.name, company_name: c.company_name, email: c.email, phone: c.phone, created_at: c.created_at,
    opportunities: opps.map(o => ({ id: Number(o.id), title: o.title, interest: o.interest, status: o.status, lead_id: o.lead_id && Number(o.lead_id), lead_ref: o.lead_ref,
      referral_id: o.referral_id && Number(o.referral_id), referral_status: o.referral_status, affiliate_name: o.affiliate_name, affiliate_id: o.affiliate_id && Number(o.affiliate_id), created_at: o.created_at })),
    leads: leads.map(l => ({ ...l, id: Number(l.id) })), payments: payments && payments.map(p => ({ ...p, id: Number(p.id), opportunity_id: p.opportunity_id && Number(p.opportunity_id) })) };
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
module.exports = { listCustomers, getCustomer, setOpportunityStatus };
