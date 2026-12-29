'use strict';
/* Email center (owner 6.55): single, segment and all sends in the branded template, outbox delivery,
 * unsubscribe (link + one-click + complaint), every Resend event on the message, stats and detail.
 * Owner 6.123: delayed/suppressed/scheduled in KPIs, filters and campaign stats; replies count
 * lead_messages too; first delivered/opened/clicked on the lead timeline; enriched recent events. */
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

test('all-events gaps (owner 6.123): delayed/suppressed/scheduled KPIs, filters and campaign stats; replies include lead replies', async () => {
  await pool.query(`UPDATE hub_leads SET email_opt_out_at=NULL WHERE id IN (1,2)`);
  await pool.query(`DELETE FROM email_optouts`);   // opt-out is per address now (6.126)
  const camp = await EM.compose(admin(), { kind: 'all', subject: 'حملة الأحداث', body: 'أهلاً {{name}}' });
  await drain();
  const rows = (await pool.query(`SELECT id, lead_id, provider_id FROM outbound_emails WHERE campaign_id=$1 ORDER BY lead_id`, [camp.id])).rows;
  assert.equal(rows.length, 2);
  await hook('email.scheduled', rows[0].provider_id);
  await hook('email.delivery_delayed', rows[0].provider_id);
  await hook('email.delivered', rows[0].provider_id);
  await hook('email.suppressed', rows[1].provider_id);
  const c = await EM.campaign(admin(), camp.id);
  assert.equal(c.stats.scheduled, 1); assert.equal(c.stats.delayed, 1); assert.equal(c.stats.suppressed, 1);
  assert.equal(c.stats.delivered, 1); assert.equal(c.stats.failed, 1, 'suppressed counts as failed too');
  const listed = (await EM.campaigns(admin())).items.find(x => x.id === camp.id);
  assert.equal(listed.stats.delayed, 1); assert.equal(listed.stats.suppressed, 1); assert.equal(listed.stats.scheduled, 1);
  const o = await EM.overview(admin(), {});
  assert.ok(o.totals.delayed >= 1 && o.totals.suppressed >= 1 && o.totals.scheduled >= 1, 'overview KPIs cover every event type');
  assert.equal(o.totals.replies, 1, 'the lead-only reply (lead_messages) is counted, not only request replies');
  for (const state of ['delivered', 'delayed', 'suppressed', 'scheduled']) {
    const l = await EM.list(admin(), { state });
    assert.ok(l.total >= 1 && l.items.some(m => m.id === Number(rows[state === 'suppressed' ? 1 : 0].id)), `filter ${state} finds the message`);
  }
});

test('first delivered/opened/clicked land once on the lead timeline; recent events are enriched (owner 6.123)', async () => {
  const one = await EM.compose(admin(), { kind: 'single', lead_id: 1, subject: 'عرض ثانٍ', body: 'مرحباً سارة' });
  const e = (await pool.query(`SELECT id, provider_id FROM outbound_emails WHERE id=$1`, [one.single])).rows[0];
  for (const t of ['email.delivered', 'email.delivered', 'email.opened', 'email.opened']) await hook(t, e.provider_id);
  await hook('email.clicked', e.provider_id, { click: { link: 'https://nx.sa/ar/pricing/', timestamp: new Date().toISOString(), userAgent: 'Mozilla' } });
  await hook('email.clicked', e.provider_id, { click: { link: 'https://nx.sa/en/', timestamp: new Date().toISOString(), userAgent: 'Mozilla' } });
  const acts = (await pool.query(`SELECT body, data FROM lead_activities WHERE lead_id=1 AND data->>'outbound_id'=$1 ORDER BY id`, [String(e.id)])).rows;
  assert.deepEqual(acts.map(a => a.data.email_event), ['email.delivered', 'email.opened', 'email.clicked'], 'each first time once, repeats and second links do not duplicate');
  assert.match(acts[0].body, /عرض ثانٍ/, 'subject keeps several emails apart');
  assert.match(acts[2].body, /nx\.sa\/ar\/pricing/, 'first clicked link is on the timeline');
  // recent events: source, lead, message key and click link; unmatched is honest, not "team notice"
  await hook('email.delivered', 'not_a_hub_email_1');
  const RQ = require('../src/modules/requests/service');
  const log = await RQ.recentEmailEvents(admin(), { limit: 50 });
  const click = log.items.find(x => x.type === 'email.clicked' && x.outbound && x.outbound.id === Number(e.id));
  assert.equal(click.source, 'email_center'); assert.equal(click.lead.id, 1); assert.equal(click.message.key, `e${e.id}`);
  assert.equal(click.link, 'https://nx.sa/en/');
  const campEv = log.items.find(x => x.type === 'email.suppressed');
  assert.equal(campEv.source, 'campaign'); assert.ok(campEv.campaign && campEv.campaign.name); assert.match(campEv.reason, /قائمة الحظر/);
  const leadReply = log.items.find(x => x.type === 'email.received');
  assert.equal(leadReply.source, 'lead_reply'); assert.equal(leadReply.lead.id, 1);
  const unmatched = log.items.find(x => x.source === 'unmatched');
  assert.ok(unmatched, 'unmatched event present'); assert.equal(unmatched.lead, null); assert.equal(unmatched.message, null);
  assert.match(unmatched.source_label, /غير مرتبطة/); assert.notEqual(unmatched.source_label, 'إشعار للفريق');
});

test('permanent rejection (owner 6.180): single send fails in Arabic with the real reason stored; a campaign stops at once', async () => {
  await pool.query(`UPDATE hub_leads SET email_opt_out_at=NULL WHERE id IN (1,2)`);
  await pool.query(`DELETE FROM email_optouts`);
  const okSend = mailer.send;
  try {
    let calls = 0;
    mailer.send = async (m) => { if (m.subject === 'حملة مرفوضة') calls++; return { ok: false, status: 403, code: 'domain_not_verified', domain: 'server.nx.sa', error: 'Resend returned 403: The server.nx.sa domain is not verified' }; };
    await assert.rejects(EM.compose(admin(), { kind: 'single', lead_id: 1, subject: 'لن تصل', body: 'نص' }), /غير موثّق/, 'plain Arabic failure at the point of sending');
    const single = (await pool.query(`SELECT status, error FROM outbound_emails WHERE subject='لن تصل'`)).rows[0];
    assert.equal(single.status, 'failed');
    assert.match(single.error, /server\.nx\.sa domain is not verified/, 'stored error is the real reason, not a bare 403');

    calls = 0;
    const camp = await EM.compose(admin(), { kind: 'all', subject: 'حملة مرفوضة', body: 'نص' });
    await drain();
    const rows = (await pool.query(`SELECT status, error FROM outbound_emails WHERE campaign_id=$1`, [camp.id])).rows;
    assert.ok(rows.length >= 2 && rows.every(r => r.status === 'failed' && /domain is not verified/.test(r.error)), 'whole campaign failed with the reason');
    assert.equal(calls, 1, 'one Resend call, not one per recipient');
    assert.equal((await EM.campaign(admin(), camp.id)).status, 'failed');
  } finally { mailer.send = okSend; }
});
