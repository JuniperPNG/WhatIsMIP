/* =================================================================================================
   integer-lattice.js — the same picture as a linear programme, but only whole-number plans count
   =================================================================================================
   Module B4. Three steps: (1) relax the whole-number rule and solve the easy problem, (2) try to
   round the answer, (3) reveal the true best whole-number plan. Select any dot to see its value.
   Colour (viridis): teal = the relaxed region, indigo = the fractional optimum, yellow-green = whole-number plans.
   Every number comes from MIP.lp2d, which is tested against HiGHS.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var lp = MIP.lp2d;
  var svg = MIP.svg;
  var ui = MIP.ui;

  MIP.widgets['integer-lattice'] = function (el, options) {
    var prob = MIP.data.instances[options.instance || 'parcels_ip'];
    if (!prob) throw new Error('integer-lattice: unknown instance');
    var C = svg.colours();
    var box = prob.box;
    var fmt = ui.fmt;
    var relaxed = lp.solve(prob);
    var best = lp.solveInteger(prob, box);
    var points = lp.latticePoints(prob, box);
    var near = [];
    [Math.floor(relaxed.x), Math.ceil(relaxed.x)].forEach(function (x) {
      [Math.floor(relaxed.y), Math.ceil(relaxed.y)].forEach(function (y) {
        near.push({ x: x, y: y, ok: lp.feasible(prob, x, y), value: lp.objective(prob, x, y) });
      });
    });
    var nearest = { x: Math.round(relaxed.x), y: Math.round(relaxed.y) };
    var down = near.filter(function (p) { return p.x === Math.floor(relaxed.x) && p.y === Math.floor(relaxed.y); })[0];
    var state = { step: 1, picked: null };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Whole parcels only',
      sub: 'Each dot is a plan made of whole parcels. Work through the three steps, or select any dot to see what it is worth.'
    });
    ui.legend(el, [
      { color: C.regionWash, label: 'Allowed if fractions were possible', border: '1px solid ' + C.region },
      { color: C.goal, label: 'Best fractional plan', kind: 'dot' },
      { color: C.whole, label: 'Allowed whole-number plan', kind: 'dot' }
    ]);
    el.insertBefore(el.lastChild, f.controls);
    ui.segmented(f.controls, [
      { value: 1, label: '1. Relax' },
      { value: 2, label: '2. Round' },
      { value: 3, label: '3. Best whole plan' }
    ], state.step, function (v) { state.step = v; state.picked = null; draw(); }, 'Step');

    var hits = [];
    function draw() {
      var P = svg.plot(f.stage, {
        x: [0, box[0]], y: [0, box[1]], square: true, maxHeight: 420,
        xLabel: prob.vars[0].label, yLabel: prob.vars[1].label,
        xTicks: [0, 1, 2, 3, 4, 5, 6].filter(function (v) { return v <= box[0]; }),
        yTicks: [0, 1, 2, 3, 4, 5, 6].filter(function (v) { return v <= box[1]; }),
        label: 'Graph of whole-number plans inside the relaxed feasible region'
      });
      var g = P.g;
      var sx = P.sx;
      var sy = P.sy;
      svg.region(P, prob, box, {});
      hits = [];

      // every whole-number point in the window: allowed ones in aqua, the rest as faint rings
      for (var x = 0; x <= box[0]; x += 1) {
        for (var y = 0; y <= box[1]; y += 1) {
          var ok = lp.feasible(prob, x, y);
          if (ok) svg.el('circle', { cx: sx(x), cy: sy(y), r: 5, fill: C.whole, stroke: C.ink, 'stroke-width': 1 }, g);
          else svg.el('circle', { cx: sx(x), cy: sy(y), r: 3, fill: C.surface, stroke: C.axis, 'stroke-width': 1.5 }, g);
          hits.push({ x: x, y: y, px: sx(x), py: sy(y), ok: ok });
        }
      }

      // objective line through the fractional optimum
      var seg = svg.segmentInBox(prob.c, relaxed.value, box);
      if (seg) svg.el('line', { x1: sx(seg[0][0]), y1: sy(seg[0][1]), x2: sx(seg[1][0]), y2: sy(seg[1][1]), stroke: C.goal, 'stroke-width': 2, 'stroke-linecap': 'round' }, g);
      svg.el('circle', { cx: sx(relaxed.x), cy: sy(relaxed.y), r: 7, fill: C.goal, stroke: C.surface, 'stroke-width': 2 }, g);
      svg.label(g, sx(relaxed.x) + 11, sy(relaxed.y) - 9, '(' + fmt(relaxed.x) + ', ' + fmt(relaxed.y) + ') worth ' + fmt(relaxed.value), { 'font-weight': 700 });

      var text;
      if (state.step === 1) {
        text = 'Step 1. Ignore the whole-number rule and solve the easy problem. The best fractional plan is ' + fmt(relaxed.x) + ' and ' + fmt(relaxed.y) +
          ' parcels, worth ' + fmt(relaxed.value) + '. It is not a plan anyone can carry out, but it sets a ceiling: no whole-number plan can be worth more than ' + fmt(relaxed.value) + '.';
      }
      if (state.step === 2) {
        near.forEach(function (p) {
          var cx = sx(p.x);
          var cy = sy(p.y);
          svg.el('circle', { cx: cx, cy: cy, r: 11, fill: 'none', stroke: p.ok ? C.ink : C.ink, 'stroke-width': 2 }, g);
          svg.label(g, cx + 14, cy + (p.y > relaxed.y ? -10 : 16), p.ok ? 'allowed, worth ' + fmt(p.value) : 'not allowed');
        });
        var okNear = near.filter(function (p) { return p.ok; });
        text = 'Step 2. Round. The nearest whole plan, (' + nearest.x + ', ' + nearest.y + '), breaks a constraint. Of the four whole plans around the fractional optimum, ' +
          (okNear.length === 1 ? 'only one is allowed' : okNear.length + ' are allowed') + ': (' + down.x + ', ' + down.y + '), worth ' + fmt(down.value) + '. Is that the best whole plan? Go to step 3.';
      }
      if (state.step === 3) {
        var seg2 = svg.segmentInBox(prob.c, best.value, box);
        if (seg2) {
          svg.el('line', { x1: sx(seg2[0][0]), y1: sy(seg2[0][1]), x2: sx(seg2[1][0]), y2: sy(seg2[1][1]), stroke: C.ink, 'stroke-width': 4, 'stroke-linecap': 'round' }, g);
          svg.el('line', { x1: sx(seg2[0][0]), y1: sy(seg2[0][1]), x2: sx(seg2[1][0]), y2: sy(seg2[1][1]), stroke: C.whole, 'stroke-width': 2, 'stroke-linecap': 'round' }, g);
        }
        svg.el('circle', { cx: sx(best.x), cy: sy(best.y), r: 11, fill: 'none', stroke: C.ink, 'stroke-width': 2.5 }, g);
        svg.label(g, sx(best.x) + 15, sy(best.y) - 10, 'Best whole plan: (' + best.x + ', ' + best.y + ') worth ' + fmt(best.value), { 'font-weight': 700 });
        svg.el('circle', { cx: sx(down.x), cy: sy(down.y), r: 11, fill: 'none', stroke: C.ink2, 'stroke-width': 1.5 }, g);
        svg.label(g, sx(down.x) + 14, sy(down.y) + 17, 'Rounded: worth ' + fmt(down.value));
        text = 'Step 3. The best whole plan is (' + best.x + ', ' + best.y + '), worth ' + fmt(best.value) + '. It is nowhere near the fractional optimum, and it beats the rounded plan by ' +
          fmt(best.value - down.value) + '. Rounding lost ' + fmt(100 * (best.value - down.value) / best.value, 0) + ' per cent of the achievable benefit. The gap between the ceiling of ' +
          fmt(relaxed.value) + ' and the true best of ' + fmt(best.value) + ' is called the integrality gap.';
      }
      if (state.picked) {
        var p = state.picked;
        svg.el('circle', { cx: sx(p.x), cy: sy(p.y), r: 9, fill: 'none', stroke: C.ink, 'stroke-width': 2, 'stroke-dasharray': '3 3' }, g);
        var v = lp.objective(prob, p.x, p.y);
        text = 'You selected (' + p.x + ', ' + p.y + '). ' + (p.ok ? 'It is allowed and worth ' + fmt(v) + '.' : 'It is not allowed: it breaks ' +
          prob.cons.filter(function (k) { return k.a[0] * p.x + k.a[1] * p.y > k.b + 1e-9; }).map(function (k) { return 'the ' + k.label.toLowerCase(); }).join(' and ') + '.') +
          ' There are ' + points.length + ' allowed whole plans in this picture.';
      }
      f.status.textContent = text;

      svg.drag(P.svg, {
        start: function (pt) {
          var hit = null;
          hits.forEach(function (h) {
            var d = Math.hypot(h.px - pt.x, h.py - pt.y);
            if (d < 16 && (hit === null || d < hit.d)) hit = { d: d, h: h };
          });
          if (hit) { state.picked = hit.h; draw(); }
          return false;
        },
        move: function () {}
      });
      P.svg.style.cursor = 'pointer';
    }
    ui.onResize(f.stage, draw);
  };
})();
