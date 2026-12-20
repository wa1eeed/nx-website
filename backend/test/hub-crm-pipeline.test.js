'use strict';
/* CRM pipeline upgrade (migration 042): proposal/negotiation stages, referral
 * and event sources, next step, lost reason, expected and opportunity value,
 * first response, duplicate check with force_new, contact events, reminders,
 * board, metrics and follow-up drafts. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, LD, NT, events;
const admin = () => require('../src/core/actor').systemActor('owner-test');
const sales = { type: 'user', id: '7', userId: 7, label: 'sales@nx.test', channel: 'ui', roles: ['sales_agent'],
  permissions: new Set(['leads.read', 'leads.write', 'customers.read', 'customers.write']) };
const drain = async () => { while (await events.runOnce(pool)) { /* until empty */ } };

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
  NT = require('../src/modules/notifications/service');
  events = require('../src/core/events');
  const mailer = require('../src/services/mailer');
  mailer.send = async () => ({ ok: true, id: 'em_test' });
});
test.after(async () => { await pool.end(); await H.dropDb(); });

test('manual create: referral source, notes, next step, value, priority, dedupe check, force_new', async () => {
  const lead = await LD.createLead(sales, { source: 'referral', name: 'سارة العتيبي', email: 'sara@pipe.example',
    phone: '0551112233', company: 'شركة سارة', interest: 'متجر إلكتروني', notes: 'أحالها عميل سابق وطلبت عرض سعر.',
    next_step: 'إرسال عرض السعر', expected_value: 12000, priority: 'high' });
  assert.equal(lead.source, 'referral');
  assert.equal(lead.next_step, 'إرسال عرض السعر');
  assert.equal(lead.expected_value, 12000);
  assert.equal(lead.priority, 'high');
  assert.ok(lead.stage_changed_at, 'stage change time is stamped at creation');
  assert.equal(lead.first_response_at, null);
  assert.ok(lead.activities.some(a => a.kind === 'note' && /أحالها عميل سابق/.test(a.body)), 'notes land on the timeline');
  assert.equal(lead.priority_suggestion.suggested, 'high');
  assert.ok(lead.priority_suggestion.reasons.length >= 2, 'suggestion explains itself');
  assert.deepEqual(lead.reminders, []);

  const byEmail = await LD.checkDuplicate(sales, { email: 'SARA@pipe.example' });
  assert.equal(byEmail.matches.length, 1);
  assert.equal(byEmail.matches[0].id, lead.id);
  assert.equal(byEmail.matches[0].match, 'email');
  assert.equal(byEmail.matches[0].ref_code, lead.ref_code);
  const byPhone = await LD.checkDuplicate(sales, { phone: '0551112233' });
  assert.equal(byPhone.matches[0].match, 'phone');
  const both = await LD.checkDuplicate(sales, { email: 'sara@pipe.example', phone: '0551112233' });
  assert.equal(both.matches[0].match, 'both');
  assert.equal((await LD.checkDuplicate(sales, { email: 'nobody@pipe.example' })).matches.length, 0);
  await assert.rejects(LD.checkDuplicate(sales, {}), /email or phone/);

  const joined = await LD.createLead(sales, { source: 'event', name: 'سارة', email: 'sara@pipe.example', phone: '0551112233' });
  assert.equal(joined.id, lead.id, 'open duplicate joins the live record');
  assert.equal(joined.duplicate, true);

  const forced = await LD.createLead(sales, { source: 'event', name: 'سارة العتيبي', email: 'sara@pipe.example',
    phone: '0551112233', force_new: true, interest: 'تطبيق جوال' });
  assert.notEqual(forced.id, lead.id, 'force_new creates a separate record');
  assert.equal(forced.duplicate, false);
  assert.equal(forced.duplicate_of, lead.id, 'the new record still points at the duplicate');
  assert.equal(forced.source, 'event');

  const mine = await LD.listLeads(admin(), { assigned: String(sales.userId) });
  assert.ok(mine.items.some(x => x.id === lead.id), 'assigned=<userId> filter works');
  await assert.rejects(LD.createLead(sales, { source: 'referral', email: 'x@pipe.example', expected_value: -5 }), /0 or more/);
  await assert.rejects(LD.createLead(sales, { source: 'carrier-pigeon', email: 'x@pipe.example' }), /source must be/);
});

