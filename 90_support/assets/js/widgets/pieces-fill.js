/* =================================================================================================
   pieces-fill.js — straight pieces for a curve, and the order in which a solver fills them
   =================================================================================================
   Module B11. A benefit curve over 0 to 100 hectares is replaced by n straight pieces of equal
   width. A linear model allocates the hectares to the pieces, each paying its own slope. A
   maximising solver fills the steepest pieces first. For a curve that levels off (species and
   area) the steepest pieces are the first ones, so this is the same as filling from the left. For
   a curve that kicks in late (a population that needs a minimum area) the steepest pieces are in
   the middle: the model claims benefit that the hectares cannot deliver, unless whole-number
   "order" variables force the pieces to be filled from the left. Pure functions are exported as
   MIP.pieces for 90_support/tests/test_widgets.js.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic =============================================================================

  function logistic(a) { return 1 / (1 + Math.exp(-(a - 55) / 7)); }

  /** Benefit of a hectares, 0 to 100, scaled so both curves run from 0 to 100.
   *  'levels': species and area, benefit proportional to area to the power 0.3.
   *  'late'  : an S-shaped curve, near nothing below about 35 ha, most of it between 40 and 70 ha. */
  function curve(kind, a) {
    if (kind === 'late') return 100 * (logistic(a) - logistic(0)) / (logistic(100) - logistic(0));
    return 100 * Math.pow(Math.max(0, a) / 100, 0.3);
  }

  function pieces(kind, n) {
    var w = 100 / n;
    var slopes = [];
    for (var k = 0; k < n; k += 1) slopes.push((curve(kind, (k + 1) * w) - curve(kind, k * w)) / w);
    return { w: w, slopes: slopes };
  }

  /** How a maximising linear model spends `amount` hectares on the pieces: in order from the left, or
   *  (with no order variables) steepest first. Returns the benefit it claims and the hectares per piece. */
  function fillDetail(kind, n, amount, inOrder) {
    var p = pieces(kind, n);
    var order = p.slopes.map(function (v, k) { return k; });
    if (!inOrder) order.sort(function (a, b) { return p.slopes[b] - p.slopes[a] || a - b; });
    var left = Math.max(0, Math.min(100, amount));
    var used = p.slopes.map(function () { return 0; });
    var total = 0;
    order.forEach(function (k) {
      var take = Math.min(p.w, left);
      used[k] = take;
      total += take * p.slopes[k];
      left -= take;
    });
    return { total: total, used: used, w: p.w, slopes: p.slopes };
  }
  function fill(kind, n, amount, inOrder) { return fillDetail(kind, n, amount, inOrder).total; }

  /** The largest gap between the curve and its pieces (filled in order), over 0 to 100 ha. */
  function maxGap(kind, n) {
    var m = 0;
    for (var a = 0; a <= 100; a += 0.25) m = Math.max(m, Math.abs(curve(kind, a) - fill(kind, n, a, true)));
    return m;
  }

  MIP.pieces = { curve: curve, pieces: pieces, fill: fill, fillDetail: fillDetail, maxGap: maxGap };

  // ==== the figure ================================================================================

  MIP.widgets = MIP.widgets || {};
  MIP.widgets['pieces-fill'] = function (el) {
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var fmt = ui.fmt;
    var state = { kind: 'levels', n: 4, area: 20, ordered: false };
    var names = { levels: 'species and area (levels off)', late: 'a viable population (kicks in late)' };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Straight pieces for a curve',
      sub: 'The curve is the true benefit of protecting a number of hectares. A linear model sees only the straight pieces, and a maximising solver spends its hectares on the steepest pieces first.'
    });
    var legendHolder = ui.el('div');
    f.controls.parentNode.insertBefore(legendHolder, f.controls);
    ui.legend(legendHolder, [
      { label: 'True benefit', color: C.goal, kind: 'line' },
      { label: 'The straight pieces the model sees', color: C.ink2, kind: 'line', dash: true },
      { label: 'Pieces the model has filled', color: C.region, kind: 'line' },
      { label: 'Benefit the model claims', color: C.goal }
    ]);
    ui.segmented(f.controls, [{ label: 'Levels off', value: 'levels' }, { label: 'Kicks in late', value: 'late' }], 'levels',
      function (v) { state.kind = v; draw(); }, 'Shape of the benefit curve');
    ui.slider(f.controls, { label: 'Straight pieces', min: 1, max: 16, step: 1, value: state.n, onInput: function (v) { state.n = v; draw(); } });
    ui.slider(f.controls, { label: 'Hectares protected', min: 0, max: 100, step: 1, value: state.area, onInput: function (v) { state.area = v; draw(); } });
    var lab = ui.el('label', null, f.controls);
    var box = ui.el('input', { type: 'checkbox' }, lab);
    ui.el('span', null, lab, 'Order variables: fill the pieces from the left');
    box.addEventListener('change', function () { state.ordered = box.checked; draw(); });

    function draw() {
      var kind = state.kind;
      var det = fillDetail(kind, state.n, state.area, state.ordered);
      var P = svg.plot(f.stage, { x: [0, 100], y: [0, 105], aspect: 0.6, maxHeight: 340,
        xLabel: 'Hectares protected', yLabel: 'Benefit', label: 'A benefit curve and the straight pieces a linear model uses for it' });
      var g = P.g;
      var pts = [];
      for (var a = 0; a <= 100; a += 0.5) pts.push(P.sx(a).toFixed(1) + ' ' + P.sy(curve(kind, a)).toFixed(1));
      svg.el('path', { d: 'M' + pts.join(' L'), fill: 'none', stroke: C.goal, 'stroke-width': 2.4 }, g);
      var w = det.w;
      var chord = [];
      for (var k = 0; k <= state.n; k += 1) chord.push(P.sx(k * w).toFixed(1) + ' ' + P.sy(curve(kind, k * w)).toFixed(1));
      svg.el('path', { d: 'M' + chord.join(' L'), fill: 'none', stroke: C.ink2, 'stroke-width': 1.4, 'stroke-dasharray': '4 4' }, g);
      det.used.forEach(function (u, k) {
        if (u <= 1e-9) return;
        var x0 = k * w;
        var y0 = curve(kind, x0);
        svg.el('line', { x1: P.sx(x0), y1: P.sy(y0), x2: P.sx(x0 + u), y2: P.sy(y0 + u * det.slopes[k]),
          stroke: C.region, 'stroke-width': 6, 'stroke-linecap': 'butt', opacity: 0.85 }, g);
      });
      for (var j = 0; j <= state.n; j += 1) svg.el('circle', { cx: P.sx(j * w), cy: P.sy(curve(kind, j * w)), r: 2.6, fill: C.ink2 }, g);
      var trueV = curve(kind, state.area);
      svg.el('line', { x1: P.sx(state.area), y1: P.sy(0), x2: P.sx(state.area), y2: P.sy(105), stroke: C.axis, 'stroke-width': 1 }, g);
      svg.el('circle', { cx: P.sx(state.area), cy: P.sy(trueV), r: 5, fill: C.surface, stroke: C.goal, 'stroke-width': 2 }, g);
      svg.el('rect', { x: P.sx(state.area) - 6, y: P.sy(det.total) - 6, width: 12, height: 12, fill: C.goal, stroke: C.surface, 'stroke-width': 1.5 }, g);

      var gap = maxGap(kind, state.n);
      var claimed = det.total;
      var text = 'Benefit of ' + names[kind] + ', with ' + state.n + ' straight piece' + (state.n === 1 ? '' : 's') + '. ' +
        'In order, the pieces are never more than ' + fmt(gap, 1) + ' below the curve. ' +
        'For ' + state.area + ' ha the model claims ' + fmt(claimed, 1) + ' (square) and the curve gives ' + fmt(trueV, 1) + ' (circle). ';
      if (kind === 'levels') {
        text += 'Each piece is less steep than the one before, so filling the steepest first is filling from the left: no order variables are needed.';
      } else if (!state.ordered && claimed > trueV + 0.5) {
        text += 'The steepest pieces are in the middle, and the model has filled them first: it claims a benefit these hectares cannot deliver. Tick "Order variables" to stop it.';
      } else if (state.ordered) {
        text += 'Order variables force the pieces to be filled from the left. Each needs one whole-number variable, so the model is now a MIP.';
      } else {
        text += 'For this many hectares the steep pieces have not been reached, so the order does not matter yet.';
      }
      f.status.textContent = text;
    }
    ui.onResize(f.stage, draw);
  };
})();
