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
