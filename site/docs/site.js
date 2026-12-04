/* Vitrine showcase — shared behaviour (FR + EN pages).
   Every feature fails safe: no storage, no clipboard, no IndexedDB, no IntersectionObserver
   → the page still works and every button still leads to the app. */
(function () {
  'use strict';

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var body = document.body;
  var APP = body.getAttribute('data-app') || 'app/';

  // ——— language: an explicit choice wins over the browser language ———
  document.querySelectorAll('[data-lang][data-lang-key]').forEach(function (link) {
    link.addEventListener('click', function () {
      try { localStorage.setItem(link.getAttribute('data-lang-key'), link.getAttribute('data-lang')); } catch (e) {}
    });
  });

  // ——— ⌘V on Apple devices, Ctrl+V elsewhere ———
  if (!/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '')) {
    document.querySelectorAll('kbd').forEach(function (k) { if (k.textContent === '⌘V') k.textContent = 'Ctrl+V'; });
  }

  // ——— old bookmarks of the app root carried ?params: pass them on to the app ———
  (function () {
    if (!location.search || location.search.length < 2) return;
    var keep = [];
    location.search.slice(1).split('&').forEach(function (pair) {
      if (!pair) return;
      var key = decodeURIComponent(pair.split('=')[0] || '').toLowerCase();
      if (key === 'lang' || key.indexOf('utm_') === 0) return;
      keep.push(pair);
    });
    if (!keep.length) return;
    var q = '?' + keep.join('&');
    document.querySelectorAll('[data-app-link]').forEach(function (a) { a.setAttribute('href', APP + q); });
  })();

  // ——— header turns to glass once the page scrolls ———
  var top = document.querySelector('[data-top]');
  if (top) {
    var stuck = false;
    var onScroll = function () {
      var s = window.scrollY > 8;
      if (s !== stuck) { stuck = s; top.classList.toggle('is-stuck', s); }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // ——— live status line under the drop zone ———
  var studio = document.querySelector('[data-studio]');
  var statusEl = document.querySelector('[data-drop-status]');
  function msg(key) { return studio ? studio.getAttribute('data-msg-' + key) || '' : ''; }
  function say(text, isError, link) {
    if (!statusEl) return;
    statusEl.classList.toggle('is-error', !!isError);
    statusEl.textContent = '';
    // re-set after a tick so screen readers announce a repeated message
    setTimeout(function () {
      statusEl.textContent = text;
      if (link) {
        var a = document.createElement('a');
        a.href = APP; a.textContent = link;
        statusEl.appendChild(document.createTextNode(' '));
        statusEl.appendChild(a);
      }
    }, 30);
  }

  // ——— hero: the same screenshot recomposed format after format ———
  var morph = null;
  (function () {
    if (!studio) return;
    var box = studio.querySelector('[data-morph]');
    var frame = studio.querySelector('[data-frame]');
    var label = studio.querySelector('[data-morph-label]');
    var toggle = studio.querySelector('[data-morph-toggle]');
    var buttons = Array.prototype.slice.call(studio.querySelectorAll('[data-step]'));
    var layers = Array.prototype.slice.call(studio.querySelectorAll('[data-layer]'));
    var cycle = [];
    try { cycle = JSON.parse(studio.getAttribute('data-cycle') || '[]'); } catch (e) {}
    if (!box || !frame || !cycle.length) return;

    var i = 0, timer = 0, apartTimer = 0, playing = !reduce, visible = true, userPaused = reduce;
    var HOLD = 2600, HOLD_SPLIT = 3600;
    var own = null; // aspect ratio of a dropped screenshot, once there is one

    function size() {
      var r = box.getBoundingClientRect();
      var w = cycle[i].w, h = cycle[i].h;
      if (own) { w = own; h = 1; }
      var s = Math.min(r.width / w, r.height / h);
      frame.style.width = Math.max(40, Math.round(w * s)) + 'px';
      frame.style.height = Math.max(40, Math.round(h * s)) + 'px';
    }
    function hold(k) { return cycle[k].split > 1 ? HOLD_SPLIT : HOLD; }
    function show(k) {
      i = (k + cycle.length) % cycle.length;
      var c = cycle[i];
      layers.forEach(function (l) { l.classList.toggle('is-on', +l.getAttribute('data-layer') === i); l.classList.remove('is-apart'); });
      buttons.forEach(function (b) {
        var on = +b.getAttribute('data-step') === i;
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.style.setProperty('--hold', hold(i) + 'ms');
        if (on) { b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; }
      });
      clearTimeout(apartTimer);
      if (c.split > 1) {
        var split = layers.filter(function (l) { return +l.getAttribute('data-layer') === i; })[0];
        if (split) apartTimer = setTimeout(function () { split.classList.add('is-apart'); }, reduce ? 0 : 1100);
      }
      if (label) {
        label.classList.add('is-swap');
        setTimeout(function () {
          var use = label.querySelector('use');
          if (use) use.setAttribute('href', c.net === 'mastodon' ? '#lg-mstdn' : '#lg-' + c.net);
          var span = label.querySelector('span'); if (span) span.textContent = c.label;
          var code = label.querySelector('code'); if (code) code.textContent = c.size;
          label.classList.remove('is-swap');
        }, reduce ? 0 : 180);
      }
      size();
      schedule();
    }
    function schedule() {
      clearTimeout(timer);
      if (playing && visible && !userPaused) timer = setTimeout(function () { show(i + 1); }, hold(i));
    }
    function setPaused(p) {
      userPaused = p;
      studio.classList.toggle('is-paused', p);
      if (toggle) {
        toggle.setAttribute('aria-pressed', p ? 'true' : 'false');
        toggle.setAttribute('aria-label', toggle.getAttribute(p ? 'data-label-play' : 'data-label-pause'));
      }
      schedule();
    }
    buttons.forEach(function (b) {
      b.addEventListener('click', function () { own = null; frame.classList.remove('has-yours'); show(+b.getAttribute('data-step')); });
    });
    if (toggle && !reduce) {
      toggle.hidden = false;
      toggle.addEventListener('click', function () { setPaused(!userPaused); });
    }
    if (reduce) studio.classList.add('is-paused');
    if ('ResizeObserver' in window) new ResizeObserver(size).observe(box); else window.addEventListener('resize', size);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) { visible = en[0].isIntersecting; schedule(); }, { threshold: 0.2 }).observe(box);
    }
    document.addEventListener('visibilitychange', function () { visible = !document.hidden; schedule(); });
    show(0);
    morph = {
      frame: frame,
      showOwn: function (url, ratio) {
        clearTimeout(timer); clearTimeout(apartTimer);
        own = ratio || 16 / 10;
        frame.style.setProperty('--yours', 'url("' + url + '")');
        frame.classList.add('has-yours');
        if (label) {
          var span = label.querySelector('span'); if (span) span.textContent = studio.getAttribute('data-yours-label') || '';
          var code = label.querySelector('code'); if (code) code.textContent = '';
        }
        size();
      },
      reset: function () { own = null; frame.classList.remove('has-yours'); show(i); }
    };
  })();

  // ——— the drop zone: hand the screenshot to the app through IndexedDB ———
  var MAX = 25 * 1024 * 1024, MAX_FILES = 4;
  var drop = document.querySelector('[data-drop]');
  var input = document.querySelector('[data-drop-input]');
  var busy = false;

  function saveHandoff(files) {
    return new Promise(function (resolve, reject) {
      var idb;
      try { idb = window.indexedDB; } catch (e) { idb = null; }
      if (!idb) { reject(new Error('no indexedDB')); return; }
      var done = false;
      var guard = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, 3000);
      var finish = function (ok, err) { if (done) return; done = true; clearTimeout(guard); ok ? resolve() : reject(err); };
      var req;
      try { req = idb.open('vitrine-handoff', 1); } catch (e) { finish(false, e); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains('inbox')) db.createObjectStore('inbox');
      };
      req.onerror = function () { finish(false, req.error); };
      req.onblocked = function () { finish(false, new Error('blocked')); };
      req.onsuccess = function () {
        var db = req.result;
        try {
          var tx = db.transaction('inbox', 'readwrite');
          tx.objectStore('inbox').put({
            at: Date.now(),
            files: files.map(function (f, k) {
              return { name: f.name || ('capture-' + (k + 1) + '.' + ((f.type.split('/')[1] || 'png').replace('jpeg', 'jpg'))), type: f.type, blob: f.slice(0, f.size, f.type) };
            })
          }, 'pending');
          tx.oncomplete = function () { db.close(); finish(true); };
          tx.onerror = tx.onabort = function () { db.close(); finish(false, tx.error); };
        } catch (e) { try { db.close(); } catch (x) {} finish(false, e); }
      };
    });
  }

  function imageRatio(url) {
    return new Promise(function (resolve) {
      var im = new Image();
      im.onload = function () { resolve(im.naturalWidth && im.naturalHeight ? im.naturalWidth / im.naturalHeight : 0); };
      im.onerror = function () { resolve(0); };
      im.src = url;
    });
  }

  function fly(url, from) {
    return new Promise(function (resolve) {
      var target = morph && morph.frame;
      if (reduce || !target || !from || !document.body.animate) { resolve(); return; }
      var t = target.getBoundingClientRect();
      var im = document.createElement('img');
      im.className = 'flyer'; im.src = url; im.alt = '';
      var w = Math.min(from.width, 180), h = Math.min(from.height, 120);
      var x = from.left + (from.width - w) / 2, y = from.top + (from.height - h) / 2;
      im.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px';
      document.body.appendChild(im);
      var a = im.animate([
        { transform: 'translate(0,0) scale(.6) rotate(-6deg)', opacity: 0 },
        { transform: 'translate(0,-12px) scale(1) rotate(-3deg)', opacity: 1, offset: .25 },
        { transform: 'translate(' + (t.left - x) + 'px,' + (t.top - y) + 'px) scale(' + (t.width / w) + ',' + (t.height / h) + ') rotate(0)', opacity: 1 }
      ], { duration: 460, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' });
      var end = function () { target.classList.add('is-receiving'); setTimeout(function () { im.remove(); }, 60); resolve(); };
      a.onfinish = end;
      setTimeout(end, 520);
    });
  }

  function handle(list, fromRect) {
    if (busy) return;
    var files = Array.prototype.slice.call(list || []);
    if (!files.length) return;
    var images = files.filter(function (f) { return /^image\//.test(f.type || ''); });
    if (!images.length) { say(msg('not-image'), true); return; }
    var ok = images.filter(function (f) { return f.size <= MAX; });
    if (!ok.length) { say(msg('too-big'), true); return; }
    var note = '';
    if (ok.length < images.length) note = msg('too-big');
    if (ok.length > MAX_FILES) { ok = ok.slice(0, MAX_FILES); note = msg('too-many'); }
    busy = true;
    if (drop) drop.classList.add('is-busy');
    say(note ? note + ' ' + msg('sending') : msg('sending'));

    var url = URL.createObjectURL(ok[0]);
    var from = fromRect || (drop && drop.getBoundingClientRect());
    var shown = imageRatio(url).then(function (r) { if (morph) morph.showOwn(url, r); });
    var anim = fly(url, from);
    var saved = saveHandoff(ok).then(function () { return true; }, function () { return false; });
    Promise.all([saved, anim, shown]).then(function (res) {
      if (res[0]) {
        location.href = APP + '?from=site';
      } else {
        say(msg('failed'), true, msg('open-app'));
        setTimeout(function () { location.href = APP; }, 2600);
      }
    });
  }

  if (drop && input) {
    drop.addEventListener('click', function () { if (!busy) input.click(); });
    input.addEventListener('change', function () {
      handle(input.files, drop.getBoundingClientRect());
      input.value = '';
    });
  }

  // drag anywhere on the page: the drop zone wakes up, the whole page accepts the file
  var depth = 0;
  var hasFiles = function (e) {
    var t = e.dataTransfer && e.dataTransfer.types;
    return !!t && Array.prototype.indexOf.call(t, 'Files') !== -1;
  };
  var here = function (e) { return !!(drop && e.target && drop.closest('.studio').contains(e.target)); };
  var titleEl = document.querySelector('[data-drop-title]');
  var setDrag = function (on, isHere) {
    body.classList.toggle('is-drag', on);
    body.classList.toggle('is-drag-here', on && isHere);
    if (titleEl) titleEl.textContent = titleEl.getAttribute(on ? 'data-over' : 'data-idle');
  };
  document.addEventListener('dragenter', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault(); depth++; setDrag(true, here(e));
  });
  document.addEventListener('dragover', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    body.classList.toggle('is-drag-here', here(e));
  });
  document.addEventListener('dragleave', function (e) {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) setDrag(false);
  });
  document.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault(); depth = 0; setDrag(false);
    var rect = { left: e.clientX - 90, top: e.clientY - 60, width: 180, height: 120 };
    handle(e.dataTransfer.files, rect);
  });

  // ⌘V / Ctrl+V anywhere (except while typing in a field)
  document.addEventListener('paste', function (e) {
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    var cd = e.clipboardData;
    if (!cd) return;
    var files = Array.prototype.slice.call(cd.files || []);
    if (!files.length && cd.items) {
      Array.prototype.forEach.call(cd.items, function (it) { if (it.kind === 'file') { var f = it.getAsFile(); if (f) files.push(f); } });
    }
    if (!files.length) return;
    e.preventDefault();
    handle(files, drop && drop.getBoundingClientRect());
  });

  // back from the app (bfcache): make the drop zone usable again
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    busy = false;
    if (drop) drop.classList.remove('is-busy');
    say('');
    if (morph) morph.reset();
  });

  // ——— X grid demo (3 images: one tall, two stacked) ———
  (function () {
    var seam = document.querySelector('[data-seam]');
    if (!seam) return;
    var strip = seam.querySelector('[data-seam-strip]');
    var sw = seam.querySelector('[data-seam-switch]');
    var state = seam.querySelector('[data-seam-state]');
    var tiles = Array.prototype.slice.call(strip.children);
    var on = true, touched = false;
    // X shows 3 images as a grid (one tall, two stacked): each tile shows its part of ONE
    // picture laid over the whole grid, the gutters simply skipped (a window frame)
    function lay() {
      var R = strip.getBoundingClientRect();
      tiles.forEach(function (el) {
        var r = el.getBoundingClientRect();
        el.style.setProperty('--bw', R.width + 'px');
        el.style.setProperty('--bh', R.height + 'px');
        el.style.setProperty('--bx', -(r.left - R.left) + 'px');
        el.style.setProperty('--by', -(r.top - R.top) + 'px');
      });
    }
    // no switch any more: the strip simply shows the continuous picture
    if (!sw || !state) {
      if ('ResizeObserver' in window) new ResizeObserver(lay).observe(strip); else window.addEventListener('resize', lay);
      lay();
      return;
    }
    function set(v) {
      on = v;
      sw.setAttribute('aria-checked', v ? 'true' : 'false');
      state.textContent = state.getAttribute(v ? 'data-on' : 'data-off');
      lay();
    }
    sw.addEventListener('click', function () { touched = true; set(!on); });
    if ('ResizeObserver' in window) new ResizeObserver(lay).observe(strip); else window.addEventListener('resize', lay);
    // show the difference once: start without, then switch on as it scrolls into view
    if (!reduce && 'IntersectionObserver' in window) {
      set(false);
      var io = new IntersectionObserver(function (en) {
        if (!en[0].isIntersecting) return;
        io.disconnect();
        setTimeout(function () { if (!touched) set(true); }, 1400);
      }, { threshold: 0.6 });
      io.observe(strip);
    } else set(true);
  })();

  // ——— copy buttons (the agent prompt). The text lives only in data-copy ———
  var live;
  function announce(text) {
    if (!live) {
      live = document.createElement('p');
      live.className = 'sr-only';
      live.setAttribute('aria-live', 'polite');
      document.body.appendChild(live);
    }
    live.textContent = '';
    setTimeout(function () { live.textContent = text; }, 50);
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
    var locked = false;
    btn.addEventListener('click', function () {
      if (locked) return;
      var text = btn.getAttribute('data-copy');
      var done = function (ok) {
        locked = true;
        var m = btn.getAttribute(ok ? 'data-copied' : 'data-copy-failed');
        announce(m);
        label.textContent = m;
        btn.classList.toggle('is-done', ok);
        setTimeout(function () { label.textContent = original; btn.classList.remove('is-done'); locked = false; }, 2200);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(legacyCopy(text)); });
      } else {
        done(legacyCopy(text));
      }
    });
  });

  // ——— scroll reveals (skipped with reduced motion or without IO) ———
  document.querySelectorAll('[data-stagger]').forEach(function (list) {
    Array.prototype.forEach.call(list.children, function (el, k) { el.style.setProperty('--i', String(k % 10)); });
  });
  var reveals = document.querySelectorAll('[data-reveal]');
  var staggers = document.querySelectorAll('[data-stagger]');
  var consoles = document.querySelectorAll('.console');
  if (!reduce && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    reveals.forEach(function (el) { el.classList.add('will-reveal'); io.observe(el); });
    staggers.forEach(function (el) { el.classList.add('will-stagger'); io.observe(el); });
  } else {
    consoles.forEach(function (el) { el.classList.add('no-anim'); });
  }
})();
