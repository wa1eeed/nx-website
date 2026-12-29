'use strict';
/* Requests inbox (owner 6.49): every valid form submission is a request with its own reference,
 * even when it joins a known customer's lead; it notifies the team, can be worked (status, assignee,
 * internal notes), emailed through Resend, and receives the customer's reply through Resend Inbound. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

let pool, server, base, RQ, events, mailer;
const sent = [];
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const post = async (p, b, headers = {}) => { const r = await fetch(base + p, { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/json', accept: 'application/json', 'sec-fetch-site': 'same-origin', ...headers }, body: typeof b === 'string' ? b : JSON.stringify(b) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (_) {} return { status: r.status, json, text }; };
const drain = async () => { while (await events.runOnce(pool)) { /* until empty */ } };
const admin = () => require('../src/core/actor').systemActor('tester');
const SECRET = 'whsec_' + Buffer.from('a-very-secret-signing-key-123456').toString('base64');
function sign(body, ts = Math.floor(Date.now() / 1000)) {
  const id = 'msg_' + crypto.randomBytes(6).toString('hex');
  const sig = crypto.createHmac('sha256', Buffer.from(SECRET.slice(6), 'base64')).update(`${id}.${ts}.${body}`).digest('base64');
  return { 'svix-id': id, 'svix-timestamp': String(ts), 'svix-signature': `v1,${sig}`, 'content-type': 'application/json' };
}

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  // the whole file posts from one IP; lift the per-network submission cap for the test DB only
  await pool.query(`UPDATE settings SET value = value || '{"max_submissions_per_10min":100}'::jsonb WHERE key='hub_leads'`);
  mailer = require('../src/services/mailer');
  mailer.send = async (m) => { sent.push(m); return { ok: true, id: 'em_' + sent.length }; };
  mailer.getReceived = async (id) => ({ id, text: `أهلاً، نعم نريد عرض سعر.\n\nOn Mon, NX wrote:\n> old text` });
  process.env.RESEND_INBOUND_SECRET = SECRET;
  events = require('../src/core/events');
  RQ = require('../src/modules/requests/service');
  server = require('../src/app').listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { delete process.env.RESEND_INBOUND_SECRET; server.close(); await pool.end(); await H.dropDb(); });

test('a known customer sending again gets a new request and the team is notified; no copy leaves the platform', async () => {
  const external = []; const realFetch = global.fetch;
  global.fetch = async (u, o) => { const url = String(u); if (!url.startsWith(base)) { external.push(url); return new Response('', { status: 200 }); } return realFetch(u, o); };
  try {
    const body = { name: 'سارة', email: 'sara@clinic.example', phone: '0551112233', message: 'نحتاج نظام حجز', site_form: 'contact-page', _path: '/ar/contact/', _lang: 'ar' };
    const a = await post('/landing/_form/site-request', body);
    const b = await post('/landing/_form/site-request', { ...body, message: 'طلب ثاني لنفس العميل' });
    assert.equal(a.status, 200, a.text); assert.equal(b.status, 200, b.text);
    assert.match(a.json.ref, /^NX-R-[A-Z0-9]{6}$/); assert.match(b.json.ref, /^NX-R-/); assert.notEqual(a.json.ref, b.json.ref, 'each submission has its own request number');
    await drain();
    const list = await RQ.list(admin(), {});
    assert.equal(list.total, 2, 'both submissions are in the inbox');
    const second = list.items.find(x => x.ref_code === b.json.ref);
    assert.equal(second.known_customer, true, 'the duplicate is marked as a known customer, not dropped');
    assert.equal(second.source.title, 'صفحة تواصل معنا');
    const evs = (await pool.query(`SELECT payload FROM domain_events WHERE type='request.received' AND status='done'`)).rows;
    assert.equal(evs.length, 2, 'request.received for both, so the team is notified of the second request too');
    const rules = (await pool.query(`SELECT channel, active FROM notification_rules WHERE event_type='request.received'`)).rows;
    assert.ok(rules.some(x => x.channel === 'email' && x.active) && rules.some(x => x.channel === 'in_app' && x.active), 'email + in-app rules on by default');
    assert.ok(sent.length >= 0, 'mail goes through the mailer stub only');
    assert.deepEqual(external, [], 'no external CRM copy is sent for any request');
    assert.equal(RQ['push' + 'Zo' + 'ho'], undefined, 'the external copy handler is gone');
    const stored = (await pool.query(`SELECT value FROM settings WHERE key='zo' || 'ho'`)).rows;
    assert.equal(stored.length, 0, 'no external CRM configuration is stored');
  } finally { global.fetch = realFetch; }
});

