'use strict';
/* Owner 6.90: requests / leads / customers lifecycle. Soft delete with trash and
 * restore for all three, follow-up dates, lead priority and merging, customer
 * status and editing, stale-lead reminders, and honest notification config. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, LD, RQ, CU, NT, events;
const admin = () => require('../src/core/actor').systemActor('owner-test');
const sales = { type: 'user', id: '7', userId: 7, label: 'sales@nx.test', channel: 'ui', roles: ['sales_agent'],
  permissions: new Set(['leads.read', 'leads.write', 'customers.read', 'customers.write']) };
const drain = async () => { while (await events.runOnce(pool)) { /* until empty */ } };
const submit = (body) => LD.submitForm({ key: 'site-request', body: { site_form: 'contact-page', ...body },
  path: '/ar/contact/', query: {}, ip: '10.0.0.9', ua: 'Mozilla/5.0 Chrome/126' });

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  await pool.query(`UPDATE settings SET value = value || '{"max_submissions_per_10min":100}'::jsonb WHERE key='hub_leads'`);
  const users = require('../src/core/users');
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  const salesUser = await users.createUser({ email: 'sales@nx.test', full_name: 'Sales', password: 'sales-pass-123', roles: ['sales_agent'] });
  sales.userId = Number(salesUser.id); sales.id = String(salesUser.id);
  LD = require('../src/modules/leads/service');
  RQ = require('../src/modules/requests/service');
  CU = require('../src/modules/customers/service');
  NT = require('../src/modules/notifications/service');
  events = require('../src/core/events');
  const mailer = require('../src/services/mailer');
  mailer.send = async () => ({ ok: true, id: 'em_test' });
});
test.after(async () => { await pool.end(); await H.dropDb(); });

test('request follow-up date, overdue flag, bulk update, duplicate warning', async () => {
  const a = await submit({ name: 'ليان', email: 'layan@shop.example', phone: '0552223344', message: 'نحتاج متجرا' });
  const b = await submit({ name: 'ليان', email: 'layan@shop.example', phone: '0552223344', message: 'طلب آخر' });
  const list = await RQ.list(admin(), { q: 'layan@shop' });
  assert.equal(list.total, 2);
  const first = list.items.find(x => x.ref_code === a.ref);
  const second = list.items.find(x => x.ref_code === b.ref);
  assert.equal(second.known_customer, true);
  const detail = await RQ.get(admin(), second.id);
  assert.ok(detail.other_requests.some(o => o.ref_code === a.ref), 'other requests of the same lead are linked');
  assert.ok(detail.lead && detail.lead.ref_code, 'linked lead is navigable from the request');
  const past = new Date(Date.now() - 3600e3).toISOString();
  const upd = await RQ.update(admin(), first.id, { next_follow_up_at: past });
  assert.equal(upd.follow_up_overdue, true);
  assert.ok(upd.events.some(e => e.kind === 'follow_up'));
  const due = await RQ.list(admin(), { followup: 'due' });
  assert.ok(due.items.some(x => x.id === first.id));
  const bulk = await RQ.bulkUpdate(sales, { ids: [first.id, second.id, 999999], status: 'in_progress' });
  assert.deepEqual(bulk, { updated: 2, skipped: 1 });
  assert.equal((await RQ.get(admin(), second.id)).status, 'in_progress');
  await assert.rejects(RQ.update(admin(), first.id, { next_follow_up_at: 'not-a-date' }), /valid date/);
});

