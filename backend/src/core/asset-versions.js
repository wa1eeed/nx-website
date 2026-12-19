'use strict';
/* Current cache-busting versions of the site's shared scripts. Site pages published in the Hub keep
 * the script URLs they were imported with, so served pages are rewritten to these versions (owner
 * 6.50: a script change must reach published pages without republishing each one). Keep in step
 * with the ?v= in the static HTML (assets are cached for 30 days by nginx).
 * The analytics script was renamed in owner 6.90; pages imported before that still
 * reference the old file name, so it is rewritten to the new one when served. */
const VERSIONS = { 'nx.js': 145, 'nx-form.js': 122, 'nx-contact.js': 3, 'nx-analytics.js': 120 };
const RE = /\/assets\/js\/(nx\.js|nx-form\.js|nx-contact\.js|nx-analytics\.js)\?v=\d+/g;
const LEGACY_ANALYTICS = new RegExp('/assets/js/nx-' + 'zo' + 'ho\\.js(\\?v=\\d+)?', 'g');
const rewrite = (html) => String(html)
  .replace(LEGACY_ANALYTICS, `/assets/js/nx-analytics.js?v=${VERSIONS['nx-analytics.js']}`)
  .replace(RE, (m, f) => `/assets/js/${f}?v=${VERSIONS[f]}`);
module.exports = { VERSIONS, rewrite };
