/* NX Campaign Engine — minimal client script (Spec §17: minimal JS).
   Sticky mobile CTA, section reveal, and the first-party tracking beacon (Spec §39):
   page view + CTA clicks to /t/e on the same origin. Nothing here is needed to read
   the page; previews never send events. */
(function () {
  'use strict';
  // ---- visit context for request forms (owner 6.50): pages seen this session and time on each,
  // kept in sessionStorage (tab only, never a cookie) and sent only with a form the visitor submits.
  // Skipped when the visitor opted out of tracking (nx_track=0) or sends Global Privacy Control.
  if (!window.NXJourney) (function () {
    var off = /(?:^|;\s*)nx_track=0/.test(document.cookie) || navigator.globalPrivacyControl === true;
    var K = 'nx_j', j = null, t0 = Date.now(), active = 0, vis = !document.hidden;
    function load() { try { return JSON.parse(sessionStorage.getItem(K) || 'null'); } catch (e) { return null; } }
    function save() { try { sessionStorage.setItem(K, JSON.stringify(j)); } catch (e) {} }
    if (!off) {
      j = load() || { s: Date.now(), ref: document.referrer || '', land: location.pathname + location.search, p: [] };
      j.p.push({ u: location.pathname, t: (document.title || '').slice(0, 120), at: Date.now(), s: 0 });
      if (j.p.length > 30) j.p = j.p.slice(-30);
      save();
    }
    function tick() { if (vis) active += Date.now() - t0; t0 = Date.now(); if (j) { j.p[j.p.length - 1].s = Math.round(active / 1000); save(); } }
    document.addEventListener('visibilitychange', function () { tick(); vis = !document.hidden; });
    window.addEventListener('pagehide', tick);
    setInterval(tick, 15000);
    window.NXJourney = function () {
      var scr = window.screen || {};
      var c = { lang: navigator.language || '', tz: (Intl.DateTimeFormat().resolvedOptions() || {}).timeZone || '', screen: (scr.width || 0) + 'x' + (scr.height || 0),
        viewport: window.innerWidth + 'x' + window.innerHeight, touch: ('ontouchstart' in window) || navigator.maxTouchPoints > 0,
        ua: navigator.userAgent || '', mobile: !!(navigator.userAgentData && navigator.userAgentData.mobile) };
      if (j) { tick(); c.started = j.s; c.referrer = j.ref.slice(0, 300); c.landing = j.land.slice(0, 300); c.pages = j.p.map(function (x) { return { u: x.u, t: x.t, at: x.at, s: x.s }; }); }
      return c;
    };
  })();

  // ---- last CTA before a form (measurement pass, 2026-12-24): remember the last
  // data-lp-cta clicked on this page (tab session only, same opt-out as the journey)
  // and hand it to lead forms as _cta, so a request records which CTA produced it.
  // The form's own submit button never overwrites it.
  var ctaOff = /(?:^|;\s*)nx_track=0/.test(document.cookie) || navigator.globalPrivacyControl === true;
  function lastCta() {
    if (ctaOff) return '';
    try { var c = JSON.parse(sessionStorage.getItem('nx_cta') || 'null'); return c && c.path === location.pathname ? String(c.cta || '') : ''; } catch (e) { return ''; }
  }
  if (!ctaOff) document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('[data-lp-cta]') : null;
    if (!a) return;
    var cta = a.getAttribute('data-lp-cta') || '';
    if (!cta || cta === 'form_submit') return;
    try { sessionStorage.setItem('nx_cta', JSON.stringify({ cta: cta.slice(0, 80), path: location.pathname })); } catch (e) {}
    document.querySelectorAll('form[data-lp-form] [name=_cta]').forEach(function (i) { i.value = cta.slice(0, 80); });
  }, true);

  // ---- deferred video posters: data-poster becomes poster only near the viewport,
  // so below-fold videos cost nothing on load (poster attributes download eagerly).
  var posterVids = document.querySelectorAll('video[data-poster]');
  if (posterVids.length && 'IntersectionObserver' in window) {
    var pio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var v = e.target; pio.unobserve(v);
        if (!v.poster) v.poster = v.getAttribute('data-poster') || '';
      });
    }, { rootMargin: '800px 0px' });
    posterVids.forEach(function (v) { pio.observe(v); });
  } else posterVids.forEach(function (v) { v.poster = v.getAttribute('data-poster') || ''; });

  var sticky = document.querySelector('.lp-sticky');
  if (sticky) {
    var hero = document.querySelector('.lp-s-hero');
    var forms = Array.prototype.slice.call(document.querySelectorAll('.lp-s-lead_form'));
    var onScroll = function () {
      var past = hero ? hero.getBoundingClientRect().bottom < 0 : window.scrollY > 400;
      // the bar steps aside while a form is on screen, so it never covers the form's buttons (owner 6.72)
      var atForm = forms.some(function (f) { var r = f.getBoundingClientRect(); return r.top < window.innerHeight && r.bottom > 0; });
      sticky.classList.toggle('is-on', past && !atForm);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
  if ('IntersectionObserver' in window && document.body.classList.contains('lp-anim')) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('lp-in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -10% 0px' });
    document.querySelectorAll('.lp-s:not(.lp-s-hero)').forEach(function (s) { io.observe(s); });
  }

  // ---- lead forms (Spec §45): conditional fields, steps, inline submit ----
  var isPreview = location.pathname.indexOf('/_preview/') !== -1;

  // ---- campaign page motion & interaction (page.css, owner 6.18). Content is readable without it. ----
  var B = document.body;
  var RM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var MOTION = B.classList.contains('lpx') && B.classList.contains('lp-anim') && !RM;
  var top = document.querySelector('.lpx .lp-top'), prog = document.querySelector('.lpx-progress');
  if (B.classList.contains('lpx')) {
    var tickScroll = function () {
      var y = window.scrollY, h = document.documentElement;
      if (top) top.classList.toggle('is-solid', y > 24);
      if (prog) prog.style.setProperty('--p', Math.min(1, y / Math.max(1, h.scrollHeight - window.innerHeight)).toFixed(4));
    };
    window.addEventListener('scroll', tickScroll, { passive: true }); tickScroll();
  }
  if (MOTION && 'IntersectionObserver' in window) {
    B.classList.add('lpx-js');
    var sel = '.lp-s:not(.lp-s-hero) .lp-head, .lp-item, .lp-steps > li, .lp-obj, .lp-faq-i, .lp-duo > div, .lpx-tabs, .lpx-quiz, .lpx-count > *, .lp-cta, .lp-form-box > *, .lpx-flow-grid > *, .lp-demo, .lpx-partner-in, .lp-table-wrap, .lp-plan, .lp-offer, .lp-wa, .lp-quote';
    var vh = window.innerHeight;
    var rio = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); rio.unobserve(e.target); } });
    }, { rootMargin: '0px 0px 18% 0px', threshold: 0.01 });
    // Anchor jumps land instantly: reveal the target at once, never faded on arrival.
    var revealNow = function (root) {
      if (!root) return;
      var els = root.classList && root.classList.contains('lpx-rv') ? [root] : [];
      if (root.querySelectorAll) els = els.concat(Array.prototype.slice.call(root.querySelectorAll('.lpx-rv')));
      els.forEach(function (el) { el.classList.add('lpx-instant', 'is-in'); rio.unobserve(el); });
    };
    var revealHash = function () {
      if (!location.hash || location.hash.length < 2) return;
      var t = null;
      try { t = document.querySelector(location.hash); } catch (e) { /* not a selector */ }
      revealNow(t);
    };
    document.addEventListener('click', function (ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest('a[href^="#"]') : null;
      if (!a) return;
      var id = a.getAttribute('href');
      if (!id || id.length < 2) return;
      var t = null;
      try { t = document.querySelector(id); } catch (e) { /* not a selector */ }
      revealNow(t);
    }, true);
    window.addEventListener('hashchange', revealHash);
    document.querySelectorAll(sel).forEach(function (el) {
      if (el.getBoundingClientRect().top < vh) return;            // above the fold: never hidden
      var sib = el.parentNode ? Array.prototype.indexOf.call(el.parentNode.children, el) : 0;
      el.style.setProperty('--i', Math.min(sib, 6)); el.classList.add('lpx-rv'); rio.observe(el);
    });
    revealHash();
    // cursor spotlight on cards
    document.addEventListener('pointermove', function (ev) {
      var c = ev.target && ev.target.closest ? ev.target.closest('.lp-item') : null;
      if (!c) return;
      var r = c.getBoundingClientRect();
      c.style.setProperty('--mx', (ev.clientX - r.left) + 'px'); c.style.setProperty('--my', (ev.clientY - r.top) + 'px');
    }, { passive: true });
    // gentle 3D tilt of the hero visual
    var hm = document.querySelector('.lp-hero-cinematic .lp-hero-media');
    if (hm && window.matchMedia('(pointer: fine)').matches) {
      var hs = hm.closest('.lp-s-hero');
      hs.addEventListener('pointermove', function (ev) {
        var r = hs.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width - 0.5, y = (ev.clientY - r.top) / r.height - 0.5;
        hm.style.transform = 'rotateY(' + (x * 7).toFixed(2) + 'deg) rotateX(' + (-y * 6).toFixed(2) + 'deg)';
      });
      hs.addEventListener('pointerleave', function () { hm.style.transform = ''; });
      hm.style.transition = 'transform .6s cubic-bezier(.2,.7,.1,1)';
    }
  }
  // MacBook Scroll (owner 6.166): each laptop lid opens and grows with the scroll.
  // Writes only --mac-p (0..1) per laptop; page.css owns the transform. Off entirely
  // when motion is off or reduced: the server-rendered laptop stays open and static.
  var macs = document.querySelectorAll('[data-lpx-mac]');
  if (macs.length && MOTION) {
    B.classList.add('lpx-js');
    var macTicking = false;
    var macUpdate = function () {
      macTicking = false;
      var vh = window.innerHeight || 1;
      macs.forEach(function (mac) {
        var item = mac.closest ? (mac.closest('.lpx-mac-item') || mac) : mac;
        var r = item.getBoundingClientRect();
        var start = vh * 0.82, travel = Math.max(1, r.height - vh * 0.18);
        var p = Math.min(1, Math.max(0, (start - r.top) / travel));
        // ease the last stretch so the lid settles instead of snapping open
        p = p * p * (3 - 2 * p);
        mac.style.setProperty('--mac-p', p.toFixed(4));
      });
    };
    var macQueue = function () { if (!macTicking) { macTicking = true; window.requestAnimationFrame(macUpdate); } };
    window.addEventListener('scroll', macQueue, { passive: true });
    window.addEventListener('resize', macQueue, { passive: true });
    macUpdate();
  }
  // muted motion videos play only while visible
  var vids = document.querySelectorAll('video[data-lpx-autoplay]');
  if (vids.length && 'IntersectionObserver' in window && !RM) {
    var vio = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { if (e.target.closest && e.target.closest('[data-lpx-herovid].is-open')) return; var p = e.target.play(); if (p && p.catch) p.catch(function () {}); } else if (!(e.target.closest && e.target.closest('[data-lpx-herovid].is-open'))) e.target.pause(); }); }, { threshold: 0.25 });
    vids.forEach(function (v) { v.muted = true; vio.observe(v); });
  } else vids.forEach(function (v) { v.setAttribute('controls', ''); });
  // live countdown to a real, sourced date
  // Text form for the opt-in inline phrase (owner 6.168); same formatter as components/motion.js.
  function countText(ms, lang) {
    var t = Math.max(0, Math.floor(ms / 1000));
    var v = [Math.floor(t / 86400), Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60, t % 60];
    if (lang === 'en') {
      var u = ['day', 'hour', 'minute', 'second'], parts = [];
      v.forEach(function (n, i) { if (n) parts.push(n + ' ' + u[i] + (n === 1 ? '' : 's')); });
      return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : (parts[0] || '0 seconds');
    }
    var ar = function (n, one, two, few, many) { return n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? n + ' ' + few : n + ' ' + many; };
    var ps = [
      v[0] ? ar(v[0], 'يوم واحد', 'يومان', 'أيام', 'يوم') : '',
      v[1] ? ar(v[1], 'ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة') : '',
      v[2] ? ar(v[2], 'دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة') : '',
      v[3] ? ar(v[3], 'ثانية واحدة', 'ثانيتان', 'ثوانٍ', 'ثانية') : ''
    ].filter(Boolean);
    return ps.length ? ps.join(' و') : '0 ثانية';
  }
  document.querySelectorAll('[data-lpx-count]').forEach(function (box) {
    var t = Date.parse(box.getAttribute('data-lpx-count')); var cells = box.querySelectorAll('[data-u]');
    var phrase = box.querySelector('[data-count-inline]'), txt = box.querySelector('[data-lpx-count-text]');
    function upd() {
      var ms = Math.max(0, t - Date.now());
      var v = [Math.floor(ms / 864e5), Math.floor(ms / 36e5) % 24, Math.floor(ms / 6e4) % 60, Math.floor(ms / 1e3) % 60];
      cells.forEach(function (c, i) { var n = (v[i] < 10 ? '0' : '') + v[i]; if (c.textContent !== n) { c.textContent = n; if (MOTION) { c.classList.remove('is-tick'); void c.offsetWidth; c.classList.add('is-tick'); } } });
      if (txt && ms) txt.textContent = countText(ms, txt.getAttribute('data-lang') || 'ar');
      if (!ms) {
        box.classList.add('is-done');
        if (phrase) { // the phrase itself becomes the clear ended state; the clock rests at zero
          phrase.classList.add('is-done');
          phrase.textContent = box.getAttribute('data-done') || ((txt && txt.getAttribute('data-lang') === 'en') ? 'The offer has ended' : 'انتهى العرض');
        } else if (box.getAttribute('data-done')) { var cl = box.querySelector('.lpx-count-clock'); if (cl) cl.textContent = box.getAttribute('data-done'); }
        clearInterval(iv);
      }
    }
    var iv = setInterval(upd, 1000); upd();
  });
  // accessible tabs with a sliding indicator
  document.querySelectorAll('[data-lpx-tabs]').forEach(function (w) {
    w.classList.add('is-js');
    var tabs = Array.prototype.slice.call(w.querySelectorAll('[role=tab]')), ink = w.querySelector('.lpx-tab-ink');
    function place(b) { if (!ink) return; ink.style.width = b.offsetWidth + 'px'; ink.style.left = b.offsetLeft + 'px';
      var l = b.parentNode; if (l.scrollWidth > l.clientWidth && l.scrollTo) l.scrollTo({ left: Math.max(0, b.offsetLeft - 16), behavior: 'smooth' }); }
    function sel(i, focus) {
      tabs.forEach(function (b, n) { var on = n === i; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1;
        var p = document.getElementById(b.getAttribute('aria-controls')); if (p) p.classList.toggle('is-on', on); });
      place(tabs[i]); if (focus) tabs[i].focus();
    }
    tabs.forEach(function (b, i) {
      b.addEventListener('click', function () { sel(i); });
      b.addEventListener('keydown', function (e) {
        var rtl = document.documentElement.dir === 'rtl', k = e.key, d = 0;
        if (k === 'ArrowRight') d = rtl ? -1 : 1; else if (k === 'ArrowLeft') d = rtl ? 1 : -1; else if (k === 'Home') { sel(0, 1); e.preventDefault(); return; } else if (k === 'End') { sel(tabs.length - 1, 1); e.preventDefault(); return; }
        if (d) { e.preventDefault(); sel((i + d + tabs.length) % tabs.length, 1); }
      });
    });
    var start = tabs.findIndex ? tabs.findIndex(function (b) { return b.getAttribute('aria-selected') === 'true'; }) : 0;
    requestAnimationFrame(function () { sel(Math.max(0, start)); });
    window.addEventListener('resize', function () { var cur = tabs.filter(function (b) { return b.getAttribute('aria-selected') === 'true'; })[0]; if (cur) place(cur); });
  });
  // featured offers carousel on /landing: scroll-snap track with arrows and dots.
  // Works in RTL and LTR by measuring physical edges; swipe and keyboard scrolling are native.
  document.querySelectorAll('[data-lpx-feat]').forEach(function (box) {
    var track = box.querySelector('.lpx-feat-track');
    var cards = Array.prototype.slice.call(track.querySelectorAll('.lpx-hcard'));
    if (cards.length < 2) return;
    box.classList.add('is-js');
    var prev = box.querySelector('[data-feat-prev]'), next = box.querySelector('[data-feat-next]');
    var dots = Array.prototype.slice.call(box.querySelectorAll('[data-feat-dot]'));
    var rtl = document.documentElement.dir === 'rtl';
    function startDelta(card) { // distance from the track's inline-start edge to the card's
      var t = track.getBoundingClientRect(), c = card.getBoundingClientRect();
      return rtl ? t.right - c.right : c.left - t.left;
    }
    function current() {
      var best = 0, bestD = Infinity;
      cards.forEach(function (c, i) { var d = Math.abs(startDelta(c)); if (d < bestD) { bestD = d; best = i; } });
      return best;
    }
    function goTo(i) {
      i = Math.max(0, Math.min(cards.length - 1, i));
      track.scrollBy({ left: rtl ? -startDelta(cards[i]) : startDelta(cards[i]), behavior: RM ? 'auto' : 'smooth' });
    }
    function sync() {
      box.classList.toggle('is-js', track.scrollWidth > track.clientWidth + 2); // no arrows/dots when all cards fit
      var i = current(), t = track.getBoundingClientRect(), last = cards[cards.length - 1].getBoundingClientRect();
      var endVisible = rtl ? last.left >= t.left - 2 : last.right <= t.right + 2;
      if (prev) prev.disabled = i === 0;
      if (next) next.disabled = endVisible;
      dots.forEach(function (d, n) {
        d.classList.toggle('is-on', n === i);
        if (n === i) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current');
      });
    }
    if (prev) prev.addEventListener('click', function () { goTo(current() - 1); });
    if (next) next.addEventListener('click', function () { goTo(current() + 1); });
    dots.forEach(function (d, i) { d.addEventListener('click', function () { goTo(i); }); });
    var ticking = false;
    track.addEventListener('scroll', function () {
      if (ticking) return; ticking = true;
      requestAnimationFrame(function () { ticking = false; sync(); });
    }, { passive: true });
    window.addEventListener('resize', sync);
    sync();
  });
  // qualifier quiz: one question at a time, points add up, best matching outcome shown
  // referral simulator (/affiliate): who gets the referral, from the live window in data-days
  document.querySelectorAll('[data-lpx-sim]').forEach(function (box) {
    var days = parseInt(box.getAttribute('data-days'), 10) || 90, max = parseInt(box.getAttribute('data-max'), 10) || 180;
    var range = box.querySelector('input[type=range]'), out = box.querySelector('output');
    var res = box.querySelectorAll('[data-state]');
    function update() {
      var d = parseInt(range.value, 10) || 1;
      var other = (box.querySelector('input[name=lpx-sim-other]:checked') || {}).value === '1';
      var st = other ? 'first' : (d <= days ? 'ok' : 'late');
      out.textContent = d;
      box.style.setProperty('--pos', (d / max * 100).toFixed(2) + '%');
      box.setAttribute('data-state', st);
      for (var i = 0; i < res.length; i++) res[i].hidden = res[i].getAttribute('data-state') !== st;
    }
    range.addEventListener('input', update);
    box.querySelectorAll('input[name=lpx-sim-other]').forEach(function (r) { r.addEventListener('change', update); });
    update();
  });
  document.querySelectorAll('[data-lpx-quiz]').forEach(function (q) {
    q.classList.add('is-js');
    var qs = Array.prototype.slice.call(q.querySelectorAll('.lpx-q')), outs = Array.prototype.slice.call(q.querySelectorAll('.lpx-out')), bar = q.querySelector('.lpx-quiz-bar');
    var cur = 0;
    function show() { qs.forEach(function (x, n) { x.classList.toggle('is-on', n === cur); }); if (bar) bar.style.setProperty('--qp', (cur / qs.length * 100) + '%'); }
    q.addEventListener('change', function (e) {
      if (!e.target || e.target.type !== 'radio') return;
      setTimeout(function () {
        if (cur < qs.length - 1) { cur++; show(); var f = qs[cur].querySelector('input'); if (f) f.focus({ preventScroll: true }); return; }
        var score = 0; q.querySelectorAll('input[type=radio]:checked').forEach(function (r) { score += parseInt(r.value, 10) || 0; });
        var hit = outs.filter(function (o) { return score >= parseInt(o.getAttribute('data-min'), 10); })[0] || outs[outs.length - 1];
        outs.forEach(function (o) { o.hidden = o !== hit; }); q.classList.add('is-done');
        if (bar) bar.style.setProperty('--qp', '100%');
        if (window.fetch && !isPreview) { try { fetch('/t/e', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'cta_click', action: 'quiz_result', goal: 'learn_more', cta: (hit.querySelector('h3') || {}).textContent ? hit.querySelector('h3').textContent.slice(0, 40) : 'quiz', page_id: parseInt(B.getAttribute('data-lp-page') || '', 10) || null, path: location.pathname }) }).catch(function () {}); } catch (err) {} }
        var h = hit.querySelector('h3'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
      }, 260);
    });
    q.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('[data-lpx-restart]')) return;
      q.querySelectorAll('input[type=radio]').forEach(function (r) { r.checked = false; });
      outs.forEach(function (o) { o.hidden = true; }); q.classList.remove('is-done'); cur = 0; show();
    });
    show();
  });
  // Carry what the visitor already told us (path picker, quiz) into the page's forms (owner 6.70).
  function prefill(map) {
    if (!map) return; try { map = typeof map === 'string' ? JSON.parse(map) : map; } catch (e) { return; }
    document.querySelectorAll('form[data-lp-form]').forEach(function (form) {
      Object.keys(map).forEach(function (k) {
        if (!/^[a-z][a-z0-9_]{0,39}$/.test(k)) return;
        var v = String(map[k]); var els = form.querySelectorAll('[name="' + k + '"]');
        els.forEach(function (el) {
          if (el.type === 'radio' || el.type === 'checkbox') { if (el.value === v) el.checked = true; }
          else if (el.tagName === 'SELECT') { if ([].some.call(el.options, function (op) { return op.value === v; })) el.value = v; }
          else if (!el.value) el.value = v;
        });
        if (els.length) { var w = form.querySelector('.lp-field[data-field="' + k + '"]'); if (w) w.classList.add('is-prefilled'); }
      });
      form.dispatchEvent(new Event('change'));
    });
  }
  // Path picker: the visitor says where they stand; sections for the other path step aside.
  document.querySelectorAll('[data-lpx-path]').forEach(function (box) {
    var btns = Array.prototype.slice.call(box.querySelectorAll('[data-hide]'));
    var all = []; btns.forEach(function (b) { b.getAttribute('data-hide').split(' ').forEach(function (id) { if (id && all.indexOf(id) < 0) all.push(id); }); });
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        var hide = b.getAttribute('data-hide').split(' ');
        all.forEach(function (id) { var sec = document.getElementById(id); if (sec) sec.classList.toggle('lpx-path-off', hide.indexOf(id) >= 0); });
        btns.forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
        box.classList.add('is-chosen');
        prefill(b.getAttribute('data-prefill'));
        var note = box.querySelector('[data-path-note]'); if (note) { note.textContent = b.getAttribute('data-note') || ''; note.hidden = !note.textContent; }
        // Land on the first section of the chosen path (one another choice would hide), not just the next one.
        var nxt = null;
        all.forEach(function (id) { if (hide.indexOf(id) >= 0) return; var sec = document.getElementById(id);
          if (sec && sec.offsetParent !== null && (!nxt || (nxt.compareDocumentPosition(sec) & 2))) nxt = sec; });
        if (!nxt) { nxt = box.closest('section'); nxt = nxt && nxt.nextElementSibling;
          while (nxt && (nxt.classList.contains('lpx-path-off') || nxt.offsetParent === null)) nxt = nxt.nextElementSibling; }
        if (nxt) setTimeout(function () {
          var hd = document.querySelector('.lpx-nav, header'); var off = hd && getComputedStyle(hd).position === 'fixed' ? hd.offsetHeight + 8 : 8;
          window.scrollTo({ top: nxt.getBoundingClientRect().top + window.pageYOffset - off, behavior: RM ? 'auto' : 'smooth' });
        }, 380);
        if (window.fetch && !isPreview) { try { fetch('/t/e', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'cta_click', action: 'path_choice', goal: 'learn_more', cta: (b.querySelector('b') || b).textContent.trim().slice(0, 40), page_id: parseInt(B.getAttribute('data-lp-page') || '', 10) || null, path: location.pathname }) }).catch(function () {}); } catch (err) {} }
      });
    });
  });
  // Quiz answers that map to form fields are carried into the form when the result shows.
  document.querySelectorAll('[data-lpx-quiz]').forEach(function (q) {
    q.addEventListener('change', function (e) { if (e.target && e.target.getAttribute('data-prefill')) prefill(e.target.getAttribute('data-prefill')); });
  });
  // Hero AI assistant: one event at a time, typed in, then the next (owner 6.70).
  document.querySelectorAll('[data-lpx-agent]').forEach(function (ag) {
    var evs = Array.prototype.slice.call(ag.querySelectorAll('.lpx-agent-ev'));
    if (evs.length < 2 || RM) return;
    var i = 0, timer = null;
    function type(el, txt, k) { if (k > txt.length) return; el.textContent = txt.slice(0, k); timer = setTimeout(function () { type(el, txt, k + 1); }, 26); }
    function next() {
      var cur = evs[i]; cur.classList.add('is-out');
      setTimeout(function () {
        cur.classList.remove('is-on', 'is-out'); cur.hidden = true;
        i = (i + 1) % evs.length; var n = evs[i]; n.hidden = false; void n.offsetWidth; n.classList.add('is-on');
        var tx = n.querySelector('.lpx-agent-tx'); clearTimeout(timer); type(tx, tx.getAttribute('data-text') || tx.textContent, 0);
      }, 320);
    }
    var iv = null;
    function run(on) { clearInterval(iv); if (on) iv = setInterval(next, 3600); }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { run(es[0].isIntersecting && !document.hidden); }, { threshold: 0.2 }).observe(ag); else run(true);
    document.addEventListener('visibilitychange', function () { if (document.hidden) run(false); else run(true); });
  });
  // Hero film (owner 6.102): play circle expands the stage and plays with sound; close/Esc returns
  // to the muted looping preview. Autoplay observer above must not fight the open state.
  document.querySelectorAll('[data-lpx-herovid]').forEach(function (box) {
    var v = box.querySelector('video'), play = box.querySelector('[data-lpx-herovid-play]'), close = box.querySelector('[data-lpx-herovid-close]');
    if (!v || !play) return;
    function open() {
      box.classList.add('is-open'); if (close) close.hidden = false;
      v.muted = false; v.controls = true; v.loop = false;
      try { v.currentTime = 0; } catch (e) {}
      var p = v.play(); if (p && p.catch) p.catch(function () {});
      if (close) close.focus();
    }
    function shut() {
      box.classList.remove('is-open'); if (close) close.hidden = true;
      v.pause(); v.controls = false; v.muted = true; v.loop = true;
      if (!RM) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
      play.focus();
    }
    play.addEventListener('click', open);
    if (close) close.addEventListener('click', shut);
    box.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box.classList.contains('is-open')) shut(); });
    v.addEventListener('ended', function () { if (box.classList.contains('is-open')) shut(); });
  });
  // Demo video preview: muted with captions while on screen; "play with sound" restarts it with sound.
  document.querySelectorAll('[data-lpx-vprev]').forEach(function (box) {
    var v = box.querySelector('video'), snd = box.querySelector('[data-lpx-sound]'), live = false;
    snd.addEventListener('click', function () {
      live = true; box.classList.add('is-live'); v.muted = false; v.controls = true; v.loop = false;
      try { v.currentTime = 0; } catch (e) {} var p = v.play(); if (p && p.catch) p.catch(function () {});
      if (window.fetch && !isPreview) { try { fetch('/t/e', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'cta_click', action: 'video_sound', goal: 'learn_more', cta: (v.getAttribute('title') || 'video').slice(0, 40), page_id: parseInt(B.getAttribute('data-lp-page') || '', 10) || null, path: location.pathname }) }).catch(function () {}); } catch (err) {} }
    });
    if (RM || !('IntersectionObserver' in window)) { v.controls = true; return; }
    v.loop = true;
    new IntersectionObserver(function (es) {
      var e = es[0];
      if (e.isIntersecting) { if (!live) { v.preload = 'auto'; var p = v.play(); if (p && p.catch) p.catch(function () {}); } }
      else if (!v.paused) v.pause();
    }, { threshold: 0.45 }).observe(v);
  });
  // Before / after switch
  document.querySelectorAll('[data-lpx-flip]').forEach(function (f) {
    f.classList.add('is-js');
    var bs = f.querySelectorAll('[data-side]');
    function set(side) { f.setAttribute('data-side', side); f.querySelectorAll('button[data-side]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-side') === side); }); }
    f.querySelectorAll('button[data-side]').forEach(function (b) { b.addEventListener('click', function () { set(b.getAttribute('data-side')); }); });
    set('before');
    if (MOTION && 'IntersectionObserver' in window) {                // shows "before" first, then flips once to "after"
      var once = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { once.disconnect(); setTimeout(function () { set('after'); }, 1400); } }, { threshold: 0.6 });
      once.observe(f);
    } else set('after');
  });
  // Story circles and full-screen story player (owner 6.73)

  // interactive code simulation (owner 6.101): sector-page state machine. Scenes cycle,
  // rows light in sequence, fields type, metrics count up, log streams, toast lands.
  document.querySelectorAll('[data-lpx-sim2]').forEach(function (box) {
    var scenes = Array.prototype.slice.call(box.querySelectorAll('[data-st]'));
    var dots = Array.prototype.slice.call(box.querySelectorAll('[data-go]'));
    var timers = [], cur = -1, cycle = null;
    function clear() { timers.forEach(clearTimeout); timers = []; }
    function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
    function enter(sc) {
      sc.querySelectorAll('[data-row]').forEach(function (r, i) { r.classList.remove('on'); if (RM) r.classList.add('on'); else later(function () { r.classList.add('on'); }, 350 + i * 650); });
      sc.querySelectorAll('[data-type]').forEach(function (el) {
        var txt = el.getAttribute('data-type'); if (RM) { el.textContent = txt; return; }
        el.textContent = ''; var i = 0;
        later(function () { var h = setInterval(function () { el.textContent = txt.slice(0, ++i); if (i >= txt.length) clearInterval(h); }, 42); timers.push(h); }, 250);
      });
      sc.querySelectorAll('[data-count]').forEach(function (el) {
        var to = parseFloat(el.getAttribute('data-count')), d = +(el.getAttribute('data-dec') || 0), suf = el.getAttribute('data-suf') || '';
        var fmt = function (n) { return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) + suf; };
        if (RM) { el.textContent = fmt(to); return; }
        var t0 = null; (function step(t) { if (!t0) t0 = t; var p = Math.min(1, (t - t0) / 1400);
          el.textContent = fmt(to * (1 - Math.pow(1 - p, 3))); if (p < 1 && scenes[cur] === sc) requestAnimationFrame(step); })(performance.now());
      });
      var log = sc.querySelector('[data-log]');
      if (log) { var ev = []; try { ev = JSON.parse(log.getAttribute('data-log')); } catch (e) {}
        log.innerHTML = '';
        ev.forEach(function (line, i) { var add = function () { var div = document.createElement('div');
          div.innerHTML = '<span class="t">' + new Date().toTimeString().slice(0, 8) + '</span>' + line.replace(/[<>&"]/g, '');
          log.appendChild(div); while (log.children.length > 4) log.removeChild(log.firstChild); };
          if (RM) add(); else later(add, 500 + i * 800); }); }
      var toast = sc.querySelector('[data-toast]');
      if (toast) { toast.classList.remove('on'); if (RM) toast.classList.add('on'); else later(function () { toast.classList.add('on'); }, 2400); }
    }
    function show(n) {
      cur = n; clear();
      scenes.forEach(function (sc, k) { sc.hidden = k !== n; sc.classList.toggle('is-on', k === n); });
      dots.forEach(function (d, k) { d.classList.toggle('is-on', k === n); d.setAttribute('aria-pressed', k === n); });
      enter(scenes[n]);
      clearTimeout(cycle);
      if (!RM && scenes.length > 1) cycle = setTimeout(function () { show((n + 1) % scenes.length); }, 5600);
    }
    dots.forEach(function (d, k) { d.addEventListener('click', function () { show(k); }); });
    if ('IntersectionObserver' in window && !RM) {
      var io2 = new IntersectionObserver(function (es) { es.forEach(function (e) {
        if (e.isIntersecting) { if (cur < 0) show(0); } else { clearTimeout(cycle); }
      }); }, { threshold: 0.25 });
      io2.observe(box);
    } else show(RM ? scenes.length - 1 : 0);
  });
  document.querySelectorAll('[data-lpx-stories]').forEach(function (box) {
    var items = Array.prototype.slice.call(box.querySelectorAll('.lpx-st'));
    var seenKey = 'lpx-seen-stories';
    var seen = {}; try { seen = JSON.parse(localStorage.getItem(seenKey) || '{}') || {}; } catch (e) {}
    items.forEach(function (b) { if (seen[b.getAttribute('data-src')]) b.classList.add('is-seen'); });
    var rtl = document.documentElement.dir === 'rtl';
    var V = null, vid, bars, ttl, cta, mute, cur = -1, held = false, raf = 0;
    function track(action, label) {
      if (!window.fetch || isPreview) return;
      try { fetch('/t/e', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'cta_click', action: action, goal: 'learn_more', cta: String(label || '').slice(0, 40), page_id: parseInt(B.getAttribute('data-lp-page') || '', 10) || null, path: location.pathname }) }).catch(function () {}); } catch (e) {}
    }
    function build() {
      V = document.createElement('div'); V.className = 'lpx-sv'; V.setAttribute('role', 'dialog'); V.setAttribute('aria-modal', 'true'); V.hidden = true;
      V.innerHTML = '<div class="lpx-sv-frame"><div class="lpx-sv-bars"></div><div class="lpx-sv-top"><span class="lpx-sv-ttl"></span>' +
        '<button type="button" class="lpx-sv-mute" aria-pressed="false"></button><button type="button" class="lpx-sv-x" aria-label="' + box.getAttribute('data-close') + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
        '<video playsinline preload="auto"></video><button type="button" class="lpx-sv-tap lpx-sv-prev" tabindex="-1" aria-hidden="true"></button><button type="button" class="lpx-sv-tap lpx-sv-next" tabindex="-1" aria-hidden="true"></button>' +
        '<a class="lpx-sv-cta btn btn-primary" href="#"></a></div>';
      document.body.appendChild(V);
      vid = V.querySelector('video'); bars = V.querySelector('.lpx-sv-bars'); ttl = V.querySelector('.lpx-sv-ttl'); cta = V.querySelector('.lpx-sv-cta'); mute = V.querySelector('.lpx-sv-mute');
      items.forEach(function () { var i = document.createElement('i'); i.appendChild(document.createElement('b')); bars.appendChild(i); });
      var setMute = function () { mute.setAttribute('aria-pressed', String(vid.muted)); mute.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/>' + (vid.muted ? '<path d="M17 9l4 6M21 9l-4 6"/>' : '<path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>') + '</svg><span class="lp-sr">' + box.getAttribute('data-sound') + '</span>'; };
      mute.addEventListener('click', function (e) { e.stopPropagation(); vid.muted = !vid.muted; setMute(); });
      setMute();
      V.querySelector('.lpx-sv-x').addEventListener('click', close);
      V.querySelector('.lpx-sv-prev').addEventListener('click', function () { go(cur - 1); });
      V.querySelector('.lpx-sv-next').addEventListener('click', function () { go(cur + 1); });
      vid.addEventListener('ended', function () { go(cur + 1); });
      // hold to pause, swipe down to close
      var y0 = null;
      V.addEventListener('pointerdown', function (e) { if (e.target.closest('a,.lpx-sv-top')) return; y0 = e.clientY; held = true; setTimeout(function () { if (held) vid.pause(); }, 180); });
      V.addEventListener('pointerup', function (e) { var dy = y0 == null ? 0 : e.clientY - y0; held = false; y0 = null; if (dy > 90) { close(); return; } if (vid.paused && !vid.ended) { var pp = vid.play(); if (pp && pp.catch) pp.catch(function () {}); } });
      V.addEventListener('click', function (e) { if (e.target === V) close(); });
      document.addEventListener('keydown', function (e) { if (V.hidden) return; if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') go(cur + (rtl ? 1 : -1)); else if (e.key === 'ArrowRight') go(cur + (rtl ? -1 : 1)); });
      cta.addEventListener('click', function () {
        var b = items[cur]; var pf = b && b.getAttribute('data-prefill'); track('story_cta', b && b.getAttribute('data-label'));
        close(); if (pf) setTimeout(function () { prefill(pf); }, 50);
      });
    }
    function tick() {
      if (V.hidden) return;
      var d = vid.duration || 0, p = d ? Math.min(1, vid.currentTime / d) : 0;
      Array.prototype.forEach.call(bars.children, function (el, n) { el.firstChild.style.width = (n < cur ? 100 : n === cur ? p * 100 : 0) + '%'; });
      raf = requestAnimationFrame(tick);
    }
    function go(i) {
      if (i < 0) i = 0;
      if (i >= items.length) { close(); return; }
      cur = i; var b = items[i];
      vid.src = b.getAttribute('data-src'); if (b.getAttribute('data-poster')) vid.poster = b.getAttribute('data-poster');
      ttl.textContent = b.getAttribute('data-title'); cta.textContent = b.getAttribute('data-cta'); cta.href = b.getAttribute('data-href');
      var p = vid.play(); if (p && p.catch) p.catch(function () { vid.muted = true; mute.setAttribute('aria-pressed', 'true'); var q = vid.play(); if (q && q.catch) q.catch(function () {}); });
      b.classList.add('is-seen'); seen[b.getAttribute('data-src')] = 1; try { localStorage.setItem(seenKey, JSON.stringify(seen)); } catch (e) {}
      track('story_view', b.getAttribute('data-label'));
    }
    var lastFocus = null;
    function open(i) { if (!V) build(); lastFocus = document.activeElement; V.hidden = false; document.documentElement.classList.add('lpx-sv-open'); go(i); cancelAnimationFrame(raf); tick(); V.querySelector('.lpx-sv-x').focus({ preventScroll: true }); }
    function close() { if (!V || V.hidden) return; vid.pause(); V.hidden = true; document.documentElement.classList.remove('lpx-sv-open'); cancelAnimationFrame(raf); if (lastFocus) lastFocus.focus({ preventScroll: true }); }
    items.forEach(function (b, i) { b.addEventListener('click', function () { open(i); }); });
  });
  var started = Date.now();
  function fieldValue(form, key) {
    var els = form.querySelectorAll('[name="' + key + '"]');
    for (var i = 0; i < els.length; i++) {
      var e = els[i];
      if ((e.type === 'radio' || e.type === 'checkbox')) { if (e.checked) return e.value; } else return e.value;
    }
    return '';
  }
  function applyConditions(form) {
    form.querySelectorAll('[data-show-if]').forEach(function (w) {
      var on = fieldValue(form, w.getAttribute('data-show-if')) === w.getAttribute('data-show-equals');
      w.hidden = !on;
      w.querySelectorAll('input,select,textarea').forEach(function (i) { i.disabled = !on; });
    });
  }
  // Multi-step form (owner 6.72): a progress header ("الخطوة 1 من 3" + bar) at the top of the card and one
  // button row at the bottom (back + next, or back + submit on the last step), in the contact form's style.
  function setupSteps(form) {
    if (!form.classList.contains('lp-form-multi')) return null;
    var fields = Array.prototype.slice.call(form.querySelectorAll('.lp-field'));
    if (fields.length <= 3) return null;
    var en = document.documentElement.lang === 'en';
    var steps = []; for (var i = 0; i < fields.length; i += 3) steps.push(fields.slice(i, i + 3));
    var cur = 0;
    var submit = form.querySelector('button[type=submit]');
    var prog = document.createElement('div'); prog.className = 'lp-fprog'; prog.setAttribute('aria-live', 'polite');
    var label = document.createElement('span'); label.className = 'lp-fprog-t';
    var bar = document.createElement('span'); bar.className = 'lp-fprog-bar';
    steps.forEach(function () { bar.appendChild(document.createElement('i')); });
    prog.appendChild(label); prog.appendChild(bar);
    var box = form.querySelector('.lp-fields'); box.parentNode.insertBefore(prog, box);
    var nav = document.createElement('div'); nav.className = 'lp-fnav lp-fsteps';
    var back = document.createElement('button'); back.type = 'button'; back.className = 'btn btn-ghost lp-fback';
    back.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg><span>' + (en ? 'Back' : 'السابق') + '</span>';
    var next = document.createElement('button'); next.type = 'button'; next.className = 'btn btn-primary lp-fnext';
    next.innerHTML = '<span>' + (en ? 'Next' : 'التالي') + '</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
    submit.parentNode.insertBefore(nav, submit);
    nav.appendChild(back); nav.appendChild(next); nav.appendChild(submit);
    function show(focus) {
      steps.forEach(function (g, n) { g.forEach(function (f) { f.classList.toggle('lp-step-hidden', n !== cur); if (n === cur) { f.classList.remove('lp-step-in'); void f.offsetWidth; f.classList.add('lp-step-in'); } }); });
      var last = cur === steps.length - 1;
      submit.style.display = last ? '' : 'none'; next.style.display = last ? 'none' : ''; back.style.display = cur ? '' : 'none';
      label.textContent = en ? 'Step ' + (cur + 1) + ' of ' + steps.length : 'الخطوة ' + (cur + 1) + ' من ' + steps.length;
      Array.prototype.forEach.call(bar.children, function (el, n) { el.className = n < cur ? 'is-done' : n === cur ? 'is-on' : ''; });
      if (focus) { var f = steps[cur][0] && steps[cur][0].querySelector('input,select,textarea'); if (f) f.focus({ preventScroll: true }); }
    }
    next.addEventListener('click', function () {
      var ok = true;
      steps[cur].forEach(function (f) { f.querySelectorAll('input,select,textarea').forEach(function (i) { if (ok && !i.disabled && !i.checkValidity()) { i.reportValidity(); ok = false; } }); });
      if (ok) { cur++; show(true); }
    });
    back.addEventListener('click', function () { cur--; show(true); });
    show(false);
    return { reset: function () { cur = 0; show(false); }, goTo: function (key) {
      steps.forEach(function (g, n) { g.forEach(function (f) { if (f.getAttribute('data-field') === key) cur = n; }); }); show(true); } };
  }
  // Journey lead form (owner 6.168, simplified 6.169): presentation only over the same
  // form — at most three fast stations (need, contact, summary), metro progress,
  // quick-word keywords and a summary with edit before sending. (Blueprint rectangle
  // removed owner 6.176.)
  // Submission, fields and validation stay exactly the shared form's; server field
  // errors return to their station through goTo(), like multi_step.
  function setupJourney(form) {
    if (!form.hasAttribute('data-lp-journey')) return null;
    var stations = Array.prototype.slice.call(form.querySelectorAll('.lp-station'));
    if (stations.length < 2) return null;
    var metroWrap = form.querySelector('[data-journey-metro]');
    var metroBtns = Array.prototype.slice.call(form.querySelectorAll('[data-go-station]'));
    var prog = form.querySelector('[data-journey-prog]');
    var bar = form.querySelector('[data-journey-bar]');
    var kw = form.querySelector('[data-journey-kw]');
    var nav = form.querySelector('[data-journey-nav]');
    var back = form.querySelector('[data-journey-back]');
    var next = form.querySelector('[data-journey-next]');
    var nextLabel = form.querySelector('[data-journey-next-label]');
    var summaryBox = form.querySelector('[data-journey-summary]');
    var submit = form.querySelector('button[type=submit]');
    var cur = 0, maxReached = 0, autoTimer = null;
    [metroWrap, kw, nav, summaryBox].forEach(function (el) { if (el) el.hidden = false; });
    form.classList.add('is-journey');
    function fieldEls(key) { return Array.prototype.slice.call(form.querySelectorAll('[name="' + key + '"]')); }
    function displayValue(key) {
      var els = fieldEls(key); if (!els.length) return '';
      var first = els[0];
      if (first.type === 'radio' || first.type === 'checkbox') {
        var vals = [];
        els.forEach(function (el) {
          if (!el.checked) return;
          var lab = el.closest ? el.closest('label') : null;
          var t = lab && lab.querySelector('.lp-chip-t') ? lab.querySelector('.lp-chip-t').textContent : (lab ? lab.textContent : el.value);
          vals.push(String(t).replace(/\s+/g, ' ').trim());
        });
        return vals.join('، ');
      }
      if (first.tagName === 'SELECT') { var op = first.options[first.selectedIndex]; return first.value && op ? op.textContent.trim() : ''; }
      var v = String(first.value || '').trim();
      if (v && first.type === 'tel') return '+966 ' + v.replace(/^\+?966\s*/, '');
      return v;
    }
    function buildSummary() {
      if (!summaryBox) return;
      summaryBox.innerHTML = '';
      var dl = document.createElement('dl'); dl.className = 'lp-journey-dl';
      stations.forEach(function (st, i) {
        if (st.getAttribute('data-station') === 'summary') return;
        st.querySelectorAll('.lp-field').forEach(function (f) {
          var key = f.getAttribute('data-field');
          var lab = f.querySelector('label, legend');
          var dt = document.createElement('dt'); dt.textContent = lab ? lab.textContent.replace(/\*/g, '').replace(/\s+/g, ' ').trim() : key;
          var dd = document.createElement('dd');
          var v = displayValue(key);
          var span = document.createElement('span'); span.textContent = v || form.getAttribute('data-j-empty') || '';
          if (!v) span.className = 'is-empty';
          var edit = document.createElement('button'); edit.type = 'button'; edit.className = 'lp-journey-edit';
          edit.textContent = form.getAttribute('data-j-edit') || 'Edit';
          edit.setAttribute('data-edit-station', i);
          edit.setAttribute('aria-label', (form.getAttribute('data-j-edit') || 'Edit') + ': ' + dt.textContent);
          dd.appendChild(span); dd.appendChild(edit);
          dl.appendChild(dt); dl.appendChild(dd);
        });
      });
      summaryBox.appendChild(dl);
    }
    function validateStation(i) {
      var ok = true;
      stations[i].querySelectorAll('input,select,textarea').forEach(function (inp) {
        if (ok && !inp.disabled && !inp.checkValidity()) { inp.reportValidity(); ok = false; }
      });
      return ok;
    }
    function show(i, focus) {
      cur = Math.max(0, Math.min(stations.length - 1, i));
      maxReached = Math.max(maxReached, cur);
      stations.forEach(function (st, n) {
        st.hidden = n !== cur;
        st.classList.toggle('lp-step-in', n === cur);
      });
      metroBtns.forEach(function (b, n) {
        b.disabled = n > maxReached;
        b.classList.toggle('is-on', n === cur);
        b.classList.toggle('is-done', n < cur || (n <= maxReached && n !== cur));
        if (n === cur) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      });
      if (prog) prog.textContent = (form.getAttribute('data-j-progress') || '{n} / {t}')
        .replace('{n}', cur + 1).replace('{t}', stations.length);
      if (bar) bar.style.width = ((cur + 1) / stations.length * 100) + '%';
      var last = cur === stations.length - 1;
      if (back) back.style.display = cur ? '' : 'none';
      if (next) next.style.display = last ? 'none' : '';
      if (nextLabel) nextLabel.textContent = cur === stations.length - 2
        ? (form.getAttribute('data-j-review') || nextLabel.textContent)
        : (form.getAttribute('data-j-next') || nextLabel.textContent);
      if (submit) submit.style.display = last ? '' : 'none';
      if (last) buildSummary();
      if (focus) { var q = stations[cur].querySelector('.lp-station-q'); if (q) q.focus({ preventScroll: true }); }
    }
    function advance() { if (validateStation(cur) && cur < stations.length - 1) show(cur + 1, true); }
    if (next) next.addEventListener('click', function () { clearTimeout(autoTimer); advance(); });
    if (back) back.addEventListener('click', function () { clearTimeout(autoTimer); show(cur - 1, true); });
    metroBtns.forEach(function (b, n) { b.addEventListener('click', function () { clearTimeout(autoTimer); if (n <= maxReached) show(n, true); }); });
    form.addEventListener('click', function (e) {
      var ed = e.target.closest ? e.target.closest('[data-edit-station]') : null;
      if (ed) { show(parseInt(ed.getAttribute('data-edit-station'), 10) || 0, true); return; }
      var kb = e.target.closest ? e.target.closest('[data-kw-field]') : null;
      if (!kb) return;
      var key = kb.getAttribute('data-kw-field'), val = kb.getAttribute('data-kw-value');
      fieldEls(key).forEach(function (el) {
        if (el.type === 'radio' || el.type === 'checkbox') el.checked = el.value === val;
        else el.value = val;
      });
      form.dispatchEvent(new Event('change'));
      stations.forEach(function (st, n) { if (st.querySelector('.lp-field[data-field="' + key + '"]')) { maxReached = Math.max(maxReached, n); show(n, true); } });
    });
    form.addEventListener('change', function (e) {
      // a single-choice station answers and moves on, like the qualifier quiz
      var t = e.target;
      if (!t || t.type !== 'radio') return;
      var st = stations[cur];
      if (!st.contains(t) || cur >= stations.length - 2) return;
      if (st.querySelectorAll('.lp-field').length !== 1) return;
      clearTimeout(autoTimer);
      autoTimer = setTimeout(function () { if (stations[cur] === st) advance(); }, RM ? 60 : 420);
    });
    form.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var t = e.target;
      if (!t || !/^(text|tel|email|number|search)$/.test(t.type || '')) return;
      if (cur >= stations.length - 1) return;
      e.preventDefault(); clearTimeout(autoTimer); advance();
    });
    // native validation on a hidden station must land the visitor on that station
    form.addEventListener('invalid', function (e) {
      var t = e.target;
      stations.forEach(function (st, n) { if (st.contains(t) && n !== cur) { maxReached = Math.max(maxReached, n); show(n, false); } });
    }, true);
    show(0, false);
    return {
      reset: function () { maxReached = 0; show(0, false); },
      goTo: function (key) {
        stations.forEach(function (st, n) {
          if (st.querySelector('.lp-field[data-field="' + key + '"]')) { maxReached = Math.max(maxReached, n); show(n, false); }
        });
        var f = form.querySelector('.lp-field[data-field="' + key + '"] input, .lp-field[data-field="' + key + '"] select, .lp-field[data-field="' + key + '"] textarea');
        if (f) f.focus({ preventScroll: true });
      }
    };
  }
  // success chime, same as the site's "start your project" form (Web Audio API, no asset)
  var audioCtx;
  function chime() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      var ctx = audioCtx; if (ctx.state === 'suspended') ctx.resume();
      var now = ctx.currentTime;
      [[587.33, 0, 0.35], [880.00, 0.10, 0.45], [1174.66, 0.22, 0.55]].forEach(function (n) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = n[0]; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0, now + n[1]);
        g.gain.linearRampToValueAtTime(0.18, now + n[1] + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + n[1] + n[2]);
        o.start(now + n[1]); o.stop(now + n[1] + n[2]);
      });
    } catch (e) { /* audio blocked */ }
  }
  // The shared success confirmation (owner 6.61): check mark, title, message, request number, chime.
  function showDone(form, body) {
    form.classList.add('is-done');
    if (form.getAttribute('data-lp-sound') !== '0') chime();
    try { document.dispatchEvent(new CustomEvent('lp:lead', { detail: { form: form.getAttribute('data-lp-form') } })); } catch (e) {}
    var done = form.querySelector('.lp-done'); var msg = form.querySelector('.lp-form-msg');
    if (!done) { msg.textContent = body.message + (body.ref ? ' ' + body.ref : ''); return; }
    if (body.message) done.querySelector('.lp-done-m').textContent = body.message;
    var ref = done.querySelector('.lp-done-ref');
    if (body.ref) { ref.querySelector('b').textContent = body.ref; ref.hidden = false; }
    msg.textContent = ''; done.hidden = false;
    try { done.focus({ preventScroll: true }); var y = form.getBoundingClientRect().top; if (y < 0 || y > innerHeight * .6) form.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
  }
  document.querySelectorAll('form[data-lp-form]').forEach(function (form) {
    applyConditions(form);
    form.addEventListener('change', function () { applyConditions(form); });
    var steps = setupSteps(form) || setupJourney(form);
    var msg = form.querySelector('.lp-form-msg');
    var btn = form.querySelector('button[type=submit]');
    var btnLabel = btn.querySelector('[data-label]'); var idleLabel = btnLabel ? btnLabel.textContent : '';
    function busy(on) { btn.disabled = on; form.classList.toggle('is-busy', on); if (btnLabel) btnLabel.textContent = on ? (btn.getAttribute('data-sending') || idleLabel) : idleLabel; }
    form.querySelectorAll('textarea').forEach(function (ta) {           // character counter, like the site's contact form
      var c = ta.parentNode.querySelector('[data-count]'); if (!c) return; var max = ta.getAttribute('maxlength') || '';
      var upd = function () { c.textContent = ta.value.length + (max ? ' / ' + max : ''); }; ta.addEventListener('input', upd); upd();
    });
    var p = form.querySelector('[name=_path]'); if (p) p.value = location.pathname + location.search;
    var ci = form.querySelector('[name=_cta]'); if (ci && !ci.value) ci.value = lastCta();
    form.addEventListener('submit', function (ev) {
      var t = form.querySelector('[name=_t]'); if (t) t.value = String(Date.now() - started);
      if (!window.fetch || !window.FormData) return;            // plain POST fallback
      ev.preventDefault();
      if (isPreview) { msg.className = 'lp-form-msg'; msg.textContent = document.documentElement.lang === 'en' ? 'Preview: the form is not sent.' : 'معاينة: لا يتم إرسال النموذج.'; return; }
      var data = {};
      new FormData(form).forEach(function (v, k) {
        if (data[k] === undefined) data[k] = v; else if (Array.isArray(data[k])) data[k].push(v); else data[k] = [data[k], v];
      });
      try { data._ctx = window.NXJourney(); } catch (e) {}
      if (!data._cta) data._cta = lastCta();
      form.querySelectorAll('.lp-field').forEach(function (f) { f.classList.remove('is-bad'); var e = f.querySelector('.lp-err'); if (e) e.textContent = ''; });
      busy(true); msg.className = 'lp-form-msg'; msg.textContent = '';
      fetch(form.getAttribute('action'), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
        .then(function (r) {
          busy(false);
          if (r.status === 200 && r.body.ok) {
            if (r.body.redirect) { location.href = r.body.redirect; return; }
            showDone(form, r.body);
            return;
          }
          msg.className = 'lp-form-msg is-bad'; msg.textContent = r.body.error || 'Error';
          var fields = r.body.details && r.body.details.fields; var first = null;
          if (fields) Object.keys(fields).forEach(function (k) {
            var w = form.querySelector('.lp-field[data-field="' + k + '"]'); if (!w) return;
            w.classList.add('is-bad'); var e = w.querySelector('.lp-err'); if (e) e.textContent = fields[k]; if (!first) first = k;
          });
          if (first && steps) steps.goTo(first);
        })
        .catch(function () { busy(false); msg.className = 'lp-form-msg is-bad'; msg.textContent = document.documentElement.lang === 'en' ? 'Could not send. Check your connection and try again.' : 'تعذر الإرسال، تحقق من الاتصال وحاول مرة أخرى.'; });
    });
  });

  // ---- WhatsApp CTAs (Spec §46): a reference code is added to the prepared message ----
  if (!isPreview && window.fetch) {
    document.addEventListener('click', function (ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest('a[href^="https://wa.me/"]') : null;
      if (!a || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey) return;
      ev.preventDefault();
      var href = a.getAttribute('href'); var text = '';
      try { text = new URL(href).searchParams.get('text') || ''; } catch (e) {}
      var go = function (u) { if (go.done) return; go.done = true; location.href = u; };
      setTimeout(function () { go(href); }, 1500);
      var pidW = parseInt(document.body.getAttribute('data-lp-page') || '', 10);
      fetch('/t/wa', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ page_id: isNaN(pidW) ? null : pidW, path: location.pathname, query: location.search.slice(1), message: text, lang: document.documentElement.lang }) })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { go(j && j.url ? j.url : href); })
        .catch(function () { go(href); });
    });
  }


  // ---- auction showcase (owner 6.150): live hero, rail, calculator, countdowns ----
  document.querySelectorAll('[data-lp-auc-hero]').forEach(function (box) {
    var bidEl = box.querySelector('[data-auc-bid]'), clock = box.querySelector('[data-auc-clock]'),
      btn = box.querySelector('[data-auc-go]'), toast = box.querySelector('[data-auc-toast]'),
      stage = box.querySelector('.lp-auc-stage');
    var bid = +box.getAttribute('data-bid') || 148000, step = +box.getAttribute('data-step') || 2500,
      secs = +box.getAttribute('data-secs') || 277, lead = true, timers = [], running = false;
    var fmt = function (n) { return n.toLocaleString('en-US'); };
    function showToast(t, out) { toast.textContent = t; toast.hidden = false; toast.classList.toggle('is-out', !!out);
      clearTimeout(showToast.t); showToast.t = setTimeout(function () { toast.hidden = true; }, 3400); }
    function paint() { bidEl.textContent = fmt(bid); bidEl.classList.remove('is-bump'); void bidEl.offsetWidth; bidEl.classList.add('is-bump');
      btn.disabled = lead; btn.textContent = lead ? (document.documentElement.lang === 'en' ? 'You lead' : 'أنت الأعلى')
        : (document.documentElement.lang === 'en' ? 'Bid ' + fmt(bid + step) : 'زايد ' + fmt(bid + step));
      stage.classList.toggle('is-out', !lead); }
    function cycle() { if (RM || !running) return;
      timers.push(setTimeout(function () { lead = !lead; bid += step; paint();
        showToast(lead ? box.getAttribute('data-lead') : box.getAttribute('data-out'), !lead); cycle(); }, lead ? 4200 : 5200)); }
    btn.addEventListener('click', function () { if (lead) return; lead = true; bid += step;
      if (secs < 60) { secs += 30; showToast(box.getAttribute('data-ext')); } else showToast(box.getAttribute('data-lead'));
      paint(); timers.forEach(clearTimeout); timers = []; cycle(); });
    paint();
    if (!RM) { setInterval(function () { if (!running) return; secs = secs > 0 ? secs - 1 : 600;
      clock.textContent = String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
      clock.classList.toggle('is-hot', secs < 60); }, 1000);
      if ('IntersectionObserver' in window) new IntersectionObserver(function (es) {
        es.forEach(function (e) { running = e.isIntersecting; if (running) cycle(); }); }, { threshold: 0.15 }).observe(box);
      else { running = true; cycle(); } }
  });
  document.querySelectorAll('[data-lp-auc-rail]').forEach(function (box) {
    var track = box.querySelector('[data-auc-track]'), hold = 0, last = null;
    function pause(ms) { hold = performance.now() + ms; }
    function frame(t) { if (last == null) last = t; var dt = Math.min(50, t - last); last = t;
      if (!RM && performance.now() > hold) { track.scrollLeft += 44 * dt / 1000;
        if (track.scrollLeft >= track.scrollWidth / 2) track.scrollLeft -= track.scrollWidth / 2; }
      requestAnimationFrame(frame); }
    requestAnimationFrame(frame);
    track.addEventListener('pointerenter', function () { pause(1e9); });
    track.addEventListener('pointerleave', function () { hold = 0; });
    track.addEventListener('focusin', function () { pause(1e9); });
    track.addEventListener('wheel', function () { pause(1400); }, { passive: true });
    var drag = null;
    track.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, l: track.scrollLeft }; pause(1e9); });
    track.addEventListener('pointermove', function (e) { if (drag) track.scrollLeft = drag.l - (e.clientX - drag.x); });
    ['pointerup', 'pointercancel'].forEach(function (ev) { track.addEventListener(ev, function () { drag = null; pause(1800); }); });
    box.querySelectorAll('[data-auc-prev],[data-auc-next]').forEach(function (b) {
      b.addEventListener('click', function () { pause(2600);
        track.scrollBy({ left: (b.hasAttribute('data-auc-next') ? 340 : -340), behavior: RM ? 'auto' : 'smooth' }); }); });
  });
  document.querySelectorAll('[data-lp-auc-calc]').forEach(function (box) {
    var sides = 2;
    function calc() { var v = {};
      box.querySelectorAll('[data-auc-in]').forEach(function (i) { v[i.getAttribute('data-auc-in')] = +i.value;
        box.querySelector('[data-auc-v="' + i.getAttribute('data-auc-in') + '"]').textContent =
          i.getAttribute('data-auc-in') === 'rate' ? (+i.value).toFixed(1) + '%' : (+i.value).toLocaleString('en-US'); });
      var month = Math.round(v.deals * v.avg * v.rate / 100 * sides);
      box.querySelector('[data-auc-month]').textContent = month.toLocaleString('en-US');
      box.querySelector('[data-auc-year]').textContent = (month * 12).toLocaleString('en-US'); }
    box.querySelectorAll('[data-auc-in]').forEach(function (i) { i.addEventListener('input', calc); });
    box.querySelectorAll('[data-auc-side]').forEach(function (b) { b.addEventListener('click', function () {
      sides = +b.getAttribute('data-auc-side');
      box.querySelectorAll('[data-auc-side]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); calc(); }); });
    calc();
  });
  document.querySelectorAll('[data-lp-auc-cd]').forEach(function (box) {
    var parts = box.getAttribute('data-lp-auc-cd').split(':').map(Number);
    var total = ((parts[0] * 24 + parts[1]) * 60 + parts[2]) * 60 + parts[3], cells = box.querySelectorAll('b');
    if (RM) return;
    setInterval(function () { if (total > 0) total--;
      var v = [Math.floor(total / 86400), Math.floor(total / 3600) % 24, Math.floor(total / 60) % 60, total % 60];
      cells.forEach(function (c, i) { c.textContent = String(v[i]).padStart(2, '0'); }); }, 1000);
  });

  // ---- first-party beacon (same origin, no third parties, no personal data) ----
  var pid = parseInt(document.body.getAttribute('data-lp-page') || '', 10);
  if (isPreview || !window.fetch) return;
  function send(body) {
    body.page_id = isNaN(pid) ? null : pid;
    body.path = location.pathname;
    try {
      fetch('/t/e', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        .catch(function () {});
    } catch (e) {}
  }
  send({ type: 'page_view', query: location.search.slice(1), referrer: document.referrer || '' });
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('[data-lp-cta]') : null;
    if (!a) return;
    send({ type: 'cta_click', action: a.getAttribute('data-lp-cta'), goal: a.getAttribute('data-lp-goal') || '', cta: (a.textContent || '').trim().slice(0, 40) });
  }, true);
  // form start (once per form) → abandonment = starts without a submit (§19)
  var started = {};
  document.addEventListener('focusin', function (ev) {
    var f = ev.target && ev.target.closest ? ev.target.closest('form.lp-form') : null;
    if (!f) return;
    var k = f.getAttribute('data-lp-form') || 'form';
    if (started[k]) return; started[k] = 1;
    send({ type: 'form_start', form: k });
  });
  // scroll depth milestones 25/50/75/100, each once
  var marks = [25, 50, 75, 100], hit = {}, ticking = false;
  function depth() {
    ticking = false;
    var h = document.documentElement, max = (h.scrollHeight - window.innerHeight) || 1;
    var pct = Math.min(100, Math.round((window.scrollY / max) * 100));
    for (var i = 0; i < marks.length; i++) if (pct >= marks[i] && !hit[marks[i]]) { hit[marks[i]] = 1; send({ type: 'scroll_depth', depth: marks[i] }); }
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; setTimeout(depth, 250); } }, { passive: true });

  // ---- third-party pixels (§19): only when configured AND the visitor accepts ----
  var px = null; try { px = JSON.parse(document.body.getAttribute('data-lp-px') || 'null'); } catch (e) {}
  if (!px) return;
  var EN = document.body.getAttribute('data-lp-lang') === 'en';
  var choice = (document.cookie.match(/(?:^|; )nx_consent=([01])/) || [])[1];
  function load(src) { var s = document.createElement('script'); s.async = true; s.src = src; document.head.appendChild(s); }
  function startPixels() {
    var w = window;
    if (px.ga4 || px.gtm) { w.dataLayer = w.dataLayer || []; w.gtag = function () { w.dataLayer.push(arguments); }; }
    if (px.gtm) { w.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' }); load('https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(px.gtm)); }
    if (px.ga4) { w.gtag('js', new Date()); w.gtag('config', px.ga4); load('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(px.ga4)); }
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
    document.addEventListener('lp:lead', function () {
      if (w.gtag) w.gtag('event', 'generate_lead');
      if (w.fbq) w.fbq('track', 'Lead');
      if (w.ttq) w.ttq.track('SubmitForm');
      if (w.snaptr) w.snaptr('track', 'SIGN_UP');
    });
  }
  if (choice === '1') { startPixels(); return; }
  if (choice === '0') return;
  var bar = document.createElement('div'); bar.className = 'lp-consent'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', EN ? 'Cookie consent' : 'الموافقة على ملفات الارتباط');
  var p = document.createElement('p'); p.textContent = EN ? 'We use advertising and analytics cookies from partners (such as Google and Meta) to measure our campaigns. You can accept or decline; the page works either way.'
    : 'نستخدم ملفات ارتباط إعلانية وتحليلية من شركاء (مثل Google وMeta) لقياس حملاتنا. يمكنك القبول أو الرفض، والصفحة تعمل في الحالتين.';
  function decide(v) { document.cookie = 'nx_consent=' + v + '; Max-Age=' + (180 * 86400) + '; Path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); bar.remove(); if (v === '1') startPixels(); }
  var yes = document.createElement('button'); yes.type = 'button'; yes.className = 'btn btn-primary'; yes.textContent = EN ? 'Accept' : 'موافق'; yes.addEventListener('click', function () { decide('1'); });
  var no = document.createElement('button'); no.type = 'button'; no.className = 'btn btn-ghost'; no.textContent = EN ? 'Decline' : 'رفض'; no.addEventListener('click', function () { decide('0'); });
  var row = document.createElement('div'); row.className = 'lp-consent-row'; row.appendChild(yes); row.appendChild(no);
  bar.appendChild(p); bar.appendChild(row); document.body.appendChild(bar);
})();

/* Affiliate header CTA (owner 6.106): a signed-in marketer sees one dashboard button. */
(function () {
  var btns = document.querySelectorAll('[data-aff-cta]');
  if (!btns.length || !window.fetch) return;
  fetch('/api/aff/me', { credentials: 'same-origin' }).then(function (r) {
    if (!r.ok) return;
    var en = document.documentElement.lang === 'en';
    btns.forEach(function (b, i) {
      if (i === 0) { b.href = '/affiliate/dashboard' + (en ? '?lang=en' : ''); b.textContent = en ? 'My dashboard' : 'لوحتي'; b.className = 'btn btn-primary'; }
      else b.remove();
    });
  }).catch(function () {});
})();
