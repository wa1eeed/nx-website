/* NX page simulations runtime (owner 2026-12-13, 6.43). Behaviour only: every page
   that uses it has its own design and CSS. Data attributes:
   [data-cycle] state machine: children [data-st] shown one at a time (class .on),
     [data-go="n"] jump to a state; data-ms="a,b,c" per-state durations.
   [data-tabs] buttons [data-tab] + panes [data-pane]; data-auto="ms" auto-advance.
   [data-type="text"] typing effect, data-delay. [data-count="n"] count-up,
     data-dec, data-pre, data-suf, data-ms. [data-seq] lights children one by one
     (data-cls, data-gap, data-seq="selector"). [data-filter=".items"] with [data-f].
   [data-toggle] button toggles class .open on its closest [data-tg].
   [data-inview] gets .in when visible. [data-log] JSON lines streamed in.
   [data-quote="base"] range inputs (data-k per unit away from the default) update [data-q].
   .sim-stick sticky CTA shown after [data-hero], hidden at #start.
   Everything starts when visible; reduced motion shows the final state. */
(function () {
  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fmt = function (n, d) { return Number(n).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); };
  function seen(el, fn, th) {
    if (!('IntersectionObserver' in window)) return fn();
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.disconnect(); fn(); } }); }, { threshold: th || .25 });
    io.observe(el);
  }
  function count(el) {
    var to = parseFloat(el.getAttribute('data-count')), d = +(el.getAttribute('data-dec') || 0);
    var pre = el.getAttribute('data-pre') || '', suf = el.getAttribute('data-suf') || '';
    if (RM) { el.textContent = pre + fmt(to, d) + suf; return; }
    var t0 = null, dur = +(el.getAttribute('data-ms') || 1400);
    (function step(t) { if (!t0) t0 = t; var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = pre + fmt(to * e, d) + suf; if (p < 1) requestAnimationFrame(step); })(performance.now());
  }
  var typers = new WeakMap();
  function type(el) {
    var txt = el.getAttribute('data-type'), i = 0, box = el.closest('[data-typed]');
    if (typers.get(el)) clearInterval(typers.get(el));
    if (box) box.classList.remove('ok');
    if (RM) { el.textContent = txt; if (box) box.classList.add('ok'); return; }
    el.textContent = '';
    setTimeout(function () {
      var h = setInterval(function () { el.textContent = txt.slice(0, ++i); if (i >= txt.length) { clearInterval(h); if (box) box.classList.add('ok'); } }, +(el.getAttribute('data-speed') || 40));
      typers.set(el, h);
    }, +(el.getAttribute('data-delay') || 0));
  }
  function seq(box) {
    var sel = box.getAttribute('data-seq'), kids = sel ? box.querySelectorAll(sel) : box.children;
    var cls = box.getAttribute('data-cls') || 'on', ms = +(box.getAttribute('data-gap') || 700), lead = +(box.getAttribute('data-lead') || 300);
    [].forEach.call(kids, function (k) { k.classList.remove(cls); });
    if (RM) { [].forEach.call(kids, function (k) { k.classList.add(cls); }); return; }
    [].forEach.call(kids, function (k, i) { setTimeout(function () { k.classList.add(cls); }, lead + i * ms); });
  }
  function replay(scope) {
    scope.querySelectorAll('[data-replay]').forEach(function (n) { n.classList.remove('play'); void n.offsetWidth; n.classList.add('play'); });
  }
  function enter(scope) {
    scope.querySelectorAll('[data-type]').forEach(type);
    scope.querySelectorAll('[data-count]').forEach(count);
    scope.querySelectorAll('[data-seq]').forEach(seq);
    replay(scope);
  }
  window.NXSim = { enter: enter, count: count, type: type, seq: seq, seen: seen, RM: RM, fmt: fmt };

  function own(box, sel, attr) { return [].slice.call(box.querySelectorAll(sel)).filter(function (s) { return s.closest('[' + attr + ']') === box; }); }

  document.querySelectorAll('[data-cycle]').forEach(function (box) {
    var sts = own(box, '[data-st]', 'data-cycle'), gos = own(box, '[data-go]', 'data-cycle');
    var ms = (box.getAttribute('data-ms') || '2600').split(',').map(Number), i = -1, h = null;
    function show(n) {
      i = n;
      sts.forEach(function (s, k) { s.classList.toggle('on', k === i); });
      gos.forEach(function (g) { var on = +g.getAttribute('data-go') === i; g.classList.toggle('on', on); g.setAttribute('aria-pressed', on); });
      box.setAttribute('data-at', i);
      enter(sts[i]);
      clearTimeout(h);
      if (!RM) h = setTimeout(function () { show((i + 1) % sts.length); }, ms[i] || ms[0]);
    }
    gos.forEach(function (g) { g.addEventListener('click', function () { show(+g.getAttribute('data-go')); }); });
    box.simShow = show;
    seen(box, function () { show(RM ? sts.length - 1 : 0); });
  });

  document.querySelectorAll('[data-tabs]').forEach(function (box) {
    var tabs = own(box, '[data-tab]', 'data-tabs'), panes = own(box, '[data-pane]', 'data-tabs');
    var auto = +(box.getAttribute('data-auto') || 0), i = 0, h = null;
    if (auto) box.style.setProperty('--auto', auto + 'ms');
    function show(n, user) {
      i = n;
      tabs.forEach(function (t, k) { t.classList.toggle('on', k === i); t.setAttribute('aria-selected', k === i); });
      panes.forEach(function (p, k) { p.classList.toggle('on', k === i); if (k === i) { enter(p); p.querySelectorAll('[data-cycle]').forEach(function (c) { c.simShow && c.simShow(0); }); } });
      box.setAttribute('data-at', i);
      clearTimeout(h);
      if (user) { box.classList.add('paused'); return; }
      if (auto && !RM) h = setTimeout(function () { show((i + 1) % tabs.length); }, auto);
    }
    tabs.forEach(function (t, k) { t.addEventListener('click', function () { show(k, true); }); });
    seen(box, function () { show(0); });
  });

  document.querySelectorAll('[data-toggle]').forEach(function (b) {
    b.addEventListener('click', function () {
      var c = b.closest('[data-tg]'), on = !c.classList.contains('open');
      c.classList.toggle('open', on);
      c.querySelectorAll('[data-toggle]').forEach(function (x) { x.setAttribute('aria-expanded', on); });
      if (on) enter(c);
    });
  });

  document.querySelectorAll('[data-filter]').forEach(function (box) {
    var btns = box.querySelectorAll('[data-f]'), items = document.querySelectorAll(box.getAttribute('data-filter'));
    btns.forEach(function (b) { b.addEventListener('click', function () {
      var f = b.getAttribute('data-f');
      btns.forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
      items.forEach(function (it) { it.classList.toggle('off', f !== 'all' && (' ' + it.getAttribute('data-g') + ' ').indexOf(' ' + f + ' ') < 0); });
    }); });
  });

  document.querySelectorAll('[data-inview]').forEach(function (el) { seen(el, function () { el.classList.add('in'); enter(el); }, .2); });

  document.querySelectorAll('[data-log]').forEach(function (log) {
    seen(log, function () {
      var ev = JSON.parse(log.getAttribute('data-log')), k = 0, max = +(log.getAttribute('data-max') || 9);
      function line() {
        var e = ev[k++ % ev.length], div = document.createElement('div');
        div.innerHTML = '<span class="t">' + new Date().toTimeString().slice(0, 8) + '</span> ' + e.map(function (x, j) { return '<span class="c' + j + '">' + x + '</span>'; }).join(' ');
        log.appendChild(div); while (log.children.length > max) log.removeChild(log.firstChild);
      }
      for (var n = 0; n < Math.min(5, ev.length); n++) line();
      if (!RM) setInterval(line, +(log.getAttribute('data-ms') || 1500));
    });
  });

  document.querySelectorAll('[data-quote]').forEach(function (box) {
    var base = +box.getAttribute('data-quote'), out = box.querySelector('[data-q]'), ins = box.querySelectorAll('input[type=range]');
    function upd() {
      var p = base;
      ins.forEach(function (i) { p *= 1 + (+i.getAttribute('data-k') || 0) * (i.value - i.defaultValue); var o = i.parentNode.querySelector('output'); if (o) o.textContent = i.value; });
      if (out) out.textContent = fmt(Math.max(0, p));
    }
    ins.forEach(function (i) { i.addEventListener('input', upd); });
    upd();
  });

  var st = document.querySelector('.sim-stick'), hero = document.querySelector('[data-hero]'), form = document.getElementById('start');
  if (st && hero && 'IntersectionObserver' in window) {
    var past = false, atForm = false;
    var upd = function () { st.classList.toggle('show', past && !atForm); };
    new IntersectionObserver(function (e) { past = !e[0].isIntersecting; upd(); }).observe(hero);
    if (form) new IntersectionObserver(function (e) { atForm = e[0].isIntersecting; upd(); }).observe(form);
  }
})();
