/* =================================================================================================
   model-flow.js — module C15: the model-choice chart as one row to move through
   =================================================================================================
   The learner's chart (../97_Model_choice_chart/) is a sheet in two printed columns. In the course
   its seven panels sit in one row, Start and then A to F, that scrolls sideways in its own box, and
   each panel letter is a link to its panel (90_support/tools/sheet_to_course.py). This file adds
   what a screen can do and paper cannot:
     - a bar that stays in view above the row while the chart is on screen, with Fit and a button
       for each panel. Fit shrinks the row to the width of its box, as an overview; a click on a
       panel of the overview opens that panel at reading size, and a second press of Fit opens the
       start
     - pointing at an answer, or moving to it with the keyboard, lights the answer, its arrow and the
       box it leads to; when that box is a panel letter, the panel's heading and its button in the
       bar light too. On a touch screen a tap does the same, and the answer stays lit until the next
       tap, as a finger cannot hover
     - a panel letter, or a button of the bar, moves the row to its panel and marks the panel's heading
       and first question for a moment; the page stops with the heading under the bar when the first
       question shows too, and otherwise with that question in the middle of the window (in panel A
       it lies about 1,500 pixels below the heading)
     - dragging the chart's background with the mouse moves it, as a map would; touch screens
       scroll as usual
   Which box an answer leads to is answerTarget(), the scale of the overview fitScale(), the panel the
   bar marks mostShown(), where a jump stops landing(), and whether a touch was a tap isTap(): they
   hold no page code and are checked by
   90_support/tests/test_widgets.js. Without this script the row still scrolls and every letter is
   still a link
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  MIP.modelFlow = MIP.modelFlow || {};

  // ==== 1. the arithmetic (no page code) ===========================================================

  /**
   * viewWidth  the width of the box the row scrolls in, in pixels
   * rowWidth   the width of the whole row at reading size, in pixels
   * The scale that shows the whole row in its box: never above 1, so a row that already fits stays
   * at reading size, and 1 when either width is unknown
   */
  function fitScale(viewWidth, rowWidth) {
    if (!(viewWidth > 0) || !(rowWidth > 0)) return 1;
    return Math.min(1, viewWidth / rowWidth);
  }

  /**
   * answer  an answer on the chart: beside a question of the Start panel (ms-exit), below one
   *         (ms-down), or in a panel's tree (ms-edge)
   * The box an answer leads to is the element after it: a model box, a question or a panel letter.
   * When that element is a tree, the box is the tree's first question; when it is the end of the
   * Start panel, the letter inside it. Anything else leads nowhere (null)
   */
  function answerTarget(answer) {
    if (!answer || !answer.classList) return null;
    var kind = answer.classList;
    if (!kind.contains('ms-exit') && !kind.contains('ms-down') && !kind.contains('ms-edge')) return null;
    var next = answer.nextElementSibling;
    if (!next) return null;
    if (next.classList.contains('ms-tree') || next.classList.contains('ms-end')) return next.firstElementChild || null;
    if (next.classList.contains('ms-node') || next.classList.contains('ms-goto')) return next;
    return null;
  }

  /**
   * left, right  the edges of the box the row scrolls in, in pixels
   * spans        [left, right] of each panel, in the same pixels
   * The panel that shows the most of itself in the box, as its index, or -1 when none shows. The
   * last panel cannot reach the box's left edge, so "the panel at the left" would mark the one before it
   */
  function mostShown(left, right, spans) {
    var best = -1;
    var most = 0;
    spans.forEach(function (s, i) {
      var shown = Math.min(s[1], right) - Math.max(s[0], left);
      if (shown > most) { most = shown; best = i; }
    });
    return best;
  }

  /**
   * headTop                 the top of a panel's heading, in page pixels
   * firstTop, firstBottom   the top and bottom of the panel's first question, in page pixels
   * view                    the height of the window
   * cover                   the height at the top of the window that the bar (and the site's header,
   *                         when it shows) hides, with a small gap
   * Where the page should stop after a jump to the panel. With the heading just under the bar, the
   * reader sees the panel's name and, in short panels, its first question. When that question would
   * fall out of the window, the page stops with the question in the middle of the part of the window
   * under the bar, or with its top just under the bar if it is taller than that part
   */
  function landing(headTop, firstTop, firstBottom, view, cover) {
    var y = headTop - cover;
    if (firstBottom <= y + view - 12) return Math.round(y);
    var room = view - cover;
    var middle = (firstTop + firstBottom) / 2 - cover - room / 2;
    return Math.round(Math.min(middle, firstTop - cover));
  }

  /**
   * start  where a finger touched the screen, and where the chart and the page stood then:
   *        { x, y, left, top } (left: the chart's sideways scroll, top: the page's scroll)
   * end    the same when the finger lifted
   * A touch is a tap when the finger lifted within 10 pixels of where it touched and neither the
   * chart nor the page moved more than 2 pixels; a swipe that moved the chart is not a tap. Most
   * browsers end a swipe with pointercancel, but not all, so the distance decides
   */
  function isTap(start, end) {
    if (!start || !end) return false;
    return Math.abs(end.x - start.x) <= 10 && Math.abs(end.y - start.y) <= 10 &&
      Math.abs(end.left - start.left) <= 2 && Math.abs(end.top - start.top) <= 2;
  }

  MIP.modelFlow.fitScale = fitScale;
  MIP.modelFlow.answerTarget = answerTarget;
  MIP.modelFlow.mostShown = mostShown;
  MIP.modelFlow.landing = landing;
  MIP.modelFlow.isTap = isTap;

  // ==== 2. the page ================================================================================
  MIP.widgets['model-flow'] = function (el) {
    var row = el.querySelector('.ms-cols.ms-row');
    var sheet = row ? row.parentElement : null;
    if (!sheet) throw new Error('the chart has no row of panels');
    var ANSWERS = '.ms-exit, .ms-down, .ms-edge';
    var NOT_BACKGROUND = '.ms-node, .ms-exit, .ms-down, .ms-edge, .ms-goto, h3, .ms-lede, a, code, pre';
    var header = document.getElementById('quarto-header');
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function motion() { return still ? 'auto' : 'smooth'; }
    function headerShown() { return !!header && !header.classList.contains('headroom--unpinned'); }

    // ---- 2.1 the panels, by letter ---------------------------------------------------------------
    var panels = [];
    Array.prototype.forEach.call(row.children, function (p) {
      var h = p.querySelector('h3[id^="c15-h-"]');
      if (!h) return;
      var badge = h.querySelector('.ms-badge');
      var id = h.id.slice('c15-h-'.length);
      panels.push({ id: id, el: p, heading: h, letter: id === 'start' ? 'Start' : id.toUpperCase(),
        name: h.textContent.slice(badge ? badge.textContent.length : 0).trim() });
    });
    if (panels.length !== 7) throw new Error('expected 7 panels, found ' + panels.length);
    function panelOf(id) { return panels.filter(function (p) { return p.id === id; })[0] || null; }

    // ---- 2.2 the bar ---------------------------------------------------------------------------
    function button(cls, text, title) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = cls;
      b.textContent = text;
      if (title) b.title = title;
      return b;
    }
    var bar = document.createElement('div');
    bar.className = 'ms-flowbar headroom-target';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Move around the chart');
    var fit = button('ms-fit', '', '');
    bar.appendChild(fit);
    panels.forEach(function (p) {
      p.button = button('ms-go', p.letter, p.id === 'start' ? p.name : p.letter + ': ' + p.name);
      p.button.setAttribute('aria-label', p.id === 'start' ? 'Go to the start' : 'Go to panel ' + p.letter + ', ' + p.name);
      p.button.addEventListener('click', function () { goTo(p); });
      bar.appendChild(p.button);
    });
    // how to use it, said once above the bar: Quarto's "On this page" button can sit over the bar's right end
    var touch = window.matchMedia && window.matchMedia('(hover: none)').matches;
    var tip = document.createElement('p');
    tip.className = 'ms-tip';
    tip.textContent = touch
      ? 'Tap an answer to light the box it leads to. A letter takes you to its panel; swipe to move along the chart, or press Fit to see it whole.'
      : 'Point at an answer to light the box it leads to. A letter takes you to its panel; drag the chart\u2019s background to move it, or press Fit to see it whole.';
    sheet.insertBefore(tip, row);
    sheet.insertBefore(bar, row);

    // The bar sits under the site's header while the header shows, and at the top when it hides.
    // Quarto moves every .headroom-target so, but only when the header changes, and this bar is
    // made after the page has loaded: so it takes its first place here
    function pinTop() {
      bar.classList.toggle('sidebar-unpinned', !!header && !headerShown());
      bar.style.top = (headerShown() ? header.offsetHeight : 0) + 'px';
    }
    pinTop();
    window.addEventListener('quarto-hrChanged', pinTop);

    // the page moves so that a part of the chart sits just under the bar (and the header, which
    // comes back when the page moves up)
    function toTop(part) {
      var y = part.getBoundingClientRect().top + window.pageYOffset - bar.offsetHeight - 12;
      if (header && y < window.pageYOffset) y -= header.offsetHeight;
      window.scrollTo({ top: Math.max(0, y), behavior: motion() });
    }

    // ---- 2.3 Fit: the whole row in its box, and back -------------------------------------------
    // Widths are read at reading size only: under zoom, browsers differ in what they report
    var fitted = false;
    var natural = 0;
    function applyScale() { row.style.setProperty('--fit', String(fitScale(row.clientWidth - 2, natural))); }
    function setFit(on) {
      row.style.removeProperty('--fit');
      if (on) {
        natural = row.scrollWidth;
        applyScale();
        row.scrollLeft = 0;
      }
      fitted = on;
      el.classList.toggle('ms-fitted', on);
      fit.textContent = on ? 'Back to reading size' : 'Fit to screen';
      fit.title = on ? 'Show the chart at reading size, from the start' : 'Shrink the whole chart to the width of this box';
      inView();
    }
    fit.addEventListener('click', function () {
      if (fitted) { goTo(panels[0]); return; }
      setFit(true);
      toTop(row);
    });

    // ---- 2.4 going to a panel ------------------------------------------------------------------
    // The row moves sideways to the panel; the page moves down or up so that the heading, or in a
    // tall panel the first question, is in view (landing()). Heights do not change when the row
    // moves sideways, so they can be read before it has finished
    var flashTimer = 0;
    var flashed = [];
    function firstQuestion(p) { return p.el.querySelector('.ms-tree > .ms-q') || p.el.querySelector('.ms-q'); }
    function goTo(p) {
      if (!p) return;
      if (fitted) setFit(false);
      var left = p.el.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
      row.scrollTo({ left: Math.max(0, left), behavior: motion() });
      var first = firstQuestion(p);
      var base = window.pageYOffset;
      var head = p.heading.getBoundingClientRect().top + base;
      var box = first ? first.getBoundingClientRect() : null;
      var cover = bar.offsetHeight + 12;
      function at(c) { return box ? landing(head, box.top + base, box.bottom + base, window.innerHeight, c) : Math.round(head - c); }
      var y = at(cover);
      if (header && y < base) y = at(cover + header.offsetHeight);    // the header comes back when the page moves up
      window.scrollTo({ top: Math.max(0, y), behavior: motion() });
      flashed.forEach(function (n) { n.classList.remove('ms-flash'); });
      flashed = [p.heading].concat(first ? [first] : []);
      flashed.forEach(function (n) { n.classList.add('ms-flash'); });
      window.clearTimeout(flashTimer);
      flashTimer = window.setTimeout(function () {
        flashed.forEach(function (n) { n.classList.remove('ms-flash'); });
        flashed = [];
      }, 1600);
    }

    // ---- 2.5 clicks in the row: a letter goes to its panel; on the overview, any click, link or
    //          not, opens the panel under it at reading size, and nothing else happens
    row.addEventListener('click', function (e) {
      if (fitted) {
        e.preventDefault();
        e.stopPropagation();
        var under = e.target.closest('.ms-panel');
        goTo(panels.filter(function (q) { return q.el === under; })[0] || panels[0]);
        return;
      }
      var a = e.target.closest('a.ms-goto');
      if (a && a.hash.indexOf('#c15-h-') === 0) {
        e.preventDefault();
        var p = panelOf(a.hash.slice('#c15-h-'.length));
        goTo(p);
        // As a link to a place on the page would, move the keyboard's place to the panel, so that the
        // next Tab goes on inside it instead of back to the letter. The heading takes focus only from
        // the script, and without scrolling, as goTo() has already moved the page. The bar's buttons
        // keep focus, as buttons do
        if (p) {
          p.heading.setAttribute('tabindex', '-1');
          p.heading.focus({ preventScroll: true });
        }
      }
    }, true);
    row.addEventListener('mousedown', function (e) { if (fitted) e.preventDefault(); }, true);    // no focus, no selection

    // ---- 2.6 an answer lights the box it leads to ------------------------------------------------
    Array.prototype.forEach.call(row.querySelectorAll(ANSWERS), function (a) { a.setAttribute('tabindex', '0'); });
    var lit = [];
    var shown = null;
    var focused = null;
    var pinned = null;      // the answer a finger tapped last
    function clear() {
      lit.forEach(function (n) { n.classList.remove('ms-on'); });
      lit = [];
      shown = null;
    }
    function light(a) {
      if (a === shown) return;
      clear();
      shown = a;
      var to = answerTarget(a);
      var p = to && to.hash ? panelOf(to.hash.slice('#c15-h-'.length)) : null;
      [a, to, p && p.heading, p && p.button].forEach(function (n) {
        if (n) { n.classList.add('ms-on'); lit.push(n); }
      });
    }
    function settle() { if (focused) light(focused); else if (pinned) light(pinned); else clear(); }
    row.addEventListener('mouseover', function (e) {
      var a = e.target.closest(ANSWERS);
      if (a && row.contains(a)) light(a); else settle();
    });
    row.addEventListener('mouseleave', settle);
    row.addEventListener('focusin', function (e) {
      if (fitted) {
        // the keyboard has entered the overview: open the panel at reading size, at what has focus
        setFit(false);
        e.target.scrollIntoView({ block: 'center', inline: 'center' });
      }
      focused = e.target.matches(ANSWERS) ? e.target : null;
      settle();
    });
    row.addEventListener('focusout', function () { focused = null; settle(); });
    // A tap is read from its pointer events, not from the mouse events and click a browser may or may
    // not make from it; a swipe is not a tap (isTap). On the overview a tap is a click, which opens
    // the panel (2.5)
    var press = null;
    function where(e) { return { x: e.clientX, y: e.clientY, left: row.scrollLeft, top: window.pageYOffset }; }
    row.addEventListener('pointerdown', function (e) { press = e.pointerType === 'mouse' ? null : where(e); }, true);
    row.addEventListener('pointerup', function (e) {
      if (e.pointerType === 'mouse' || fitted) return;
      var tap = isTap(press, where(e));
      press = null;
      if (!tap) return;
      var a = e.target.closest(ANSWERS);
      pinned = a && row.contains(a) ? a : null;
      settle();
    });

    // ---- 2.7 the bar marks the panel that shows the most of itself -----------------------------------
    function inView() {
      var left = row.getBoundingClientRect().left;
      var now = mostShown(left, left + row.clientWidth, panels.map(function (p) {
        var r = p.el.getBoundingClientRect();
        return [r.left, r.right];
      }));
      panels.forEach(function (p, i) { p.button.setAttribute('aria-current', String(!fitted && i === now)); });
    }
    var queued = false;
    row.addEventListener('scroll', function () {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(function () { queued = false; inView(); });
    }, { passive: true });

    // ---- 2.8 dragging the background with the mouse moves the chart, as a map would ---------------
    var pointer = 'mouse';
    var drag = null;
    row.addEventListener('pointerdown', function (e) { pointer = e.pointerType; }, true);
    row.addEventListener('mousedown', function (e) {
      if (pointer !== 'mouse' || e.button !== 0 || e.target.closest(NOT_BACKGROUND)) return;
      if (e.clientY - row.getBoundingClientRect().top > row.clientHeight) return;    // the row's own scroll bar
      e.preventDefault();    // no text selection while dragging
      drag = { x: e.clientX, y: e.clientY, left: row.scrollLeft, top: window.pageYOffset, moved: false };
      el.classList.add('ms-dragging');
    });
    window.addEventListener('mousemove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      var dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      row.scrollLeft = drag.left - dx;
      window.scrollTo(window.pageXOffset, drag.top - dy);
    });
    window.addEventListener('mouseup', function () {
      if (!drag) return;
      var moved = drag.moved;
      drag = null;
      el.classList.remove('ms-dragging');
      if (!moved) return;
      // the click that ends a drag is not a click on whatever lies under the mouse
      function swallow(e) { e.preventDefault(); e.stopPropagation(); }
      window.addEventListener('click', swallow, true);
      window.setTimeout(function () { window.removeEventListener('click', swallow, true); }, 0);
    });

    // ---- 2.9 the overview follows the width of its box ------------------------------------------------
    var width = el.clientWidth;
    function resized() {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      if (fitted) applyScale();
      inView();
    }
    if (window.ResizeObserver) new window.ResizeObserver(resized).observe(el);
    else window.addEventListener('resize', resized);

    setFit(false);
    el.classList.add('is-live');
  };
})();
