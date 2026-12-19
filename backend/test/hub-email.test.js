'use strict';
/* Email center (owner 6.55): single, segment and all sends in the branded template, outbox delivery,
 * unsubscribe (link + one-click + complaint), every Resend event on the message, stats and detail. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

let pool, server, base, EM, events, mailer;
const sent = [];
const SECRET = 'whsec_' + Buffer.from('another-very-secret-signing-key-1').toString('base64');
const drain = async () => { while (await events.runOnce(pool)) { /* until empty */ } };
const admin = () => require('../src/core/actor').systemActor('tester');
function sign(body) {
  const id = 'msg_' + crypto.randomBytes(6).toString('hex'); const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', Buffer.from(SECRET.slice(6), 'base64')).update(`${id}.${ts}.${body}`).digest('base64');
  return { 'svix-id': id, 'svix-timestamp': String(ts), 'svix-signature': `v1,${sig}`, 'content-type': 'application/json' };
}
const hook = (type, emailId, extra = {}) => { const b = JSON.stringify({ type, created_at: new Date().toISOString(), data: { email_id: emailId, to: ['x@y.example'], subject: 's', ...extra } });
  return fetch(base + '/api/hub/webhooks/resend', { method: 'POST', headers: sign(b), body: b }); };

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  mailer = require('../src/services/mailer');
  mailer.send = async (m) => { sent.push(m); return { ok: true, id: 'em_' + sent.length }; };
  process.env.RESEND_INBOUND_SECRET = SECRET;
  events = require('../src/core/events');
  EM = require('../src/modules/email/service');
  server = require('../src/app').listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const ins = (ref, name, email, status, extra = '') => pool.query(`INSERT INTO hub_leads(ref_code, source, status, name, email, created_by${extra ? ', ' + extra.split('=')[0] : ''}) VALUES ($1,'form',$2,$3,$4,'test'${extra ? ', ' + extra.split('=')[1] : ''}) RETURNING id`, [ref, status, name, email]);
  await ins('NX-L-AAAAA1', 'سارة', 'sara@clinic.example', 'new');
  await ins('NX-L-AAAAA2', 'محمد', 'm@corp.example', 'qualified');
  await ins('NX-L-AAAAA3', 'بدون بريد', null, 'new');
  await ins('NX-L-AAAAA4', 'ألغى', 'gone@corp.example', 'new', 'email_opt_out_at=now()');
  await ins('NX-L-AAAAA5', 'مزعج', 'spam@x.example', 'spam');
});
test.after(async () => { delete process.env.RESEND_INBOUND_SECRET; server.close(); await pool.end(); await H.dropDb(); });

