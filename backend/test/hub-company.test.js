'use strict';
/* Company operations (owner 6.170, polished 6.171): compliance & renewals + tender
 * opportunities. Real DB, real permissions, audit in the same transaction. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
let pool, CO, owner, agent, finance, nobody;
const day = (offset) => new Date(Date.now() + 3 * 3600e3 + offset * 864e5).toISOString().slice(0, 10);
const actor = (label, perms, roles = []) => ({ id: label, label, type: 'user', channel: 'admin', roles, permissions: new Set(perms) });
test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  CO = require('../src/modules/company/service');
  owner = actor('owner@nx.sa', ['*'], ['super_admin']);
  agent = actor('agent', ['tenders.read', 'tenders.write', 'compliance.read', 'compliance.write'], ['ai_agent']);
  finance = actor('finance', ['compliance.read'], ['finance_manager']);
  nobody = actor('nobody', []);
});
test.after(async () => { await pool.end(); await H.dropDb(); });

test('migrations 064+065 grants: super_admin all, ai_agent tenders+compliance (no manage), finance compliance.read', async () => {
  const { rows } = await pool.query(
    `SELECT role_key, permission_key FROM role_permissions
      WHERE permission_key LIKE 'compliance.%' OR permission_key LIKE 'tenders.%' ORDER BY 1, 2`);
  const has = (r, p) => rows.some(x => x.role_key === r && x.permission_key === p);
  for (const p of ['compliance.read', 'compliance.write', 'tenders.read', 'tenders.write', 'tenders.manage']) {
    assert.ok(has('super_admin', p), `super_admin ${p}`);
  }
  assert.ok(has('ai_agent', 'tenders.read') && has('ai_agent', 'tenders.write'));
  assert.ok(has('ai_agent', 'compliance.read') && has('ai_agent', 'compliance.write') && !has('ai_agent', 'tenders.manage'));
  assert.ok(has('finance_manager', 'compliance.read') && !has('finance_manager', 'compliance.write'));
});

test('compliance CRUD with computed urgency, summary and audit', async () => {
  const expired = await CO.upsertCompliance(owner, { category: 'records', item_type: 'سجل تجاري', title: 'السجل التجاري',
    issuer: 'وزارة التجارة', reference_number: 'CR-1', issue_date: day(-400), expiry_date: day(-5), reminder_days: 45 });
  assert.equal(expired.created, true);
  assert.equal(expired.item.urgency, 'expired'); assert.equal(expired.item.days_remaining, -5);
  const urgent = await CO.upsertCompliance(owner, { category: 'subscriptions', title: 'نطاق nx.sa',
    expiry_date: day(20), amount: '120.00', billing_cycle: 'annual', auto_renew: true });
  assert.equal(urgent.item.urgency, 'urgent'); assert.equal(urgent.item.days_remaining, 20);
  const soon = await CO.upsertCompliance(owner, { category: 'obligations', title: 'عقد صيانة', expiry_date: day(60), reminder_days: 10 });
  assert.equal(soon.item.urgency, 'soon');
  const ok = await CO.upsertCompliance(owner, { category: 'records', title: 'شهادة زكاة', expiry_date: day(300) });
  assert.equal(ok.item.urgency, 'ok');
  const noDate = await CO.upsertCompliance(owner, { category: 'obligations', title: 'حساب اعتماد' });
  assert.equal(noDate.item.urgency, 'no-date'); assert.equal(noDate.item.days_remaining, null);
  // reminder window widens urgent beyond 30 days
  const wide = await CO.upsertCompliance(owner, { category: 'records', title: 'ترخيص', expiry_date: day(50), reminder_days: 60 });
  assert.equal(wide.item.urgency, 'urgent');

  const list = await CO.listCompliance(owner, {});
  assert.equal(list.total, 6);
  assert.equal(list.items[0].urgency, 'expired', 'expired first');
  const s = list.summary;
  assert.equal(s.health, 'expired'); assert.equal(s.expired, 1); assert.equal(s.urgent, 2);
  assert.equal(s.soon, 1); assert.equal(s.ok, 1); assert.equal(s.no_date, 1);
  assert.equal(s.by_category.records, 3); assert.equal(s.by_category.subscriptions, 1);
  assert.equal(s.next_expiry.title, 'نطاق nx.sa'); assert.equal(s.next_expiry.days_remaining, 20);
  assert.equal(s.urgent_items[0].title, 'السجل التجاري');

  // upsert by category+reference updates instead of duplicating
  const again = await CO.upsertCompliance(owner, { category: 'records', title: 'السجل التجاري', reference_number: 'CR-1', expiry_date: day(365) });
  assert.equal(again.created, false); assert.equal(again.item.id, expired.item.id);
  assert.equal(again.item.urgency, 'ok');
  assert.equal((await CO.listCompliance(owner, {})).total, 6);

  // archived leaves the live summary
  await CO.upsertCompliance(owner, { id: noDate.item.id, status: 'archived' });
  const s2 = await CO.complianceSummary(owner);
  assert.equal(s2.total, 5); assert.equal(s2.no_date, 0); assert.equal(s2.health, 'urgent');

  const del = await CO.deleteCompliance(owner, wide.item.id);
  assert.equal(del.deleted, wide.item.id);
  assert.equal((await CO.listCompliance(owner, {})).total, 5);

  const audit = (await pool.query(
    `SELECT action FROM audit_logs WHERE entity_type='compliance_item' ORDER BY id`)).rows.map(r => r.action);
  assert.ok(audit.includes('compliance.create') && audit.includes('compliance.update') && audit.includes('compliance.delete'));
});

test('compliance permissions: finance reads only, ai_agent reads+writes, nobody refused; free subscription type+plan', async () => {
  assert.ok((await CO.listCompliance(finance, {})).total >= 1);
  await assert.rejects(() => CO.upsertCompliance(finance, { category: 'records', title: 'x' }), /compliance\.write/);
  // owner 6.171: subscriptions are not limited to domain/hosting — any free
  // type, name, provider and plan; the owner's MCP assistant can add it.
  const sub = await CO.upsertCompliance(agent, { category: 'subscriptions', item_type: 'أدوات ذكاء اصطناعي',
    title: 'اشتراك مساعد برمجة', issuer: 'مزود حر الاسم', plan: 'Team — مقعدان', amount: '99.00',
    billing_cycle: 'monthly', expiry_date: day(15), reminder_days: 14 });
  assert.equal(sub.created, true);
  assert.equal(sub.item.item_type, 'أدوات ذكاء اصطناعي'); assert.equal(sub.item.plan, 'Team — مقعدان');
  const odd = await CO.upsertCompliance(owner, { category: 'subscriptions', item_type: 'نوع لم يخطر ببال أحد',
    title: 'اشتراك غريب', plan: 'خطة مخصصة بالكامل' });
  assert.equal(odd.item.item_type, 'نوع لم يخطر ببال أحد'); assert.equal(odd.item.plan, 'خطة مخصصة بالكامل');
  await assert.rejects(() => CO.listCompliance(nobody, {}), /compliance\.read/);
  await assert.rejects(() => CO.upsertCompliance(owner, { category: 'nope', title: 'x' }), /category/);
  await assert.rejects(() => CO.upsertCompliance(owner, { category: 'records', title: 'x', expiry_date: '2026-13-01' }), /expiry_date/);
  await assert.rejects(() => CO.upsertCompliance(owner, { category: 'records', title: 'x', url: 'ftp://x' }), /url/);
});

test('tender settings defaults (6.171): IT/telecom only, Etimad+Tanafos, direct purchase, no duplicates', async () => {
  const { settings } = await CO.tenderSettings(agent);
  assert.equal(settings.is_default, true);
  assert.match(settings.instructions, /تقنية المعلومات والاتصالات/);
  assert.match(settings.instructions, /تنافُس/);
  assert.match(settings.instructions, /الشراء المباشر/);
  assert.match(settings.instructions, /تكرار/);
  assert.ok(settings.sources.some(x => x.includes('اعتماد')));
  assert.ok(settings.sources.some(x => x.includes('تنافُس')));
  assert.ok(settings.required_output_fields.includes('submission_deadline'));
  const ins = await CO.tenderSearchInstructions(agent);
  assert.equal(ins.settings.is_default, true);
});

test('tenders: dedupe, pipeline, notes, settings, delete, audit', async () => {
  const ins = await CO.tenderSearchInstructions(agent);
  assert.match(ins.binding, /BEFORE searching/);
  const t1 = await CO.upsertTender(agent, { title: 'تطوير منصة رقمية', entity: 'جهة حكومية', source: 'اعتماد',
    external_ref: 'T-100', source_url: 'https://example.com/t/100', activity: 'تقنية المعلومات', region: 'الرياض',
    submission_deadline: new Date(Date.now() + 10 * 864e5).toISOString(), document_price: '500', fit_score: 82,
    score_reasons: ['يطابق نشاط NX'], requirements: ['سجل تجاري ساري', 'شهادة زكاة'], next_step: 'شراء الوثائق' });
  assert.equal(t1.created, true); assert.equal(t1.item.status, 'new');
  assert.ok(t1.item.days_to_deadline >= 9 && t1.item.days_to_deadline <= 10);
  await CO.updateTenderStatus(owner, t1.item.id, 'interested');
  // same source+ref updates, keeps owner pipeline status
  const t1b = await CO.upsertTender(agent, { title: 'تطوير منصة رقمية (محدث)', source: 'اعتماد', external_ref: 'T-100', fit_score: 85 });
  assert.equal(t1b.created, false); assert.equal(t1b.deduped, true);
  assert.equal(t1b.item.id, t1.item.id); assert.equal(t1b.item.status, 'interested');
  assert.equal(t1b.item.fit_score, 85); assert.equal(t1b.item.entity, 'جهة حكومية', 'partial update keeps other fields');
  // same URL dedupes too
  const t1c = await CO.upsertTender(agent, { title: 'نسخة بالرابط', source_url: 'https://example.com/t/100/' });
  assert.equal(t1c.item.id, t1.item.id);
  const t2 = await CO.upsertTender(owner, { title: 'فرصة أخرى', source: 'اعتماد', external_ref: 'T-200', fit_score: 40 });
  const list = await CO.listTenders(owner, {});
  assert.equal(list.total, 2); assert.equal(list.items[0].id, t1.item.id, 'highest score first');
  assert.deepEqual(list.sources, ['اعتماد']); assert.equal(list.counts.interested, 1);
  // 6.171 filters: type / region / entity / min score / deadline window
  const dp = await CO.upsertTender(owner, { title: 'شراء مباشر لخدمة سحابية', entity: 'جمعية أهلية', source: 'تنافُس',
    external_ref: 'N-1', tender_type: 'direct_purchase', region: 'جدة', fit_score: 60,
    submission_deadline: new Date(Date.now() + 3 * 864e5).toISOString() });
  assert.equal((await CO.listTenders(owner, { tender_type: 'direct_purchase' })).total, 1);
  assert.equal((await CO.listTenders(owner, { region: 'جدة' })).items[0].id, dp.item.id);
  assert.equal((await CO.listTenders(owner, { entity: 'جمعية أهلية' })).total, 1);
  assert.equal((await CO.listTenders(owner, { min_score: 70 })).total, 1);
  assert.equal((await CO.listTenders(owner, { deadline_days: 7 })).total, 1);
  const faceted = await CO.listTenders(owner, {});
  assert.deepEqual(faceted.regions.sort(), ['الرياض', 'جدة'].sort());
  assert.ok(faceted.entities.includes('جمعية أهلية'));
  await CO.deleteTender(owner, dp.item.id);

  const note = await CO.addTenderNote(owner, t1.item.id, 'نتابع شراء الوثائق غداً');
  const detail = await CO.getTender(owner, t1.item.id);
  assert.equal(detail.notes.length, 1); assert.equal(detail.notes[0].body, 'نتابع شراء الوثائق غداً');
  await assert.rejects(() => CO.deleteTenderNote(agent, t1.item.id, note.note.id), /tenders\.manage/);
  await CO.deleteTenderNote(owner, t1.item.id, note.note.id);
  assert.equal((await CO.getTender(owner, t1.item.id)).notes.length, 0);

  await assert.rejects(() => CO.saveTenderSettings(agent, { instructions: 'x' }), /tenders\.manage/);
  const saved = await CO.saveTenderSettings(owner, { instructions: 'ابحث في اعتماد عن منصات رقمية',
    include_keywords: ['منصة رقمية', 'ربط حكومي'], exclude_keywords: 'إنشاءات\nتوريد أجهزة',
    activities: ['تقنية المعلومات'], regions: ['الرياض'], sources: ['اعتماد'],
    min_estimated_value: '50000', max_estimated_value: '2000000', min_days_to_deadline: 7,
    scoring_guidance: 'الملاءمة أولاً', exclusions: 'لا مقاولات إنشائية', required_output_fields: ['submission_deadline'] });
  assert.equal(saved.settings.instructions, 'ابحث في اعتماد عن منصات رقمية');
  assert.deepEqual(saved.settings.exclude_keywords, ['إنشاءات', 'توريد أجهزة']);
  assert.equal(saved.settings.min_days_to_deadline, 7);
  await assert.rejects(() => CO.saveTenderSettings(owner, { min_estimated_value: '10', max_estimated_value: '5' }), /must not exceed/);
  const ins2 = await CO.tenderSearchInstructions(agent);
  assert.equal(ins2.settings.instructions, 'ابحث في اعتماد عن منصات رقمية');
  assert.equal(ins2.settings.is_default, false);
  const partial = await CO.saveTenderSettings(owner, { min_days_to_deadline: 9 });
  assert.equal(partial.settings.instructions, 'ابحث في اعتماد عن منصات رقمية', 'partial save keeps owner settings');
  assert.equal(partial.settings.min_days_to_deadline, 9);

  await assert.rejects(() => CO.deleteTender(agent, t2.item.id), /tenders\.manage/);
  await CO.addTenderNote(owner, t2.item.id, 'ملاحظة ستحذف مع الفرصة');
  await CO.deleteTender(owner, t2.item.id);
  await assert.rejects(() => CO.getTender(owner, t2.item.id), /not found/);
  assert.equal((await pool.query('SELECT count(*)::int n FROM tender_notes WHERE tender_id=$1', [t2.item.id])).rows[0].n, 0);

  const audit = (await pool.query(
    `SELECT action FROM audit_logs WHERE entity_type IN ('tender_opportunity','tender_settings') ORDER BY id`)).rows.map(r => r.action);
  for (const a of ['tender.create', 'tender.update', 'tender.status', 'tender.note', 'tender.note_delete', 'tender.settings', 'tender.delete']) {
    assert.ok(audit.includes(a), `audit ${a}`);
  }
  await assert.rejects(() => CO.listTenders(nobody, {}), /tenders\.read/);
  await assert.rejects(() => CO.upsertTender(owner, { title: 'x', fit_score: 101 }), /fit_score/);
});

test('summary boundaries are Asia/Riyadh calendar (today / Sunday week / month)', () => {
  // Thursday 2026-12-24 00:30 Riyadh
  const b = CO.summaryBoundaries(new Date('2026-12-24T00:30:00+03:00'));
  assert.equal(b.today_start, '2026-12-23T21:00:00.000Z');
  assert.equal(b.week_start, '2026-12-19T21:00:00.000Z', 'week starts Sunday 2026-12-20 Riyadh');
  assert.equal(b.month_start, '2026-11-30T21:00:00.000Z');
  // Sunday 00:30 Riyadh: week and today start together
  const sun = CO.summaryBoundaries(new Date('2026-12-20T00:30:00+03:00'));
  assert.equal(sun.week_start, sun.today_start);
  // 1 January 00:30 Riyadh: month and today start together
  const jan = CO.summaryBoundaries(new Date('2027-01-01T00:30:00+03:00'));
  assert.equal(jan.month_start, jan.today_start);
  assert.equal(jan.today_start, '2026-12-31T21:00:00.000Z');
});

test('executor cadence math: daily / weekly / custom hours, due and overdue (6.173)', () => {
  const now = new Date('2026-12-24T12:00:00Z');
  const row = (over) => ({ executor_enabled: true, executor_cadence: 'daily', executor_interval_hours: 24,
    executor_last_run_at: null, ...over });
  // never passed: due now, no next due yet
  let ex = CO.executorStatusOf(row({}), now);
  assert.equal(ex.due_now, true); assert.equal(ex.next_due_at, null); assert.equal(ex.overdue, false);
  // daily: passed 23h ago -> not due; 25h ago -> due + overdue
  ex = CO.executorStatusOf(row({ executor_last_run_at: '2026-12-23T13:00:00Z' }), now);
  assert.equal(ex.next_due_at, '2026-12-24T13:00:00.000Z'); assert.equal(ex.due_now, false);
  ex = CO.executorStatusOf(row({ executor_last_run_at: '2026-12-23T11:00:00Z' }), now);
  assert.equal(ex.due_now, true); assert.equal(ex.overdue, true);
  // weekly: 6 days ago not due, 8 days due
  ex = CO.executorStatusOf(row({ executor_cadence: 'weekly', executor_last_run_at: '2026-12-18T12:00:00Z' }), now);
  assert.equal(ex.effective_interval_hours, 168); assert.equal(ex.due_now, false);
  ex = CO.executorStatusOf(row({ executor_cadence: 'weekly', executor_last_run_at: '2026-12-16T12:00:00Z' }), now);
  assert.equal(ex.due_now, true);
  // custom every 6 hours
  ex = CO.executorStatusOf(row({ executor_cadence: 'custom', executor_interval_hours: 6,
    executor_last_run_at: '2026-12-24T07:00:00Z' }), now);
  assert.equal(ex.effective_interval_hours, 6); assert.equal(ex.next_due_at, '2026-12-24T13:00:00.000Z');
  assert.equal(ex.due_now, false);
  ex = CO.executorStatusOf(row({ executor_cadence: 'custom', executor_interval_hours: 6,
    executor_last_run_at: '2026-12-24T05:00:00Z' }), now);
  assert.equal(ex.due_now, true);
  // disabled: never due
  ex = CO.executorStatusOf(row({ executor_enabled: false, executor_last_run_at: '2026-01-01T00:00:00Z' }), now);
  assert.equal(ex.due_now, false); assert.equal(ex.overdue, false);
});

test('tender summary counts, unread badge count, mark read single/all (6.173)', async () => {
  await pool.query('DELETE FROM tender_opportunities');
  const b = CO.summaryBoundaries();
  const mk = async (title, createdAt) => {
    const t = await CO.upsertTender(agent, { title, entity: 'جهة ' + title, source: 'اعتماد', external_ref: title });
    await pool.query('UPDATE tender_opportunities SET created_at=$1 WHERE id=$2', [createdAt, t.item.id]);
    return t.item;
  };
  const stamps = [new Date().toISOString(),
    new Date(Date.parse(b.today_start) - 3600e3).toISOString(),
    new Date(Date.parse(b.month_start) - 7200e3).toISOString()];
  const items = [];
  for (let i = 0; i < stamps.length; i++) items.push(await mk('فرصة-' + i, stamps[i]));
  const expect = (key) => stamps.filter(t => t >= b[key]).length;
  const sum = await CO.tenderSummary(owner);
  assert.equal(sum.total, 3);
  assert.equal(sum.today, expect('today_start'));
  assert.equal(sum.week, expect('week_start'));
  assert.equal(sum.month, expect('month_start'));
  assert.equal(sum.unread, 3, 'new opportunities are unread');
  assert.equal(sum.newest.title, 'فرصة-0'); assert.equal(sum.newest.entity, 'جهة فرصة-0');
  assert.equal(sum.newest.unread, true);
  assert.equal((await CO.tenderAttention(owner)).unread, 3, 'sidebar badge count');
  const listed = await CO.listTenders(owner, {});
  assert.equal(listed.summary.unread, 3);
  assert.ok(listed.items.every(i => i.unread));

  const one = await CO.markTenderRead(owner, items[0].id);
  assert.equal(one.item.unread, false); assert.ok(one.item.read_at); assert.equal(one.unread, 2);
  const again = await CO.markTenderRead(owner, items[0].id);
  assert.equal(again.unread, 2, 'mark-read is idempotent');
  await assert.rejects(() => CO.markTenderRead(finance, items[1].id), /tenders\.write/);
  await assert.rejects(() => CO.tenderSummary(nobody), /tenders\.read/);
  const all = await CO.markAllTendersRead(owner);
  assert.equal(all.marked, 2); assert.equal(all.unread, 0);
  assert.equal((await CO.tenderAttention(owner)).unread, 0);
  assert.equal((await CO.markAllTendersRead(owner)).marked, 0);
  const audit = (await pool.query(
    `SELECT action FROM audit_logs WHERE action IN ('tender.read','tender.read_all') ORDER BY id`)).rows.map(r => r.action);
  assert.deepEqual(audit, ['tender.read', 'tender.read_all']);
});

test('executor settings + recorded pass end to end (6.173)', async () => {
  // default: enabled, daily, never passed -> due now
  let ex = (await CO.tenderExecutorStatus(agent)).executor;
  assert.equal(ex.enabled, true); assert.equal(ex.cadence, 'daily'); assert.equal(ex.due_now, true);
  // instructions payload carries the executor contract
  const ins = await CO.tenderSearchInstructions(agent);
  assert.equal(ins.settings.executor.cadence, 'daily');
  assert.match(ins.binding, /record_tender_executor_pass/);
  assert.match(ins.binding, /due_now/);
  // only tenders.manage configures the cadence
  await assert.rejects(() => CO.saveTenderExecutor(agent, { cadence: 'weekly' }), /tenders\.manage/);
  await assert.rejects(() => CO.saveTenderExecutor(owner, { cadence: 'hourly' }), /cadence/);
  await assert.rejects(() => CO.saveTenderExecutor(owner, { cadence: 'custom', interval_hours: 0 }), /interval_hours/);
  await assert.rejects(() => CO.saveTenderExecutor(owner, { cadence: 'custom', interval_hours: 721 }), /interval_hours/);
  ex = (await CO.saveTenderExecutor(owner, { cadence: 'custom', interval_hours: 6 })).executor;
  assert.equal(ex.cadence, 'custom'); assert.equal(ex.effective_interval_hours, 6);
  // recording a pass stamps last run/result and clears due (ai_agent may)
  await assert.rejects(() => CO.recordTenderExecutorPass(agent, { found_count: 2, added_count: 3 }), /must not exceed/);
  ex = (await CO.recordTenderExecutorPass(agent, { found_count: 11, added_count: 4, summary: 'أربع فرص جديدة' })).executor;
  assert.ok(ex.last_run_at); assert.equal(ex.last_found, 11); assert.equal(ex.last_added, 4);
  assert.equal(ex.last_summary, 'أربع فرص جديدة'); assert.equal(ex.due_now, false);
  assert.ok(Date.parse(ex.next_due_at) > Date.now() + 5 * 3600e3, 'next due ~6h out');
  // backdate the pass beyond the custom interval -> due + overdue again
  await pool.query("UPDATE tender_settings SET executor_last_run_at = now() - interval '7 hours' WHERE id=1");
  ex = (await CO.tenderExecutorStatus(owner)).executor;
  assert.equal(ex.due_now, true); assert.equal(ex.overdue, true);
  // weekly + disabled
  ex = (await CO.saveTenderExecutor(owner, { cadence: 'weekly' })).executor;
  assert.equal(ex.effective_interval_hours, 168); assert.equal(ex.due_now, false);
  ex = (await CO.saveTenderExecutor(owner, { enabled: false })).executor;
  assert.equal(ex.enabled, false); assert.equal(ex.due_now, false);
  await CO.saveTenderExecutor(owner, { enabled: true, cadence: 'daily' });
  const audit = (await pool.query(
    `SELECT action FROM audit_logs WHERE action LIKE 'tender.executor%' ORDER BY id`)).rows.map(r => r.action);
  assert.ok(audit.includes('tender.executor_settings') && audit.includes('tender.executor_pass'));
  // saving executor settings alone must not consume the default instructions
  await pool.query("UPDATE tender_settings SET instructions='', updated_by=NULL WHERE id=1");
  await CO.saveTenderExecutor(owner, { cadence: 'weekly' });
  const s = (await CO.tenderSettings(owner)).settings;
  assert.equal(s.is_default, true, 'default instructions survive an executor-only save');
  assert.equal(s.executor.cadence, 'weekly');
});

test('tender source links: defaults, normalization/dedupe, delete sticks, disabled excluded (6.174)', async () => {
  // unit: normalization + dedupe by normalized URL
  assert.equal(CO.normalizeSourceUrl('tanafos.sa/'), 'https://tanafos.sa');
  assert.equal(CO.normalizeSourceUrl('https://www.TANAFOS.sa:443/tenders/'), 'https://tanafos.sa/tenders');
  assert.throws(() => CO.normalizeSourceUrl('ftp://x.sa'), /http/);
  assert.throws(() => CO.normalizeSourceUrl('not a url'), /valid URL|website/);
  assert.throws(() => CO.normalizeSourceUrl(''), /required/);
  const norm = CO.normalizeSourceLinks([
    { url: 'tanafos.sa' }, { name: 'تنافُس', url: 'https://www.tanafos.sa/' },
    { url: 'https://example.sa/opp', enabled: false, note: 'خاص' }, 'forsah.sa']);
  assert.equal(norm.length, 3, 'duplicate normalized URL deduped');
  assert.equal(norm[0].name, 'tanafos.sa', 'name defaults to host');
  assert.equal(norm[1].enabled, false); assert.equal(norm[2].url, 'https://forsah.sa');

  // defaults shown while never saved (instructions were reset to defaults above)
  let s = (await CO.tenderSettings(owner)).settings;
  assert.equal(s.source_links_is_default, true);
  assert.deepEqual(s.source_links.map(x => x.url),
    ['https://tenders.etimad.sa', 'https://tanafos.sa', 'https://forsah.sa']);
  let ins = await CO.tenderSearchInstructions(agent);
  assert.equal(ins.settings.source_links.length, 3, 'MCP sees default sources');
  assert.match(ins.binding, /CUMULATIVE/);
  assert.match(ins.binding, /EVERY enabled source link/);
  assert.match(ins.binding, /never override the written scope/);
  assert.match(ins.binding, /sources_checked/);

  // only tenders.manage saves sources
  await assert.rejects(() => CO.saveTenderSourceLinks(agent, { source_links: [] }), /tenders\.manage/);
  await assert.rejects(() => CO.saveTenderSourceLinks(owner, { source_links: [{ url: 'ftp://x.sa' }] }), /http/);

  // owner deletes a default (Forsah) and disables Tanafos: explicit list sticks
  const saved = await CO.saveTenderSourceLinks(owner, { source_links: [
    { name: 'منصة اعتماد', url: 'https://tenders.etimad.sa', enabled: true },
    { name: 'منصة تنافُس', url: 'https://tanafos.sa', enabled: false },
    { url: 'chamber.example.sa/tenders', note: 'غرفة تجارية' }] });
  assert.equal(saved.source_links_is_default, false);
  assert.equal(saved.source_links[2].name, 'chamber.example.sa');
  s = (await CO.tenderSettings(owner)).settings;
  assert.equal(s.source_links_is_default, false);
  assert.equal(s.source_links.length, 3);
  assert.ok(!s.source_links.some(x => x.url.includes('forsah')), 'deleted default does not resurrect');
  ins = await CO.tenderSearchInstructions(agent);
  assert.deepEqual(ins.settings.source_links.map(x => x.url),
    ['https://tenders.etimad.sa', 'https://chamber.example.sa/tenders'],
    'disabled source excluded from MCP instructions');

  // saving instructions without source_links keeps the explicit list;
  // update via saveTenderSettings (MCP update_tender_search_instructions path)
  await CO.saveTenderSettings(owner, { min_days_to_deadline: 3 });
  s = (await CO.tenderSettings(owner)).settings;
  assert.equal(s.source_links.length, 3, 'instructions save does not resurrect defaults');
  const viaSettings = await CO.saveTenderSettings(owner, { source_links: [{ url: 'tanafos.sa' }] });
  assert.deepEqual(viaSettings.settings.source_links.map(x => x.url), ['https://tanafos.sa']);
  assert.equal(viaSettings.settings.source_links_is_default, false);
  const audit = (await pool.query(
    `SELECT action FROM audit_logs WHERE action='tender.source_links' ORDER BY id`)).rows;
  assert.ok(audit.length >= 1, 'source links audited');
});

test('executor pass request + sources_checked round-trip (6.174)', async () => {
  await CO.saveTenderExecutor(owner, { enabled: true, cadence: 'weekly' });
  await CO.recordTenderExecutorPass(agent, { found_count: 5, added_count: 1, summary: 'مرور',
    sources_checked: ['منصة اعتماد', 'https://tanafos.sa'] });
  let ex = (await CO.tenderExecutorStatus(agent)).executor;
  assert.deepEqual(ex.last_sources_checked, ['منصة اعتماد', 'https://tanafos.sa']);
  assert.equal(ex.due_now, false, 'weekly cadence not due');
  assert.equal(ex.pending_request, null);

  // only tenders.manage requests/cancels
  await assert.rejects(() => CO.requestTenderExecutorPass(agent, {}), /tenders\.manage/);
  await assert.rejects(() => CO.cancelTenderExecutorRequest(agent), /tenders\.manage/);

  ex = (await CO.requestTenderExecutorPass(owner, { note: 'ركّز على الشراء المباشر' })).executor;
  assert.equal(ex.due_now, true, 'request makes pass due immediately regardless of cadence');
  assert.equal(ex.pending_request.note, 'ركّز على الشراء المباشر');
  assert.equal(ex.pending_request.requested_by, 'owner@nx.sa');
  assert.ok(ex.pending_request.requested_at);
  const ins = await CO.tenderSearchInstructions(agent);
  assert.equal(ins.settings.executor.pending_request.note, 'ركّز على الشراء المباشر');
  assert.match(ins.binding, /pending_request/);

  // cancel clears it and due returns to cadence
  const cancelled = await CO.cancelTenderExecutorRequest(owner);
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.executor.pending_request, null);
  assert.equal(cancelled.executor.due_now, false);
  assert.equal((await CO.cancelTenderExecutorRequest(owner)).cancelled, false, 'cancel is idempotent');

  // request again; recording the pass clears it and stores sources_checked
  await CO.requestTenderExecutorPass(owner, {});
  ex = (await CO.recordTenderExecutorPass(agent, { found_count: 3, added_count: 0,
    summary: 'لا جديد؛ تنافُس يحتاج تسجيل دخول', sources_checked: ['منصة اعتماد'] })).executor;
  assert.equal(ex.pending_request, null, 'recorded pass clears the request');
  assert.deepEqual(ex.last_sources_checked, ['منصة اعتماد']);
  const audit = (await pool.query(
    `SELECT action FROM audit_logs WHERE action LIKE 'tender.executor_request%' ORDER BY id`)).rows.map(r => r.action);
  assert.deepEqual(audit, ['tender.executor_request', 'tender.executor_request_cancel', 'tender.executor_request']);
});
