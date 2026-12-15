'use strict';
/* Landing design guide (owner 6.56). One authoritative, owner-edited set of rules for every landing
 * page, edited in /admin → Settings → Landing design guide (structured sections and plain-language
 * rules, never raw JSON) and served to every AI client through MCP (get_landing_design_guide,
 * get_landing_standards, resource nx://guide/landing-design).
 *
 * - Append-only versions (landing_guide_versions): every save and every restore is a new version,
 *   with a summary of what changed; nothing is overwritten. Version 0 is the built-in default.
 * - Only a signed-in person with settings.manage edits it. No MCP or API-token identity can change
 *   it, so an AI client can never rewrite the rules it must follow.
 * - Enforcement: while `enforce` is on, create_landing_page over MCP is refused until the calling
 *   identity has read the current version within `read_valid_hours` (landing_guide_reads). */
const crypto = require('crypto');
const { query, tx } = require('../../db/pool');
const { requirePerm, can, actorKey } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { getSetting, putSetting } = require('../../core/settings');
const { HttpError } = require('../../lib/http');
const DEFAULT = require('./default');
const ID = require('./identity');

const LEVELS = ['must', 'should', 'never'];
const LEVEL_EN = { must: 'MUST', should: 'SHOULD', never: 'NEVER' };
const LEVEL_AR = { must: 'إلزامي', should: 'موصى به', never: 'ممنوع' };
const LIMITS = { intro: 2000, sections: 30, title: 120, summary: 400, rules: 60, text: 800, note: 300 };
const SETTING_DEFAULTS = { enforce: true, read_valid_hours: 24 };
const HOURS = [1, 168];

const bad = (msg) => new HttpError(400, msg, 'bad_request');
// Plain text only: strip control characters (keep new lines), collapse trailing spaces.
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').replace(/[ \t]+\n/g, '\n').trim().slice(0, max);
const rid = () => 'r' + crypto.randomBytes(4).toString('hex');

function normalize(input) {
  if (!input || typeof input !== 'object') throw bad('content is required');
  const sections = Array.isArray(input.sections) ? input.sections : null;
  if (!sections || !sections.length) throw bad('the guide needs at least one section');
  if (sections.length > LIMITS.sections) throw bad(`at most ${LIMITS.sections} sections`);
  const keys = new Set(); const ids = new Set();
  const out = { intro: clean(input.intro, LIMITS.intro), sections: [] };
  sections.forEach((s, i) => {
    const title = clean(s && s.title, LIMITS.title);
    if (!title) throw bad(`section ${i + 1} needs a title`);
    let key = String((s && s.key) || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) || `s${i + 1}`;
    while (keys.has(key)) key = `${key}-${i + 1}`;
    keys.add(key);
    const rules = Array.isArray(s.rules) ? s.rules : [];
    if (rules.length > LIMITS.rules) throw bad(`section "${title}": at most ${LIMITS.rules} rules`);
    const outRules = [];
    for (const x of rules) {
      const text = clean(x && x.text, LIMITS.text + 1);
      if (!text) continue; // an empty line the editor left behind
      if (text.length > LIMITS.text) throw bad(`section "${title}": a rule is longer than ${LIMITS.text} characters`);
      const level = LEVELS.includes(x.level) ? x.level : 'must';
      let id = /^[a-z0-9]{2,16}$/.test(String(x.id || '')) ? String(x.id) : rid();
      while (ids.has(id)) id = rid();
      ids.add(id);
      outRules.push({ id, level, text, on: x.on !== false });
    }
    out.sections.push({ key, title, summary: clean(s.summary, LIMITS.summary), rules: outRules });
  });
  // Structured blocks (owner 6.61): exact identity tokens that drive the design system, and the form standard.
  out.identity = ID.normalizeIdentity(input.identity, bad);
  out.form = ID.normalizeForm(input.form, bad);
  return out;
}
// Versions saved before 6.61 have no identity/form block: they read as the defaults.
const withBlocks = (c) => ({ ...c, identity: ID.normalizeIdentity(c.identity, bad), form: ID.normalizeForm(c.form, bad) });

