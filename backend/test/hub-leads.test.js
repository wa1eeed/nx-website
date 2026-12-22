'use strict';
/* M4: dynamic forms, leads, lead lock, WhatsApp references, notifications
 * (Spec §43–§46, §51, §61 Lead Conversion + Attribution lock scenarios). */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base, users, L, T, events, actorMgr, adminCookie, aiToken, pageId, ownerId;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

function browser() {
  const jar = {};
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const take = (r) => { for (const c of r.headers.getSetCookie()) { const kv = c.split(';')[0]; const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; };
  const post = (p, body, h = {}) => fetch(base + p, { method: 'POST', redirect: 'manual', headers: { 'user-agent': UA, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', accept: 'application/json', ...h, cookie: cookie() },
    body: typeof body === 'string' ? body : JSON.stringify(body) }).then(take);
  return {
    jar,
    get: (p) => fetch(base + p, { redirect: 'manual', headers: { 'user-agent': UA, 'sec-fetch-dest': 'document', cookie: cookie() } }).then(take),
    submit: async (key, body, h) => { const r = await post(`/landing/_form/${key}`, body, h); return { status: r.status, json: await r.json().catch(() => null), r }; },
    wa: async (body) => { const r = await post('/t/wa', body); return { status: r.status, json: await r.json().catch(() => null) }; },
  };
}
async function req(method, path, body, cookie = adminCookie) {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch (_) {}
  return { status: r.status, json, text };
}
async function affiliate(code, status = 'active', userId = null) {
  const p = (await pool.query(`INSERT INTO affiliate_profiles(display_name, status, user_id) VALUES ($1,$2,$3) RETURNING id`, [code, status, userId])).rows[0];
  await pool.query(`INSERT INTO affiliate_codes(profile_id, code) VALUES ($1,$2)`, [p.id, code]);
  return Number(p.id);
}
const leadByEmail = async (email) => (await pool.query(`SELECT * FROM hub_leads WHERE email=$1 ORDER BY id`, [email])).rows;
const referralOf = async (leadId) => (await pool.query(`SELECT * FROM referrals WHERE lead_id=$1`, [leadId])).rows[0];
const drain = async () => { while (await events.runOnce(pool)) { /* until empty */ } };

const FORM = {
  key: 'demo-request', name: 'Demo request', lang: 'ar',
  fields: [
    { key: 'name', type: 'text', label: 'الاسم', required: true },
    { key: 'phone', type: 'phone', label: 'الجوال', required: true, width: 'half' },
    { key: 'email', type: 'email', label: 'البريد', required: true, width: 'half' },
    { key: 'company', type: 'text', label: 'الشركة' },
    { key: 'size', type: 'select', label: 'حجم الشركة', options: [{ value: 'small', label: 'صغيرة' }, { value: 'large', label: 'كبيرة' }] },
    { key: 'branches', type: 'number', label: 'عدد الفروع', min: 1, max: 500, show_if: { field: 'size', equals: 'large' }, required: true },
    { key: 'agree', type: 'consent', label: 'الموافقة', required: true, consent_text: 'أوافق على تواصل NX معي بخصوص طلبي.' },
  ],
  settings: { submit_label: 'اطلب العرض', success_message: 'تم استلام طلبك وسنتواصل معك قريبا.', interest: 'نظام إدارة الشحن' },
};

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} }); await H.ensureShareImage(pool);
  const app = require('../src/app');
  users = require('../src/core/users');
  L = require('../src/modules/landing/service');
  T = require('../src/modules/tracking/service');
  events = require('../src/core/events');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const { systemActor } = require('../src/core/actor');
  actorMgr = systemActor('test');
  const owner = await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  ownerId = Number(owner.id);
  await users.createUser({ email: 'sales@nx.test', full_name: 'Sales', password: 'sales-pass-123', roles: ['sales_agent'] });
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@nx.test', password: 'owner-pass-123' }) });
  adminCookie = r.headers.get('set-cookie').split(';')[0];
  const ai = await users.createUser({ email: 'ai@nx.test', full_name: 'AI', roles: ['ai_agent'], is_system: true });
  aiToken = (await users.createToken({ userId: ai.id, name: 'ai' })).token;
  await pool.query(`UPDATE settings SET value = value || '{"max_submissions_per_10min":100}'::jsonb WHERE key='hub_leads'`);
  await req('PUT', '/api/hub/settings/hub', { hub_contact: { whatsapp: '966500000000', email: '', phone: '' } });
  await affiliate('NX-A1001'); await affiliate('NX-A2002');
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('S61 Forms: form builder validates definitions; a page with lead_form is blocked until its form exists, then renders a working form', async () => {
  const bad = await req('POST', '/api/hub/forms', { ...FORM, key: 'no-contact', fields: [{ key: 'name', type: 'text', label: 'x', required: true }] });
  assert.equal(bad.status, 400);
  assert.match(bad.json.error, /required email or phone/);

  const doc = { summary: 'صفحة اختبار للنماذج تشرح الخدمة ولمن هي والقيمة التي تقدمها بوضوح للعميل في السعودية.', conversion: { primary_goal: 'book_demo' },
    seo: { title: 'صفحة اختبار النماذج | NX', description: 'صفحة اختبار النماذج في منصة NX، تشرح الخدمة ولمن هي والقيمة التي تقدمها، مع نموذج واضح لطلب عرض توضيحي.', primary_keyword: 'اختبار النماذج' },
    strategy: { objective: 'حجز عروض', icp: 'شركات', awareness_level: 'solution_aware', primary_conversion_goal: 'book_demo', traffic_source: 'affiliate', copy_framework: 'PAS', pain_points: ['x'], value_proposition: 'y' },
    sections: [
      { id: 'hero', type: 'hero', purpose: 'attention', props: { headline: 'عنوان صفحة اختبار النماذج', subheadline: 'وصف.', primary_cta: { label: 'اطلب عرضا توضيحيا للمنصة', action: 'form', href: 'demo', goal: 'book_demo' } } },
      { id: 'demo', type: 'lead_form', variant: 'split', purpose: 'conversion', props: { heading: 'اطلب عرضا توضيحيا', form_key: 'demo-request', privacy_note: H.PRIVACY } },
      { id: 'wa', type: 'whatsapp_cta', purpose: 'conversion', props: { heading: 'تحدث معنا', label: 'تواصل عبر واتساب الآن', message: 'السلام عليكم، أرغب في الاستفسار عن نظام إدارة الشحن.' } }] };
  const p = await L.createPage(actorMgr, { slug: 'forms-page', lang: 'ar', page_type: 'saas', internal_name: 'Forms', doc: H.compliantLanding(doc) });
  pageId = p.id;
  const q1 = await L.validatePage(actorMgr, p.id);
  assert.ok(q1.critical_issues.some(m => /demo-request/.test(m)), 'missing form blocks publishing');

  const created = await req('POST', '/api/hub/forms', FORM);
  assert.equal(created.status, 200, created.text);
  assert.equal(created.json.version, 1);
  const q2 = await L.validatePage(actorMgr, p.id);
  assert.ok(!q2.critical_issues.some(m => /demo-request/.test(m)), q2.critical_issues.join('\n'));
  await L.submitQualityReview(actorMgr, p.id, { scores: { offer: 13, hook: 9, audience: 9, content: 13, design: 9, cta: 14, trust: 8, seo: 9, performance: 5 } });
  await L.publishPage(actorMgr, p.id, { pair_override_reason: 'test fixture: single-language page' });
  const html = await (await browser().get('/landing/forms-page/')).text();
  assert.match(html, /<form class="lp-form" method="post" action="\/landing\/_form\/demo-request"/);
  assert.match(html, /name="_hp"/, 'honeypot');
  assert.match(html, /type="email" name="email"[^>]*required/);
  assert.match(html, /data-show-if="size" data-show-equals="large"/, 'conditional logic');
  assert.match(html, /أوافق على تواصل NX معي/);
  assert.match(html, /اطلب العرض/);
  // owner 6.70: contact form experience (+966 prefix, busy label, home and solutions buttons in the success card)
  assert.match(html, /<div class="lp-phone" dir="ltr"><span>\+966<\/span><input id="f-phone" type="tel" name="phone"/);
  assert.match(html, /data-sending="جارٍ الإرسال…"><span data-label>/);
  assert.match(html, /<div class="lp-done-a"><a href="\/ar\/">العودة للرئيسية<\/a><a href="\/ar\/solutions\/">تصفّح حلولنا<\/a><\/div>/);
});

