/* Static NX Scale page: 3D tilt and idle float of the hero stack (moved out of the inline <script>). */
(function () {
  var stack = document.getElementById('stack');
  var stage = stack && stack.closest('.stage');
  if (!stage) return;
  var raf;
  stage.addEventListener('mousemove', function (e) {
    var r = stage.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width - 0.5;
    var y = (e.clientY - r.top) / r.height - 0.5;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(function () {
      stack.style.transform = 'rotateY(' + (x * 16) + 'deg) rotateX(' + (-y * 14) + 'deg)';
    });
  });
  stage.addEventListener('mouseleave', function () { stack.style.transform = 'rotateY(0) rotateX(0)'; });
  var t = 0;
  (function float() {
    if (!stage.matches(':hover')) {
      t += 0.012;
      stack.style.transform = 'rotateY(' + (Math.sin(t) * 6) + 'deg) rotateX(' + (Math.cos(t * 0.8) * 3) + 'deg)';
    }
    requestAnimationFrame(float);
  })();
})();
