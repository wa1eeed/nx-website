'use strict';
const AV = require('../../core/asset-versions');
const MU = require('../../core/media-url');
/* Public routes of site pages (owner 6.28). A published page is served at its own path
 * (/ar/, /en/services/grow/ ...) once nginx routes that path to the Hub; a path that is not
 * published falls through (404 here, so nginx can fall back to the static file).
 * /site/_preview/<token> shows a draft privately (noindex, no-store). */
const express = require('express');
const S = require('./service');
const { asyncH } = require('../../lib/http');

const router = express.Router();
const page = (res, html, headers) => res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8', ...headers }).send(AV.rewrite(MU.rewrite(html)));

router.get('/site/_preview/:token', asyncH(async (req, res, next) => {
  const html = await S.renderPreview(req.params.token);
  if (!html) return next();
  page(res, html, { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' });
}));
router.get(S.PATH_RE, asyncH(async (req, res, next) => {
  const html = await S.renderLive(req.path);
  if (!html) return next();
  page(res, html, { 'Cache-Control': 'public, max-age=60', 'X-NX-Site-Page': 'hub' });
}));

module.exports = router;
