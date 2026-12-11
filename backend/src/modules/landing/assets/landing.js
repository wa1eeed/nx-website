/* NX Campaign Engine — minimal client script (Spec §17: minimal JS).
   Sticky mobile CTA and section reveal. Analytics/attribution beacons are added
   by the Tracking Engine (milestone M3); nothing here is required to read the page. */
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
})();
