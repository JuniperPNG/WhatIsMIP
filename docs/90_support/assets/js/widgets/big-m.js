/* =================================================================================================
   big-m.js — a switch written with a large constant, and what a careless constant costs
   =================================================================================================
   Module B7. x = hectares planted (any amount up to 10). y = 1 if a nursery is built, else 0.
   Planting needs the nursery:  x <= M * y.  The slider changes M. The true allowed plans never
   change (the origin, and the line y = 1). The relaxed region and its ceiling do.
   Numbers come from MIP.lp2d, tested against HiGHS for M = 10, 20, 50, 100 and 200.
   Colour (viridis): teal = the relaxed region, indigo = its best point, yellow-green = real plans.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var lp = MIP.lp2d;
  var svg = MIP.svg;
  var ui = MIP.ui;

  MIP.widgets['big-m'] = function (el, options) {
    var base = MIP.data.instances[options.instance || 'nursery_bigm'];
    if (!base) throw new Error('big-m: unknown instance');
    var C = svg.colours();
    var box = base.box;
    var fmt = ui.fmt;
    var steps = [10, 12, 15, 20, 30, 50, 100, 200];
    var state = { i: 0 };
    var truth = lp.solveMixed(base, base.types, box);
    var land = base.cons.filter(function (k) { return k.id === 'land'; })[0].b;

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'One switch, written with a constant M',
      sub: 'The real plans are fixed: do nothing, or build the nursery and plant up to ' + land + ' hectares. Change M and watch what the relaxation is allowed to do.'
    });
    var stats = ui.el('div', { class: 'mip-w-stats' });
    el.insertBefore(stats, f.controls);
    function stat(label) {
      var d = ui.el('div', null, stats);
      ui.el('span', { class: 'mip-w-stat-label' }, d, label);
      return ui.el('span', { class: 'mip-w-stat-value' }, d, '');
    }
    var ceilOut = stat('Ceiling from the relaxation');
    var trueOut = stat('True best value');
    ui.legend(el, [
      { color: C.regionWash, label: 'Relaxed region', border: '1px solid ' + C.region },
      { color: C.goal, label: 'Best point of the relaxation', kind: 'dot' },
      { color: C.whole, label: 'Real plans', kind: 'dot' }
    ]);
    el.insertBefore(el.lastChild, f.controls);
    ui.slider(f.controls, {
      label: 'M', min: 0, max: steps.length - 1, step: 1, value: 0,
      format: function (i) { return String(steps[i]); },
      onInput: function (i) { state.i = i; draw(); }
    });

    function draw() {
      var M = steps[state.i];
      var prob = lp.withCoef(base, base.bigm.cons, [1, -M]);
      var sol = lp.solve(prob);
      var P = svg.plot(f.stage, {
        x: [0, box[0]], y: [0, box[1]], aspect: 0.46, maxHeight: 300,
        xLabel: base.vars[0].label, yLabel: base.vars[1].label,
        yTicks: [0, 0.25, 0.5, 0.75, 1], label: 'The relaxed region for M = ' + M
      });
      var g = P.g;
      svg.region(P, prob, box, { labels: false });
      var seg = svg.segmentInBox([1, -M], 0, box);
      if (seg) svg.label(g, P.sx(Math.min(land, seg[1][0] > seg[0][0] ? seg[1][0] : seg[0][0]) * 0.55), P.sy((land * 0.55) / M) + 16, 'x = ' + M + ' y');
      // the real plans: the origin, and the whole line y = 1 from x = 0 to the land limit
      svg.el('line', { x1: P.sx(0), y1: P.sy(1), x2: P.sx(land), y2: P.sy(1), stroke: C.ink, 'stroke-width': 7, 'stroke-linecap': 'butt' }, g);
      svg.el('line', { x1: P.sx(0), y1: P.sy(1), x2: P.sx(land), y2: P.sy(1), stroke: C.whole, 'stroke-width': 4, 'stroke-linecap': 'butt' }, g);
      svg.el('circle', { cx: P.sx(0), cy: P.sy(0), r: 6, fill: C.whole, stroke: C.ink, 'stroke-width': 1 }, g);
      svg.label(g, P.sx(land * 0.5), P.sy(1) - 9, 'built: plant anything up to ' + land + ' ha', { 'text-anchor': 'middle' });
      svg.label(g, P.sx(0) + 10, P.sy(0) - 8, 'not built: plant nothing');
      svg.el('circle', { cx: P.sx(sol.x), cy: P.sy(sol.y), r: 7, fill: C.goal, stroke: C.surface, 'stroke-width': 2 }, g);
      if (sol.x > 0) svg.label(g, P.sx(sol.x) - 10, P.sy(sol.y) + 17, 'plant ' + fmt(sol.x) + ', build ' + fmt(sol.y, 3), { 'text-anchor': 'end', 'font-weight': 700 });

      ceilOut.textContent = fmt(sol.value, 2);
      trueOut.textContent = fmt(truth.value, 2);
      var text;
      if (sol.value - truth.value < 1e-9) {
        text = 'M = ' + M + ' is the smallest value that is still correct, because at most ' + land + ' hectares can be planted. The relaxed region is as small as it can be, and its best value, ' +
          fmt(sol.value) + ', equals the true best. The solver has nothing to search for.';
      } else {
        text = 'With M = ' + M + ' the relaxation may build ' + fmt(sol.y, 3) + ' of a nursery and still plant all ' + fmt(sol.x) + ' hectares: 3 × ' + fmt(sol.x) + ' − 40 × ' + fmt(sol.y, 3) +
          ' = ' + fmt(sol.value, 2) + '. No real plan is worth more than ' + fmt(truth.value) + '. The ceiling is too high by ' + fmt(sol.value - truth.value, 2) +
          ', and every bit of that must be removed by branching. The model is still correct. It is just weak.';
      }
      f.status.textContent = text;
    }
    ui.onResize(f.stage, draw);
  };
})();
