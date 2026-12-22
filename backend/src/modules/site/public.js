'use strict';
const AV = require('../../core/asset-versions');
const MU = require('../../core/media-url');
/* Public routes of site pages (owner 6.28). A published page is served at its own path
 * (/ar/, /en/services/grow/ ...) once nginx routes that path to the Hub; a path that is not
 * published falls through (404 here, so nginx can fall back to the static file).
 * /site/_preview/<token> shows a draft privately (noindex, no-store). */
const express = require('express');
const S = require('./service');
const PR = require('../../core/page-redirects');
const { asyncH } = require('../../lib/http');

const router = express.Router();
const page = (res, html, headers) => res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8', ...headers }).send(AV.rewrite(MU.rewrite(html)));

router.get('/site/_preview/:token', asyncH(async (req, res, next) => {
  const html = await S.renderPreview(req.params.token);
  if (!html) return next();
  page(res, html, { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' });
}));
router.get(S.PATH_RE, asyncH(async (req, res, next) => {
  // Owner 6.155: archived/deleted site page — 301 to the chosen alternative
  // or 410, answered here so nginx never falls back to the static file.
  const gone = await PR.lookup(req.path);
  if (gone) {
    if (gone.to_path) return res.redirect(301, gone.to_path + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''));
    const lang = req.path.startsWith('/en/') ? 'en' : 'ar';
    return res.status(410).set({ 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'public, max-age=30' })
      .send(`<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><meta charset="utf-8"><meta name="robots" content="noindex"><title>NX Solutions</title><link rel="stylesheet" href="/assets/css/nx.css"><body style="padding:4rem 1.5rem;text-align:center"><p>${lang === 'ar' ? 'هذه الصفحة غير متاحة.' : 'This page is not available.'}</p><p><a class="btn btn-primary" href="/${lang}/">${lang === 'ar' ? 'العودة للرئيسية' : 'Back to home'}</a></p></body></html>`);
  }
  const html = await S.renderLive(req.path);
  if (!html) return next();
  page(res, html, { 'Cache-Control': 'public, max-age=60', 'X-NX-Site-Page': 'hub' });
}));

module.exports = router;
