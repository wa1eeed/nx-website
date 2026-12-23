'use strict';
/* Content engine (owner 6.74): blog, blog-to-social and social, managed from /admin and from chat (MCP)
 * over the same services. The Hub holds the plan, the timing, the instructions, the approvals and the
 * log. Claude is the worker: the Hub starts it, it claims ONE run, reads the live instructions, does the
 * work and submits it; the checks in gates.js decide whether it may go on. engine.js does the rest. */
const crypto = require('crypto');
const { query, tx } = require('../../db/pool');
const { requirePerm, can } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { emit } = require('../../core/events');
const { putSetting } = require('../../core/settings');
const { HttpError } = require('../../lib/http');
const C = require('./connections');
const G = require('./gates');
const { tagText } = require('../tracking/utm');

const bad = (m, c = 'bad_request', details) => { const e = new HttpError(400, m, c); if (details) e.details = details; return e; };
const notFound = (m) => new HttpError(404, m, 'not_found');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
// Server-side UTM tagging (owner 6.98): the executor writes clean links, the Hub tags
// every NX link by channel and stream, so attribution never depends on the executor.
const tagPost = (text, channel, stream) => tagText(text, { source: channel, medium: stream === 'blog_social' ? 'blog-share' : 'social' });

// ---------------- Riyadh time (UTC+3 all year) ----------------
const OFF = 3 * 3600e3;
const local = (d) => new Date(new Date(d).getTime() + OFF);           // read it with getUTC*
const day = (d) => local(d).toISOString().slice(0, 10);
const at = (date, hm) => new Date(`${date}T${hm}:00+03:00`);
const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();   // 0 = Sunday
const addDays = (date, n) => new Date(new Date(`${date}T00:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10);

// ---------------- streams and their settings ----------------
const STREAMS = ['blog', 'blog_social', 'social'];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const SIZES = { twitter: { image: '1080x1350', video: '1080x1920' }, instagram: { image: '1080x1350', video: '1080x1920' }, tiktok: { image: '1080x1920', video: '1080x1920' } };
const DEFAULTS = {
  blog: { days: ALL_DAYS, run_times: ['05:37'], publish_time: '08:00', alert_after_minutes: 150, missed_email_enabled: true, missed_email_cooldown_hours: 24, review: 'auto', review_categories: [], min_words: 700, min_sources: 2, forbidden_words: [], chat_approval: false },
  blog_social: { days: ALL_DAYS, run_times: ['10:55', '18:55'], alert_after_minutes: 60, missed_email_enabled: true, missed_email_cooldown_hours: 24, review: 'auto', min_gap_minutes: 30, excluded_slugs: [], sizes: SIZES, forbidden_words: [], chat_approval: false },
  social: { days: ALL_DAYS, run_times: ['23:10'], alert_after_minutes: 180, missed_email_enabled: true, missed_email_cooldown_hours: 24, review: 'auto', horizon_days: 3, min_gap_minutes: 30, sizes: SIZES, forbidden_words: [], chat_approval: false,
    slots: { twitter: { week: ['07:45', '13:15', '21:30'], weekend: ['13:30', '17:00', '21:30'] }, instagram: { week: ['13:00', '17:00', '21:00'], weekend: ['13:00', '17:00', '21:00'] },
      tiktok: { week: ['17:00', '20:30', '22:30'], weekend: ['17:00', '20:30', '22:30'] } } },
};
const GUIDES = { 'blog-guide': 'دليل كتابة المقالات وتصميمها', 'blog-run': 'خطوات المقال اليومي', 'blog-social-run': 'تحويل المقال إلى منشورات', 'social-playbook': 'دليل محتوى السوشال ميديا', 'social-run': 'خطوات إنتاج السوشال اليومي' };
const STREAM_GUIDES = { blog: ['blog-guide', 'blog-run'], blog_social: ['social-playbook', 'blog-social-run'], social: ['social-playbook', 'social-run'], edit: ['blog-guide'] };
const OPEN_RUN = ['queued', 'fired', 'claimed'];
// A request from the Commands page is a run of the stream `command`; its kind says which section's rules apply.
const flowOf = (run) => (run.stream === 'command' ? require('./commands').FLOW[run.request.kind] || null : run.stream);
const isFree = (run) => run.stream === 'command' && !flowOf(run);

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
function cleanSettings(key, patch, cur) {
  const known = DEFAULTS[key]; const next = { ...cur };
  const int = (k, lo, hi) => { const n = Number(patch[k]); if (!Number.isInteger(n) || n < lo || n > hi) throw bad(`${k} must be ${lo} to ${hi}`); next[k] = n; };
  const times = (v, name, min = 0) => { const a = [...new Set((Array.isArray(v) ? v : []).map(x => String(x).trim()))].sort(); if (a.length < min || a.length > 8 || a.some(x => !HM.test(x))) throw bad(`${name}: ${min} to 8 times as HH:MM (24 hours, Riyadh)`); return a; };
  for (const k of Object.keys(patch)) {
    if (!(k in known)) throw bad(`unknown setting ${k} for ${key}`);
    if (k === 'days') { const a = [...new Set((Array.isArray(patch.days) ? patch.days : []).map(Number))].sort(); if (!a.length || a.some(d => !ALL_DAYS.includes(d))) throw bad('days: numbers 0 (Sunday) to 6 (Saturday)'); next.days = a; }
    else if (k === 'run_times') next.run_times = times(patch.run_times, 'run_times', 1);
    else if (k === 'publish_time') { if (!HM.test(patch.publish_time)) throw bad('publish_time must be HH:MM'); next.publish_time = patch.publish_time; }
    else if (k === 'alert_after_minutes') int(k, 15, 720);
    else if (k === 'missed_email_cooldown_hours') int(k, 1, 720);
    else if (k === 'missed_email_enabled') next.missed_email_enabled = patch.missed_email_enabled === true;
    else if (k === 'min_gap_minutes') int(k, 0, 240);
    else if (k === 'horizon_days') int(k, 1, 14);
    else if (k === 'min_words') int(k, 100, 5000);
    else if (k === 'min_sources') int(k, 0, 20);
    else if (k === 'review') { if (!['auto', 'review'].includes(patch.review)) throw bad('review must be auto or review'); next.review = patch.review; }
    else if (k === 'chat_approval') next.chat_approval = patch.chat_approval === true;
    else if (['review_categories', 'excluded_slugs', 'forbidden_words'].includes(k)) next[k] = [...new Set((Array.isArray(patch[k]) ? patch[k] : []).map(x => String(x).trim().slice(0, 100)).filter(Boolean))].slice(0, 300);
    else if (k === 'sizes') { const o = {}; for (const [ch, v] of Object.entries(patch.sizes || {})) { if (!C.CHANNELS.includes(ch)) throw bad(`unknown channel ${ch}`); o[ch] = {};
      for (const t of ['image', 'video']) if (v && v[t]) { if (!/^\d{3,4}x\d{3,4}$/.test(v[t])) throw bad(`${ch} ${t} size must look like 1080x1350`); o[ch][t] = v[t]; } } next.sizes = o; }
    else if (k === 'slots') { const o = {}; for (const [ch, v] of Object.entries(patch.slots || {})) { if (!C.CHANNELS.includes(ch)) throw bad(`unknown channel ${ch}`); o[ch] = { week: times((v || {}).week, `${ch} week`), weekend: times((v || {}).weekend, `${ch} weekend`) }; } next.slots = o; }
  }
  return next;
}
async function stream(key, db = { query }) {
  if (!STREAMS.includes(key)) throw bad(`stream must be one of ${STREAMS.join(', ')}`);
  const r = (await db.query('SELECT * FROM content_streams WHERE key=$1', [key])).rows[0];
  return { key, enabled: r.enabled, settings: { ...DEFAULTS[key], ...r.settings }, updated_by: r.updated_by, updated_at: r.updated_at };
}
/** The next time this stream starts by itself. */
function nextRun(s, now = new Date()) {
  if (!s.enabled) return null;
  for (let i = 0; i < 8; i++) {
    const d = addDays(day(now), i);
    if (s.settings.days.includes(weekday(d))) for (const t of s.settings.run_times) if (at(d, t) > now) return at(d, t);
  }
  return null;
}
async function updateStream(actor, key, b = {}) {
  requirePerm(actor, 'content.write');
  const before = await stream(key);
  // Who may approve, and the automatic or manual mode, are the owner's controls over the AI itself.
  if (actor.type !== 'user') for (const k of ['chat_approval', 'review', 'review_categories', 'forbidden_words', 'sizes', 'min_sources', 'min_words']) if (b.settings && b.settings[k] !== undefined) throw new HttpError(403, `${k} is changed by a person in /admin only`, 'forbidden');
  const settings = cleanSettings(key, b.settings || {}, before.settings);
  const enabled = b.enabled === undefined ? before.enabled : b.enabled === true;
  if (enabled && !before.enabled) {
    const missing = await setupGaps(key);
    if (missing.length) throw bad(`finish the setup first: ${missing.map(m => m.text).join('، ')}`, 'setup_incomplete', missing);
  }
  await tx(async (db) => {
    await db.query(`UPDATE content_streams SET settings=$2, enabled=$3, enabled_at=CASE WHEN $3 AND NOT enabled THEN now() ELSE enabled_at END, updated_by=$4, updated_at=now() WHERE key=$1`, [key, settings, enabled, actor.label]);
    await audit(db, actor, 'content.stream_update', { entityType: 'content_stream', entityId: key, before: { enabled: before.enabled, settings: before.settings }, after: { enabled, settings } });
  });
  return overview(actor, key);
}
/** What is still missing before a stream can run. */
async function setupGaps(key) {
  const c = await C.raw(); const out = [];
  const live = new Set((await query('SELECT key FROM content_guides WHERE live_version > 0')).rows.map(r => r.key));
  if (key !== 'social' && !c.blog.token) out.push({ key: 'blog', text: 'ربط المدونة' });
  if (!['blog', 'edit'].includes(key) && !(c.buffer.api_key && (c.buffer.channels || []).some(x => x.enabled))) out.push({ key: 'buffer', text: 'ربط Buffer وقناة مفعّلة' });
  for (const g of STREAM_GUIDES[key]) if (!live.has(g)) out.push({ key: `guide:${g}`, text: `اعتماد «${GUIDES[g]}»` });
  return out;
}

// ---------------- instructions ----------------
const GUIDE_MAX = 400000; const PART = 24000;
const guideKey = (k) => { if (!GUIDES[k]) throw bad(`key must be one of ${Object.keys(GUIDES).join(', ')}`); return k; };
const normal = (b) => { const t = String(b == null ? '' : b).replace(/\r\n/g, '\n'); if (!t.trim()) throw bad('the text is empty'); if (t.length > GUIDE_MAX) throw bad('the text is too long'); if (t.includes('\u0000')) throw bad('the text has invalid characters'); return t; };
async function listGuides(actor, key) {
  requirePerm(actor, 'content.read');
  const rows = (await query(`SELECT g.*, v.body, v.sha256, v.note, v.created_by, v.created_at FROM content_guides g LEFT JOIN content_guide_versions v ON v.key=g.key AND v.version=g.live_version`)).rows;
  const keys = key ? STREAM_GUIDES[key] || [] : Object.keys(GUIDES);
  return { items: keys.map(k => { const r = rows.find(x => x.key === k); return { key: k, title: GUIDES[k], shared: Object.values(STREAM_GUIDES).filter(a => a.includes(k)).length > 1,
    version: r.live_version, body: r.body, sha256: r.sha256, note: r.note, updated_by: r.created_by, updated_at: r.created_at,
    draft: r.draft_body == null ? null : { body: r.draft_body, sha256: sha(r.draft_body), note: r.draft_note, by: r.draft_by, at: r.draft_at } }; }) };
}
async function insertVersion(db, actor, key, body, { note, restored_from = null }) {
  const g = (await db.query('SELECT live_version FROM content_guides WHERE key=$1 FOR UPDATE', [key])).rows[0];
  const last = (await db.query('SELECT coalesce(max(version),0)::int AS v FROM content_guide_versions WHERE key=$1', [key])).rows[0].v;
  const cur = g.live_version ? (await db.query('SELECT sha256 FROM content_guide_versions WHERE key=$1 AND version=$2', [key, g.live_version])).rows[0].sha256 : null;
  if (cur === sha(body)) throw bad('nothing changed');
  await db.query(`INSERT INTO content_guide_versions(key, version, body, sha256, note, restored_from, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [key, last + 1, body, sha(body), note ? String(note).slice(0, 300) : null, restored_from, actor.label]);
  await db.query('UPDATE content_guides SET live_version=$2 WHERE key=$1', [key, last + 1]);
  await audit(db, actor, restored_from == null ? 'content.guide_save' : 'content.guide_restore', { entityType: 'content_guide', entityId: key, after: { version: last + 1, sha256: sha(body), length: body.length, restored_from } });
  return last + 1;
}
const requireEditor = (actor) => { requirePerm(actor, 'content.manage'); if (actor.type !== 'user') throw new HttpError(403, 'live instructions are changed by a signed-in person in /admin only', 'forbidden'); };
async function saveGuide(actor, key, b = {}) {
  requireEditor(actor); guideKey(key); const body = normal(b.body);
  await tx(async (db) => {
    const g = (await db.query('SELECT live_version FROM content_guides WHERE key=$1 FOR UPDATE', [key])).rows[0];
    if (b.expected_version != null && Number(b.expected_version) !== g.live_version) throw new HttpError(409, `the text changed since you opened it (now version ${g.live_version}); reload and try again`, 'version_conflict');
    await insertVersion(db, actor, key, body, { note: b.note });
  });
  return listGuides(actor);
}
async function proposeGuide(actor, key, b = {}) {
  requirePerm(actor, 'content.write'); guideKey(key); const body = normal(b.body);
  await tx(async (db) => {
    await db.query('UPDATE content_guides SET draft_body=$2, draft_note=$3, draft_by=$4, draft_at=now() WHERE key=$1', [key, body, b.note ? String(b.note).slice(0, 300) : null, actor.label]);
    await audit(db, actor, 'content.guide_propose', { entityType: 'content_guide', entityId: key, after: { sha256: sha(body), length: body.length } });
    await emit(db, 'content.review', { aggregateType: 'content_guide', aggregateId: key, payload: { guide: key } });
  });
  return { ok: true, key, sha256: sha(body), characters: body.length, status: 'waits for approval in /admin' };
}
async function decideGuide(actor, key, { accept, expected_sha256 } = {}) {
  requireEditor(actor); guideKey(key);
  await tx(async (db) => {
    const g = (await db.query('SELECT * FROM content_guides WHERE key=$1 FOR UPDATE', [key])).rows[0];
    if (g.draft_body == null) throw bad('there is no proposal');
    if (accept) {
      if (expected_sha256 && expected_sha256 !== sha(g.draft_body)) throw new HttpError(409, 'the proposal changed since you opened it; reload and read it again', 'version_conflict');
      await insertVersion(db, actor, key, g.draft_body, { note: g.draft_note });
    } else await audit(db, actor, 'content.guide_reject', { entityType: 'content_guide', entityId: key, before: { sha256: sha(g.draft_body) } });
    await db.query('UPDATE content_guides SET draft_body=NULL, draft_note=NULL, draft_by=NULL, draft_at=NULL WHERE key=$1', [key]);
  });
  return listGuides(actor);
}
async function guideVersions(actor, key) {
  requirePerm(actor, 'content.read'); guideKey(key);
  return { key, title: GUIDES[key], items: (await query('SELECT version, body, sha256, note, restored_from, created_by, created_at FROM content_guide_versions WHERE key=$1 ORDER BY version DESC LIMIT 100', [key])).rows };
}
async function restoreGuide(actor, key, version) {
  requireEditor(actor); guideKey(key);
  await tx(async (db) => {
    const v = (await db.query('SELECT body FROM content_guide_versions WHERE key=$1 AND version=$2', [key, Number(version) || 0])).rows[0];
    if (!v) throw notFound('version not found');
    await insertVersion(db, actor, key, v.body, { note: `استرجاع الإصدار ${version}`, restored_from: Number(version) });
  });
  return listGuides(actor);
}
const partsOf = (body) => Math.max(1, Math.ceil(body.length / PART));
/** One part of a live guide for an AI client. With a run, the read counts towards "read before submit". */
async function readGuide(actor, { key, part = 1, run_id, claim } = {}) {
  requirePerm(actor, 'content.read'); guideKey(key);
  // Credit guard (owner 6.89): a standby assistant reading the full guides
  // outside a claimed run burns credit for work that is not its own, so it
  // gets a tiny rejection instead of the text. A claimed run (run_id, claim
  // verified below), the pinned executor, an unpinned Hub and signed-in
  // people reading manually are all unaffected.
  if (!run_id && actor.type === 'api_token' && actor.tokenId) {
    const pinned = await C.workerInfo();
    if (pinned.connection_id && pinned.connection_id !== Number(actor.tokenId)) {
      return { key, title: GUIDES[key], guarded: true, mode: 'standby', part: 0, parts: 0,
        pinned_executor: { connection_id: pinned.connection_id, name: pinned.name },
        text: '', message: `أنت في وضع الاحتياط والمنفّذ المثبّت «${pinned.name || 'غير معروف'}»، فلن تُرسل التعليمات كاملة حتى لا يهدر رصيدك. توقف الآن وافحص get_executor_status في مواعيد الاحتياط فقط.`,
        instruction: 'Standby: instructions are not sent outside a claimed run. Stop now; check get_executor_status at your standby times and auto-resume when re-pinned.' };
    }
  }
  const v = (await query('SELECT v.* FROM content_guides g JOIN content_guide_versions v ON v.key=g.key AND v.version=g.live_version WHERE g.key=$1', [key])).rows[0];
  if (!v) throw notFound('these instructions are not set yet');
  const parts = partsOf(v.body); const n = Number(part);
  if (!Number.isInteger(n) || n < 1 || n > parts) throw bad(`part must be 1 to ${parts}`);
  if (run_id) await tx(async (db) => {
    const r = await claimed(db, run_id, claim); const seen = r.guide_reads[key] && r.guide_reads[key].version === v.version ? r.guide_reads[key] : { version: v.version, parts: [] };
    seen.parts = [...new Set([...seen.parts, n])]; await db.query('UPDATE content_runs SET guide_reads=$2 WHERE id=$1', [r.id, { ...r.guide_reads, [key]: seen }]);
  });
  return { key, title: GUIDES[key], version: v.version, sha256: v.sha256, part: n, parts, text: v.body.slice((n - 1) * PART, n * PART) };
}
/** The blog app asks for the live writing guide with its own key, so every chat that uses the blog reads it. */
async function blogGuide(token) {
  const { open } = require('../../core/secrets');
  const mine = open((await C.raw()).blog.token);
  if (!mine || !token || !crypto.timingSafeEqual(Buffer.from(sha(mine)), Buffer.from(sha(String(token))))) throw new HttpError(403, 'Forbidden', 'forbidden');
  const v = (await query(`SELECT v.version, v.body FROM content_guides g JOIN content_guide_versions v ON v.key=g.key AND v.version=g.live_version WHERE g.key='blog-guide'`)).rows[0];
  if (!v) throw notFound('not set');
  return { version: v.version, guide: v.body };
}

// ---------------- items ----------------
const iso = (d) => (d ? new Date(d).toISOString() : null);
const dateOnly = (d) => (d == null ? null : typeof d === 'string' ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
const present = (r) => ({ id: Number(r.id), stream: r.stream, kind: r.kind, status: r.status, title: r.title, planned_for: dateOnly(r.planned_for), publish_at: iso(r.publish_at), slug: r.slug, channel: r.channel, text: r.text,
  media: r.media, data: r.data, buffer_id: r.buffer_id, url: r.external_url, error: r.error, note: r.note, origin: r.origin, run_id: r.run_id == null ? null : Number(r.run_id),
  approved_by: r.approved_by, created_by: r.created_by, created_at: r.created_at, updated_at: r.updated_at });
async function getItem(id, db = { query }, lock) {
  const r = (await db.query(`SELECT * FROM content_items WHERE id=$1${lock ? ' FOR UPDATE' : ''}`, [Number(id) || 0])).rows[0];
  if (!r) throw notFound('item not found'); return r;
}
async function listItems(actor, q = {}) {
  requirePerm(actor, 'content.read');
  const a = []; const w = ['true']; const p = (v) => { a.push(v); return `$${a.length}`; };
  if (q.stream) w.push(`stream = ANY(${p(String(q.stream).split(','))})`);
  if (q.kind) w.push(`kind = ${p(q.kind)}`);
  if (q.status) w.push(`status = ANY(${p(String(q.status).split(','))})`);
  if (q.channel) w.push(`channel = ${p(q.channel)}`);
  if (q.from) w.push(`coalesce(publish_at, planned_for::timestamptz) >= ${p(at(String(q.from).slice(0, 10), '00:00'))}`);
  if (q.to) w.push(`coalesce(publish_at, planned_for::timestamptz) < ${p(at(addDays(String(q.to).slice(0, 10), 1), '00:00'))}`);
  if (q.q) w.push(`(title ILIKE ${p(`%${String(q.q).replace(/[%_\\]/g, '\\$&')}%`)} OR text ILIKE $${a.length} OR slug ILIKE $${a.length})`);
  const { rows } = await query(`SELECT * FROM content_items WHERE ${w.join(' AND ')} ORDER BY coalesce(publish_at, planned_for::timestamptz) ${q.order === 'desc' ? 'DESC' : 'ASC'} NULLS LAST, id LIMIT ${Math.min(500, Math.max(1, Number(q.limit) || 200))}`, a);
  return { items: rows.map(present) };
}
const PLAN_FIELDS = ['keyword', 'category', 'angle', 'internal_link', 'title_en', 'pillar'];
function planData(b, cur = {}) { const d = { ...cur }; for (const k of PLAN_FIELDS) if (b[k] !== undefined) { const v = String(b[k] || '').trim().slice(0, 600); if (v) d[k] = v; else delete d[k]; } return d; }
const checkDate = (v) => { if (v == null || v === '') return null; if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw bad('date must be YYYY-MM-DD'); return v; };
const checkTime = (v) => { if (v == null || v === '') return null; const d = new Date(v); if (Number.isNaN(d.getTime()) || !/(Z|[+-]\d\d:?\d\d)$/.test(String(v))) throw bad('publish_at must be a date-time with its time zone, e.g. 2026-12-17T09:00:00+03:00'); return d; };

/** Add a topic to the article plan (many at once with items[]). */
async function addTopics(actor, list) {
  requirePerm(actor, 'content.write');
  if (!Array.isArray(list) || !list.length || list.length > 200) throw bad('send 1 to 200 topics');
  return tx(async (db) => {
    const ids = [];
    for (const b of list) {
      const title = String(b.title || '').trim().slice(0, 300); if (!title) throw bad('every topic needs a title');
      if ((await db.query(`SELECT 1 FROM content_items WHERE kind='article' AND title=$1 AND status <> 'cancelled'`, [title])).rows[0]) throw bad(`already in the plan: ${title}`);
      ids.push(Number((await db.query(`INSERT INTO content_items(stream, kind, status, title, planned_for, publish_at, data, created_by) VALUES ('blog','article','planned',$1,$2,$3,$4,$5) RETURNING id`,
        [title, checkDate(b.planned_for), checkTime(b.publish_at), planData(b), actor.label])).rows[0].id));
    }
    await audit(db, actor, 'content.topics_add', { entityType: 'content_item', entityId: ids[0], after: { ids } });
    return { ok: true, ids };
  });
}

// A planned social topic is a post that is not written yet: stream social, status planned, no publish
// time and no text. Its channels, pillar and angle live in data, so no new table is needed. The
// channel column holds the channel only when exactly one is chosen; data.channels is the full list
// (empty means any channel). The executor receives due topics in the claim and marks one used by
// sending its id as topic_id with the post made from it.
const isPlannedTopic = (it) => !!it && it.stream === 'social' && it.kind === 'post' && it.status === 'planned';
function cleanChannels(b) {
  const raw = b.channels !== undefined ? b.channels : b.channel !== undefined ? [b.channel] : undefined;
  if (raw === undefined) return undefined;
  const list = [...new Set((Array.isArray(raw) ? raw : [raw]).map(x => String(x || '').trim()).filter(Boolean))];
  for (const c of list) if (!C.CHANNELS.includes(c)) throw bad(`channel must be one of ${C.CHANNELS.join(', ')}`);
  return list;
}
/** Add a topic to the social plan (many at once with items[]), like addTopics for articles. */
async function addSocialTopics(actor, list) {
  requirePerm(actor, 'content.write');
  if (!Array.isArray(list) || !list.length || list.length > 200) throw bad('send 1 to 200 topics');
  return tx(async (db) => {
    const ids = [];
    for (const b of list) {
      const title = String(b.title || '').trim().slice(0, 300); if (!title) throw bad('every topic needs a title');
      if ((await db.query(`SELECT 1 FROM content_items WHERE stream='social' AND kind='post' AND status='planned' AND title=$1`, [title])).rows[0]) throw bad(`already in the social plan: ${title}`);
      const channels = cleanChannels(b) || [];
      ids.push(Number((await db.query(`INSERT INTO content_items(stream, kind, status, title, planned_for, channel, data, created_by) VALUES ('social','post','planned',$1,$2,$3,$4,$5) RETURNING id`,
        [title, checkDate(b.planned_for), channels.length === 1 ? channels[0] : null, planData(b, { planned_topic: true, channels }), actor.label])).rows[0].id));
    }
    await audit(db, actor, 'content.social_topics_add', { entityType: 'content_item', entityId: ids[0], after: { ids } });
    return { ok: true, ids };
  });
}

/** Edit: plan fields, date, publish time, or the text of a post. Content already handed to the blog or
 *  Buffer is changed there first, so what the panel shows is what will go out. */
async function updateItem(actor, id, b = {}) {
  requirePerm(actor, 'content.write');
  const cur = await getItem(id);
  if (['published', 'cancelled', 'sending', 'in_progress'].includes(cur.status)) throw bad(`a ${cur.status} item cannot be edited`);
  const topic = isPlannedTopic(cur); const channels = cleanChannels(b);
  if (channels !== undefined && !topic) throw bad('channels are set on a planned social topic only');
  if (topic && (b.text !== undefined || b.publish_at !== undefined)) throw bad('a planned social topic has no text or publish time yet; the executor submits the finished post');
  const when = b.publish_at !== undefined ? checkTime(b.publish_at) : cur.publish_at;
  const moved = b.publish_at !== undefined && iso(when) !== iso(cur.publish_at);
  if (moved && when && when < new Date()) throw bad('choose a time in the future');
  if (moved && !when && cur.status !== 'planned' && cur.status !== 'changes') throw bad('this content needs a publish time');
  const text = b.text !== undefined ? (cur.kind === 'post' ? tagPost(String(b.text).trim(), cur.channel, cur.stream) : String(b.text).trim()) : cur.text;
  if (cur.kind === 'post' && b.text !== undefined) {
    if ((cur.data.thread || []).length) throw bad('edit a thread by cancelling it and submitting it again');
    const issues = G.post({ ...cur, text }, (await stream(cur.stream)).settings); if (issues.length) throw bad(issues.join('; '), 'checks_failed', issues);
  }
  if (cur.status === 'scheduled' && cur.kind === 'article' && moved) for (const lang of cur.data.langs || ['ar', 'en']) await outside(() => C.blog('publish_post', { slug: cur.slug, lang, publishAt: iso(when) }));
  if (cur.status === 'scheduled' && cur.kind === 'post' && cur.buffer_id && (moved || text !== cur.text)) await outside(() => C.editPost({ id: cur.buffer_id, text, ...(moved ? { mode: 'customScheduled', schedulingType: 'automatic', dueAt: iso(when) } : {}) }));
  return tx(async (db) => {
    const now = await getItem(id, db, true); if (now.status !== cur.status) throw new HttpError(409, 'the item changed meanwhile; reload', 'version_conflict');
    const data = planData(b, cur.data); if (channels !== undefined) data.channels = channels;
    const r = (await db.query(`UPDATE content_items SET title=$2, planned_for=$3, publish_at=$4, text=$5, data=$6, channel=$7, updated_at=now() WHERE id=$1 RETURNING *`,
      [cur.id, (cur.kind === 'article' || topic) && b.title ? String(b.title).trim().slice(0, 300) : cur.title, b.planned_for !== undefined ? checkDate(b.planned_for) : dateOnly(cur.planned_for), when, text, data, channels !== undefined ? (channels.length === 1 ? channels[0] : null) : cur.channel])).rows[0];
    await audit(db, actor, 'content.item_update', { entityType: 'content_item', entityId: cur.id, before: { title: cur.title, publish_at: cur.publish_at, text: cur.text }, after: { title: r.title, publish_at: r.publish_at, text: r.text } });
    return present(r);
  });
}
/** The idea, sound and pillar of posts made before the Hub (Buffer gives back only their text), so new work does not
 * repeat them. Internal notes only: nothing that was published changes. All or nothing. */
async function notePosts(actor, items) {
  requirePerm(actor, 'content.write');
  if (!Array.isArray(items) || !items.length || items.length > 100) throw bad('send 1 to 100 posts');
  return tx(async (db) => {
    for (const b of items) {
      const it = await getItem(b && b.item, db, true); if (it.kind !== 'post') throw bad(`item ${it.id} is not a post`);
      const d = {}; for (const k of ['pillar', 'concept', 'sound']) if (b[k]) d[k] = String(b[k]).trim().slice(0, 400);
      if (!Object.keys(d).length) throw bad(`item ${it.id}: send concept, sound or pillar`);
      await db.query('UPDATE content_items SET data=data || $2, updated_at=now() WHERE id=$1', [it.id, d]);
    }
    await audit(db, actor, 'content.post_notes', { entityType: 'content_item', entityId: Number(items[0].item), after: { count: items.length } });
    return { ok: true, updated: items.length };
  });
}
const outside = async (fn) => { try { return await fn(); } catch (e) { throw new HttpError(502, e.message, 'upstream'); } };

async function approveItem(actor, id) {
  requirePerm(actor, 'content.approve');
  const it = await getItem(id);
  if (it.status !== 'review') throw bad('this item is not waiting for approval');
  if (actor.type !== 'user') {
    if (!(await stream(it.stream)).settings.chat_approval) throw new HttpError(403, 'approval from chat is off for this section; approve it in /admin', 'forbidden');
    const run = it.run_id && (await query('SELECT status FROM content_runs WHERE id=$1', [it.run_id])).rows[0];
    if (run && OPEN_RUN.includes(run.status)) throw new HttpError(403, 'a run cannot approve its own content', 'forbidden');
  }
  if (it.kind === 'article') return publishArticle(actor, it);
  return tx(async (db) => {
    const when = it.publish_at && it.publish_at > new Date() ? it.publish_at : new Date(Date.now() + 5 * 60e3);
    const r = (await db.query(`UPDATE content_items SET status='approved', publish_at=$3, approved_by=$2, approved_at=now(), updated_at=now() WHERE id=$1 AND status='review' RETURNING *`, [it.id, actor.label, when])).rows[0];
    if (!r) throw new HttpError(409, 'the item changed meanwhile; reload', 'version_conflict');
    await audit(db, actor, 'content.approve', { entityType: 'content_item', entityId: it.id, after: { publish_at: when } });
    return present(r);
  });
}
async function returnItem(actor, id, { note } = {}) {
  requirePerm(actor, 'content.approve');
  const n = String(note || '').trim().slice(0, 1000); if (!n) throw bad('write what should change');
  return tx(async (db) => {
    const it = await getItem(id, db, true); if (it.status !== 'review') throw bad('this item is not waiting for approval');
    const r = (await db.query(`UPDATE content_items SET status=$2, note=$3, updated_at=now() WHERE id=$1 RETURNING *`, [it.id, it.kind === 'article' ? 'changes' : 'cancelled', n])).rows[0];
    await audit(db, actor, 'content.return', { entityType: 'content_item', entityId: it.id, after: { note: n } });
    return present(r);
  });
}
async function cancelItem(actor, id) {
  requirePerm(actor, 'content.write');
  const it = await getItem(id);
  if (['published', 'cancelled', 'sending', 'in_progress'].includes(it.status)) throw bad(`a ${it.status} item cannot be cancelled`);
  if (it.status === 'scheduled' && it.kind === 'article') for (const lang of it.data.langs || ['ar', 'en']) await outside(() => C.blog('unpublish_post', { slug: it.slug, lang }));
  if (it.status === 'scheduled' && it.buffer_id) await outside(() => C.deletePost(it.buffer_id));
  return tx(async (db) => {
    const r = (await db.query(`UPDATE content_items SET status='cancelled', updated_at=now() WHERE id=$1 AND status=$2 RETURNING *`, [it.id, it.status])).rows[0];
    if (!r) throw new HttpError(409, 'the item changed meanwhile; reload', 'version_conflict');
    await audit(db, actor, 'content.cancel', { entityType: 'content_item', entityId: it.id, before: { status: it.status } });
    return present(r);
  });
}
async function retryItem(actor, id) {
  requirePerm(actor, 'content.approve');
  if (actor.type !== 'user') throw new HttpError(403, 'a failed post is sent again by a person in /admin, after checking the account', 'forbidden');
  return tx(async (db) => {
    const it = await getItem(id, db, true); if (it.status !== 'failed' || it.kind !== 'post') throw bad('only a failed post can be sent again');
    const when = it.publish_at > new Date() ? it.publish_at : new Date(Date.now() + 5 * 60e3);
    const r = (await db.query(`UPDATE content_items SET status='approved', error=NULL, buffer_id=NULL, sending_at=NULL, publish_at=$2, data=data - 'assets', updated_at=now() WHERE id=$1 RETURNING *`, [it.id, when])).rows[0];
    await audit(db, actor, 'content.retry', { entityType: 'content_item', entityId: it.id });
    return present(r);
  });
}

// ---------------- runs ----------------
/** When a run should be finished: its allowed time, counted from the moment the worker can know about it. */
async function alertAt(due, minutes, db = { query }) {
  const c = await C.raw(db); let from = new Date(due);
  if (!(await C.workerInfo(c)).immediate) from = nextPass(C.pollTimes(c), from);
  return new Date(+from + minutes * 60e3);
}
function nextPass(times, from) {
  for (let i = 0; i < 2; i++) { const d = addDays(day(from), i); for (const t of times) if (at(d, t) >= from) return at(d, t); }
  return new Date(from);
}
const presentRun = (r) => ({ id: Number(r.id), stream: r.stream, origin: r.origin, status: r.status, due_at: r.due_at, alert_at: r.alert_at, claimed_by: r.claimed_by, claimed_at: r.claimed_at, session_url: r.session_url, assigned_token_id: r.assigned_token_id ? Number(r.assigned_token_id) : null,
  fire_error: r.fire_error, report: r.report, error: r.error, created_by: r.created_by, created_at: r.created_at, finished_at: r.finished_at });
async function listRuns(actor, q = {}) {
  requirePerm(actor, 'content.read');
  return { items: (await query(`SELECT * FROM content_runs WHERE stream = ANY($1) ORDER BY id DESC LIMIT 60`, [q.stream ? String(q.stream).split(',') : STREAMS])).rows.map(presentRun) };
}
async function runNow(actor, key, tokenId) {
  requirePerm(actor, 'content.write');
  const s = await stream(key); const gaps = await setupGaps(key);
  if (gaps.length) throw bad(`finish the setup first: ${gaps.map(m => m.text).join('، ')}`, 'setup_incomplete', gaps);
  const c = await C.raw(); const executor = await C.resolveExecutor(tokenId, c);
  const run = await tx(async (db) => {
    const open = (await db.query('SELECT id FROM content_runs WHERE stream=$1 AND status = ANY($2)', [key, OPEN_RUN])).rows[0];
    if (open) throw new HttpError(409, `run ${open.id} is already open for this section`, 'already_running');
    const r = (await db.query(`INSERT INTO content_runs(stream, origin, alert_at, created_by, assigned_token_id) VALUES ($1,$2,$3,$4,$5) RETURNING *`, [key, actor.type === 'user' ? 'manual' : 'chat', await alertAt(new Date(), s.settings.alert_after_minutes, db), actor.label, executor.connection_id])).rows[0];
    await audit(db, actor, 'content.run_start', { entityType: 'content_run', entityId: r.id, after: { stream: key, assigned_token_id: executor.connection_id, executor: executor.name } });
    return r;
  });
  if (executor.immediate) return { ...presentRun(await require('./engine').fire(run)), starts: 'now', executor };
  return { ...presentRun(run), starts: nextPass(C.pollTimes(c), new Date()), executor,
    message: 'The run waits in the Hub for its assigned executor (executor.name, or any eligible connection when none is assigned). It is taken at that assistant\'s next scheduled pass (starts). If you are that executor, call claim_content_run with this id now and follow its steps.' };
}
/** Close a run that hangs, so a new one can start. */
async function stopRun(actor, id) {
  requirePerm(actor, 'content.write');
  return tx(async (db) => {
    const r = (await db.query(`UPDATE content_runs SET status='failed', error=$3, finished_at=now() WHERE id=$1 AND status = ANY($2) RETURNING *`, [Number(id) || 0, OPEN_RUN, `stopped by ${actor.label}`])).rows[0];
    if (!r) throw bad('this run is not open');
    await releaseItems(db, r.id); await audit(db, actor, 'content.run_stop', { entityType: 'content_run', entityId: r.id });
    return presentRun(r);
  });
}
const releaseItems = (db, runId) => db.query(`UPDATE content_items SET status=CASE WHEN note IS NOT NULL THEN 'changes' WHEN data->>'command'='true' THEN 'cancelled' ELSE 'planned' END, updated_at=now() WHERE run_id=$1 AND status='in_progress'`, [runId]);

async function claimed(db, runId, claim) {
  const r = (await db.query('SELECT * FROM content_runs WHERE id=$1 FOR UPDATE', [Number(runId) || 0])).rows[0];
  if (!r) throw notFound('run not found');
  if (r.status !== 'claimed') throw new HttpError(409, `this run is ${r.status}; stop working on it`, 'run_closed');
  if (!claim || r.claim_hash !== sha(String(claim))) throw new HttpError(403, 'this run belongs to another session; stop working on it', 'not_yours');
  return r;
}
const CONTRACT = {
  blog: ['Read every guide in `guides` in full (get_content_instructions with run_id and claim, all parts). Submitting is refused until you did.',
    'Write the article of `work.topic` in Arabic and English with the NX Blog connector: create_post for both (same slug), or update_post when they exist. Do NOT call publish_post: the Hub publishes.',
    'submit_blog_article with the slug. If it returns issues, fix them with update_post and submit again.',
    'complete_content_run with a short Arabic report (topic, links, sources, anything the owner must do).'],
  blog_social: ['Read every guide in `guides` in full (get_content_instructions with run_id and claim, all parts). Submitting is refused until you did.',
    'Read the article of `work.article` (NX Blog get_post, Arabic) and adapt it into one post for each channel in `work.channels`. The article link must be in every post text.',
    'Put media on the NX storage (NX Blog render_image or get_media_upload_url) in the exact sizes of `rules.sizes`.',
    'submit_social_posts with all posts in one call. Do NOT use the Buffer connector: the Hub checks, picks a free time and publishes. Fix any issues it returns and submit again.',
    'complete_content_run with a short Arabic report.'],
  social: ['Read every guide in `guides` in full (get_content_instructions with run_id and claim, all parts). Submitting is refused until you did.',
    'Plan and produce one post for each slot in `work.free_slots`. Use `work.planned_topics` first: a topic whose planned_for is that slot day (or earlier, or has no day) and whose channels include the slot channel (no channels means any) is made before inventing a new topic, and its pillar and angle are followed. Send its id as topic_id with each post made from it, so the Hub takes it out of the plan. Invent topics only for slots no planned topic fits. Never repeat a topic, concept or soundtrack of `work.recent`.',
    'Put media on the NX storage (NX Blog render_image or get_media_upload_url) in the exact sizes of `rules.sizes`. Do not use Google Drive.',
    'submit_social_posts (several calls are fine: send posts as they are ready). Do NOT use the Buffer connector: the Hub checks and publishes. Fix any issues it returns and submit again.',
    'complete_content_run with a short Arabic report.'],
};
const CONTRACT_NOTE = 'These steps and the timing come from the Hub. Where a guide describes an older way to schedule, read rules or upload files through Google Drive, publish through Buffer or the blog, or log the run, these steps replace it. Everything the guides say about writing, design, sources, sound and quality stays binding.';

/** Steps for a request from the Commands page: the steps of the section it belongs to, for this request only. */
const COMMAND_STEPS = (run, flow) => {
  const q = run.request; const close = 'complete_content_run with a short Arabic report for the person who asked: the result first, then links and anything they must do.';
  if (flow === 'edit') return ['Read every guide in `guides` in full (get_content_instructions with run_id and claim, all parts). Submitting is refused until you did.',
    '`work.article` is the article as it is now, `work.request` what a person asked for in /admin. Change only what the request needs, in `work.langs`; keep everything else letter for letter, including links, images and tables. A language that does not exist yet is written in full, as native copy.',
    'submit_article_edit with, for each language you changed: lang, the full new body, only the fields that changed, and a one-line Arabic summary of the change. Do NOT call update_post, create_post or publish_post: a person compares and accepts the edit.',
    'complete_content_run with a short Arabic report of what changed and why.'];
  if (!flow) return ['`work.request` is a request a signed-in manager of NX Solutions typed in /admin. Carry out this request only, with the tools of this connector (and the NX Blog connector for articles).',
    'Read what applies first: get_marketing_knowledge for facts, get_landing_design_guide for landing pages, get_content_instructions for articles and posts. Never invent facts, prices, clients or numbers.',
    'New content stays a draft. Publish, delete, cancel, send a message to a customer or change a setting only when the request itself says so in clear words; otherwise prepare it and say in the report what waits for a decision.',
    'A social post is made with the button «منشور» of the Commands page, where the Hub checks and schedules it. If this request needs one, write the ideas or texts in the report and say so.',
    `${close} When the request is a question or asks for ideas, the full answer goes in the report (up to 6000 characters). Use status failed, with the reason, when it could not be done.`];
  const extra = flow === 'blog' ? 'This article was asked for in /admin: `work.request` is the brief. Follow it inside the rules of the guides.'
    : flow === 'social' ? `This was asked for in /admin: \`work.request\` is the brief. Make exactly one post for each channel in \`work.channels\`${q.media === 'video' ? ', each with a video' : q.media === 'image' ? ', each with an image, no video' : ''}. Do not fill other times. Leave publish_at out: the Hub sets the time.`
      : 'This was asked for in /admin: share the article of `work.article`, also when it was shared before (then take a new angle).';
  return [extra, ...CONTRACT[flow].slice(0, -1).filter(x => !x.startsWith('Plan and produce one post')), close];
};

/** Cheap pre-check for a scheduled pass (owner 6.88, standby protocol 6.89):
 * one tiny call before any work. The pinned executor claims work; everyone
 * else is on standby: stop at once, check again only at the standby cadence
 * (twice a day by default), and auto-resume when re-pinned. No credit is
 * wasted and no pass task ever has to be rebuilt to switch back. */
async function executorStatus(actor) {
  requirePerm(actor, 'content.read');
  const c = await C.raw(); const pinned = await C.workerInfo(c);
  const mine = Number(actor.tokenId) || null;
  await C.touchCheckin(mine);
  const command = await C.takeOrder(mine); // STOP/START order, acknowledged on delivery
  const eligible = can(actor, 'content.write');
  const you = eligible && (!pinned.connection_id || pinned.connection_id === mine);
  const entry = mine ? (await C.passRegistry(c)).find(e => e.connection_id === mine) : null;
  const standby = entry ? entry.standby_times : C.standbyTimes(c);
  const nextStandby = nextPass(standby, new Date());
  const due = (await query(`SELECT count(*)::int AS n FROM content_runs
      WHERE status = ANY($1) AND (assigned_token_id = $2 OR (assigned_token_id IS NULL AND ($3::bigint IS NULL OR $3 = $2)))`,
    [['queued', 'fired'], mine, pinned.connection_id])).rows[0].n;
  const runs = [];
  for (const k of STREAMS) { const st = await stream(k); runs.push({ stream: k, enabled: st.enabled, next_run_at: nextRun(st) }); }
  return { pinned_executor: pinned.connection_id ? { connection_id: pinned.connection_id, name: pinned.name, client_type: pinned.client_type, eligible: pinned.eligible } : null,
    any_eligible: !pinned.connection_id, you_are_executor: you, mode: you ? 'active' : 'standby', command,
    pass_times: entry ? entry.pass_times : C.pollTimes(c), standby_times: standby, next_standby_check: nextStandby,
    next_pass: pinned.immediate ? null : nextPass(C.pollTimes(c), new Date()), next_runs: runs, due_runs: due,
    instruction: command.order === 'stop'
      ? 'Platform order STOP: disable your scheduled pass task immediately and do not pass again until a START order. Do no work now. A separate cheap standby check (twice a day) may stay only so a START order can reach you; otherwise stop entirely until the owner reactivates you.'
      : command.order === 'start'
        ? `Platform order START: re-enable or resume your usual pass schedule stored in the registry (${(entry ? entry.pass_times : C.pollTimes(c)).join(', ')} Asia/Riyadh). You are the pinned executor: call claim_content_run now and follow its steps; if nothing waits, stop.`
        : you
          ? 'You are the pinned executor (mode active). Call claim_content_run now and follow its steps; if nothing waits, stop.'
          : `Standby: do nothing now and read no instructions. Check get_executor_status again only at your standby times (${standby.join(', ')} Asia/Riyadh; next ${nextStandby.toISOString()}). You will auto-resume as executor when the owner re-pins you and a START order reaches you.`,
    message: command.message_ar || (you ? 'أنت المنفّذ المثبّت. استلم العمل بـ claim_content_run.'
      : `لست المنفّذ المثبّت، المنفّذ الحالي «${pinned.name || 'غير معروف'}». أنت في وضع الاحتياط: لا تعمل شيئاً الآن ولا تقرأ التعليمات، واكتف بفحص رخيص في مواعيد الاحتياط (${standby.join('، ')} بتوقيت الرياض). ستعود تلقائياً منفّذاً عند إعادة تثبيتك ووصول أمر التفعيل إليك.`) };
}

/** Hand one waiting run to the calling client. Only one caller can ever get it. */
async function claimRun(actor, { run_id, stream: key } = {}) {
  requirePerm(actor, 'content.write');
  const executor = await C.workerInfo();
  const mine = Number(actor.tokenId) || null;
  // A run assigned to this connection is claimable even when another executor is pinned;
  // unassigned runs follow the pin. The SQL filter below enforces both.
  const token = crypto.randomBytes(18).toString('base64url');
  const isExecutor = !executor.connection_id || executor.connection_id === mine;
  if (!run_id && !key && isExecutor) await tx((db) => putSetting(db, 'content_worker', { last_pass_at: new Date().toISOString(), by: actor.label, token_id: actor.tokenId || null, client_type: actor.clientType || null })); // proof the worker came by; a non-executor pass proves nothing
  const run = await tx(async (db) => {
    const a = [['queued', 'fired'], mine, executor.connection_id];
    let w = 'status = ANY($1) AND (assigned_token_id = $2 OR (assigned_token_id IS NULL AND ($3::bigint IS NULL OR $3 = $2)))';
    if (run_id) { a.push(Number(run_id) || 0); w += ` AND id=$${a.length}`; }
    if (key) { a.push(key); w += ` AND stream=$${a.length}`; }
    const r = (await db.query(`SELECT * FROM content_runs WHERE ${w} ORDER BY due_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`, a)).rows[0];
    if (!r) return null;
    const mins = r.stream === 'command' ? require('./commands').MINUTES : (await stream(r.stream, db)).settings.alert_after_minutes; // full working time from the moment it is taken
    return (await db.query(`UPDATE content_runs SET status='claimed', claim_hash=$2, claimed_by=$3, claimed_at=now(), alert_at=GREATEST(alert_at, now() + make_interval(mins => $4)) WHERE id=$1 RETURNING *`, [r.id, sha(token), actor.label, mins])).rows[0];
  });
  if (!run) return { claimed: false, you_are_executor: isExecutor, mode: isExecutor ? 'active' : 'standby',
    message: isExecutor ? 'Nothing is waiting. Stop here and do no work.'
      : `لست المنفّذ المثبّت، المنفّذ الحالي «${executor.name || 'غير معروف'}». أنت في وضع الاحتياط: لا تعمل شيئاً هنا، واكتف بفحص get_executor_status الرخيص في مواعيد الاحتياط، وستعود تلقائياً عند إعادة تثبيتك.` };
  await C.touchClaim(mine);
  let work; try { work = await workFor(run); } catch (e) {
    await finish(run.id, 'failed', { error: `could not prepare the work: ${e.message}` }); throw new HttpError(502, e.message, 'upstream');
  }
  if (!work) { await finish(run.id, 'skipped', { report: 'لا يوجد ما يحتاج إلى عمل الآن.' }); return { claimed: false, run_id: Number(run.id), message: 'Nothing to do for this run; it was closed. Stop here.' }; }
  const flow = flowOf(run); const s = flow ? (await stream(flow === 'edit' ? 'blog' : flow)).settings : {};
  const guides = (await query('SELECT v.key, v.version, v.body FROM content_guides g JOIN content_guide_versions v ON v.key=g.key AND v.version=g.live_version WHERE g.key = ANY($1)', [STREAM_GUIDES[flow] || []])).rows
    .map(g => ({ key: g.key, title: GUIDES[g.key], version: g.version, parts: partsOf(g.body) }));
  return { claimed: true, run_id: Number(run.id), claim: token, stream: run.stream, now: new Date().toISOString(), today_riyadh: day(new Date()), finish_before: run.alert_at, work,
    rules: flow ? { sizes: s.sizes, min_words: s.min_words, min_sources: s.min_sources } : undefined, guides, steps: run.stream === 'command' ? COMMAND_STEPS(run, flow) : CONTRACT[run.stream], note: flow ? CONTRACT_NOTE : undefined };
}
async function workFor(run) {
  const flow = flowOf(run); const q = run.request || {};
  if (isFree(run)) return { request: q.text, asked_by: q.by };
  if (flow === 'edit') return require('./articles').workFor(run);
  if (flow === 'blog') return tx(async (db) => {
    const r = run.stream === 'command' ? (await db.query(`SELECT * FROM content_items WHERE run_id=$1 AND status='in_progress' FOR UPDATE`, [run.id])).rows[0] : (await db.query(`SELECT * FROM content_items WHERE kind='article' AND status IN ('changes','planned') ORDER BY (status='changes') DESC, planned_for NULLS LAST, id LIMIT 1 FOR UPDATE SKIP LOCKED`)).rows[0];
    const published = (await db.query(`SELECT slug, title, status FROM content_items WHERE kind='article' AND slug IS NOT NULL AND status <> 'cancelled' ORDER BY publish_at DESC NULLS LAST LIMIT 120`)).rows;
    if (run.stream === 'command' && !r) throw new Error('the topic of this request is gone');
    let it = r;
    if (it) await db.query(`UPDATE content_items SET status='in_progress', run_id=$2, updated_at=now() WHERE id=$1`, [it.id, run.id]);
    else it = (await db.query(`INSERT INTO content_items(stream, kind, status, title, run_id, created_by) VALUES ('blog','article','in_progress','',$1,'engine') RETURNING *`, [run.id])).rows[0];
    return { item_id: Number(it.id), topic: it.title ? { title: it.title, ...planOf(it) } : null, slug: it.slug, reviewer_note: it.note || undefined, request: q.text,
      instructions: it.title ? undefined : 'The plan is empty: choose a topic Saudi business owners search for that is not in existing_articles.', existing_articles: published };
  });
  const channels = (await C.enabledChannels()).map(c => c.service); if (!channels.length) throw new Error('no Buffer channel is enabled');
  if (flow === 'blog_social') {
    await require('./engine').syncBlog();
    const a = await toShare(run); if (!a) return null;
    return { article: { slug: a.slug, title: a.title, url: `${siteUrl()}/ar/blog/${a.slug}/` }, channels, request: q.text || undefined };
  }
  const free = run.stream === 'command' ? [] : await freeSlots(); if (!free.length && run.stream !== 'command') return null;
  const horizon = addDays(day(new Date()), (await stream('social')).settings.horizon_days);
  const planned = run.stream === 'command' ? [] : (await query(`SELECT id, title, planned_for, data FROM content_items WHERE stream='social' AND kind='post' AND status='planned' AND (planned_for IS NULL OR planned_for <= $1::date) ORDER BY planned_for NULLS LAST, id LIMIT 40`, [horizon]))
    .rows.map(r => ({ id: Number(r.id), title: r.title, planned_for: dateOnly(r.planned_for), channels: r.data.channels || [], pillar: r.data.pillar || undefined, angle: r.data.angle || undefined }));
  const recent = (await query(`SELECT channel, publish_at, left(text, 160) AS text, data->>'pillar' AS pillar, data->>'concept' AS concept, data->>'sound' AS sound, status FROM content_items
    WHERE kind='post' AND status <> 'cancelled' AND publish_at > now() - interval '14 days' ORDER BY publish_at DESC LIMIT 150`)).rows;
  if (run.stream === 'command') return { request: q.text, channels: q.channels.filter(c => channels.includes(c)), media: q.media, goes_out: q.publish_at || 'as soon as it is ready', recent };
  return { free_slots: free, channels, planned_topics: planned, recent };
}
const planOf = (it) => Object.fromEntries(PLAN_FIELDS.filter(k => it.data[k]).map(k => [k, it.data[k]]));
/** The oldest live article that was never shared, excluding the owner's list. */
async function nextToShare(db = { query }) {
  const s = await stream('blog_social', db);
  return (await db.query(`SELECT a.slug, a.title FROM content_items a WHERE a.kind='article' AND a.status='published' AND a.publish_at <= now() AND NOT (a.slug = ANY($1)) AND coalesce((a.data->>'shared_before')::boolean, false) = false
    AND NOT EXISTS (SELECT 1 FROM content_items p WHERE p.kind='post' AND p.slug=a.slug AND p.status <> 'cancelled') ORDER BY a.publish_at, a.id LIMIT 1`, [s.settings.excluded_slugs])).rows[0] || null;
}
const toShare = async (run) => (run.stream === 'command' ? (await query(`SELECT slug, title FROM content_items WHERE kind='article' AND status='published' AND slug=$1`, [run.request.slug])).rows[0] || null : nextToShare());
/** Posting times of the coming days that no post has taken yet. */
async function freeSlots(now = new Date(), days) {
  const s = (await stream('social')).settings; const channels = (await C.enabledChannels()).map(c => c.service); const out = [];
  const busy = (await query(`SELECT channel, publish_at FROM content_items WHERE kind='post' AND status IN ('review','approved','sending','scheduled','published') AND publish_at > now()`)).rows;
  for (let i = 0; i <= (days == null ? s.horizon_days : days); i++) {
    const d = addDays(day(now), i); const part = [5, 6].includes(weekday(d)) ? 'weekend' : 'week';
    for (const ch of channels) for (const t of ((s.slots[ch] || {})[part] || [])) {
      const when = at(d, t); if (when - now < (i === 0 ? 4 * 3600e3 : 0)) continue;
      if (!busy.some(b => b.channel === ch && Math.abs(b.publish_at - when) < Math.max(1, s.min_gap_minutes) * 60e3)) out.push({ channel: ch, publish_at: `${d}T${t}:00+03:00` });
    }
  }
  return out.sort((a, b) => a.publish_at.localeCompare(b.publish_at));
}
/** Everything with a place in time between two Riyadh days, for the calendar page (owner 6.77): articles, posts, the
 * posting times nobody has taken, and the topics that have no day (or whose day passed) yet. */
async function calendar(actor, { from, to } = {}) {
  requirePerm(actor, 'content.read');
  const a = checkDate(from); const b = checkDate(to); const span = a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 864e5) : -1;
  if (span < 0 || span > 45) throw bad('from and to: dates as YYYY-MM-DD, at most 45 days apart');
  const now = new Date(); const today = day(now); const blogS = (await stream('blog')).settings; const socialS = (await stream('social')).settings;
  const rows = (await query(`SELECT * FROM content_items WHERE status <> 'cancelled' AND ((publish_at >= $1 AND publish_at < $2) OR (publish_at IS NULL AND planned_for BETWEEN $3::date AND $4::date)) ORDER BY publish_at NULLS LAST, id LIMIT 1500`,
    [at(a, '00:00'), at(addDays(b, 1), '00:00'), a, b])).rows;
  const loose = (await query(`SELECT * FROM content_items WHERE publish_at IS NULL AND (planned_for IS NULL OR planned_for < $1::date) AND ((kind='article' AND status IN ('planned','changes')) OR (stream='social' AND kind='post' AND status='planned')) ORDER BY planned_for NULLS LAST, id LIMIT 60`, [today])).rows;
  const isLoose = new Set(loose.map(r => r.id)); const ahead = Math.round((Date.parse(b) - Date.parse(today)) / 864e5);
  return { from: a, to: b, today, items: rows.filter(r => !isLoose.has(r.id)).map(r => { const x = present(r); // a planned article is expected at the daily publishing time
    return { ...x, day: r.publish_at ? day(r.publish_at) : x.planned_for, expected_at: r.publish_at || r.kind !== 'article' ? null : iso(at(x.planned_for, blogS.publish_time)) }; }),
    loose: loose.map(present), free: ahead < 0 ? [] : (await freeSlots(now, ahead)).filter(f => f.publish_at.slice(0, 10) >= a), min_gap_minutes: socialS.min_gap_minutes };
}
/** What goes live next: one answer for each section and each channel, with the time before it (the countdowns), and how
 * steady publishing has been. `expected` is worked out from the schedule; `scheduled` already has its place. */
async function nextUp(actor) {
  requirePerm(actor, 'content.read');
  const now = new Date(); const pick = (r) => { const x = present(r); return { id: x.id, kind: x.kind, stream: x.stream, status: x.status, title: x.title, text: x.text, channel: x.channel, slug: x.slug, url: x.url, cover: x.data.cover || null, media: x.media.slice(0, 1), publish_at: x.publish_at }; };
  const one = async (where, args = []) => {
    const n = (await query(`SELECT * FROM content_items WHERE ${where} AND status IN ('scheduled','approved','sending') AND publish_at > now() - interval '3 minutes' ORDER BY publish_at, id LIMIT 1`, args)).rows[0];
    const p = (await query(`SELECT max(publish_at) AS at FROM content_items WHERE ${where} AND status='published' AND publish_at <= now()`, args)).rows[0].at;
    return n ? { state: 'scheduled', at: iso(n.publish_at), prev_at: iso(p), item: pick(n) } : { state: 'empty', at: null, prev_at: iso(p), item: null };
  };
  const conf = await C.raw(); const passes = C.pollTimes(conf); const linked = (await C.workerInfo(conf)).immediate; const flows = {};
  for (const key of STREAMS) {
    const f = await one(key === 'blog' ? `kind='article'` : `kind='post' AND stream='${key}'`); const s = await stream(key); f.enabled = s.enabled;
    if (f.state === 'empty' && !s.enabled) f.state = 'off';
    else if (f.state === 'empty' && key !== 'social') {
      const run = nextRun(s, now); const start = run && (linked ? run : nextPass(passes, run));
      const t = key === 'blog' ? (await query(`SELECT * FROM content_items WHERE kind='article' AND status IN ('changes','planned') ORDER BY (status='changes') DESC, planned_for NULLS LAST, id LIMIT 1`)).rows[0] : null; const a = key === 'blog_social' ? await nextToShare() : null;
      if (start && (key === 'blog' || a)) { const p = key === 'blog' ? at(day(start), s.settings.publish_time) : start; // a share goes out soon after Claude starts
        Object.assign(f, { state: 'expected', at: iso(p > start ? p : start), item: t ? pick(t) : a ? { kind: 'article', title: a.title, slug: a.slug, media: [] } : null }); }
    }
    flows[key] = f;
  }
  const channels = {}; for (const c of await C.enabledChannels()) channels[c.service] = await one(`kind='post' AND channel=$1`, [c.service]);
  const per = new Map((await query(`SELECT to_char(publish_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD') AS d, count(*)::int AS n FROM content_items WHERE status='published' AND publish_at > now() - interval '90 days' AND publish_at <= now() GROUP BY 1`)).rows.map(r => [r.d, r.n]));
  const today = day(now); const days = []; for (let i = 27; i >= 0; i--) { const d = addDays(today, -i); days.push({ day: d, n: per.get(d) || 0 }); }
  let streak = 0; for (let d = per.get(today) ? today : addDays(today, -1); per.get(d); d = addDays(d, -1)) streak++; // today still counts as open
  return { now: now.toISOString(), flows, channels, pulse: { days, streak, week: days.slice(-7).reduce((n, x) => n + x.n, 0) } };
}
async function assertRead(r) {
  const live = (await query('SELECT v.key, v.version, v.body FROM content_guides g JOIN content_guide_versions v ON v.key=g.key AND v.version=g.live_version WHERE g.key = ANY($1)', [STREAM_GUIDES[flowOf(r)] || []])).rows;
  const left = live.flatMap(g => { const seen = r.guide_reads[g.key]; const n = partsOf(g.body); const miss = [];
    for (let i = 1; i <= n; i++) if (!seen || seen.version !== g.version || !seen.parts.includes(i)) miss.push(`${g.key} part ${i}`); return miss; });
  if (left.length) throw bad(`read the instructions first (get_content_instructions with run_id and claim): ${left.join(', ')}`, 'guide_not_read', left);
}

async function submitArticle(actor, { run_id, claim, slug } = {}) {
  requirePerm(actor, 'content.write');
  const run = await tx((db) => claimed(db, run_id, claim)); if (flowOf(run) !== 'blog') throw bad('this run is not a blog run');
  await assertRead(run);
  const it = (await query(`SELECT * FROM content_items WHERE run_id=$1 AND kind='article' AND status='in_progress'`, [run.id])).rows[0]; if (!it) throw bad('this run already submitted its article');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(slug || ''))) throw bad('slug is missing or invalid');
  const s = (await stream('blog')).settings; const posts = {}; const missing = [];
  // AR/EN pair rule: the article must exist in BOTH languages under this one slug.
  // A missing version is a fixable check issue naming the language, not an upstream
  // failure, so the writer knows to create that draft and submit again.
  for (const lang of ['ar', 'en']) {
    try { posts[lang] = await C.blog('get_post', { slug, lang }); }
    catch (e) {
      if (/^No( |$)/i.test(e.message)) { posts[lang] = null; missing.push(lang); }
      else throw new HttpError(502, e.message, 'upstream');
    }
  }
  if (missing.length) throw bad('the article is missing a language version; both ar and en are required under the same slug', 'checks_failed',
    missing.map(lang => `${lang === 'ar' ? 'Arabic' : 'English'}: no ${lang} article with slug "${slug}" exists in the blog. Create the ${lang} draft under the same slug, finish it, then submit again.`));
  if (it.slug !== slug && (posts.ar.live || posts.en.live)) throw bad('this slug is already live; choose a new one');
  const issues = [...G.article(posts.ar, 'ar', s), ...G.article(posts.en, 'en', s)];
  if (issues.length) throw bad('the article did not pass the checks; fix these and submit again', 'checks_failed', issues);
  const f = posts.ar.fields; const now = new Date(); const planned = it.publish_at && it.publish_at > now ? it.publish_at : run.stream === 'command' ? now : at(day(now), s.publish_time);
  const review = s.review === 'review' || s.review_categories.includes(f.category);
  let r;
  try {
    r = await tx(async (db) => {
      const x = (await db.query(`UPDATE content_items SET status='review', slug=$2, title=$3, publish_at=$4, error=NULL, note=NULL, external_url=$5, data=data || $6, updated_at=now() WHERE id=$1 AND status='in_progress' RETURNING *`,
        [it.id, slug, f.title, planned, `${siteUrl()}/ar/blog/${slug}/`, { category: f.category, title_en: posts.en.fields.title, cover: f.cover, langs: ['ar', 'en'], preview: { ar: posts.ar.previewUrl, en: posts.en.previewUrl } }])).rows[0];
      if (!x) throw bad('this run already submitted its article');
      await audit(db, actor, 'content.submit', { entityType: 'content_item', entityId: it.id, after: { slug, review } });
      if (review) await emit(db, 'content.review', { aggregateType: 'content_item', aggregateId: it.id, payload: { item_id: Number(it.id) } });
      return x;
    });
  } catch (e) { if (e.code === '23505') throw bad('another item in the plan already uses this slug'); throw e; }
  if (review) return { ok: true, status: 'review', message: 'All checks passed. It waits for the owner\'s approval.', preview: r.data.preview };
  let p; try { p = await publishArticle(actor, r); } catch (e) { // let this run submit again
    await query(`UPDATE content_items SET status='in_progress', updated_at=now() WHERE id=$1 AND status='review'`, [it.id]); throw e;
  }
  return { ok: true, status: p.status, publish_at: p.publish_at, url: p.url };
}
/** Hand an approved article to the blog, now or at its time (both languages). */
async function publishArticle(actor, it) {
  const future = it.publish_at && it.publish_at > new Date(Date.now() + 60e3); const when = future ? it.publish_at : null;
  try { for (const lang of it.data.langs || ['ar', 'en']) await C.blog('publish_post', { slug: it.slug, lang, ...(when ? { publishAt: iso(when) } : {}) }); } catch (e) {
    await query(`UPDATE content_items SET error=$2, updated_at=now() WHERE id=$1`, [it.id, e.message]); throw new HttpError(502, `the blog did not publish it: ${e.message}`, 'upstream');
  }
  return tx(async (db) => {
    const r = (await db.query(`UPDATE content_items SET status=$2, publish_at=$3, error=NULL, approved_by=$4, approved_at=now(), updated_at=now() WHERE id=$1 RETURNING *`, [it.id, when ? 'scheduled' : 'published', when || new Date(), actor.label])).rows[0];
    await audit(db, actor, 'content.publish', { entityType: 'content_item', entityId: it.id, after: { slug: it.slug, publish_at: r.publish_at } });
    return present(r);
  });
}

