/* NX Campaign Engine — minimal client script (Spec §17: minimal JS).
   Sticky mobile CTA, section reveal, and the first-party tracking beacon (Spec §39):
   page view + CTA clicks to /t/e on the same origin. Nothing here is needed to read
   the page; previews never send events. */
(function () {
  'use strict';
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
  document.querySelectorAll('form[data-lp-form]').forEach(function (form) {
    applyConditions(form);
    form.addEventListener('change', function () { applyConditions(form); });
    var steps = setupSteps(form);
    var msg = form.querySelector('.lp-form-msg');
    var btn = form.querySelector('button[type=submit]');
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
      form.querySelectorAll('.lp-field').forEach(function (f) { f.classList.remove('is-bad'); var e = f.querySelector('.lp-err'); if (e) e.textContent = ''; });
      btn.disabled = true; msg.className = 'lp-form-msg'; msg.textContent = '';
      fetch(form.getAttribute('action'), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
        .then(function (r) {
          btn.disabled = false;
          if (r.status === 200 && r.body.ok) {
            if (r.body.redirect) { location.href = r.body.redirect; return; }
            form.classList.add('is-done'); msg.textContent = r.body.message; msg.focus && msg.setAttribute('tabindex', '-1'); msg.focus && msg.focus();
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
        .catch(function () { btn.disabled = false; msg.className = 'lp-form-msg is-bad'; msg.textContent = document.documentElement.lang === 'en' ? 'Could not send. Check your connection and try again.' : 'تعذر الإرسال، تحقق من الاتصال وحاول مرة أخرى.'; });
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
})();