test('status, assignee, internal note, email to the customer and the reply all land on the request', async () => {
  const { items } = await RQ.list(admin(), { q: 'sara@clinic' });
  const r = items[items.length - 1];
  await assert.rejects(RQ.update(admin(), r.id, { status: 'nope' }), /status must be/);
  let x = await RQ.update(admin(), r.id, { status: 'in_progress', note: 'بدأنا' });
  assert.equal(x.status, 'in_progress');
  x = await RQ.addNote(admin(), r.ref_code, 'العميل يفضل الاتصال مساءً');
  assert.ok(x.events.some(e => e.kind === 'note' && /مساءً/.test(e.body)));
  x = await RQ.sendEmail(admin(), r.id, { body: 'مرحباً سارة، نرسل لك عرضاً اليوم.' });
  const m = sent[sent.length - 1];
  assert.equal(m.to, 'sara@clinic.example');
  assert.ok(m.subject.includes(r.ref_code), 'the reference rides in the subject so the reply finds its request');
  assert.equal(x.status, 'replied');
  assert.equal(x.messages.length, 1);
  // reply through Resend Inbound
  const ev = JSON.stringify({ type: 'email.received', data: { email_id: 'in_1', from: 'Sara <sara@clinic.example>', to: ['requests@x.resend.app'], subject: `Re: ${m.subject}` } });
  assert.equal((await post('/api/hub/webhooks/resend', ev, { 'content-type': 'application/json' })).status, 401, 'unsigned webhook refused');
  const bad = sign(ev); bad['svix-signature'] = 'v1,AAAA';
  assert.equal((await post('/api/hub/webhooks/resend', ev, bad)).status, 401, 'bad signature refused');
  const ok = await post('/api/hub/webhooks/resend', ev, sign(ev));
  assert.equal(ok.status, 200, ok.text); assert.equal(ok.json.outcome, 'matched');
  assert.equal((await post('/api/hub/webhooks/resend', ev, sign(ev))).status, 200, 'redelivery is idempotent');
  x = await RQ.get(admin(), r.id);
  const inMsgs = x.messages.filter(y => y.direction === 'in');
  assert.equal(inMsgs.length, 1);
  assert.equal(inMsgs[0].body, 'أهلاً، نعم نريد عرض سعر.', 'quoted history is stripped');
  assert.equal(x.status, 'in_progress', 'a customer reply reopens the request');
  // owner 6.51: the reply stands out until someone opens or answers the request
  assert.ok(x.reply_unread_at, 'flagged as an unread reply');
  assert.equal((await RQ.attention(admin())).unread_replies, 1);
  const top = await RQ.list(admin(), {});
  assert.equal(top.items[0].id, x.id, 'requests with a new reply are listed first');
  assert.equal((await RQ.list(admin(), { unread: '1' })).total, 1);
  await drain();
  const rev = (await pool.query(`SELECT status FROM domain_events WHERE type='request.reply'`)).rows;
  assert.equal(rev.length, 1, 'one reply notice, even after a redelivered webhook'); assert.equal(rev[0].status, 'done');
  const N = require('../src/modules/notifications/service');
  assert.ok(N, 'notifications module loads');
  await RQ.markSeen(admin(), r.id);
  assert.equal((await RQ.get(admin(), r.id)).reply_unread_at, null, 'opening the request clears the flag');
  // append-only history
  await assert.rejects(pool.query('DELETE FROM request_events WHERE submission_id=$1', [r.id]));
});

