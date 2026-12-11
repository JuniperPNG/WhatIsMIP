/* =================================================================================================
   curse-sim.js — the optimizer's curse: the sites a plan picks promise more than they deliver
   =================================================================================================
   Module C6. Each site has a true benefit, drawn around 5 with a spread of 1.5. A model predicts
   it with an unbiased error. The plan picks the k sites with the highest predictions. Because the
   picked sites are, more often than not, the ones whose errors happened to be positive, their
   predicted total is higher than their true total. "Shrink" replaces each prediction by the best
   guess of the true value given the prediction and how noisy it is (a Bayesian posterior mean):
   with equal errors this keeps the same picks and only makes the promise honest; with errors that
   differ between sites it also changes the picks for the better. Everything is simulated here with
   a seeded generator, so the same settings always give the same picture. Pure functions are
   exported as MIP.curse for 90_support/tests/test_widgets.js.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the simulation =============================================================================

  function rng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function normal(r) { var u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
  function mean(a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : 0; }

  /** One landscape of n sites: true values t, predictions p, and each prediction's error spread s.
   *  With `unequal`, every other site is poorly surveyed (spread 1.5 sd) and the rest well (0.5 sd). */
  function draw(o) {
    var r = rng(o.seed);
    var t = [], p = [], s = [];
    for (var i = 0; i < o.n; i += 1) {
      var sd = o.unequal ? o.sd * (i % 2 === 0 ? 0.5 : 1.5) : o.sd;
      var ti = o.m + o.tau * normal(r);
      t.push(ti);
      s.push(sd);
      p.push(ti + sd * normal(r));
    }
    return { t: t, p: p, s: s };
  }

  /** The best guess of each true value from its prediction: pulled towards the average m by more
   *  when the prediction is noisier.   estimate = m + B (p - m),   B = tau^2 / (tau^2 + s^2). */
  function shrunk(d, m, tau) {
    return d.p.map(function (pi, i) { var B = tau * tau / (tau * tau + d.s[i] * d.s[i]); return m + B * (pi - m); });
  }

  /** The k highest scores (ties by position), in rank order. */
  function pick(score, k) {
    var idx = score.map(function (v, i) { return i; });
    idx.sort(function (a, b) { return score[b] - score[a] || a - b; });
    return idx.slice(0, Math.min(k, idx.length));
  }

  function outcome(d, k, shrink, m, tau) {
    var score = shrink ? shrunk(d, m, tau) : d.p.slice();
    var idx = pick(score, k);
    var promised = mean(idx.map(function (i) { return score[i]; }));
    var delivered = mean(idx.map(function (i) { return d.t[i]; }));
    return { picked: idx.slice().sort(function (a, b) { return a - b; }), ranked: idx, score: score,
      promised: promised, delivered: delivered, gap: promised - delivered };
  }

  /** Averages over `reps` landscapes drawn with seeds following on from o.seed. */
  function average(o, k, shrink, reps) {
    var P = 0, D = 0, E = 0;
    for (var r = 0; r < reps; r += 1) {
      var d = draw({ n: o.n, sd: o.sd, m: o.m, tau: o.tau, unequal: o.unequal, seed: o.seed + 7919 * r });
      var out = outcome(d, k, shrink, o.m, o.tau);
      P += out.promised;
      D += out.delivered;
      E += mean(d.p.map(function (pi, i) { return pi - d.t[i]; }));
    }
    return { promised: P / reps, delivered: D / reps, gap: (P - D) / reps, meanError: E / reps };
  }

  /** Where a vertical line at x should end at the top: just under `box` if it would cross it, else at `top`. */
  function lineTop(x, top, box, pad) {
    if (box && x > box.x - pad && x < box.x + box.width + pad) return box.y + box.height + pad;
    return top;
  }

  MIP.curse = { rng: rng, draw: draw, shrunk: shrunk, pick: pick, outcome: outcome, average: average, lineTop: lineTop };

  // ==== the figure ================================================================================

  MIP.widgets = MIP.widgets || {};
  MIP.widgets['curse-sim'] = function (el, options) {
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var fmt = ui.fmt;
    var pay = options.payload || {};
    var m = pay.m || 5;
    var tau = pay.tau || 1.5;
    var state = { n: 50, sd: 1, k: 5, unequal: false, shrink: false, seed: 1 };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Does the plan deliver what it promises?',
      sub: 'Each dot is a site. Across: the number the plan chooses by. Up: what the site is really worth. The plan picks the sites furthest to the right (squares).'
    });
    var legendHolder = ui.el('div');
    f.controls.parentNode.insertBefore(legendHolder, f.controls);

    ui.slider(f.controls, { label: 'Sites to choose from', min: 10, max: 200, step: 10, value: state.n,
      onInput: function (v) { state.n = v; if (state.k > v) state.k = v; draw(); } });
    ui.slider(f.controls, { label: 'Prediction error (spread)', min: 0, max: 2, step: 0.1, value: state.sd,
      format: function (v) { return fmt(v, 1); }, onInput: function (v) { state.sd = v; draw(); } });
    ui.slider(f.controls, { label: 'Sites picked', min: 1, max: 20, step: 1, value: state.k,
      onInput: function (v) { state.k = Math.min(v, state.n); draw(); } });
    ui.segmented(f.controls, [{ label: 'Same error everywhere', value: false }, { label: 'Larger where surveys are few', value: true }],
      false, function (v) { state.unequal = v; draw(); }, 'How the prediction error is spread');
    var lab = ui.el('label', null, f.controls);
    var box = ui.el('input', { type: 'checkbox' }, lab);
    ui.el('span', null, lab, 'Shrink the estimates first');
    box.addEventListener('change', function () { state.shrink = box.checked; draw(); });
    ui.button(f.controls, 'New draw', function () { state.seed += 1; draw(); });

    function draw() {
      var o = { n: state.n, sd: state.sd, m: m, tau: tau, unequal: state.unequal, seed: state.seed };
      var d = MIP.curse.draw(o);
      var out = MIP.curse.outcome(d, state.k, state.shrink, m, tau);
      var avg = MIP.curse.average({ n: state.n, sd: state.sd, m: m, tau: tau, unequal: state.unequal, seed: 1000 }, state.k, state.shrink, 1000);
      var xs = out.score;
      var lo = Math.floor(Math.min(Math.min.apply(null, xs), Math.min.apply(null, d.t)) - 0.5);
      var hi = Math.ceil(Math.max(Math.max.apply(null, xs), Math.max.apply(null, d.t)) + 0.5);

      var P = svg.plot(f.stage, {
        x: [lo, hi], y: [lo, hi], square: true, maxHeight: 360,
        xLabel: state.shrink ? 'Shrunk estimate (what the plan chooses by)' : 'Predicted benefit (what the plan chooses by)',
        yLabel: 'True benefit', label: 'Sites by the number used to choose them and by their true benefit'
      });
      var g = P.g;
      svg.el('line', { x1: P.sx(lo), y1: P.sy(lo), x2: P.sx(hi), y2: P.sy(hi), stroke: C.muted, 'stroke-width': 1, 'stroke-dasharray': '4 4' }, g);
      var ranked = out.ranked;
      var cutLine = null;
      if (ranked.length < xs.length) {
        var kth = xs[ranked[ranked.length - 1]];
        var next = -Infinity;
        xs.forEach(function (v, i) { if (ranked.indexOf(i) < 0 && v > next) next = v; });
        var cut = (kth + next) / 2;
        cutLine = svg.el('line', { x1: P.sx(cut), y1: P.sy(lo), x2: P.sx(cut), y2: P.sy(hi), stroke: C.axis, 'stroke-width': 1.5 }, g);
      }
      var isPicked = {};
      out.picked.forEach(function (i) { isPicked[i] = true; });
      d.t.forEach(function (ti, i) {
        if (isPicked[i]) return;
        var poor = state.unequal && d.s[i] > state.sd;
        svg.el('circle', { cx: P.sx(xs[i]), cy: P.sy(ti), r: 3.6, fill: poor ? C.surface : C.muted, stroke: C.muted, 'stroke-width': 1.4 }, g);
      });
      out.picked.forEach(function (i) {
        var poor = state.unequal && d.s[i] > state.sd;
        svg.el('rect', { x: P.sx(xs[i]) - 5, y: P.sy(d.t[i]) - 5, width: 10, height: 10,
          fill: poor ? C.surface : C.goal, stroke: C.goal, 'stroke-width': 2 }, g);
      });
      var avoid = [].slice.call(g.querySelectorAll('text:not([aria-hidden])')).map(svg.box).filter(Boolean);
      var tag = svg.labelClear(g, [{ x: P.sx(hi) - 6, y: P.sy(hi) + 16, anchor: 'end' }, { x: P.sx(hi) - 6, y: P.sy(hi) + 34, anchor: 'end' }],
        'promise = truth', null, avoid, { x: 0, y: 0, width: P.W, height: P.H });
      if (cutLine) {                                     // the cut-off line stops under the label, not through it
        var x1 = +cutLine.getAttribute('x1');
        cutLine.setAttribute('y2', MIP.curse.lineTop(x1, +cutLine.getAttribute('y2'), tag && svg.box(tag), 4));
      }

      legendHolder.innerHTML = '';
      var items = [{ label: 'Picked by the plan', color: C.goal }, { label: 'Not picked', color: C.muted }];
      if (state.unequal) items.push({ label: 'Hollow: poorly surveyed site (larger error)', color: C.surface, border: '1.5px solid ' + C.ink2 });
      ui.legend(legendHolder, items);

      var k = out.picked.length;
      var thisDraw = 'This draw: the ' + k + ' picked site' + (k === 1 ? ' was' : 's were') + ' estimated at ' + fmt(out.promised, 2) +
        ' on average and ' + (k === 1 ? 'is' : 'are') + ' truly worth ' + fmt(out.delivered, 2) + '. ';
      var gapText = Math.abs(avg.gap) < 0.05 ? 'promise and delivery agree' : (avg.gap > 0 ? 'the plan promises ' + fmt(avg.gap, 2) + ' more per site than it delivers' : 'the plan delivers ' + fmt(-avg.gap, 2) + ' more per site than it promises');
      f.status.textContent = thisDraw + 'Over 1,000 draws like it: estimated ' + fmt(avg.promised, 2) + ', truly ' + fmt(avg.delivered, 2) + ', so ' + gapText + '.' +
        (state.sd === 0 ? ' With no prediction error there is nothing to be fooled by.' : '');
    }
    ui.onResize(f.stage, draw);
  };
})();
