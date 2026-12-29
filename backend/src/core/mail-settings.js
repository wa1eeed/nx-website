'use strict';
/* Email delivery settings, managed from /admin → الإعدادات → البريد الإلكتروني.
 * Provider: Resend. The API key is sealed at rest and never returned to the browser. */
const { query, tx } = require('../db/pool');
const { requirePerm } = require('./actor');
const { audit } = require('./audit');
const { getSetting, putSetting } = require('./settings');
const { seal, describe } = require('./secrets');
const ADDR = /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i;
const { HttpError } = require('../lib/http');
const config = require('../config');
const mailer = require('../services/mailer');

const fail = (m) => { throw new HttpError(400, m, 'bad_request'); };
const FROM_RE = /^(?:[^<>@\n]{1,80} <)?[^\s<>@]+@[^\s<>@]+\.[a-z]{2,}>?$/i;
const raw = async (db = { query }) => (await getSetting(db, 'mail')) || {};
function present(m) {
  return { provider: 'resend', api_key: describe(m.api_key), from: m.from || '', reply_to: m.reply_to || '',
    customer_from: m.customer_from || '', inbound_address: m.inbound_address || '', inbound_secret: describe(m.inbound_secret),
    inbound_webhook_url: `${(process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '')}/api/hub/webhooks/resend`,
    env_fallback: !!config.resendApiKey, effective_from: mailer.brandFrom(m.from || config.mailFrom), status: mailer.status() };
}
async function get(actor) { requirePerm(actor, 'settings.manage'); await mailer.effective().catch(() => null); return present(await raw()); }
async function save(actor, input = {}) {
  requirePerm(actor, 'settings.manage');
  const out = await tx(async (db) => {
    const cur = await raw(db); const next = { ...cur };
    if (input.api_key !== undefined && input.api_key !== '') { const k = String(input.api_key).trim(); if (!/^re_[A-Za-z0-9_]{10,}$/.test(k)) fail('Resend API key must start with re_'); next.api_key = seal(k); }
    if (input.clear_key) next.api_key = null;
    if (input.from !== undefined) { const f = String(input.from || '').trim(); if (f && !FROM_RE.test(f)) fail('sender must look like: NX Solutions <no-reply@nx.sa>'); next.from = f; }
    if (input.reply_to !== undefined) { const r = String(input.reply_to || '').trim(); if (r && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(r)) fail('reply-to must be an email address'); next.reply_to = r; }
    if (input.customer_from !== undefined) { const f = String(input.customer_from || '').trim(); if (f && !FROM_RE.test(f)) fail('customer sender must look like: NX Solutions <hello@nx.sa>'); next.customer_from = f; }
    if (input.inbound_address !== undefined) { const r = String(input.inbound_address || '').trim(); if (r && !ADDR.test(r)) fail('inbound address must be an email address'); next.inbound_address = r; }
    if (input.inbound_secret) { const k = String(input.inbound_secret).trim(); if (!/^whsec_[A-Za-z0-9+/=]{16,}$/.test(k)) fail('webhook signing secret must start with whsec_'); next.inbound_secret = seal(k); }
    if (input.clear_inbound_secret) next.inbound_secret = null;
    await putSetting(db, 'mail', next);
    await audit(db, actor, 'settings.mail', { entityType: 'settings', entityId: 'mail', after: { from: next.from, reply_to: next.reply_to, customer_from: next.customer_from, inbound_address: next.inbound_address, api_key: next.api_key ? 'set' : 'not set', inbound_secret: next.inbound_secret ? 'set' : 'not set' } });
    return next;
  });
  mailer.invalidate();
  return present(out);
}
async function sendTest(actor) {
  requirePerm(actor, 'settings.manage');
  const to = (await query('SELECT email FROM users WHERE id=$1', [actor.userId])).rows[0];
  if (!to) fail('no email for this user');
  mailer.invalidate();
  const r = await mailer.send({ to: to.email, subject: 'NX Business Hub: test email', text: 'Email delivery from the NX control panel works.',
    html: '<p dir="rtl">وصلت رسالة الاختبار من لوحة تحكم NX. البريد يعمل.</p><p>Email delivery from the NX control panel works.</p>' });
  return { ok: !!r.ok, to: to.email, fallback: r.fallback || null,
    error: r.ok ? null : `${mailer.describeError(r)}${r.error ? ` (${r.error})` : ''}` };
}
module.exports = { get, save, sendTest };