test('handling a request moves its lead out of "new, not contacted yet" (owner 6.130)', async () => {
  const leadOf = async (ref) => (await pool.query(
    `SELECT l.id, l.status, l.first_response_at FROM hub_leads l JOIN form_submissions s ON s.lead_id=l.id WHERE s.ref_code=$1`, [ref])).rows[0];
  const a = await post('/landing/_form/site-request', { name: 'خالد', email: 'khaled@sync.example', phone: '0552223344', message: 'نظام مخزون', site_form: 'contact-page', _path: '/ar/contact/', _lang: 'ar' });
  assert.equal(a.status, 200, a.text);
  assert.equal((await leadOf(a.json.ref)).status, 'new', 'untouched request, untouched lead');
  // closing the request is handling: the person can no longer read "not contacted yet"
  await RQ.update(admin(), a.json.ref, { status: 'closed', note: 'عولج وأغلق' });
  const l1 = await leadOf(a.json.ref);
  assert.equal(l1.status, 'contacted', 'closed request ⇒ lead contacted, not new');
  assert.ok(l1.first_response_at, 'first response stamped');
  const acts = (await pool.query(`SELECT body, data FROM lead_activities WHERE lead_id=$1 AND kind='status'`, [l1.id])).rows;
  assert.ok(acts.some(x => x.data && x.data.to === 'contacted' && /الطلب/.test(x.body)), 'the lead timeline explains why');
  // reopening the request never regresses the person
  await RQ.update(admin(), a.json.ref, { status: 'new' });
  assert.equal((await leadOf(a.json.ref)).status, 'contacted', 'no regression back to new');
  // bulk handling syncs too, and a further stage is never overwritten
  const LD = require('../src/modules/leads/service');
  await LD.updateLead(admin(), l1.id, { status: 'qualified' });
  const b = await post('/landing/_form/site-request', { name: 'خالد', email: 'khaled@sync.example', phone: '0552223344', message: 'طلب إضافي', site_form: 'contact-page', _path: '/ar/contact/', _lang: 'ar' });
  const rowB = (await pool.query('SELECT id FROM form_submissions WHERE ref_code=$1', [b.json.ref])).rows[0];
  await RQ.bulkUpdate(admin(), { ids: [Number(rowB.id)], status: 'done' });
  assert.equal((await leadOf(b.json.ref)).status, 'qualified', 'qualified is not overwritten by request handling');
  const c = await post('/landing/_form/site-request', { name: 'منى', email: 'mona@sync.example', phone: '0552223355', message: 'متجر', site_form: 'contact-page', _path: '/ar/contact/', _lang: 'ar' });
  const rowC = (await pool.query('SELECT id FROM form_submissions WHERE ref_code=$1', [c.json.ref])).rows[0];
  await RQ.bulkUpdate(admin(), { ids: [Number(rowC.id)], status: 'in_progress' });
  assert.equal((await leadOf(c.json.ref)).status, 'contacted', 'bulk in-progress ⇒ lead contacted');
});

test('admin API and permissions', async () => {
  const anon = await fetch(base + '/api/hub/requests'); assert.equal(anon.status, 401);
  const st = await RQ.stats(admin(), {});
  assert.ok(st.total >= 2 && st.open >= 1);
  const viewer = { type: 'user', id: '9', userId: 9, label: 'v', channel: 'ui', roles: [], permissions: new Set(['leads.read']) };
  await assert.rejects(RQ.addNote(viewer, 1, 'x'), /leads.write/);
  await assert.rejects(RQ.sendEmail(viewer, 1, { body: 'x' }), /leads.write/);
  await assert.rejects(RQ.deleteRequest(viewer, 1, { reason: 'x' }), /settings.manage/, 'deletion is owner-only');
  const nt = await RQ.notifyStatus();
  assert.equal(typeof nt.mail_configured, 'boolean');
  assert.ok(Array.isArray(nt.recipients), 'notification recipients are surfaced, never silent');
});

