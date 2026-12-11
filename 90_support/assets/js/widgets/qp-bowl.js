/* =================================================================================================
   qp-bowl.js — expected benefit minus a penalty for risk, on the farm region of module B2
   =================================================================================================
   Module B9. Maximise  mu . p  -  lambda * p' S p  over a convex polygon (or a segment, when the
   whole budget must be spent). With lambda = 0 this is B2's linear programme and the best plan sits
   at a corner. As lambda grows the objective becomes a dome, and its best plan slides along an edge
   and then into the inside of the region. The maths below is exact: the best plan is the best of
   the corners, the best point of each edge (a one-dimensional quadratic) and the top of the dome
   if that lies inside. Pure functions are exported as MIP.qp so that
   90_support/tests/test_widgets.js can check them against hand-worked answers and a brute-force
   search.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic =============================================================================

  function quad(S, p) { return S[0][0] * p[0] * p[0] + 2 * S[0][1] * p[0] * p[1] + S[1][1] * p[1] * p[1]; }
  function bilin(S, a, d) { return a[0] * (S[0][0] * d[0] + S[0][1] * d[1]) + a[1] * (S[0][1] * d[0] + S[1][1] * d[1]); }
  function value(mu, S, lam, p) { return mu[0] * p[0] + mu[1] * p[1] - lam * quad(S, p); }
  function risk(S, p) { return Math.sqrt(Math.max(0, quad(S, p))); }

  /** The top of the dome when nothing limits it:  p* = S^-1 mu / (2 lambda).  null when lambda is 0. */
  function top(mu, S, lam) {
    if (!(lam > 0)) return null;
    var det = S[0][0] * S[1][1] - S[0][1] * S[0][1];
    return [(S[1][1] * mu[0] - S[0][1] * mu[1]) / det / (2 * lam), (S[0][0] * mu[1] - S[0][1] * mu[0]) / det / (2 * lam)];
  }

  /** The best point of the segment from a to b: a one-dimensional quadratic, clamped to the segment. */
  function bestOnSegment(mu, S, lam, a, b) {
    var d = [b[0] - a[0], b[1] - a[1]];
    var slope = mu[0] * d[0] + mu[1] * d[1] - 2 * lam * bilin(S, a, d);
    var curv = lam * quad(S, d);
    var t = curv > 1e-15 ? slope / (2 * curv) : (slope > 0 ? 1 : 0);
    t = Math.min(1, Math.max(0, t));
    return [a[0] + t * d[0], a[1] + t * d[1]];
  }

  function edgesOf(poly) {
    if (poly.length < 2) return [];
    if (poly.length === 2) return [[poly[0], poly[1]]];
    return poly.map(function (p, i) { return [p, poly[(i + 1) % poly.length]]; });
  }

  /** Inside a convex polygon (either winding), with a small tolerance. A segment has no inside. */
  function inside(poly, p) {
    if (poly.length < 3) return false;
    var pos = false, neg = false;
    edgesOf(poly).forEach(function (e) {
      var cr = (e[1][0] - e[0][0]) * (p[1] - e[0][1]) - (e[1][1] - e[0][1]) * (p[0] - e[0][0]);
      if (cr > 1e-9) pos = true;
      if (cr < -1e-9) neg = true;
    });
    return !(pos && neg);
  }

  function distToSegment(p, a, b) {
    var d = [b[0] - a[0], b[1] - a[1]];
    var L = d[0] * d[0] + d[1] * d[1];
    var t = L > 0 ? ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L : 0;
    t = Math.min(1, Math.max(0, t));
    return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]);
  }

  /**
   * The best plan over a convex polygon (vertices in order) or a segment (two vertices).
   * Returns { point, value, where: 'corner' | 'edge' | 'inside' }.
   */
  function best(poly, mu, S, lam) {
    var cands = poly.map(function (p) { return [p[0], p[1]]; });
    edgesOf(poly).forEach(function (e) { cands.push(bestOnSegment(mu, S, lam, e[0], e[1])); });
    var t = top(mu, S, lam);
    if (t && inside(poly, t)) cands.push(t);
    var bestP = null;
    var bestV = -Infinity;
    cands.forEach(function (p) {
      var v = value(mu, S, lam, p);
      if (v > bestV + 1e-12) { bestV = v; bestP = p; }
    });
    var tol = 1e-7;
    var where = 'inside';
    if (poly.some(function (v) { return Math.hypot(v[0] - bestP[0], v[1] - bestP[1]) < tol; })) where = 'corner';
    else if (edgesOf(poly).some(function (e) { return distToSegment(bestP, e[0], e[1]) < tol; })) where = 'edge';
    return { point: bestP, value: bestV, where: where };
  }

  /** Where a line a.p = b meets a convex polygon's boundary: the segment's two ends (or fewer). */
  function lineCut(poly, a, b) {
    var pts = [];
    function add(p) { if (!pts.some(function (q) { return Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-9; })) pts.push(p); }
    edgesOf(poly).forEach(function (e) {
      var f0 = a[0] * e[0][0] + a[1] * e[0][1] - b;
      var f1 = a[0] * e[1][0] + a[1] * e[1][1] - b;
      if (Math.abs(f0) < 1e-9) add(e[0]);
      if (Math.abs(f1) < 1e-9) add(e[1]);
      if (f0 * f1 < 0) { var s = f0 / (f0 - f1); add([e[0][0] + s * (e[1][0] - e[0][0]), e[0][1] + s * (e[1][1] - e[0][1])]); }
    });
    pts.sort(function (p, q) { return p[0] - q[0] || p[1] - q[1]; });
    return pts.length > 2 ? [pts[0], pts[pts.length - 1]] : pts;
  }

  MIP.qp = { value: value, risk: risk, top: top, best: best, bestOnSegment: bestOnSegment, inside: inside, lineCut: lineCut };

  // ==== the figure ================================================================================

  MIP.widgets = MIP.widgets || {};
  MIP.widgets['qp-bowl'] = function (el, options) {
    var svg = MIP.svg;
    var ui = MIP.ui;
    var lp = MIP.lp2d;
    var d = options.payload;
    if (!d || !d.mu || !d.sd) throw new Error('qp-bowl: no data');
    var inst = MIP.data.instances[d.instance || 'farm_lp'];
    var C = svg.colours();
    var fmt = ui.fmt;
    var mu = d.mu;
    var rho = d.rho;
    var S = [[d.sd[0] * d.sd[0], rho * d.sd[0] * d.sd[1]], [rho * d.sd[0] * d.sd[1], d.sd[1] * d.sd[1]]];
    var lamMax = d.lambda_max || 0.5;
    var box = inst.box;
    var poly = lp.polygon(inst, box);
    var budget = inst.cons.filter(function (k) { return k.id === 'budget'; })[0];
    var segment = lineCut(poly, budget.a, budget.b);
    var state = { t: 0, spendAll: false };
    function lam(t) { return lamMax * (t / 100) * (t / 100); }
    function region() { return state.spendAll ? segment : poly; }

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'How much do you dislike risk?',
      sub: 'Restoration (across) earns ' + mu[0] + ' per hectare and is steady. Agroforestry (up) earns ' + mu[1] +
        ' and swings with coffee prices. The objective is expected benefit minus a penalty for risk. Make the penalty heavier and watch the best plan move.'
    });
    var plotStage = f.stage;
    var frontStage = ui.el('div', { class: 'mip-w-stage' });
    f.stage.parentNode.insertBefore(frontStage, f.controls);
    ui.legend(f.controls.parentNode.insertBefore(ui.el('div'), f.controls), [
      { label: 'Plans that keep every limit', color: C.regionWash, border: '1px solid ' + C.region },
      { label: 'The best plan', color: C.goal },
      { label: 'Contour of the objective through it', color: C.goal, kind: 'line' },
      { label: 'Route of the best plan as the penalty grows', color: C.goal, kind: 'line', dash: true }
    ]);
    var slider = ui.slider(f.controls, {
      label: 'Penalty for risk', min: 0, max: 100, step: 1, value: 0,
      format: function (t) { return t === 0 ? 'none' : 'λ = ' + fmt(lam(t), 3); },
      onInput: function (t) { state.t = t; draw(); }
    });
    slider.input.setAttribute('aria-label', 'Penalty for risk');
    var lab = ui.el('label', null, f.controls);
    var box1 = ui.el('input', { type: 'checkbox' }, lab);
    ui.el('span', null, lab, 'The whole budget must be spent');
    box1.addEventListener('change', function () { state.spendAll = box1.checked; draw(); });

    // the route of the best plan over the whole slider, for the current region
    function route() {
      var pts = [];
      for (var t = 0; t <= 100; t += 0.5) pts.push(best(region(), mu, S, lam(t)).point);
      return pts;
    }

    function tightNames(p) {
      var names = [];
      inst.cons.forEach(function (k) {
        var lhs = k.a[0] * p[0] + k.a[1] * p[1];
        if (Math.abs(lhs - k.b) < 1e-6 * Math.max(1, Math.abs(k.b))) names.push(k.label.toLowerCase());
      });
      if (Math.abs(p[0]) < 1e-9) names.push('no restoration');
      if (Math.abs(p[1]) < 1e-9) names.push('no agroforestry');
      return names;
    }

    // a contour of the objective: the ellipse (p - top)' S (p - top) = r^2, drawn round the dome's top
    function ellipse(centre, r) {
      var a = Math.sqrt(S[0][0]);
      var b = S[0][1] / a;
      var c = Math.sqrt(S[1][1] - b * b);
      var pts = [];
      for (var i = 0; i <= 72; i += 1) {
        var th = 2 * Math.PI * i / 72;
        var u = r * Math.cos(th);
        var v = r * Math.sin(th);
        pts.push([centre[0] + u / a - b * v / (a * c), centre[1] + v / c]);
      }
      return pts;
    }

    function draw() {
      var L = lam(state.t);
      var R = region();
      var res = best(R, mu, S, L);
      var p = res.point;

      var P = svg.plot(plotStage, {
        x: [0, box[0]], y: [0, box[1]], square: true, maxHeight: 380,
        xLabel: inst.vars[0].label, yLabel: inst.vars[1].label, label: 'The farm region, the objective and its best plan'
      });
      var g = P.g;
      var sx = P.sx;
      var sy = P.sy;
      var clipId = 'qpclip-' + Math.random().toString(36).slice(2, 8);
      var defs = svg.el('defs', null, P.svg);
      svg.el('rect', { x: sx(0), y: sy(box[1]), width: sx(box[0]) - sx(0), height: sy(0) - sy(box[1]) },
        svg.el('clipPath', { id: clipId }, defs));
      var clipped = svg.el('g', { 'clip-path': 'url(#' + clipId + ')' }, g);
      function path(pts) { return pts.map(function (q, i) { return (i ? 'L' : 'M') + sx(q[0]).toFixed(1) + ' ' + sy(q[1]).toFixed(1); }).join(' '); }

      svg.el('polygon', { points: poly.map(function (q) { return sx(q[0]) + ',' + sy(q[1]); }).join(' '),
        fill: C.regionWash, stroke: C.region, 'stroke-width': state.spendAll ? 1 : 1.5, opacity: state.spendAll ? 0.45 : 1 }, clipped);
      if (state.spendAll) {
        svg.el('line', { x1: sx(segment[0][0]), y1: sy(segment[0][1]), x2: sx(segment[1][0]), y2: sy(segment[1][1]),
          stroke: C.region, 'stroke-width': 6, 'stroke-linecap': 'round' }, clipped);
      }

      // contours: straight lines when there is no penalty, ellipses round the dome's top otherwise
      var T = top(mu, S, L);
      if (!T) {
        var v = res.value;
        [v, v * 0.8, v * 0.6].forEach(function (lev, i) {
          var seg = svg.segmentInBox(mu, lev, box);      // the line 7x + 6y = level, cut at the plot's edges
          if (!seg) return;
          svg.el('path', { d: path(seg), fill: 'none', stroke: C.goal, 'stroke-width': i === 0 ? 2 : 1, opacity: i === 0 ? 1 : 0.45 }, clipped);
        });
      } else {
        var rTouch = Math.sqrt(Math.max(0, (value(mu, S, L, T) - res.value) / L));
        var radii = rTouch > 0.3 ? [rTouch, rTouch * 0.66, rTouch * 0.33] : [1.5, 3, 4.5];
        radii.forEach(function (r, i) {
          var touching = rTouch > 0.3 && i === 0;
          svg.el('path', { d: path(ellipse(T, r)) + ' Z', fill: 'none', stroke: C.goal, 'stroke-width': touching ? 2 : 1, opacity: touching ? 1 : 0.45 }, clipped);
        });
        if (T[0] <= box[0] && T[1] <= box[1]) {
          svg.el('circle', { cx: sx(T[0]), cy: sy(T[1]), r: 4, fill: C.surface, stroke: C.goal, 'stroke-width': 2 }, clipped);
        }
      }
      svg.el('path', { d: path(route()), fill: 'none', stroke: C.goal, 'stroke-width': 1.5, 'stroke-dasharray': '3 4', opacity: 0.8 }, clipped);
      svg.el('circle', { cx: sx(p[0]), cy: sy(p[1]), r: 7, fill: C.goal, stroke: C.surface, 'stroke-width': 2 }, g);
      var avoid = [].slice.call(g.querySelectorAll('text:not([aria-hidden])')).map(svg.box).filter(Boolean);
      avoid.push({ x: sx(p[0]) - 9, y: sy(p[1]) - 9, width: 18, height: 18 });
      svg.labelClear(g, [
        { x: sx(p[0]) + 11, y: sy(p[1]) - 8, anchor: 'start' }, { x: sx(p[0]) - 11, y: sy(p[1]) - 8, anchor: 'end' },
        { x: sx(p[0]) + 11, y: sy(p[1]) + 18, anchor: 'start' }, { x: sx(p[0]) - 11, y: sy(p[1]) + 18, anchor: 'end' }
      ], 'best plan', { 'font-weight': 700 }, avoid, { x: 0, y: 0, width: P.W, height: P.H });
      if (T && T[0] <= box[0] && T[1] <= box[1] && Math.hypot(T[0] - p[0], T[1] - p[1]) > 0.4) {
        avoid = [].slice.call(g.querySelectorAll('text:not([aria-hidden])')).map(svg.box).filter(Boolean);
        svg.labelClear(g, [
          { x: sx(T[0]) + 8, y: sy(T[1]) - 8, anchor: 'start' }, { x: sx(T[0]) - 8, y: sy(T[1]) - 8, anchor: 'end' },
          { x: sx(T[0]) + 8, y: sy(T[1]) + 16, anchor: 'start' }
        ], 'top of the dome', null, avoid, { x: 0, y: 0, width: P.W, height: P.H });
      }

      // benefit against risk: every best plan on the route, and this one
      var rt = route();
      var pairs = rt.map(function (q) { return [risk(S, q), mu[0] * q[0] + mu[1] * q[1]]; });
      var maxR = Math.max.apply(null, pairs.map(function (q) { return q[0]; })) * 1.08;
      var maxE = Math.max.apply(null, pairs.map(function (q) { return q[1]; })) * 1.08;
      var Q = svg.plot(frontStage, {
        x: [0, Math.max(1, maxR)], y: [0, Math.max(1, maxE)], aspect: 0.36, maxHeight: 170,
        xLabel: 'Risk (standard deviation of the benefit)', yLabel: 'Expected', label: 'Expected benefit against risk for each best plan'
      });
      svg.el('path', { d: pairs.map(function (q, i) { return (i ? 'L' : 'M') + Q.sx(q[0]).toFixed(1) + ' ' + Q.sy(q[1]).toFixed(1); }).join(' '),
        fill: 'none', stroke: C.goal, 'stroke-width': 1.5, 'stroke-dasharray': '3 4' }, Q.g);
      var here = [risk(S, p), mu[0] * p[0] + mu[1] * p[1]];
      svg.el('circle', { cx: Q.sx(here[0]), cy: Q.sy(here[1]), r: 6, fill: C.goal, stroke: C.surface, 'stroke-width': 2 }, Q.g);

      // the line of text
      var names = tightNames(p);
      var where;
      if (res.where === 'inside' || names.length === 0) {
        where = 'It sits inside the region: no limit is binding. A planner this cautious would rather leave money unspent than take on more risk.';
      } else if (names.length === 1) {
        where = 'It sits on the edge set by the ' + names[0] + ' limit, between two corners.';
      } else {
        where = 'It sits at a corner, where the ' + names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] + ' limits meet.';
      }
      var lead = L === 0 ? 'No penalty for risk: this is the linear programme of module B2. ' : '';
      if (state.spendAll && L > 0) where += ' The budget must be spent, so caution can only change the mix.';
      f.status.textContent = lead + 'Best plan: ' + fmt(p[0], 2) + ' ha of restoration and ' + fmt(p[1], 2) + ' ha of agroforestry. Expected benefit ' +
        fmt(here[1], 1) + ', risk ' + fmt(here[0], 1) + '. ' + where;
    }
    ui.onResize(plotStage, draw);
  };
})();
