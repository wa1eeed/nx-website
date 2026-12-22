'use strict';
/* Payments & commissions (Spec §43, §47–§50, §52).
 *
 *  - A payment record starts `pending`. Only a human with payments.confirm (or a
 *    signature-verified provider webhook) confirms it; an unconfirmed payment never
 *    makes a referral successful or earns a commission (§47).
 *  - On confirmation, ONE code path (processConfirmed) runs the §47 steps 1–10 for every
 *    source: manual, webhook, future gateways (§48).
 *  - A referral becomes `successful` at its first confirmed payment whose eligible net is
 *    above zero and at least the admin minimum (hub_finance.min_success_payment).
 *  - Commissions come only from an ACTIVE rule the admin created. No rule → the referral
 *    is still successful and the commission is `under_review` with no amount (§47 last line).
 *  - Base = eligible net actually paid (excl. VAT, minus refunds). One commission per payment.
 *    The rule is frozen into rule_snapshot (§49).
 *  - Ledger is append-only; balances are sums of bucket deltas (§50). Refunds and
 *    reversals add entries, never edit or delete history.
 *  - Money: NUMERIC in SQL, integer halalas here (lib/money). */
const crypto = require('crypto');
const { query, tx } = require('../../db/pool');
const { requirePerm, can } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { emit } = require('../../core/events');
const { getSetting, putSetting } = require('../../core/settings');
const { HttpError } = require('../../lib/http');
const M = require('../../lib/money');
const secrets = require('../../core/secrets');

