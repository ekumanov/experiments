// ==UserScript==
// @name         eFaktura.bg Mobile
// @description  Makes efaktura.bg usable on mobile devices
// @version      4.4
// @match        *://efaktura.bg/*
// @match        *://www.efaktura.bg/*
// @run-at       document-end
// @inject-into  auto
// @noframes     false
// ==/UserScript==

(function() {
  'use strict';

  var FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif';
  var GREEN = '#1a8c42';
  var GREEN_LIGHT = '#e8f5ec';
  var GREEN_BG = '#f5faf7';
  var BORDER = '#d4e8da';
  var TEXT = '#1a1a1a';
  var TEXT_SEC = '#555';
  var ORANGE = '#e65100';
  var ORANGE_BG = '#fff3e0';
  var RADIUS = '12px';
  var SHADOW = '0 1px 4px rgba(0,0,0,0.07)';

  var LIST_URL = '/main.php?page=invPrevRecipient';
  var PENDING_KEY = 'efm-pending-open';
  var PENDING_TTL_MS = 60 * 1000; // sessionStorage entry valid for 60s after acceptance click

  // Budget for the "welcome page -> invoice list" auto-redirect. efaktura.bg is
  // slow, so a redirect is often still in flight when the next poll tick runs;
  // without this the tick re-assigns location, aborts the pending navigation,
  // and the frame never finishes loading.
  var REDIR_KEY = 'efm-redirects';
  var REDIR_MAX = 3;
  var REDIR_WINDOW_MS = 30 * 1000;
  var REDIR_COOLDOWN_MS = 5 * 1000;
  // If the mobile layout never took, put the frameset back rather than leave
  // the user staring at a blank, apparently-loading screen.
  var WATCHDOG_MS = 15 * 1000;

  // Invoice-list column positions. Read from the header row when possible;
  // these are only the fallback. Relying on them alone meant a single added or
  // removed column would drop every row and leave a blank page.
  var DEFAULT_COLS = { date: 3, issuer: 4, recipient: 5, number: 6, docDate: 7, due: 8, type: 9, amount: 10, status: 11 };

  // Bounds for "show everything" — the invoice list's period filter is
  // mandatory, so the widest sensible range stands in for clearing it.
  var WIDE_FROM = '01/01/2000';
  var WIDE_TO = '31/12/2099';

  // The site encodes each row's checkbox as  id§number§statusCode§docDate.
  // Only these status codes may be acknowledged (see ACCEPT_onClick on the page).
  var ACCEPTABLE_CODES = ['3', '4'];

  // SVG icons
  var ICON_VIEW = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="'+GREEN+'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><circle cx="12" cy="15" r="2"/><path d="M10 15c0-1.1.9-2 2-2s2 .9 2 2"/></svg>';
  var ICON_PDF = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#d32f2f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><text x="7" y="18" font-size="7" fill="#d32f2f" stroke="none" font-weight="700" font-family="sans-serif">PDF</text></svg>';
  // Inbox/receive icon for "Accept and open"
  var ICON_ACCEPT = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>';
  var ICON_BACK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>';
  var ICON_DOWNLOAD = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
  var ICON_LOGOUT = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';
  var ICON_FIRST = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="11 17 6 12 11 7"/><polyline points="18 17 13 12 18 7"/><line x1="4" y1="6" x2="4" y2="18"/></svg>';
  var ICON_PREV = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="11 17 6 12 11 7"/><polyline points="18 17 13 12 18 7"/></svg>';
  var ICON_NEXT = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="13 7 18 12 13 17"/><polyline points="6 7 11 12 6 17"/></svg>';
  var ICON_LAST = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="13 7 18 12 13 17"/><polyline points="6 7 11 12 6 17"/><line x1="20" y1="6" x2="20" y2="18"/></svg>';

  function addViewport(doc) {
    var m = doc.querySelector('meta[name="viewport"]');
    if (!m) {
      m = doc.createElement('meta');
      m.name = 'viewport';
      (doc.head || doc.getElementsByTagName('head')[0] || doc.documentElement).appendChild(m);
    }
    // Overwrite rather than bail out: a page shipping its own desktop viewport
    // would otherwise keep it.
    m.content = 'width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes, viewport-fit=cover';
  }

  function injectCSS(doc, css) {
    var existing = doc.getElementById('efm-style');
    if (existing) existing.remove();
    var s = doc.createElement('style');
    s.id = 'efm-style';
    s.textContent = css;
    (doc.head || doc.getElementsByTagName('head')[0] || doc.documentElement).appendChild(s);
  }

  function clean(s) { return (s || '').replace(/\s+/g, ' ').trim(); }

  function ensureCSS(doc, css) {
    if (doc.getElementById('efm-style')) return;
    injectCSS(doc, css);
  }

  // Is there still work to do on this content document?
  //
  // The stylesheet is NOT a valid "done" marker: it is injected before the
  // transform, so using it meant that a datagrid arriving late — or being
  // swapped out by the site's own filter/sort AJAX, which replaces #mainDiv
  // wholesale — left the raw desktop table on screen with nothing ever
  // retrying. The grid element itself carries the marker, so a *replacement*
  // grid is always treated as new work while the same grid is only ever
  // attempted once.
  function contentNeedsWork(doc, isDetail) {
    if (!doc || !doc.body) return false;
    if (!doc.getElementById('efm-style')) return true;
    if (isDetail) return !doc.getElementById('efm-detail-styled');
    var grid = findGrid(doc);
    return !!grid && !grid.outer.hasAttribute('data-efm-tried') && !doc.getElementById('efm-cards');
  }

  // Re-run `cb` when the site rewrites the page under us. Debounced, and cb is
  // expected to be self-guarding — our own card building trips the observer too.
  function observeContent(doc, cb) {
    try {
      if (!doc.body || doc.documentElement.getAttribute('data-efm-observed')) return;
      doc.documentElement.setAttribute('data-efm-observed', '1');
      var win = doc.defaultView || window;
      var MO = win.MutationObserver || win.WebKitMutationObserver;
      if (!MO) return;
      var timer = null;
      new MO(function() {
        if (timer) return;
        timer = win.setTimeout(function() { timer = null; try { cb(); } catch(e) {} }, 60);
      }).observe(doc.body, { childList: true, subtree: true });
    } catch(e) {}
  }

  // ===== sessionStorage helpers (used to auto-open an invoice once it's been
  // accepted and the page has reloaded). Stored on the frame's window so
  // it survives the form submit -> redirect cycle that happens inside the
  // iframe.
  function getStore(win) {
    try { return win.sessionStorage; } catch(e) { return null; }
  }
  function setPending(win, id) {
    var s = getStore(win); if (!s) return;
    try { s.setItem(PENDING_KEY, JSON.stringify({id: String(id), ts: Date.now()})); } catch(e) {}
  }
  function consumePending(win) {
    var s = getStore(win); if (!s) return null;
    try {
      var raw = s.getItem(PENDING_KEY);
      if (!raw) return null;
      s.removeItem(PENDING_KEY);
      var data = JSON.parse(raw);
      if (!data || !data.id) return null;
      if (Date.now() - data.ts > PENDING_TTL_MS) return null;
      return data.id;
    } catch(e) { return null; }
  }

  // Returns false while a redirect we already issued may still be in flight, or
  // once we have bounced too many times — better to style whatever page we are
  // on than to loop forever.
  function takeRedirectBudget(win) {
    var s = getStore(win);
    var now = Date.now();
    var st = { n: 0, ts: 0 };
    if (s) {
      try { var raw = s.getItem(REDIR_KEY); if (raw) st = JSON.parse(raw) || st; } catch(e) {}
    }
    if (now - st.ts > REDIR_WINDOW_MS) st = { n: 0, ts: 0 };
    if (now - st.ts < REDIR_COOLDOWN_MS) return false;
    if (st.n >= REDIR_MAX) return false;
    st.n += 1; st.ts = now;
    if (s) { try { s.setItem(REDIR_KEY, JSON.stringify(st)); } catch(e) {} }
    return true;
  }

  var isFrameset = !!document.querySelector('frameset');

  // fieldset.loginForm is the site's generic centred-card layout, not just the
  // sign-in screen — the post-logout "Изход" notice uses it too. The site
  // positions it with position:absolute plus negative margins, which our
  // generic `fieldset { margin:10px 0 }` rule cancels out, dumping the card
  // off the right edge. So any page carrying it gets the card treatment.
  // The bare #loginform id is looser, so still require a password field there.
  var loginBox = document.querySelector('fieldset.loginForm') ||
                 (document.querySelector('input[type="password"]') ? document.getElementById('loginform') : null);
  var isLogin = !!loginBox;

  // ===== LOGIN =====
  if (isLogin && !isFrameset) {
    addViewport(document);

    // Mark the chain from the login box up to <body>, then hide only the page
    // furniture around it. Blanket-hiding every body child (as before) blanks
    // the whole screen whenever the form happens to sit inside a wrapper.
    if (loginBox && document.body) {
      loginBox.className = (loginBox.className ? loginBox.className + ' ' : '') + 'efm-login-box';
      var node = loginBox;
      while (node && node !== document.body) { node.setAttribute('data-efm-keep', '1'); node = node.parentElement; }
      Array.prototype.slice.call(document.body.children).forEach(function(el) {
        if (!el.hasAttribute('data-efm-keep') && el.tagName !== 'SCRIPT') {
          el.style.cssText += ';display:none!important';
        }
      });
      // Spacer cells hold only whitespace/&nbsp;, so :empty never matches them;
      // stacked into blocks they leave a dead gap above the submit button.
      loginBox.querySelectorAll('td').forEach(function(td) {
        if (!clean(td.innerText) && !td.querySelector('input, select, textarea, button, img, a')) {
          td.style.cssText += ';display:none!important';
        }
      });
    }

    injectCSS(document, [
      '*, *::before, *::after { box-sizing:border-box }',
      'body { margin:0!important; padding:0!important; background:linear-gradient(160deg,'+GREEN_BG+',#fff 40%,'+GREEN_LIGHT+')!important; min-height:100vh!important; overflow-x:hidden!important; font-family:'+FONT+'!important }',
      '[data-efm-keep] { display:block!important; position:static!important; width:auto!important; height:auto!important; border:none!important }',
      'fieldset.loginForm, .efm-login-box { display:block!important; position:relative!important; top:auto!important; left:auto!important; margin:80px auto 20px auto!important; width:88%!important; max-width:340px!important; padding:28px 24px!important; border:none!important; background:#fff!important; border-radius:16px!important; box-shadow:0 4px 24px rgba(0,0,0,0.10)!important }',
      // Floating the legend takes it out of the border-straddling layout, so it
      // sits inside the card instead of hovering above its top edge.
      '.efm-login-box legend { float:left!important; width:100%!important; font-size:22px!important; font-weight:700!important; color:'+GREEN+'!important; font-family:'+FONT+'!important; margin:0 0 12px 0!important; padding:0!important }',
      '.efm-login-box table { width:100%!important; border-spacing:0!important }',
      // The markup right-aligns the labels via align="right"; on a stacked
      // mobile layout that reads as if they belong to the field above.
      '.efm-login-box td { display:block!important; width:100%!important; padding:4px 0!important; font-size:14px!important; color:'+TEXT_SEC+'!important; font-family:'+FONT+'!important; text-align:left!important }',
      '.efm-login-box td:empty { display:none!important }',
      '.efm-login-box input[type="text"], .efm-login-box input[type="password"] { width:100%!important; padding:12px 14px!important; font-size:16px!important; border-radius:10px!important; border:1.5px solid '+BORDER+'!important; background:#fafafa!important; font-family:'+FONT+'!important; color:'+TEXT+'!important; outline:none!important; -webkit-appearance:none!important }',
      '.efm-login-box input:focus { border-color:'+GREEN+'!important; box-shadow:0 0 0 3px rgba(26,140,66,0.12)!important; background:#fff!important }',
      '.efm-login-box input[type="submit"], .efm-login-box button { width:100%!important; padding:14px!important; font-size:16px!important; font-weight:600!important; margin-top:14px!important; background:'+GREEN+'!important; color:#fff!important; border:none!important; border-radius:10px!important; font-family:'+FONT+'!important; -webkit-appearance:none!important }',
      '.efm-login-box a { display:inline-block!important; margin-top:14px!important; font-size:14px!important; color:'+GREEN+'!important; font-family:'+FONT+'!important; text-decoration:none!important }',
    ].join('\n'));
    return;
  }

  // ===== FRAMESET =====
  if (isFrameset) {
    addViewport(document);

    // Pick the frame before collapsing anything — afterwards the sizes lie.
    var cf = pickContentFrame(document);
    if (cf) {
      var outerFS = document.querySelector('frameset');
      var innerFS = document.querySelector('frameset frameset');
      var savedFS = [];
      if (outerFS) { savedFS.push([outerFS, 'rows', outerFS.getAttribute('rows')]); outerFS.setAttribute('rows', '0,*'); }
      if (innerFS) { savedFS.push([innerFS, 'cols', innerFS.getAttribute('cols')]); innerFS.setAttribute('cols', '0,*'); }

      var everStyled = false;

      function onFrameLoad() {
        try {
          var doc = cf.contentDocument || cf.contentWindow.document;
          if (!doc || !doc.body) return;
          if (doc.readyState === 'loading') return;
          if (!doc.body.innerHTML || doc.body.innerHTML.length < 10) return;

          // Auto-redirect only if NOT already on the invoice list
          var frameSearch = '';
          try { frameSearch = cf.contentWindow.location.search || ''; } catch(e3) {}
          var isAlreadyOnList = frameSearch.indexOf('page=invPrevRecipient') > -1;
          var isOnInvoice = false;
          try { isOnInvoice = cf.contentWindow.location.pathname.indexOf('/invoice/') === 0; } catch(e4) {}

          // Skip the post-login welcome / "you have N new invoices"
          // interstitials, but only while the redirect budget allows it.
          if (!isAlreadyOnList && !isOnInvoice && !doc.querySelector('table.dgMain')) {
            var bodyText = doc.body.innerText || '';
            if (bodyText.indexOf('Добре дошли') > -1 ||
                bodyText.indexOf('нови фактури') > -1 ||
                bodyText.indexOf('непрочетени') > -1) {
              if (takeRedirectBudget(cf.contentWindow)) {
                cf.contentWindow.location.replace(LIST_URL);
              }
              return;
            }
          }

          addViewport(doc);
          patchWindowOpen(cf.contentWindow);

          var framePath = '';
          try { framePath = cf.contentWindow.location.pathname + cf.contentWindow.location.search; } catch(e2) {}
          var isDetail = framePath.indexOf('/invoice/') === 0;

          // Skip if this page is already fully styled (prevents duplicate transforms from polling)
          if (isDetail && doc.getElementById('efm-detail-styled')) return;
          if (!isDetail && doc.getElementById('efm-cards')) return;

          // Clean up stale markers from a DIFFERENT page (e.g. navigated from detail back to list)
          var oldCards = doc.getElementById('efm-cards'); if (oldCards) oldCards.remove();
          var oldMarker = doc.getElementById('efm-detail-styled'); if (oldMarker) oldMarker.remove();
          var oldLineItems = doc.querySelector('.efm-line-items'); if (oldLineItems) oldLineItems.remove();
          var oldBar = doc.getElementById('efm-actionbar'); if (oldBar) oldBar.remove();

          observeContent(doc, onFrameLoad);

          if (isDetail) {
            ensureCSS(doc, getInvoiceDetailCSS());
            transformInvoiceDetail(doc);
            addDetailActionBar(doc);
          } else {
            ensureCSS(doc, getContentCSS());
            hideAdBanner(doc);
            // If we just accepted an invoice, jump straight to it now that
            // the list reloaded post-submit.
            var pendingId = consumePending(cf.contentWindow);
            if (pendingId) {
              cf.contentWindow.location.href = '/invoice/' + pendingId + '/';
              return;
            }
            transformInvoiceList(doc);
            addExitButton(doc);
          }
          everStyled = true;
        } catch(e) {}
      }
      cf.addEventListener('load', onFrameLoad);
      try { onFrameLoad(); } catch(e) {}

      // Fallback: poll for frame navigations that might not trigger load event
      // (iOS Safari), and for content the site swaps in without navigating.
      setInterval(function() {
        try {
          var doc = cf.contentDocument || cf.contentWindow.document;
          if (!doc || !doc.body) return;
          if (!doc.body.innerHTML || doc.body.innerHTML.length < 50) return;
          var isDetail = false;
          try { isDetail = cf.contentWindow.location.pathname.indexOf('/invoice/') === 0; } catch(e2) {}
          if (contentNeedsWork(doc, isDetail)) onFrameLoad();
        } catch(e) {}
      }, 500);

      // Last resort: if nothing ever got styled, hand the desktop frameset back
      // instead of leaving a blank screen.
      setTimeout(function() {
        if (everStyled) return;
        savedFS.forEach(function(s) {
          if (s[2] === null || s[2] === undefined) s[0].removeAttribute(s[1]);
          else s[0].setAttribute(s[1], s[2]);
        });
        savedFS = [];
      }, WATCHDOG_MS);
    }
    return;
  }

  // frRight is the content frame today; fall back to other common names and
  // finally to the largest frame, rather than bailing out on an unknown layout.
  function pickContentFrame(doc) {
    var named = doc.querySelector('frame[name="frRight"]') ||
                doc.querySelector('frame[name="frMain"]') ||
                doc.querySelector('frame[name="main"]');
    if (named) return named;
    var frames = doc.querySelectorAll('frame');
    if (!frames.length) return null;
    var best = null, bestArea = -1;
    for (var i = 0; i < frames.length; i++) {
      var area = (frames[i].offsetWidth || 0) * (frames[i].offsetHeight || 0);
      if (area > bestArea) { bestArea = area; best = frames[i]; }
    }
    return best;
  }

  // ===== STANDALONE PAGES =====
  var path = location.pathname;
  patchWindowOpen(window);
  if (path.indexOf('/invoice/') === 0) {
    addViewport(document);
    ensureCSS(document, getInvoiceDetailCSS());
    transformInvoiceDetail(document);
    addDetailActionBar(document);
    return;
  }
  addViewport(document);
  ensureCSS(document, getContentCSS());
  hideAdBanner(document);
  var pendingIdStandalone = consumePending(window);
  if (pendingIdStandalone) {
    location.replace('/invoice/' + pendingIdStandalone + '/');
    return;
  }

  // Same story as inside the frameset: the grid can show up after document-end,
  // or be replaced by the site's filter/sort AJAX, so keep watching.
  function listPass() {
    if (!contentNeedsWork(document, false)) return;
    ensureCSS(document, getContentCSS());
    hideAdBanner(document);
    transformInvoiceList(document);
    addExitButton(document);
  }
  transformInvoiceList(document);
  addExitButton(document);
  observeContent(document, listPass);
  setInterval(listPass, 500);

  // ===== WINDOW.OPEN =====
  // invoicePreview() pops a 700x700 desktop window; keep that navigation inline
  // instead. Everything else (notably PDFs) must keep working, so delegate to
  // the real window.open rather than swallowing the call.
  function patchWindowOpen(win) {
    try {
      if (win.__efmOpenPatched) return;
      var origOpen = win.open;
      win.open = function(url, name, features) {
        if (url && url.indexOf('/invoice/') !== -1 && !/\.pdf($|\?)/i.test(url)) {
          win.location.href = url;
          return win;
        }
        try { return origOpen.call(win, url, name, features); } catch(e) { return null; }
      };
      win.__efmOpenPatched = true;
    } catch(e) {}
  }

  // Open a PDF outside the frameset: a new tab if the browser allows it,
  // otherwise take over the top-level window (iOS then uses its own viewer).
  function openPDF(win, url) {
    var w = null;
    try { w = win.open(url, '_blank'); } catch(e) {}
    if (!w) {
      try { win.top.location.href = url; } catch(e2) { win.location.href = url; }
    }
  }

  // ===== HIDE ADS =====
  function hideAdBanner(doc) {
    ['a[href*="infopay"]','img[src*="infopay"]','img[src*="banner"]','img[src*="Banner"]'].forEach(function(sel) {
      doc.querySelectorAll(sel).forEach(function(el) {
        var c = el.closest('td') || el.closest('table') || el.parentElement;
        if (c) c.style.display = 'none';
      });
    });
    doc.querySelectorAll('td').forEach(function(td) {
      if (td.querySelector('a[href*="infopay"]') || td.querySelector('a[href*="borica"]')) td.style.display = 'none';
    });
  }

  // ===== ACCEPT (acknowledge) a single new invoice =====
  // The page keeps its selection in the hidden #global_ids field ("§id§§id§…"),
  // which ACCEPT_onClick copies into the submitted form. Writing that field
  // directly is deterministic — it does not depend on each checkbox's inline
  // onclick handler having fired, which is what used to make this flaky.
  // ACCEPT_onClick also rejects the submit if any *checked* row has a status
  // code outside 3/4, so every other box is cleared first.
  function acceptAndOpenInvoice(doc, win, checkbox, displayNumber) {
    var acceptBtn = doc.getElementById('ACCEPT');
    var globalIds = doc.getElementById('global_ids');

    if (!acceptBtn || !globalIds) {
      win.alert('Не може да се приеме автоматично: страницата не поддържа приемане.');
      return;
    }

    var invId = String(checkbox.value || '').split('§')[0];
    if (!/^\d+$/.test(invId)) {
      win.alert('Не може да се приеме автоматично: неразпознат идентификатор на фактурата.');
      return;
    }

    var prompt = 'Приеми фактура ' + (displayNumber || '') + '?\n\n' +
                 'След приемане фактурата ще се отвори автоматично.';
    if (!win.confirm(prompt)) return;

    // Select exactly this row, nothing else.
    var cbs = doc.getElementsByName('chk');
    for (var i = 0; i < cbs.length; i++) cbs[i].checked = false;
    checkbox.checked = true;
    globalIds.value = '§' + invId + '§';

    setPending(win, invId);

    // The site asks for confirmation a second time ("Моля, потвърдете
    // получаване…"). We already asked, so answer it for the user.
    var origConfirm = win.confirm;
    win.confirm = function() { return true; };
    try {
      acceptBtn.click();
    } catch(e) {
      var form = acceptBtn.form || doc.getElementById('acc_rej_form');
      if (form) { try { form.btn_action.value = 'ACCEPT'; form.ids.value = globalIds.value; form.submit(); } catch(ee) {} }
    }
    win.setTimeout(function() { win.confirm = origConfirm; }, 3000);
  }

  // ===== ACTIVE FILTER ESCAPE HATCH =====
  // The site can come up with a period filter applied (it defaults to the last
  // month), which silently hides older invoices. We hide the filter UI, so
  // without this there is no way to undo that from a phone.
  //
  // The otd/dod inputs are pre-filled with those defaults even when nothing is
  // being filtered, so they cannot be used to detect it — only the site's own
  // "Филтър: …" summary line means a filter is actually in effect.
  function buildFilterNotice(doc) {
    var otd = doc.querySelector('input[name="otd"]');
    var dod = doc.querySelector('input[name="dod"]');
    var form = (otd || dod) ? (otd || dod).form : null;
    if (!form) return null;

    var summary = (doc.body.innerText || '').match(/Филтър\s*:[^\n]*/);
    if (!summary) return null;
    // The period is mandatory — the inputs are readonly and calendar-driven,
    // and posting them empty just makes the server re-apply its default month.
    // So "show everything" means widening the range, and a range already at our
    // sentinel bounds means there is nothing left to widen.
    var wideOpen = summary[0].indexOf(WIDE_FROM) > -1 && summary[0].indexOf(WIDE_TO) > -1;

    // Drop the site's own summary line either way; it is noise on a phone.
    // Leaf nodes only, so we can't take a whole section down with it.
    var nodes = doc.querySelectorAll('#mainDiv *');
    for (var i = 0; i < nodes.length; i++) {
      if (!nodes[i].children.length && /^Филтър\s*:/.test(clean(nodes[i].textContent))) {
        nodes[i].style.cssText += ';display:none!important';
        break;
      }
    }
    if (wideOpen) return null;

    var box = doc.createElement('div');
    box.className = 'efm-filter-notice';
    var label = doc.createElement('span');
    label.textContent = 'Показана е само част от фактурите (активен филтър).';
    var btn = doc.createElement('a');
    btn.href = '#';
    btn.className = 'efm-filter-clear';
    btn.textContent = 'Покажи всички';
    btn.addEventListener('click', function(e) {
      e.preventDefault();
      if (otd) otd.value = WIDE_FROM;
      if (dod) dod.value = WIDE_TO;
      // The site's own submit button just calls this.form.submit().
      var sbm = doc.getElementById('BTN_SBM');
      if (sbm) { try { sbm.click(); return; } catch(err) {} }
      try { form.submit(); } catch(err) {}
    });
    box.appendChild(label);
    box.appendChild(btn);
    return box;
  }

  // ===== LOCATING THE DATAGRID =====
  // Anchor on the data rows and walk up, rather than looking for a wrapper by
  // class. table.dgMain is only the *paging* wrapper — its first row is the
  // pager — so a result set that fits on one page has no table.dgMain at all,
  // and keying off it left the raw desktop grid on screen.
  function findGrid(doc) {
    var row = doc.querySelector('tr.dgItem, tr.differ');
    if (!row) return null;
    var rowsTable = row.parentElement;
    while (rowsTable && rowsTable.tagName !== 'TABLE') rowsTable = rowsTable.parentElement;
    if (!rowsTable) return null;

    // Outermost enclosing datagrid table, so hiding it takes the pager with it.
    var outer = rowsTable, n = rowsTable.parentElement;
    while (n) {
      if (n.tagName === 'TABLE' &&
          (n.id === 'inv_list' || /(^|\s)(dg|dgMain)(\s|$)/.test(n.className || ''))) outer = n;
      n = n.parentElement;
    }
    return { rows: rowsTable, outer: outer };
  }

  // ===== COLUMN MAPPING =====
  function findHeaderRow(table) {
    var byClass = table.querySelector('tr.dgHeader');
    if (byClass) return byClass;
    var trs = table.querySelectorAll('tr');
    for (var i = 0; i < trs.length; i++) {
      if (trs[i].querySelector('th')) return trs[i];
    }
    return null;
  }

  // Read the column positions off the header row so an added or removed column
  // doesn't silently drop every invoice.
  function mapColumns(table) {
    var cols = {};
    var matches = 0;
    var headRow = findHeaderRow(table);
    if (headRow) {
      var hcells = headRow.querySelectorAll('th, td');
      for (var i = 0; i < hcells.length; i++) {
        var h = clean(hcells[i].innerText).toLowerCase();
        if (!h) continue;
        if (cols.issuer === undefined && /издател|доставчик|подател/.test(h)) cols.issuer = i;
        else if (cols.recipient === undefined && /получател/.test(h)) cols.recipient = i;
        else if (cols.number === undefined && /номер|№/.test(h)) cols.number = i;
        else if (cols.due === undefined && /падеж|срок/.test(h)) cols.due = i;
        else if (cols.status === undefined && /статус|състояние/.test(h)) cols.status = i;
        else if (cols.amount === undefined && /сума|стойност/.test(h)) cols.amount = i;
        else if (cols.type === undefined && /тип|вид/.test(h)) cols.type = i;
        else if (cols.date === undefined && /изпр|получен/.test(h)) cols.date = i;
        else if (cols.docDate === undefined && /док/.test(h)) cols.docDate = i;
        else continue;
        matches++;
      }
    }
    // A header we barely understood is worse than none: a partial mapping mixed
    // with the defaults would scramble the cards.
    if (matches < 3) return DEFAULT_COLS;
    for (var k in DEFAULT_COLS) {
      if (DEFAULT_COLS.hasOwnProperty(k) && cols[k] === undefined) cols[k] = DEFAULT_COLS[k];
    }
    return cols;
  }

  function cellText(cells, idx) {
    return (idx !== undefined && cells[idx]) ? clean(cells[idx].innerText) : '';
  }

  // ===== TRANSFORM INVOICE LIST INTO CARDS =====
  function transformInvoiceList(doc) {
    if (doc.getElementById('efm-cards')) return;

    var grid = findGrid(doc);
    if (!grid) return;
    var outerTable = grid.outer;
    var table = grid.rows;
    // Bound the retries to one attempt per grid element: a grid the site later
    // replaces is a fresh element and gets its own attempt.
    outerTable.setAttribute('data-efm-tried', '1');

    // Hide: "За да преглеждате..." text
    doc.querySelectorAll('p.FormDesc').forEach(function(p) {
      if (p.innerText.indexOf('За да преглеждате') > -1) p.style.display = 'none';
    });

    // Hide: Филтър fieldset
    doc.querySelectorAll('fieldset').forEach(function(fs) {
      var leg = fs.querySelector('legend');
      if (leg && leg.innerText.indexOf('Филтър') > -1) fs.style.cssText += 'display:none!important';
    });

    // Hide: filter toggle button (#toggle_filter / compact_false.gif) and its parent table
    var toggleFilter = doc.getElementById('toggle_filter');
    if (toggleFilter) {
      var filterTable = toggleFilter.closest('table');
      if (filterTable) filterTable.style.cssText += 'display:none!important';
    }

    // Hide flag_marker and hr via CSS (more reliable than JS on iOS Safari)
    // JS hiding as fallback too
    var hideEls = ['flag_marker', 'flag_marker_wrapper', 'flag_add_container',
                   'show_shopping_cart', 'hintdiv', 'newVersion'];
    hideEls.forEach(function(id) {
      var el = doc.getElementById(id);
      if (el) el.style.cssText += 'display:none!important';
    });
    doc.querySelectorAll('div.hr').forEach(function(hr) { hr.style.cssText += 'display:none!important'; });
    doc.querySelectorAll('img[src*="button-add"]').forEach(function(img) {
      img.style.cssText += 'display:none!important';
      if (img.parentElement) img.parentElement.style.cssText += 'display:none!important';
    });

    // Data rows alternate: differ, dgItem
    var dataRows = table.querySelectorAll('tr.dgItem, tr.differ');
    if (dataRows.length === 0) return;

    var cols = mapColumns(table);
    var container = doc.createElement('div');
    container.id = 'efm-cards';
    var cardCount = 0;

    var win = doc.defaultView || window;
    var hasAcceptBtn = !!doc.getElementById('ACCEPT') && !!doc.getElementById('global_ids');

    dataRows.forEach(function(row) {
      var c = row.querySelectorAll('td');
      if (c.length < 4) return;

      var status = cellText(c, cols.status);
      var issuer = cellText(c, cols.issuer);
      var number = cellText(c, cols.number);
      var amountText = cellText(c, cols.amount);
      var dateText = cellText(c, cols.date);

      // Nothing recognisable in this row: skip it rather than emit a blank card.
      if (!issuer && !number && !amountText) return;

      var checkbox = row.querySelector('input[type="checkbox"]');

      // "id§number§statusCode§docDate" — the most reliable source of both the
      // invoice id and whether the row still needs acknowledging.
      var parts = checkbox ? String(checkbox.value || '').split('§') : [];
      var rowId = /^\d+$/.test(parts[0] || '') ? parts[0] : '';
      var canAccept = hasAcceptBtn && !!checkbox && ACCEPTABLE_CODES.indexOf(parts[2]) > -1;
      var isNew = canAccept || status.toLowerCase().indexOf('нова') > -1;

      // Prefer the ids in the original links' javascript: hrefs, fall back to
      // the checkbox id (they are the same invoice id).
      var viewId = '', pdfId = '';
      row.querySelectorAll('a').forEach(function(a) {
        var href = a.getAttribute('href') || '';
        var m = href.match(/invoicePreview\('(\d+)'\)/);
        if (m) viewId = m[1];
        var m2 = href.match(/invoicePreviewPDF\('(\d+)'\)/);
        if (m2) pdfId = m2[1];
      });
      // Only an already-acknowledged row may be previewed, so the fallback is
      // limited to those — the server refuses to render an unaccepted invoice.
      if (!canAccept && rowId) {
        if (!viewId) viewId = rowId;
        if (!pdfId) pdfId = rowId;
      }

      var card = doc.createElement('div');
      card.className = 'efm-card' + (isNew ? ' efm-card-new' : '');

      var statusBadge = '';
      if (isNew) {
        statusBadge = '<div class="efm-card-status efm-new">Нова</div>';
      }

      var typeText = cellText(c, cols.type);
      var amountBlock = '';
      if (amountText) {
        amountBlock = '<div class="efm-card-amount">' + amountText +
                      ' <span class="efm-card-type">' + typeText + '</span></div>';
      } else if (typeText) {
        amountBlock = '<div class="efm-card-type efm-card-type-only">' + typeText + '</div>';
      }

      var dueText = cellText(c, cols.due);
      var detailsParts = [];
      if (number) detailsParts.push('<span class="efm-card-label">№:</span> ' + number);
      if (dueText) detailsParts.push('<span class="efm-card-label">Срок:</span> ' + dueText);

      var noticeBlock = '';
      if (canAccept) {
        // The site doesn't expose Преглед/PDF for unaccepted invoices,
        // so show a short explainer above the action button.
        noticeBlock = '<div class="efm-card-notice">' +
          'Фактурата изисква приемане преди преглед.' +
          '</div>';
      }

      card.innerHTML =
        '<div class="efm-card-top">' +
          '<div class="efm-card-date">' + dateText + '</div>' +
          statusBadge +
        '</div>' +
        '<div class="efm-card-main">' +
          amountBlock +
          '<div class="efm-card-issuer">' + issuer + '</div>' +
        '</div>' +
        (detailsParts.length ? '<div class="efm-card-details">' + detailsParts.join(' &nbsp; ') + '</div>' : '') +
        noticeBlock;

      // Build action buttons with onclick handlers that call page functions directly
      var actionsDiv = doc.createElement('div');
      actionsDiv.className = 'efm-card-actions';

      if (viewId) {
        var vl = doc.createElement('a');
        vl.href = '#';
        vl.className = 'efm-action-btn efm-action-view';
        vl.innerHTML = ICON_VIEW;
        vl.title = 'Преглед';
        (function(id) {
          vl.addEventListener('click', function(e) {
            e.preventDefault();
            win.location.href = '/invoice/' + id + '/';
          });
        })(viewId);
        actionsDiv.appendChild(vl);
      }
      if (pdfId) {
        var pl = doc.createElement('a');
        pl.href = '#';
        pl.className = 'efm-action-btn efm-action-pdf';
        pl.innerHTML = ICON_PDF;
        pl.title = 'PDF';
        (function(id) {
          pl.addEventListener('click', function(e) {
            e.preventDefault();
            openPDF(win, '/invoice/' + id + '/' + id + '.pdf');
          });
        })(pdfId);
        actionsDiv.appendChild(pl);
      }

      // For unaccepted invoices the desktop UI doesn't render Преглед/PDF
      // links — instead the user is expected to tick the row and click the
      // global ACCEPT button. Surface that as an in-card action.
      if (canAccept) {
        var ack = doc.createElement('a');
        ack.href = '#';
        ack.className = 'efm-action-btn efm-action-accept';
        ack.innerHTML = ICON_ACCEPT + '<span>Приеми и отвори</span>';
        ack.title = 'Приеми и отвори';
        (function(cbRef, num) {
          ack.addEventListener('click', function(e) {
            e.preventDefault();
            acceptAndOpenInvoice(doc, win, cbRef, num);
          });
        })(checkbox, number);
        actionsDiv.appendChild(ack);
      }

      if (actionsDiv.children.length) card.appendChild(actionsDiv);
      container.appendChild(card);
      cardCount++;
    });

    // Never hide the working desktop grid unless we actually built a
    // replacement for it — otherwise the user gets a blank page.
    if (cardCount === 0) return;

    // Transform pagination
    var pagingTd = outerTable.querySelector('tr:first-child > td.dgMain');
    if (pagingTd) {
      var pagingDiv = doc.createElement('div');
      pagingDiv.className = 'efm-paging';

      // Parse paging elements: CODE=disabled nav, A=clickable, B=current page
      var pagingNodes = pagingTd.childNodes;
      for (var pi = 0; pi < pagingNodes.length; pi++) {
        var node = pagingNodes[pi];
        if (node.nodeType !== 1) continue;
        var el = node;
        var txt = el.textContent.trim();
        if (!txt) continue;
        var isLink = el.tagName === 'A' && el.href;
        var navIcon = txt === '|<' ? ICON_FIRST : txt === '<<' ? ICON_PREV :
                      txt === '>>' ? ICON_NEXT : txt === '>|' ? ICON_LAST : null;
        var newEl;

        if (navIcon) {
          newEl = doc.createElement(isLink ? 'a' : 'span');
          if (isLink) newEl.href = el.href;
          newEl.className = 'efm-page-btn' + (isLink ? '' : ' efm-page-disabled');
          newEl.innerHTML = navIcon;
          pagingDiv.appendChild(newEl);
        } else if (/^\d+$/.test(txt)) {
          var isCurrent = el.tagName === 'B' || el.tagName === 'STRONG' || !isLink;
          newEl = doc.createElement(isLink ? 'a' : 'span');
          if (isLink) newEl.href = el.href;
          newEl.className = 'efm-page-num' + (isCurrent ? ' efm-page-current' : '');
          newEl.textContent = txt;
          pagingDiv.appendChild(newEl);
        }
      }

      container.insertBefore(pagingDiv, container.firstChild);
      // Also add paging at the bottom
      var pagingDiv2 = pagingDiv.cloneNode(true);
      // Re-attach hrefs for cloned links
      var origLinks = pagingDiv.querySelectorAll('a');
      var cloneLinks = pagingDiv2.querySelectorAll('a');
      for (var li = 0; li < origLinks.length; li++) {
        if (origLinks[li].href) cloneLinks[li].href = origLinks[li].href;
      }
      container.appendChild(pagingDiv2);
    }

    var filterNotice = buildFilterNotice(doc);
    if (filterNotice) container.insertBefore(filterNotice, container.firstChild);

    // Hide the whole datagrid (pager included) and insert cards directly into
    // mainDiv or body so they get full width
    outerTable.style.display = 'none';

    // Insert at mainDiv level if possible, otherwise after wrapper
    var mainDiv = doc.getElementById('mainDiv');
    if (mainDiv) {
      mainDiv.appendChild(container);
    } else {
      wrapperTable.parentNode.insertBefore(container, wrapperTable.nextSibling);
    }
  }

  // ===== TRANSFORM INVOICE DETAIL =====
  function transformInvoiceDetail(doc) {
    if (doc.getElementById('efm-detail-styled')) return;
    var marker = doc.createElement('div');
    marker.id = 'efm-detail-styled';
    marker.style.display = 'none';
    doc.body.appendChild(marker);

    var win = doc.defaultView || window;

    // Helper: forcefully hide an element (beats any CSS specificity)
    function forceHide(el) {
      el.setAttribute('style', (el.getAttribute('style') || '') + ';display:none!important;visibility:hidden!important;height:0!important;overflow:hidden!important');
    }

    // Remove the desktop toolbars (PDF / Оригинал / Копие / Затвори) along with
    // the .menu_h bars that wrap them — those keep ~30px of empty green each.
    doc.querySelectorAll('ul').forEach(function(ul) { forceHide(ul); });
    doc.querySelectorAll('.menu_h').forEach(function(m) { forceHide(m); });
    // Signature applet placeholder
    doc.querySelectorAll('object').forEach(function(o) { forceHide(o); });

    // Remove "Този документ е подписан с..." table
    doc.querySelectorAll('table').forEach(function(tbl) {
      if (tbl.innerText.indexOf('Този документ е подписан') > -1) {
        forceHide(tbl);
      }
    });

    // Style totals table (table with "Обща облагаема стойност"):
    // - Remove лв columns (indices 3,4)
    // - Make font larger
    // - Emphasize "Стойност за плащане" row
    doc.querySelectorAll('table').forEach(function(tbl) {
      if (tbl.innerText.indexOf('Обща облагаема') > -1) {
        tbl.style.cssText += ';font-size:14px!important';
        tbl.querySelectorAll('tr').forEach(function(row) {
          var cells = row.querySelectorAll('td');
          if (cells.length >= 5) {
            forceHide(cells[3]);
            forceHide(cells[4]);
          }
          // Make all cells in this table larger
          cells.forEach(function(td) {
            td.style.cssText += ';font-size:14px!important;padding:6px 4px!important';
          });
          // Emphasize "Стойност за плащане" row
          if (row.innerText.indexOf('Стойност за плащане') > -1) {
            cells.forEach(function(td) {
              td.style.cssText += ';font-size:16px!important;font-weight:700!important;color:'+TEXT+'!important;padding-top:8px!important;border-top:2px solid '+GREEN+'!important';
            });
          }
        });
      }
    });

    // Remove Словом BGN row from Словом table
    doc.querySelectorAll('table').forEach(function(tbl) {
      if (tbl.innerText.indexOf('Словом EUR') > -1) {
        tbl.querySelectorAll('tr').forEach(function(row) {
          if (row.innerText.indexOf('Словом BGN') > -1 || row.innerText.indexOf('Словом лв') > -1) {
            forceHide(row);
          }
        });
      }
    });

    // Remove the original line items table (data is shown as cards below)
    var lineTable = null;
    doc.querySelectorAll('table').forEach(function(tbl) {
      var ths = tbl.querySelectorAll('th');
      ths.forEach(function(th) {
        if (th.innerText.trim().indexOf('Наименование') > -1) lineTable = tbl;
      });
    });

    if (lineTable) {
      // Get header labels for the amount columns (indices 2-7)
      var headerTHs = lineTable.querySelectorAll('tr:first-child th');
      var amtLabels = [];
      for (var hi = 2; hi < headerTHs.length; hi++) {
        amtLabels.push(clean(headerTHs[hi].innerText).replace(/\/\s*$/, ''));
      }

      var drows = lineTable.querySelectorAll('tr.drow');
      var cardContainer = doc.createElement('div');
      cardContainer.className = 'efm-line-items';
      var currentItem = null;

      drows.forEach(function(row) {
        var cells = row.querySelectorAll('td');
        if (cells.length === 2 && /^\d+$/.test(cells[0].innerText.trim())) {
          currentItem = doc.createElement('div');
          currentItem.className = 'efm-line-item';
          currentItem.innerHTML =
            '<div class="efm-li-num">' + cells[0].innerText.trim() + '</div>' +
            '<div class="efm-li-desc">' + clean(cells[1].innerText) + '</div>';
          cardContainer.appendChild(currentItem);
        } else if (currentItem && cells.length >= 3) {
          var amountsHtml = '<div class="efm-li-amounts">';
          for (var ai = 1; ai < cells.length; ai++) {
            var val = clean(cells[ai].innerText);
            var label = amtLabels[ai - 1] || '';
            if (val) {
              amountsHtml += '<div class="efm-li-amt"><span class="efm-li-amt-label">' + label + '</span><span class="efm-li-amt-val">' + val + '</span></div>';
            }
          }
          amountsHtml += '</div>';
          currentItem.innerHTML += amountsHtml;
        }
      });

      if (cardContainer.children.length > 0) {
        forceHide(lineTable);
        lineTable.parentNode.insertBefore(cardContainer, lineTable.nextSibling);
      }
    }

    // Spacer tables would otherwise render as empty white cards.
    doc.querySelectorAll('body > table').forEach(function(tbl) {
      if (!clean(tbl.innerText) && !tbl.querySelector('img')) forceHide(tbl);
    });

    fixWideTables(doc, win);
  }

  // Some invoices carry an extra wide table (e.g. vehicle details:
  // Шаси No / Регистрационен No / Двигател No / Марка / Модел) that pushes the
  // whole page sideways. A header row + a value row becomes a stacked
  // label/value list; anything else just gets its own horizontal scroller.
  function fixWideTables(doc, win) {
    // documentElement.clientWidth is the layout viewport; window.innerWidth
    // grows to the overflowed content on WebKit, which would hide the very
    // overflow we are looking for.
    var limit = doc.documentElement.clientWidth || win.innerWidth;
    doc.querySelectorAll('table').forEach(function(tbl) {
      if (tbl.getAttribute('data-efm-fixed')) return;
      var rect = tbl.getBoundingClientRect();
      if (rect.width <= limit + 1 || rect.height === 0) return;
      tbl.setAttribute('data-efm-fixed', '1');

      var rows = tbl.rows;
      if (rows.length === 2 && rows[0].cells.length === rows[1].cells.length && rows[0].cells.length > 2) {
        var list = doc.createElement('div');
        list.className = 'efm-kv';
        for (var i = 0; i < rows[0].cells.length; i++) {
          var label = clean(rows[0].cells[i].innerText);
          var value = clean(rows[1].cells[i].innerText);
          if (!label && !value) continue;
          var item = doc.createElement('div');
          item.className = 'efm-kv-item';
          item.innerHTML = '<span class="efm-kv-label">' + label + '</span>' +
                           '<span class="efm-kv-val">' + value + '</span>';
          list.appendChild(item);
        }
        if (list.children.length) {
          tbl.parentNode.insertBefore(list, tbl.nextSibling);
          tbl.setAttribute('style', (tbl.getAttribute('style') || '') + ';display:none!important');
          return;
        }
      }
      tbl.setAttribute('style', (tbl.getAttribute('style') || '') + ';display:block!important;overflow-x:auto!important;max-width:100%!important');
    });
  }

  // ===== DETAIL ACTION BAR (back to list + PDF) =====
  // Without this there is no way back to the invoice list: the frameset menu is
  // collapsed away and the site's own "Затвори" lives in the hidden toolbar.
  function addDetailActionBar(doc) {
    if (doc.getElementById('efm-actionbar')) return;
    var win = doc.defaultView || window;
    var m = (win.location.pathname || '').match(/\/invoice\/(\d+)/);
    var id = m ? m[1] : '';

    var bar = doc.createElement('div');
    bar.id = 'efm-actionbar';

    var back = doc.createElement('a');
    back.href = '#';
    back.className = 'efm-bar-btn efm-bar-back';
    back.innerHTML = ICON_BACK + '<span>Към списъка</span>';
    back.addEventListener('click', function(e) {
      e.preventDefault();
      win.location.href = LIST_URL;
    });
    bar.appendChild(back);

    if (id) {
      var pdf = doc.createElement('a');
      pdf.href = '#';
      pdf.className = 'efm-bar-btn efm-bar-pdf';
      pdf.innerHTML = ICON_DOWNLOAD + '<span>PDF</span>';
      pdf.addEventListener('click', function(e) {
        e.preventDefault();
        openPDF(win, '/invoice/' + id + '/' + id + '.pdf');
      });
      bar.appendChild(pdf);
    }

    // Logout lives in the bar here rather than floating over the invoice
    // header, which it used to cover on a narrow screen.
    var out = doc.createElement('a');
    out.href = '#';
    out.className = 'efm-bar-btn efm-bar-exit';
    out.title = 'Изход';
    out.innerHTML = ICON_LOGOUT;
    out.addEventListener('click', function(e) {
      e.preventDefault();
      logout(win);
    });
    bar.appendChild(out);

    doc.body.appendChild(bar);
  }

  function logout(win) {
    if (!win.confirm('Изход?')) return;
    try { win.top.location.href = '/index.php?logout=true'; }
    catch(e) { win.location.href = '/index.php?logout=true'; }
  }

  // ===== EXIT BUTTON (replaces hamburger menu) =====
  function addExitButton(doc) {
    if (doc.getElementById('efm-exit-btn')) return;
    var win = doc.defaultView || window;
    var btn = doc.createElement('div');
    btn.id = 'efm-exit-btn';
    btn.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';
    btn.title = 'Logout';
    btn.style.cssText = 'position:fixed;top:10px;right:10px;z-index:99999;width:44px;height:44px;background:#d32f2f;color:#fff;display:flex;align-items:center;justify-content:center;border-radius:12px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,0.15);-webkit-tap-highlight-color:transparent';
    btn.addEventListener('click', function() { logout(win); });
    doc.body.appendChild(btn);
  }

  // ===== CONTENT CSS =====
  function getContentCSS() {
    return [
      '*, *::before, *::after { box-sizing:border-box }',
      'body { margin:0!important; padding:12px!important; overflow-x:hidden!important; font-family:'+FONT+'!important; font-size:14px!important; color:'+TEXT+'!important; background:'+GREEN_BG+'!important; -webkit-text-size-adjust:100%!important; line-height:1.5!important }',
      'table, tr, td, th, p, span, a, div, input, select, button, textarea, font, b, i, strong, em { font-family:'+FONT+'!important }',

      '.FormName { font-size:20px!important; font-weight:700!important; padding:8px 0!important; padding-right:60px!important; color:'+GREEN+'!important }',
      '.FormDesc { font-size:13px!important; line-height:1.55!important; color:'+TEXT_SEC+'!important; word-wrap:break-word!important; overflow-wrap:break-word!important }',

      'fieldset { margin:10px 0!important; padding:14px!important; border:1px solid '+BORDER+'!important; border-radius:'+RADIUS+'!important; background:#fff!important; box-shadow:'+SHADOW+'!important }',
      // The site centres this card with position:absolute and negative margins;
      // the rule above cancels those, so pin it back into normal flow in case
      // this card turns up inside the content frame (e.g. a session timeout).
      'fieldset.loginForm { position:static!important; width:auto!important; max-width:340px!important; margin:16px auto!important }',
      'legend { font-size:13px!important; font-weight:600!important; color:'+GREEN+'!important; padding:0 8px!important }',

      // ===== CARD LAYOUT =====
      '#efm-cards { margin-top:8px }',
      '.efm-card { background:#fff; border:1px solid '+BORDER+'; border-radius:'+RADIUS+'; padding:14px; margin-bottom:10px; box-shadow:'+SHADOW+'; position:relative }',
      '.efm-card-new { border-left:4px solid '+ORANGE+'; background:#fffaf5 }',
      '.efm-card-top { display:flex; justify-content:space-between; align-items:center; margin-bottom:8px }',
      '.efm-card-date { font-size:13px; color:'+TEXT_SEC+'; font-weight:500 }',
      '.efm-card-status { font-size:11px; padding:3px 10px; border-radius:20px; font-weight:700 }',
      '.efm-card-status.efm-new { background:'+ORANGE_BG+'; color:'+ORANGE+' }',
      '.efm-card-main { margin-bottom:6px }',
      '.efm-card-amount { font-size:20px; font-weight:700; color:'+TEXT+' }',
      '.efm-card-type { font-size:13px; font-weight:500; color:'+TEXT_SEC+'; margin-left:4px }',
      '.efm-card-type-only { font-size:14px!important; margin-left:0!important; color:'+TEXT_SEC+' }',
      '.efm-card-issuer { font-size:14px; color:'+TEXT_SEC+'; margin-top:2px }',
      '.efm-card-details { font-size:12px; color:'+TEXT_SEC+'; margin-bottom:8px }',
      '.efm-card-label { color:#888; font-weight:500 }',
      '.efm-card-notice { font-size:12px; color:'+ORANGE+'; background:'+ORANGE_BG+'; border-radius:8px; padding:8px 10px; margin-bottom:8px; line-height:1.4 }',
      '.efm-card-actions { display:flex; gap:10px; padding-top:10px; border-top:1px solid #f0f0f0 }',
      '.efm-action-btn { display:inline-flex!important; align-items:center; gap:6px; padding:8px 14px!important; border-radius:8px; text-decoration:none!important; font-size:13px!important; font-weight:600!important; -webkit-tap-highlight-color:rgba(0,0,0,0.05) }',
      '.efm-action-view { background:'+GREEN_LIGHT+'; color:'+GREEN+'!important }',
      '.efm-action-view:active { background:#c8e6c9 }',
      '.efm-action-pdf { background:#ffebee; color:#d32f2f!important }',
      '.efm-action-pdf:active { background:#ffcdd2 }',
      '.efm-action-accept { background:'+ORANGE+'!important; color:#fff!important; flex:1; justify-content:center }',
      '.efm-action-accept:active { background:#bf360c!important }',
      '.efm-action-accept svg { stroke:#fff }',
      '.efm-action-btn svg { flex-shrink:0 }',

      // ===== ACTIVE FILTER NOTICE =====
      '.efm-filter-notice { display:flex; align-items:center; gap:10px; flex-wrap:wrap; background:'+ORANGE_BG+'; border:1px solid #ffe0b2; color:'+ORANGE+'; border-radius:'+RADIUS+'; padding:10px 12px; margin-bottom:10px; font-size:13px; line-height:1.4 }',
      '.efm-filter-notice span { flex:1 1 140px; min-width:0 }',
      '.efm-filter-clear { flex:0 0 auto; display:inline-flex!important; align-items:center; justify-content:center; min-height:38px; padding:9px 14px!important; border-radius:8px; background:'+ORANGE+'!important; color:#fff!important; text-decoration:none!important; font-size:13px!important; font-weight:600!important; -webkit-tap-highlight-color:transparent }',
      '.efm-filter-clear:active { background:#bf360c!important }',

      // ===== PAGINATION =====
      '.efm-paging { display:flex; gap:6px; flex-wrap:wrap; align-items:center; justify-content:center; padding:12px 0 }',
      '.efm-page-btn, .efm-page-num { display:inline-flex!important; align-items:center; justify-content:center; min-width:42px; height:42px; border-radius:10px; text-decoration:none!important; font-family:'+FONT+'!important; -webkit-tap-highlight-color:rgba(0,0,0,0.05) }',
      '.efm-page-btn { background:#fff!important; border:1px solid '+BORDER+'!important; color:'+GREEN+'!important; box-shadow:'+SHADOW+'; padding:0 8px }',
      '.efm-page-btn:active { background:'+GREEN_LIGHT+'!important }',
      '.efm-page-btn svg { stroke:'+GREEN+' }',
      '.efm-page-num { background:#fff!important; border:1px solid '+BORDER+'!important; color:'+GREEN+'!important; font-size:15px!important; font-weight:600!important; box-shadow:'+SHADOW+' }',
      '.efm-page-num:active { background:'+GREEN_LIGHT+'!important }',
      '.efm-page-current { background:'+GREEN+'!important; color:#fff!important; border-color:'+GREEN+'!important }',
      '.efm-page-disabled { opacity:0.35; pointer-events:none }',
      '.efm-page-disabled svg { stroke:#999 }',

      // Inputs
      'input[type="text"], input[type="password"], select, textarea { font-size:16px!important; padding:10px 12px!important; border-radius:8px!important; border:1.5px solid '+BORDER+'!important; background:#fff!important; color:'+TEXT+'!important; outline:none!important; -webkit-appearance:none!important }',
      'input:focus, select:focus, textarea:focus { border-color:'+GREEN+'!important; box-shadow:0 0 0 3px rgba(26,140,66,0.12)!important }',
      'button, input[type="submit"], input[type="button"] { padding:10px 18px!important; font-size:14px!important; font-weight:600!important; min-height:42px!important; border-radius:8px!important; background:'+GREEN+'!important; color:#fff!important; border:none!important; -webkit-appearance:none!important }',
      'input[type="checkbox"] { width:20px!important; height:20px!important; accent-color:'+GREEN+'!important }',
      'a { color:'+GREEN+'!important }',

      // Hide ads
      'a[href*="infopay"], img[src*="infopay"] { display:none!important }',
      'td:has(a[href*="infopay"]) { display:none!important }',
      'td:has(img[src*="infopay"]) { display:none!important }',

      'div.hr { display:none!important }',
      '#flag_marker, #flag_marker_wrapper, #flag_add_container, #container_controlls { display:none!important }',
      '#show_shopping_cart, #hintdiv, #newVersion { display:none!important }',
      'img[src*="button-add"] { display:none!important }',
      '#toggle_filter { display:none!important }',
      '#toggle_filter + td, img#toggle_filter { display:none!important }',
      '#ACCEPT, #APPROVE, #APPROVE_ALL, #DOWNLOAD, #DOWNLOAD_PDF, #EXPORT_TO_XLS, #DOCUMENTS_FORWARD, #BTN_SBM, #btn2 { display:none!important }',
    ].join('\n');
  }

  // ===== INVOICE DETAIL CSS =====
  function getInvoiceDetailCSS() {
    return [
      '*, *::before, *::after { box-sizing:border-box }',
      'body { margin:0!important; padding:10px 10px calc(76px + env(safe-area-inset-bottom))!important; font-family:'+FONT+'!important; font-size:13px!important; color:'+TEXT+'!important; background:'+GREEN_BG+'!important; -webkit-text-size-adjust:100%!important; line-height:1.5!important; overflow-x:hidden!important }',
      'table, tr, td, th, p, span, a, div, b, i, strong, em, font { font-family:'+FONT+'!important }',
      'table { max-width:100%!important; word-wrap:break-word!important; overflow-wrap:break-word!important }',
      'td, th { font-size:12px!important; padding:4px 3px!important }',

      // Hide the desktop toolbars and their wrappers
      'ul, .menu_h { display:none!important }',

      // Card for main content tables
      'body > table { background:#fff!important; border-radius:'+RADIUS+'!important; box-shadow:'+SHADOW+'!important; border:1px solid '+BORDER+'!important; padding:6px!important; margin-bottom:8px!important; width:100%!important }',

      '.fs10b { font-weight:600!important }',
      '.b, b { font-weight:700!important }',
      '.section { padding:4px!important }',
      '.nw, .alnr, .alr { white-space:nowrap!important }',
      'a { color:'+GREEN+'!important }',
      'i { color:'+GREEN+'!important; font-style:italic!important }',

      // Line items cards
      '.efm-line-items { margin:8px 0 }',
      '.efm-line-item { background:#fff; border:1px solid '+BORDER+'; border-radius:'+RADIUS+'; padding:12px; margin-bottom:8px; box-shadow:'+SHADOW+' }',
      '.efm-li-num { display:inline-block; width:24px; height:24px; background:'+GREEN+'; color:#fff; border-radius:50%; text-align:center; line-height:24px; font-size:12px; font-weight:700; margin-bottom:6px }',
      '.efm-li-desc { font-size:13px; color:'+TEXT+'; line-height:1.4; margin-bottom:8px; word-wrap:break-word }',
      '.efm-li-amounts { display:flex; flex-wrap:wrap; gap:8px }',
      '.efm-li-amt { flex:1 1 45%; min-width:0 }',
      '.efm-li-amt-label { display:block; font-size:10px; color:#888; text-transform:uppercase; letter-spacing:0.3px; font-weight:600 }',
      '.efm-li-amt-val { display:block; font-size:15px; font-weight:700; color:'+TEXT+' }',

      // Stacked replacement for wide tables
      '.efm-kv { background:#fff; border:1px solid '+BORDER+'; border-radius:'+RADIUS+'; padding:12px; margin:8px 0; box-shadow:'+SHADOW+' }',
      '.efm-kv-item { display:flex; justify-content:space-between; gap:12px; padding:5px 0; border-bottom:1px solid #f2f2f2 }',
      '.efm-kv-item:last-child { border-bottom:none }',
      '.efm-kv-label { font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.3px; font-weight:600; flex:0 0 auto }',
      '.efm-kv-val { font-size:13px; font-weight:600; color:'+TEXT+'; text-align:right; word-break:break-word }',

      // Totals
      '.total td, .bt td { border-top:2px solid '+GREEN+'!important; font-weight:700!important }',

      // Bottom action bar
      '#efm-actionbar { position:fixed!important; left:0; right:0; bottom:0; z-index:99998; display:flex; gap:10px; padding:10px 12px calc(10px + env(safe-area-inset-bottom)); background:rgba(255,255,255,0.96); -webkit-backdrop-filter:blur(10px); backdrop-filter:blur(10px); border-top:1px solid '+BORDER+' }',
      '.efm-bar-btn { display:flex!important; align-items:center; justify-content:center; gap:8px; min-height:46px; border-radius:12px; text-decoration:none!important; font-size:15px!important; font-weight:600!important; -webkit-tap-highlight-color:transparent }',
      '.efm-bar-back { flex:1; background:'+GREEN+'!important; color:#fff!important }',
      '.efm-bar-back:active { background:#146c33!important }',
      '.efm-bar-back svg { stroke:#fff }',
      '.efm-bar-pdf { flex:0 0 100px; background:#ffebee!important; color:#d32f2f!important; border:1px solid #ffcdd2 }',
      '.efm-bar-pdf:active { background:#ffcdd2!important }',
      '.efm-bar-exit { flex:0 0 46px; background:#fdecea!important; color:#d32f2f!important; border:1px solid #f8cfcb }',
      '.efm-bar-exit:active { background:#f8cfcb!important }',

      '@media (max-width:600px) {',
      '  td[width="50%"] { display:block!important; width:100%!important }',
      '  td { padding:3px 2px!important }',
      '  .separator { height:4px!important }',
      '}',
    ].join('\n');
  }

})();