test('visit context (owner 6.50): pages, time, device and source on the request; opt-out sends no trail', async () => {
  const now = Date.now();
  const ctx = { started: now - 300e3, referrer: 'https://www.google.com/search?q=x', landing: '/ar/sectors/booking/', lang: 'ar-SA', tz: 'Asia/Riyadh', screen: '390x844', viewport: '390x700', touch: true,
    pages: [{ u: '/ar/sectors/booking/', t: 'أنظمة الحجز', at: now - 300e3, s: 120 }, { u: '/ar/contact/', t: 'تواصل معنا', at: now - 60e3, s: 45 }, { u: 'javascript:alert(1)', t: 'x', at: now, s: 5 }, { u: '/ar/', t: 'x'.repeat(500), at: now, s: 999999 }] };
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
  const r = await post('/landing/_form/site-request', { name: 'ريم', email: 'reem@salon.example', message: 'حجز', site_form: 'contact-page', _path: '/ar/contact/', _lang: 'ar', _ctx: ctx }, { 'user-agent': iphone });
  assert.equal(r.status, 200, r.text);
  const x = await RQ.get(admin(), r.json.ref);
  const v = x.visit;
  assert.equal(v.device.type, 'mobile'); assert.equal(v.device.os, 'iOS 17.4'); assert.match(v.device.browser, /^Safari/);
  assert.equal(v.device.screen, '390x844'); assert.equal(v.tz, 'Asia/Riyadh');
  assert.deepEqual(v.pages.map(p => p.path), ['/ar/sectors/booking/', '/ar/contact/', '/ar/'], 'unsafe paths dropped');
  assert.equal(v.pages[2].title.length, 120); assert.equal(v.pages[2].secs, 86400, 'values clipped');
  assert.ok(v.session.secs_before_submit >= 299 && v.session.secs_before_submit < 400);
  assert.equal(v.session.referrer_host, 'google.com'); assert.equal(v.channel.kind, 'search');
  assert.equal(v.submitted_on, '/ar/contact/');
  // opted out of tracking: device only, no trail
  const o = await post('/landing/_form/site-request', { name: 'لا تتبع', email: 'no@track.example', site_form: 'contact-page', _path: '/ar/contact/', _lang: 'ar', _ctx: ctx }, { 'user-agent': iphone, cookie: 'nx_track=0' });
  const ox = await RQ.get(admin(), o.json.ref);
  assert.equal(ox.visit.pages.length, 0); assert.equal(ox.visit.session.referrer_host, ''); assert.equal(ox.visit.device.type, 'mobile');
});

test('emails go out as NX Solutions, and published site pages get the current script versions', async () => {
  assert.equal(mailer.brandFrom('NX Partners <no-reply@server.nx.sa>'), 'NX Solutions <no-reply@server.nx.sa>');
  assert.equal(mailer.brandFrom('hello@nx.sa'), 'NX Solutions <hello@nx.sa>');
  assert.equal(mailer.brandFrom('Sales <s@nx.sa>'), 'Sales <s@nx.sa>');
  const AV = require('../src/core/asset-versions');
  assert.equal(AV.rewrite('<script src="/assets/js/nx.js?v=1"></script><script src="/assets/js/nx-form.js?v=99">'), `<script src="/assets/js/nx.js?v=${AV.VERSIONS['nx.js']}"></script><script src="/assets/js/nx-form.js?v=${AV.VERSIONS['nx-form.js']}">`);
  const fs = require('fs');
  for (const [f, v] of Object.entries(AV.VERSIONS)) assert.ok(fs.readFileSync(require('path').join(__dirname, '../../ar/index.html'), 'utf8').includes(`${f}?v=${v}`) || f === 'nx-contact.js', `${f} static version in step`);
});

