// Smoke tests for efaktura-mobile.user.js
//
//   npm install jsdom && node userscripts/test/efaktura-mobile.test.js
//
// efaktura.bg needs a login, so these run the userscript against hand-built
// fixtures that mirror its markup: the login screen, the frameset, the invoice
// grid and an invoice detail page. The regression that matters most is #7 --
// v3.7 re-issued the welcome-page redirect on every 500ms poll tick, aborting
// its own in-flight navigation, which is why the app loaded forever after login.
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('jsdom');

const SRC = fs.readFileSync(require('path').join(__dirname, '..', 'efaktura-mobile.user.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
}

// jsdom's window.location is non-configurable, so instead of patching it we
// hand the script its own `window` object (the IIFE only ever touches the
// window through the parameters we shadow here).
function fakeWin(dom, url) {
  const w = dom.window;
  const navs = [];
  const u = new URL(url || w.location.href);
  const loc = {
    get href() { return u.href; },
    set href(v) { navs.push(String(v)); },
    pathname: u.pathname,
    search: u.search,
    replace(v) { navs.push(String(v)); },
    assign(v) { navs.push(String(v)); },
  };
  return {
    __navs: navs,
    __dom: dom,
    location: loc,
    document: w.document,
    sessionStorage: w.sessionStorage,
    confirm: () => true,
    alert: () => {},
    history: { length: 2, back() { navs.push('history.back'); } },
    top: { get location() { return loc; }, set location(v) { navs.push(String(v)); } },
    open: null,
  };
}

function makeDom(html, url) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', virtualConsole: vc });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'innerText', {
    configurable: true, get() { return this.textContent; },
  });
  dom.window.__navs = fakeWin(dom, url).__navs;   // placeholder, replaced in run()
  return dom;
}

function run(dom, win) {
  const factory = dom.window.eval('(function(window, document){' + SRC + '\n})');
  const w = win || fakeWin(dom);
  dom.window.__navs = w.__navs;
  dom.window.__win = w;
  factory(w, dom.window.document);
  return w;
}

// --------------------------------------------------------------------------
console.log('\n1. login page');
{
  const dom = makeDom(`<html><body>
    <div id="header"><img src="logo.gif"></div>
    <div class="wrap">
      <fieldset class="loginForm"><legend>Вход</legend>
        <table><tr><td>Потребител</td><td><input type="text" name="u"></td></tr>
        <tr><td>Парола</td><td><input type="password" name="p"></td></tr></table>
        <input type="submit" value="Вход">
      </fieldset>
    </div>
    <div id="ads">banner</div>
  </body></html>`, 'https://efaktura.bg/index.php');
  run(dom);
  const d = dom.window.document;
  const box = d.querySelector('fieldset.loginForm');
  ok('login box kept visible', !/display:none/.test(box.getAttribute('style') || ''));
  ok('login box ancestor kept', d.querySelector('.wrap').style.display !== 'none');
  ok('unrelated chrome hidden', d.getElementById('ads').style.display === 'none',
     JSON.stringify(d.getElementById('ads').style.cssText));
  ok('styles injected', !!d.getElementById('efm-style'));
  ok('efm-login-box class added', box.classList.contains('efm-login-box'));
}

// --------------------------------------------------------------------------
// A page that carries a stray #loginform but is NOT the login screen
console.log('\n2. stray #loginform on an app page must not be treated as login');
{
  const dom = makeDom(`<html><body>
    <form id="loginform"></form>
    <div id="mainDiv"><p class="FormDesc">Списък</p></div>
  </body></html>`, 'https://efaktura.bg/main.php?page=invPrevRecipient');
  run(dom);
  const d = dom.window.document;
  ok('mainDiv not blanked', d.getElementById('mainDiv').style.display !== 'none');
  ok('list CSS applied, not login CSS', /efm-card/.test(d.getElementById('efm-style').textContent));
}

