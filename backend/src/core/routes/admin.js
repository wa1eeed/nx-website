'use strict';
/* Hub admin REST API (/api/hub). Same services as MCP (Spec §32): anything done
 * here is visible through MCP and vice versa. Session cookie `nx_hub` (HttpOnly). */
const express = require('express');
const rateLimit = require('express-rate-limit');
const config = require('../../config');
const { query, pool } = require('../../db/pool');
const { asyncH, HttpError } = require('../../lib/http');
const { userActor, requirePerm } = require('../actor');
const users = require('../users');
const L = require('../../modules/landing/service');
const K = require('../../modules/knowledge/service');

const COOKIE = 'nx_hub';
const router = express.Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60e3, max: 20, standardHeaders: true, legacyHeaders: false });

router.post('/auth/login', loginLimiter, asyncH(async (req, res) => {
  const b = req.body || {};
  const { token, user } = await users.login(String(b.email || ''), String(b.password || ''), req.ip);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: config.secureCookies, path: '/', maxAge: users.SESSION_DAYS * 864e5 });
  const actor = await userActor({ query }, user);
  res.json({ ok: true, user: { id: user.id, email: user.email, name: user.full_name, roles: actor.roles, permissions: [...actor.permissions] } });
}));

router.use(asyncH(async (req, _res, next) => {
  const u = await users.sessionUser(req.cookies && req.cookies[COOKIE]);
  if (!u) throw new HttpError(401, 'Login required', 'unauthorized');
  req.actor = await userActor({ query }, u, 'admin');
  next();
}));
router.post('/auth/logout', asyncH(async (req, res) => { await users.logout(req.cookies[COOKIE]); res.clearCookie(COOKIE, { path: '/' }); res.json({ ok: true }); }));
router.get('/auth/me', (req, res) => res.json({ ok: true, user: { id: req.actor.userId, email: req.actor.label, roles: req.actor.roles, permissions: [...req.actor.permissions] } }));

const A = (fn) => asyncH(async (req, res) => res.json(await fn(req.actor, req)));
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
router.post('/landing/pages/:ref/publish', A((a, r) => L.publishPage(a, r.params.ref, r.body)));
router.post('/landing/pages/:ref/unpublish', A((a, r) => L.unpublishPage(a, r.params.ref, r.body)));
router.post('/landing/pages/:ref/archive', A((a, r) => L.archivePage(a, r.params.ref, r.body)));
router.post('/landing/pages/:ref/restore', A((a, r) => L.restorePage(a, r.params.ref, r.body)));
router.post('/landing/pages/:ref/rollback', A((a, r) => L.rollbackPage(a, r.params.ref, r.body)));
router.post('/landing/pages/:ref/featured', A((a, r) => L.setFeatured(a, r.params.ref, r.body)));
// hub
router.get('/landing/hub', A((a) => L.getHub(a)));
router.put('/landing/hub/:lang', A((a, r) => L.updateHub(a, r.params.lang, r.body)));
router.post('/landing/categories', A((a, r) => L.manageCategories(a, r.body)));
router.post('/landing/featured/order', A((a, r) => L.reorderFeatured(a, r.body)));
// knowledge
router.get('/knowledge', A((a, r) => K.list(a, r.query)));
router.post('/knowledge', A((a, r) => K.upsert(a, r.body)));
router.get('/knowledge/:key', A((a, r) => K.get(a, r.params.key)));
router.post('/knowledge/:key/status', A((a, r) => K.setStatus(a, r.params.key, (r.body || {}).status)));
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

module.exports = router;