test('S61 Lead Conversion: valid submission is stored, creates a lead, locks the affiliate referral and notifies the team', async () => {
  const b = browser();
  await b.get('/landing/forms-page/?ref=NX-A1001&utm_source=google&utm_campaign=shipping');
  const vid = b.jar.nx_vid;
  assert.ok(vid);
  const r = await b.submit('demo-request', { name: 'سارة', email: 'Sara@Example.com', phone: '0551234567', company: 'شركة الطرود', size: 'small', agree: 'on', _page: String(pageId), _path: '/landing/forms-page/?utm_source=google' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.message, 'تم استلام طلبك وسنتواصل معك قريبا.');
  const [lead] = await leadByEmail('sara@example.com');
  assert.ok(lead, 'lead saved in the database');
  assert.equal(lead.source, 'form');
  assert.equal(lead.phone, '+966551234567', 'Saudi phone normalised');
  assert.equal(lead.interest, 'نظام إدارة الشحن');
  assert.equal(Number(lead.page_id), pageId);
  assert.equal(lead.visitor_id, vid);
  assert.equal(lead.first_touch.utm_source, 'google');
  assert.match(lead.ref_code, /^NX-L-[A-Z0-9]{6}$/);
  const sub = (await pool.query('SELECT * FROM form_submissions WHERE lead_id=$1', [lead.id])).rows[0];
  assert.equal(sub.data.size, 'small');
  assert.ok(sub.consent.agree.text, 'consent text stored with the submission');
  const ref = await referralOf(lead.id);
  assert.equal(ref.status, 'interested_lead');
  assert.equal(ref.policy_version, 1);
  const attr = (await pool.query('SELECT * FROM affiliate_attributions WHERE id=$1', [ref.attribution_id])).rows[0];
  assert.ok(attr.locked_at, 'attribution locked to the lead');
  const ev = (await pool.query(`SELECT * FROM tracking_events WHERE type='form_submit' AND visitor_id=$1`, [vid])).rows;
  assert.equal(ev.length, 1, 'conversion event recorded');

  await drain();
  const n = await req('GET', '/api/hub/notifications');
  assert.match(sub.ref_code, /^NX-R-[A-Z0-9]{6}$/, 'every submission is a request with its own reference');
  assert.ok(n.json.items.some(x => x.type === 'request.received' && x.title.includes(sub.ref_code) && x.link === `/admin/#/requests/${sub.id}`), 'in-app notification for the request');
  assert.ok(n.json.items.some(x => x.type === 'referral.registered'));
  const mail = (await pool.query(`SELECT * FROM notification_deliveries WHERE channel='email'`)).rows;
  assert.ok(mail.length >= 1 && mail.every(m => m.status === 'skipped'), 'email delivery logged (mail not configured in tests)');
  assert.ok(!mail.some(m => /sara/i.test(m.recipient)), 'customer is never emailed internal notifications');

  const inbox = await req('GET', '/api/hub/leads');
  assert.ok(inbox.json.items.some(x => x.id === Number(lead.id) && x.referral_status === 'interested_lead' && x.affiliate_name === 'NX-A1001'));
  const detail = await req('GET', `/api/hub/leads/${lead.ref_code}`);
  assert.equal(detail.json.submissions.length, 1);
  assert.ok(detail.json.activities.some(a => a.kind === 'referral'));
});

test('S61 Forms: server-side validation, conditional fields, consent, honeypot spam, duplicates, no-JS fallback and cross-origin block', async () => {
  const b = browser();
  const v = await b.submit('demo-request', { phone: '0552000201', name: '', email: 'not-an-email', size: 'large' });
  assert.equal(v.status, 422);
  assert.equal(v.json.code, 'invalid_submission');
  assert.ok(v.json.details.fields.name && v.json.details.fields.email && v.json.details.fields.agree, 'required + consent');
  assert.ok(v.json.details.fields.branches, 'conditional field required when shown');
  const hidden = await b.submit('demo-request', { phone: '0552000202', name: 'ب', email: 'cond@example.com', size: 'small', branches: '', agree: 'on' });
  assert.equal(hidden.status, 200, 'hidden conditional field is not required');

  const spam = await b.submit('demo-request', { phone: '0552000203', name: 'bot', email: 'spam@example.com', agree: 'on', _hp: 'http://spam' });
  assert.equal(spam.status, 200, 'spam gets the same answer');
  assert.equal((await leadByEmail('spam@example.com')).length, 0, 'no lead from spam');
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM form_submissions WHERE is_spam AND spam_reason='honeypot'`)).rows[0].n, 1);
  const fast = await b.submit('demo-request', { phone: '0552000204', name: 'x', email: 'fast@example.com', agree: 'on', _t: '300' });
  assert.equal(fast.status, 200);
  assert.equal((await leadByEmail('fast@example.com')).length, 0, 'filled too fast');

  const again = await b.submit('demo-request', { phone: '0551234567', name: 'سارة', email: 'sara@example.com', agree: 'on' });
  assert.equal(again.status, 200);
  const rows = await leadByEmail('sara@example.com');
  assert.equal(rows.length, 1, 'duplicate attaches to the open lead');
  const acts = (await pool.query(`SELECT kind FROM lead_activities WHERE lead_id=$1`, [rows[0].id])).rows.map(r => r.kind);
  assert.ok(acts.includes('duplicate'));

  const plain = await fetch(`${base}/landing/_form/demo-request`, { method: 'POST', redirect: 'manual', headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-origin' },
    body: new URLSearchParams({ name: 'خالد', phone: '0553000111', email: 'khalid@example.com', agree: 'on', _lang: 'ar', _path: '/landing/forms-page/' }).toString() });
  assert.equal(plain.status, 200);
  assert.match(await plain.text(), /تم استلام طلبك/);
  assert.equal((await leadByEmail('khalid@example.com')).length, 1, 'works without JavaScript');

  const cross = await b.submit('demo-request', { phone: '0552000205', name: 'x', email: 'cross@example.com', agree: 'on' }, { 'sec-fetch-site': 'cross-site' });
  assert.equal(cross.status, 403);
  const missing = await b.submit('nope', { email: 'a@b.co' });
  assert.equal(missing.status, 404);
});

test('S61 Attribution: a locked lead keeps its affiliate after the window ends; unlocked attributions expire', async () => {
  const [lead] = await leadByEmail('sara@example.com');
  const ref = await referralOf(lead.id);
  await pool.query(`UPDATE affiliate_attributions SET expires_at=now() - interval '1 day' WHERE id=$1`, [ref.attribution_id]);
  const other = browser();
  await other.get('/landing/forms-page/?ref=NX-A2002');
  await pool.query(`UPDATE affiliate_attributions SET expires_at=now() - interval '1 day' WHERE visitor_id=$1`, [other.jar.nx_vid]);
  await T.expireAttributions();
  const locked = (await pool.query('SELECT status FROM affiliate_attributions WHERE id=$1', [ref.attribution_id])).rows[0];
  assert.equal(locked.status, 'active', 'locked attribution stays with its lead');
  const free = (await pool.query('SELECT status FROM affiliate_attributions WHERE visitor_id=$1', [other.jar.nx_vid])).rows[0];
  assert.equal(free.status, 'expired');
  // a lead after expiry gets no referral
  const late = await other.submit('demo-request', { phone: '0552000206', name: 'متأخر', email: 'late@example.com', agree: 'on' });
  assert.equal(late.status, 200);
  const [lateLead] = await leadByEmail('late@example.com');
  assert.equal(await referralOf(lateLead.id), undefined, 'no referral outside the window');
});

test('S61 WhatsApp: a click gets a reference code but is not a lead; staff link the conversation by code and the referral locks', async () => {
  const b = browser();
  await b.get('/landing/forms-page/?ref=NX-A2002');
  const w = await b.wa({ page_id: pageId, path: '/landing/forms-page/', message: 'السلام عليكم، أرغب في الاستفسار عن نظام إدارة الشحن.', lang: 'ar' });
  assert.equal(w.status, 200);
  assert.match(w.json.ref, /^NX-WA-[A-Z0-9]{6}$/);
  assert.ok(w.json.url.startsWith('https://wa.me/966500000000?text='));
  assert.ok(decodeURIComponent(w.json.url).includes(`رقم المرجع: ${w.json.ref}`), 'reference in the prepared message');
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM hub_leads WHERE visitor_id=$1`, [b.jar.nx_vid])).rows[0].n, 0, 'a click is not a lead');
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM tracking_events WHERE type='whatsapp_click' AND visitor_id=$1`, [b.jar.nx_vid])).rows[0].n, 1);

  const look = await req('GET', `/api/hub/interaction-refs/${w.json.ref.toLowerCase()}`);
  assert.equal(look.json.affiliate.name, 'NX-A2002');
  assert.equal(look.json.affiliate.within_window, true);
  // the window ends before staff log the conversation: the click time decides
  await pool.query(`UPDATE affiliate_attributions SET expires_at=now() - interval '1 minute', status='expired' WHERE visitor_id=$1`, [b.jar.nx_vid]);
  await pool.query(`UPDATE interaction_refs SET created_at=now() - interval '2 days' WHERE code=$1`, [w.json.ref]);
  await pool.query(`UPDATE affiliate_attributions SET touched_at=now() - interval '3 days', expires_at=now() - interval '1 day' WHERE visitor_id=$1`, [b.jar.nx_vid]);
  const lead = await req('POST', '/api/hub/leads', { source: 'whatsapp', name: 'عميل واتساب', phone: '0559876543', ref_code: w.json.ref, interest: 'نظام الشحن' });
  assert.equal(lead.status, 200, lead.text);
  assert.equal(lead.json.source, 'whatsapp');
  assert.equal(lead.json.lock, 'registered');
  assert.equal(lead.json.referral.status, 'interested_lead');
  assert.equal(lead.json.page_id, pageId);
  const again = await req('POST', '/api/hub/leads', { source: 'whatsapp', phone: '0550000001', ref_code: w.json.ref });
  assert.equal(again.status, 409, 'a reference code links one lead');
  const noref = await req('POST', '/api/hub/leads', { source: 'phone', name: 'اتصال', phone: '0550000002' });
  assert.equal(noref.status, 200);
  assert.equal(noref.json.referral, null, 'no affiliate without evidence');
});

test('S61 Lead Conversion: status, assignment, notes, convert to customer + opportunity; referral follows but never becomes successful', async () => {
  const [lead] = await leadByEmail('sara@example.com');
  const assignees = await req('GET', '/api/hub/leads/assignees');
  const sales = assignees.json.find(u => u.email === 'sales@nx.test');
  const up = await req('PATCH', `/api/hub/leads/${lead.id}`, { status: 'qualified', assigned_to: sales.id, reason: 'ميزانية مؤكدة' });
  assert.equal(up.status, 200, up.text);
  assert.equal(up.json.status, 'qualified');
  assert.equal(up.json.assigned_email, 'sales@nx.test');
  assert.equal(up.json.referral.status, 'qualified');
  const badAssign = await req('PATCH', `/api/hub/leads/${lead.id}`, { assigned_to: ownerId + 999 });
  assert.equal(badAssign.status, 400);
  const note = await req('POST', `/api/hub/leads/${lead.id}/notes`, { body: 'اتصلت وحددنا موعد العرض.' });
  assert.ok(note.json.activities.some(a => a.kind === 'note' && /موعد العرض/.test(a.body)));
  const conv = await req('POST', `/api/hub/leads/${lead.id}/convert`, { title: 'نظام الشحن لشركة الطرود' });
  assert.equal(conv.status, 200, conv.text);
  assert.equal(conv.json.status, 'converted');
  assert.ok(conv.json.customer_id);
  assert.equal(conv.json.opportunities.length, 1);
  assert.equal(conv.json.referral.status, 'in_progress');
  assert.equal(conv.json.referral.opportunity_id, conv.json.opportunities[0].id);
  const blocked = await req('PATCH', `/api/hub/leads/${lead.id}`, { status: 'new' });
  assert.equal(blocked.status, 409);
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM referrals WHERE status='successful'`)).rows[0].n, 0, 'success needs a confirmed payment (M6)');

  // same customer comes back through another affiliate: the first referral stands
  const b = browser();
  await b.get('/landing/forms-page/?ref=NX-A2002');
  const r = await b.submit('demo-request', { phone: '0551234567', name: 'سارة', email: 'sara@example.com', agree: 'on' });
  assert.equal(r.status, 200);
  const rows = await leadByEmail('sara@example.com');
  assert.equal(rows.length, 2, 'converted lead is closed, so a new lead is opened');
  const second = rows[1];
  assert.equal(Number(second.duplicate_of), Number(lead.id));
  assert.equal(Number(second.customer_id), conv.json.customer_id, 'customer matched');
  assert.equal(await referralOf(second.id), undefined, 'kept_existing: no second referral');
  const acts = (await pool.query(`SELECT data FROM lead_activities WHERE lead_id=$1 AND kind='referral'`, [second.id])).rows;
  assert.equal(acts[0].data.outcome, 'kept_existing');

  const spam = await req('PATCH', `/api/hub/leads/${(await leadByEmail('late@example.com'))[0].id}`, { status: 'spam' });
  assert.equal(spam.json.status, 'spam');
});

