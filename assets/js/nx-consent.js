/* NX site consent and tracking layer (owner 6.38).
 * Loaded only on Hub-rendered site pages when /admin has tracking ids. The ids arrive in
 * <body data-nx-px> (validated server side). Google tags start at once under Google Consent
 * Mode v2 with every storage DENIED (cookieless measurement); ad pixels (Meta, TikTok, Snap,
 * X, LinkedIn) load only after the visitor accepts. The choice is the same nx_consent cookie
 * the /landing pages use, kept 180 days; Global Privacy Control counts as a decline. A form success (nx:lead) is sent as a Lead event. */
(function () {
  'use strict';
  var w = window, d = document;
  var px = null; try { px = JSON.parse(d.body.getAttribute('data-nx-px') || 'null'); } catch (e) {}
  if (!px) return;
  var EN = (d.documentElement.lang || '').indexOf('en') === 0;
  var choice = (d.cookie.match(/(?:^|; )nx_consent=([01])/) || [])[1];
  // Global Privacy Control is a standing "no": no banner, no ad pixels, Google storage denied
  if (navigator.globalPrivacyControl === true) choice = '0';
  function load(src) { var s = d.createElement('script'); s.async = true; s.src = src; d.head.appendChild(s); }
  var G = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' };
  var GRANT = { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted' };

  // ---- Google (GTM / GA4) with Consent Mode ----
  if (px.gtm || px.ga4) {
    w.dataLayer = w.dataLayer || [];
    w.gtag = w.gtag || function () { w.dataLayer.push(arguments); };
    w.gtag('consent', 'default', choice === '1' ? GRANT : Object.assign({ wait_for_update: 500 }, G));
    if (px.gtm) { w.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' }); load('https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(px.gtm)); }
    if (px.ga4) { w.gtag('js', new Date()); w.gtag('config', px.ga4); load('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(px.ga4)); }
  }

  // ---- ad pixels: only after consent ----
  var adsOn = false;
  function startAds() {
    if (adsOn) return; adsOn = true;
    if (px.meta) { var f = w.fbq = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); }; if (!w._fbq) w._fbq = f; f.push = f; f.loaded = true; f.version = '2.0'; f.queue = [];
      load('https://connect.facebook.net/en_US/fbevents.js'); w.fbq('init', px.meta); w.fbq('track', 'PageView'); }
    if (px.tiktok) { var t = w.ttq = w.ttq || []; t.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie'];
      t.setAndDefer = function (o, m) { o[m] = function () { o.push([m].concat([].slice.call(arguments, 0))); }; }; for (var i = 0; i < t.methods.length; i++) t.setAndDefer(t, t.methods[i]);
      load('https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=' + encodeURIComponent(px.tiktok) + '&lib=ttq'); t.page(); }
    if (px.snapchat) { var sn = w.snaptr = function () { sn.handleRequest ? sn.handleRequest.apply(sn, arguments) : sn.queue.push(arguments); }; sn.queue = [];
      load('https://sc-static.net/scevent.min.js'); w.snaptr('init', px.snapchat); w.snaptr('track', 'PAGE_VIEW'); }
    if (px.x) { var xq = w.twq = function () { xq.exe ? xq.exe.apply(xq, arguments) : xq.queue.push(arguments); }; xq.version = '1.1'; xq.queue = [];
      load('https://static.ads-twitter.com/uwt.js'); w.twq('config', px.x); }
    if (px.linkedin) { w._linkedin_partner_id = px.linkedin; w._linkedin_data_partner_ids = (w._linkedin_data_partner_ids || []).concat(px.linkedin); load('https://snap.licdn.com/li.lms-analytics/insight.min.js'); }
  }
  d.addEventListener('nx:lead', function () {
    if (w.gtag) w.gtag('event', 'generate_lead');
    if (w.fbq) w.fbq('track', 'Lead');
    if (w.ttq && w.ttq.track) w.ttq.track('SubmitForm');
    if (w.snaptr) w.snaptr('track', 'SIGN_UP');
  });

  // ---- banner ----
  var bar = null;
  function decide(v) {
    d.cookie = 'nx_consent=' + v + '; Max-Age=' + (180 * 86400) + '; Path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
    if (bar) { bar.remove(); bar = null; }
    if (w.gtag && (px.gtm || px.ga4)) w.gtag('consent', 'update', v === '1' ? GRANT : G);
    if (v === '1') startAds();
  }
  function show() {
    if (bar) return;
    if (!d.querySelector('link[href^="/assets/css/nx-consent.css"]')) { var l = d.createElement('link'); l.rel = 'stylesheet'; l.href = '/assets/css/nx-consent.css?v=1'; d.head.appendChild(l); }
    bar = d.createElement('div'); bar.className = 'nx-consent'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', EN ? 'Cookie consent' : 'الموافقة على ملفات الارتباط');
    var p = d.createElement('p');
    p.appendChild(d.createTextNode(EN ? 'We use analytics and advertising cookies to understand how the site is used and to measure our ads. The site works either way. '
      : 'نستخدم ملفات ارتباط تحليلية وإعلانية لنفهم كيف يُستخدم الموقع ونقيس إعلاناتنا. الموقع يعمل في الحالتين. '));
    var a = d.createElement('a'); a.href = EN ? '/en/legal/privacy/' : '/ar/legal/privacy/'; a.textContent = EN ? 'Privacy policy' : 'سياسة الخصوصية'; p.appendChild(a);
    var yes = d.createElement('button'); yes.type = 'button'; yes.className = 'nx-consent-yes'; yes.textContent = EN ? 'Accept' : 'موافق';
    var no = d.createElement('button'); no.type = 'button'; no.className = 'nx-consent-no'; no.textContent = EN ? 'Decline' : 'رفض';
    yes.addEventListener('click', function () { decide('1'); }); no.addEventListener('click', function () { decide('0'); });
    var row = d.createElement('div'); row.className = 'nx-consent-row'; row.appendChild(yes); row.appendChild(no);
    bar.appendChild(p); bar.appendChild(row); d.body.appendChild(bar);
  }
  // any element with [data-nx-consent] (e.g. a footer link) reopens the choice
  d.addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('[data-nx-consent]'); if (t) { e.preventDefault(); show(); } });
  w.nxConsent = { open: show };
  if (choice === '1') startAds();
  else if (choice !== '0') show();
})();