test('one customer gets the branded email at once; a segment goes through the outbox and skips who unsubscribed', async () => {
  const a = await EM.audience(admin(), { kind: 'all' });
  assert.equal(a.count, 2, 'no email, unsubscribed and spam are left out'); assert.equal(a.opted_out, 1);
  assert.equal((await EM.audience(admin(), { kind: 'segment', statuses: 'qualified' })).count, 1);
  const one = await EM.compose(admin(), { kind: 'single', lead_id: 1, subject: 'عرضك جاهز', body: 'مرحباً {{name}}،\n\nأرفقنا لك العرض.' });
  assert.equal(one.stats.sent, 1); assert.equal(sent.length, 1);
  assert.match(sent[0].html, /linear-gradient\(135deg,#0B2545/, 'same frame as the team notices');
  assert.match(sent[0].html, /مرحباً سارة،/); assert.doesNotMatch(sent[0].html, /إلغاء الاشتراك/, 'a personal email has no unsubscribe link');
  const all = await EM.compose(admin(), { kind: 'all', subject: 'جديد NX', body: 'أهلاً {{name}}', cta: { url: 'https://nx.sa/ar/', label: 'زر الموقع' } });
  assert.equal(all.recipients, 2); assert.equal(sent.length, 1, 'bulk waits for the outbox');
  await pool.query(`UPDATE hub_leads SET email_opt_out_at=now() WHERE id=2`);   // unsubscribes before delivery
  await drain();
  const c = await EM.campaign(admin(), all.id);
  assert.equal(c.stats.sent, 1); assert.equal(c.stats.skipped, 1); assert.equal(c.status, 'sent');
  const last = sent[sent.length - 1];
  assert.match(last.html, /إلغاء الاشتراك/); assert.match(last.html, /زر الموقع/);
  assert.match(last.headers['List-Unsubscribe'], /\/t\/u\/1\./); assert.equal(last.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  await assert.rejects(EM.compose(admin(), { kind: 'single', lead_id: 3, subject: 'x', body: 'y' }), /no email/);
  await assert.rejects(EM.compose(admin(), { kind: 'all', subject: 'x', body: 'y', cta: { url: 'javascript:alert(1)' } }), /https/);
});

test('every Resend event lands on the email; a complaint unsubscribes; stats and the message page show it', async () => {
  const e1 = (await pool.query(`SELECT id, provider_id FROM outbound_emails WHERE lead_id=1 AND campaign_id=1`)).rows[0];
  for (const t of ['email.sent', 'email.delivered', 'email.opened', 'email.opened']) assert.equal((await hook(t, e1.provider_id)).status, 200);
  await hook('email.clicked', e1.provider_id, { click: { link: 'https://nx.sa/ar/', timestamp: new Date().toISOString(), userAgent: 'Mozilla' } });
  await hook('email.complained', e1.provider_id);
  const m = await EM.message(admin(), `e${e1.id}`);
  assert.equal(m.delivery.opens, 2); assert.ok(m.delivery.delivered_at); assert.equal(m.delivery.clicks[0].link, 'https://nx.sa/ar/');
  assert.deepEqual(m.events.map(e => e.type), ['email.sent', 'email.delivered', 'email.opened', 'email.opened', 'email.clicked', 'email.complained']);
  assert.equal(m.lead.name, 'سارة'); assert.ok(m.lead.unsubscribed_at, 'complaint = unsubscribe');
  const o = await EM.overview(admin(), {});
  assert.equal(o.totals.sent, 2); assert.equal(o.totals.opened, 1); assert.equal(o.totals.clicked, 1); assert.equal(o.totals.complained, 1);
  const l = await EM.list(admin(), { state: 'opened' }); assert.equal(l.total, 1);
  const h = await EM.html(admin(), `e${e1.id}`); assert.match(h, /عرضك جاهز/);
});

test('unsubscribe link: GET asks, POST records (and one-click works), bad tokens fail', async () => {
  await pool.query(`UPDATE hub_leads SET email_opt_out_at=NULL WHERE id=2`);
  const tok = EM.unsubToken(2);
  const g = await fetch(`${base}/t/u/${tok}`); assert.equal(g.status, 200); assert.match(await g.text(), /<form method="post">/);
  assert.equal((await pool.query('SELECT email_opt_out_at FROM hub_leads WHERE id=2')).rows[0].email_opt_out_at, null, 'GET changes nothing');
  const p = await fetch(`${base}/t/u/${tok}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' });
  assert.equal(p.status, 200); assert.ok((await pool.query('SELECT email_opt_out_at FROM hub_leads WHERE id=2')).rows[0].email_opt_out_at);
  const bad = await fetch(`${base}/t/u/2.${'A'.repeat(24)}`, { method: 'POST' }); assert.equal(bad.status, 400);
  assert.equal(EM.leadOfToken('1.' + EM.unsubToken(2).split('.')[1]), null, 'a token is bound to its customer');
});

test('a reply to a lead-page email with no request lands on the lead, timeline and notification', async () => {
  mailer.getReceived = async () => ({ text: 'شكراً، العرض مناسب ونبدأ الأسبوع القادم.\n\nOn Thu, NX wrote:\n> عرضك جاهز' });
  const b = JSON.stringify({ type: 'email.received', data: { email_id: 'in_lead_1', from: 'Sara <sara@clinic.example>', to: ['requests@x.resend.app'], subject: 'Re: عرضك جاهز' } });
  const r = await fetch(base + '/api/hub/webhooks/resend', { method: 'POST', headers: sign(b), body: b });
  assert.equal(r.status, 200);
  const lm = (await pool.query(`SELECT lead_id, body_text FROM lead_messages WHERE provider_id='in_lead_1'`)).rows;
  assert.equal(lm.length, 1); assert.equal(Number(lm[0].lead_id), 1);
  assert.match(lm[0].body_text, /العرض مناسب/); assert.doesNotMatch(lm[0].body_text, /عرضك جاهز/, 'quoted history stripped');
  assert.ok((await pool.query(`SELECT 1 FROM lead_activities WHERE lead_id=1 AND body LIKE 'رد بالبريد%'`)).rows.length, 'lead timeline activity');
  assert.ok((await pool.query(`SELECT 1 FROM domain_events WHERE type='lead.reply'`)).rows.length, 'lead.reply notification event');
  const prof = await require('../src/modules/requests/service').forLead(admin(), '1');
  assert.ok(prof.messages.some(m => m.direction === 'in' && /العرض مناسب/.test(m.body || '')), 'shown in lead/customer correspondence');
  // duplicate webhook delivery does not duplicate the reply
  const b2 = JSON.stringify({ type: 'email.received', data: { email_id: 'in_lead_1', from: 'sara@clinic.example', to: ['requests@x.resend.app'], subject: 'Re: عرضك جاهز' } });
  await fetch(base + '/api/hub/webhooks/resend', { method: 'POST', headers: sign(b2), body: b2 });
  assert.equal(Number((await pool.query(`SELECT count(*) FROM lead_messages WHERE provider_id='in_lead_1'`)).rows[0].count), 1);
});

test('a bounced lead email raises a lead problem notice and timeline note', async () => {
  await EM.compose(admin(), { kind: 'single', lead_id: 2, subject: 'متابعة', body: 'أهلاً محمد' });
  const e = (await pool.query(`SELECT id, provider_id FROM outbound_emails WHERE lead_id=2 AND provider_id IS NOT NULL ORDER BY id DESC LIMIT 1`)).rows[0];
  await hook('email.bounced', e.provider_id, { bounce: { type: 'Permanent', subType: 'General', message: 'mailbox not found' } });
  assert.ok((await pool.query(`SELECT 1 FROM domain_events WHERE type='lead.email_problem'`)).rows.length);
  assert.ok((await pool.query(`SELECT 1 FROM lead_activities WHERE lead_id=2 AND body LIKE '%الرسالة%'`)).rows.length);
});
