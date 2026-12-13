/* NX legal pages v2 (owner 6.42): contents rail with the current section, reading progress,
   print, SLA gauge, and the privacy page's cookie controls. Runs only on body.lg2. */
(function () {
  'use strict';
  var d = document;
  if (!d.body.classList.contains('lg2')) return;
  var links = [].slice.call(d.querySelectorAll('.lg-toc a'));
  var secs = links.map(function (a) { return d.getElementById(a.getAttribute('href').slice(1)); }).filter(Boolean);
  var bar = d.querySelector('[data-lg-prog]'), doc = d.querySelector('.lg-doc');
  function tick() {
    var y = window.scrollY + 140, cur = secs[0];
    secs.forEach(function (s) { if (s.offsetTop <= y) cur = s; });
    links.forEach(function (a) { var on = cur && a.getAttribute('href') === '#' + cur.id; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    secs.forEach(function (s) { s.classList.toggle('on', s === cur); });
    if (bar && doc) { var r = doc.getBoundingClientRect(), h = r.height - window.innerHeight * .6; bar.style.width = Math.max(0, Math.min(100, (-r.top + 120) / Math.max(1, h) * 100)) + '%'; }
  }
  var raf = 0; window.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(function () { raf = 0; tick(); }); }, { passive: true }); tick();
  var pr = d.querySelector('[data-lg-print]'); if (pr) pr.addEventListener('click', function () { window.print(); });
  var sla = d.querySelector('.lg-sla');
  if (sla) { if ('IntersectionObserver' in window) { var io = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { sla.classList.add('in'); io.disconnect(); } }, { threshold: .4 }); io.observe(sla); } else sla.classList.add('in'); }
  var box = d.querySelector('[data-lg-privacy]');
  if (box) {
    var msg = box.querySelector('[data-lg-msg]');
    var say = function (k) { msg.textContent = msg.getAttribute('data-done-' + k); msg.hidden = false; };
    box.querySelector('[data-lg-consent]').addEventListener('click', function () {
      d.cookie = 'nx_consent=; Max-Age=0; Path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
      say('consent'); setTimeout(function () { location.reload(); }, 1200);
    });
    box.querySelector('[data-lg-optout]').addEventListener('click', function () {
      fetch('/t/consent', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ allow: false }) })
        .then(function () { say('optout'); }, function () { say('optout'); });
    });
  }
})();
