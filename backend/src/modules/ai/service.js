'use strict';
/* Claude API from /admin: Claude writes a landing page DRAFT (or improves one) with the
 * same MCP tools, permissions, validation and quality gate as an external Claude client.
 * The backend still renders, stores, tracks and calculates; Claude only writes content and
 * configuration. Never publishes: publishing stays a human decision in /admin.
 *
 * Settings key `ai_claude` (API key sealed at rest): { enabled, api_key, model, effort }. */
const Anthropic = require('@anthropic-ai/sdk');
const { query, tx } = require('../../db/pool');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { getSetting, putSetting } = require('../../core/settings');
const { seal, open, describe } = require('../../core/secrets');
const { HttpError } = require('../../lib/http');

const fail = (s, m, c = 'bad_request') => { throw new HttpError(s, m, c); };
// Shown until a key is saved. With a key the list comes from Anthropic, so a new model appears by itself.
const KNOWN = [{ id: 'claude-opus-5-5', name: 'Claude Opus 5.5' }, { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' }, { id: 'claude-fable-5-2', name: 'Claude Fable 5.2' }];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const DEFAULTS = { enabled: false, model: 'claude-opus-5-5', effort: 'high' };
// Draft-only toolset: read standards/knowledge, write and validate drafts. No publish tools.
const ALLOWED = ['get_landing_design_guide', 'get_landing_standards', 'get_marketing_knowledge', 'search_landing_pages', 'list_landing_pages', 'get_landing_page', 'list_landing_components',
  'get_component_schema', 'list_campaign_media', 'list_forms', 'get_form', 'create_landing_page', 'update_landing_page', 'validate_landing_page',
  'submit_quality_review', 'preview_landing_page', 'propose_knowledge_entry', 'manage_campaign_categories'];
const MAX_TURNS = 40;

async function settings(db = { query }) { return { ...DEFAULTS, ...(await getSetting(db, 'ai_claude')) }; }
const keyError = (e) => (e instanceof Anthropic.AuthenticationError ? 'the API key was rejected' : `Claude API: ${e.message}`);
/** The models this key can use, newest first, from Anthropic; kept for an hour. Only models that take an effort level, which every job here sends. */
let cache = { key: null, at: 0, items: null }; let makeClient = (key) => new Anthropic({ apiKey: key, maxRetries: 1, timeout: 15000 });
async function models(s, { refresh = false } = {}) {
  const key = open(s.api_key); if (!key) return { items: KNOWN, live: false, at: null, error: null };
  if (!refresh && cache.key === key && Date.now() - cache.at < 3600e3) return { items: cache.items, live: true, at: new Date(cache.at).toISOString(), error: null };
  try {
    const all = []; for await (const m of makeClient(key).models.list({ limit: 100 })) all.push(m);
    const items = all.filter(m => (!m.lifecycle || m.lifecycle === 'active') && (!m.capabilities || !m.capabilities.effort || m.capabilities.effort.supported))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(m => ({ id: m.id, name: m.display_name || m.id }));
    if (!items.length) throw new Error('no usable model in the list');
    cache = { key, at: Date.now(), items }; return { items, live: true, at: new Date(cache.at).toISOString(), error: null };
  } catch (e) { return { items: cache.key === key && cache.items ? cache.items : KNOWN, live: false, at: null, error: keyError(e) }; }
}
/** What the jobs started from this panel used this month (Riyadh). Not the whole account: that is in Claude Console. */
const usage = async () => (await query(`SELECT model, count(*)::int AS jobs, coalesce(sum((usage->>'input_tokens')::bigint + coalesce((usage->>'cache_read_input_tokens')::bigint, 0)), 0)::float8 AS input_tokens, coalesce(sum((usage->>'output_tokens')::bigint), 0)::float8 AS output_tokens
  FROM ai_jobs WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh' GROUP BY model ORDER BY jobs DESC`)).rows;
const state = async () => { const s = await settings(); return { enabled: !!s.enabled, key_set: !!open(s.api_key), model: s.model }; };
async function present(s, opts) {
  const m = await models(s, opts); const items = m.items.some(x => x.id === s.model) ? m.items : [{ id: s.model, name: s.model }, ...m.items];
  return { enabled: !!s.enabled, model: s.model, effort: s.effort, api_key: describe(s.api_key), models: items, models_live: m.live, models_at: m.at, models_error: m.error, efforts: EFFORTS, usage_month: await usage(),
    updated_at: s.updated_at || null, updated_by: s.updated_by || null };
}
async function getConfig(actor, { refresh = false } = {}) { requirePerm(actor, 'settings.manage'); return present(await settings(), { refresh }); }
async function saveConfig(actor, input = {}) {
  requirePerm(actor, 'settings.manage');
  const before = await settings();
  if (input.model !== undefined && input.model !== before.model) { const ok = (await models(before)).items.map(m => m.id); if (!ok.includes(input.model)) fail(400, `model must be one of ${ok.join(', ')}`); }
  const saved = await tx(async (db) => {
    const cur = await settings(db); const next = { ...cur };
    if (input.model !== undefined) next.model = input.model;
    if (input.effort !== undefined) { if (!EFFORTS.includes(input.effort)) fail(400, `effort must be one of ${EFFORTS.join(', ')}`); next.effort = input.effort; }
    if (input.api_key) { const k = String(input.api_key).trim(); if (!/^sk-ant-[A-Za-z0-9_\-]{20,300}$/.test(k)) fail(400, 'the API key should start with sk-ant-'); next.api_key = seal(k); }
    if (input.clear_api_key) next.api_key = null;
    if (input.enabled !== undefined) next.enabled = !!input.enabled;
    if (next.enabled && !open(next.api_key)) fail(400, 'add the Claude API key before enabling');
    next.updated_at = new Date().toISOString(); next.updated_by = actor.label;
    await putSetting(db, 'ai_claude', next);
    await audit(db, actor, 'settings.ai_claude', { entityType: 'settings', entityId: 'ai_claude', after: { enabled: next.enabled, model: next.model, effort: next.effort, key_changed: !!(input.api_key || input.clear_api_key) } });
    return next;
  });
  return present(saved);
}
async function testKey(actor) {
  requirePerm(actor, 'settings.manage');
  const s = await settings(); const key = open(s.api_key); if (!key) fail(400, 'no API key saved');
  try { const m = await makeClient(key).models.retrieve(s.model); return { ok: true, model: m.id, name: m.display_name }; }
  catch (e) { fail(400, keyError(e)); }
}

const SYSTEM = `You are the NX Solutions landing page writer, working inside the NX Business Hub through its tools.
Rules that are never negotiable:
- Follow the owner's landing design guide (below, also get_landing_design_guide): every MUST and NEVER rule is binding.
- Read the standards (get_landing_standards) and the approved marketing knowledge (get_marketing_knowledge) before writing.
- Never invent prices, discounts, commission rates, testimonials, statistics, client names, certifications or guarantees. Use only approved knowledge; list anything missing as an open question.
- Create the page as a draft with create_landing_page (one call with the full document), then validate_landing_page, fix every blocking issue, and submit_quality_review with an honest score.
- You cannot publish. A person reviews and publishes in /admin.
- Write natural Arabic for Arabic pages (Saudi business audience) and plain, specific English for English pages. No em dashes.
Finish with a short summary for the marketing team: what you built, the page slug, open questions, and anything you could not do.`;

function scopedActor(actor) {
  const keep = new Set(); const { TOOLS } = require('../../mcp/tools');
  for (const t of TOOLS) if (ALLOWED.includes(t.name) && (actor.permissions.has('*') || actor.permissions.has(t.permission))) keep.add(t.permission);
  return { ...actor, label: `${actor.label} via Claude API`, channel: 'claude_api', permissions: keep };
}

async function startJob(actor, input = {}) {
  requirePerm(actor, 'landing.write');
  const s = await settings();
  if (!s.enabled) fail(400, 'Claude API is not enabled (Settings → Claude)');
  if (!open(s.api_key)) fail(400, 'Claude API key is missing');
  const kind = input.page ? 'landing_improve' : 'landing_draft';
  const brief = String(input.brief || '').trim();
  if (brief.length < 20) fail(400, 'describe the campaign in at least a sentence or two');
  const clean = { brief: brief.slice(0, 6000), lang: input.lang === 'en' ? 'en' : 'ar', slug: input.slug ? String(input.slug).toLowerCase().slice(0, 80) : null,
    page_type: input.page_type || null, goal: input.goal ? String(input.goal).slice(0, 60) : null, page: input.page || null };
  const job = (await query(`INSERT INTO ai_jobs(kind, input, model, created_by, user_id) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [kind, clean, s.model, actor.label, actor.userId || null])).rows[0];
  await audit({ query }, actor, 'ai.job_start', { entityType: 'ai_job', entityId: job.id, after: { kind, model: s.model } });
  setImmediate(() => runJob(job.id, actor).catch(e => console.error('[ai] job', job.id, e)));
  return presentJob(job);
}
const presentJob = (j) => ({ id: Number(j.id), kind: j.kind, status: j.status, input: j.input, model: j.model, page_id: j.page_id == null ? null : Number(j.page_id),
  steps: j.steps, summary: j.summary, error: j.error, usage: j.usage, created_by: j.created_by, created_at: j.created_at, finished_at: j.finished_at });
async function getJob(actor, id) {
  requirePerm(actor, 'landing.read');
  const j = (await query('SELECT * FROM ai_jobs WHERE id=$1', [Number(id) || 0])).rows[0];
  if (!j) fail(404, 'job not found', 'not_found');
  return presentJob(j);
}
async function listJobs(actor) {
  requirePerm(actor, 'landing.read');
  return { items: (await query('SELECT * FROM ai_jobs ORDER BY id DESC LIMIT 20')).rows.map(presentJob) };
}

async function runJob(jobId, actor, { client: injected } = {}) {
  const { TOOLS } = require('../../mcp/tools');
  const { handleOne, promptText } = require('../../mcp/server');
  const job = (await query(`UPDATE ai_jobs SET status='running' WHERE id=$1 RETURNING *`, [jobId])).rows[0];
  const s = await settings();
  const client = injected || new Anthropic({ apiKey: open(s.api_key), maxRetries: 2 });
  const scoped = scopedActor(actor);
  // The owner's design guide travels in the system prompt, so the in-panel writer always has the live version.
  const system = `${SYSTEM}\n\n${(await require('../guide/service').forAI(scoped)).text}`;
  const tools = TOOLS.filter(t => ALLOWED.includes(t.name) && (scoped.permissions.has(t.permission))).map(t => ({ name: t.name, description: t.description, input_schema: t.inputSchema }));
  const x = job.input;
  const ask = x.page ? promptText('improve_landing_page', { page: x.page }) + `\n\nWhat to improve: ${x.brief}`
    : promptText('create_landing_campaign', { brief: [x.brief, x.goal ? `Primary goal: ${x.goal}` : '', x.slug ? `Use the slug: ${x.slug}` : '', x.page_type ? `Page type: ${x.page_type}` : ''].filter(Boolean).join('\n'), lang: x.lang });
  const messages = [{ role: 'user', content: ask }];
  const steps = []; const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0 };
  const log = async (step) => { steps.push({ at: new Date().toISOString(), ...step }); await query('UPDATE ai_jobs SET steps=$2, usage=$3 WHERE id=$1', [jobId, JSON.stringify(steps), usage]); };
  let pageId = null; let summary = null;
  try {
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const stream = client.beta.messages.stream({
        model: s.model, max_tokens: 64000, system, tools, messages,
        thinking: { type: 'adaptive' }, output_config: { effort: s.effort }, cache_control: { type: 'ephemeral' },
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      });
      const res = await stream.finalMessage();
      for (const k of Object.keys(usage)) usage[k] += (res.usage && res.usage[k]) || 0;
      messages.push({ role: 'assistant', content: res.content });
      if (res.stop_reason === 'refusal') throw new Error('Claude declined this request');
      if (res.stop_reason === 'max_tokens') throw new Error('the response was cut off (max_tokens)');
      const calls = res.content.filter(b => b.type === 'tool_use');
      const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
      if (!calls.length || res.stop_reason === 'end_turn') { summary = text || summary; break; }
      const results = [];
      for (const c of calls) {
        if (!ALLOWED.includes(c.name)) { results.push({ type: 'tool_result', tool_use_id: c.id, is_error: true, content: 'This tool is not available here.' }); continue; }
        const r = await handleOne({ jsonrpc: '2.0', id: c.id, method: 'tools/call', params: { name: c.name, arguments: c.input || {} } }, scoped);
        const out = r.result || {}; const body = (out.content && out.content[0] && out.content[0].text) || JSON.stringify(r.error || {});
        if (!out.isError && out.structuredContent && /landing_page$/.test(c.name) && out.structuredContent.id) pageId = Number(out.structuredContent.id);
        await log({ tool: c.name, ok: !out.isError, note: out.isError ? body.slice(0, 300) : undefined });
        results.push({ type: 'tool_result', tool_use_id: c.id, is_error: !!out.isError, content: body.slice(0, 60000) });
      }
      messages.push({ role: 'user', content: results });
    }
    await query(`UPDATE ai_jobs SET status='done', page_id=$2, summary=$3, usage=$4, steps=$5, finished_at=now() WHERE id=$1`, [jobId, pageId, summary || 'Done.', usage, JSON.stringify(steps)]);
  } catch (e) {
    const msg = e instanceof Anthropic.AuthenticationError ? 'the Claude API key was rejected' : e instanceof Anthropic.RateLimitError ? 'Claude API rate limit, try again shortly' : e.message;
    await query(`UPDATE ai_jobs SET status='failed', page_id=$2, error=$3, usage=$4, steps=$5, finished_at=now() WHERE id=$1`, [jobId, pageId, String(msg).slice(0, 500), usage, JSON.stringify(steps)]);
  }
}

module.exports = { getConfig, saveConfig, testKey, startJob, getJob, listJobs, runJob, scopedActor, state, ALLOWED, KNOWN, setClient: (fn) => { makeClient = fn; cache = { key: null, at: 0, items: null }; } };
