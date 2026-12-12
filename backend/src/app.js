'use strict';
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const mw = require('./middleware');

const app = express();
app.set('trust proxy', 1); // behind nginx / Coolify — required for correct req.ip
app.disable('x-powered-by');

app.use(helmet({ contentSecurityPolicy: false })); // JSON API; CSP handled by the site

// ---- NX Business Hub (D-01): public landing pages and the MCP server are mounted
// before the legacy JSON middleware; they set their own caching and auth. ----
// Lead forms and WhatsApp references (M4) — before /landing so POST /landing/_form/:key resolves here.
app.use(require('./modules/leads/public'));
require('./modules/notifications/service');   // registers outbox handlers (lead.created, referral.registered, finance events)
require('./modules/finance/notify');
require('./modules/integrations/service');    // outbound webhooks (M7, §55): registers its outbox handler          // affiliate emails: referral successful, payout recorded
app.use('/landing', require('./modules/landing/public'));
// Affiliate program (M5): /affiliate public page, portal and /api/aff.
app.use(require('./modules/affiliates/public'));
// Local development only: the site's own /assets (nginx serves them in production).
if (!config.isProd) app.use('/assets', express.static(require('path').join(__dirname, '..', '..', 'assets')));
app.use('/mcp', require('./mcp/server').router);
// Tracking engine (M3): /go/:code short links and the /t/e first-party beacon.
app.use(require('./modules/tracking/public').router);
// Hub control panel UI (D-14, D-16): static, same-origin, strict CSP; data via /api/hub.
app.use('/admin', require('./admin/static'));
// Payment provider webhooks (M6, §48): raw body for signature checks, before any JSON parser.
app.use(require('./modules/finance/webhooks').router);
// Landing documents can be larger than the legacy 32kb JSON limit.
app.use('/api/hub', express.json({ limit: '1mb' }));

app.use(mw.cors);
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());
app.use(rateLimit({ windowMs: 60 * 1000, max: 240, standardHeaders: true, legacyHeaders: false }));
app.use(mw.loadUser);
app.use(mw.originGuard);

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'nx-business-hub', env: config.env, time: new Date().toISOString() }));

app.use('/api', require('./routes/public'));          // GET /api/program (public terms)
app.use('/api/auth', require('./routes/auth'));
app.use('/', require('./routes/track'));                              // /r + /track/conversion
app.use('/api/partner', mw.requireAuth, require('./routes/partner'));
app.use('/api/admin', mw.requireAuth, mw.requireAdmin, require('./routes/admin'));
app.use('/api/hub', require('./core/routes/admin'));                 // Hub admin API (users, landing, knowledge, audit)

app.use((_req, res) => res.status(404).json({ ok: false, error: 'Not found', code: 'not_found' }));
app.use(mw.errorHandler);

module.exports = app;