// --------------------------------------------------------------------------
function listHTML(opts) {
  opts = opts || {};
  const extra = opts.extraCol ? '<th>Ново поле</th>' : '';
  const extraTd = opts.extraCol ? '<td>x</td>' : '';
  const row = (n, isNew, id) => `
    <tr class="${n % 2 ? 'dgItem' : 'differ'}">
      <td><input type="checkbox" name="inv" value="${id}"></td>
      <td>${isNew ? '' : `<a title="Преглед" href="javascript:invoicePreview('${id}')">v</a>
            <a title="PDF" href="javascript:invoicePreviewPDF('${id}')">p</a>`}</td>
      <td></td>${extraTd}
      <td>0${n}.08.2026</td>
      <td>ЕВН България</td>
      <td>Иван Иванов</td>
      <td>100000${n}</td>
      <td>01.08.2026</td>
      <td>15.08.2026</td>
      <td>Фактура</td>
      <td>123,45 EUR</td>
      <td>${isNew ? 'Нова' : 'Приета'}</td>
    </tr>`;
  return `<html><body><div id="mainDiv">
    <table class="dg"><tr><td>
      <table class="dgMain">
        <tr><td class="dgMain"><code>|&lt;</code><code>&lt;&lt;</code><b>1</b><a href="?p=2">2</a><a href="?p=2">&gt;&gt;</a><a href="?p=9">&gt;|</a></td></tr>
        <tr><td>
          <table class="dg">
            <tr class="dgHeader"><th></th><th></th><th></th>${extra}
              <th>Дата на изпращане</th><th>Издател</th><th>Получател</th><th>Номер</th>
              <th>Дата на документа</th><th>Падеж</th><th>Вид</th><th>Сума</th><th>Статус</th></tr>
            ${row(1, false, 5551234)}
            ${row(2, true, 5551235)}
          </table>
        </td></tr>
      </table>
    </td></tr></table>
    <input type="button" id="ACCEPT" value="Приеми">
  </div></body></html>`;
}

console.log('\n3. invoice list -> cards');
{
  const dom = makeDom(listHTML(), 'https://efaktura.bg/main.php?page=invPrevRecipient');
  run(dom);
  const d = dom.window.document;
  const cards = d.querySelectorAll('.efm-card');
  ok('two cards rendered', cards.length === 2, 'got ' + cards.length);
  ok('issuer read from correct column', /ЕВН България/.test(cards[0].textContent));
  ok('amount read from correct column', /123,45 EUR/.test(cards[0].textContent));
  ok('number read from correct column', /1000001/.test(cards[0].textContent));
  ok('new invoice badged', cards[1].className.indexOf('efm-card-new') > -1);
  ok('accepted invoice has view button', !!cards[0].querySelector('.efm-action-view'));
  ok('new invoice has accept button', !!cards[1].querySelector('.efm-action-accept'));
  ok('new invoice has no view button', !cards[1].querySelector('.efm-action-view'));
  ok('original grid hidden', d.querySelector('table.dgMain').closest('table.dg').style.display === 'none');
  ok('pagination rendered twice', d.querySelectorAll('.efm-paging').length === 2);
  ok('paging links carry href', d.querySelectorAll('.efm-paging a[href]').length > 0);
  ok('nav buttons added', !!d.getElementById('efm-exit-btn'));
}

console.log('\n4. list with an extra column (header-based mapping)');
{
  const dom = makeDom(listHTML({ extraCol: true }), 'https://efaktura.bg/main.php?page=invPrevRecipient');
  run(dom);
  const d = dom.window.document;
  const cards = d.querySelectorAll('.efm-card');
  ok('cards still rendered', cards.length === 2, 'got ' + cards.length);
  ok('issuer still correct', /ЕВН България/.test(cards[0].textContent));
  ok('amount still correct', /123,45 EUR/.test(cards[0].textContent), cards[0].textContent.replace(/\s+/g, ' '));
}

console.log('\n4b. unrecognisable header -> falls back to fixed indices');
{
  const html = listHTML().replace(/<th>[^<]*<\/th>/g, '<th>?</th>');
  const dom = makeDom(html, 'https://efaktura.bg/main.php?page=invPrevRecipient');
  run(dom);
  const cards = dom.window.document.querySelectorAll('.efm-card');
  ok('cards rendered from defaults', cards.length === 2, 'got ' + cards.length);
  ok('issuer still correct', /ЕВН България/.test(cards[0].textContent));
  ok('amount still correct', /123,45 EUR/.test(cards[0].textContent));
}

