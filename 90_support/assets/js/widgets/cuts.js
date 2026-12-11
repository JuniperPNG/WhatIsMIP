/* =================================================================================================
   cuts.js — cutting planes: tightening the relaxation without removing any whole-number plan
   =================================================================================================
   Module B6. Three cuts are added one at a time to the whole-parcels problem. The first is a
   rounding cut that the reader can derive by hand. The next two are the strongest cuts possible
   (sides of the tightest shape around the whole-number plans), which this figure can find only
   because the problem is tiny. The sequence comes from MIP.lp2d.cutSequence (tested against HiGHS).
   Colour (viridis): teal = the relaxed region, indigo = its fractional optimum,
   yellow-green = whole-number plans.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var lp = MIP.lp2d;
  var svg = MIP.svg;
  var ui = MIP.ui;

  MIP.widgets.cuts = function (el, options) {
    var prob = MIP.data.instances[options.instance || 'parcels_ip'];
    if (!prob) throw new Error('cuts: unknown instance');
    var C = svg.colours();
    var box = prob.box;
    var fmt = ui.fmt;
    var seq = lp.cutSequence(prob, { budget: 0.1, labour: 0.1 }, box);
    var hull = lp.integerHull(prob, box);
    var start = lp.solve(prob);
    var state = { k: 0, hull: false };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Cutting planes',
      sub: 'Each cut slices away part of the relaxed region, including its fractional best point, without removing a single whole-number plan.'
    });
    ui.legend(el, [
      { color: C.regionWash, label: 'Relaxed region now', border: '1px solid ' + C.region },
      { color: C.goal, label: 'Best fractional plan', kind: 'dot' },
      { color: C.whole, label: 'Whole-number plan', kind: 'dot' },
      { color: C.ink, label: 'Cut', kind: 'line', dash: true }
    ]);
    el.insertBefore(el.lastChild, f.controls);
    var addBtn = ui.button(f.controls, 'Add a cut', function () { if (state.k < seq.length) { state.k += 1; draw(); } }, { primary: true });
    var backBtn = ui.button(f.controls, 'Back', function () { if (state.k > 0) { state.k -= 1; draw(); } });
    ui.button(f.controls, 'Start again', function () { state.k = 0; draw(); });
    var lab = ui.el('label', null, f.controls);
    var box2 = ui.el('input', { type: 'checkbox' }, lab);
    ui.el('span', null, lab, 'Show the tightest shape');
    box2.addEventListener('change', function () { state.hull = box2.checked; draw(); });

    function cutText(c) {
      var parts = [];
      if (c.a[0] !== 0) parts.push((c.a[0] === 1 ? '' : c.a[0]) + 'x');
      if (c.a[1] !== 0) parts.push((c.a[1] === 1 ? '' : c.a[1]) + 'y');
      return parts.join(' + ') + ' ≤ ' + c.b;
    }

    function draw() {
      var cur = JSON.parse(JSON.stringify(prob));
      for (var i = 0; i < state.k; i += 1) cur.cons.push({ id: seq[i].id, label: 'Cut ' + (i + 1), a: seq[i].a, op: '<=', b: seq[i].b });
      var sol = lp.solve(cur);
      var P = svg.plot(f.stage, {
        x: [0, box[0]], y: [0, box[1]], square: true, maxHeight: 420,
        xLabel: prob.vars[0].label, yLabel: prob.vars[1].label,
        xTicks: [0, 1, 2, 3, 4, 5, 6], yTicks: [0, 1, 2, 3, 4, 5, 6],
        label: 'The relaxed region after ' + state.k + ' cuts'
      });
      var g = P.g;
      var sx = P.sx;
      var sy = P.sy;
      // the original relaxation, faint, so what has been sliced away stays visible
      svg.region(P, prob, box, { fill: 'rgba(34,168,132,0.06)', labels: state.k === 0 });
      if (state.k > 0) svg.region(P, cur, box, { labels: false, skip: cur.cons.map(function (k) { return k.id; }) });
      if (state.hull && hull.length >= 3) {
        svg.el('polygon', { points: hull.map(function (p) { return sx(p[0]) + ',' + sy(p[1]); }).join(' '), fill: 'none', stroke: C.ink, 'stroke-width': 2 }, g);
      }
      for (var j = 0; j < state.k; j += 1) {
        var seg = svg.segmentInBox(seq[j].a, seq[j].b, box);
        if (!seg) continue;
        svg.el('line', { x1: sx(seg[0][0]), y1: sy(seg[0][1]), x2: sx(seg[1][0]), y2: sy(seg[1][1]), stroke: C.ink, 'stroke-width': 2, 'stroke-dasharray': '7 5' }, g);
        // sloping cuts are named at their top-left end, level cuts at their right end, so names never pile up
        var level = Math.abs(seg[0][1] - seg[1][1]) < 1e-9;
        var end = level ? (seg[0][0] > seg[1][0] ? seg[0] : seg[1]) : (seg[0][1] > seg[1][1] ? seg[0] : seg[1]);
        svg.label(g, sx(end[0]) + (level ? -4 : 9), sy(end[1]) + (level ? -8 : 14), 'Cut ' + (j + 1) + ': ' + cutText(seq[j]),
          { 'text-anchor': level ? 'end' : 'start', 'font-weight': j === state.k - 1 ? 700 : 400 });
      }
      for (var x = 0; x <= box[0]; x += 1) {
        for (var y = 0; y <= box[1]; y += 1) {
          if (lp.feasible(prob, x, y)) svg.el('circle', { cx: sx(x), cy: sy(y), r: 5, fill: C.whole, stroke: C.ink, 'stroke-width': 1 }, g);
        }
      }
      if (state.k > 0) {
        var prev = seq[state.k - 1].before;
        svg.el('circle', { cx: sx(prev.x), cy: sy(prev.y), r: 6, fill: C.surface, stroke: C.goal, 'stroke-width': 2 }, g);
        svg.label(g, sx(prev.x) + 10, sy(prev.y) - 8, 'cut off');
      }
      svg.el('circle', { cx: sx(sol.x), cy: sy(sol.y), r: 7, fill: C.goal, stroke: C.surface, 'stroke-width': 2 }, g);
      svg.label(g, sx(sol.x) + 11, sy(sol.y) + 17, '(' + fmt(sol.x) + ', ' + fmt(sol.y) + ') worth ' + fmt(sol.value, 2), { 'font-weight': 700 });

      var text;
      if (state.k === 0) {
        text = 'No cuts yet. The best fractional plan is (' + fmt(start.x) + ', ' + fmt(start.y) + '), worth ' + fmt(start.value) + '. That is the ceiling. Every whole-number plan (the dots) is worth less.';
      } else {
        var c = seq[state.k - 1];
        text = 'Cut ' + state.k + ': ' + cutText(c) + '. ';
        if (c.kind === 'rounding') {
          text += 'Add the two constraints to get 10x + 10y ≤ 61, and divide by 10: x + y ≤ ' + fmt(c.raw) + '. Parcels are whole, so x + y is a whole number, and it cannot exceed ' + c.b +
            '. No dot is lost, but the point (' + fmt(c.before.x) + ', ' + fmt(c.before.y) + ') is gone. ';
        } else {
          text += 'A stronger cut, lying along one side of the tightest shape around the dots. ';
        }
        text += 'The ceiling falls from ' + fmt(c.before.value, 2) + ' to ' + fmt(c.after.value, 2) + '.';
        if (state.k === seq.length) text += ' The best plan of the relaxed problem is now a whole-number plan, (' + fmt(sol.x) + ', ' + fmt(sol.y) + '). The problem is solved with no branching at all.';
      }
      if (state.hull) text += ' The outlined shape is the smallest region with straight sides that still holds every dot. A relaxation that tight needs no search.';
      f.status.textContent = text;
      addBtn.disabled = state.k >= seq.length;
      backBtn.disabled = state.k === 0;
    }
    ui.onResize(f.stage, draw);
  };
})();
