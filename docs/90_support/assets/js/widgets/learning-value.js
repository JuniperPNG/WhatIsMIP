/* =================================================================================================
   learning-value.js — is learning worth a site? Three policies for a two-region programme, exactly
   =================================================================================================
   Module C4. Each year 4 sites are restored, each in the upland or the lowland, and each
   establishes or fails. Beliefs are counts (a record of 14 established of 20 tried is a believed
   rate of 14 / 20) and each year's results are added to them. Three policies are scored by their
   EXACT expected number of established sites under those beliefs: every possible sequence of
   results is weighed by its beta-binomial probability, working backwards from the last year.
     resolve  each year every site goes where the believed rate is higher
     trial    the same, but one site always goes to the other region
     best     dynamic programming: each year's split is chosen knowing what it will teach
   The numbers equal those of 90_support/R/simulations/c4_learning.R to within 1e-9
   (90_support/tests/test_widgets.js reads 90_support/data/sim/c4_learning.csv and checks all 30
   rows). Pure functions: MIP.learning.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic ============================================================================

  /** P(0..k established out of k tried) when the counts are a established and b failed. */
  function establishedProbs(k, a, b) {
    var out = [];
    for (var x = 0; x <= k; x += 1) {
      var p = 1;                                   // C(k, x) B(a + x, b + k - x) / B(a, b), as products
      for (var i = 0; i < x; i += 1) p *= (a + i) * (k - i) / (i + 1);
      for (var j = 0; j < k - x; j += 1) p *= (b + j);
      for (var m = 0; m < k; m += 1) p /= (a + b + m);
      out.push(p);
    }
    return out;
  }

  /** Exact expected established sites of the three policies, and the best policy's first-year split. */
  function values(upland, lowland, n, years) {
    var after = null;                              // next year's values, or null after the last year
    var firstLowland = null;
    for (var t = years; t >= 1; t -= 1) {
      var S = n * (t - 1), D = S + 1, Dn = S + n + 1;
      var now = { resolve: new Float64Array(D * D * D), trial: new Float64Array(D * D * D), best: new Float64Array(D * D * D) };
      for (var yu = 0; yu <= S; yu += 1) {
        for (var zu = 0; zu <= S - yu; zu += 1) {
          for (var xl = 0; xl <= S - yu - zu; xl += 1) {
            var wl = S - yu - zu - xl;
            var ua = upland[0] + yu, ub = upland[1] + zu, la = lowland[0] + xl, lb = lowland[1] + wl;
            var worth = function (k, later) {      // k sites in the lowland, n - k in the upland
              var pl = establishedProbs(k, la, lb), pu = establishedProbs(n - k, ua, ub), total = 0;
              for (var y = 0; y <= n - k; y += 1) {
                for (var x = 0; x <= k; x += 1) {
                  var next = later ? later[((yu + y) * Dn + (zu + n - k - y)) * Dn + (xl + x)] : 0;
                  total += pl[x] * pu[y] * (x + y + next);
                }
              }
              return total;
            };
            var ahead = la / (la + lb) > ua / (ua + ub);   // the lowland looks better now
            var at = (yu * D + zu) * D + xl;
            now.resolve[at] = worth(ahead ? n : 0, after && after.resolve);
            now.trial[at] = worth(ahead ? n - 1 : 1, after && after.trial);
            var bestValue = -Infinity, bestK = 0;
            for (var k = 0; k <= n; k += 1) {
              var v = worth(k, after && after.best);
              if (v > bestValue) { bestValue = v; bestK = k; }
            }
            now.best[at] = bestValue;
            if (t === 1) firstLowland = bestK;
          }
        }
      }
      after = now;
    }
    return { resolve: after.resolve[0], trial: after.trial[0], best: after.best[0], firstLowland: firstLowland };
  }

  /** values() for programmes of 1 to maxYears years. */
  function curve(upland, lowland, n, maxYears) {
    var rows = [];
    for (var Y = 1; Y <= maxYears; Y += 1) {
      var v = values(upland, lowland, n, Y);
      rows.push({ years: Y, resolve: v.resolve, trial: v.trial, best: v.best, firstLowland: v.firstLowland });
    }
    return rows;
  }

  MIP.learning = { establishedProbs: establishedProbs, values: values, curve: curve };

  // ==== the figure ================================================================================

  MIP.widgets = MIP.widgets || {};
  MIP.widgets['learning-value'] = function (el) {
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var fmt = ui.fmt;
    var N_SITES = 4, MAX_YEARS = 10;
    var state = { upland: '14/6', lowland: '2/2', years: 6 };   // records as "established/failed"
    var cache = {};
    var counts = function (s) { return s.split('/').map(Number); };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Is learning worth a site?',
      sub: 'Each year 4 sites are restored, in the upland or the lowland. The lines show how many more sites two policies are expected to establish than re-solving each year with today\'s beliefs, for programmes of 1 to 10 years. Every number is exact, not simulated.'
    });
    var legendHolder = ui.el('div');
    f.controls.parentNode.insertBefore(legendHolder, f.controls);
    ui.legend(legendHolder, [
      { label: 'Best policy (chooses each split knowing what it will teach)', color: C.goal },
      { label: 'Always keep one site in the other region', color: C.muted }
    ]);

    function field(text) {                         // a visible name for a group of buttons
      var d = ui.el('div', { class: 'mip-w-field' }, f.controls);
      ui.el('span', null, d, text);
      return d;
    }
    ui.segmented(field('Upland record'), [{ label: '7 of 10', value: '7/3' }, { label: '14 of 20', value: '14/6' }, { label: '28 of 40', value: '28/12' }],
      state.upland, function (v) { state.upland = v; draw(); }, 'Upland record: sites established of sites tried');
    ui.segmented(field('Lowland record'), [{ label: '1 of 2', value: '1/1' }, { label: '2 of 4', value: '2/2' }, { label: '4 of 8', value: '4/4' }, { label: '3 of 5', value: '3/2' }],
      state.lowland, function (v) { state.lowland = v; draw(); }, 'Lowland record: sites established of sites tried');
    ui.slider(f.controls, { label: 'Years in the programme', min: 1, max: MAX_YEARS, step: 1, value: state.years,
      onInput: function (v) { state.years = v; draw(); } });

    function rowsFor(up, low) {
      var key = up + '|' + low;
      if (!cache[key]) cache[key] = curve(counts(up), counts(low), N_SITES, MAX_YEARS);
      return cache[key];
    }

    function draw() {
      var rows = rowsFor(state.upland, state.lowland);
      var best = rows.map(function (r) { return r.best - r.resolve; });
      var trial = rows.map(function (r) { return r.trial - r.resolve; });
      var lo = Math.min(-0.2, Math.min.apply(null, trial)), hi = Math.max(0.2, Math.max.apply(null, best));
      var pad = 0.08 * (hi - lo);
      var P = svg.plot(f.stage, {
        x: [1, MAX_YEARS], y: [lo - pad, hi + pad], maxHeight: 320,
        xLabel: 'Years in the programme', yLabel: 'Sites gained over re-solving',
        label: 'Expected sites gained over re-solving each year, by programme length'
      });
      var g = P.g;
      svg.el('line', { x1: P.sx(1), y1: P.sy(0), x2: P.sx(MAX_YEARS), y2: P.sy(0), stroke: C.ink2, 'stroke-width': 1 }, g);
      svg.label(g, P.sx(1) + 4, P.sy(0) - 6, 're-solving each year', { fill: C.ink2, 'font-size': 12 });
      function line(vals, colour, dash) {
        var d = vals.map(function (v, i) { return (i ? 'L' : 'M') + P.sx(i + 1) + ',' + P.sy(v); }).join(' ');
        var attrs = { d: d, fill: 'none', stroke: colour, 'stroke-width': 2.5 };
        if (dash) attrs['stroke-dasharray'] = '6 4';
        svg.el('path', attrs, g);
        vals.forEach(function (v, i) { svg.el('circle', { cx: P.sx(i + 1), cy: P.sy(v), r: 3.2, fill: colour }, g); });
      }
      line(trial, C.muted, true);
      line(best, C.goal, false);
      var Y = state.years;
      svg.el('line', { x1: P.sx(Y), y1: P.sy(lo - pad), x2: P.sx(Y), y2: P.sy(hi + pad), stroke: C.axis, 'stroke-width': 1.5, 'stroke-dasharray': '2 3' }, g);
      svg.el('circle', { cx: P.sx(Y), cy: P.sy(best[Y - 1]), r: 6, fill: C.surface, stroke: C.goal, 'stroke-width': 2.5 }, g);
      svg.el('circle', { cx: P.sx(Y), cy: P.sy(trial[Y - 1]), r: 6, fill: C.surface, stroke: C.muted, 'stroke-width': 2.5 }, g);

      var r = rows[Y - 1];
      var sign = function (v) { return (v >= 0 ? '+' : '−') + fmt(Math.abs(v), 2); };
      var gain = r.best - r.resolve;
      var split = r.firstLowland === 0 ? 'puts all 4 first-year sites in the upland' :
        'puts ' + r.firstLowland + ' of the 4 first-year sites in the lowland, to learn about it';
      f.status.textContent = 'Over ' + Y + ' year' + (Y === 1 ? '' : 's') + ': re-solving each year is expected to establish ' + fmt(r.resolve, 2) +
        ' sites. The best policy expects ' + fmt(r.best, 2) + ' (' + sign(gain) + ') and ' + split + '. Always keeping one site in the other region expects ' +
        fmt(r.trial, 2) + ' (' + sign(r.trial - r.resolve) + '). ' +
        (gain < 0.05 ? 'Learning is worth almost nothing here: finding out would cost more sites than the years left could earn back.' :
          'Learning pays here: the evidence is thin and the programme long enough to use what is learnt.');
    }
    ui.onResize(f.stage, draw);
  };
})();
