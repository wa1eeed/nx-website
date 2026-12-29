'use strict';
/* Hub admin REST API (/api/hub). Same services as MCP (Spec §32): anything done
 * here is visible through MCP and vice versa. Session cookie `nx_hub` (HttpOnly). */
const express = require('express');
const rateLimit = require('express-rate-limit');
const config = require('../../config');
const { query, pool, tx } = require('../../db/pool');
const { asyncH, HttpError } = require('../../lib/http');
const { userActor, requirePerm } = require('../actor');
const users = require('../users');
const L = require('../../modules/landing/service');
const K = require('../../modules/knowledge/service');
const PR = require('../../modules/pricing/service');
const M = require('../../modules/media/service');
const TR = require('../../modules/tracking/service');
const FM = require('../../modules/forms/service');
const LD = require('../../modules/leads/service');
const NT = require('../../modules/notifications/service');
const AF = require('../../modules/affiliates/service');
const FN = require('../../modules/finance/service');
const TAP = require('../../modules/finance/tap');
const AI = require('../../modules/ai/service');
const AN = require('../../modules/analytics/service');
const EX = require('../../modules/analytics/explorer');
const CP = require('../../modules/campaigns/service');
const CU = require('../../modules/customers/service');
const IG = require('../../modules/integrations/service');
const SP = require('../../modules/site/service');
const SO = require('../../modules/site/offers');
const { REGISTRY, COMPONENTS } = require('../../modules/landing/components/library');
const D = require('../../modules/landing/doc');
const { getSetting, putSetting } = require('../settings');
const { audit } = require('../audit');
const { FORMATS } = require('../schema');
const SEC = require('../security');
const CT = require('../../modules/content/service');
const CTC = require('../../modules/content/connections');
const CTE = require('../../modules/content/engine');
const CMD = require('../../modules/content/commands');
const ART = require('../../modules/content/articles');
const VF = require('../../modules/verify/service');
const CO = require('../../modules/company/service');
const PM = require('../../modules/public-requests/settings');

const COOKIE = 'nx_hub';
const router = express.Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60e3, max: 20, standardHeaders: true, legacyHeaders: false });

const sessionCookie = (res, token, minutes) => res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: config.secureCookies, path: '/', maxAge: minutes * 60e3 });
// Authentication responses are never cached by browsers or proxies.
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.post('/auth/login', loginLimiter, asyncH(async (req, res) => {
  const b = req.body || {};
  const { token, user, mfa_required } = await users.login(String(b.email || ''), String(b.password || ''), req.ip, 'admin', req.get('user-agent'));
  if (mfa_required) { sessionCookie(res, token, 10); return res.json({ ok: true, mfa_required: true }); }
  sessionCookie(res, token, users.SESSION_DAYS * 1440);
  const actor = await userActor({ query }, user);
  res.json({ ok: true, user: { id: user.id, email: user.email, name: user.full_name, roles: actor.roles, permissions: [...actor.permissions] } });
}));
// Second factor (TOTP or a recovery code) for a pending session.
router.post('/auth/mfa', loginLimiter, asyncH(async (req, res) => {
  const { token, user } = await users.completeMfa(req.cookies && req.cookies[COOKIE], (req.body || {}).code, req.ip, req.get('user-agent'));
  sessionCookie(res, token, users.SESSION_DAYS * 1440);
  const actor = await userActor({ query }, user);
  res.json({ ok: true, user: { id: user.id, email: user.email, name: user.full_name, roles: actor.roles, permissions: [...actor.permissions] } });
}));

// While the security policy requires two-factor and the user has not enrolled, only these paths work.
const ENROL_PATHS = /^\/(auth\/(me|logout)|account(\/.*)?)$/;
router.use(asyncH(async (req, _res, next) => {
  const u = await users.sessionUser(req.cookies && req.cookies[COOKIE]);
  if (!u) throw new HttpError(401, 'Login required', 'unauthorized');
  req.actor = await userActor({ query }, u, 'admin');
  req.mfaEnrolRequired = !u.totp_enabled_at && (await SEC.policy()).require_2fa_admin;
  if (req.mfaEnrolRequired && !ENROL_PATHS.test(req.path)) throw new HttpError(403, 'Two-factor authentication must be turned on for your account first', 'mfa_enrollment_required');
  next();
}));
router.post('/auth/logout', asyncH(async (req, res) => { await users.logout(req.cookies[COOKIE]); res.clearCookie(COOKIE, { path: '/' }); res.json({ ok: true }); }));
// public origin of the site (SITE_URL), so links shown in the panel are right even when the
// panel is opened on the Hub's own host (api.nx.sa)
const publicSite = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
router.get('/auth/me', asyncH(async (req, res) => res.json({ ok: true, site_url: publicSite(), mcp_url: `${publicSite()}/mcp`, user: { id: req.actor.userId, email: req.actor.label, roles: req.actor.roles, permissions: [...req.actor.permissions],
  mfa: { ...(await users.mfaStatus(req.actor.userId)), enrol_required: !!req.mfaEnrolRequired } } })));

// own account (every signed-in user): password, sessions, two-factor
const tok = (r) => r.cookies && r.cookies[COOKIE];
const AS = (fn) => asyncH(async (req, res) => res.json(await fn(req.actor, req)));
router.get('/account/security', AS(async (a, r) => ({ mfa: await users.mfaStatus(a.userId), sessions: (await users.listSessions(a, tok(r))).items })));
router.put('/account/password', AS((a, r) => users.changePassword(a, tok(r), r.body || {})));
router.delete('/account/sessions/:id', AS((a, r) => users.endSession(a, tok(r), r.params.id)));
router.post('/account/2fa/setup', AS((a) => users.mfaSetup(a)));
router.post('/account/2fa/enable', AS((a, r) => users.mfaEnable(a, r.body || {})));
router.post('/account/2fa/disable', AS((a, r) => users.mfaDisable(a, r.body || {})));
router.post('/account/2fa/recovery-codes', AS((a, r) => users.mfaNewRecoveryCodes(a, r.body || {})));

