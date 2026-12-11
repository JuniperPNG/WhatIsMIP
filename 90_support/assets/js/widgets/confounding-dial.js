/* =================================================================================================
   confounding-dial.js — how a hidden common cause makes a correlation promise the wrong effect
   =================================================================================================
   Module C13. Farms differ in elevation Z. Higher farms keep more forest nearby (X = a Z + U), and
   elevation itself lowers berry borer infestation (Y = b X + g Z + E, with g below zero). The true
   effect of forest is b. Comparing farms with more and less forest, without elevation, gives the
   slope b + g a / (a^2 + s^2), where s is the spread of forest that elevation does not explain.
   With elevation in the model the slope is b again. An experiment that assigns forest at random
   sets a = 0. The figure shows the true effect beside the estimate the chosen design reports.
   The arithmetic is in slopes(), checked by 90_support/tests/test_widgets.js against the page's R.
   Colour: the true effect is the course's "what we want" colour; estimates are viridis greens.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  /**
   * b  true effect of forest on infestation (negative: forest lowers it)
   * a  how much forest cover rises with one unit of elevation
   * g  how much infestation changes with one unit of elevation, forest held fixed (negative)
   * s  the spread of forest cover that elevation does not explain
   * Returns the slope from comparing farms without elevation (naive), with it (adjusted), and the
   * share of the naive slope that is the true effect.
   */
  function slopes(b, a, g, s) {
    var naive = b + g * a / (a * a + s * s);
    return { truth: b, naive: naive, adjusted: b, bias: naive - b, ratio: b === 0 ? NaN : naive / b };
  }
  MIP.confound = { slopes: slopes };

  // ==== the figure ===============================================================================

  MIP.widgets['confounding-dial'] = function (el, options) {
    var d = options.payload;
    if (!d || d.b === undefined) throw new Error('confounding-dial: no data');
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var state = { a: d.a, g: d.g, mode: 'compare' };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'What comparing farms says about forest',
      sub: 'The true effect of forest is fixed. Move the sliders to change how elevation ties forest and infestation together, and choose how the effect is estimated.'
    });
    var stats = ui.el('div', { class: 'mip-w-stats' });
    el.insertBefore(stats, f.controls);
    function stat(label) {
      var box = ui.el('div', null, stats);
      ui.el('span', { class: 'mip-w-stat-label' }, box, label);
      return ui.el('span', { class: 'mip-w-stat-value' }, box, '');
    }
    var reportedOut = stat('Effect the estimate reports');
    var timesOut = stat('Times the true effect');

    ui.slider(f.controls, {
      label: 'Forest cover gained per step of elevation', min: 0, max: 0.2, step: 0.01, value: d.a,
      format: function (v) { return '+' + Math.round(100 * v) + ' points'; },
      onInput: function (v) { state.a = v; draw(); }
    });
    ui.slider(f.controls, {
      label: 'Infestation lost per step of elevation', min: 0, max: 0.1, step: 0.005, value: -d.g,
      format: function (v) { return '−' + (100 * v).toFixed(1) + ' points'; },
      onInput: function (v) { state.g = -v; draw(); }
    });
    ui.segmented(f.controls, [
      { value: 'compare', label: 'Compare farms' },
      { value: 'adjust', label: 'Compare, with elevation' },
      { value: 'experiment', label: 'Experiment' }
    ], state.mode, function (v) { state.mode = v; draw(); }, 'How the effect is estimated');

    function pts(v) { return (v <= 0 ? '−' : '+') + Math.abs(100 * v).toFixed(1); }

    function draw() {
      var a = state.mode === 'experiment' ? 0 : state.a;
      var r = slopes(d.b, a, state.g, d.s);
      var est = state.mode === 'adjust' ? r.adjusted : r.naive;
      var narrow = (f.stage.clientWidth || 600) < 480;
      var rows = [
        { label: 'True effect', v: d.b, fill: C.goal },
        { label: state.mode === 'experiment' ? 'Experiment' : (state.mode === 'adjust' ? (narrow ? 'With elevation' : 'Comparison, with elevation') : (narrow ? 'Comparison' : 'Comparison of farms')), v: est, fill: C.region }
      ];
      var top = Math.max(50, Math.ceil(100 * Math.max(Math.abs(d.b), Math.abs(r.naive)) / 10) * 10);
      var P = svg.plot(f.stage, {
        x: [0, top], y: [0, 2], aspect: narrow ? 0.5 : 0.3, maxHeight: 170, yTicks: [], margin: { left: narrow ? 104 : 170, bottom: 44 },
        xLabel: narrow ? 'Points of infestation removed' : 'Infestation lowered by forest (percentage points per unit of forest)',
        xTickFormat: function (v) { return String(v); },
        label: 'Two bars: the true effect of forest, and the effect the chosen estimate reports'
      });
      rows.forEach(function (row, i) {
        var y0 = 2 - i - 0.78, y1 = 2 - i - 0.22;
        svg.el('rect', { x: P.sx(0), y: P.sy(y1), width: Math.max(1, P.sx(100 * Math.abs(row.v)) - P.sx(0)), height: P.sy(y0) - P.sy(y1),
          fill: row.fill, stroke: C.ink, 'stroke-width': 0.8 }, P.g);
        svg.label(P.g, P.sx(0) - 8, P.sy((y0 + y1) / 2) + 4, row.label, { 'text-anchor': 'end' });
        svg.label(P.g, P.sx(100 * Math.abs(row.v)) + 6, P.sy((y0 + y1) / 2) + 4, pts(row.v));
      });
      var times = Math.abs(est / d.b);
      reportedOut.textContent = pts(est) + ' points';
      timesOut.textContent = times.toFixed(2) + '×';
      var text;
      if (state.mode === 'experiment') {
        text = 'Forest placed at random has nothing to do with elevation, so comparing plots with and without it reports the true effect, whatever the sliders say. That is what an experiment buys.';
      } else if (state.mode === 'adjust') {
        text = 'With elevation in the model, farms are compared at the same height, and the true effect comes back. This works only because the common cause was measured.';
      } else if (Math.abs(r.bias) < 1e-9) {
        text = 'With either slider at zero, elevation does not tie forest to infestation, and the plain comparison is right.';
      } else {
        text = 'Higher farms keep more forest and have less borer, for two separate reasons. The plain comparison credits forest with what elevation does, and reports ' +
          times.toFixed(2) + ' times the true effect. A plan that takes this number as the effect of forest will put forest where elevation, not forest, keeps the borer down.';
      }
      f.status.textContent = text;
    }
    ui.onResize(f.stage, draw);
  };
})();