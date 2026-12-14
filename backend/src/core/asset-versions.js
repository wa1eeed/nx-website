'use strict';
/* Current cache-busting versions of the site's shared scripts. Site pages published in the Hub keep
 * the script URLs they were imported with, so served pages are rewritten to these versions (owner
 * 6.50: a script change must reach published pages without republishing each one). Keep in step
 * with the ?v= in the static HTML (assets are cached for 30 days by nginx). */
const VERSIONS = { 'nx.js': 142, 'nx-form.js': 121, 'nx-contact.js': 3 };
const RE = /\/assets\/js\/(nx\.js|nx-form\.js|nx-contact\.js)\?v=\d+/g;
const rewrite = (html) => String(html).replace(RE, (m, f) => `/assets/js/${f}?v=${VERSIONS[f]}`);
module.exports = { VERSIONS, rewrite };
