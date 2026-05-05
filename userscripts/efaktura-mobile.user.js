// ==UserScript==
// @name         eFaktura.bg Mobile
// @description  Makes efaktura.bg usable on mobile devices
// @version      3.7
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

  var PENDING_KEY = 'efm-pending-open';
  var PENDING_TTL_MS = 60 * 1000; // sessionStorage entry valid for 60s after acceptance click

  // SVG icons
  var ICON_VIEW = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="'+GREEN+'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><circle cx="12" cy="15" r="2"/><path d="M10 15c0-1.1.9-2 2-2s2 .9 2 2"/></svg>';
  var ICON_PDF = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#d32f2f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><text x="7" y="18" font-size="7" fill="#d32f2f" stroke="none" font-weight="700" font-family="sans-serif">PDF</text></svg>';
  // Inbox/receive icon for "Accept and open"
  var ICON_ACCEPT = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>';
  var ICON_FIRST = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="11 17 6 12 11 7"/><polyline points="18 17 13 12 18 7"/><line x1="4" y1="6" x2="4" y2="18"/></svg>';
  var ICON_PREV = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="11 17 6 12 11 7"/><polyline points="18 17 13 12 18 7"/></svg>';
  var ICON_NEXT = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="13 7 18 12 13 17"/><polyline points="6 7 11 12 6 17"/></svg>';
  var ICON_LAST = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="13 7 18 12 13 17"/><polyline points="6 7 11 12 6 17"/><line x1="20" y1="6" x2="20" y2="18"/></svg>';

  function addViewport(doc) {
    if (!doc.querySelector('meta[name="viewport"]')) {
      var m = doc.createElement('meta');
      m.name = 'viewport';
      m.content = 'width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes';
      (doc.head || doc.getElementsByTagName('head')[0] || doc.documentElement).appendChild(m);
    }
  }

  function injectCSS(doc, css) {
    var existing = doc.getElementById('efm-style');
    if (existing) existing.remove();
    var s = doc.createElement('style');
    s.id = 'efm-style';
    s.textContent = css;
    (doc.head || doc.getElementsByTagName('head')[0] || doc.documentElement).appendChild(s);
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

  var isFrameset = !!document.querySelector('frameset');
  var isLogin = !!document.querySelector('fieldset.loginForm') || !!document.getElementById('loginform');

  // ===== LOGIN =====
  if (isLogin && !isFrameset) {
    addViewport(document);
    injectCSS(document, [
      '*, *::before, *::after { box-sizing:border-box }',
      'body { margin:0!important; padding:0!important; background:linear-gradient(160deg,'+GREEN_BG+',#fff 40%,'+GREEN_LIGHT+')!important; min-height:100vh!important; overflow-x:hidden!important; font-family:'+FONT+'!important }',
      'body > table, body > div, body > center, body > noscript { display:none!important }',
      'fieldset.loginForm { display:block!important; position:relative!important; top:auto!important; left:auto!important; margin:80px auto 20px auto!important; width:88%!important; max-width:340px!important; padding:28px 24px!important; border:none!important; background:#fff!important; border-radius:16px!important; box-shadow:0 4px 24px rgba(0,0,0,0.10)!important }',
      'fieldset.loginForm legend { font-size:22px!important; font-weight:700!important; color:'+GREEN+'!important; font-family:'+FONT+'!important; padding:0 6px!important }',
      'fieldset.loginForm table { width:100%!important; border-spacing:0!important }',
      'fieldset.loginForm td { display:block!important; width:100%!important; padding:4px 0!important; font-size:14px!important; color:'+TEXT_SEC+'!important; font-family:'+FONT+'!important }',
      'fieldset.loginForm input[type="text"], fieldset.loginForm input[type="password"] { width:100%!important; padding:12px 14px!important; font-size:16px!important; border-radius:10px!important; border:1.5px solid '+BORDER+'!important; background:#fafafa!important; font-family:'+FONT+'!important; color:'+TEXT+'!important; outline:none!important; -webkit-appearance:none!important }',
      'fieldset.loginForm input:focus { border-color:'+GREEN+'!important; box-shadow:0 0 0 3px rgba(26,140,66,0.12)!important; background:#fff!important }',
      'fieldset.loginForm input[type="submit"], fieldset.loginForm button { width:100%!important; padding:14px!important; font-size:16px!important; font-weight:600!important; margin-top:14px!important; background:'+GREEN+'!important; color:#fff!important; border:none!important; border-radius:10px!important; font-family:'+FONT+'!important; -webkit-appearance:none!important }',
      'fieldset.loginForm a { display:inline-block!important; margin-top:14px!important; font-size:14px!important; color:'+GREEN+'!important; font-family:'+FONT+'!important; text-decoration:none!important }',
    ].join('\n'));
    return;
  }

  // ===== FRAMESET =====
  if (isFrameset) {
    addViewport(document);
    var outerFS = document.querySelector('frameset');
    var innerFS = document.querySelector('frameset frameset');
    if (outerFS) outerFS.setAttribute('rows', '0,*');
    if (innerFS) innerFS.setAttribute('cols', '0,*');

    var cf = document.querySelector('frame[name="frRight"]');
    if (cf) {
      function onFrameLoad() {
        try {
          var doc = cf.contentDocument || cf.contentWindow.document;
          if (!doc || !doc.body) return;
          if (!doc.body.innerHTML || doc.body.innerHTML.length < 10) return;

          // Auto-redirect only if NOT already on the invoice list
          var frameSearch = '';
          try { frameSearch = cf.contentWindow.location.search || ''; } catch(e3) {}
          var isAlreadyOnList = frameSearch.indexOf('page=invPrevRecipient') > -1;
          var isOnInvoice = false;
          try { isOnInvoice = cf.contentWindow.location.pathname.indexOf('/invoice/') === 0; } catch(e4) {}

          if (!isAlreadyOnList && !isOnInvoice) {
            var bodyText = doc.body.innerText || '';
            // Welcome screen: "Добре дошли"
            if (bodyText.indexOf('Добре дошли') > -1) {
              cf.contentWindow.location.href = '/main.php?page=invPrevRecipient';
              return;
            }
            // Notification screen: "нови фактури" or "непрочетени"
            if (bodyText.indexOf('нови фактури') > -1 ||
                bodyText.indexOf('непрочетени') > -1) {
              cf.contentWindow.location.href = '/main.php?page=invPrevRecipient';
              return;
            }
          }

          addViewport(doc);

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

          if (isDetail) {
            injectCSS(doc, getInvoiceDetailCSS());
            transformInvoiceDetail(doc);
          } else {
            injectCSS(doc, getContentCSS());
            hideAdBanner(doc);
            // If we just accepted an invoice, jump straight to it now that
            // the list reloaded post-submit.
            var pendingId = consumePending(cf.contentWindow);
            if (pendingId) {
              cf.contentWindow.location.href = '/invoice/' + pendingId + '/';
              return;
            }
            transformInvoiceList(doc);
          }
          addExitButton(doc);

          // Override window.open so invoice preview stays in-frame
          cf.contentWindow.open = function(url, n, f) {
            if (url && url.indexOf('/invoice/') !== -1) { cf.contentWindow.location.href = url; return cf.contentWindow; }
            return null;
          };
        } catch(e) {}
      }
      cf.addEventListener('load', onFrameLoad);
      try { onFrameLoad(); } catch(e) {}

      // Fallback: poll for frame navigations that might not trigger load event (iOS Safari)
      setInterval(function() {
        try {
          var doc = cf.contentDocument || cf.contentWindow.document;
          if (!doc || !doc.body) return;
          if (doc.getElementById('efm-style') || doc.getElementById('efm-cards') || doc.getElementById('efm-detail-styled')) return;
          if (doc.body.innerHTML && doc.body.innerHTML.length > 50) onFrameLoad();
        } catch(e) {}
      }, 500);
    }
    return;
  }

  // ===== STANDALONE PAGES =====
  var path = location.pathname;
  if (path.indexOf('/invoice/') === 0) {
    addViewport(document);
    injectCSS(document, getInvoiceDetailCSS());
    transformInvoiceDetail(document);
    addExitButton(document);
    return;
  }
  addViewport(document);
  injectCSS(document, getContentCSS());
  hideAdBanner(document);
  var pendingIdStandalone = consumePending(window);
  if (pendingIdStandalone) {
    location.href = '/invoice/' + pendingIdStandalone + '/';
    return;
  }
  transformInvoiceList(document);
  addExitButton(document);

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
  // Approach: uncheck every other invoice checkbox in the form (so only this
  // row is acknowledged), check this row's checkbox, then click the global
  // #ACCEPT button. The site's own form handler does the rest. We stash the
  // invoice id in sessionStorage so the page that loads after the submit
  // can auto-redirect into the now-acknowledged invoice.
  function acceptAndOpenInvoice(doc, win, row, c, displayNumber) {
    var checkbox = c[0].querySelector('input[type="checkbox"]');
    var acceptBtn = doc.getElementById('ACCEPT');

    if (!checkbox) {
      win.alert('Не може да се приеме автоматично: липсва поле за избор на фактурата.');
      return;
    }
    if (!acceptBtn) {
      win.alert('Не може да се приеме автоматично: липсва бутон за приемане на фактурата.');
      return;
    }

    var prompt = 'Приеми фактура ' + (displayNumber || '') + '?\n\n' +
                 'След приемане фактурата ще се отвори автоматично.';
    if (!win.confirm(prompt)) return;

    // The site tracks selection via the checkboxes' own onclick handlers
    // (not via .checked alone), so we must dispatch real native clicks
    // instead of just setting .checked. Otherwise the ACCEPT handler reports
    // "Моля, маркирайте фактури".
    var form = checkbox.form || doc.querySelector('form');
    var scope = form ? form : doc;

    // Safety: uncheck every other invoice checkbox in the same form so we
    // don't accidentally accept anything else. Click them to fire their
    // onclick handlers and keep the site's selection state in sync.
    var cbs = scope.querySelectorAll('input[type="checkbox"]');
    for (var i = 0; i < cbs.length; i++) {
      var other = cbs[i];
      if (other === checkbox) continue;
      if (other.checked) {
        try { other.click(); } catch(e) { other.checked = false; }
      }
    }

    // Force a clean check->uncheck->check cycle so that whichever event the
    // site listens to (click / change / both) fires with the box ending up
    // checked.
    if (checkbox.checked) {
      try { checkbox.click(); } catch(e) {}
    }
    try { checkbox.click(); } catch(e) { checkbox.checked = true; }

    // Stash id so we can auto-open after the post-submit reload. Prefer the
    // checkbox value (the desktop form sends this as the invoice DB id).
    // Require a multi-digit numeric value to skip stub values like "1".
    var pendingId = checkbox.value && /^\d{4,}$/.test(checkbox.value) ? checkbox.value : '';
    if (pendingId) setPending(win, pendingId);

    // Trigger the site's own ACCEPT handler.
    try { acceptBtn.click(); }
    catch(e) {
      // Fallback: submit the surrounding form directly.
      if (form) try { form.submit(); } catch(ee) {}
    }
  }

  // ===== TRANSFORM INVOICE LIST INTO CARDS =====
  function transformInvoiceList(doc) {
    if (doc.getElementById('efm-cards')) return;

    var outerTable = doc.querySelector('table.dgMain');
    if (!outerTable) return;
    var table = outerTable.querySelector('table.dg') || outerTable;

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
    var hideEls = ['flag_marker', 'flag_marker_wrapper', 'flag_add_container'];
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

    // Fixed column indices (verified):
    // 0=checkbox, 1=icons, 2=empty, 3=sendDate, 4=issuer, 5=recipient,
    // 6=number, 7=docDate, 8=dueDate, 9=type, 10=amount, 11=status
    var container = doc.createElement('div');
    container.id = 'efm-cards';

    var win = doc.defaultView || window;

    dataRows.forEach(function(row) {
      var c = row.querySelectorAll('td');
      if (c.length < 12) return;

      var status = (c[11].innerText || '').trim();
      var isNew = status.toLowerCase().indexOf('нова') > -1;

      // Extract invoice IDs from the original links' javascript: hrefs
      var viewId = '', pdfId = '';
      c[1].querySelectorAll('a').forEach(function(a) {
        var href = a.getAttribute('href') || '';
        if (a.title === 'Преглед') {
          var m = href.match(/invoicePreview\('(\d+)'\)/);
          if (m) viewId = m[1];
        }
        if (a.title === 'PDF') {
          var m2 = href.match(/invoicePreviewPDF\('(\d+)'\)/);
          if (m2) pdfId = m2[1];
        }
      });

      var card = doc.createElement('div');
      card.className = 'efm-card' + (isNew ? ' efm-card-new' : '');

      var statusBadge = '';
      if (isNew) {
        statusBadge = '<div class="efm-card-status efm-new">Нова</div>';
      }

      var amountText = (c[10].innerText || '').trim();
      var typeText = (c[9].innerText || '').trim();
      var amountBlock = '';
      if (amountText) {
        amountBlock = '<div class="efm-card-amount">' + amountText +
                      ' <span class="efm-card-type">' + typeText + '</span></div>';
      } else if (typeText) {
        amountBlock = '<div class="efm-card-type efm-card-type-only">' + typeText + '</div>';
      }

      var dueText = (c[8].innerText || '').trim();
      var detailsParts = ['<span class="efm-card-label">№:</span> ' + (c[6].innerText || '').trim()];
      if (dueText) detailsParts.push('<span class="efm-card-label">Срок:</span> ' + dueText);

      var noticeBlock = '';
      if (isNew && !viewId) {
        // The site doesn't expose Преглед/PDF for unaccepted invoices,
        // so show a short explainer above the action button.
        noticeBlock = '<div class="efm-card-notice">' +
          'Фактурата изисква приемане преди преглед.' +
          '</div>';
      }

      card.innerHTML =
        '<div class="efm-card-top">' +
          '<div class="efm-card-date">' + (c[3].innerText || '').trim() + '</div>' +
          statusBadge +
        '</div>' +
        '<div class="efm-card-main">' +
          amountBlock +
          '<div class="efm-card-issuer">' + (c[4].innerText || '').trim() + '</div>' +
        '</div>' +
        '<div class="efm-card-details">' + detailsParts.join(' &nbsp; ') + '</div>' +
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
            // Navigate directly to invoice URL (the window.open override will catch invoicePreview)
            doc.defaultView.location.href = '/invoice/' + id + '/';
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
            try { doc.defaultView.invoicePreviewPDF(id); } catch(err) { doc.defaultView.location.href = '/invoice/' + id + '/?pdf=1'; }
          });
        })(pdfId);
        actionsDiv.appendChild(pl);
      }

      // For unaccepted invoices the desktop UI doesn't render Преглед/PDF
      // links — instead the user is expected to tick the row and click the
      // global ACCEPT button. Surface that as an in-card action.
      if (isNew && !viewId && !pdfId) {
        var rowCheckbox = c[0].querySelector('input[type="checkbox"]');
        var globalAccept = doc.getElementById('ACCEPT');
        if (rowCheckbox && globalAccept) {
          var ack = doc.createElement('a');
          ack.href = '#';
          ack.className = 'efm-action-btn efm-action-accept';
          ack.innerHTML = ICON_ACCEPT + '<span>Приеми и отвори</span>';
          ack.title = 'Приеми и отвори';
          (function(rowRef, cRef, num) {
            ack.addEventListener('click', function(e) {
              e.preventDefault();
              acceptAndOpenInvoice(doc, win, rowRef, cRef, num);
            });
          })(row, c, (c[6].innerText || '').trim());
          actionsDiv.appendChild(ack);
        }
      }

      card.appendChild(actionsDiv);
      container.appendChild(card);
    });

    // Transform pagination
    var pagingTd = outerTable.querySelector('tr:first-child > td.dgMain');
    if (pagingTd) {
      var pagingDiv = doc.createElement('div');
      pagingDiv.className = 'efm-paging';

      // Replace text-based paging with icon buttons
      var links = pagingTd.querySelectorAll('a');
      var spans = pagingTd.querySelectorAll('span.page_no');

      // Parse paging elements: CODE=disabled nav, A=clickable, B=current page
      var pagingNodes = pagingTd.childNodes;
      for (var pi = 0; pi < pagingNodes.length; pi++) {
        var node = pagingNodes[pi];
        if (node.nodeType !== 1) continue;
        var el = node;
        var txt = el.textContent.trim();
        if (!txt) continue;
        var isLink = el.tagName === 'A' && el.href;
        var newEl;

        if (txt === '|<') {
          newEl = doc.createElement(isLink ? 'a' : 'span');
          if (isLink) newEl.href = el.href;
          newEl.className = 'efm-page-btn' + (isLink ? '' : ' efm-page-disabled');
          newEl.innerHTML = ICON_FIRST;
          pagingDiv.appendChild(newEl);
        } else if (txt === '<<') {
          newEl = doc.createElement(isLink ? 'a' : 'span');
          if (isLink) newEl.href = el.href;
          newEl.className = 'efm-page-btn' + (isLink ? '' : ' efm-page-disabled');
          newEl.innerHTML = ICON_PREV;
          pagingDiv.appendChild(newEl);
        } else if (txt === '>>') {
          newEl = doc.createElement(isLink ? 'a' : 'span');
          if (isLink) newEl.href = el.href;
          newEl.className = 'efm-page-btn' + (isLink ? '' : ' efm-page-disabled');
          newEl.innerHTML = ICON_NEXT;
          pagingDiv.appendChild(newEl);
        } else if (txt === '>|') {
          newEl = doc.createElement(isLink ? 'a' : 'span');
          if (isLink) newEl.href = el.href;
          newEl.className = 'efm-page-btn' + (isLink ? '' : ' efm-page-disabled');
          newEl.innerHTML = ICON_LAST;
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

    // Hide the entire wrapper table.dg that contains dgMain, and insert cards
    // directly into mainDiv or body so they get full width
    var wrapperTable = outerTable.closest('table.dg') || outerTable;
    wrapperTable.style.display = 'none';
    // Also hide outerTable itself if it's separate
    if (wrapperTable !== outerTable) outerTable.style.display = 'none';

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

    // Helper: forcefully hide an element (beats any CSS specificity)
    function forceHide(el) {
      el.setAttribute('style', (el.getAttribute('style') || '') + ';display:none!important;visibility:hidden!important;height:0!important;overflow:hidden!important');
    }

    // Remove ALL toolbar ULs (top and bottom button bars: PDF, Оригинал, etc.)
    doc.querySelectorAll('ul').forEach(function(ul) { forceHide(ul); });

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
        amtLabels.push(headerTHs[hi].innerText.trim().replace(/\n/g, ' '));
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
            '<div class="efm-li-desc">' + cells[1].innerText.trim() + '</div>';
          cardContainer.appendChild(currentItem);
        } else if (currentItem && cells.length >= 3) {
          var amountsHtml = '<div class="efm-li-amounts">';
          for (var ai = 1; ai < cells.length; ai++) {
            var val = cells[ai].innerText.trim();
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
  }

  // ===== EXIT BUTTON (replaces hamburger menu) =====
  function addExitButton(doc) {
    if (doc.getElementById('efm-exit-btn')) return;
    var btn = doc.createElement('div');
    btn.id = 'efm-exit-btn';
    btn.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';
    btn.title = 'Logout';
    btn.style.cssText = 'position:fixed;top:10px;right:10px;z-index:99999;width:44px;height:44px;background:#d32f2f;color:#fff;display:flex;align-items:center;justify-content:center;border-radius:12px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,0.15);-webkit-tap-highlight-color:transparent';
    btn.addEventListener('click', function() {
      if (confirm('Изход?')) {
        try { window.top.location.href = '/index.php?logout=true'; } catch(e) { location.href = '/index.php?logout=true'; }
      }
    });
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
      'img[src*="button-add"] { display:none!important }',
      '#toggle_filter { display:none!important }',
      '#toggle_filter + td, img#toggle_filter { display:none!important }',
      '#ACCEPT, #DOWNLOAD, #EXPORT_TO_XLS { display:none!important }',
    ].join('\n');
  }

  // ===== INVOICE DETAIL CSS =====
  function getInvoiceDetailCSS() {
    return [
      '*, *::before, *::after { box-sizing:border-box }',
      'body { margin:0!important; padding:10px!important; font-family:'+FONT+'!important; font-size:13px!important; color:'+TEXT+'!important; background:'+GREEN_BG+'!important; -webkit-text-size-adjust:100%!important; line-height:1.5!important }',
      'table, tr, td, th, p, span, a, div, b, i, strong, em, font { font-family:'+FONT+'!important }',
      'table { max-width:100%!important; word-wrap:break-word!important; overflow-wrap:break-word!important }',
      'td, th { font-size:12px!important; padding:4px 3px!important }',

      // Hide all toolbar ULs
      'ul { display:none!important }',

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

      // Totals
      '.total td, .bt td { border-top:2px solid '+GREEN+'!important; font-weight:700!important }',

      '@media (max-width:600px) {',
      '  td[width="50%"] { display:block!important; width:100%!important }',
      '  td { padding:3px 2px!important }',
      '  .separator { height:4px!important }',
      '}',
    ].join('\n');
  }

})();
