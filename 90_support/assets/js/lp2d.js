/* =================================================================================================
   lp2d.js — the maths behind the interactive figures (no drawing code in this file)
   =================================================================================================
   Everything here works on problems with two variables, x and y, so that it can be drawn.
   A problem is   { sense: 'max'|'min', c: [c1, c2], cons: [{id, label, a: [a1, a2], op, b}],
                    bounds?: { x: [lo, hi], y: [lo, hi] } }      (bounds default to x, y >= 0)

   Tested from the command line against answers computed by HiGHS:
       Rscript 90_support/tests/make_expected.R  &&  node 90_support/tests/test_lp2d.js
   ================================================================================================= */
(function (rootObj) {
  'use strict';

  var EPS = 1e-9;

  // ==== small helpers ============================================================================

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function isWhole(v) { return Math.abs(v - Math.round(v)) < 1e-6; }
  function tidy(v) { var r = Math.round(v * 1e10) / 1e10; return r === 0 ? 0 : r; }
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }

  function boundsOf(p) {
    var b = p.bounds || {};
    var x = b.x || [0, Infinity];
    var y = b.y || [0, Infinity];
    // JSON turns Infinity into null; accept that spelling too
    return { x: [x[0], x[1] === null ? Infinity : x[1]], y: [y[0], y[1] === null ? Infinity : y[1]] };
  }

  /** The same problem with one right-hand side changed. */
  function withRhs(p, id, b) {
    var q = clone(p);
    q.bounds = p.bounds ? boundsOf(p) : undefined;
    q.cons.forEach(function (k) { if (k.id === id) k.b = b; });
    return q;
  }

  /** The same problem with one constraint's coefficients changed. */
  function withCoef(p, id, a) {
    var q = clone(p);
    q.bounds = p.bounds ? boundsOf(p) : undefined;
    q.cons.forEach(function (k) { if (k.id === id) k.a = [a[0], a[1]]; });
    return q;
  }

  /** The same problem with new variable bounds {x: [lo, hi], y: [lo, hi]}. */
  function withBounds(p, bounds) {
    var q = clone(p);
    q.bounds = { x: [bounds.x[0], bounds.x[1]], y: [bounds.y[0], bounds.y[1]] };
    return q;
  }

  /** Every rule of the problem as a half-plane  a . (x, y) <= b. */
  function halfPlanes(p) {
    var bd = boundsOf(p);
    var hs = [
      { a: [-1, 0], b: -bd.x[0], id: 'x_lo', kind: 'bound' },
      { a: [0, -1], b: -bd.y[0], id: 'y_lo', kind: 'bound' }
    ];
    if (isFinite(bd.x[1])) hs.push({ a: [1, 0], b: bd.x[1], id: 'x_hi', kind: 'bound' });
    if (isFinite(bd.y[1])) hs.push({ a: [0, 1], b: bd.y[1], id: 'y_hi', kind: 'bound' });
    p.cons.forEach(function (k) {
      if (k.op === '<=' || k.op === '=') hs.push({ a: [k.a[0], k.a[1]], b: k.b, id: k.id, kind: 'con', sign: 1 });
      if (k.op === '>=' || k.op === '=') hs.push({ a: [-k.a[0], -k.a[1]], b: -k.b, id: k.id, kind: 'con', sign: -1 });
    });
    return hs;
  }

  function slackOf(h, x, y) { return h.b - (h.a[0] * x + h.a[1] * y); }
  function tolOf(h) { return EPS * Math.max(1, Math.abs(h.b)); }

  /** Does the plan (x, y) obey every rule? */
  function feasible(p, x, y) {
    return halfPlanes(p).every(function (h) { return slackOf(h, x, y) >= -tolOf(h); });
  }

  // ==== corners of the feasible region ==========================================================

  /** All corner points of the feasible region, each with the ids of the rules that meet there. */
  function vertices(p) {
    var hs = halfPlanes(p);
    var out = [];
    for (var i = 0; i < hs.length; i += 1) {
      for (var j = i + 1; j < hs.length; j += 1) {
        var det = hs[i].a[0] * hs[j].a[1] - hs[i].a[1] * hs[j].a[0];
        if (Math.abs(det) < 1e-12) continue;
        var x = (hs[i].b * hs[j].a[1] - hs[i].a[1] * hs[j].b) / det;
        var y = (hs[i].a[0] * hs[j].b - hs[i].b * hs[j].a[0]) / det;
        var inside = true;
        for (var k = 0; k < hs.length; k += 1) {
          if (slackOf(hs[k], x, y) < -tolOf(hs[k])) { inside = false; break; }
        }
        if (!inside) continue;
        var seen = false;
        for (var m = 0; m < out.length; m += 1) {
          if (Math.abs(out[m].x - x) < 1e-7 && Math.abs(out[m].y - y) < 1e-7) { seen = true; break; }
        }
        if (!seen) out.push({ x: tidy(x), y: tidy(y) });
      }
    }
    out.forEach(function (v) {
      v.active = hs.filter(function (h) { return Math.abs(slackOf(h, v.x, v.y)) < 1e-7; });
    });
    return out;
  }

  function objective(p, x, y) { return p.c[0] * x + p.c[1] * y; }
  function senseSign(p) { return p.sense === 'min' ? -1 : 1; }

  /** Solve the linear programme: the best corner, or a statement that there is none. */
  function solve(p) {
    var vs = vertices(p);
    if (vs.length === 0) return { status: 'infeasible' };
    var hs = halfPlanes(p);
    var sg = senseSign(p);

    // Unbounded? Look for a direction that stays inside for ever and keeps improving.
    for (var i = 0; i < hs.length; i += 1) {
      var dirs = [[-hs[i].a[1], hs[i].a[0]], [hs[i].a[1], -hs[i].a[0]]];
      for (var d = 0; d < 2; d += 1) {
        var dir = dirs[d];
        var stays = hs.every(function (h) { return h.a[0] * dir[0] + h.a[1] * dir[1] <= 1e-12; });
        if (stays && sg * (p.c[0] * dir[0] + p.c[1] * dir[1]) > 1e-12) return { status: 'unbounded' };
      }
    }

    var best = null;
    vs.forEach(function (v) {
      var val = objective(p, v.x, v.y);
      if (best === null || sg * (val - best.value) > EPS ||
          (Math.abs(val - best.value) <= EPS && (v.x < best.x - EPS || (Math.abs(v.x - best.x) <= EPS && v.y < best.y)))) {
        best = { x: v.x, y: v.y, value: val, active: v.active };
      }
    });
    return {
      status: 'optimal',
      x: best.x,
      y: best.y,
      value: tidy(best.value),
      binding: best.active.filter(function (h) { return h.kind === 'con'; }).map(function (h) { return h.id; }),
      bindingBounds: best.active.filter(function (h) { return h.kind === 'bound'; }).map(function (h) { return h.id; })
    };
  }

  /** Shadow prices: the change in the best value per unit increase of each right-hand side. */
  function duals(p) {
    var out = {};
    p.cons.forEach(function (k) { out[k.id] = 0; });
    var s = solve(p);
    if (s.status !== 'optimal') return out;
    var active = vertices(p).filter(function (v) {
      return Math.abs(v.x - s.x) < 1e-7 && Math.abs(v.y - s.y) < 1e-7;
    })[0].active;
    var sg = senseSign(p);
    var c = [sg * p.c[0], sg * p.c[1]];
    for (var i = 0; i < active.length; i += 1) {
      for (var j = i + 1; j < active.length; j += 1) {
        var a = active[i].a;
        var b = active[j].a;
        var det = a[0] * b[1] - a[1] * b[0];
        if (Math.abs(det) < 1e-12) continue;
        var ui = (c[0] * b[1] - c[1] * b[0]) / det;
        var uj = (a[0] * c[1] - a[1] * c[0]) / det;
        if (ui < -1e-9 || uj < -1e-9) continue;
        if (active[i].kind === 'con') out[active[i].id] = tidy(sg * ui * active[i].sign);
        if (active[j].kind === 'con') out[active[j].id] = tidy(sg * uj * active[j].sign);
        return out;
      }
    }
    return out;
  }

  // ==== shapes for drawing ======================================================================

  /** The feasible region as an ordered list of [x, y] corners, clipped to the plotting window. */
  function polygon(p, box) {
    var bd = boundsOf(p);
    var poly = [[bd.x[0], bd.y[0]], [box[0], bd.y[0]], [box[0], box[1]], [bd.x[0], box[1]]];
    var hs = halfPlanes(p);
    for (var i = 0; i < hs.length && poly.length > 0; i += 1) {
      var h = hs[i];
      var next = [];
      for (var k = 0; k < poly.length; k += 1) {
        var cur = poly[k];
        var prev = poly[(k + poly.length - 1) % poly.length];
        var sc = slackOf(h, cur[0], cur[1]);
        var sp = slackOf(h, prev[0], prev[1]);
        var inC = sc >= -tolOf(h);
        var inP = sp >= -tolOf(h);
        if (inC !== inP) {
          var t = sp / (sp - sc);
          next.push([prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])]);
        }
        if (inC) next.push(cur);
      }
      poly = next;
    }
    var out = [];
    poly.forEach(function (pt) {
      var q = [tidy(pt[0]), tidy(pt[1])];
      var dup = out.some(function (o) { return Math.abs(o[0] - q[0]) < 1e-7 && Math.abs(o[1] - q[1]) < 1e-7; });
      if (!dup) out.push(q);
    });
    return out;
  }

  /** Corners in counter-clockwise order (for a bounded region). */
  function orderedCorners(p) {
    var vs = vertices(p);
    if (vs.length < 3) return vs.map(function (v) { return [v.x, v.y]; });
    var cx = 0;
    var cy = 0;
    vs.forEach(function (v) { cx += v.x / vs.length; cy += v.y / vs.length; });
    return vs
      .map(function (v) { return [v.x, v.y]; })
      .sort(function (a, b) { return Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx); });
  }

  /** The simplex method's picture: walk from corner to neighbouring corner, uphill, until stuck. */
  function simplexPath(p, start) {
    if (solve(p).status !== 'optimal') return [];
    var cs = orderedCorners(p);
    var n = cs.length;
    var sg = senseSign(p);
    var at = 0;
    var bestD = Infinity;
    cs.forEach(function (c, i) {
      var d = Math.hypot(c[0] - start[0], c[1] - start[1]);
      if (d < bestD) { bestD = d; at = i; }
    });
    var path = [cs[at]];
    for (var step = 0; step < n; step += 1) {
      var here = cs[at];
      var options = [(at + 1) % n, (at + n - 1) % n];
      var pick = -1;
      var bestRate = 1e-12;
      options.forEach(function (o) {
        var gain = sg * (objective(p, cs[o][0], cs[o][1]) - objective(p, here[0], here[1]));
        var rate = gain / Math.hypot(cs[o][0] - here[0], cs[o][1] - here[1]);
        if (rate > bestRate) { bestRate = rate; pick = o; }
      });
      if (pick < 0) break;
      at = pick;
      path.push(cs[at]);
    }
    return path;
  }

  /** The interior-point method's picture: a path through the middle that bends to the optimum. */
  function centralPath(p, n) {
    var s = solve(p);
    if (s.status !== 'optimal') return [];
    var hs = halfPlanes(p);
    var vs = vertices(p);
    if (vs.length < 3) return [];
    var sg = senseSign(p);
    var c = [sg * p.c[0], sg * p.c[1]];
    var x = [0, 0];
    var lo = Infinity;
    var hi = -Infinity;
    vs.forEach(function (v) {
      x[0] += v.x / vs.length; x[1] += v.y / vs.length;
      var val = sg * objective(p, v.x, v.y);
      lo = Math.min(lo, val); hi = Math.max(hi, val);
    });
    var range = Math.max(hi - lo, 1e-9);
    var m = hs.length;
    var t0 = 0.02 * m / range;
    var t1 = 1e5 * m / range;

    function f(pt, t) {
      var v = -t * (c[0] * pt[0] + c[1] * pt[1]);
      for (var i = 0; i < m; i += 1) {
        var sl = slackOf(hs[i], pt[0], pt[1]);
        if (sl <= 0) return Infinity;
        v -= Math.log(sl);
      }
      return v;
    }
    function centre(pt, t) {
      for (var iter = 0; iter < 80; iter += 1) {
        var g = [-t * c[0], -t * c[1]];
        var h11 = 0;
        var h12 = 0;
        var h22 = 0;
        for (var i = 0; i < m; i += 1) {
          var a = hs[i].a;
          var sl = slackOf(hs[i], pt[0], pt[1]);
          g[0] += a[0] / sl; g[1] += a[1] / sl;
          h11 += a[0] * a[0] / (sl * sl); h12 += a[0] * a[1] / (sl * sl); h22 += a[1] * a[1] / (sl * sl);
        }
        var det = h11 * h22 - h12 * h12;
        if (Math.abs(det) < 1e-300) break;
        var dx = -(h22 * g[0] - h12 * g[1]) / det;
        var dy = -(-h12 * g[0] + h11 * g[1]) / det;
        var decrement = -(g[0] * dx + g[1] * dy);
        if (decrement < 1e-18) break;
        var stepLen = 1;
        var f0 = f(pt, t);
        while (stepLen > 1e-14 && f([pt[0] + stepLen * dx, pt[1] + stepLen * dy], t) > f0 - 0.25 * stepLen * decrement) {
          stepLen *= 0.5;
        }
        pt = [pt[0] + stepLen * dx, pt[1] + stepLen * dy];
      }
      return pt;
    }

    var out = [];
    for (var k = 0; k < n; k += 1) {
      var t = t0 * Math.pow(t1 / t0, n === 1 ? 1 : k / (n - 1));
      x = centre(x, t);
      out.push([x[0], x[1]]);
    }
    return out;
  }

  // ==== whole numbers ===========================================================================

  /** Every feasible plan made of whole numbers, inside the window [0..box[0]] x [0..box[1]]. */
  function latticePoints(p, box) {
    var bd = boundsOf(p);
    var out = [];
    var x0 = Math.ceil(bd.x[0] - 1e-9);
    var y0 = Math.ceil(bd.y[0] - 1e-9);
    var x1 = Math.floor(Math.min(box[0], bd.x[1]) + 1e-9);
    var y1 = Math.floor(Math.min(box[1], bd.y[1]) + 1e-9);
    for (var x = x0; x <= x1; x += 1) {
      for (var y = y0; y <= y1; y += 1) {
        if (feasible(p, x, y)) out.push([x, y]);
      }
    }
    return out;
  }

  /** The best whole-number plan, found by simply trying them all (fine for a tiny problem). */
  function solveInteger(p, box) {
    var pts = latticePoints(p, box);
    if (pts.length === 0) return { status: 'infeasible' };
    var sg = senseSign(p);
    var best = null;
    pts.forEach(function (pt) {
      var val = objective(p, pt[0], pt[1]);
      if (best === null || sg * (val - best.value) > EPS) best = { x: pt[0], y: pt[1], value: val };
    });
    return { status: 'optimal', x: best.x, y: best.y, value: tidy(best.value) };
  }

  /** Mixed problem: types is ['C'|'I'|'B', 'C'|'I'|'B'] for x and y. */
  function solveMixed(p, types, box) {
    var discrete = [types[0] !== 'C', types[1] !== 'C'];
    if (discrete[0] && discrete[1]) return solveInteger(p, box || p.box);
    if (!discrete[0] && !discrete[1]) return solve(p);
    var v = discrete[0] ? 'x' : 'y';
    var other = discrete[0] ? 'y' : 'x';
    var bd = boundsOf(p);
    var top = types[discrete[0] ? 0 : 1] === 'B' ? 1 : Math.floor((box || p.box)[discrete[0] ? 0 : 1]);
    var sg = senseSign(p);
    var best = null;
    for (var k = Math.ceil(bd[v][0]); k <= Math.min(top, bd[v][1]); k += 1) {
      var b2 = {};
      b2[v] = [k, k];
      b2[other] = bd[other];
      var s = solve(withBounds(p, b2));
      if (s.status === 'optimal' && (best === null || sg * (s.value - best.value) > EPS)) best = s;
    }
    return best === null ? { status: 'infeasible' } : { status: 'optimal', x: best.x, y: best.y, value: best.value };
  }

  /** Smallest convex shape holding every whole-number plan: corners, counter-clockwise. */
  function integerHull(p, box) {
    var pts = latticePoints(p, box).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    if (pts.length < 3) return pts;
    function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
    var lower = [];
    pts.forEach(function (pt) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop();
      lower.push(pt);
    });
    var upper = [];
    pts.slice().reverse().forEach(function (pt) {
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0) upper.pop();
      upper.push(pt);
    });
    lower.pop();
    upper.pop();
    return lower.concat(upper);
  }

  /** The sides of the whole-number hull as inequalities  a . (x, y) <= b  with whole coefficients. */
  function hullFacets(p, box) {
    var hull = integerHull(p, box);
    if (hull.length < 3) return [];
    return hull.map(function (p1, i) {
      var p2 = hull[(i + 1) % hull.length];
      var a = [p2[1] - p1[1], -(p2[0] - p1[0])];
      var g = gcd(a[0], a[1]);
      a = [a[0] / g, a[1] / g];
      return { a: a, b: a[0] * p1[0] + a[1] * p1[1], from: p1, to: p2 };
    });
  }

  /** Cutting planes: repeatedly add the hull side that the current fractional optimum breaks most. */
  function hullCuts(p, box) {
    var facets = hullFacets(p, box);
    var cur = clone(p);
    cur.bounds = p.bounds ? boundsOf(p) : undefined;
    var rounds = [];
    for (var r = 0; r < facets.length; r += 1) {
      var s = solve(cur);
      if (s.status !== 'optimal') break;
      if (isWhole(s.x) && isWhole(s.y)) break;
      var pick = null;
      var worst = 1e-9;
      facets.forEach(function (fc) {
        var viol = (fc.a[0] * s.x + fc.a[1] * s.y - fc.b) / Math.hypot(fc.a[0], fc.a[1]);
        if (viol > worst) { worst = viol; pick = fc; }
      });
      if (pick === null) break;
      var id = 'cut' + (rounds.length + 1);
      cur.cons.push({ id: id, label: 'Cut ' + (rounds.length + 1), a: pick.a, op: '<=', b: pick.b });
      var after = solve(cur);
      rounds.push({
        id: id, a: pick.a, b: pick.b, from: pick.from, to: pick.to,
        before: { x: s.x, y: s.y, value: s.value },
        after: { x: after.x, y: after.y, value: after.value }
      });
    }
    return rounds;
  }

  /**
   * A rounding cut (the Chvatal-Gomory idea). Multiply each "<=" constraint by a non-negative
   * number, add them up, then round every coefficient and the right-hand side down. Because the
   * variables are whole and non-negative, the rounded inequality is still obeyed by every
   * whole-number plan. multipliers is {constraintId: number}.
   */
  function roundingCut(p, multipliers) {
    var a = [0, 0];
    var b = 0;
    p.cons.forEach(function (k) {
      var u = multipliers[k.id] || 0;
      if (u === 0) return;
      if (k.op !== '<=' || u < 0) throw new Error('roundingCut needs "<=" constraints and non-negative multipliers');
      a[0] += u * k.a[0]; a[1] += u * k.a[1]; b += u * k.b;
    });
    var clean = function (v) { return Math.floor(v + 1e-9); };
    return { a: [clean(a[0]), clean(a[1])], b: clean(b), raw: tidy(b), rawA: [tidy(a[0]), tidy(a[1])] };
  }

  /** The cuts used in module B6: one rounding cut, then the strongest cuts, each with before/after. */
  function cutSequence(p, multipliers, box) {
    var first = roundingCut(p, multipliers);
    var cur = clone(p);
    cur.bounds = p.bounds ? boundsOf(p) : undefined;
    var before = solve(cur);
    cur.cons.push({ id: 'round', label: 'Rounding cut', a: first.a, op: '<=', b: first.b });
    var after = solve(cur);
    var out = [{
      id: 'round', kind: 'rounding', a: first.a, b: first.b, raw: first.raw,
      before: { x: before.x, y: before.y, value: before.value }, after: { x: after.x, y: after.y, value: after.value }
    }];
    hullCuts(cur, box).forEach(function (r) { r.kind = 'strongest'; out.push(r); });
    return out;
  }

  // ==== branch-and-bound ========================================================================

  /**
   * A complete branch-and-bound search, recorded step by step.
   * opts.strategy  'best' (always open the most promising node) | 'dfs' (dive down the tree)
   * opts.branch    'most-fractional' | 'first'
   * opts.first     'down' | 'up'   which child a dive explores first (default 'down')
   */
  function bnb(p, opts) {
    opts = opts || {};
    var strategy = opts.strategy || 'best';
    var rule = opts.branch || 'most-fractional';
    var firstDir = opts.first || 'down';
    var sg = senseSign(p);
    var nodes = [];
    var steps = [];
    var open = [];
    var incumbent = null;
    function better(a, b) { return sg * (a - b) > EPS; }

    function make(parent, bounds, via) {
      var n = {
        id: nodes.length, parent: parent ? parent.id : null, depth: parent ? parent.depth + 1 : 0,
        bounds: bounds, via: via, lp: null, status: 'open', order: null,
        inherited: parent ? parent.lp.value : null
      };
      nodes.push(n);
      open.push(n);
      return n;
    }
    make(null, boundsOf(p), null);

    var order = 0;
    while (open.length > 0) {
      var idx = open.length - 1;
      if (strategy === 'best') {
        idx = 0;
        for (var i = 1; i < open.length; i += 1) {
          var a = open[i].inherited;
          var b = open[idx].inherited;
          if (b !== null && (a === null || better(a, b))) idx = i;
        }
      }
      var node = open.splice(idx, 1)[0];
      node.order = order;
      order += 1;

      var s = solve(withBounds(p, node.bounds));
      if (s.status !== 'optimal') {
        node.status = 'infeasible';
        node.lp = { status: s.status };
      } else {
        node.lp = { status: 'optimal', x: s.x, y: s.y, value: s.value };
        if (incumbent !== null && !better(s.value, incumbent.value)) {
          node.status = 'pruned-bound';
        } else if (isWhole(s.x) && isWhole(s.y)) {
          node.status = 'integer';
          incumbent = { x: Math.round(s.x), y: Math.round(s.y), value: s.value, node: node.id };
        } else {
          node.status = 'branched';
          var fx = Math.min(s.x - Math.floor(s.x), Math.ceil(s.x) - s.x);
          var fy = Math.min(s.y - Math.floor(s.y), Math.ceil(s.y) - s.y);
          var v = 'x';
          if (rule === 'first') v = isWhole(s.x) ? 'y' : 'x';
          else v = (fy > fx + 1e-9) ? 'y' : (isWhole(s.x) ? 'y' : 'x');
          var fl = Math.floor(s[v] + 1e-9);
          var down = { x: node.bounds.x.slice(), y: node.bounds.y.slice() };
          var up = { x: node.bounds.x.slice(), y: node.bounds.y.slice() };
          down[v][1] = Math.min(down[v][1], fl);
          up[v][0] = Math.max(up[v][0], fl + 1);
          node.branch = { v: v, value: s[v], floor: fl };
          var viaDown = { v: v, dir: 'down', bound: fl };
          var viaUp = { v: v, dir: 'up', bound: fl + 1 };
          // a dive takes the most recently created node, so create the preferred child last
          if (firstDir === 'down') { make(node, up, viaUp); make(node, down, viaDown); }
          else { make(node, down, viaDown); make(node, up, viaUp); }
        }
      }

      var bound = incumbent !== null ? incumbent.value : -sg * Infinity;
      open.forEach(function (o) { if (better(o.inherited, bound)) bound = o.inherited; });
      steps.push({
        node: node.id,
        incumbent: incumbent !== null ? incumbent.value : null,
        incumbentPoint: incumbent !== null ? [incumbent.x, incumbent.y] : null,
        incumbentNode: incumbent !== null ? incumbent.node : null,
        bound: bound,
        open: open.map(function (o) { return o.id; })
      });
    }
    return {
      nodes: nodes,
      steps: steps,
      best: incumbent !== null ? { x: incumbent.x, y: incumbent.y, value: incumbent.value, node: incumbent.node } : null
    };
  }

  // ==== value function ==========================================================================

  /** Best value as one right-hand side changes: [{b, value}], value null where nothing is feasible. */
  function valueFunction(p, consId, from, to, step, integer, box) {
    var n = Math.round((to - from) / step);
    var out = [];
    for (var i = 0; i <= n; i += 1) {
      var b = tidy(from + i * step);
      var q = withRhs(p, consId, b);
      var s = integer ? solveInteger(q, box || p.box) : solve(q);
      out.push({ b: b, value: s.status === 'optimal' ? s.value : null });
    }
    return out;
  }

  // ==== export ==================================================================================

  var api = {
    solve: solve, duals: duals, feasible: feasible, vertices: vertices, halfPlanes: halfPlanes,
    polygon: polygon, orderedCorners: orderedCorners, simplexPath: simplexPath, centralPath: centralPath,
    latticePoints: latticePoints, solveInteger: solveInteger, solveMixed: solveMixed,
    integerHull: integerHull, hullFacets: hullFacets, hullCuts: hullCuts, bnb: bnb,
    roundingCut: roundingCut, cutSequence: cutSequence,
    valueFunction: valueFunction, withRhs: withRhs, withCoef: withCoef, withBounds: withBounds,
    objective: objective, isWhole: isWhole
  };
  rootObj.MIP = rootObj.MIP || {};
  rootObj.MIP.lp2d = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