test('stage flow to proposal and negotiation, first response, lost requires a reason', async () => {
  const lead = await LD.createLead(sales, { source: 'whatsapp', name: 'فيصل', phone: '0552223344', interest: 'نظام حجز' });
  let cur = await LD.updateLead(sales, lead.id, { status: 'contacted' });
  assert.ok(cur.first_response_at, 'leaving new stamps the first response');
  const firstResponse = cur.first_response_at;
  cur = await LD.updateLead(sales, lead.id, { status: 'qualified', next_step: 'اجتماع تعريفي', expected_value: 8000 });
  assert.equal(cur.next_step, 'اجتماع تعريفي');
  assert.equal(cur.expected_value, 8000);
  cur = await LD.updateLead(sales, lead.id, { status: 'proposal' });
  assert.equal(cur.status, 'proposal');
  assert.equal(new Date(cur.first_response_at).getTime(), new Date(firstResponse).getTime(), 'first response does not move');
  cur = await LD.updateLead(sales, lead.id, { status: 'negotiation' });
  assert.equal(cur.status, 'negotiation');
  assert.ok((await LD.listLeads(admin(), { status: 'open' })).items.some(x => x.id === lead.id), 'negotiation is open');
  await assert.rejects(LD.updateLead(sales, lead.id, { status: 'lost' }), /lost reason is required/);
  await assert.rejects(LD.updateLead(sales, lead.id, { expected_value: -1 }), /0 or more/);
  cur = await LD.updateLead(sales, lead.id, { status: 'lost', reason: 'اختار منافسا أرخص' });
  assert.equal(cur.status, 'lost');
  assert.equal(cur.lost_reason, 'اختار منافسا أرخص');
  assert.ok(cur.activities.some(a => a.kind === 'status' && a.data.to === 'lost' && /منافسا/.test(a.body)));
  assert.ok(!(await LD.listLeads(admin(), { status: 'open' })).items.some(x => x.id === lead.id), 'lost is not open');
});

test('logEvent records the contact and stamps the first response', async () => {
  const lead = await LD.createLead(sales, { source: 'phone', name: 'هند', phone: '0553334455', interest: 'هوية بصرية' });
  assert.equal(lead.first_response_at, null);
  const after = await LD.logEvent(sales, lead.id, { channel: 'call', outcome: 'طلبت عرض سعر', body: 'مكالمة عشر دقائق، تريد البدء الشهر القادم.' });
  assert.ok(after.first_response_at, 'a logged contact is a first response');
  assert.equal(after.status, 'contacted', 'a logged contact leaves "new, not contacted yet" (owner 6.130)');
  const ev = after.activities.find(a => a.kind === 'event');
  assert.ok(ev, 'event activity exists');
  assert.equal(ev.data.channel, 'call');
  assert.equal(ev.data.outcome, 'طلبت عرض سعر');
  await assert.rejects(LD.logEvent(sales, lead.id, { channel: 'pigeon', body: 'x' }), /channel must be/);
  await assert.rejects(LD.logEvent(sales, lead.id, { channel: 'meeting' }), /outcome or body/);
});

