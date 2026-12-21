'use strict';
/* Hub file storage on Cloudflare R2: the same public bucket (nx-media) and address
 * (its public r2.dev URL, core/media-url.js) the blog uses, Hub files under their own folder (default `hub/`).
 * Nothing is stored on the Hub server or in the repository.
 * Credentials are managed in /admin → الإعدادات → التخزين (settings key `storage`, secret
 * sealed at rest); R2_* environment variables, as used by the blog, are the fallback.
 * Entry points: admin upload (bytes), MCP upload_media_base64, import_media_from_url and
 * get_media_upload_url (one-time signed PUT link for large files). Every stored file is
 * registered in the media library (media_assets). */
const crypto = require('crypto');
const net = require('net');
const dns = require('dns').promises;
const { AwsClient } = require('aws4fetch');
const { query, tx } = require('../../db/pool');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { getSetting, putSetting } = require('../../core/settings');
const { seal, open, describe } = require('../../core/secrets');
const { HttpError } = require('../../lib/http');
const M = require('./service');

const fail = (m, s = 400) => { throw new HttpError(s, m, s === 400 ? 'bad_request' : 'unavailable'); };
const raw = async (db = { query }) => (await getSetting(db, 'storage')) || {};
const TYPES = { 'image/jpeg': ['jpg', 'image'], 'image/png': ['png', 'image'], 'image/webp': ['webp', 'image'], 'image/avif': ['avif', 'image'], 'image/svg+xml': ['svg', 'image'],
  'image/gif': ['gif', 'image'], 'video/mp4': ['mp4', 'video'], 'video/webm': ['webm', 'video'], 'application/pdf': ['pdf', 'document'] };