// Rendering cache stamp: changes whenever the live guide changes, so identity.css and the cached pages refresh.
let stamp = Date.now().toString(36);
const touch = () => { stamp = Date.now().toString(36); try { require('../landing/service').bumpCache(); } catch (e) { /* landing not loaded */ } };
let live = null; // { stamp, identity, form }
async function liveBlocks() {
  if (live && live.stamp === stamp) return live;
  const cur = await current();
  live = { stamp, version: cur.version, identity: cur.content.identity, form: cur.content.form };
  return live;
}
const cssStamp = () => stamp;

// What changed between two contents, by rule id and section key (shown in the version history).
function diff(prev, next) {
  const rules = (c) => new Map(c.sections.flatMap(s => s.rules.map(r => [r.id, { ...r, section: s.title }])));
  const a = rules(prev); const b = rules(next);
  const added = [...b.values()].filter(r => !a.has(r.id)).map(r => ({ section: r.section, text: r.text, level: r.level }));
  const removed = [...a.values()].filter(r => !b.has(r.id)).map(r => ({ section: r.section, text: r.text, level: r.level }));
  const edited = [...b.values()].filter(r => a.has(r.id) && (a.get(r.id).text !== r.text || a.get(r.id).level !== r.level || a.get(r.id).on !== r.on))
    .map(r => { const o = a.get(r.id); return { section: r.section, text: r.text, level: r.level, was: { text: o.text !== r.text ? o.text : undefined, level: o.level !== r.level ? o.level : undefined, on: o.on !== r.on ? o.on : undefined } }; });
  const sa = new Map(prev.sections.map(s => [s.key, s])); const sb = new Map(next.sections.map(s => [s.key, s]));
  const sections = {
    added: [...sb.keys()].filter(k => !sa.has(k)).map(k => sb.get(k).title),
    removed: [...sa.keys()].filter(k => !sb.has(k)).map(k => sa.get(k).title),
    changed: [...sb.keys()].filter(k => sa.has(k) && (sa.get(k).title !== sb.get(k).title || sa.get(k).summary !== sb.get(k).summary)).map(k => sb.get(k).title),
  };
  const changedKeys = (a2, b2) => Object.keys({ ...(a2 || {}), ...(b2 || {}) }).filter(k => (a2 || {})[k] !== (b2 || {})[k]);
  return { added, removed, edited, sections, intro_changed: prev.intro !== next.intro,
    identity: changedKeys(prev.identity, next.identity), form: changedKeys(prev.form, next.form),
    order_changed: JSON.stringify(prev.sections.map(s => [s.key, s.rules.map(r => r.id)])) !== JSON.stringify(next.sections.map(s => [s.key, s.rules.map(r => r.id)])) };
}

function stats(c) {
  const all = c.sections.flatMap(s => s.rules); const on = all.filter(r => r.on);
  return { sections: c.sections.length, rules: all.length, active: on.length, must: on.filter(r => r.level === 'must').length,
    should: on.filter(r => r.level === 'should').length, never: on.filter(r => r.level === 'never').length };
}

// The text every AI client reads. Only active rules; levels in English and Arabic so any client understands.
function markdown(c, meta = {}) {
  const lines = [`# NX landing design guide (version ${meta.version ?? 0})`, '',
    'MANDATORY for every NX landing page you create or redesign. It is written and kept by the owner in /admin → Settings → Landing design guide, and it overrides any default style or habit.',
    'MUST and NEVER rules are binding. SHOULD rules apply unless you state a clear reason in your summary. When the guide and a general standard differ, the guide wins.', ''];
  if (meta.updated_at) lines.push(`Last updated: ${new Date(meta.updated_at).toISOString().slice(0, 10)}${meta.updated_by ? ` by ${meta.updated_by}` : ''}`, '');
  if (c.intro) lines.push(c.intro, '');
  for (const s of c.sections) {
    const rs = s.rules.filter(r => r.on);
    if (!rs.length) continue;
    lines.push(`## ${s.title}`); if (s.summary) lines.push(s.summary);
    lines.push('');
    for (const r of rs) lines.push(`- [${LEVEL_EN[r.level]} · ${LEVEL_AR[r.level]}] ${r.text}`);
    lines.push('');
  }
  lines.push(ID.markdown(c.identity, c.form), '');
  return lines.join('\n').trim() + '\n';
}

