/* =================================================================================================
   shadow-price.js — what one more unit of a resource is worth
   =================================================================================================
   Modules B3 and B8. A slider moves one right-hand side (the budget). On the left the constraint
   line moves and the best plan with it. On the right is the value function: best achievable
   benefit against budget. Its slope at the current budget is the shadow price.
   With data-integer="true" (module B8) the whole-number version is drawn too: a staircase with no
   slope to read, which is why whole-number models need a fresh solve for every what-if.
   Every number comes from MIP.lp2d, which is tested against HiGHS.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var lp = MIP.lp2d;
  var svg = MIP.svg;
  var ui = MIP.ui;

  MIP.widgets['shadow-price'] = function (el, options) {
    var base = MIP.data.instances[options.instance || 'farm_lp'];
    if (!base) throw new Error('shadow-price: unknown instance');
    var C = svg.colours();
    var box = base.box;
    var consId = options.cons || 'budget';
    var showInteger = options.integer === 'true';
    var lo = 0;
    var hi = 60;
    var fmt = ui.fmt;
    var target = base.cons.filter(function (k) { return k.id === consId; })[0];
    var state = { b: target.b };

    function at(b) { return lp.withRhs(base, consId, b); }
    function value(b) { var s = lp.solve(at(b)); return s.status === 'optimal' ? s.value : null; }
    function slopeRight(b) { return (value(b + 1e-4) - value(b)) / 1e-4; }
    function slopeLeft(b) { return (value(b) - value(b - 1e-4)) / 1e-4; }

    // breakpoints of the piecewise-linear value function, found by bisection on its slope
    var breaks = [lo];
    (function () {
      var step = 0.5;
      var before = null;
      for (var b = lo; b < hi - 1e-9; b += step) {
        var s0 = slopeRight(b + 1e-3);
        var s1 = slopeRight(b + step - 1e-3);
        // a bend exactly on a grid point shows up as a change between one interval and the next
        if (before !== null && Math.abs(s0 - before) > 1e-6) breaks.push(Math.round(b * 1e4) / 1e4);
        before = s1;
        if (Math.abs(s0 - s1) > 1e-6) {
          var a = b + 1e-3;
          var c = b + step - 1e-3;
          for (var i = 0; i < 40; i += 1) {
            var m = (a + c) / 2;
            if (Math.abs(slopeRight(m) - s0) > 1e-6) c = m; else a = m;
          }
          breaks.push(Math.round(((a + c) / 2) * 1e4) / 1e4);
        }
      }
      breaks.push(hi);
    })();
    var curve = breaks.map(function (b) { return [b, value(b)]; });
    var steps = showInteger ? lp.valueFunction(base, consId, lo, hi, 1, true, box) : null;
    var vmax = Math.ceil(value(hi) / 10) * 10 + 10;

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'What is one more $1,000 worth?',
      sub: 'Move the budget. Left: the budget line and the best plan. Right: the best achievable benefit at every budget.'
    });
    var cols = ui.el('div', { class: 'mip-w-cols' });
    f.stage.appendChild(cols);
    var stageA = ui.el('div', { class: 'mip-w-stage' }, cols);
    var stageB = ui.el('div', { class: 'mip-w-stage' }, cols);
    var legendItems = [{ color: C.region, label: 'Best benefit if hectares can be fractions', kind: 'line' }];
    if (showInteger) legendItems.push({ color: C.whole, label: 'Best benefit with whole hectares only', kind: 'line' });
    legendItems.push({ color: C.goal, label: 'Where you are now', kind: 'dot' });
    ui.legend(el, legendItems);
    el.insertBefore(el.lastChild, f.controls);

    ui.slider(f.controls, {
      label: 'Budget', min: lo, max: hi, step: 1, value: state.b,
      format: function (v) { return '$' + v + ',000'; },
      onInput: function (v) { state.b = v; draw(); }
    });
    ui.button(f.controls, 'Reset', function () {
      state.b = target.b;
      f.controls.querySelector('input').value = target.b;
      f.controls.querySelector('output').textContent = '$' + target.b + ',000';
      draw();
    });

    function draw() {
      var b = state.b;
      var prob = at(b);
      var sol = lp.solve(prob);

      // ---- left: the region ----------------------------------------------------------------------
      var PA = svg.plot(stageA, {
        x: [0, box[0]], y: [0, box[1]], square: true, maxHeight: 300,
        xLabel: base.vars[0].label, yLabel: base.vars[1].label, label: 'The feasible region at this budget'
      });
      svg.region(PA, prob, box, { emphasise: [consId], labels: false });
      var seg = svg.segmentInBox(target.a, b, box);
      if (seg) {
        var e = seg[0][1] < seg[1][1] ? seg[0] : seg[1];
        svg.label(PA.g, PA.sx(e[0]) + 6, PA.sy(e[1]) - 8, 'Budget', { 'font-weight': 700 });
      }
      if (sol.status === 'optimal') {
        svg.el('circle', { cx: PA.sx(sol.x), cy: PA.sy(sol.y), r: 7, fill: C.goal, stroke: C.surface, 'stroke-width': 2 }, PA.g);
        svg.label(PA.g, PA.sx(sol.x) + 10, PA.sy(sol.y) - 9, '(' + fmt(sol.x) + ', ' + fmt(sol.y) + ')');
      }

      // ---- right: the value function -------------------------------------------------------------
      var PB = svg.plot(stageB, {
        x: [lo, hi], y: [0, vmax], aspect: 0.86, maxHeight: 300,
        xLabel: 'Budget ($1,000)', yLabel: 'Best achievable benefit', label: 'Best achievable benefit against budget'
      });
      var g = PB.g;
      if (steps) {
        var d = '';
        steps.forEach(function (pt, i) {
          var x = PB.sx(pt.b);
          var y = PB.sy(pt.value);
          d += i === 0 ? 'M' + x + ' ' + y : ' V' + y;
          d += ' H' + PB.sx(Math.min(hi, pt.b + 1));
        });
        svg.el('path', { d: d, fill: 'none', stroke: C.ink, 'stroke-width': 4, 'stroke-linejoin': 'round' }, g);
        svg.el('path', { d: d, fill: 'none', stroke: C.whole, 'stroke-width': 2, 'stroke-linejoin': 'round' }, g);
      }
      svg.el('polyline', {
        points: curve.map(function (p) { return PB.sx(p[0]) + ',' + PB.sy(p[1]); }).join(' '),
        fill: 'none', stroke: C.region, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round'
      }, g);
      curve.slice(1, -1).forEach(function (p) {
        svg.el('circle', { cx: PB.sx(p[0]), cy: PB.sy(p[1]), r: 3.5, fill: C.region, stroke: C.surface, 'stroke-width': 1.5 }, g);
      });

      // the straight piece we are standing on: its ends are the range in which the price holds
      var left = lo;
      var right = hi;
      breaks.forEach(function (bk) { if (bk <= b + 1e-9) left = bk; });
      for (var i = breaks.length - 1; i >= 0; i -= 1) { if (breaks[i] > b + 1e-9) right = breaks[i]; }
      var onKink = breaks.some(function (bk) { return Math.abs(bk - b) < 1e-9; }) && b > lo && b < hi;
      var v = value(b);
      var priceUp = b < hi ? slopeRight(b) : 0;
      var priceDown = b > lo ? slopeLeft(b) : priceUp;
      svg.el('line', { x1: PB.sx(left), y1: PB.sy(value(left)), x2: PB.sx(right), y2: PB.sy(value(right)), stroke: C.goal, 'stroke-width': 4, 'stroke-linecap': 'round', opacity: 0.55 }, g);
      [left, right].forEach(function (edge) {
        svg.el('line', { x1: PB.sx(edge), x2: PB.sx(edge), y1: PB.sy(0), y2: PB.sy(value(edge)), stroke: C.axis, 'stroke-width': 1 }, g);
      });
      svg.el('circle', { cx: PB.sx(b), cy: PB.sy(v), r: 7, fill: C.goal, stroke: C.surface, 'stroke-width': 2 }, g);
      var labelX = PB.sx(b) + (b > hi * 0.62 ? -10 : 10);
      svg.label(g, labelX, PB.sy(v) + (showInteger ? 22 : 20), 'slope ' + fmt(priceUp, 2), { 'text-anchor': b > hi * 0.62 ? 'end' : 'start', 'font-weight': 700 });

      var duals = lp.duals(prob);
      var money = '$' + b + ',000';
      var text;
      if (onKink) {
        text = 'At exactly ' + money + ' the best plan is worth ' + fmt(v) + ', and the curve bends. The last $1,000 was worth ' + fmt(priceDown, 2) +
          '; the next is worth ' + fmt(priceUp, 2) + '. A shadow price is only good for one straight piece of the curve.';
      } else if (priceUp < 1e-9) {
        text = 'At ' + money + ' the best plan is worth ' + fmt(v) + ', and more money adds nothing. The budget has slack, so its shadow price is 0. Other constraints are now the limit.';
      } else {
        text = 'At ' + money + ' the best plan is worth ' + fmt(v) + '. The shadow price of the budget is ' + fmt(priceUp, 2) +
          ': each extra $1,000 adds ' + fmt(priceUp, 2) + ' benefit points. That rate holds from $' +
          Math.round(left * 1000).toLocaleString('en-AU') + ' to $' + Math.round(right * 1000).toLocaleString('en-AU') + '.';
      }
      var others = base.cons.filter(function (k) { return k.id !== consId; }).map(function (k) {
        return k.label.toLowerCase() + ' ' + fmt(duals[k.id], 2);
      });
      text += ' Shadow prices of the other constraints: ' + others.join(', ') + '.';
      if (steps) {
        var whole = steps.filter(function (pt) { return pt.b === Math.round(b); })[0];
        var next = steps.filter(function (pt) { return pt.b === Math.round(b) + 1; })[0];
        text += ' With whole hectares only, the best is ' + fmt(whole.value) + (next ? ', and the next $1,000 adds ' + fmt(next.value - whole.value) + '.' : '.') +
          ' The staircase has no slope, so the only way to learn the next step is to solve again.';
      }
      f.status.textContent = text;
    }
    ui.onResize(f.stage, draw);
  };
})();