const A = (fn) => asyncH(async (req, res) => res.json(await fn(req.actor, req)));
// reveal a saved key after a password check (owner 6.52); audited, 10 per 15 minutes per IP
const revealLimiter = rateLimit({ windowMs: 15 * 60e3, max: 10, standardHeaders: true, legacyHeaders: false });
router.post('/settings/secrets/reveal', revealLimiter, A((a, r) => require('../secret-reveal').reveal(a, r.body || {})));
// landing pages
router.get('/landing/pages', A((a, r) => L.listPages(a, r.query)));
router.post('/landing/pages', A((a, r) => L.createPage(a, r.body)));
router.get('/landing/pages/:ref', A((a, r) => L.getPage(a, r.params.ref)));
router.patch('/landing/pages/:ref', A((a, r) => L.updatePage(a, r.params.ref, r.body)));
router.get('/landing/pages/:ref/revisions', A((a, r) => L.listRevisions(a, r.params.ref, r.query)));
router.get('/landing/pages/:ref/quality', A((a, r) => L.validatePage(a, r.params.ref)));
router.post('/landing/pages/:ref/quality-review', A((a, r) => L.submitQualityReview(a, r.params.ref, r.body)));
router.post('/landing/pages/:ref/preview', A((a, r) => L.createPreviewLink(a, r.params.ref, r.body)));
router.post('/landing/pages/:ref/duplicate', A((a, r) => L.duplicatePage(a, r.params.ref, r.body)));
router.post('/landing/pages/:ref/pair-draft', A((a, r) => L.createPairDraft(a, r.params.ref))); // AR/EN pair scaffold (draft)
router.post('/landing/pages/:ref/publish', A((a, r) => L.publishPage(a, r.params.ref, r.body)));
router.post('/landing/pages/:ref/unpublish', A((a, r) => L.unpublishPage(a, r.params.ref, r.body)));
router.post('/landing/pages/:ref/archive', A((a, r) => L.archivePage(a, r.params.ref, r.body)));
router.post('/landing/pages/:ref/restore', A((a, r) => L.restorePage(a, r.params.ref, r.body)));
router.post('/landing/pages/:ref/delete', A((a, r) => L.deletePage(a, r.params.ref, r.body || {}))); // owner-only permanent deletion (6.151)
router.post('/landing/pages/:ref/rollback', A((a, r) => L.rollbackPage(a, r.params.ref, r.body)));
router.post('/landing/pages/:ref/featured', A((a, r) => L.setFeatured(a, r.params.ref, r.body)));
// hub
router.get('/landing/hub', A((a) => L.getHub(a)));
router.put('/landing/hub/:lang', A((a, r) => L.updateHub(a, r.params.lang, r.body)));
router.post('/landing/categories', A((a, r) => L.manageCategories(a, r.body)));
router.post('/landing/featured/order', A((a, r) => L.reorderFeatured(a, r.body)));
// site offers (owner 6.152): site solution/sector/service pages selected as offers
router.get('/landing/site-offers', A((a) => SO.listAdmin(a)));
router.post('/landing/site-offers', A((a, r) => SO.save(a, r.body || {})));
router.delete('/landing/site-offers/:id', A((a, r) => SO.remove(a, r.params.id)));
// knowledge
router.get('/knowledge-meta', A(async (a) => { requirePerm(a, 'knowledge.read'); return { kinds: K.KINDS, data_schemas: K.DATA_SCHEMAS, counts: await K.summary(a) }; }));
router.get('/knowledge', A((a, r) => K.list(a, r.query)));
router.post('/knowledge', A((a, r) => K.upsert(a, r.body)));
router.post('/knowledge-bulk/status', A((a, r) => K.bulkStatus(a, r.body || {})));
router.get('/knowledge/:key', A((a, r) => K.get(a, r.params.key)));
router.post('/knowledge/:key/status', A((a, r) => K.setStatus(a, r.params.key, (r.body || {}).status)));
router.get('/knowledge/:key/history', A((a, r) => K.history(a, r.params.key)));
// prices and packages (owner 6.71)
router.get('/pricing', A((a, r) => PR.listServices(a, r.query)));
router.post('/pricing', A((a, r) => PR.saveService(a, r.body || {})));
router.get('/pricing/:key', A((a, r) => PR.getService(a, r.params.key)));
router.post('/pricing/:key/publish', A((a, r) => PR.publishDraft(a, r.params.key)));
router.post('/pricing/:key/discard', A((a, r) => PR.discardDraft(a, r.params.key)));
router.post('/pricing/:key/status', A((a, r) => PR.setStatus(a, r.params.key, (r.body || {}).status)));
router.get('/pricing/:key/history', A((a, r) => PR.history(a, r.params.key)));
router.post('/knowledge/:key/revisions/:rev/restore', A((a, r) => K.restore(a, r.params.key, r.params.rev)));
// audit
router.get('/audit', A(async (a, r) => {
  requirePerm(a, 'audit.read');
  const args = []; let w = 'true';
  if (r.query.entity_type) { args.push(r.query.entity_type); w += ` AND entity_type=$${args.length}`; }
  if (r.query.entity_id) { args.push(String(r.query.entity_id)); w += ` AND entity_id=$${args.length}`; }
  return { items: (await pool.query(`SELECT * FROM audit_logs WHERE ${w} ORDER BY id DESC LIMIT 200`, args)).rows };
}));
// API tokens (MCP clients)
router.post('/tokens', A(async (a, r) => {
  requirePerm(a, 'users.manage');
  const b = r.body || {};
  return users.createToken({ userId: b.user_id, name: b.name || 'token', scopes: b.scopes || [], expiresAt: b.expires_at || null }, a);
}));

router.get('/api-tokens', A((a) => users.listTokens(a)));
router.get('/mcp/connector-keys', A((a) => users.connectorKeys(a)));
router.post('/mcp/connector-keys', A((a, r) => users.createConnectorKey(a, r.body || {})));
router.post('/mcp/connector-keys/:id/test', A((a, r) => users.testConnectorKey(a, r.params.id)));
router.post('/mcp/connector-keys/:id', A((a, r) => users.updateConnectorKey(a, r.params.id, r.body || {})));
router.post('/tokens/:id/revoke', A((a, r) => users.revokeToken(a, r.params.id)));

