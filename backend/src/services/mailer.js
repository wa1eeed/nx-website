'use strict';
/* Transactional email via Resend's HTTP API.
 *
 * No SDK: one POST with global fetch (Node 18+) keeps the dependency list as short
 * as the rest of this service, and the whole contract is four fields.
 *
 * Sending never throws at the caller. A reset request must answer identically
 * whether or not the address exists and whether or not delivery worked — anything
 * else turns the form into a way of discovering who has an account here. Failures
 * are logged for operators instead.
 */
const config = require('../config');

const ENDPOINT = 'https://api.resend.com/emails';

// Deliberately answering 200 to a failed reset keeps the enumeration guard honest,
// but it also hides a misconfiguration from the only people who can fix it. So the
// last outcome is kept here and exposed to admins through GET /api/admin/mail-status.
const state = { lastOk: null, lastError: null, sent: 0, failed: 0 };
// Email settings live in /admin → الإعدادات → البريد (settings key `mail`, key sealed at rest).
// Environment variables stay as a fallback for existing deployments.
let eff = { at: 0, v: null };
async function effective() {
  if (eff.v && Date.now() - eff.at < 30e3) return eff.v;
  let m = {};
  try { const { getSetting } = require('../core/settings'); const { query } = require('../db/pool'); m = (await getSetting({ query }, 'mail')) || {}; } catch (_) { m = {}; }
  const key = m.api_key ? require('../core/secrets').open(m.api_key) : null;
  eff = { at: Date.now(), v: { apiKey: key || config.resendApiKey, settingsKey: key, envKey: config.resendApiKey || null,
    from: m.from || config.mailFrom, replyTo: m.reply_to || config.mailReplyTo,
    source: key ? 'settings' : (config.resendApiKey ? 'env' : null) } };
  return eff.v;
}
/** Resend Inbound: full content of a received email (the webhook carries metadata only). */
async function getReceived(id) {
  const cfg = await effective();
  if (!cfg.apiKey || !/^[A-Za-z0-9-]{8,80}$/.test(String(id))) return null;
  const get = (apiKey) => fetch(`https://api.resend.com/emails/receiving/${id}`, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15000) });
  let res = await get(cfg.apiKey);
  // The receiving domain may belong to the server key's account while a
  // different settings key is saved; a read is safe to retry with it.
  if (!res.ok && cfg.settingsKey && cfg.envKey && cfg.envKey !== cfg.settingsKey) res = await get(cfg.envKey);
  return res.ok ? res.json() : null;
}
function invalidate() { eff = { at: 0, v: null }; }
function status() {
  const e = eff.v || {};
  return {
    configured: !!(e.apiKey || config.resendApiKey),
    source: e.source || (config.resendApiKey ? 'env' : null),
    from: e.from || config.mailFrom,
    replyTo: config.mailReplyTo,
    adminInbox: config.mailAdmin,
    sent: state.sent,
    failed: state.failed,
    lastOk: state.lastOk,
    lastError: state.lastError,
  };
}

// The legacy brand "NX Partners" (old MAIL_FROM on the server) is shown as "NX Solutions": every
// email from the Hub carries the company name (owner 6.50). An explicit other name is kept.
const brandFrom = (f) => { const v = String(f || ''); return /^\s*"?NX\s*Partners?"?\s*</i.test(v) ? v.replace(/^\s*"?NX\s*Partners?"?\s*</i, 'NX Solutions <') : /^[^<>\s]+@[^<>\s]+$/.test(v.trim()) ? `NX Solutions <${v.trim()}>` : v; };
// Resend answers a rejection with JSON {name, message}; the message is the real
// reason ("The server.nx.sa domain is not verified") and must reach the admin
// and the stored message row — a bare "403" once hid a broken settings key
// behind a button that looked dead (owner 6.180).
function parseResendError(status, body) {
  let message = '';
  try { const j = JSON.parse(body); message = String(j.message || j.name || ''); } catch (_) { message = String(body || '').trim(); }
  const reason = `Resend returned ${status}: ${(message || 'no detail').slice(0, 300)}`;
  const domain = /The ([a-z0-9.-]+\.[a-z]{2,}) domain is not verified/i.exec(message);
  const code = status === 403 && domain ? 'domain_not_verified'
    : /api key is invalid|invalid api key|restricted/i.test(message) ? 'invalid_key' : null;
  return { reason, code, domain: domain ? domain[1] : null };
}
/** A rejection retrying cannot fix (bad key, unverified domain, invalid
 *  address): HTTP 4xx except timeout/conflict/rate-limit. Network failures
 *  and 5xx are transient and may be retried by callers. */
