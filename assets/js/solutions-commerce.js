/* Moved from the identical inline <script> of /{ar,en}/solutions/ and /solutions/commerce/* (Hub import). */
(function () {
/* ══ شاشات كروت الحلول ══
   الحركة كلّها في CSS؛ هذا يفتحها عند الظهور ويغلقها عند المغادرة،
   فلا مؤقّتات تعمل خارج الشاشة. والمرور بالمؤشّر يعيد تشغيل العرض. */
(function () {
  'use strict';
  var slow = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var all = [].slice.call(document.querySelectorAll('.pc-ui'));
  if (!all.length) return;

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { e.target.classList.toggle('on', e.isIntersecting); });
    }, { threshold: 0.3 });
    all.forEach(function (el) { io.observe(el); });
  } else {
    all.forEach(function (el) { el.classList.add('on'); });
  }

  if (slow) return;
  all.forEach(function (el) {
    var card = el.closest ? el.closest('.plat-card') : null;
    if (!card) return;
    var armed = true;
    function replay() {
      if (!armed || !el.classList.contains('on')) return;
      armed = false;
      el.classList.remove('on');
      void el.offsetWidth;                 /* إعادة التدفّق تُعيد بدء الحركة */
      el.classList.add('on');
      setTimeout(function () { armed = true; }, 1300);
    }
    card.addEventListener('mouseenter', replay);
    card.addEventListener('focus', replay);
  });
})();
})();
