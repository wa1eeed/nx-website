/* Sector pages v2 (body.sc2): tabs, journey auto-advance, screenshot cycle, card glow.
   Reveal (.rv) is handled by nx.js. */
(function () {
  'use strict';
  if (!document.body.classList.contains('sc2')) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var io = 'IntersectionObserver' in window;
  function onView(el, cb) {
    if (!io) { cb(true); return; }
    new IntersectionObserver(function (es) { cb(es[0].isIntersecting); }, { threshold: 0.3 }).observe(el);
  }

  // Tabs (keyboard: arrows, Home, End)
  document.querySelectorAll('[data-sc-tabs]').forEach(function (root) {
    var tabs = [].slice.call(root.querySelectorAll('[role=tab]'));
    function pick(t, focus) {
      tabs.forEach(function (x) {
        var on = x === t;
        x.setAttribute('aria-selected', on ? 'true' : 'false');
        x.tabIndex = on ? 0 : -1;
        var p = document.getElementById(x.getAttribute('aria-controls'));
        if (p) p.hidden = !on;
      });
      if (focus) t.focus();
    }
    tabs.forEach(function (t, i) {
      t.tabIndex = i === 0 ? 0 : -1;
      t.addEventListener('click', function () { pick(t); });
      t.addEventListener('keydown', function (e) {
        var rtl = document.dir === 'rtl' || document.documentElement.dir === 'rtl';
        var n = { ArrowDown: 1, ArrowUp: -1, ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
        var j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : n ? (i + n + tabs.length) % tabs.length : -1;
        if (j < 0) return;
        e.preventDefault(); pick(tabs[j], true);
      });
    });
  });

  // Journey: light steps one by one while in view
  document.querySelectorAll('[data-sc-journey]').forEach(function (list) {
    var steps = [].slice.call(list.querySelectorAll('.sc-j-s'));
    if (!steps.length) return;
    var k = 0, timer = null;
    function show(n) {
      steps.forEach(function (s, i) { s.classList.toggle('on', i <= n); });
      list.style.setProperty('--p', steps.length > 1 ? n / (steps.length - 1) : 1);
    }
    if (reduce) { show(steps.length - 1); return; }
    show(0);
    steps.forEach(function (s, i) { s.addEventListener('mouseenter', function () { k = i; show(i); }); });
    onView(list, function (seen) {
      clearInterval(timer);
      if (seen) timer = setInterval(function () { k = (k + 1) % steps.length; show(k); }, 2200);
    });
  });

  // Case-study screenshots: cross-fade while in view
  document.querySelectorAll('[data-sc-shots]').forEach(function (box) {
    var imgs = [].slice.call(box.querySelectorAll('img'));
    if (imgs.length < 2 || reduce) return;
    var k = 0, timer = null;
    onView(box, function (seen) {
      clearInterval(timer);
      if (seen) timer = setInterval(function () {
        imgs[k].classList.remove('on'); k = (k + 1) % imgs.length; imgs[k].classList.add('on');
      }, 3600);
    });
  });

  // Pointer glow on build cards
  if (!reduce) document.querySelectorAll('.sc-bc').forEach(function (c) {
    c.addEventListener('pointermove', function (e) {
      var r = c.getBoundingClientRect();
      c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      c.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });
})();
