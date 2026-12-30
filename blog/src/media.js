// Media storage on Cloudflare R2 (S3-compatible). Files are public through
// R2_PUBLIC_URL (e.g. https://media.nx.sa), never stored on the VPS.
import crypto from 'node:crypto';
import net from 'node:net';
import { AwsClient } from 'aws4fetch';
import { config, ready } from './config.js';

export const TYPES = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif',
  'image/avif': 'avif', 'image/svg+xml': 'svg', 'video/mp4': 'mp4', 'video/webm': 'webm',
  'application/pdf': 'pdf', 'audio/mpeg': 'mp3',
};
const EXT_TYPE = Object.fromEntries(Object.entries(TYPES).map(([t, e]) => [e, t]));
EXT_TYPE.jpeg = 'image/jpeg';

const MAX_IMPORT = 100 * 1024 * 1024;
export const MAX_BASE64 = 3 * 1024 * 1024;
// Manually uploaded podcast episodes are bigger than images: MP3 gets its own ceiling.
export const MAX_AUDIO_BASE64 = 12 * 1024 * 1024;

let client;
function r2() {
  if (!ready().r2) throw new Error('Media storage is not configured yet (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY). See blog/README.md.');
  client ||= new AwsClient({
    accessKeyId: config.r2.accessKeyId, secretAccessKey: config.r2.secretAccessKey, service: 's3', region: 'auto',
  });
  return client;
}

const endpoint = (bucket = config.r2.bucket) => `${config.r2.endpoint || `https://${config.r2.accountId}.r2.cloudflarestorage.com`}/${bucket}`;
const objectUrl = (key, bucket) => `${endpoint(bucket)}/${key.split('/').map(encodeURIComponent).join('/')}`;

// Low-level helpers, also used for the private content bucket.
export async function r2Put(bucket, key, body, type) {
  const res = await r2().fetch(objectUrl(key, bucket), { method: 'PUT', body, headers: { 'content-type': type } });
  if (!res.ok) throw new Error(`Storage write failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
}
export async function r2Get(bucket, key) {
  const res = await r2().fetch(objectUrl(key, bucket));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Storage read failed (${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}
export async function r2Delete(bucket, key) {
  const res = await r2().fetch(objectUrl(key, bucket), { method: 'DELETE' });
  if (!res.ok && res.status !== 404) throw new Error(`Storage delete failed (${res.status}).`);
}
export async function r2List(bucket, prefix) {
  const out = [];
  let token = '';
  do {
    const url = `${endpoint(bucket)}?list-type=2&max-keys=1000&prefix=${encodeURIComponent(prefix)}${token ? `&continuation-token=${encodeURIComponent(token)}` : ''}`;
    const res = await r2().fetch(url);
    if (!res.ok) throw new Error(`Storage list failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    const xml = await res.text();
    for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const get = (tag) => (new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(m[1]) || [])[1];
      out.push({ key: xmlDecode(get('Key')), bytes: Number(get('Size')), lastModified: get('LastModified') });
    }
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? xmlDecode((/<NextContinuationToken>([^<]*)</.exec(xml) || [])[1] || '') : '';
  } while (token);
  return out;
}
const xmlDecode = (s) => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
export const publicUrl = (key) => `${config.r2.publicUrl}/${key}`;

export function typeFor(filename, contentType) {
  if (contentType) {
    const t = contentType.split(';')[0].trim().toLowerCase();
    if (TYPES[t]) return t;
  }
  const ext = String(filename || '').split('.').pop().toLowerCase();
  if (EXT_TYPE[ext]) return EXT_TYPE[ext];
  throw new Error(`Unsupported file type. Allowed: ${Object.keys(TYPES).join(', ')}`);
}

// blog/2026/12/open-banking-cover-3f9a1c.webp
export function makeKey(filename, type, folder) {
  const base = String(filename || 'file').replace(/\.[a-z0-9]+$/i, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'file';
  const now = new Date();
  const dir = folder
    ? String(folder).toLowerCase().replace(/[^a-z0-9/-]+/g, '-').replace(/^\/+|\/+$/g, '')
    : `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  return `${config.r2.prefix}/${dir}/${base}-${crypto.randomBytes(3).toString('hex')}.${TYPES[type]}`;
}

export async function putObject(key, body, type) {
  const res = await r2().fetch(objectUrl(key), {
    method: 'PUT',
    body,
    headers: { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable' },
  });
  if (!res.ok) throw new Error(`Upload to storage failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
  return { key, url: publicUrl(key), contentType: type, bytes: body.length ?? body.byteLength };
}

// A one-time upload link: PUT the file to it within 15 minutes.
export async function presignUpload({ filename, contentType, folder }) {
  const type = typeFor(filename, contentType);
  const key = makeKey(filename, type, folder);
  const signed = await r2().sign(new Request(`${objectUrl(key)}?X-Amz-Expires=900`, { method: 'PUT' }), { aws: { signQuery: true } });
  return {
    uploadUrl: signed.url,
    method: 'PUT',
    contentType: type,
    expiresInSeconds: 900,
    publicUrl: publicUrl(key),
    curl: `curl --fail-with-body -X PUT -H "Content-Type: ${type}" -H "Cache-Control: public, max-age=31536000, immutable" --data-binary @<file> "${signed.url}"`,
  };
}

function blockedHost(hostname) {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (net.isIP(h)) {
    return /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80');
  }
  return false;
}

export async function importFromUrl({ url, filename, folder }) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol) || blockedHost(u.hostname)) throw new Error('Only public http(s) URLs can be imported.');
  const res = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Could not download the file (${res.status}).`);
  const len = Number(res.headers.get('content-length') || 0);
  if (len > MAX_IMPORT) throw new Error('File is larger than 100 MB.');
  const name = filename || decodeURIComponent(u.pathname.split('/').pop() || 'file');
  const type = typeFor(name, res.headers.get('content-type'));
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_IMPORT) throw new Error('File is larger than 100 MB.');
  return putObject(makeKey(name, type, folder), buf, type);
}

export async function uploadBase64({ data, filename, contentType, folder }) {
  const clean = String(data || '').replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(clean, 'base64');
  if (!buf.length) throw new Error('data is empty or not valid base64.');
  const type = typeFor(filename, contentType);
  const limit = type === 'audio/mpeg' ? MAX_AUDIO_BASE64 : MAX_BASE64;
  if (buf.length > limit) throw new Error(`Base64 uploads are limited to ${limit / 1024 / 1024} MB${type === 'audio/mpeg' ? ' for MP3 audio' : ''}. Use get_media_upload_url instead.`);
  if (type === 'audio/mpeg' && !(buf.subarray(0, 3).toString('latin1') === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0))) {
    throw new Error('The file does not look like an MP3 (missing ID3 tag or MPEG frame header).');
  }
  return putObject(makeKey(filename, type, folder), buf, type);
}

export async function listMedia({ prefix, limit = 50 }) {
  const p = `${config.r2.prefix}/${String(prefix || '').replace(/^\/+/, '')}`;
  const items = (await r2List(config.r2.bucket, p)).map((o) => ({ url: publicUrl(o.key), ...o }));
  items.sort((a, b) => String(b.lastModified).localeCompare(String(a.lastModified)));
  return items.slice(0, Math.min(Number(limit) || 50, 200));
}
