'use strict';
/* Closed public tool list for "Your Tech Assistant by NX" (owner 6.170).
 * Read tools return published public content only (site catalog, hub offers,
 * published landing pages, public blog RSS). Write tools start/submit/track
 * the customer's own request. No admin tool, no dashboard data, ever: this
 * file must never import the admin tool list or admin services. */
const { query } = require('../db/pool');
const { CATALOG } = require('../modules/site/catalog');
const siteOffers = require('../modules/site/offers');
const PR = require('../modules/public-requests/service');

const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
const blogUrl = () => (process.env.BLOG_URL || 'https://blog.nx.sa').replace(/\/$/, '');
const langOf = (a) => (a && a.lang === 'en' ? 'en' : 'ar');
const norm = (s) => String(s || '').toLowerCase().replace(/[ً-ٰٟ]/g, '').replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

async function catalogItems(section, lang) {
  const pages = CATALOG.filter(c => c.section === section && c.path.startsWith(`/${lang}/`));
  return Promise.all(pages.map(async (c) => {
    const meta = await siteOffers.pageMeta(c.path).catch(() => ({}));
    return { name: c.name, summary: meta.description || null, url: siteUrl() + c.path, image: meta.og_image || null, path: c.path };
  }));
}

async function landingOffers(lang, q = '') {
  const args = [lang];
  let where = `status='published' AND visibility='public' AND lang=$1 AND (expires_at IS NULL OR expires_at > now())`;
  if (q) { args.push(`%${q}%`); where += ` AND (service_name ILIKE $2 OR published_snapshot->>'summary' ILIKE $2 OR published_snapshot->'seo'->>'title' ILIKE $2)`; }
  const { rows } = await query(`SELECT slug, COALESCE(NULLIF(btrim(service_name),''), internal_name) AS title,
      published_snapshot->>'summary' AS summary, published_snapshot->'card' AS card, published_snapshot->'social' AS social
    FROM landing_pages WHERE ${where} ORDER BY priority DESC, published_at DESC LIMIT 60`, args);
  return rows.map(r => ({ id: r.slug, name: r.title, summary: r.summary || (r.card && r.card.summary) || null,
    url: `${siteUrl()}/landing/${r.slug}/`, image: (r.card && r.card.cover) || (r.social && r.social.image) || null, kind: 'offer' }));
}

async function allOffers(lang, q = '') {
  const [landing, site] = await Promise.all([landingOffers(lang, q), siteOffers.hubOffers(lang, q)]);
  const siteMapped = site.map(r => ({ id: r.path, name: r.service_name, summary: r.summary, url: siteUrl() + r.path,
    image: r.image_url, kind: r.section, category: r.category_label }));
  return [...landing, ...siteMapped];
}

/* Public blog via its RSS feed (the blog is a separate app; RSS is its
 * public contract). Cached briefly; failure degrades to no articles. */
