/* =================================================================================================
   portfolio-mix.js — two regions, one budget: how the split changes risk
   =================================================================================================
   Module B10. A share w of the effort goes to region A and 1 - w to region B. Each region's benefit
   is uncertain, with an expected value and a spread (standard deviation), and the two are correlated.
     expected(w) = w muA + (1 - w) muB
     variance(w) = w^2 sA^2 + (1 - w)^2 sB^2 + 2 w (1 - w) rho sA sB
   The curve of (risk, expected) over every split bulges to the left of the straight line between
   the two regions whenever rho < 1: that bulge is what diversification buys. A penalty for risk
   picks one split: the w that maximises expected - lambda * variance, a one-dimensional quadratic.
   Pure functions are exported as MIP.portfolio for 90_support/tests/test_widgets.js.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic =============================================================================

  function parts(sd, rho) { return { a: sd[0] * sd[0], b: sd[1] * sd[1], c: rho * sd[0] * sd[1] }; }

  function stats(w, mu, sd, rho) {
    var p = parts(sd, rho);
    var v = Math.max(0, w * w * p.a + (1 - w) * (1 - w) * p.b + 2 * w * (1 - w) * p.c);
    return { mean: w * mu[0] + (1 - w) * mu[1], variance: v, sd: Math.sqrt(v) };
  }

  /** The split with the smallest variance:  w = (sB^2 - rho sA sB) / (sA^2 + sB^2 - 2 rho sA sB). */
  function minVarWeight(sd, rho) {
    var p = parts(sd, rho);
    var den = p.a + p.b - 2 * p.c;                   // the variance of A minus B; 0 only if they move as one
    if (den <= 1e-15) return p.a <= p.b ? 1 : 0;
    return Math.min(1, Math.max(0, (p.b - p.c) / den));
  }

  /** The split that maximises expected - lambda * variance. */
  function bestWeight(mu, sd, rho, lam) {
    var p = parts(sd, rho);
    var den = p.a + p.b - 2 * p.c;
    if (!(lam > 0) || den <= 1e-15) return mu[0] >= mu[1] ? 1 : 0;
    var w = ((mu[0] - mu[1]) / (2 * lam) + p.b - p.c) / den;
    return Math.min(1, Math.max(0, w));
  }

  MIP.portfolio = { stats: stats, minVarWeight: minVarWeight, bestWeight: bestWeight };

  // ==== the figure ================================================================================

  MIP.widgets = MIP.widgets || {};
  MIP.widgets['portfolio-mix'] = function (el, options) {
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var fmt = ui.fmt;
    var d = options.payload || {};
    var mu = d.mu || [10, 7];
    var sd = d.sd || [6, 3];
    var names = d.names || ['Region A', 'Region B'];
    var state = { rho: d.rho === undefined ? 0.2 : d.rho, t: 20 };
    function lam(t) { return t / 200; }                // 0 to 0.5 in steps of 0.005; the page's example is 0.1

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Two regions, one budget',
      sub: names[0] + ' pays ' + mu[0] + ' on average but swings widely (spread ' + sd[0] + '). ' + names[1] + ' pays ' + mu[1] +
        ' and is steadier (spread ' + sd[1] + '). The curve shows every way of splitting the effort between them.'
    });
    var bar = ui.el('div', { class: 'mip-w-stage' });
    f.stage.parentNode.insertBefore(bar, f.controls);
    var legendHolder = ui.el('div');
    f.controls.parentNode.insertBefore(legendHolder, f.controls);
    ui.legend(legendHolder, [
      { label: 'Every split, best part (the efficient frontier)', color: C.goal, kind: 'line' },
      { label: 'Splits no one should choose: another has more benefit and less risk', color: C.goal, kind: 'line', dash: true },
      { label: 'If the regions always moved together', color: C.muted, kind: 'line', dash: true },
      { label: 'Your split', color: C.goal }
    ]);
    ui.slider(f.controls, { label: 'Correlation between the regions', min: -1, max: 1, step: 0.05, value: state.rho,
      format: function (v) { return fmt(v, 2); }, onInput: function (v) { state.rho = v; draw(); } });
    ui.slider(f.controls, { label: 'Penalty for risk', min: 0, max: 100, step: 1, value: state.t,
      format: function (t) { return t === 0 ? 'none' : 'λ = ' + fmt(lam(t), 3); }, onInput: function (t) { state.t = t; draw(); } });

    function draw() {
      var rho = state.rho;
      var L = lam(state.t);
      var curve = [];
      for (var i = 0; i <= 200; i += 1) { var w = i / 200; var s = stats(w, mu, sd, rho); curve.push({ w: w, x: s.sd, y: s.mean }); }
      var wMin = minVarWeight(sd, rho);
      var wBest = bestWeight(mu, sd, rho, L);
      var best = stats(wBest, mu, sd, rho);
      var least = stats(wMin, mu, sd, rho);
      var maxX = Math.max(sd[0], sd[1]) * 1.12;
      var lo = Math.min(mu[0], mu[1]) - 1;
      var hi = Math.max(mu[0], mu[1]) + 1;

      var P = svg.plot(f.stage, { x: [0, maxX], y: [lo, hi], aspect: 0.62, maxHeight: 340,
        xLabel: 'Risk (spread of the total benefit)', yLabel: 'Expected benefit', label: 'Expected benefit against risk for every split' });
      var g = P.g;
      function path(pts) { return pts.map(function (q, i) { return (i ? 'L' : 'M') + P.sx(q.x).toFixed(1) + ' ' + P.sy(q.y).toFixed(1); }).join(' '); }
      // the straight line: what mixing would give if the two always moved together
      svg.el('line', { x1: P.sx(sd[1]), y1: P.sy(mu[1]), x2: P.sx(sd[0]), y2: P.sy(mu[0]), stroke: C.muted, 'stroke-width': 1.2, 'stroke-dasharray': '4 4' }, g);
      // the curve: dashed below the least risky split (dominated), solid above it (efficient)
      var low = mu[0] >= mu[1] ? curve.filter(function (q) { return q.w <= wMin + 1e-9; }) : curve.filter(function (q) { return q.w >= wMin - 1e-9; });
      var high = mu[0] >= mu[1] ? curve.filter(function (q) { return q.w >= wMin - 1e-9; }) : curve.filter(function (q) { return q.w <= wMin + 1e-9; });
      if (low.length > 1) svg.el('path', { d: path(low), fill: 'none', stroke: C.goal, 'stroke-width': 1.5, 'stroke-dasharray': '3 4' }, g);
      if (high.length > 1) svg.el('path', { d: path(high), fill: 'none', stroke: C.goal, 'stroke-width': 3 }, g);
      [[sd[0], mu[0], 'all in ' + names[0]], [sd[1], mu[1], 'all in ' + names[1]]].forEach(function (e) {
        svg.el('circle', { cx: P.sx(e[0]), cy: P.sy(e[1]), r: 4.5, fill: C.surface, stroke: C.ink2, 'stroke-width': 1.6 }, g);
      });
      svg.el('circle', { cx: P.sx(least.sd), cy: P.sy(least.mean), r: 5, fill: C.surface, stroke: C.goal, 'stroke-width': 2 }, g);
      svg.el('circle', { cx: P.sx(best.sd), cy: P.sy(best.mean), r: 7, fill: C.goal, stroke: C.surface, 'stroke-width': 2 }, g);
      var frame = { x: 0, y: 0, width: P.W, height: P.H };
      function tag(x, y, text, attrs) {
        var avoid = [].slice.call(g.querySelectorAll('text:not([aria-hidden])')).map(svg.box).filter(Boolean);
        avoid.push({ x: P.sx(best.sd) - 9, y: P.sy(best.mean) - 9, width: 18, height: 18 });
        svg.labelClear(g, [{ x: P.sx(x) + 9, y: P.sy(y) + 4, anchor: 'start' }, { x: P.sx(x) - 9, y: P.sy(y) + 4, anchor: 'end' },
          { x: P.sx(x), y: P.sy(y) - 11, anchor: 'middle' }, { x: P.sx(x), y: P.sy(y) + 20, anchor: 'middle' }], text, attrs, avoid, frame);
      }
      tag(sd[0], mu[0], 'all in ' + names[0]);
      tag(sd[1], mu[1], 'all in ' + names[1]);
      tag(least.sd, least.mean, 'least risky split');
      tag(best.sd, best.mean, 'your split', { 'font-weight': 700 });

      // the split itself, as one bar
      var W = Math.max(260, Math.floor(bar.clientWidth));
      var s2 = bar.querySelector('svg') || svg.el('svg', { role: 'img' }, bar);
      svg.clear(s2);
      s2.setAttribute('viewBox', '0 0 ' + W + ' 46');
      s2.setAttribute('width', W);
      s2.setAttribute('height', 46);
      s2.setAttribute('aria-label', Math.round(100 * wBest) + ' per cent of the effort in ' + names[0]);
      var xA = 8 + (W - 16) * wBest;
      svg.el('rect', { x: 8, y: 6, width: Math.max(0, xA - 8), height: 18, fill: C.ink2 }, s2);
      svg.el('rect', { x: xA, y: 6, width: Math.max(0, W - 8 - xA), height: 18, fill: C.axis }, s2);
      svg.el('text', { x: 8, y: 40, 'font-size': 12.5, fill: C.ink2 }, s2, names[0] + ' ' + Math.round(100 * wBest) + '%');
      svg.el('text', { x: W - 8, y: 40, 'font-size': 12.5, fill: C.ink2, 'text-anchor': 'end' }, s2, names[1] + ' ' + Math.round(100 * (1 - wBest)) + '%');

      var steadier = sd[0] <= sd[1] ? names[0] : names[1];
      var bulge = rho >= 0.999 ? 'With a correlation of 1 the regions always move together, the curve is the straight line, and splitting removes no risk. '
        : (least.sd < 1e-6 ? 'With a correlation of −1 one region\'s bad years are the other\'s good years, and the least risky split removes all risk. '
          : 'The least risky split, ' + Math.round(100 * wMin) + '% in ' + names[0] + ', has a risk of ' + fmt(least.sd, 2) + ', ' +
            (least.sd < Math.min(sd[0], sd[1]) - 1e-9 ? 'less than ' + steadier + ' alone (' + fmt(Math.min(sd[0], sd[1]), 2) + '). ' : 'no less than ' + steadier + ' alone. '));
      f.status.textContent = bulge + (L === 0 ? 'With no penalty for risk, all the effort goes where the average is highest. '
        : 'With this penalty the best split is ' + Math.round(100 * wBest) + '% in ' + names[0] + ': expected ' + fmt(best.mean, 2) + ', risk ' + fmt(best.sd, 2) + '.');
    }
    ui.onResize(f.stage, draw);
  };
})();
