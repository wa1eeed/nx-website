'use strict';
/* Programmatic checks every article and post passes before it can be approved or published (owner 6.74).
 * They hold for any client (Claude, ChatGPT, a person): what the instructions ask for in words, the
 * platform enforces here. Each check returns plain sentences the writer can act on. */
const MU = require('../../core/media-url');

const DASH = /[–—]/;
const xLen = (s) => { // X weighted length: links count 23, most scripts 1, CJK and emoji 2
  let n = 0; const t = String(s || '').replace(/https?:\/\/\S+/g, () => { n += 23; return ''; });
  for (const ch of t) { const o = ch.codePointAt(0); n += (o <= 0x10FF || (o >= 0x2000 && o <= 0x200D) || (o >= 0x2010 && o <= 0x201F) || (o >= 0x2032 && o <= 0x2037) || (o >= 0xFB50 && o <= 0xFEFF)) ? 1 : 2; }
  return n;
};
const TEXT_MAX = { instagram: 2200, tiktok: 2200, linkedin: 3000, facebook: 5000, threads: 500 };
const words = (body) => String(body).replace(/[#>*_`|-]/g, ' ').split(/\s+/).filter(Boolean).length;
const hasWord = (text, list) => (list || []).find(w => w && String(text).toLowerCase().includes(String(w).toLowerCase()));

/** One language version of an article, as the blog returns it (get_post). */
function article(p, lang, settings = {}) {
  const f = p.fields || {}; const body = String(p.body || ''); const L = lang === 'ar' ? 'Arabic' : 'English'; const out = [];
  const add = (ok, msg) => { if (!ok) out.push(`${L}: ${msg}`); };
  for (const k of ['title', 'description', 'summary', 'category']) add(f[k], `${k} is missing`);
  add(f.cover && f.coverAlt, 'the cover image or its alt text is missing');
  add((f.takeaways || []).length >= 3, 'add at least 3 takeaways');
  add((f.faq || []).length >= 3, 'add at least 3 FAQ items');
  const imgs = [...body.matchAll(/!\[([^\]]*)\]\([^)\s]+/g)];
  add(imgs.length >= 2, `needs 2 in-body visuals, has ${imgs.length}`);
  add(imgs.every(m => m[1].trim()), 'every image needs alt text');
  add(words(body) >= (settings.min_words || 700), `body has ${words(body)} words, the minimum is ${settings.min_words || 700}`);
  const links = [...body.matchAll(/\]\((https?:\/\/[^)\s]+|\/[^)\s]+)/g)].map(m => m[1]).filter(u => !u.startsWith(MU.publicUrl()));
  const internal = links.filter(u => u.startsWith('/') || /^https:\/\/(www\.)?nx\.sa\//.test(u));
  const min = settings.min_sources == null ? 2 : settings.min_sources;
  add(new Set(links.filter(u => !internal.includes(u))).size >= min, `needs at least ${min} linked sources`);
  add(internal.length >= 2, 'needs at least 2 internal nx.sa links');
  add(internal.every(u => !new RegExp(`^(https://(www\\.)?nx\\.sa)?/${lang === 'ar' ? 'en' : 'ar'}/`).test(u)), `internal links must stay in ${L}`);
  const all = [f.title, f.description, f.summary, ...(f.takeaways || []), ...(f.faq || []).flatMap(x => [x.q, x.a]), f.cta && Object.values(f.cta).join(' '), body].join('\n');
  add(!DASH.test(all), 'remove the em/en dashes');
  const w = hasWord(all, settings.forbidden_words); add(!w, `remove the forbidden text "${w}"`);
  return out;
}

