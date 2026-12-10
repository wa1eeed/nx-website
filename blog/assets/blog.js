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
        navigator.share({ title: b.getAttribute('data-title') || document.title, text: b.getAttribute('data-text') || undefined, url: b.getAttribute('data-url') || location.href }).catch(function () {});
      });
    });
  }

  // ---- search on the blog home ----
  var input = $('.bx-search input');
  if (input) {
    var cards = $$('.bx-list .bx-card');
    var none = $('.bx-noresults');
    input.addEventListener('input', function () {
      var q = input.value.trim().toLowerCase();
      var shown = 0;
      cards.forEach(function (c) {
        var hit = !q || (c.getAttribute('data-search') || '').indexOf(q) !== -1;
        c.style.display = hit ? '' : 'none';
        if (hit) shown++;
      });
      if (none) none.hidden = shown > 0;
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

  // ---- listen: reads the article aloud with the device's own voice ----
  var listen = $('.bx-listen');
  var mListen = $('.bx-mbar-listen');
  var synth = window.speechSynthesis;
  if (!listen || !synth || !window.SpeechSynthesisUtterance) return;

  var lang = listen.getAttribute('data-lang');
  var label = $('.bx-listen-t', listen);
  var icon = $('.bx-listen-i', listen);
  var PLAY = icon.innerHTML;
  var PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
  var voice = null;
  var queue = [];
  var state = 'idle';

  function pickVoice() {
    var vs = synth.getVoices();
    var want = lang === 'ar' ? ['ar-SA', 'ar'] : ['en-GB', 'en-US', 'en'];
    for (var i = 0; i < want.length && !voice; i++) {
      for (var j = 0; j < vs.length; j++) {
        if (vs[j].lang && vs[j].lang.replace('_', '-').toLowerCase().indexOf(want[i].toLowerCase()) === 0) { voice = vs[j]; break; }
      }
    }
    var ok = !!voice;
    listen.hidden = !ok;
    if (mListen) mListen.hidden = !ok;
  }
  pickVoice();
  if (synth.onvoiceschanged !== undefined) synth.onvoiceschanged = pickVoice;

  function chunks() {
    var parts = [];
    var h1 = $('.bx-post-hero h1');
    if (h1) parts.push(h1.textContent);
    $$('.bx-summary p, .bx-summary li, .bx-article > h2, .bx-article > h3, .bx-article > p, .bx-article > ul > li, .bx-article > ol > li, .bx-article blockquote p').forEach(function (el) {
      var t = el.textContent.replace(/\s+/g, ' ').trim();
      if (t) parts.push(t);
    });
    // Short pieces: some engines stop on long utterances.
    var out = [];
    parts.forEach(function (t) {
      (t.match(/[^.!?؟]+[.!?؟]*\s*/g) || [t]).forEach(function (s) {
        while (s.length > 220) { var k = s.lastIndexOf(' ', 220); if (k < 80) k = 220; out.push(s.slice(0, k)); s = s.slice(k); }
        if (s.trim()) out.push(s);
      });
    });
    return out;
  }

  function setUi(s) {
    state = s;
    var on = s === 'playing';
    listen.classList.toggle('on', on);
    if (mListen) mListen.classList.toggle('on', on);
    icon.innerHTML = on ? PAUSE : PLAY;
    label.textContent = listen.getAttribute(on ? 'data-l-pause' : s === 'paused' ? 'data-l-resume' : 'data-l-play');
  }

  function speakNext() {
    if (!queue.length) { setUi('idle'); return; }
    var u = new SpeechSynthesisUtterance(queue.shift());
    u.voice = voice; u.lang = voice.lang; u.rate = lang === 'ar' ? 0.95 : 1;
    u.onend = function () { if (state === 'playing') speakNext(); };
    synth.speak(u);
  }

  function toggle() {
    if (state === 'idle') { synth.cancel(); queue = chunks(); setUi('playing'); speakNext(); }
    else if (state === 'playing') { synth.pause(); setUi('paused'); }
    else { synth.resume(); setUi('playing'); }
  }
  listen.addEventListener('click', toggle);
  if (mListen) mListen.addEventListener('click', toggle);
  window.addEventListener('pagehide', function () { synth.cancel(); });
})();