console.log('\n5. unparseable rows -> desktop grid left alone');
{
  const html = `<html><body><div id="mainDiv"><table class="dg"><tr><td>
    <table class="dgMain"><tr><td>
      <table class="dg"><tr class="dgItem"><td></td><td></td></tr></table>
    </td></tr></table></td></tr></table></div></body></html>`;
  const dom = makeDom(html, 'https://efaktura.bg/main.php?page=invPrevRecipient');
  run(dom);
  const d = dom.window.document;
  ok('no cards container inserted', !d.getElementById('efm-cards'));
  ok('grid NOT hidden', d.querySelector('table.dgMain').closest('table.dg').style.display !== 'none');
}

console.log('\n6. accept flow');
{
  const dom = makeDom(listHTML(), 'https://efaktura.bg/main.php?page=invPrevRecipient');
  const w = run(dom);
  const d = dom.window.document;
  const clicks = [];
  d.getElementById('ACCEPT').addEventListener('click', () => clicks.push('ACCEPT'));
  const newCard = d.querySelectorAll('.efm-card')[1];
  newCard.querySelector('.efm-action-accept').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  const boxes = d.querySelectorAll('tr.dgItem input[type=checkbox], tr.differ input[type=checkbox]');
  ok('target checkbox checked', boxes[1].checked);
  ok('other checkbox untouched', !boxes[0].checked);
  ok('site ACCEPT button clicked', clicks.length === 1);
  ok('pending invoice stored', /5551235/.test(w.sessionStorage.getItem('efm-pending-open') || ''));

  // next page load consumes it and opens the invoice
  const dom2 = makeDom(listHTML(), 'https://efaktura.bg/main.php?page=invPrevRecipient');
  dom2.window.sessionStorage.setItem('efm-pending-open', JSON.stringify({ id: '5551235', ts: Date.now() }));
  run(dom2);
  ok('auto-opens accepted invoice', dom2.window.__navs.join() === '/invoice/5551235/', dom2.window.__navs.join());
  ok('pending key cleared', !dom2.window.sessionStorage.getItem('efm-pending-open'));
}

console.log('\n7. welcome interstitial: redirects, but cannot loop  <-- the hang');
{
  const dom = makeDom(`<html><body><div>Добре дошли в eFaktura.bg. Имате 3 нови фактури.</div></body></html>`,
    'https://efaktura.bg/main.php');
  const w = run(dom);
  ok('redirects to the invoice list', w.__navs.length === 1 && w.__navs[0] === '/main.php?page=invPrevRecipient', w.__navs.join());

  // Simulate the 3.7 failure: the poll fires again every 700ms while the slow
  // navigation is still in flight, on a document that still shows the welcome text.
  for (let i = 0; i < 20; i++) {
    dom.window.document.documentElement.removeAttribute('data-efm');
    dom.window.document.getElementById('efm-style')?.remove();
    run(dom, w);
  }
  ok('no redirect storm (<=2 total)', w.__navs.length <= 2, 'issued ' + w.__navs.length + ' navigations');
}

console.log('\n8. list page is never mistaken for an interstitial');
{
  // list page whose text happens to contain "нови фактури"
  const html = listHTML().replace('<div id="mainDiv">', '<div id="mainDiv"><p class="FormDesc">Имате 2 нови фактури</p>');
  const dom = makeDom(html, 'https://efaktura.bg/main.php?page=invPrevRecipient');
  run(dom);
  ok('no redirect from the list itself', dom.window.__navs.length === 0, dom.window.__navs.join());
  ok('cards rendered', dom.window.document.querySelectorAll('.efm-card').length === 2);
}

console.log('\n9. invoice detail page');
{
  const dom = makeDom(`<html><body>
    <ul><li><a href="#">PDF</a></li></ul>
    <table><tr><td>Този документ е подписан с електронен подпис</td></tr></table>
    <table><tr class="dgHeader"><th>№</th><th>Наименование</th><th>Мярка</th><th>Количество</th><th>Ед. цена</th></tr>
      <tr class="drow"><td>1</td><td>Електроенергия</td></tr>
      <tr class="drow"><td></td><td>кВтч</td><td>150</td><td>0,25</td></tr>
    </table>
  </body></html>`, 'https://efaktura.bg/invoice/5551234/');
  run(dom);
  const d = dom.window.document;
  ok('detail marker set', !!d.getElementById('efm-detail-styled'));
  ok('line item cards built', d.querySelectorAll('.efm-line-item').length === 1);
  ok('line item description kept', /Електроенергия/.test(d.querySelector('.efm-line-items').textContent));
  ok('back button present on detail', !!d.getElementById('efm-back-btn'));
  ok('detail CSS injected', /efm-line-item/.test(d.getElementById('efm-style').textContent));
}

