/* =================================================================================================
   site-tools.js — the Course map menu, the theme switch and the button back to the top
   =================================================================================================
   Loaded on every page after course.js (see 90_support/assets/html/after-body.html). It adds:
   1. the menu: the "Course map" link in the top bar opens the whole map first, then the five parts;
      a part opens its modules beside it (in the folded top bar of a phone: under it). Without this
      script the link still leads to the course map
   2. the theme switch: "Theme: Dark | Light" in the footer, beside the credit. It calls Quarto's own
      switch, so the choice is kept the same way and the switch in the top bar stays in step
   3. the button back to the top: square, at the bottom right, shown once the reader is more than
      one screen down; it rises above the links to the next module and the footer, so that it never
      covers them or the theme switch
   4. on the course map: on a wide screen the modules sit in one box as tall as part A, ending just
      under A5; its own scroll bar shows the rest. It opens at its top and never scrolls itself
   Every decision is a plain function on MIP.siteTools, checked by 90_support/tests/test_site_tools.js
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP = window.MIP || {};

  // ==== the decisions (no page code: checked under node) =========================================

  function moduleCode(id) { return String(id).toUpperCase(); }    // as on the course map: toupper(id) in R

  // the parts in course order, each with its ready modules; links start from the site root (MIP.base)
  function menuModel(data, base) {
    var parts = (data && data.parts) || [];
    var modules = (data && data.modules) || [];
    return parts.map(function (p) {
      return {
        id: p.id,
        letter: moduleCode(p.id),
        title: p.title,
        modules: modules.filter(function (m) { return m.part === p.id && m.status === 'ready'; })
          .map(function (m) { return { id: m.id, code: moduleCode(m.id), title: m.title, path: m.href, href: base + m.href }; })
      };
    });
  }

  // the module the address belongs to, or null; the site may sit in a sub-folder (/WhatIsMIP/, /docs/)
  function currentModuleId(modules, pathname) {
    var path = String(pathname || '');
    for (var i = 0; i < modules.length; i++) {
      var tail = '/' + modules[i].path;
      if (path.length >= tail.length && path.slice(-tail.length) === tail) return modules[i].id;
    }
    return null;
  }

  function showTop(scrollY, viewHeight) { return scrollY > viewHeight; }

  // the open menu closes when the page scrolls more than 48px, but only on a wide screen, where it floats
  // over the page. In the folded phone bar it is part of the bar's list: a swipe past the end of that
  // list scrolls the page behind, and the menu must stay open, as the bar itself does
  function closesOnScroll(moved, wide) { return wide && Math.abs(moved) > 48; }

  // how much of the foot of the page is in the window: the button rises by that much
  function footerLift(footerTop, viewHeight) { return Math.max(0, Math.round(viewHeight - footerTop)); }

  // after the button, focus goes to the first heading that is drawn: on the course map Quarto's title
  // block is hidden (its hero carries the title), and a hidden heading cannot take focus
  function firstDrawn(nodes) {
    for (var i = 0; i < nodes.length; i++) if (nodes[i].getClientRects().length > 0) return nodes[i];
    return null;
  }

  // Quarto marks the page with quarto-dark or quarto-light once it has chosen
  function schemeOf(className) {
    var names = String(className || '').split(/\s+/);
    if (names.indexOf('quarto-light') >= 0) return 'light';
    if (names.indexOf('quarto-dark') >= 0) return 'dark';
    return null;
  }

  function themeButtons(scheme) {
    return [{ scheme: 'dark', label: 'Dark', pressed: scheme === 'dark' },
            { scheme: 'light', label: 'Light', pressed: scheme === 'light' }];
  }

  // the height of the course map box: from its top edge to the foot of the last row of part A (A5),
  // plus its own bottom edge. scrollTop puts back what scrolling the box has moved the row up by
  function previewHeight(rowBottom, boxTop, scrollTop, bottomEdge) {
    return Math.ceil(rowBottom - boxTop + scrollTop + bottomEdge);
  }

  MIP.siteTools = { moduleCode: moduleCode, menuModel: menuModel, currentModuleId: currentModuleId,
                    showTop: showTop, closesOnScroll: closesOnScroll, footerLift: footerLift, firstDrawn: firstDrawn, schemeOf: schemeOf,
                    themeButtons: themeButtons, previewHeight: previewHeight };

  if (typeof document === 'undefined') return;    // under node only the decisions are wanted

  function make(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function noHash(url) { return String(url).split('#')[0].split('?')[0].replace(/index\.html$/, ''); }

  // ==== 1. the Course map menu ===================================================================

  function setUpMenu() {
    var data = window.MIP_DATA;
    var nav = document.querySelector('#quarto-header .navbar-nav');
    if (!data || !data.parts || !nav) return;
    var base = MIP.base || './';
    var home = noHash(new URL(base, window.location.href).href);
    var link = null;
    Array.prototype.forEach.call(nav.querySelectorAll('a.nav-link'), function (a) {
      if (!link && noHash(a.href) === home) link = a;
    });
    if (!link) return;

    var model = menuModel(data, base);
    var all = model.reduce(function (list, p) { return list.concat(p.modules); }, []);
    var here = currentModuleId(all, window.location.pathname);
    var onMap = noHash(window.location.href) === home;

    var host = link.parentNode;
    var toggle = make('button', link.className + ' mip-mm-toggle');
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', 'mip-mm');
    toggle.appendChild(make('span', 'menu-text', 'Course map'));
    toggle.appendChild(make('span', 'mip-mm-caret'));
    toggle.lastChild.setAttribute('aria-hidden', 'true');

    var panel = make('div', 'mip-mm');
    panel.id = 'mip-mm';
    panel.hidden = true;
    var list = make('ul', 'mip-mm-parts');
    var whole = make('li', 'mip-mm-item');
    var wholeLink = make('a', 'mip-mm-all', 'Whole course map');
    wholeLink.href = base + 'index.html';
    if (onMap) wholeLink.setAttribute('aria-current', 'page');
    whole.appendChild(wholeLink);
    list.appendChild(whole);

    model.forEach(function (p) {
      var item = make('li', 'mip-mm-part');
      item.setAttribute('data-part', p.id);
      var button = make('button', 'mip-mm-part-btn');
      button.type = 'button';
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', 'mip-mm-' + p.id);
      button.appendChild(make('span', 'mip-mm-letter', p.letter));
      button.appendChild(make('span', 'mip-mm-name', p.title));
      button.appendChild(make('span', 'mip-mm-chev'));
      button.lastChild.setAttribute('aria-hidden', 'true');
      var sub = make('ul', 'mip-mm-sub');
      sub.id = 'mip-mm-' + p.id;
      sub.hidden = true;
      sub.setAttribute('aria-label', p.letter + '. ' + p.title);
      p.modules.forEach(function (m) {
        var li = make('li');
        var a = make('a', 'mip-mm-mod');
        a.href = m.href;
        a.appendChild(make('span', 'mip-mm-code', m.code));
        a.appendChild(make('span', 'mip-mm-title', m.title));
        if (m.id === here) a.setAttribute('aria-current', 'page');
        li.appendChild(a);
        sub.appendChild(li);
      });
      item.appendChild(button);
      item.appendChild(sub);
      list.appendChild(item);
    });
    panel.appendChild(list);
    host.classList.add('mip-mm-host');
    host.replaceChild(toggle, link);
    host.appendChild(panel);

    var open = false;
    var openedAt = 0;
    var timer = null;
    var wide = window.matchMedia('(min-width: 992px)');          // the top bar is unfolded from 992px (navbar-expand-lg)
    var mouse = window.matchMedia('(hover: hover) and (pointer: fine)');
    var parts = Array.prototype.slice.call(list.querySelectorAll('.mip-mm-part'));

    function setPart(item) {        // open one part's modules and close the others; null closes all
      parts.forEach(function (it) {
        var on = it === item;
        it.classList.toggle('is-open', on);
        it.querySelector('.mip-mm-part-btn').setAttribute('aria-expanded', on ? 'true' : 'false');
        it.querySelector('.mip-mm-sub').hidden = !on;
      });
    }
    function currentPart() {        // the part that holds the page the reader is on
      for (var i = 0; i < parts.length; i++) if (parts[i].querySelector('.mip-mm-sub a[aria-current]')) return parts[i];
      return null;
    }
    function show() {
      open = true;
      openedAt = window.scrollY;
      toggle.setAttribute('aria-expanded', 'true');
      host.classList.add('is-open');
      panel.hidden = false;
      setPart(here ? currentPart() : null);     // on a module page its part opens, so the reader sees where they are
    }
    function hide(backToToggle) {
      if (!open) return;
      open = false;
      window.clearTimeout(timer);
      toggle.setAttribute('aria-expanded', 'false');
      host.classList.remove('is-open');
      panel.hidden = true;
      setPart(null);
      if (backToToggle) toggle.focus();
    }
    function level(el) {            // the items a key moves between: the parts list, or one part's modules
      var sub = el.closest('.mip-mm-sub');
      if (sub) return Array.prototype.slice.call(sub.querySelectorAll('a'));
      return [wholeLink].concat(parts.map(function (it) { return it.querySelector('.mip-mm-part-btn'); }));
    }

    toggle.addEventListener('click', function () { if (open) hide(false); else show(); });
    toggle.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) show(); wholeLink.focus(); }
      if (e.key === 'Escape') hide(true);
    });
    list.addEventListener('click', function (e) {
      var button = e.target.closest('.mip-mm-part-btn');
      if (!button) return;
      var item = button.parentNode;
      // beside the list a click always opens; folded under it, a click opens or closes
      setPart(!wide.matches && item.classList.contains('is-open') ? null : item);
    });
    panel.addEventListener('keydown', function (e) {
      var t = e.target;
      var items, i, item;
      if (e.key === 'Escape') {
        e.preventDefault();
        item = t.closest('.mip-mm-part');
        if (t.closest('.mip-mm-sub') && item) { setPart(null); item.querySelector('.mip-mm-part-btn').focus(); }
        else hide(true);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        items = level(t);
        i = items.indexOf(t);
        items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
      } else if (e.key === 'ArrowRight' && t.classList.contains('mip-mm-part-btn')) {
        e.preventDefault();
        item = t.parentNode;
        setPart(item);
        if (item.querySelector('.mip-mm-sub a')) item.querySelector('.mip-mm-sub a').focus();
      } else if (e.key === 'ArrowLeft' && t.closest('.mip-mm-sub')) {
        e.preventDefault();
        item = t.closest('.mip-mm-part');
        setPart(null);
        item.querySelector('.mip-mm-part-btn').focus();
      }
    });
    // with a mouse, pointing at a part opens it after a moment, so that a slanting path to the
    // modules of the part beside it does not switch parts on the way
    list.addEventListener('mouseover', function (e) {
      if (!wide.matches || !mouse.matches) return;
      window.clearTimeout(timer);
      if (e.target.closest('.mip-mm-sub')) return;
      var item = e.target.closest('.mip-mm-part');
      var whole = e.target.closest('.mip-mm-item');
      if (!item && !whole) return;
      timer = window.setTimeout(function () { setPart(item || null); }, 120);
    });
    list.addEventListener('mouseleave', function () { window.clearTimeout(timer); });
    document.addEventListener('pointerdown', function (e) { if (open && !host.contains(e.target)) hide(false); });
    host.addEventListener('focusout', function (e) { if (open && e.relatedTarget && !host.contains(e.relatedTarget)) hide(false); });
    // the top bar hides itself when the page scrolls down; on a wide screen the menu closes rather than
    // ride along (closesOnScroll says why the folded phone bar is left alone)
    window.addEventListener('scroll', function () { if (open && closesOnScroll(window.scrollY - openedAt, wide.matches)) hide(false); }, { passive: true });
    var fold = document.getElementById('navbarCollapse');
    if (fold) fold.addEventListener('hide.bs.collapse', function () { hide(false); });
  }

  // ==== 2. the theme switch in the footer ========================================================

  function setUpThemeSwitch() {
    var right = document.querySelector('.nav-footer .nav-footer-right');
    if (!right || typeof window.quartoToggleColorScheme !== 'function') return;
    var group = make('div', 'mip-theme');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-labelledby', 'mip-theme-label');
    var label = make('span', 'mip-theme-label', 'Theme');
    label.id = 'mip-theme-label';
    group.appendChild(label);
    var buttons = themeButtons(null).map(function (b) {
      var el = make('button', 'mip-theme-opt', b.label);
      el.type = 'button';
      el.setAttribute('data-scheme', b.scheme);
      group.appendChild(el);
      return el;
    });
    function sync() {
      var now = themeButtons(schemeOf(document.body.className));
      buttons.forEach(function (el, i) { el.setAttribute('aria-pressed', now[i].pressed ? 'true' : 'false'); });
    }
    group.addEventListener('click', function (e) {
      var el = e.target.closest('.mip-theme-opt');
      if (!el || el.getAttribute('aria-pressed') === 'true') return;
      window.quartoToggleColorScheme();
      sync();
    });
    // the switch in the top bar changes the same class, so this one follows it
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    sync();
    right.appendChild(group);
  }

  // ==== 3. the button back to the top ============================================================

  function setUpTopButton() {
    var button = make('button', 'mip-top');
    button.type = 'button';
    button.setAttribute('aria-label', 'Back to the top of the page');
    button.title = 'Back to the top';
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="M5 15.5l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"/></svg>';
    document.body.appendChild(button);
    var footer = document.querySelector('footer.footer');
    var pager = document.querySelector('nav.page-navigation');
    // the button stays above the links to the previous and next module as well as the footer: on a
    // phone the link to the next module reaches the right edge, where the button sits
    function floorTop() {
      var r = pager && pager.getBoundingClientRect();
      if (r && r.height > 0) return r.top;
      return footer ? footer.getBoundingClientRect().top : Infinity;
    }
    var waiting = false;
    function update() {
      waiting = false;
      button.classList.toggle('is-visible', showTop(window.scrollY, window.innerHeight));
      button.style.setProperty('--mip-top-lift', footerLift(floorTop(), window.innerHeight) + 'px');
    }
    function later() { if (!waiting) { waiting = true; window.requestAnimationFrame(update); } }
    window.addEventListener('scroll', later, { passive: true });
    window.addEventListener('resize', later);
    button.addEventListener('click', function () {
      var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
      // the keyboard carries on from the top of the page, not from a button that has gone
      var start = firstDrawn(document.querySelectorAll('main h1')) || document.querySelector('main');
      if (start) {
        if (!start.hasAttribute('tabindex')) start.setAttribute('tabindex', '-1');
        start.focus({ preventScroll: true });
      }
    });
    update();
  }

  // ==== 4. the course map box: the next module in view ===========================================

  // The box is as tall as part A: it ends just under A5, and its own scroll bar shows the rest. Titles
  // wrap differently at each width, so the height is measured, not fixed; course.scss uses it from
  // 1200px, where the five parts stand side by side. The box opens at its top and never scrolls itself
  function setUpMapBox() {
    var box = document.querySelector('.mip-index');
    var lastA = box && box.querySelector('.mip-part:first-child .mip-row:last-child');
    if (!lastA) return;
    function fit() {
      var edge = parseFloat(window.getComputedStyle(box).borderBottomWidth) || 0;
      var h = previewHeight(lastA.getBoundingClientRect().bottom, box.getBoundingClientRect().top, box.scrollTop, edge);
      box.style.setProperty('--mip-preview-h', h + 'px');
    }
    var queued = false;
    function later() {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(function () { queued = false; fit(); });
    }
    fit();
    window.addEventListener('resize', later, { passive: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);   // a late font re-wraps the titles
  }

  // ==== go =======================================================================================

  function go() {
    [setUpMenu, setUpThemeSwitch, setUpTopButton, setUpMapBox].forEach(function (fn) {
      try { fn(); } catch (err) { if (window.console) window.console.error(err); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
  else go();
})();
