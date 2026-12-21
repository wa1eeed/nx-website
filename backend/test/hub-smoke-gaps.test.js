'use strict';
/* Owner 6.126: targeted tests for the 6.125 smoke-journey gaps.
 * Isolated throwaway DB, captured mail, labelled TEST records, no live sends. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

let pool, server, base, adminCookie, actor, pageId, codeA, codeB, profA, profB;
const sent = [];
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const IBAN = 'SA0380000000608010167519';
const SECRET = 'whsec_' + Buffer.from('smoke-gaps-signing-key-00000001').toString('base64');
let receivedBody = { text: 'TEST reply body' };

function client() {
  const jar = {};
  const call = async (method, p, body, h = {}) => {
    const r = await fetch(base + p, { method, redirect: 'manual',
      headers: { 'user-agent': UA, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin',
        cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...h },
      body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie()) { const kv = c.split(';')[0]; const i = kv.indexOf('=');
      if (kv.slice(i + 1)) jar[kv.slice(0, i)] = kv.slice(i + 1); }
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (_) {}
    return { status: r.status, json, text, headers: r.headers };
  };
  return { jar, get: (p, h) => call('GET', p, null, h), post: (p, b, h) => call('POST', p, b || {}, h),
    put: (p, b) => call('PUT', p, b || {}) };
}
async function admin(method, path, body) {
  const r = await fetch(base + '/api/hub' + path, { method,
    headers: { 'content-type': 'application/json', cookie: adminCookie },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
function sign(body) {
  const id = 'msg_' + crypto.randomBytes(6).toString('hex'); const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', Buffer.from(SECRET.slice(6), 'base64')).update(`${id}.${ts}.${body}`).digest('base64');
  return { 'svix-id': id, 'svix-timestamp': String(ts), 'svix-signature': `v1,${sig}`, 'content-type': 'application/json' };
}
const hook = (type, data) => { const b = JSON.stringify({ type, created_at: new Date().toISOString(), data });
  return fetch(base + '/api/hub/webhooks/resend', { method: 'POST', headers: sign(b), body: b }); };
const drain = async () => { const ev = require('../src/core/events'); while (await ev.runOnce(pool)) {} };
const q1 = async (sql, args) => (await pool.query(sql, args)).rows[0];

async function makeMarketer(email, phone) {
  const c = client();
  const body = { full_name: 'TEST مسوق', email, phone, phone_country: 'SA', password: 'Blue-heron-7731',
    account_type: 'individual', country: 'SA', city: 'الرياض', channels: ['social_media'],
    accept_terms: true, accept_privacy: true, lang: 'ar' };
  assert.equal((await c.post('/api/aff/register', body)).status, 200);
  await drain();
  const mail = sent.filter(m => m.to === email && /verify\?token/.test(m.text)).pop();
  const link = /https?:\/\/\S+\/affiliate\/verify\?token=[\w-]+/.exec(mail.text)[0].replace(/^https?:\/\/[^/]+/, '');
  await c.get(link);
  const list = await admin('GET', '/affiliates?status=pending_approval');
  const prof = list.json.items.find(x => x.email === email) || list.json.items[0];
  const ap = await admin('POST', `/affiliates/${prof.id}/status`, { status: 'active' });
  assert.equal(ap.status, 200, JSON.stringify(ap.json));
  assert.equal((await c.post('/api/aff/login', { email, password: body.password })).status, 200);
  assert.equal((await c.put('/api/aff/wallet/payout-details',
    { beneficiary_name: 'TEST مسوق', bank_name: 'مصرف الراجحي', iban: IBAN })).status, 200);
  return { client: c, id: Number(prof.id), code: ap.json.code };
}

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} }); await H.ensureShareImage(pool);
  const mailer = require('../src/services/mailer');
  mailer.send = async (m) => { sent.push(m); return { ok: true, id: 'em_gap_' + sent.length }; };
  mailer.getReceived = async () => receivedBody;
  process.env.RESEND_INBOUND_SECRET = SECRET;
  const app = require('../src/app');
  const users = require('../src/core/users');
  const L = require('../src/modules/landing/service');
  server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`;
  actor = require('../src/core/actor').systemActor('test');
  await users.createUser({ email: 'owner@nx.test', full_name: 'TEST Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  await pool.query(`UPDATE users SET status='active' WHERE email='owner@nx.test'`);
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'owner@nx.test', password: 'owner-pass-123' }) });
  adminCookie = r.headers.get('set-cookie').split(';')[0];
  const doc = { summary: 'صفحة اختبار فجوات رحلة العميل والمسوق تشرح الخدمة ولمن هي والقيمة التي تقدمها بوضوح للعميل في السعودية.',
    conversion: { primary_goal: 'book_demo' },
    seo: { title: 'TEST صفحة الفجوات | NX', description: 'صفحة اختبار فجوات رحلة العميل والمسوق في منصة NX، تشرح الخدمة ولمن هي والقيمة التي تقدمها، مع دعوة واضحة لحجز عرض.', primary_keyword: 'اختبار الفجوات' },
    strategy: { objective: 'حجز عروض', icp: 'شركات', awareness_level: 'solution_aware', primary_conversion_goal: 'book_demo', traffic_source: 'affiliate', copy_framework: 'PAS', pain_points: ['x'], value_proposition: 'y' },
    card: { summary: 'نظام متكامل لإدارة الشركات في السعودية.' }, affiliate: { enabled: true, marketing_notes: 'TEST' },
    sections: [
      { id: 'hero', type: 'hero', purpose: 'attention', props: { headline: 'TEST عنوان', subheadline: 'وصف.', primary_cta: { label: 'اطلب عرضا توضيحيا للمنصة', action: 'form', href: 'demo', goal: 'book_demo' } } },
      { id: 'demo', type: 'lead_form', purpose: 'conversion', props: { heading: 'اطلب عرضا', form_key: 'demo', privacy_note: H.PRIVACY } }] };
  await admin('POST', '/forms', H.standardForm('demo'));
  const p = await L.createPage(actor, { slug: 'gaps', lang: 'ar', page_type: 'saas', internal_name: 'TEST gaps', doc: H.compliantLanding(doc) });
  pageId = Number(p.id);
  await L.submitQualityReview(actor, p.id, { scores: { offer: 13, hook: 9, audience: 9, content: 13, design: 9, cta: 14, trust: 8, seo: 9, performance: 5 } });
  await L.publishPage(actor, p.id, { pair_override_reason: 'test fixture: single-language page' });
  const rule = await admin('POST', '/commission-rules', { name: 'TEST 10%', kind: 'percentage', rate: '10', holding_days: 0, approval: 'manual' });
  await admin('POST', `/commission-rules/${rule.json.id}/status`, { status: 'active' });
  const a = await makeMarketer('test-gap-a@nx.test', '0551000201');
  const b = await makeMarketer('test-gap-b@nx.test', '0551000202');
  profA = a.id; codeA = a.code; profB = b.id; codeB = b.code;
});
test.after(async () => { delete process.env.RESEND_INBOUND_SECRET; server.close(); await pool.end(); await H.dropDb(); });

test('form ?ref= without a landing touch attributes under review; unbound _page is dropped', async () => {
  const v = client();
  const sub = await v.post('/landing/_form/demo',
    { name: 'TEST رابط مباشر', phone: '0551000211', email: 'test-gap-ref@corp.example', _page: '999999' },
    { accept: 'application/json', referer: `https://nx.sa/landing/gaps/?ref=${codeA}` });
  assert.equal(sub.status, 200, sub.text);
  const lead = await q1(`SELECT id, page_id FROM hub_leads WHERE email='test-gap-ref@corp.example'`);
  assert.equal(lead.page_id, null, 'unbound _page carries no page attribution');
  const ref = await q1(`SELECT status, status_reason FROM referrals WHERE lead_id=$1`, [lead.id]);
  assert.equal(ref.status, 'under_review');
  assert.match(ref.status_reason, /form address/);
});

test('submit idempotency key replays the first request only', async () => {
  const v = client();
  const body = { name: 'TEST مكرر', phone: '0551000212', email: 'test-gap-idem@corp.example', _page: String(pageId), _idem: 'test-idem-key-0001' };
  const h = { accept: 'application/json', referer: 'https://nx.sa/landing/gaps/' };
  const one = await v.post('/landing/_form/demo', body, h);
  const two = await v.post('/landing/_form/demo', body, h);
  assert.equal(one.json.ref, two.json.ref);
  assert.equal(Number((await q1(`SELECT count(*) FROM form_submissions WHERE idempotency_key='test-idem-key-0001'`)).count), 1);
  assert.equal(Number((await q1(`SELECT count(*) FROM hub_leads WHERE email='test-gap-idem@corp.example'`)).count), 1);
});

test('spam false positive can be released into a lead + request', async () => {
  const v = client();
  await v.post('/landing/_form/demo',
    { name: 'TEST بريد مزعج خطأ', phone: '0551000213', email: 'test-gap-spam@corp.example', _page: String(pageId), _hp: 'bot-filled' },
    { accept: 'application/json', referer: 'https://nx.sa/landing/gaps/' });
  const s = await q1(`SELECT id, ref_code, status, lead_id FROM form_submissions WHERE data->>'email'='test-gap-spam@corp.example'`);
  assert.equal(s.status, 'spam'); assert.equal(s.lead_id, null);
  const list = await admin('GET', '/requests?status=spam');
  assert.ok(list.json.items.some(x => x.ref_code === s.ref_code), 'spam is listable for review');
  const rel = await admin('POST', `/requests/${s.ref_code}/release-spam`, {});
  assert.equal(rel.status, 200, JSON.stringify(rel.json));
  const after = await q1(`SELECT status, is_spam, lead_id FROM form_submissions WHERE id=$1`, [s.id]);
  assert.equal(after.status, 'new'); assert.equal(after.is_spam, false); assert.ok(after.lead_id);
});

test('identity split: email of one lead + phone of another stays separate; concurrency dedupes', async () => {
  const LD = require('../src/modules/leads/service');
  const mk = (email, phone) => LD.submitForm({ key: 'demo', body: { name: 'TEST هوية', email, phone, _page: String(pageId) },
    visitorId: null, optedOut: false, ip: '10.0.0.9', ua: UA, pageId, path: '/landing/gaps/', query: {}, ownHost: 'nx.sa' });
  await mk('test-gap-id1@corp.example', '0551000221');
  await mk('test-gap-id2@corp.example', '0551000222');
  await mk('test-gap-id1@corp.example', '0551000222');   // email of 1, phone of 2
  const split = await q1(`SELECT count(*)::int AS n FROM hub_leads WHERE email='test-gap-id1@corp.example'`);
  assert.equal(split.n, 2, 'conflicting contact kept separate, not merged into either identity');
  const note = await q1(`SELECT count(*)::int AS n FROM lead_activities WHERE data->>'identity_conflict'='true'`);
  assert.ok(note.n >= 1, 'identity conflict flagged for staff');
  await Promise.all([0, 1, 2].map(() => mk('test-gap-race@corp.example', '0551000223')));
  assert.equal(Number((await q1(`SELECT count(*) FROM hub_leads WHERE email='test-gap-race@corp.example'`)).count), 1,
    'simultaneous submits create one lead');
});

test('duplicate window anchors to last contact, not creation', async () => {
  const old = await q1(`INSERT INTO hub_leads(ref_code, source, name, email, phone, status, created_at, updated_at)
    VALUES ('NX-L-OLD001','manual','TEST قديم','test-gap-old@corp.example','+966551000224','contacted',
      now() - interval '90 days', now() - interval '2 days') RETURNING id`);
  const LD = require('../src/modules/leads/service');
  await LD.submitForm({ key: 'demo', body: { name: 'TEST قديم', email: 'test-gap-old@corp.example', phone: '0551000224', _page: String(pageId) },
    visitorId: null, optedOut: false, ip: '10.0.0.10', ua: UA, pageId, path: '/landing/gaps/', query: {}, ownHost: 'nx.sa' });
  assert.equal(Number((await q1(`SELECT count(*) FROM hub_leads WHERE email='test-gap-old@corp.example'`)).count), 1,
    'recently-contacted old lead absorbs the repeat');
  assert.ok(old.id);
});

test('suspending a marketer releases unlocked attributions to other marketers', async () => {
  const v = client();
  await v.get(`/landing/gaps/?ref=${codeB}`);
  const before = await q1(`SELECT profile_id, status FROM affiliate_attributions WHERE visitor_id=$1`, [v.jar.nx_vid]);
  assert.equal(Number(before.profile_id), profB); assert.equal(before.status, 'active');
  assert.equal((await admin('POST', `/affiliates/${profB}/status`, { status: 'suspended', reason: 'TEST إيقاف' })).status, 200);
  const released = await q1(`SELECT status FROM affiliate_attributions WHERE visitor_id=$1`, [v.jar.nx_vid]);
  assert.equal(released.status, 'expired', 'unlocked attribution released on suspend');
  await v.get(`/landing/gaps/?ref=${codeA}`);
  const now = await q1(`SELECT profile_id FROM affiliate_attributions WHERE visitor_id=$1 AND status='active'`, [v.jar.nx_vid]);
  assert.equal(Number(now.profile_id), profA, 'another marketer can now attribute the visitor');
  assert.equal((await admin('POST', `/affiliates/${profB}/status`, { status: 'active' })).status, 200);
});

test('locked attribution stops capturing the visitor after its window', async () => {
  const v = client();
  await v.get(`/landing/gaps/?ref=${codeA}`);
  await pool.query(`UPDATE affiliate_attributions SET locked_at=now() - interval '400 days',
      expires_at=now() - interval '1 day' WHERE visitor_id=$1 AND status='active'`, [v.jar.nx_vid]);
  await v.get(`/landing/gaps/?ref=${codeB}`);
  const now = await q1(`SELECT profile_id FROM affiliate_attributions WHERE visitor_id=$1 AND status='active'`, [v.jar.nx_vid]);
  assert.equal(Number(now.profile_id), profB, 'expired lock frees the visitor');
});

test('referral review transition matrix', async () => {
  const lead = await q1(`SELECT id FROM hub_leads WHERE email='test-gap-ref@corp.example'`);
  const ref = await q1(`SELECT id FROM referrals WHERE lead_id=$1`, [lead.id]);
  assert.equal((await admin('POST', `/referrals/${ref.id}/review`, { status: 'in_progress', reason: 'TEST' })).status, 200);
  assert.equal((await admin('POST', `/referrals/${ref.id}/review`, { status: 'qualified', reason: 'TEST' })).status, 409,
    'no backwards move between open stages');
  assert.equal((await admin('POST', `/referrals/${ref.id}/review`, { status: 'rejected', reason: 'TEST' })).status, 200);
  assert.equal((await admin('POST', `/referrals/${ref.id}/review`, { status: 'interested_lead', reason: 'TEST إعادة نظر' })).status, 200,
    'closed referral can be reopened for a second look');
});

test('invoice: VAT journal split, opportunity value preserved, awaiting_payment wired', async () => {
  // tracked customer through the full path
  const v = client();
  await v.get(`/landing/gaps/?ref=${codeA}`);
  await v.post('/landing/_form/demo', { name: 'TEST فاتورة', phone: '0551000231', email: 'test-gap-inv@corp.example', _page: String(pageId) },
    { accept: 'application/json', referer: 'https://nx.sa/landing/gaps/' });
  const lead = await q1(`SELECT id, ref_code FROM hub_leads WHERE email='test-gap-inv@corp.example'`);
  const conv = await admin('POST', `/leads/${lead.ref_code}/convert`, { value: 20000 });
  const oppId = Number(conv.json.opportunities[0].id);
  const custId = Number(conv.json.customer_id || conv.json.customer?.id);
  const inv = await admin('POST', '/invoices', { customer_id: custId, opportunity_id: oppId, lead_id: Number(lead.id),
    number: 'TEST-GAP-INV-1', subtotal: '10000.00', vat_rate: 15, issued_at: '2026-12-19' });
  assert.equal(inv.status, 200, JSON.stringify(inv.json));
  const opp = await q1(`SELECT value FROM opportunities WHERE id=$1`, [oppId]);
  assert.equal(opp.value, '20000.00', 'invoice does not overwrite the agreed opportunity value');
  const entries = (await admin('GET', `/invoices/${inv.json.id}`)).json.accounting_entries;
  const issued = entries.find(e => e.entry_type === 'invoice_issued');
  const vat = entries.find(e => e.entry_type === 'vat_output');
  assert.equal(issued.amount, '10000.00'); assert.equal(vat.amount, '1500.00');
  assert.equal(vat.credit_account, 'VAT payable');
  let ref = await q1(`SELECT status FROM referrals WHERE lead_id=$1`, [lead.id]);
  assert.equal(ref.status, 'awaiting_payment', 'referral awaits payment once invoiced');
  // pay in full -> successful + commission; adjust mirrors into journal
  const pay = await admin('POST', `/invoices/${inv.json.id}/payments`,
    { amount: '11500.00', paid_at: '2026-12-19', method: 'bank_transfer', external_reference: 'TEST-GAP-TRX-1', confirm: true });
  assert.equal(pay.status, 200, JSON.stringify(pay.json));
  ref = await q1(`SELECT status FROM referrals WHERE lead_id=$1`, [lead.id]);
  assert.equal(ref.status, 'successful');
  const com = pay.json.invoice.commissions[0];
  assert.equal((await admin('POST', `/commissions/${com.id}/adjust`, { delta: '-100.00', reason: 'TEST تعديل' })).status, 200);
  const adj = await q1(`SELECT amount, debit_account, credit_account FROM accounting_entries
    WHERE entry_type='commission_adjusted' AND commission_id=$1`, [com.id]);
  assert.equal(adj.amount, '100.00');
  assert.equal(adj.debit_account, 'Commission payable');
  // void path returns an awaiting referral to in_progress
  const inv2 = await admin('POST', '/invoices', { customer_id: custId, opportunity_id: oppId, lead_id: Number(lead.id),
    number: 'TEST-GAP-INV-2', subtotal: '1000.00', vat_rate: 15, issued_at: '2026-12-19' });
  assert.equal((await admin('POST', `/invoices/${inv2.json.id}/void`, { reason: 'TEST إلغاء' })).status, 200);
  const voidEntries = (await admin('GET', `/invoices/${inv2.json.id}`)).json.accounting_entries;
  assert.ok(voidEntries.some(e => e.entry_type === 'vat_output' && e.debit_account === 'VAT payable'),
    'void reverses the VAT line too');
});

test('closed marketer: earned commission approves, releases and settles via admin withdrawal', async () => {
  const com = await q1(`SELECT c.id, c.status FROM commission_records c WHERE c.profile_id=$1 ORDER BY c.id DESC LIMIT 1`, [profA]);
  assert.equal((await admin('POST', `/affiliates/${profA}/status`, { status: 'closed', reason: 'TEST إغلاق' })).status, 200);
  assert.equal((await admin('POST', `/commissions/${com.id}/approve`, {})).status, 200,
    'closure preserves earned commissions: approval still works');
  const after = await q1(`SELECT status, amount FROM commission_records WHERE id=$1`, [com.id]);
  assert.equal(after.status, 'payable', 'holding release works for a closed account');
  const wd = await admin('POST', `/affiliates/${profA}/withdrawals`, { reason: 'TEST تسوية نهائية بعد الإغلاق' });
  assert.equal(wd.status, 200, JSON.stringify(wd.json));
  assert.equal((await admin('POST', `/withdrawals/${wd.json.id}/approve`, {})).status, 200);
  assert.equal((await admin('POST', `/withdrawals/${wd.json.id}/pay`, { reference: 'TEST-GAP-BANK-1' })).status, 200);
  const paid = await q1(`SELECT status FROM commission_records WHERE id=$1`, [com.id]);
  assert.equal(paid.status, 'paid');
});

test('Resend event racing the provider-id store is reconciled; sender and body guards hold', async () => {
  const EM = require('../src/modules/email/service');
  const lead = await q1(`SELECT id FROM hub_leads WHERE email='test-gap-inv@corp.example'`);
  // event arrives BEFORE any outbound row carries this provider id
  assert.equal((await hook('email.delivered', { email_id: 'em_gap_race_1', to: ['test-gap-inv@corp.example'] })).status, 200);
  const mailer = require('../src/services/mailer');
  const prev = mailer.send;
  mailer.send = async (m) => { sent.push(m); return { ok: true, id: 'em_gap_race_1' }; };
  try {
    const one = await EM.compose(actor, { kind: 'single', lead_id: Number(lead.id), subject: 'TEST سباق', body: 'مرحباً' });
    assert.equal(one.stats.sent, 1);
  } finally { mailer.send = prev; }
  const ob = await q1(`SELECT delivery FROM outbound_emails WHERE provider_id='em_gap_race_1'`);
  assert.ok(ob.delivery.delivered_at, 'early delivered event replayed onto the message');
  // reply from a stranger quoting the request reference does not attach
  const req = await q1(`SELECT ref_code FROM form_submissions WHERE lead_id=$1 AND status <> 'spam' ORDER BY id LIMIT 1`, [lead.id]);
  const stranger = await hook('email.received', { email_id: 'in_gap_stranger', from: 'stranger@evil.example',
    to: ['requests@x.resend.app'], subject: `Re: [${req.ref_code}]` });
  assert.equal(stranger.status, 200);
  assert.equal(Number((await q1(`SELECT count(*) FROM request_messages WHERE provider_id='in_gap_stranger'`)).count), 0);
  // body fetch failure is not acknowledged (Resend will retry)
  receivedBody = null;
  const lost = await hook('email.received', { email_id: 'in_gap_lost', from: 'test-gap-inv@corp.example',
    to: ['requests@x.resend.app'], subject: `Re: [${req.ref_code}]` });
  assert.equal(lost.status, 502, 'inbound body loss returns 502 instead of acking');
  receivedBody = { text: 'TEST reply body' };
  const retry = await hook('email.received', { email_id: 'in_gap_lost', from: 'test-gap-inv@corp.example',
    to: ['requests@x.resend.app'], subject: `Re: [${req.ref_code}]` });
  assert.equal(retry.status, 200);
  assert.equal(Number((await q1(`SELECT count(*) FROM request_messages WHERE provider_id='in_gap_lost'`)).count), 1);
});

test('opt-out is per address: a new lead with the same address stays opted out', async () => {
  const EM = require('../src/modules/email/service');
  const lead = await q1(`SELECT id FROM hub_leads WHERE email='test-gap-idem@corp.example'`);
  assert.equal((await EM.unsubscribe(EM.unsubToken(Number(lead.id)))).ok, true);
  await pool.query(`INSERT INTO hub_leads(ref_code, source, name, email, phone, status)
    VALUES ('NX-L-NEW001','manual','TEST جديد','test-gap-idem@corp.example','+966551000241','new')`);
  const aud = await EM.audience(actor, { kind: 'all' });
  assert.ok(!aud.sample.some(x => x.email === 'test-gap-idem@corp.example'), 'address excluded from bulk audience');
  const opted = await q1(`SELECT count(*)::int AS n FROM hub_leads WHERE email='test-gap-idem@corp.example' AND email_opt_out_at IS NOT NULL`);
  assert.ok(opted.n >= 1);
});

test('merge moves correspondence and reminders; restore cannot duplicate', async () => {
  const src = await q1(`INSERT INTO hub_leads(ref_code, source, name, email, phone, status)
    VALUES ('NX-L-MRG001','manual','TEST مصدر','test-gap-mrg1@corp.example','+966551000251','new') RETURNING id, ref_code`);
  const dst = await q1(`INSERT INTO hub_leads(ref_code, source, name, email, phone, status)
    VALUES ('NX-L-MRG002','manual','TEST هدف','test-gap-mrg2@corp.example','+966551000252','new') RETURNING id, ref_code`);
  await pool.query(`INSERT INTO lead_messages(lead_id, direction, from_addr, subject, body_text, provider_id, status)
    VALUES ($1,'in','test-gap-mrg1@corp.example','TEST','نص','in_gap_merge','received')`, [src.id]);
  await pool.query(`INSERT INTO lead_reminders(lead_id, due_at, body, created_by)
    VALUES ($1, now() + interval '1 day', 'TEST تذكير', 'test')`, [src.id]);
  const merged = await admin('POST', `/leads/${src.ref_code}/merge`, { into: dst.ref_code });
  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(Number((await q1(`SELECT lead_id FROM lead_messages WHERE provider_id='in_gap_merge'`)).lead_id), Number(dst.id));
  assert.equal(Number((await q1(`SELECT count(*) FROM lead_reminders WHERE lead_id=$1 AND done_at IS NULL`, [dst.id])).count), 1);
  // restore duplication guard
  const gone = await q1(`INSERT INTO hub_leads(ref_code, source, name, email, phone, status)
    VALUES ('NX-L-DEL001','manual','TEST محذوف','test-gap-del@corp.example','+966551000253','new') RETURNING id, ref_code`);
  assert.equal((await admin('POST', `/leads/${gone.ref_code}/delete`, { reason: 'TEST' })).status, 200);
  await pool.query(`INSERT INTO hub_leads(ref_code, source, name, email, phone, status)
    VALUES ('NX-L-DEL002','manual','TEST بديل','test-gap-del@corp.example','+966551000254','new')`);
  assert.equal((await admin('POST', `/leads/${gone.ref_code}/restore`, {})).status, 409,
    'restore beside a live replacement is refused');
});
