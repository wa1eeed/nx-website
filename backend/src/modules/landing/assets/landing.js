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

  var sticky = document.querySelector('.lp-sticky');
  if (sticky) {
    var hero = document.querySelector('.lp-s-hero');
    var onScroll = function () {
      var past = hero ? hero.getBoundingClientRect().bottom < 0 : window.scrollY > 400;
      sticky.classList.toggle('is-on', past);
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
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    document.querySelectorAll(sel).forEach(function (el) {
      if (el.getBoundingClientRect().top < vh) return;            // above the fold: never hidden
      var sib = el.parentNode ? Array.prototype.indexOf.call(el.parentNode.children, el) : 0;
      el.style.setProperty('--i', Math.min(sib, 6)); el.classList.add('lpx-rv'); rio.observe(el);
    });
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
  // muted motion videos play only while visible
  var vids = document.querySelectorAll('video[data-lpx-autoplay]');
  if (vids.length && 'IntersectionObserver' in window && !RM) {
    var vio = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { var p = e.target.play(); if (p && p.catch) p.catch(function () {}); } else e.target.pause(); }); }, { threshold: 0.25 });
    vids.forEach(function (v) { v.muted = true; vio.observe(v); });
  } else vids.forEach(function (v) { v.setAttribute('controls', ''); });
  // live countdown to a real, sourced date
  document.querySelectorAll('[data-lpx-count]').forEach(function (box) {
    var t = Date.parse(box.getAttribute('data-lpx-count')); var cells = box.querySelectorAll('[data-u]');
    function upd() {
      var ms = Math.max(0, t - Date.now());
      var v = [Math.floor(ms / 864e5), Math.floor(ms / 36e5) % 24, Math.floor(ms / 6e4) % 60, Math.floor(ms / 1e3) % 60];
      cells.forEach(function (c, i) { var n = (v[i] < 10 ? '0' : '') + v[i]; if (c.textContent !== n) { c.textContent = n; if (MOTION) { c.classList.remove('is-tick'); void c.offsetWidth; c.classList.add('is-tick'); } } });
      if (!ms && box.getAttribute('data-done')) { var cl = box.querySelector('.lpx-count-clock'); if (cl) cl.textContent = box.getAttribute('data-done'); clearInterval(iv); }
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
  function setupSteps(form) {
    if (!form.classList.contains('lp-form-multi')) return null;
    var fields = Array.prototype.slice.call(form.querySelectorAll('.lp-field'));
    if (fields.length <= 3) return null;
    var steps = []; for (var i = 0; i < fields.length; i += 3) steps.push(fields.slice(i, i + 3));
    var cur = 0;
    var submit = form.querySelector('button[type=submit]');
    var bar = document.createElement('div'); bar.className = 'lp-fsteps';
    var label = document.createElement('span');
    var next = document.createElement('button'); next.type = 'button'; next.className = 'btn btn-primary';
    next.textContent = document.documentElement.lang === 'en' ? 'Next' : 'التالي';
    var back = document.createElement('button'); back.type = 'button'; back.className = 'btn btn-ghost';
    back.textContent = document.documentElement.lang === 'en' ? 'Back' : 'السابق';
    bar.appendChild(back); bar.appendChild(next); bar.appendChild(label);
    submit.parentNode.insertBefore(bar, submit);
    function show() {
      steps.forEach(function (g, n) { g.forEach(function (f) { f.classList.toggle('lp-step-hidden', n !== cur); }); });
      var last = cur === steps.length - 1;
      submit.style.display = last ? '' : 'none'; next.style.display = last ? 'none' : ''; back.style.display = cur ? '' : 'none';
      label.textContent = (cur + 1) + ' / ' + steps.length;
    }
    next.addEventListener('click', function () {
      var ok = true;
      steps[cur].forEach(function (f) { f.querySelectorAll('input,select,textarea').forEach(function (i) { if (ok && !i.disabled && !i.checkValidity()) { i.reportValidity(); ok = false; } }); });
      if (ok) { cur++; show(); }
    });
    back.addEventListener('click', function () { cur--; show(); });
    show();
    return { reset: function () { cur = 0; show(); }, goTo: function (key) {
      steps.forEach(function (g, n) { g.forEach(function (f) { if (f.getAttribute('data-field') === key) cur = n; }); }); show(); } };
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
  document.querySelectorAll('form[data-lp-form]').forEach(function (form) {
    applyConditions(form);
    form.addEventListener('change', function () { applyConditions(form); });
    var steps = setupSteps(form);
    var msg = form.querySelector('.lp-form-msg');
    var btn = form.querySelector('button[type=submit]');
    var btnLabel = btn.querySelector('[data-label]'); var idleLabel = btnLabel ? btnLabel.textContent : '';
    function busy(on) { btn.disabled = on; form.classList.toggle('is-busy', on); if (btnLabel) btnLabel.textContent = on ? (btn.getAttribute('data-sending') || idleLabel) : idleLabel; }
    // character counter on long text, like the site's contact form
    form.querySelectorAll('textarea').forEach(function (ta) {
      var c = ta.parentNode.querySelector('[data-count]'); if (!c) return;
      var max = ta.getAttribute('maxlength') || '';
      var upd = function () { c.textContent = ta.value.length + (max ? ' / ' + max : ''); };
      ta.addEventListener('input', upd); upd();
    });
    // success card, same experience as the site's contact form (owner 6.61)
    function showDone(r) {
      var done = form.querySelector('[data-lp-done]');
      form.classList.add('is-done'); chime();
      try { document.dispatchEvent(new CustomEvent('lp:lead', { detail: { form: form.getAttribute('data-lp-form') } })); } catch (e) {}
      if (!done) { msg.textContent = r.message + (r.ref ? (document.documentElement.lang === 'en' ? ' Request number: ' : ' رقم الطلب: ') + r.ref : ''); return; }
      if (r.message) done.querySelector('[data-done-msg]').textContent = r.message;
      if (r.ref) { done.querySelector('[data-done-ref]').textContent = r.ref; done.querySelector('[data-done-refline]').hidden = false; }
      done.hidden = false;
      try { form.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
      done.focus({ preventScroll: true });
    }
    var p = form.querySelector('[name=_path]'); if (p) p.value = location.pathname + location.search;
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
      form.querySelectorAll('.lp-field').forEach(function (f) { f.classList.remove('is-bad'); var e = f.querySelector('.lp-err'); if (e) e.textContent = ''; });
      busy(true); msg.className = 'lp-form-msg'; msg.textContent = '';
      fetch(form.getAttribute('action'), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
        .then(function (r) {
          busy(false);
          if (r.status === 200 && r.body.ok) {
            if (r.body.redirect) { location.href = r.body.redirect; return; }
            showDone(r.body);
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
