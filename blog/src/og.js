// Share image: a light 1200x630 JPEG made from the cover, used for og:image.
// WhatsApp, LinkedIn and others often skip a preview image above ~300 KB,
// and covers are usually larger PNGs. The JPEG is stored on R2 under a key
// derived from the cover URL, so a new cover gets a new share image.
import crypto from 'node:crypto';
import { renderToBuffer } from './render.js';
import { putObject } from './media.js';
import { config } from './config.js';

const LIMIT = 250 * 1024;

const keyFor = (cover) => `${config.r2.prefix ? `${config.r2.prefix}/` : ''}og/${crypto.createHash('sha1').update(String(cover)).digest('hex').slice(0, 16)}.jpg`;

// True when data.ogImage was made from the current cover.
export const ogCurrent = (data) => Boolean(data.cover && data.ogImage && String(data.ogImage).endsWith(keyFor(data.cover)));

export async function makeOgImage(cover) {
  const html = `<img src="${String(cover).replace(/"/g, '&quot;')}" style="display:block;width:1200px;height:630px;object-fit:cover" alt="">`;
  let out;
  for (const quality of [84, 74, 62, 50]) {
    out = await renderToBuffer({ html, width: 1200, height: 630, format: 'jpeg', quality });
    if (out.buf.length <= LIMIT) break;
  }
  const stored = await putObject(keyFor(cover), out.buf, 'image/jpeg');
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
