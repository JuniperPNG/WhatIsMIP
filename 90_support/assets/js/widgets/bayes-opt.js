/* =================================================================================================
   bayes-opt.js — Bayesian optimisation of a slow simulation, one run at a time
   =================================================================================================
   Module B12. The "simulation" is an invented net benefit of a pest-control programme as a function
   of its intensity (0 to 1). It has two good regimes, a cheap one near 0.25 and a better one near
   0.7. The reader sees only the runs made so far. A Gaussian process turns those runs into a guess
   of the whole curve with an uncertainty band; expected improvement says where the next run is most
   worth making. Fixed settings, chosen once for this curve: a squared-exponential kernel with
   length-scale 0.12, a prior spread of 4, and a tiny noise. In practice these are estimated from the
   runs. Pure functions are exported as MIP.bayesopt for 90_support/tests/test_widgets.js.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic =============================================================================

  var ELL = 0.12;          // length-scale: how far apart two settings must be before their results differ freely
  var SF = 4;              // prior spread of the curve
  var NOISE = 1e-6;        // a tiny jitter: the simulation gives the same answer twice

  /** The invented simulation. */
  function truth(x) {
    return 6 * Math.exp(-Math.pow((x - 0.25) / 0.09, 2)) + 8.5 * Math.exp(-Math.pow((x - 0.7) / 0.11, 2)) - 1.5 * x;
  }
  function grid() { var g = []; for (var i = 0; i <= 500; i += 1) g.push(i / 500); return g; }
  function kern(a, b) { var d = (a - b) / ELL; return SF * SF * Math.exp(-0.5 * d * d); }

  function cholesky(A) {
    var n = A.length, L = [];
    for (var i = 0; i < n; i += 1) {
      L.push(new Array(n).fill(0));
      for (var j = 0; j <= i; j += 1) {
        var s = A[i][j];
        for (var k = 0; k < j; k += 1) s -= L[i][k] * L[j][k];
        L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j][j];
      }
    }
    return L;
  }
  function forward(L, b) { var x = []; for (var i = 0; i < L.length; i += 1) { var s = b[i]; for (var k = 0; k < i; k += 1) s -= L[i][k] * x[k]; x.push(s / L[i][i]); } return x; }
  function backward(L, b) { var n = L.length, x = new Array(n); for (var i = n - 1; i >= 0; i -= 1) { var s = b[i]; for (var k = i + 1; k < n; k += 1) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; } return x; }

  /** The Gaussian-process guess at the settings xq, given runs (xs, ys): mean and spread. */
  function posterior(xs, ys, xq) {
    var m = ys.reduce(function (s, v) { return s + v; }, 0) / ys.length;      // prior mean: the average run
    var K = xs.map(function (a, i) { return xs.map(function (b, j) { return kern(a, b) + (i === j ? NOISE : 0); }); });
    var L = cholesky(K);
    var alpha = backward(L, forward(L, ys.map(function (y) { return y - m; })));
    var mean = [], sd = [];
    xq.forEach(function (x) {
      var ks = xs.map(function (a) { return kern(a, x); });
      var mu = m;
      for (var i = 0; i < ks.length; i += 1) mu += ks[i] * alpha[i];
      var v = forward(L, ks);
      var vv = 0;
      for (var j = 0; j < v.length; j += 1) vv += v[j] * v[j];
      mean.push(mu);
      sd.push(Math.sqrt(Math.max(0, kern(x, x) - vv)));
    });
    return { mean: mean, sd: sd };
  }

  function pdf(z) { return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI); }
  function cdf(z) {                                                          // Abramowitz and Stegun 7.1.26
    var t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
    var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2);
    return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
  }

  /** Expected improvement over the best run so far, with a small margin xi that favours exploring. */
  function ei(mu, sd, best, xi) {
    if (sd < 1e-9) return 0;
    var d = mu - best - xi;
    var z = d / sd;
    return Math.max(0, d * cdf(z) + sd * pdf(z));
  }

  /** Where expected improvement is highest on the grid (the first such setting if tied). */
  function next(xs, ys, xi) {
    var g = grid();
    var p = posterior(xs, ys, g);
    var best = Math.max.apply(null, ys);
    var top = -1, at = 0;
    g.forEach(function (x, i) { var v = ei(p.mean[i], p.sd[i], best, xi); if (v > top + 1e-15) { top = v; at = x; } });
    return { x: at, ei: top };
  }

  /** Start from the runs at xs and make up to `steps` more, each where expected improvement is highest.
   *  Stops early once no setting is expected to improve on the best run. */
  function loop(xs, steps, xi) {
    var X = xs.slice(), Y = xs.map(truth);
    for (var s = 0; s < steps; s += 1) {
      var nx = next(X, Y, xi);
      if (nx.ei < 1e-9) break;
      X.push(nx.x);
      Y.push(truth(nx.x));
    }
    var b = Y.indexOf(Math.max.apply(null, Y));
    return { xs: X, ys: Y, bestX: X[b], bestY: Y[b] };
  }

  MIP.bayesopt = { truth: truth, grid: grid, posterior: posterior, ei: ei, next: next, loop: loop };

  // ==== the figure ================================================================================

  MIP.widgets = MIP.widgets || {};
  MIP.widgets['bayes-opt'] = function (el) {
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var fmt = ui.fmt;
    var start = [0.1, 0.5, 0.9];
    var state = { xs: start.slice(), ys: start.map(truth), xi: 0.01, show: false };
    var g = grid();
    var trueMax = -Infinity, trueArg = 0;
    g.forEach(function (x) { var v = truth(x); if (v > trueMax) { trueMax = v; trueArg = x; } });

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Where should the next simulation run be?',
      sub: 'Across: the intensity of a pest-control programme. Up: its net benefit, which only a slow simulation can tell you. The band is the guess built from the runs so far. The lower graph scores each intensity by how much a run there is expected to improve on the best so far.'
    });
    var eiStage = ui.el('div', { class: 'mip-w-stage' });
    f.stage.parentNode.insertBefore(eiStage, f.controls);
    var legendHolder = ui.el('div');
    f.controls.parentNode.insertBefore(legendHolder, f.controls);
    ui.legend(legendHolder, [
      { label: 'The guess (most likely value)', color: C.goal, kind: 'line' },
      { label: 'Plausible range of the guess', color: 'rgba(65,68,135,0.18)' },
      { label: 'Simulation runs made', color: C.ink2 },
      { label: 'The true curve, once revealed', color: C.region, kind: 'line', dash: true }
    ]);
    var stepBtn = ui.button(f.controls, 'Run where improvement is expected', function () {
      var n = next(state.xs, state.ys, state.xi);
      if (n.ei < 1e-9) { draw('The search has settled.'); return; }
      add(n.x);
    }, { primary: true });
    ui.button(f.controls, 'Start again', function () { state.xs = start.slice(); state.ys = start.map(truth); draw(); });
    ui.slider(f.controls, { label: 'Lean towards exploring', min: 0, max: 100, step: 1, value: 1,
      format: function (v) { return 'ξ = ' + fmt(v / 100, 2); }, onInput: function (v) { state.xi = v / 100; draw(); } });
    var lab = ui.el('label', null, f.controls);
    var box = ui.el('input', { type: 'checkbox' }, lab);
    ui.el('span', null, lab, 'Reveal the true curve');
    box.addEventListener('change', function () { state.show = box.checked; draw(); });
    var manual = ui.slider(f.controls, { label: 'Or choose an intensity to run', min: 0, max: 100, step: 1, value: 30,
      format: function (v) { return fmt(v / 100, 2); }, onInput: function () {} });
    ui.button(f.controls, 'Run it', function () { add(parseFloat(manual.input.value) / 100); });

    function add(x) {
      if (state.xs.some(function (v) { return Math.abs(v - x) < 1e-9; })) { draw('That intensity has already been run.'); return; }
      state.xs.push(x);
      state.ys.push(truth(x));
      draw();
    }

    function draw(note) {
      var p = posterior(state.xs, state.ys, g);
      var best = Math.max.apply(null, state.ys);
      var bi = state.ys.indexOf(best);
      var eis = g.map(function (x, i) { return ei(p.mean[i], p.sd[i], best, state.xi); });
      var nx = next(state.xs, state.ys, state.xi);

      var P = svg.plot(f.stage, { x: [0, 1], y: [-6, 14], aspect: 0.5, maxHeight: 300,
        xLabel: 'Intensity of the programme', yLabel: 'Net benefit', label: 'Runs so far and the guess of the whole curve' });
      var G = P.g;
      var up = g.map(function (x, i) { return P.sx(x).toFixed(1) + ' ' + P.sy(Math.min(14, p.mean[i] + 2 * p.sd[i])).toFixed(1); });
      var dn = g.map(function (x, i) { return P.sx(x).toFixed(1) + ' ' + P.sy(Math.max(-6, p.mean[i] - 2 * p.sd[i])).toFixed(1); }).reverse();
      svg.el('path', { d: 'M' + up.join(' L') + ' L' + dn.join(' L') + ' Z', fill: C.goal, 'fill-opacity': 0.16, stroke: 'none' }, G);
      if (state.show) {
        svg.el('path', { d: 'M' + g.map(function (x) { return P.sx(x).toFixed(1) + ' ' + P.sy(truth(x)).toFixed(1); }).join(' L'),
          fill: 'none', stroke: C.region, 'stroke-width': 2, 'stroke-dasharray': '5 4' }, G);
      }
      svg.el('path', { d: 'M' + g.map(function (x, i) { return P.sx(x).toFixed(1) + ' ' + P.sy(p.mean[i]).toFixed(1); }).join(' L'),
        fill: 'none', stroke: C.goal, 'stroke-width': 2.2 }, G);
      state.xs.forEach(function (x, i) {
        svg.el('circle', { cx: P.sx(x), cy: P.sy(state.ys[i]), r: i === bi ? 6 : 4.5, fill: i === bi ? C.goal : C.ink2, stroke: C.surface, 'stroke-width': 1.5 }, G);
      });
      var settled = nx.ei < 1e-9;
      if (!settled) svg.el('line', { x1: P.sx(nx.x), y1: P.sy(-6), x2: P.sx(nx.x), y2: P.sy(14), stroke: C.axis, 'stroke-width': 1.5, 'stroke-dasharray': '2 3' }, G);

      var maxEi = Math.max(1e-9, Math.max.apply(null, eis));
      var Q = svg.plot(eiStage, { x: [0, 1], y: [0, maxEi * 1.15], aspect: 0.18, maxHeight: 110,
        xLabel: 'Expected improvement of a run at each intensity', yTicks: [0], label: 'Expected improvement at each intensity' });
      svg.el('path', { d: 'M' + g.map(function (x, i) { return Q.sx(x).toFixed(1) + ' ' + Q.sy(eis[i]).toFixed(1); }).join(' L') +
        ' L' + Q.sx(1) + ' ' + Q.sy(0) + ' L' + Q.sx(0) + ' ' + Q.sy(0) + ' Z', fill: C.regionWash, stroke: C.region, 'stroke-width': 1.5 }, Q.g);
      if (!settled) svg.el('line', { x1: Q.sx(nx.x), y1: Q.sy(0), x2: Q.sx(nx.x), y2: Q.sy(maxEi * 1.15), stroke: C.axis, 'stroke-width': 1.5, 'stroke-dasharray': '2 3' }, Q.g);

      var runs = state.xs.length;
      var close = best >= 0.99 * trueMax;
      var text = (note ? note + ' ' : '') + runs + ' runs so far. The best is at intensity ' + fmt(state.xs[bi], 2) + ', with a net benefit of ' + fmt(best, 2) + '. ' +
        (settled ? 'No intensity is expected to improve on it. ' : 'Expected improvement is highest at ' + fmt(nx.x, 2) + ' (dotted line). ');
      if (state.show || close) text += 'The true best is ' + fmt(trueMax, 2) + ' at ' + fmt(trueArg, 2) + (close ? ': the runs have found it to within 1%.' : '.');
      f.status.textContent = text;
      stepBtn.disabled = runs >= 25;
    }
    ui.onResize(f.stage, function () { draw(); });
  };
})();