const MAX_BYTES = 25 * 1024 * 1024;        // admin upload and import_media_from_url
const MAX_BASE64 = 4 * 1024 * 1024;        // upload_media_base64 (MCP messages stay small)
const MAX_SIGNED = 100 * 1024 * 1024;      // get_media_upload_url (video, PDF)
const EXT = Object.fromEntries(Object.entries(TYPES).map(([t, [e]]) => [e, t])); EXT.jpeg = 'image/jpeg';
const MU = require('../../core/media-url');
const oldPublicUrls = MU.oldUrls;
const canonicalUrl = (url) => MU.canonical(url);
async function effective() {
  const s = await raw(); const env = process.env;
  const secret = s.secret_access_key ? open(s.secret_access_key) : env.R2_SECRET_ACCESS_KEY;
  return { accountId: s.account_id || env.R2_ACCOUNT_ID || '', accessKeyId: s.access_key_id || env.R2_ACCESS_KEY_ID || '', secretAccessKey: secret || '',
    bucket: s.bucket || env.R2_BUCKET || 'nx-media', publicUrl: (s.public_url || MU.publicUrl()).replace(/\/$/, ''),
    prefix: (s.prefix || 'hub').replace(/^\/|\/$/g, ''), endpoint: (env.R2_ENDPOINT || '').replace(/\/$/, ''), source: s.access_key_id ? 'settings' : (env.R2_ACCESS_KEY_ID ? 'env' : null) };
}
const ready = (c) => !!(c.accessKeyId && c.secretAccessKey && (c.accountId || c.endpoint));
const client = (c) => new AwsClient({ accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, service: 's3', region: 'auto' });
const objectUrl = (c, key) => `${c.endpoint || `https://${c.accountId}.r2.cloudflarestorage.com`}/${c.bucket}/${key}`;
async function configured() {
  const c = await effective(); if (!ready(c)) fail('storage is not configured: add the R2 keys in /admin → الإعدادات → التخزين والوسائط (or R2_* on the Hub)', 503);
  return c;
}
/** Resolve and check a content type from the declared type or the file name. */
function typeOf(type, filename) {
  let t = String(type || '').toLowerCase().split(';')[0].trim();
  if (!TYPES[t]) { const ext = (/\.([a-z0-9]+)$/i.exec(String(filename || '')) || [])[1]; t = EXT[String(ext || '').toLowerCase()] || t; }
  if (!TYPES[t]) fail('unsupported file type (JPG, PNG, WebP, AVIF, SVG, GIF, MP4, WebM, PDF)');
  return t;
}
const folderOf = (f) => { const v = String(f || '').trim().replace(/^\/|\/$/g, '').toLowerCase(); if (v && !/^[a-z0-9][a-z0-9_-]{0,39}(\/[a-z0-9][a-z0-9_-]{0,39}){0,2}$/.test(v)) fail('invalid folder'); return v; };
function makeKey(c, filename, type, folder) {
  const d = new Date(); const f = folderOf(folder);
  return `${c.prefix}/${f ? f + '/' : ''}${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${slugName(filename)}-${crypto.randomBytes(4).toString('hex')}.${TYPES[type][0]}`;
}
/** Status for /admin and MCP: where files go, never a secret. */
async function status(actor) {
  requirePerm(actor, 'media.write');
  const c = await effective();
  return { ready: ready(c), source: c.source, bucket: c.bucket, public_url: c.publicUrl, folder: c.prefix, old_public_urls: oldPublicUrls(),
    limits: { upload_bytes: MAX_BYTES, base64_bytes: MAX_BASE64, signed_upload_bytes: MAX_SIGNED }, types: Object.keys(TYPES) };
}
async function get(actor) {
  requirePerm(actor, 'settings.manage');
  const s = await raw(); const c = await effective();
  return { account_id: s.account_id || '', access_key_id: s.access_key_id || '', secret_access_key: describe(s.secret_access_key), bucket: s.bucket || '', public_url: s.public_url || '', prefix: s.prefix || '',
    effective: { bucket: c.bucket, public_url: c.publicUrl, prefix: c.prefix, source: c.source, ready: ready(c) } };
}
async function save(actor, x = {}) {
  requirePerm(actor, 'settings.manage');
  await tx(async (db) => {
    const cur = await raw(db); const next = { ...cur };
    if (x.account_id !== undefined) { const v = String(x.account_id || '').trim(); if (v && !/^[a-f0-9]{32}$/i.test(v)) fail('account ID is 32 hex characters'); next.account_id = v; }
    if (x.access_key_id !== undefined) next.access_key_id = String(x.access_key_id || '').trim().slice(0, 128);
    if (x.secret_access_key) next.secret_access_key = seal(String(x.secret_access_key).trim());
    if (x.clear_secret) next.secret_access_key = null;
    if (x.bucket !== undefined) { const v = String(x.bucket || '').trim(); if (v && !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(v)) fail('invalid bucket name'); next.bucket = v; }
    if (x.public_url !== undefined) { const v = String(x.public_url || '').trim().replace(/\/$/, ''); if (v && !/^https:\/\/(media\.nx\.sa|pub-[a-f0-9]{32}\.r2\.dev)$/.test(v)) fail('public URL must be the bucket\'s r2.dev URL (or https://media.nx.sa)'); next.public_url = v; }
    if (x.prefix !== undefined) { const v = String(x.prefix || '').trim().replace(/^\/|\/$/g, ''); if (v && !/^[a-z0-9/_-]{1,40}$/.test(v)) fail('invalid folder'); next.prefix = v; }
    await putSetting(db, 'storage', next);
    await audit(db, actor, 'settings.storage', { entityType: 'settings', entityId: 'storage', after: { ...next, secret_access_key: next.secret_access_key ? 'set' : 'not set' } });
  });
  return get(actor);
}
/** SVG is XML that can run script when opened directly: refuse anything active or external. */
function unsafeSvg(buf) {
  const x = buf.toString('utf8').toLowerCase();
  return /<script|<foreignobject|<iframe|<embed|<object|<!entity|<!doctype|\son[a-z]+\s*=|javascript:|data:text\/html|<use[^>]+href\s*=\s*["'](?!#)|@import|<image[^>]+href\s*=\s*["'](?!data:image\/(png|jpe?g|gif|webp);)/.test(x);
}
/** Real pixel dimensions from the file bytes (PNG/JPEG/GIF/WebP), so the
 * media registry never trusts uploader-declared width/height. The landing
 * quality gate verifies the 1200x630 share image against these values. */
function imageDimensions(buf, type) {
  try {
    if (type === 'image/png' && buf.length >= 24 && buf.toString('ascii', 1, 4) === 'PNG')
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    if (type === 'image/gif' && buf.length >= 10)
      return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
    if (type === 'image/webp' && buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF') {
      const fmt = buf.toString('ascii', 12, 16);
      if (fmt === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
      if (fmt === 'VP8L') { const b = buf.readUInt32LE(21); return { width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff) }; }
      if (fmt === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
    if (type === 'image/jpeg' && buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const marker = buf[i + 1];
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc)
          return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        const len = buf.readUInt16BE(i + 2);
        if (len < 2) break;
        i += 2 + len;
      }
    }
  } catch (_) { /* unreadable header: dimensions stay unknown, gate will say so */ }
  return null;
}
const slugName = (n) => String(n || 'file').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'file';

/** Check bytes before they are stored. */
function screen(buf, t, x, max = MAX_BYTES) {
  if (!buf || !buf.length) fail('empty file'); if (buf.length > max) fail(`file is larger than ${Math.round(max / 1048576)} MB`);
  if (TYPES[t][1] === 'image' && !x.alt_ar && !x.alt_en) fail('images need alt text');
  if (TYPES[t][0] === 'svg' && unsafeSvg(buf)) fail('this SVG contains scripts, event handlers or external references; export a plain SVG');
}
async function putBytes(c, key, buf, type) {
  const r = await client(c).fetch(objectUrl(c, key), { method: 'PUT', body: buf, headers: { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable' } });
  if (!r.ok) { const body = await r.text().catch(() => ''); fail(`R2 rejected the upload (HTTP ${r.status}) ${body.slice(0, 160)}`, 502); }
}
async function store(actor, buf, t, x, source, max) {
  screen(buf, t, x, max);
  const c = await configured();
  const key = makeKey(c, x.filename, t, x.folder);
  await putBytes(c, key, buf, t);
  const dims = TYPES[t][1] === 'image' ? imageDimensions(buf, t) : null;
  const row = await M.register(actor, { url: `${c.publicUrl}/${key}`, kind: TYPES[t][1], alt_ar: x.alt_ar, alt_en: x.alt_en,
    width: dims ? dims.width : x.width, height: dims ? dims.height : x.height, page: x.page }, source, { stored: true });
  await query('UPDATE media_assets SET bytes=$2 WHERE id=$1', [row.id, buf.length]);
  return { ...row, bytes: buf.length };
}

/** Upload bytes to R2 and register them in the media library (admin panel). */
async function upload(actor, buf, x = {}) {
  requirePerm(actor, 'media.write');
  const t = TYPES[String(x.type || '').toLowerCase()] ? String(x.type).toLowerCase() : fail('unsupported file type (JPG, PNG, WebP, AVIF, SVG, GIF, MP4, WebM, PDF)');
  return store(actor, buf, t, x, 'upload');
}

/** MCP: small files sent inline as base64. */
async function uploadBase64(actor, x = {}) {
  requirePerm(actor, 'media.write');
  const m = /^data:([a-z0-9.+/-]+);base64,/i.exec(String(x.data || ''));
  const t = typeOf(x.content_type || (m && m[1]), x.filename);
  const clean = String(x.data || '').replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (!clean || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) fail('data must be base64');
  if (clean.length > Math.ceil(MAX_BASE64 * 4 / 3) + 4) fail('base64 uploads are limited to 4 MB: use get_media_upload_url for larger files');
  return store(actor, Buffer.from(clean, 'base64'), t, x, actor.channel || 'mcp', MAX_BASE64);
}

/** Hosts the Hub never fetches from (SSRF): loopback, private, link-local, internal names. */
function blockedHost(hostname) {
  const h = String(hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
  if (!h || h === 'localhost' || /\.(localhost|local|internal|lan|home|corp)$/.test(h) || !h.includes('.') && !net.isIP(h)) return true;
  if (net.isIPv4(h)) return /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(h);
  if (net.isIPv6(h)) return h === '::1' || h === '::' || /^(fc|fd|fe8|fe9|fea|feb|::ffff:)/.test(h);
  return false;
}
/** MCP: copy a public file (https) into R2, e.g. a site /assets file or the blog's r2.dev link. */
async function importFromUrl(actor, x = {}) {
  requirePerm(actor, 'media.write');
  let u; try { u = new URL(String(x.url || '').startsWith('/') ? siteUrl() + x.url : String(x.url || '')); } catch (_) { fail('url must be an https URL or a site path'); }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || blockedHost(u.hostname)) fail('only public https URLs can be imported');
  const addrs = await dns.lookup(u.hostname.replace(/^\[|\]$/g, ''), { all: true }).catch(() => fail('could not resolve the host'));
  if (!addrs.length || addrs.some(a => blockedHost(a.address))) fail('only public https URLs can be imported');
  const r = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'NX-Hub/1.0 (media import)' } }).catch((e) => fail(`could not download the file (${e.message})`, 502));
  if (!r.ok) fail(`could not download the file (HTTP ${r.status})`, 502);
  if (Number(r.headers.get('content-length') || 0) > MAX_BYTES) fail('file is larger than 25 MB: use get_media_upload_url');
  const t = typeOf(x.content_type || r.headers.get('content-type'), x.filename || u.pathname);
  const buf = Buffer.from(await r.arrayBuffer());
  return store(actor, buf, t, { ...x, filename: x.filename || decodeURIComponent(u.pathname.split('/').pop() || 'file') }, actor.channel || 'mcp');
}
const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');

/** MCP: a one-time signed PUT link (15 min) for large files; the URL is registered after the
 * upload with upload_campaign_media, which checks that the object exists on R2. */
async function signedUpload(actor, x = {}) {
  requirePerm(actor, 'media.write');
  const t = typeOf(x.content_type, x.filename);
  if (x.bytes != null && (!Number.isInteger(Number(x.bytes)) || Number(x.bytes) <= 0 || Number(x.bytes) > MAX_SIGNED)) fail('bytes must be the file size, up to 100 MB');
  if (t === 'image/svg+xml') fail('upload SVG files with upload_media_base64 so they can be screened');
  const c = await configured();
  const key = makeKey(c, x.filename, t, x.folder);
  const signed = await client(c).sign(new Request(`${objectUrl(c, key)}?X-Amz-Expires=900`, { method: 'PUT', headers: { 'content-type': t } }), { aws: { signQuery: true } });
  await audit({ query }, actor, 'media.upload_url', { entityType: 'media_asset', entityId: key, after: { key, type: t } });
  return { upload_url: signed.url, method: 'PUT', content_type: t, expires_in_seconds: 900, public_url: `${c.publicUrl}/${key}`, kind: TYPES[t][1],
    curl: `curl --fail-with-body -X PUT -H "Content-Type: ${t}" --data-binary @<file> "${signed.url}"`,
    next: 'After the PUT succeeds, call upload_campaign_media with url=public_url, kind and alt text to add it to the media library.' };
}

/** Size of an object on our bucket (HEAD over the S3 API), or null when it is missing. */
async function objectBytes(url) {
  const c = await effective(); if (!ready(c) || !String(url).startsWith(c.publicUrl + '/')) return undefined;
  const key = String(url).slice(c.publicUrl.length + 1);
  const r = await client(c).fetch(objectUrl(c, key), { method: 'HEAD' }).catch(() => null);
  if (!r) return undefined; if (r.status === 404) return null; if (!r.ok) return undefined;
  return Number(r.headers.get('content-length') || 0) || undefined;
}

/** List objects under a prefix (S3 ListObjectsV2, paginated). Used by the
 * media lifecycle orphan report; read-only. */
async function listObjects(prefix) {
  const c = await configured();
  const out = []; let token = null;
  do {
    const q = new URLSearchParams({ 'list-type': '2', prefix, 'max-keys': '1000' });
    if (token) q.set('continuation-token', token);
    const r = await client(c).fetch(`${c.endpoint || `https://${c.accountId}.r2.cloudflarestorage.com`}/${c.bucket}?${q}`, { method: 'GET' });
    if (!r.ok) fail(`R2 list failed (HTTP ${r.status})`, 502);
    const xml = await r.text();
    for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const key = (/<Key>([^<]+)<\/Key>/.exec(m[1]) || [])[1];
      if (!key) continue;
      out.push({ key: key.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'),
        bytes: Number((/<Size>(\d+)<\/Size>/.exec(m[1]) || [])[1] || 0),
        lastModified: (/<LastModified>([^<]+)<\/LastModified>/.exec(m[1]) || [])[1] || null });
    }
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml)
      ? ((/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml) || [])[1] || null) : null;
  } while (token);
  return out;
}

/** Delete one object from R2. Only the media lifecycle module calls this,
 * after its reference re-check, grace period, confirmation and audit. */
async function deleteObject(key) {
  const c = await configured();
  const r = await client(c).fetch(objectUrl(c, key), { method: 'DELETE' });
  if (!r.ok && r.status !== 404) fail(`R2 rejected the delete (HTTP ${r.status})`, 502);
  return { deleted: true, key };
}

async function test(actor) {
  requirePerm(actor, 'settings.manage');
  const c = await effective(); if (!ready(c)) fail('storage is not configured');
  const r = await client(c).fetch(`${c.endpoint || `https://${c.accountId}.r2.cloudflarestorage.com`}/${c.bucket}?list-type=2&max-keys=1`, { method: 'GET' });
  return { ok: r.ok, status: r.status };
}
module.exports = { get, save, status, isReady: async () => ready(await effective()), upload, uploadBase64, importFromUrl, signedUpload, objectBytes, listObjects, deleteObject, test, unsafeSvg, canonicalUrl, oldPublicUrls, blockedHost, effective, TYPES, MAX_BYTES, MAX_BASE64, MAX_SIGNED, imageDimensions };