test('reminders: create, due notice once, snooze, done', async () => {
  const lead = await LD.createLead(sales, { source: 'manual', name: 'ريم', email: 'reem@pipe.example', interest: 'موقع تعريفي' });
  const past = new Date(Date.now() - 3600e3).toISOString();
  const rem = await LD.createReminder(sales, lead.id, { due_at: past, body: 'الاتصال بريم لتأكيد الموعد' });
  assert.equal(rem.lead_id, lead.id);
  assert.equal(rem.done_at, null);
  assert.equal(rem.notified_at, null);
  assert.equal((await LD.getLead(sales, lead.id)).reminders.length, 1);
  await assert.rejects(LD.createReminder(sales, lead.id, { due_at: 'not-a-date' }), /valid date/);

  assert.equal(await LD.remindDueReminders(), 1, 'due reminder raises one notice');
  assert.equal(await LD.remindDueReminders(), 0, 'and only once');
  const evs = (await pool.query(`SELECT id, payload FROM domain_events WHERE type='lead.reminder'`)).rows;
  assert.equal(evs.length, 1);
  assert.equal(evs[0].payload.reminder_id, rem.id);
  await drain();
  const notices = (await pool.query(`SELECT title, link FROM notifications WHERE type='lead.reminder'`)).rows;
  assert.ok(notices.length >= 1, 'in-app notice delivered');
  assert.equal(notices[0].link, `/admin/#/leads/${lead.id}`);
  const rules = (await NT.listRules(admin())).rules.filter(r => r.event_type === 'lead.reminder');
  assert.equal(rules.length, 2, 'email and in-app rules exist');
  assert.ok(rules.every(r => r.to_assigned), 'assignee is notified too');

  const snoozed = await LD.updateReminder(sales, lead.id, rem.id, { snooze_days: 2 });
  assert.ok(new Date(snoozed.due_at) > new Date(), 'snooze moves the due date forward');
  assert.equal(snoozed.notified_at, null, 'snooze re-arms the notice');
  assert.equal(await LD.remindDueReminders(), 0, 'not due yet after snooze');
  const done = await LD.updateReminder(sales, lead.id, rem.id, { done: true });
  assert.ok(done.done_at);
  await assert.rejects(LD.updateReminder(sales, lead.id, 999999, { done: true }), /not found/);
  await assert.rejects(LD.updateReminder(sales, lead.id, rem.id, {}), /done, snooze_days or due_at/);

  // a deleted lead's due reminder is skipped
  const gone = await LD.createLead(sales, { source: 'manual', name: 'حذف', email: 'gone@pipe.example' });
  await LD.createReminder(sales, gone.id, { due_at: past, body: 'لن يصل' });
  await LD.deleteLead(admin(), gone.id, { reason: 'سجل تجريبي' });
  assert.equal(await LD.remindDueReminders(), 0, 'deleted lead reminders never fire');
});

test('board groups by stage with counts and value, honoring filters', async () => {
  const a = await LD.createLead(sales, { source: 'referral', name: 'لوحة أ', email: 'board-a@pipe.example', company: 'BoardCo', expected_value: 5000 });
  const b = await LD.createLead(sales, { source: 'event', name: 'لوحة ب', email: 'board-b@pipe.example', company: 'BoardCo', expected_value: 7000 });
  await LD.updateLead(sales, b.id, { status: 'contacted' });
  await LD.updateLead(sales, b.id, { status: 'qualified' });
  await LD.updateLead(sales, b.id, { status: 'proposal' });
  const out = await LD.board(admin(), { q: 'BoardCo' });
  assert.deepEqual(out.stages.map(x => x.stage), ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'converted', 'lost']);
  const byStage = Object.fromEntries(out.stages.map(x => [x.stage, x]));
  assert.equal(byStage.new.count, 1);
  assert.equal(byStage.new.value, 5000);
  assert.equal(byStage.new.items[0].id, a.id);
  assert.equal(byStage.proposal.count, 1);
  assert.equal(byStage.proposal.value, 7000);
  assert.equal(byStage.proposal.items[0].expected_value, 7000);
  assert.equal(byStage.converted.count, 0);
  const filtered = await LD.board(admin(), { q: 'BoardCo', source: 'event' });
  assert.equal(Object.fromEntries(filtered.stages.map(x => [x.stage, x])).new.count, 0, 'source filter applies');
  assert.equal(Object.fromEntries(filtered.stages.map(x => [x.stage, x])).proposal.count, 1);
});

