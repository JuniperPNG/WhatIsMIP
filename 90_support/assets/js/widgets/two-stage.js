/* =================================================================================================
   two-stage.js — plant now, replant later: one plan for three possible years
   =================================================================================================
   Module B13. D hectares of new forest must establish. Planting now costs c1 a hectare, and the
   share that establishes depends on the year: dry, normal or wet. Next year any shortfall is
   replanted at c2 a hectare, which always establishes. The figure compares three ways to choose
   how much to plant now: for the average year (EV), across the three years (the stochastic
   programme, RP), and with foresight of the year (WS, impossible but a useful bound). From these:
   the value of the stochastic solution, VSS = EEV - RP, and of perfect information, EVPI = RP - WS.
   The arithmetic is twoStage(), checked by 90_support/tests/test_widgets.js against HiGHS
   (90_support/R/simulations/b13_two_stage.R).
   Colour: EV plan = dark violet, stochastic plan = teal green, foresight = light yellow-green.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  /** Expected cost of planting x now: c1 x plus, in each year, replanting what fell short. */
  function expectedCost(x, D, c1, c2, s, p) {
    var e = c1 * x;
    for (var k = 0; k < s.length; k++) e += p[k] * c2 * Math.max(0, D - s[k] * x);
    return e;
  }

  /**
   * The expected cost is a sum of straight pieces in x, bending only where one year's planting
   * becomes exactly enough (x = D / s_k), so the best x is 0 or one of those points.
   */
  function twoStage(D, c1, c2, s, p) {
    var candidates = [0];
    s.forEach(function (r) { candidates.push(D / r); });
    var best = null;
    candidates.forEach(function (x) {
      var c = expectedCost(x, D, c1, c2, s, p);
      if (!best || c < best.cost - 1e-12) best = { x: x, cost: c };
    });
    var mean = 0;
    for (var k = 0; k < s.length; k++) mean += p[k] * s[k];
    var xEv = D / mean;
    var eev = expectedCost(xEv, D, c1, c2, s, p);
    var ws = 0;
    for (var j = 0; j < s.length; j++) ws += p[j] * Math.min(c1 * D / s[j], c2 * D);   // knowing the year: plant just enough now, or wait
    return { xRp: best.x, rp: best.cost, xEv: xEv, eev: eev, ws: ws, vss: eev - best.cost, evpi: best.cost - ws };
  }
  MIP.twoStage = { solve: twoStage, expectedCost: expectedCost };

  // ==== the figure ===============================================================================

  MIP.widgets['two-stage'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.s) throw new Error('two-stage: no data');
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var state = { pDry: d.p_dry || 0.3, c2: d.c2 || 2 };
    var COL = { ev: '#440154', rp: '#22a884', ws: '#bddf26' };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'How much to plant now?',
      sub: 'One hundred hectares of forest must establish. Planting now is cheap but uncertain; replanting next year is dearer but sure. Move the chance of a dry year and the price of replanting.'
    });
    var stats = ui.el('div', { class: 'mip-w-stats' });
    el.insertBefore(stats, f.controls);
    function stat(label) {
      var box = ui.el('div', null, stats);
      ui.el('span', { class: 'mip-w-stat-label' }, box, label);
      return ui.el('span', { class: 'mip-w-stat-value' }, box, '');
    }
    var vssOut = stat('Value of the stochastic solution');
    var evpiOut = stat('Value of perfect information');
    ui.legend(el, [
      { color: COL.ev, label: 'Plan for the average year', border: '1px solid #17231d' },
      { color: COL.rp, label: 'Plan across the three years', border: '1px solid #17231d' },
      { color: COL.ws, label: 'Foresight of the year', border: '1px solid #17231d' }
    ]);
    el.insertBefore(el.lastChild, f.controls);

    ui.slider(f.controls, {
      label: 'Chance of a dry year', min: 0.1, max: 0.5, step: 0.05, value: state.pDry,
      format: function (v) { return Math.round(100 * v) + '%'; }, onInput: function (v) { state.pDry = v; draw(); }
    });
    ui.slider(f.controls, {
      label: 'Replanting cost, against planting now', min: 1.25, max: 5, step: 0.25, value: state.c2,
      format: function (v) { return v.toFixed(2) + '×'; }, onInput: function (v) { state.c2 = v; draw(); }
    });

    function draw() {
      var p = [state.pDry, (1 - state.pDry) * 0.6, (1 - state.pDry) * 0.4];
      var r = twoStage(d.D, d.c1, state.c2, d.s, p);
      var xmax = 1.15 * d.D / d.s[0];
      var top = Math.max(expectedCost(0, d.D, d.c1, state.c2, d.s, p), expectedCost(xmax, d.D, d.c1, state.c2, d.s, p));
      var P = svg.plot(f.stage, {
        x: [0, xmax], y: [0, top * 1.05], aspect: 0.5, maxHeight: 280,
        xLabel: 'Hectares planted now', yLabel: 'Expected cost',
        xTickFormat: function (v) { return String(Math.round(v)); }, yTickFormat: function (v) { return String(Math.round(v)); },
        label: 'The expected cost of every amount planted now, with the three plans marked'
      });
      var pts = [];
      for (var i = 0; i <= 120; i++) { var x = xmax * i / 120; pts.push(P.sx(x) + ',' + P.sy(expectedCost(x, d.D, d.c1, state.c2, d.s, p))); }
      svg.el('polyline', { points: pts.join(' '), fill: 'none', stroke: C.ink2, 'stroke-width': 2 }, P.g);
      svg.el('line', { x1: P.sx(0), x2: P.sx(xmax), y1: P.sy(r.ws), y2: P.sy(r.ws), stroke: COL.ws, 'stroke-width': 3 }, P.g);
      svg.label(P.g, P.sx(xmax) - 4, P.sy(r.ws) + 15, 'foresight', { 'text-anchor': 'end' });
      [[r.xEv, r.eev, COL.ev], [r.xRp, r.rp, COL.rp]].forEach(function (m) {
        svg.el('line', { x1: P.sx(m[0]), x2: P.sx(m[0]), y1: P.sy(0), y2: P.sy(m[1]), stroke: m[2], 'stroke-width': 1.2, 'stroke-dasharray': '3 3' }, P.g);
        svg.el('circle', { cx: P.sx(m[0]), cy: P.sy(m[1]), r: 7, fill: m[2], stroke: C.ink, 'stroke-width': 1.5 }, P.g);
      });
      vssOut.textContent = r.vss.toFixed(1);
      evpiOut.textContent = r.evpi.toFixed(1);
      var text = 'Planning for the average year plants ' + Math.round(r.xEv) + ' hectares and expects to pay ' + r.eev.toFixed(1) +
        '. Planning across the three years plants ' + Math.round(r.xRp) + ' and expects ' + r.rp.toFixed(1) + '. ';
      text += r.vss > 1e-9 ? 'Modelling the uncertainty saves ' + r.vss.toFixed(1) + '. ' : 'Here modelling the uncertainty saves nothing. ';
      text += 'Knowing the year in advance would save a further ' + r.evpi.toFixed(1) + ': that is the most any forecast could be worth.';
      f.status.textContent = text;
    }
    ui.onResize(f.stage, draw);
  };
})();
