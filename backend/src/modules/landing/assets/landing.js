/* NX Campaign Engine — minimal client script (Spec §17: minimal JS).
   Sticky mobile CTA, section reveal, and the first-party tracking beacon (Spec §39):
   page view + CTA clicks to /t/e on the same origin. Nothing here is needed to read
   the page; previews never send events. */
(function () {
  'use strict';
  var sticky = document.querySelector('.lp-sticky');
  if (sticky) {
    var hero = document.querySelector('.lp-s-hero');
    var onScroll = function () {
      var past = hero ? hero.getBoundingClientRect().bottom < 0 : window.scrollY > 400;
      sticky.classList.toggle('is-on', past);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
  if ('IntersectionObserver' in window && document.body.classList.contains('lp-anim')) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('lp-in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -10% 0px' });
    document.querySelectorAll('.lp-s:not(.lp-s-hero)').forEach(function (s) { io.observe(s); });
  }

  // ---- first-party beacon (same origin, no third parties, no personal data) ----
  var pid = parseInt(document.body.getAttribute('data-lp-page') || '', 10);
  if (location.pathname.indexOf('/_preview/') !== -1 || !window.fetch) return;
  function send(body) {
    body.page_id = isNaN(pid) ? null : pid;
    body.path = location.pathname;
    try {
      fetch('/t/e', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        .catch(function () {});
    } catch (e) {}
  }
  send({ type: 'page_view', query: location.search.slice(1), referrer: document.referrer || '' });
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('[data-lp-cta]') : null;
    if (!a) return;
    send({ type: 'cta_click', action: a.getAttribute('data-lp-cta'), goal: a.getAttribute('data-lp-goal') || '', cta: (a.textContent || '').trim().slice(0, 40) });
  }, true);
})();
