// MCP tools: everything Claude or ChatGPT can do with the blog.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, CATEGORIES, ready } from './config.js';
import {
  readPost, writePost, deletePost, listPosts, isLive, checkSlug, checkLang, checkCategory,
} from './content.js';
import * as storage from './storage.js';
import { serialize, parse } from './content.js';
import { build, lastBuild, previewPath, previewUnsaved } from './build.js';
import { postUrl } from './templates.js';
import { ensureOg } from './og.js';
import { queueAudio, status as ttsStatus } from './tts.js';
import { presignUpload, importFromUrl, uploadBase64, listMedia, MAX_BASE64, MAX_AUDIO_BASE64 } from './media.js';
import { renderImage, BRAND } from './render.js';
import { submit as indexNow } from './indexnow.js';

const GUIDE = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'guide.md'), 'utf8');

// The writing guide is edited in nx.sa/admin (المدونة → التعليمات). This app reads the live version with
// its own MCP key and keeps it for five minutes; the bundled guide.md is used when the Hub has none or
// cannot be reached, so the blog never depends on it.
let live = { at: 0, guide: null, version: null };
async function currentGuide() {
  if (Date.now() - live.at < 5 * 60_000) return live;
  let next = { at: Date.now(), guide: live.guide, version: live.version };
  try {
    const r = await fetch(`${config.siteUrl}/api/hub/content/blog-guide`, { redirect: 'error', headers: { authorization: `Bearer ${config.mcpToken}` }, signal: AbortSignal.timeout(6000) });
    if (r.ok) { const b = await r.json(); if (b && typeof b.guide === 'string' && b.guide.trim()) next = { at: Date.now(), guide: b.guide, version: b.version }; } else if (r.status === 404) next = { at: Date.now(), guide: null, version: null };
  } catch { /* keep the last known guide */ }
  live = next;
  return live;
}