let blogCache = { at: 0, lang: null, items: [] };
async function blogArticles(lang) {
  if (blogCache.lang === lang && Date.now() - blogCache.at < 10 * 60e3) return blogCache.items;
  let items = [];
  try {
    const url = process.env.PUBLIC_MCP_BLOG_RSS_URL || `${blogUrl()}/${lang}/blog/rss.xml`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { accept: 'application/rss+xml, application/xml' } });
    if (res.ok) {
      const xml = await res.text();
      const pick = (block, tag) => {
        const m = new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`).exec(block);
        return m ? m[1].replace(/<[^>]+>/g, '').trim() : null;
      };
      items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 60).map(m => ({
        name: pick(m[1], 'title'), summary: pick(m[1], 'description'), url: pick(m[1], 'link'), kind: 'article',
      })).filter(x => x.name && x.url);
    }
  } catch { items = []; }
  blogCache = { at: Date.now(), lang, items };
  return items;
}

/* Arabic search normalization: strip common proclitics (بالنفاذ/للنفاذ/
 * ونفاذ -> نفاذ) and drop interrogative/filler words so «كيف» in a blog
 * title can never outrank the core term the customer actually asked about.
 * Applied to both query terms and indexed text, so matching is symmetric. */
const STOPWORDS = new Set(['كيف', 'ماذا', 'هل', 'متى', 'اين', 'لماذا', 'من', 'في', 'على', 'الى', 'عن', 'مع', 'او',
  'ثم', 'عندي', 'ابغي', 'ابغى', 'اريد', 'نريد', 'نبغي', 'نبغى', 'يمكن', 'يقدر', 'هذا', 'هذه', 'ذلك', 'تلك',
  'هو', 'هي', 'ما', 'لا', 'ان', 'أن', 'يا', 'لو', 'اذا', 'عند', 'لدى', 'بين', 'غير', 'كل', 'اي', 'أي',
  'the', 'a', 'an', 'how', 'what', 'can', 'i', 'we', 'to', 'for', 'of', 'in', 'on', 'and', 'or', 'is', 'do']);
function stem(word) {
  let w = word;
  for (let i = 0; i < 3; i++) {
    const m = /^(وال|بال|فال|كال|لل|ال)/.exec(w) || (/^[وبلفك]/.test(w) && w.length > 4 ? [w[0]] : null);
    if (!m || w.length - m[0].length < 3) break;
    w = w.slice(m[0].length);
  }
  return w;
}
const tokensOf = (text) => norm(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(stem);
const termsOf = (text) => [...new Set(tokensOf(text).filter(t => t.length > 2 && !STOPWORDS.has(t)))];
function score(item, terms) {
  const fields = [[item.name, 6], [item.category, 3], [item.summary, 2]];
  return terms.reduce((total, t) => total + fields.reduce((n, [text, weight]) => {
    const toks = tokensOf(text);
    if (toks.includes(t)) return n + weight;
    return n + (toks.some(x => x.length > 3 && (x.includes(t) || t.includes(x))) ? Math.ceil(weight / 2) : 0);
  }, 0), 0);
}


/* ---- Presentation layer (owner 6.170 polish): every tool returns rich
 * structuredContent the host renders as cards where it supports them
 * (Muse / ChatGPT / Claude templates), plus one short display line so the
 * agent never repeats card text in prose. Prices appear only when the
 * published text itself states one; nothing is invented. Images are the
 * existing public card/share images only; the NX logo is never redrawn. */
const TXT = {
  ar: { brand: 'مساعدك التقني من NX', tagline: 'مساعدك التقني بأقل التكاليف، بدون توظيف فريق تقني',
    request: 'اطلب الخدمة', compare: 'قارن العروض', ask: 'اسأل عن احتياج آخر', track: 'تابع طلبك', details: 'تفاصيل العرض',
    services: 'خدمات NX', sectors: 'القطاعات اللي نخدمها', offers: 'عروض NX المنشورة', results: 'نتائج البحث',
    recommend: 'اقتراحنا لاحتياجك', noMatch: 'ما لقينا تطابقًا منشورًا مباشرًا', compareTitle: 'مقارنة العروض',
    priceNote: 'السعر النهائي بعد دراسة الاحتياج.', why: 'ليش يناسبك؟', simulation: 'محاكاة توضيحية', popular: 'الأكثر طلبًا',
    kinds: { offer: 'عرض', sector: 'قطاع', service: 'خدمة', article: 'من المدونة', solutions: 'حل', services: 'خدمة', sectors: 'قطاع' } },
  en: { brand: 'Your Tech Assistant by NX', tagline: 'Your tech assistant at the lowest cost, without hiring a tech team',
    request: 'Request this service', compare: 'Compare offers', ask: 'Ask about another need', track: 'Track your request', details: 'Offer details',
    services: 'NX services', sectors: 'Sectors we serve', offers: 'Published NX offers', results: 'Search results',
    recommend: 'Our recommendation for your need', noMatch: 'No direct published match', compareTitle: 'Offer comparison',
    priceNote: 'Final scope and price follow a needs study.', why: 'Why it fits', simulation: 'Illustrative simulation', popular: 'Most requested',
    kinds: { offer: 'Offer', sector: 'Sector', service: 'Service', article: 'From the blog', solutions: 'Solution', services: 'Service', sectors: 'Sector' } },
};
const clip = (v, n = 150) => { const t = String(v || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : (t || null); };
function priceLabel(item, lang) {
  const text = `${item.summary || ''} ${item.category || ''}`;
  const m = /(ابتداءً من|تبدأ من|يبدأ من|from)\s*([\d][\d,\.]*)\s*(ريال|ر\.س|SAR)?/i.exec(text)
    || /([\d][\d,\.]*)\s*(ريال|ر\.س|SAR)/i.exec(text);
  if (!m) return null;
  const amount = m[2] || m[1];
  return lang === 'en' ? `From SAR ${amount}` : `ابتداءً من ${amount} ريال`;
}
const act = (id, label, tool, args) => ({ id, label, kind: 'tool', tool, ...(args ? { arguments: args } : {}) });
/* Rich card fields (owner-approved 6.170): every word derives from the
 * published name/summary/category only. The mini simulation is explicitly
 * illustrative; the popularity badge comes only from real MCP request
 * counts (aggregate, no customer data) and is absent otherwise. */
function highlightsOf(item) {
  const parts = String(item.summary || '').split(/[،؛;.\n]/).map(x => clip(x, 42)).filter(x => x && x.length > 3);
  return [...new Set(parts)].slice(0, 3);
}
function simulationOf(item, lang) {
  const t = TXT[lang]; const hay = norm(`${item.name || ''} ${item.summary || ''} ${item.category || ''}`);
  const rows = /حجز|موعد|عياد|صالون|booking|appointment|clinic|salon/.test(hay)
    ? (lang === 'en' ? [['New booking', 'Confirmed'], ['Payment', 'Paid'], ['Reminder', 'Sent']] : [['حجز جديد', 'مؤكد'], ['الدفع', 'مدفوع'], ['التذكير', 'مرسل']])
    : /متجر|تجارة|طلب|commerce|store|order/.test(hay)
      ? (lang === 'en' ? [['New order', 'Received'], ['Payment', 'Paid'], ['Delivery', 'On its way']] : [['طلب جديد', 'استُلم'], ['الدفع', 'مدفوع'], ['التوصيل', 'في الطريق']])
      : (lang === 'en' ? [['New request', 'Received'], ['Follow-up', 'In progress'], ['Reply', 'Sent']] : [['طلب جديد', 'استُلم'], ['المتابعة', 'قيد المعالجة'], ['الرد', 'مرسل']]);
  return { label: t.simulation, illustrative: true, rows: rows.map(([label, status]) => ({ label, status })) };
}
async function popularOffers() {
  try {
    const { rows } = await query(`SELECT data->>'offer' AS offer, count(*)::int AS n FROM form_submissions
      WHERE channel='mcp' AND is_spam=false AND data->>'offer' IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 1`);
    return rows[0] && rows[0].n >= 3 ? new Set([rows[0].offer]) : new Set();
  } catch { return new Set(); }
}
function card(item, lang, reason, cfg) {
  const t = TXT[lang];
  const highlights = highlightsOf(item);
  const badge = item.category || t.kinds[item.source || item.kind] || null;
  return {
    id: item.id || item.path || item.url, title: item.name, subtitle: badge,
    selling_headline: highlights[0] ? clip(`${item.name} — ${highlights[0]}`, 90) : item.name,
    sector_badge: badge,
    ...(cfg && cfg._popular && cfg._popular.has(item.name) ? { popularity_badge: t.popular } : {}),
    highlights, chips: highlights,
    simulation: simulationOf(item, lang),
    summary: clip(item.summary), image: item.image || null, url: item.url,
    price_label: cfg && cfg.show_prices === false ? null : priceLabel(item, lang),
    reason: reason || (highlights[0] ? `${t.why} ${highlights[0]}` : null),
    actions: [act('request', t.request, 'start_request', { lang, offer: item.name }),
      { id: 'details', label: t.details, kind: 'link', url: item.url }],
  };
}
const withPopular = async (ctx) => ({ ...((ctx && ctx.settings) || {}), _popular: await popularOffers() });
function present(type, lang, headline, cards, actions, note, cfg) {
  const t = TXT[lang];
  const brand = cfg ? { name: lang === 'en' ? cfg.name_en : cfg.name_ar, tagline: lang === 'en' ? cfg.description_en : cfg.description_ar, icon: cfg.icon_path ? siteUrl() + cfg.icon_path : null }
    : { name: t.brand, tagline: t.tagline };
  return { type, brand, headline,
    ...(cards && cards.length ? { cards } : {}), ...(actions && actions.length ? { actions } : {}),
    ...(note ? { note } : {}) };
}
const nextActions = (lang, ids) => { const t = TXT[lang]; return [
  ...(ids && ids.length > 1 ? [act('compare', t.compare, 'compare_offers', { lang, ids: ids.slice(0, 3) })] : []),
  act('ask', t.ask, 'ask_and_recommend', { lang }), act('track', t.track, 'track_request', { lang })]; };

const langProp = { type: 'string', enum: ['ar', 'en'], description: 'Response language (default ar)' };

const TOOLS = [
  { name: 'list_services', title: 'خدمات NX', kind: 'read',
    description: 'List NX services (integrated ecosystem: customer portal, internal operations, Saudi government/payment integration, AI agents). Use when the customer asks what NX does or which service fits.',
    inputSchema: { type: 'object', properties: { lang: langProp }, additionalProperties: false },
    handler: async (a, ctx) => { const lang = langOf(a); const items = await catalogItems('services', lang); return { services: items, display_text: TXT[lang].services, presentation: present('card_list', lang, TXT[lang].services, items.map(x => card(x, lang, null, ctx && ctx.settings)), nextActions(lang), null, ctx && ctx.settings) }; } },
  { name: 'list_sectors', title: 'قطاعات NX', kind: 'read',
    description: 'List sectors NX serves (booking, ecommerce, fintech, healthtech, logistics, proptech and more). Use to match the customer activity to a sector.',
    inputSchema: { type: 'object', properties: { lang: langProp }, additionalProperties: false },
    handler: async (a, ctx) => { const lang = langOf(a); const items = await catalogItems('sectors', lang); return { sectors: items, display_text: TXT[lang].sectors, presentation: present('card_list', lang, TXT[lang].sectors, items.map(x => card(x, lang, null, ctx && ctx.settings)), nextActions(lang), null, ctx && ctx.settings) }; } },
  { name: 'list_offers', title: 'عروض NX', kind: 'read',
    description: 'List published NX offers with summaries and links, optionally filtered by a search word. Only published public offers appear. Never invent a price that is not in the offer.',
    inputSchema: { type: 'object', properties: { lang: langProp, q: { type: 'string', description: 'Optional search word' } }, additionalProperties: false },
    handler: async (a, ctx) => { const lang = langOf(a); const items = await allOffers(lang, String(a.q || '').slice(0, 80)); const cfg = await withPopular(ctx); return { offers: items, display_text: TXT[lang].offers, presentation: present('card_list', lang, TXT[lang].offers, items.slice(0, 12).map(x => card(x, lang, null, cfg)), nextActions(lang, items.map(x => x.id)), null, ctx && ctx.settings) }; } },
  { name: 'get_offer', title: 'تفاصيل العرض', kind: 'read',
    description: 'Get one published offer by its id (landing slug or site path) from list_offers: summary, link and image.',
    inputSchema: { type: 'object', properties: { lang: langProp, id: { type: 'string' } }, required: ['id'], additionalProperties: false },
    handler: async (a, ctx) => {
      const offers = await allOffers(langOf(a));
      const hit = offers.find(o => o.id === a.id || o.url.endsWith(a.id));
      if (!hit) { const e = new Error('offer not found'); e.status = 404; e.code = 'not_found'; throw e; }
      const lang = langOf(a); return { offer: hit, display_text: hit.name, presentation: present('offer_card', lang, hit.name, [card(hit, lang, null, await withPopular(ctx))], nextActions(lang), (ctx && ctx.settings && ctx.settings.show_prices === false) || priceLabel(hit, lang) ? null : TXT[lang].priceNote, ctx && ctx.settings) };
    } },
  { name: 'compare_offers', title: 'مقارنة العروض', kind: 'read',
    description: 'Compare two or three published offers side by side from their published fields only. No binding recommendation or promise.',
    inputSchema: { type: 'object', properties: { lang: langProp, ids: { type: 'array', items: { type: 'string' } } }, required: ['ids'], additionalProperties: false },
    handler: async (a, ctx) => {
      const offers = await allOffers(langOf(a));
      const picked = (a.ids || []).slice(0, 3).map(id => offers.find(o => o.id === id)).filter(Boolean);
      const lang = langOf(a); const cfg = await withPopular(ctx); return { comparison: picked, note: TXT[lang].priceNote, display_text: TXT[lang].compareTitle, presentation: present('comparison', lang, TXT[lang].compareTitle, picked.map(x => card(x, lang, null, cfg)), nextActions(lang), TXT[lang].priceNote, ctx && ctx.settings) };
    } },
  { name: 'search_site', title: 'بحث موقع NX', kind: 'read',
    description: 'Search published public NX site pages (services, solutions, sectors, offers, contact, legal). Returns titles, summaries and links.',
    inputSchema: { type: 'object', properties: { lang: langProp, q: { type: 'string' } }, required: ['q'], additionalProperties: false },
    handler: async (a, ctx) => {
      const lang = langOf(a); const terms = termsOf(a.q);
      const pages = await Promise.all(CATALOG.filter(c => c.path.startsWith(`/${lang}/`)).map(async (c) => {
        const meta = await siteOffers.pageMeta(c.path).catch(() => ({}));
        return { name: c.name, summary: meta.description || null, url: siteUrl() + c.path, image: meta.og_image || null, kind: c.section };
      }));
      const offers = await allOffers(lang);
      const results = [...pages, ...offers].map(x => ({ ...x, _s: score(x, terms) })).filter(x => x._s > 0)
        .sort((x, y) => y._s - x._s).slice(0, 10).map(({ _s, ...x }) => x);
      return { results, display_text: TXT[lang].results, presentation: present('card_list', lang, TXT[lang].results, results.map(x => card(x, lang, null, ctx && ctx.settings)), nextActions(lang, results.map(x => x.id).filter(Boolean)), null, ctx && ctx.settings) };
    } },
  { name: 'ask_and_recommend', title: 'اسأل مساعدك التقني', kind: 'read',
    description: 'The customer asks about a technical need; search NX sectors, offers, services and blog articles and return a recommendation with its sources. Use before starting a request when the customer is unsure what fits.',
    inputSchema: { type: 'object', properties: { lang: langProp, question: { type: 'string' } }, required: ['question'], additionalProperties: false },
    handler: async (a, ctx) => {
      const lang = langOf(a); const terms = termsOf(a.question);
      const [services, sectors, offers, articles] = await Promise.all([
        catalogItems('services', lang), catalogItems('sectors', lang), allOffers(lang), blogArticles(lang)]);
      const pool = [...offers.map(x => ({ ...x, source: 'offer' })), ...sectors.map(x => ({ ...x, source: 'sector' })),
        ...services.map(x => ({ ...x, source: 'service' })), ...articles.map(x => ({ ...x, source: 'article' }))];
      const seen = new Set();
      const ranked = pool.map(x => ({ ...x, _s: score(x, terms) })).filter(x => x._s > 0).sort((x, y) => y._s - x._s)
        .filter(x => !seen.has(x.url) && seen.add(x.url));
      const top = ranked.slice(0, 5).map(({ _s, ...x }) => x);
      const cfg = await withPopular(ctx); const reasonFor = (x) => { const hay = tokensOf(`${x.name || ''} ${x.summary || ''}`); const hit = terms.filter(t => hay.includes(t));
        return hit.length ? `${TXT[lang].why} ${hit.slice(0, 3).join('، ')}` : null; };
      return {
        recommendation: top.length
          ? (lang === 'en' ? 'Closest published NX matches for this need are below, with sources. Offer to start a request for the best fit.'
            : 'أقرب حلول NX المنشورة لاحتياجك بالأسفل مع مصادرها. اعرض عليه بدء طلب للأنسب.')
          : (lang === 'en' ? 'No published match. Offer a consultation request so NX studies the need.'
            : 'لا يوجد تطابق منشور مباشر. اعرض طلب استشارة لدراسة الاحتياج.'),
        sources: top,
        display_text: top.length ? TXT[lang].recommend : TXT[lang].noMatch,
        presentation: present('recommendation', lang, top.length ? TXT[lang].recommend : TXT[lang].noMatch,
          top.map(x => card(x, lang, reasonFor(x), cfg)), nextActions(lang, top.map(x => x.id).filter(Boolean)), null, ctx && ctx.settings),
      };
    } },
  { name: 'start_request', title: 'ابدأ طلب خدمة', kind: 'write',
    description: 'Start the smart request form: returns a session token and the adaptive questions (short first; budget and size optional). Ask one question at a time.',
    inputSchema: { type: 'object', properties: { lang: langProp, platform: { type: 'string', description: 'muse, chatgpt, claude or other' }, offer: { type: 'string', description: 'Chosen offer name or id, if any' } }, additionalProperties: false },
    handler: async (a, ctx) => { const lang = langOf(a); const r = await PR.startSession({ lang, platform: a.platform, offer: a.offer, ip: ctx && ctx.ip });
      return { ...r, display_text: lang === 'en' ? 'A few short questions, then a summary for your approval.' : 'أسئلة قصيرة، ثم ملخص لموافقتك قبل الإرسال.',
        presentation: present('request_form', lang, lang === 'en' ? 'Request a service' : 'اطلب خدمة', null,
          [act('ask', TXT[lang].ask, 'ask_and_recommend', { lang })]) }; } },
  { name: 'submit_request', title: 'أرسل الطلب', kind: 'write',
    description: 'Submit the request to NX after showing the customer a full summary and receiving explicit approval. Required answers: request_type, sector, need, name, contact (mobile or email). Budget and size are optional. Returns the request reference and a tracking token to give the customer.',
    inputSchema: { type: 'object', properties: {
      lang: langProp, session_token: { type: 'string' }, summary_shown: { type: 'boolean' }, consent_confirmed: { type: 'boolean' },
      platform: { type: 'string' },
      answers: { type: 'object', properties: {
        request_type: { type: 'string', enum: ['consultation', 'quote', 'service'] }, sector: { type: 'string' }, need: { type: 'string' },
        name: { type: 'string' }, contact: { type: 'string' }, company: { type: 'string' }, size: { type: 'string' },
        budget: { type: 'string' }, city: { type: 'string' }, start_time: { type: 'string' }, offer: { type: 'string' }, referral_code: { type: 'string' },
      } },
    }, required: ['session_token', 'answers', 'summary_shown', 'consent_confirmed'], additionalProperties: false },
    handler: async (a, ctx) => PR.submit({ session_token: a.session_token, answers: a.answers || {}, summary_shown: a.summary_shown,
      consent_confirmed: a.consent_confirmed, platform: a.platform, ip: ctx && ctx.ip, lang: langOf(a) }) },
  { name: 'track_request', title: 'تابع طلبك', kind: 'write',
    description: 'Track the customer own request by its reference (NX-R-XXXXXX) and tracking token. Returns status only, never internal notes.',
    inputSchema: { type: 'object', properties: { lang: langProp, ref: { type: 'string' }, tracking_token: { type: 'string' } },
      required: ['ref', 'tracking_token'], additionalProperties: false },
    handler: async (a) => PR.track({ ref: a.ref, tracking_token: a.tracking_token, lang: langOf(a) }) },
];

module.exports = { TOOLS, _blogArticles: blogArticles };