function isPermanent(res) {
  return !!(res && !res.ok && !res.skipped && res.status >= 400 && res.status < 500 && ![408, 409, 429].includes(res.status));
}
/** Plain Arabic for a failed send result, naming the real reason when known. */
function describeError(res) {
  if (!res || res.ok) return null;
  if (res.skipped) return 'إرسال البريد غير مضبوط: أضف مفتاح Resend في الإعدادات ← البريد الإلكتروني.';
  if (res.code === 'domain_not_verified') return `لم تُرسل الرسالة: نطاق المرسل (${res.domain || 'نطاق الإرسال'}) غير موثّق في حساب Resend صاحب المفتاح المستخدم. وثّق النطاق في ذلك الحساب، أو احذف المفتاح المحفوظ في الإعدادات ← البريد الإلكتروني للرجوع إلى مفتاح الخادم.`;
  if (res.code === 'invalid_key') return 'لم تُرسل الرسالة: مفتاح Resend المستخدم غير صالح أو مقيّد. راجع المفتاح في الإعدادات ← البريد الإلكتروني.';
  if (res.code === 'network') return 'لم تُرسل الرسالة: تعذّر الوصول إلى Resend. تحقق من الاتصال ثم أعد المحاولة.';
  return `لم تُرسل الرسالة: رفضها Resend${res.error ? ` (${res.error})` : ''}.`;
}
async function send({ to, subject, html, text, from, replyTo, headers }) {
  const cfg = await effective();
  if (!cfg.apiKey) {
    console.warn('[mail] RESEND_API_KEY is not set — not sending:', subject, '→', to);
    state.failed++; state.lastError = { at: new Date().toISOString(), reason: 'RESEND_API_KEY is not set' };
    return { ok: false, skipped: true };
  }
  const payload = JSON.stringify({
    from: brandFrom(from || cfg.from),
    to: [to],
    subject,
    html,
    text,
    ...((replyTo || cfg.replyTo) ? { reply_to: replyTo || cfg.replyTo } : {}),
    ...(headers ? { headers } : {}),
  });
  // One attempt. An HTTP rejection means Resend did not accept the message, so
  // a retry cannot duplicate it; a network failure leaves acceptance unknown
  // and is never retried.
  const attempt = async (apiKey) => {
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: payload,
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        const parsed = parseResendError(res.status, body);
        console.error('[mail] Resend rejected the message:', res.status, body.slice(0, 400));
        return { ok: false, status: res.status, error: parsed.reason, code: parsed.code, domain: parsed.domain };
      }
      const out = await res.json().catch(() => ({}));
      return { ok: true, id: out && out.id ? String(out.id) : null };
    } catch (e) {
      console.error('[mail] Could not reach Resend:', e.message);
      return { ok: false, error: 'Could not reach Resend: ' + e.message, code: 'network' };
    }
  };
  let res = await attempt(cfg.apiKey);
  // A settings key saved from a Resend account where the sender domain is not
  // verified overrides the working server key and breaks every send (owner
  // 6.180). That exact rejection is safe to retry once with the server key.
  if (!res.ok && res.code === 'domain_not_verified' && cfg.settingsKey && cfg.envKey && cfg.envKey !== cfg.settingsKey) {
    console.warn('[mail] Settings key rejected (domain not verified); retrying once with the server RESEND_API_KEY:', res.error);
    const retry = await attempt(cfg.envKey);
    if (retry.ok) {
      state.sent++; state.lastOk = new Date().toISOString();
      // Keep the warning visible in Settings → البريد until the key/domain is
      // fixed, even though this message went out through the fallback.
      state.lastError = { at: new Date().toISOString(), reason: res.error, code: res.code, domain: res.domain, fallback: 'env' };
      return { ...retry, fallback: 'env', warning: res.error };
    }
    res = retry;
  }
  if (res.ok) {
    state.sent++; state.lastOk = new Date().toISOString(); state.lastError = null;
    return res;
  }
  state.failed++;
  state.lastError = { at: new Date().toISOString(), reason: res.error, code: res.code || null, domain: res.domain || null };
  return res;
}

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// One layout for every message we send, in the partner's own language. Inline
// styles only — email clients discard <style> blocks and understand almost no
// modern CSS, so this deliberately looks nothing like the site's stylesheet.
function layout({ ar, title, intro, ctaLabel, ctaUrl, after, footer }) {
  const dir = ar ? 'rtl' : 'ltr';
  const align = ar ? 'right' : 'left';
  return `<!doctype html>
<html lang="${ar ? 'ar' : 'en'}" dir="${dir}">
<body style="margin:0;padding:0;background:#F6F7F9">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F7F9;padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #DCE3EC;border-radius:14px;overflow:hidden">
        <tr><td style="padding:26px 30px 0">
          <div style="font:700 18px/1.3 -apple-system,Segoe UI,Tahoma,sans-serif;color:#0A1A2F;direction:${dir};text-align:${align}">NX Partners</div>
        </td></tr>
        <tr><td style="padding:18px 30px 0">
          <h1 style="margin:0;font:700 21px/1.35 -apple-system,Segoe UI,Tahoma,sans-serif;color:#0A1A2F;direction:${dir};text-align:${align}">${esc(title)}</h1>
          <p style="margin:14px 0 0;font:400 15px/1.75 -apple-system,Segoe UI,Tahoma,sans-serif;color:#3A4A60;direction:${dir};text-align:${align}">${esc(intro)}</p>
        </td></tr>
        <tr><td style="padding:24px 30px 0" align="center">
          <a href="${esc(ctaUrl)}" style="display:inline-block;background:#0A1A2F;color:#ffffff;text-decoration:none;font:600 15px/1 -apple-system,Segoe UI,Tahoma,sans-serif;padding:14px 26px;border-radius:10px">${esc(ctaLabel)}</a>
        </td></tr>
        <tr><td style="padding:20px 30px 0">
          <p style="margin:0;font:400 13px/1.7 -apple-system,Segoe UI,Tahoma,sans-serif;color:#6B7888;direction:${dir};text-align:${align}">${esc(after)}</p>
          <p style="margin:12px 0 0;font:400 12px/1.6 -apple-system,Segoe UI,Tahoma,sans-serif;color:#9AA6B6;direction:ltr;text-align:left;word-break:break-all">${esc(ctaUrl)}</p>
        </td></tr>
        <tr><td style="padding:24px 30px 28px">
          <div style="border-top:1px solid #E7EBF0;padding-top:16px">
            <p style="margin:0;font:400 12px/1.7 -apple-system,Segoe UI,Tahoma,sans-serif;color:#9AA6B6;direction:${dir};text-align:${align}">${esc(footer)}</p>
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// Reset link mail (owner 6.122): the same branded frame as every other
// customer email (customerLayout), not the legacy plain layout. `minutes` is
// stated in the body because a link that dies silently reads as a broken
// product rather than a deliberate limit.
function passwordResetMail({ lang, name, url, minutes, site = 'https://nx.sa', logo = null }) {
  const ar = lang !== 'en';
  const title = ar ? 'إعادة تعيين كلمة المرور' : 'Reset your password';
  const greeting = name ? (ar ? `مرحباً ${name}،` : `Hi ${name},`) : null;
  const intro = ar
    ? 'وصلنا طلب لإعادة تعيين كلمة مرور حسابك في برنامج NX للتسويق بالعمولة. اضغط الزر أدناه لاختيار كلمة مرور جديدة.'
    : 'We received a request to reset the password for your NX affiliate account. Use the button below to choose a new one.';
  const after = ar
    ? `الرابط صالح لمدة ${minutes} دقيقة ولمرّة واحدة فقط، وبعد تغيير كلمة المرور تُنهى كل جلساتك المسجلة. إن لم تطلب هذا، تجاهل الرسالة — كلمة مرورك الحالية تبقى كما هي.`
    : `The link is valid for ${minutes} minutes and can be used once; changing your password ends every signed-in session. If you did not request this, ignore this email — your current password stays as it is.`;
  const footer = ar
    ? 'لن نطلب منك كلمة مرورك أو بيانات بطاقتك في أي رسالة.'
    : 'We will never ask for your password or card details in an email.';
  const body = `${intro}\n\n${after}\n\n${footer}`;
  return {
    subject: ar ? 'إعادة تعيين كلمة المرور — NX Solutions' : 'Reset your password — NX Solutions',
    html: customerLayout({ ar, title, greeting, body, cta: { label: ar ? 'اختيار كلمة مرور جديدة' : 'Choose a new password', url }, site, logo }),
    text: `${title}\n\n${greeting ? greeting + '\n' : ''}${intro}\n\n${url}\n\n${after}\n${footer}`,
  };
}

// A plain layout for messages that are information rather than an action — no
// button, an optional list of facts, and an optional quoted note from the team.
function infoLayout({ ar, title, intro, rows, quote, cta, footer, brand = 'NX Partners', logo = null, badge = null }) {
  const dir = ar ? 'rtl' : 'ltr';
  const align = ar ? 'right' : 'left';
  const rowsHtml = (rows || []).filter(r => r && r[1]).map(([k, v]) => `
          <tr>
            <td style="padding:7px 0;font:400 13px/1.6 -apple-system,Segoe UI,Tahoma,sans-serif;color:#6B7888;direction:${dir};text-align:${align};white-space:nowrap">${esc(k)}</td>
            <td style="padding:7px 0;font:600 14px/1.6 -apple-system,Segoe UI,Tahoma,sans-serif;color:#0A1A2F;direction:${dir};text-align:${align}">${esc(v)}</td>
          </tr>`).join('');
  return `<!doctype html>
<html lang="${ar ? 'ar' : 'en'}" dir="${dir}">
<body style="margin:0;padding:0;background:#F6F7F9">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F7F9;padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #DCE3EC;border-radius:14px;overflow:hidden">
        <tr><td style="padding:26px 30px 0">
          ${logo ? `<img src="${esc(logo)}" alt="${esc(brand)}" height="34" style="display:block;height:34px;${ar ? 'margin-left:auto' : ''}">` : `<div style="font:700 18px/1.3 -apple-system,Segoe UI,Tahoma,sans-serif;color:#0A1A2F;direction:${dir};text-align:${align}">${esc(brand)}</div>`}
        </td></tr>
        <tr><td style="padding:18px 30px 0">
          ${badge ? `<div style="direction:${dir};text-align:${align};margin:0 0 10px"><span style="display:inline-block;background:#E8F0FE;color:#1D4ED8;border-radius:999px;padding:4px 12px;font:600 12px/1.6 -apple-system,Segoe UI,Tahoma,sans-serif">${esc(badge)}</span></div>` : ''}
          <h1 style="margin:0;font:700 20px/1.35 -apple-system,Segoe UI,Tahoma,sans-serif;color:#0A1A2F;direction:${dir};text-align:${align}">${esc(title)}</h1>
          <p style="margin:14px 0 0;font:400 15px/1.75 -apple-system,Segoe UI,Tahoma,sans-serif;color:#3A4A60;direction:${dir};text-align:${align}">${esc(intro)}</p>
        </td></tr>
        ${rowsHtml ? `<tr><td style="padding:18px 30px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #E7EBF0">${rowsHtml}
          </table>
        </td></tr>` : ''}
        ${quote ? `<tr><td style="padding:18px 30px 0">
          <div style="background:#F6F7F9;border:1px solid #E7EBF0;border-radius:10px;padding:14px 16px">
            <p style="margin:0;font:400 14px/1.75 -apple-system,Segoe UI,Tahoma,sans-serif;color:#3A4A60;direction:${dir};text-align:${align};white-space:pre-wrap">${esc(quote)}</p>
          </div>
        </td></tr>` : ''}
        ${cta ? `<tr><td style="padding:22px 30px 0" align="center">
          <a href="${esc(cta.url)}" style="display:inline-block;background:#0A1A2F;color:#ffffff;text-decoration:none;font:600 15px/1 -apple-system,Segoe UI,Tahoma,sans-serif;padding:13px 24px;border-radius:10px">${esc(cta.label)}</a>
        </td></tr>` : ''}
        <tr><td style="padding:24px 30px 28px">
          <div style="border-top:1px solid #E7EBF0;padding-top:16px">
            <p style="margin:0;font:400 12px/1.7 -apple-system,Segoe UI,Tahoma,sans-serif;color:#9AA6B6;direction:${dir};text-align:${align}">${esc(footer)}</p>
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// Team notice (owner 6.50): the branded layout for admin notifications. Email-safe: tables, inline
// styles, solid colour fallbacks for gradients, no script, every value escaped. Labels are dark
// and bold, values grey.
function noticeLayout({ ar = true, badge, title, intro, time, customer, stats, sections, quote, quoteTitle, note, footer, logo, brand = 'NX Solutions' }) { // owner 6.136: no CTA button in admin notification email
  const dir = ar ? 'rtl' : 'ltr'; const al = ar ? 'right' : 'left'; const op = ar ? 'left' : 'right';
  const F = "Tajawal,-apple-system,'Segoe UI',Tahoma,Arial,sans-serif";
  const t = (s, w, size, c, extra = '') => `font-family:${F};font-weight:${w};font-size:${size}px;color:${c};direction:${dir};text-align:${al};${extra}`;
  // Latin values (phone, email, URL) are isolated left-to-right so "+966…" and "https://…" read correctly in Arabic
  const iso = (v) => (/^[\x20-\x7E]+$/.test(String(v)) ? `<span dir="ltr" style="unicode-bidi:isolate;direction:ltr">${esc(v)}</span>` : esc(v));
  const pill = (href, label, bg, fg, ltr) => `<a href="${esc(href)}" style="display:inline-block;margin:0 0 6px 6px;padding:8px 14px;border-radius:999px;background:${bg};color:${fg};text-decoration:none;font-family:${F};font-weight:700;font-size:13px">${ltr ? `${esc(label)} ${iso(ltr)}` : iso(label)}</a>`;
  const initials = customer && customer.name ? String(customer.name).trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') : '؟';
  const wa = customer && customer.phone ? String(customer.phone).replace(/[^\d]/g, '') : '';
  const custHtml = customer ? `
        <tr><td style="padding:0 28px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F8FD;border:1px solid #E1EAF5;border-radius:14px">
            <tr><td style="padding:18px 18px 12px">
              <table role="presentation" cellpadding="0" cellspacing="0" dir="${dir}"><tr>
                <td style="width:52px;vertical-align:middle"><div style="width:48px;height:48px;line-height:48px;border-radius:50%;background:#144272;color:#fff;text-align:center;font-family:${F};font-weight:800;font-size:18px">${esc(initials)}</div></td>
                <td style="padding-${ar ? 'right' : 'left'}:12px;vertical-align:middle">
                  <div style="${t(0, 800, 17, '#0A1A2F')}">${esc(customer.name || (ar ? 'عميل' : 'Customer'))}</div>
                  ${customer.company ? `<div style="${t(0, 500, 13, '#6B7888', 'margin-top:2px')}">${esc(customer.company)}</div>` : ''}
                </td></tr></table>
            </td></tr>
            <tr><td style="padding:0 12px 10px;direction:${dir};text-align:${al}">
              ${customer.phone ? pill(`tel:${customer.phone}`, ar ? 'اتصال' : 'Call', '#FFFFFF', '#144272', customer.phone) : ''}
              ${wa ? pill(`https://wa.me/${wa}`, ar ? 'واتساب' : 'WhatsApp', '#E7F8EE', '#11803F') : ''}
              ${customer.email ? pill(`mailto:${customer.email}`, customer.email, '#FFFFFF', '#144272') : ''}
            </td></tr>
          </table>
        </td></tr>` : '';
  const statsHtml = (stats || []).filter(s => s && s[1]).length ? `
        <tr><td style="padding:14px 28px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}"><tr>
            ${(stats || []).filter(s => s && s[1]).slice(0, 4).map(([k, v]) => `<td width="25%" style="padding:4px;vertical-align:top">
              <div style="border:1px solid #E6EAF0;border-radius:12px;padding:10px 12px">
                <div style="${t(0, 700, 11, '#0A1A2F')}">${esc(k)}</div>
                <div style="${t(0, 800, 15, '#205295', 'margin-top:3px')}">${esc(v)}</div>
              </div></td>`).join('')}
          </tr></table>
        </td></tr>` : '';
  const secHtml = (sections || []).map(sec => {
    const rows = (sec.rows || []).filter(r => r && r[1] != null && r[1] !== '');
    if (!rows.length) return '';
    return `
        <tr><td style="padding:22px 28px 0">
          ${sec.title ? `<div style="${t(0, 800, 14, '#144272', 'margin:0 0 8px;letter-spacing:0')}">${esc(sec.title)}</div>` : ''}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E6EAF0;border-radius:12px;border-collapse:separate">
            ${rows.map(([k, v], i) => `<tr>
              <td style="padding:10px 14px;${i ? 'border-top:1px solid #EEF1F5;' : ''}width:38%;vertical-align:top;${t(0, 800, 13, '#0A1A2F')}">${esc(k)}</td>
              <td style="padding:10px 14px;${i ? 'border-top:1px solid #EEF1F5;' : ''}vertical-align:top;${t(0, 500, 14, '#5B6878', 'word-break:break-word')}">${iso(v)}</td>
            </tr>`).join('')}
          </table>
        </td></tr>`;
  }).join('');
  return `<!doctype html>
<html lang="${ar ? 'ar' : 'en'}" dir="${dir}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#EEF2F7">
  <div style="display:none;max-height:0;overflow:hidden">${esc(intro || '')}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF2F7;padding:28px 10px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:18px;overflow:hidden;box-shadow:0 10px 30px rgba(11,37,69,.08)">
        <tr><td style="height:6px;line-height:6px;font-size:0;background:#205295;background-image:linear-gradient(90deg,#0B2545,#205295,#2C74B3)">&nbsp;</td></tr>
        <tr><td style="padding:22px 28px 6px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}"><tr>
            <td style="vertical-align:middle">${logo ? `<img src="${esc(logo)}" alt="${esc(brand)}" height="40" style="display:block;height:40px;width:auto;border:0">` : `<div style="${t(0, 800, 18, '#0A1A2F')}">${esc(brand)}</div>`}</td>
            <td style="vertical-align:middle;text-align:${op}">${time ? `<span style="font-family:${F};font-size:12px;color:#8A96A6">${esc(time)}</span>` : ''}</td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:12px 28px 22px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0B2545;background-image:linear-gradient(135deg,#0B2545 0%,#144272 60%,#205295 100%);border-radius:16px">
            <tr><td style="padding:22px 22px 20px">
              ${badge ? `<div style="direction:${dir};text-align:${al}"><span style="display:inline-block;background:rgba(255,255,255,.16);background-color:#2C5A8F;color:#FFFFFF;border-radius:999px;padding:5px 12px;font-family:${F};font-weight:700;font-size:12px">${esc(badge)}</span></div>` : ''}
              <h1 style="margin:12px 0 0;${t(0, 800, 22, '#FFFFFF', 'line-height:1.45')}">${esc(title)}</h1>
              ${intro ? `<p style="margin:8px 0 0;${t(0, 500, 14, '#C9D8EA', 'line-height:1.7')}">${esc(intro)}</p>` : ''}
            </td></tr>
          </table>
        </td></tr>
        ${custHtml}
        ${statsHtml}
        ${quote ? `<tr><td style="padding:22px 28px 0">
          <div style="${t(0, 800, 14, '#144272', 'margin:0 0 8px')}">${esc(quoteTitle || (ar ? 'رسالة العميل' : 'Message'))}</div>
          <div style="background:#F7F9FC;border-${ar ? 'right' : 'left'}:4px solid #205295;border-radius:10px;padding:14px 16px">
            <p style="margin:0;${t(0, 500, 15, '#33475B', 'line-height:1.85;white-space:pre-wrap')}">${esc(quote)}</p>
          </div>
        </td></tr>` : ''}
        ${secHtml}
        ${note ? `<tr><td style="padding:22px 28px 0"><div style="background:#F4F8FD;border:1px solid #DCE8F5;border-radius:12px;padding:14px 16px;${t(0, 600, 13, '#144272', 'line-height:1.8')}">${esc(note)}</div></td></tr>` : ''}
        <tr><td style="padding:22px 28px 26px">
          <div style="border-top:1px solid #E7EBF0;padding-top:14px;${t(0, 400, 12, '#9AA6B6', 'line-height:1.8')}">${esc(footer)}</div>
        </td></tr>
      </table>
      <div style="font-family:${F};font-size:11px;color:#9AA6B6;padding:14px 0 0">NX Solutions · nx.sa</div>
    </td></tr>
  </table>
</body>
</html>`;
}

// Customer email (owner 6.55): the same branded frame as team notices, for every email a customer
// receives from the team (request replies, single emails, campaigns). Email-safe: tables, inline
// styles, every value escaped; the body is the team's plain text split into paragraphs.
function customerLayout({ ar = true, title, greeting, body, cta, ref, refLabel, unsubscribeUrl, site = 'https://nx.sa', contact = {}, logo }) {
  const dir = ar ? 'rtl' : 'ltr'; const al = ar ? 'right' : 'left';
  const F = "Tajawal,-apple-system,'Segoe UI',Tahoma,Arial,sans-serif";
  const t = (w, size, c, extra = '') => `font-family:${F};font-weight:${w};font-size:${size}px;color:${c};direction:${dir};text-align:${al};${extra}`;
  const iso = (v) => `<span dir="ltr" style="unicode-bidi:isolate;direction:ltr">${esc(v)}</span>`;
  const paras = String(body || '').trim().split(/\n{2,}/).map(p => `<p style="margin:0 0 16px;${t(500, 16, '#33475B', 'line-height:1.95')}">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const pill = (href, label) => `<a href="${esc(href)}" style="display:inline-block;margin:0 0 6px 6px;padding:7px 13px;border-radius:999px;background:#F1F5FB;color:#144272;text-decoration:none;font-family:${F};font-weight:700;font-size:12px">${label}</a>`;
  const wa = contact.whatsapp ? String(contact.whatsapp).replace(/[^\d]/g, '') : '';
  const host = String(site).replace(/^https?:\/\//, '');
  return `<!doctype html>
<html lang="${ar ? 'ar' : 'en'}" dir="${dir}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#EEF2F7">
  <div style="display:none;max-height:0;overflow:hidden">${esc(String(body || '').slice(0, 140))}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF2F7;padding:28px 10px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:18px;overflow:hidden;box-shadow:0 10px 30px rgba(11,37,69,.08)">
        <tr><td style="height:6px;line-height:6px;font-size:0;background:#205295;background-image:linear-gradient(90deg,#0B2545,#205295,#2C74B3)">&nbsp;</td></tr>
        <tr><td style="padding:24px 30px 4px">${logo ? `<img src="${esc(logo)}" alt="NX Solutions" height="40" style="display:block;height:40px;width:auto;border:0">` : `<div style="${t(800, 18, '#0A1A2F')}">NX Solutions</div>`}</td></tr>
        <tr><td style="padding:14px 30px 6px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0B2545;background-image:linear-gradient(135deg,#0B2545 0%,#144272 60%,#205295 100%);border-radius:16px">
            <tr><td style="padding:22px 22px 20px">
              <h1 style="margin:0;${t(800, 21, '#FFFFFF', 'line-height:1.5')}">${esc(title)}</h1>
              ${ref ? `<p style="margin:8px 0 0;${t(500, 13, '#C9D8EA')}">${esc(refLabel || (ar ? 'رقم الطلب' : 'Reference'))}: ${iso(ref)}</p>` : ''}
            </td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:22px 30px 4px">
          ${greeting ? `<p style="margin:0 0 14px;${t(800, 17, '#0A1A2F')}">${esc(greeting)}</p>` : ''}
          ${paras}
        </td></tr>
        ${cta && cta.url ? `<tr><td style="padding:4px 30px 10px" align="center">
          <a href="${esc(cta.url)}" style="display:inline-block;background:#205295;color:#FFFFFF;text-decoration:none;font-family:${F};font-weight:800;font-size:15px;padding:14px 30px;border-radius:12px">${esc(cta.label || (ar ? 'افتح الرابط' : 'Open'))}</a>
        </td></tr>` : ''}
        <tr><td style="padding:16px 30px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F9FC;border:1px solid #E6EAF0;border-radius:14px">
            <tr><td style="padding:16px 18px 10px">
              <div style="${t(800, 15, '#0A1A2F')}">${ar ? 'فريق NX Solutions' : 'The NX Solutions team'}</div>
              <div style="${t(500, 13, '#6B7888', 'margin-top:3px')}">${ar ? 'نبني المنصات والأنظمة للشركات السعودية' : 'We build platforms and systems for Saudi businesses'}</div>
            </td></tr>
            <tr><td style="padding:0 12px 10px;direction:${dir};text-align:${al}">
              ${pill(site, iso(host))}
              ${contact.email ? pill(`mailto:${contact.email}`, iso(contact.email)) : ''}
              ${wa ? pill(`https://wa.me/${wa}`, ar ? 'واتساب' : 'WhatsApp') : ''}
            </td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:18px 30px 24px">
          <div style="border-top:1px solid #E7EBF0;padding-top:12px;${t(400, 12, '#9AA6B6', 'line-height:1.8')}">
            ${ar ? 'يمكنك الرد على هذه الرسالة مباشرة ويصل ردك لفريقنا.' : 'You can reply to this email directly and it reaches our team.'}
            ${unsubscribeUrl ? `<br><a href="${esc(unsubscribeUrl)}" style="color:#8A96A6">${ar ? 'إلغاء الاشتراك في رسائلنا' : 'Unsubscribe from our emails'}</a>` : ''}
          </div>
        </td></tr>
      </table>
      <div style="font-family:${F};font-size:11px;color:#9AA6B6;padding:14px 0 0">NX Solutions · ${esc(host)}</div>
    </td></tr>
  </table>
</body>
</html>`;
}

const textOf = ({ title, intro, rows, sections, quote, note, ctaUrl, footer }) => [
  title, '', intro, '',
  ...(sections && sections.length ? sections.flatMap(s => [s.title ? `\n${s.title}` : '', ...(s.rows || []).filter(r => r && r[1]).map(([k, v]) => `${k}: ${v}`)]) : (rows || []).filter(r => r && r[1]).map(([k, v]) => `${k}: ${v}`)),
  quote ? `\n"${quote}"` : '',
  note ? `\n${note}` : '',
  ctaUrl ? `\n${ctaUrl}` : '',
  '', footer,
].filter(x => x !== '').join('\n');

// 1 · a request landed → tell the team. Always English: this one goes to the NX
// inbox, not to a customer, and mixing directions in an operational alert helps
// nobody.
function newLeadMail({ lead, partner, adminUrl }) {
  const title = 'New client request';
  const intro = partner
    ? `A request came in through ${partner.name}'s referral.`
    : 'A direct request came in — no partner code, so no commission is due.';
  const rows = [
    ['Client', lead.name], ['Email', lead.email], ['Phone', lead.phone],
    ['Company', lead.company], ['Product / service', lead.service],
    ['Partner', partner ? `${partner.name} (${partner.ref_code})` : 'Direct'],
    ['From page', lead.source_page],
  ];
  const footer = 'You are receiving this because you administer the NX Partners program.';
  return {
    subject: partner ? `New request via ${partner.name} — ${lead.name || 'client'}`
                     : `New direct request — ${lead.name || 'client'}`,
    html: infoLayout({ ar: false, title, intro, rows, quote: lead.note, footer }), // owner 6.136: admin email carries no button
    text: textOf({ title, intro, rows, quote: lead.note, footer }),
  };
}

// 2 · the team decided → tell the client, in the language they filled the form in.
// `message` is whatever the admin typed when deciding; it is the "reply" half.
function leadDecisionMail({ lang, lead, status, message }) {
  const ar = lang !== 'en';
  const won = status === 'won';
  const title = won
    ? (ar ? 'تم تأكيد طلبك' : 'Your request is confirmed')
    : (ar ? 'تحديث بخصوص طلبك' : 'An update on your request');
  const intro = won
    ? (ar ? `شكراً لك${lead.name ? ' يا ' + lead.name : ''} — أكّدنا طلبك وبدأنا الإجراءات. سيتواصل معك فريق NX بالخطوات التالية.`
          : `Thank you${lead.name ? ', ' + lead.name : ''} — we have confirmed your request and started work on it. The NX team will be in touch with the next steps.`)
    : (ar ? `شكراً لتواصلك معنا${lead.name ? ' يا ' + lead.name : ''}. أغلقنا طلبك الحالي — وإن كان الوقت غير مناسب الآن، يسعدنا أن تعاود التواصل في أي وقت.`
          : `Thank you for reaching out${lead.name ? ', ' + lead.name : ''}. We have closed this request for now — if the timing was simply wrong, you are welcome to come back to us any time.`);
  const rows = [[ar ? 'الطلب' : 'Request', lead.service]];
  const footer = ar
    ? 'لأي استفسار، ردّ على هذه الرسالة أو راسلنا على hello@nx.sa'
    : 'For anything at all, reply to this email or write to hello@nx.sa';
  return {
    subject: won
      ? (ar ? 'تم تأكيد طلبك — NX Solutions' : 'Your request is confirmed — NX Solutions')
      : (ar ? 'تحديث بخصوص طلبك — NX Solutions' : 'An update on your request — NX Solutions'),
    html: infoLayout({ ar, title, intro, rows, quote: message, footer }),
    text: textOf({ title, intro, rows, quote: message, footer }),
  };
}

// 3 · a partner's client paid → tell the partner what they earned.
function commissionMail({ lang, partner, clientName, service, amount, portalUrl }) {
  const ar = lang !== 'en';
  const money = `${Math.round(Number(amount) || 0).toLocaleString('en-US')} ${ar ? 'ريال' : 'SAR'}`;
  const title = ar ? 'عمولة جديدة في رصيدك' : 'A new commission in your balance';
  const intro = ar
    ? `${partner.name ? partner.name + '، ' : ''}اكتمل الدفع من عميل أحلته إلينا، واحتُسبت عمولتك وأُضيفت إلى رصيدك.`
    : `${partner.name ? partner.name + ', ' : ''}a client you referred has paid, and your commission has been calculated and added to your balance.`;
  const rows = [
    [ar ? 'العميل' : 'Client', clientName],
    [ar ? 'المنتج / الخدمة' : 'Product / service', service],
    [ar ? 'عمولتك' : 'Your commission', money],
  ];
  const footer = ar
    ? 'تجد تفاصيل الصفقة وكشف حسابك في محفظتك داخل لوحة الشريك.'
    : 'The deal and your statement are in your wallet inside the partner dashboard.';
  return {
    subject: ar ? `عمولة جديدة: ${money} — شركاء NX` : `New commission: ${money} — NX Partners`,
    html: infoLayout({ ar, title, intro, rows, cta: { label: ar ? 'افتح لوحتك' : 'Open your dashboard', url: portalUrl }, footer }),
    text: textOf({ title, intro, rows, ctaUrl: portalUrl, footer }),
  };
}

module.exports = { brandFrom, noticeLayout, customerLayout, infoLayout, textOf, send, describeError, parseResendError, isPermanent, getReceived, status, effective, invalidate, passwordResetMail, newLeadMail, leadDecisionMail, commissionMail };