const fail = (s, m, c = 'bad_request') => { throw new HttpError(s, m, c); };
const REF_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ref = (prefix) => prefix + Array.from(crypto.randomBytes(6), b => REF_CHARS[b % REF_CHARS.length]).join('');
const clean = (v, max) => { if (v == null) return null; const s = String(v).replace(/[\u0000-\u0008\u000b-\u001f<>]/g, '').trim(); return s ? s.slice(0, max) : null; };
const METHODS = ['bank_transfer', 'payment_gateway', 'card', 'other'];
const FINANCE_DEFAULTS = { min_success_payment: 0, four_eyes: false, default_currency: 'SAR', min_withdrawal: '100.00', withdrawals_enabled: true };
const financeSettings = async (db = { query }) => ({ ...FINANCE_DEFAULTS, ...(await getSetting(db, 'hub_finance')) });
const H = (v) => (v == null ? null : M.toHalalas(String(v)));          // NUMERIC string -> halalas
const Hs = (v) => { const s = String(v == null ? '0' : v); return s.startsWith('-') ? -H(s.slice(1)) : H(s); }; // signed (ledger balances can go negative)
const S = (h) => (h == null ? null : M.fromHalalas(h));                  // halalas -> "0.00"
const isoDate = (v, field) => { const s = String(v || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s))) fail(400, `${field} must be YYYY-MM-DD`); return s; };
const today = () => new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------- ledger
const BUCKET = { pending: 'pending_delta', under_review: 'pending_delta', approved: 'approved_delta', payable: 'payable_delta', paid: 'payable_delta' };
async function ledger(db, e) {
  const d = { pending_delta: 0, approved_delta: 0, payable_delta: 0, paid_delta: 0, reversed_delta: 0, ...e.deltas };
  await db.query(`INSERT INTO commission_ledger(profile_id, commission_id, payment_id, refund_id, payout_id, entry_type, pending_delta, approved_delta, payable_delta, paid_delta, reversed_delta, currency, reason, actor_label)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
  [e.profile_id, e.commission_id || null, e.payment_id || null, e.refund_id || null, e.payout_id || null, e.type,
    S(d.pending_delta), S(d.approved_delta), S(d.payable_delta), S(d.paid_delta), S(d.reversed_delta), e.currency || 'SAR', e.reason || null, e.actor]);
}
async function balances(db, profileId) {
  const r = (await db.query(`SELECT currency, sum(pending_delta) AS pending, sum(approved_delta) AS approved, sum(payable_delta) AS payable,
      sum(paid_delta) AS paid, sum(reversed_delta) AS reversed FROM commission_ledger WHERE profile_id=$1 GROUP BY currency ORDER BY currency`, [profileId])).rows;
  return r.map(x => ({ currency: x.currency, pending: x.pending, approved: x.approved, payable: x.payable, paid: x.paid, reversed: x.reversed }));
}

// ---------------------------------------------------------------- rules (§49)
// Specificity: affiliate 16, group 8, page/site-offer 5, campaign 4, product 2. Highest wins; ties → newest effective_from, newest id.
async function findRule(db, { profileId, productId, pageId, siteOfferId, date, currency }) {
  const { rows } = await db.query(`SELECT r.*,
      (CASE WHEN r.profile_id IS NOT NULL THEN 16 ELSE 0 END + CASE WHEN r.group_id IS NOT NULL THEN 8 ELSE 0 END +
       CASE WHEN r.page_id IS NOT NULL THEN 5 ELSE 0 END + CASE WHEN r.site_offer_id IS NOT NULL THEN 5 ELSE 0 END +
       CASE WHEN r.campaign_id IS NOT NULL THEN 4 ELSE 0 END +
       CASE WHEN r.product_id IS NOT NULL THEN 2 ELSE 0 END) AS specificity
    FROM commission_rules r
    WHERE r.status='active' AND r.effective_from <= $4::date AND (r.effective_until IS NULL OR r.effective_until >= $4::date)
      AND (r.profile_id IS NULL OR r.profile_id = $1)
      AND (r.group_id IS NULL OR EXISTS (SELECT 1 FROM affiliate_group_members m WHERE m.group_id=r.group_id AND m.profile_id=$1))
      AND (r.product_id IS NULL OR r.product_id = $2)
      AND (r.page_id IS NULL OR r.page_id = $3)
      AND (r.site_offer_id IS NULL OR r.site_offer_id = $6)
      AND (r.campaign_id IS NULL OR EXISTS (SELECT 1 FROM campaign_pages cp WHERE cp.campaign_id=r.campaign_id AND cp.page_id=$3))
      AND ($5::text IS NULL OR r.currency = $5 OR r.kind = 'percentage')
    ORDER BY specificity DESC, r.effective_from DESC, r.id DESC LIMIT 1`, [profileId, productId || null, pageId || null, date, currency || null, siteOfferId || null]);
  return rows[0] || null;
}
const snapshot = (r) => ({ id: Number(r.id), name: r.name, kind: r.kind, rate: r.rate, fixed_amount: r.fixed_amount, currency: r.currency, applies_to: r.applies_to,
  min_payment: r.min_payment, holding_days: r.holding_days, approval: r.approval, scope: { profile_id: r.profile_id && Number(r.profile_id), group_id: r.group_id && Number(r.group_id),
    product_id: r.product_id, page_id: r.page_id && Number(r.page_id), site_offer_id: r.site_offer_id && Number(r.site_offer_id), campaign_id: r.campaign_id && Number(r.campaign_id) }, effective_from: r.effective_from, effective_until: r.effective_until });
// Commission (halalas) for a base under a frozen rule; 0 when the base is below the rule minimum.
function calc(snap, baseH) {
  if (baseH <= 0) return 0;
  if (baseH < H(snap.min_payment || '0')) return 0;
  return snap.kind === 'percentage' ? M.percentOf(baseH, M.rateUnits(snap.rate)) : H(snap.fixed_amount);
}
const describeRule = (r, lang = 'ar') => {
  if (r.public_note) return r.public_note;
  if (r.kind === 'percentage') return lang === 'en' ? `${Number(r.rate)}% of the net amount actually paid (excluding VAT)` : `${Number(r.rate)}% من صافي المبلغ المدفوع فعليا (بدون ضريبة القيمة المضافة)`;
  return lang === 'en' ? `${r.fixed_amount} ${r.currency} per qualifying payment` : `${r.fixed_amount} ${r.currency} عن كل دفعة مؤهلة`;
};

const RULE_FIELDS = ['name', 'kind', 'rate', 'fixed_amount', 'currency', 'profile_id', 'group_id', 'product_id', 'page_id', 'site_offer_id', 'campaign_id', 'applies_to', 'min_payment', 'holding_days', 'approval', 'effective_from', 'effective_until', 'public_note'];
async function normRule(db, input, prev = {}) {
  const r = { ...prev };
  for (const k of RULE_FIELDS) if (input[k] !== undefined) r[k] = input[k] === '' ? null : input[k];
  r.name = clean(r.name, 120); if (!r.name) fail(400, 'name is required');
  if (!['percentage', 'fixed'].includes(r.kind)) fail(400, 'kind must be percentage or fixed');
  if (r.kind === 'percentage') { M.rateUnits(r.rate); r.rate = String(r.rate); r.fixed_amount = null; } else { r.fixed_amount = S(M.toHalalas(r.fixed_amount, 'fixed_amount')); if (H(r.fixed_amount) <= 0) fail(400, 'fixed_amount must be above 0'); r.rate = null; }
  r.currency = String(r.currency || 'SAR').toUpperCase(); if (!/^[A-Z]{3}$/.test(r.currency)) fail(400, 'currency must be a 3-letter code');
  r.applies_to = r.applies_to || 'all_payments'; if (!['all_payments', 'first_payment'].includes(r.applies_to)) fail(400, 'applies_to must be all_payments or first_payment');
  r.approval = r.approval || 'manual'; if (!['manual', 'auto_after_hold'].includes(r.approval)) fail(400, 'approval must be manual or auto_after_hold');
  r.min_payment = S(r.min_payment == null ? 0 : M.toHalalas(r.min_payment, 'min_payment'));
  r.holding_days = r.holding_days == null ? 30 : Number(r.holding_days); if (!Number.isInteger(r.holding_days) || r.holding_days < 0 || r.holding_days > 365) fail(400, 'holding_days must be 0-365');
  r.effective_from = isoDate(r.effective_from || today(), 'effective_from');
  if (r.effective_until) { r.effective_until = isoDate(r.effective_until, 'effective_until'); if (r.effective_until < r.effective_from) fail(400, 'effective_until is before effective_from'); }
  if (r.page_id && r.campaign_id) fail(400, 'choose a page or a campaign, not both');
  if (r.site_offer_id && (r.page_id || r.campaign_id)) fail(400, 'choose a site offer, a page or a campaign, not more than one');
  const exists = async (sql, id, what) => { if (id != null && !(await db.query(sql, [id])).rows[0]) fail(400, `${what} ${id} not found`); };
  await exists('SELECT 1 FROM affiliate_profiles WHERE id=$1', r.profile_id, 'affiliate');
  await exists('SELECT 1 FROM affiliate_groups WHERE id=$1', r.group_id, 'group');
  await exists('SELECT 1 FROM products WHERE id=$1', r.product_id, 'product');
  await exists('SELECT 1 FROM landing_pages WHERE id=$1', r.page_id, 'page');
  await exists('SELECT 1 FROM site_offers WHERE id=$1', r.site_offer_id, 'site offer');
  await exists('SELECT 1 FROM campaigns WHERE id=$1', r.campaign_id, 'campaign');
  r.public_note = clean(r.public_note, 300);
  return r;
}
const presentRule = (r) => ({ id: Number(r.id), name: r.name, kind: r.kind, rate: r.rate, fixed_amount: r.fixed_amount, currency: r.currency,
  profile_id: r.profile_id && Number(r.profile_id), affiliate_name: r.affiliate_name || null, group_id: r.group_id && Number(r.group_id), group_name: r.group_name || null,
  product_id: r.product_id, product_name: r.product_name || null, page_id: r.page_id && Number(r.page_id), page_slug: r.page_slug || null, site_offer_id: r.site_offer_id && Number(r.site_offer_id), site_offer_path: r.site_offer_path || null, campaign_id: r.campaign_id && Number(r.campaign_id), campaign_name: r.campaign_name || null,
  applies_to: r.applies_to, min_payment: r.min_payment, holding_days: r.holding_days, approval: r.approval, effective_from: r.effective_from, effective_until: r.effective_until,
  status: r.status, public_note: r.public_note, summary: describeRule(r), created_by: r.created_by, activated_by: r.activated_by, activated_at: r.activated_at, created_at: r.created_at, updated_at: r.updated_at,
  ...(r.uses != null ? { commissions: Number(r.uses) } : {}) });
const RULE_SELECT = `SELECT r.*, ap.display_name AS affiliate_name, g.name AS group_name, pr.name_ar AS product_name, lp.slug AS page_slug, so.path AS site_offer_path, c.name AS campaign_name,
  (SELECT count(*) FROM commission_records x WHERE x.rule_id=r.id) AS uses
  FROM commission_rules r LEFT JOIN affiliate_profiles ap ON ap.id=r.profile_id LEFT JOIN affiliate_groups g ON g.id=r.group_id
  LEFT JOIN products pr ON pr.id=r.product_id LEFT JOIN landing_pages lp ON lp.id=r.page_id LEFT JOIN site_offers so ON so.id=r.site_offer_id LEFT JOIN campaigns c ON c.id=r.campaign_id`;

async function listRules(actor, { status } = {}) {
  requirePerm(actor, 'commissions.read');
  const { rows } = await query(`${RULE_SELECT} ${status ? 'WHERE r.status=$1' : ''} ORDER BY (r.status='active') DESC, r.created_at DESC`, status ? [status] : []);
  return { items: rows.map(presentRule) };
}
async function getRule(db, id) {
  const r = (await db.query(`${RULE_SELECT} WHERE r.id=$1`, [Number(id) || 0])).rows[0];
  if (!r) fail(404, 'rule not found', 'not_found');
  return r;
}
async function saveRule(actor, id, input = {}) {
  requirePerm(actor, 'commissions.manage');
  return tx(async (db) => {
    if (!id) {
      const r = await normRule(db, input);
      const row = (await db.query(`INSERT INTO commission_rules(name, kind, rate, fixed_amount, currency, profile_id, group_id, product_id, page_id, site_offer_id, campaign_id, applies_to, min_payment, holding_days, approval, effective_from, effective_until, public_note, created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING id`,
      [r.name, r.kind, r.rate, r.fixed_amount, r.currency, r.profile_id, r.group_id, r.product_id, r.page_id, r.site_offer_id, r.campaign_id, r.applies_to, r.min_payment, r.holding_days, r.approval, r.effective_from, r.effective_until, r.public_note, actor.label])).rows[0];
      await audit(db, actor, 'commission_rule.create', { entityType: 'commission_rule', entityId: row.id, after: r });
      return presentRule(await getRule(db, row.id));
    }
    const prev = await getRule(db, id);
    if (prev.status === 'archived') fail(409, 'archived rules cannot change', 'conflict');
    let next;
    if (prev.status === 'active') {
      // An active rule's terms are what past and pending commissions were computed with.
      // Only its end date and public note can change; new terms = a new rule (§49 snapshot rule).
      const allowed = ['effective_until', 'public_note'];
      const bad = Object.keys(input).filter(k => RULE_FIELDS.includes(k) && !allowed.includes(k) && String(input[k] ?? '') !== String(prev[k] ?? ''));
      if (bad.length) fail(409, `active rules only change effective_until and public_note (archive it and create a new rule to change ${bad.join(', ')})`, 'conflict');
      next = { ...prev };
      if (input.effective_until !== undefined) next.effective_until = input.effective_until ? isoDate(input.effective_until, 'effective_until') : null;
      if (next.effective_until && next.effective_until < String(prev.effective_from instanceof Date ? prev.effective_from.toISOString().slice(0, 10) : prev.effective_from)) fail(400, 'effective_until is before effective_from');
      if (input.public_note !== undefined) next.public_note = clean(input.public_note, 300);
    } else {
      const base = { ...prev, effective_from: prev.effective_from instanceof Date ? prev.effective_from.toISOString().slice(0, 10) : prev.effective_from,
        effective_until: prev.effective_until instanceof Date ? prev.effective_until.toISOString().slice(0, 10) : prev.effective_until };
      next = await normRule(db, input, base);
    }
    await db.query(`UPDATE commission_rules SET name=$2, kind=$3, rate=$4, fixed_amount=$5, currency=$6, profile_id=$7, group_id=$8, product_id=$9, page_id=$10, site_offer_id=$11, campaign_id=$12,
      applies_to=$13, min_payment=$14, holding_days=$15, approval=$16, effective_from=$17, effective_until=$18, public_note=$19, updated_at=now() WHERE id=$1`,
    [prev.id, next.name, next.kind, next.rate, next.fixed_amount, next.currency, next.profile_id, next.group_id, next.product_id, next.page_id, next.site_offer_id, next.campaign_id,
      next.applies_to, next.min_payment, next.holding_days, next.approval, next.effective_from, next.effective_until, next.public_note]);
    await audit(db, actor, 'commission_rule.update', { entityType: 'commission_rule', entityId: prev.id, before: presentRule(prev), after: next });
    return presentRule(await getRule(db, prev.id));
  });
}
async function setRuleStatus(actor, id, status) {
  requirePerm(actor, 'commissions.manage');
  if (!['active', 'archived'].includes(status)) fail(400, 'status must be active or archived');
  return tx(async (db) => {
    const r = await getRule(db, id);
    if (r.status === status) return presentRule(r);
    if (r.status === 'archived') fail(409, 'archived rules stay archived; create a new rule', 'conflict');
    await db.query(`UPDATE commission_rules SET status=$2, activated_by=CASE WHEN $2='active' THEN $3 ELSE activated_by END, activated_at=CASE WHEN $2='active' THEN now() ELSE activated_at END, updated_at=now() WHERE id=$1`, [r.id, status, actor.label]);
    await audit(db, actor, `commission_rule.${status === 'active' ? 'activate' : 'archive'}`, { entityType: 'commission_rule', entityId: r.id, before: { status: r.status }, after: { status } });
    return presentRule(await getRule(db, r.id));
  });
}

// ---------------------------------------------------------------- payments (§47)
const PAY_SELECT = `SELECT p.*, c.name AS customer_name, c.company_name, o.title AS opportunity_title, pr.name_ar AS product_name,
  ap.display_name AS affiliate_name, r.profile_id AS affiliate_id, r.status AS referral_status, inv.ref AS invoice_platform_ref, inv.number AS invoice_number, inv.status AS invoice_status,
  (SELECT COALESCE(sum(amount),0) FROM refund_records x WHERE x.payment_id=p.id) AS refunded_amount,
  (SELECT COALESCE(sum(eligible_net_amount),0) FROM refund_records x WHERE x.payment_id=p.id) AS refunded_net
  FROM payment_records p JOIN customers c ON c.id=p.customer_id LEFT JOIN opportunities o ON o.id=p.opportunity_id LEFT JOIN products pr ON pr.id=p.product_id
  LEFT JOIN referrals r ON r.id=p.referral_id LEFT JOIN affiliate_profiles ap ON ap.id=r.profile_id LEFT JOIN invoices inv ON inv.id=p.invoice_id`;
const presentPayment = (p) => ({ id: Number(p.id), ref: p.ref, customer_id: Number(p.customer_id), customer_name: p.customer_name, company_name: p.company_name,
  opportunity_id: p.opportunity_id && Number(p.opportunity_id), opportunity_title: p.opportunity_title, lead_id: p.lead_id && Number(p.lead_id),
  referral_id: p.referral_id && Number(p.referral_id), referral_status: p.referral_status || null, affiliate_id: p.affiliate_id && Number(p.affiliate_id), affiliate_name: p.affiliate_name || null,
  product_id: p.product_id, product_name: p.product_name, invoice_ref: p.invoice_ref, invoice_id: p.invoice_id && Number(p.invoice_id), invoice_platform_ref: p.invoice_platform_ref || null, invoice_number: p.invoice_number || null, invoice_status: p.invoice_status || null, provider: p.provider, external_reference: p.external_reference,
  amount: p.amount, tax_amount: p.tax_amount, eligible_net_amount: p.eligible_net_amount, refunded_amount: S(H(p.refunded_amount)), net_after_refunds: S(H(p.eligible_net_amount) - H(p.refunded_net)),
  currency: p.currency, method: p.method, paid_at: p.paid_at instanceof Date ? p.paid_at.toISOString().slice(0, 10) : p.paid_at, status: p.status, verification_status: p.verification_status,
  recorded_by: p.recorded_by, verified_by: p.verified_by, verified_at: p.verified_at, notes: p.notes, created_at: p.created_at, updated_at: p.updated_at });

async function history(db, paymentId, action, from, to, detail, actorLabel) {
  await db.query(`INSERT INTO payment_history(payment_id, action, from_status, to_status, detail, actor_label) VALUES ($1,$2,$3,$4,$5,$6)`, [paymentId, action, from, to, detail || {}, actorLabel]);
}
async function createPayment(actor, input = {}) {
  requirePerm(actor, 'payments.record');
  return tx((db) => createPaymentTx(db, actor, input));
}
async function createPaymentTx(db, actor, input = {}) {
    const fs = await financeSettings(db);
    const customer = (await db.query('SELECT id FROM customers WHERE id=$1 AND deleted_at IS NULL', [Number(input.customer_id) || 0])).rows[0];
    if (!customer) fail(400, 'customer_id is required (convert the lead to a customer first)');
    let opp = null;
    if (input.opportunity_id) {
      opp = (await db.query('SELECT id, customer_id, lead_id FROM opportunities WHERE id=$1', [Number(input.opportunity_id) || 0])).rows[0];
      if (!opp) fail(400, 'opportunity not found');
      if (String(opp.customer_id) !== String(customer.id)) fail(400, 'the opportunity belongs to another customer');
    }
    const leadId = input.lead_id ? Number(input.lead_id) : (opp && opp.lead_id) || null;
    if (leadId) {
      const lead = (await db.query('SELECT id, customer_id FROM hub_leads WHERE id=$1', [leadId])).rows[0];
      if (!lead) fail(400, 'lead not found');
      if (lead.customer_id && String(lead.customer_id) !== String(customer.id)) fail(400, 'the lead belongs to another customer');
      if (opp && opp.lead_id && String(opp.lead_id) !== String(leadId)) fail(400, 'the lead does not belong to this opportunity');
    }
    if (input.invoice_id) {
      const inv = (await db.query('SELECT * FROM invoices WHERE id=$1', [Number(input.invoice_id) || 0])).rows[0];
      if (!inv) fail(400, 'invoice not found');
      if (String(inv.customer_id) !== String(customer.id)) fail(400, 'the invoice belongs to another customer');
      if (opp && inv.opportunity_id && String(inv.opportunity_id) !== String(opp.id)) fail(400, 'the invoice belongs to another opportunity');
      if (inv.status === 'void') fail(409, 'a void invoice cannot take payments', 'conflict');
    }
    if (input.product_id && !(await db.query('SELECT 1 FROM products WHERE id=$1', [Number(input.product_id)])).rows[0]) fail(400, 'product not found');
    const amountH = M.toHalalas(input.amount, 'amount'); if (amountH <= 0) fail(400, 'amount must be above 0');
    const taxH = input.tax_amount == null || input.tax_amount === '' ? 0 : M.toHalalas(input.tax_amount, 'tax_amount');
    const netH = input.eligible_net_amount == null || input.eligible_net_amount === '' ? amountH - taxH : M.toHalalas(input.eligible_net_amount, 'eligible_net_amount');
    if (taxH + netH > amountH) fail(400, 'tax + eligible net cannot exceed the amount');
    const method = input.method || 'bank_transfer'; if (!METHODS.includes(method)) fail(400, `method must be one of ${METHODS.join(', ')}`);
    const provider = String(input.provider || 'manual').toLowerCase(); if (!/^[a-z0-9_]{2,30}$/.test(provider)) fail(400, 'invalid provider');
    const currency = String(input.currency || fs.default_currency).toUpperCase(); if (!/^[A-Z]{3}$/.test(currency)) fail(400, 'currency must be a 3-letter code');
    const ext = clean(input.external_reference, 120);
    if (ext && (await db.query('SELECT 1 FROM payment_records WHERE provider=$1 AND external_reference=$2', [provider, ext])).rows[0]) fail(409, 'a payment with this external reference is already recorded', 'duplicate');
    const row = (await db.query(`INSERT INTO payment_records(ref, customer_id, opportunity_id, lead_id, product_id, invoice_ref, invoice_id, provider, external_reference, amount, tax_amount, eligible_net_amount, currency, method, paid_at, recorded_by, notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id`,
    [ref('PAY-'), customer.id, opp ? opp.id : null, leadId, input.product_id || null, clean(input.invoice_ref, 80), input.invoice_id || null, provider, ext, S(amountH), S(taxH), S(netH), currency, method,
      isoDate(input.paid_at || today(), 'paid_at'), actor.label, clean(input.notes, 2000)])).rows[0];
    await history(db, row.id, 'recorded', null, 'pending', { amount: S(amountH), currency }, actor.label);
    await audit(db, actor, 'payment.record', { entityType: 'payment', entityId: row.id, after: { amount: S(amountH), tax: S(taxH), net: S(netH), currency, method, provider, external_reference: ext } });
    await emit(db, 'payment.recorded', { aggregateType: 'payment', aggregateId: row.id, payload: { payment_id: Number(row.id) } });
    return presentPayment((await db.query(`${PAY_SELECT} WHERE p.id=$1`, [row.id])).rows[0]);
}
async function updatePayment(actor, id, input = {}) {
  requirePerm(actor, 'payments.record');
  return tx(async (db) => {
    const p = (await db.query('SELECT * FROM payment_records WHERE id=$1 FOR UPDATE', [Number(id) || 0])).rows[0];
    if (!p) fail(404, 'payment not found', 'not_found');
    if (p.status !== 'pending') fail(409, 'only pending payments can be edited; use a refund or reversal after confirmation', 'conflict');
    const next = {};
    if (input.opportunity_id !== undefined) {
      const o = input.opportunity_id ? (await db.query('SELECT id, customer_id, lead_id FROM opportunities WHERE id=$1', [Number(input.opportunity_id)])).rows[0] : null;
      if (input.opportunity_id && !o) fail(400, 'opportunity not found');
      if (o && String(o.customer_id) !== String(p.customer_id)) fail(400, 'the opportunity belongs to another customer');
      next.opportunity_id = o ? o.id : null; if (o && !p.lead_id && o.lead_id) next.lead_id = o.lead_id;
    }
    for (const k of ['invoice_ref', 'notes']) if (input[k] !== undefined) next[k] = clean(input[k], k === 'notes' ? 2000 : 80);
    if (input.product_id !== undefined) next.product_id = input.product_id || null;
    if (input.paid_at !== undefined) next.paid_at = isoDate(input.paid_at, 'paid_at');
    if (input.method !== undefined) { if (!METHODS.includes(input.method)) fail(400, 'invalid method'); next.method = input.method; }
    if (['amount', 'tax_amount', 'eligible_net_amount'].some(k => input[k] !== undefined)) {
      const a = input.amount !== undefined ? M.toHalalas(input.amount, 'amount') : H(p.amount);
      const t = input.tax_amount !== undefined ? M.toHalalas(input.tax_amount || 0, 'tax_amount') : H(p.tax_amount);
      const n = input.eligible_net_amount !== undefined ? M.toHalalas(input.eligible_net_amount, 'eligible_net_amount') : (input.amount !== undefined || input.tax_amount !== undefined ? a - t : H(p.eligible_net_amount));
      if (a <= 0 || t + n > a) fail(400, 'tax + eligible net cannot exceed the amount');
      Object.assign(next, { amount: S(a), tax_amount: S(t), eligible_net_amount: S(n) });
    }
    const keys = Object.keys(next); if (!keys.length) return getPayment(actor, p.id);
    await db.query(`UPDATE payment_records SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(', ')}, updated_at=now() WHERE id=$1`, [p.id, ...keys.map(k => next[k])]);
    await history(db, p.id, 'edited', 'pending', 'pending', next, actor.label);
    await audit(db, actor, 'payment.update', { entityType: 'payment', entityId: p.id, before: Object.fromEntries(keys.map(k => [k, p[k]])), after: next });
  }).then(() => getPayment(actor, id));
}

/**
 * §47 steps 1–10 for a payment that just became confirmed + verified. Shared by the
 * manual confirmation and the provider webhook (§48). Runs inside the caller's transaction.
 */
async function processConfirmed(db, pay, actorLabel) {
  const fs = await financeSettings(db);
  const out = { referral: null, commission: null, notes: [] };
  // 2. linked to customer + opportunity (enforced before calling)
  // 3. an established, valid referral for this opportunity (or its lead)
  let r = (await db.query(`SELECT * FROM referrals WHERE opportunity_id=$1 FOR UPDATE`, [pay.opportunity_id])).rows[0];
  if (!r && pay.lead_id) {
    r = (await db.query(`SELECT * FROM referrals WHERE lead_id=$1 FOR UPDATE`, [pay.lead_id])).rows[0];
    if (r && r.opportunity_id && String(r.opportunity_id) !== String(pay.opportunity_id)) r = null;
    if (r && !r.opportunity_id) await db.query(`UPDATE referrals SET opportunity_id=$2, customer_id=COALESCE(customer_id,$3), updated_at=now() WHERE id=$1`, [r.id, pay.opportunity_id, pay.customer_id]);
  }
  if (!r) { out.notes.push('no affiliate referral on this opportunity'); await history(db, pay.id, 'processed', 'confirmed', 'confirmed', { result: 'no referral' }, actorLabel); return out; }
  await db.query(`UPDATE payment_records SET referral_id=$2 WHERE id=$1`, [pay.id, r.id]);
  out.referral = Number(r.id);
  if (['rejected', 'cancelled', 'reversed'].includes(r.status)) {
    out.notes.push(`referral is ${r.status}`);
    await history(db, pay.id, 'processed', 'confirmed', 'confirmed', { result: `referral ${r.status}; no commission` }, actorLabel);
    return out;
  }
  const netH = H(pay.eligible_net_amount);
  // 5. success at the first confirmed payment with eligible net > 0 and ≥ admin minimum.
  // An under_review referral (self-referral, existing customer, typed code,
  // affiliate not active at lock) is NOT flipped successful by payment: staff
  // review gates it, and its commission waits under_review too (owner 6.125).
  const referralUnderReview = r.status === 'under_review';
  if (r.status !== 'successful' && !referralUnderReview) {
    const minH = H(String(fs.min_success_payment || 0));
    if (netH <= 0 || netH < minH) {
      out.notes.push('payment below the success threshold');
      await history(db, pay.id, 'processed', 'confirmed', 'confirmed', { result: 'below success threshold', min: S(minH) }, actorLabel);
      return out;
    }
    await db.query(`UPDATE referrals SET status='successful', status_reason=$2, updated_at=now() WHERE id=$1`, [r.id, `confirmed payment ${pay.ref}`]);
    await db.query(`INSERT INTO lead_activities(lead_id, actor_label, kind, body, data) VALUES ($1,$2,'referral',$3,$4)`,
      [r.lead_id, actorLabel, `أصبحت الإحالة ناجحة بعد تأكيد الدفعة ${pay.ref}`, { referral_id: Number(r.id), payment_id: Number(pay.id) }]);
    await emit(db, 'referral.successful', { aggregateType: 'referral', aggregateId: r.id, payload: { referral_id: Number(r.id), payment_id: Number(pay.id), profile_id: Number(r.profile_id) }, idempotencyKey: `referral.successful:${r.id}` });
  }
  // 4 + 6. commission eligibility and rule
  const prof = (await db.query('SELECT id, status FROM affiliate_profiles WHERE id=$1', [r.profile_id])).rows[0];
  const lead = (await db.query('SELECT page_id FROM hub_leads WHERE id=$1', [r.lead_id])).rows[0] || {};
  const paidAt = pay.paid_at instanceof Date ? pay.paid_at.toISOString().slice(0, 10) : String(pay.paid_at);
  const rule = await findRule(db, { profileId: r.profile_id, productId: pay.product_id, pageId: lead.page_id, siteOfferId: r.site_offer_id, date: paidAt, currency: pay.currency });
  let amountH = null; let status = 'under_review'; let reason = null; let snap = null;
  if (!rule) reason = 'no active commission rule applies; set one up, then recalculate';
  else {
    snap = snapshot(rule);
    if (rule.kind === 'fixed' && rule.currency !== pay.currency) reason = `rule currency ${rule.currency} differs from payment currency ${pay.currency}`;
    else if (rule.applies_to === 'first_payment' && (await db.query(`SELECT 1 FROM commission_records WHERE referral_id=$1 AND status <> 'reversed'`, [r.id])).rows[0]) {
      out.notes.push('rule pays the first qualifying payment only');
      await history(db, pay.id, 'processed', 'confirmed', 'confirmed', { result: 'first-payment rule already used', rule_id: Number(rule.id) }, actorLabel);
      return out;
    } else {
      amountH = calc(snap, netH);
      if (amountH === 0) { out.notes.push('payment below the rule minimum'); await history(db, pay.id, 'processed', 'confirmed', 'confirmed', { result: 'below rule minimum', rule_id: Number(rule.id) }, actorLabel); return out; }
      status = 'pending';
    }
  }
  if (prof.status !== 'active' && amountH != null) { status = 'under_review'; reason = `affiliate is ${prof.status}`; }
  if (referralUnderReview && amountH != null) { status = 'under_review'; reason = `referral under review: ${r.status_reason || 'staff review required'}`; }
  const holdUntil = snap ? new Date(Date.parse(paidAt) + snap.holding_days * 864e5).toISOString().slice(0, 10) : null;
  // 7. commission record + ledger
  const c = (await db.query(`INSERT INTO commission_records(ref, profile_id, referral_id, payment_id, rule_id, rule_snapshot, base_amount, amount, currency, status, status_reason, hold_until)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (payment_id) DO NOTHING RETURNING id`,
  [ref('COM-'), r.profile_id, r.id, pay.id, rule ? rule.id : null, snap, S(netH), amountH == null ? null : S(amountH), pay.currency, status, reason, holdUntil])).rows[0];
  if (!c) return out; // replay: already computed for this payment
  if (amountH) await ledger(db, { profile_id: r.profile_id, commission_id: c.id, payment_id: pay.id, type: 'earned', deltas: { pending_delta: amountH }, currency: pay.currency, reason: `payment ${pay.ref}`, actor: actorLabel });
  out.commission = Number(c.id);
  await history(db, pay.id, 'processed', 'confirmed', 'confirmed', { result: amountH == null ? 'commission needs review' : 'commission created', commission_id: Number(c.id), amount: S(amountH) }, actorLabel);
  // 9–10. portal reads live; notifications through the outbox
  if (amountH) await accountingEntry(db, { type: 'commission_earned', debit: 'Commission expense', credit: 'Commission payable', amountH, currency: pay.currency, invoiceId: pay.invoice_id || null, paymentId: pay.id, commissionId: c.id, memo: `commission on payment ${pay.ref}`, actor: actorLabel, date: paidAt });
  await emit(db, 'commission.created', { aggregateType: 'commission', aggregateId: c.id, payload: { commission_id: Number(c.id), profile_id: Number(r.profile_id) } });
  return out;
}

async function confirmPayment(actor, id, { note } = {}, opts = {}) {
  if (!opts.trustedSource) requirePerm(actor, 'payments.confirm');
  const res = await tx(async (db) => {
    const p = (await db.query('SELECT * FROM payment_records WHERE id=$1 FOR UPDATE', [Number(id) || 0])).rows[0];
    if (!p) fail(404, 'payment not found', 'not_found');
    if (p.status === 'confirmed' && p.verification_status === 'verified') return { replay: true };   // idempotent
    if (p.status !== 'pending') fail(409, `a ${p.status} payment cannot be confirmed`, 'conflict');
    const fs = await financeSettings(db);
    if (fs.four_eyes && !opts.trustedSource && p.recorded_by === actor.label) fail(403, 'four-eyes rule: another finance user must confirm this payment', 'forbidden');
    if (!p.opportunity_id) fail(422, 'link the payment to an opportunity before confirming it', 'unlinked');
    await db.query(`UPDATE payment_records SET status='confirmed', verification_status='verified', verified_by=$2, verified_at=now(), updated_at=now() WHERE id=$1`, [p.id, actor.label]);
    await history(db, p.id, 'confirmed', 'pending', 'confirmed', { note: clean(note, 500), source: opts.source || 'manual' }, actor.label);
    const out = await processConfirmed(db, { ...p, status: 'confirmed' }, actor.label);
    if (p.invoice_id) await invoicePaymentReceived(db, p, actor.label);
    await audit(db, actor, 'payment.confirm', { entityType: 'payment', entityId: p.id, before: { status: 'pending' }, after: { status: 'confirmed', ...out } });
    return out;
  });
  return { ...(await getPayment(actor, id, { skipPerm: opts.trustedSource })), result: res };
}
async function failPayment(actor, id, { reason } = {}, opts = {}) {
  if (!opts.trustedSource) requirePerm(actor, 'payments.confirm');
  const why = clean(reason, 500); if (!why) fail(400, 'a reason is required');
  await tx(async (db) => {
    const p = (await db.query('SELECT * FROM payment_records WHERE id=$1 FOR UPDATE', [Number(id) || 0])).rows[0];
    if (!p) fail(404, 'payment not found', 'not_found');
    if (p.status === 'failed') return;
    if (p.status !== 'pending') fail(409, `a ${p.status} payment cannot be marked failed; record a reversal instead`, 'conflict');
    await db.query(`UPDATE payment_records SET status='failed', verification_status='rejected', verified_by=$2, verified_at=now(), updated_at=now() WHERE id=$1`, [p.id, actor.label]);
    await history(db, p.id, 'failed', 'pending', 'failed', { reason: why }, actor.label);
    await audit(db, actor, 'payment.fail', { entityType: 'payment', entityId: p.id, after: { status: 'failed', reason: why } });
  });
  return getPayment(actor, id, { skipPerm: opts.trustedSource });
}

// Reduce a commission to a new amount (refund / reversal), with ledger entries from its current bucket.
async function reduceCommission(db, c, newH, why, actorLabel, refs = {}) {
  const curH = H(c.amount);
  if (curH == null || newH >= curH) return;
  const diff = curH - newH;
  const bucket = BUCKET[c.status] || 'pending_delta';
  await ledger(db, { profile_id: c.profile_id, commission_id: c.id, ...refs, type: newH === 0 ? 'reversed' : 'adjusted', deltas: { [bucket]: -diff, reversed_delta: diff }, currency: c.currency, reason: why, actor: actorLabel });
  await db.query(`UPDATE commission_records SET amount=$2, status=CASE WHEN $2::numeric = 0 THEN 'reversed' ELSE status END, status_reason=$3, updated_at=now() WHERE id=$1`, [c.id, S(newH), why]);
  // Mirror into the journal (owner 6.126): the earned entry is reversed by
  // the same amount, so commission expense/payable never drift from the ledger.
  const inv = (await db.query('SELECT invoice_id FROM payment_records WHERE id=$1', [c.payment_id])).rows[0];
  await accountingEntry(db, { type: newH === 0 ? 'commission_reversed' : 'commission_adjusted',
    debit: 'Commission payable', credit: 'Commission expense', amountH: diff, currency: c.currency,
    invoiceId: (inv && inv.invoice_id) || null, paymentId: c.payment_id, commissionId: c.id,
    memo: `commission ${newH === 0 ? 'reversed' : 'reduced'}: ${why}`, actor: actorLabel });
}

async function refundPayment(actor, id, input = {}, opts = {}) {
  if (!opts.trustedSource) requirePerm(actor, 'payments.confirm');
  const kind = input.kind === 'reversal' ? 'reversal' : 'refund';
  const why = clean(input.reason, 500); if (!why) fail(400, 'a reason is required');
  const result = await tx(async (db) => {
    const p = (await db.query('SELECT * FROM payment_records WHERE id=$1 FOR UPDATE', [Number(id) || 0])).rows[0];
    if (!p) fail(404, 'payment not found', 'not_found');
    if (!['confirmed', 'partially_refunded'].includes(p.status)) fail(409, `a ${p.status} payment cannot be refunded`, 'conflict');
    const ext = clean(input.external_reference, 120);
    if (ext && (await db.query('SELECT 1 FROM refund_records WHERE payment_id=$1 AND external_reference=$2', [p.id, ext])).rows[0]) return { replay: true };
    const done = (await db.query('SELECT COALESCE(sum(amount),0) AS a, COALESCE(sum(eligible_net_amount),0) AS n FROM refund_records WHERE payment_id=$1', [p.id])).rows[0];
    const amountH = H(p.amount); const netH = H(p.eligible_net_amount);
    const leftH = amountH - H(done.a); const leftNetH = netH - H(done.n);
    const refH = kind === 'reversal' || input.amount == null || input.amount === '' ? leftH : M.toHalalas(input.amount, 'amount');
    if (refH <= 0 || refH > leftH) fail(400, `refund must be between 0.01 and ${S(leftH)}`);
    const full = refH === leftH;
    const refNetH = full ? leftNetH : Math.min(leftNetH, M.share(netH, refH, amountH));
    const rr = (await db.query(`INSERT INTO refund_records(payment_id, kind, amount, eligible_net_amount, external_reference, reason, recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [p.id, kind, S(refH), S(refNetH), ext, why, actor.label])).rows[0];
    const to = full ? (kind === 'reversal' ? 'reversed' : 'refunded') : 'partially_refunded';
    await db.query(`UPDATE payment_records SET status=$2, updated_at=now() WHERE id=$1`, [p.id, to]);
    await history(db, p.id, kind, p.status, to, { amount: S(refH), eligible_net: S(refNetH), reason: why }, actor.label);
    // commission follows the money actually kept: recompute on the remaining eligible net
    const c = (await db.query('SELECT * FROM commission_records WHERE payment_id=$1 FOR UPDATE', [p.id])).rows[0];
    if (c && c.rule_snapshot && c.amount != null && c.status !== 'reversed') {
      const remain = leftNetH - refNetH;
      const newH = remain <= 0 ? 0 : (c.rule_snapshot.kind === 'fixed' ? (full ? 0 : H(c.amount)) : calc(c.rule_snapshot, remain));
      await reduceCommission(db, c, Math.min(newH, H(c.amount)), `${kind === 'reversal' ? 'payment reversed' : 'refund'} ${S(refH)} on ${p.ref}: ${why}`, actor.label, { payment_id: p.id, refund_id: rr.id });
    } else if (c && c.amount == null && full) {
      await db.query(`UPDATE commission_records SET status='reversed', status_reason=$2, updated_at=now() WHERE id=$1`, [c.id, `payment ${to}`]);
    }
    // a referral whose only qualifying money went back is no longer successful
    if (full && p.referral_id) {
      const other = (await db.query(`SELECT 1 FROM payment_records WHERE referral_id=$1 AND id<>$2 AND status IN ('confirmed','partially_refunded')`, [p.referral_id, p.id])).rows[0];
      if (!other) await db.query(`UPDATE referrals SET status='reversed', status_reason=$2, updated_at=now() WHERE id=$1 AND status='successful'`, [p.referral_id, `payment ${p.ref} ${to}`]);
    }
    if (p.invoice_id) await invoiceRefunded(db, p, refH, why, actor.label);
    await audit(db, actor, `payment.${kind}`, { entityType: 'payment', entityId: p.id, before: { status: p.status }, after: { status: to, amount: S(refH), eligible_net: S(refNetH), reason: why } });
    return { refund_id: Number(rr.id) };
  });
  return { ...(await getPayment(actor, id, { skipPerm: opts.trustedSource })), result };
}

