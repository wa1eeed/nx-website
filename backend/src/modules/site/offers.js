'use strict';
/* Site offers (owner 6.152): the owner selects a main-site solution, sector or
 * service page (site/catalog.js) as an offer. The offer row carries the card
 * fields (service name, summary, image URL), a commission percentage and two
 * toggles: show in the offers hub (/landing/) and show in the marketer
 * portal. One row per language; saving one language also creates its ar/en
 * pair row (catalog name as the service name, same toggles/rate/image) when
 * the pair page exists and has no row yet, so both languages are always
 * present and then edited independently.
 *
 * Image and summary default to the page's own share image (og:image) and
 * meta description, read from the static page in the repo (live fetch as a
 * fallback); the owner can replace the image by upload/URL and edit the
 * summary. listAdmin also reports a per-page SEO/GEO/AEO audit (meta, OG
 * 1200x630, schema, FAQ) so a selected page's gaps are visible in admin.
 *
 * Commission: the percentage is synced into a real commission_rules row scoped
 * by site_offer_id (created_by 'site-offer-sync', active immediately, manual
 * approval, 30-day hold — the program defaults). Attribution stamps
 * site_offer_id, the referral keeps it, and finance.findRule matches the rule
 * at page specificity, so processConfirmed computes the commission through
 * the existing engine. Changing the rate archives the synced rule and creates
 * a new one (active rules are immutable, §49); clearing it archives it.
 * A more specific rule (a named affiliate/group) still wins over the offer
 * rate, exactly as it wins over a landing-page rule. */
const { query, tx } = require('../../db/pool');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { HttpError } = require('../../lib/http');
const M = require('../../lib/money');
const { CATALOG } = require('./catalog');
const fs = require('fs');
const pathMod = require('path');

const fail = (s, m, c = 'bad_request') => { throw new HttpError(s, m, c); };
const SECTIONS = ['solutions', 'sectors', 'services'];
const SECTION_LABEL = {
  solutions: { ar: 'حلول NX', en: 'NX solutions' },
  sectors: { ar: 'قطاعات نخدمها', en: 'Sectors we serve' },
  services: { ar: 'خدمات NX', en: 'NX services' },
};
const clean = (v, max) => { if (v == null) return null; const s = String(v).replace(/[\u0000-\u0008\u000b-\u001f<>]/g, '').trim(); return s ? s.slice(0, max) : null; };
const catalogPage = (path) => CATALOG.find(c => c.path === path && SECTIONS.includes(c.section)) || null;
const pairPath = (p) => p.replace(/^\/(ar|en)\//, (_, l) => `/${l === 'ar' ? 'en' : 'ar'}/`);
const present = (r) => ({ id: Number(r.id), path: r.path, lang: r.lang, section: r.section,
  section_label: SECTION_LABEL[r.section] ? SECTION_LABEL[r.section][r.lang] : r.section,
  service_name: r.service_name, summary: r.summary, image_url: r.image_url,
  commission_rate: r.commission_rate == null ? null : Number(r.commission_rate),
  show_in_hub: r.show_in_hub, show_in_portal: r.show_in_portal, sort_order: r.sort_order,
  created_at: r.created_at, updated_at: r.updated_at, updated_by: r.updated_by });

const unescapeHtml = (v) => String(v || '').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
/** The static page's own meta/OG/schema, from the repo file or the live site. */
async function pageMeta(pagePath) {
  let html = null;
  const local = pathMod.join(__dirname, '..', '..', '..', '..', pagePath, 'index.html');
  try { if (fs.existsSync(local)) html = fs.readFileSync(local, 'utf8'); } catch (_) { /* fall through */ }
  if (!html) {
    try {
      const site = (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
      const res = await fetch(`${site}${pagePath}`, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'NX-Hub/1.0 (site offer meta)', accept: 'text/html' } });
      if (res.ok) html = await res.text();
    } catch (_) { /* meta stays empty; the owner fills the fields manually */ }
  }
  if (!html) return { title: null, description: null, og_image: null, faq: 0, schema: [], issues: ['page-unreadable'] };
  const meta = (re) => { const m = re.exec(html); return m ? unescapeHtml(m[1]) : null; };
  const title = meta(/<title>([^<]*)<\/title>/);
  const description = meta(/<meta name="description" content="([^"]*)"/);
  const ogImage = meta(/<meta property="og:image" content="([^"]*)"/);
  const schema = []; let faq = 0;
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { const d = JSON.parse(m[1]); if (d['@type']) schema.push(d['@type']);
      if (d['@type'] === 'FAQPage') faq = (d.mainEntity || []).length; } catch (_) { schema.push('invalid'); }
  }
  const issues = [];
  if (!title) issues.push('title');
  if (!description) issues.push('description');
  if (!ogImage) issues.push('og-image');
  if (!/property="og:image:width" content="1200"/.test(html) || !/property="og:image:height" content="630"/.test(html)) issues.push('og-image-size');
  if (!/property="og:title"/.test(html) || !/property="og:description"/.test(html)) issues.push('og-title-description');
  if (!/name="twitter:card" content="summary_large_image"/.test(html)) issues.push('twitter-card');
  if (!schema.some(t => ['Service', 'SoftwareApplication', 'Product', 'CollectionPage', 'ItemList'].includes(t))) issues.push('schema');
  if (!schema.includes('BreadcrumbList')) issues.push('breadcrumb-schema');
  if (faq < 3) issues.push('faq');
  if (!new RegExp(`rel="canonical" href="https://nx\\.sa${pagePath.replace(/\//g, '\\/')}"`).test(html)) issues.push('canonical');
  return { title, description, og_image: ogImage, faq, schema, issues };
}