// ---------------- media size, read from the file itself ----------------
function imageSize(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504E47) return { type: 'image', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length > 4 && b[0] === 0xFF && b[1] === 0xD8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xFF) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) return { type: 'image', width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
      if (m === 0xFF) { i++; continue; }
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}
// MP4: the track header (tkhd) ends with width and height as 16.16 fixed point; audio tracks have 0x0.
function videoSize(b) {
  if (b.length < 12 || b.toString('latin1', 4, 8) !== 'ftyp') return null;
  for (let i = b.indexOf('tkhd', 0, 'latin1'); i > 3; i = b.indexOf('tkhd', i + 4, 'latin1')) {
    const size = b.readUInt32BE(i - 4); const end = i - 4 + size;
    if (size < 84 || size > 200 || end > b.length) continue;
    const width = b.readUInt32BE(end - 8) >>> 16; const height = b.readUInt32BE(end - 4) >>> 16;
    if (width && height) return { type: 'video', width, height };
  }
  return { type: 'video', width: 0, height: 0 };
}
/** Only files on the NX media bucket: the Hub never opens an address a client made up. */
async function probe(url) {
  const u = MU.canonical(url); const testO = process.env.NODE_ENV === 'test' && process.env.CONTENT_TEST_ORIGIN;
  if (!u.startsWith(MU.publicUrl() + '/') || /[\s"'<>\\]|\.\.|@/.test(u)) throw new Error(`put the file on the NX media storage first (${MU.publicUrl()}): ${String(url).slice(0, 120)}`);
  const r = await fetch(testO ? `${testO}/media${new URL(u).pathname}` : u, { redirect: 'error', headers: { range: 'bytes=0-1048575' }, signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (!r || !r.ok) throw new Error(`the file cannot be opened: ${u}`);
  const parts = []; let n = 0;
  for await (const c of r.body) { parts.push(c); n += c.length; if (n >= 1048576) break; }
  const b = Buffer.concat(parts); const s = imageSize(b) || videoSize(b);
  if (!s) throw new Error(`only PNG, JPEG and MP4 are accepted: ${u}`);
  if (!s.width) throw new Error(`the video size cannot be read: export it with faststart (${u})`);
  return { url: u, ...s };
}

/** A social post after its media was probed. sizes: { instagram: { image, video } ... } as "WxH". */
function post(p, settings = {}) {
  const out = []; const ch = p.channel; const media = p.media || []; const thread = p.thread || [];
  const texts = thread.length ? thread.map(t => t.text) : [p.text];
  const add = (ok, msg) => { if (!ok) out.push(msg); };
  if (ch === 'twitter') texts.forEach((t, i) => add(xLen(t) <= 280, `${thread.length ? `tweet ${i + 1}` : 'text'} is ${xLen(t)} characters, the X limit is 280`));
  else add([...String(p.text || '')].length <= (TEXT_MAX[ch] || 2200), `text is longer than ${TEXT_MAX[ch] || 2200} characters`);
  add(texts.every(t => String(t || '').trim()), 'text is missing');
  add(!thread.length || ch === 'twitter', 'threads are for X only');
  const all = [...texts, ...media.map(m => m.alt)].join('\n');
  add(!DASH.test(all), 'remove the em/en dashes');
  const w = hasWord(all, settings.forbidden_words); add(!w, `remove the forbidden text "${w}"`);
  if (['instagram', 'tiktok'].includes(ch)) add(media.length > 0, `${ch} needs an image or a video`);
  const sizes = (settings.sizes || {})[ch] || {};
  const list = [...media, ...thread.flatMap(t => t.media || [])];
  for (const m of list) {
    const need = sizes[m.type]; const is = `${m.width}x${m.height}`;
    add(!need || is === need, `${ch} ${m.type} must be ${need}, this one is ${is}: ${m.url}`);
    add(m.type !== 'image' || m.alt, `add alt text for ${m.url}`);
  }
  const videos = media.filter(m => m.type === 'video').length;
  add(!videos || media.length === 1, 'use one video alone, or images only');
  add(media.length <= (ch === 'twitter' ? 4 : ch === 'instagram' ? 10 : 35), 'too many images');
  return out;
}

module.exports = { article, post, probe, xLen, imageSize, videoSize };