async function listPayments(actor, f = {}) {
  requirePerm(actor, 'payments.read');
  const args = []; const where = [];
  const add = (sql, v) => { args.push(v); where.push(sql.split('$?').join(`$${args.length}`)); };
  if (f.status) add('p.status=$?', String(f.status));
  if (f.customer) add('p.customer_id=$?', Number(f.customer) || 0);
  if (f.affiliate) add('r.profile_id=$?', Number(f.affiliate) || 0);
  if (f.referral) add('p.referral_id=$?', Number(f.referral) || 0);
  if (f.opportunity) add('p.opportunity_id=$?', Number(f.opportunity) || 0);
  if (f.q) add('(p.ref ILIKE $? OR p.external_reference ILIKE $? OR p.invoice_ref ILIKE $? OR c.name ILIKE $? OR c.company_name ILIKE $?)', `%${String(f.q).slice(0, 80)}%`);
  const sqlWhere = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const { rows } = await query(`${PAY_SELECT} ${sqlWhere} ORDER BY p.created_at DESC LIMIT 300`, args);
  const totals = (await query(`SELECT currency, sum(amount) FILTER (WHERE status IN ('confirmed','partially_refunded')) AS confirmed, sum(amount) FILTER (WHERE status='pending') AS pending FROM payment_records GROUP BY currency`)).rows;
  return { items: rows.map(presentPayment), totals };
}
async function getPayment(actor, id, { skipPerm } = {}) {
  if (!skipPerm) requirePerm(actor, 'payments.read');
  const p = (await query(`${PAY_SELECT} WHERE p.id=$1 OR p.ref=$2`, [Number(id) || 0, String(id)])).rows[0];
  if (!p) fail(404, 'payment not found', 'not_found');
  const hist = (await query('SELECT action, from_status, to_status, detail, actor_label, at FROM payment_history WHERE payment_id=$1 ORDER BY id', [p.id])).rows;
  const refunds = (await query('SELECT id, kind, amount, eligible_net_amount, external_reference, reason, recorded_by, created_at FROM refund_records WHERE payment_id=$1 ORDER BY id', [p.id])).rows;
  const c = (await query('SELECT id, ref, amount, status, status_reason FROM commission_records WHERE payment_id=$1', [p.id])).rows[0] || null;
  return { ...presentPayment(p), history: hist, refunds, commission: c && { id: Number(c.id), ref: c.ref, amount: c.amount, status: c.status, status_reason: c.status_reason } };
}

// ---------------------------------------------------------------- commissions (§49, §50)
const COM_SELECT = `SELECT c.*, ap.display_name AS affiliate_name, p.ref AS payment_ref, p.paid_at, inv.ref AS invoice_ref, inv.number AS invoice_number, l.ref_code AS lead_ref, pr.name_ar AS product_name, po.ref AS payout_ref, po.paid_at AS payout_date
  FROM commission_records c JOIN affiliate_profiles ap ON ap.id=c.profile_id JOIN payment_records p ON p.id=c.payment_id JOIN referrals r ON r.id=c.referral_id
  JOIN hub_leads l ON l.id=r.lead_id LEFT JOIN products pr ON pr.id=p.product_id LEFT JOIN payout_records po ON po.id=c.payout_id LEFT JOIN invoices inv ON inv.id=p.invoice_id`;
const d10 = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v);
const presentCommission = (c) => ({ id: Number(c.id), ref: c.ref, affiliate_id: Number(c.profile_id), affiliate_name: c.affiliate_name, referral_id: Number(c.referral_id),
  referral_ref: `R-${String(c.referral_id).padStart(5, '0')}`, payment_id: Number(c.payment_id), payment_ref: c.payment_ref, payment_date: d10(c.paid_at), lead_ref: c.lead_ref, product_name: c.product_name, invoice_ref: c.invoice_ref || null, invoice_number: c.invoice_number || null,
  rule_id: c.rule_id && Number(c.rule_id), rule: c.rule_snapshot ? { name: c.rule_snapshot.name, kind: c.rule_snapshot.kind, rate: c.rule_snapshot.rate, fixed_amount: c.rule_snapshot.fixed_amount } : null,
  base_amount: c.base_amount, amount: c.amount, currency: c.currency, status: c.status, display_status: c.status === 'reversed' ? 'rejected' : c.status, status_reason: c.status_reason, hold_until: d10(c.hold_until), approved_by: c.approved_by, approved_at: c.approved_at,
  payout_hold: { held: !!c.payout_hold_at, at: c.payout_hold_at || null, by: c.payout_hold_by || null, reason: c.payout_hold_reason || null },
  payout_id: c.payout_id && Number(c.payout_id), payout_ref: c.payout_ref || null, paid_date: d10(c.payout_date) || null, created_at: c.created_at, updated_at: c.updated_at });