test('soft delete a request: hidden everywhere, trash is owner-only, restore brings it back', async () => {
  const r = await submit({ name: 'حذف', email: 'del@shop.example', phone: '0553334455', message: 'طلب سيحذف' });
  const item = (await RQ.list(admin(), { q: 'del@shop' })).items[0];
  await assert.rejects(RQ.deleteRequest(sales, item.id, { reason: 'تجربة' }), /settings.manage/);
  await assert.rejects(RQ.deleteRequest(admin(), item.id, {}), /reason is required/);
  await RQ.deleteRequest(admin(), item.id, { reason: 'طلب مكرر بالخطأ' });
  assert.equal((await RQ.list(admin(), { q: 'del@shop' })).total, 0, 'deleted request leaves the list');
  await assert.rejects(RQ.get(sales, item.id), /not found/);
  await assert.rejects(RQ.list(sales, { deleted: '1' }), /settings.manage/, 'trash is owner-only');
  const trash = await RQ.list(admin(), { deleted: '1' });
  assert.ok(trash.items.some(x => x.id === item.id && x.delete_reason === 'طلب مكرر بالخطأ'));
  const lead = (await LD.listLeads(admin(), { q: 'del@shop' })).items[0];
  assert.ok(lead, 'deleting a request does not touch its lead');
  const audit = (await pool.query(`SELECT action FROM audit_logs WHERE action='request.delete' AND entity_id=$1`, [String(item.id)])).rows;
  assert.equal(audit.length, 1);
  const restored = await RQ.restoreRequest(admin(), item.id);
  assert.equal(restored.deleted_at, null);
  assert.equal((await RQ.list(admin(), { q: 'del@shop' })).total, 1);
  assert.ok(r.ref);
});

test('lead priority, follow-up, fresh flag and stale reminder once a day', async () => {
  const lead = await LD.createLead(sales, { source: 'whatsapp', name: 'عمر', phone: '0554445566', interest: 'نظام حجز' });
  assert.equal(lead.is_fresh, true);
  assert.equal(lead.priority, 'normal');
  const upd = await LD.updateLead(sales, lead.id, { priority: 'high', next_follow_up_at: new Date(Date.now() - 3600e3).toISOString() });
  assert.equal(upd.priority, 'high');
  assert.equal(upd.follow_up_overdue, true);
  assert.equal(upd.is_stale, true);
  const due = await LD.listLeads(admin(), { followup: 'due' });
  assert.ok(due.items.some(x => x.id === lead.id));
  // next Sunday 09:00 Riyadh (business day), reminder fires once that day
  const d = new Date(); d.setUTCDate(d.getUTCDate() + ((7 - d.getUTCDay()) % 7 || 7));
  const sunday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 6, 0, 0));
  assert.equal(await LD.remindStaleLeads(sunday), 1);
  assert.equal(await LD.remindStaleLeads(sunday), 0, 'once per lead per day');
  const evs = (await pool.query(`SELECT id FROM domain_events WHERE type='lead.stale'`)).rows;
  assert.equal(evs.length, 1);
  await drain();
});

test('merge duplicate leads: requests move, merged record leaves the lists', async () => {
  const a = await submit({ name: 'مريم', email: 'mariam@a.example', phone: '0555556677', message: 'طلب أول' });
  const leadA = (await LD.listLeads(admin(), { q: 'mariam@a' })).items[0];
  const leadB = await LD.createLead(sales, { source: 'phone', name: 'مريم', email: 'mariam@b.example', phone: '0556667788' });
  await LD.updateLead(sales, leadB.id, { phone: '0555556677' });
  const before = await LD.getLead(admin(), leadA.id);
  assert.ok(before.duplicate_candidates.some(x => x.id === leadB.id && x.match === 'phone'), 'duplicate candidate is surfaced');
  const merged = await LD.mergeLead(sales, leadB.id, { into: leadA.id });
  assert.equal(merged.id, leadA.id);
  assert.ok(!(await LD.listLeads(admin(), { q: 'mariam' })).items.some(x => x.id === leadB.id), 'merged lead leaves the list');
  await assert.rejects(LD.getLead(sales, leadB.id), /not found/);
  const ownerView = await LD.getLead(admin(), leadB.id);
  assert.equal(ownerView.merged_into_id, leadA.id, 'owner can still read the merged history');
  const reqs = await RQ.list(admin(), { q: 'mariam@a' });
  assert.ok(reqs.items.some(x => x.ref_code === a.ref && x.lead.id === leadA.id));
  await assert.rejects(LD.mergeLead(sales, leadA.id, { into: leadA.id }), /itself/);
});

