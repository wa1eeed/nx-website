// Article audio: a natural-voice MP3 made on the server with Azure AI Speech
// when an article is published or its text changes, stored on R2 and played
// with a normal audio player. Runs in the background so publishing stays fast.
import crypto from 'node:crypto';
import { config, ready } from './config.js';
import { putObject } from './media.js';
import { readPost, writePost, serialize, listPosts } from './content.js';
import * as storage from './storage.js';

const BITRATE = 48000; // audio-24khz-48kbitrate-mono-mp3
const CHUNK = 2400; // characters of text per request (well under the 10 minute limit)

const LBL = {
  ar: { sum: 'باختصار.', faq: 'الأسئلة الشائعة.' },
  en: { sum: 'In short.', faq: 'Frequently asked questions.' },
};

const end = (x) => (/[.!?؟:؛…]$/.test(x) ? x : `${x}.`);

function clean(line) {
  return String(line)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/(\*\*|__|\*|~~)/g, '')
    .replace(/\[\^?\d+\]/g, '')
    .replace(/\s*[—–]\s*/g, '، ')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/الـ(?=\d)/g, 'الـ ')
    .replace(/\s+/g, ' ')
    .trim();
}

// The words a listener hears: title, summary, the article, then the FAQ.
// Tables, code, images, embeds and links' addresses are skipped.
export function speechText(lang, data, body) {
  const t = LBL[lang] || LBL.en;
  const paras = [end(clean(data.title || ''))];
  if (data.summary) paras.push(`${t.sum} ${end(clean(data.summary))}`);
  let code = false;
  for (let line of String(body || '').split('\n')) {
    const raw = line.trim();
    if (/^(```|~~~)/.test(raw)) { code = !code; continue; }
    if (code || !raw) continue;
    if (/^\|/.test(raw) || /^!\[/.test(raw) || /^https?:\/\/\S+$/.test(raw) || /^([-*_]\s*){3,}$/.test(raw)) continue;
    if (/^<(?!b\b|strong\b|em\b|i\b|a\b)[a-z]/i.test(raw)) continue;
    line = raw.replace(/^#{1,6}\s+/, '').replace(/^>\s?/, '').replace(/^([-*+]|\d+[.)])\s+/, '');
    const c = clean(line);
    if (/^(مصادر|المصادر|المصدر|Sources?|References?)[^:]{0,25}:/i.test(c)) continue;
    if (c.length > 1) paras.push(end(c));
  }
  const faq = Array.isArray(data.faq) ? data.faq.filter((f) => f && f.q && f.a) : [];
  if (faq.length) {
    paras.push(t.faq);
    for (const f of faq) paras.push(end(clean(f.q)), end(clean(f.a)));
  }
  return paras.filter(Boolean);
}

const voiceFor = (lang) => (lang === 'ar' ? config.tts.voiceAr : config.tts.voiceEn);
const hashOf = (lang, paras) => crypto.createHash('sha1').update(`${voiceFor(lang)}\n${paras.join('\n')}`).digest('hex').slice(0, 12);
const keyFor = (slug, lang, paras) => `${config.r2.prefix ? `${config.r2.prefix}/` : ''}audio/${slug}-${lang}-${hashOf(lang, paras)}.mp3`;

export const audioCurrent = (p) => Boolean(p.data.audio && String(p.data.audio).endsWith(keyFor(p.slug, p.lang, speechText(p.lang, p.data, p.body))));
const wanted = (p) => p.data.status === 'published';

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

async function synthChunk(lang, paras) {
  const voice = voiceFor(lang);
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${voice.slice(0, 5)}"><voice name="${voice}">${paras.map(xml).join('<break time="650ms"/>')}</voice></speak>`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://${config.tts.region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': config.tts.key,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'nx-blog',
      },
      body: ssml,
    });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    const retry = res.status === 429 || res.status >= 500;
    if (!retry || attempt >= 3) throw new Error(`Speech service error ${res.status}: ${(await res.text()).slice(0, 200)}`);
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
}

export async function synthesize(lang, paras) {
  const groups = [];
  let cur = [];
  let len = 0;
  for (const p of paras) {
    if (len + p.length > CHUNK && cur.length) { groups.push(cur); cur = []; len = 0; }
    cur.push(p); len += p.length;
  }
  if (cur.length) groups.push(cur);
  const bufs = [];
  for (const g of groups) bufs.push(await synthChunk(lang, g));
  return Buffer.concat(bufs);
}

// ---- background queue ----
const queue = new Set();
let running = false;
let onChange = () => {};
export const status = { last: null, error: null, pending: 0 };

export function setOnChange(fn) { onChange = fn; }

export function queueAudio(slug, lang) {
  if (!ready().tts) return false;
  queue.add(`${slug}/${lang}`);
  status.pending = queue.size;
  setTimeout(run, 0);
  return true;
}

// Published articles whose audio is missing or out of date
// (an article that just failed waits an hour before the next automatic try).
const failedAt = new Map();
export function queueMissing() {
  if (!ready().tts) return 0;
  let n = 0;
  for (const p of listPosts()) {
    if (!wanted(p) || audioCurrent(p)) continue;
    if (Date.now() - (failedAt.get(`${p.slug}/${p.lang}`) || 0) < 3600_000) continue;
    queueAudio(p.slug, p.lang); n++;
  }
  return n;
}

async function run() {
  if (running) return;
  running = true;
  try {
    while (queue.size) {
      const item = queue.values().next().value;
      queue.delete(item);
      status.pending = queue.size;
      const [slug, lang] = item.split('/');
      try {
        const p = readPost(slug, lang);
        if (!p || !wanted(p) || audioCurrent(p)) continue;
        const paras = speechText(lang, p.data, p.body);
        const key = keyFor(slug, lang, paras);
        const buf = await synthesize(lang, paras);
        const stored = await putObject(key, buf, 'audio/mpeg');
        // The article may have changed while the audio was being made.
        const fresh = readPost(slug, lang);
        if (!fresh || keyFor(slug, lang, speechText(lang, fresh.data, fresh.body)) !== key) { queueAudio(slug, lang); continue; }
        const data = { ...fresh.data, audio: stored.url, audioSeconds: Math.round((buf.length * 8) / BITRATE) };
        await storage.persist(slug, lang, serialize(data, fresh.body));
        writePost(slug, lang, data, fresh.body);
        status.last = { slug, lang, at: new Date().toISOString(), seconds: data.audioSeconds };
        status.error = null;
        onChange(`audio for ${slug} (${lang})`);
      } catch (e) {
        failedAt.set(item, Date.now());
        status.error = `${slug}/${lang}: ${e.message}`;
        console.error('[tts]', status.error);
      }
    }
  } finally {
    running = false;
  }
}