async function listCommissions(actor, f = {}) {
  requirePerm(actor, 'commissions.read');
  const args = []; const where = [];
  if (f.status) { args.push(String(f.status)); where.push(`c.status=$${args.length}`); }
  if (f.affiliate) { args.push(Number(f.affiliate) || 0); where.push(`c.profile_id=$${args.length}`); }
  const { rows } = await query(`${COM_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY c.created_at DESC LIMIT 500`, args);
  return { items: rows.map(presentCommission) };
}
async function getCommission(actor, id) {
  requirePerm(actor, 'commissions.read');
  const c = (await query(`${COM_SELECT} WHERE c.id=$1 OR c.ref=$2`, [Number(id) || 0, String(id)])).rows[0];
  if (!c) fail(404, 'commission not found', 'not_found');
  const led = (await query('SELECT entry_type, pending_delta, approved_delta, payable_delta, paid_delta, reversed_delta, reason, actor_label, at FROM commission_ledger WHERE commission_id=$1 ORDER BY id', [c.id])).rows;
  return { ...presentCommission(c), rule_snapshot: c.rule_snapshot, ledger: led };
}
async function lockCommission(db, id) {
  const c = (await db.query('SELECT * FROM commission_records WHERE id=$1 FOR UPDATE', [Number(id) || 0])).rows[0];
  if (!c) fail(404, 'commission not found', 'not_found');
  return c;
}
// The open (pending/approved) withdrawal covering a commission, if any.
async function openWithdrawalOf(db, commissionId) {
  return (await db.query(`SELECT w.id, w.ref, w.status FROM withdrawal_request_commissions x
    JOIN withdrawal_requests w ON w.id=x.withdrawal_id WHERE x.commission_id=$1 AND x.active`, [commissionId])).rows[0] || null;
}
async function approveCommission(actor, id, { note } = {}) {
  requirePerm(actor, 'commissions.approve');
  await tx(async (db) => {
    const c = await lockCommission(db, id);
    if (c.status === 'approved' || c.status === 'payable') return;
    if (!['pending', 'under_review'].includes(c.status)) fail(409, `a ${c.status} commission cannot be approved`, 'conflict');
    if (c.amount == null) fail(422, 'this commission has no amount yet: create and activate a rule, then recalculate', 'no_rule');
    const prof = (await db.query('SELECT status FROM affiliate_profiles WHERE id=$1', [c.profile_id])).rows[0];
    // Closure preserves earned commissions (contract): staff may still
    // approve and settle them. A rejected applicant never earned (6.126).
    if (prof.status === 'rejected') fail(409, `affiliate is ${prof.status}`, 'conflict');
    const refRow = (await db.query('SELECT status FROM referrals WHERE id=$1', [c.referral_id])).rows[0];
    if (refRow && refRow.status === 'under_review') fail(409, 'referral is under review; resolve the referral review first', 'conflict');
    const a = H(c.amount);
    await ledger(db, { profile_id: c.profile_id, commission_id: c.id, type: 'approved', deltas: { pending_delta: -a, approved_delta: a }, currency: c.currency, reason: clean(note, 300), actor: actor.label });
    await db.query(`UPDATE commission_records SET status='approved', status_reason=NULL, approved_by=$2, approved_at=now(), updated_at=now() WHERE id=$1`, [c.id, actor.label]);
    await audit(db, actor, 'commission.approve', { entityType: 'commission', entityId: c.id, before: { status: c.status }, after: { status: 'approved', amount: c.amount } });
  });
  await releaseDue();
  return getCommission(actor, id);
}
async function reverseCommission(actor, id, { reason } = {}) {
  requirePerm(actor, 'commissions.approve');
  const why = clean(reason, 500); if (!why) fail(400, 'a reason is required');
  await tx(async (db) => {
    const c = await lockCommission(db, id);
    if (c.status === 'reversed') return;
    if (c.status === 'paid') fail(409, 'a paid commission is corrected with an adjustment (it becomes an amount owed back), not a reversal', 'conflict');
    const openW = await openWithdrawalOf(db, c.id);
    if (openW) fail(409, `commission is covered by open withdrawal ${openW.ref}; reject that withdrawal first`, 'conflict');
    if (c.amount != null && H(c.amount) > 0) await reduceCommission(db, c, 0, why, actor.label);
    else await db.query(`UPDATE commission_records SET status='reversed', status_reason=$2, updated_at=now() WHERE id=$1`, [c.id, why]);
    await audit(db, actor, 'commission.reverse', { entityType: 'commission', entityId: c.id, before: { status: c.status, amount: c.amount }, after: { status: 'reversed', reason: why } });
  });
  return getCommission(actor, id);
}
async function adjustCommission(actor, id, { delta, reason } = {}) {
  requirePerm(actor, 'commissions.approve');
  const why = clean(reason, 500); if (!why) fail(400, 'a reason is required');
  const s = String(delta == null ? '' : delta).trim(); const neg = s.startsWith('-');
  const dH = (neg ? -1 : 1) * M.toHalalas(neg ? s.slice(1) : s.replace(/^\+/, ''), 'delta');
  if (!dH) fail(400, 'delta must not be zero');
  await tx(async (db) => {
    const c = await lockCommission(db, id);
    if (c.amount == null) fail(422, 'no amount to adjust yet', 'no_rule');
    if (c.status === 'reversed') fail(409, 'a reversed commission cannot be adjusted', 'conflict');
    const openW = await openWithdrawalOf(db, c.id);
    if (openW && c.status !== 'paid') fail(409, `commission is covered by open withdrawal ${openW.ref}; reject that withdrawal first`, 'conflict');
    const newH = H(c.amount) + dH; if (newH < 0) fail(400, 'the adjusted amount cannot be below zero');
    const bucket = BUCKET[c.status] || 'pending_delta';
    await ledger(db, { profile_id: c.profile_id, commission_id: c.id, type: 'adjusted', deltas: dH < 0 ? { [bucket]: dH, reversed_delta: -dH } : { [bucket]: dH }, currency: c.currency, reason: why, actor: actor.label });
    await db.query(`UPDATE commission_records SET amount=$2, status_reason=$3, updated_at=now() WHERE id=$1`, [c.id, S(newH), why]);
    const inv = (await db.query('SELECT invoice_id FROM payment_records WHERE id=$1', [c.payment_id])).rows[0];
    await accountingEntry(db, { type: 'commission_adjusted',
      debit: dH > 0 ? 'Commission expense' : 'Commission payable',
      credit: dH > 0 ? 'Commission payable' : 'Commission expense',
      amountH: Math.abs(dH), currency: c.currency, invoiceId: (inv && inv.invoice_id) || null,
      paymentId: c.payment_id, commissionId: c.id, memo: `commission adjusted ${S(dH)}: ${why}`, actor: actor.label });
    await audit(db, actor, 'commission.adjust', { entityType: 'commission', entityId: c.id, before: { amount: c.amount }, after: { amount: S(newH), delta: S(dH), reason: why } });
  });
  return getCommission(actor, id);
}
// A commission without a rule (under_review, no amount) is recalculated once a rule exists.
async function recalculateCommission(actor, id) {
  requirePerm(actor, 'commissions.approve');
  await tx(async (db) => {
    const c = await lockCommission(db, id);
    if (c.amount != null) fail(409, 'this commission already has an amount; use an adjustment', 'conflict');
    if (c.status === 'reversed') fail(409, 'reversed', 'conflict');
    const p = (await db.query('SELECT * FROM payment_records WHERE id=$1', [c.payment_id])).rows[0];
    const r = (await db.query('SELECT * FROM referrals WHERE id=$1', [c.referral_id])).rows[0];
    const lead = (await db.query('SELECT page_id FROM hub_leads WHERE id=$1', [r.lead_id])).rows[0] || {};
    const rule = await findRule(db, { profileId: c.profile_id, productId: p.product_id, pageId: lead.page_id, siteOfferId: r.site_offer_id, date: d10(p.paid_at), currency: p.currency });
    if (!rule) fail(422, 'still no active rule for this payment date, affiliate, page and product', 'no_rule');
    const snap = snapshot(rule);
    const refunded = H((await db.query('SELECT COALESCE(sum(eligible_net_amount),0) AS n FROM refund_records WHERE payment_id=$1', [p.id])).rows[0].n);
    const amountH = calc(snap, H(p.eligible_net_amount) - refunded);
    const hold = new Date(Date.parse(d10(p.paid_at)) + snap.holding_days * 864e5).toISOString().slice(0, 10);
    const prof = (await db.query('SELECT status FROM affiliate_profiles WHERE id=$1', [c.profile_id])).rows[0];
    const gated = amountH && (prof.status !== 'active' || r.status === 'under_review');
    await db.query(`UPDATE commission_records SET rule_id=$2, rule_snapshot=$3, amount=$4, status=$5, status_reason=$6, hold_until=$7, updated_at=now() WHERE id=$1`,
      [c.id, rule.id, snap, S(amountH), !amountH ? 'reversed' : gated ? 'under_review' : 'pending',
       !amountH ? 'below the rule minimum' : gated ? (r.status === 'under_review' ? 'referral under review' : `affiliate is ${prof.status}`) : null, hold]);
    if (amountH) await ledger(db, { profile_id: c.profile_id, commission_id: c.id, payment_id: p.id, type: 'earned', deltas: { pending_delta: amountH }, currency: c.currency, reason: `recalculated with rule ${rule.id}`, actor: actor.label });
    await audit(db, actor, 'commission.recalculate', { entityType: 'commission', entityId: c.id, after: { rule_id: Number(rule.id), amount: S(amountH) } });
  });
  return getCommission(actor, id);
}
// Holding period over: approved → payable; rules with auto approval also approve after the hold.
async function releaseDue(now = today()) {
  const sys = 'system:holding-period';
  return tx(async (db) => {
    let n = 0;
    const auto = (await db.query(`SELECT * FROM commission_records WHERE status='pending' AND amount > 0 AND hold_until <= $1 AND rule_snapshot->>'approval' = 'auto_after_hold' FOR UPDATE SKIP LOCKED`, [now])).rows;
    for (const c of auto) {
      const prof = (await db.query('SELECT status FROM affiliate_profiles WHERE id=$1', [c.profile_id])).rows[0];
      if (prof.status !== 'active') continue;
      const a = H(c.amount);
      await ledger(db, { profile_id: c.profile_id, commission_id: c.id, type: 'approved', deltas: { pending_delta: -a, approved_delta: a }, currency: c.currency, reason: 'auto-approved after holding period', actor: sys });
      await db.query(`UPDATE commission_records SET status='approved', approved_by=$2, approved_at=now(), updated_at=now() WHERE id=$1`, [c.id, sys]);
    }
    const due = (await db.query(`SELECT c.* FROM commission_records c JOIN affiliate_profiles ap ON ap.id=c.profile_id
      WHERE c.status='approved' AND ap.status IN ('active','closed') AND (c.hold_until IS NULL OR c.hold_until <= $1) FOR UPDATE OF c SKIP LOCKED`, [now])).rows;
    for (const c of due) {
      const a = H(c.amount);
      await ledger(db, { profile_id: c.profile_id, commission_id: c.id, type: 'payable', deltas: { approved_delta: -a, payable_delta: a }, currency: c.currency, reason: 'holding period ended', actor: sys });
      await db.query(`UPDATE commission_records SET status='payable', updated_at=now() WHERE id=$1`, [c.id]);
      n++;
    }
    return n;
  });
}

// ---------------------------------------------------------------- payouts (§50: manual record only)
// Shared by the manual payout and by paying an approved withdrawal (which passes
// withdrawalId so its own commissions are the only ones allowed through).
// Held commissions and commissions covered by another open withdrawal can never
// be paid here, so a commission cannot be paid twice or around a hold.
async function createPayoutTx(db, actor, input = {}, { withdrawalId = null } = {}) {
  const ids = [...new Set((input.commission_ids || []).map(Number).filter(Number.isInteger))];
  if (!ids.length) fail(400, 'choose the payable commissions this payout covers');
  const reference = clean(input.reference, 120); if (!reference) fail(400, 'the bank transfer reference is required');
  const method = input.method === 'other' ? 'other' : 'bank_transfer';
  const cs = (await db.query('SELECT * FROM commission_records WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE', [ids])).rows;
  if (cs.length !== ids.length) fail(400, 'unknown commission in the list');
  const profileId = cs[0].profile_id; const currency = cs[0].currency;
  if (cs.some(c => String(c.profile_id) !== String(profileId))) fail(400, 'a payout covers one affiliate');
  if (cs.some(c => c.currency !== currency)) fail(400, 'a payout covers one currency');
  if (cs.some(c => c.status !== 'payable')) fail(409, 'only payable commissions can be paid', 'conflict');
  const held = cs.find(c => c.payout_hold_at);
  if (held) fail(409, `commission ${held.ref} is on payout hold${held.payout_hold_reason ? `: ${held.payout_hold_reason}` : ''}; release the hold first`, 'on_hold');
  const covered = (await db.query(`SELECT x.commission_id, w.ref FROM withdrawal_request_commissions x
    JOIN withdrawal_requests w ON w.id=x.withdrawal_id
    WHERE x.active AND x.commission_id = ANY($1::bigint[]) AND ($2::bigint IS NULL OR x.withdrawal_id <> $2)`, [ids, withdrawalId])).rows;
  if (covered.length) fail(409, `commission is covered by open withdrawal ${covered[0].ref}; pay it through that withdrawal`, 'conflict');
  const totalH = cs.reduce((s, c) => s + H(c.amount), 0);
  const bal = (await balances(db, profileId)).find(b => b.currency === currency);
  if (!bal || Hs(bal.payable) < totalH) fail(409, `payable balance after reversals is ${bal ? bal.payable : '0.00'} ${currency}; the payout cannot exceed it`, 'conflict');
  const po = (await db.query(`INSERT INTO payout_records(ref, profile_id, amount, currency, method, reference, paid_at, notes, recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id, ref, amount, currency`,
    [ref('PO-'), profileId, S(totalH), currency, method, reference, isoDate(input.paid_at || today(), 'paid_at'), clean(input.notes, 1000), actor.label])).rows[0];
  for (const c of cs) {
    await ledger(db, { profile_id: profileId, commission_id: c.id, payout_id: po.id, type: 'paid', deltas: { payable_delta: -H(c.amount), paid_delta: H(c.amount) }, currency, reason: `payout ${po.ref} · ${reference}`, actor: actor.label });
    await db.query(`UPDATE commission_records SET status='paid', payout_id=$2, updated_at=now() WHERE id=$1`, [c.id, po.id]);
  }
  await audit(db, actor, 'payout.record', { entityType: 'payout', entityId: po.id, after: { profile_id: Number(profileId), amount: S(totalH), currency, reference, commissions: ids, withdrawal_id: withdrawalId && Number(withdrawalId) } });
  await emit(db, 'payout.recorded', { aggregateType: 'payout', aggregateId: po.id, payload: { payout_id: Number(po.id), profile_id: Number(profileId) } });
  return po;
}
async function createPayout(actor, input = {}) {
  requirePerm(actor, 'commissions.pay');
  const out = await tx((db) => createPayoutTx(db, actor, input));
  return getPayout(actor, out.id);
}
async function listPayouts(actor, { affiliate } = {}) {
  requirePerm(actor, 'commissions.read');
  const { rows } = await query(`SELECT po.*, ap.display_name AS affiliate_name, (SELECT count(*) FROM commission_records c WHERE c.payout_id=po.id) AS commissions
    FROM payout_records po JOIN affiliate_profiles ap ON ap.id=po.profile_id ${affiliate ? 'WHERE po.profile_id=$1' : ''} ORDER BY po.created_at DESC LIMIT 300`, affiliate ? [Number(affiliate)] : []);
  return { items: rows.map(r => ({ id: Number(r.id), ref: r.ref, affiliate_id: Number(r.profile_id), affiliate_name: r.affiliate_name, amount: r.amount, currency: r.currency, method: r.method,
    reference: r.reference, paid_at: d10(r.paid_at), notes: r.notes, recorded_by: r.recorded_by, commissions: Number(r.commissions), created_at: r.created_at })) };
}
async function getPayout(actor, id) {
  const all = await listPayouts(actor);
  const p = all.items.find(x => x.id === Number(id)); if (!p) fail(404, 'payout not found', 'not_found');
  return { ...p, items: (await listCommissions(actor, { affiliate: p.affiliate_id })).items.filter(c => c.payout_id === p.id) };
}
async function affiliateFinance(actor, profileId) {
  requirePerm(actor, 'commissions.read');
  const prof = (await query('SELECT status FROM affiliate_profiles WHERE id=$1', [Number(profileId)])).rows[0];
  return { balances: await balances({ query }, Number(profileId)), payable: (await listCommissions(actor, { affiliate: profileId, status: 'payable' })).items,
    wallet: prof ? await portalWallet(Number(profileId), prof.status) : null };
}
async function financeOverview(actor) {
  requirePerm(actor, 'payments.read');
  const pay = (await query(`SELECT count(*) FILTER (WHERE status='pending') AS pending, count(*) FILTER (WHERE status IN ('confirmed','partially_refunded')) AS confirmed FROM payment_records`)).rows[0];
  const com = can(actor, 'commissions.read') ? (await query(`SELECT count(*) FILTER (WHERE status='under_review') AS review, count(*) FILTER (WHERE status='pending') AS pending, count(*) FILTER (WHERE status='payable') AS payable,
      count(*) FILTER (WHERE payout_hold_at IS NOT NULL AND status IN ('pending','under_review','approved','payable')) AS held,
      COALESCE(sum(amount) FILTER (WHERE payout_hold_at IS NOT NULL AND status IN ('pending','under_review','approved','payable')),0) AS held_amount FROM commission_records`)).rows[0] : null;
  const wd = can(actor, 'commissions.read') ? (await query(`SELECT count(*) FILTER (WHERE status='pending') AS pending, count(*) FILTER (WHERE status='approved') AS approved,
      COALESCE(sum(amount) FILTER (WHERE status IN ('pending','approved')),0) AS open_amount FROM withdrawal_requests`)).rows[0] : null;
  const inv = (await query(`SELECT count(*) FILTER (WHERE status='issued') AS issued, count(*) FILTER (WHERE status='partially_paid') AS partial,
      count(*) FILTER (WHERE status='paid') AS paid, COALESCE(sum(total) FILTER (WHERE status IN ('issued','partially_paid')),0) AS open_total FROM invoices`)).rows[0];
  return { payments: { pending: Number(pay.pending), confirmed: Number(pay.confirmed) },
    invoices: { issued: Number(inv.issued), partially_paid: Number(inv.partial), paid: Number(inv.paid), open_total: inv.open_total },
    commissions: com && { under_review: Number(com.review), pending: Number(com.pending), payable: Number(com.payable), held: Number(com.held), held_amount: com.held_amount },
    withdrawals: wd && { pending: Number(wd.pending), approved: Number(wd.approved), open_amount: wd.open_amount } };
}
async function getFinanceSettings(actor) { requirePerm(actor, 'payments.read'); return financeSettings(); }
async function updateFinanceSettings(actor, input = {}) {
  requirePerm(actor, 'settings.manage');
  const cur = await financeSettings();
  const next = { ...cur };
  if (input.min_success_payment !== undefined) next.min_success_payment = S(M.toHalalas(input.min_success_payment || 0, 'min_success_payment'));
  if (input.four_eyes !== undefined) next.four_eyes = !!input.four_eyes;
  if (input.default_currency !== undefined) { const c = String(input.default_currency).toUpperCase(); if (!/^[A-Z]{3}$/.test(c)) fail(400, 'currency must be a 3-letter code'); next.default_currency = c; }
  if (input.min_withdrawal !== undefined) next.min_withdrawal = S(M.toHalalas(input.min_withdrawal || 0, 'min_withdrawal'));
  if (input.withdrawals_enabled !== undefined) next.withdrawals_enabled = !!input.withdrawals_enabled;
  await tx(async (db) => { await putSetting(db, 'hub_finance', next); await audit(db, actor, 'settings.finance', { entityType: 'settings', entityId: 'hub_finance', before: cur, after: next }); });
  return next;
}