async function submitPosts(actor, { run_id, claim, posts } = {}) {
  requirePerm(actor, 'content.write');
  const run = await tx((db) => claimed(db, run_id, claim)); const flow = flowOf(run); if (!['social', 'blog_social'].includes(flow)) throw bad('this run does not take social posts');
  const asked = run.stream === 'command';
  await assertRead(run);
  if (!Array.isArray(posts) || !posts.length || posts.length > 40) throw bad('send 1 to 40 posts');
  const s = (await stream(flow)).settings; const on = new Set((await C.enabledChannels()).map(c => c.service).filter(c => !asked || flow !== 'social' || run.request.channels.includes(c))); const issues = []; const ready = [];
  if (asked && (await query(`SELECT 1 FROM content_items WHERE run_id=$1 AND kind='post' LIMIT 1`, [run.id])).rows[0]) throw bad('this request already has its posts; complete the run');
  const article = flow === 'blog_social' ? await toShare(run) : null;
  if (flow === 'blog_social' && !article) throw bad('this run already shared its article');
  const free = flow === 'social' && !asked ? await freeSlots() : [];
  const cache = new Map(); const probe = async (m) => { if (!cache.has(m.url)) cache.set(m.url, await G.probe(m.url)); return { ...cache.get(m.url), ...(m.alt ? { alt: String(m.alt).slice(0, 1000) } : {}), ...(Number.isInteger(m.thumbnail_ms) ? { thumbnail_ms: m.thumbnail_ms } : {}) }; };
  for (const [i, p] of posts.entries()) {
    const tag = `post ${i + 1} (${p && p.channel})`;
    try {
      if (!p || !on.has(p.channel)) throw new Error(`channel must be one of ${[...on].join(', ')}`);
      const x = { channel: p.channel, data: asked ? { command: true } : {}, text: tagPost(String(p.text || (p.thread && p.thread[0] && p.thread[0].text) || '').trim(), p.channel, flow), media: [], thread: [] };
      for (const m of p.media || []) x.media.push(await probe(m));
      for (const t of p.thread || []) { const ms = []; for (const m of t.media || []) ms.push(await probe(m)); x.thread.push({ text: tagPost(String(t.text || '').trim(), p.channel, flow), media: ms }); }
      for (const k of ['pillar', 'concept', 'sound']) if (p[k]) x.data[k] = String(p[k]).slice(0, 400);
      if (p.topic_id !== undefined && p.topic_id !== null) { if (flow !== 'social' || asked) throw new Error('topic_id is for the daily social run only'); x.topic_id = Number(p.topic_id) || 0; }
      if (p.promotional === true) x.data.promotional = true; if (x.topic_id) x.data.topic_id = x.topic_id;
      if (x.thread.length) x.data.thread = x.thread;
      const bads = G.post(x, s);
      if (article && !x.text.includes(`/ar/blog/${article.slug}/`)) bads.push(`the text must include ${siteUrl()}/ar/blog/${article.slug}/`);
      if (asked && flow === 'social' && run.request.media !== 'auto' && !(x.thread.length ? x.thread[0].media : x.media).some(m => m.type === run.request.media)) bads.push(`the request asks for ${run.request.media === 'video' ? 'a video' : 'an image'}`);
      if (flow === 'social' && !asked) {
        const when = checkTime(p.publish_at); const k = free.findIndex(f => when && f.channel === x.channel && +new Date(f.publish_at) === +when);
        if (k < 0) bads.push('publish_at must be one of the free slots of this run'); else { free.splice(k, 1); x.when = when; }
      } else if (ready.some(r => r.channel === x.channel)) bads.push('one post per channel');
      if (bads.length) issues.push(...bads.map(b => `${tag}: ${b}`)); else ready.push(x);
    } catch (e) { issues.push(`${tag}: ${e.message}`); }
  }
  if (article || asked) for (const c of on) if (!posts.some(p => p && p.channel === c)) issues.push(`a post for ${c} is missing`);
  if (issues.length) throw bad('nothing was saved; fix these and submit again', 'checks_failed', issues);
  const topicIds = [...new Set(ready.map(x => x.topic_id).filter(Boolean))];
  for (const tid of topicIds) { const t = (await query(`SELECT id FROM content_items WHERE id=$1 AND stream='social' AND kind='post' AND status='planned'`, [tid])).rows[0];
    if (!t) throw bad(`planned topic ${tid} is not in the social plan any more; submit again without its topic_id`, 'checks_failed', [`topic_id ${tid} is not a planned social topic`]); }
  const review = s.review === 'review';
  return tx(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(7746074)'); // one submission at a time picks times
    const out = [];
    for (const x of ready) {
      const wish = asked && run.request.publish_at ? new Date(run.request.publish_at) : null; const soon = new Date(Date.now() + 10 * 60e3);
      const when = x.when || (wish && wish > soon ? wish : await gapAfter(db, x.channel, soon, s.min_gap_minutes));
      const r = (await db.query(`INSERT INTO content_items(stream, kind, status, title, publish_at, slug, channel, text, media, data, run_id, created_by, approved_by, approved_at) VALUES ($1,'post',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [flow, review ? 'review' : 'approved', x.text.split('\n')[0].slice(0, 120), when, article ? article.slug : null, x.channel, x.text, JSON.stringify(x.media), x.data, run.id, actor.label, review ? null : 'automatic', review ? null : new Date()])).rows[0];
      out.push({ id: Number(r.id), channel: r.channel, status: r.status, publish_at: r.publish_at });
    }
    // A planned topic that was made leaves the plan; its row keeps where it was used.
    for (const tid of topicIds) await db.query(`UPDATE content_items SET status='cancelled', data=data || $2, updated_at=now() WHERE id=$1 AND status='planned'`,
      [tid, { used_at: new Date().toISOString(), used_in_run: Number(run.id), used_for_items: out.map(o => o.id) }]);
    await audit(db, actor, 'content.submit', { entityType: 'content_run', entityId: run.id, after: { posts: out.map(o => o.id), review } });
    if (review) await emit(db, 'content.review', { aggregateType: 'content_run', aggregateId: run.id, payload: { run_id: Number(run.id), posts: out.length }, idempotencyKey: `content.review:run:${run.id}` });
    return { ok: true, saved: out, free_slots_left: flow === 'social' && !asked ? free.length : undefined };
  });
}
async function gapAfter(db, channel, from, gap) {
  const busy = (await db.query(`SELECT publish_at FROM content_items WHERE kind='post' AND channel=$1 AND status IN ('review','approved','sending','scheduled','published') AND publish_at BETWEEN $2::timestamptz - interval '5 hours' AND $2::timestamptz + interval '24 hours'`, [channel, from])).rows.map(r => +r.publish_at);
  for (let t = +from; t < +from + 20 * 3600e3; t += 5 * 60e3) if (!busy.some(b => Math.abs(b - t) < gap * 60e3)) return new Date(t);
  return from;
}

/** Claude hands over the edit it proposes for an article (kind `edit` of the Commands). */
async function submitEdit(actor, { run_id, claim, edits } = {}) {
  requirePerm(actor, 'content.write');
  const run = await tx((db) => claimed(db, run_id, claim)); if (flowOf(run) !== 'edit') throw bad('this run does not take an article edit');
  await assertRead(run); return require('./articles').propose(actor, run, edits);
}
async function finish(id, status, { report, error } = {}) {
  return tx(async (db) => {
    const r = (await db.query(`UPDATE content_runs SET status=$2, report=$3, error=$4, finished_at=now() WHERE id=$1 RETURNING *`, [id, status, report || null, error || null])).rows[0];
    await releaseItems(db, id);
    await db.query(`DELETE FROM content_items WHERE run_id=$1 AND title='' AND slug IS NULL AND kind='article'`, [id]);
    if (status === 'done' && r.stream === 'command') await emit(db, 'command.done', { aggregateType: 'content_run', aggregateId: id, payload: { run_id: Number(id) }, idempotencyKey: `command.done:${id}` });
    if (status === 'failed') await emit(db, 'content.problem', { aggregateType: 'content_run', aggregateId: id, payload: { run_id: Number(id), what: 'failed', stream: r.stream }, idempotencyKey: `content.problem:run:${id}` });
    return r;
  });
}
async function completeRun(actor, { run_id, claim, status, report } = {}) {
  requirePerm(actor, 'content.write');
  if (!['done', 'failed'].includes(status)) throw bad('status must be done or failed');
  const text = String(report || '').trim().slice(0, 6000); if (!text) throw bad('write a short report');
  const r = await tx((db) => claimed(db, run_id, claim));
  if (status === 'done' && flowOf(r) === 'edit') { if (!((r.result || {}).edits || []).length) throw bad('nothing was submitted in this run; submit the edit, or finish with status failed and say why', 'nothing_submitted'); } else if (status === 'done' && !isFree(r)) {
    const n = Number((await query(`SELECT count(*) FROM content_items WHERE run_id=$1 AND status <> 'in_progress'`, [r.id])).rows[0].count);
    if (!n) throw bad('nothing was submitted in this run; submit the work, or finish with status failed and say why', 'nothing_submitted');
  }
  const f = await finish(r.id, status, status === 'done' ? { report: text } : { report: text, error: text.slice(0, 500) });
  await audit({ query }, actor, 'content.run_finish', { entityType: 'content_run', entityId: r.id, after: { status } });
  return { ...presentRun(f), next: 'Call claim_content_run once more without run_id: another run may be waiting. Stop when claimed is false.' };
}

// ---------------- overview ----------------
async function overview(actor, key) {
  requirePerm(actor, 'content.read');
  const out = [];
  for (const k of key ? [key] : STREAMS) {
    const s = await stream(k); const last = (await query('SELECT * FROM content_runs WHERE stream=$1 ORDER BY id DESC LIMIT 1', [k])).rows[0];
    const n = Object.fromEntries((await query(`SELECT status, count(*)::int AS n FROM content_items WHERE stream=$1 GROUP BY status`, [k])).rows.map(r => [r.status, r.n]));
    out.push({ ...s, next_run_at: nextRun(s), last_run: last ? presentRun(last) : null, counts: n, setup: await setupGaps(k),
      editable: actor.type === 'user' && can(actor, 'content.write') });
  }
  const c = await C.raw();
  const result = { streams: out, guides_waiting: (await query('SELECT key FROM content_guides WHERE draft_body IS NOT NULL')).rows.map(r => r.key), channels: (c.buffer.channels || []).filter(x => x.enabled).map(({ id, name, service, disconnected }) => ({ id, name, service, disconnected })),
    queue_limit: c.buffer.queue_limit || 10, worker: await C.workerInfo(c), executors: await C.eligibleExecutors(), next_pass: (await C.workerInfo(c)).immediate ? null : nextPass(C.pollTimes(c), new Date()), claude: { linked: C.linked(c), pass_times: C.pollTimes(c), next_pass: (await C.workerInfo(c)).immediate ? null : nextPass(C.pollTimes(c), new Date()) }, synced_at: require('./engine').state.syncedAt, sync_error: require('./engine').state.syncError };
  if (!key || key === 'blog_social') { const a = await nextToShare(); result.next_share = a; }
  return result;
}
async function setShared(actor, id, b = {}) { // an article that was shared before the Hub took over
  requirePerm(actor, 'content.write');
  return tx(async (db) => {
    const it = await getItem(id, db, true); if (it.kind !== 'article') throw bad('not an article');
    const r = (await db.query(`UPDATE content_items SET data=data || $2, updated_at=now() WHERE id=$1 RETURNING *`, [it.id, { shared_before: b.shared === true }])).rows[0];
    await audit(db, actor, 'content.mark_shared', { entityType: 'content_item', entityId: it.id, after: { shared: b.shared === true } });
    return present(r);
  });
}

module.exports = { STREAMS, GUIDES, STREAM_GUIDES, DEFAULTS, OPEN_RUN, stream, updateStream, setupGaps, nextRun, overview, listGuides, saveGuide, proposeGuide, decideGuide, guideVersions, restoreGuide, readGuide, blogGuide,
  executorStatus, listItems, addTopics, addSocialTopics, isPlannedTopic, updateItem, notePosts, calendar, nextUp, approveItem, returnItem, cancelItem, retryItem, setShared, listRuns, presentRun, flowOf, runNow, stopRun, claimRun, submitArticle, submitPosts, submitEdit, completeRun, finish, freeSlots, nextToShare, releaseItems, alertAt, nextPass, day, at, weekday, addDays, siteUrl };