// Page redirects (owner 6.155): deleting/unpublishing an article records its
// fate in the Hub registry — 301 to the owner's chosen internal alternative,
// else 410 — so search value is kept or the URL leaves the index cleanly.
// Registration happens first and failure aborts the delete: never silently
// lose the redirect. Publishing again clears the entry (best effort).
async function registerRedirect(lang, slug, toPath, { clear = false } = {}) {
  const r = await fetch(`${config.siteUrl}/api/hub/redirects/register`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: { authorization: `Bearer ${config.mcpToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from_path: postUrl(lang, slug), to_path: toPath || null, clear }),
  });
  const b = await r.json().catch(() => null);
  if (!r.ok || !b || b.ok !== true) throw new Error(`Could not register the redirect in the Hub (HTTP ${r.status}${b && b.error ? ': ' + b.error : ''}). Nothing was deleted.`);
  return b;
}
const REDIRECT_TO = { type: 'string', description: 'Optional internal alternative URL chosen by the owner, e.g. "/ar/blog/" or "/ar/solutions/commerce/". The old article URL then answers 301 to it, keeping its search value. Leave out for 410 (gone for good).' };

const CAT_KEYS = Object.keys(CATEGORIES);
const LANG = { type: 'string', enum: ['ar', 'en'], description: 'Article language: "ar" (Arabic) or "en" (English).' };
const SLUG = { type: 'string', description: 'URL slug in English: lowercase words joined by hyphens, e.g. "saudi-open-banking-guide". The Arabic and English versions of one article share the same slug.' };
const FAQ = {
  type: 'array', description: '3 to 5 questions readers search for, shown at the end of the article and as FAQ rich results.',
  items: { type: 'object', properties: { q: { type: 'string' }, a: { type: 'string' } }, required: ['q', 'a'] },
};
const CTA = {
  type: 'object', description: 'Optional call to action at the end. Defaults to "Start your project". Point it to the NX page that fits the article best.',
  properties: { title: { type: 'string' }, text: { type: 'string' }, label: { type: 'string' }, href: { type: 'string', description: 'Site path, e.g. /ar/solutions/commerce/marketplace/' } },
};
const POST_FIELDS = {
  title: { type: 'string', description: 'Article title (about 60 characters max), contains the main keyword.' },
  description: { type: 'string', description: 'Meta description and lede, 140 to 160 characters.' },
  summary: { type: 'string', description: 'Answer-first summary: 2 or 3 sentences (40 to 60 words) that directly answer the article\'s main question. Shown at the top as "In short" and used by search and AI answer engines.' },
  takeaways: { type: 'array', items: { type: 'string' }, description: '3 to 5 short, factual key takeaways, shown under the summary.' },
  category: { type: 'string', enum: CAT_KEYS, description: 'One fixed category key.' },
  tags: { type: 'array', items: { type: 'string' }, description: '3 to 6 short tags.' },
  cover: { type: 'string', description: 'Cover image URL (1200x630) on media.nx.sa, usually from render_image.' },
  coverAlt: { type: 'string', description: 'Alt text for the cover, in the article language.' },
  body: { type: 'string', description: 'Article body in Markdown, starting with the lead paragraph. Use ## and ### headings, never #.' },
  faq: FAQ,
  cta: CTA,
  author: { type: 'string', description: 'Optional byline. Defaults to the NX Solutions team.' },
  podcastUrl: { type: 'string', description: 'Optional manually uploaded podcast episode (MP3 URL, usually from upload_media_base64). Shown in a prominent player at the top of the article, before the body.' },
  podcastTitle: { type: 'string', description: 'Optional podcast episode title shown in the top player. Defaults to the article title.' },
  podcastSeconds: { type: 'number', description: 'Optional podcast duration in seconds, shown in the top player before playback.' },
};

const urls = (slug, lang, data) => ({
  url: `${config.siteUrl}${postUrl(lang, slug)}`,
  previewUrl: `${config.siteUrl}${previewPath(lang, slug)}`,
});

function warnings(data) {
  const w = [];
  const tl = [...String(data.title || '')].length;
  const dl = [...String(data.description || '')].length;
  if (tl > 70) w.push(`title is ${tl} characters; aim for about 60.`);
  if (dl && (dl < 110 || dl > 170)) w.push(`description is ${dl} characters; aim for 140 to 160.`);
  if (!data.cover) w.push('no cover image yet; make one with render_image (1200x630).');
  if (data.cover && !data.coverAlt) w.push('cover has no coverAlt text.');
  if (/[—–]/.test(`${data.title} ${data.description}`)) w.push('title/description contain a dash (— or –); NX style avoids them.');
  if (!data.summary) w.push('no summary yet: add a 2 to 3 sentence answer-first summary (AEO).');
  if (!Array.isArray(data.takeaways) || data.takeaways.length < 3) w.push('add 3 to 5 takeaways.');
  if (!Array.isArray(data.faq) || data.faq.length < 3) w.push('add 3 to 5 FAQ items.');
  return w;
}

function bodyWarnings(body) {
  const w = [];
  const images = (String(body).match(/!\[[^\]]*\]\([^)]+\)/g) || []).length;
  if (images < 1) w.push('no in-body image yet: add at least one visual (diagram, comparison, infographic) made with render_image.');
  if (/[—–]/.test(body)) w.push('the body contains em/en dashes; NX style avoids them.');
  const words = String(body).replace(/[#>*_`|-]/g, ' ').split(/\s+/).filter(Boolean).length;
  if (words < 700) w.push(`body is about ${words} words; guides should be 1,200 to 2,000.`);
  return w;
}

// Save to R2 first (the permanent copy), then the working copy, then rebuild.
async function save(slug, lang, data, body) {
  await ensureOg(data);
  const saved = await storage.persist(slug, lang, serialize(data, body));
  writePost(slug, lang, data, body);
  const b = build();
  // Natural-voice audio is made in the background for published articles.
  const audio = data.status === 'published' ? (queueAudio(slug, lang) ? 'audio is being generated in the background' : 'audio not configured (AZURE_SPEECH_KEY, AZURE_SPEECH_REGION)') : undefined;
  return { saved: saved.stored, build: { at: b.at }, audio };
}

