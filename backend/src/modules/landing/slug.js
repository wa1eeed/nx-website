'use strict';
/* Campaign URL rules (owner instruction 6.22).
 *
 * Every campaign has one campaign key: 2 to 5 English keywords taken from the
 * campaign's title or primary keyword (e.g. "zatca-fatoora-integration").
 *   - Arabic page:  /landing/<key>/
 *   - English page: /landing/<key>-en/
 * The key, not the page slug, is the campaign name in tracking: affiliate links and
 * the tracking-link builder use utm_campaign=<key>, so both languages of a campaign
 * roll up into one campaign in analytics, commissions and reports. */

const STOP = new Set(['a', 'an', 'the', 'and', 'or', 'for', 'of', 'to', 'in', 'on', 'with', 'by', 'from', 'your', 'our', 'you', 'we',
  'is', 'are', 'it', 'this', 'that', 'page', 'landing', 'lp', 'campaign', 'new', 'best', 'now', 'today']);
const MAX_WORDS = 5;
const MAX_LEN = 60;

// Latin text to a slug of up to five meaningful words. Arabic-only text gives '' (the author must write the key).
function slugify(text) {
  const words = String(text || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(w => w && !STOP.has(w));
  const out = [];
  for (const w of words) {
    if (out.length >= MAX_WORDS) break;
    if (out.includes(w)) continue;
    if ([...out, w].join('-').length > MAX_LEN - 3) break;
    out.push(w);
  }
  return out.join('-');
}

// The campaign key of a page: its slug without the English suffix.
const campaignKey = (page) => (page && page.lang === 'en' && /-en$/.test(page.slug) ? page.slug.slice(0, -3) : page ? page.slug : null);
// The slug a translation should have, given the other language's page.
const pairSlug = (source, lang) => (lang === 'en' ? `${campaignKey(source)}-en` : campaignKey(source));

// Quality warnings for a slug (the hard format rule lives in service.checkSlug).
function slugWarnings(page, translations = []) {
  const out = [];
  const key = campaignKey(page);
  const words = key.split('-');
  if (words.length < 2 || words.length > MAX_WORDS) out.push(`URL key "${key}" has ${words.length} words; use 2 to ${MAX_WORDS} keywords from the campaign title.`);
  if (page.slug.length > MAX_LEN) out.push(`URL is ${page.slug.length} characters; keep it under ${MAX_LEN}.`);
  if (words.some(w => STOP.has(w))) out.push(`URL key "${key}" contains filler words (${words.filter(w => STOP.has(w)).join(', ')}).`);
  if (/(^|-)(19|20)\d\d($|-)/.test(key)) out.push('Avoid years in the URL key: the campaign link should outlive the year.');
  for (const t of translations) {
    const want = pairSlug(t, page.lang);
    if (t.lang !== page.lang && want && page.slug !== want) out.push(`Translation pair: this ${page.lang} page should use /landing/${want}/ to match /landing/${t.slug}/.`);
  }
  return out;
}

module.exports = { slugify, campaignKey, pairSlug, slugWarnings, STOP, MAX_WORDS, MAX_LEN };
