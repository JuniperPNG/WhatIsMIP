/* =================================================================================================
   lp-explorer.js — a linear programme with two variables that you can push around
   =================================================================================================
   Module B2. Drag a constraint line (or use its slider) and change the two objective weights.
   The figure redraws the feasible region and the best corner, computed by MIP.lp2d.solve.
   Three demonstrations: sweep the objective line, walk the corners (the simplex picture), and
   show the path through the interior (the interior-point picture).
   Colour (viridis): teal = what is allowed, indigo = what we want. Lines and text stay in ink.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var lp = MIP.lp2d;
  var svg = MIP.svg;
  var ui = MIP.ui;

  MIP.widgets['lp-explorer'] = function (el, options) {
    var base = MIP.data.instances[options.instance || 'farm_lp'];
    if (!base) throw new Error('lp-explorer: unknown instance');
    var C = svg.colours();
    var box = base.box;
    var prob = JSON.parse(JSON.stringify(base));
    var limits = {};
    base.cons.forEach(function (k) { limits[k.id] = Math.ceil(k.b * 1.6); });
    var state = { demo: null, step: 0, sweep: 1, central: false, dragging: null };
    var xName = base.vars[0].label;
    var yName = base.vars[1].label;

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'A linear programme you can push around',
      sub: 'Drag any constraint line, or use the sliders. The shaded shape is the feasible region. The orange dot is the best plan.'
    });
    ui.legend(el, [
      { color: C.regionWash, label: 'Feasible region', border: '1px solid ' + C.region },
      { color: C.goal, label: 'Objective line and best plan', kind: 'line' },
      { color: C.ink2, label: 'Constraint', kind: 'line' }
    ]);
    el.insertBefore(el.lastChild, f.controls);

    // ---- controls -------------------------------------------------------------------------------
    var sliders = {};
    var objWrap = ui.el('div', { class: 'mip-w-controls' });
    el.insertBefore(objWrap, f.status);
    var cs1 = ui.slider(objWrap, {
      label: 'Benefit per ha, ' + xName.replace(/ \(.*/, '').toLowerCase(), min: 0, max: 12, step: 1, value: prob.c[0],
      onInput: function (v) { prob.c[0] = v; stopDemo(); draw(); }
    });
    var cs2 = ui.slider(objWrap, {
      label: 'Benefit per ha, ' + yName.replace(/ \(.*/, '').toLowerCase(), min: 0, max: 12, step: 1, value: prob.c[1],
      onInput: function (v) { prob.c[1] = v; stopDemo(); draw(); }
    });
    var conWrap = ui.el('div', { class: 'mip-w-controls' });
    el.insertBefore(conWrap, f.status);
    function con(id) { return prob.cons.filter(function (q) { return q.id === id; })[0]; }
    base.cons.forEach(function (k) {
      sliders[k.id] = ui.slider(conWrap, {
        label: k.label, min: 0, max: limits[k.id], step: 1, value: k.b,
        onInput: function (v) { con(k.id).b = v; stopDemo(); draw(); }
      });
    });

    var ruleBox = null;
    if (base.optional) {
      var ruleLab = ui.el('label', null, conWrap);
      ruleBox = ui.el('input', { type: 'checkbox' }, ruleLab);
      ui.el('span', null, ruleLab, 'Add a rule: at least ' + base.optional.b + ' ha changed in total');
      ruleBox.addEventListener('change', function () {
        prob.cons = prob.cons.filter(function (q) { return q.id !== base.optional.id; });
        if (ruleBox.checked) prob.cons.push(JSON.parse(JSON.stringify(base.optional)));
        stopDemo();
        draw();
      });
    }

    var sweepBtn = ui.button(f.controls, 'Sweep the objective line', function () { startSweep(); });
    var walkBtn = ui.button(f.controls, 'Walk the corners', function () { stepWalk(); });
    var centralBtn = ui.button(f.controls, 'Show the interior path', function () {
      state.central = !state.central;
      centralBtn.textContent = state.central ? 'Hide the interior path' : 'Show the interior path';
      draw();
    });
    ui.button(f.controls, 'Reset', function () {
      stopDemo();
      prob = JSON.parse(JSON.stringify(base));
      prob.cons.forEach(function (k) { sliders[k.id].set(k.b); });
      if (ruleBox) ruleBox.checked = false;
      cs1.set(prob.c[0]); cs2.set(prob.c[1]);
      state.central = false;
      centralBtn.textContent = 'Show the interior path';
      draw();
    });

    // ---- demonstrations -------------------------------------------------------------------------
    var raf = null;
    function stopDemo() {
      if (raf !== null) { window.cancelAnimationFrame(raf); raf = null; }
      state.demo = null;
      state.step = 0;
      walkBtn.textContent = 'Walk the corners';
    }
    function startSweep() {
      stopDemo();
      state.demo = 'sweep';
      if (ui.reducedMotion()) { state.sweep = 1; state.demo = 'sweep-still'; draw(); return; }
      var t0 = null;
      function tick(ts) {
        if (t0 === null) t0 = ts;
        state.sweep = Math.min(1, (ts - t0) / 2600);
        draw();
        if (state.sweep < 1) raf = window.requestAnimationFrame(tick);
        else { raf = null; }
      }
      raf = window.requestAnimationFrame(tick);
    }
    function stepWalk() {
      var path = lp.simplexPath(prob, [0, 0]);
      if (path.length === 0) return;
      if (state.demo !== 'walk') { stopDemo(); state.demo = 'walk'; state.step = 0; }
      else if (state.step < path.length - 1) state.step += 1;
      else { stopDemo(); draw(); return; }
      walkBtn.textContent = state.step < path.length - 1 ? 'Next corner' : 'Finish the walk';
      draw();
    }

    // ---- geometry helpers -----------------------------------------------------------------------
    function segmentInBox(a, b) {
      // where the line a.(x,y) = b crosses the plotting window
      var pts = [];
      function add(x, y) {
        if (x >= -1e-9 && x <= box[0] + 1e-9 && y >= -1e-9 && y <= box[1] + 1e-9) {
          if (!pts.some(function (p) { return Math.hypot(p[0] - x, p[1] - y) < 1e-7; })) pts.push([x, y]);
        }
      }
      if (Math.abs(a[1]) > 1e-12) { add(0, b / a[1]); add(box[0], (b - a[0] * box[0]) / a[1]); }
      if (Math.abs(a[0]) > 1e-12) { add(b / a[0], 0); add((b - a[1] * box[1]) / a[0], box[1]); }
      return pts.length >= 2 ? [pts[0], pts[1]] : null;
    }
    var fmt = ui.fmt;

    // ---- drawing --------------------------------------------------------------------------------
    var handles = [];
    function draw() {
      var P = svg.plot(f.stage, {
        x: [0, box[0]], y: [0, box[1]], square: true, maxHeight: 430,
        xLabel: xName, yLabel: yName, label: 'Graph of the feasible region and the best plan'
      });
      var g = P.g;
      var sx = P.sx;
      var sy = P.sy;
      var sol = lp.solve(prob);
      handles = [];

      var poly = lp.polygon(prob, box);
      if (poly.length >= 3) {
        svg.el('polygon', {
          points: poly.map(function (p) { return sx(p[0]) + ',' + sy(p[1]); }).join(' '),
          fill: C.regionWash, stroke: 'none'
        }, g);
      }

      // constraint lines with their labels and drag handles
      prob.cons.forEach(function (k) {
        var seg = segmentInBox(k.a, k.b);
        if (!seg) return;
        var isBinding = sol.status === 'optimal' && sol.binding.indexOf(k.id) >= 0;
        svg.el('line', {
          x1: sx(seg[0][0]), y1: sy(seg[0][1]), x2: sx(seg[1][0]), y2: sy(seg[1][1]),
          stroke: isBinding ? C.ink : C.ink2, 'stroke-width': isBinding ? 2.5 : 1.5, 'stroke-linecap': 'round'
        }, g);
        var mid = [(seg[0][0] + seg[1][0]) / 2, (seg[0][1] + seg[1][1]) / 2];
        var side = k.op === '>=' ? -1 : 1;
        var nx = side * k.a[0];
        var ny = -side * k.a[1];
        var nn = Math.hypot(nx, ny);
        nx /= nn; ny /= nn;
        // the name sits near the end of the line, out of the busy middle of the picture
        var endPt = seg[0][0] > seg[1][0] + 1e-9 ? seg[0] : (seg[1][0] > seg[0][0] + 1e-9 ? seg[1] : (seg[0][1] > seg[1][1] ? seg[0] : seg[1]));
        var otherPt = endPt === seg[0] ? seg[1] : seg[0];
        var at = [endPt[0] + 0.09 * (otherPt[0] - endPt[0]), endPt[1] + 0.09 * (otherPt[1] - endPt[1])];
        var anchor = endPt[0] > box[0] - 1e-6 ? 'end' : 'start';
        var lx = sx(at[0]) + nx * 9 + (anchor === 'end' ? -2 : 2);
        var lab = svg.label(g, lx, sy(at[1]) + ny * 9 + (ny < -0.3 ? -2 : 5),
          k.label + (isBinding ? ' (binding)' : ''), { 'text-anchor': anchor, 'font-weight': isBinding ? 700 : 400 });
        // On a narrow screen a name that starts near the right edge runs past the picture, and on a
        // phone past the screen: pull it back inside, together with the halo drawn under it.
        var len = lab.getComputedTextLength ? lab.getComputedTextLength() : 0;
        if (anchor === 'start' && lx + len > P.W - 2) {
          var lx2 = Math.max(2, P.W - 2 - len);
          lab.setAttribute('x', lx2);
          if (lab.previousSibling) lab.previousSibling.setAttribute('x', lx2);
        }
        if (!sliders[k.id]) return;
        svg.el('circle', { cx: sx(mid[0]), cy: sy(mid[1]), r: 6, fill: C.surface, stroke: isBinding ? C.ink : C.ink2, 'stroke-width': 2 }, g);
        handles.push({ id: k.id, x: sx(mid[0]), y: sy(mid[1]), a: k.a });
      });

      // interior path
      if (state.central && sol.status === 'optimal') {
        var cp = lp.centralPath(prob, 60);
        if (cp.length > 1) {
          svg.el('polyline', {
            points: cp.map(function (p) { return sx(p[0]) + ',' + sy(p[1]); }).join(' '),
            fill: 'none', stroke: C.ink, 'stroke-width': 2, 'stroke-dasharray': '2 5', 'stroke-linecap': 'round'
          }, g);
          svg.el('circle', { cx: sx(cp[0][0]), cy: sy(cp[0][1]), r: 4, fill: C.ink }, g);
          svg.label(g, sx(cp[0][0]) + 8, sy(cp[0][1]) + 4, 'Interior path starts here');
        }
      }

      var status;
      if (sol.status === 'infeasible') {
        status = 'No feasible plan. These constraints cannot all hold at once, so the feasible region is empty. Loosen one of them.';
      } else if (sol.status === 'unbounded') {
        status = 'Unbounded. Nothing stops the objective from growing for ever, which means a constraint is missing.';
      } else {
        var value = sol.value;
        var shown = value;
        if (state.demo === 'sweep') shown = value * state.sweep;
        var levels = state.demo === 'sweep-still' ? [0.25, 0.5, 0.75, 1] : [state.demo === 'sweep' ? state.sweep : 1];
        if (prob.c[0] !== 0 || prob.c[1] !== 0) {
          levels.forEach(function (lev) {
            var seg = segmentInBox(prob.c, value * lev);
            if (!seg) return;
            svg.el('line', {
              x1: sx(seg[0][0]), y1: sy(seg[0][1]), x2: sx(seg[1][0]), y2: sy(seg[1][1]),
              stroke: C.goal, 'stroke-width': 2, 'stroke-linecap': 'round', opacity: lev === 1 || state.demo === 'sweep' ? 1 : 0.5
            }, g);
          });
          // arrow: the direction in which the objective improves
          var norm = Math.hypot(prob.c[0], prob.c[1]);
          var ax = sx(sol.x);
          var ay = sy(sol.y);
          var dx = prob.c[0] / norm * 34;
          var dy = -prob.c[1] / norm * 34;
          if (state.demo !== 'sweep') {
            svg.el('line', { x1: ax, y1: ay, x2: ax + dx, y2: ay + dy, stroke: C.goal, 'stroke-width': 2 }, g);
            var ang = Math.atan2(dy, dx);
            svg.el('polygon', {
              points: [[ax + dx, ay + dy], [ax + dx - 9 * Math.cos(ang - 0.45), ay + dy - 9 * Math.sin(ang - 0.45)],
                [ax + dx - 9 * Math.cos(ang + 0.45), ay + dy - 9 * Math.sin(ang + 0.45)]].map(function (p) { return p.join(','); }).join(' '),
              fill: C.goal
            }, g);
            // "better" goes beside the arrow tip, on whichever side keeps it off the other labels,
            // the arrow and the best-plan dot. On a phone the usual spot lands on a constraint's name.
            var tx = ax + dx;
            var ty = ay + dy;
            var avoid = [].slice.call(g.querySelectorAll('text:not([aria-hidden])')).map(svg.box).filter(Boolean);
            // the arrow's own box, bare: labelClear already keeps 3 px from every obstacle
            avoid.push({ x: Math.min(ax, tx), y: Math.min(ay, ty), width: Math.abs(dx), height: Math.abs(dy) });
            avoid.push({ x: ax - 9, y: ay - 9, width: 18, height: 18 });   // the best-plan dot, drawn later
            // the usual spot first, then two rings round the tip, nearest first, starting straight
            // ahead of the arrow and turning back towards it 45 degrees at a time on either side
            var spots = [{ x: tx + 6, y: ty - 4, anchor: 'start' }];
            [12, 26].forEach(function (r) {
              [0, -1, 1, -2, 2, -3, 3, 4].forEach(function (k) {
                var a = ang + k * Math.PI / 4;
                var cx = Math.cos(a);
                spots.push({
                  x: tx + r * cx, y: ty + r * Math.sin(a) + 4,         // +4 centres the word on the point
                  anchor: cx > 0.38 ? 'start' : (cx < -0.38 ? 'end' : 'middle')
                });
              });
            });
            svg.labelClear(g, spots, 'better', null, avoid, { x: 0, y: 0, width: P.W, height: P.H });
          }
        }

        // corner walk
        if (state.demo === 'walk') {
          var path = lp.simplexPath(prob, [0, 0]);
          var upto = Math.min(state.step, path.length - 1);
          for (var i = 0; i < upto; i += 1) {
            svg.el('line', {
              x1: sx(path[i][0]), y1: sy(path[i][1]), x2: sx(path[i + 1][0]), y2: sy(path[i + 1][1]),
              stroke: C.goal, 'stroke-width': 4, 'stroke-linecap': 'round'
            }, g);
          }
          for (var j = 0; j <= upto; j += 1) {
            svg.el('circle', { cx: sx(path[j][0]), cy: sy(path[j][1]), r: 7, fill: C.goal, stroke: C.surface, 'stroke-width': 2 }, g);
            svg.el('text', { x: sx(path[j][0]), y: sy(path[j][1]) + 4, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, style: 'fill:#fff' }, g, String(j));
          }
          var here = path[upto];
          var hv = lp.objective(prob, here[0], here[1]);
          if (upto < path.length - 1) {
            var nxt = path[upto + 1];
            status = 'Corner ' + upto + ' is (' + fmt(here[0]) + ', ' + fmt(here[1]) + '), worth ' + fmt(hv) +
              '. Sliding along an edge to (' + fmt(nxt[0]) + ', ' + fmt(nxt[1]) + ') raises it to ' + fmt(lp.objective(prob, nxt[0], nxt[1])) + ', so that is the next move.';
          } else {
            status = 'Corner ' + upto + ' is (' + fmt(here[0]) + ', ' + fmt(here[1]) + '), worth ' + fmt(hv) +
              '. Neither neighbouring corner is better, so the walk stops. Because the region has no dents, a corner that beats its neighbours beats every plan.';
          }
        } else {
          // corners of the region
          lp.vertices(prob).forEach(function (v) {
            if (v.x <= box[0] && v.y <= box[1]) svg.el('circle', { cx: sx(v.x), cy: sy(v.y), r: 3.5, fill: C.region, stroke: C.surface, 'stroke-width': 1.5 }, g);
          });
          if (state.demo !== 'sweep' || state.sweep >= 1) {
            svg.el('circle', { cx: sx(sol.x), cy: sy(sol.y), r: 7, fill: C.goal, stroke: C.surface, 'stroke-width': 2 }, g);
          }
          var names = sol.binding.map(function (id) { return prob.cons.filter(function (k) { return k.id === id; })[0].label.toLowerCase(); });
          var slackBits = prob.cons.filter(function (k) { return sol.binding.indexOf(k.id) < 0; }).map(function (k) {
            return k.label.toLowerCase() + ' has ' + fmt(Math.abs(k.b - (k.a[0] * sol.x + k.a[1] * sol.y))) + ' to spare';
          });
          if (state.demo === 'sweep' && state.sweep < 1) {
            status = 'Every plan on the orange line is worth ' + fmt(shown, 0) + '. The line slides in the direction of improvement for as long as it still touches the feasible region.';
          } else {
            var tie = lp.vertices(prob).filter(function (v) { return Math.abs(lp.objective(prob, v.x, v.y) - value) < 1e-7; }).length > 1;
            status = 'Best plan: ' + fmt(sol.x) + ' ha of restoration and ' + fmt(sol.y) + ' ha of agroforestry, worth ' + fmt(value) + '. ' +
              (names.length ? 'Binding: ' + names.join(' and ') + '. ' : 'No constraint is binding. ') +
              (slackBits.length ? 'Slack: ' + slackBits.join('; ') + '.' : '') +
              (tie ? ' Another corner is worth exactly the same, so every plan on the edge between them is equally good.' : '') +
              (state.demo === 'sweep' || state.demo === 'sweep-still' ? ' The line left the region last at a corner. That is why the best plan is a corner.' : '');
          }
        }
        if (state.central && state.demo !== 'walk') {
          status += ' The dotted path is the route an interior-point method takes: through the middle, curving to the same best plan.';
        }
      }
      f.status.textContent = status;

      svg.drag(P.svg, {
        start: function (pt) {
          var best = null;
          handles.forEach(function (h) {
            var d = Math.hypot(h.x - pt.x, h.y - pt.y);
            if (d < 26 && (best === null || d < best.d)) best = { d: d, h: h };
          });
          if (best === null) {
            // anywhere on a line also grabs it
            handles.forEach(function (h) {
              var k = prob.cons.filter(function (q) { return q.id === h.id; })[0];
              var px = sx.invert(pt.x);
              var py = sy.invert(pt.y);
              var dist = Math.abs(k.a[0] * px + k.a[1] * py - k.b) / Math.hypot(k.a[0], k.a[1]);
              var dpx = dist * (P.innerW / box[0]);
              if (dpx < 10 && (best === null || dpx < best.d)) best = { d: dpx, h: h };
            });
          }
          if (best === null) return false;
          stopDemo();
          state.dragging = best.h.id;
          return true;
        },
        move: function (pt) {
          var k = prob.cons.filter(function (q) { return q.id === state.dragging; })[0];
          var v = k.a[0] * sx.invert(pt.x) + k.a[1] * sy.invert(pt.y);
          v = Math.max(0, Math.min(limits[k.id], Math.round(v)));
          if (v !== k.b) { k.b = v; sliders[k.id].set(v); draw(); }
        },
        end: function () { state.dragging = null; }
      });
      P.svg.style.cursor = 'grab';
    }
    ui.onResize(f.stage, draw);
  };
})();