// --------------------------------------------------------------------------
console.log('\n10. frameset: collapse, drive child, watchdog restore');
{
  const vc = new VirtualConsole(); vc.on('jsdomError', () => {});
  const dom = new JSDOM(`<html><frameset rows="90,*"><frame name="frTop" src="about:blank">
    <frameset cols="180,*"><frame name="frLeft" src="about:blank"><frame name="frRight" src="about:blank">
    </frameset></frameset></html>`, { url: 'https://efaktura.bg/main.php', runScripts: 'outside-only', virtualConsole: vc });
  const w = dom.window;
  const d = w.document;
  // give frRight a real document
  const child = makeDom(listHTML(), 'https://efaktura.bg/main.php?page=invPrevRecipient');
  const frame = d.querySelector('frame[name="frRight"]');
  const childWin = fakeWin(child, 'https://efaktura.bg/main.php?page=invPrevRecipient');
  Object.defineProperty(frame, 'contentDocument', { get: () => child.window.document });
  Object.defineProperty(frame, 'contentWindow', { get: () => childWin });

  const timers = [];
  w.setInterval = () => 0;
  w.setTimeout = (fn, ms) => { timers.push([fn, ms]); return 0; };
  run(dom);

  ok('outer frameset collapsed', d.querySelector('frameset').getAttribute('rows') === '0,*');
  ok('inner frameset collapsed', d.querySelector('frameset frameset').getAttribute('cols') === '0,*');
  ok('child styled from parent', child.window.document.querySelectorAll('.efm-card').length === 2);

  // watchdog must NOT restore, because the child was styled
  timers.forEach(([fn]) => fn());
  ok('frames stay collapsed when styling worked', d.querySelector('frameset').getAttribute('rows') === '0,*');
}

console.log('\n11. frameset watchdog restores when the content frame never loads');
{
  const vc = new VirtualConsole(); vc.on('jsdomError', () => {});
  const dom = new JSDOM(`<html><frameset rows="90,*"><frame name="frTop"><frameset cols="180,*">
    <frame name="frLeft"><frame name="frRight"></frameset></frameset></html>`,
    { url: 'https://efaktura.bg/main.php', runScripts: 'outside-only', virtualConsole: vc });
  const w = dom.window, d = w.document;
  const frame = d.querySelector('frame[name="frRight"]');
  Object.defineProperty(frame, 'contentDocument', { get: () => null });
  Object.defineProperty(frame, 'contentWindow', { get: () => null });
  const timers = [];
  w.setInterval = () => 0;
  w.setTimeout = (fn) => { timers.push(fn); return 0; };
  run(dom);
  ok('collapsed initially', d.querySelector('frameset').getAttribute('rows') === '0,*');
  timers.forEach((fn) => fn());
  ok('watchdog restored rows', d.querySelector('frameset').getAttribute('rows') === '90,*');
  ok('watchdog restored cols', d.querySelector('frameset frameset').getAttribute('cols') === '180,*');
}

console.log('\n12. unknown frameset layout is left completely alone');
{
  const vc = new VirtualConsole(); vc.on('jsdomError', () => {});
  const dom = new JSDOM(`<html><frameset rows="90,*"></frameset></html>`,
    { url: 'https://efaktura.bg/x.php', runScripts: 'outside-only', virtualConsole: vc });
  dom.window.setInterval = () => 0; dom.window.setTimeout = () => 0;
  run(dom);
  ok('rows untouched when no frame found', dom.window.document.querySelector('frameset').getAttribute('rows') === '90,*');
}

console.log('\n13. double injection (parent + frame) transforms only once');
{
  const dom = makeDom(listHTML(), 'https://efaktura.bg/main.php?page=invPrevRecipient');
  run(dom);
  run(dom);   // the frameset parent driving the same document a second time
  ok('cards not duplicated', dom.window.document.querySelectorAll('.efm-card').length === 2,
     'got ' + dom.window.document.querySelectorAll('.efm-card').length);
  ok('one cards container', dom.window.document.querySelectorAll('#efm-cards').length === 1);
  ok('one nav bar', dom.window.document.querySelectorAll('#efm-nav').length === 1);
}

console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' : 'ALL ') + (pass + fail) + ' checks; passed ' + pass);
process.exit(fail ? 1 : 0);
