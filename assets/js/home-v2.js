/* NX home page v2 behaviour (loaded only by the Hub-managed home page, body.hv2).
 * nx.js already handles reveal (.rv), count-up (.band), FAQ, the platform card (.nxv)
 * and the work carousel. This file adds: card spotlight, work-card tilt + focus, the "where are you now?"
 * chooser, the process timeline progress, a subtle hero tilt and the mobile sticky CTA. */
(function () {
  'use strict';
  if (!document.body.classList.contains('hv2')) return;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // spotlight that follows the pointer on service cards
  document.querySelectorAll('.x-card').forEach(function (c) {
    c.addEventListener('pointermove', function (e) {
      var r = c.getBoundingClientRect();
      c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      c.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });

  // "where are you now?" chooser: accessible tabs (arrow keys, Home/End)
  document.querySelectorAll('[data-x-tabs]').forEach(function (root) {
    var tabs = Array.prototype.slice.call(root.querySelectorAll('[role="tab"]'));
    function select(t, focus) {
      tabs.forEach(function (o) {
        var on = o === t;
        o.setAttribute('aria-selected', on ? 'true' : 'false');
        o.tabIndex = on ? 0 : -1;
        var p = document.getElementById(o.getAttribute('aria-controls'));
        if (p) p.hidden = !on;
      });
      if (focus) t.focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(t); });
      t.addEventListener('keydown', function (e) {
        var rtl = document.dir === 'rtl', k = e.key, n = null;
        if (k === (rtl ? 'ArrowLeft' : 'ArrowRight')) n = tabs[(i + 1) % tabs.length];
        else if (k === (rtl ? 'ArrowRight' : 'ArrowLeft')) n = tabs[(i - 1 + tabs.length) % tabs.length];
        else if (k === 'Home') n = tabs[0];
        else if (k === 'End') n = tabs[tabs.length - 1];
        if (n) { e.preventDefault(); select(n, true); }
      });
    });
  });

  // process timeline: line fills and steps light up as the section scrolls by
  var steps = document.querySelector('.x-steps');
  if (steps) {
    var items = steps.querySelectorAll('.x-step');
    var onScroll = function () {
      var r = steps.getBoundingClientRect(), vh = window.innerHeight;
      var p = Math.max(0, Math.min(1, (vh * 0.75 - r.top) / (r.height + vh * 0.3)));
      if (reduce) p = 1;
      steps.style.setProperty('--p', p.toFixed(3));
      items.forEach(function (it, i) { it.classList.toggle('on', p >= i / items.length); });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // hero: the platform card tilts gently towards the pointer (desktop, motion allowed)
  var stage = document.querySelector('.x-stage .nxv');
  var hero = document.querySelector('.x-hero');
  if (stage && hero && !reduce && matchMedia('(pointer:fine)').matches) {
    hero.addEventListener('pointermove', function (e) {
      var r = hero.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      stage.style.setProperty('--ry', (x * 8).toFixed(2) + 'deg');
      stage.style.setProperty('--rx', (-y * 6).toFixed(2) + 'deg');
    });
    hero.addEventListener('pointerleave', function () { stage.style.setProperty('--ry', '0deg'); stage.style.setProperty('--rx', '0deg'); });
  }

  // work showcase: pointer tilt + spotlight per card (desktop), and the card at the
  // carousel's start edge is marked .is-on so the auto-scroll always has a lit card
  var workRow = document.querySelector('#work .work');
  if (workRow) {
    var wcs = Array.prototype.slice.call(workRow.querySelectorAll('.work-card'));
    if (!reduce && matchMedia('(pointer:fine)').matches) {
      wcs.forEach(function (c) {
        c.addEventListener('pointermove', function (e) {
          var r = c.getBoundingClientRect();
          var x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
          c.classList.add('tilting');
          c.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
          c.style.setProperty('--my', (y * 100).toFixed(1) + '%');
          c.style.setProperty('--ry', ((x - 0.5) * 7).toFixed(2) + 'deg');
          c.style.setProperty('--rx', ((0.5 - y) * 6).toFixed(2) + 'deg');
        });
        c.addEventListener('pointerleave', function () {
          c.classList.remove('tilting');
          c.style.setProperty('--ry', '0deg'); c.style.setProperty('--rx', '0deg');
        });
      });
    }
    var rtlRow = getComputedStyle(workRow).direction === 'rtl';
    var lightStart = function () {
      var rr = workRow.getBoundingClientRect(), best = null, bd = 1e9;
      wcs.forEach(function (c) {
        var cr = c.getBoundingClientRect();
        var d = Math.abs(rtlRow ? rr.right - cr.right : cr.left - rr.left);
        if (d < bd) { bd = d; best = c; }
      });
      wcs.forEach(function (c) { c.classList.toggle('is-on', c === best); });
    };
    var lt = null;
    workRow.addEventListener('scroll', function () { clearTimeout(lt); lt = setTimeout(lightStart, 80); }, { passive: true });
    window.addEventListener('resize', lightStart);
    lightStart();
  }

  // mobile sticky CTA: shows after the hero, hides near the contact form
  var sticky = document.querySelector('.x-sticky');
  var contact = document.getElementById('contact');
  if (sticky && hero) {
    var heroOut = false, formIn = false;
    var upd = function () { sticky.classList.toggle('show', heroOut && !formIn); var on = heroOut && !formIn; sticky.setAttribute('aria-hidden', on ? 'false' : 'true'); sticky.inert = !on; };
    new IntersectionObserver(function (es) { heroOut = !es[0].isIntersecting; upd(); }).observe(hero);
    if (contact) new IntersectionObserver(function (es) { formIn = es[0].isIntersecting; upd(); }, { threshold: 0.15 }).observe(contact);
  }
})();