// overview (dashboard home)
router.get('/overview', A(async (a) => {
  const out = { user: { email: a.label, roles: a.roles } };
  if (a.permissions.has('landing.read')) {
    out.pages = (await query(`SELECT status, count(*)::int AS n FROM landing_pages GROUP BY status`)).rows;
    out.recent_pages = (await query(`SELECT id, slug, internal_name, status, lang, page_type, visibility, featured, featured_rank, updated_at FROM landing_pages ORDER BY updated_at DESC LIMIT 6`)).rows;
  }
  if (a.permissions.has('leads.read')) {
    out.leads = (await query(`SELECT count(*) FILTER (WHERE status='new')::int AS new, count(*) FILTER (WHERE created_at > now() - interval '7 days' AND status<>'spam')::int AS week,
      count(*) FILTER (WHERE status='new' AND assigned_to IS NULL)::int AS unassigned FROM hub_leads WHERE deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NULL`)).rows[0];
    out.recent_leads = (await query(`SELECT id, ref_code, name, company, interest, source, status, created_at FROM hub_leads WHERE status<>'spam' AND deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NULL ORDER BY created_at DESC LIMIT 6`)).rows;
  }
  if (a.permissions.has('affiliates.read')) out.affiliates = (await query(`SELECT count(*) FILTER (WHERE status='pending_approval')::int AS pending, count(*) FILTER (WHERE status='active')::int AS active FROM affiliate_profiles`)).rows[0];
  if (a.permissions.has('payments.read')) out.finance = await FN.financeOverview(a);
  if (a.permissions.has('knowledge.read')) out.knowledge_pending = (await query(`SELECT count(*)::int AS n FROM knowledge_entries WHERE status='needs_confirmation'`)).rows[0].n;
  // dashboard KPIs: each block is one card with a headline number and its breakdown
  if (a.permissions.has('analytics.read')) {
    out.traffic = (await query(`SELECT count(*) FILTER (WHERE started_at >= now() - interval '30 days')::int AS visits,
        count(DISTINCT visitor_id) FILTER (WHERE started_at >= now() - interval '30 days')::int AS visitors,
        count(*) FILTER (WHERE started_at < now() - interval '30 days')::int AS prev,
        count(*) FILTER (WHERE started_at >= now() - interval '30 days' AND page_id IS NOT NULL)::int AS landing,
        count(*) FILTER (WHERE started_at >= now() - interval '30 days' AND (link_id IS NOT NULL OR utm_source IS NOT NULL OR click_ids <> '{}'::jsonb))::int AS campaign
      FROM visits WHERE NOT is_bot AND started_at >= now() - interval '60 days'`)).rows[0];
    out.series = (await query(`SELECT to_char(d, 'YYYY-MM-DD') AS day,
        (SELECT count(*)::int FROM visits v WHERE NOT v.is_bot AND v.started_at >= d AND v.started_at < d + interval '1 day') AS visits,
        (SELECT count(*)::int FROM hub_leads l WHERE l.status <> 'spam' AND l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.created_at >= d AND l.created_at < d + interval '1 day') AS leads
      FROM generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') d ORDER BY d`)).rows;
  }
  if (out.leads) Object.assign(out.leads, (await query(`SELECT count(*) FILTER (WHERE created_at >= now() - interval '30 days')::int AS month,
      count(*) FILTER (WHERE created_at >= now() - interval '60 days' AND created_at < now() - interval '30 days')::int AS prev,
      count(*) FILTER (WHERE status='qualified')::int AS qualified, count(*) FILTER (WHERE status='converted')::int AS converted,
      count(*) FILTER (WHERE status='contacted')::int AS contacted
    FROM hub_leads WHERE status <> 'spam' AND deleted_at IS NULL AND merged_into_id IS NULL AND archived_at IS NULL`)).rows[0]);
  if (out.finance) {
    const m = (await query(`SELECT currency, count(*)::int AS n, sum(amount)::text AS gross,
        (sum(amount) - coalesce(sum((SELECT sum(r.amount) FROM refund_records r WHERE r.payment_id = p.id)), 0))::text AS collected
      FROM payment_records p WHERE status IN ('confirmed','partially_refunded','refunded') AND paid_at >= date_trunc('month', now())::date
      GROUP BY currency ORDER BY count(*) DESC`)).rows;
    const pend = (await query(`SELECT count(*)::int AS n, coalesce(sum(amount), 0)::text AS amount FROM payment_records WHERE status='pending'`)).rows[0];
    out.finance.month = m; out.finance.pending_amount = pend.amount;
    if (a.permissions.has('commissions.read')) out.finance.commission_amounts = Object.fromEntries((await query(`SELECT status, coalesce(sum(amount), 0)::text AS amount
      FROM commission_records WHERE status IN ('pending','under_review','approved','payable','paid') GROUP BY status`)).rows.map(r => [r.status, r.amount]));
  }
  if (out.affiliates) Object.assign(out.affiliates, (await query(`SELECT count(*) FILTER (WHERE status='suspended')::int AS suspended FROM affiliate_profiles`)).rows[0],
    a.permissions.has('referrals.read') ? { referrals: (await query(`SELECT count(*) FILTER (WHERE status NOT IN ('successful','rejected','cancelled','reversed'))::int AS open,
      count(*) FILTER (WHERE status='successful')::int AS successful, count(*) FILTER (WHERE created_at >= now() - interval '30 days')::int AS month FROM referrals`)).rows[0] } : {});
  if (a.permissions.has('compliance.read')) out.compliance = await CO.complianceSummary(a);
  if (a.permissions.has('tenders.read')) out.tenders = await CO.tenderSummary(a);
  if (a.permissions.has('audit.read')) out.recent_activity = (await query(`SELECT id, at, actor_label, channel, action, entity_type, entity_id FROM audit_logs ORDER BY id DESC LIMIT 10`)).rows;
  return out;
}));

// component library + page-level schemas (editor)
router.get('/landing/components', A((a) => { requirePerm(a, 'landing.read');
  return { components: COMPONENTS.map(c => ({ type: c.type, category: c.category, variants: c.variants, description: c.description, claims: c.claims || null })),
    page_types: D.PAGE_TYPES, purposes: D.FUNNEL_PURPOSES, art_directions: D.ART_DIRECTIONS, awareness: D.AWARENESS, frameworks: D.FRAMEWORKS }; }));
router.get('/landing/components/:type', A((a, r) => { requirePerm(a, 'landing.read');
  const blocks = { doc: D.DOC, section: D.SECTION, design: D.DESIGN, strategy: D.STRATEGY, seo: D.SEO, social: D.SOCIAL, card: D.CARD };
  if (blocks[r.params.type]) return { type: r.params.type, schema: blocks[r.params.type] };
  const c = REGISTRY.get(r.params.type);
  if (!c) throw new HttpError(404, 'unknown component', 'not_found');
  return { type: c.type, variants: c.variants, description: c.description, props_schema: c.schema }; }));
router.post('/landing/pages/:ref/visibility', A((a, r) => L.updateVisibility(a, r.params.ref, r.body || {})));

// media
router.get('/media', A((a, r) => M.list(a, r.query)));
router.post('/media', A((a, r) => M.register(a, r.body || {}, 'admin')));
// Media lifecycle orphans (6.99): report + owner-confirmed deletion only.
const ML = require('../../modules/media/lifecycle');
router.get('/media/orphans', A((a) => ML.report(a)));
router.post('/media/orphans/delete', A((a, r) => ML.deleteOrphans(a, r.body || {})));
router.post('/media/orphans/keep', A((a, r) => ML.keepOrphans(a, r.body || {})));

// users & roles
router.get('/roles', A((a) => users.listRoles(a)));
router.get('/users', A((a, r) => users.listUsers(a, r.query)));
router.post('/users', A(async (a, r) => {
  requirePerm(a, 'users.manage');
  const b = r.body || {};
  if (!FORMATS.email(String(b.email || ''))) throw new HttpError(400, 'valid email required', 'bad_request');
  if (!b.full_name) throw new HttpError(400, 'full_name required', 'bad_request');
  { const pr = SEC.passwordProblem(b.password, b.email); if (pr) throw new HttpError(400, pr, 'weak_password'); }
  if ((await query('SELECT 1 FROM users WHERE lower(email)=lower($1)', [b.email])).rows[0]) throw new HttpError(409, 'a user with this email exists', 'conflict');
  const roles = Array.isArray(b.roles) ? b.roles : [];
  const known = (await query('SELECT key FROM roles WHERE key = ANY($1)', [roles])).rows.map(x => x.key);
  if (known.length !== roles.length) throw new HttpError(400, 'unknown role', 'bad_request');
  const u = await users.createUser({ email: b.email, full_name: b.full_name, password: b.password, roles }, a);
  return { id: u.id, email: u.email };
}));
router.patch('/users/:id', A((a, r) => users.updateUser(a, r.params.id, r.body || {})));
router.post('/users/:id/reset-2fa', A((a, r) => users.resetUserMfa(a, r.params.id)));
router.post('/users/:id/unlock', A((a, r) => users.unlockUser(a, r.params.id)));

