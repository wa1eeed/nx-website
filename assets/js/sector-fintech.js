/* FinTech & Open Banking sector page (owner 2026-12-13, 6.43). Drives the
   simulations on body.fx: state cycles, typing, count-up, tabs, filters,
   flip cards, the IBAN verifier and the webhook log. No dependencies.
   Every simulation starts only when visible and shows its final state
   when the visitor prefers reduced motion. */
(function () {
  var body = document.body;
  if (!body || !body.classList.contains('fx')) return;
  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var AR = document.documentElement.lang === 'ar';
  var fmt = function (n, d) { return Number(n).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); };

  function whenSeen(el, fn) {
    if (!('IntersectionObserver' in window)) return fn();
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { io.disconnect(); fn(); } });
    }, { threshold: .25 });
    io.observe(el);
  }

  function count(el) {
    var to = parseFloat(el.getAttribute('data-count')), d = +(el.getAttribute('data-dec') || 0);
    var pre = el.getAttribute('data-pre') || '', suf = el.getAttribute('data-suf') || '';
    if (RM) { el.textContent = pre + fmt(to, d) + suf; return; }
    var t0 = null, dur = +(el.getAttribute('data-ms') || 1400);
    (function step(t) {
      if (!t0) t0 = t;
      var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = pre + fmt(to * e, d) + suf;
      if (p < 1) requestAnimationFrame(step);
    })(performance.now());
  }

  var typers = new WeakMap();
  function type(el) {
    var txt = el.getAttribute('data-type'), i = 0;
    if (typers.get(el)) clearInterval(typers.get(el));
    if (RM) { el.textContent = txt; return; }
    el.textContent = '';
    var delay = +(el.getAttribute('data-delay') || 0);
    setTimeout(function () {
      var h = setInterval(function () {
        el.textContent = txt.slice(0, ++i);
        if (i >= txt.length) { clearInterval(h); var f = el.closest('.v'); if (f) f.classList.add('ok'); }
      }, 45);
      typers.set(el, h);
    }, delay);
  }

  function enter(scope) {
    scope.querySelectorAll('[data-type]').forEach(function (el) { var f = el.closest('.v'); if (f) f.classList.remove('ok'); type(el); });
    scope.querySelectorAll('[data-count]').forEach(count);
    scope.querySelectorAll('[data-seq]').forEach(seq);
  }

  // [data-seq]: children light up one by one (class .on / .ok)
  function seq(box) {
    var kids = box.querySelectorAll(box.getAttribute('data-seq') || ':scope > *');
    var cls = box.getAttribute('data-cls') || 'on', ms = +(box.getAttribute('data-gap') || 700);
    kids.forEach(function (k) { k.classList.remove(cls); });
    if (RM) { kids.forEach(function (k) { k.classList.add(cls); }); return; }
    kids.forEach(function (k, i) { setTimeout(function () { k.classList.add(cls); }, 300 + i * ms); });
  }

  // [data-cycle]: one [data-st] visible at a time, steps linked by [data-go]
  function cycle(box) {
    var sts = [].slice.call(box.querySelectorAll(':scope [data-st]')).filter(function (s) { return s.closest('[data-cycle]') === box; });
    var gos = [].slice.call(box.querySelectorAll('[data-go]')).filter(function (s) { return s.closest('[data-cycle]') === box; });
    var ms = (box.getAttribute('data-ms') || '2600').split(',').map(Number);
    var i = -1, h = null, stop = false;
    function show(n) {
      i = n;
      sts.forEach(function (s, k) { s.classList.toggle('on', k === i); });
      gos.forEach(function (g) { var on = +g.getAttribute('data-go') === i; g.classList.toggle('on', on); g.setAttribute('aria-pressed', on); });
      enter(sts[i]);
      clearTimeout(h);
      if (!stop && !RM) h = setTimeout(function () { show((i + 1) % sts.length); }, ms[i] || ms[0]);
    }
    gos.forEach(function (g) {
      g.addEventListener('click', function () { show(+g.getAttribute('data-go')); });
    });
    box.fxShow = show;
    whenSeen(box, function () { show(RM ? sts.length - 1 : 0); });
  }
  document.querySelectorAll('[data-cycle]').forEach(cycle);

  // [data-tabs]: buttons [data-tab] + panes [data-pane]; optional auto-advance
  document.querySelectorAll('[data-tabs]').forEach(function (box) {
    var tabs = box.querySelectorAll('[data-tab]'), panes = box.querySelectorAll('[data-pane]');
    var auto = +(box.getAttribute('data-auto') || 0), i = 0, h = null;
    if (auto) box.style.setProperty('--auto', auto + 'ms');
    function show(n, user) {
      i = n;
      tabs.forEach(function (t, k) { t.classList.toggle('on', k === i); t.setAttribute('aria-selected', k === i); });
      panes.forEach(function (p, k) { p.classList.toggle('on', k === i); if (k === i) { enter(p); p.querySelectorAll('[data-cycle]').forEach(function (c) { c.fxShow && c.fxShow(0); }); restart(p); } });
      clearTimeout(h);
      if (user) { box.classList.add('paused'); return; }
      if (auto && !RM) h = setTimeout(function () { show((i + 1) % tabs.length); }, auto);
    }
    tabs.forEach(function (t, k) { t.addEventListener('click', function () { show(k, true); }); });
    whenSeen(box, function () { show(0); });
  });
  // replay CSS animations inside a pane that becomes visible again
  function restart(p) { p.querySelectorAll('.fx-tri,.fx-bars,.fx-gauge').forEach(function (n) { var c = n.cloneNode(true); n.parentNode.replaceChild(c, n); }); }

  // flip cards
  document.querySelectorAll('.fx-ob button').forEach(function (b) {
    b.addEventListener('click', function () {
      var c = b.closest('.fx-ob'), on = !c.classList.contains('flip');
      c.classList.toggle('flip', on);
      c.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-expanded', on); });
    });
  });

  // filters
  document.querySelectorAll('[data-filter]').forEach(function (box) {
    var btns = box.querySelectorAll('[data-f]'), items = document.querySelectorAll(box.getAttribute('data-filter'));
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        var f = b.getAttribute('data-f');
        btns.forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
        items.forEach(function (it) { it.classList.toggle('off', f !== 'all' && it.getAttribute('data-g') !== f); });
      });
    });
  });

  // IBAN verifier
  var vc = document.querySelector('.fx-vcard');
  if (vc) {
    var segs = vc.querySelectorAll('.fx-seg button'), field = vc.querySelector('.fx-iban span');
    var checks = vc.querySelector('.fx-checks'), res = vc.querySelector('.fx-vres'), run = vc.querySelector('.fx-vin button');
    var cur = 0, busy = false;
    function data(k) { var b = segs[k]; return { iban: b.getAttribute('data-iban'), name: b.getAttribute('data-name'), sub: b.getAttribute('data-sub') }; }
    function go() {
      if (busy) return; busy = true;
      var d = data(cur);
      res.classList.remove('show');
      checks.querySelectorAll('li').forEach(function (l) { l.classList.remove('ok'); });
      field.setAttribute('data-type', d.iban); type(field);
      var lis = checks.querySelectorAll('li'), base = RM ? 0 : d.iban.length * 45 + 400;
      lis.forEach(function (l, k) { setTimeout(function () { l.classList.add('ok'); }, RM ? 0 : base + k * 650); });
      setTimeout(function () {
        res.querySelector('b').textContent = d.name; res.querySelector('small').textContent = d.sub;
        res.classList.add('show'); busy = false;
      }, RM ? 0 : base + lis.length * 650 + 200);
    }
    segs.forEach(function (b, k) { b.addEventListener('click', function () { if (busy) return; cur = k; segs.forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); go(); }); });
    run.addEventListener('click', go);
    whenSeen(vc, go);
  }

  // live dashboard: reconcile rows flip, today's collections tick up
  var dash = document.querySelector('.fx-dash');
  if (dash) whenSeen(dash, function () {
    dash.classList.add('in');
    dash.querySelectorAll('[data-count]').forEach(count);
    if (RM) return;
    var w = dash.querySelector('.fx-setl span.w');
    if (w) setTimeout(function () { w.classList.remove('w'); w.textContent = w.getAttribute('data-done'); }, 3200);
    var live = dash.querySelector('[data-live]');
    if (live) setInterval(function () {
      var v = parseFloat(live.getAttribute('data-v')) + Math.round(800 + Math.random() * 4200);
      live.setAttribute('data-v', v); live.textContent = fmt(v);
    }, 2400);
  });

  // webhook log
  var log = document.querySelector('.fx-log');
  if (log) whenSeen(log, function () {
    var ev = JSON.parse(log.getAttribute('data-events')), k = 0;
    function line() {
      var e = ev[k++ % ev.length], d = new Date(), t = d.toTimeString().slice(0, 8);
      var div = document.createElement('div');
      div.innerHTML = '<span class="t">' + t + '</span> <span class="e">' + e[0] + '</span> <span class="k">' + e[1] + '</span>=<span class="v">' + e[2] + '</span>';
      log.appendChild(div);
      while (log.children.length > 11) log.removeChild(log.firstChild);
    }
    for (var n = 0; n < 6; n++) line();
    if (!RM) setInterval(line, 1500);
  });

  // method timeline
  var tl = document.querySelector('.fx-tl');
  if (tl) whenSeen(tl, function () { tl.classList.add('in'); });
})();

// sticky CTA: shown after the hero, hidden while the form is on screen
(function () {
  var st = document.querySelector('body.fx .fx-stick'), hero = document.querySelector('body.fx .fx-hero'), form = document.getElementById('start');
  if (!st || !hero || !('IntersectionObserver' in window)) return;
  var pastHero = false, atForm = false;
  function upd() { st.classList.toggle('show', pastHero && !atForm); }
  new IntersectionObserver(function (e) { pastHero = !e[0].isIntersecting; upd(); }).observe(hero);
  if (form) new IntersectionObserver(function (e) { atForm = e[0].isIntersecting; upd(); }).observe(form);
})();
