'use strict';
/* Lead archive (owner 6.93, migration 043): reversible parking that leaves the
 * operational lists, board, metrics and reminders, keeps history, and
 * reactivates automatically when the person contacts us again. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, LD, FM;
const admin = () => require('../src/core/actor').systemActor('owner-test');
const sales = { type: 'user', id: '7', userId: 7, label: 'sales@nx.test', channel: 'ui', roles: ['sales_agent'],
  permissions: new Set(['leads.read', 'leads.write', 'customers.read', 'customers.write']) };
const reader = { type: 'user', id: '8', userId: 8, label: 'reader@nx.test', channel: 'ui', roles: [],
  permissions: new Set(['leads.read']) };
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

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
  FM = require('../src/modules/forms/service');
  const mailer = require('../src/services/mailer');
  mailer.send = async () => ({ ok: true, id: 'em_test' });
});
test.after(async () => { await pool.end(); await H.dropDb(); });

test('archive excludes list, board, metrics and counts; archived filter and detail still work', async () => {
  const lead = await LD.createLead(sales, { source: 'manual', name: 'أرشفة', email: 'arch@pipe.example',
    company: 'ArchCo', interest: 'منصة', expected_value: 9000, next_step: 'متابعة' });
  await LD.updateLead(sales, lead.id, { next_follow_up_at: new Date(Date.now() - 86400e3).toISOString() });

  await assert.rejects(LD.archiveLead(sales, lead.id, {}), /archive reason is required/);
  await assert.rejects(LD.archiveLead(reader, lead.id, { reason: 'x' }), /permission|forbidden/i);
  const archived = await LD.archiveLead(sales, lead.id, { reason: 'توقف المشروع عند العميل' });
  assert.ok(archived.archived_at, 'archived_at stamped');
  assert.equal(archived.archived_by, 'sales@nx.test');
  assert.equal(archived.archive_reason, 'توقف المشروع عند العميل');
  assert.equal(archived.is_stale, false, 'archived is never stale');
  assert.equal(archived.follow_up_overdue, false);
  assert.ok(archived.activities.some(a => a.data && a.data.archived === true && /أُرشف/.test(a.body)), 'timeline records the archive');
  const audit = (await pool.query(`SELECT * FROM audit_logs WHERE action='lead.archive' AND entity_id=$1`, [String(lead.id)])).rows;
  assert.equal(audit.length, 1, 'archive is audited');
  await assert.rejects(LD.archiveLead(sales, lead.id, { reason: 'again' }), /already archived/);

  const list = await LD.listLeads(admin(), { q: 'ArchCo' });
  assert.equal(list.items.length, 0, 'default list excludes archived');
  assert.equal(list.archived_count, 1);
  assert.equal(list.counts.archived, 1);
  assert.ok(!list.counts.new, 'status counts exclude archived');
  const only = await LD.listLeads(admin(), { archived: '1', q: 'ArchCo' });
  assert.equal(only.items.length, 1, 'archived=1 shows archived only');
  assert.equal(only.items[0].id, lead.id);
  assert.ok(only.items[0].archived_at);

  const board = await LD.board(admin(), { q: 'ArchCo' });
  assert.equal(board.stages.reduce((a, s) => a + s.count, 0), 0, 'board excludes archived');
  assert.equal(board.archived_count, 1);
  const boardForced = await LD.board(admin(), { q: 'ArchCo', archived: '1' });
  assert.equal(boardForced.stages.reduce((a, s) => a + s.count, 0), 0, 'board never shows archived');

  const m = await LD.metrics(admin(), { days: 30 });
  assert.equal(m.stale_count, 0, 'metrics stale excludes archived');
  assert.equal(m.open_count, 0, 'metrics open excludes archived');
  assert.equal(m.open_pipeline_value, 0);
  assert.equal(m.funnel[0].reached, 0, 'metrics cohort excludes archived');

  const detail = await LD.getLead(sales, lead.id);
  assert.equal(detail.id, lead.id, 'archived detail stays viewable');
  assert.ok(detail.archived_at);

  const back = await LD.unarchiveLead(sales, lead.id);
  assert.equal(back.archived_at, null, 'unarchive clears the stamp');
  assert.ok(back.activities.some(a => a.data && a.data.archived === false), 'timeline records the unarchive');
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action='lead.unarchive' AND entity_id=$1`, [String(lead.id)])).rows[0].n, 1);
  assert.equal((await LD.listLeads(admin(), { q: 'ArchCo' })).items.length, 1, 'back in the default list');
  await assert.rejects(LD.unarchiveLead(sales, lead.id), /not archived/);
  await assert.rejects(LD.unarchiveLead(reader, lead.id), /permission|forbidden/i);
});

test('archived leads raise no stale or due reminders and are not duplicate candidates', async () => {
  const lead = await LD.createLead(sales, { source: 'manual', name: 'تذكير مؤرشف', email: 'arch-rem@pipe.example', phone: '0557778899' });
  const past = new Date(Date.now() - 3600e3).toISOString();
  await LD.createReminder(sales, lead.id, { due_at: past, body: 'لن يصل' });
  await LD.updateLead(sales, lead.id, { next_follow_up_at: past });
  await LD.archiveLead(sales, lead.id, { reason: 'لا رد منذ شهر' });
  assert.equal(await LD.remindDueReminders(), 0, 'due reminders skip archived');
  await LD.remindStaleLeads(new Date('2026-12-20T09:00:00+03:00')); // a Sunday
  const stale = (await pool.query(`SELECT count(*)::int AS n FROM domain_events WHERE type='lead.stale' AND aggregate_id=$1`, [lead.id])).rows[0].n;
  assert.equal(stale, 0, 'stale reminders skip archived');
  assert.equal((await LD.checkDuplicate(sales, { email: 'arch-rem@pipe.example' })).matches.length, 0,
    'manual-create duplicate warning excludes archived');
  const other = await LD.createLead(sales, { source: 'manual', name: 'آخر', email: 'other@pipe.example', phone: '0557778899', force_new: true });
  const detail = await LD.getLead(sales, other.id);
  assert.ok(!detail.duplicate_candidates.some(d => d.id === lead.id), 'merge candidates exclude archived');
});

test('a new form request reactivates an archived lead, however old', async () => {
  await FM.saveForm(admin(), H.standardForm('arch-request'));
  const lead = await LD.createLead(sales, { source: 'manual', name: 'عائد', email: 'return@pipe.example', phone: '0556667788' });
  await LD.archiveLead(sales, lead.id, { reason: 'أجل المشروع' });
  await pool.query(`UPDATE hub_leads SET created_at = now() - interval '120 days' WHERE id=$1`, [lead.id]);
  const out = await LD.submitForm({ key: 'arch-request', ip: '203.0.113.9', ua: UA,
    body: { name: 'عائد', email: 'return@pipe.example', phone: '0556667788', business: 'retail', _t: 6000 } });
  assert.equal(out.lead_ref, lead.ref_code, 'the request joins the archived record');
  const after = await LD.getLead(sales, lead.id);
  assert.equal(after.archived_at, null, 'reactivated out of the archive');
  assert.ok(after.activities.some(a => a.data && a.data.reactivated === true && /أُعيد تفعيله بطلب جديد/.test(a.body)),
    'timeline says it was reactivated by a new request');
  assert.equal((await LD.listLeads(admin(), { q: 'return@pipe.example' })).items.length, 1, 'visible in the default list again');
  const subs = (await pool.query(`SELECT lead_id, duplicate FROM form_submissions WHERE lead_id=$1`, [lead.id])).rows;
  assert.equal(subs.length, 1);
  assert.equal(subs[0].duplicate, true, 'known customer, not a new lead');
});

test('converted leads may be archived; deleted and merged may not; MCP tools exist', async () => {
  const lead = await LD.createLead(sales, { source: 'referral', name: 'محول', email: 'won@pipe.example', company: 'WonCo' });
  await LD.convertLead(sales, lead.id, { value: 5000 });
  const archived = await LD.archiveLead(sales, lead.id, { reason: 'صفقة منجزة، أرشفة للتنظيم' });
  assert.equal(archived.status, 'converted');
  assert.ok(archived.archived_at);
  assert.equal((await LD.board(admin(), { q: 'WonCo' })).stages.find(s => s.stage === 'converted').count, 0,
    'archived converted leaves the board');
  await LD.unarchiveLead(sales, lead.id);

  const gone = await LD.createLead(sales, { source: 'manual', name: 'محذوف', email: 'gone2@pipe.example' });
  await LD.deleteLead(admin(), gone.id, { reason: 'سجل تجريبي' });
  await assert.rejects(LD.archiveLead(admin(), gone.id, { reason: 'x' }), /deleted lead cannot be archived/);
  await assert.rejects(LD.unarchiveLead(admin(), gone.id), /deleted or merged/);

  const { TOOLS } = require('../src/mcp/tools');
  const names = TOOLS.map(t => t.name);
  assert.ok(names.includes('archive_lead') && names.includes('unarchive_lead'), 'MCP archive tools registered');
  const arch = TOOLS.find(t => t.name === 'archive_lead');
  assert.equal(arch.permission, 'leads.write');
  assert.match(arch.description, /not deletion/i);
});
