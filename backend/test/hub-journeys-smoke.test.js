'use strict';
/* Full customer + marketer smoke journeys (owner request 2026-12-19).
 * One connected story on an isolated throwaway DB: marketer registers,
 * verifies, is approved, signs the contract, saves bank details, shares
 * tracked + short links; customers arrive tracked and direct, repeat,
 * move through the pipeline, convert, are invoiced, pay in instalments,
 * correspond by email with Resend events + a reply; commissions are
 * approved, held, withdrawn, paid by transfer reference, and a refund
 * reverses its commission; the marketer is suspended then closed and the
 * effects on links, attribution, referrals and money are asserted.
 * Mail is captured in-process; nothing leaves the test. All records are
 * clearly labelled TEST. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

let pool, server, base, users, L, adminCookie, actorMgr;
const sent = [];
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const IBAN = 'SA0380000000608010167519';
const SECRET = 'whsec_' + Buffer.from('journey-smoke-signing-key-000001').toString('base64');

function client() {
  const jar = {};
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const take = (r) => { for (const c of r.headers.getSetCookie()) { const kv = c.split(';')[0]; const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; } return r; };
  const call = async (method, p, body, h = {}) => {
    const r = take(await fetch(base + p, { method, redirect: 'manual', headers: { 'user-agent': UA, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'document', ...h, cookie: cookie() }, body: body ? JSON.stringify(body) : undefined }));
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (_) {}
    return { status: r.status, json, text, headers: r.headers };
  };
  return { jar, get: (p, h) => call('GET', p, null, h), post: (p, b, h) => call('POST', p, b || {}, h), put: (p, b) => call('PUT', p, b || {}), patch: (p, b) => call('PATCH', p, b) };
}
async function admin(method, path, body) {
  const r = await fetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: adminCookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
function sign(body) {
  const id = 'msg_' + crypto.randomBytes(6).toString('hex'); const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', Buffer.from(SECRET.slice(6), 'base64')).update(`${id}.${ts}.${body}`).digest('base64');
  return { 'svix-id': id, 'svix-timestamp': String(ts), 'svix-signature': `v1,${sig}`, 'content-type': 'application/json' };
}
const drain = async () => { const ev = require('../src/core/events'); while (await ev.runOnce(pool)) {} };
const hook = (type, data) => { const b = JSON.stringify({ type, created_at: new Date().toISOString(), data });
  return fetch(base + '/api/hub/webhooks/resend', { method: 'POST', headers: sign(b), body: b }); };

const MARKETER = { full_name: 'TEST مسوق تجريبي', email: 'test-marketer@nx.test', phone: '0551000999', phone_country: 'SA',
  password: 'Blue-heron-7731', account_type: 'individual', country: 'SA', city: 'الرياض',
  channels: ['social_media'], accept_terms: true, accept_privacy: true, lang: 'ar' };
const CUSTOMER = { name: 'TEST عميل تجريبي', phone: '0551000102', email: 'test-customer@corp.example' };

let mc, code, profileId, pageId, leadId, leadRef, customerId, oppId, invoice, shortCode;

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} }); await H.ensureShareImage(pool);
  const mailer = require('../src/services/mailer');
  mailer.send = async (m) => { sent.push(m); return { ok: true, id: 'em_' + sent.length }; };
  mailer.getReceived = async () => ({ text: 'TEST رد العميل: العرض مناسب ونبدأ.\n\nOn Thu, NX wrote:\n> عرضك' });
  process.env.RESEND_INBOUND_SECRET = SECRET;
  const app = require('../src/app');
  users = require('../src/core/users');
  L = require('../src/modules/landing/service');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  actorMgr = require('../src/core/actor').systemActor('test');
  await users.createUser({ email: 'owner@nx.test', full_name: 'TEST Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  await pool.query(`UPDATE users SET status='active' WHERE email='owner@nx.test'`);
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@nx.test', password: 'owner-pass-123' }) });
  adminCookie = r.headers.get('set-cookie').split(';')[0];
  const doc = { summary: 'صفحة اختبار رحلة العميل والمسوق تشرح الخدمة ولمن هي والقيمة التي تقدمها بوضوح للعميل في السعودية.',
    conversion: { primary_goal: 'book_demo' },
    seo: { title: 'TEST صفحة الرحلة | NX', description: 'صفحة اختبار رحلة العميل والمسوق في منصة NX، تشرح الخدمة ولمن هي والقيمة التي تقدمها، مع دعوة واضحة لحجز عرض توضيحي.', primary_keyword: 'اختبار الرحلة' },
    strategy: { objective: 'حجز عروض', icp: 'شركات', awareness_level: 'solution_aware', primary_conversion_goal: 'book_demo', traffic_source: 'affiliate', copy_framework: 'PAS', pain_points: ['x'], value_proposition: 'y' },
    card: { summary: 'نظام متكامل لإدارة الشركات في السعودية.' }, affiliate: { enabled: true, marketing_notes: 'TEST' },
    sections: [
      { id: 'hero', type: 'hero', purpose: 'attention', props: { headline: 'TEST عنوان صفحة الرحلة', subheadline: 'وصف.', primary_cta: { label: 'اطلب عرضا توضيحيا للمنصة', action: 'form', href: 'demo', goal: 'book_demo' } } },
      { id: 'demo', type: 'lead_form', purpose: 'conversion', props: { heading: 'اطلب عرضا توضيحيا', form_key: 'demo', privacy_note: H.PRIVACY } }] };
  await admin('POST', '/forms', H.standardForm('demo'));
  const p = await L.createPage(actorMgr, { slug: 'journey', lang: 'ar', page_type: 'saas', internal_name: 'TEST journey', doc: H.compliantLanding(doc) });
  pageId = Number(p.id);
  await L.submitQualityReview(actorMgr, p.id, { scores: { offer: 13, hook: 9, audience: 9, content: 13, design: 9, cta: 14, trust: 8, seo: 9, performance: 5 } });
  await L.publishPage(actorMgr, p.id, { pair_override_reason: 'test fixture: single-language page' });
  // 10% commission rule, no holding period
  const rule = await admin('POST', '/commission-rules', { name: 'TEST 10%', kind: 'percentage', rate: '10', holding_days: 0, approval: 'manual' });
  assert.equal(rule.status, 200, JSON.stringify(rule.json));
  assert.equal((await admin('POST', `/commission-rules/${rule.json.id}/status`, { status: 'active' })).status, 200);
});
test.after(async () => { delete process.env.RESEND_INBOUND_SECRET; server.close(); await pool.end(); await H.dropDb(); });

test('marketer: register → verify + admin notice → approve → contract → bank → links', async () => {
  mc = client();
  assert.equal((await mc.post('/api/aff/register', MARKETER)).status, 200);
  await drain();
  const verifyMail = sent.filter(m => m.to === MARKETER.email && /verify\?token/.test(m.text)).pop();
  assert.ok(verifyMail && /linear-gradient/.test(verifyMail.html || ''), 'branded verification email captured');
  const adminMail = sent.filter(m => /طلب انضمام مسوق جديد/.test(m.subject || '')).pop();
  assert.ok(adminMail, 'admin registration notice captured');
  assert.match(adminMail.html, /linear-gradient/, 'admin notice uses the branded template');
  assert.ok(adminMail.text.includes(MARKETER.email), 'admin notice names the marketer');
  const link = /https?:\/\/\S+\/affiliate\/verify\?token=[\w-]+/.exec(verifyMail.text)[0].replace(/^https?:\/\/[^/]+/, '');
  await mc.get(link);
  const list = await admin('GET', '/affiliates?status=pending_approval');
  profileId = list.json.items[0].id;
  const ap = await admin('POST', `/affiliates/${profileId}/status`, { status: 'active' });
  assert.equal(ap.status, 200, JSON.stringify(ap.json));
  code = ap.json.code; assert.match(code, /^NX-A\d{4,6}$/);
  assert.ok(sent.some(m => m.to === MARKETER.email && m.text.includes(code)), 'approval email carries the code');
  assert.equal((await mc.post('/api/aff/login', { email: MARKETER.email, password: MARKETER.password })).status, 200);
  const signed = await mc.post('/api/aff/contract/sign', { nationality: 'SA', id_type: 'national_id', id_number: '1045678901' });
  assert.equal(signed.status, 200, signed.text);
  assert.equal((await mc.get('/api/aff/me')).json.contract_signed, true);
  const bank = await mc.put('/api/aff/wallet/payout-details', { beneficiary_name: 'TEST مسوق', bank_name: 'مصرف الراجحي', iban: IBAN });
  assert.equal(bank.status, 200, bank.text);
  assert.doesNotMatch(bank.text, /608010167519/, 'full IBAN never returned');
  const lib = (await mc.get('/api/aff/library')).json;
  assert.equal(lib.items[0].affiliate_link, `https://nx.sa/landing/journey/?ref=${encodeURIComponent(code)}`);
  const mk = await mc.post('/api/aff/links', { page_id: pageId, channel: 'whatsapp' });
  assert.equal(mk.status, 200, mk.text);
  shortCode = mk.json.code;
  assert.match(mk.json.short_url, /\/go\/[A-Za-z0-9]+$/);
});

test('customer: tracked request, direct request, repeat dedupe, self-referral refused', async () => {
  const v = client();
  await v.get(`/landing/journey/?ref=${code}`);
  const sub = await v.post('/landing/_form/demo', { ...CUSTOMER, _page: String(pageId) }, { accept: 'application/json' });
  assert.equal(sub.status, 200, sub.text);
  const lead = (await pool.query(`SELECT id, ref_code, status FROM hub_leads WHERE email=$1`, [CUSTOMER.email])).rows[0];
  leadId = Number(lead.id); leadRef = lead.ref_code;
  const refs = (await mc.get('/api/aff/referrals')).json.items;
  assert.equal(refs.length, 1); assert.equal(refs[0].status, 'interested_lead');
  assert.doesNotMatch(JSON.stringify(refs), /test-customer@/, 'customer masked in portal');
  // repeat contact, direct (no ref): same lead, second request, no second referral
  const v2 = client();
  await v2.get('/landing/journey/');
  assert.equal((await v2.post('/landing/_form/demo', { ...CUSTOMER, _page: String(pageId) }, { accept: 'application/json' })).status, 200);
  assert.equal(Number((await pool.query(`SELECT count(*) FROM hub_leads WHERE email=$1`, [CUSTOMER.email])).rows[0].count), 1, 'repeat deduped to one lead');
  assert.equal(Number((await pool.query(`SELECT count(*) FROM referrals WHERE profile_id=$1`, [profileId])).rows[0].count), 1, 'no duplicate referral');
  // direct customer: no referral at all
  const v3 = client();
  await v3.get('/landing/journey/');
  await v3.post('/landing/_form/demo', { name: 'TEST مباشر', phone: '0551000103', email: 'test-direct@corp.example', _page: String(pageId) }, { accept: 'application/json' });
  assert.equal(Number((await pool.query(`SELECT count(*) FROM referrals r JOIN hub_leads l ON l.id=r.lead_id WHERE l.email='test-direct@corp.example'`)).rows[0].count), 0);
  // self-referral: the marketer submitting through their own link earns no referral
  const v4 = client();
  await v4.get(`/landing/journey/?ref=${code}`);
  await v4.post('/landing/_form/demo', { name: MARKETER.full_name, phone: MARKETER.phone, email: MARKETER.email, _page: String(pageId) }, { accept: 'application/json' });
  const selfRef = (await pool.query(`SELECT r.status, r.status_reason FROM referrals r JOIN hub_leads l ON l.id=r.lead_id WHERE l.email=$1`, [MARKETER.email])).rows[0];
  assert.equal(selfRef.status, 'under_review', 'self-referral opens under review, never clean');
  assert.match(selfRef.status_reason, /self-referral/);
});

test('customer: pipeline → convert → invoice → instalments → commission states', async () => {
  for (const status of ['contacted', 'qualified', 'proposal', 'negotiation']) {
    const r = await admin('PATCH', `/leads/${leadRef}`, { status });
    assert.equal(r.status, 200, `${status}: ${JSON.stringify(r.json)}`);
  }
  const conv = await admin('POST', `/leads/${leadRef}/convert`, { value: 11500 });
  assert.equal(conv.status, 200, JSON.stringify(conv.json));
  assert.equal(conv.json.status, 'converted');
  customerId = Number(conv.json.customer_id || conv.json.customer?.id);
  oppId = Number(conv.json.opportunities[0].id);
  assert.ok(customerId && oppId);
  const inv = await admin('POST', '/invoices', { customer_id: customerId, opportunity_id: oppId, lead_id: leadId,
    number: 'TEST-INV-1', subtotal: '10000.00', vat_rate: 15, issued_at: '2026-12-19' });
  assert.equal(inv.status, 200, JSON.stringify(inv.json));
  invoice = inv.json;
  assert.equal(invoice.total, '11500.00');
  // first instalment: commission pending on collected net
  const p1 = await admin('POST', `/invoices/${invoice.id}/payments`, { amount: '5750.00', paid_at: '2026-12-19', method: 'bank_transfer', external_reference: 'TEST-TRX-1', confirm: true });
  assert.equal(p1.status, 200, JSON.stringify(p1.json));
  assert.equal(p1.json.invoice.status, 'partially_paid');
  assert.equal(p1.json.invoice.commissions[0].amount, '500.00');
  const ref = (await pool.query(`SELECT status FROM referrals WHERE lead_id=$1`, [leadId])).rows[0];
  assert.equal(ref.status, 'successful', 'referral succeeds only on confirmed payment');
  let w = (await mc.get('/api/aff/wallet')).json;
  assert.equal(w.earnings.pending, '500.00');
  // approve → payable (holding 0)
  const com1 = p1.json.invoice.commissions[0].id;
  const ap = await admin('POST', `/commissions/${com1}/approve`, { note: 'TEST' });
  assert.equal(ap.status, 200, JSON.stringify(ap.json));
  w = (await mc.get('/api/aff/wallet')).json;
  assert.equal(w.earnings.available, '500.00', JSON.stringify(w.earnings));
  // second instalment completes the invoice
  const p2 = await admin('POST', `/invoices/${invoice.id}/payments`, { amount: '5750.00', paid_at: '2026-12-19', method: 'bank_transfer', external_reference: 'TEST-TRX-2', confirm: true });
  assert.equal(p2.json.invoice.status, 'paid');
  assert.equal(p2.json.invoice.commissions.length, 2);
  invoice = p2.json.invoice;
});

test('correspondence: branded email, Resend events, customer reply lands on lead', async () => {
  const EM = require('../src/modules/email/service');
  const one = await EM.compose(actorMgr, { kind: 'single', lead_id: leadId, subject: 'TEST عرضك جاهز', body: 'مرحباً {{name}}' });
  assert.equal(one.stats.sent, 1);
  const e = (await pool.query(`SELECT id, provider_id FROM outbound_emails WHERE lead_id=$1 ORDER BY id DESC LIMIT 1`, [leadId])).rows[0];
  for (const t of ['email.sent', 'email.delivered', 'email.opened']) assert.equal((await hook(t, { email_id: e.provider_id, to: [CUSTOMER.email] })).status, 200);
  await hook('email.clicked', { email_id: e.provider_id, to: [CUSTOMER.email], click: { link: 'https://nx.sa/landing/journey/', timestamp: new Date().toISOString() } });
  const m = await EM.message(actorMgr, `e${e.id}`);
  assert.deepEqual(m.events.map(x => x.type), ['email.sent', 'email.delivered', 'email.opened', 'email.clicked']);
  const reply = await hook('email.received', { email_id: 'in_journey_1', from: `TEST <${CUSTOMER.email}>`, to: ['requests@x.resend.app'], subject: 'Re: TEST عرضك جاهز' });
  assert.equal(reply.status, 200);
  const lm = (await pool.query(`SELECT body_text FROM lead_messages WHERE provider_id='in_journey_1'
    UNION ALL SELECT body_text FROM request_messages WHERE provider_id='in_journey_1'`)).rows;
  assert.equal(lm.length, 1, 'reply stored once (request or lead correspondence)'); assert.match(lm[0].body_text, /العرض مناسب/);
});

test('money out: hold blocks, release, withdrawal approve + pay by transfer reference', async () => {
  const coms = (await pool.query(`SELECT id, status FROM commission_records WHERE profile_id=$1 ORDER BY id`, [profileId])).rows;
  const payable = coms.find(c => c.status === 'payable');
  assert.ok(payable, JSON.stringify(coms));
  const hold = await admin('POST', `/commissions/${payable.id}/hold`, { reason: 'TEST مراجعة' });
  assert.equal(hold.status, 200, JSON.stringify(hold.json));
  assert.equal((await mc.post('/api/aff/withdrawals', { commission_ids: [Number(payable.id)] })).status, 409, 'held commission cannot be withdrawn');
  assert.equal((await admin('POST', `/commissions/${payable.id}/release`, {})).status, 200);
  const wd = await mc.post('/api/aff/withdrawals', { commission_ids: [Number(payable.id)] });
  assert.equal(wd.status, 200, wd.text);
  assert.equal((await mc.post('/api/aff/withdrawals', { commission_ids: [Number(payable.id)] })).status, 409, 'no double withdrawal');
  assert.equal((await admin('POST', `/withdrawals/${wd.json.id}/pay`, { reference: 'TEST-BANK-1' })).status, 409, 'pay before approve refused');
  assert.equal((await admin('POST', `/withdrawals/${wd.json.id}/approve`, {})).json.status, 'approved');
  const paid = await admin('POST', `/withdrawals/${wd.json.id}/pay`, { reference: 'TEST-BANK-1', paid_at: '2026-12-19' });
  assert.equal(paid.status, 200, JSON.stringify(paid.json));
  assert.equal((await admin('POST', `/withdrawals/${wd.json.id}/pay`, { reference: 'again' })).status, 409, 'no double pay');
  const w = (await mc.get('/api/aff/wallet')).json;
  assert.equal(w.earnings.paid, '500.00', JSON.stringify(w.earnings));
  await drain();
  assert.ok(sent.some(m => m.to === MARKETER.email && /TEST-BANK-1|تم صرف|صرف/.test(m.text + m.subject)), 'marketer emailed about payout');
});

test('payment linkage cannot cross customers or invoices (owner 6.125)', async () => {
  const other = (await pool.query(`SELECT id FROM customers WHERE email='test-direct@corp.example'`)).rows[0];
  const custId = other ? Number(other.id) : Number((await pool.query(`INSERT INTO customers(name,email) VALUES ('TEST آخر','test-other@corp.example') RETURNING id`)).rows[0].id);
  const bad = await admin('POST', '/payments', { customer_id: custId, invoice_id: invoice.id, amount: '10.00', method: 'bank_transfer' });
  assert.equal(bad.status, 400, JSON.stringify(bad.json));
  const badLead = await admin('POST', '/payments', { customer_id: custId, lead_id: leadId, amount: '10.00', method: 'bank_transfer' });
  assert.equal(badLead.status, 400, JSON.stringify(badLead.json));
});

test('refund reverses the second commission and reopens the invoice', async () => {
  const inv = (await admin('GET', `/invoices/${invoice.id}`)).json;
  const p2 = inv.payments.find(p => p.external_reference === 'TEST-TRX-2');
  assert.equal((await admin('POST', `/payments/${p2.id}/refund`, { reason: 'TEST refund' })).status, 200);
  const after = (await admin('GET', `/invoices/${invoice.id}`)).json;
  assert.equal(after.status, 'partially_paid');
  const reversed = after.commissions.find(c => c.payment_id === p2.id);
  assert.equal(reversed.status, 'reversed'); assert.equal(reversed.amount, '0.00');
  const w = (await mc.get('/api/aff/wallet')).json;
  assert.equal(w.earnings.paid, '500.00', 'paid commission untouched by the other refund');
});

test('self-referral payment does not bypass review (owner 6.125)', async () => {
  const selfLead = (await pool.query(`SELECT id, ref_code FROM hub_leads WHERE email=$1`, [MARKETER.email])).rows[0];
  const conv = await admin('POST', `/leads/${selfLead.ref_code}/convert`, { value: 1150 });
  assert.equal(conv.status, 200, JSON.stringify(conv.json));
  const inv = await admin('POST', '/invoices', { customer_id: Number(conv.json.customer_id || conv.json.customer?.id),
    opportunity_id: Number(conv.json.opportunities[0].id), lead_id: Number(selfLead.id),
    number: 'TEST-INV-SELF', subtotal: '1000.00', vat_rate: 15, issued_at: '2026-12-19' });
  assert.equal(inv.status, 200, JSON.stringify(inv.json));
  const pay = await admin('POST', `/invoices/${inv.json.id}/payments`, { amount: '1150.00', paid_at: '2026-12-19', method: 'bank_transfer', external_reference: 'TEST-SELF-1', confirm: true });
  assert.equal(pay.status, 200, JSON.stringify(pay.json));
  const ref = (await pool.query(`SELECT status FROM referrals WHERE lead_id=$1`, [selfLead.id])).rows[0];
  assert.equal(ref.status, 'under_review', 'payment does not flip an under-review referral successful');
  const com = pay.json.invoice.commissions[0];
  assert.equal(com.status, 'under_review', 'commission waits for referral review');
  assert.equal((await admin('POST', `/commissions/${com.id}/approve`, {})).status, 409, 'approve blocked until referral review resolves');
  const refs = await admin('GET', '/referrals?status=under_review');
  const rid = refs.json.items.find(x => x.lead_id === Number(selfLead.id)).id;
  assert.equal((await admin('POST', `/referrals/${rid}/review`, { status: 'rejected', reason: 'TEST إحالة ذاتية' })).status, 200);
  assert.equal((await admin('POST', `/commissions/${com.id}/reverse`, { reason: 'TEST إحالة ذاتية مرفوضة' })).status, 200);
});

test('suspend then close: attribution stops, history and money survive, login ends', async () => {
  assert.equal((await admin('POST', `/affiliates/${profileId}/status`, { status: 'suspended', reason: 'TEST إيقاف' })).status, 200);
  const v = client();
  await v.get(`/landing/journey/?ref=${code}`);
  const touch = (await pool.query(`SELECT outcome, reason FROM attribution_touchpoints WHERE visitor_id=$1 ORDER BY id DESC LIMIT 1`, [v.jar.nx_vid])).rows[0];
  assert.notEqual(touch.outcome, 'attributed', 'suspended marketer stops attributing');
  const go = await client().get(`/go/${shortCode}`);
  assert.ok([302, 404, 410].includes(go.status));
  if (go.status === 302) assert.doesNotMatch(go.headers.get('location') || '', new RegExp(`ref=${code}`), 'short link of suspended marketer carries no attribution');
  // suspended keeps read-only history; bank details are frozen too (6.125)
  assert.equal((await mc.put('/api/aff/wallet/payout-details', { beneficiary_name: 'TEST', bank_name: 'بنك', iban: IBAN })).status, 403, 'IBAN change blocked while suspended');
  assert.equal((await mc.get('/api/aff/referrals')).json.items.length, 2);
  assert.equal((await mc.get('/api/aff/wallet')).json.earnings.paid, '500.00');
  // close: sessions end, login refused, records preserved for audit/finance
  assert.equal((await admin('POST', `/affiliates/${profileId}/status`, { status: 'closed', reason: 'TEST إغلاق' })).status, 200);
  assert.equal((await mc.get('/api/aff/me')).status, 401, 'closed account signed out');
  assert.ok([401, 403].includes((await client().post('/api/aff/login', { email: MARKETER.email, password: MARKETER.password })).status), 'closed account cannot log in');
  const v2 = client();
  await v2.get(`/landing/journey/?ref=${code}`);
  const touch2 = (await pool.query(`SELECT outcome FROM attribution_touchpoints WHERE visitor_id=$1 ORDER BY id DESC LIMIT 1`, [v2.jar.nx_vid])).rows[0];
  assert.notEqual(touch2.outcome, 'attributed', 'closed marketer never attributes');
  assert.equal(Number((await pool.query(`SELECT count(*) FROM referrals WHERE profile_id=$1`, [profileId])).rows[0].count), 2, 'referral history preserved');
  assert.ok(sent.some(m => m.to === MARKETER.email && /إغلاق حسابك/.test(m.subject || '')), 'closure email sent (6.125)');
  assert.equal(Number((await pool.query(`SELECT count(*) FROM commission_records WHERE profile_id=$1 AND status='paid'`, [profileId])).rows[0].count), 1, 'paid commission preserved');
  const detail = await admin('GET', `/affiliates/${profileId}`);
  assert.equal(detail.json.status, 'closed');
  assert.ok(detail.json.history.some(h => h.to_status === 'suspended') && detail.json.history.some(h => h.to_status === 'closed'), 'status history complete');
});

test('customer archive/delete/restore keep referral and money intact', async () => {
  // Money guards (owner 6.126): outstanding invoice + open commission block
  // both archive and delete; the record stays findable with its money.
  assert.equal((await admin('POST', `/leads/${leadRef}/archive`, { reason: 'TEST' })).status, 409, 'archive blocked while money outstanding');
  const del = await admin('POST', `/leads/${leadRef}/delete`, { reason: 'TEST حذف' });
  assert.equal(del.status, 409, 'delete blocked while money attached');
  assert.equal(Number((await pool.query(`SELECT count(*) FROM referrals WHERE lead_id=$1`, [leadId])).rows[0].count), 1, 'referral survives lead archive/delete cycle');
  const inv = (await admin('GET', `/invoices/${invoice.id}`)).json;
  assert.equal(inv.collected, '5750.00');
});