// security policy (Spec §52): two-factor requirement, idle timeout, lockout
// public MCP connector settings (owner 6.170): «مساعدك التقني من NX»
router.get('/settings/public-mcp', A(async (a) => { requirePerm(a, 'settings.manage');
  return { settings: await PM.getSettings(), defaults: PM.DEFAULTS, tools: PM.ALL_TOOLS, stats: await PM.stats() }; }));
router.put('/settings/public-mcp', A(async (a, r) => {
  requirePerm(a, 'settings.manage');
  const out = await tx(async (db) => {
    const before = await PM.getSettings();
    const after = await PM.saveSettings(db, { ...before, ...(r.body || {}) });
    await audit(db, a, 'settings.public_mcp', { entityType: 'setting', entityId: 'public_mcp', before, after });
    return after;
  });
  return { settings: out, stats: await PM.stats() };
}));
router.get('/settings/security', A(async (a) => { requirePerm(a, 'settings.manage'); return { policy: await SEC.policy(), defaults: SEC.DEFAULT_POLICY, limits: SEC.LIMITS }; }));
router.put('/settings/security', A(async (a, r) => {
  requirePerm(a, 'settings.manage');
  const b = r.body || {}; const next = {};
  if (b.require_2fa_admin !== undefined) next.require_2fa_admin = !!b.require_2fa_admin;
  for (const k of Object.keys(SEC.LIMITS)) if (b[k] !== undefined) {
    const n = parseInt(b[k], 10); const [lo, hi] = SEC.LIMITS[k];
    if (!Number.isFinite(n) || n < lo || n > hi) throw new HttpError(400, `${k} must be between ${lo} and ${hi}`, 'bad_request');
    next[k] = n;
  }
  if (next.require_2fa_admin && !(await users.mfaStatus(a.userId)).enabled) throw new HttpError(400, 'turn on two-factor for your own account before requiring it for everyone', 'bad_request');
  const out = await tx(async (db) => {
    const before = (await getSetting(db, 'security')) || {};
    const after = { ...before, ...next };
    await putSetting(db, 'security', after);
    await audit(db, a, 'settings.security', { entityType: 'setting', entityId: 'security', before, after });
    return after;
  });
  SEC.invalidate();
  return { policy: await SEC.policy(), saved: out };
}));

// approved company contact points used by CTAs (Spec §46) + quality threshold
const SITESET = require('../site-settings');
router.get('/settings/hub', A((a) => SITESET.getContact(a)));
router.put('/settings/hub', A((a, r) => SITESET.updateContact(a, (r.body || {}).hub_contact || {})));
// ad / analytics pixels (M7, §19): IDs only; loaded on landing pages after visitor consent
router.get('/settings/pixels', A((a) => SITESET.getPixels(a)));
router.put('/settings/pixels', A((a, r) => SITESET.updatePixels(a, r.body || {})));

// tracking & attribution (M3)
router.get('/tracking/links', A((a, r) => TR.listLinks(a, r.query)));
router.post('/tracking/links', A((a, r) => TR.createLink(a, r.body || {})));
router.get('/tracking/links/:ref', A((a, r) => TR.getLink(a, r.params.ref)));
router.patch('/tracking/links/:ref', A((a, r) => TR.updateLink(a, r.params.ref, r.body || {})));
router.post('/tracking/build-url', A((a, r) => TR.buildUrl(a, r.body || {})));
router.get('/tracking/stats', A((a, r) => TR.stats(a, r.query)));
router.get('/tracking/destinations', A((a, r) => TR.linkDestinations(a, r.query)));
router.get('/tracking/config', A((a) => TR.getTrackingConfig(a)));
router.post('/tracking/policy', A((a, r) => TR.setPolicy(a, r.body || {})));
router.post('/tracking/parameters', A((a, r) => TR.manageParameter(a, r.body || {})));
router.put('/tracking/settings', A((a, r) => TR.updateTrackingSettings(a, r.body || {})));
router.get('/tracking/visitors/:id', A((a, r) => TR.visitorTrail(a, r.params.id)));

// main site pages (owner 6.28)
router.get('/site/pages', A((a, r) => SP.listPages(a, r.query)));
router.post('/site/pages/import', A((a, r) => SP.importPage(a, r.body || {})));
router.post('/site/pages/load', A((a, r) => SP.loadPrepared(a, r.body || {})));
router.get('/site/pages/:id', A((a, r) => SP.getPage(a, r.params.id)));
router.put('/site/pages/:id', A((a, r) => SP.updatePage(a, r.params.id, r.body || {})));
router.post('/site/pages/:id/preview', A((a, r) => SP.previewPage(a, r.params.id, r.body || {})));
router.post('/site/pages/:id/publish', A((a, r) => SP.publishPage(a, r.params.id, r.body || {})));
router.post('/site/pages/:id/discard', A((a, r) => SP.discardDraft(a, r.params.id)));
router.get('/site/pages/:id/revisions', A((a, r) => SP.listRevisions(a, r.params.id, r.query)));
router.post('/site/pages/:id/restore', A((a, r) => SP.restoreRevision(a, r.params.id, r.body || {})));
// archive/delete/restore any site page with optional 301 alternative (6.155)
router.post('/site/pages/archive', A((a, r) => SP.archivePage(a, r.body || {})));
router.post('/site/pages/delete', A((a, r) => SP.deletePage(a, r.body || {})));
router.post('/site/pages/restore-path', A((a, r) => SP.restorePage(a, r.body || {})));

