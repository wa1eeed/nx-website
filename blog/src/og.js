// Share image: a light 1200x630 JPEG made from the cover, used for og:image.
// WhatsApp, LinkedIn and others often skip a preview image above ~300 KB,
// and covers are usually larger PNGs. The JPEG is kept on R2 (permanent copy,
// key derived from the cover URL) and a local copy is published next to the
// article on nx.sa, so crawlers fetch it from the same domain as the page.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { renderToBuffer } from './render.js';
import { putObject, r2Get } from './media.js';
import { config, ready } from './config.js';

const LIMIT = 250 * 1024;

const hashOf = (cover) => crypto.createHash('sha1').update(String(cover)).digest('hex').slice(0, 16);
const keyFor = (cover) => `${config.r2.prefix ? `${config.r2.prefix}/` : ''}og/${hashOf(cover)}.jpg`;
const keyOf = (ogUrl) => `${config.r2.prefix ? `${config.r2.prefix}/` : ''}og/${path.basename(String(ogUrl))}`;

// Local copy of a share image (null if missing).
export function localOg(ogUrl) {
  if (!ogUrl) return null;
  const file = path.join(config.cacheDir, 'og', path.basename(String(ogUrl)));
  return fs.existsSync(file) ? file : null;
}
function saveLocal(name, buf) {
  const dir = path.join(config.cacheDir, 'og');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), buf);
}

// True when data.ogImage was made from the current cover.
export const ogCurrent = (data) => Boolean(data.cover && data.ogImage && String(data.ogImage).endsWith(keyFor(data.cover)));

export async function makeOgImage(cover) {
  const html = `<img src="${String(cover).replace(/"/g, '&quot;')}" style="display:block;width:1200px;height:630px;object-fit:cover" alt="">`;
  let out;
  for (const quality of [84, 74, 62, 50]) {
    out = await renderToBuffer({ html, width: 1200, height: 630, format: 'jpeg', quality });
    if (out.buf.length <= LIMIT) break;
  }
  const key = keyFor(cover);
  const stored = await putObject(key, out.buf, 'image/jpeg');
  saveLocal(path.basename(key), out.buf);
  return stored.url;
}

// Sets data.ogImage for the current cover. Never throws: the cover is the fallback.
export async function ensureOg(data) {
  if (!data.cover) { delete data.ogImage; return data; }
  if (ogCurrent(data)) return data;
  try {
    data.ogImage = await makeOgImage(data.cover);
  } catch (e) {
    console.error('[og] share image failed:', e.message);
    delete data.ogImage;
  }
  return data;
}

// After a restart the cache is empty: fetch local copies from R2.
export async function syncOgCache(posts) {
  if (!ready().r2) return 0;
  let n = 0;
  for (const p of posts) {
    const og = p.data.ogImage;
    if (!og || localOg(og)) continue;
    try {
      const buf = await r2Get(config.r2.bucket, keyOf(og));
      if (buf) { saveLocal(path.basename(String(og)), buf); n++; }
    } catch (e) {
      console.error('[og] fetch failed:', p.slug, e.message);
    }
  }
  return n;
}
