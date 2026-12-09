// Article storage. Cloudflare R2 (private bucket R2_CONTENT_BUCKET) is the
// permanent home of every article; the local folder is a working copy that is
// restored from R2 on every start. So a redeploy or a new server never loses
// content, and nothing is stored in GitHub.
//
//   posts/<slug>/<lang>.md                       current version
//   history/<slug>/<lang>/<timestamp>.md         every previous version
//
// Without R2 credentials (local development) it works on the local folder only.
import fs from 'node:fs';
import path from 'node:path';
import { config, ready } from './config.js';
import { r2Put, r2Get, r2Delete, r2List } from './media.js';

const bucket = () => config.r2.contentBucket;
export const contentDir = () => config.contentDir;

export const status = { mode: 'local', restoredAt: null, restored: 0, error: null };

// All storage writes run one at a time.
let queue = Promise.resolve();
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

export function init() {
  return serial(async () => {
    fs.mkdirSync(path.join(contentDir(), 'posts'), { recursive: true });
    if (!ready().r2) {
      console.log(`[storage] R2 not configured: using local folder ${contentDir()} only`);
      return;
    }
    status.mode = 'r2';
    const objects = (await r2List(bucket(), 'posts/')).filter((o) => /^posts\/[a-z0-9-]+\/(ar|en)\.md$/.test(o.key));
    // Mirror R2 exactly: R2 is the source of truth.
    const tmp = `${contentDir()}.restore-${Date.now()}`;
    fs.mkdirSync(path.join(tmp, 'posts'), { recursive: true });
    for (const o of objects) {
      const buf = await r2Get(bucket(), o.key);
      if (!buf) continue;
      const file = path.join(tmp, o.key);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, buf);
    }
    fs.rmSync(path.join(contentDir(), 'posts'), { recursive: true, force: true });
    fs.renameSync(path.join(tmp, 'posts'), path.join(contentDir(), 'posts'));
    fs.rmSync(tmp, { recursive: true, force: true });
    Object.assign(status, { restoredAt: new Date().toISOString(), restored: objects.length, error: null });
    console.log(`[storage] restored ${objects.length} article file(s) from R2`);
  });
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

// Save one article to R2 (and keep the previous version in history/).
export function persist(slug, lang, text) {
  return serial(async () => {
    if (!ready().r2) return { stored: 'local' };
    const key = `posts/${slug}/${lang}.md`;
    const prev = await r2Get(bucket(), key);
    if (prev) await r2Put(bucket(), `history/${slug}/${lang}/${stamp()}.md`, prev, 'text/markdown; charset=utf-8');
    await r2Put(bucket(), key, Buffer.from(text, 'utf8'), 'text/markdown; charset=utf-8');
    return { stored: 'r2', key };
  });
}

// Remove an article from R2; its last version stays in history/.
export function remove(slug, lang) {
  return serial(async () => {
    if (!ready().r2) return { stored: 'local' };
    const key = `posts/${slug}/${lang}.md`;
    const prev = await r2Get(bucket(), key);
    if (prev) await r2Put(bucket(), `history/${slug}/${lang}/${stamp()}-deleted.md`, prev, 'text/markdown; charset=utf-8');
    await r2Delete(bucket(), key);
    return { stored: 'r2', deleted: key };
  });
}

export async function history(slug, lang) {
  if (!ready().r2) return [];
  const items = await r2List(bucket(), `history/${slug}/${lang}/`);
  return items.map((o) => ({ version: o.key.split('/').pop().replace(/\.md$/, ''), savedAt: o.lastModified, bytes: o.bytes }))
    .sort((a, b) => b.version.localeCompare(a.version));
}

export async function readVersion(slug, lang, version) {
  if (!/^[0-9TZ-]+(-deleted)?$/.test(version)) throw new Error('Unknown version.');
  const buf = await r2Get(bucket(), `history/${slug}/${lang}/${version}.md`);
  if (!buf) throw new Error('Version not found.');
  return buf.toString('utf8');
}
