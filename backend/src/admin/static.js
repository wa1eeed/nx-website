'use strict';
/* Serves the Hub control panel at /admin (D-14, D-16). Plain files, no build step
 * (D-12). All data goes through /api/hub with the HttpOnly session cookie. */
const path = require('path');
const express = require('express');

const router = express.Router({ strict: true });
const dir = path.join(__dirname, 'public');
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data: https://media.nx.sa https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev https://nx.sa", "media-src 'self' https://media.nx.sa https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev",
  "font-src 'self'", "connect-src 'self'", "frame-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'", "object-src 'none'",
].join('; ');
const headers = (res) => res.set({ 'Content-Security-Policy': CSP, 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()', 'Cross-Origin-Opener-Policy': 'same-origin' });

router.get('/', (req, res) => {
  if (!req.originalUrl.split('?')[0].endsWith('/')) return res.redirect(301, '/admin/');
  headers(res).set('Cache-Control', 'no-store').sendFile(path.join(dir, 'index.html'));
});
router.use('/_a', (req, res, next) => { headers(res); next(); }, express.static(dir, { index: false, maxAge: '5m', fallthrough: false }));
router.use((req, res) => res.redirect(302, '/admin/'));
module.exports = router;
