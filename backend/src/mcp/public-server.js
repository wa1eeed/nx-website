'use strict';
/* Public MCP server — "Your Tech Assistant by NX" / مساعدك التقني من NX
 * (owner 6.170). Stateless Streamable HTTP, JSON-RPC 2.0, no account needed
 * to browse. Physically separate from the admin MCP (server.js): its own
 * closed tool list (public-tools.js), its own rate limits, and no path to
 * any admin tool or dashboard data.
 *   POST /mcp/public    tools: browse, ask/recommend, request, track
 * Kill switch: PUBLIC_MCP_ENABLED=false disables every tool call. */
const express = require('express');
const { pool } = require('../db/pool');
const { TOOLS } = require('./public-tools');
const PM = require('../modules/public-requests/settings');

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'nx-tech-assistant', title: 'مساعدك التقني من NX — Your Tech Assistant by NX', version: require('../../package.json').version };
const INSTRUCTIONS = `You are connected to "Your Tech Assistant by NX" (مساعدك التقني من NX): the customer's own tech assistant at the lowest cost, without hiring a tech team.
NX is a Saudi technology partner that builds and runs an integrated ecosystem for the company: a customer portal that sells, internal operations, Saudi government and payment integration (ZATCA, Nafath, mada/cards), and AI agents inside the work. NX does not sell cheap programming tasks; it sells the system that grows and runs the business.
Help the customer browse services, sectors and published offers, answer their technical questions with ask_and_recommend (it searches sectors, offers and blog articles and returns sources), and when they decide, start_request then ask one question at a time (budget and size are optional), show a full summary, and submit_request only after their explicit approval. Give them the request reference and tracking token, and track_request when they ask.
Never invent prices, clients or promises: only published offer content. Where no price is published, say the final scope and price follow a needs study. Reply in the customer language (Arabic by default).
Presentation: every tool returns structuredContent with a presentation block (cards, actions, confirmation/success/status) and a short display_text. Present the cards as the host template allows and keep your own words to one short line: never repeat card titles, summaries, prices or links in prose, never list what the cards already show, and offer the returned actions as the next step. Cards carry a selling headline, sector badge, three highlights/chips, an explicitly illustrative mini simulation, a why-it-fits reason and next actions; render them richly where the host allows and never present the simulation as real data. Show at most three cards unless the customer asks for more. Before submit_request, show the confirmation card rows exactly and wait for explicit approval; after success, give the reference once and offer tracking.`;

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
const enabled = () => process.env.PUBLIC_MCP_ENABLED !== 'false';

/* Fixed-window rate limit per IP: browsing is generous, writes are tight. */
const windows = new Map();
function rateOk(ip, write, cfg) {
  const limit = write ? cfg.write_limit_per_min : cfg.read_limit_per_min;
  const k = `${ip || 'unknown'}:${write ? 'w' : 'r'}`; const now = Date.now();
  if (windows.size > 5000) for (const [key, w] of windows) if (now - w.start > 60e3) windows.delete(key);
  const w = windows.get(k);
  if (!w || now - w.start > 60e3) { windows.set(k, { start: now, n: 1 }); return true; }
  w.n++;
  return w.n <= limit;
}

function checkArgs(schema, args) {
  const errs = [];
  for (const r of schema.required || []) if (args[r] === undefined || args[r] === null || args[r] === '') errs.push(`${r} is required`);
  if (schema.additionalProperties === false) for (const k of Object.keys(args)) if (!(k in (schema.properties || {}))) errs.push(`unknown argument ${k}`);
  return errs;
}

async function handleOne(msg, ctx = {}) {
  const cfg = await PM.getSettings();
  ctx = { ...ctx, settings: cfg };
  const { id, method, params = {} } = msg || {};
  const notification = id === undefined || id === null;
  try {
    switch (method) {
      case 'initialize': return ok(id, { protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { ...SERVER_INFO, title: `${cfg.name_ar} — ${cfg.name_en}`, description: cfg.description_ar,
          websiteUrl: (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, ''),
          icons: [1600, 1024, 512, 256, 128].map(n => ({ src: `${(process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '')}${n === 1600 ? cfg.icon_path : cfg.icon_path.replace('.png', `-${n}.png`)}`,
            mimeType: 'image/png', sizes: [`${n}x${n}`] })) },
        instructions: INSTRUCTIONS });
      case 'notifications/initialized': case 'notifications/cancelled': return null;
      case 'ping': return ok(id, {});
      case 'tools/list': return ok(id, { tools: TOOLS.filter(t => cfg.tools_enabled.includes(t.name)).map(({ name, title, description, inputSchema, kind }) => ({ name, title, description, inputSchema,
        annotations: { title, readOnlyHint: kind === 'read', destructiveHint: false, openWorldHint: false } })) });
      case 'tools/call': {
        const tl = TOOLS.find(x => x.name === params.name);
        if (!tl) return fail(id, -32602, `Unknown tool: ${params.name}`);
        if (!enabled() || !cfg.enabled || !cfg.tools_enabled.includes(tl.name)) return ok(id, { isError: true, content: [{ type: 'text', text: 'Error: this assistant is temporarily unavailable.' }] });
        if (!rateOk(ctx.ip, tl.kind === 'write', cfg)) return ok(id, { isError: true, content: [{ type: 'text', text: 'Error: rate limit exceeded, retry in a minute.' }] });
        const args = params.arguments || {};
        const errs = checkArgs(tl.inputSchema, args);
        if (errs.length) return ok(id, { isError: true, content: [{ type: 'text', text: `Error: ${errs.join('; ')}` }] });
        try {
          const out = await tl.handler(args, ctx);
          return ok(id, { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out });
        } catch (e) {
          if (!e.status || e.status >= 500) console.error(`[public-mcp] ${params.name}:`, e);
          const body = { error: e.message, code: e.code || 'error', ...(e.details ? { details: e.details } : {}) };
          return ok(id, { isError: true, content: [{ type: 'text', text: JSON.stringify(body, null, 2) }], structuredContent: body });
        }
      }
      default: return notification ? null : fail(id, -32601, `Method not found: ${method}`);
    }
  } catch (e) {
    return notification ? null : fail(id, -32603, e.message);
  }
}

const router = express.Router();
router.use(express.json({ limit: '256kb' }));
router.get('/health', async (_req, res) => {
  let db = 'down';
  try { await pool.query({ text: 'SELECT 1', query_timeout: 2000 }); db = 'ok'; } catch { /* down */ }
  res.set('Cache-Control', 'no-store').status(db === 'ok' ? 200 : 503).json({
    ok: db === 'ok' && enabled() && (await PM.getSettings()).enabled, service: 'nx-public-mcp', title: SERVER_INFO.title,
    transport: 'streamable-http', mode: 'stateless', tools: TOOLS.length, db, enabled: enabled(),
  });
});
router.all('/', async (req, res) => {
  if (req.method === 'GET') return res.json({ ok: true, transport: 'streamable-http', mode: 'stateless', title: SERVER_INFO.title });
  if (req.method === 'DELETE') return res.status(204).end();
  const body = req.body;
  if (!body || typeof body !== 'object') return res.status(400).json(fail(null, -32700, 'Parse error'));
  const msgs = Array.isArray(body) ? body : [body];
  const out = (await Promise.all(msgs.map(m => handleOne(m, { ip: req.ip })))).filter(Boolean);
  if (!out.length) return res.status(202).end();
  return res.set('Cache-Control', 'no-store').json(Array.isArray(body) ? out : out[0]);
});

module.exports = { router, handleOne, SERVER_INFO, INSTRUCTIONS };
