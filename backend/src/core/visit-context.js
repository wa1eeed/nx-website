'use strict';
/* Visit context of a form submission (owner 6.50): where the customer came from, what they read,
 * for how long, and on which device. Built from the request's User-Agent (server side) and the
 * `_ctx` the site and landing scripts send with a form (session pages and active seconds, kept in
 * sessionStorage, never sent when the visitor opted out of tracking). Everything is clipped and
 * typed here: the browser value is untrusted. No IP address and no precise location are stored. */
const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '');
const int = (v, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };
const pathOnly = (v) => { const s = str(v, 300); return s.startsWith('/') && !s.startsWith('//') ? s : ''; };
const hostOf = (u) => { try { return new URL(String(u)).hostname.replace(/^www\./, '').slice(0, 120); } catch (_) { return ''; } };

/** Device, OS and browser from a User-Agent string (no external lookup). */
function device(ua) {
  const u = String(ua || '');
  const type = /iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(u) ? 'tablet' : /Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(u) ? 'mobile' : u ? 'desktop' : '';
  const ver = (re) => { const m = re.exec(u); return m ? m[1].replace(/_/g, '.') : ''; };
  const os = /iPhone|iPad|iPod/.test(u) ? `iOS ${ver(/OS (\d+[_.]\d+)/)}`.trim()
    : /Android/.test(u) ? `Android ${ver(/Android (\d+(?:\.\d+)?)/)}`.trim()
      : /Windows NT 10/.test(u) ? 'Windows 10/11' : /Windows/.test(u) ? 'Windows'
        : /Mac OS X/.test(u) ? `macOS ${ver(/Mac OS X (\d+[_.]\d+)/)}`.trim() : /CrOS/.test(u) ? 'ChromeOS' : /Linux/.test(u) ? 'Linux' : '';
  const browser = /Edg\//.test(u) ? `Edge ${ver(/Edg\/(\d+)/)}` : /OPR\//.test(u) ? `Opera ${ver(/OPR\/(\d+)/)}` : /SamsungBrowser\//.test(u) ? `Samsung Internet ${ver(/SamsungBrowser\/(\d+)/)}`
    : /CriOS\//.test(u) ? `Chrome ${ver(/CriOS\/(\d+)/)}` : /FxiOS\/|Firefox\//.test(u) ? `Firefox ${ver(/(?:FxiOS|Firefox)\/(\d+)/)}`
      : /Chrome\//.test(u) ? `Chrome ${ver(/Chrome\/(\d+)/)}` : /Safari\//.test(u) ? `Safari ${ver(/Version\/(\d+(?:\.\d+)?)/)}`.trim() : '';
  const inApp = /Instagram/.test(u) ? 'Instagram' : /FBAN|FBAV/.test(u) ? 'Facebook' : /Snapchat/.test(u) ? 'Snapchat' : /TikTok|musical_ly/i.test(u) ? 'TikTok' : /LinkedInApp/.test(u) ? 'LinkedIn' : /Twitter/.test(u) ? 'X' : '';
  return { type, os, browser: browser.trim(), in_app: inApp };
}

/** Fill a missing or desktop-looking device type from what the browser reported (owner 6.53):
 * iPadOS Safari sends a Mac User-Agent, so a "macOS" device with touch is an iPad; with no
 * User-Agent at all the screen size decides. */
function refine(d, c) {
  const out = { ...d }; const ctx = c || {};
  const w = Math.min(...String(ctx.screen || '').split('x').map(Number).filter(n => n > 0));
  if (out.type === 'desktop' && /^macOS/.test(out.os || '') && ctx.touch === true) { out.type = 'tablet'; out.os = 'iPadOS'; }
  if (!out.type && ctx.mobile === true) out.type = 'mobile';
  if (!out.type && Number.isFinite(w)) out.type = w < 600 ? 'mobile' : (w < 1100 && ctx.touch === true) ? 'tablet' : 'desktop';
  return out;
}

function build(raw, ua, acceptLanguage, now = Date.now()) {
  const c = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  // the form post's User-Agent first; the browser's own copy (`_ctx.ua`) when a proxy dropped it
  const out = { device: device(ua || str(c.ua, 400)) };
  out.device.screen = /^\d{2,5}x\d{2,5}$/.test(str(c.screen, 12)) ? str(c.screen, 12) : '';
  out.device.viewport = /^\d{2,5}x\d{2,5}$/.test(str(c.viewport, 12)) ? str(c.viewport, 12) : '';
  out.device.touch = c.touch === true;
  out.device = refine(out.device, { screen: out.device.screen, touch: out.device.touch, mobile: c.mobile === true });
  out.lang = str(c.lang, 20) || str(String(acceptLanguage || '').split(',')[0], 20);
  out.tz = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(str(c.tz, 60)) ? str(c.tz, 60) : '';
  const pages = Array.isArray(c.pages) ? c.pages.slice(-30) : [];
  out.pages = pages.map(p => ({ path: pathOnly(p && p.u), title: str(p && p.t, 120), at: int(p && p.at, 4102444800000) || null, secs: int(p && p.s, 86400) }))
    .filter(p => p.path && (!p.at || (p.at <= now + 60e3 && p.at > now - 7 * 864e5)));
  const started = int(c.started, 4102444800000);
  out.session = {
    started_at: started && started <= now + 60e3 && started > now - 7 * 864e5 ? new Date(started).toISOString() : null,
    secs_before_submit: started && started <= now ? Math.min(Math.round((now - started) / 1000), 7 * 86400) : null,
    active_secs: out.pages.reduce((a, p) => a + p.secs, 0),
    page_count: out.pages.length,
    landing: pathOnly(c.landing), referrer_host: hostOf(c.referrer),
  };
  return out;
}
module.exports = { build, device, refine };
