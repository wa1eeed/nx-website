'use strict';
/* NX Business Hub MCP server — stateless Streamable HTTP, JSON-RPC 2.0 (same
 * transport pattern as the NX Blog connector). Spec §22, §26, §56.
 *   POST /mcp            Authorization: Bearer <token>
 *   POST /mcp/<token>    token in path, for connectors without custom headers
 * Tokens are scoped API tokens (api_tokens); every tool call is permission-checked
 * in the services, rate limited per token, and writes are audited. */
const express = require('express');
const { pool } = require('../db/pool');
const { tokenActor, can } = require('../core/actor');
const { TOOLS } = require('./tools');
const standards = require('./standards');
const K = require('../modules/knowledge/service');

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'nx-business-hub', title: 'NX Business Hub', version: require('../../package.json').version };
const INSTRUCTIONS = `NX Business Hub manages NX Solutions marketing landing pages at nx.sa/landing.
MANDATORY: before creating or redesigning any landing page, call get_landing_design_guide and follow it. It is the owner's binding design guide, edited in /admin; its MUST and NEVER rules override any default style, and create_landing_page is refused until you have read the current version.
Workflow: get_landing_design_guide → get_landing_standards (start with LANDING_PAGE_PUBLISHING_WORKFLOW) → get_marketing_knowledge → prepare the campaign strategy → create_landing_page (draft) → preview_landing_page → validate_landing_page → submit_quality_review → publish only when allowed and asked.
The /affiliate program page works the same way: get_affiliate_page → update_affiliate_page (draft) → preview_affiliate_page → publish_affiliate_page.
The main site's own pages (home, services, solutions, sectors, work, contact, legal) work the same way: list_site_pages → import_site_page (once) → get_site_page → update_site_page (draft; keep the site's markup and classes) → preview_site_page → publish_site_page only when the owner asks.
You can also manage leads, customers, affiliates, referrals, forms, campaigns, tracking, notifications, webhooks and non-secret settings. Finance is read-only for the default identity: never record, confirm or refund payments or approve commissions.
The blog and social media content is planned, timed, approved and logged here too (get_content_overview, list_content_items, update_content_schedule...). Register your pass once with register_executor_pass. A scheduled pass calls get_executor_status first: mode active claims work, mode standby stops at once and reads nothing. A platform order in command overrides: STOP means disable your own scheduled pass task immediately and do not pass again until START; START means re-enable or resume your usual pass schedule stored in the registry. A session started with "NX content run <id>" calls claim_content_run first and follows the steps it returns; publishing is done by the Hub.
Social Intelligence Center tools (verify_*, social_*, people_*, web_*, crypto_snapshot) are free-only Monid checks behind NX quotas: call verify_quota_status and verify_catalog first, declare plan cost with verify_claim plan_only, and never ask for the Monid key. Cached, empty and failed calls consume no quota.
Never invent prices, clients, testimonials, statistics or claims: proof sections only take APPROVED knowledge entries. Use specific CTAs. No em dashes. Arabic pages are native Arabic copy, not translations.`;

