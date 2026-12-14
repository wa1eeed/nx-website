/* NX contact page form (owner 6.42, 2026-12-13). Posts to the Hub form "site-request"
   (same origin, /landing/_form/site-request), so every message lands in /admin, Site requests.
   Texts come from data-* attributes on the form, so one file serves ar and en. */
(function () {
  'use strict';
  var form = document.querySelector('form[data-nx-contact]');
  if (!form) return;
  var t0 = Date.now();
  var $ = function (s, r) { return (r || form).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || form).querySelectorAll(s)); };
  var D = form.dataset;
  var msg = form.elements.message, count = $('[data-count]');
  function upd() { if (count) count.textContent = (msg.value || '').length + ' / ' + msg.maxLength; }
  msg.addEventListener('input', upd); upd();
  // topic chips are radios; mirror the choice for styling
  $$('input[name="topic"]').forEach(function (r) { r.addEventListener('change', function () { form.dataset.topic = r.value; }); });
  var refBtn = $('[data-ref-toggle]'), refBox = $('[data-ref-box]');
  if (refBtn) refBtn.addEventListener('click', function () { var o = refBox.hidden; refBox.hidden = !o; refBtn.setAttribute('aria-expanded', String(o)); if (o) refBox.querySelector('input').focus(); });
  // a ?ref= in the address fills the code field
  try { var m = location.search.match(/[?&]ref=([A-Za-z0-9_-]{2,40})/); if (m) { form.elements.ref_code.value = m[1].toUpperCase(); refBox.hidden = false; refBtn.setAttribute('aria-expanded', 'true'); } } catch (e) {}
  function err(el, text) {
    var f = el.closest('.cv-f') || el.closest('fieldset'); if (!f) return;
    f.classList.toggle('bad', !!text); var e = f.querySelector('.cv-err'); if (e) e.textContent = text || '';
    if (text) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  }
  function normPhone(p) { var d = String(p || '').replace(/[^\d+]/g, ''); if (/^05\d{8}$/.test(d)) d = d.slice(1); return /^5\d{8}$/.test(d) ? '+966' + d : d; }
  function validate() {
    var ok = true, E = form.elements, first = null;
    function need(el, cond, text) { if (!cond) { err(el, text); ok = false; first = first || el; } else err(el, ''); }
    need(E.topic[0], !!form.querySelector('input[name="topic"]:checked'), D.errTopic);
    need(E.name, E.name.value.trim().length >= 2, D.errName);
    need(E.email, /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(E.email.value.trim()), D.errEmail);
    var ph = E.phone.value.replace(/\D/g, '');
    need(E.phone, !ph || (ph.length >= 8 && ph.length <= 13), D.errPhone);
    need(E.message, E.message.value.trim().length >= 10, D.errMsg);
    if (first) first.focus();
    return ok;
  }
  form.addEventListener('input', function (e) { if (e.target.getAttribute('aria-invalid')) err(e.target, ''); });
  // success chime, same as the "start your project" wizard (Web Audio API, no asset)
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
    } catch (x) { /* audio blocked */ }
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!validate()) return;
    var E = form.elements, btn = $('[type="submit"]'), lbl = $('[data-label]', btn);
    var topic = form.querySelector('input[name="topic"]:checked');
    btn.disabled = true; form.classList.add('busy'); lbl.textContent = D.sending;
    var body = {
      name: E.name.value.trim(), email: E.email.value.trim(), phone: normPhone(E.phone.value), company: E.company.value.trim(),
      interest: topic.dataset.label || topic.value, message: E.message.value.trim().slice(0, 4000), site_form: 'contact-page',
      referral_code: (E.ref_code.value || '').trim().toUpperCase(), _hp: E._hp.value, _t: Date.now() - t0,
      _path: location.pathname + location.search, _lang: document.documentElement.lang === 'en' ? 'en' : 'ar',
    };
    try { if (window.NXJourney) body._ctx = window.NXJourney(); } catch (x) {}
    fetch('/landing/_form/site-request', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok && j.ok !== false, j: j }; }); })
      .then(function (res) {
        if (!res.ok) {
          var f = res.j && res.j.details && res.j.details.fields;
          if (f) Object.keys(f).forEach(function (k) { if (E[k]) err(E[k], f[k]); });
          throw new Error((res.j && res.j.error) || 'failed');
        }
        chime(); try { document.dispatchEvent(new CustomEvent('nx:lead')); } catch (x) {}
        var done = document.querySelector('[data-cv-done]');
        if (res.j.ref) { done.querySelector('[data-ref-no]').textContent = res.j.ref; done.querySelector('[data-ref-line]').hidden = false; }
        form.hidden = true; done.hidden = false; done.focus();
      })
      .catch(function (x) {
        var fail = $('[data-fail]'); fail.textContent = (x && x.message && x.message !== 'failed' && x.message !== 'Failed to fetch') ? x.message : D.errSend; fail.hidden = false;
      })
      .then(function () { btn.disabled = false; form.classList.remove('busy'); lbl.textContent = D.submit; });
  });
})();
