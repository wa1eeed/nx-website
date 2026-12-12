'use strict';
/* Direct uploads from /admin to Cloudflare R2 (media.nx.sa), the same bucket the blog uses.
 * Credentials are managed in /admin → الإعدادات → التخزين (settings key `storage`, secret
 * sealed at rest); R2_* environment variables, as used by the blog, are the fallback. */
const crypto = require('crypto');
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
const MAX_BYTES = 25 * 1024 * 1024;

async function effective() {
  const s = await raw(); const env = process.env;
  const secret = s.secret_access_key ? open(s.secret_access_key) : env.R2_SECRET_ACCESS_KEY;
  return { accountId: s.account_id || env.R2_ACCOUNT_ID || '', accessKeyId: s.access_key_id || env.R2_ACCESS_KEY_ID || '', secretAccessKey: secret || '',
    bucket: s.bucket || env.R2_BUCKET || 'nx-media', publicUrl: (s.public_url || env.R2_PUBLIC_URL || 'https://media.nx.sa').replace(/\/$/, ''),
    prefix: (s.prefix || 'hub').replace(/^\/|\/$/g, ''), endpoint: (env.R2_ENDPOINT || '').replace(/\/$/, ''), source: s.access_key_id ? 'settings' : (env.R2_ACCESS_KEY_ID ? 'env' : null) };
}
const ready = (c) => !!(c.accessKeyId && c.secretAccessKey && (c.accountId || c.endpoint));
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
    if (x.public_url !== undefined) { const v = String(x.public_url || '').trim().replace(/\/$/, ''); if (v && !/^https:\/\/media\.nx\.sa$/.test(v)) fail('public URL must be https://media.nx.sa'); next.public_url = v; }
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
const slugName = (n) => String(n || 'file').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'file';

/** Upload bytes to R2 and register them in the media library. */
async function upload(actor, buf, { type, filename, alt_ar, alt_en, width, height, page } = {}) {
  requirePerm(actor, 'media.write');
  const t = TYPES[String(type || '').toLowerCase()]; if (!t) fail('unsupported file type (JPG, PNG, WebP, AVIF, SVG, GIF, MP4, WebM, PDF)');
  if (!buf || !buf.length) fail('empty file'); if (buf.length > MAX_BYTES) fail('file is larger than 25 MB');
  if (t[1] === 'image' && !alt_ar && !alt_en) fail('images need alt text');
  if (t[0] === 'svg' && unsafeSvg(buf)) fail('this SVG contains scripts, event handlers or external references; export a plain SVG');
  const c = await effective(); if (!ready(c)) fail('storage is not configured: add the R2 keys in /admin → الإعدادات → التخزين والوسائط', 503);
  const d = new Date(); const key = `${c.prefix}/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${slugName(filename)}-${crypto.randomBytes(4).toString('hex')}.${t[0]}`;
  const aws = new AwsClient({ accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, service: 's3', region: 'auto' });
  const base = c.endpoint || `https://${c.accountId}.r2.cloudflarestorage.com`;
  const r = await aws.fetch(`${base}/${c.bucket}/${key}`, { method: 'PUT', body: buf, headers: { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable' } });
  if (!r.ok) { const body = await r.text().catch(() => ''); fail(`R2 rejected the upload (HTTP ${r.status}) ${body.slice(0, 160)}`, 502); }
  const row = await M.register(actor, { url: `${c.publicUrl}/${key}`, kind: t[1], alt_ar, alt_en, width, height, page }, 'upload');
  await query('UPDATE media_assets SET bytes=$2 WHERE id=$1', [row.id, buf.length]);
  return { ...row, bytes: buf.length };
}
async function test(actor) {
  requirePerm(actor, 'settings.manage');
  const c = await effective(); if (!ready(c)) fail('storage is not configured');
  const aws = new AwsClient({ accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, service: 's3', region: 'auto' });
  const base = c.endpoint || `https://${c.accountId}.r2.cloudflarestorage.com`;
  const r = await aws.fetch(`${base}/${c.bucket}?list-type=2&max-keys=1`, { method: 'GET' });
  return { ok: r.ok, status: r.status };
}
module.exports = { get, save, upload, test, unsafeSvg, TYPES, MAX_BYTES };
