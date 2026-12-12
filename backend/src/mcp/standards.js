'use strict';
/* Permanent AI instructions (Spec §26): versioned Markdown files in backend/standards/,
 * served as MCP resources (nx://standards/<name>) and through get_landing_standards.
 * Updating a file updates what every AI client reads — no code change needed. */
const fs = require('fs');
const path = require('path');
const { HttpError } = require('../lib/http');
const DIR = process.env.STANDARDS_DIR || path.join(__dirname, '..', '..', 'standards');

function files() {
  try { return fs.readdirSync(DIR).filter(f => /^[A-Z0-9_]+\.md$/.test(f)).sort(); } catch (_) { return []; }
}
function meta(f) {
  const txt = fs.readFileSync(path.join(DIR, f), 'utf8');
  const title = (txt.match(/^#\s+(.+)$/m) || [, f])[1];
  const version = (txt.match(/^Version:\s*(.+)$/m) || [, '1'])[1].trim();
  return { name: f.replace(/\.md$/, ''), title, version, uri: `nx://standards/${f.replace(/\.md$/, '')}` };
}
const index = () => ({ standards: files().map(meta), how_to: 'Read LANDING_PAGE_PUBLISHING_WORKFLOW first, then the standards relevant to the task.' });
function read(name) {
  const f = files().find(x => x.replace(/\.md$/, '') === String(name).replace(/\.md$/, '').toUpperCase());
  if (!f) throw new HttpError(404, `unknown standard ${name}`, 'not_found');
  return { ...meta(f), text: fs.readFileSync(path.join(DIR, f), 'utf8') };
}
module.exports = { index, read, files };