const PROMPTS = [
  { name: 'create_landing_campaign', title: 'Create a landing page campaign',
    description: 'Run the full NX campaign workflow (Spec §24) from a natural-language brief.',
    arguments: [{ name: 'brief', description: 'What to promote, to whom, on which channels.', required: true }, { name: 'lang', description: 'ar or en (default ar)', required: false }] },
  { name: 'improve_landing_page', title: 'Audit and improve a landing page',
    description: 'Run the quality gate on an existing page and apply the improvements.',
    arguments: [{ name: 'page', description: 'Page slug or id', required: true }] },
];
function promptText(name, args = {}) {
  if (name === 'create_landing_campaign') {
    return `Brief: ${args.brief}\nLanguage: ${args.lang || 'ar'}\n\nFollow LANDING_PAGE_PUBLISHING_WORKFLOW exactly:
0. get_landing_design_guide: the owner's mandatory design guide. Every MUST and NEVER rule is binding for this page.
1. get_landing_standards(LANDING_PAGE_PUBLISHING_WORKFLOW), then MARKETING_PLAYBOOK, CAMPAIGN_STRATEGY_STANDARDS, COPYWRITING_STANDARDS, CRO_STANDARDS, ART_DIRECTION_STANDARDS, SEO_AEO_GEO_STANDARDS.
2. get_marketing_knowledge for the company, the product/service, pricing, proof. List what is missing as open questions; do not invent it.
3. search_landing_pages to avoid duplicates and keyword cannibalization.
4. Write the campaign strategy (all §09 fields), the SEO strategy, the art direction and the section plan; each section must have a funnel purpose.
5. create_landing_page with the complete document in one call (draft), then preview_landing_page.
6. validate_landing_page, fix every blocking issue and the warnings that matter, then submit_quality_review with an honest score.
7. Do not publish unless the user asked to and you hold landing.publish. Return: preview URL, final URL (after publishing), the design guide version you followed (and any SHOULD rule you skipped, with the reason), the strategy summary, open questions, and suggested tracking links per channel.`;
  }
  if (name === 'improve_landing_page') {
    return `Page: ${args.page}\n0. get_landing_design_guide: the owner's mandatory design guide; the page must follow it.\n1. get_landing_page and validate_landing_page.\n2. Read the standards relevant to the issues.\n3. Apply improvements with ONE update_landing_page call (operations[]), passing expected_version.\n4. validate again and submit_quality_review. Report what changed and why.`;
  }
  return null;
}

// Stale-client tolerance: an MCP client keeps the tool schema it loaded when the
// connector was added. When a later release adds an array/object argument, such a client does not
// know its type and sends it as a JSON string. Parse it back when the schema says array/object and
// the property does not also accept a string, so a cached schema never blocks a valid call.
function coerceArgs(schema, args) {
  const out = { ...args };
  for (const [k, v] of Object.entries(out)) {
    const p = (schema.properties || {})[k];
    if (!p || !p.type || typeof v !== 'string') continue;
    const types = [].concat(p.type);
    if (types.includes('string') || !(types.includes('array') || types.includes('object'))) continue;
    const t = v.trim();
    if (!/^[[{]/.test(t) && t !== 'null') continue;
    try { out[k] = JSON.parse(t); } catch { /* leave it; checkArgs reports the type error */ }
  }
  return out;
}

function checkArgs(schema, args) {
  const errs = [];
  for (const r of schema.required || []) if (args[r] === undefined || args[r] === null || args[r] === '') errs.push(`${r} is required`);
  if (schema.additionalProperties === false) for (const k of Object.keys(args)) if (!(k in (schema.properties || {}))) errs.push(`unknown argument ${k}`);
  // shallow type / enum / pattern check of top-level arguments (money must arrive as a decimal string, never a float)
  const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
  for (const [k, v] of Object.entries(args)) {
    const p = (schema.properties || {})[k]; if (!p || v === undefined) continue;
    if (p.type) { const types = [].concat(p.type); const kv = kind(v);
      if (!types.includes(kv) && !(kv === 'integer' && types.includes('number'))) { errs.push(`${k} must be ${types.join(' or ')}`); continue; } }
    if (p.enum && !p.enum.includes(v)) errs.push(`${k} must be one of ${p.enum.join(', ')}`);
    if (p.pattern && typeof v === 'string' && !new RegExp(p.pattern).test(v)) errs.push(`${k} has an invalid format`);
  }
  return errs;
}

// Fixed-window rate limiting per token (Spec §22 rate limiting).
const windows = new Map();
function rateOk(actor) {
  const k = actor.tokenId; const now = Date.now();
  if (windows.size > 1000) for (const [key, w] of windows) if (now - w.start > 60e3) windows.delete(key);
  const w = windows.get(k);
  if (!w || now - w.start > 60e3) { windows.set(k, { start: now, n: 1 }); return true; }
  w.n++;
  return w.n <= (actor.ratePerMin || 120);
}

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });

// Owner 6.145: MCP must fail fast and explain itself, never hang to the
// client's own timeout. Auth is one indexed lookup, so 8s is generous;
// read methods 10s; tool calls 35s (inside typical 45s client timeouts).
const AUTH_TIMEOUT_MS = 8000, READ_TIMEOUT_MS = 10000, CALL_TIMEOUT_MS = 35000;
class McpTimeout extends Error { constructor(what, ms) { super(`${what} timed out after ${ms}ms`); this.code = 'mcp_timeout'; this.status = 503; } }
function withTimeout(promise, ms, what) {
  let timer;
  return Promise.race([Promise.resolve(promise),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new McpTimeout(what, ms)), ms); })])
    .finally(() => clearTimeout(timer));
}
// Structured one-line log, never secrets: no token, no arguments, no headers.
function logMcp(fields) {
  try { console.log(JSON.stringify({ svc: 'mcp', ts: new Date().toISOString(), ...fields })); } catch { /* logging never breaks a request */ }
}
const poolStats = () => ({ total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount });
const fail = (id, code, message, data) => ({ jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } });

async function handleOne(msg, actor) {
  const { id, method, params = {} } = msg || {};
  const notification = id === undefined || id === null;
  try {
    switch (method) {
      case 'initialize': return ok(id, { protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0],
        capabilities: { tools: { listChanged: false }, resources: { listChanged: false }, prompts: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
      case 'notifications/initialized': case 'notifications/cancelled': return null;
      case 'ping': return ok(id, {});
      case 'tools/list': return ok(id, { tools: TOOLS.filter(x => can(actor, x.permission)).map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      case 'tools/call': {
        const tl = TOOLS.find(x => x.name === params.name);
        if (!tl) return fail(id, -32602, `Unknown tool: ${params.name}`);
        if (!rateOk(actor)) return ok(id, { isError: true, content: [{ type: 'text', text: 'Error: rate limit exceeded, retry in a minute.' }] });
        const args = coerceArgs(tl.inputSchema, params.arguments || {});
        const errs = checkArgs(tl.inputSchema, args);
        if (errs.length) return ok(id, { isError: true, content: [{ type: 'text', text: `Error: ${errs.join('; ')}` }] });
        try {
          const out = await tl.handler(actor, args);
          return ok(id, { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out && typeof out === 'object' && !Array.isArray(out) ? out : { result: out } });
        } catch (e) {
          if (!e.status || e.status >= 500) console.error(`[mcp] ${params.name}:`, e);
          const body = { error: e.message, code: e.code || 'error', ...(e.details ? { details: e.details } : {}) };
          return ok(id, { isError: true, content: [{ type: 'text', text: JSON.stringify(body, null, 2) }], structuredContent: body });
        }
      }
      case 'resources/list': {
        const res = standards.index().standards.map(s => ({ uri: s.uri, name: s.name, title: s.title, mimeType: 'text/markdown', description: `NX standard v${s.version}` }));
        if (can(actor, 'landing.read')) res.unshift({ uri: 'nx://guide/landing-design', name: 'landing-design-guide', title: 'NX landing design guide (mandatory)', mimeType: 'text/markdown', description: 'The owner\'s binding rules for every landing page, edited in /admin.' });
        if (can(actor, 'knowledge.read')) res.push({ uri: 'nx://knowledge/approved', name: 'approved-knowledge', title: 'Approved marketing knowledge', mimeType: 'application/json' });
        return ok(id, { resources: res });
      }
      case 'resources/read': {
        const uri = String(params.uri || '');
        let m = /^nx:\/\/standards\/([A-Z0-9_]+)$/.exec(uri);
        if (m) { const s = standards.read(m[1]); return ok(id, { contents: [{ uri, mimeType: 'text/markdown', text: s.text }] }); }
        if (uri === 'nx://guide/landing-design') {
          const g = await require('../modules/guide/service').forAI(actor);
          return ok(id, { contents: [{ uri, mimeType: 'text/markdown', text: g.text }] });
        }
        if (uri === 'nx://knowledge/approved') {
          const k = await K.list(actor, { status: 'approved', limit: 300 });
          return ok(id, { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(k, null, 2) }] });
        }
        return fail(id, -32002, `Resource not found: ${uri}`);
      }
      case 'prompts/list': return ok(id, { prompts: PROMPTS });
      case 'prompts/get': {
        const text = promptText(params.name, params.arguments || {});
        if (!text) return fail(id, -32602, `Unknown prompt: ${params.name}`);
        return ok(id, { description: PROMPTS.find(p => p.name === params.name).description, messages: [{ role: 'user', content: { type: 'text', text } }] });
      }
      default: return notification ? null : fail(id, -32601, `Method not found: ${method}`);
    }
  } catch (e) {
    return notification ? null : fail(id, -32603, e.message);
  }
}

const router = express.Router();
router.use(express.json({ limit: '1mb' }));
async function endpoint(req, res) {
  const started = Date.now();
  const header = req.get('authorization') || '';
  const raw = (header.match(/^Bearer\s+(.+)$/i) || [])[1] || req.params.token;
  let actor = null;
  try {
    // Fast auth failure: bounded, per-query timeout, one structured log line.
    actor = raw ? await withTimeout(
      tokenActor({ query: (t, params) => pool.query({ text: t, values: params, query_timeout: 5000 }) },
        decodeURIComponent(String(raw).trim()), 'mcp'), AUTH_TIMEOUT_MS, 'mcp auth') : null;
  } catch (e) {
    logMcp({ event: 'auth_error', ms: Date.now() - started, error: e.code || e.message, pool: poolStats() });
    return res.status(503).set('Cache-Control', 'no-store')
      .json({ jsonrpc: '2.0', id: null, error: { code: -32002, message: 'MCP temporarily unavailable: authentication timed out or database unreachable. Retry shortly; check GET /mcp/health.' } });
  }
  // 403 without WWW-Authenticate so connectors do not start an OAuth flow.
  if (!actor) { logMcp({ event: 'auth_rejected', ms: Date.now() - started }); return res.status(403).json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Forbidden' } }); }
  if (req.method === 'GET') return res.json({ ok: true, transport: 'streamable-http', mode: 'stateless' });
  if (req.method === 'DELETE') return res.status(204).end();
  const body = req.body;
  if (!body || typeof body !== 'object') return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  const msgs = Array.isArray(body) ? body : [body];
  const method = msgs.map(m => m && m.method).filter(Boolean).join(',') || 'unknown';
  const tool = msgs.map(m => m && m.params && m.params.name).filter(Boolean).join(',') || undefined;
  const budget = msgs.some(m => m && m.method === 'tools/call') ? CALL_TIMEOUT_MS : READ_TIMEOUT_MS;
  try {
    const out = await withTimeout(
      Promise.all(msgs.map(m => handleOne(m, actor))).then(r => r.filter(Boolean)), budget, `mcp ${method}`);
    logMcp({ event: 'request', method, tool, token_id: actor.tokenId, ms: Date.now() - started, pool: poolStats() });
    if (!out.length) return res.status(202).end();
    return res.set('Cache-Control', 'no-store').json(Array.isArray(body) ? out : out[0]);
  } catch (e) {
    logMcp({ event: 'request_error', method, tool, token_id: actor.tokenId, ms: Date.now() - started, error: e.code || e.message, pool: poolStats() });
    return res.status(503).set('Cache-Control', 'no-store')
      .json({ jsonrpc: '2.0', id: null, error: { code: -32002, message: `MCP request did not complete in time (${method}). Retry; check GET /mcp/health.` } });
  }
}
// Diagnostics without auth and without secrets: is the hub up, can it reach
// the database within 2s, and is the pool queueing (the historic hang sign)?
async function healthEndpoint(_req, res) {
  const started = Date.now(); let db = 'down';
  try {
    await withTimeout(pool.query({ text: 'SELECT 1', query_timeout: 2000 }), 2500, 'mcp health db ping');
    db = 'ok';
  } catch { /* db stays down */ }
  res.set('Cache-Control', 'no-store').status(db === 'ok' ? 200 : 503).json({
    ok: db === 'ok', service: 'nx-business-hub-mcp', transport: 'streamable-http', mode: 'stateless',
    tools: TOOLS.length, db, db_ping_ms: Date.now() - started, pool: poolStats(),
    uptime_seconds: Math.floor(process.uptime()), time: new Date().toISOString(),
  });
}
router.get('/health', healthEndpoint);
router.all('/verify', endpoint);
router.all('/', endpoint);
router.all('/:token', endpoint);

module.exports = { router, handleOne, promptText, coerceArgs, withTimeout, McpTimeout, healthEndpoint, AUTH_TIMEOUT_MS, READ_TIMEOUT_MS, CALL_TIMEOUT_MS };
