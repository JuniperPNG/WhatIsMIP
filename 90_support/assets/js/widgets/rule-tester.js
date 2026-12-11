/* =================================================================================================
   rule-tester.js — five re-planning rules, each run in the same sixty simulated worlds
   =================================================================================================
   Module C12. Module C4's restoration programme was run sixty times under each of four conditions
   (monitoring that never or sometimes misreads an outcome; crews that reach every planned site or
   70% of them), with five rules in each world: plan once, re-plan when the expected shortfall
   exceeds 10%, 5% or 2%, and re-plan every year. The figure shows each rule's gain over planning
   once: the mean with two standard errors, and the mean of the worst tenth of worlds.
   Data: the raw rows of 90_support/data/sim/c12_rules.csv (90_support/R/simulations/c12_rules.R),
   embedded by the page. The arithmetic is summarise(), checked by 90_support/tests/test_widgets.js
   against 90_support/R/simulations/c12_summary.R.
   Colour: mean gain = teal green dot; worst tenth = dark violet diamond.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  /**
   * rows: { world, misread, carried_out, rule, tolerance, earned, replans } as in c12_rules.csv.
   * Returns, for each (misread, carried_out, rule id), the mean gain over the fixed rule in the same
   * world and condition, its standard error, the mean of the worst tenth of gains, and mean re-plans.
   */
  function summarise(rows) {
    function id(r) { return r.rule === 'trigger' ? 'trigger_' + r.tolerance : r.rule; }
    var fixed = {};
    rows.forEach(function (r) { if (r.rule === 'fixed') fixed[r.world + '|' + r.misread + '|' + r.carried_out] = r.earned; });
    var groups = {};
    rows.forEach(function (r) {
      var key = r.misread + '|' + r.carried_out + '|' + id(r);
      if (!groups[key]) groups[key] = { misread: r.misread, carried_out: r.carried_out, rule: id(r), gains: [], replans: [] };
      groups[key].gains.push(r.earned - fixed[r.world + '|' + r.misread + '|' + r.carried_out]);
      groups[key].replans.push(r.replans);
    });
    return Object.keys(groups).map(function (k) {
      var g = groups[k], n = g.gains.length;
      var mean = g.gains.reduce(function (a, b) { return a + b; }, 0) / n;
      var v = g.gains.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / (n - 1);
      var sorted = g.gains.slice().sort(function (a, b) { return a - b; });
      var t = Math.ceil(0.1 * n), worst = 0;
      for (var i = 0; i < t; i++) worst += sorted[i];
      return { misread: g.misread, carried_out: g.carried_out, rule: g.rule, mean_gain: mean, se: Math.sqrt(v / n),
               worst_tenth: worst / t, replans: g.replans.reduce(function (a, b) { return a + b; }, 0) / n, worlds: n };
    });
  }
  MIP.ruleTester = { summarise: summarise };

  // ==== the figure ===============================================================================

  var NAMES = { 'fixed': 'Plan once', 'trigger_0.1': 'Re-plan if 10% short', 'trigger_0.05': 'Re-plan if 5% short', 'trigger_0.02': 'Re-plan if 2% short', 'yearly': 'Re-plan every year' };
  var ORDER = ['fixed', 'trigger_0.1', 'trigger_0.05', 'trigger_0.02', 'yearly'];

  MIP.widgets['rule-tester'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.rows) throw new Error('rule-tester: no data');
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var table = summarise(d.rows);
    var state = { misread: 0, carried: 1 };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Which re-planning rule?',
      sub: 'Each rule ran in the same sixty simulated worlds. Choose how good the monitoring is and how much of each year’s plan gets done, and compare each rule with planning once.'
    });
    ui.legend(el, [
      { color: '#22a884', label: 'Mean gain over planning once (with two standard errors)', kind: 'dot' },
      { color: '#440154', label: 'Mean gain in the worst tenth of worlds', border: '1px solid #17231d' }
    ]);
    el.insertBefore(el.lastChild, f.controls);
    ui.segmented(f.controls, [{ value: 0, label: 'Monitoring always right' }, { value: 0.2, label: 'Misreads 1 in 5' }], 0,
      function (v) { state.misread = v; draw(); }, 'Monitoring');
    ui.segmented(f.controls, [{ value: 1, label: 'Every planned site done' }, { value: 0.7, label: '70% done' }], 1,
      function (v) { state.carried = v; draw(); }, 'Follow-through');

    function rowsNow() {
      return ORDER.map(function (r) {
        return table.filter(function (t) { return t.rule === r && Math.abs(t.misread - state.misread) < 1e-9 && Math.abs(t.carried_out - state.carried) < 1e-9; })[0];
      });
    }

    function draw() {
      var rs = rowsNow();
      var lo = Math.min(-50, Math.floor(Math.min.apply(null, rs.map(function (r) { return Math.min(r.worst_tenth, r.mean_gain - 2 * r.se); })) / 10) * 10);
      var hi = Math.max(60, Math.ceil(Math.max.apply(null, rs.map(function (r) { return r.mean_gain + 2 * r.se; })) / 10) * 10);
      var narrow = (f.stage.clientWidth || 600) < 480;
      var P = svg.plot(f.stage, {
        x: [lo, hi], y: [0, ORDER.length], aspect: narrow ? 0.8 : 0.45, maxHeight: 300, yTicks: [],
        margin: { left: narrow ? 118 : 170, bottom: 44 }, xLabel: narrow ? 'Gain over planning once' : 'Gain over planning once (benefit-years)',
        xTickFormat: function (v) { return String(Math.round(v)); },
        label: 'For each rule, its mean gain over planning once and its gain in the worst tenth of worlds'
      });
      svg.el('line', { x1: P.sx(0), x2: P.sx(0), y1: P.sy(0), y2: P.sy(ORDER.length), stroke: C.ink2, 'stroke-width': 1.2 }, P.g);
      var best = null;
      rs.forEach(function (r, i) {
        var y = P.sy(ORDER.length - i - 0.5);
        if (r.rule !== 'fixed' && (!best || r.mean_gain > best.mean_gain)) best = r;
        svg.label(P.g, P.sx(lo) - 8, y + 4, narrow ? NAMES[r.rule].replace('Re-plan ', '').replace('if ', '') : NAMES[r.rule], { 'text-anchor': 'end' });
        svg.el('line', { x1: P.sx(r.mean_gain - 2 * r.se), x2: P.sx(r.mean_gain + 2 * r.se), y1: y, y2: y, stroke: '#22a884', 'stroke-width': 2 }, P.g);
        svg.el('circle', { cx: P.sx(r.mean_gain), cy: y, r: 6.5, fill: '#22a884', stroke: C.ink, 'stroke-width': 1.2 }, P.g);
        var dx = P.sx(r.worst_tenth);
        svg.el('polygon', { points: [dx + ',' + (y - 7), (dx + 7) + ',' + y, dx + ',' + (y + 7), (dx - 7) + ',' + y].join(' '), fill: '#440154', stroke: C.ink, 'stroke-width': 1 }, P.g);
      });
      f.status.textContent = 'Here the best rule is “' + NAMES[best.rule].toLowerCase() + '”, which earns ' + best.mean_gain.toFixed(1) +
        ' more benefit-years than planning once on average, changing the plan ' + best.replans.toFixed(1) + ' times in six years. In its worst tenth of worlds it does ' +
        (best.worst_tenth < 0 ? Math.abs(best.worst_tenth).toFixed(1) + ' worse than planning once.' : best.worst_tenth.toFixed(1) + ' better than planning once.');
    }
    ui.onResize(f.stage, draw);
  };
})();
