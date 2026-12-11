/* =================================================================================================
   learning-curves.js — module B16: Q-learning and SARSA learn the restoration site by trial
   =================================================================================================
   Five learners, each with its own seed, play the site's simulator from a degraded start. The
   figure plots, against episodes, either the true value of the policy each learner would follow now
   (looked up in the exact values of the four possible policies, which the page passes in from R)
   or the learner's own estimate of that value. Sliders set exploration, the step size's exponent and
   the number of episodes; a switch picks Q-learning or SARSA. The learning rule is
   90_support/R/site.R's learn_site(), with its own random numbers. Pure functions: MIP.learn.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var STATES = ['D', 'Y', 'E'];
  var RUN_COLOURS = ['#440154', '#414487', '#2a788e', '#22a884', '#7ad151'];

  // ==== the arithmetic ============================================================================

  /** A small seeded random number generator (mulberry32): the same seed, the same numbers. */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * One learner. o: { method: 'q' | 'sarsa', episodes, epsilon, stepPower, years, seed, every }.
   * Returns the curve (episodes, value of the current greedy policy from D, the learner's own
   * estimate of that value), the final greedy policy and the table.
   */
  function run(site, policies, o) {
    var rand = rng(o.seed || 1);
    var acts = {}, Q = {}, N = {};
    STATES.forEach(function (s) {
      acts[s] = [].concat(site.actions[s]); Q[s] = {}; N[s] = {};
      acts[s].forEach(function (a) { Q[s][a] = 0; N[s][a] = 0; });
    });
    function greedy(s) {
      var a = acts[s], best = a[0];
      for (var i = 1; i < a.length; i += 1) if (Q[s][a[i]] > Q[s][best]) best = a[i];
      return best;
    }
    function pick(s) {
      var a = acts[s];
      if (a.length > 1 && rand() < o.epsilon) return a[Math.floor(rand() * a.length)];
      return greedy(s);
    }
    function next(s, a) {
      var p = site.P[a][STATES.indexOf(s)], u = rand(), c = 0;
      for (var j = 0; j < 3; j += 1) { c += p[j]; if (u < c) return STATES[j]; }
      return STATES[2];
    }
    function bestQ(s) { return Math.max.apply(null, acts[s].map(function (a) { return Q[s][a]; })); }
    var every = o.every || Math.max(1, Math.floor(o.episodes / 40));
    var curve = [];
    for (var ep = 1; ep <= o.episodes; ep += 1) {
      var s = 'D', a = pick(s);
      for (var t = 0; t < o.years; t += 1) {
        var r = site.benefit[s] - site.cost[a];
        var s2 = next(s, a), a2 = pick(s2);
        var nextValue = o.method === 'sarsa' ? Q[s2][a2] : bestQ(s2);
        N[s][a] += 1;
        Q[s][a] += (r + site.gamma * nextValue - Q[s][a]) / Math.pow(N[s][a], o.stepPower);
        s = s2; a = a2;
      }
      if (ep % every === 0 || ep === o.episodes) {
        curve.push({ episodes: ep, value: policies[greedy('D') + '|' + greedy('Y')].D, estimate: bestQ('D') });
      }
    }
    return { curve: curve, policy: { D: greedy('D'), Y: greedy('Y'), E: 'wait' }, Q: Q };
  }

  MIP.learn = { rng: rng, run: run };

  // ==== the figure ================================================================================

  MIP.widgets = MIP.widgets || {};
  MIP.widgets['learning-curves'] = function (el, options) {
    var data = options.payload;
    if (!data || !data.site || !data.policies) throw new Error('learning-curves: no site');
    var site = data.site, policies = data.policies;
    var svg = MIP.svg, ui = MIP.ui, C = svg.colours(), fmt = ui.fmt;
    var best = policies['plant|maintain'].D;
    var state = { method: 'q', show: 'value', epsilon: 0.1, stepPower: 0.6, episodes: 4000 };
    var runs = [], timer = null;

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Five learners on the restoration site',
      sub: 'Each line is one learner with its own luck. Plot either the true value of the policy it would follow now, from a degraded site, or its own estimate of that value. The dashed line is the best possible value, from module B14.'
    });
    var m = ui.el('div', { class: 'mip-w-field' }, f.controls);
    ui.el('span', null, m, 'Learner');
    ui.segmented(m, [{ label: 'Q-learning', value: 'q' }, { label: 'SARSA', value: 'sarsa' }], state.method,
      function (v) { state.method = v; later(); }, 'Learning rule');
    var w = ui.el('div', { class: 'mip-w-field' }, f.controls);
    ui.el('span', null, w, 'Plot');
    ui.segmented(w, [{ label: 'True value of its policy', value: 'value' }, { label: 'Its own estimate', value: 'estimate' }], state.show,
      function (v) { state.show = v; draw(); }, 'What to plot');
    ui.slider(f.controls, { label: 'Exploration (chance of a random action)', min: 0, max: 0.5, step: 0.05, value: state.epsilon,
      format: function (v) { return v.toFixed(2); }, onInput: function (v) { state.epsilon = v; later(); } });
    ui.slider(f.controls, { label: 'Step size: one over visits to the power', min: 0.5, max: 1, step: 0.05, value: state.stepPower,
      format: function (v) { return v.toFixed(2); }, onInput: function (v) { state.stepPower = v; later(); } });
    ui.slider(f.controls, { label: 'Episodes (40 years each)', min: 500, max: 20000, step: 500, value: state.episodes,
      format: function (v) { return v.toLocaleString('en-GB'); }, onInput: function (v) { state.episodes = v; later(); } });

    function compute() {
      runs = [1, 2, 3, 4, 5].map(function (seed) {
        return run(site, policies, { method: state.method, episodes: state.episodes, epsilon: state.epsilon,
          stepPower: state.stepPower, years: 40, seed: seed });
      });
    }
    function later() { if (timer) window.clearTimeout(timer); timer = window.setTimeout(function () { compute(); draw(); }, 120); }

    function draw() {
      var top = best + 4;
      var P = svg.plot(f.stage, { x: [0, state.episodes], y: [0, top], aspect: 0.5, maxHeight: 300,
        xLabel: 'Episodes', yLabel: state.show === 'value' ? 'True value of its policy' : 'Its own estimate',
        label: 'Five learners against episodes, with the best possible value as a dashed line' });
      svg.el('line', { x1: P.sx(0), x2: P.sx(state.episodes), y1: P.sy(best), y2: P.sy(best), stroke: C.ink, 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }, P.g);
      svg.label(P.g, P.sx(state.episodes) - 4, P.sy(best) - 6, 'best possible ' + fmt(best, 1), { 'text-anchor': 'end' });
      runs.forEach(function (r, i) {
        var pts = r.curve.map(function (pt) { return P.sx(pt.episodes) + ',' + P.sy(Math.max(0, Math.min(top, pt[state.show]))); }).join(' ');
        svg.el('polyline', { points: pts, fill: 'none', stroke: RUN_COLOURS[i], 'stroke-width': 1.8, opacity: 0.85 }, P.g);
      });
      var atBest = runs.filter(function (r) { return r.policy.D === 'plant' && r.policy.Y === 'maintain'; }).length;
      var est = runs.reduce(function (s, r) { return s + r.curve[r.curve.length - 1].estimate; }, 0) / runs.length;
      var rule = state.method === 'q' ? 'Q-learning' : 'SARSA';
      f.status.textContent = rule + ', exploration ' + state.epsilon.toFixed(2) + ', after ' + state.episodes.toLocaleString('en-GB') + ' episodes: ' +
        atBest + ' of 5 learners would now plant when degraded and maintain when young, the best policy. Their own estimates of the value from a degraded site average ' +
        fmt(est, 2) + ', against a best possible ' + fmt(best, 2) + '.';
    }
    compute();
    ui.onResize(f.stage, draw);
  };
})();