test('convert carries value to the opportunity, with expected value as fallback', async () => {
  const lead = await LD.createLead(sales, { source: 'referral', name: 'ماجد', email: 'majed@pipe.example', company: 'شركة ماجد', interest: 'منصة', expected_value: 4000 });
  await LD.updateLead(sales, lead.id, { status: 'negotiation' });
  const converted = await LD.convertLead(sales, lead.id, { value: 6500 });
  assert.equal(converted.status, 'converted');
  assert.equal(converted.opportunities.length, 1);
  assert.equal(converted.opportunities[0].value, 6500);
  assert.equal(converted.expected_value, 6500);
  const lead2 = await LD.createLead(sales, { source: 'event', name: 'لمى', email: 'lama@pipe.example', interest: 'متجر', expected_value: 3000 });
  const converted2 = await LD.convertLead(sales, lead2.id, {});
  assert.equal(converted2.opportunities[0].value, 3000, 'expected value is the fallback');
  const lead3 = await LD.createLead(sales, { source: 'manual', name: 'قيمة سالبة', email: 'neg@pipe.example' });
  await assert.rejects(LD.convertLead(sales, lead3.id, { value: -10 }), /0 or more/);
});

test('metrics shape: funnel, conversions, first response, won by source, stale, pipeline value', async () => {
  const m = await LD.metrics(admin(), { days: 30 });
  assert.equal(m.days, 30);
  assert.deepEqual(m.funnel.map(x => x.stage), ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'converted']);
  for (let i = 1; i < m.funnel.length; i++) {
    assert.ok(m.funnel[i].reached <= m.funnel[i - 1].reached, 'funnel never grows');
  }
  assert.ok(m.funnel[0].reached >= 8, 'cohort includes the leads created above');
  assert.equal(m.funnel[0].conversion_from_previous, null);
  assert.equal(m.conversions.length, 5);
  assert.deepEqual(m.conversions.map(c => [c.from, c.to]),
    [['new', 'contacted'], ['contacted', 'qualified'], ['qualified', 'proposal'], ['proposal', 'negotiation'], ['negotiation', 'converted']]);
  for (const c of m.conversions) assert.ok(c.rate === null || (c.rate >= 0 && c.rate <= 100));
  assert.ok(m.first_response.count >= 3);
  assert.ok(m.first_response.avg_hours >= 0);
  assert.ok(m.first_response.median_hours >= 0);
  const wonReferral = m.won_by_source.find(w => w.source === 'referral');
  assert.ok(wonReferral && wonReferral.count >= 1 && wonReferral.value >= 6500, 'won grouped by source with value');
  assert.equal(typeof m.stale_count, 'number');
  assert.ok(m.open_pipeline_value >= 12000, 'open pipeline sums expected values');
  assert.ok(m.open_count >= 1);
});

test('drafts are three personalized Arabic templates and send nothing', async () => {
  const lead = await LD.createLead(sales, { source: 'whatsapp', name: 'نايف الحربي', phone: '0554445566', company: 'شركة نايف', interest: 'نظام إدارة مخزون' });
  const out = await LD.draftTemplates(sales, lead.id);
  assert.deepEqual(out.drafts.map(d => d.key), ['first_contact', 'gentle_follow_up', 'proposal_follow_up']);
  for (const d of out.drafts) {
    assert.ok(d.title && d.body.includes('نايف الحربي'), 'draft carries the name');
    assert.ok(d.body.includes('نظام إدارة مخزون'), 'draft carries the interest');
    assert.ok(!d.body.includes('—'), 'no em dash');
  }
  assert.match(out.note, /مسودات/);
  const after = await LD.getLead(sales, lead.id);
  assert.ok(!after.activities.some(a => a.kind === 'event'), 'drafts log no contact and send nothing');
});
