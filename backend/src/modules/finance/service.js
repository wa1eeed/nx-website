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

const fail = (s, m, c = 'bad_request') => { throw new HttpError(s, m, c); };
const REF_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ref = (prefix) => prefix + Array.from(crypto.randomBytes(6), b => REF_CHARS[b % REF_CHARS.length]).join('');
const clean = (v, max) => { if (v == null) return null; const s = String(v).replace(/[\u0000-\u0008\u000b-\u001f<>]/g, '').trim(); return s ? s.slice(0, max) : null; };
const METHODS = ['bank_transfer', 'payment_gateway', 'card', 'other'];
const FINANCE_DEFAULTS = { min_success_payment: 0, four_eyes: false, default_currency: 'SAR' };
const financeSettings = async (db = { query }) => ({ ...FINANCE_DEFAULTS, ...(await getSetting(db, 'hub_finance')) });
const H = (v) => (v == null ? null : M.toHalalas(String(v)));          // NUMERIC string -> halalas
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
// Specificity: affiliate 16, group 8, page 5, campaign 4, product 2. Highest wins; ties → newest effective_from, newest id.
async function findRule(db, { profileId, productId, pageId, date, currency }) {
  const { rows } = await db.query(`SELECT r.*,
      (CASE WHEN r.profile_id IS NOT NULL THEN 16 ELSE 0 END + CASE WHEN r.group_id IS NOT NULL THEN 8 ELSE 0 END +
       CASE WHEN r.page_id IS NOT NULL THEN 5 ELSE 0 END + CASE WHEN r.campaign_id IS NOT NULL THEN 4 ELSE 0 END +
       CASE WHEN r.product_id IS NOT NULL THEN 2 ELSE 0 END) AS specificity
    FROM commission_rules r
    WHERE r.status='active' AND r.effective_from <= $4::date AND (r.effective_until IS NULL OR r.effective_until >= $4::date)
      AND (r.profile_id IS NULL OR r.profile_id = $1)
      AND (r.group_id IS NULL OR EXISTS (SELECT 1 FROM affiliate_group_members m WHERE m.group_id=r.group_id AND m.profile_id=$1))
      AND (r.product_id IS NULL OR r.product_id = $2)
      AND (r.page_id IS NULL OR r.page_id = $3)
      AND (r.campaign_id IS NULL OR EXISTS (SELECT 1 FROM campaign_pages cp WHERE cp.campaign_id=r.campaign_id AND cp.page_id=$3))
      AND ($5::text IS NULL OR r.currency = $5 OR r.kind = 'percentage')
    ORDER BY specificity DESC, r.effective_from DESC, r.id DESC LIMIT 1`, [profileId, productId || null, pageId || null, date, currency || null]);
  return rows[0] || null;
}
const snapshot = (r) => ({ id: Number(r.id), name: r.name, kind: r.kind, rate: r.rate, fixed_amount: r.fixed_amount, currency: r.currency, applies_to: r.applies_to,
  min_payment: r.min_payment, holding_days: r.holding_days, approval: r.approval, scope: { profile_id: r.profile_id && Number(r.profile_id), group_id: r.group_id && Number(r.group_id),
    product_id: r.product_id, page_id: r.page_id && Number(r.page_id), campaign_id: r.campaign_id && Number(r.campaign_id) }, effective_from: r.effective_from, effective_until: r.effective_until });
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

const RULE_FIELDS = ['name', 'kind', 'rate', 'fixed_amount', 'currency', 'profile_id', 'group_id', 'product_id', 'page_id', 'campaign_id', 'applies_to', 'min_payment', 'holding_days', 'approval', 'effective_from', 'effective_until', 'public_note'];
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
  const exists = async (sql, id, what) => { if (id != null && !(await db.query(sql, [id])).rows[0]) fail(400, `${what} ${id} not found`); };
  await exists('SELECT 1 FROM affiliate_profiles WHERE id=$1', r.profile_id, 'affiliate');
  await exists('SELECT 1 FROM affiliate_groups WHERE id=$1', r.group_id, 'group');
  await exists('SELECT 1 FROM products WHERE id=$1', r.product_id, 'product');
  await exists('SELECT 1 FROM landing_pages WHERE id=$1', r.page_id, 'page');
  await exists('SELECT 1 FROM campaigns WHERE id=$1', r.campaign_id, 'campaign');
  r.public_note = clean(r.public_note, 300);
  return r;
}
const presentRule = (r) => ({ id: Number(r.id), name: r.name, kind: r.kind, rate: r.rate, fixed_amount: r.fixed_amount, currency: r.currency,
  profile_id: r.profile_id && Number(r.profile_id), affiliate_name: r.affiliate_name || null, group_id: r.group_id && Number(r.group_id), group_name: r.group_name || null,
  product_id: r.product_id, product_name: r.product_name || null, page_id: r.page_id && Number(r.page_id), page_slug: r.page_slug || null, campaign_id: r.campaign_id && Number(r.campaign_id), campaign_name: r.campaign_name || null,
  applies_to: r.applies_to, min_payment: r.min_payment, holding_days: r.holding_days, approval: r.approval, effective_from: r.effective_from, effective_until: r.effective_until,
  status: r.status, public_note: r.public_note, summary: describeRule(r), created_by: r.created_by, activated_by: r.activated_by, activated_at: r.activated_at, created_at: r.created_at, updated_at: r.updated_at,
  ...(r.uses != null ? { commissions: Number(r.uses) } : {}) });
