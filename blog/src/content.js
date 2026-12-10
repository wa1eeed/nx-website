// Articles are Markdown files with a YAML header:
//   blog/content/posts/<slug>/ar.md
//   blog/content/posts/<slug>/en.md
// The Arabic and English versions of one article share the folder (and the
// slug), which is how the two languages are linked to each other.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { contentDir } from './storage.js';
import { LANGS, CATEGORIES } from './config.js';

const FIELD_ORDER = ['title', 'description', 'summary', 'takeaways', 'category', 'tags', 'cover', 'coverAlt',
  'status', 'date', 'updated', 'author', 'faq', 'cta'];

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function postsDir() {
  return path.join(contentDir(), 'posts');
}

export function checkSlug(slug) {
  if (!slug || !SLUG_RE.test(slug) || slug.length > 80) {
    throw new Error('slug must be lowercase English words joined by hyphens, e.g. "open-banking-saudi-guide" (max 80 chars)');
  }
}

export function checkLang(lang) {
  if (!LANGS.includes(lang)) throw new Error('lang must be "ar" or "en"');
}

export function checkCategory(category) {
  if (!CATEGORIES[category]) {
    throw new Error(`category must be one of: ${Object.keys(CATEGORIES).join(', ')}`);
  }
}

function filePath(slug, lang) {
  return path.join(postsDir(), slug, `${lang}.md`);
}

export function parse(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return { data: {}, body: text };
  return { data: YAML.parse(m[1]) || {}, body: m[2].replace(/^\s+/, '') };
}

export function serialize(data, body) {
  const ordered = {};
  for (const k of FIELD_ORDER) if (data[k] !== undefined && data[k] !== null && data[k] !== '') ordered[k] = data[k];
  for (const k of Object.keys(data)) if (!(k in ordered) && data[k] !== undefined && data[k] !== null) ordered[k] = data[k];
  const yaml = YAML.stringify(ordered, { lineWidth: 0 }).trimEnd();
  return `---\n${yaml}\n---\n\n${String(body || '').trim()}\n`;
}

export function readPost(slug, lang) {
  const p = filePath(slug, lang);
  if (!fs.existsSync(p)) return null;
  const { data, body } = parse(fs.readFileSync(p, 'utf8'));
  return { slug, lang, data, body, path: p };
}

export function listPosts() {
  const dir = postsDir();
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const slug of fs.readdirSync(dir).sort()) {
    if (!SLUG_RE.test(slug)) continue;
    for (const lang of LANGS) {
      const post = readPost(slug, lang);
      if (post) out.push(post);
    }
  }
  return out;
}

export function writePost(slug, lang, data, body) {
  const p = filePath(slug, lang);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, serialize(data, body));
  return p;
}

export function deletePost(slug, lang) {
  const p = filePath(slug, lang);
  if (!fs.existsSync(p)) return false;
  fs.unlinkSync(p);
  const dir = path.dirname(p);
  if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
  return true;
}

// A post is live when it is published and its date has arrived.
export function isLive(post, now = new Date()) {
  if (post.data.status !== 'published') return false;
  const d = post.data.date ? new Date(post.data.date) : null;
  return !d || isNaN(d) || d <= now;
}
