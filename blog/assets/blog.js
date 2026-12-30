// NX Blog: sharing, search, reading progress, table of contents and "listen".
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // ---- copy link ----
  $$('.bx-copy').forEach(function (b) {
    b.addEventListener('click', function () {
      var url = b.getAttribute('data-url') || location.href;
      var done = function () {
        b.classList.add('ok');
        var old = b.getAttribute('title');
        b.setAttribute('title', b.getAttribute('data-copied'));
        setTimeout(function () { b.classList.remove('ok'); if (old) b.setAttribute('title', old); }, 1800);
      };
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () {});
    });
  });

  // ---- native share (phones) ----
  if (navigator.share) {
    $$('.bx-native').forEach(function (b) {
      b.hidden = false;
      b.addEventListener('click', function () {
        // One message with the link inside it: WhatsApp and others then build
        // the link preview (image, title) from the link in the text.
        var text = b.getAttribute('data-text');
        var data = text ? { title: b.getAttribute('data-title') || document.title, text: text } : { title: document.title, url: b.getAttribute('data-url') || location.href };
        navigator.share(data).catch(function () {});
      });
    });
  }

  // ---- search + "show more" on the blog home ----
  var input = $('.bx-search input');
  var all = $('.bx-all');
  if (input && all) {
    var cards = $$('.bx-card', all);
    var none = $('.bx-noresults', all);
    var head = $('.bx-sec-h h2', all);
    var count = $('.bx-count', all);
    var moreWrap = $('.bx-more-wrap', all);
    var countText = count ? count.textContent : '';
    var root = document.documentElement;
    input.addEventListener('input', function () {
      var q = input.value.trim().toLowerCase();
      root.classList.toggle('bx-searching', !!q);
      var shown = 0;
      cards.forEach(function (c) {
        var hit = !q || (c.getAttribute('data-search') || '').indexOf(q) !== -1;
        c.classList.toggle('bx-miss', !hit);
        if (hit) shown++;
      });
      if (none) none.hidden = !q || shown > 0;
      if (head) head.textContent = head.getAttribute(q ? 'data-l-search' : 'data-l-default');
      if (count) count.textContent = q ? String(shown) : countText;
      if (q && all.getBoundingClientRect().top < 0) all.scrollIntoView({ block: 'start' });
    });
    var moreBtn = $('.bx-more-btn', all);
    if (moreBtn) moreBtn.addEventListener('click', function () {
      var hidden = $$('.bx-card.bx-more', all);
      hidden.slice(0, 9).forEach(function (c) { c.classList.remove('bx-more'); });
      if (hidden.length <= 9 && moreWrap) moreWrap.hidden = true;
    });
  }

  // ---- reading progress + mobile bar + back to top ----
  var bar = $('.bx-progress span');
  var mbar = $('.bx-mbar');
  var article = $('.bx-article');
  var hero = $('.bx-post-hero');
  if (bar && article) {
    var onScroll = function () {
      var r = article.getBoundingClientRect();
      var total = r.height - window.innerHeight * 0.6;
      var p = Math.min(1, Math.max(0, -r.top / (total > 0 ? total : 1)));
      bar.style.width = (p * 100) + '%';
      if (mbar && hero) mbar.classList.toggle('show', hero.getBoundingClientRect().bottom < 0);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
  $$('.bx-top').forEach(function (b) { b.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); }); });

  // ---- table of contents highlight ----
  var links = $$('.bx-toc a');
  if (links.length && 'IntersectionObserver' in window) {
    var map = {};
    links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        links.forEach(function (a) { a.classList.remove('on'); });
        if (map[e.target.id]) map[e.target.id].classList.add('on');
      });
    }, { rootMargin: '-90px 0px -70% 0px' });
    Object.keys(map).forEach(function (id) { var h = document.getElementById(id); if (h) io.observe(h); });
  }

  // ---- listen: natural-voice audio of the article ----
  var box = $('.bx-audio');
  if (!box) return;
  var audio = $('audio', box);
  var btn = $('.bx-audio-btn', box);
  var icon = $('.bx-audio-i', box);
  var barEl = $('.bx-audio-bar', box);
  var seek = $('.bx-audio-seek', box);
  var cur = $('.bx-audio-time', box);
  var dur = $('.bx-audio-dur', box);
  var rateBtn = $('.bx-audio-rate', box);
  var waveBars = box.querySelectorAll('.bx-wave span');
  var mListen = $('.bx-mbar-listen');
  var PLAY = icon.innerHTML;
  var PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
  var rates = [1, 1.25, 1.5, 0.9];
  var ri = 0;
  var fmt = function (x) { x = Math.max(0, Math.floor(x || 0)); return Math.floor(x / 60) + ':' + ('0' + (x % 60)).slice(-2); };
  function ui() {
    var on = !audio.paused;
    box.classList.toggle('on', on);
    icon.innerHTML = on ? PAUSE : PLAY;
    btn.setAttribute('aria-label', box.getAttribute(on ? 'data-l-pause' : 'data-l-play'));
    if (mListen) { mListen.classList.toggle('on', on); $('svg', mListen).outerHTML = on ? PAUSE : PLAY; }
  }
  function toggle() {
    barEl.hidden = false;
    if (audio.paused) audio.play().catch(function () {}); else audio.pause();
  }
  btn.addEventListener('click', toggle);
  if (mListen) mListen.addEventListener('click', toggle);
  audio.addEventListener('play', ui);
  audio.addEventListener('pause', ui);
  audio.addEventListener('ended', function () { audio.currentTime = 0; ui(); });
  audio.addEventListener('loadedmetadata', function () { if (isFinite(audio.duration)) { seek.max = Math.floor(audio.duration); dur.textContent = fmt(audio.duration); } });
  audio.addEventListener('timeupdate', function () {
    if (!seek.dragging) seek.value = Math.floor(audio.currentTime);
    cur.textContent = fmt(audio.currentTime);
    if (waveBars.length && isFinite(audio.duration) && audio.duration > 0) {
      var played = Math.round((audio.currentTime / audio.duration) * waveBars.length);
      waveBars.forEach(function (b, i) { b.classList.toggle('played', i < played); });
    }
  });
  seek.addEventListener('input', function () { seek.dragging = true; cur.textContent = fmt(seek.value); });
  seek.addEventListener('change', function () { audio.currentTime = Number(seek.value); seek.dragging = false; });
  rateBtn.addEventListener('click', function () { ri = (ri + 1) % rates.length; audio.playbackRate = rates[ri]; rateBtn.textContent = rates[ri] + '×'; });
})();
