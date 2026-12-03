/* Vitrine presentation pages — shared behaviour.
   Every feature fails safe: no storage, no clipboard, no IntersectionObserver → the page still works. */
(function () {
  'use strict';

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Remember an explicit language choice so the root redirect never fights the visitor.
  document.querySelectorAll('[data-lang][data-lang-key]').forEach(function (link) {
    link.addEventListener('click', function () {
      try { localStorage.setItem(link.getAttribute('data-lang-key'), link.getAttribute('data-lang')); } catch (e) {}
    });
  });

  // Hero: the real app recording. Mobile poster, play/pause button (WCAG 2.2.2),
  // paused with reduced motion and whenever it is off screen.
  var hero = document.querySelector('[data-hero-video]');
  var toggle = document.querySelector('[data-hero-toggle]');
  if (hero) {
    var small = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
    if (small && hero.getAttribute('data-poster-small')) hero.setAttribute('poster', hero.getAttribute('data-poster-small'));
    var userPaused = reduce;
    var setState = function () {
      if (toggle) {
        toggle.setAttribute('aria-pressed', hero.paused ? 'true' : 'false');
        toggle.setAttribute('aria-label', hero.paused ? toggle.getAttribute('data-label-play') : toggle.getAttribute('data-label-pause'));
      }
    };
    var play = function () { var p = hero.play(); if (p && p.catch) p.catch(function () { setState(); }); };
    if (reduce) { hero.removeAttribute('autoplay'); hero.pause(); }
    hero.addEventListener('play', setState);
    hero.addEventListener('pause', setState);
    if (toggle) {
      toggle.hidden = false;
      toggle.addEventListener('click', function () {
        if (hero.paused) { userPaused = false; play(); } else { userPaused = true; hero.pause(); }
      });
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting) { if (!userPaused) play(); } else if (!hero.paused) hero.pause();
      }, { threshold: 0.15 }).observe(hero);
    }
    setState();
  }

  // Copy buttons (the agent prompt). The text lives only in data-copy.
  var live;
  function announce(msg) {
    if (!live) {
      live = document.createElement('p');
      live.className = 'sr-only';
      live.setAttribute('aria-live', 'polite');
      document.body.appendChild(live);
    }
    live.textContent = '';
    setTimeout(function () { live.textContent = msg; }, 50);
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    var label = btn.querySelector('[data-copy-label]') || btn;
    var original = label.textContent;
    var busy = false;
    btn.addEventListener('click', function () {
      if (busy) return;
      var text = btn.getAttribute('data-copy');
      var done = function (ok) {
        busy = true;
        var msg = btn.getAttribute(ok ? 'data-copied' : 'data-copy-failed');
        announce(msg);
        label.textContent = msg;
        setTimeout(function () { label.textContent = original; busy = false; }, 2000);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(legacyCopy(text)); });
      } else {
        done(legacyCopy(text));
      }
    });
  });

  // Stagger index for grids.
  document.querySelectorAll('[data-stagger]').forEach(function (list) {
    Array.prototype.forEach.call(list.children, function (el, i) { el.style.setProperty('--i', String(i % 9)); });
  });

  // Scroll reveal: sections glide in once. Skipped entirely with reduced motion or without IO.
  var reveals = document.querySelectorAll('[data-reveal]');
  var staggers = document.querySelectorAll('[data-stagger]');
  var consoles = document.querySelectorAll('.console');
  if (!reduce && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    reveals.forEach(function (el) { el.classList.add('will-reveal'); io.observe(el); });
    staggers.forEach(function (el) { el.classList.add('will-stagger'); io.observe(el); });
    consoles.forEach(function (el) { io.observe(el); });
  } else {
    consoles.forEach(function (el) { el.classList.add('no-anim'); });
  }

  // Quick-nav capsule appears once the hero is scrolled past.
  var capsule = document.querySelector('.capsule');
  var top = document.querySelector('.hero');
  if (capsule && top && 'IntersectionObserver' in window) {
    capsule.inert = true;
    new IntersectionObserver(function (entries) {
      var on = !entries[0].isIntersecting;
      capsule.classList.toggle('is-on', on);
      capsule.inert = !on;
    }).observe(top);
  }
})();
