/* NX home page v2 behaviour (loaded only by the Hub-managed home page, body.hv2).
 * nx.js already handles reveal (.rv), count-up (.band), FAQ, the platform card (.nxv)
 * and the screen carousels. This file adds: card spotlight, the "where are you now?"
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

  // film sound toggle (owner 6.69): a film with a sound track (video[data-sound]) starts muted
  // (autoplay rule); one tap turns the voice and music on and restarts it from the top the first time.
  function addSound(fr, v) {
    var play = function () { var p = v.play(); if (p && p.catch) p.catch(function () {}); };
    var ar = (document.documentElement.lang || '').indexOf('ar') === 0;
    var snd = document.createElement('button');
    snd.type = 'button'; snd.className = 'x-film-sound';
    snd.innerHTML = '<svg class="ic-off" viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg><svg class="ic-on" viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg><span></span>';
    var setSnd = function () {
      fr.classList.toggle('sound', !v.muted);
      snd.setAttribute('aria-pressed', v.muted ? 'false' : 'true');
      var t = v.muted ? (ar ? 'تشغيل الصوت' : 'Sound on') : (ar ? 'كتم الصوت' : 'Mute');
      snd.setAttribute('aria-label', t); snd.querySelector('span').textContent = t;
    };
    snd.addEventListener('click', function () {
      v.muted = !v.muted;
      if (!v.muted) { if (v.currentTime > 1 && v.dataset.heard !== '1') v.currentTime = 0; v.dataset.heard = '1'; play(); }
      setSnd();
    });
    v.addEventListener('volumechange', setSnd);
    fr.appendChild(snd); setSnd();
  }
  // company film: muted autoplay while on screen (never with reduced motion), button pauses/resumes
  document.querySelectorAll('[data-x-film]').forEach(function (fr) {
    var v = fr.querySelector('video'), btn = fr.querySelector('.x-film-play');
    if (!v) return;
    var userPaused = false;
    var set = function () { fr.classList.toggle('playing', !v.paused); if (btn) btn.setAttribute('aria-pressed', v.paused ? 'false' : 'true'); };
    v.addEventListener('playing', set); v.addEventListener('pause', set); v.addEventListener('ended', set);
    var play = function () { var p = v.play(); if (p && p.catch) p.catch(function () {}); };
    if (btn) btn.addEventListener('click', function () { if (v.paused) { userPaused = false; play(); } else { userPaused = true; v.pause(); } });
    if (v.hasAttribute('data-sound')) addSound(fr, v);
    if (!reduce && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) { if (!userPaused) { v.preload = 'auto'; play(); } } else if (!v.paused) v.pause();
      }, { threshold: 0.45 }).observe(fr);
    }
  });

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
