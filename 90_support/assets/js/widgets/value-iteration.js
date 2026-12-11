/* =================================================================================================
   value-iteration.js — module B14: value iteration on the restoration site, sweep by sweep
   =================================================================================================
   The site is degraded (D), a young planting (Y) or an established canopy (E). The figure runs
   value iteration from zero: each sweep sets every state's value to the best action's reward plus
   the discounted average of next year's values. A stepper moves through the sweeps; a slider sets
   the discount factor. The arithmetic is the same as 90_support/R/site.R's value_iteration(), and
   90_support/tests/test_widgets.js checks it against 90_support/data/sim/site_reference.json. Pure
   functions: MIP.mdp.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var STATES = ['D', 'Y', 'E'];
  var NAMES = { D: 'Degraded', Y: 'Young planting', E: 'Established canopy' };
  var COLOURS = { D: '#440154', Y: '#2a788e', E: '#22a884' };

  // ==== the arithmetic ============================================================================

  function actionsOf(site, s) { return [].concat(site.actions[s]); }
  function row(site, a, s) { return site.P[a][STATES.indexOf(s)]; }
  function reward(site, s, a) { return site.benefit[s] - site.cost[a]; }

  /** One Bellman backup from values V: each state's best action and its value. */
  function backup(site, V, gamma) {
    var out = { V: {}, policy: {}, Q: {} };
    STATES.forEach(function (s) {
      out.Q[s] = {};
      actionsOf(site, s).forEach(function (a) {
        var p = row(site, a, s), next = 0;
        for (var j = 0; j < 3; j += 1) next += p[j] * V[STATES[j]];
        var q = reward(site, s, a) + gamma * next;
        out.Q[s][a] = q;
        if (!(s in out.V) || q > out.V[s]) { out.V[s] = q; out.policy[s] = a; }
      });
    });
    return out;
  }

  function zeros() { return { D: 0, Y: 0, E: 0 }; }

  /** The values after k sweeps from zero, and the action each state chose in sweep k. */
  function iterate(site, gamma, k) {
    var V = zeros(), policy = { D: '', Y: '', E: '' };
    for (var i = 0; i < k; i += 1) { var b = backup(site, V, gamma); V = b.V; policy = b.policy; }
    return { V: V, policy: policy };
  }

  /** Sweep until no value moves by more than tol; the history keeps every sweep's values. */
  function solve(site, gamma, tol, keep) {
    var V = zeros(), policy = null, history = keep ? [zeros()] : null;
    for (var k = 1; k <= 100000; k += 1) {
      var b = backup(site, V, gamma);
      var moved = Math.max(Math.abs(b.V.D - V.D), Math.abs(b.V.Y - V.Y), Math.abs(b.V.E - V.E));
      V = b.V; policy = b.policy;
      if (keep) history.push(V);
      if (moved < tol) return { V: V, policy: policy, iterations: k, history: history };
    }
    return { V: V, policy: policy, iterations: k, history: history };
  }

  /** The values of a fixed policy: solve (I - gamma P) V = r by Gaussian elimination. */
  function evaluate(site, policy, gamma) {
    var A = [], b = [];
    STATES.forEach(function (s, i) {
      var p = row(site, policy[s], s);
      A.push(p.map(function (v, j) { return (i === j ? 1 : 0) - gamma * v; }));
      b.push(reward(site, s, policy[s]));
    });
    for (var c = 0; c < 3; c += 1) {
      var piv = c;
      for (var r = c + 1; r < 3; r += 1) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      var t = A[c]; A[c] = A[piv]; A[piv] = t; var tb = b[c]; b[c] = b[piv]; b[piv] = tb;
      for (var r2 = c + 1; r2 < 3; r2 += 1) {
        var f = A[r2][c] / A[c][c];
        for (var c2 = c; c2 < 3; c2 += 1) A[r2][c2] -= f * A[c][c2];
        b[r2] -= f * b[c];
      }
    }
    var x = [0, 0, 0];
    for (var i2 = 2; i2 >= 0; i2 -= 1) {
      var sum = b[i2];
      for (var j2 = i2 + 1; j2 < 3; j2 += 1) sum -= A[i2][j2] * x[j2];
      x[i2] = sum / A[i2][i2];
    }
    return { D: x[0], Y: x[1], E: x[2] };
  }

  MIP.mdp = { backup: backup, iterate: iterate, solve: solve, evaluate: evaluate };

  // ==== the figure ================================================================================

  MIP.widgets = MIP.widgets || {};
  MIP.widgets['value-iteration'] = function (el, options) {
    var data = options.payload;
    if (!data || !data.site) throw new Error('value-iteration: no site');
    var site = data.site;
    var svg = MIP.svg, ui = MIP.ui, C = svg.colours(), fmt = ui.fmt;
    var state = { gamma: site.gamma, k: 1 };
    var run = null;

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Value iteration on the restoration site',
      sub: 'Each sweep sets every state\'s value to the best action\'s reward this year plus the discounted average of next year\'s values, starting from zero. Step through the sweeps, and change how much the future counts.'
    });
    var boxes = ui.el('div', { class: 'mip-w-legend', role: 'list' });
    f.stage.parentNode.insertBefore(boxes, f.stage);
    var stepper = ui.el('div', { class: 'mip-w-field' }, f.controls);
    var back = ui.button(stepper, '− 1 sweep', function () { setK(state.k - 1); });
    var fwd = ui.button(stepper, '+ 1 sweep', function () { setK(state.k + 1); });
    ui.button(stepper, 'Jump to the end', function () { setK(run.iterations); });
    var kSlider = ui.slider(f.controls, { label: 'Sweep', min: 0, max: 100, step: 1, value: state.k,
      onInput: function (v) { setK(v); } });
    ui.slider(f.controls, { label: 'Discount factor (how much next year counts)', min: 0.5, max: 0.99, step: 0.01, value: state.gamma,
      format: function (v) { return v.toFixed(2); },
      onInput: function (v) { state.gamma = v; recompute(); draw(); } });

    function recompute() {
      run = solve(site, state.gamma, 1e-10, true);
      kSlider.input.max = run.iterations;
      if (state.k > run.iterations) state.k = run.iterations;
      kSlider.set(state.k);
    }
    function setK(k) {
      state.k = Math.max(0, Math.min(run.iterations, Math.round(k)));
      kSlider.set(state.k);
      draw();
    }

    var ACTION_WORDS = { wait: 'wait', plant: 'plant', maintain: 'maintain' };
    function draw() {
      var k = state.k, Vk = run.history[k], pol = k > 0 ? iterate(site, state.gamma, k).policy : null;
      back.disabled = k === 0; fwd.disabled = k === run.iterations;
      // the three states, as cards
      svg.clear(boxes);
      STATES.forEach(function (s) {
        var li = ui.el('li', { role: 'listitem' }, boxes);
        var key = ui.el('span', { class: 'mip-w-key', 'aria-hidden': 'true' }, li);
        key.style.background = COLOURS[s];
        ui.el('span', null, li, NAMES[s] + ': value ' + fmt(Vk[s], 2) + (pol ? ', best action ' + ACTION_WORDS[pol[s]] : ''));
      });
      // values against sweeps
      var top = Math.max(1, run.V.E) * 1.08;
      var bottom = Math.min(0, run.V.D) * 1.08;
      var P = svg.plot(f.stage, { x: [0, run.iterations], y: [bottom, top], aspect: 0.5, maxHeight: 300,
        xLabel: 'Sweeps of value iteration', yLabel: 'Value (habitat points)',
        label: 'Values of the three states over ' + run.iterations + ' sweeps; sweep ' + k + ' is marked' });
      STATES.forEach(function (s) {
        var pts = run.history.map(function (V, i) { return P.sx(i) + ',' + P.sy(V[s]); }).join(' ');
        svg.el('polyline', { points: pts, fill: 'none', stroke: COLOURS[s], 'stroke-width': 2.2 }, P.g);
        svg.el('line', { x1: P.sx(0), x2: P.sx(run.iterations), y1: P.sy(run.V[s]), y2: P.sy(run.V[s]), stroke: COLOURS[s],
          'stroke-width': 1, 'stroke-dasharray': '4 4', opacity: 0.6 }, P.g);
        svg.el('circle', { cx: P.sx(k), cy: P.sy(Vk[s]), r: 5, fill: C.surface, stroke: COLOURS[s], 'stroke-width': 2.5 }, P.g);
        svg.label(P.g, P.sx(run.iterations) - 4, P.sy(run.V[s]) - 6, s + ' ' + fmt(run.V[s], 1), { 'text-anchor': 'end', fill: COLOURS[s] });
      });
      svg.el('line', { x1: P.sx(k), x2: P.sx(k), y1: P.sy(bottom), y2: P.sy(top), stroke: C.muted, 'stroke-width': 1 }, P.g);
      // in words
      var plantWords = run.policy.D === 'plant' ? 'plants a degraded site' : 'waits on a degraded site';
      var maintWords = run.policy.Y === 'maintain' ? 'maintains a young planting' : 'leaves a young planting alone';
      f.status.textContent = 'Discount factor ' + state.gamma.toFixed(2) + ': after ' + k + ' sweep' + (k === 1 ? '' : 's') +
        ' the values are D ' + fmt(Vk.D, 2) + ', Y ' + fmt(Vk.Y, 2) + ', E ' + fmt(Vk.E, 2) + '. They stop moving (by less than 1e-10) after ' +
        run.iterations + ' sweeps, and the best policy ' + plantWords + ' and ' + maintWords + '.';
    }
    recompute();
    ui.onResize(f.stage, draw);
  };
})();
