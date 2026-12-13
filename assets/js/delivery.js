/* Moved from the inline <script> of /{ar,en}/solutions/delivery/ so the page can be imported into the Hub. */
(function () {
/* ══ منصة الشحن والتوصيل — حركات الصفحة ══
   يعمل على النسختين: الأرقام تُعرض هندية في العربية ولاتينية في الإنجليزية. */
(function () {
  'use strict';
  var AR = document.documentElement.lang === 'ar';
  var AR_D = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  function dig(s) { return AR ? String(s).replace(/[0-9]/g, function (d) { return AR_D[+d]; }) : String(s); }

  var slow = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── عدّادات المؤشرات ── */
  function countUp(el) {
    var target = parseInt(el.getAttribute('data-count'), 10) || 0;
    var suffix = el.getAttribute('data-suffix') || '';
    var small = el.querySelector('small');
    var tail = small ? small.outerHTML : '';
    if (slow) { el.innerHTML = dig(target) + suffix + tail; return; }
    var t0 = 0, dur = 1150;
    function frame(ts) {
      if (!t0) t0 = ts;
      var p = Math.min((ts - t0) / dur, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      el.innerHTML = dig(Math.round(target * eased)) + suffix + tail;
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* ── مراقب الظهور: عدّادات + أعمدة المناطق ── */
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target;
        if (el.hasAttribute('data-count')) countUp(el);
        else el.classList.add('in');
        io.unobserve(el);
      });
    }, { threshold: 0.35, rootMargin: '0px 0px -8% 0px' });

    document.querySelectorAll('.dx [data-count]').forEach(function (el) { io.observe(el); });
    document.querySelectorAll('.dx .dx-bar').forEach(function (el, i) {
      el.style.transitionDelay = (i * 90) + 'ms';
      el.querySelector('.dx-bar-t i').style.transitionDelay = (i * 90) + 'ms';
      io.observe(el);
    });
  } else {
    document.querySelectorAll('.dx [data-count]').forEach(countUp);
    document.querySelectorAll('.dx .dx-bar').forEach(function (el) { el.classList.add('in'); });
  }


  /* ── تبديل لون العلامة في المعاينة المصغّرة ── */
  var mini = document.getElementById('dxMini');
  document.querySelectorAll('.dx-swatches button').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('.dx-swatches button').forEach(function (o) {
        o.setAttribute('aria-pressed', String(o === b));
      });
      if (mini) mini.style.setProperty('--dx-pick', b.getAttribute('data-c'));
    });
  });

  /* ── تشغيل الفيديو عند الضغط (لا تحميل مسبق) ── */
  document.querySelectorAll('.dx-play').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var film = btn.closest('.dx-film');
      var v = document.createElement('video');
      v.src = btn.getAttribute('data-src');
      v.controls = true; v.autoplay = true; v.playsInline = true; v.preload = 'auto';
      v.setAttribute('aria-label', btn.getAttribute('aria-label') || '');
      if (film) { var img = film.querySelector('img'); if (img) img.remove(); }
      btn.replaceWith(v);
      v.play().catch(function () { v.muted = true; v.play().catch(function () {}); });
    });
  });
})();

/* ══ الطبقة التفاعلية: إشعارات · مرشّحات · محطة مسح · طباعة · رحلات · رؤى ══
   كل حلقة تعمل فقط حين يكون قسمها على الشاشة، وتتوقّف تمامًا حين يغادر. */
