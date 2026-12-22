'use strict';
const MU = require('../../core/media-url');
/* Public landing routes: hub, pages, previews, sitemap, assets (Spec §04, §05, §14, §21, §55).
 * Mounted at /landing. HTML is identical for every visitor and query string, so it is
 * cached in memory and is safe for shared caches; tracking runs in a beacon. */
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { query } = require('../../db/pool');
const { asyncH } = require('../../lib/http');
const svc = require('./service');
const PR = require('../../core/page-redirects');
const { renderPage, renderHub, renderSitemap, hubPath } = require('./render');

const router = express.Router({ strict: true });
router.use(require('cookie-parser')());
const { landingTouch } = require('../tracking/public');
const ASSETS = path.join(__dirname, 'assets');
const cache = new Map();   // key -> { gen, html, status, headers }
const MAX = 500;

function cached(key, build) {
  const gen = svc.cacheGeneration();
  const hit = cache.get(key);
  if (hit && hit.gen === gen) return hit;
  const val = build();
  return Promise.resolve(val).then((v) => {
    if (cache.size > MAX) cache.clear();
    cache.set(key, { ...v, gen });
    return v;
  });
}
const qsOf = (req) => { const i = req.originalUrl.indexOf('?'); return i >= 0 ? req.originalUrl.slice(i) : ''; };
const send = (res, { status = 200, html, headers = {} }) => {
  res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', ...headers });
  res.status(status).send(MU.rewrite(html));
};