test('convert, customer edit/status/notes, request history, blocked then allowed delete', async () => {
  const r = await submit({ name: 'خالد', email: 'khaled@corp.example', phone: '0557778899', company: 'شركة خالد', message: 'منصة' });
  const lead = (await LD.listLeads(admin(), { q: 'khaled@corp' })).items[0];
  const converted = await LD.convertLead(sales, lead.id, { title: 'منصة شركة خالد' });
  assert.equal(converted.status, 'converted');
  assert.ok(converted.customer_id);
  assert.ok(!(await LD.listLeads(admin(), { status: 'open' })).items.some(x => x.id === lead.id), 'converted lead is not open');
  const cust = await CU.getCustomer(admin(), converted.customer_id);
  assert.equal(cust.status, 'active');
  assert.ok(cust.requests.some(x => x.ref_code === r.ref), 'request history is on the customer');
  const edited = await CU.updateCustomer(sales, cust.id, { status: 'inactive', notes: 'عميل سابق، يعود في الربع القادم', email: 'khaled@new.example' });
  assert.equal(edited.status, 'inactive');
  assert.equal(edited.email, 'khaled@new.example');
  assert.match(edited.notes, /الربع القادم/);
  await assert.rejects(CU.deleteCustomer(admin(), cust.id, { reason: 'تنظيف' }), /open opportunities/, 'open opportunity blocks deletion');
  await CU.setOpportunityStatus(sales, cust.opportunities[0].id, 'won');
  await assert.rejects(CU.deleteCustomer(sales, cust.id, { reason: 'تنظيف' }), /settings.manage/);
  await CU.deleteCustomer(admin(), cust.id, { reason: 'سجل مكرر' });
  assert.ok(!(await CU.listCustomers(admin(), {})).items.some(x => x.id === cust.id));
  const trash = await CU.listCustomers(admin(), { deleted: '1' });
  assert.ok(trash.items.some(x => x.id === cust.id));
  const leadAfter = await LD.getLead(admin(), lead.id);
  assert.equal(leadAfter.customer_deleted, true, 'lead history stays, customer link is marked deleted');
  const restored = await CU.restoreCustomer(admin(), cust.id);
  assert.equal(restored.deleted_at, null);
});

test('deleting a lead keeps its requests and does not delete the customer', async () => {
  const r = await submit({ name: 'نورة', email: 'noura@corp.example', phone: '0558889900', message: 'طلب نورة' });
  const lead = (await LD.listLeads(admin(), { q: 'noura@corp' })).items[0];
  const converted = await LD.convertLead(sales, lead.id, {});
  await LD.deleteLead(admin(), lead.id, { reason: 'سجل تجريبي' });
  assert.ok(!(await LD.listLeads(admin(), { q: 'noura@corp' })).items.length);
  const reqs = await RQ.list(admin(), { q: 'noura@corp' });
  assert.ok(reqs.items.some(x => x.ref_code === r.ref && x.lead.deleted), 'request stays in the inbox, lead marked deleted');
  const cust = await CU.getCustomer(admin(), converted.customer_id);
  assert.equal(cust.deleted_at, null, 'customer is untouched');
  assert.ok(cust.requests.some(x => x.ref_code === r.ref && x.lead_deleted), 'customer history keeps the request');
  await LD.restoreLead(admin(), lead.id);
  assert.ok((await LD.listLeads(admin(), { q: 'noura@corp' })).items.length);
});

test('notification config is surfaced honestly and recipients are editable', async () => {
  const before = await RQ.notifyStatus();
  assert.equal(before.rule_active, true);
  assert.ok(before.recipients.includes('owner@nx.test'), 'role recipients are resolved');
  assert.equal(before.mail_configured, false, 'no mail key in tests: surfaced, not silent');
  const rule = (await NT.listRules(admin())).rules.find(x => x.event_type === 'request.received' && x.channel === 'email');
  await NT.saveRule(admin(), { ...rule, emails: ['boss@nx.test'] });
  const after = await RQ.notifyStatus();
  assert.ok(after.recipients.includes('boss@nx.test'));
  assert.deepEqual(after.extra_emails, ['boss@nx.test']);
  const stats = await RQ.stats(admin(), {});
  assert.ok(stats.notify && stats.notify.recipients.includes('boss@nx.test'), 'requests page gets the config');
});