(function () {
  'use strict';
  var AR = document.documentElement.lang === 'ar';
  var AR_D = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  function dig(s) { return AR ? String(s).replace(/[0-9]/g, function (d) { return AR_D[+d]; }) : String(s); }
  function t(a, e) { return AR ? a : e; }
  var slow = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  var OK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
  var WARN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 6v8M12 17.6v.01"/></svg>';

  /* ── إشعار يطفو فوق قاع اللوحة ثم ينسحب ── */
  function toast(box, msg, kind, tail) {
    if (!box) return;
    var h = box._dxT;
    if (!h) {
      h = document.createElement('div');
      h.className = 'dx-toasts';
      h.setAttribute('aria-live', 'polite');
      box.appendChild(h);
      box._dxT = h;
    }
    var d = document.createElement('div');
    d.className = 'dx-toast' + (kind ? ' ' + kind : '');
    d.innerHTML = '<i>' + (kind === 'warn' ? WARN : OK) + '</i><span>' + msg + '</span>' +
      (tail ? '<em>' + tail + '</em>' : '');
    h.appendChild(d);
    while (h.children.length > 2) h.removeChild(h.firstChild);
    setTimeout(function () {
      d.classList.add('out');
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 380);
    }, 3400);
  }

  /* ── حلقة تعمل فقط أثناء الظهور ──
     opt.init: مرّة واحدة عند أوّل ظهور · opt.delay: تأخير أوّل نبضة
     opt.still: بديل ثابت حين يطلب المستخدم تقليل الحركة */
  function loop(el, step, every, opt) {
    opt = opt || {};
    if (!el) return;
    if (slow) { if (opt.still) opt.still(); return; }
    var iv = null, to = null, started = false, first = true;
    function on() {
      if (started) return;
      started = true;
      if (first) { first = false; if (opt.init) opt.init(); }
      to = setTimeout(function () { to = null; step(); iv = setInterval(step, every); }, opt.delay || 0);
    }
    function off() {
      started = false;
      if (to) { clearTimeout(to); to = null; }
      if (iv) { clearInterval(iv); iv = null; }
    }
    if (!('IntersectionObserver' in window)) { on(); return; }
    new IntersectionObserver(function (es) {
      es.forEach(function (e) { e.isIntersecting ? on() : off(); });
    }, { threshold: 0.2 }).observe(el);
  }

  /* ══════ ١ · لوحة البطل: طلبات تصل، إشعارات، جرس، وعدّاد يرتفع ══════ */
  (function () {
    var pane = $('.dx-hero .dx-pane');
    if (!pane) return;
    var bell = $('#dxBell'), bn = bell ? $('b', bell) : null, n = 0;
    var kpi = $('#dxKpiOrders'), feed = $('#dxFeed');
    var orders = kpi ? (parseInt(kpi.getAttribute('data-start'), 10) || 248) : 248;

    /* العدّاد يُدار هنا وحده — لا عدّاد ثانٍ يكتب فوقه */
    function spin(to) {
      if (!kpi) return;
      var t0 = 0, dur = 1150;
      requestAnimationFrame(function f(ts) {
        if (!t0) t0 = ts;
        var p = Math.min((ts - t0) / dur, 1);
        kpi.textContent = dig(Math.round(to * (1 - Math.pow(1 - p, 3))));
        if (p < 1) requestAnimationFrame(f);
      });
    }

    var EV = [
      { m: t('طلب جديد · عطور الريان', 'New order · Riyan Perfumes'), c: 'LX26000001204', order: 1,
        row: { k: 'LX26000001204', to: t('عطور الريان · الرياض', 'Riyan Perfumes · Riyadh'),
               sub: t('قطعتان · ١.٤ كجم', '2 pcs · 1.4 kg'), cls: 'c-wait', s: t('بانتظار الاستلام', 'Awaiting pickup') } },
      { m: t('سُلّم للعميل · تحصيل ٦٠٨ ﷼', 'Delivered · SAR 608 collected'), c: 'LX26000000831' },
      { m: t('المندوب مصطفى استلم ٦ طرود', 'Courier Mustafa picked up 6 parcels'), c: 'RUH', k: 'info' },
      { m: t('طلب جديد · Khobar Fashion', 'New order · Khobar Fashion'), c: 'LX26000001211', order: 1,
        row: { k: 'LX26000001211', to: t('Khobar Fashion · الدمام', 'Khobar Fashion · Dammam'),
               sub: t('قطعة · ٠.٩ كجم', '1 pc · 0.9 kg'), cls: 'c-wait', s: t('بانتظار الاستلام', 'Awaiting pickup') } },
      { m: t('محاولة تسليم فاشلة · العميل لا يرد', 'Delivery attempt failed · no answer'), c: 'LX26000000419', k: 'warn' },
      { m: t('وصلت شاحنة من جدة · ٢٤ طردًا', 'Truck arrived from Jeddah · 24 parcels'), c: 'TR-2026-000074', k: 'info' },
      { m: t('طلب جديد · مكتبة الرياض', 'New order · Riyadh Bookstore'), c: 'LX26000001218', order: 1,
        row: { k: 'LX26000001218', to: t('مكتبة الرياض · جدة', 'Riyadh Bookstore · Jeddah'),
               sub: t('٣ قطع · ٢.٢ كجم', '3 pcs · 2.2 kg'), cls: 'c-wait', s: t('بانتظار الاستلام', 'Awaiting pickup') } },
      { m: t('تسوية متجر · أُودعت ١٢٬٤٠٠ ﷼', 'Merchant payout · SAR 12,400 sent'), c: t('عطور الريان', 'Riyan Perfumes'), k: 'info' }
    ];

    var i = 0;
    loop(pane, function () {
      var e = EV[i++ % EV.length];
      toast(pane, e.m, e.k, e.c ? dig(e.c) : '');
      if (bell && bn) {
        n++;
        bn.textContent = n > 9 ? dig(9) + '+' : dig(n);
        bell.classList.add('on', 'ring');
        setTimeout(function () { bell.classList.remove('ring'); }, 820);
      }
      if (e.order && kpi) { orders += 1; kpi.textContent = dig(orders); }
      if (e.row && feed) {
        var r = document.createElement('div');
        r.className = 'dx-row flash';
        r.innerHTML = '<span class="dx-trk">' + e.row.k + '</span>' +
          '<span class="dx-to">' + e.row.to + '<i>' + e.row.sub + '</i></span>' +
          '<span class="dx-chip ' + e.row.cls + '">' + e.row.s + '</span>';
        feed.insertBefore(r, feed.firstChild);
        while (feed.children.length > 4) feed.removeChild(feed.lastChild);
      }
    }, 3800, {
      init: function () { spin(orders); },
      delay: 1500,                                   /* بعد أن يستقرّ العدّاد */
      still: function () { if (kpi) kpi.textContent = dig(orders); }
    });
  })();

  /* ══════ ٢ · الشحنات: مرشّحات تعمل فعلاً + حالات تتقدّم حيّة ══════ */
  (function () {
    var pane = $('#dxShip');
    if (!pane) return;
    var rows = $$('.dx-row', pane), empty = $('.dx-empty', pane), btns = $$('.dx-filt', pane);

    function match(r, f) {
      return f === 'all' || (' ' + (r.getAttribute('data-f') || '') + ' ').indexOf(' ' + f + ' ') > -1;
    }
    function applyFilter() {
      var on = null;
      btns.forEach(function (b) { if (b.getAttribute('aria-pressed') === 'true') on = b; });
      var f = on ? on.getAttribute('data-f') : 'all', hits = 0;
      rows.forEach(function (r) { var h = match(r, f); r.hidden = !h; if (h) hits++; });
      if (empty) empty.hidden = hits > 0;
    }
    function recount() {                       /* الأعداد تتبع الحالة الحيّة، لا تتجمّد */
      btns.forEach(function (b) {
        var f = b.getAttribute('data-f'), n = 0, tag = $('b', b);
        rows.forEach(function (r) { if (match(r, f)) n++; });
        if (tag) tag.textContent = dig(n);
      });
    }
    recount();

    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        btns.forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
        applyFilter();
      });
    });

    /* صفّ واحد يتقدّم في مراحله أمام الزائر */
    var live = $('#dxLive', pane);
    if (!live) return;
    var chip = $('.dx-chip', live);
    var trk = $('.dx-trk', live) ? $('.dx-trk', live).textContent : '';
    var STEP = [
      { c: 'c-go', s: t('بين المراكز', 'In transit'), f: 'transit', m: t('غادرت الشاحنة جدة', 'Left Jeddah hub') },
      { c: 'c-wait', s: t('على الرفوف', 'On shelf'), f: 'shelf pickup', m: t('وصلت مركز فرز الرياض · الرفّ A‑12', 'Arrived Riyadh hub · shelf A‑12') },
      { c: 'c-go', s: t('مع المندوب', 'With courier'), f: 'courier', m: t('سُلّمت للمندوب مصطفى', 'Handed to courier Mustafa') },
      { c: 'c-ok', s: t('سُلّم', 'Delivered'), f: 'done', m: t('سُلّمت للعميل · وقّع بالاستلام', 'Delivered · signed for') }
    ];
    var k = 0;
    loop(pane, function () {
      k = (k + 1) % STEP.length;
      var st = STEP[k];
      chip.className = 'dx-chip ' + st.c + ' bump';
      chip.textContent = st.s;
      live.setAttribute('data-f', st.f);
      recount(); applyFilter();
      setTimeout(function () { chip.classList.remove('bump'); }, 600);
      toast(pane, st.m, k === 3 ? '' : 'info', trk);
    }, 4200);
  })();

  /* ══════ ٣ · محطة المركز: اختر المركز والعملية — والمسح يجري أمامك ══════ */
  (function () {
    var box = $('#dxScanBox'), pane = $('#dxHub');
    if (!box || !pane) return;
    var out = $('#dxScan'), shelf = $('#dxShelf'), tabs = $$('.dx-tab', pane), acts = $$('.dx-act', pane);
    var cShelf = $('#dxSbShelf'), cScan = $('#dxSbScan'), cWait = $('#dxSbWait');
    var nShelf = 12, nScan = 84, nWait = 3;
    var hub = 'RUH', hubName = t('مركز فرز الرياض', 'Riyadh hub'), op = 'in';
    var CODES = ['LX26000000377', 'LX26000001169', 'LX26000000559', 'LX26000000419', 'LX26000000912'];
    var ci = 0, timer = null, typing = null;

    function bump(el) {
      if (!el) return;
      el.classList.add('bump');
      setTimeout(function () { el.classList.remove('bump'); }, 650);
    }
    function OPS() {
      return {
        in: { msg: t('تم الاستلام في ', 'Received at ') + hubName,
              sh: t('الرفّ <b>A‑12</b> — اختيرت تلقائيًا بخطة الفرز', 'Shelf <b>A‑12</b> — picked automatically by the sorting plan'),
              hit: function () { nShelf++; nScan++; bump(cShelf); } },
        out: { msg: t('سُلّم للمندوب مصطفى · ', 'Handed to courier Mustafa · ') + hub,
               sh: t('<b>٦</b> طرود في عهدة المندوب الآن', '<b>6</b> parcels now with this courier'),
               hit: function () { if (nShelf > 0) nShelf--; nScan++; bump(cShelf); } },
        truck: { msg: t('حُمّل على الشاحنة BG‑55102 · ', 'Loaded onto truck BG‑55102 · ') + hub + ' → RUH',
                 sh: t('كشف التحميل: <b>٢٤</b> طردًا — مُغلق', 'Load sheet: <b>24</b> parcels — closed'),
                 hit: function () { nScan++; nWait++; bump(cWait); } }
      }[op];
    }
    function paint() {
      if (cShelf) cShelf.textContent = dig(nShelf);
      if (cScan) cScan.textContent = dig(nScan);
      if (cWait) cWait.textContent = dig(nWait);
    }
    paint();

    function run() {
      clearTimeout(timer); clearInterval(typing);
      box.classList.remove('ok');
      if (shelf) shelf.classList.remove('show');
      var code = CODES[ci++ % CODES.length], n = 0;
      out.textContent = '';
      typing = setInterval(function () {
        out.textContent = code.slice(0, n);   /* رقم التتبّع باركود: يبقى لاتينيًا */
        if (n++ >= code.length) {
          clearInterval(typing);
          box.classList.add('beam');
          setTimeout(function () {
            box.classList.remove('beam');
            box.classList.add('ok');
            var o = OPS();
            o.hit(); paint();
            if (shelf) { shelf.innerHTML = o.sh; shelf.classList.add('show'); }
            toast(pane, o.msg, '', code);
            timer = setTimeout(run, 2600);
          }, 820);
        }
      }, 52);
    }

    tabs.forEach(function (b) {
      b.addEventListener('click', function () {
        tabs.forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
        hub = b.getAttribute('data-hub');
        hubName = b.getAttribute('data-name');
        if (!slow) run();
      });
    });
    acts.forEach(function (b) {
      b.addEventListener('click', function () {
        acts.forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
        op = b.getAttribute('data-op');
        if (!slow) run();
      });
    });

    if (slow) { out.textContent = CODES[0]; if (shelf) { shelf.innerHTML = OPS().sh; shelf.classList.add('show'); } return; }
    var started = false;
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting) { if (!started) { started = true; run(); } }
          else { started = false; clearTimeout(timer); clearInterval(typing); }
        });
      }, { threshold: 0.25 }).observe(pane);
    } else { run(); }
  })();

  /* ══════ ٤ · البوليصة: اطبع دفعة اليوم ══════ */
  (function () {
    var awb = $('#dxAwb'), btn = $('#dxPrint'), cnt = $('#dxBatch');
    if (!awb || !btn || !cnt) return;
    var batch = 48;
    cnt.textContent = dig(batch);
    btn.addEventListener('click', function () {
      if (batch === 0) { toast(awb, t('لا توجد بوليصات في الطابور', 'Nothing queued'), 'info'); return; }
      awb.classList.add('printing');
      setTimeout(function () { awb.classList.remove('printing'); }, 1000);
      toast(awb, t('أُرسلت ', 'Sent ') + dig(batch) + t(' بوليصة إلى الطابعة الحرارية', ' labels to the thermal printer'), '');
      batch = 0; cnt.textContent = dig(batch);
    });
    /* طلبات جديدة تُراكم الطابور من جديد */
    loop(awb, function () { batch++; cnt.textContent = dig(batch); }, 2600, { delay: 2600 });
  })();

  /* ══════ ٥ · الشبكة: رحلة حيّة بين المراكز ══════ */
  (function () {
    var net = $('.dx-net'), bar = $('#dxTripBar'), id = $('#dxTripId'), state = $('#dxTripState');
    if (!net || !bar) return;
    var TR = [
      { i: 'TR-2026-000074', a: 'JED', b: 'RUH', p: 'BG-55102', d: t('سالم كاظم', 'Salem Kazem'), n: 24, e: '21:00', late: 0 },
      { i: 'TR-2026-000081', a: 'DMM', b: 'RUH', p: 'BG-41780', d: t('ماجد الحربي', 'Majed Alharbi'), n: 17, e: '23:40', late: 14 },
      { i: 'TR-2026-000088', a: 'RUH', b: 'ABH', p: 'BG-22465', d: t('تركي الشمري', 'Turki Alshammari'), n: 31, e: '04:15', late: 0 }
    ];
    var k = 0, p = 0, cur = TR[0], warned = false;
    function load() {
      cur = TR[k % TR.length]; p = 0; warned = false;
      if (id) id.textContent = cur.i;
      if (state) state.textContent = t('في الطريق', 'In transit');
      $('#dxTripA').textContent = cur.a;
      $('#dxTripB').textContent = cur.b;
      $('#dxTripP').textContent = cur.p;
      $('#dxTripD').textContent = cur.d;
      $('#dxTripN').textContent = dig(cur.n);
      $('#dxTripE').textContent = dig(cur.e);
      bar.style.inlineSize = '0%';
    }
    load();
    loop(net, function () {
      p += 9;
      if (p >= 100) {
        p = 100; bar.style.inlineSize = '100%';
        if (state) state.textContent = t('تم التفريغ', 'Unloaded');
        toast(net, t('وصلت الرحلة · فُرّغ ', 'Trip arrived · ') + dig(cur.n) + t(' طردًا', ' parcels unloaded'), '', cur.i);
        k++;
        setTimeout(load, 2200);
        return;
      }
      bar.style.inlineSize = p + '%';
      if (!warned && cur.late && p > 55) {
        warned = true;
        toast(net, t('تأخّر الوصول ', 'Running ') + dig(cur.late) + t(' دقيقة · أُبلغ مركز الوجهة', ' min late · destination hub notified'), 'warn', cur.i);
      }
    }, 900, { still: function () { bar.style.inlineSize = '62%'; } });
  })();

  /* ══════ ٦ · ذكاء الطلب: رؤى تتبدّل ══════ */
  (function () {
    var wrap = $('#dxIns'), txt = $('#dxInsTxt');
    if (!wrap || !txt) return;
    var IN = AR ? [
      'أعلى نموّ هذا الشهر في <b>عسير</b> — ارتفاع ٣١٪ بعد إضافة مندوبَين.',
      'نجاح التسليم من أول محاولة في <b>المدينة</b> أدنى من المتوسط بـ <b>٧</b> نقاط.',
      'ذروة الطلب <b>الأحد ٧–٩ مساءً</b> — ٢٢٪ من طلبات الأسبوع كاملة.',
      'متوسط قيمة الطلب في <b>الرياض</b> ٢٨٤ ﷼ — أعلى من المتوسط العام بـ ١٩٪.',
      '<b>١٤٪</b> من مرتجعات الشهر سببها عنوان ناقص — يستحق حقلًا إلزاميًا.'
    ] : [
      'Fastest growth this month is <b>Asir</b> — up 31% after adding two couriers.',
      'First-attempt delivery success in <b>Madinah</b> runs <b>7</b> points below average.',
      'Demand peaks <b>Sunday 7–9 pm</b> — 22% of the entire week’s orders.',
      'Average order value in <b>Riyadh</b> is SAR 284 — 19% above the overall average.',
      '<b>14%</b> of this month’s returns trace to an incomplete address — worth making it required.'
    ];
    var i = 0;
    txt.innerHTML = IN[0];
    loop(wrap, function () {
      i++;
      txt.style.opacity = '0';
      setTimeout(function () { txt.innerHTML = IN[i % IN.length]; txt.style.opacity = '1'; }, 320);
    }, 5400, { delay: 5400 });   /* تُقرأ الرؤية الأولى قبل أن تتبدّل */
  })();
})();
/* nx:browserjs */
/* ══ متصفّح شاشات المنصّة ══ */
(function () {
  'use strict';
  var root = document.getElementById('dxBrowser');
  if (!root) return;
  var caps; try { caps = JSON.parse(root.getAttribute('data-caps')); } catch (e) { return; }
  var tabs = [].slice.call(root.querySelectorAll('.dx-nav button'));
  var imgs = [].slice.call(root.querySelectorAll('.dx-win-shot img'));
  var elU = document.getElementById('dxBrUrl'), elT = document.getElementById('dxBrTitle');
  var elD = document.getElementById('dxBrDesc'), elC = document.getElementById('dxBrCount');
  var AR = document.documentElement.lang === 'ar';
  var AR_D = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
  function dig(s) { return AR ? String(s).replace(/[0-9]/g, function (d) { return AR_D[+d]; }) : String(s); }
  var at = 0;

  function show(n) {
    n = (n + caps.length) % caps.length;
    at = n;
    tabs.forEach(function (b, i) { b.setAttribute('aria-selected', String(i === n)); });
    imgs.forEach(function (im, i) {
      if (i === n) { im.removeAttribute('loading'); im.classList.add('on'); }
      else im.classList.remove('on');
    });
    /* حمّل الجارتين مسبقًا فلا ينتظر الزائر عند التنقّل */
    [n + 1, n - 1].forEach(function (k) {
      var im = imgs[(k + imgs.length) % imgs.length];
      if (im) im.removeAttribute('loading');
    });
    var c = caps[n];
    elU.textContent = c.u; elT.textContent = c.t; elD.textContent = c.d;
    elC.textContent = dig(n + 1) + ' / ' + dig(caps.length);
  }

  tabs.forEach(function (b, i) { b.addEventListener('click', function () { show(i); }); });
  document.getElementById('dxBrPrev').addEventListener('click', function () { show(at - 1); });
  document.getElementById('dxBrNext').addEventListener('click', function () { show(at + 1); });
  root.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight') { show(AR ? at - 1 : at + 1); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { show(AR ? at + 1 : at - 1); e.preventDefault(); }
  });
  show(0);
})();
/* /nx:browserjs */
})();