function summary(p) {
  return {
    slug: p.slug, lang: p.lang, title: p.data.title, status: p.data.status,
    live: isLive(p), date: p.data.date || null, updated: p.data.updated || null,
    category: p.data.category, ...urls(p.slug, p.lang, p.data),
  };
}

function need(post, slug, lang) {
  if (!post) throw new Error(`No ${lang} article with slug "${slug}". Use list_posts to see existing articles.`);
  return post;
}

function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export const tools = [
  {
    name: 'get_blog_guide',
    description: 'Read this first. Returns the NX blog editorial guide (voice, structure, SEO, accuracy, workflow), the category keys, the brand tokens for cover designs, and setup status.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => { const g = config.dev ? live : await currentGuide(); return {
      guide: g.guide || GUIDE, guideVersion: g.guide ? `nx.sa/admin version ${g.version}` : 'bundled with the blog',
      categories: Object.fromEntries(CAT_KEYS.map((k) => [k, CATEGORIES[k]])),
      brand: BRAND,
      blogUrls: { ar: `${config.siteUrl}/ar/blog/`, en: `${config.siteUrl}/en/blog/` },
      setup: ready(),
    }; },
  },
  {
    name: 'list_site_pages',
    description: 'Lists the nx.sa website pages (from its sitemap) so articles can link to the right service, sector and solution pages.',
    inputSchema: { type: 'object', properties: { lang: LANG } },
    run: async ({ lang }) => {
      let xml = '';
      if (config.dev) {
        const file = path.join(config.localRepoRoot, 'sitemap.xml');
        if (fs.existsSync(file)) xml = fs.readFileSync(file, 'utf8');
      } else {
        const res = await fetch(`${config.siteUrl}/sitemap.xml`, { signal: AbortSignal.timeout(15_000) });
        if (res.ok) xml = await res.text();
      }
      const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      return { pages: locs.filter((u) => !lang || u.includes(`/${lang}/`)).filter((u) => !u.includes('/legal/')) };
    },
  },
  {
    name: 'list_posts',
    description: 'Lists blog articles with their status (draft or published), dates and links.',
    inputSchema: {
      type: 'object',
      properties: { lang: LANG, status: { type: 'string', enum: ['draft', 'published'] } },
    },
    run: async ({ lang, status }) => {
      const posts = listPosts()
        .filter((p) => !lang || p.lang === lang)
        .filter((p) => !status || (p.data.status || 'draft') === status)
        .sort((a, b) => String(b.data.date || '9').localeCompare(String(a.data.date || '9')));
      return { count: posts.length, posts: posts.map(summary) };
    },
  },
  {
    name: 'get_post',
    description: 'Returns one article: all its fields and the full Markdown body, ready to edit.',
    inputSchema: { type: 'object', properties: { slug: SLUG, lang: LANG }, required: ['slug', 'lang'] },
    run: async ({ slug, lang }) => {
      checkSlug(slug); checkLang(lang);
      const p = need(readPost(slug, lang), slug, lang);
      return { ...summary(p), fields: p.data, body: p.body };
    },
  },
  {
    name: 'create_post',
    description: 'Creates a new article as a DRAFT (not visible to visitors) and returns a private preview link. Publish it later with publish_post, only after the user approves.',
    inputSchema: {
      type: 'object',
      properties: { slug: SLUG, lang: LANG, ...POST_FIELDS },
      required: ['slug', 'lang', 'title', 'description', 'summary', 'category', 'body'],
    },
    run: async (a) => {
      checkSlug(a.slug); checkLang(a.lang); checkCategory(a.category);
      if (readPost(a.slug, a.lang)) throw new Error(`An ${a.lang} article with slug "${a.slug}" already exists. Use update_post to change it.`);
      const data = {
        title: a.title, description: a.description, summary: a.summary, takeaways: a.takeaways, category: a.category, tags: a.tags, cover: a.cover,
        coverAlt: a.coverAlt, status: 'draft', author: a.author, podcastUrl: a.podcastUrl, podcastTitle: a.podcastTitle, podcastSeconds: a.podcastSeconds, faq: a.faq, cta: a.cta,
      };
      const res = await save(a.slug, a.lang, data, a.body);
      return { ok: true, ...summary(readPost(a.slug, a.lang)), warnings: [...warnings(data), ...bodyWarnings(a.body)], ...res };
    },
  },
  {
    name: 'update_post',
    description: 'Edits an article. Send only what changes: any field, a full new body, or small text edits (find/replace) without resending the whole article. A published article stays published and gets an "updated" date.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: SLUG, lang: LANG, ...POST_FIELDS,
        body: { type: 'string', description: 'Full replacement body in Markdown. Leave out to keep the current body.' },
        edits: {
          type: 'array', description: 'Small text edits applied to the body in order. Each "find" must appear exactly once.',
          items: { type: 'object', properties: { find: { type: 'string' }, replace: { type: 'string' } }, required: ['find', 'replace'] },
        },
        newSlug: { type: 'string', description: 'Rename the slug (changes the URL). Avoid after publishing.' },
      },
      required: ['slug', 'lang'],
    },
    run: async (a) => {
      checkSlug(a.slug); checkLang(a.lang);
      const p = need(readPost(a.slug, a.lang), a.slug, a.lang);
      const data = { ...p.data };
      for (const k of Object.keys(POST_FIELDS)) {
        if (k !== 'body' && a[k] !== undefined) data[k] = a[k];
      }
      if (a.category !== undefined) checkCategory(a.category);
      let body = a.body !== undefined ? a.body : p.body;
      for (const e of a.edits || []) {
        const count = body.split(e.find).length - 1;
        if (count !== 1) throw new Error(`Edit not applied: "${e.find.slice(0, 60)}" was found ${count} times (must be exactly once). Nothing was saved.`);
        body = body.replace(e.find, () => e.replace);
      }
      if (data.status === 'published') data.updated = nowIso();
      let slug = a.slug;
      if (a.newSlug && a.newSlug !== a.slug) {
        checkSlug(a.newSlug);
        if (readPost(a.newSlug, a.lang)) throw new Error(`Slug "${a.newSlug}" is already used.`);
        await storage.remove(a.slug, a.lang);
        deletePost(a.slug, a.lang);
        slug = a.newSlug;
      }
      const res = await save(slug, a.lang, data, body);
      const post = readPost(slug, a.lang);
      const pinged = isLive(post) ? await indexNow([`${config.siteUrl}${postUrl(a.lang, slug)}`]).catch(() => null) : null;
      return { ok: true, ...summary(post), warnings: [...warnings(data), ...bodyWarnings(body)], indexNow: pinged, ...res };
    },
  },
  {
    name: 'publish_post',
    description: 'Publishes an article so visitors can see it, now or at a scheduled time. Only call this after the user explicitly approves publishing.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: SLUG, lang: LANG,
        publishAt: { type: 'string', description: 'Optional future date-time with timezone, e.g. 2026-12-14T09:00:00+03:00. Leave out to publish now.' },
      },
      required: ['slug', 'lang'],
    },
    run: async ({ slug, lang, publishAt }) => {
      checkSlug(slug); checkLang(lang);
      const p = need(readPost(slug, lang), slug, lang);
      const data = { ...p.data };
      if (!data.cover) throw new Error('Add a cover image first (render_image, then update_post with cover and coverAlt).');
      if (publishAt) {
        const d = new Date(publishAt);
        if (isNaN(d)) throw new Error('publishAt is not a valid date-time.');
        data.date = d.toISOString().replace(/\.\d{3}Z$/, 'Z');
      } else if (data.status !== 'published' || !data.date) {
        data.date = nowIso();
      }
      data.status = 'published';
      await registerRedirect(lang, slug, null, { clear: true }).catch(() => {}); // live again: no 301/410 (6.155)
      const res = await save(slug, lang, data, p.body);
      const post = readPost(slug, lang);
      const pinged = isLive(post)
        ? await indexNow([`${config.siteUrl}${postUrl(lang, slug)}`, `${config.siteUrl}/${lang}/blog/`]).catch(() => null)
        : null;
      return {
        ok: true, ...summary(post), indexNow: pinged,
        scheduled: !isLive(post) ? `Goes live automatically at ${data.date} (checked every ${config.syncMinutes} minutes).` : null,
        ...res,
      };
    },
  },
  {
    name: 'unpublish_post',
    description: 'Takes a published article offline (back to draft). It stays saved and can be published again. Ask the owner for an alternative URL (redirect_to) or it answers 410.',
    inputSchema: { type: 'object', properties: { slug: SLUG, lang: LANG, redirect_to: REDIRECT_TO }, required: ['slug', 'lang'] },
    run: async ({ slug, lang, redirect_to }) => {
      checkSlug(slug); checkLang(lang);
      const p = need(readPost(slug, lang), slug, lang);
      const redirect = await registerRedirect(lang, slug, redirect_to);
      const data = { ...p.data, status: 'draft' };
      const res = await save(slug, lang, data, p.body);
      return { ok: true, ...summary(readPost(slug, lang)), redirect, ...res };
    },
  },
  {
    name: 'delete_post',
    description: 'Deletes an article in one language. Confirm with the user first, and ask for an alternative URL (redirect_to) or the old URL answers 410. Its last version stays in history and can be brought back with restore_version.',
    inputSchema: {
      type: 'object',
      properties: { slug: SLUG, lang: LANG, confirm: { type: 'boolean', description: 'Must be true: the user confirmed the deletion.' }, redirect_to: REDIRECT_TO },
      required: ['slug', 'lang', 'confirm'],
    },
    run: async ({ slug, lang, confirm }) => {
      checkSlug(slug); checkLang(lang);
      if (confirm !== true) throw new Error('Set confirm: true after the user confirms the deletion.');
      need(readPost(slug, lang), slug, lang);
      await storage.remove(slug, lang);
      deletePost(slug, lang);
      build();
      return { ok: true, deleted: { slug, lang }, note: 'The last version is kept in history and can be restored with restore_version.' };
    },
  },
  {
    name: 'render_image',
    description: 'Designs an image from HTML/CSS and stores it on R2 (media.nx.sa). Use it for covers (1200x630) and in-body visuals. The NX fonts (Tajawal, Plus Jakarta Sans, JetBrains Mono) and brand CSS variables (--brand, --hi, --grad, --ink...) are preloaded; send a fragment for <body> or a full HTML document. Returns the public URL.',
    inputSchema: {
      type: 'object',
      properties: {
        html: { type: 'string', description: 'HTML (with inline <style>) sized exactly to width x height. Use dir="rtl" for Arabic.' },
        width: { type: 'number', description: 'Default 1200.' },
        height: { type: 'number', description: 'Default 630.' },
        format: { type: 'string', enum: ['png', 'jpeg'], description: 'png (default, sharp text) or jpeg (smaller, for photo-like designs).' },
        scale: { type: 'number', enum: [1, 2], description: '2 renders at double resolution. Default 1.' },
        filename: { type: 'string', description: 'Short English name, e.g. "open-banking-cover".' },
      },
      required: ['html'],
    },
    run: async (a) => ({ ok: true, ...(await renderImage(a)) }),
  },
  {
    name: 'get_media_upload_url',
    description: 'For a file you already have in your own workspace (image, MP4 video, PDF, MP3 podcast): returns a one-time upload link to R2, valid 15 minutes, plus the ready curl command and the final public URL. Any size up to 5 GB.',
    inputSchema: {
      type: 'object',
      properties: {
        filename: { type: 'string', description: 'File name with extension, e.g. "demo.mp4".' },
        contentType: { type: 'string', description: 'Optional MIME type, e.g. video/mp4.' },
      },
      required: ['filename'],
    },
    run: async (a) => presignUpload(a),
  },
  {
    name: 'import_media_from_url',
    description: 'Copies a public image, video, PDF or MP3 podcast from a URL into R2 and returns its media.nx.sa URL (up to 100 MB).',
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string' }, filename: { type: 'string', description: 'Optional name with extension.' } },
      required: ['url'],
    },
    run: async (a) => ({ ok: true, ...(await importFromUrl(a)) }),
  },
  {
    name: 'upload_media_base64',
    description: `Uploads a small file sent as base64 (max ${MAX_BASE64 / 1024 / 1024} MB, or ${MAX_AUDIO_BASE64 / 1024 / 1024} MB for MP3 podcast audio with contentType audio/mpeg). Prefer render_image or get_media_upload_url for other large files.`,
    inputSchema: {
      type: 'object',
      properties: { data: { type: 'string' }, filename: { type: 'string' }, contentType: { type: 'string' } },
      required: ['data', 'filename'],
    },
    run: async (a) => ({ ok: true, ...(await uploadBase64(a)) }),
  },
  {
    name: 'list_media',
    description: 'Lists recent files stored for the blog on R2, newest first.',
    inputSchema: {
      type: 'object',
      properties: { prefix: { type: 'string', description: 'Optional folder, e.g. "2026/12".' }, limit: { type: 'number' } },
    },
    run: async (a) => ({ files: await listMedia(a) }),
  },
  {
    name: 'blog_status',
    description: 'Shows setup status, storage, the last build and counts of live, draft and scheduled articles. refresh: true reloads all articles from storage and rebuilds.',
    inputSchema: { type: 'object', properties: { refresh: { type: 'boolean' } } },
    run: async ({ refresh }) => {
      if (refresh) { await storage.init(); build(); }
      return { setup: ready(), storage: storage.status, lastBuild, audio: ttsStatus };
    },
  },
  {
    name: 'preview_post',
    description: 'Shows how an article would look with the given text WITHOUT saving anything: returns a private link that works until the next change on the blog. Fields left out come from the saved article.',
    inputSchema: { type: 'object', properties: { slug: SLUG, lang: LANG, ...POST_FIELDS }, required: ['slug', 'lang'] },
    run: async (a) => {
      checkSlug(a.slug); checkLang(a.lang); if (a.category) checkCategory(a.category);
      const p = readPost(a.slug, a.lang); const data = { category: CAT_KEYS[0], ...(p ? p.data : {}) };
      for (const k of Object.keys(POST_FIELDS)) if (k !== 'body' && a[k] !== undefined) data[k] = a[k];
      return { ok: true, previewUrl: `${config.siteUrl}${previewUnsaved(a.slug, a.lang, data, a.body !== undefined ? a.body : (p ? p.body : ''))}` };
    },
  },
  {
    name: 'get_version',
    description: 'Returns the fields and text of one previous version from list_versions, without restoring it.',
    inputSchema: { type: 'object', properties: { slug: SLUG, lang: LANG, version: { type: 'string', description: 'Version id from list_versions.' } }, required: ['slug', 'lang', 'version'] },
    run: async ({ slug, lang, version }) => {
      checkSlug(slug); checkLang(lang);
      const { data, body } = parse(await storage.readVersion(slug, lang, version));
      return { slug, lang, version, fields: data, body };
    },
  },
  {
    name: 'list_versions',
    description: 'Lists the saved previous versions of an article (every save keeps the version before it), newest first.',
    inputSchema: { type: 'object', properties: { slug: SLUG, lang: LANG }, required: ['slug', 'lang'] },
    run: async ({ slug, lang }) => {
      checkSlug(slug); checkLang(lang);
      return { versions: await storage.history(slug, lang) };
    },
  },
  {
    name: 'restore_version',
    description: 'Restores an article to a previous version from list_versions (also brings back a deleted article). The current version is kept in history. Confirm with the user first.',
    inputSchema: {
      type: 'object',
      properties: { slug: SLUG, lang: LANG, version: { type: 'string', description: 'Version id from list_versions.' } },
      required: ['slug', 'lang', 'version'],
    },
    run: async ({ slug, lang, version }) => {
      checkSlug(slug); checkLang(lang);
      const { data, body } = parse(await storage.readVersion(slug, lang, version));
      const res = await save(slug, lang, data, body);
      return { ok: true, restored: version, ...summary(readPost(slug, lang)), ...res };
    },
  },
];

export async function runTool(name, args) {
  const tool = tools.find((t) => t.name === name);
  if (!tool) throw new Error(`Unknown tool: ${name}`);
  return tool.run(args || {});
}