// What a payment WOULD earn under today's active rules (no writes). For checks before confirming.
async function previewCommission(actor, input = {}) {
  requirePerm(actor, 'commissions.read');
  const amountH = M.toHalalas(input.amount, 'amount');
  const taxH = input.tax_amount ? M.toHalalas(input.tax_amount, 'tax_amount') : 0;
  const netH = input.eligible_net_amount ? M.toHalalas(input.eligible_net_amount, 'eligible_net_amount') : amountH - taxH;
  const profileId = Number(input.affiliate_id) || 0;
  if (!(await query('SELECT 1 FROM affiliate_profiles WHERE id=$1', [profileId])).rows[0]) fail(404, 'affiliate not found', 'not_found');
  const rule = await findRule({ query }, { profileId, productId: input.product_id || null, pageId: input.page_id || null, siteOfferId: input.site_offer_id || null, date: input.paid_at ? isoDate(input.paid_at, 'paid_at') : today(), currency: String(input.currency || 'SAR').toUpperCase() });
  if (!rule) return { rule: null, eligible_net: S(netH), commission: null, note: 'No active rule applies: the referral can still succeed, and the commission waits for a rule (no rate is assumed).' };
  return { rule: presentRule(rule), eligible_net: S(netH), commission: S(calc(snapshot(rule), netH)), note: rule.applies_to === 'first_payment' ? 'This rule pays only the first qualifying payment of a referral.' : null };
}


