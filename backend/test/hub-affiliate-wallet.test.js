'use strict';
/* Affiliate wallet & withdrawals: sealed payout details, withdrawal lifecycle,
 * payout holds, double-pay prevention, admin pay, statements. Commissions are
 * seeded payable (with matching ledger entries); everything under test goes
 * through the HTTP APIs. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

let pool, server, base, users;
const cookies = {};
const sent = [];
const IBAN = 'SA0380000000608010167519';

function client() {
  const jar = {};
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const take = (r) => { for (const c of r.headers.getSetCookie()) { const kv = c.split(';')[0]; const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; } return r; };
  const call = async (method, p, body) => {
    const r = take(await fetch(base + p, { method, redirect: 'manual', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', cookie: cookie() }, body: body ? JSON.stringify(body) : undefined }));
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (_) {}
    return { status: r.status, json, text };
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b || {}), put: (p, b) => call('PUT', p, b || {}) };
}
async function as(who, method, path, body) {
  const r = await fetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: cookies[who] }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const owner = (m, p, b) => as('owner', m, p, b);
const fin = (m, p, b) => as('fin', m, p, b);
async function login(who, email, pw) {
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  cookies[who] = r.headers.get('set-cookie').split(';')[0];
}
async function affiliate(email, code, status = 'active') {
  const u = await users.createUser({ email, full_name: email.split('@')[0], password: 'aff-pass-1234', roles: ['affiliate'] });
  await pool.query(`UPDATE users SET status=$2, email_verified_at=now() WHERE id=$1`, [u.id, status]);
  const p = (await pool.query(`INSERT INTO affiliate_profiles(display_name, status, user_id) VALUES ($1,$2,$3) RETURNING id`, [email.split('@')[0], status, u.id])).rows[0];
  const c = (await pool.query(`INSERT INTO affiliate_codes(profile_id, code) VALUES ($1,$2) RETURNING id`, [p.id, code])).rows[0];
  return { profile: Number(p.id), codeId: Number(c.id), email };
}
let seq = 0;
// A confirmed payment + payable commission with consistent ledger buckets.
async function payableCommission(aff, amount, { status = 'payable', paidAt = '2026-01-10' } = {}) {
  seq++;
  const vid = crypto.randomUUID();
  await pool.query('INSERT INTO visitors(id) VALUES ($1)', [vid]);
  const pol = (await pool.query('SELECT id, version, window_days FROM attribution_policies WHERE is_current')).rows[0];
  const at = (await pool.query(`INSERT INTO affiliate_attributions(visitor_id, profile_id, code_id, code_used, policy_id, policy_version, window_days, expires_at)
    VALUES ($1,$2,$3,'NX-A',$4,$5,$6, now() + interval '30 days') RETURNING id`, [vid, aff.profile, aff.codeId, pol.id, pol.version, pol.window_days])).rows[0];
  const lead = (await pool.query(`INSERT INTO hub_leads(ref_code, source, status, name, email) VALUES ($1,'manual','converted','عميل',$2) RETURNING id`,
    [`NX-L-W${seq}`, `buyer-w${seq}@corp.example`])).rows[0];
  const cust = (await pool.query(`INSERT INTO customers(name, email) VALUES ('عميل',$1) RETURNING id`, [`buyer-w${seq}@corp.example`])).rows[0];
  const opp = (await pool.query(`INSERT INTO opportunities(customer_id, lead_id, title, status) VALUES ($1,$2,'صفقة','won') RETURNING id`, [cust.id, lead.id])).rows[0];
  const r = (await pool.query(`INSERT INTO referrals(profile_id, attribution_id, lead_id, customer_id, opportunity_id, policy_version, status)
    VALUES ($1,$2,$3,$4,$5,$6,'successful') RETURNING id`, [aff.profile, at.id, lead.id, cust.id, opp.id, pol.version])).rows[0];
  const net = (Number(amount) * 10).toFixed(2);
  const pay = (await pool.query(`INSERT INTO payment_records(ref, customer_id, opportunity_id, lead_id, referral_id, amount, tax_amount, eligible_net_amount, method, paid_at, status, verification_status, recorded_by)
    VALUES ($1,$2,$3,$4,$5,$6,0,$6,'bank_transfer',$7,'confirmed','verified','test') RETURNING id`,
  [`PAY-W${seq}`, cust.id, opp.id, lead.id, r.id, net, paidAt])).rows[0];
  const com = (await pool.query(`INSERT INTO commission_records(ref, profile_id, referral_id, payment_id, base_amount, amount, status, approved_by, approved_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,'test',now()) RETURNING id`, [`COM-W${seq}`, aff.profile, r.id, pay.id, net, amount, status])).rows[0];
  const led = async (type, d) => pool.query(`INSERT INTO commission_ledger(profile_id, commission_id, payment_id, entry_type, pending_delta, approved_delta, payable_delta, paid_delta, reversed_delta, actor_label)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'test')`, [aff.profile, com.id, pay.id, type, d[0], d[1], d[2], d[3], d[4]]);
  const a = Number(amount);
  await led('earned', [a, 0, 0, 0, 0]);
  if (status === 'reversed') await led('reversed', [-a, 0, 0, 0, a]);
  else if (status !== 'pending') { await led('approved', [-a, a, 0, 0, 0]); if (status === 'payable') await led('payable', [0, -a, a, 0, 0]); }
  return Number(com.id);
}

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  require('../src/services/mailer').send = async (m) => { sent.push(m); return { ok: true }; };
  const app = require('../src/app');
  users = require('../src/core/users');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  await users.createUser({ email: 'fin@nx.test', full_name: 'Finance', password: 'fin-pass-1234', roles: ['finance_manager'] });
  await users.createUser({ email: 'view@nx.test', full_name: 'Viewer', password: 'view-pass-1234', roles: ['finance_viewer'] });
  await pool.query(`UPDATE users SET status='active' WHERE email IN ('owner@nx.test','fin@nx.test','view@nx.test')`);
  await login('owner', 'owner@nx.test', 'owner-pass-123'); await login('fin', 'fin@nx.test', 'fin-pass-1234'); await login('view', 'view@nx.test', 'view-pass-1234');
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

let A1, c1, c2, c3, ac;
test('wallet: balances, states (rejected = reversed), blockers; payout details sealed + masked, IBAN validated', async () => {
  A1 = await affiliate('w1@nx.test', 'NX-A6001');
  c1 = await payableCommission(A1, '300.00');
  c2 = await payableCommission(A1, '200.00');
  await payableCommission(A1, '50.00', { status: 'reversed' });
  await payableCommission(A1, '80.00', { status: 'pending' });
  ac = client();
  assert.equal((await ac.post('/api/aff/login', { email: 'w1@nx.test', password: 'aff-pass-1234' })).status, 200);
  assert.equal((await ac.get('/api/aff/me')).json.payout_details_set, false);
  const w = (await ac.get('/api/aff/wallet')).json;
  assert.equal(w.earnings.payable, '500.00'); assert.equal(w.earnings.pending, '80.00');
  assert.equal(w.earnings.rejected, '50.00'); assert.equal(w.earnings.available, '500.00');
  assert.equal(w.earnings.total_earned, '580.00');
  assert.equal(w.min_withdrawal, '100.00'); assert.equal(w.withdrawals_enabled, true);
  assert.equal(w.can_withdraw, false); assert.deepEqual(w.withdraw_blockers, ['payout_details_missing']);
  assert.equal(w.commission_states.find(s => s.display_status === 'rejected').amount, '50.00');
  assert.equal(w.payable_commissions.length, 2);
  assert.ok(w.payable_commissions.every(c => c.selectable));
  // withdrawal before payout details
  assert.equal((await ac.post('/api/aff/withdrawals', {})).status, 422);
  // IBAN validation: bad checksum, bad Saudi length, missing fields
  assert.equal((await ac.put('/api/aff/wallet/payout-details', { beneficiary_name: 'وليد', bank_name: 'الراجحي', iban: 'SA0380000000608010167518' })).status, 422);
  assert.equal((await ac.put('/api/aff/wallet/payout-details', { beneficiary_name: 'وليد', bank_name: 'الراجحي', iban: 'SA123' })).status, 422);
  assert.equal((await ac.put('/api/aff/wallet/payout-details', { bank_name: 'الراجحي', iban: IBAN })).status, 422);
  const saved = await ac.put('/api/aff/wallet', { beneficiary_name: 'وليد الحربي', bank_name: 'مصرف الراجحي', iban: 'SA03 8000 0000 6080 1016 7519' });
  assert.equal(saved.status, 200, saved.text);
  assert.equal(saved.json.payout_details.iban_last4, '7519');
  assert.match(saved.json.payout_details.iban_masked, /^SA••/);
  assert.doesNotMatch(saved.text, /80000000608010167519/, 'full IBAN never returned to the portal');
  const row = (await pool.query('SELECT * FROM affiliate_payout_details WHERE profile_id=$1', [A1.profile])).rows[0];
  assert.ok(row.iban_sealed.startsWith('v1:')); assert.doesNotMatch(row.iban_sealed, /608010167519/);
  assert.equal(require('../src/core/secrets').open(row.iban_sealed), IBAN);
  assert.equal((await ac.get('/api/aff/me')).json.payout_details_set, true);
  assert.equal((await ac.get('/api/aff/wallet')).json.can_withdraw, true);
});

let wd1;
test('withdrawal lifecycle: request selected, duplicate blocked, cancel frees, request all, admin approve + pay', async () => {
  const r1 = await ac.post('/api/aff/withdrawals', { commission_ids: [c1] });
  assert.equal(r1.status, 200, r1.text);
  wd1 = r1.json;
  assert.equal(wd1.amount, '300.00'); assert.equal(wd1.status, 'pending');
  assert.match(wd1.ref, /^WD-/); assert.equal(wd1.payout_details.iban_last4, '7519');
  assert.equal(wd1.commissions.length, 1);
  // same commission again / manual payout around the open request
  assert.equal((await ac.post('/api/aff/withdrawals', { commission_ids: [c1] })).status, 409);
  assert.equal((await fin('POST', '/payouts', { commission_ids: [c1], reference: 'BYPASS' })).status, 409);
  let w = (await ac.get('/api/aff/wallet')).json;
  assert.equal(w.earnings.in_withdrawal, '300.00'); assert.equal(w.earnings.available, '200.00');
  // cancel frees it; cancelling again conflicts; other affiliate cannot cancel
  assert.equal((await ac.post(`/api/aff/withdrawals/${wd1.id}/cancel`)).json.status, 'cancelled');
  assert.equal((await ac.post(`/api/aff/withdrawals/${wd1.id}/cancel`)).status, 409);
  w = (await ac.get('/api/aff/wallet')).json;
  assert.equal(w.earnings.available, '500.00');
  // default: all available payable
  const r2 = await ac.post('/api/aff/withdrawals', {});
  assert.equal(r2.status, 200, r2.text);
  wd1 = r2.json;
  assert.equal(wd1.amount, '500.00'); assert.equal(wd1.commissions_count, 2);
  assert.equal((await ac.post('/api/aff/withdrawals', {})).status, 422, 'nothing left payable');
  // admin: list + detail (IBAN only for commissions.pay, audited)
  const list = await fin('GET', '/withdrawals?status=pending');
  assert.equal(list.json.items.length, 1); assert.equal(list.json.items[0].affiliate_name, 'w1');
  assert.doesNotMatch(JSON.stringify(list.json), /80000000608010167519/);
  const viewDetail = await as('view', 'GET', `/withdrawals/${wd1.id}`);
  assert.equal(viewDetail.status, 200); assert.equal(viewDetail.json.payout_details.iban, undefined);
  const detail = await fin('GET', `/withdrawals/${wd1.id}`);
  assert.equal(detail.json.payout_details.iban, IBAN);
  assert.ok((await pool.query(`SELECT 1 FROM audit_logs WHERE action='withdrawal.iban_view' AND entity_id=$1`, [String(wd1.id)])).rows[0]);
  // pay before approve / without reference
  assert.equal((await fin('POST', `/withdrawals/${wd1.id}/pay`, { reference: 'TRX-1' })).status, 409);
  assert.equal((await as('view', 'POST', `/withdrawals/${wd1.id}/approve`, {})).status, 403);
  assert.equal((await fin('POST', `/withdrawals/${wd1.id}/approve`, {})).json.status, 'approved');
  assert.equal((await ac.post(`/api/aff/withdrawals/${wd1.id}/cancel`)).status, 409, 'approved cannot be cancelled by the affiliate');
  assert.equal((await fin('POST', `/withdrawals/${wd1.id}/pay`, {})).status, 400, 'bank reference required');
  const paid = await fin('POST', `/withdrawals/${wd1.id}/pay`, { reference: 'BANK-WD-1', paid_at: '2026-01-15' });
  assert.equal(paid.status, 200, JSON.stringify(paid.json));
  assert.equal(paid.json.status, 'paid'); assert.ok(paid.json.payout_ref); assert.equal(paid.json.payout_reference, 'BANK-WD-1');
  // double-pay prevention everywhere
  assert.equal((await fin('POST', `/withdrawals/${wd1.id}/pay`, { reference: 'again' })).status, 409);
  assert.equal((await fin('POST', '/payouts', { commission_ids: [c1, c2], reference: 'again' })).status, 409);
  w = (await ac.get('/api/aff/wallet')).json;
  assert.equal(w.earnings.paid, '500.00'); assert.equal(w.earnings.payable, '0.00'); assert.equal(w.earnings.available, '0.00');
  assert.equal(w.withdrawal_requests.find(x => x.id === wd1.id).status, 'paid');
  // events + affiliate emails
  await require('../src/core/events').runOnce(pool);
  const types = (await pool.query(`SELECT type FROM domain_events WHERE type LIKE 'withdrawal.%'`)).rows.map(r => r.type).sort();
  assert.deepEqual(types, ['withdrawal.approved', 'withdrawal.cancelled', 'withdrawal.paid', 'withdrawal.requested', 'withdrawal.requested']);
  const notes = (await pool.query(`SELECT count(*)::int AS n FROM notifications WHERE type='withdrawal.requested'`)).rows[0].n;
  assert.ok(notes >= 1, 'finance notified in-app of the request');
  const mine = sent.filter(m => m.to === 'w1@nx.test').map(m => m.subject).join(' | ');
  assert.match(mine, /الموافقة على طلب السحب/); assert.match(mine, /تم صرف 500.00 SAR/);
});

test('hold blocks withdrawal and manual payout; release restores; reject returns the balance', async () => {
  c3 = await payableCommission(A1, '150.00');
  assert.equal((await fin('POST', `/commissions/${c3}/hold`, {})).status, 400, 'reason required');
  const held = await fin('POST', `/commissions/${c3}/hold`, { reason: 'مراجعة مصدر الإحالة' });
  assert.equal(held.status, 200, JSON.stringify(held.json));
  assert.equal(held.json.payout_hold.held, true); assert.equal(held.json.payout_hold.reason, 'مراجعة مصدر الإحالة');
  let w = (await ac.get('/api/aff/wallet')).json;
  assert.equal(w.earnings.held, '150.00'); assert.equal(w.earnings.available, '0.00');
  assert.equal(w.payable_commissions.find(c => c.id === c3).selectable, false);
  assert.equal((await ac.post('/api/aff/withdrawals', { commission_ids: [c3] })).status, 409);
  assert.equal((await fin('POST', '/payouts', { commission_ids: [c3], reference: 'X' })).status, 409);
  assert.equal((await fin('POST', `/commissions/${c3}/release`, {})).json.payout_hold.held, false);
  const r = await ac.post('/api/aff/withdrawals', {});
  assert.equal(r.json.amount, '150.00');
  // reverse/adjust are blocked while covered; reject frees everything
  assert.equal((await fin('POST', `/commissions/${c3}/reverse`, { reason: 'x' })).status, 409);
  assert.equal((await fin('POST', `/withdrawals/${r.json.id}/reject`, {})).status, 400, 'reject needs a reason');
  const rej = await fin('POST', `/withdrawals/${r.json.id}/reject`, { reason: 'بيانات بنكية ناقصة' });
  assert.equal(rej.json.status, 'rejected'); assert.equal(rej.json.review_reason, 'بيانات بنكية ناقصة');
  w = (await ac.get('/api/aff/wallet')).json;
  assert.equal(w.earnings.available, '150.00');
  await require('../src/core/events').runOnce(pool);
  assert.match(sent.filter(m => m.to === 'w1@nx.test').map(m => m.subject).join(' | '), /رفض طلب السحب/);
});

test('minimum, disabled switch, inactive affiliate, settings round-trip', async () => {
  const A2 = await affiliate('w2@nx.test', 'NX-A6002');
  await payableCommission(A2, '40.00');
  const bc = client();
  await bc.post('/api/aff/login', { email: 'w2@nx.test', password: 'aff-pass-1234' });
  await bc.put('/api/aff/wallet/payout-details', { beneficiary_name: 'مسوق', bank_name: 'بنك', iban: IBAN });
  const below = await bc.post('/api/aff/withdrawals', {});
  assert.equal(below.status, 422); assert.equal(below.json.code, 'below_minimum');
  assert.deepEqual((await bc.get('/api/aff/wallet')).json.withdraw_blockers, ['below_minimum']);
  const set = await owner('PUT', '/finance/settings', { min_withdrawal: '25', withdrawals_enabled: false });
  assert.equal(set.json.min_withdrawal, '25.00'); assert.equal(set.json.withdrawals_enabled, false);
  assert.equal((await bc.post('/api/aff/withdrawals', {})).status, 403);
  await owner('PUT', '/finance/settings', { withdrawals_enabled: true });
  assert.equal((await bc.post('/api/aff/withdrawals', {})).status, 200);
  await owner('PUT', '/finance/settings', { min_withdrawal: '100' });
  // suspended affiliate: wallet readable, withdrawal refused
  const A3 = await affiliate('w3@nx.test', 'NX-A6003', 'suspended');
  await payableCommission(A3, '500.00');
  const cc = client();
  await cc.post('/api/aff/login', { email: 'w3@nx.test', password: 'aff-pass-1234' });
  await cc.put('/api/aff/wallet/payout-details', { beneficiary_name: 'مسوق', bank_name: 'بنك', iban: IBAN });
  const w = (await cc.get('/api/aff/wallet')).json;
  assert.ok(w.withdraw_blockers.includes('account_not_active'));
  assert.equal((await cc.post('/api/aff/withdrawals', {})).status, 403);
});

test('statements: per-marketer earnings and platform revenue, period filter; overview counts', async () => {
  const st = await fin('GET', '/affiliate-statements');
  assert.equal(st.status, 200, JSON.stringify(st.json));
  const m1 = st.json.marketers.find(m => m.affiliate_id === A1.profile);
  assert.equal(m1.commissions.paid.amount, '500.00');
  assert.equal(m1.commissions.rejected.amount, '50.00');
  assert.equal(m1.commissions.payable.amount, '150.00');
  assert.equal(m1.earned, '730.00');
  assert.equal(m1.revenue_net, '7800.00');
  assert.equal(m1.payouts.amount, '500.00');
  assert.equal(m1.withdrawals.paid.amount, '500.00');
  const sar = st.json.platform.by_currency.find(x => x.currency === 'SAR');
  assert.ok(Number(sar.confirmed_payments.net_revenue) >= 7800);
  assert.equal(sar.commissions.paid.amount, '500.00');
  assert.equal(sar.payouts.amount, '500.00');
  const empty = await fin('GET', '/affiliate-statements?from=2030-01-01&to=2030-01-31');
  assert.equal(empty.json.marketers.length, 0);
  assert.equal((await fin('GET', '/affiliate-statements?from=bad')).status, 400);
  const ov = await fin('GET', '/finance/overview');
  assert.equal(ov.json.withdrawals.pending, 1);
  assert.equal(ov.json.withdrawals.open_amount, '40.00');
  assert.equal(ov.json.commissions.held, 0);
});