async function current(db = { query }) {
  const row = (await db.query('SELECT * FROM landing_guide_versions ORDER BY version DESC LIMIT 1')).rows[0];
  if (!row) return { version: 0, content: normalize(DEFAULT), note: null, created_by: null, created_at: null, restored_from: null, builtin: true };
  return { ...row, content: withBlocks(row.content), builtin: false };
}
async function guideSettings(db = { query }) { return { ...SETTING_DEFAULTS, ...(await getSetting(db, 'landing_guide')) }; }

const canEdit = (actor) => actor.type === 'user' && can(actor, 'settings.manage');
function requireEditor(actor) {
  requirePerm(actor, 'settings.manage');
  // A person edits the rules; AI clients (MCP and API tokens) only read them.
  if (actor.type !== 'user') throw new HttpError(403, 'the landing design guide is edited by a signed-in person in /admin only', 'forbidden');
}

function present(cur, set, actor) {
  return { version: cur.version, builtin: cur.builtin, content: cur.content, note: cur.note, updated_by: cur.created_by, updated_at: cur.created_at,
    restored_from: cur.restored_from, stats: stats(cur.content), settings: set, levels: LEVELS, limits: LIMITS, hours: HOURS, editable: canEdit(actor),
    tokens: ID.TOKENS, fonts: ID.FONTS, base_fields: ID.BASE_FIELDS, form_limits: ID.FORM_LIMITS, defaults: { identity: ID.DEFAULT_IDENTITY, form: ID.DEFAULT_FORM } };
}

async function get(actor) {
  requirePerm(actor, 'landing.read');
  return present(await current(), await guideSettings(), actor);
}

