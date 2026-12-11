/* =================================================================================================
   bnb.js — branch-and-bound, one step at a time
   =================================================================================================
   Module B5. Three linked views of one search:
     left    the feasible region, with the sub-region of the node being examined
     right   the search tree, each node marked by what happened to it
     below   the two numbers that close in on each other: best plan found, and the ceiling
   The whole search is computed up front by MIP.lp2d.bnb (tested against HiGHS). The buttons only
   move through the recorded steps.
   Colour (viridis): teal = region still allowed, indigo = the fractional optimum of the node in
   hand, yellow-green = whole-number plans. Node states also differ by shape and by a letter, never colour alone.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var lp = MIP.lp2d;
  var svg = MIP.svg;
  var ui = MIP.ui;

  MIP.widgets.bnb = function (el, options) {
    var prob = MIP.data.instances[options.instance || 'parcels_ip'];
    if (!prob) throw new Error('bnb: unknown instance');
    var C = svg.colours();
    var box = prob.box;
    var fmt = ui.fmt;
    var state = { strategy: 'best', at: -1 };
    var trace = lp.bnb(prob, { strategy: state.strategy, branch: 'most-fractional' });
    var rootValue = lp.solve(prob).value;

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Branch-and-bound, step by step',
      sub: 'Press Next step. Each step examines one sub-problem: solve its relaxation, then branch on it or discard it.'
    });
    var cols = ui.el('div', { class: 'mip-w-cols' });
    f.stage.appendChild(cols);
    var stageA = ui.el('div', { class: 'mip-w-stage' }, cols);
    var stageB = ui.el('div', { class: 'mip-w-stage' }, cols);
    var stageC = ui.el('div', { class: 'mip-w-stage' }, f.stage);
    ui.legend(el, [
      { color: C.surface, label: 'B: branched', border: '2px solid ' + C.ink },
      { color: C.whole, label: 'W: whole-number plan found', kind: 'dot' },
      { color: C.rule, label: 'C: cut off by the ceiling', border: '2px solid ' + C.ink2 },
      { color: C.surface, label: 'X: no plan possible', border: '2px dashed ' + C.ink2 },
      { color: C.surface, label: 'Waiting', border: '1.5px solid ' + C.axis }
    ]);
    el.insertBefore(el.lastChild, f.controls);

    var nextBtn = ui.button(f.controls, 'Next step', function () { player.stop(); step(1); }, { primary: true });
    var backBtn = ui.button(f.controls, 'Back', function () { player.stop(); step(-1); });
    var playBtn = ui.button(f.controls, 'Play', function () {
      if (state.at >= trace.steps.length - 1) state.at = -1;
      player.toggle();
    });
    ui.button(f.controls, 'Start again', function () { player.stop(); state.at = -1; draw(); });
    ui.segmented(f.controls, [
      { value: 'best', label: 'Most promising first' },
      { value: 'dfs', label: 'Dive deep first' }
    ], state.strategy, function (v) {
      player.stop();
      state.strategy = v;
      trace = lp.bnb(prob, { strategy: v, branch: 'most-fractional' });
      state.at = -1;
      draw();
    }, 'Search order');
    var player = ui.player({
      interval: 1500,
      step: function () { return step(1); },
      onState: function (on) { playBtn.textContent = on ? 'Pause' : 'Play'; }
    });

    function step(d) {
      var to = state.at + d;
      if (to < -1 || to > trace.steps.length - 1) return false;
      state.at = to;
      draw();
      return to < trace.steps.length - 1;
    }

    function nodeById(id) { return trace.nodes[id]; }
    function describeVia(n) {
      var parts = [];
      var cur = n;
      while (cur && cur.via) {
        parts.unshift(cur.via.v + (cur.via.dir === 'down' ? ' ≤ ' : ' ≥ ') + cur.via.bound);
        cur = cur.parent === null ? null : nodeById(cur.parent);
      }
      return parts;
    }

    // ---- tree layout: leaves spread left to right, parents centred over their children ----------
    function layout() {
      var kids = {};
      trace.nodes.forEach(function (n) { kids[n.id] = []; });
      trace.nodes.forEach(function (n) { if (n.parent !== null) kids[n.parent].push(n); });
      Object.keys(kids).forEach(function (id) {
        kids[id].sort(function (a, b) { return (a.via.dir === 'down' ? 0 : 1) - (b.via.dir === 'down' ? 0 : 1); });
      });
      var pos = {};
      var leaf = 0;
      var depth = 0;
      (function place(n) {
        depth = Math.max(depth, n.depth);
        if (kids[n.id].length === 0) { pos[n.id] = { x: leaf, y: n.depth }; leaf += 1; return; }
        kids[n.id].forEach(place);
        var xs = kids[n.id].map(function (k) { return pos[k.id].x; });
        pos[n.id] = { x: (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2, y: n.depth };
      })(trace.nodes[0]);
      return { pos: pos, leaves: leaf, depth: depth, kids: kids };
    }

    function draw() {
      var st = state.at >= 0 ? trace.steps[state.at] : null;
      var cur = st ? nodeById(st.node) : null;
      var done = {};
      for (var i = 0; i <= state.at; i += 1) done[trace.steps[i].node] = true;
      var visible = { 0: true };
      trace.nodes.forEach(function (n) { if (n.parent !== null && done[n.parent] && nodeById(n.parent).status === 'branched') visible[n.id] = true; });

      // ---- left: the region ----------------------------------------------------------------------
      var PA = svg.plot(stageA, {
        x: [0, box[0]], y: [0, box[1]], square: true, maxHeight: 330,
        xLabel: prob.vars[0].label, yLabel: prob.vars[1].label,
        xTicks: [0, 1, 2, 3, 4, 5, 6], yTicks: [0, 1, 2, 3, 4, 5, 6],
        label: 'The feasible region, with the part belonging to the current sub-problem shaded'
      });
      var gA = PA.g;
      svg.region(PA, prob, box, { fill: 'rgba(34,168,132,0.05)', labels: false });
      if (cur) {
        var sub = lp.withBounds(prob, cur.bounds);
        svg.region(PA, sub, box, { fill: 'rgba(34,168,132,0.22)', labels: false, skip: prob.cons.map(function (k) { return k.id; }) });
        ['x', 'y'].forEach(function (v) {
          [0, 1].forEach(function (side) {
            var val = cur.bounds[v][side];
            if (val === null || !isFinite(val) || (side === 0 && val === 0)) return;
            var a = v === 'x' ? [1, 0] : [0, 1];
            var seg = svg.segmentInBox(a, val, box);
            if (seg) svg.el('line', { x1: PA.sx(seg[0][0]), y1: PA.sy(seg[0][1]), x2: PA.sx(seg[1][0]), y2: PA.sy(seg[1][1]), stroke: C.ink, 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }, gA);
          });
        });
      }
      for (var x = 0; x <= box[0]; x += 1) {
        for (var y = 0; y <= box[1]; y += 1) {
          if (lp.feasible(prob, x, y)) svg.el('circle', { cx: PA.sx(x), cy: PA.sy(y), r: 3.5, fill: C.whole, stroke: C.ink, 'stroke-width': 1 }, gA);
        }
      }
      if (st && st.incumbentPoint) {
        svg.el('circle', { cx: PA.sx(st.incumbentPoint[0]), cy: PA.sy(st.incumbentPoint[1]), r: 10, fill: 'none', stroke: C.ink, 'stroke-width': 2.5 }, gA);
        svg.label(gA, PA.sx(st.incumbentPoint[0]) + 13, PA.sy(st.incumbentPoint[1]) - 9, 'best so far: ' + fmt(st.incumbent), { 'font-weight': 700 });
      }
      if (cur && cur.lp.status === 'optimal') {
        svg.el('circle', { cx: PA.sx(cur.lp.x), cy: PA.sy(cur.lp.y), r: 7, fill: C.goal, stroke: C.surface, 'stroke-width': 2 }, gA);
        svg.label(gA, PA.sx(cur.lp.x) + 10, PA.sy(cur.lp.y) + 17, '(' + fmt(cur.lp.x) + ', ' + fmt(cur.lp.y) + ')');
      }

      // ---- right: the tree -----------------------------------------------------------------------
      var L = layout();
      var W = Math.max(260, Math.floor(stageB.clientWidth));
      var rowH = 66;
      var H = 34 + rowH * L.depth + 40;
      var tsvg = stageB.querySelector('svg') || svg.el('svg', { role: 'img' }, stageB);
      svg.clear(tsvg);
      tsvg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      tsvg.setAttribute('width', W);
      tsvg.setAttribute('height', H);
      tsvg.setAttribute('aria-label', 'The search tree after ' + (state.at + 1) + ' steps');
      var pad = 26;
      function tx(n) { return pad + (L.leaves <= 1 ? 0.5 : L.pos[n.id].x / (L.leaves - 1)) * (W - 2 * pad); }
      function ty(n) { return 26 + L.pos[n.id].y * rowH; }
      trace.nodes.forEach(function (n) {
        if (n.parent === null || !visible[n.id]) return;
        var p = nodeById(n.parent);
        svg.el('line', { x1: tx(p), y1: ty(p), x2: tx(n), y2: ty(n), stroke: C.axis, 'stroke-width': 1.5 }, tsvg);
        var mx = tx(p) + 0.66 * (tx(n) - tx(p));
        var my = ty(p) + 0.66 * (ty(n) - ty(p));
        svg.label(tsvg, mx + (n.via.dir === 'down' ? -4 : 4), my - 2, n.via.v + (n.via.dir === 'down' ? '≤' : '≥') + n.via.bound,
          { 'text-anchor': n.via.dir === 'down' ? 'end' : 'start', 'font-size': 11 });
      });
      trace.nodes.forEach(function (n) {
        if (!visible[n.id]) return;
        var cx = tx(n);
        var cy = ty(n);
        var isDone = !!done[n.id];
        var isCur = cur && cur.id === n.id;
        var r = 13;
        var letter = '';
        var attrs = { cx: cx, cy: cy, r: r, fill: C.surface, stroke: C.axis, 'stroke-width': 1.5 };
        if (isDone) {
          if (n.status === 'branched') { attrs.stroke = C.ink; attrs['stroke-width'] = 2; letter = 'B'; }
          if (n.status === 'integer') { attrs.fill = C.whole; attrs.stroke = C.ink; attrs['stroke-width'] = 2; letter = 'W'; }
          if (n.status === 'pruned-bound') { attrs.fill = C.rule; attrs.stroke = C.ink2; attrs['stroke-width'] = 2; letter = 'C'; }
          if (n.status === 'infeasible') { attrs.stroke = C.ink2; attrs['stroke-width'] = 2; attrs['stroke-dasharray'] = '4 3'; letter = 'X'; }
        }
        if (isCur) svg.el('circle', { cx: cx, cy: cy, r: r + 5, fill: 'none', stroke: C.goal, 'stroke-width': 3 }, tsvg);
        svg.el('circle', attrs, tsvg);
        if (letter) svg.el('text', { x: cx, y: cy + 4, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, style: 'fill:' + C.ink }, tsvg, letter);
        if (isDone && n.lp.status === 'optimal') {
          svg.label(tsvg, cx, cy + r + 13, fmt(n.lp.value, 2), { 'text-anchor': 'middle', 'font-size': 11.5 });
        }
      });

      // ---- below: the two numbers closing in ----------------------------------------------------
      var n = trace.steps.length;
      var lowY = Math.floor(Math.min.apply(null, trace.steps.map(function (s) { return s.incumbent === null ? Infinity : s.incumbent; })) - 1);
      var PC = svg.plot(stageC, {
        x: [0, n], y: [lowY, Math.ceil(rootValue + 0.5)], aspect: 0.22, maxHeight: 150,
        xLabel: 'Steps taken', yLabel: 'Benefit',
        xTicks: Array.apply(null, { length: n + 1 }).map(function (_, k) { return k; }),
        margin: { left: 48, right: 110, top: 12, bottom: 40 },
        label: 'The ceiling and the best plan found, step by step'
      });
      var gC = PC.g;
      var ceil = 'M' + PC.sx(0) + ' ' + PC.sy(rootValue);
      var floor = '';
      var lastC = rootValue;
      var lastF = null;
      for (var k = 0; k <= state.at; k += 1) {
        var s = trace.steps[k];
        ceil += ' H' + PC.sx(k + 1) + ' V' + PC.sy(s.bound);
        lastC = s.bound;
        if (s.incumbent !== null) {
          floor += (floor === '' ? 'M' + PC.sx(k + 1) + ' ' + PC.sy(s.incumbent) : ' H' + PC.sx(k + 1) + ' V' + PC.sy(s.incumbent));
          lastF = s.incumbent;
        }
      }
      if (floor !== '') floor += ' H' + PC.sx(state.at + 1);
      svg.el('path', { d: ceil, fill: 'none', stroke: C.region, 'stroke-width': 2, 'stroke-linejoin': 'round' }, gC);
      var close = lastF !== null && Math.abs(PC.sy(lastC) - PC.sy(lastF)) < 17;
      svg.label(gC, PC.sx(Math.max(0, state.at + 1)) + 8, PC.sy(lastC) + (close ? -5 : 4), 'ceiling ' + fmt(lastC, 2));
      if (floor !== '') {
        // the light line gets a dark casing, as roads do on a map, so it shows on a pale page
        svg.el('path', { d: floor, fill: 'none', stroke: C.ink, 'stroke-width': 4, 'stroke-linejoin': 'round' }, gC);
        svg.el('path', { d: floor, fill: 'none', stroke: C.whole, 'stroke-width': 2, 'stroke-linejoin': 'round' }, gC);
        svg.label(gC, PC.sx(state.at + 1) + 8, PC.sy(lastF) + (close ? 13 : 4), 'best plan ' + fmt(lastF, 2));
      }

      // ---- words ---------------------------------------------------------------------------------
      var text;
      if (!st) {
        text = 'Nothing examined yet. The search will start with the whole problem, relaxed. Its best value, ' + fmt(rootValue) +
          ', is the first ceiling: no whole-number plan can beat it.';
      } else {
        var where = describeVia(cur);
        var head = 'Step ' + (state.at + 1) + ' of ' + n + '. ' + (where.length ? 'Sub-problem with ' + where.join(' and ') + '. ' : 'The whole problem. ');
        if (cur.status === 'infeasible') {
          text = head + 'No plan satisfies these limits, so there is nothing here. Discard it (X).';
        } else if (cur.status === 'integer') {
          text = head + 'Its relaxation comes out in whole numbers: (' + cur.lp.x + ', ' + cur.lp.y + '), worth ' + fmt(cur.lp.value) +
            '. That is a real plan, and the best found so far (W). Nothing below this node can beat it, so the node is finished.';
        } else if (cur.status === 'pruned-bound') {
          text = head + 'The best this sub-problem could possibly reach is ' + fmt(cur.lp.value, 2) + ', and a plan worth ' + fmt(st.incumbent) +
            ' is already in hand. Nothing in here can beat it, so the whole branch is discarded without looking inside (C).';
        } else {
          text = head + 'Its relaxation gives (' + fmt(cur.lp.x) + ', ' + fmt(cur.lp.y) + '), worth ' + fmt(cur.lp.value, 2) + '. ' +
            cur.branch.v + ' = ' + fmt(cur.branch.value) + ' is not a whole number, so split in two: ' + cur.branch.v + ' ≤ ' + cur.branch.floor +
            ' or ' + cur.branch.v + ' ≥ ' + (cur.branch.floor + 1) + ' (B). No whole-number plan is lost by the split.';
        }
        text += ' Ceiling ' + fmt(st.bound, 2) + ', best plan ' + (st.incumbent === null ? 'none yet' : fmt(st.incumbent)) + '.';
        if (state.at === n - 1) {
          text += ' The ceiling has come down to meet the best plan, so the search is over: ' + fmt(trace.best.value) + ' is proven best after examining ' + n + ' sub-problems.';
        }
      }
      f.status.textContent = text;
      backBtn.disabled = state.at < 0;
      nextBtn.disabled = state.at >= n - 1;
    }
    ui.onResize(f.stage, draw);
  };
})();
