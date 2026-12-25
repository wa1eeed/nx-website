'use strict';
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const mw = require('./middleware');

const app = express();
// Proxy hops in front of the app, so req.ip is the visitor (rate limits, IP hashes).
// Direct traffic to api.nx.sa passes one Traefik hop; requests proxied by the site nginx
// carry the visitor IP in X-NX-Client-IP instead (see mw.siteProxy).
app.set('trust proxy', Math.max(1, parseInt(process.env.TRUST_PROXY || '1', 10) || 1));
app.disable('x-powered-by');
app.use(mw.siteProxy); // visitor IP from the site nginx (before rate limits and IP hashes)

app.use(helmet({ contentSecurityPolicy: false })); // JSON API; CSP handled by the site
// Account and API responses carry personal data: never stored by browsers or shared caches.
app.use(['/api/hub', '/api/aff'], (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// Health first (owner 6.84): Coolify and the external monitor must reach it even
// when a module mount or the rate limiter below would refuse or delay the request.
app.get('/api/health', require('./modules/health/service').publicHandler);

// ---- NX Business Hub (D-01): public landing pages and the MCP server are mounted
// before the JSON middleware; they set their own caching and auth. ----
// Lead forms and WhatsApp references (M4) — before /landing so POST /landing/_form/:key resolves here.
app.use(require('./modules/leads/public'));
require('./modules/notifications/service');   // registers outbox handlers (lead.created, referral.registered, finance events)
require('./modules/finance/notify');
require('./modules/requests/service');        // requests inbox handlers (owner 6.49)
require('./modules/email/service');           // email center: one recipient per outbox event (owner 6.55)
require('./modules/integrations/service');    // outbound webhooks (M7, §55): registers its outbox handler          // affiliate emails: referral successful, payout recorded
app.use('/landing', require('./modules/landing/public'));
// Affiliate program (M5): /affiliate public page, portal and /api/aff.
app.use(require('./modules/affiliates/public'));
app.use(require('./modules/site/public'));      // main site pages managed in /admin (owner 6.28)
// Local development only: the site's own /assets (nginx serves them in production).
if (!config.isProd) app.use('/assets', express.static(require('path').join(__dirname, '..', '..', 'assets')));
// Public MCP (owner 6.170) mounts before the admin MCP so /mcp/public never
// reaches the admin token route; separate closed tool list, no dashboard data.
app.use('/mcp/public', require('./mcp/public-server').router);
app.use('/mcp', require('./mcp/server').router);
// Tracking engine (M3): /go/:code short links and the /t/e first-party beacon.
app.use(require('./modules/tracking/public').router);
// Hub control panel UI (D-14, D-16): static, same-origin, strict CSP; data via /api/hub.
app.use('/admin', require('./admin/static'));
// Payment provider webhooks (M6, §48): raw body for signature checks, before any JSON parser.
app.use(require('./modules/finance/tap').router);      // Tap webhook (before the generic provider route)
app.use(require('./modules/finance/pay-page').router); // /pay/return after the Tap hosted page
app.use(require('./modules/finance/webhooks').router);
app.use(require('./modules/requests/public'));          // Resend Inbound replies to request emails (raw body, Svix signature)
// Landing documents can be larger than the legacy 32kb JSON limit.
app.use('/api/hub', express.json({ limit: '1mb' }));

app.use(mw.cors);
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());
app.use(rateLimit({ windowMs: 60 * 1000, max: 240, standardHeaders: true, legacyHeaders: false }));
app.use(mw.originGuard);

// The blog app reads the live writing guide with its own key (owner 6.74); before the session check.
app.get('/api/hub/content/blog-guide', rateLimit({ windowMs: 60e3, max: 60 }), (req, res, next) => require('./modules/content/service')
  .blogGuide((/^Bearer\s+(.+)$/i.exec(req.get('authorization') || '') || [])[1]).then(g => res.json(g)).catch(next));
// The blog app verifies per-assistant keys (owner 6.80) with its own key; before the session check.
app.post('/api/hub/content/blog-key/verify', rateLimit({ windowMs: 60e3, max: 120 }), (req, res, next) => require('./modules/content/connections')
  .verifyBlogKey((/^Bearer\s+(.+)$/i.exec(req.get('authorization') || '') || [])[1], req.body && req.body.token)
  .then(g => res.json(g)).catch(next));
// Page redirects (owner 6.155): the blog app registers an article's fate at
// delete/unpublish (301 alternative or 410) and looks it up on a miss. It
// proves itself with its env token, same as blog-key verification: a wrong
// caller token throws 403 there, a right one returns {ok:false} for the
// dummy presented key.
const blogCaller = async (req) => {
  const token = (/^Bearer\s+(.+)$/i.exec(req.get('authorization') || '') || [])[1];
  await require('./modules/content/connections').verifyBlogKey(token, null);
};
app.post('/api/hub/redirects/register', rateLimit({ windowMs: 60e3, max: 60 }), (req, res, next) => (async () => {
  await blogCaller(req);
  const PR = require('./core/page-redirects');
  const { tx } = require('./db/pool');
  const b = req.body || {};
  if (b.clear) { await tx((db) => PR.clear(db, b.from_path)); return res.json({ ok: true, cleared: b.from_path }); }
  const out = await tx((db) => PR.record(db, { label: 'blog' }, { fromPath: b.from_path, toPath: b.to_path, kind: 'blog', reason: b.reason }));
  res.json({ ok: true, ...out });
})().catch(next));
app.get('/api/hub/redirects/lookup', rateLimit({ windowMs: 60e3, max: 240 }), (req, res, next) => (async () => {
  await blogCaller(req);
  const hit = await require('./core/page-redirects').lookup(req.query.path);
  res.json({ ok: true, found: !!hit, to_path: hit ? hit.to_path : null });
})().catch(next));
app.use('/api/hub', require('./core/routes/admin'));                 // Hub admin API (users, landing, knowledge, audit)

app.use((_req, res) => res.status(404).json({ ok: false, error: 'Not found', code: 'not_found' }));
app.use(mw.errorHandler);

module.exports = app;
