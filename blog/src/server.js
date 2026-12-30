// NX Blog server:
//   /ar/blog/..., /en/blog/...   static pages (reached through nx.sa's nginx)
//   /mcp/<MCP_TOKEN>             MCP endpoint for Claude / ChatGPT
//   /healthz                     health check
// Anyone opening blog.nx.sa directly is sent to the same page on nx.sa.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.js';
import * as storage from './storage.js';
import { refreshShell } from './shell.js';
import { submit as indexNow } from './indexnow.js';
import { build, lastBuild } from './build.js';
import { handleMessage } from './mcp.js';
import { listPosts, isLive, writePost, serialize } from './content.js';
import { ensureOg, ogCurrent, syncOgCache } from './og.js';
import { queueMissing, setOnChange } from './tts.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.md': 'text/markdown; charset=utf-8',
};

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}

function json(res, status, obj) {
  send(res, status, JSON.stringify(obj), { 'content-type': 'application/json' });
}

function readBody(req, limit = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Per-assistant keys (owner 6.80) are issued and revoked in the Hub; this app
// verifies them there, proving itself with its own env token. Positive answers
// are cached briefly so a busy assistant does not call the Hub every request;
// any Hub error fails closed. The env token itself (Claude's key) is accepted
// directly below and never depends on the Hub.
const keyCache = new Map(); // sha256(token) -> { until, name, clientType }
async function assistantKey(token) {
  if (!/^nxb_[A-Za-z0-9_-]{16,200}$/.test(token)) return null;
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const hit = keyCache.get(hash);
  if (hit && hit.until > Date.now()) return hit;
  try {
    const r = await fetch(`${config.siteUrl}/api/hub/content/blog-key/verify`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
      headers: { authorization: `Bearer ${config.mcpToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    if (!r.ok) { console.error('[blog-key] hub verify HTTP', r.status); return null; }
    const b = await r.json();
    if (!b || b.ok !== true) { console.error('[blog-key] hub verify not ok'); return null; }
    const entry = { until: Date.now() + 60_000, name: b.name || '', clientType: b.client_type || 'custom' };
    if (keyCache.size > 200) keyCache.clear();
    keyCache.set(hash, entry);
    return entry;
  } catch (e) { console.error('[blog-key] hub verify error', e && e.message); return null; }
}

async function mcp(req, res, token) {
  // 403 without WWW-Authenticate so clients do not start an OAuth flow.
  let presented = '';
  try { presented = decodeURIComponent(token || ''); } catch { presented = ''; }
  // Accept the full connector URL pasted as the key (owner 6.184): the panel
  // field shows the URL, assistants paste it whole into Bearer/path slots.
  presented = presented.trim().replace(/^https:\/\/blog\.nx\.sa\/mcp\//, '').replace(/\/$/, '');
  if (!config.mcpToken || (!safeEqual(presented, config.mcpToken) && !(await assistantKey(presented)))) {
    console.error('[blog-key] rejected presented prefix', presented.slice(0, 6), 'len', presented.length);
    return json(res, 403, { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Forbidden', presentedPrefix: presented.slice(0, 6), presentedLength: presented.length } });
  }
  if (req.method === 'GET') return json(res, 200, { ok: true, transport: 'streamable-http', mode: 'stateless' });
  if (req.method === 'DELETE') return send(res, 204, '');
  if (req.method !== 'POST') return send(res, 405, '', { allow: 'GET, POST' });
  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  }
  const out = await handleMessage(body);
  if (out === null) return send(res, 202, '');
  return json(res, 200, out);
}

function fileFor(root, urlPath) {
  const rel = decodeURIComponent(urlPath).replace(/\/+/g, '/');
  const full = path.normalize(path.join(root, rel));
  if (!full.startsWith(path.normalize(root + path.sep))) return null;
  return full;
}

function serveFile(res, file, { status = 200, cache, noindex } = {}) {
  const headers = {
    'content-type': TYPES[path.extname(file)] || 'application/octet-stream',
    'cache-control': cache,
    'x-content-type-options': 'nosniff',
  };
  if (noindex) headers['x-robots-tag'] = 'noindex, nofollow';
  res.writeHead(status, headers);
  fs.createReadStream(file).pipe(res);
}

// Page redirects (owner 6.155): a deleted/unpublished article answers 301 to
// the owner's chosen alternative, else 410, from the Hub registry (cached).
const redirectCache = new Map();
async function goneRedirect(pathname) {
  const hit = redirectCache.get(pathname);
  if (hit && hit.until > Date.now()) return hit.value;
  let value = null;
  try {
    const r = await fetch(`${config.siteUrl}/api/hub/redirects/lookup?path=${encodeURIComponent(pathname)}`, {
      redirect: 'error', signal: AbortSignal.timeout(4000), headers: { authorization: `Bearer ${config.mcpToken}` } });
    if (r.ok) { const b = await r.json(); if (b && b.found) value = { to_path: b.to_path || null }; }
  } catch { /* Hub unreachable: fall through to the plain 404 */ }
  if (redirectCache.size > 500) redirectCache.clear();
  redirectCache.set(pathname, { until: Date.now() + 60_000, value });
  return value;
}

async function serveBlog(req, res, pathname, search = '') {
  const m = /^\/(ar|en)\/blog(\/.*)?$/.exec(pathname);
  if (!m) return false;
  const lang = m[1];
  if (!m[2]) return send(res, 301, '', { location: `/${lang}/blog/` }), true;

  const preview = pathname.includes('/blog/_preview/');
  let file = fileFor(config.distDir, pathname.endsWith('/') ? `${pathname}index.html` : pathname);
  if (file && !path.extname(file) && fs.existsSync(path.join(file, 'index.html'))) {
    send(res, 301, '', { location: `${pathname}/` });
    return true;
  }
  if (file && fs.existsSync(file) && fs.statSync(file).isFile()) {
    const ext = path.extname(file);
    const cache = preview ? 'no-store'
      : pathname.includes('/_a/') ? 'public, max-age=31536000, immutable'
        : ext === '.html' ? 'public, max-age=60, must-revalidate'
          : 'public, max-age=300';
    serveFile(res, file, { cache, noindex: preview });
    return true;
  }
  const gone = preview ? null : await goneRedirect(pathname.endsWith('/') ? pathname : pathname + '/');
  if (gone && gone.to_path) { send(res, 301, '', { location: gone.to_path + search }); return true; }
  if (gone) {
    const nf = path.join(config.distDir, lang, 'blog', '404.html');
    if (fs.existsSync(nf)) serveFile(res, nf, { status: 410, cache: 'no-store', noindex: true });
    else send(res, 410, 'Gone');
    return true;
  }
  const nf = path.join(config.distDir, lang, 'blog', '404.html');
  if (fs.existsSync(nf)) serveFile(res, nf, { status: 404, cache: 'no-store', noindex: true });
  else send(res, 404, 'Not found');
  return true;
}

// Local development: serve the website's own files too, so pages look right.
function serveDevSite(res, pathname) {
  if (pathname === '/') return send(res, 302, '', { location: '/ar/blog/' }), true;
  let file = fileFor(config.localRepoRoot, pathname.endsWith('/') ? `${pathname}index.html` : pathname);
  if (file && fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (file && fs.existsSync(file)) return serveFile(res, file, { cache: 'no-store' }), true;
  return false;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const { pathname } = url;
    const host = String(req.headers.host || '').split(':')[0].toLowerCase();

    if (pathname === '/healthz') {
      // Diagnostic (owner 6.184): does the Hub accept this app's env token
      // for assistant-key verification? Dummy presented key, status only.
      let hubVerify = 'unknown';
      try {
        const r = await fetch(`${config.siteUrl}/api/hub/content/blog-key/verify`, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
          headers: { authorization: `Bearer ${config.mcpToken}`, 'content-type': 'application/json' },
          body: JSON.stringify({ token: 'nxb_diagnosticdummykey0000' }),
        });
        hubVerify = r.status;
      } catch (e) { hubVerify = String(e && e.message || e).slice(0, 120); }
      return json(res, 200, { ok: true, lastBuild: lastBuild.at, hubVerify });
    }
    // Coolify's health check calls http://localhost:<port>/ from inside the container.
    if (pathname === '/' && host !== config.appHost && !req.headers[config.proxyHeader] && !config.dev) {
      return send(res, 200, 'NX Blog OK', { 'content-type': 'text/plain' });
    }

    const mm = /^\/mcp\/([^/]+)\/?$/.exec(pathname);
    if (mm) return await mcp(req, res, mm[1]);
    // Bearer alternative for assistants that cannot put the token in the URL
    // path; the path form above stays for Claude and the hub.
    if (pathname === '/mcp' || pathname === '/mcp/') {
      const bearer = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''));
      return await mcp(req, res, bearer ? bearer[1].trim() : '');
    }

    // Direct visits to the app's own domain go to the public address on nx.sa.
    if (!config.dev && host === config.appHost && !req.headers[config.proxyHeader]) {
      const target = /^\/(ar|en)\/blog(\/|$)/.test(pathname) ? pathname + url.search : '/ar/blog/';
      return send(res, 301, '', { location: config.siteUrl + target });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, '');
    if (await serveBlog(req, res, pathname, url.search)) return;
    if (config.dev && serveDevSite(res, pathname)) return;
    send(res, 404, 'Not found');
  } catch (e) {
    console.error('[http]', e);
    if (!res.headersSent) send(res, 500, 'Server error');
  }
});

function safeBuild(reason) {
  try {
    const b = build();
    console.log(`[build] ${reason}: ${b.live} live, ${b.drafts} drafts, ${b.scheduled} scheduled`);
  } catch (e) {
    lastBuild.error = e.message;
    console.error('[build] failed:', e);
  }
}

// Every few minutes: pick up header/footer changes on nx.sa and publish
// scheduled posts whose time has come.
let lastLiveSet = '';
const liveSet = () => listPosts().filter((p) => isLive(p)).map((p) => `${p.slug}/${p.lang}`).sort().join(',');
async function tick() {
  try {
    if (storage.status.error) {
      // Startup restore failed (e.g. storage unreachable): try again.
      await storage.init();
      storage.status.error = null;
      safeBuild('articles restored from R2');
    }
    const changed = await refreshShell();
    const now = liveSet();
    if (changed || now !== lastLiveSet) safeBuild(changed ? 'site header/footer changed' : 'scheduled post');
    // Scheduled posts that just went live: notify search engines.
    const before = new Set(lastLiveSet.split(',').filter(Boolean));
    const fresh = now.split(',').filter((k) => k && !before.has(k)).map((k) => {
      const [slug, lang] = k.split('/');
      return `${config.siteUrl}/${lang}/blog/${slug}/`;
    });
    if (lastLiveSet && fresh.length) indexNow([...fresh, `${config.siteUrl}/ar/blog/`, `${config.siteUrl}/en/blog/`]).catch(() => {});
    lastLiveSet = now;
    queueMissing();
  } catch (e) {
    console.error('[tick]', e.message);
  }
}

// Give older articles a light share image (og:image) once, then rebuild.
async function backfillOg() {
  let n = 0;
  for (const p of listPosts()) {
    if (!p.data.cover || ogCurrent(p.data)) continue;
    const data = { ...p.data };
    await ensureOg(data);
    if (!data.ogImage) continue;
    try {
      await storage.persist(p.slug, p.lang, serialize(data, p.body));
      writePost(p.slug, p.lang, data, p.body);
      n++;
    } catch (e) {
      console.error('[og] save failed:', p.slug, p.lang, e.message);
    }
  }
  if (n) safeBuild(`share images for ${n} article(s)`);
}

async function main() {
  if (!config.mcpToken) console.warn('[mcp] MCP_TOKEN is not set: the MCP endpoint is disabled.');
  try {
    await storage.init();
  } catch (e) {
    storage.status.error = e.message;
    console.error('[storage] restore from R2 failed:', e.message);
  }
  await refreshShell().catch(() => {});
  if (!storage.status.error) await syncOgCache(listPosts()).catch((e) => console.error('[og]', e.message));
  safeBuild('startup');
  setOnChange((why) => safeBuild(why));
  lastLiveSet = liveSet();
  if (!storage.status.error) {
    backfillOg().catch((e) => console.error('[og]', e.message)).finally(() => queueMissing());
  }
  setInterval(tick, Math.max(1, config.syncMinutes) * 60_000).unref();
  server.listen(config.port, () => console.log(`[http] NX Blog on :${config.port}${config.dev ? ' (dev)' : ''}`));
}

main();
