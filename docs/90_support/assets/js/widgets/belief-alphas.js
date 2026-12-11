/* =================================================================================================
   belief-alphas.js — module B15: the hidden site's value as a function of the belief
   =================================================================================================
   Nobody can tell living seedlings from a dead planting without a survey; the canopy, once it
   closes, is seen. The figure solves the problem exactly with alpha vectors: each is a straight
   line over the belief p (the chance the seedlings are alive), and the value is their upper
   envelope. Sliders set the survey's cost and how often it finds living seedlings; buttons apply
   Bayes' rule to a marked belief. The arithmetic follows 90_support/R/site.R's pomdp_alpha() and
   belief_update(), and 90_support/tests/test_widgets.js checks it against
   90_support/data/sim/site_reference.json.
   Pure functions: MIP.pomdp.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var ACTIONS = ['wait', 'maintain', 'replant', 'survey'];
  var COLOURS = { replant: '#440154', survey: '#2a788e', maintain: '#22a884', wait: '#7ad151' };
  var WORDS = { replant: 'replant', survey: 'survey', maintain: 'maintain', wait: 'wait' };

  // ==== the arithmetic ============================================================================

  /** Bayes' rule: the chance the seedlings are alive next year, given belief p, the action, no
   *  canopy and the observation; null when the observation cannot happen. */
  function update(hs, p, action, obs) {
    var allowed = action === 'survey' ? ['found', 'not found'] : ['none'];
    if (allowed.indexOf(obs) < 0) return null;
    var T = hs.T[action];
    var nD = (1 - p) * T[0][0] + p * T[1][0];
    var nY = (1 - p) * T[0][1] + p * T[1][1];
    var oc = obs === 'none' ? [1, 1] : obs === 'found' ? [0, hs.detect] : [1, 1 - hs.detect];
    var jD = nD * oc[0], jY = nY * oc[1];
    if (jD + jY <= 0) return null;
    return jY / (jD + jY);
  }

  function valueOf(A, p) {
    var best = -Infinity;
    for (var i = 0; i < A.length; i += 1) best = Math.max(best, (1 - p) * A[i][0] + p * A[i][1]);
    return best;
  }

  /** The upper envelope of the lines aD + (aY - aD) p on [0, 1], walking from p = 0. */
  function envelope(A) {
    var n = A.length, slope = A.map(function (a) { return a[1] - a[0]; });
    var i = 0;
    for (var k = 1; k < n; k += 1) {
      if (A[k][0] > A[i][0] || (A[k][0] === A[i][0] && slope[k] > slope[i])) i = k;
    }
    var keep = [i], from = [0];
    for (;;) {
      var bestCross = Infinity, cands = [];
      for (var c = 0; c < n; c += 1) {
        if (!(slope[c] > slope[i] + 1e-12)) continue;
        var cross = (A[i][0] - A[c][0]) / (slope[c] - slope[i]);
        if (cross >= from[from.length - 1] - 1e-12 && cross < 1 - 1e-12) cands.push({ c: c, cross: cross });
      }
      if (!cands.length) break;
      cands.forEach(function (o) { bestCross = Math.min(bestCross, o.cross); });
      var first = cands.filter(function (o) { return o.cross <= bestCross + 1e-12; });
      var j = first[0].c;
      first.forEach(function (o) { if (slope[o.c] > slope[j]) j = o.c; });
      keep.push(j); from.push(Math.max(0, bestCross));
      i = j;
    }
    return keep.map(function (line, idx) { return { line: line, from: from[idx], to: idx + 1 < from.length ? from[idx + 1] : 1 }; });
  }

  /** Exact value iteration with alpha vectors; the canopy's value is updated in the same sweep. */
  function alphas(site, hs, surveyCost, detect) {
    var g = site.gamma, b = site.benefit;
    var cost = { wait: 0, maintain: hs.cost.maintain, replant: hs.cost.replant, survey: surveyCost };
    var stays = hs.canopy_stays;
    var A = [[0, 0]], act = ['wait'], VE = 0;
    var CHECK = []; for (var q = 0; q <= 100; q += 1) CHECK.push(q / 100);
    var old = CHECK.map(function (p) { return valueOf(A, p); });
    for (var it = 1; it <= 5000; it += 1) {
      var bestFound = -Infinity;
      A.forEach(function (a) { bestFound = Math.max(bestFound, a[1]); });
      var newA = [], newAct = [];
      ACTIONS.forEach(function (a) {
        var T = hs.T[a];
        var r = [b.D - cost[a], b.Y - cost[a]];
        A.forEach(function (aj) {
          var comp = [0, 1].map(function (s) {
            var cont = T[s][2] * VE;
            if (a === 'survey') cont = cont + T[s][1] * detect * bestFound + T[s][0] * aj[0] + T[s][1] * (1 - detect) * aj[1];
            else cont = cont + T[s][0] * aj[0] + T[s][1] * aj[1];
            return r[s] + g * cont;
          });
          newA.push(comp); newAct.push(a);
        });
      });
      var env = envelope(newA);
      A = env.map(function (e) { return newA[e.line]; });
      act = env.map(function (e) { return newAct[e.line]; });
      var maxD = -Infinity; A.forEach(function (a) { maxD = Math.max(maxD, a[0]); });
      var VEnew = b.E + g * (stays * VE + (1 - stays) * maxD);
      var now = CHECK.map(function (p) { return valueOf(A, p); });
      var moved = 0; for (var m = 0; m < now.length; m += 1) moved = Math.max(moved, Math.abs(now[m] - old[m]));
      var done = moved < 1e-9 && Math.abs(VEnew - VE) < 1e-9;
      old = now; VE = VEnew;
      if (done) break;
    }
    var fin = envelope(A);
    var list = fin.map(function (e) { return { action: act[e.line], aD: A[e.line][0], aY: A[e.line][1], from: e.from, to: e.to }; });
    var regions = [];
    list.forEach(function (l) {
      var last = regions[regions.length - 1];
      if (last && last.action === l.action) last.to = l.to;
      else regions.push({ action: l.action, from: l.from, to: l.to });
    });
    return { alphas: list, regions: regions, VE: VE, iterations: it };
  }

  function value(list, p) { return valueOf(list.map(function (l) { return [l.aD, l.aY]; }), p); }

  MIP.pomdp = { update: update, envelope: envelope, alphas: alphas, value: value };

  // ==== the figure ================================================================================

  MIP.widgets = MIP.widgets || {};
  MIP.widgets['belief-alphas'] = function (el, options) {
    var data = options.payload;
    if (!data || !data.site || !data.hidden) throw new Error('belief-alphas: no site');
    var site = data.site, hidden = data.hidden;
    var svg = MIP.svg, ui = MIP.ui, C = svg.colours(), fmt = ui.fmt;
    var state = { cost: hidden.cost.survey, detect: hidden.detect, p: 0.5, note: '' };
    var sol = null;

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Acting on a belief: replant, survey or maintain',
      sub: 'Across: the chance that the seedlings are still alive. Each straight line is one alpha vector: the value of one way of carrying on. The best value is their upper edge, coloured by the action it starts with. Change the survey, or move the belief with a year\'s news.'
    });
    ui.slider(f.controls, { label: 'Cost of a survey (habitat points)', min: 0, max: 1, step: 0.05, value: state.cost,
      format: function (v) { return v.toFixed(2); }, onInput: function (v) { state.cost = v; state.note = ''; solve(); draw(); } });
    ui.slider(f.controls, { label: 'Chance a survey finds living seedlings', min: 0, max: 1, step: 0.05, value: state.detect,
      format: function (v) { return v.toFixed(2); }, onInput: function (v) { state.detect = v; state.note = ''; solve(); draw(); } });
    var pSlider = ui.slider(f.controls, { label: 'Belief that the seedlings are alive', min: 0, max: 1, step: 0.01, value: state.p,
      format: function (v) { return v.toFixed(2); }, onInput: function (v) { state.p = v; state.note = ''; draw(); } });
    var news = ui.el('div', { class: 'mip-w-field', role: 'group', 'aria-label': 'A year\'s news' }, f.controls);
    function apply(action, obs, words) {
      var hs = Object.assign({}, hidden, { detect: state.detect });
      var next = update(hs, state.p, action, obs);
      if (next === null) { state.note = 'That cannot happen: ' + words.charAt(0).toLowerCase() + words.slice(1) + ' has no chance here. '; }
      else { state.note = words + ': ' + fmt(state.p, 2) + ' becomes ' + fmt(next, 2) + '. '; state.p = next; pSlider.set(Math.round(next * 100) / 100); }
      draw();
    }
    ui.button(news, 'A year left alone, no canopy', function () { apply('wait', 'none', 'A year left alone with no canopy'); });
    ui.button(news, 'Survey finds seedlings', function () { apply('survey', 'found', 'A survey that finds seedlings'); });
    ui.button(news, 'Survey finds none', function () { apply('survey', 'not found', 'A survey that finds none'); });

    function solve() { sol = alphas(site, hidden, state.cost, state.detect); }

    function draw() {
      var vals = [];
      for (var i = 0; i <= 100; i += 1) vals.push(value(sol.alphas, i / 100));
      var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
      var pad = Math.max(1, (hi - lo) * 0.25);
      var P = svg.plot(f.stage, { x: [0, 1], y: [lo - pad, hi + pad * 0.6], aspect: 0.55, maxHeight: 320,
        xLabel: 'Belief that the seedlings are alive', yLabel: 'Value (habitat points)', xTicks: [0, 0.2, 0.4, 0.6, 0.8, 1],
        label: 'The value of the hidden site against the belief, with its alpha vectors' });
      sol.alphas.forEach(function (l) {
        svg.el('line', { x1: P.sx(0), x2: P.sx(1), y1: P.sy(l.aD), y2: P.sy(l.aY), stroke: COLOURS[l.action], 'stroke-width': 1, opacity: 0.45 }, P.g);
      });
      sol.alphas.forEach(function (l) {
        var y0 = (1 - l.from) * l.aD + l.from * l.aY, y1 = (1 - l.to) * l.aD + l.to * l.aY;
        svg.el('line', { x1: P.sx(l.from), x2: P.sx(l.to), y1: P.sy(y0), y2: P.sy(y1), stroke: COLOURS[l.action], 'stroke-width': 4, 'stroke-linecap': 'round' }, P.g);
      });
      var band = P.sy(lo - pad) - 10;
      sol.regions.forEach(function (r) {
        svg.el('rect', { x: P.sx(r.from), y: band - 8, width: Math.max(1, P.sx(r.to) - P.sx(r.from)), height: 10, fill: COLOURS[r.action], opacity: 0.85 }, P.g);
        if (P.sx(r.to) - P.sx(r.from) > 48) svg.label(P.g, (P.sx(r.from) + P.sx(r.to)) / 2, band - 13, WORDS[r.action], { 'text-anchor': 'middle' });
      });
      var vp = value(sol.alphas, state.p);
      svg.el('circle', { cx: P.sx(state.p), cy: P.sy(vp), r: 6, fill: C.surface, stroke: C.ink, 'stroke-width': 2.5 }, P.g);
      var here = sol.regions.filter(function (r) { return state.p >= r.from - 1e-12 && state.p <= r.to + 1e-12; })[0] || sol.regions[0];
      var rules = sol.regions.map(function (r, i) {
        if (sol.regions.length === 1) return WORDS[r.action] + ' at every belief';
        if (i === 0) return WORDS[r.action] + ' below ' + fmt(r.to, 2);
        if (i === sol.regions.length - 1) return WORDS[r.action] + ' above ' + fmt(r.from, 2);
        return WORDS[r.action] + ' from ' + fmt(r.from, 2) + ' to ' + fmt(r.to, 2);
      }).join(', ');
      f.status.textContent = state.note + 'At belief ' + fmt(state.p, 2) + ' the best action is to ' + WORDS[here.action] +
        ', with an expected ' + fmt(vp, 1) + ' points. The policy: ' + rules + '.';
    }
    solve();
    ui.onResize(f.stage, draw);
  };
})();
