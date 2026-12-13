/* Smart Commerce solution pages v3 (body.cm3): money board scale, story stepper.
   Reveal (.rv) is handled by nx.js. */
(function () {
  'use strict';
  if (!document.body.classList.contains('cm3')) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fmt = function (n) { return n.toLocaleString('en-US', { maximumFractionDigits: 2 }); };

  // Money board: one / 100 / 1,000 transactions
  document.querySelectorAll('[data-cm-money]').forEach(function (board) {
    var nums = [].slice.call(board.querySelectorAll('[data-cm-base]'));
    var btns = [].slice.call(board.querySelectorAll('.cm-scale'));
    var raf = null;
    function to(mult) {
      cancelAnimationFrame(raf);
      var from = nums.map(function (n) { return parseFloat(n.getAttribute('data-now') || n.getAttribute('data-cm-base')); });
      var goal = nums.map(function (n) { return parseFloat(n.getAttribute('data-cm-base')) * mult; });
      var t0 = performance.now(), dur = reduce ? 0 : 700;
      (function step(t) {
        var k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
        nums.forEach(function (n, i) { var v = from[i] + (goal[i] - from[i]) * e; n.textContent = fmt(v); n.setAttribute('data-now', v); });
        if (k < 1) raf = requestAnimationFrame(step);
      })(t0);
    }
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        btns.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        to(parseFloat(b.getAttribute('data-mult')) || 1);
      });
    });
  });

  // Story: light the steps one by one while in view
  document.querySelectorAll('[data-cm-story]').forEach(function (list) {
    var steps = [].slice.call(list.querySelectorAll('.cm-stop'));
    if (!steps.length) return;
    var only = !!list.closest('.cm-st-stack');
    var k = 0, timer = null;
    function show(n) {
      steps.forEach(function (s, i) { s.classList.toggle('on', only ? i === n : i <= n); });
      list.style.setProperty('--p', steps.length > 1 ? n / (steps.length - 1) : 1);
    }
    if (reduce) { show(steps.length - 1); return; }
    show(0);
    steps.forEach(function (s, i) { s.addEventListener('mouseenter', function () { k = i; show(i); }); });
    if (!('IntersectionObserver' in window)) { show(steps.length - 1); return; }
    new IntersectionObserver(function (es) {
      clearInterval(timer);
      if (es[0].isIntersecting) timer = setInterval(function () { k = (k + 1) % steps.length; show(k); }, 2400);
    }, { threshold: 0.3 }).observe(list);
  });
})();

/* Hub: capability matrix, hover or focus a capability to read it and light its column. */
(function () {
  'use strict';
  document.querySelectorAll('[data-cm-matrix]').forEach(function (mx) {
    var caps = [].slice.call(mx.querySelectorAll('.cm-mx-cap'));
    function pick(i) {
      caps.forEach(function (c) { c.classList.toggle('on', c.getAttribute('data-i') === i); });
      mx.querySelectorAll('td[data-i]').forEach(function (td) { td.classList.toggle('on', td.getAttribute('data-i') === i); });
      mx.querySelectorAll('.cm-mx-d p').forEach(function (p) { p.classList.toggle('on', p.getAttribute('data-i') === i); });
    }
    caps.forEach(function (c) {
      var i = c.getAttribute('data-i');
      c.addEventListener('mouseenter', function () { pick(i); });
      c.addEventListener('focus', function () { pick(i); });
      c.addEventListener('click', function () { pick(i); });
    });
    mx.querySelectorAll('td[data-i]').forEach(function (td) { td.addEventListener('mouseenter', function () { pick(td.getAttribute('data-i')); }); });
    if (caps[0]) pick('0');
  });
})();
