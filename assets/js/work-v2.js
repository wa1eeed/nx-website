/* NX "Our work" pages v2 behaviour (owner 6.42). Loaded only by Hub-managed work pages
 * (body.wk2), after home-v2.js and solution-v2.js. Draws the journey timeline when it
 * scrolls into view, adds a pointer glow to capability cards, cycles the screenshots of the
 * project cards on the work index, and filters those cards by sector. No content is created. */
(function () {
  'use strict';
  var b = document.body; if (!b.classList.contains('wk2')) return;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var each = function (sel, fn) { [].forEach.call(document.querySelectorAll(sel), fn); };

  // journey timelines
  each('.mth', function (m) { [].forEach.call(m.children, function (c, i) { c.style.setProperty('--i', i); }); });
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('wk-in'); io.unobserve(e.target); } }); }, { threshold: 0.25 });
    each('.mth', function (m) { io.observe(m); });
  } else each('.mth', function (m) { m.classList.add('wk-in'); });

  // pointer glow
  each('.dcard', function (c) {
    c.addEventListener('pointermove', function (e) { var r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px'); });
  });

  // work index: screenshot cycling per card (only while visible)
  each('.wv-shot', function (s) {
    var imgs = s.querySelectorAll('img'); if (imgs.length < 2 || reduce) return;
    var i = 0, t = null;
    function step() { imgs[i].classList.remove('on'); i = (i + 1) % imgs.length; imgs[i].classList.add('on'); }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting && !t) t = setInterval(step, 2800); else if (!e.isIntersecting && t) { clearInterval(t); t = null; } }); }, { threshold: 0.3 }).observe(s);
    }
  });

  // work index: sector filter
  each('[data-wv-filter]', function (bar) {
    var btns = bar.querySelectorAll('button'); var cards = document.querySelectorAll('.wv-card');
    [].forEach.call(btns, function (btn) {
      btn.addEventListener('click', function () {
        var f = btn.getAttribute('data-f');
        [].forEach.call(btns, function (x) { x.setAttribute('aria-pressed', x === btn ? 'true' : 'false'); });
        [].forEach.call(cards, function (c) { c.hidden = !(f === 'all' || (' ' + c.getAttribute('data-cat') + ' ').indexOf(' ' + f + ' ') >= 0); });
      });
    });
  });
})();
