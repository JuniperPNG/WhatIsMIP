/* =================================================================================================
   spare-share.js — land sparing or land sharing, as a small linear programme
   =================================================================================================
   Module C8. A landscape must produce at least T (a share of what it could produce if all of it
   were farmed intensively). Each part of it can be intensive farming (yield 1, wildlife b_int),
   wildlife-friendly farming (yield y, wildlife q) or natural land (yield 0, wildlife 1). The best
   mix, for the most wildlife, is the best corner of a small linear programme. Sharing wins when
   wildlife-friendly farming sits above the straight line from natural land to intensive farming.
   The arithmetic is allocate(), checked by 90_support/tests/test_widgets.js against HiGHS
   (90_support/R/simulations/c8_spare_share.R).
   Colour: intensive = dark violet, shared = green, natural = light yellow-green (viridis).
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  /**
   * Best shares of intensive, shared and natural land for the most wildlife, producing at least T.
   * Variables: i (intensive) and s (shared); natural n = 1 - i - s. Constraints: i >= 0, s >= 0,
   * i + s <= 1, i + y s >= T. The optimum of a linear programme is at a corner, so every corner
   * (where two of the four boundary lines cross) is tried.
   */
  function allocate(T, y, q, bInt) {
    var lines = [[1, 0, 0], [0, 1, 0], [1, 1, 1], [1, y, T]];       // a i + b s = c
    var best = null;
    function feasible(i, s) {
      var e = 1e-12;
      return i >= -e && s >= -e && i + s <= 1 + e && i + y * s >= T - e;
    }
    for (var p = 0; p < lines.length; p++) {
      for (var r = p + 1; r < lines.length; r++) {
        var A = lines[p], B = lines[r];
        var det = A[0] * B[1] - A[1] * B[0];
        if (Math.abs(det) < 1e-12) continue;
        var i = (A[2] * B[1] - A[1] * B[2]) / det;
        var s = (A[0] * B[2] - A[2] * B[0]) / det;
        if (!feasible(i, s)) continue;
        i = Math.max(0, i); s = Math.max(0, s);
        var n = Math.max(0, 1 - i - s);
        var w = bInt * i + q * s + n;
        if (!best || w > best.wildlife + 1e-12) best = { intensive: i, shared: s, natural: n, wildlife: w };
      }
    }
    return best;          // null only if nothing produces T (T above 1)
  }
  /** Wildlife of the sparing mix that produces as much as wildlife-friendly farming does: the line. */
  function line(y, bInt) { return bInt * y + (1 - y); }
  MIP.spareShare = { allocate: allocate, line: line };

  // ==== the figure ===============================================================================

  MIP.widgets['spare-share'] = function (el, options) {
    var d = options.payload || {};
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var bInt = d.b_int === undefined ? 0.1 : d.b_int;
    var state = { T: d.T || 0.6, y: d.y || 0.6, q: d.q || 0.4 };
    var COL = { intensive: '#440154', shared: '#22a884', natural: '#bddf26' };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Spare land, or share it?',
      sub: 'Each point is one use of land: what it yields and how much wildlife it keeps. Move the wildlife-friendly farm up and down, and see which mix keeps the most wildlife while the landscape still produces its target.'
    });
    var bars = ui.el('div', { class: 'mip-w-stage' });
    el.insertBefore(bars, f.controls);
    var stats = ui.el('div', { class: 'mip-w-stats' });
    el.insertBefore(stats, f.controls);
    function stat(label) {
      var box = ui.el('div', null, stats);
      ui.el('span', { class: 'mip-w-stat-label' }, box, label);
      return ui.el('span', { class: 'mip-w-stat-value' }, box, '');
    }
    var wildOut = stat('Wildlife kept, best mix');
    var mixOut = stat('Best mix');
    ui.legend(el, [
      { color: COL.intensive, label: 'Intensive farming', border: '1px solid #17231d' },
      { color: COL.shared, label: 'Wildlife-friendly farming', border: '1px solid #17231d' },
      { color: COL.natural, label: 'Natural land', border: '1px solid #17231d' },
      { color: C.ink2, label: 'Sparing line', kind: 'line', dash: true }
    ]);
    el.insertBefore(el.lastChild, f.controls);

    ui.slider(f.controls, {
      label: 'Wildlife on wildlife-friendly farms', min: 0, max: 1, step: 0.05, value: state.q,
      format: function (v) { return Math.round(100 * v) + '%'; }, onInput: function (v) { state.q = v; draw(); }
    });
    ui.slider(f.controls, {
      label: 'Their yield', min: 0.3, max: 0.9, step: 0.05, value: state.y,
      format: function (v) { return Math.round(100 * v) + '%'; }, onInput: function (v) { state.y = v; draw(); }
    });
    ui.slider(f.controls, {
      label: 'Production target', min: 0.2, max: 0.9, step: 0.05, value: state.T,
      format: function (v) { return Math.round(100 * v) + '%'; }, onInput: function (v) { state.T = v; draw(); }
    });

    function pc(v) { return Math.round(100 * v) + '%'; }

    function draw() {
      var a = allocate(state.T, state.y, state.q, bInt);
      var P = svg.plot(f.stage, {
        x: [0, 1], y: [0, 1], aspect: 0.55, maxHeight: 280,
        xLabel: 'Yield, as a share of intensive farming', yLabel: 'Wildlife kept',
        xTickFormat: pc, yTickFormat: pc,
        label: 'Three land uses placed by yield and wildlife, with the straight line from natural land to intensive farming'
      });
      svg.el('line', { x1: P.sx(0), y1: P.sy(1), x2: P.sx(1), y2: P.sy(bInt), stroke: C.ink2, 'stroke-width': 1.4, 'stroke-dasharray': '6 4' }, P.g);
      var pts = [
        { x: 1, y: bInt, c: COL.intensive, t: 'intensive' },
        { x: state.y, y: state.q, c: COL.shared, t: 'wildlife-friendly' },
        { x: 0, y: 1, c: COL.natural, t: 'natural' }
      ];
      pts.forEach(function (p) {
        svg.el('circle', { cx: P.sx(p.x), cy: P.sy(p.y), r: 8, fill: p.c, stroke: C.ink, 'stroke-width': 1.5 }, P.g);
        var right = p.x < 0.75;
        svg.label(P.g, P.sx(p.x) + (right ? 12 : -12), P.sy(p.y) + (p.y > 0.9 ? 16 : -10), p.t, { 'text-anchor': right ? 'start' : 'end' });
      });
      var onLine = line(state.y, bInt);
      svg.el('line', { x1: P.sx(state.y), x2: P.sx(state.y), y1: P.sy(Math.min(state.q, onLine)), y2: P.sy(Math.max(state.q, onLine)),
        stroke: C.ink2, 'stroke-width': 1, 'stroke-dasharray': '2 3' }, P.g);

      // the best mix as one stacked bar
      var W = Math.max(260, Math.floor(bars.clientWidth || 600));
      var host = bars.querySelector('svg') || svg.el('svg', { role: 'img' }, bars);
      svg.clear(host);
      host.setAttribute('viewBox', '0 0 ' + W + ' 46'); host.setAttribute('width', W); host.setAttribute('height', 46);
      host.setAttribute('aria-label', 'The best mix: ' + pc(a.intensive) + ' intensive, ' + pc(a.shared) + ' wildlife-friendly, ' + pc(a.natural) + ' natural');
      var x = 0;
      [['intensive', a.intensive], ['shared', a.shared], ['natural', a.natural]].forEach(function (part) {
        var w = part[1] * (W - 2);
        if (w > 0.5) {
          svg.el('rect', { x: 1 + x, y: 4, width: w, height: 26, fill: COL[part[0]], stroke: '#17231d', 'stroke-width': 1 }, host);
          if (w > 44) svg.el('text', { x: 1 + x + w / 2, y: 22, 'text-anchor': 'middle', 'font-size': 12.5, fill: part[0] === 'intensive' ? '#fcfcfb' : '#17231d' }, host, pc(part[1]));
        }
        x += w;
      });
      svg.el('text', { x: 1, y: 43, 'font-size': 11.5, fill: C.muted }, host, W < 430 ? 'Best mix: intensive (left) to natural (right)' : 'The best use of the landscape, from intensive (left) to natural (right)');

      wildOut.textContent = pc(a.wildlife);
      var kind = a.shared < 1e-9 ? 'Sparing' : (a.intensive < 1e-9 && a.natural < 1e-9 ? 'All shared' : (a.intensive < 1e-9 ? 'Sharing, with natural land' : 'Sharing, with intensive land'));
      mixOut.textContent = kind;
      var above = state.q > onLine + 1e-9;
      var text = 'Wildlife-friendly farming keeps ' + pc(state.q) + ' of the wildlife at ' + pc(state.y) + ' of the yield. Producing the same amount by sparing (some land intensive, the rest natural) would keep ' +
        pc(onLine) + '. ';
      text += above ? 'It is above the line, so sharing the land keeps more wildlife.' : (Math.abs(state.q - onLine) < 1e-9 ? 'It is on the line, so the two tie.' : 'It is below the line, so sparing keeps more wildlife.');
      text += ' With a target of ' + pc(state.T) + ', the best mix keeps ' + pc(a.wildlife) + ' of the wildlife.';
      f.status.textContent = text;
    }
    ui.onResize(f.stage, draw);
  };
})();
