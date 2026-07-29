// ==UserScript==
// @name         dir.bg Responsive
// @description  Makes dir.bg scrollable/tappable immediately instead of after ~10s of ad-script churn
// @version      1.0
// @match        *://dir.bg/*
// @match        *://www.dir.bg/*
// @run-at       document-start
// @inject-into  page
// @noframes     true
// ==/UserScript==

// WHY THIS EXISTS
//
// On iOS, scrolling is normally handled off the main thread, so a page stays
// scrollable even while JavaScript is busy. That stops being true the moment
// anything registers a NON-passive touchstart/touchmove/wheel listener on
// window/document/body: Safari then has to ask the main thread "will you call
// preventDefault()?" before every scroll, so scrolling (and tapping) stalls for
// exactly as long as the main thread is blocked. Ad stacks, carousels and
// analytics libraries add these listeners constantly.
//
// So the fix has two halves:
//   1. Force those root-level listeners to be passive  -> scrolling works even
//      while the ad scripts are still grinding.
//   2. Optionally stop the heaviest third-party scripts from loading at all
//      -> the main thread never gets blocked in the first place.
//
// Set CONFIG.diagnostics = true first, browse for ~15s, and the on-page panel
// will tell you which hosts to put in CONFIG.blockHosts.

(function() {
  'use strict';

  var CONFIG = {
    // Half 1: the actual "I can't scroll" fix. Safe; leave on.
    passiveScrollListeners: true,

    // Half 2: refuse to load these third parties. Add hosts from the
    // diagnostics panel. Subdomains are matched automatically, so
    // 'doubleclick.net' also covers 'securepubads.g.doubleclick.net'.
    // Start empty and add only what the panel shows as expensive - blocking a
    // consent script can leave the consent wall up forever.
    blockHosts: [
      // 'googletagservices.com',
      // 'securepubads.g.doubleclick.net',
      // 'gemius.pl',
      // 'hit.gemius.pl',
      // 'outbrain.com',
      // 'taboola.com',
    ],

    // Some overlays lock the page with overflow:hidden and then take seconds to
    // become dismissible. This releases the lock, but only during the load
    // window, so modals you open yourself later still behave normally.
    unlockScrollDuringLoad: true,
    unlockWindowMs: 15000,

    // On-page report: blocked-main-thread time + third-party cost by host.
    // Tap the panel to expand, long-press to dismiss.
    diagnostics: false
  };

  var TAG = '[dir.bg]';
  var blockedCount = 0;

  // ---------------------------------------------------------------- helpers

  function hostOf(url) {
    try {
      return new URL(String(url), location.href).hostname;
    } catch (e) {
      return '';
    }
  }

  function isBlocked(url) {
    if (!CONFIG.blockHosts.length) return false;
    var h = hostOf(url);
    if (!h) return false;
    for (var i = 0; i < CONFIG.blockHosts.length; i++) {
      var d = CONFIG.blockHosts[i];
      if (h === d || h.slice(-(d.length + 1)) === '.' + d) return true;
    }
    return false;
  }

  function noteBlocked(url) {
    blockedCount++;
    if (CONFIG.diagnostics) console.log(TAG, 'blocked', url);
  }

  // ------------------------------------------------- 1. passive listeners

  // Only root targets. A carousel that binds touchmove to its own element may
  // legitimately need preventDefault(), and forcing it passive would break the
  // gesture - but nothing on window/document/body has a good reason to block
  // the compositor.
  var SCROLL_EVENTS = { touchstart: 1, touchmove: 1, wheel: 1, mousewheel: 1 };

  function isRootTarget(t) {
    return t === window || t === document ||
           t === document.documentElement || t === document.body;
  }

  if (CONFIG.passiveScrollListeners) {
    var origAdd = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function(type, listener, options) {
      if (SCROLL_EVENTS[type] && isRootTarget(this)) {
        // Preserve `capture`, because removeEventListener matches on it.
        if (options === undefined || options === null || typeof options === 'boolean') {
          options = { capture: options === true, passive: true };
        } else if (typeof options === 'object' && options.passive !== true) {
          options = {
            capture: !!options.capture,
            once: !!options.once,
            signal: options.signal,
            passive: true
          };
        }
      }
      return origAdd.call(this, type, listener, options);
    };
  }

  // ------------------------------------------------ 2. third-party blocking

  // Ad tags overwhelmingly do `s = createElement('script'); s.src = url;
  // head.appendChild(s)`. Intercepting the src setter kills the request before
  // it is ever made. Removing the node later does not - by then it is in
  // flight. We substitute an empty data: URL rather than dropping the
  // assignment so the script still fires `load`, which keeps tag managers that
  // chain off onload from hanging.
  var EMPTY_JS = 'data:text/javascript,';

  var srcDesc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
  if (srcDesc && srcDesc.set) {
    Object.defineProperty(HTMLScriptElement.prototype, 'src', {
      configurable: true,
      enumerable: srcDesc.enumerable,
      get: function() {
        return this.__origSrc !== undefined ? this.__origSrc : srcDesc.get.call(this);
      },
      set: function(v) {
        if (isBlocked(v)) {
          this.__origSrc = String(v);
          noteBlocked(v);
          srcDesc.set.call(this, EMPTY_JS);
          return;
        }
        srcDesc.set.call(this, v);
      }
    });
  }

  // setAttribute('src', ...) reflects into the attribute directly and does not
  // go through the property setter above, so it needs its own guard.
  var origSetAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function(name, value) {
    if (this.tagName === 'SCRIPT' && String(name).toLowerCase() === 'src' && isBlocked(value)) {
      noteBlocked(value);
      return origSetAttr.call(this, name, EMPTY_JS);
    }
    return origSetAttr.call(this, name, value);
  };

  // Legacy tags still inject via document.write, which blocks the parser.
  var origWrite = document.write;
  var origWriteln = document.writeln;
  function filterWrite(orig) {
    return function(markup) {
      var s = String(markup);
      if (CONFIG.blockHosts.length && /<script/i.test(s)) {
        s = s.replace(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi,
          function(match, url) {
            if (!isBlocked(url)) return match;
            noteBlocked(url);
            return '';
          });
      }
      return orig.call(document, s);
    };
  }
  document.write = filterWrite(origWrite);
  document.writeln = filterWrite(origWriteln);

  // Beacons and XHR/fetch pings to blocked hosts. These matter less for jank
  // than scripts do, but they compete for connections on a phone radio.
  var origFetch = window.fetch;
  if (origFetch) {
    window.fetch = function(input, init) {
      var url = (input && typeof input === 'object' && 'url' in input) ? input.url : input;
      if (isBlocked(url)) {
        noteBlocked(url);
        // 204 is a null-body status; passing a body here would throw.
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return origFetch.apply(this, arguments);
    };
  }

  var origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url) {
    this.__blocked = isBlocked(url);
    if (this.__blocked) noteBlocked(url);
    return origOpen.apply(this, arguments);
  };
  var origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function() {
    if (this.__blocked) return; // never dispatched; callers time out harmlessly
    return origSend.apply(this, arguments);
  };

  if (navigator.sendBeacon) {
    var origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function(url, data) {
      if (isBlocked(url)) { noteBlocked(url); return true; }
      return origBeacon(url, data);
    };
  }

  // -------------------------------------------------- 3. scroll-lock release

  if (CONFIG.unlockScrollDuringLoad) {
    var startedAt = Date.now();

    function unlock(el) {
      if (!el) return;
      var cs = getComputedStyle(el);
      if (cs.overflow === 'hidden' || cs.overflowY === 'hidden') {
        el.style.setProperty('overflow', 'visible', 'important');
        el.style.setProperty('overflow-y', 'auto', 'important');
      }
      if (cs.touchAction === 'none') {
        el.style.setProperty('touch-action', 'auto', 'important');
      }
      // position:fixed on body is the other common scroll-freeze trick.
      if (el === document.body && cs.position === 'fixed') {
        el.style.setProperty('position', 'static', 'important');
      }
    }

    var unlockTimer = setInterval(function() {
      if (Date.now() - startedAt > CONFIG.unlockWindowMs) {
        clearInterval(unlockTimer);
        return;
      }
      unlock(document.documentElement);
      unlock(document.body);
    }, 250);
  }

  // ------------------------------------------------------- 4. diagnostics

  if (CONFIG.diagnostics) {
    // Safari does not implement the longtask PerformanceObserver entry, so
    // measure main-thread blocking directly: schedule a timer every 100ms and
    // record how late it actually fires. Lateness == time the main thread was
    // unavailable, which is exactly what "I can't scroll" feels like.
    var TICK = 100;
    var blockedMs = 0, worstStall = 0, lastTick = performance.now();

    setInterval(function() {
      var now = performance.now();
      var late = now - lastTick - TICK;
      lastTick = now;
      if (late > 50) {
        blockedMs += late;
        if (late > worstStall) worstStall = late;
      }
    }, TICK);

    var byHost = {};
    function record(entries) {
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        var h = hostOf(e.name);
        if (!h || h === location.hostname) continue;
        var rec = byHost[h] || (byHost[h] = { n: 0, bytes: 0, ms: 0 });
        rec.n++;
        rec.bytes += e.transferSize || 0;
        rec.ms += e.duration || 0;
      }
    }
    try {
      var po = new PerformanceObserver(function(list) { record(list.getEntries()); });
      po.observe({ type: 'resource', buffered: true });
    } catch (e) {
      record(performance.getEntriesByType('resource'));
    }

    var panel, expanded = false;

    function render() {
      if (!panel) return;
      var hosts = Object.keys(byHost).sort(function(a, b) {
        return byHost[b].ms - byHost[a].ms;
      });
      var head = 'blocked ' + Math.round(blockedMs) + 'ms · worst stall ' +
                 Math.round(worstStall) + 'ms · ' + hosts.length + ' third parties' +
                 (blockedCount ? ' · ' + blockedCount + ' blocked' : '');

      if (!expanded) {
        panel.textContent = head + '  ▲';
        return;
      }
      var rows = hosts.slice(0, 20).map(function(h) {
        var r = byHost[h];
        return h + ' — ' + r.n + ' req, ' + Math.round(r.ms) + 'ms, ' +
               Math.round(r.bytes / 1024) + 'kB';
      }).join('\n');
      panel.textContent = head + '  ▼\n\n' + rows;
    }

    function mountPanel() {
      if (panel || !document.body) return;
      panel = document.createElement('div');
      panel.style.cssText = [
        'position:fixed', 'left:0', 'right:0', 'bottom:0', 'z-index:2147483647',
        'background:rgba(0,0,0,.86)', 'color:#0f0',
        'font:11px/1.45 ui-monospace,Menlo,monospace',
        'padding:8px 10px', 'white-space:pre-wrap', 'max-height:55vh',
        'overflow:auto', '-webkit-overflow-scrolling:touch'
      ].join(';');
      panel.addEventListener('click', function() {
        expanded = !expanded;
        render();
      });
      var pressTimer;
      panel.addEventListener('touchstart', function() {
        pressTimer = setTimeout(function() { panel.remove(); panel = null; }, 700);
      }, { passive: true });
      panel.addEventListener('touchend', function() { clearTimeout(pressTimer); }, { passive: true });
      document.body.appendChild(panel);
      render();
    }

    if (document.body) mountPanel();
    else document.addEventListener('DOMContentLoaded', mountPanel);
    setInterval(render, 1000);
  }
})();