// forms, leads, notifications (M4)
router.get('/forms', A((a) => FM.listForms(a)));
router.post('/forms', A((a, r) => FM.saveForm(a, r.body || {})));
router.get('/forms/:key', A((a, r) => FM.getForm(a, r.params.key)));
router.put('/forms/:key', A((a, r) => FM.saveForm(a, { ...(r.body || {}), key: r.params.key })));
router.post('/forms/:key/archive', A((a, r) => FM.archiveForm(a, r.params.key)));
router.get('/leads', A((a, r) => LD.listLeads(a, r.query)));
router.post('/leads', A((a, r) => LD.createLead(a, r.body || {})));
router.get('/leads/export.csv', asyncH(async (req, res) => {
  const csv = await LD.exportLeads(req.actor, req.query);
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' }).send(csv);
}));
router.get('/leads/assignees', A((a) => LD.listAssignees(a)));
router.get('/leads/settings', A((a) => LD.getLeadSettings(a)));
router.put('/leads/settings', A((a, r) => LD.updateLeadSettings(a, r.body || {})));
router.get('/leads/stats', A((a, r) => LD.leadStats(a, r.query)));
router.get('/leads/site-requests/stats', A((a, r) => LD.siteRequestStats(a, r.query)));
router.post('/leads/check-duplicate', A((a, r) => LD.checkDuplicate(a, r.body || {})));
router.get('/leads/board', A((a, r) => LD.board(a, r.query)));
router.get('/leads/metrics', A((a, r) => LD.metrics(a, r.query)));
router.get('/leads/:ref', A((a, r) => LD.getLead(a, r.params.ref)));
router.get('/leads/:ref/profile', A((a, r) => require('../../modules/requests/service').forLead(a, r.params.ref)));
router.patch('/leads/:ref', A((a, r) => LD.updateLead(a, r.params.ref, r.body || {})));
router.post('/leads/:ref/notes', A((a, r) => LD.addNote(a, r.params.ref, (r.body || {}).body)));
router.post('/leads/:ref/convert', A((a, r) => LD.convertLead(a, r.params.ref, r.body || {})));
router.post('/leads/:ref/merge', A((a, r) => LD.mergeLead(a, r.params.ref, r.body || {})));
router.post('/leads/:ref/delete', A((a, r) => LD.deleteLead(a, r.params.ref, r.body || {})));
router.post('/leads/:ref/restore', A((a, r) => LD.restoreLead(a, r.params.ref)));
router.post('/leads/:ref/archive', A((a, r) => LD.archiveLead(a, r.params.ref, r.body || {})));
router.post('/leads/:ref/unarchive', A((a, r) => LD.unarchiveLead(a, r.params.ref)));
router.post('/leads/:ref/events', A((a, r) => LD.logEvent(a, r.params.ref, r.body || {})));
router.post('/leads/:ref/reminders', A((a, r) => LD.createReminder(a, r.params.ref, r.body || {})));
router.patch('/leads/:ref/reminders/:rid', A((a, r) => LD.updateReminder(a, r.params.ref, r.params.rid, r.body || {})));
router.get('/leads/:ref/drafts', A((a, r) => LD.draftTemplates(a, r.params.ref)));
// requests inbox (owner 6.49): every form submission, its conversation and notes
const EM = require('../../modules/email/service');
// email center (owner 6.55)
router.get('/emails/overview', A((a, r) => EM.overview(a, r.query)));
router.get('/emails/audience', A((a, r) => EM.audience(a, r.query)));
router.get('/emails/campaigns', A((a) => EM.campaigns(a)));
router.get('/emails/campaigns/:id', A((a, r) => EM.campaign(a, r.params.id)));
router.get('/emails', A((a, r) => EM.list(a, r.query)));
router.post('/emails', A((a, r) => EM.compose(a, r.body || {})));
// rendered email for the preview frame: its own strict CSP (inline styles only, no script)
const emailHtml = (fn) => asyncH(async (req, res) => res.set({ 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src https: data:; frame-ancestors 'self'; sandbox" }).send(await fn(req)));
router.get('/emails/preview', emailHtml((req) => EM.html(req.actor, null, req.query)));
router.get('/emails/:key/html', emailHtml((req) => EM.html(req.actor, req.params.key)));
router.get('/emails/:key', A((a, r) => EM.message(a, r.params.key)));
const RQ = require('../../modules/requests/service');
router.get('/requests', A((a, r) => RQ.list(a, r.query)));
router.get('/email-events', A((a, r) => RQ.recentEmailEvents(a, r.query)));
router.get('/requests/attention', A((a) => RQ.attention(a)));
router.get('/requests/stats', A((a, r) => RQ.stats(a, r.query)));
router.get('/requests/:ref', A((a, r) => RQ.get(a, r.params.ref)));
router.patch('/requests/:ref', A((a, r) => RQ.update(a, r.params.ref, r.body || {})));
router.post('/requests/:ref/seen', A((a, r) => RQ.markSeen(a, r.params.ref)));
router.post('/requests/:ref/notes', A((a, r) => RQ.addNote(a, r.params.ref, (r.body || {}).body)));
router.post('/requests/:ref/email', A((a, r) => RQ.sendEmail(a, r.params.ref, r.body || {})));
router.post('/requests/bulk', A((a, r) => RQ.bulkUpdate(a, r.body || {})));
router.post('/requests/:ref/delete', A((a, r) => RQ.deleteRequest(a, r.params.ref, r.body || {})));
router.post('/requests/:ref/restore', A((a, r) => RQ.restoreRequest(a, r.params.ref)));
router.post('/requests/:ref/release-spam', A((a, r) => RQ.releaseSpam(a, r.params.ref)));
router.get('/interaction-refs/:code', A((a, r) => LD.lookupRef(a, r.params.code)));
router.get('/notifications', A((a, r) => NT.listMine(a, r.query)));
router.post('/notifications/read', A((a, r) => NT.markRead(a, r.body || {})));
router.get('/notification-rules', A((a) => NT.listRules(a)));
router.put('/notification-rules', A((a, r) => NT.saveRule(a, r.body || {})));
router.put('/notification-reminder-settings', A((a, r) => NT.saveReminderSettings(a, r.body || {})));
router.put('/notification-health-settings', A((a, r) => NT.saveAlertSettings(a, r.body || {})));

// affiliate program (M5)
router.get('/affiliates', A((a, r) => AF.listAffiliates(a, r.query)));
router.get('/affiliates/:ref', A((a, r) => AF.getAffiliate(a, r.params.ref)));
router.post('/affiliates/:ref/status', A((a, r) => AF.setAffiliateStatus(a, r.params.ref, r.body || {})));
router.post('/affiliates/:ref/code', A((a, r) => AF.changeCode(a, r.params.ref, r.body || {})));
router.post('/affiliates/:ref/retire-code', A((a, r) => AF.retireCode(a, r.params.ref, r.body || {})));
router.get('/referrals', A((a, r) => AF.listReferrals(a, r.query)));
router.post('/referrals/:id/review', A((a, r) => AF.reviewReferral(a, r.params.id, r.body || {})));
router.get('/affiliate-program', A((a) => AF.getProgram(a)));
router.put('/affiliate-program', A((a, r) => AF.updateProgram(a, r.body || {})));
// MCP catalogue for the settings page: every permission, whether the default Claude identity
// (ai_agent) has it, and the MCP tools it unlocks. Generated from code, so it never drifts.
router.get('/mcp-catalog', A(async (a) => {
  requirePerm(a, 'settings.manage');
  const { TOOLS } = require('../../mcp/tools');
  const perms = (await query('SELECT key, description, is_financial FROM permissions ORDER BY key')).rows;
  const agent = new Set((await query(`SELECT permission_key FROM role_permissions WHERE role_key='ai_agent'`)).rows.map(r => r.permission_key));
  return { tool_count: TOOLS.length, items: perms.map(p => ({ ...p, ai_agent: agent.has(p.key),
    tools: TOOLS.filter(x => x.permission === p.key).map(x => ({ name: x.name, description: x.description.split('. ')[0].slice(0, 200) })) })) };
}));
router.get('/affiliate-page', A((a) => AF.getAffiliatePage(a)));
router.post('/affiliate-page/draft/preview', A((a, r) => AF.previewAffiliatePage(a, r.body || {})));
router.post('/affiliate-page/draft/publish', A((a) => AF.publishAffiliatePage(a)));
router.delete('/affiliate-page/draft', A((a) => AF.discardAffiliateDraft(a)));
router.post('/affiliate-program/terms', A((a, r) => AF.publishTerms(a, r.body || {})));
router.get('/affiliate-groups', A((a) => AF.listGroups(a)));
router.put('/affiliate-groups', A((a, r) => AF.saveGroup(a, r.body || {})));
router.get('/landing/pages/:id/affiliate-audience', A((a, r) => AF.getPageAudience(a, r.params.id)));
router.put('/landing/pages/:id/affiliate-audience', A((a, r) => AF.setPageAudience(a, r.params.id, r.body || {})));

// payments & commissions (M6)
router.get('/finance/overview', A((a) => FN.financeOverview(a)));
router.get('/finance/settings', A((a) => FN.getFinanceSettings(a)));
router.put('/finance/settings', A((a, r) => FN.updateFinanceSettings(a, r.body || {})));
router.get('/invoices', A((a, r) => FN.listInvoices(a, r.query)));
router.post('/invoices', A((a, r) => FN.createInvoice(a, r.body || {})));
router.get('/invoices/:id', A((a, r) => FN.getInvoice(a, r.params.id)));
router.post('/invoices/:id/payments', A((a, r) => FN.recordInvoicePayment(a, r.params.id, r.body || {})));
router.post('/invoices/:id/void', A((a, r) => FN.voidInvoice(a, r.params.id, r.body || {})));
router.get('/accounting-entries', A((a, r) => FN.listAccountingEntries(a, r.query)));
router.get('/payments', A((a, r) => FN.listPayments(a, r.query)));
router.post('/payments', A((a, r) => FN.createPayment(a, r.body || {})));
// Payment dialog lookup (needs payments.record, not customers.read).
router.get('/payments/customer-lookup', A(async (a, r) => { requirePerm(a, 'payments.record');
  const q = `%${String(r.query.q || '').slice(0, 80)}%`;
  const { rows } = await query(`SELECT c.id, c.name, c.company_name, (SELECT json_agg(json_build_object('id', o.id, 'title', o.title, 'status', o.status, 'lead_id', o.lead_id) ORDER BY o.id DESC) FROM opportunities o WHERE o.customer_id=c.id) AS opportunities
    FROM customers c WHERE c.deleted_at IS NULL AND (c.name ILIKE $1 OR c.company_name ILIKE $1 OR c.email ILIKE $1) ORDER BY c.id DESC LIMIT 20`, [q]);
  return { items: rows.map(c => ({ id: Number(c.id), name: c.name, company_name: c.company_name, opportunities: c.opportunities || [] })) }; }));
router.get('/payments/:id', A((a, r) => FN.getPayment(a, r.params.id)));
router.patch('/payments/:id', A((a, r) => FN.updatePayment(a, r.params.id, r.body || {})));
router.post('/payments/:id/confirm', A((a, r) => FN.confirmPayment(a, r.params.id, r.body || {})));
router.post('/payments/:id/fail', A((a, r) => FN.failPayment(a, r.params.id, r.body || {})));
router.get('/payments/:id/gateway-charges', A((a, r) => TAP.listCharges(a, r.params.id)));
router.post('/payments/:id/tap-charge', A((a, r) => TAP.createCharge(a, r.params.id, r.body || {})));
// Landing design guide (owner 6.56): versioned, edited by a person only, read by every AI client.
const GUIDE = require('../../modules/guide/service');
router.get('/landing-guide', A((a) => GUIDE.get(a)));
router.put('/landing-guide', A((a, r) => GUIDE.save(a, r.body || {})));
router.put('/landing-guide/settings', A((a, r) => GUIDE.updateSettings(a, r.body || {})));
router.get('/landing-guide/versions', A((a) => GUIDE.listVersions(a)));
router.get('/landing-guide/versions/:v', A((a, r) => GUIDE.getVersion(a, r.params.v)));
router.post('/landing-guide/versions/:v/restore', A((a, r) => GUIDE.restore(a, r.params.v, r.body || {})));
router.get('/settings/claude', A((a, r) => AI.getConfig(a, { refresh: r.query.refresh === '1' })));
router.put('/settings/claude', A((a, r) => AI.saveConfig(a, r.body || {})));
router.post('/settings/claude/test', A((a) => AI.testKey(a)));
router.get('/ai/jobs', A((a) => AI.listJobs(a)));
router.post('/ai/jobs', A((a, r) => AI.startJob(a, r.body || {})));
router.get('/ai/jobs/:id', A((a, r) => AI.getJob(a, r.params.id)));
const MAILSET = require('../mail-settings');
const STOR = require('../../modules/media/storage');
router.get('/settings/storage', A((a) => STOR.get(a)));
router.put('/settings/storage', A((a, r) => STOR.save(a, r.body || {})));
router.post('/settings/storage/test', A((a) => STOR.test(a)));
router.post('/media/upload', express.raw({ type: () => true, limit: '26mb' }), A((a, r) => STOR.upload(a, r.body, { type: String(r.headers['content-type'] || '').split(';')[0],
  filename: r.query.filename, alt_ar: r.query.alt_ar, alt_en: r.query.alt_en, width: r.query.width, height: r.query.height, page: r.query.page })));
router.get('/settings/mail', A((a) => MAILSET.get(a)));
router.put('/settings/mail', A((a, r) => MAILSET.save(a, r.body || {})));
router.post('/settings/mail/test', A((a) => MAILSET.sendTest(a)));
router.get('/settings/tap', A((a) => TAP.getConfig(a)));
router.put('/settings/tap', A((a, r) => TAP.saveConfig(a, r.body || {})));
router.post('/payments/:id/refund', A((a, r) => FN.refundPayment(a, r.params.id, r.body || {})));
router.get('/commission-rules', A((a, r) => FN.listRules(a, r.query)));
router.post('/commission-rules', A((a, r) => FN.saveRule(a, null, r.body || {})));
router.patch('/commission-rules/:id', A((a, r) => FN.saveRule(a, r.params.id, r.body || {})));
router.post('/commission-rules/:id/status', A((a, r) => FN.setRuleStatus(a, r.params.id, (r.body || {}).status)));
router.get('/commissions', A((a, r) => FN.listCommissions(a, r.query)));
router.get('/commissions/:id', A((a, r) => FN.getCommission(a, r.params.id)));
router.post('/commissions/:id/approve', A((a, r) => FN.approveCommission(a, r.params.id, r.body || {})));
router.post('/commissions/:id/reverse', A((a, r) => FN.reverseCommission(a, r.params.id, r.body || {})));
router.post('/commissions/:id/adjust', A((a, r) => FN.adjustCommission(a, r.params.id, r.body || {})));
router.post('/commissions/:id/recalculate', A((a, r) => FN.recalculateCommission(a, r.params.id)));
router.post('/commissions/:id/hold', A((a, r) => FN.holdCommission(a, r.params.id, r.body || {})));
router.post('/commissions/:id/release', A((a, r) => FN.releaseCommissionHold(a, r.params.id, r.body || {})));
router.get('/withdrawals', A((a, r) => FN.listWithdrawals(a, r.query)));
router.get('/withdrawals/:id', A((a, r) => FN.getWithdrawal(a, r.params.id)));
router.post('/withdrawals/:id/approve', A((a, r) => FN.reviewWithdrawal(a, r.params.id, 'approved', r.body || {})));
router.post('/withdrawals/:id/reject', A((a, r) => FN.reviewWithdrawal(a, r.params.id, 'rejected', r.body || {})));
router.post('/withdrawals/:id/pay', A((a, r) => FN.payWithdrawal(a, r.params.id, r.body || {})));
router.post('/affiliates/:id/withdrawals', A((a, r) => FN.createWithdrawalForAdmin(a, r.params.id, r.body || {})));
router.get('/affiliate-statements', A((a, r) => FN.affiliateStatements(a, r.query)));
router.get('/payouts', A((a, r) => FN.listPayouts(a, r.query)));
router.post('/payouts', A((a, r) => FN.createPayout(a, r.body || {})));
router.get('/payouts/:id', A((a, r) => FN.getPayout(a, r.params.id)));
router.get('/affiliates/:ref/finance', A(async (a, r) => FN.affiliateFinance(a, (await AF.getAffiliate(a, r.params.ref)).id)));
router.get('/products', A(async (a) => { requirePerm(a, 'payments.read'); return { items: (await query('SELECT id, slug, name_ar, name_en, kind FROM products ORDER BY sort, id')).rows }; }));

// ---- M7: analytics (§52), campaigns (§37), customers (§44), outbound webhooks (§55) ----
router.get('/analytics/funnel', A((a, r) => AN.funnel(a, r.query)));
router.get('/analytics/breakdown', A((a, r) => AN.breakdown(a, r.query)));
router.get('/analytics/page', A((a, r) => AN.pageEngagement(a, r.query)));
router.get('/analytics/landing-performance', A((a, r) => AN.landingPerformance(a, r.query)));
router.get('/analytics/overview', A((a, r) => EX.overview(a, r.query)));
router.get('/analytics/visits', A((a, r) => EX.visits(a, r.query)));
router.get('/analytics/visitors/:id', A((a, r) => EX.journey(a, r.params.id, r.query)));
router.get('/campaigns', A((a, r) => CP.listCampaigns(a, r.query)));
router.post('/campaigns', A((a, r) => CP.saveCampaign(a, null, r.body || {})));
router.get('/campaigns/:ref', A((a, r) => CP.getCampaign(a, r.params.ref)));
router.put('/campaigns/:ref', A((a, r) => CP.saveCampaign(a, r.params.ref, r.body || {})));
router.get('/customers', A((a, r) => CU.listCustomers(a, r.query)));
router.get('/customers/:id', A((a, r) => CU.getCustomer(a, r.params.id)));
router.patch('/customers/:id', A((a, r) => CU.updateCustomer(a, r.params.id, r.body || {})));
router.post('/customers/:id/delete', A((a, r) => CU.deleteCustomer(a, r.params.id, r.body || {})));
router.post('/customers/:id/restore', A((a, r) => CU.restoreCustomer(a, r.params.id)));
router.post('/opportunities/:id/status', A((a, r) => CU.setOpportunityStatus(a, r.params.id, (r.body || {}).status)));
router.get('/integrations/webhooks', A((a) => IG.listEndpoints(a)));
router.post('/integrations/webhooks', A((a, r) => IG.saveEndpoint(a, null, r.body || {})));
router.put('/integrations/webhooks/:id', A((a, r) => IG.saveEndpoint(a, r.params.id, r.body || {})));
router.delete('/integrations/webhooks/:id', A((a, r) => IG.deleteEndpoint(a, r.params.id)));
router.get('/integrations/webhooks/:id/deliveries', A((a, r) => IG.listDeliveries(a, r.params.id)));
router.post('/integrations/webhooks/:id/test', A((a, r) => IG.sendTest(a, r.params.id)));
router.get('/integrations/events', A((a) => { requirePerm(a, 'integrations.manage'); return { items: IG.EVENTS }; }));

// ---- content engine: blog, blog-to-social, social (owner 6.74) ----
router.get('/content/overview', A((a, r) => CT.overview(a, r.query.stream)));
router.put('/content/streams/:key', A((a, r) => CT.updateStream(a, r.params.key, r.body || {})));
router.post('/content/streams/:key/run', A((a, r) => CT.runNow(a, r.params.key, r.body && r.body.token_id != null ? Number(r.body.token_id) : null)));
router.get('/content/runs', A((a, r) => CT.listRuns(a, r.query)));
router.post('/content/runs/:id/stop', A((a, r) => CT.stopRun(a, r.params.id)));
router.get('/content/next', A((a) => CT.nextUp(a)));
router.get('/content/calendar', A((a, r) => CT.calendar(a, r.query)));
router.get('/content/items', A((a, r) => CT.listItems(a, r.query)));
router.post('/content/topics', A((a, r) => CT.addTopics(a, (r.body || {}).items || [r.body || {}])));
router.post('/content/social-topics', A((a, r) => CT.addSocialTopics(a, (r.body || {}).items || [r.body || {}])));
router.patch('/content/items/:id', A((a, r) => CT.updateItem(a, r.params.id, r.body || {})));
router.post('/content/items/:id/approve', A((a, r) => CT.approveItem(a, r.params.id)));
router.post('/content/items/:id/return', A((a, r) => CT.returnItem(a, r.params.id, r.body || {})));
router.post('/content/items/:id/cancel', A((a, r) => CT.cancelItem(a, r.params.id)));
router.post('/content/items/:id/retry', A((a, r) => CT.retryItem(a, r.params.id)));
router.post('/content/items/:id/shared', A((a, r) => CT.setShared(a, r.params.id, r.body || {})));
router.post('/content/sync', A((a) => CTE.syncNow(a)));
router.get('/content/guides', A((a, r) => CT.listGuides(a, r.query.stream)));
router.put('/content/guides/:key', A((a, r) => CT.saveGuide(a, r.params.key, r.body || {})));
router.post('/content/guides/:key/decide', A((a, r) => CT.decideGuide(a, r.params.key, r.body || {})));
router.get('/content/guides/:key/versions', A((a, r) => CT.guideVersions(a, r.params.key)));
router.post('/content/guides/:key/restore', A((a, r) => CT.restoreGuide(a, r.params.key, (r.body || {}).version)));
router.get('/content/status', A((a) => require('../../modules/content/status').get(a)));
router.get('/health', A((a) => require('../../modules/health/service').get(a))); // «حالة المنصة» (owner 6.84)
const BACKUP = require('../../modules/backup/service');
router.get('/backup', A((a) => BACKUP.status(a))); // «النسخ الاحتياطي» (owner 6.85)
router.put('/backup/settings', A((a, r) => BACKUP.saveSettings(a, r.body || {})));
router.post('/backup/run', A((a) => BACKUP.runNow(a)));
router.post('/content/articles', A((a, r) => ART.create(a, r.body || {})));
router.get('/content/articles/:slug', A((a, r) => ART.get(a, r.params.slug)));
router.post('/content/articles/:slug/publish', A((a, r) => ART.publish(a, r.params.slug, r.body || {})));
router.post('/content/articles/:slug/withdraw', A((a, r) => ART.withdraw(a, r.params.slug)));
router.post('/content/articles/:slug/proposals/:run/decide', A((a, r) => ART.decide(a, r.params.slug, r.params.run, r.body || {})));
router.put('/content/articles/:slug/:lang', A((a, r) => ART.save(a, r.params.slug, r.params.lang, r.body || {})));
router.post('/content/articles/:slug/:lang/preview', A((a, r) => ART.preview(a, r.params.slug, r.params.lang, r.body || {})));
router.get('/content/articles/:slug/:lang/versions', A((a, r) => ART.versions(a, r.params.slug, r.params.lang)));
router.get('/content/articles/:slug/:lang/versions/:version', A((a, r) => ART.version(a, r.params.slug, r.params.lang, r.params.version)));
router.get('/commands', A((a) => CMD.list(a)));
router.post('/commands', A((a, r) => CMD.create(a, r.body || {})));
router.post('/commands/:id/cancel', A((a, r) => CMD.cancel(a, r.params.id)));
router.get('/content/connections', A((a) => CTC.get(a)));
router.put('/content/connections', A((a, r) => CTC.save(a, r.body || {})));
router.post('/content/connections/:what/test', A((a, r) => CTC.test(a, r.params.what)));
router.get('/content/instant-starts', A((a) => CTC.instantStarts(a)));
router.post('/content/instant-starts/:id/test', A((a, r) => CTC.testInstantStart(a, r.params.id)));
router.post('/content/instant-starts/:id/remove', A((a, r) => CTC.removeInstantStart(a, r.params.id)));
router.post('/content/instant-starts/:id', A((a, r) => CTC.saveInstantStart(a, r.params.id, r.body || {})));
router.get('/content/blog-keys', A((a) => CTC.blogKeys(a)));
router.post('/content/blog-keys', A((a, r) => CTC.createBlogKey(a, r.body || {})));
router.post('/content/blog-keys/:id/revoke', A((a, r) => CTC.revokeBlogKey(a, r.params.id)));
router.post('/content/blog-keys/:id/test', A((a, r) => CTC.testBlogKey(a, r.params.id)));
router.post('/content/blog-keys/:id/reveal', revealLimiter, A((a, r) => CTC.revealBlogKey(a, r.params.id, r.body || {})));
router.post('/content/blog-keys/:id', A((a, r) => CTC.updateBlogKey(a, r.params.id, r.body || {})));

// Social Intelligence Center (owner 6.163)
router.get('/verify/overview', A((a) => VF.overview(a)));
router.get('/verify/catalog', A((a) => VF.catalog(a)));
router.put('/verify/settings', A((a, r) => VF.saveSettings(a, r.body || {})));
router.put('/verify/key', A((a, r) => VF.saveKey(a, r.body || {})));
router.post('/verify/catalog/sync', A((a) => VF.syncCatalog(a)));
router.post('/verify/run', A((a, r) => VF.runTool(a, r.body || {})));
router.post('/verify/claim', A((a, r) => VF.verifyClaim(a, r.body || {})));
router.get('/verify/results/:id', A((a, r) => VF.getResult(a, r.params.id)));
router.get('/verify/investigations', A((a) => VF.listInvestigations(a)));
router.get('/verify/watchlists', A((a) => VF.watchlists(a, {}, 'GET')));
router.post('/verify/watchlists', A((a, r) => VF.watchlists(a, r.body || {}, 'POST')));
router.delete('/verify/watchlists/:id', A((a, r) => VF.watchlists(a, { id: r.params.id }, 'DELETE')));
router.get('/verify/export', A((a, r) => VF.exportData(a, r.query.kind)));

// Company operations (owner 6.170): compliance & renewals + tender opportunities
router.get('/compliance', A((a, r) => CO.listCompliance(a, r.query)));
router.get('/compliance/summary', A((a) => CO.complianceSummary(a)));
router.post('/compliance', A((a, r) => CO.upsertCompliance(a, r.body || {})));
router.post('/compliance/:id', A((a, r) => CO.upsertCompliance(a, { ...(r.body || {}), id: r.params.id })));
router.delete('/compliance/:id', A((a, r) => CO.deleteCompliance(a, r.params.id)));
router.get('/tenders', A((a, r) => CO.listTenders(a, r.query)));
router.get('/tenders/settings', A((a) => CO.tenderSettings(a)));
router.put('/tenders/settings', A((a, r) => CO.saveTenderSettings(a, r.body || {})));
router.put('/tenders/source-links', A((a, r) => CO.saveTenderSourceLinks(a, r.body || {})));
router.get('/tenders/attention', A((a) => CO.tenderAttention(a)));
router.get('/tenders/summary', A((a) => CO.tenderSummary(a)));
router.get('/tenders/executor', A((a) => CO.tenderExecutorStatus(a)));
router.put('/tenders/executor', A((a, r) => CO.saveTenderExecutor(a, r.body || {})));
router.post('/tenders/executor/pass', A((a, r) => CO.recordTenderExecutorPass(a, r.body || {})));
router.post('/tenders/executor/request', A((a, r) => CO.requestTenderExecutorPass(a, r.body || {})));
router.post('/tenders/executor/request/cancel', A((a) => CO.cancelTenderExecutorRequest(a)));
router.post('/tenders/read-all', A((a) => CO.markAllTendersRead(a)));
router.post('/tenders', A((a, r) => CO.upsertTender(a, r.body || {})));
router.get('/tenders/:id', A((a, r) => CO.getTender(a, r.params.id)));
router.post('/tenders/:id', A((a, r) => CO.upsertTender(a, { ...(r.body || {}), id: r.params.id })));
router.post('/tenders/:id/read', A((a, r) => CO.markTenderRead(a, r.params.id)));
router.post('/tenders/:id/status', A((a, r) => CO.updateTenderStatus(a, r.params.id, (r.body || {}).status)));
router.delete('/tenders/:id', A((a, r) => CO.deleteTender(a, r.params.id)));
router.post('/tenders/:id/notes', A((a, r) => CO.addTenderNote(a, r.params.id, (r.body || {}).body)));
router.delete('/tenders/:id/notes/:noteId', A((a, r) => CO.deleteTenderNote(a, r.params.id, r.params.noteId)));

module.exports = router;
