'use strict';
/* Non-secret site settings shared by /admin and MCP: public contact details used by landing
 * pages (WhatsApp, email, phone) and ad/analytics pixel ids. Secret settings (mail, storage,
 * payment gateway, Claude API, security policy) are deliberately NOT here: they are admin-only. */
const { query, tx } = require('../db/pool');
const { requirePerm } = require('./actor');
const { audit } = require('./audit');
const { getSetting, putSetting } = require('./settings');
const { FORMATS } = require('./schema');
const { HttpError } = require('../lib/http');

const bump = () => { require('../modules/landing/service').bumpCache(); require('../modules/site/service').bumpCache(); };

async function getContact(actor) {
  requirePerm(actor, 'settings.manage');
  return { hub_contact: (await getSetting({ query }, 'hub_contact')) || {}, hub_quality: await getSetting({ query }, 'hub_quality') };
}
async function updateContact(actor, c = {}) {
  requirePerm(actor, 'settings.manage');
  const next = { whatsapp: String(c.whatsapp || '').replace(/[^0-9]/g, ''), email: String(c.email || '').trim(), phone: String(c.phone || '').trim() };
  if (next.whatsapp && !/^[1-9][0-9]{7,14}$/.test(next.whatsapp)) throw new HttpError(400, 'whatsapp must be an international number, digits only (e.g. 9665XXXXXXXX)', 'bad_request');
  if (next.email && !FORMATS.email(next.email)) throw new HttpError(400, 'invalid email', 'bad_request');
  if (next.phone && !FORMATS.phone(next.phone)) throw new HttpError(400, 'invalid phone', 'bad_request');
  const out = await tx(async (db) => {
    const before = await getSetting(db, 'hub_contact');
    await putSetting(db, 'hub_contact', next);
    await audit(db, actor, 'settings.hub_contact', { entityType: 'setting', entityId: 'hub_contact', before, after: next });
    return { hub_contact: next };
  });
  bump();
  return out;
}

const PIXEL_FORMATS = { ga4: /^G-[A-Z0-9]{4,14}$/, gtm: /^GTM-[A-Z0-9]{4,12}$/, meta: /^\d{10,20}$/, tiktok: /^[A-Z0-9]{10,30}$/i,
  snapchat: /^[a-f0-9-]{20,40}$/i, x: /^[a-z0-9]{4,12}$/i, linkedin: /^\d{4,12}$/,
  // search engine ownership tokens (owner 6.38): rendered as <meta> on published site pages
  google_verification: /^[A-Za-z0-9_-]{20,80}$/, bing_verification: /^[A-Fa-f0-9]{32}$/ };
async function getPixels(actor) {
  requirePerm(actor, 'settings.manage');
  return (await getSetting({ query }, 'hub_pixels')) || {};
}
async function updatePixels(actor, b = {}) {
  requirePerm(actor, 'settings.manage');
  const next = {};
  for (const [k, re] of Object.entries(PIXEL_FORMATS)) {
    let v = String(b[k] || '').trim();
    // a pasted verification <meta> tag: keep only its content value
    const m = /content\s*=\s*["']([^"']+)["']/i.exec(v); if (m && /verification$/.test(k)) v = m[1].trim();
    if (v && !re.test(v)) throw new HttpError(400, `${k} id format is not valid`, 'bad_request');
    next[k] = v;
  }
  const out = await tx(async (db) => {
    const before = await getSetting(db, 'hub_pixels');
    await putSetting(db, 'hub_pixels', next);
    await audit(db, actor, 'settings.pixels', { entityType: 'setting', entityId: 'hub_pixels', before, after: next });
    return next;
  });
  bump();
  return out;
}

module.exports = { getContact, updateContact, getPixels, updatePixels, PIXEL_FORMATS };
