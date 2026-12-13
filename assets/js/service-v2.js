/* NX service pages v2 behaviour (Hub-managed service pages, body.sv2).
   Everything shared with the home (module explorer autoplay [data-x-show], timeline,
   sticky CTA, card glow) comes from home-v2.js; this file only adds the hero window tilt
   and pauses the blueprint animation while it is off screen. */
(function () {
  'use strict';
  if (!document.body.classList.contains('sv2')) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var hero = document.querySelector('.x-hero');
  var win = document.querySelector('.sv-win');
  if (hero && win && !reduce && window.matchMedia('(pointer:fine)').matches) {
    hero.addEventListener('pointermove', function (e) {
      var r = hero.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      win.style.setProperty('--ry', (x * 9).toFixed(2) + 'deg');
      win.style.setProperty('--rx', (-y * 6).toFixed(2) + 'deg');
    });
    hero.addEventListener('pointerleave', function () {
      win.style.setProperty('--ry', '0deg');
      win.style.setProperty('--rx', '0deg');
    });
  }

  // pause the looping blueprint-to-live animation when the hero is not visible
  var screen = document.querySelector('.sv-screen');
  if (screen && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      var on = es[0].isIntersecting && !document.hidden;
      screen.closest('.sv-bp').classList.toggle('sv-off', !on);
    }).observe(screen);
  }
})();