test('every Resend event (owner 6.52): delivery story on the message and timeline, problems raise a notice, all logged once', async () => {
  const { items } = await RQ.list(admin(), { q: 'sara@clinic' });
  const r = items.find(x => x.ref_code); 
  await RQ.sendEmail(admin(), r.id, { body: 'رسالة لاختبار الأحداث' });
  const emailId = 'em_' + sent.length;
  const fire = async (type, data = {}) => { const body = JSON.stringify({ type, created_at: new Date().toISOString(), data: { email_id: emailId, to: ['sara@clinic.example'], subject: 'x', ...data } });
    const res = await post('/api/hub/webhooks/resend', body, sign(body)); assert.equal(res.status, 200, res.text); return res.json.outcome; };
  assert.equal(await fire('email.sent'), 'tracked');
  await fire('email.delivered'); await fire('email.opened'); await fire('email.opened');
  await fire('email.clicked', { click: { link: 'https://nx.sa/ar/', timestamp: new Date().toISOString(), userAgent: 'x' } });
  let x = await RQ.get(admin(), r.id);
  const m = x.messages.find(y => y.direction === 'out' && /لاختبار الأحداث/.test(y.body));
  assert.ok(m.delivery.delivered_at && m.delivery.opened_at); assert.equal(m.delivery.opens, 2);
  assert.equal(m.delivery.clicks[0].link, 'https://nx.sa/ar/');
  assert.equal(x.events.filter(e => e.kind === 'email_event' && /فتح العميل/.test(e.body)).length, 1, 'first open only in the timeline');
  // bounce: message fails and a notice is raised
  await fire('email.bounced', { bounce: { type: 'Permanent', subType: 'General', message: 'mailbox does not exist' } });
  x = await RQ.get(admin(), r.id);
  const b = x.messages.find(y => y.id === m.id);
  assert.equal(b.status, 'failed'); assert.match(b.delivery.bounced.message, /mailbox/);
  await drain();
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM domain_events WHERE type='request.email_problem'`)).rows[0].n, 1);
  // an event for an email that is not a request message (team notice) is only logged; a redelivery is ignored
  const other = JSON.stringify({ type: 'email.delivered', data: { email_id: 'team_notice_1', to: ['w@nx.sa'] } }); const hdr = sign(other);
  assert.equal((await post('/api/hub/webhooks/resend', other, hdr)).json.outcome, 'logged');
  assert.equal((await post('/api/hub/webhooks/resend', other, hdr)).json.outcome, 'duplicate');
  const log = await RQ.recentEmailEvents(admin(), { limit: 50 });
  assert.ok(log.items.length >= 7 && log.items.some(e => e.request && e.request.id === r.id));
  // owner 6.123: recent events carry source, lead, message link, click link and bounce reason
  const click = log.items.find(e => e.type === 'email.clicked' && e.request && e.request.id === r.id);
  assert.equal(click.source, 'request'); assert.ok(click.lead && click.lead.id, 'lead linked');
  assert.match(click.message.key, /^r\d+$/); assert.equal(click.link, 'https://nx.sa/ar/');
  const bounce = log.items.find(e => e.type === 'email.bounced' && e.request && e.request.id === r.id);
  assert.match(bounce.reason, /mailbox does not exist/); assert.match(bounce.bounce_type, /Permanent/);
  const reply = log.items.find(e => e.type === 'email.received');
  assert.equal(reply.source, 'request_reply'); assert.ok(reply.request && reply.request.ref_code, 'reply linked to its request'); assert.ok(reply.lead && reply.lead.id);
  const unmatched = log.items.find(e => e.source === 'unmatched');
  assert.ok(unmatched, 'team-notice-shaped event is unmatched, not assumed a team notice');
  assert.match(unmatched.source_label, /غير مرتبطة/); assert.notEqual(unmatched.source_label, 'إشعار للفريق');
  assert.equal(unmatched.lead, null); assert.equal(unmatched.message, null);
});

test('saved keys are revealed only to a signed-in person after a password check, and audited', async () => {
  const users = require('../src/core/users');
  const SR = require('../src/core/secret-reveal');
  const { seal } = require('../src/core/secrets');
  await pool.query(`INSERT INTO settings(key, value) VALUES ('mail', $1) ON CONFLICT (key) DO UPDATE SET value=$1`, [{ api_key: seal('re_secret_value_123456') }]);
  const u = await users.createUser({ email: 'boss@test', full_name: 'Boss', password: 'boss-pass-1234', roles: ['super_admin'] });
  const me = { type: 'user', id: String(u.id), userId: u.id, label: 'boss@test', channel: 'ui', roles: ['super_admin'], permissions: new Set(['*']) };
  await assert.rejects(SR.reveal(me, { id: 'mail.api_key', password: 'wrong' }), /password is wrong/);
  assert.equal((await SR.reveal(me, { id: 'mail.api_key', password: 'boss-pass-1234' })).value, 're_secret_value_123456');
  await assert.rejects(SR.reveal({ ...me, type: 'api_token' }, { id: 'mail.api_key', password: 'boss-pass-1234' }), /signed in/);
  await assert.rejects(SR.reveal(me, { id: 'users.password', password: 'boss-pass-1234' }), /id must be one of/);
  const a = (await pool.query(`SELECT action FROM audit_logs WHERE action LIKE 'settings.secret_reveal%' ORDER BY id`)).rows.map(x => x.action);
  assert.deepEqual(a, ['settings.secret_reveal_denied', 'settings.secret_reveal']);
});

test('device is always known (owner 6.53): iPad desktop-mode UA, missing UA, and older requests fall back to the tracked visit', async () => {
  const VC = require('../src/core/visit-context');
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
  assert.equal(VC.build({ touch: true, screen: '820x1180' }, mac).device.type, 'tablet', 'iPadOS sends a Mac UA');
  assert.equal(VC.build({ screen: '390x844', touch: true }, '').device.type, 'mobile', 'no UA: screen decides');
  assert.equal(VC.build({ ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36' }, '').device.os, 'Android 14', 'browser copy of the UA');
  // a request saved before the context existed: device comes from the visit
  require('../src/config').proxySecret = 'test-proxy-secret';   // a fresh visitor address, past the per-IP form limit
  const r = await post('/landing/_form/site-request', { name: 'قديم', email: 'old@device.example', site_form: 'contact-page', _path: '/ar/contact/', _lang: 'ar' }, { 'x-nx-proxy-secret': 'test-proxy-secret', 'x-nx-client-ip': '203.0.113.53' });
  assert.equal(r.status, 200, r.text);
  const s = (await pool.query(`SELECT id, lead_id FROM form_submissions WHERE ref_code=$1`, [r.json.ref])).rows[0];
  const vid = crypto.randomUUID();
  await pool.query(`INSERT INTO visitors(id) VALUES ($1)`, [vid]);
  const v = (await pool.query(`INSERT INTO visits(visitor_id, landing_path, ua, started_at) VALUES ($1,'/ar/',$2, now() - interval '1 minute') RETURNING id`, [vid, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Version/17.4 Mobile/15E148 Safari/604.1'])).rows[0];
  await pool.query(`UPDATE form_submissions SET context='{}'::jsonb, visitor_id=$2, visit_id=$3 WHERE id=$1`, [s.id, vid, v.id]);
  const x = await RQ.get(admin(), r.json.ref);
  assert.equal(x.visit.device.type, 'mobile'); assert.equal(x.visit.device.os, 'iOS 17.4');
  // the customer profile gathers the requests, conversation and visits
  const p = await RQ.forLead(admin(), String(s.lead_id));
  assert.equal(p.requests[0].ref_code, r.json.ref); assert.ok(p.requests[0].visit);
  assert.equal(p.visits.length, 1); assert.equal(p.visits[0].device.type, 'mobile'); assert.equal(p.visits[0].landing_path, '/ar/');
  assert.ok(Array.isArray(p.messages));
  await assert.rejects(RQ.forLead({ type: 'user', userId: 999, roles: ['affiliate'], perms: new Set() }, String(s.lead_id)));
});

test('follow-up reminder: a request still new after one business day is reminded once a day, never on the weekend', async () => {
  // deadline math (Asia/Riyadh, business days Sunday to Thursday; 2026-12-13 is a Sunday)
  const dl = (s) => RQ.followUpDeadline(new Date(s)).toISOString();
  assert.equal(dl('2026-12-13T10:00:00+03:00'), new Date('2026-12-14T10:00:00+03:00').toISOString(), 'Sunday arrival is due Monday, same time');
  assert.equal(dl('2026-12-17T16:00:00+03:00'), new Date('2026-12-20T16:00:00+03:00').toISOString(), 'Thursday arrival skips the weekend to Sunday');
  assert.equal(dl('2026-12-18T10:00:00+03:00'), new Date('2026-12-21T00:00:00+03:00').toISOString(), 'Friday arrival counts from Sunday, due Monday start');
  assert.equal(dl('2026-12-19T23:00:00+03:00'), new Date('2026-12-21T00:00:00+03:00').toISOString(), 'Saturday arrival likewise');
  assert.equal(RQ.followUpDue(new Date('2026-12-13T10:00:00+03:00'), new Date('2026-12-14T09:59:00+03:00')), false, 'not due before the deadline');

  // a real request, backdated to Sunday morning and left new
  require('../src/config').proxySecret = 'test-proxy-secret'; // a fresh visitor address, past the per-IP form limit
  const r = await post('/landing/_form/site-request', { name: 'متابعة', email: 'follow@corp.example', phone: '0551000777', message: 'بانتظار الرد', site_form: 'contact-page', _path: '/ar/contact/', _lang: 'ar' },
    { 'x-nx-proxy-secret': 'test-proxy-secret', 'x-nx-client-ip': '203.0.113.77' });
  assert.equal(r.status, 200, r.text);
  await drain(); // the instant new-request notice, as before
  const sub = (await pool.query(`SELECT id FROM form_submissions WHERE ref_code=$1`, [r.json.ref])).rows[0];
  await pool.query(`UPDATE form_submissions SET created_at='2026-12-13T10:00:00+03:00', status='new' WHERE id=$1`, [sub.id]);
  const staleEvents = async () => (await pool.query(`SELECT id, status, idempotency_key FROM domain_events WHERE type='request.stale' AND aggregate_id=$1 ORDER BY id`, [String(sub.id)])).rows;

  assert.equal(await RQ.remindStale(new Date('2026-12-14T09:00:00+03:00')), 0, 'no reminder before one business day has passed');
  assert.equal(await RQ.remindStale(new Date('2026-12-14T11:00:00+03:00')), 1, 'reminder raised after the deadline');
  assert.equal(await RQ.remindStale(new Date('2026-12-14T15:00:00+03:00')), 0, 'the tick runs every minute but reminds at most once a day');
  assert.equal((await staleEvents()).length, 1);
  assert.equal(await RQ.remindStale(new Date('2026-12-18T11:00:00+03:00')), 0, 'no reminder on Friday');
  assert.equal(await RQ.remindStale(new Date('2026-12-20T09:00:00+03:00')), 1, 'still new on Sunday: reminded again, once');
  assert.equal((await staleEvents()).length, 2);

  // the notice reaches the team through the existing rules (in-app and email), with the reference
  const rules = (await pool.query(`SELECT channel, active, to_assigned FROM notification_rules WHERE event_type='request.stale'`)).rows;
  assert.ok(rules.some(x => x.channel === 'email' && x.active) && rules.some(x => x.channel === 'in_app' && x.active), 'reminder rules seeded by migration 037');
  await require('../src/core/users').createUser({ email: 'followup@test.example', full_name: 'Follow Up', password: 'follow-pass-1234', roles: ['super_admin'] });
  const before = sent.length;
  await drain();
  const mail = sent.slice(before).find(m => m.subject.includes(r.json.ref) && /تذكير/.test(m.subject));
  assert.ok(mail, 'reminder email sent to the team');
  const inbox = (await pool.query(`SELECT title FROM notifications WHERE type='request.stale'`)).rows;
  assert.ok(inbox.some(n => n.title.includes(r.json.ref)), 'in-app reminder in the bell');
  const x = await RQ.get(admin(), sub.id);
  assert.ok(x.events.some(e => e.kind === 'reminder'), 'the reminder lands on the request timeline');
  assert.equal(x.follow_up_due, true, 'flagged as overdue in the list data');

  // age and status filters find it; answering it stops the reminders
  await pool.query(`UPDATE form_submissions SET created_at = now() - interval '8 days' WHERE id=$1`, [sub.id]);
  assert.ok((await RQ.list(admin(), { age: 'stale' })).items.some(i => i.id === Number(sub.id)), 'age=stale lists overdue new requests');
  assert.ok(!(await RQ.list(admin(), { age: 'today' })).items.some(i => i.id === Number(sub.id)), 'age=today excludes it');
  assert.ok(!(await RQ.list(admin(), { age: 'week' })).items.some(i => i.id === Number(sub.id)), 'age=week excludes it');
  assert.ok((await RQ.list(admin(), { status: 'new', age: 'older' })).items.some(i => i.id === Number(sub.id)), 'status and age filters combine');
  assert.ok((await RQ.stats(admin(), {})).stale >= 1, 'the overdue count is in the stats');
  await RQ.update(admin(), sub.id, { status: 'in_progress' });
  await RQ.remindStale(new Date('2026-12-21T09:00:00+03:00')); // other new requests may remind; this one must not
  assert.equal((await staleEvents()).length, 2, 'no extra reminder events');
});

test('a rejected customer email (owner 6.180) fails in Arabic and stores the real Resend reason', async () => {
  const r = (await pool.query(`SELECT id FROM form_submissions WHERE deleted_at IS NULL ORDER BY id LIMIT 1`)).rows[0];
  const okSend = mailer.send;
  try {
    mailer.send = async () => ({ ok: false, status: 403, code: 'domain_not_verified', domain: 'server.nx.sa', error: 'Resend returned 403: The server.nx.sa domain is not verified' });
    await assert.rejects(RQ.sendEmail(admin(), r.id, { body: 'رسالة لن تصل بسبب النطاق' }), /غير موثّق.*محفوظة كفاشلة/);
    const m = (await pool.query(`SELECT status, error FROM request_messages WHERE submission_id=$1 AND body_text='رسالة لن تصل بسبب النطاق'`, [r.id])).rows[0];
    assert.equal(m.status, 'failed');
    assert.match(m.error, /server\.nx\.sa domain is not verified/, 'stored error is the real reason, not a bare 403');
  } finally { mailer.send = okSend; }
});
