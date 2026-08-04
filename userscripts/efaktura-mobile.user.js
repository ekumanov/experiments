// ==UserScript==
// @name         eFaktura.bg Mobile
// @description  Makes efaktura.bg usable on mobile devices
// @version      4.0
// @match        *://efaktura.bg/*
// @match        *://www.efaktura.bg/*
// @run-at       document-end
// @inject-into  auto
// @noframes     false
// ==/UserScript==

(function() {
  'use strict';

  var VERSION = '4.0';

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

  // Invoice-list column positions. Read from the header row when possible;
  // these historical fixed indices are only the fallback. A single added or
  // removed column used to drop every row on the floor and leave a blank page.
  var DEFAULT_COLS = { date: 3, issuer: 4, recipient: 5, number: 6, docDate: 7, due: 8, type: 9, amount: 10, status: 11 };

  // --- keys / budgets -------------------------------------------------------
  var PENDING_KEY = 'efm-pending-open';
  var PENDING_TTL_MS = 60 * 1000;     // auto-open an accepted invoice for 60s
  var REDIR_KEY = 'efm-redirects';
  var REDIR_MAX = 2;                  // at most N auto-redirects ...
  var REDIR_WINDOW_MS = 30 * 1000;    // ... per this window
  var REDIR_COOLDOWN_MS = 5 * 1000;   // never re-issue while a nav may be in flight
  var WATCHDOG_MS = 15 * 1000;        // give up on the mobile layout after this
  var POLL_MS = 700;

  // SVG icons
  var ICON_VIEW = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="'+GREEN+'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><circle cx="12" cy="15" r="2"/><path d="M10 15c0-1.1.9-2 2-2s2 .9 2 2"/></svg>';
  var ICON_PDF = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#d32f2f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><text x="7" y="18" font-size="7" fill="#d32f2f" stroke="none" font-weight="700" font-family="sans-serif">PDF</text></svg>';
  var ICON_ACCEPT = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>';
  var ICON_FIRST = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="11 17 6 12 11 7"/><polyline points="18 17 13 12 18 7"/><line x1="4" y1="6" x2="4" y2="18"/></svg>';
  var ICON_PREV = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="11 17 6 12 11 7"/><polyline points="18 17 13 12 18 7"/></svg>';
  var ICON_NEXT = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="13 7 18 12 13 17"/><polyline points="6 7 11 12 6 17"/></svg>';
  var ICON_LAST = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="13 7 18 12 13 17"/><polyline points="6 7 11 12 6 17"/><line x1="20" y1="6" x2="20" y2="18"/></svg>';
  var ICON_BACK = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>';
  var ICON_EXIT = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';

  // ===========================================================================
  // Small helpers
  // ===========================================================================
  function text(el) { return el ? (el.innerText || el.textContent || '').trim() : ''; }

  function href(win) { try { return win.location.href || ''; } catch (e) { return ''; } }
  function pathOf(win) { try { return win.location.pathname || ''; } catch (e) { return ''; } }
  function searchOf(win) { try { return win.location.search || ''; } catch (e) { return ''; } }

  function addViewport(doc) {
    var m = doc.querySelector('meta[name="viewport"]');
    if (!m) {
      m = doc.createElement('meta');
      m.name = 'viewport';
      (doc.head || doc.getElementsByTagName('head')[0] || doc.documentElement).appendChild(m);
    }
    m.content = 'width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes';
  }

  function injectCSS(doc, css) {
    var existing = doc.getElementById('efm-style');
    if (existing) existing.remove();
    var s = doc.createElement('style');
    s.id = 'efm-style';
    s.textContent = css;
    (doc.head || doc.getElementsByTagName('head')[0] || doc.documentElement).appendChild(s);
  }

  function forceHide(el) {
    if (!el) return;
    el.setAttribute('style', (el.getAttribute('style') || '') +
      ';display:none!important;visibility:hidden!important;height:0!important;overflow:hidden!important');
  }

  // A document is transformed at most once per URL. The marker is written
  // synchronously, so the copy of this script running inside the frame and the
  // copy running in the frameset parent can never transform the same page
  // twice (same origin, same JS thread).
  function claimDocument(doc, win) {
    if (!doc || !doc.documentElement) return false;
    var stamp = VERSION + '|' + (href(win) || 'x');
    if (doc.documentElement.getAttribute('data-efm') === stamp) return false;
    doc.documentElement.setAttribute('data-efm', stamp);
    return true;
  }

  function isClaimed(doc) {
    return !!(doc && doc.documentElement && doc.documentElement.hasAttribute('data-efm'));
  }

  // --- sessionStorage -------------------------------------------------------
  function store(win) { try { return win.sessionStorage; } catch (e) { return null; } }

  function setPending(win, id) {
    var s = store(win); if (!s) return;
    try { s.setItem(PENDING_KEY, JSON.stringify({ id: String(id), ts: Date.now() })); } catch (e) {}
  }

  function consumePending(win) {
    var s = store(win); if (!s) return null;
    try {
      var raw = s.getItem(PENDING_KEY);
      if (!raw) return null;
      s.removeItem(PENDING_KEY);
      var data = JSON.parse(raw);
      if (!data || !data.id) return null;
      if (Date.now() - data.ts > PENDING_TTL_MS) return null;
      return data.id;
    } catch (e) { return null; }
  }

  // Budget for the "welcome page -> invoice list" auto-redirect.
  //
  // This is the guard that stops the endless loading: efaktura.bg is slow, so a
  // redirect issued here is often still in flight when the next poll tick runs.
  // Without a budget the tick re-assigns location, which aborts the pending
  // navigation, and the frame never finishes loading.
  function takeRedirectBudget(win) {
    var s = store(win);
    var now = Date.now();
    var st = { n: 0, ts: 0 };
    if (s) {
      try {
        var raw = s.getItem(REDIR_KEY);
        if (raw) st = JSON.parse(raw) || st;
      } catch (e) {}
    }
    if (now - st.ts > REDIR_WINDOW_MS) st = { n: 0, ts: 0 };   // calm again, reset
    if (now - st.ts < REDIR_COOLDOWN_MS) return false;          // nav probably in flight
    if (st.n >= REDIR_MAX) return false;                        // give up, style what we have
    st.n += 1; st.ts = now;
    if (s) { try { s.setItem(REDIR_KEY, JSON.stringify(st)); } catch (e) {} }
    return true;
  }

  // ===========================================================================
  // Entry point
  // ===========================================================================
  if (document.querySelector('frameset')) { initFrameset(document); return; }
  if (isLoginDoc(document)) { initLogin(document); return; }
  initContent(document, window);
  return;

  // ===========================================================================
  // LOGIN
  // ===========================================================================
  function isLoginDoc(doc) {
    if (doc.querySelector('frameset')) return false;
    // Require a real password field: some in-app pages carry a stray #loginform
    // node, and treating those as the login screen blanks the whole page.
    if (!doc.querySelector('input[type="password"]')) return false;
    return !!doc.querySelector('fieldset.loginForm') || !!doc.getElementById('loginform');
  }

  function initLogin(doc) {
    if (!claimDocument(doc, window)) return;
    addViewport(doc);

    var box = doc.querySelector('fieldset.loginForm') || doc.getElementById('loginform');
    if (box && doc.body) {
      box.className = (box.className ? box.className + ' ' : '') + 'efm-login-box';
      // Mark the chain from the login box up to <body>, then hide only the page
      // furniture around it — never an ancestor of the form itself.
      var n = box;
      while (n && n !== doc.body) { n.setAttribute('data-efm-keep', '1'); n = n.parentElement; }
      Array.prototype.slice.call(doc.body.children).forEach(function(el) {
        if (!el.hasAttribute('data-efm-keep') && el.tagName !== 'SCRIPT') {
          el.style.cssText += ';display:none!important';
        }
      });
    }

    injectCSS(doc, [
      '*, *::before, *::after { box-sizing:border-box }',
      'body { margin:0!important; padding:0!important; background:linear-gradient(160deg,'+GREEN_BG+',#fff 40%,'+GREEN_LIGHT+')!important; min-height:100vh!important; overflow-x:hidden!important; font-family:'+FONT+'!important }',
      '[data-efm-keep] { display:block!important; position:static!important; width:auto!important; height:auto!important; border:none!important }',
      '.efm-login-box { display:block!important; position:relative!important; top:auto!important; left:auto!important; margin:80px auto 20px auto!important; width:88%!important; max-width:340px!important; padding:28px 24px!important; border:none!important; background:#fff!important; border-radius:16px!important; box-shadow:0 4px 24px rgba(0,0,0,0.10)!important }',
      '.efm-login-box legend { font-size:22px!important; font-weight:700!important; color:'+GREEN+'!important; font-family:'+FONT+'!important; padding:0 6px!important }',
      '.efm-login-box table { width:100%!important; border-spacing:0!important }',
      '.efm-login-box td { display:block!important; width:100%!important; padding:4px 0!important; font-size:14px!important; color:'+TEXT_SEC+'!important; font-family:'+FONT+'!important }',
      '.efm-login-box input[type="text"], .efm-login-box input[type="password"] { width:100%!important; padding:12px 14px!important; font-size:16px!important; border-radius:10px!important; border:1.5px solid '+BORDER+'!important; background:#fafafa!important; font-family:'+FONT+'!important; color:'+TEXT+'!important; outline:none!important; -webkit-appearance:none!important }',
      '.efm-login-box input:focus { border-color:'+GREEN+'!important; box-shadow:0 0 0 3px rgba(26,140,66,0.12)!important; background:#fff!important }',
      '.efm-login-box input[type="submit"], .efm-login-box button { width:100%!important; padding:14px!important; font-size:16px!important; font-weight:600!important; margin-top:14px!important; background:'+GREEN+'!important; color:#fff!important; border:none!important; border-radius:10px!important; font-family:'+FONT+'!important; -webkit-appearance:none!important }',
      '.efm-login-box a { display:inline-block!important; margin-top:14px!important; font-size:14px!important; color:'+GREEN+'!important; font-family:'+FONT+'!important; text-decoration:none!important }',
    ].join('\n'));
  }

  // ===========================================================================
  // FRAMESET
  //
  // The frameset document only collapses the chrome frames and keeps an eye on
  // the content frame. The content frame styles itself (this script is injected
  // there too); driving it from here is a fallback for when sub-frame injection
  // doesn't happen.
  // ===========================================================================
  function initFrameset(doc) {
    addViewport(doc);

    // Pick the frame before collapsing anything — afterwards the sizes lie.
    var cf = pickContentFrame(doc);
    if (!cf) return;   // unknown layout: leave the site completely alone

    var outerFS = doc.querySelector('frameset');
    var innerFS = doc.querySelector('frameset frameset');
    var saved = [];
    if (outerFS) { saved.push([outerFS, 'rows', outerFS.getAttribute('rows')]); outerFS.setAttribute('rows', '0,*'); }
    if (innerFS) { saved.push([innerFS, 'cols', innerFS.getAttribute('cols')]); innerFS.setAttribute('cols', '0,*'); }

    function restoreFrames() {
      saved.forEach(function(s) {
        if (s[2] === null || s[2] === undefined) s[0].removeAttribute(s[1]);
        else s[0].setAttribute(s[1], s[2]);
      });
      saved = [];
    }

    var everStyled = false;
    var lastUrl = '';

    function pump() {
      if (!cf.contentWindow) return;
      var cdoc;
      try { cdoc = cf.contentDocument || cf.contentWindow.document; } catch (e) { return; }
      if (!cdoc || !cdoc.body) return;
      if (!cdoc.body.innerHTML || cdoc.body.innerHTML.length < 40) return;   // still blank

      var url = href(cf.contentWindow);

      if (isClaimed(cdoc)) { lastUrl = url; everStyled = true; return; }
      if (url && url === lastUrl && !everStyled) { /* retry: page may have filled in */ }

      try {
        initContent(cdoc, cf.contentWindow);
        lastUrl = url;
        everStyled = true;
      } catch (e) { /* torn-down document */ }
    }

    cf.addEventListener('load', function() { lastUrl = ''; pump(); });
    try { pump(); } catch (e) {}

    // iOS Safari does not reliably fire `load` for frame navigations, so poll.
    // Unlike 3.7 this tick cannot re-trigger a redirect that is already in
    // flight (see takeRedirectBudget) nor re-transform a claimed document.
    setInterval(function() { try { pump(); } catch (e) {} }, POLL_MS);

    // If the mobile layout never took, put the frames back rather than leaving
    // the user staring at a blank, apparently-loading screen.
    setTimeout(function() { if (!everStyled) restoreFrames(); }, WATCHDOG_MS);
  }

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
    return best || frames[frames.length - 1];
  }

  // ===========================================================================
  // CONTENT DOCUMENT (invoice list, invoice detail, everything else)
  // ===========================================================================
  function initContent(doc, win) {
    if (!doc || !doc.body) return;
    if (!claimDocument(doc, win)) return;

    addViewport(doc);
    overrideOpen(win);

    if (pathOf(win).indexOf('/invoice/') === 0) {
      injectCSS(doc, getInvoiceDetailCSS());
      transformInvoiceDetail(doc);
      addNavButtons(doc, win, true);
      return;
    }

    injectCSS(doc, getContentCSS());
    hideAdBanner(doc);

    // Just accepted an invoice? Jump straight into it.
    var pendingId = consumePending(win);
    if (pendingId) { navigate(win, '/invoice/' + pendingId + '/'); return; }

    if (maybeRedirectToList(doc, win)) return;

    transformInvoiceList(doc, win);
    addNavButtons(doc, win, false);
  }

  function navigate(win, url) {
    // replace() keeps the back button useful and avoids piling up history
    // entries for pages the user never actually saw.
    try { win.location.replace(url); } catch (e) { try { win.location.href = url; } catch (e2) {} }
  }

  function overrideOpen(win) {
    try {
      win.open = function(url) {
        if (url && url.indexOf('/invoice/') !== -1) { win.location.href = url; return win; }
        return null;
      };
    } catch (e) {}
  }

  // The post-login welcome / "you have N new invoices" interstitials are not
  // useful on a phone, so skip straight to the list. Bounded by
  // takeRedirectBudget: if the site keeps bouncing us back, stop redirecting
  // and just style whatever page we are on.
  function maybeRedirectToList(doc, win) {
    if (searchOf(win).indexOf('page=invPrevRecipient') > -1) return false;
    if (pathOf(win).indexOf('/invoice/') === 0) return false;
    if (doc.querySelector('table.dgMain')) return false;   // already showing a data grid

    var t = text(doc.body);
    if (!t) return false;
    if (t.indexOf('Добре дошли') === -1 &&
        t.indexOf('нови фактури') === -1 &&
        t.indexOf('непрочетени') === -1) return false;

    if (!takeRedirectBudget(win)) return false;
    navigate(win, LIST_URL);
    return true;
  }

  // ===== HIDE ADS =====
  function hideAdBanner(doc) {
    ['a[href*="infopay"]', 'img[src*="infopay"]', 'img[src*="banner"]', 'img[src*="Banner"]'].forEach(function(sel) {
      doc.querySelectorAll(sel).forEach(function(el) {
        var c = el.closest('td') || el.closest('table') || el.parentElement;
        if (c) c.style.display = 'none';
      });
    });
    doc.querySelectorAll('td').forEach(function(td) {
      if (td.querySelector('a[href*="infopay"]') || td.querySelector('a[href*="borica"]')) td.style.display = 'none';
    });
  }

  // ===========================================================================
  // ACCEPT (acknowledge) a single new invoice
  //
  // The site tracks the selection through the checkboxes' own onclick handlers,
  // so dispatch real clicks instead of setting .checked, then press the page's
  // own #ACCEPT button.
  // ===========================================================================
  function acceptAndOpenInvoice(doc, win, row, displayNumber) {
    var checkbox = row.querySelector('input[type="checkbox"]');
    var acceptBtn = doc.getElementById('ACCEPT');

    if (!checkbox) { win.alert('Не може да се приеме автоматично: липсва поле за избор на фактурата.'); return; }
    if (!acceptBtn) { win.alert('Не може да се приеме автоматично: липсва бутон за приемане на фактурата.'); return; }

    var msg = 'Приеми фактура ' + (displayNumber || '') + '?\n\nСлед приемане фактурата ще се отвори автоматично.';
    if (!win.confirm(msg)) return;

    var form = checkbox.form || doc.querySelector('form');
    var scope = form || doc;

    // Uncheck every other invoice row so nothing else gets accepted. Only touch
    // checkboxes inside data rows — a "select all" box in the header would
    // toggle the whole grid.
    var others = scope.querySelectorAll('tr.dgItem input[type="checkbox"], tr.differ input[type="checkbox"]');
    for (var i = 0; i < others.length; i++) {
      var other = others[i];
      if (other === checkbox) continue;
      if (other.checked) { try { other.click(); } catch (e) { other.checked = false; } }
    }

    // Clean check -> uncheck -> check cycle so whichever event the site listens
    // to fires, with the box ending up checked.
    if (checkbox.checked) { try { checkbox.click(); } catch (e) {} }
    try { checkbox.click(); } catch (e) { checkbox.checked = true; }
    if (!checkbox.checked) checkbox.checked = true;

    // Remember the invoice so the page that loads after the submit can open it.
    // The desktop form sends the checkbox value as the invoice DB id; require
    // several digits to skip stub values like "1".
    var pendingId = checkbox.value && /^\d{4,}$/.test(checkbox.value) ? checkbox.value : '';
    if (pendingId) setPending(win, pendingId);

    try { acceptBtn.click(); }
    catch (e) { if (form) { try { form.submit(); } catch (ee) {} } }
  }

  // ===========================================================================
  // INVOICE LIST -> CARDS
  // ===========================================================================

  function findHeaderRow(table) {
    var byClass = table.querySelector('tr.dgHeader');
    if (byClass) return byClass;
    var trs = table.querySelectorAll('tr');
    for (var i = 0; i < trs.length; i++) {
      if (trs[i].querySelector('th')) return trs[i];
    }
    return null;
  }

  function mapColumns(table) {
    var cols = {};
    var matches = 0;
    var headRow = findHeaderRow(table);
    if (headRow) {
      var hcells = headRow.querySelectorAll('th, td');
      for (var i = 0; i < hcells.length; i++) {
        var h = text(hcells[i]).toLowerCase();
        if (!h) continue;
        if (cols.issuer === undefined && /издател|доставчик|подател/.test(h)) cols.issuer = i;
        else if (cols.recipient === undefined && /получател/.test(h)) cols.recipient = i;
        else if (cols.number === undefined && /(номер|№)/.test(h)) cols.number = i;
        else if (cols.due === undefined && /падеж|срок/.test(h)) cols.due = i;
        else if (cols.status === undefined && /статус|състояние/.test(h)) cols.status = i;
        else if (cols.amount === undefined && /сума|стойност/.test(h)) cols.amount = i;
        else if (cols.type === undefined && /тип|вид/.test(h)) cols.type = i;
        else if (cols.date === undefined && /изпращан|изпратен|получен/.test(h)) cols.date = i;
        else if (cols.docDate === undefined && /документ/.test(h)) cols.docDate = i;
        else continue;
        matches++;
      }
    }
    // A header we barely understood is worse than no header at all: a partial
    // mapping mixed with the defaults would scramble the cards.
    if (matches < 3) return DEFAULT_COLS;
    for (var k in DEFAULT_COLS) {
      if (DEFAULT_COLS.hasOwnProperty(k) && cols[k] === undefined) cols[k] = DEFAULT_COLS[k];
    }
    return cols;
  }

  function cellText(cells, idx) {
    return (idx !== undefined && cells[idx]) ? text(cells[idx]) : '';
  }

  function transformInvoiceList(doc, win) {
    if (doc.getElementById('efm-cards')) return;

    var outerTable = doc.querySelector('table.dgMain');
    if (!outerTable) return;
    var table = outerTable.querySelector('table.dg') || outerTable;

    hideListChrome(doc);

    var dataRows = table.querySelectorAll('tr.dgItem, tr.differ');
    if (dataRows.length === 0) return;

    var cols = mapColumns(table);
    var container = doc.createElement('div');
    container.id = 'efm-cards';
    var cardCount = 0;

    dataRows.forEach(function(row) {
      var c = row.querySelectorAll('td');
      if (c.length < 4) return;

      var status = cellText(c, cols.status);
      var issuer = cellText(c, cols.issuer);
      var number = cellText(c, cols.number);
      var amountText = cellText(c, cols.amount);
      var typeText = cellText(c, cols.type);
      var dueText = cellText(c, cols.due);
      var dateText = cellText(c, cols.date);

      // Nothing recognisable in this row: skip it rather than render an empty card.
      if (!issuer && !number && !amountText) return;

      var viewId = '', pdfId = '';
      row.querySelectorAll('a').forEach(function(a) {
        var h = a.getAttribute('href') || '';
        var m = h.match(/invoicePreview\('(\d+)'\)/);
        if (m) viewId = m[1];
        var m2 = h.match(/invoicePreviewPDF\('(\d+)'\)/);
        if (m2) pdfId = m2[1];
      });

      var hasCheckbox = !!row.querySelector('input[type="checkbox"]');
      var isNew = status.toLowerCase().indexOf('нова') > -1 ||
                  (!status && hasCheckbox && !viewId);

      var card = doc.createElement('div');
      card.className = 'efm-card' + (isNew ? ' efm-card-new' : '');

      var statusBadge = isNew ? '<div class="efm-card-status efm-new">Нова</div>' : '';

      var amountBlock = '';
      if (amountText) {
        amountBlock = '<div class="efm-card-amount">' + amountText +
                      ' <span class="efm-card-type">' + typeText + '</span></div>';
      } else if (typeText) {
        amountBlock = '<div class="efm-card-type efm-card-type-only">' + typeText + '</div>';
      }

      var detailsParts = [];
      if (number) detailsParts.push('<span class="efm-card-label">№:</span> ' + number);
      if (dueText) detailsParts.push('<span class="efm-card-label">Срок:</span> ' + dueText);

      // The site exposes no Преглед/PDF link until an invoice is accepted.
      var noticeBlock = (isNew && !viewId)
        ? '<div class="efm-card-notice">Фактурата изисква приемане преди преглед.</div>' : '';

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

      var actionsDiv = doc.createElement('div');
      actionsDiv.className = 'efm-card-actions';
      var hasAction = false;

      if (viewId) {
        var vl = doc.createElement('a');
        vl.href = '#';
        vl.className = 'efm-action-btn efm-action-view';
        vl.innerHTML = ICON_VIEW + '<span>Преглед</span>';
        vl.title = 'Преглед';
        (function(id) {
          vl.addEventListener('click', function(e) {
            e.preventDefault();
            win.location.href = '/invoice/' + id + '/';
          });
        })(viewId);
        actionsDiv.appendChild(vl);
        hasAction = true;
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
            try { win.invoicePreviewPDF(id); }
            catch (err) { win.location.href = '/invoice/' + id + '/?pdf=1'; }
          });
        })(pdfId);
        actionsDiv.appendChild(pl);
        hasAction = true;
      }

      if (isNew && !viewId && !pdfId && hasCheckbox && doc.getElementById('ACCEPT')) {
        var ack = doc.createElement('a');
        ack.href = '#';
        ack.className = 'efm-action-btn efm-action-accept';
        ack.innerHTML = ICON_ACCEPT + '<span>Приеми и отвори</span>';
        ack.title = 'Приеми и отвори';
        (function(rowRef, num) {
          ack.addEventListener('click', function(e) {
            e.preventDefault();
            acceptAndOpenInvoice(doc, win, rowRef, num);
          });
        })(row, number);
        actionsDiv.appendChild(ack);
        hasAction = true;
      }

      if (hasAction) card.appendChild(actionsDiv);
      container.appendChild(card);
      cardCount++;
    });

    // Never hide the working desktop grid unless we actually produced a
    // replacement for it.
    if (cardCount === 0) return;

    var pagingDiv = buildPaging(doc, outerTable);
    if (pagingDiv) {
      container.insertBefore(pagingDiv, container.firstChild);
      container.appendChild(clonePaging(pagingDiv));
    }

    var wrapperTable = outerTable.closest('table.dg') || outerTable;
    wrapperTable.style.display = 'none';
    if (wrapperTable !== outerTable) outerTable.style.display = 'none';

    var mainDiv = doc.getElementById('mainDiv');
    if (mainDiv) mainDiv.appendChild(container);
    else wrapperTable.parentNode.insertBefore(container, wrapperTable.nextSibling);
  }

  function hideListChrome(doc) {
    doc.querySelectorAll('p.FormDesc').forEach(function(p) {
      if (text(p).indexOf('За да преглеждате') > -1) p.style.display = 'none';
    });

    doc.querySelectorAll('fieldset').forEach(function(fs) {
      var leg = fs.querySelector('legend');
      if (leg && text(leg).indexOf('Филтър') > -1) fs.style.cssText += ';display:none!important';
    });

    var toggleFilter = doc.getElementById('toggle_filter');
    if (toggleFilter) {
      var filterTable = toggleFilter.closest('table');
      if (filterTable) filterTable.style.cssText += ';display:none!important';
    }

    ['flag_marker', 'flag_marker_wrapper', 'flag_add_container'].forEach(function(id) {
      var el = doc.getElementById(id);
      if (el) el.style.cssText += ';display:none!important';
    });
    doc.querySelectorAll('div.hr').forEach(function(hr) { hr.style.cssText += ';display:none!important'; });
    doc.querySelectorAll('img[src*="button-add"]').forEach(function(img) {
      img.style.cssText += ';display:none!important';
      if (img.parentElement) img.parentElement.style.cssText += ';display:none!important';
    });
  }

  function buildPaging(doc, outerTable) {
    var pagingTd = outerTable.querySelector('tr:first-child > td.dgMain');
    if (!pagingTd) return null;

    var pagingDiv = doc.createElement('div');
    pagingDiv.className = 'efm-paging';
    var glyphs = { '|<': ICON_FIRST, '<<': ICON_PREV, '>>': ICON_NEXT, '>|': ICON_LAST };
    var made = 0;

    var nodes = pagingTd.childNodes;
    for (var pi = 0; pi < nodes.length; pi++) {
      var el = nodes[pi];
      if (el.nodeType !== 1) continue;
      var txt = (el.textContent || '').trim();
      if (!txt) continue;
      var isLink = el.tagName === 'A' && el.href;
      var newEl;

      if (glyphs[txt]) {
        newEl = doc.createElement(isLink ? 'a' : 'span');
        if (isLink) newEl.href = el.href;
        newEl.className = 'efm-page-btn' + (isLink ? '' : ' efm-page-disabled');
        newEl.innerHTML = glyphs[txt];
        pagingDiv.appendChild(newEl);
        made++;
      } else if (/^\d+$/.test(txt)) {
        var isCurrent = el.tagName === 'B' || el.tagName === 'STRONG' || !isLink;
        newEl = doc.createElement(isLink ? 'a' : 'span');
        if (isLink) newEl.href = el.href;
        newEl.className = 'efm-page-num' + (isCurrent ? ' efm-page-current' : '');
        newEl.textContent = txt;
        pagingDiv.appendChild(newEl);
        made++;
      }
    }
    return made ? pagingDiv : null;
  }

  function clonePaging(pagingDiv) {
    var clone = pagingDiv.cloneNode(true);
    var orig = pagingDiv.querySelectorAll('a');
    var copies = clone.querySelectorAll('a');
    for (var i = 0; i < orig.length; i++) {
      if (orig[i].href) copies[i].href = orig[i].href;
    }
    return clone;
  }

  // ===========================================================================
  // INVOICE DETAIL
  // ===========================================================================
  function transformInvoiceDetail(doc) {
    if (!doc.body) return;
    if (doc.getElementById('efm-detail-styled')) return;
    var marker = doc.createElement('div');
    marker.id = 'efm-detail-styled';
    marker.style.display = 'none';
    doc.body.appendChild(marker);

    // Toolbar ULs (PDF, Оригинал, ...) — replaced by our own buttons.
    doc.querySelectorAll('ul').forEach(forceHide);

    doc.querySelectorAll('table').forEach(function(tbl) {
      if ((tbl.innerText || '').indexOf('Този документ е подписан') > -1) forceHide(tbl);
    });

    // Totals table: drop the лв columns, enlarge, emphasise the payable row.
    doc.querySelectorAll('table').forEach(function(tbl) {
      if ((tbl.innerText || '').indexOf('Обща облагаема') === -1) return;
      tbl.style.cssText += ';font-size:14px!important';
      tbl.querySelectorAll('tr').forEach(function(row) {
        var cells = row.querySelectorAll('td');
        if (cells.length >= 5) { forceHide(cells[3]); forceHide(cells[4]); }
        cells.forEach(function(td) {
          td.style.cssText += ';font-size:14px!important;padding:6px 4px!important';
        });
        if ((row.innerText || '').indexOf('Стойност за плащане') > -1) {
          cells.forEach(function(td) {
            td.style.cssText += ';font-size:16px!important;font-weight:700!important;color:'+TEXT+'!important;padding-top:8px!important;border-top:2px solid '+GREEN+'!important';
          });
        }
      });
    });

    // Keep only the EUR "Словом" line when both currencies are present.
    doc.querySelectorAll('table').forEach(function(tbl) {
      if ((tbl.innerText || '').indexOf('Словом EUR') === -1) return;
      tbl.querySelectorAll('tr').forEach(function(row) {
        var t = row.innerText || '';
        if (t.indexOf('Словом BGN') > -1 || t.indexOf('Словом лв') > -1) forceHide(row);
      });
    });

    transformLineItems(doc);
  }

  function transformLineItems(doc) {
    var lineTable = null;
    doc.querySelectorAll('table').forEach(function(tbl) {
      tbl.querySelectorAll('th').forEach(function(th) {
        if (text(th).indexOf('Наименование') > -1) lineTable = tbl;
      });
    });
    if (!lineTable) return;

    var headerTHs = lineTable.querySelectorAll('tr:first-child th');
    var amtLabels = [];
    for (var hi = 2; hi < headerTHs.length; hi++) {
      amtLabels.push(text(headerTHs[hi]).replace(/\n/g, ' '));
    }

    var cardContainer = doc.createElement('div');
    cardContainer.className = 'efm-line-items';
    var currentItem = null;

    lineTable.querySelectorAll('tr.drow').forEach(function(row) {
      var cells = row.querySelectorAll('td');
      if (cells.length === 2 && /^\d+$/.test(text(cells[0]))) {
        currentItem = doc.createElement('div');
        currentItem.className = 'efm-line-item';
        currentItem.innerHTML =
          '<div class="efm-li-num">' + text(cells[0]) + '</div>' +
          '<div class="efm-li-desc">' + text(cells[1]) + '</div>';
        cardContainer.appendChild(currentItem);
      } else if (currentItem && cells.length >= 3) {
        var html = '<div class="efm-li-amounts">';
        for (var ai = 1; ai < cells.length; ai++) {
          var val = text(cells[ai]);
          if (!val) continue;
          html += '<div class="efm-li-amt"><span class="efm-li-amt-label">' + (amtLabels[ai - 1] || '') +
                  '</span><span class="efm-li-amt-val">' + val + '</span></div>';
        }
        html += '</div>';
        currentItem.innerHTML += html;
      }
    });

    if (cardContainer.children.length > 0) {
      forceHide(lineTable);
      lineTable.parentNode.insertBefore(cardContainer, lineTable.nextSibling);
    }
  }

  // ===========================================================================
  // FLOATING NAV (back / logout)
  // ===========================================================================
  function addNavButtons(doc, win, isDetail) {
    if (!doc.body || doc.getElementById('efm-nav')) return;

    var bar = doc.createElement('div');
    bar.id = 'efm-nav';
    bar.style.cssText = 'position:fixed;top:10px;right:10px;z-index:99999;display:flex;gap:8px';

    if (isDetail) {
      var back = doc.createElement('div');
      back.id = 'efm-back-btn';
      back.innerHTML = ICON_BACK;
      back.title = 'Назад';
      back.style.cssText = fabCSS(GREEN);
      back.addEventListener('click', function() {
        if (win.history.length > 1) win.history.back();
        else win.location.href = LIST_URL;
      });
      bar.appendChild(back);
    }

    var exit = doc.createElement('div');
    exit.id = 'efm-exit-btn';
    exit.innerHTML = ICON_EXIT;
    exit.title = 'Изход';
    exit.style.cssText = fabCSS('#d32f2f');
    exit.addEventListener('click', function() {
      if (win.confirm('Изход?')) {
        try { win.top.location.href = '/index.php?logout=true'; }
        catch (e) { win.location.href = '/index.php?logout=true'; }
      }
    });
    bar.appendChild(exit);

    doc.body.appendChild(bar);
  }

  function fabCSS(bg) {
    return 'width:44px;height:44px;background:' + bg + ';color:#fff;display:flex;align-items:center;' +
           'justify-content:center;border-radius:12px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,0.15);' +
           '-webkit-tap-highlight-color:transparent';
  }

  // ===========================================================================
  // CSS
  // ===========================================================================
  function getContentCSS() {
    return [
      '*, *::before, *::after { box-sizing:border-box }',
      'body { margin:0!important; padding:12px!important; overflow-x:hidden!important; font-family:'+FONT+'!important; font-size:14px!important; color:'+TEXT+'!important; background:'+GREEN_BG+'!important; -webkit-text-size-adjust:100%!important; line-height:1.5!important }',
      'table, tr, td, th, p, span, a, div, input, select, button, textarea, font, b, i, strong, em { font-family:'+FONT+'!important }',

      '.FormName { font-size:20px!important; font-weight:700!important; padding:8px 0!important; padding-right:110px!important; color:'+GREEN+'!important }',
      '.FormDesc { font-size:13px!important; line-height:1.55!important; color:'+TEXT_SEC+'!important; word-wrap:break-word!important; overflow-wrap:break-word!important }',

      'fieldset { margin:10px 0!important; padding:14px!important; border:1px solid '+BORDER+'!important; border-radius:'+RADIUS+'!important; background:#fff!important; box-shadow:'+SHADOW+'!important }',
      'legend { font-size:13px!important; font-weight:600!important; color:'+GREEN+'!important; padding:0 8px!important }',

      // Cards
      '#efm-cards { margin-top:8px }',
      '.efm-card { background:#fff; border:1px solid '+BORDER+'; border-radius:'+RADIUS+'; padding:14px; margin-bottom:10px; box-shadow:'+SHADOW+'; position:relative }',
      '.efm-card-new { border-left:4px solid '+ORANGE+'; background:#fffaf5 }',
      '.efm-card-top { display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; gap:8px }',
      '.efm-card-date { font-size:13px; color:'+TEXT_SEC+'; font-weight:500 }',
      '.efm-card-status { font-size:11px; padding:3px 10px; border-radius:20px; font-weight:700; white-space:nowrap }',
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
      '.efm-action-btn { display:inline-flex!important; align-items:center; gap:6px; padding:8px 14px!important; border-radius:8px; text-decoration:none!important; font-size:13px!important; font-weight:600!important; min-height:40px; -webkit-tap-highlight-color:rgba(0,0,0,0.05) }',
      '.efm-action-view { background:'+GREEN_LIGHT+'; color:'+GREEN+'!important; flex:1; justify-content:center }',
      '.efm-action-view:active { background:#c8e6c9 }',
      '.efm-action-pdf { background:#ffebee; color:#d32f2f!important }',
      '.efm-action-pdf:active { background:#ffcdd2 }',
      '.efm-action-accept { background:'+ORANGE+'!important; color:#fff!important; flex:1; justify-content:center }',
      '.efm-action-accept:active { background:#bf360c!important }',
      '.efm-action-accept svg { stroke:#fff }',
      '.efm-action-btn svg { flex-shrink:0 }',

      // Pagination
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

      // Ads / desktop chrome
      'a[href*="infopay"], img[src*="infopay"] { display:none!important }',
      'td:has(a[href*="infopay"]) { display:none!important }',
      'td:has(img[src*="infopay"]) { display:none!important }',
      'div.hr { display:none!important }',
      '#flag_marker, #flag_marker_wrapper, #flag_add_container, #container_controlls { display:none!important }',
      'img[src*="button-add"] { display:none!important }',
      '#toggle_filter { display:none!important }',
      '#toggle_filter + td, img#toggle_filter { display:none!important }',
      // Hidden, not removed: #ACCEPT is still clicked programmatically.
      '#ACCEPT, #DOWNLOAD, #EXPORT_TO_XLS { display:none!important }',
    ].join('\n');
  }

  function getInvoiceDetailCSS() {
    return [
      '*, *::before, *::after { box-sizing:border-box }',
      'body { margin:0!important; padding:10px!important; padding-top:62px!important; font-family:'+FONT+'!important; font-size:13px!important; color:'+TEXT+'!important; background:'+GREEN_BG+'!important; -webkit-text-size-adjust:100%!important; line-height:1.5!important }',
      'table, tr, td, th, p, span, a, div, b, i, strong, em, font { font-family:'+FONT+'!important }',
      'table { max-width:100%!important; word-wrap:break-word!important; overflow-wrap:break-word!important }',
      'td, th { font-size:12px!important; padding:4px 3px!important }',

      'ul { display:none!important }',

      'body > table { background:#fff!important; border-radius:'+RADIUS+'!important; box-shadow:'+SHADOW+'!important; border:1px solid '+BORDER+'!important; padding:6px!important; margin-bottom:8px!important; width:100%!important }',

      '.fs10b { font-weight:600!important }',
      '.b, b { font-weight:700!important }',
      '.section { padding:4px!important }',
      '.nw, .alnr, .alr { white-space:nowrap!important }',
      'a { color:'+GREEN+'!important }',
      'i { color:'+GREEN+'!important; font-style:italic!important }',

      '.efm-line-items { margin:8px 0 }',
      '.efm-line-item { background:#fff; border:1px solid '+BORDER+'; border-radius:'+RADIUS+'; padding:12px; margin-bottom:8px; box-shadow:'+SHADOW+' }',
      '.efm-li-num { display:inline-block; width:24px; height:24px; background:'+GREEN+'; color:#fff; border-radius:50%; text-align:center; line-height:24px; font-size:12px; font-weight:700; margin-bottom:6px }',
      '.efm-li-desc { font-size:13px; color:'+TEXT+'; line-height:1.4; margin-bottom:8px; word-wrap:break-word }',
      '.efm-li-amounts { display:flex; flex-wrap:wrap; gap:8px }',
      '.efm-li-amt { flex:1 1 45%; min-width:0 }',
      '.efm-li-amt-label { display:block; font-size:10px; color:#888; text-transform:uppercase; letter-spacing:0.3px; font-weight:600 }',
      '.efm-li-amt-val { display:block; font-size:15px; font-weight:700; color:'+TEXT+' }',

      '.total td, .bt td { border-top:2px solid '+GREEN+'!important; font-weight:700!important }',

      '@media (max-width:600px) {',
      '  td[width="50%"] { display:block!important; width:100%!important }',
      '  td { padding:3px 2px!important }',
      '  .separator { height:4px!important }',
      '}',
    ].join('\n');
  }

})();
