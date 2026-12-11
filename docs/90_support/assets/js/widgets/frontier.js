/* =================================================================================================
   frontier.js — the best trade-offs between income and habitat, and the two ways of finding them
   =================================================================================================
   Module C9. Every point is a plan for lab D3's landscape that no other plan beats on both income
   and habitat: the Pareto frontier, found by HiGHS with the epsilon-constraint method (the most
   income for each habitat floor). Two sliders pick a plan from it: a weight (the plan with the
   best weighted sum of the two, scaled) and a habitat floor (the plan with the most income that
   meets it). Points that no weight can pick are drawn hollow.
   Data: 90_support/data/sim/c9_frontier.json (90_support/R/simulations/c9_frontier.R). The
   arithmetic is weighted(), floor() and reachable(), checked by 90_support/tests/test_widgets.js
   against the R record of which plans some weight reached.
   Colour: frontier plans = teal green; hollow = only a floor finds them; picks = dark violet ring.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  function ranges(points) {
    var inc = points.map(function (p) { return p.income; }), hab = points.map(function (p) { return p.habitat; });
    return { inc: Math.max.apply(null, inc) - Math.min.apply(null, inc), hab: Math.max.apply(null, hab) - Math.min.apply(null, hab) };
  }
  /** The plan with the best weighted sum: (1 - w) income / range + w habitat / range. */
  function weighted(points, w) {
    var r = ranges(points), best = -1, score = -Infinity;
    points.forEach(function (p, i) {
      var s = (1 - w) * p.income / r.inc + w * p.habitat / r.hab;
      if (s > score + 1e-12) { score = s; best = i; }
    });
    return best;
  }
  /** The plan with the most income among those with at least `minimum` habitat. */
  function floor(points, minimum) {
    var best = -1;
    points.forEach(function (p, i) { if (p.habitat >= minimum - 1e-9 && (best < 0 || p.income > points[best].income + 1e-12)) best = i; });
    return best;
  }
  /** Which plans some weight from 0 to 1, in steps of 0.01, picks (as R did). */
  function reachable(points) {
    var hit = points.map(function () { return false; });
    for (var k = 0; k <= 100; k++) hit[weighted(points, k / 100)] = true;
    return hit;
  }
  MIP.frontier = { weighted: weighted, floor: floor, reachable: reachable };

  // ==== the figure ===============================================================================

  MIP.widgets['frontier'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.points) throw new Error('frontier: no data');
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var pts = d.points.slice().sort(function (a, b) { return a.habitat - b.habitat; });
    var hit = reachable(pts);
    var minH = pts[0].habitat, maxH = pts[pts.length - 1].habitat;
    var state = { mode: 'weight', w: 0.5, floor: Math.round((minH + maxH) / 2) };
    function dollars(k) { return '$' + Math.round(1000 * k).toLocaleString('en-AU'); }

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Every best trade-off, and how to find it',
      sub: 'Each point is a plan that no other plan beats on both income and habitat. Pick a plan with a weight between the two, or with a floor under habitat, and see which plans each way can reach.'
    });
    var stats = ui.el('div', { class: 'mip-w-stats' });
    el.insertBefore(stats, f.controls);
    function stat(label) {
      var box = ui.el('div', null, stats);
      ui.el('span', { class: 'mip-w-stat-label' }, box, label);
      return ui.el('span', { class: 'mip-w-stat-value' }, box, '');
    }
    var incOut = stat('Income of the plan picked');
    var habOut = stat('Habitat');
    var reachOut = stat('Plans a weight can reach');
    ui.legend(el, [
      { color: '#22a884', label: 'A weight can pick it', kind: 'dot' },
      { color: '#fcfcfb', label: 'Only a floor can pick it', border: '2px solid #22a884' },
      { color: '#fcfcfb', label: 'The plan picked', border: '3px solid #440154' }
    ]);
    el.insertBefore(el.lastChild, f.controls);
    var seg = ui.segmented(f.controls, [{ value: 'weight', label: 'Pick by a weight' }, { value: 'floor', label: 'Pick by a floor' }], 'weight',
      function (v) { state.mode = v; draw(); }, 'How to pick a plan');
    ui.slider(f.controls, {
      label: 'Weight on habitat', min: 0, max: 1, step: 0.01, value: state.w,
      format: function (v) { return Math.round(100 * v) + '%'; }, onInput: function (v) { state.w = v; state.mode = 'weight'; syncSeg(); draw(); }
    });
    ui.slider(f.controls, {
      label: 'Habitat floor', min: minH, max: maxH, step: 0.5, value: state.floor,
      format: function (v) { return String(v); }, onInput: function (v) { state.floor = v; state.mode = 'floor'; syncSeg(); draw(); }
    });
    function syncSeg() {
      Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b, i) { b.setAttribute('aria-pressed', (i === 0) === (state.mode === 'weight') ? 'true' : 'false'); });
    }

    function draw() {
      var pick = state.mode === 'weight' ? weighted(pts, state.w) : floor(pts, state.floor);
      var incs = pts.map(function (p) { return p.income; });
      var lo = Math.floor(Math.min.apply(null, incs) / 20) * 20, hi = Math.ceil(Math.max.apply(null, incs) / 20) * 20;
      var P = svg.plot(f.stage, {
        x: [Math.floor(minH / 10) * 10, Math.ceil(maxH / 10) * 10], y: [lo, hi], aspect: 0.55, maxHeight: 320,
        xLabel: 'Habitat (forest plots, shade counting half)', yLabel: 'Income ($1,000 a year)',
        xTickFormat: function (v) { return String(Math.round(v)); }, yTickFormat: function (v) { return String(Math.round(v)); },
        label: 'The frontier of plans by habitat and income, with the plan picked marked'
      });
      var hull = pts.filter(function (p, i) { return hit[i]; }).map(function (p) { return P.sx(p.habitat) + ',' + P.sy(p.income); });
      svg.el('polyline', { points: hull.join(' '), fill: 'none', stroke: '#22a884', 'stroke-width': 1.4, 'stroke-dasharray': '4 3' }, P.g);
      pts.forEach(function (p, i) {
        svg.el('circle', { cx: P.sx(p.habitat), cy: P.sy(p.income), r: 3.6, fill: hit[i] ? '#22a884' : '#fcfcfb', stroke: hit[i] ? C.ink : '#22a884', 'stroke-width': hit[i] ? 0.8 : 1.6 }, P.g);
      });
      if (state.mode === 'floor') {
        svg.el('line', { x1: P.sx(state.floor), x2: P.sx(state.floor), y1: P.sy(lo), y2: P.sy(hi), stroke: C.ink2, 'stroke-width': 1.2, 'stroke-dasharray': '5 4' }, P.g);
      }
      var q = pts[pick];
      svg.el('circle', { cx: P.sx(q.habitat), cy: P.sy(q.income), r: 9, fill: 'none', stroke: '#440154', 'stroke-width': 3 }, P.g);
      incOut.textContent = dollars(q.income);
      habOut.textContent = String(q.habitat);
      var n = hit.filter(Boolean).length;
      reachOut.textContent = n + ' of ' + pts.length;
      f.status.textContent = (state.mode === 'weight'
        ? 'With ' + Math.round(100 * state.w) + '% of the weight on habitat, the weighted sum picks the plan with ' + q.habitat + ' units of habitat and ' + dollars(q.income) + ' a year. '
        : 'With a floor of ' + state.floor + ' units of habitat, the plan with the most income has ' + q.habitat + ' units and earns ' + dollars(q.income) + ' a year. ') +
        'No weight, however it is set, can pick the ' + (pts.length - n) + ' hollow plans; a floor reaches every one.';
    }
    ui.onResize(f.stage, draw);
  };
})();