async function insertVersion(db, actor, cur, content, { note, restored_from = null }) {
  const changes = diff(cur.content, content);
  const version = cur.version + 1;
  await db.query(`INSERT INTO landing_guide_versions(version, content, note, restored_from, changes, created_by, created_by_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [version, content, note || null, restored_from, changes, actor.label, actor.userId || null]);
  await audit(db, actor, restored_from == null ? 'landing_guide.save' : 'landing_guide.restore', { entityType: 'landing_guide', entityId: version,
    before: { version: cur.version }, after: { version, ...stats(content) }, meta: { note: note || null, restored_from, changes: { added: changes.added.length, removed: changes.removed.length, edited: changes.edited.length } } });
  return version;
}

async function save(actor, { content, note, expected_version } = {}) {
  requireEditor(actor);
  const next = normalize(content);
  await tx(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(7746056)');
    const cur = await current(db);
    if (expected_version != null && Number(expected_version) !== cur.version) {
      throw new HttpError(409, `the guide changed since you opened it (now version ${cur.version}); reload and apply your edits again`, 'version_conflict');
    }
    if (JSON.stringify(cur.content) === JSON.stringify(next)) throw bad('nothing changed');
    await insertVersion(db, actor, cur, next, { note: clean(note, LIMITS.note) });
  });
  touch();
  return get(actor);
}

async function listVersions(actor) {
  requirePerm(actor, 'landing.read');
  const { rows } = await query('SELECT version, note, restored_from, changes, created_by, created_at, content FROM landing_guide_versions ORDER BY version DESC LIMIT 200');
  const items = rows.map(({ content, ...v }) => ({ ...v, stats: stats(content) }));
  items.push({ version: 0, note: 'النسخة الأصلية المدمجة في المنصة', restored_from: null, changes: {}, created_by: 'NX', created_at: null, stats: stats(normalize(DEFAULT)), builtin: true });
  return { items, current: rows[0] ? rows[0].version : 0 };
}

async function versionContent(db, v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw bad('version must be a whole number');
  if (n === 0) return { version: 0, content: normalize(DEFAULT), created_by: 'NX', created_at: null, note: null };
  const row = (await db.query('SELECT * FROM landing_guide_versions WHERE version=$1', [n])).rows[0];
  if (!row) throw new HttpError(404, `guide version ${n} not found`, 'not_found');
  return { ...row, content: withBlocks(row.content) };
}

async function getVersion(actor, v) {
  requirePerm(actor, 'landing.read');
  const row = await versionContent({ query }, v);
  return { version: row.version, content: row.content, note: row.note, created_by: row.created_by, created_at: row.created_at,
    stats: stats(row.content), markdown: markdown(row.content, { version: row.version, updated_at: row.created_at, updated_by: row.created_by }) };
}

async function restore(actor, v, { note } = {}) {
  requireEditor(actor);
  await tx(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(7746056)');
    const cur = await current(db);
    const old = await versionContent(db, v);
    if (old.version === cur.version) throw bad('this version is already the live guide');
    await insertVersion(db, actor, cur, old.content, { note: clean(note, LIMITS.note) || `استرجاع الإصدار ${old.version}`, restored_from: old.version });
  });
  touch();
  return get(actor);
}

async function updateSettings(actor, b = {}) {
  requireEditor(actor);
  const hours = Number(b.read_valid_hours);
  if (!Number.isInteger(hours) || hours < HOURS[0] || hours > HOURS[1]) throw bad(`read_valid_hours must be ${HOURS[0]} to ${HOURS[1]}`);
  const next = { enforce: b.enforce !== false, read_valid_hours: hours };
  await tx(async (db) => {
    const before = await guideSettings(db);
    await putSetting(db, 'landing_guide', next);
    await audit(db, actor, 'settings.landing_guide', { entityType: 'setting', entityId: 'landing_guide', before, after: next });
  });
  return get(actor);
}

// What an AI client receives. Reading it records the version for this identity (enforcement below).
async function forAI(actor) {
  requirePerm(actor, 'landing.read');
  const cur = await current();
  await query(`INSERT INTO landing_guide_reads(actor_key, version, read_at) VALUES ($1,$2,now())
    ON CONFLICT (actor_key) DO UPDATE SET version=EXCLUDED.version, read_at=now()`, [actorKey(actor), cur.version]);
  const active = cur.content.sections.map(s => ({ title: s.title, summary: s.summary, rules: s.rules.filter(r => r.on).map(({ level, text }) => ({ level, text })) })).filter(s => s.rules.length);
  return { name: 'LANDING_DESIGN_GUIDE', mandatory: true, version: cur.version, updated_at: cur.created_at, updated_by: cur.created_by,
    how_to: 'Follow every MUST and NEVER rule. Apply SHOULD rules unless you state a reason. This guide overrides the general standards where they differ. Mention in your summary which guide version you followed.',
    text: markdown(cur.content, { version: cur.version, updated_at: cur.created_at, updated_by: cur.created_by }), sections: active,
    identity: { tokens: ID.TOKENS.map(t => ({ key: t.key, css_var: t.css, value: t.kind === 'number' ? `${cur.content.identity[t.key]}${t.unit}` : cur.content.identity[t.key], use: t.note })), fonts: ID.FONTS,
      note: 'These values drive the campaign design system (CSS variables on .lpx). Use the variables; never add yellow or off-brand colours.' },
    form_standard: { ...cur.content.form, base_fields: ID.BASE_FIELDS.map(b => ({ key: b.key, type: b.type, required: b.key !== 'email' || cur.content.form.email_required })),
      note: 'create_form, update_form and attach_form_to_landing_page refuse forms that miss the standard; the success confirmation is the shared component.' } };
}

// Gate for AI page creation over MCP (create_landing_page, duplicate_landing_page): the caller must have read the current guide recently.
async function assertRead(actor) {
  if (!actor || actor.channel !== 'mcp') return;
  const set = await guideSettings();
  if (!set.enforce) return;
  const cur = await current();
  const r = (await query('SELECT version, read_at FROM landing_guide_reads WHERE actor_key=$1', [actorKey(actor)])).rows[0];
  const fresh = r && r.version === cur.version && Date.now() - new Date(r.read_at).getTime() <= set.read_valid_hours * 3600e3;
  if (!fresh) {
    const e = new HttpError(428, `Read the NX landing design guide first: call get_landing_design_guide (or get_landing_standards with no name, which includes it; current version ${cur.version}), follow every MUST and NEVER rule, then call this tool again.`, 'design_guide_not_read');
    e.details = { current_version: cur.version, read_version: r ? r.version : null };
    throw e;
  }
}

// The form standard of the live guide applied to one form definition (used by MCP, the admin form builder and quality checks).
async function formIssues(form, lang) { return ID.formIssues(form, (await liveBlocks()).form, lang); }
async function identityCss() { return ID.css((await liveBlocks()).identity); }

module.exports = { get, save, listVersions, getVersion, restore, updateSettings, forAI, assertRead, current, markdown, normalize, diff, LEVELS,
  liveBlocks, formIssues, identityCss, cssStamp };