// Identity tokens generated from the landing design guide (owner 6.61). Versioned URL (stamp), so it can be cached.
router.get('/_a/identity.css', asyncH(async (req, res) => {
  const text = await require('../guide/service').identityCss();
  res.set({ 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': req.query.v ? 'public, max-age=86400' : 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
  res.send(text);
}));
router.get('/_a/:file', (req, res) => {
  const f = { 'landing.css': 'text/css; charset=utf-8', 'page.css': 'text/css; charset=utf-8', 'landing.js': 'text/javascript; charset=utf-8' }[req.params.file];
  if (!f) return res.status(404).end();
  res.set({ 'Content-Type': f, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  res.send(fs.readFileSync(path.join(ASSETS, req.params.file)));
});

// ---- sitemap: published, indexable, live pages only; never tracking URLs (Spec §55) ----
router.get('/sitemap.xml', asyncH(async (req, res) => {
  const out = await cached('sitemap', async () => {
    const { rows } = await query(`SELECT slug, lang, translation_group, updated_at FROM landing_pages
      WHERE status='published' AND indexable AND (expires_at IS NULL OR expires_at > now()) ORDER BY published_at DESC`);
    const groups = new Map();
    for (const r of rows) { if (!groups.has(r.translation_group)) groups.set(r.translation_group, []); groups.get(r.translation_group).push(r); }
    const terms = (await query(`SELECT created_at FROM affiliate_terms WHERE is_current`)).rows[0];
    const prog = [['ar', '/affiliate/'], ['en', '/affiliate/en/']]; const tr = [['ar', '/affiliate/terms/'], ['en', '/affiliate/en/terms/']];
    const extra = [...prog.map(([, u]) => ({ loc: svc.siteUrl() + u, alt: prog })),
      ...tr.map(([, u]) => ({ loc: svc.siteUrl() + u, alt: tr, lastmod: terms ? new Date(terms.created_at).toISOString() : null }))];
    return { html: renderSitemap(svc.siteUrl(), rows, groups, extra) };
  });
  res.set({ 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' }).send(MU.rewrite(out.html));
}));

// ---- llms.txt: what language models should know about the live landing pages (GEO) ----
router.get('/llms.txt', asyncH(async (req, res) => {
  const out = await cached('llms', async () => {
    const { rows } = await query(`SELECT slug, lang, internal_name, service_name, published_snapshot AS document FROM landing_pages
      WHERE status='published' AND indexable AND visibility='public' AND (expires_at IS NULL OR expires_at > now()) ORDER BY lang, published_at DESC`);
    const line = (r) => { const d = r.document || {}; const seo = d.seo || {}; const hero = (d.sections || []).find(x => x.type === 'hero');
      const t = r.service_name || seo.title || r.internal_name; const desc = (seo.description || d.summary || '').replace(/\s+/g, ' ').trim();
      return `- [${t}](${svc.siteUrl()}/landing/${r.slug}/)${desc ? ': ' + desc : ''}`; };
    const site = svc.siteUrl();
    // Site offers (owner 6.152): hub-enabled site pages are offers too.
    const siteOffers = [...await require('../site/offers').hubOffers('en'), ...await require('../site/offers').hubOffers('ar')];
    const siteLine = (r) => `- [${r.service_name}](${site}${r.path})${r.summary ? ': ' + String(r.summary).replace(/\s+/g, ' ').trim() : ''}`;
    const txt = `# NX Solutions: product and offer pages

> Landing pages for NX Solutions products, services and current offers in Saudi Arabia.
> Each description below is taken from the page itself. Prices, figures and client names
> appear on a page only after NX approved them; do not attribute anything else to NX.

- Index (Arabic): ${site}/landing/
- Index (English): ${site}/landing/en/
- Affiliate program: ${site}/affiliate/ (English: ${site}/affiliate/en/)

## English pages

${rows.filter(r => r.lang === 'en').map(line).join('\n') || '- (none yet)'}

## الصفحات العربية

${rows.filter(r => r.lang === 'ar').map(line).join('\n') || '- (لا توجد بعد)'}
${siteOffers.length ? `\n## Site offers (solution, sector and service pages)\n\n${siteOffers.map(siteLine).join('\n')}\n` : ''}`;
    return { html: txt };
  });
  res.set({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300' }).send(MU.rewrite(out.html));
}));

// ---- hub ----
async function hub(req, res, lang) {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
  const category = typeof req.query.category === 'string' && /^[a-z0-9-]{1,80}$/.test(req.query.category) ? req.query.category : '';
  const sort = req.query.sort === 'latest' ? 'latest' : 'priority';
  const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), 500);
  const key = `hub:${lang}:${q}:${category}:${sort}:${page}`;
  const out = await cached(key, async () => {
    const hubRow = (await query('SELECT content FROM landing_hub WHERE lang=$1', [lang])).rows[0];
    const hubC = hubRow ? hubRow.content : { title: 'NX', intro: '' };
    const per = hubC.per_page || 12;
    const categories = (await query('SELECT id, slug, name_ar, name_en FROM landing_categories ORDER BY sort, id')).rows;
    const args = [lang];
    let where = `status='published' AND visibility='public' AND lang=$1 AND (expires_at IS NULL OR expires_at > now())`;
    if (category) { args.push(category); where += ` AND category_id = (SELECT id FROM landing_categories WHERE slug=$${args.length})`; }
    if (q) { args.push(`%${q}%`); where += ` AND (published_snapshot->>'summary' ILIKE $${args.length} OR published_snapshot->'card'->>'summary' ILIKE $${args.length} OR published_snapshot->'seo'->>'title' ILIKE $${args.length} OR service_name ILIKE $${args.length})`; }
    const cols = `id, slug, category_id, priority, published_at, published_snapshot->'card' AS card, published_snapshot->>'summary' AS summary,
      COALESCE(NULLIF(btrim(service_name),''), internal_name) AS title`;
    // Site offers (owner 6.152) merge into the same list: their card links to
    // the site page. A category filter excludes them (they carry a site
    // section label, not a landing category); search matches name/summary.
    const landingRows = (await query(`SELECT ${cols} FROM landing_pages WHERE ${where}`, args)).rows;
    const siteRows = category ? [] : await require('../site/offers').hubOffers(lang, q);
    const merged = [...landingRows, ...siteRows].sort((a, b) => sort === 'latest'
      ? new Date(b.published_at) - new Date(a.published_at)
      : (Number(b.priority) || 0) - (Number(a.priority) || 0) || new Date(b.published_at) - new Date(a.published_at));
    const total = merged.length;
    const pages = merged.slice((page - 1) * per, page * per);
    const featured = (await query(`SELECT ${cols} FROM landing_pages WHERE status='published' AND visibility='public' AND featured AND lang=$1
      AND (expires_at IS NULL OR expires_at > now()) ORDER BY featured_rank NULLS LAST, published_at DESC LIMIT 6`, [lang])).rows;
    const latest = (await query(`SELECT ${cols} FROM landing_pages WHERE status='published' AND visibility='public' AND lang=$1
      AND (expires_at IS NULL OR expires_at > now()) ORDER BY published_at DESC LIMIT 3`, [lang])).rows;
    const used = new Set((await query(`SELECT DISTINCT category_id FROM landing_pages WHERE status='published' AND visibility='public' AND lang=$1
      AND category_id IS NOT NULL AND (expires_at IS NULL OR expires_at > now())`, [lang])).rows.map(r => Number(r.category_id)));
    categories.forEach(c => { c.used = used.has(Number(c.id)); });
    const all = category || q ? Number((await query(`SELECT count(*) FROM landing_pages WHERE status='published' AND visibility='public' AND lang=$1 AND (expires_at IS NULL OR expires_at > now())`, [lang])).rows[0].count)
      + (await require('../site/offers').hubOffers(lang)).length : total;
    const totalPages = Math.max(1, Math.ceil(total / per));
    if (page > totalPages) return { status: 404, html: '<!doctype html><title>404</title><p>Not found</p>' };
    return { html: renderHub({ lang, hub: hubC, pages, featured, latest, all, categories, q, category, sort, page, totalPages, total, ctx: { siteUrl: svc.siteUrl(), lang } }) };
  });
  // Owner 6.143: no browser/shared-cache staleness on the offers hub —
  // an admin card edit must show on the next load (server cache is
  // invalidated by every write via bumpCache).
  send(res, { ...out, headers: { ...(out.headers || {}), 'Cache-Control': 'no-cache' } });
}
router.get('/', asyncH((req, res) => (req.originalUrl.split('?')[0].endsWith('/') ? hub(req, res, 'ar') : res.redirect(301, '/landing/' + qsOf(req)))));
router.get('/en', (req, res) => res.redirect(301, '/landing/en/' + qsOf(req)));
router.get('/en/', asyncH((req, res) => hub(req, res, 'en')));

// ---- private preview (working copy, noindex, no-store) ----
router.get('/_preview/:token/', asyncH(async (req, res) => {
  const h = crypto.createHash('sha256').update(String(req.params.token)).digest('hex');
  const r = (await query(`SELECT p.* FROM landing_preview_tokens t JOIN landing_pages p ON p.id=t.page_id WHERE t.token_hash=$1 AND t.expires_at > now()`, [h])).rows[0];
  if (!r) return res.status(404).set('X-Robots-Tag', 'noindex').send('Preview link expired or invalid.');
  const ctx = await svc.renderContext({ query }, r, r.doc, { preview: true });
  send(res, { html: renderPage(r, r.doc, ctx), headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
}));

// ---- landing pages ----
router.get('/:slug', (req, res, next) => (/^[a-z0-9-]+$/.test(req.params.slug) ? res.redirect(301, `/landing/${req.params.slug}/${qsOf(req)}`) : next()));
router.get('/:slug/', asyncH(async (req, res) => {
  const slug = req.params.slug;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return res.status(404).send('Not found');
  const out = await cached(`page:${slug}`, async () => {
    // Owner 6.155: an archived/deleted path answers 301 to the owner's chosen
    // alternative, else 410 — the registry outlives the page row.
    const gone = await PR.lookup(`/landing/${slug}/`);
    if (gone) return gone.to_path ? { redirect: gone.to_path, status: 301 } : { status: 410 };
    let p = (await query(`SELECT * FROM landing_pages WHERE slug=$1`, [slug])).rows[0];
    if (!p) {
      const r = (await query(`SELECT p.slug FROM landing_redirects r JOIN landing_pages p ON p.id=r.page_id WHERE r.from_slug=$1`, [slug])).rows[0];
      if (r) return { redirect: `/landing/${r.slug}/`, status: 301 };
      return { status: 404 };
    }
    const live = p.published_snapshot && ['published', 'expired'].includes(p.status);
    if (!live) return { status: p.status === 'archived' && p.first_published_at ? 410 : 404, lang: p.lang };
    const expired = p.status === 'expired' || (p.expires_at && new Date(p.expires_at) <= new Date());
    if (expired && p.expiry_behavior === 'redirect' && p.expiry_redirect) return { redirect: p.expiry_redirect, status: 302 };
    if (expired && p.expiry_behavior === 'archive') return { status: 410, lang: p.lang };
    const ctx = await svc.renderContext({ query }, p, p.published_snapshot, { expired });
    return { pageId: Number(p.id), html: renderPage(p, p.published_snapshot, ctx), headers: expired ? { 'X-Robots-Tag': 'noindex' } : {} };
  });
  if (out.redirect) return res.redirect(out.status, out.redirect + qsOf(req));   // UTM / ref preserved
  if (!out.html) {
    const lang = out.lang || 'ar';
    return send(res, { status: out.status, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'public, max-age=30' },
      html: `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><meta charset="utf-8"><meta name="robots" content="noindex"><title>NX Solutions</title><link rel="stylesheet" href="/assets/css/nx.css"><body style="padding:4rem 1.5rem;text-align:center"><p>${lang === 'ar' ? 'هذه الصفحة غير متاحة.' : 'This page is not available.'}</p><p><a class="btn btn-primary" href="${hubPath(lang)}">${lang === 'ar' ? 'استعرض حلول NX' : 'Browse NX solutions'}</a></p></body></html>` });
  }
  // Tracking params (?ref, utm_*, click ids) are recorded server-side; the HTML is
  // identical for everyone, but a response that sets the visitor cookie is never
  // stored by shared caches (§55: no leaking one visitor's tracking to another).
  if (await landingTouch(req, res, out.pageId)) return send(res, { ...out, headers: { ...(out.headers || {}), 'Cache-Control': 'private, no-store' } });
  send(res, out);
}));

module.exports = router;