// ---------------------------------------------------------------- invoices & accounting (owner 6.109)
// The deal record for pages without prices or online payment: admin enters the
// deal value, issues the invoice (accounting entry), then records each
// collected instalment against it. Confirming an instalment runs the same
// processConfirmed path as any payment, so the affiliate commission is earned
// per collected instalment on its eligible net (excl. its VAT share). A future
// paid page feeds the identical path through the generic signed payment-event
// intake (webhooks.js), which can create + confirm the payment against an
// invoice/opportunity; no provider-specific code lives here.
async function accountingEntry(db, e) {
  if (!e.amountH || e.amountH <= 0) return;
  await db.query(`INSERT INTO accounting_entries(entry_date, entry_type, debit_account, credit_account, amount, currency, invoice_id, payment_id, commission_id, memo, actor_label)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
  [e.date || today(), e.type, e.debit, e.credit, S(e.amountH), e.currency || 'SAR', e.invoiceId || null, e.paymentId || null, e.commissionId || null, clean(e.memo, 500), e.actor]);
}
// Collected so far on an invoice: confirmed instalments minus refunds (gross).
async function invoiceCollected(db, invoiceId) {
  const r = (await db.query(`SELECT COALESCE(sum(p.amount),0) AS gross,
      COALESCE(sum((SELECT COALESCE(sum(x.amount),0) FROM refund_records x WHERE x.payment_id=p.id)),0) AS refunded,
      COALESCE(sum(p.eligible_net_amount),0) AS net,
      COALESCE(sum((SELECT COALESCE(sum(x.eligible_net_amount),0) FROM refund_records x WHERE x.payment_id=p.id)),0) AS refunded_net
    FROM payment_records p WHERE p.invoice_id=$1 AND p.status IN ('confirmed','partially_refunded')`, [invoiceId])).rows[0];
  return { grossH: H(r.gross) - H(r.refunded), netH: H(r.net) - H(r.refunded_net) };
}
async function syncInvoiceStatus(db, invoiceId) {
  const inv = (await db.query('SELECT * FROM invoices WHERE id=$1 FOR UPDATE', [invoiceId])).rows[0];
  if (!inv || inv.status === 'void') return inv;
  const { grossH } = await invoiceCollected(db, invoiceId);
  const status = grossH >= H(inv.total) ? 'paid' : grossH > 0 ? 'partially_paid' : 'issued';
  if (status !== inv.status) await db.query('UPDATE invoices SET status=$2, updated_at=now() WHERE id=$1', [invoiceId, status]);
  return { ...inv, status };
}
async function invoicePaymentReceived(db, pay, actorLabel) {
  await accountingEntry(db, { type: 'payment_received', debit: 'Bank / cash', credit: 'Accounts receivable',
    amountH: H(pay.amount), currency: pay.currency, invoiceId: pay.invoice_id, paymentId: pay.id,
    memo: `instalment ${pay.ref} received`, actor: actorLabel, date: d10(pay.paid_at) });
  await syncInvoiceStatus(db, pay.invoice_id);
}
async function invoiceRefunded(db, pay, amountH, why, actorLabel) {
  await accountingEntry(db, { type: 'refund', debit: 'Accounts receivable', credit: 'Bank / cash',
    amountH, currency: pay.currency, invoiceId: pay.invoice_id, paymentId: pay.id,
    memo: `refund on ${pay.ref}: ${why}`, actor: actorLabel });
  await syncInvoiceStatus(db, pay.invoice_id);
}

const INV_SELECT = `SELECT i.*, c.name AS customer_name, c.company_name, o.title AS opportunity_title,
    l.ref_code AS lead_ref, pr.name_ar AS product_name,
    (SELECT COALESCE(sum(p.amount),0) FROM payment_records p WHERE p.invoice_id=i.id AND p.status IN ('confirmed','partially_refunded')) AS paid_gross,
    (SELECT COALESCE(sum(x.amount),0) FROM refund_records x JOIN payment_records p ON p.id=x.payment_id WHERE p.invoice_id=i.id AND p.status IN ('confirmed','partially_refunded')) AS refunded_gross,
    (SELECT count(*) FROM payment_records p WHERE p.invoice_id=i.id) AS payments_count,
    (SELECT ap.display_name FROM referrals r JOIN affiliate_profiles ap ON ap.id=r.profile_id
       WHERE r.opportunity_id=i.opportunity_id OR (i.lead_id IS NOT NULL AND r.lead_id=i.lead_id) LIMIT 1) AS affiliate_name
  FROM invoices i JOIN customers c ON c.id=i.customer_id
  LEFT JOIN opportunities o ON o.id=i.opportunity_id LEFT JOIN hub_leads l ON l.id=i.lead_id
  LEFT JOIN products pr ON pr.id=i.product_id`;
const presentInvoice = (i) => {
  const collectedH = H(i.paid_gross || '0') - H(i.refunded_gross || '0');
  return { id: Number(i.id), ref: i.ref, number: i.number, customer_id: Number(i.customer_id), customer_name: i.customer_name,
    company_name: i.company_name, opportunity_id: i.opportunity_id && Number(i.opportunity_id), opportunity_title: i.opportunity_title,
    lead_id: i.lead_id && Number(i.lead_id), lead_ref: i.lead_ref, product_id: i.product_id, product_name: i.product_name,
    subtotal: i.subtotal, vat_amount: i.vat_amount, total: i.total, currency: i.currency,
    collected: S(collectedH), outstanding: S(Math.max(0, H(i.total) - collectedH)),
    issued_at: d10(i.issued_at), due_at: d10(i.due_at), status: i.status, notes: i.notes,
    affiliate_name: i.affiliate_name || null, payments_count: Number(i.payments_count || 0),
    created_by: i.created_by, voided_by: i.voided_by, voided_at: i.voided_at, void_reason: i.void_reason,
    created_at: i.created_at, updated_at: i.updated_at };
};

async function createInvoice(actor, input = {}) {
  requirePerm(actor, 'payments.record');
  return tx(async (db) => {
    const fs = await financeSettings(db);
    // Resolve the deal context: opportunity wins, then customer, then a lead
    // that already converted (its opportunity carries the customer).
    let opp = null;
    if (input.opportunity_id) {
      opp = (await db.query('SELECT id, customer_id, lead_id, title FROM opportunities WHERE id=$1', [Number(input.opportunity_id) || 0])).rows[0];
      if (!opp) fail(400, 'opportunity not found');
    }
    let lead = null;
    const leadId = input.lead_id ? Number(input.lead_id) : (opp && opp.lead_id) || null;
    if (leadId) {
      lead = (await db.query('SELECT id, customer_id FROM hub_leads WHERE id=$1', [leadId])).rows[0];
      if (!lead) fail(400, 'lead not found');
      if (!opp) opp = (await db.query('SELECT id, customer_id, lead_id, title FROM opportunities WHERE lead_id=$1 ORDER BY id DESC LIMIT 1', [leadId])).rows[0] || null;
    }
    const customerId = input.customer_id ? Number(input.customer_id) : (opp && Number(opp.customer_id)) || (lead && lead.customer_id && Number(lead.customer_id)) || null;
    if (!customerId) fail(400, 'customer_id is required (convert the lead to a customer first, or pass its opportunity)');
    const customer = (await db.query('SELECT id FROM customers WHERE id=$1 AND deleted_at IS NULL', [customerId])).rows[0];
    if (!customer) fail(400, 'customer not found');
    if (opp && String(opp.customer_id) !== String(customerId)) fail(400, 'the opportunity belongs to another customer');
    if (input.product_id && !(await db.query('SELECT 1 FROM products WHERE id=$1', [Number(input.product_id)])).rows[0]) fail(400, 'product not found');
    // Deal value: subtotal excl. VAT, plus VAT (explicit amount, or rate, default 15%).
    const subtotalH = M.toHalalas(input.subtotal != null ? input.subtotal : input.deal_value, 'subtotal');
    if (subtotalH <= 0) fail(400, 'subtotal (deal value excl. VAT) must be above 0');
    let vatH;
    if (input.vat_amount != null && input.vat_amount !== '') vatH = M.toHalalas(input.vat_amount, 'vat_amount');
    else {
      const rate = input.vat_rate == null || input.vat_rate === '' ? 15 : Number(input.vat_rate);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) fail(400, 'vat_rate must be 0-100');
      vatH = Math.round(subtotalH * rate / 100);
    }
    const totalH = subtotalH + vatH;
    if (input.total != null && input.total !== '' && M.toHalalas(input.total, 'total') !== totalH) fail(400, 'total must equal subtotal + VAT');
    const currency = String(input.currency || fs.default_currency).toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) fail(400, 'currency must be a 3-letter code');
    const number = clean(input.number, 80);
    if (number && (await db.query('SELECT 1 FROM invoices WHERE number=$1', [number])).rows[0]) fail(409, 'an invoice with this number already exists', 'duplicate');
    const issuedAt = isoDate(input.issued_at || today(), 'issued_at');
    const dueAt = input.due_at ? isoDate(input.due_at, 'due_at') : null;
    if (dueAt && dueAt < issuedAt) fail(400, 'due_at is before issued_at');
    const row = (await db.query(`INSERT INTO invoices(ref, number, customer_id, opportunity_id, lead_id, product_id, subtotal, vat_amount, total, currency, issued_at, due_at, notes, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id, ref`,
    [ref('INV-'), number, customerId, opp ? opp.id : null, leadId, input.product_id || null, S(subtotalH), S(vatH), S(totalH), currency, issuedAt, dueAt, clean(input.notes, 2000), actor.label])).rows[0];
    // The invoice fills an empty opportunity value but never overwrites a
    // value staff already agreed/recorded (owner 6.126): a second or partial
    // invoice must not silently rewrite the deal size.
    if (opp) await db.query('UPDATE opportunities SET value=$2, updated_at=now() WHERE id=$1 AND (value IS NULL OR value = 0)', [opp.id, S(totalH)]);
    // Journal splits VAT out of revenue (owner 6.126).
    await accountingEntry(db, { type: 'invoice_issued', debit: 'Accounts receivable', credit: 'Revenue',
      amountH: subtotalH, currency, invoiceId: row.id, date: issuedAt, actor: actor.label,
      memo: `invoice ${number || row.ref} issued: net ${S(subtotalH)}` });
    await accountingEntry(db, { type: 'vat_output', debit: 'Accounts receivable', credit: 'VAT payable',
      amountH: vatH, currency, invoiceId: row.id, date: issuedAt, actor: actor.label,
      memo: `invoice ${number || row.ref} output VAT ${S(vatH)}` });
    // The referral is now literally awaiting payment (owner 6.126 wires the
    // previously dead state): an open referral on this deal moves there until
    // a confirmed payment succeeds it or the invoice is voided.
    await db.query(`UPDATE referrals SET status='awaiting_payment', status_reason=$3, updated_at=now()
      WHERE status IN ('interested_lead','qualified','in_progress')
        AND (($1::bigint IS NOT NULL AND opportunity_id=$1) OR ($2::bigint IS NOT NULL AND lead_id=$2))`,
      [opp ? opp.id : null, leadId, `invoice ${number || row.ref} issued`]);
    await audit(db, actor, 'invoice.create', { entityType: 'invoice', entityId: row.id,
      after: { ref: row.ref, number, customer_id: customerId, opportunity_id: opp && Number(opp.id), lead_id: leadId, subtotal: S(subtotalH), vat: S(vatH), total: S(totalH), currency } });
    await emit(db, 'invoice.issued', { aggregateType: 'invoice', aggregateId: row.id, payload: { invoice_id: Number(row.id), customer_id: customerId, total: S(totalH), currency } });
    return presentInvoice((await db.query(`${INV_SELECT} WHERE i.id=$1`, [row.id])).rows[0]);
  });
}

async function listInvoices(actor, f = {}) {
  requirePerm(actor, 'payments.read');
  const args = []; const where = [];
  const add = (sql, v) => { args.push(v); where.push(sql.split('$?').join(`$${args.length}`)); };
  if (f.status) add('i.status=$?', String(f.status));
  if (f.customer) add('i.customer_id=$?', Number(f.customer) || 0);
  if (f.opportunity) add('i.opportunity_id=$?', Number(f.opportunity) || 0);
  if (f.lead) add('i.lead_id=$?', Number(f.lead) || 0);
  if (f.q) add('(i.ref ILIKE $? OR i.number ILIKE $? OR c.name ILIKE $? OR c.company_name ILIKE $?)', `%${String(f.q).slice(0, 80)}%`);
  const { rows } = await query(`${INV_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY i.issued_at DESC, i.id DESC LIMIT 300`, args);
  const totals = (await query(`SELECT currency, count(*)::int AS n,
      COALESCE(sum(total) FILTER (WHERE status <> 'void'),0) AS invoiced,
      COALESCE(sum(subtotal) FILTER (WHERE status <> 'void'),0) AS invoiced_net,
      COALESCE(sum(vat_amount) FILTER (WHERE status <> 'void'),0) AS vat,
      COALESCE((SELECT sum(p.amount) FROM payment_records p JOIN invoices x ON x.id=p.invoice_id
        WHERE x.currency=invoices.currency AND p.status IN ('confirmed','partially_refunded')),0)
      - COALESCE((SELECT sum(r.amount) FROM refund_records r JOIN payment_records p ON p.id=r.payment_id
        JOIN invoices x ON x.id=p.invoice_id WHERE x.currency=invoices.currency AND p.status IN ('confirmed','partially_refunded')),0) AS collected
    FROM invoices GROUP BY currency`)).rows
    .map(t => ({ ...t, outstanding: S(Math.max(0, H(t.invoiced) - H(t.collected))) }));
  return { items: rows.map(presentInvoice), totals };
}

async function getInvoice(actor, id, { skipPerm } = {}) {
  if (!skipPerm) requirePerm(actor, 'payments.read');
  const inv = (await query(`${INV_SELECT} WHERE i.id=$1 OR i.ref=$2 OR i.number=$2`, [Number(id) || 0, String(id)])).rows[0];
  if (!inv) fail(404, 'invoice not found', 'not_found');
  const payments = (await query(`${PAY_SELECT} WHERE p.invoice_id=$1 ORDER BY p.paid_at, p.id`, [inv.id])).rows.map(presentPayment);
  const entries = (await query(`SELECT id, entry_date, entry_type, debit_account, credit_account, amount, currency, payment_id, commission_id, memo, actor_label, created_at
    FROM accounting_entries WHERE invoice_id=$1 ORDER BY id`, [inv.id])).rows
    .map(e => ({ ...e, id: Number(e.id), entry_date: d10(e.entry_date), payment_id: e.payment_id && Number(e.payment_id), commission_id: e.commission_id && Number(e.commission_id) }));
  const commissions = can(actor, 'commissions.read')
    ? (await query(`${COM_SELECT} WHERE p.invoice_id=$1 ORDER BY c.id`, [inv.id])).rows.map(presentCommission) : [];
  return { ...presentInvoice(inv), payments, accounting_entries: entries, commissions };
}

// Record one collected instalment against an invoice. The VAT share defaults
// to the invoice proportion, so the eligible net (commission base) is the
// collected amount excl. VAT. With confirm=true (payments.confirm) the
// instalment is confirmed in the same transaction and earns its commission.
async function recordInvoicePayment(actor, invoiceId, input = {}, opts = {}) {
  if (!opts.trustedSource) requirePerm(actor, 'payments.record');
  const confirm = input.confirm === true || opts.confirm === true;
  if (confirm && !opts.trustedSource) requirePerm(actor, 'payments.confirm');
  const created = await tx(async (db) => {
    const inv = (await db.query('SELECT * FROM invoices WHERE id=$1 OR ref=$2 OR number=$2 FOR UPDATE', [Number(invoiceId) || 0, String(invoiceId)])).rows[0];
    if (!inv) fail(404, 'invoice not found', 'not_found');
    if (inv.status === 'void') fail(409, 'a void invoice cannot receive payments', 'conflict');
    if (!inv.opportunity_id) fail(422, 'link the invoice to an opportunity before recording payments (commission attribution needs it)', 'unlinked');
    const amountH = M.toHalalas(input.amount, 'amount');
    if (amountH <= 0) fail(400, 'amount must be above 0');
    const { grossH: collectedH } = await invoiceCollected(db, inv.id);
    const pendingH = H((await db.query(`SELECT COALESCE(sum(amount),0) AS a FROM payment_records WHERE invoice_id=$1 AND status='pending'`, [inv.id])).rows[0].a);
    if (collectedH + pendingH + amountH > H(inv.total)) {
      fail(422, `instalments would exceed the invoice total: collected ${S(collectedH)}, pending ${S(pendingH)}, total ${inv.total} ${inv.currency}`, 'overpayment');
    }
    let taxH;
    if (input.tax_amount != null && input.tax_amount !== '') taxH = M.toHalalas(input.tax_amount, 'tax_amount');
    else taxH = H(inv.total) > 0 ? M.share(H(inv.vat_amount), amountH, H(inv.total)) : 0;
    if (taxH > amountH) fail(400, 'tax_amount cannot exceed the instalment amount');
    const pay = await createPaymentTx(db, actor, {
      customer_id: Number(inv.customer_id), opportunity_id: Number(inv.opportunity_id), lead_id: inv.lead_id && Number(inv.lead_id),
      product_id: input.product_id || inv.product_id || undefined, invoice_id: Number(inv.id),
      invoice_ref: inv.number || inv.ref, amount: S(amountH), tax_amount: S(taxH),
      eligible_net_amount: S(amountH - taxH), currency: inv.currency,
      method: input.method || (opts.trustedSource ? 'payment_gateway' : 'bank_transfer'),
      provider: input.provider || (opts.trustedSource ? opts.provider : 'manual'),
      external_reference: input.external_reference, paid_at: input.paid_at || today(), notes: input.notes,
    });
    if (!confirm) return { pay, confirmed: false };
    const p = (await db.query('SELECT * FROM payment_records WHERE id=$1 FOR UPDATE', [pay.id])).rows[0];
    const fs = await financeSettings(db);
    if (fs.four_eyes && !opts.trustedSource && p.recorded_by === actor.label) fail(403, 'four-eyes rule: another finance user must confirm this payment', 'forbidden');
    await db.query(`UPDATE payment_records SET status='confirmed', verification_status='verified', verified_by=$2, verified_at=now(), updated_at=now() WHERE id=$1`, [p.id, actor.label]);
    await history(db, p.id, 'confirmed', 'pending', 'confirmed', { source: opts.source || 'invoice' }, actor.label);
    const out = await processConfirmed(db, { ...p, status: 'confirmed' }, actor.label);
    await invoicePaymentReceived(db, p, actor.label);
    await audit(db, actor, 'payment.confirm', { entityType: 'payment', entityId: p.id, before: { status: 'pending' }, after: { status: 'confirmed', invoice_id: Number(inv.id), ...out } });
    return { pay, confirmed: true, result: out };
  });
  const payment = await getPayment(actor, created.pay.id, { skipPerm: opts.trustedSource });
  return { payment, invoice: await getInvoice(actor, invoiceId, { skipPerm: opts.trustedSource }), confirmed: created.confirmed, result: created.result || null };
}

async function voidInvoice(actor, id, { reason } = {}) {
  requirePerm(actor, 'payments.confirm');
  const why = clean(reason, 500); if (!why) fail(400, 'a reason is required to void an invoice');
  await tx(async (db) => {
    const inv = (await db.query('SELECT * FROM invoices WHERE id=$1 OR ref=$2 FOR UPDATE', [Number(id) || 0, String(id)])).rows[0];
    if (!inv) fail(404, 'invoice not found', 'not_found');
    if (inv.status === 'void') return;
    const { grossH } = await invoiceCollected(db, inv.id);
    if (grossH > 0) fail(409, 'this invoice has collected money; refund the instalments first, then void', 'conflict');
    await db.query(`UPDATE payment_records SET status='failed', verification_status='rejected', verified_by=$2, verified_at=now(), updated_at=now()
      WHERE invoice_id=$1 AND status='pending'`, [inv.id, actor.label]);
    await db.query(`UPDATE invoices SET status='void', voided_by=$2, voided_at=now(), void_reason=$3, updated_at=now() WHERE id=$1`, [inv.id, actor.label, why]);
    await accountingEntry(db, { type: 'invoice_void', debit: 'Revenue', credit: 'Accounts receivable',
      amountH: H(inv.subtotal), currency: inv.currency, invoiceId: inv.id, actor: actor.label,
      memo: `invoice ${inv.number || inv.ref} voided: ${why}` });
    await accountingEntry(db, { type: 'vat_output', debit: 'VAT payable', credit: 'Accounts receivable',
      amountH: H(inv.vat_amount), currency: inv.currency, invoiceId: inv.id, actor: actor.label,
      memo: `invoice ${inv.number || inv.ref} voided: output VAT reversed` });
    await db.query(`UPDATE referrals SET status='in_progress', status_reason=$3, updated_at=now()
      WHERE status='awaiting_payment'
        AND (($1::bigint IS NOT NULL AND opportunity_id=$1) OR ($2::bigint IS NOT NULL AND lead_id=$2))`,
      [inv.opportunity_id, inv.lead_id, `invoice ${inv.number || inv.ref} voided`]);
    await audit(db, actor, 'invoice.void', { entityType: 'invoice', entityId: inv.id, before: { status: inv.status }, after: { status: 'void', reason: why } });
    await emit(db, 'invoice.voided', { aggregateType: 'invoice', aggregateId: inv.id, payload: { invoice_id: Number(inv.id) } });
  });
  return getInvoice(actor, id);
}

async function listAccountingEntries(actor, f = {}) {
  requirePerm(actor, 'payments.read');
  const args = []; const where = [];
  const add = (sql, v) => { args.push(v); where.push(sql.split('$?').join(`$${args.length}`)); };
  if (f.invoice) add('e.invoice_id=$?', Number(f.invoice) || 0);
  if (f.type) add('e.entry_type=$?', String(f.type));
  if (f.from) add('e.entry_date >= $?::date', isoDate(f.from, 'from'));
  if (f.to) add('e.entry_date <= $?::date', isoDate(f.to, 'to'));
  const { rows } = await query(`SELECT e.*, i.ref AS invoice_ref, i.number AS invoice_number, p.ref AS payment_ref
    FROM accounting_entries e LEFT JOIN invoices i ON i.id=e.invoice_id LEFT JOIN payment_records p ON p.id=e.payment_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY e.entry_date DESC, e.id DESC LIMIT 500`, args);
  return { items: rows.map(e => ({ id: Number(e.id), entry_date: d10(e.entry_date), entry_type: e.entry_type,
    debit_account: e.debit_account, credit_account: e.credit_account, amount: e.amount, currency: e.currency,
    invoice_id: e.invoice_id && Number(e.invoice_id), invoice_ref: e.invoice_ref, invoice_number: e.invoice_number,
    payment_id: e.payment_id && Number(e.payment_id), payment_ref: e.payment_ref,
    commission_id: e.commission_id && Number(e.commission_id), memo: e.memo, actor_label: e.actor_label, created_at: e.created_at })) };
}

// ---------------------------------------------------------------- wallet & withdrawals
// The affiliate's wallet is a read model over the ledger + commission records;
// a withdrawal request reserves a fixed set of payable commissions until finance
// approves and pays it (paying reuses createPayoutTx, so the ledger, audit and
// payout email behave exactly like a manual payout). IBANs are sealed with
// core/secrets and only ever shown masked, except to commissions.pay on the
// admin withdrawal detail (audited).
function normalizeIban(v) { return String(v || '').replace(/[\s-]/g, '').toUpperCase(); }
function validIban(v) {
  const iban = normalizeIban(v);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban) || iban.length < 15 || iban.length > 34) return null;
  if (iban.startsWith('SA') && !/^SA\d{22}$/.test(iban)) return null;   // Saudi IBAN: SA + 22 digits
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let rem = 0;
  for (const ch of rearranged) {
    const digits = ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of digits) rem = (rem * 10 + (d.charCodeAt(0) - 48)) % 97;
  }
  return rem === 1 ? iban : null;
}
const maskIban = (country, last4) => (country && last4 ? `${country}•• •••• •••• ${last4}` : null);
const presentPayoutDetails = (r, { full = false } = {}) => (r ? {
  beneficiary_name: r.beneficiary_name, bank_name: r.bank_name,
  iban_masked: maskIban(r.iban_country, r.iban_last4), iban_last4: r.iban_last4, iban_country: r.iban_country,
  ...(full ? { iban: secrets.open(r.iban_sealed) } : {}),
  updated_at: r.updated_at || null,
} : null);
const payoutDetailsRow = async (db, profileId) =>
  (await db.query('SELECT * FROM affiliate_payout_details WHERE profile_id=$1', [profileId])).rows[0] || null;

async function savePayoutDetails(actor, profileId, input = {}) {
  const profStatus = (await query('SELECT status FROM affiliate_profiles WHERE id=$1', [profileId])).rows[0];
  if (profStatus && profStatus.status !== 'active' && String(actor.label || '').startsWith('affiliate:'))
    fail(403, 'payout details cannot be changed while the account is not active', 'inactive');
  const beneficiary = clean(input.beneficiary_name, 160);
  const bank = clean(input.bank_name, 120);
  if (!beneficiary) fail(422, 'beneficiary_name is required', 'invalid_payout_details');
  if (!bank) fail(422, 'bank_name is required', 'invalid_payout_details');
  const iban = validIban(input.iban);
  if (!iban) fail(422, 'iban is not a valid IBAN (check the country code, length and digits)', 'invalid_iban');
  const row = await tx(async (db) => {
    const before = await payoutDetailsRow(db, profileId);
    const r = (await db.query(`INSERT INTO affiliate_payout_details(profile_id, beneficiary_name, bank_name, iban_sealed, iban_last4, iban_country, updated_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT (profile_id) DO UPDATE SET beneficiary_name=EXCLUDED.beneficiary_name, bank_name=EXCLUDED.bank_name,
        iban_sealed=EXCLUDED.iban_sealed, iban_last4=EXCLUDED.iban_last4, iban_country=EXCLUDED.iban_country,
        updated_by=EXCLUDED.updated_by, updated_at=now()
      RETURNING *`, [profileId, beneficiary, bank, secrets.seal(iban), iban.slice(-4), iban.slice(0, 2), actor.label])).rows[0];
    // audit carries the masked form only, never the IBAN itself
    await audit(db, actor, 'affiliate.payout_details', { entityType: 'affiliate', entityId: profileId,
      before: presentPayoutDetails(before), after: presentPayoutDetails(r) });
    return r;
  });
  return presentPayoutDetails(row);
}

const WD_SELECT = `SELECT w.*, ap.display_name AS affiliate_name, u.email AS affiliate_email,
    (SELECT code FROM affiliate_codes c WHERE c.profile_id=w.profile_id AND c.status='active') AS affiliate_code,
    po.ref AS payout_ref, po.reference AS payout_reference, po.paid_at AS payout_date,
    (SELECT count(*) FROM withdrawal_request_commissions x WHERE x.withdrawal_id=w.id) AS commissions_count
  FROM withdrawal_requests w JOIN affiliate_profiles ap ON ap.id=w.profile_id
  LEFT JOIN users u ON u.id=ap.user_id LEFT JOIN payout_records po ON po.id=w.payout_id`;
const presentWithdrawal = (w, { full = false, admin = false } = {}) => ({
  id: Number(w.id), ref: w.ref, affiliate_id: Number(w.profile_id),
  ...(admin ? { affiliate_name: w.affiliate_name, affiliate_email: w.affiliate_email || null, affiliate_code: w.affiliate_code || null } : {}),
  amount: w.amount, currency: w.currency, status: w.status,
  commissions_count: w.commissions_count != null ? Number(w.commissions_count) : undefined,
  payout_details: presentPayoutDetails(w, { full }),
  payout_id: w.payout_id && Number(w.payout_id), payout_ref: w.payout_ref || null,
  payout_reference: w.payout_reference || null, paid_at: d10(w.payout_date) || null,
  requested_at: w.requested_at, reviewed_by: admin ? w.reviewed_by : undefined, reviewed_at: w.reviewed_at,
  review_reason: w.review_reason, cancelled_at: w.cancelled_at, created_at: w.created_at, updated_at: w.updated_at,
});
async function withdrawalCommissions(db, withdrawalId) {
  const { rows } = await db.query(`SELECT c.id, c.ref, c.amount, c.currency, c.status, c.payout_hold_at, x.amount AS requested_amount
    FROM withdrawal_request_commissions x JOIN commission_records c ON c.id=x.commission_id
    WHERE x.withdrawal_id=$1 ORDER BY c.id`, [withdrawalId]);
  return rows.map(c => ({ id: Number(c.id), ref: c.ref, amount: c.amount, requested_amount: c.requested_amount,
    currency: c.currency, status: c.status, display_status: c.status === 'reversed' ? 'rejected' : c.status, held: !!c.payout_hold_at }));
}

// Per-currency wallet figures: ledger buckets plus what of the payable bucket is
// held, already reserved by an open withdrawal, or free to withdraw.
async function walletFigures(db, profileId) {
  const bals = await balances(db, profileId);
  const { rows } = await db.query(`SELECT c.currency,
      COALESCE(sum(c.amount) FILTER (WHERE c.status='payable' AND c.payout_hold_at IS NOT NULL),0) AS held,
      COALESCE(sum(c.amount) FILTER (WHERE c.status='payable' AND x.commission_id IS NOT NULL),0) AS in_withdrawal,
      COALESCE(sum(c.amount) FILTER (WHERE c.status='payable' AND c.payout_hold_at IS NULL AND x.commission_id IS NULL),0) AS available
    FROM commission_records c
    LEFT JOIN withdrawal_request_commissions x ON x.commission_id=c.id AND x.active
    WHERE c.profile_id=$1 GROUP BY c.currency`, [profileId]);
  const byCur = new Map(bals.map(b => [b.currency, { ...b }]));
  for (const r of rows) {
    if (!byCur.has(r.currency)) byCur.set(r.currency, { currency: r.currency, pending: '0.00', approved: '0.00', payable: '0.00', paid: '0.00', reversed: '0.00' });
    Object.assign(byCur.get(r.currency), { held: r.held, in_withdrawal: r.in_withdrawal, available: r.available });
  }
  return [...byCur.values()].map(b => {
    const held = b.held || '0.00'; const inW = b.in_withdrawal || '0.00';
    // free commissions, but never more than the ledger payable balance (a
    // post-payout correction can make the balance smaller than the records)
    const availableH = Math.max(0, Math.min(H(b.available || '0.00'), Hs(b.payable || '0.00')));
    return { currency: b.currency, pending: b.pending, approved: b.approved, payable: b.payable, paid: b.paid,
      reversed: b.reversed, rejected: b.reversed, held, in_withdrawal: inW, available: S(availableH),
      total_earned: S(Hs(b.pending) + Hs(b.approved) + Hs(b.payable) + Hs(b.paid)) };
  }).sort((a, b) => a.currency.localeCompare(b.currency));
}

async function portalWallet(profileId, profileStatus) {
  const fs = await financeSettings();
  const figures = await walletFigures({ query }, profileId);
  const primary = figures.find(f => f.currency === fs.default_currency) || figures[0] ||
    { currency: fs.default_currency, pending: '0.00', approved: '0.00', payable: '0.00', paid: '0.00', reversed: '0.00', rejected: '0.00', held: '0.00', in_withdrawal: '0.00', available: '0.00', total_earned: '0.00' };
  const states = (await query(`SELECT status, currency, count(*)::int AS n, COALESCE(sum(amount),0) AS amount
    FROM commission_records WHERE profile_id=$1 GROUP BY status, currency ORDER BY currency, status`, [profileId])).rows
    .map(r => ({ status: r.status, display_status: r.status === 'reversed' ? 'rejected' : r.status, currency: r.currency, count: r.n, amount: r.amount }));
  const payable = (await query(`SELECT c.id, c.ref, c.amount, c.currency, c.created_at, c.payout_hold_at, c.payout_hold_reason, w.id AS withdrawal_id, w.ref AS withdrawal_ref
    FROM commission_records c
    LEFT JOIN withdrawal_request_commissions x ON x.commission_id=c.id AND x.active
    LEFT JOIN withdrawal_requests w ON w.id=x.withdrawal_id
    WHERE c.profile_id=$1 AND c.status='payable' ORDER BY c.created_at, c.id`, [profileId])).rows
    .map(c => ({ id: Number(c.id), ref: c.ref, amount: c.amount, currency: c.currency, created_at: c.created_at,
      held: !!c.payout_hold_at, hold_reason: c.payout_hold_at ? c.payout_hold_reason : null,
      withdrawal_id: c.withdrawal_id && Number(c.withdrawal_id), withdrawal_ref: c.withdrawal_ref || null,
      selectable: !c.payout_hold_at && !c.withdrawal_id }));
  const withdrawals = (await query(`${WD_SELECT} WHERE w.profile_id=$1 ORDER BY w.created_at DESC LIMIT 100`, [profileId])).rows
    .map(w => presentWithdrawal(w));
  const details = await payoutDetailsRow({ query }, profileId);
  const minH = H(String(fs.min_withdrawal == null ? '100.00' : fs.min_withdrawal));
  const blockers = [];
  if (!fs.withdrawals_enabled) blockers.push('withdrawals_disabled');
  if (profileStatus !== 'active') blockers.push('account_not_active');
  if (!details) blockers.push('payout_details_missing');
  if (H(primary.available) < Math.max(minH, 1)) blockers.push('below_minimum');
  return {
    currency: primary.currency, balances: figures, earnings: primary,
    commission_states: states, payable_commissions: payable,
    withdrawal_requests: withdrawals,
    payout_details: presentPayoutDetails(details), payout_details_set: !!details,
    min_withdrawal: S(minH), withdrawals_enabled: !!fs.withdrawals_enabled,
    can_withdraw: blockers.length === 0, withdraw_blockers: blockers,
  };
}

async function createWithdrawal(actor, profileId, profileStatus, input = {}, opts = {}) {
  const fs = await financeSettings();
  if (!fs.withdrawals_enabled && !opts.admin) fail(403, 'withdrawals are currently disabled', 'withdrawals_disabled');
  if (profileStatus !== 'active' && !opts.admin) fail(403, 'your account must be active to request a withdrawal', 'inactive');
  const wanted = [...new Set((input.commission_ids || []).map(Number).filter(Number.isInteger))];
  const currency = String(input.currency || fs.default_currency).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) fail(400, 'currency must be a 3-letter code');
  const out = await tx(async (db) => {
    // serialize requests per affiliate so two tabs cannot reserve the same money
    await db.query('SELECT id FROM affiliate_profiles WHERE id=$1 FOR UPDATE', [profileId]);
    const details = await payoutDetailsRow(db, profileId);
    if (!details) fail(422, 'add your payout bank details before requesting a withdrawal', 'payout_details_missing');
    let cs;
    if (wanted.length) {
      cs = (await db.query('SELECT * FROM commission_records WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE', [wanted])).rows;
      if (cs.length !== wanted.length) fail(400, 'unknown commission in the list');
      if (cs.some(c => String(c.profile_id) !== String(profileId))) fail(403, 'a commission in the list is not yours', 'forbidden');
      if (cs.some(c => c.currency !== cs[0].currency)) fail(400, 'a withdrawal covers one currency');
      const bad = cs.find(c => c.status !== 'payable');
      if (bad) fail(409, `commission ${bad.ref} is ${bad.status}, not payable`, 'conflict');
      const held = cs.find(c => c.payout_hold_at);
      if (held) fail(409, `commission ${held.ref} is on payout hold and cannot be withdrawn`, 'on_hold');
    } else {
      cs = (await db.query(`SELECT c.* FROM commission_records c
        WHERE c.profile_id=$1 AND c.status='payable' AND c.currency=$2 AND c.payout_hold_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM withdrawal_request_commissions x WHERE x.commission_id=c.id AND x.active)
        ORDER BY c.id FOR UPDATE OF c`, [profileId, currency])).rows;
    }
    if (!cs.length) fail(422, 'there is no payable balance available to withdraw', 'nothing_payable');
    const covered = (await db.query(`SELECT w.ref FROM withdrawal_request_commissions x
      JOIN withdrawal_requests w ON w.id=x.withdrawal_id
      WHERE x.active AND x.commission_id = ANY($1::bigint[]) LIMIT 1`, [cs.map(c => Number(c.id))])).rows[0];
    if (covered) fail(409, `a commission in the list is already covered by open withdrawal ${covered.ref}`, 'conflict');
    const cur = cs[0].currency;
    const totalH = cs.reduce((s, c) => s + H(c.amount), 0);
    const minH = H(String(fs.min_withdrawal == null ? '100.00' : fs.min_withdrawal));
    // Final settlement of a non-active account waives the minimum (6.126):
    // a closed marketer's last balance must not strand below the threshold.
    if (totalH < Math.max(minH, 1) && !(opts.admin && profileStatus !== 'active'))
      fail(422, `the minimum withdrawal is ${S(minH)} ${cur}`, 'below_minimum');
    const bal = (await balances(db, profileId)).find(b => b.currency === cur);
    if (!bal || Hs(bal.payable) < totalH) fail(409, `payable balance after reversals is ${bal ? bal.payable : '0.00'} ${cur}; the withdrawal cannot exceed it`, 'conflict');
    const w = (await db.query(`INSERT INTO withdrawal_requests(ref, profile_id, amount, currency, beneficiary_name, bank_name, iban_sealed, iban_last4, iban_country)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id, ref`,
    [ref('WD-'), profileId, S(totalH), cur, details.beneficiary_name, details.bank_name, details.iban_sealed, details.iban_last4, details.iban_country])).rows[0];
    for (const c of cs) {
      await db.query('INSERT INTO withdrawal_request_commissions(withdrawal_id, commission_id, amount) VALUES ($1,$2,$3)', [w.id, c.id, c.amount]);
    }
    await audit(db, actor, 'withdrawal.request', { entityType: 'withdrawal', entityId: w.id,
      after: { ref: w.ref, amount: S(totalH), currency: cur, commissions: cs.map(c => Number(c.id)), iban_last4: details.iban_last4,
        ...(opts.admin ? { on_behalf_of: Number(profileId), profile_status: profileStatus, reason: opts.reason } : {}) } });
    await emit(db, 'withdrawal.requested', { aggregateType: 'withdrawal', aggregateId: w.id,
      payload: { withdrawal_id: Number(w.id), profile_id: Number(profileId), amount: S(totalH), currency: cur } });
    return w.id;
  });
  const w = (await query(`${WD_SELECT} WHERE w.id=$1`, [out])).rows[0];
  return { ...presentWithdrawal(w), commissions: await withdrawalCommissions({ query }, out) };
}

// Clear admin path for money already payable when the marketer cannot (or
// may no longer) self-serve (owner 6.126): staff create the withdrawal on
// the marketer's behalf against the bank details on file, with a reason;
// approval and payment remain the separate existing steps, so no single
// action both creates and pays. The closed marketer is emailed by the
// existing payout notice when it is paid.
async function createWithdrawalForAdmin(actor, profileId, input = {}) {
  requirePerm(actor, 'commissions.approve');
  const reason = clean(input.reason, 500);
  if (!reason) fail(400, 'a reason is required to create a withdrawal on a marketer\'s behalf');
  const prof = (await query('SELECT id, status FROM affiliate_profiles WHERE id=$1', [Number(profileId) || 0])).rows[0];
  if (!prof) fail(404, 'affiliate not found', 'not_found');
  return createWithdrawal(actor, Number(prof.id), prof.status, input, { admin: true, reason });
}
async function cancelWithdrawal(actor, profileId, id) {
  const out = await tx(async (db) => {
    const w = (await db.query('SELECT * FROM withdrawal_requests WHERE id=$1 FOR UPDATE', [Number(id) || 0])).rows[0];
    if (!w || String(w.profile_id) !== String(profileId)) fail(404, 'withdrawal not found', 'not_found');
    if (w.status !== 'pending') fail(409, `a ${w.status} withdrawal cannot be cancelled`, 'conflict');
    await db.query(`UPDATE withdrawal_requests SET status='cancelled', cancelled_at=now(), updated_at=now() WHERE id=$1`, [w.id]);
    await db.query('UPDATE withdrawal_request_commissions SET active=false WHERE withdrawal_id=$1', [w.id]);
    await audit(db, actor, 'withdrawal.cancel', { entityType: 'withdrawal', entityId: w.id, before: { status: 'pending' }, after: { status: 'cancelled', amount: w.amount, currency: w.currency } });
    await emit(db, 'withdrawal.cancelled', { aggregateType: 'withdrawal', aggregateId: w.id,
      payload: { withdrawal_id: Number(w.id), profile_id: Number(profileId) } });
    return w.id;
  });
  const w = (await query(`${WD_SELECT} WHERE w.id=$1`, [out])).rows[0];
  return presentWithdrawal(w);
}

// ---------------- admin: withdrawals, holds, statements ----------------
async function listWithdrawals(actor, f = {}) {
  requirePerm(actor, 'commissions.read');
  const args = []; const where = [];
  if (f.status) { args.push(String(f.status)); where.push(`w.status=$${args.length}`); }
  if (f.affiliate) { args.push(Number(f.affiliate) || 0); where.push(`w.profile_id=$${args.length}`); }
  const { rows } = await query(`${WD_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY w.created_at DESC LIMIT 500`, args);
  const counts = (await query(`SELECT status, count(*)::int AS n, COALESCE(sum(amount),0) AS amount FROM withdrawal_requests GROUP BY status`)).rows;
  return { items: rows.map(w => presentWithdrawal(w, { admin: true })),
    counts: Object.fromEntries(counts.map(c => [c.status, { count: c.n, amount: c.amount }])) };
}
async function getWithdrawal(actor, id) {
  requirePerm(actor, 'commissions.read');
  const w = (await query(`${WD_SELECT} WHERE w.id=$1 OR w.ref=$2`, [Number(id) || 0, String(id)])).rows[0];
  if (!w) fail(404, 'withdrawal not found', 'not_found');
  // the full IBAN is what finance transfers to: commissions.pay only, audited
  const full = can(actor, 'commissions.pay');
  if (full) await tx((db) => audit(db, actor, 'withdrawal.iban_view', { entityType: 'withdrawal', entityId: w.id, after: { ref: w.ref, iban_last4: w.iban_last4 } }));
  return { ...presentWithdrawal(w, { admin: true, full }), commissions: await withdrawalCommissions({ query }, w.id) };
}
async function reviewWithdrawal(actor, id, to, { reason } = {}) {
  requirePerm(actor, 'commissions.approve');
  const why = clean(reason, 500);
  if (to === 'rejected' && !why) fail(400, 'a reason is required to reject a withdrawal');
  await tx(async (db) => {
    const w = (await db.query('SELECT * FROM withdrawal_requests WHERE id=$1 FOR UPDATE', [Number(id) || 0])).rows[0];
    if (!w) fail(404, 'withdrawal not found', 'not_found');
    if (w.status === to) return;
    const from = to === 'approved' ? ['pending'] : ['pending', 'approved'];
    if (!from.includes(w.status)) fail(409, `a ${w.status} withdrawal cannot become ${to}`, 'conflict');
    if (to === 'approved') {
      const cs = (await db.query(`SELECT c.* FROM withdrawal_request_commissions x JOIN commission_records c ON c.id=x.commission_id
        WHERE x.withdrawal_id=$1 ORDER BY c.id FOR UPDATE OF c`, [w.id])).rows;
      const bad = cs.find(c => c.status !== 'payable' || c.payout_hold_at);
      if (bad) fail(409, `commission ${bad.ref} is ${bad.payout_hold_at ? 'on payout hold' : bad.status}; resolve it or reject the withdrawal`, 'conflict');
      if (cs.reduce((s, c) => s + H(c.amount), 0) !== H(w.amount)) fail(409, 'the covered commissions no longer add up to the requested amount; reject and ask for a new request', 'conflict');
    }
    await db.query(`UPDATE withdrawal_requests SET status=$2, reviewed_by=$3, reviewed_at=now(), review_reason=$4, updated_at=now() WHERE id=$1`,
      [w.id, to, actor.label, why]);
    if (to === 'rejected') await db.query('UPDATE withdrawal_request_commissions SET active=false WHERE withdrawal_id=$1', [w.id]);
    await audit(db, actor, `withdrawal.${to === 'approved' ? 'approve' : 'reject'}`, { entityType: 'withdrawal', entityId: w.id,
      before: { status: w.status }, after: { status: to, amount: w.amount, currency: w.currency, reason: why } });
    await emit(db, `withdrawal.${to}`, { aggregateType: 'withdrawal', aggregateId: w.id,
      payload: { withdrawal_id: Number(w.id), profile_id: Number(w.profile_id), amount: w.amount, currency: w.currency, reason: why } });
  });
  return getWithdrawal(actor, id);
}
async function payWithdrawal(actor, id, input = {}) {
  requirePerm(actor, 'commissions.pay');
  const reference = clean(input.reference, 120);
  if (!reference) fail(400, 'the bank transfer reference is required');
  await tx(async (db) => {
    const w = (await db.query('SELECT * FROM withdrawal_requests WHERE id=$1 FOR UPDATE', [Number(id) || 0])).rows[0];
    if (!w) fail(404, 'withdrawal not found', 'not_found');
    if (w.status === 'paid') fail(409, 'this withdrawal is already paid', 'conflict');
    if (w.status !== 'approved') fail(409, `a ${w.status} withdrawal cannot be paid; approve it first`, 'conflict');
    const links = (await db.query('SELECT commission_id, amount FROM withdrawal_request_commissions WHERE withdrawal_id=$1 ORDER BY commission_id', [w.id])).rows;
    const cs = (await db.query('SELECT * FROM commission_records WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE',
      [links.map(l => Number(l.commission_id))])).rows;
    if (cs.reduce((s, c) => s + H(c.amount), 0) !== H(w.amount)) fail(409, 'the covered commissions no longer add up to the requested amount; reject and ask for a new request', 'conflict');
    const po = await createPayoutTx(db, actor,
      { commission_ids: links.map(l => Number(l.commission_id)), reference, method: input.method, paid_at: input.paid_at, notes: input.notes },
      { withdrawalId: w.id });
    await db.query(`UPDATE withdrawal_requests SET status='paid', payout_id=$2, updated_at=now() WHERE id=$1`, [w.id, po.id]);
    await db.query('UPDATE withdrawal_request_commissions SET active=false WHERE withdrawal_id=$1', [w.id]);
    await audit(db, actor, 'withdrawal.pay', { entityType: 'withdrawal', entityId: w.id,
      before: { status: 'approved' }, after: { status: 'paid', amount: w.amount, currency: w.currency, reference, payout_id: Number(po.id), payout_ref: po.ref } });
    await emit(db, 'withdrawal.paid', { aggregateType: 'withdrawal', aggregateId: w.id,
      payload: { withdrawal_id: Number(w.id), profile_id: Number(w.profile_id), payout_id: Number(po.id), amount: w.amount, currency: w.currency } });
  });
  return getWithdrawal(actor, id);
}

async function holdCommission(actor, id, { reason } = {}) {
  requirePerm(actor, 'commissions.approve');
  const why = clean(reason, 500); if (!why) fail(400, 'a reason is required to hold a commission');
  await tx(async (db) => {
    const c = await lockCommission(db, id);
    if (['paid', 'reversed'].includes(c.status)) fail(409, `a ${c.status} commission cannot be held`, 'conflict');
    await db.query(`UPDATE commission_records SET payout_hold_at=now(), payout_hold_by=$2, payout_hold_reason=$3, updated_at=now() WHERE id=$1`,
      [c.id, actor.label, why]);
    await audit(db, actor, 'commission.hold', { entityType: 'commission', entityId: c.id,
      before: { held: !!c.payout_hold_at, reason: c.payout_hold_reason }, after: { held: true, reason: why, status: c.status, amount: c.amount } });
    await emit(db, 'commission.payout_held', { aggregateType: 'commission', aggregateId: c.id,
      payload: { commission_id: Number(c.id), profile_id: Number(c.profile_id), reason: why } });
  });
  return getCommission(actor, id);
}
async function releaseCommissionHold(actor, id, { reason } = {}) {
  requirePerm(actor, 'commissions.approve');
  const why = clean(reason, 500);
  await tx(async (db) => {
    const c = await lockCommission(db, id);
    if (!c.payout_hold_at) return;
    await db.query(`UPDATE commission_records SET payout_hold_at=NULL, payout_hold_by=NULL, payout_hold_reason=NULL, updated_at=now() WHERE id=$1`, [c.id]);
    await audit(db, actor, 'commission.hold_release', { entityType: 'commission', entityId: c.id,
      before: { held: true, reason: c.payout_hold_reason }, after: { held: false, reason: why } });
    await emit(db, 'commission.payout_hold_released', { aggregateType: 'commission', aggregateId: c.id,
      payload: { commission_id: Number(c.id), profile_id: Number(c.profile_id) } });
  });
  return getCommission(actor, id);
}

// Per-marketer statement + platform revenue. Period filters payments by paid_at,
// commissions by created_at, payouts by paid_at, withdrawals by requested_at and
// referrals by created_at; commission state amounts are the current amounts of
// the commissions created in the period. No period = all time.
async function affiliateStatements(actor, f = {}) {
  requirePerm(actor, 'commissions.read');
  const from = f.from ? isoDate(f.from, 'from') : null;
  const to = f.to ? isoDate(f.to, 'to') : null;
  if (from && to && to < from) fail(400, 'to is before from');
  const inPeriod = (col) => `($1::date IS NULL OR ${col} >= $1::date) AND ($2::date IS NULL OR ${col} < $2::date + 1)`;
  const args = [from, to];
  const stateMap = (rows) => {
    const out = {};
    for (const r of rows) out[r.status === 'reversed' ? 'rejected' : r.status] = { count: Number(r.n), amount: r.amount };
    for (const s of ['pending', 'under_review', 'approved', 'payable', 'paid', 'rejected']) out[s] = out[s] || { count: 0, amount: '0.00' };
    return out;
  };
  const marketers = (await query(`SELECT ap.id, ap.display_name, ap.status,
      (SELECT code FROM affiliate_codes c WHERE c.profile_id=ap.id AND c.status='active') AS code,
      (SELECT count(*) FROM referrals r WHERE r.profile_id=ap.id AND ${inPeriod('r.created_at')}) AS referrals,
      (SELECT count(*) FROM referrals r WHERE r.profile_id=ap.id AND r.status='successful' AND ${inPeriod('r.created_at')}) AS successful_referrals
    FROM affiliate_profiles ap ORDER BY ap.id`, args)).rows;
  const comRows = (await query(`SELECT profile_id, currency, status, count(*) AS n, COALESCE(sum(amount),0) AS amount
    FROM commission_records WHERE ${inPeriod('created_at')} GROUP BY profile_id, currency, status`, args)).rows;
  const heldRows = (await query(`SELECT profile_id, currency, COALESCE(sum(amount),0) AS amount FROM commission_records
    WHERE payout_hold_at IS NOT NULL AND status IN ('pending','under_review','approved','payable') GROUP BY profile_id, currency`)).rows;
  const wdRows = (await query(`SELECT profile_id, currency, status, count(*) AS n, COALESCE(sum(amount),0) AS amount
    FROM withdrawal_requests WHERE ${inPeriod('requested_at')} GROUP BY profile_id, currency, status`, args)).rows;
  const poRows = (await query(`SELECT profile_id, currency, count(*) AS n, COALESCE(sum(amount),0) AS amount
    FROM payout_records WHERE ${inPeriod('paid_at')} GROUP BY profile_id, currency`, args)).rows;
  const revRows = (await query(`SELECT r.profile_id, p.currency, count(*) AS n,
      COALESCE(sum(p.eligible_net_amount - COALESCE((SELECT sum(x.eligible_net_amount) FROM refund_records x WHERE x.payment_id=p.id),0)),0) AS net_revenue
    FROM payment_records p JOIN referrals r ON r.id=p.referral_id
    WHERE p.status IN ('confirmed','partially_refunded') AND ${inPeriod('p.paid_at')} GROUP BY r.profile_id, p.currency`, args)).rows;
  const key = (pid, cur) => `${pid}|${cur}`;
  const group = (rows) => { const m = new Map(); for (const r of rows) { const k = key(r.profile_id, r.currency); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
  const comBy = group(comRows); const wdBy = group(wdRows);
  const one = (rows) => new Map(rows.map(r => [key(r.profile_id, r.currency), r]));
  const heldBy = one(heldRows); const poBy = one(poRows); const revBy = one(revRows);
  const currenciesOf = (pid) => [...new Set([...comRows, ...wdRows, ...poRows, ...revRows]
    .filter(r => String(r.profile_id) === String(pid)).map(r => r.currency))].sort();
  const items = [];
  for (const ap of marketers) {
    const curs = currenciesOf(ap.id);
    if (!curs.length && !Number(ap.referrals)) continue;
    for (const cur of curs.length ? curs : [(await financeSettings()).default_currency]) {
      const k = key(ap.id, cur);
      const states = stateMap(comBy.get(k) || []);
      const wds = {};
      for (const r of wdBy.get(k) || []) wds[r.status] = { count: Number(r.n), amount: r.amount };
      for (const s of ['pending', 'approved', 'rejected', 'cancelled', 'paid']) wds[s] = wds[s] || { count: 0, amount: '0.00' };
      const earnedH = ['pending', 'under_review', 'approved', 'payable', 'paid'].reduce((s, x) => s + H(states[x].amount), 0);
      items.push({ affiliate_id: Number(ap.id), affiliate_name: ap.display_name, code: ap.code || null, status: ap.status, currency: cur,
        referrals: Number(ap.referrals), successful_referrals: Number(ap.successful_referrals),
        revenue_net: revBy.has(k) ? revBy.get(k).net_revenue : '0.00',
        commissions: states, earned: S(earnedH), held: heldBy.has(k) ? heldBy.get(k).amount : '0.00',
        withdrawals: wds, pending_withdrawal_amount: S(H(wds.pending.amount) + H(wds.approved.amount)),
        payouts: poBy.has(k) ? { count: Number(poBy.get(k).n), amount: poBy.get(k).amount } : { count: 0, amount: '0.00' } });
    }
  }
  let platform = null;
  if (can(actor, 'payments.read')) {
    const pay = (await query(`SELECT p.currency, count(*) AS n, COALESCE(sum(p.amount),0) AS gross, COALESCE(sum(p.tax_amount),0) AS tax,
        COALESCE(sum(p.eligible_net_amount),0) AS eligible_net,
        COALESCE(sum((SELECT COALESCE(sum(x.eligible_net_amount),0) FROM refund_records x WHERE x.payment_id=p.id)),0) AS refunded_net
      FROM payment_records p WHERE p.status IN ('confirmed','partially_refunded') AND ${inPeriod('p.paid_at')} GROUP BY p.currency`, args)).rows;
    const invRows = (await query(`SELECT currency, count(*)::int AS n,
        COALESCE(sum(total) FILTER (WHERE status <> 'void'),0) AS invoiced,
        COALESCE(sum(subtotal) FILTER (WHERE status <> 'void'),0) AS invoiced_net,
        COALESCE(sum(vat_amount) FILTER (WHERE status <> 'void'),0) AS vat
      FROM invoices WHERE ${inPeriod('issued_at')} GROUP BY currency`, args)).rows;
    const curs = [...new Set([...pay.map(r => r.currency), ...comRows.map(r => r.currency), ...poRows.map(r => r.currency), ...wdRows.map(r => r.currency), ...invRows.map(r => r.currency)])].sort();
    platform = { by_currency: curs.map(cur => {
      const p = pay.find(r => r.currency === cur);
      const states = stateMap(comRows.filter(r => r.currency === cur)
        .reduce((acc, r) => { const x = acc.find(y => y.status === r.status); if (x) { x.n += Number(r.n); x.amount = S(H(x.amount) + H(r.amount)); } else acc.push({ status: r.status, n: Number(r.n), amount: r.amount }); return acc; }, []));
      const wds = {};
      for (const r of wdRows.filter(r => r.currency === cur)) {
        wds[r.status] = wds[r.status] || { count: 0, amount: '0.00' };
        wds[r.status].count += Number(r.n); wds[r.status].amount = S(H(wds[r.status].amount) + H(r.amount));
      }
      for (const s of ['pending', 'approved', 'rejected', 'cancelled', 'paid']) wds[s] = wds[s] || { count: 0, amount: '0.00' };
      const pos = poRows.filter(r => r.currency === cur);
      return { currency: cur,
        confirmed_payments: p ? { count: Number(p.n), gross: p.gross, tax: p.tax, eligible_net: p.eligible_net,
          refunded_net: p.refunded_net, net_revenue: S(H(p.eligible_net) - H(p.refunded_net)) }
          : { count: 0, gross: '0.00', tax: '0.00', eligible_net: '0.00', refunded_net: '0.00', net_revenue: '0.00' },
        invoices: (() => { const iv = invRows.find(r => r.currency === cur);
          const collected = p ? S(H(p.eligible_net) - H(p.refunded_net) + H(p.tax)) : '0.00';
          return iv ? { count: iv.n, invoiced: iv.invoiced, invoiced_net: iv.invoiced_net, vat: iv.vat,
            collected_gross: collected, outstanding: S(Math.max(0, H(iv.invoiced) - H(collected))) }
            : { count: 0, invoiced: '0.00', invoiced_net: '0.00', vat: '0.00', collected_gross: collected, outstanding: '0.00' }; })(),
        commissions: states,
        payouts: { count: pos.reduce((s, r) => s + Number(r.n), 0), amount: S(pos.reduce((s, r) => s + H(r.amount), 0)) },
        withdrawals: wds,
        pending_withdrawal_amount: S(H(wds.pending.amount) + H(wds.approved.amount)) };
    }) };
  }
  return { period: { from, to }, marketers: items, platform };
}

// ---------------------------------------------------------------- affiliate portal (§37 commissions view)
async function portalCommissions(profileId) {
  const { rows } = await query(`${COM_SELECT} WHERE c.profile_id=$1 ORDER BY c.created_at DESC LIMIT 500`, [profileId]);
  return { balances: await balances({ query }, profileId),
    items: rows.map(c => ({ id: Number(c.id), ref: c.ref, referral_ref: `R-${String(c.referral_id).padStart(5, '0')}`, product: c.product_name || null,
      type: c.rule_snapshot ? c.rule_snapshot.kind : null, rate: c.rule_snapshot && c.rule_snapshot.kind === 'percentage' ? c.rule_snapshot.rate : null,
      amount: c.amount, currency: c.currency, status: c.status, display_status: c.status === 'reversed' ? 'rejected' : c.status,
      held: !!c.payout_hold_at, hold_reason: c.payout_hold_at ? c.payout_hold_reason : null, created_at: c.created_at, approved_at: c.approved_at,
      expected_payable: d10(c.hold_until), paid_date: d10(c.payout_date) || null, payout_ref: c.payout_ref || null,
      source_invoice: c.invoice_ref || null, source_payment_date: d10(c.paid_at), reason: ['reversed', 'under_review'].includes(c.status) ? c.status_reason : null })) };
}
// Commission info shown on a library card: only an ACTIVE rule that applies to this affiliate and page today.
async function pageCommissionInfo(profileId, pageId, lang) {
  const r = await findRule({ query }, { profileId, productId: null, pageId, date: today(), currency: null });
  return r ? describeRule(r, lang) : null;
}
async function siteOfferCommissionInfo(profileId, siteOfferId, lang) {
  const r = await findRule({ query }, { profileId, productId: null, pageId: null, siteOfferId, date: today(), currency: null });
  return r ? describeRule(r, lang) : null;
}
// Owner 6.141: marketer card shows the commission headline plus a small
// dedicated commission-notes line under it.
async function pageCommissionParts(profileId, pageId, lang) {
  const r = await findRule({ query }, { profileId, productId: null, pageId, date: today(), currency: null });
  return commissionParts(r, lang);
}
async function siteOfferCommissionParts(profileId, siteOfferId, lang) {
  const r = await findRule({ query }, { profileId, productId: null, pageId: null, siteOfferId, date: today(), currency: null });
  return commissionParts(r, lang);
}
function commissionParts(r, lang) {
  if (!r) return { headline: null, note: lang === 'en' ? 'Calculated on the net amount actually collected, excluding VAT.' : 'تُحتسب على صافي المبلغ المحصّل فعليًا، دون ضريبة القيمة المضافة.' };
  if (r.public_note) return { headline: describeRule(r, lang), note: lang === 'en' ? 'Credited only after the customer payment is confirmed collected.' : 'تُعتمد فقط بعد تأكيد تحصيل دفعة العميل.' };
  if (r.kind === 'percentage') return { headline: `${Number(r.rate)}%`, note: lang === 'en' ? 'Of the net amount actually paid, excluding VAT.' : 'من صافي المبلغ المدفوع فعليًا، دون ضريبة القيمة المضافة.' };
  return { headline: `${r.fixed_amount} ${r.currency}`, note: lang === 'en' ? 'Per qualifying payment, credited after collection is confirmed.' : 'عن كل دفعة مؤهلة، وتُعتمد بعد تأكيد التحصيل.' };
}

module.exports = { METHODS, financeSettings, findRule, calc, snapshot, balances, describeRule,
  listRules, saveRule, setRuleStatus, createPayment, updatePayment, confirmPayment, failPayment, refundPayment, listPayments, getPayment,
  listCommissions, getCommission, approveCommission, reverseCommission, adjustCommission, recalculateCommission, releaseDue,
  createPayout, listPayouts, getPayout, affiliateFinance, financeOverview, getFinanceSettings, updateFinanceSettings,
  validIban, normalizeIban, savePayoutDetails, payoutDetailsRow, presentPayoutDetails, portalWallet, createWithdrawal, cancelWithdrawal,
  listWithdrawals, getWithdrawal, reviewWithdrawal, payWithdrawal, createWithdrawalForAdmin, holdCommission, releaseCommissionHold, affiliateStatements,
  portalCommissions, pageCommissionInfo, pageCommissionParts, siteOfferCommissionInfo, siteOfferCommissionParts, processConfirmed, previewCommission,
  createInvoice, listInvoices, getInvoice, recordInvoicePayment, voidInvoice, listAccountingEntries };
