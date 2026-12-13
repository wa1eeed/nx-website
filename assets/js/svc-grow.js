/* Static NX Grow page: fills the result meters when they scroll into view (moved out of the inline <script>). */
(function () {
  var mt = document.getElementById('meters');
  if (!mt || !('IntersectionObserver' in window)) return;
  var mio = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (e.isIntersecting) {
        e.target.querySelectorAll('.fill').forEach(function (f) { f.style.width = f.dataset.w + '%'; });
        mio.unobserve(e.target);
      }
    });
  }, { threshold: 0.3 });
  mio.observe(mt);
})();