test('Leads: export is CSV with formula-injection guard; MCP tools follow permissions (AI reads, cannot change); roles respected; rate limit', async () => {
  await pool.query(`UPDATE hub_leads SET company='=HYPERLINK("x")' WHERE email='khalid@example.com'`);
  const csv = await req('GET', '/api/hub/leads/export.csv');
  assert.equal(csv.status, 200);
  assert.match(csv.text, /^\uFEFF?ref_code,created_at,status/);
  assert.match(csv.text, /"'=HYPERLINK\(""x""\)"/);

  const list = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${aiToken}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }).then(r => r.json());
  const names = list.result.tools.map(t => t.name);
  for (const n of ['create_form', 'update_form', 'list_forms', 'get_form', 'get_lead_stats', 'attach_form_to_landing_page', 'list_leads', 'get_lead', 'match_referral_reference']) assert.ok(names.includes(n), n);
  assert.ok(names.includes('update_lead_status') && names.includes('create_manual_lead') && names.includes('update_notification_rule'), 'D-23: the default AI role manages leads and notifications');
  assert.ok(!names.includes('confirm_payment') && !names.includes('create_payment_record_draft'), 'D-23: but finance stays read-only');
  const call = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${aiToken}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_lead_stats', arguments: { days: 30 } } }) }).then(r => r.json());
  const stats = call.result.structuredContent || JSON.parse(call.result.content[0].text);
  assert.ok(stats.leads_by_source.form >= 3);
  assert.ok(stats.whatsapp_clicks >= 1);
  assert.doesNotMatch(JSON.stringify(stats), /@example\.com|\+966/, 'no personal data');

  const login = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'sales@nx.test', password: 'sales-pass-123' }) });
  const salesCookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await req('GET', '/api/hub/leads', null, salesCookie)).status, 200);
  assert.equal((await req('POST', '/api/hub/forms', { ...FORM, key: 'x-form' }, salesCookie)).status, 403, 'sales cannot edit forms');
  assert.equal((await req('PUT', '/api/hub/notification-rules', { event_type: 'lead.created', channel: 'email', roles: ['sales_agent'] }, salesCookie)).status, 403);
  const rule = await req('PUT', '/api/hub/notification-rules', { event_type: 'lead.created', channel: 'email', roles: ['sales_agent'], emails: ['sales-team@nx.test'], to_assigned: true });
  assert.equal(rule.status, 200, rule.text);
  assert.deepEqual(rule.json.rules.find(r => r.event_type === 'lead.created' && r.channel === 'email').emails, ['sales-team@nx.test']);

  await req('PUT', '/api/hub/leads/settings', { max_submissions_per_10min: 2 });
  const b = browser();
  const r = await b.submit('demo-request', { phone: '0552000207', name: 'x', email: 'rate@example.com', agree: 'on' });
  assert.equal(r.status, 429, 'per-IP submission limit');
});

test('Owner 6.70: a mobile typed after the form\'s fixed +966 prefix is stored in full international form', () => {
  const Fs = require('../src/modules/forms/service');
  const form = { lang: 'ar', fields: [{ key: 'phone', type: 'phone', label: 'الجوال', required: true }] };
  assert.equal(Fs.validateSubmission(form, { phone: '551234567' }).data.phone, '+966551234567');
  assert.equal(Fs.validateSubmission(form, { phone: '0551234567' }).data.phone, '+966551234567');
  assert.equal(Fs.validateSubmission(form, { phone: '+971501234567' }).data.phone, '+971501234567');
});