/** Admin list: every selectable catalog page (solutions/sectors/services) with its offer row, if any. */
async function listAdmin(actor) {
  requirePerm(actor, 'landing.read');
  const { rows } = await query('SELECT * FROM site_offers ORDER BY lang, section, sort_order DESC, path');
  const byPath = new Map(rows.map(r => [r.path, present(r)]));
  return {
    sections: SECTIONS.map(k => ({ key: k, name_ar: SECTION_LABEL[k].ar, name_en: SECTION_LABEL[k].en })),
    pages: await Promise.all(CATALOG.filter(c => SECTIONS.includes(c.section)).map(async (c) => ({
      path: c.path, lang: c.path.slice(1, 3), section: c.section, catalog_name: c.name,
      pair_path: catalogPage(pairPath(c.path)) ? pairPath(c.path) : null,
      seo: await pageMeta(c.path),
      offer: byPath.get(c.path) || null }))),
    offers: rows.map(present),
  };
}

function normInput(input, page) {
  const serviceName = clean(input.service_name, 120) || page.name.slice(0, 120);
  const summary = clean(input.summary, 400);
  let image = clean(input.image_url, 500);
  if (image && !/^https:\/\//.test(image)) fail(400, 'image_url must be an https:// URL (upload it in the media library and paste its URL)');
  let rate = null;
  if (input.commission_rate !== undefined && input.commission_rate !== null && input.commission_rate !== '') {
    M.rateUnits(input.commission_rate); // validates >0, <=100, <=4 decimals
    rate = String(input.commission_rate);
  }
  const sort = input.sort_order === undefined ? 0 : Number(input.sort_order);
  if (!Number.isInteger(sort) || sort < -1000 || sort > 1000) fail(400, 'sort_order must be an integer between -1000 and 1000');
  return { service_name: serviceName, summary, image_url: image, commission_rate: rate,
    show_in_hub: input.show_in_hub !== false, show_in_portal: input.show_in_portal !== false, sort_order: sort };
}

/* Keep exactly one active synced rule per offer, matching its rate. Runs in
 * the caller's transaction; the rate change and its rule change are atomic. */
async function syncCommissionRule(db, offer) {
  const cur = (await db.query(`SELECT * FROM commission_rules WHERE site_offer_id=$1 AND created_by='site-offer-sync' AND status='active' ORDER BY id DESC`, [offer.id])).rows;
  const want = offer.commission_rate == null ? null : String(Number(offer.commission_rate));
  if (cur.length === 1 && want !== null && String(Number(cur[0].rate)) === want) return cur[0];
  for (const r of cur) await db.query(`UPDATE commission_rules SET status='archived', updated_at=now() WHERE id=$1`, [r.id]);
  if (want === null) return null;
  const row = (await db.query(`INSERT INTO commission_rules(name, kind, rate, currency, site_offer_id, applies_to, min_payment, holding_days, approval, effective_from, status, created_by, activated_by, activated_at)
    VALUES ($1,'percentage',$2,'SAR',$3,'all_payments',0,30,'manual',CURRENT_DATE,'active','site-offer-sync','site-offer-sync',now()) RETURNING *`,
  [`Site offer: ${offer.service_name} (${offer.path})`.slice(0, 120), want, offer.id])).rows[0];
  return row;
}

async function upsertRow(db, actor, page, fields) {
  const before = (await db.query('SELECT * FROM site_offers WHERE path=$1 FOR UPDATE', [page.path])).rows[0] || null;
  const row = (await db.query(`INSERT INTO site_offers(path, lang, section, service_name, summary, image_url, commission_rate, show_in_hub, show_in_portal, sort_order, updated_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      ON CONFLICT (path) DO UPDATE SET service_name=$4, summary=$5, image_url=$6, commission_rate=$7,
        show_in_hub=$8, show_in_portal=$9, sort_order=$10, updated_at=now(), updated_by=$11 RETURNING *`,
    [page.path, page.path.slice(1, 3), page.section, fields.service_name, fields.summary, fields.image_url,
     fields.commission_rate, fields.show_in_hub, fields.show_in_portal, fields.sort_order, actor.label])).rows[0];
  const rule = await syncCommissionRule(db, row);
  await audit(db, actor, before ? 'site_offer.update' : 'site_offer.create', { entityType: 'site_offer', entityId: row.id,
    before: before ? present(before) : undefined, after: { ...present(row), commission_rule_id: rule ? Number(rule.id) : null } });
  return row;
}

/** Create or update the offer for one catalog page; creates the ar/en pair row when missing. */
async function save(actor, input = {}) {
  requirePerm(actor, 'hub.manage');
  const page = catalogPage(String(input.path || '').trim());
  if (!page) fail(400, 'path must be a solutions, sectors or services page from the site catalog (for example /ar/solutions/delivery/)');
  const fields = normInput(input, page);
  // Auto image/summary from the page itself (owner 6.152): an empty image
  // takes the page's og:image, an empty summary its meta description. A
  // supplied image (upload or URL) always wins and is never overwritten.
  if (!fields.image_url || !fields.summary) {
    const meta = await pageMeta(page.path);
    if (!fields.image_url && meta.og_image && /^https:\/\//.test(meta.og_image)) fields.image_url = meta.og_image;
    if (!fields.summary && meta.description) fields.summary = clean(meta.description, 400);
  }
  const pairPage = catalogPage(pairPath(page.path));
  let pairFields = null;
  if (pairPage && input.create_pair !== false) {
    const meta = await pageMeta(pairPage.path);
    pairFields = { ...fields, service_name: pairPage.name.slice(0, 120),
      summary: meta.description ? clean(meta.description, 400) : null,
      image_url: meta.og_image && /^https:\/\//.test(meta.og_image) ? meta.og_image : fields.image_url };
  }
  const out = await tx(async (db) => {
    const row = await upsertRow(db, actor, page, fields);
    let pair = null;
    if (pairPage && pairFields) {
      const existing = (await db.query('SELECT * FROM site_offers WHERE path=$1', [pairPage.path])).rows[0];
      pair = existing || await upsertRow(db, actor, pairPage, pairFields);
    }
    return { offer: present(row), pair: pair ? present(pair) : null };
  });
  require('../landing/service').bumpCache();
  require('../affiliates/page').bump(); // public affiliate offers carousel
  return out;
}

/** Remove the offer (the site page itself is untouched). Attribution/referral history keeps its rows, unlinked. */
async function remove(actor, id) {
  requirePerm(actor, 'hub.manage');
  const out = await tx(async (db) => {
    const row = (await db.query('SELECT * FROM site_offers WHERE id=$1 FOR UPDATE', [Number(id) || 0])).rows[0];
    if (!row) fail(404, 'site offer not found', 'not_found');
    await db.query(`UPDATE commission_rules SET status='archived', updated_at=now() WHERE site_offer_id=$1 AND status='active'`, [row.id]);
    await audit(db, actor, 'site_offer.delete', { entityType: 'site_offer', entityId: row.id, before: present(row) });
    await db.query('DELETE FROM site_offers WHERE id=$1', [row.id]);
    return { ok: true, path: row.path };
  });
  require('../landing/service').bumpCache();
  require('../affiliates/page').bump(); // public affiliate offers carousel
  return out;
}

/** Hub cards for one language (show_in_hub), optionally filtered by the hub search text. */
async function hubOffers(lang, q = '') {
  const args = [lang];
  let where = 'show_in_hub AND lang=$1';
  if (q) { args.push(`%${q}%`); where += ` AND (service_name ILIKE $2 OR summary ILIKE $2)`; }
  const { rows } = await query(`SELECT * FROM site_offers WHERE ${where} ORDER BY sort_order DESC, updated_at DESC`, args);
  return rows.map(r => ({ ...present(r), href: r.path, title: r.service_name,
    card: { cover: r.image_url, cover_alt: r.service_name, summary: r.summary },
    category_label: SECTION_LABEL[r.section][lang], priority: r.sort_order, published_at: r.updated_at, site_offer: true }));
}

/** Portal/public affiliate offers for one language (show_in_portal). */
async function portalOffers(lang) {
  const { rows } = await query('SELECT * FROM site_offers WHERE show_in_portal AND lang=$1 ORDER BY sort_order DESC, updated_at DESC', [lang]);
  return rows.map(present);
}

module.exports = { SECTIONS, SECTION_LABEL, listAdmin, save, remove, hubOffers, portalOffers, present, catalogPage, pairPath, pageMeta };
