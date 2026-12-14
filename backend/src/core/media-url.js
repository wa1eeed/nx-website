'use strict';
/* Public address of the media bucket (Cloudflare R2 `nx-media`), shared by the blog and the Hub.
 * Owner 6.47 (2026-12-14): use the same address the blog uses, the bucket's public r2.dev URL;
 * no custom domain. Links saved on an earlier address (https://media.nx.sa, or anything in
 * R2_OLD_PUBLIC_URLS) are rewritten to the current one when pages are served and when files
 * are registered, so a later move to a custom domain is one env change. */
const DEFAULT_PUBLIC_URL = 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev';
const trim = (u) => String(u || '').trim().replace(/\/$/, '');
const publicUrl = () => trim(process.env.R2_PUBLIC_URL) || DEFAULT_PUBLIC_URL;
function oldUrls() {
  const cur = publicUrl();
  const list = String(process.env.R2_OLD_PUBLIC_URLS || '').split(',').map(trim).filter(u => /^https:\/\/[^/\s]+$/.test(u));
  return [...new Set([...list, 'https://media.nx.sa', DEFAULT_PUBLIC_URL])].filter(u => u !== cur);
}
const publicHost = () => new URL(publicUrl()).hostname;
/** One URL on an old address → the current address. */
function canonical(url) {
  const v = String(url || '').trim(); const cur = publicUrl();
  for (const o of oldUrls()) if (v.startsWith(o + '/')) return cur + v.slice(o.length);
  return v;
}
/** Every old-address link in a served document → the current address. */
function rewrite(text) {
  if (typeof text !== 'string') return text;
  const cur = publicUrl();
  for (const o of oldUrls()) if (text.includes(o + '/')) text = text.split(o + '/').join(cur + '/');
  return text;
}
module.exports = { DEFAULT_PUBLIC_URL, publicUrl, publicHost, oldUrls, canonical, rewrite };
