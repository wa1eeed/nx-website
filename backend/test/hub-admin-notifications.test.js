'use strict';
/* Admin notification email + stale reminders (owner 6.136): no CTA button in
 * admin email, deleted/archived leads and requests never notify (including
 * events queued before the delete/archive), reminders cancel on
 * delete/archive, and stale-reminder frequency is configurable in
 * Settings -> Notifications. Mail is captured, never sent. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

let pool, LD, RQ, NT, FM, mailer;
const sent = [];
const admin = () => require('../src/core/actor').systemActor('owner-test');
const sales = { type: 'user', id: '7', userId: 7, label: 'sales@nx.test', channel: 'ui', roles: ['sales_agent'],
  permissions: new Set(['leads.read', 'leads.write', 'customers.read', 'customers.write']) };
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const ev = (type, payload) => ({ id: crypto.randomUUID(), type, payload, occurred_at: new Date() });

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  const users = require('../src/core/users');
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  const salesUser = await users.createUser({ email: 'sales@nx.test', full_name: 'Sales', password: 'sales-pass-123', roles: ['sales_agent'] });
  sales.userId = Number(salesUser.id); sales.id = String(salesUser.id);
  LD = require('../src/modules/leads/service');
  RQ = require('../src/modules/requests/service');
  NT = require('../src/modules/notifications/service');
  FM = require('../src/modules/forms/service');
  mailer = require('../src/services/mailer');
  mailer.send = async (m) => { sent.push(m); return { ok: true, id: 'em_test' }; };
});
test.after(async () => { await pool.end(); await H.dropDb(); });

test('admin notification email carries no CTA button or admin link; in-app keeps its link', async () => {
  const lead = await LD.createLead(sales, { source: 'manual', name: 'تجربة زر', email: 'cta@pipe.example', company: 'CtaCo' });
  const before = sent.length;
  await NT.handle(ev('lead.stale', { lead_id: lead.id, kind: 'idle', idle_days: 7 }));
  const mails = sent.slice(before);
  assert.ok(mails.length >= 1, 'stale reminder email delivered');
  for (const m of mails) {
    assert.ok(!m.html.includes('فتح ملف العميل المحتمل'), 'no CTA button label in HTML');
    assert.ok(!m.html.includes('/admin/#/leads/'), 'no admin link in HTML');
    assert.ok(!m.text.includes('/admin/#/leads/'), 'no admin link in text');
  }
  const inbox = (await pool.query(`SELECT link FROM notifications WHERE type='lead.stale'`)).rows;
  assert.ok(inbox.some(n => n.link === `/admin/#/leads/${lead.id}`), 'in-app notice keeps its link');

  // the team template itself ignores a CTA, and the legacy admin template has none;
  // marketer mail keeps its dashboard button (not an admin notification)
  const notice = mailer.noticeLayout({ title: 'تنبيه', intro: 'نص', cta: { label: 'زر', url: 'https://nx.sa/admin/' }, footer: 'تذييل' });
  assert.ok(!notice.includes('https://nx.sa/admin/'), 'noticeLayout renders no CTA');
  const legacy = mailer.newLeadMail({ lead: { name: 'عميل' }, partner: null, adminUrl: 'https://nx.sa/admin/#/requests' });
  assert.ok(!legacy.html.includes('Open the requests queue') && !legacy.text.includes('/admin/'), 'legacy admin mail has no button');
  const partner = mailer.commissionMail({ lang: 'ar', partner: { name: 'مسوق' }, clientName: 'عميل', service: 'خدمة', amount: 100, portalUrl: 'https://nx.sa/affiliate/' });
  assert.ok(partner.html.includes('افتح لوحتك'), 'marketer mail unchanged');
});

test('queued notices are suppressed after archive/delete; reminders cancel', async () => {
  const lead = await LD.createLead(sales, { source: 'manual', name: 'مؤرشف', email: 'arch-notice@pipe.example' });
  const rem = await LD.createReminder(sales, lead.id, { due_at: new Date(Date.now() - 3600e3).toISOString(), body: 'لن يصل' });
  await LD.updateLead(sales, lead.id, { next_follow_up_at: new Date(Date.now() - 86400e3).toISOString() });
  await pool.query(`INSERT INTO notifications(user_id, type, title, body, link)
    SELECT id, 'lead.stale', 'قديم', '', $1 FROM users WHERE email='owner@nx.test'`, [`/admin/#/leads/${lead.id}`]);
  await LD.archiveLead(sales, lead.id, { reason: 'انتهى' });
  const after = await LD.getLead(sales, lead.id);
  assert.equal(after.next_follow_up_at, null, 'follow-up date cancelled on archive');
  assert.ok(after.reminders.find(r => r.id === rem.id).done_at, 'personal reminder closed on archive');
  const unread = (await pool.query(`SELECT count(*)::int AS n FROM notifications WHERE link=$1 AND read_at IS NULL`, [`/admin/#/leads/${lead.id}`])).rows[0].n;
  assert.equal(unread, 0, 'unread in-app notices cleared on archive');

  let before = sent.length;
  await NT.handle(ev('lead.stale', { lead_id: lead.id, kind: 'idle' }));
  await NT.handle(ev('lead.reminder', { lead_id: lead.id, reminder_id: rem.id }));
  await NT.handle(ev('lead.created', { lead_id: lead.id }));
  assert.equal(sent.length, before, 'no admin email for an archived lead, even queued before archiving');

  const gone = await LD.createLead(sales, { source: 'manual', name: 'محذوف', email: 'gone-notice@pipe.example' });
  const rem2 = await LD.createReminder(sales, gone.id, { due_at: new Date(Date.now() - 3600e3).toISOString(), body: 'لن يصل' });
  await LD.deleteLead(admin(), gone.id, { reason: 'تجريبي' });
  const row = (await pool.query('SELECT done_at FROM lead_reminders WHERE id=$1', [rem2.id])).rows[0];
  assert.ok(row.done_at, 'personal reminder closed on delete');
  before = sent.length;
  await NT.handle(ev('lead.stale', { lead_id: gone.id, kind: 'idle' }));
  await NT.handle(ev('lead.reminder', { lead_id: gone.id, reminder_id: rem2.id }));
  assert.equal(sent.length, before, 'no admin email for a deleted lead');
});

test('deleted request and its auto-archived lead never notify', async () => {
  await FM.saveForm(admin(), H.standardForm('notice-request'));
  const out = await LD.submitForm({ key: 'notice-request', ip: '203.0.113.21', ua: UA,
    body: { name: 'طلب محذوف', email: 'del-req@pipe.example', phone: '0554443322', business: 'retail', _t: 6000 } });
  const sub = (await pool.query('SELECT id, lead_id FROM form_submissions WHERE ref_code=$1', [out.ref])).rows[0];
  const rem = await LD.createReminder(sales, Number(sub.lead_id), { due_at: new Date(Date.now() - 3600e3).toISOString(), body: 'لن يصل' });
  await RQ.deleteRequest(admin(), sub.id, { reason: 'تجريبي' });
  const lead = (await pool.query('SELECT archived_at, next_follow_up_at FROM hub_leads WHERE id=$1', [sub.lead_id])).rows[0];
  assert.ok(lead.archived_at, 'lead auto-archived after last request deleted');
  assert.equal(lead.next_follow_up_at, null);
  assert.ok((await pool.query('SELECT done_at FROM lead_reminders WHERE id=$1', [rem.id])).rows[0].done_at,
    'auto-archive cancels personal reminders');
  const before = sent.length;
  await NT.handle(ev('request.received', { submission_id: Number(sub.id), lead_id: Number(sub.lead_id) }));
  await NT.handle(ev('request.stale', { submission_id: Number(sub.id), kind: 'new' }));
  await NT.handle(ev('lead.stale', { lead_id: Number(sub.lead_id), kind: 'idle' }));
  assert.equal(sent.length, before, 'no admin email for deleted request / archived lead');
});

test('stale reminder settings: days, repeat, max and off are honoured', async () => {
  const rules = await NT.listRules(admin());
  assert.deepEqual(rules.reminder_settings,
    { enabled: true, lead_idle_days: 7, request_new_business_days: 1, repeat_days: 1, max_reminders: 0 },
    'defaults preserve previous behaviour');
  await assert.rejects(NT.saveReminderSettings(admin(),
    { enabled: true, lead_idle_days: 0, request_new_business_days: 1, repeat_days: 1, max_reminders: 0 }), /lead_idle_days/);

  const lead = await LD.createLead(sales, { source: 'manual', name: 'خامل', email: 'idle@pipe.example' });
  await pool.query(`UPDATE hub_leads SET updated_at='2026-12-16T09:00:00+03:00' WHERE id=$1`, [lead.id]);
  const staleCount = async () => (await pool.query(
    `SELECT count(*)::int AS n FROM domain_events WHERE type='lead.stale' AND aggregate_id=$1`, [String(lead.id)])).rows[0].n;

  await NT.saveReminderSettings(admin(),
    { enabled: false, lead_idle_days: 3, request_new_business_days: 2, repeat_days: 3, max_reminders: 1 });
  assert.equal(await LD.remindStaleLeads(new Date('2026-12-20T09:00:00+03:00')), 0, 'off means no automatic reminders');
  assert.equal(await staleCount(), 0);

  await NT.saveReminderSettings(admin(),
    { enabled: true, lead_idle_days: 3, request_new_business_days: 2, repeat_days: 3, max_reminders: 1 });
  assert.equal(await LD.remindStaleLeads(new Date('2026-12-20T09:00:00+03:00')), 1, 'idle 4 days > configured 3 (Sunday)');
  assert.equal(await LD.remindStaleLeads(new Date('2026-12-21T09:00:00+03:00')), 0, 'repeat spacing 3 days blocks Monday');
  assert.equal(await LD.remindStaleLeads(new Date('2026-12-23T09:00:00+03:00')), 0, 'max 1 per episode blocks Wednesday');
  assert.equal(await staleCount(), 1);

  await NT.saveReminderSettings(admin(),
    { enabled: true, lead_idle_days: 3, request_new_business_days: 2, repeat_days: 1, max_reminders: 0 });
  assert.equal(await LD.remindStaleLeads(new Date('2026-12-23T10:00:00+03:00')), 1, 'cap lifted: reminds again');
  assert.equal(await staleCount(), 2);
  const audit = (await pool.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action='notification_reminder_settings.save'`)).rows[0].n;
  assert.ok(audit >= 3, 'settings changes audited');

  // request side: 2 business days before a still-new request is reminded
  const out = await LD.submitForm({ key: 'notice-request', ip: '203.0.113.22', ua: UA,
    body: { name: 'طلب خامل', email: 'idle-req@pipe.example', phone: '0554443311', business: 'retail', _t: 6000 } });
  const sub = (await pool.query('SELECT id FROM form_submissions WHERE ref_code=$1', [out.ref])).rows[0];
  await pool.query(`UPDATE form_submissions SET created_at='2026-12-20T10:00:00+03:00', status='new' WHERE id=$1`, [sub.id]);
  const reqCount = async () => (await pool.query(
    `SELECT count(*)::int AS n FROM domain_events WHERE type='request.stale' AND aggregate_id=$1`, [String(sub.id)])).rows[0].n;
  await RQ.remindStale(new Date('2026-12-21T11:00:00+03:00')); // Monday: 1 business day, configured 2
  assert.equal(await reqCount(), 0, 'not reminded before configured business days');
  await RQ.remindStale(new Date('2026-12-22T11:00:00+03:00')); // Tuesday: 2 business days
  assert.equal(await reqCount(), 1, 'reminded at configured business days');
});

test('content problem email is detailed with where-note and no button; summary rule strips details (owner 6.137)', async () => {
  const prev = (await pool.query(`INSERT INTO content_runs(stream, origin, status, due_at, alert_at, created_by, finished_at)
    VALUES ('blog_social','schedule','done','2026-12-20T10:55:00+03:00','2026-12-20T11:55:00+03:00','system','2026-12-20T11:10:00+03:00') RETURNING id`)).rows[0];
  const run = (await pool.query(`INSERT INTO content_runs(stream, origin, status, due_at, alert_at, created_by)
    VALUES ('blog_social','schedule','missed','2026-12-21T10:55:00+03:00','2026-12-21T11:55:00+03:00','system') RETURNING id`)).rows[0];
  let before = sent.length;
  await NT.handle(ev('content.problem', { run_id: Number(run.id), what: 'missed' }));
  let mails = sent.slice(before);
  assert.ok(mails.length >= 1, 'content problem email delivered');
  for (const m of mails) {
    assert.ok(m.html.includes('تفاصيل التشغيل') && m.html.includes('الموعد المجدول') && m.html.includes('المنفّذ المسند'), 'run details in HTML');
    assert.ok(m.html.includes('التشغيل السابق') && m.html.includes('المتوقع إنجازه') && m.html.includes('السبب'), 'previous run, expected and reason');
    assert.ok(m.html.includes('يمكنك الاطلاع على التفاصيل عبر قسم المحتوى، صفحة المدونة، تبويب سجل التشغيل'), 'where-note instead of button');
    assert.ok(!m.html.includes('فتح السجل') && !m.html.includes('/admin/#/'), 'no button or admin link');
    assert.ok(m.text.includes('يمكنك الاطلاع على التفاصيل عبر قسم المحتوى'), 'where-note in text');
  }
  // summary detail level: title, intro and where-note only
  const rules = await NT.listRules(admin());
  const rule = rules.rules.find(r => r.event_type === 'content.problem' && r.channel === 'email');
  await NT.saveRule(admin(), { event_type: 'content.problem', channel: 'email', roles: rule.roles, emails: rule.emails,
    to_assigned: rule.to_assigned, active: true, detail_level: 'summary' });
  const run2 = (await pool.query(`INSERT INTO content_runs(stream, origin, status, due_at, alert_at, created_by)
    VALUES ('blog_social','schedule','failed','2026-12-21T18:55:00+03:00','2026-12-21T19:55:00+03:00','system') RETURNING id`)).rows[0];
  await pool.query(`UPDATE content_runs SET error='Buffer refused' WHERE id=$1`, [run2.id]);
  before = sent.length;
  await NT.handle(ev('content.problem', { run_id: Number(run2.id), what: 'failed' }));
  mails = sent.slice(before);
  assert.ok(mails.length >= 1);
  for (const m of mails) {
    assert.ok(!m.html.includes('تفاصيل التشغيل'), 'summary strips detail sections');
    assert.ok(m.html.includes('يمكنك الاطلاع على التفاصيل عبر قسم المحتوى'), 'summary keeps where-note');
  }
  await NT.saveRule(admin(), { event_type: 'content.problem', channel: 'email', roles: rule.roles, emails: rule.emails,
    to_assigned: rule.to_assigned, active: true, detail_level: 'detailed' });
  assert.equal(NT.whereNote('lead.stale', '/admin/#/leads/1'), 'يمكنك الاطلاع على التفاصيل عبر قسم المبيعات، صفحة إدارة العملاء المحتملين.');
});

test('permanent mail rejection does not burn outbox retries; transient still retries (owner 6.180)', async () => {
  const lead = await LD.createLead(sales, { source: 'manual', name: 'تجربة رفض دائم', email: 'perm@pipe.example', company: 'PermCo' });
  const okSend = mailer.send;
  try {
    let calls = 0;
    mailer.send = async () => { calls++; return { ok: false, status: 403, code: 'domain_not_verified', domain: 'server.nx.sa', error: 'Resend returned 403: The server.nx.sa domain is not verified' }; };
    const e1 = ev('lead.stale', { lead_id: lead.id, kind: 'idle', idle_days: 9 });
    await NT.handle(e1); // must not throw: no outbox retry for a permanent config error
    const d = (await pool.query(`SELECT status, attempts, last_error FROM notification_deliveries WHERE event_id=$1 AND channel='email'`, [e1.id])).rows;
    assert.ok(d.length >= 1 && d.every(x => x.status === 'failed' && x.attempts === 1), 'one attempt each');
    assert.ok(d.every(x => x.last_error.startsWith('permanent:') && /domain is not verified/.test(x.last_error)), 'real reason recorded');
    const callsAfterFirst = calls;
    await NT.handle(e1); // a replay for another handler must not resend the permanent failure
    assert.equal(calls, callsAfterFirst, 'permanent failure is not resent on replay');

    mailer.send = async () => ({ ok: false, status: 500, error: 'Resend returned 500: boom' });
    await assert.rejects(NT.handle(ev('lead.stale', { lead_id: lead.id, kind: 'idle', idle_days: 10 })), /failed/, 'transient failure still throws for outbox retry');
  } finally { mailer.send = okSend; }
});
