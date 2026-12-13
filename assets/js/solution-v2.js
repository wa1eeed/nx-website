/* NX solution pages v2 behaviour (owner 6.36). Loaded only by Hub-managed solution
 * pages with body.sol2, after home-v2.js. Adds a reading-progress bar, a chapter rail
 * built from section[data-chap], scroll reveal for section content, a pointer glow on
 * cards and a gentle tilt on the hero's live auction. No content is created here
 * beyond navigation built from the page's own sections. */
(function () {
  'use strict';
  if (!document.body.classList.contains('sol2')) return;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // reading progress
  var bar = document.createElement('div'); bar.className = 'sol-progress'; bar.setAttribute('aria-hidden', 'true');
  bar.appendChild(document.createElement('i')); document.body.appendChild(bar);

  // chapter rail
  var secs = [].slice.call(document.querySelectorAll('section[data-chap][id]'));
  var rail = null; var links = [];
  if (secs.length > 2) {
    rail = document.createElement('nav'); rail.className = 'sol-chap';
    rail.setAttribute('aria-label', document.documentElement.lang === 'ar' ? 'أقسام الصفحة' : 'On this page');
    secs.forEach(function (s) {
      var a = document.createElement('a'); a.href = '#' + s.id;
      var t = document.createElement('span'); t.textContent = s.getAttribute('data-chap');
      a.appendChild(t); a.appendChild(document.createElement('i'));
      rail.appendChild(a); links.push(a);
    });
    document.body.appendChild(rail);
  }

  var hero = document.querySelector('.pm-hero, .x-hero');
  var ticking = false;
  function onScroll() {
    ticking = false;
    var h = document.documentElement.scrollHeight - innerHeight;
    bar.style.setProperty('--p', h > 0 ? Math.min(1, scrollY / h).toFixed(4) : 0);
    if (rail) {
      var past = hero ? hero.getBoundingClientRect().bottom < innerHeight * 0.3 : scrollY > 400;
      rail.classList.toggle('show', past);
      var cur = -1;
      secs.forEach(function (s, i) { if (s.getBoundingClientRect().top < innerHeight * 0.4) cur = i; });
      links.forEach(function (a, i) { a.classList.toggle('on', i === cur); if (i === cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    }
  }
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', onScroll); onScroll();

  // scroll reveal: the direct children of each section's wrapper (not the hero, not the rails)
  if (!reduce && 'IntersectionObserver' in window) {
    var items = [];
    document.querySelectorAll('.pm section:not(.pm-hero):not(.pm-showcase) > .pm-wrap > *').forEach(function (el, i) {
      el.classList.add('sol-r'); items.push(el);
    });
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    items.forEach(function (el) {
      var sib = el.parentNode ? [].indexOf.call(el.parentNode.children, el) : 0;
      el.style.setProperty('--d', Math.min(sib, 4) * 0.08 + 's');
      io.observe(el);
    });
  }

  // pointer glow on cards
  document.addEventListener('pointermove', function (e) {
    var c = e.target.closest && e.target.closest('.pm-card'); if (!c) return;
    var r = c.getBoundingClientRect();
    c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, { passive: true });

  // hero tilt
  var hl = document.querySelector('.pm-hl');
  if (hl && !reduce && matchMedia('(pointer:fine)').matches) {
    var host = hl.closest('.pm-hero') || hl;
    host.addEventListener('pointermove', function (e) {
      var r = hl.getBoundingClientRect();
      var x = (e.clientX - (r.left + r.width / 2)) / innerWidth, y = (e.clientY - (r.top + r.height / 2)) / innerHeight;
      hl.style.setProperty('--ry', (x * 8).toFixed(2) + 'deg'); hl.style.setProperty('--rx', (-y * 6).toFixed(2) + 'deg');
    });
    host.addEventListener('pointerleave', function () { hl.style.setProperty('--ry', '0deg'); hl.style.setProperty('--rx', '0deg'); });
  }
})();