const RULE_SELECT = `SELECT r.*, ap.display_name AS affiliate_name, g.name AS group_name, pr.name_ar AS product_name, lp.slug AS page_slug, c.name AS campaign_name,
  (SELECT count(*) FROM commission_records x WHERE x.rule_id=r.id) AS uses
  FROM commission_rules r LEFT JOIN affiliate_profiles ap ON ap.id=r.profile_id LEFT JOIN affiliate_groups g ON g.id=r.group_id
  LEFT JOIN products pr ON pr.id=r.product_id LEFT JOIN landing_pages lp ON lp.id=r.page_id LEFT JOIN campaigns c ON c.id=r.campaign_id`;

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
      const row = (await db.query(`INSERT INTO commission_rules(name, kind, rate, fixed_amount, currency, profile_id, group_id, product_id, page_id, campaign_id, applies_to, min_payment, holding_days, approval, effective_from, effective_until, public_note, created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
      [r.name, r.kind, r.rate, r.fixed_amount, r.currency, r.profile_id, r.group_id, r.product_id, r.page_id, r.campaign_id, r.applies_to, r.min_payment, r.holding_days, r.approval, r.effective_from, r.effective_until, r.public_note, actor.label])).rows[0];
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
    await db.query(`UPDATE commission_rules SET name=$2, kind=$3, rate=$4, fixed_amount=$5, currency=$6, profile_id=$7, group_id=$8, product_id=$9, page_id=$10, campaign_id=$11,
      applies_to=$12, min_payment=$13, holding_days=$14, approval=$15, effective_from=$16, effective_until=$17, public_note=$18, updated_at=now() WHERE id=$1`,
    [prev.id, next.name, next.kind, next.rate, next.fixed_amount, next.currency, next.profile_id, next.group_id, next.product_id, next.page_id, next.campaign_id,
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
  ap.display_name AS affiliate_name, r.profile_id AS affiliate_id, r.status AS referral_status,
  (SELECT COALESCE(sum(amount),0) FROM refund_records x WHERE x.payment_id=p.id) AS refunded_amount,
  (SELECT COALESCE(sum(eligible_net_amount),0) FROM refund_records x WHERE x.payment_id=p.id) AS refunded_net
  FROM payment_records p JOIN customers c ON c.id=p.customer_id LEFT JOIN opportunities o ON o.id=p.opportunity_id LEFT JOIN products pr ON pr.id=p.product_id
  LEFT JOIN referrals r ON r.id=p.referral_id LEFT JOIN affiliate_profiles ap ON ap.id=r.profile_id`;
const presentPayment = (p) => ({ id: Number(p.id), ref: p.ref, customer_id: Number(p.customer_id), customer_name: p.customer_name, company_name: p.company_name,
  opportunity_id: p.opportunity_id && Number(p.opportunity_id), opportunity_title: p.opportunity_title, lead_id: p.lead_id && Number(p.lead_id),
  referral_id: p.referral_id && Number(p.referral_id), referral_status: p.referral_status || null, affiliate_id: p.affiliate_id && Number(p.affiliate_id), affiliate_name: p.affiliate_name || null,
  product_id: p.product_id, product_name: p.product_name, invoice_ref: p.invoice_ref, provider: p.provider, external_reference: p.external_reference,
  amount: p.amount, tax_amount: p.tax_amount, eligible_net_amount: p.eligible_net_amount, refunded_amount: S(H(p.refunded_amount)), net_after_refunds: S(H(p.eligible_net_amount) - H(p.refunded_net)),
  currency: p.currency, method: p.method, paid_at: p.paid_at instanceof Date ? p.paid_at.toISOString().slice(0, 10) : p.paid_at, status: p.status, verification_status: p.verification_status,
  recorded_by: p.recorded_by, verified_by: p.verified_by, verified_at: p.verified_at, notes: p.notes, created_at: p.created_at, updated_at: p.updated_at });

async function history(db, paymentId, action, from, to, detail, actorLabel) {
  await db.query(`INSERT INTO payment_history(payment_id, action, from_status, to_status, detail, actor_label) VALUES ($1,$2,$3,$4,$5,$6)`, [paymentId, action, from, to, detail || {}, actorLabel]);
}
async function createPayment(actor, input = {}) {
  requirePerm(actor, 'payments.record');
  return tx(async (db) => {
    const fs = await financeSettings(db);
    const customer = (await db.query('SELECT id FROM customers WHERE id=$1', [Number(input.customer_id) || 0])).rows[0];
    if (!customer) fail(400, 'customer_id is required (convert the lead to a customer first)');
    let opp = null;
    if (input.opportunity_id) {
      opp = (await db.query('SELECT id, customer_id, lead_id FROM opportunities WHERE id=$1', [Number(input.opportunity_id) || 0])).rows[0];
      if (!opp) fail(400, 'opportunity not found');
      if (String(opp.customer_id) !== String(customer.id)) fail(400, 'the opportunity belongs to another customer');
    }
    const leadId = input.lead_id ? Number(input.lead_id) : (opp && opp.lead_id) || null;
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
    const row = (await db.query(`INSERT INTO payment_records(ref, customer_id, opportunity_id, lead_id, product_id, invoice_ref, provider, external_reference, amount, tax_amount, eligible_net_amount, currency, method, paid_at, recorded_by, notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
    [ref('PAY-'), customer.id, opp ? opp.id : null, leadId, input.product_id || null, clean(input.invoice_ref, 80), provider, ext, S(amountH), S(taxH), S(netH), currency, method,
      isoDate(input.paid_at || today(), 'paid_at'), actor.label, clean(input.notes, 2000)])).rows[0];
    await history(db, row.id, 'recorded', null, 'pending', { amount: S(amountH), currency }, actor.label);
    await audit(db, actor, 'payment.record', { entityType: 'payment', entityId: row.id, after: { amount: S(amountH), tax: S(taxH), net: S(netH), currency, method, provider, external_reference: ext } });
    await emit(db, 'payment.recorded', { aggregateType: 'payment', aggregateId: row.id, payload: { payment_id: Number(row.id) } });
    return presentPayment((await db.query(`${PAY_SELECT} WHERE p.id=$1`, [row.id])).rows[0]);
  });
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
  // 5. success at the first confirmed payment with eligible net > 0 and ≥ admin minimum
  if (r.status !== 'successful') {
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
  const rule = await findRule(db, { profileId: r.profile_id, productId: pay.product_id, pageId: lead.page_id, date: paidAt, currency: pay.currency });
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
const COM_SELECT = `SELECT c.*, ap.display_name AS affiliate_name, p.ref AS payment_ref, p.paid_at, l.ref_code AS lead_ref, pr.name_ar AS product_name, po.ref AS payout_ref, po.paid_at AS payout_date
  FROM commission_records c JOIN affiliate_profiles ap ON ap.id=c.profile_id JOIN payment_records p ON p.id=c.payment_id JOIN referrals r ON r.id=c.referral_id
  JOIN hub_leads l ON l.id=r.lead_id LEFT JOIN products pr ON pr.id=p.product_id LEFT JOIN payout_records po ON po.id=c.payout_id`;
const d10 = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v);
const presentCommission = (c) => ({ id: Number(c.id), ref: c.ref, affiliate_id: Number(c.profile_id), affiliate_name: c.affiliate_name, referral_id: Number(c.referral_id),
  referral_ref: `R-${String(c.referral_id).padStart(5, '0')}`, payment_id: Number(c.payment_id), payment_ref: c.payment_ref, payment_date: d10(c.paid_at), lead_ref: c.lead_ref, product_name: c.product_name,
  rule_id: c.rule_id && Number(c.rule_id), rule: c.rule_snapshot ? { name: c.rule_snapshot.name, kind: c.rule_snapshot.kind, rate: c.rule_snapshot.rate, fixed_amount: c.rule_snapshot.fixed_amount } : null,
  base_amount: c.base_amount, amount: c.amount, currency: c.currency, status: c.status, status_reason: c.status_reason, hold_until: d10(c.hold_until), approved_by: c.approved_by, approved_at: c.approved_at,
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
async function approveCommission(actor, id, { note } = {}) {
  requirePerm(actor, 'commissions.approve');
  await tx(async (db) => {
    const c = await lockCommission(db, id);
    if (c.status === 'approved' || c.status === 'payable') return;
    if (!['pending', 'under_review'].includes(c.status)) fail(409, `a ${c.status} commission cannot be approved`, 'conflict');
    if (c.amount == null) fail(422, 'this commission has no amount yet: create and activate a rule, then recalculate', 'no_rule');
    const prof = (await db.query('SELECT status FROM affiliate_profiles WHERE id=$1', [c.profile_id])).rows[0];
    if (prof.status === 'closed' || prof.status === 'rejected') fail(409, `affiliate is ${prof.status}`, 'conflict');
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
    const newH = H(c.amount) + dH; if (newH < 0) fail(400, 'the adjusted amount cannot be below zero');
    const bucket = BUCKET[c.status] || 'pending_delta';
    await ledger(db, { profile_id: c.profile_id, commission_id: c.id, type: 'adjusted', deltas: dH < 0 ? { [bucket]: dH, reversed_delta: -dH } : { [bucket]: dH }, currency: c.currency, reason: why, actor: actor.label });
    await db.query(`UPDATE commission_records SET amount=$2, status_reason=$3, updated_at=now() WHERE id=$1`, [c.id, S(newH), why]);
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
    const rule = await findRule(db, { profileId: c.profile_id, productId: p.product_id, pageId: lead.page_id, date: d10(p.paid_at), currency: p.currency });
    if (!rule) fail(422, 'still no active rule for this payment date, affiliate, page and product', 'no_rule');
    const snap = snapshot(rule);
    const refunded = H((await db.query('SELECT COALESCE(sum(eligible_net_amount),0) AS n FROM refund_records WHERE payment_id=$1', [p.id])).rows[0].n);
    const amountH = calc(snap, H(p.eligible_net_amount) - refunded);
    const hold = new Date(Date.parse(d10(p.paid_at)) + snap.holding_days * 864e5).toISOString().slice(0, 10);
    await db.query(`UPDATE commission_records SET rule_id=$2, rule_snapshot=$3, amount=$4, status=$5, status_reason=$6, hold_until=$7, updated_at=now() WHERE id=$1`,
      [c.id, rule.id, snap, S(amountH), amountH ? 'pending' : 'reversed', amountH ? null : 'below the rule minimum', hold]);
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
    const due = (await db.query(`SELECT * FROM commission_records WHERE status='approved' AND (hold_until IS NULL OR hold_until <= $1) FOR UPDATE SKIP LOCKED`, [now])).rows;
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
async function createPayout(actor, input = {}) {
  requirePerm(actor, 'commissions.pay');
  const ids = [...new Set((input.commission_ids || []).map(Number).filter(Number.isInteger))];
  if (!ids.length) fail(400, 'choose the payable commissions this payout covers');
  const reference = clean(input.reference, 120); if (!reference) fail(400, 'the bank transfer reference is required');
  const method = input.method === 'other' ? 'other' : 'bank_transfer';
  const out = await tx(async (db) => {
    const cs = (await db.query('SELECT * FROM commission_records WHERE id = ANY($1::bigint[]) FOR UPDATE', [ids])).rows;
    if (cs.length !== ids.length) fail(400, 'unknown commission in the list');
    const profileId = cs[0].profile_id; const currency = cs[0].currency;
    if (cs.some(c => String(c.profile_id) !== String(profileId))) fail(400, 'a payout covers one affiliate');
    if (cs.some(c => c.currency !== currency)) fail(400, 'a payout covers one currency');
    if (cs.some(c => c.status !== 'payable')) fail(409, 'only payable commissions can be paid', 'conflict');
    const totalH = cs.reduce((s, c) => s + H(c.amount), 0);
    const bal = (await balances(db, profileId)).find(b => b.currency === currency);
    if (!bal || H(bal.payable) < totalH) fail(409, `payable balance after reversals is ${bal ? bal.payable : '0.00'} ${currency}; the payout cannot exceed it`, 'conflict');
    const po = (await db.query(`INSERT INTO payout_records(ref, profile_id, amount, currency, method, reference, paid_at, notes, recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id, ref`,
      [ref('PO-'), profileId, S(totalH), currency, method, reference, isoDate(input.paid_at || today(), 'paid_at'), clean(input.notes, 1000), actor.label])).rows[0];
    for (const c of cs) {
      await ledger(db, { profile_id: profileId, commission_id: c.id, payout_id: po.id, type: 'paid', deltas: { payable_delta: -H(c.amount), paid_delta: H(c.amount) }, currency, reason: `payout ${po.ref} · ${reference}`, actor: actor.label });
      await db.query(`UPDATE commission_records SET status='paid', payout_id=$2, updated_at=now() WHERE id=$1`, [c.id, po.id]);
    }
    await audit(db, actor, 'payout.record', { entityType: 'payout', entityId: po.id, after: { profile_id: Number(profileId), amount: S(totalH), currency, reference, commissions: ids } });
    await emit(db, 'payout.recorded', { aggregateType: 'payout', aggregateId: po.id, payload: { payout_id: Number(po.id), profile_id: Number(profileId) } });
    return po;
  });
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
  return { balances: await balances({ query }, Number(profileId)), payable: (await listCommissions(actor, { affiliate: profileId, status: 'payable' })).items };
}
async function financeOverview(actor) {
  requirePerm(actor, 'payments.read');
  const pay = (await query(`SELECT count(*) FILTER (WHERE status='pending') AS pending, count(*) FILTER (WHERE status IN ('confirmed','partially_refunded')) AS confirmed FROM payment_records`)).rows[0];
  const com = can(actor, 'commissions.read') ? (await query(`SELECT count(*) FILTER (WHERE status='under_review') AS review, count(*) FILTER (WHERE status='pending') AS pending, count(*) FILTER (WHERE status='payable') AS payable FROM commission_records`)).rows[0] : null;
  return { payments: { pending: Number(pay.pending), confirmed: Number(pay.confirmed) }, commissions: com && { under_review: Number(com.review), pending: Number(com.pending), payable: Number(com.payable) } };
}
async function getFinanceSettings(actor) { requirePerm(actor, 'payments.read'); return financeSettings(); }
async function updateFinanceSettings(actor, input = {}) {
  requirePerm(actor, 'settings.manage');
  const cur = await financeSettings();
  const next = { ...cur };
  if (input.min_success_payment !== undefined) next.min_success_payment = S(M.toHalalas(input.min_success_payment || 0, 'min_success_payment'));
  if (input.four_eyes !== undefined) next.four_eyes = !!input.four_eyes;
  if (input.default_currency !== undefined) { const c = String(input.default_currency).toUpperCase(); if (!/^[A-Z]{3}$/.test(c)) fail(400, 'currency must be a 3-letter code'); next.default_currency = c; }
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
  const rule = await findRule({ query }, { profileId, productId: input.product_id || null, pageId: input.page_id || null, date: input.paid_at ? isoDate(input.paid_at, 'paid_at') : today(), currency: String(input.currency || 'SAR').toUpperCase() });
  if (!rule) return { rule: null, eligible_net: S(netH), commission: null, note: 'No active rule applies: the referral can still succeed, and the commission waits for a rule (no rate is assumed).' };
  return { rule: presentRule(rule), eligible_net: S(netH), commission: S(calc(snapshot(rule), netH)), note: rule.applies_to === 'first_payment' ? 'This rule pays only the first qualifying payment of a referral.' : null };
}

// ---------------------------------------------------------------- affiliate portal (§37 commissions view)
async function portalCommissions(profileId) {
  const { rows } = await query(`${COM_SELECT} WHERE c.profile_id=$1 ORDER BY c.created_at DESC LIMIT 500`, [profileId]);
  return { balances: await balances({ query }, profileId),
    items: rows.map(c => ({ ref: c.ref, referral_ref: `R-${String(c.referral_id).padStart(5, '0')}`, product: c.product_name || null,
      type: c.rule_snapshot ? c.rule_snapshot.kind : null, rate: c.rule_snapshot && c.rule_snapshot.kind === 'percentage' ? c.rule_snapshot.rate : null,
      amount: c.amount, currency: c.currency, status: c.status, created_at: c.created_at, approved_at: c.approved_at,
      expected_payable: d10(c.hold_until), paid_date: d10(c.payout_date) || null, payout_ref: c.payout_ref || null,
      reason: ['reversed', 'under_review'].includes(c.status) ? c.status_reason : null })) };
}
// Commission info shown on a library card: only an ACTIVE rule that applies to this affiliate and page today.
async function pageCommissionInfo(profileId, pageId, lang) {
  const r = await findRule({ query }, { profileId, productId: null, pageId, date: today(), currency: null });
  return r ? describeRule(r, lang) : null;
}

module.exports = { METHODS, financeSettings, findRule, calc, snapshot, balances, describeRule,
  listRules, saveRule, setRuleStatus, createPayment, updatePayment, confirmPayment, failPayment, refundPayment, listPayments, getPayment,
  listCommissions, getCommission, approveCommission, reverseCommission, adjustCommission, recalculateCommission, releaseDue,
  createPayout, listPayouts, getPayout, affiliateFinance, financeOverview, getFinanceSettings, updateFinanceSettings,
  portalCommissions, pageCommissionInfo, processConfirmed, previewCommission };
