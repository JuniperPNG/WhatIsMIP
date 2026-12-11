/* =================================================================================================
   trigger-band.js — how wrong may a belief be before the plan should be reconsidered?
   =================================================================================================
   Module C4. The curve is the shortfall of the first plan at every possible lowland establishment
   rate. It was computed in the page's R chunk (one re-optimisation for each rate, with HiGHS) and
   arrives in the JSON block named by data-source. The reader moves two things: what is now
   believed, and the tolerance. The figure answers: keep the plan, or re-plan?
   The arithmetic (reading the curve, finding the band, deciding) is in plain functions checked by
   90_support/tests/test_widgets.js.
   Colour (viridis): teal = the band in which the plan is kept, indigo = the shortfall curve,
   yellow-green = the present belief.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  /** The value of a swept curve at `rate`, by straight-line interpolation between swept rates. */
  function at(rates, values, rate) {
    if (rate <= rates[0]) return values[0];
    for (var i = 1; i < rates.length; i++) {
      if (rate <= rates[i] + 1e-12) {
        var t = (rate - rates[i - 1]) / (rates[i] - rates[i - 1]);
        return values[i - 1] + t * (values[i] - values[i - 1]);
      }
    }
    return values[values.length - 1];
  }

  /** The lowest and highest swept rate at which the shortfall stays within the tolerance. */
  function limits(rates, shortfall, tolerance) {
    var inside = rates.filter(function (r, i) { return shortfall[i] <= tolerance + 1e-12; });
    return inside.length === 0 ? null : [inside[0], inside[inside.length - 1]];
  }

  function decide(shortfall, tolerance) { return shortfall > tolerance + 1e-12 ? 'replan' : 'keep'; }

  MIP.band = { at: at, limits: limits, decide: decide };

  // ==== the figure ===============================================================================

  MIP.widgets['trigger-band'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.rates || !d.shortfall) throw new Error('trigger-band: no data');
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var fmt = ui.fmt;
    var start = d.rates.reduce(function (best, r, i) { return Math.abs(r - d.believed) < Math.abs(d.rates[best] - d.believed) ? i : best; }, 0);
    var state = { i: start, tolerance: 0.02 };
    var top = Math.ceil(100 * Math.max.apply(null, d.shortfall) / 5) * 5;

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Keep the plan, or re-plan?',
      sub: 'The curve shows what the first plan would lose if the lowland rate were different from the ' + fmt(d.believed, 2) +
        ' it was built on. Move what you now believe, and how much loss you will tolerate.'
    });
    var stats = ui.el('div', { class: 'mip-w-stats' });
    el.insertBefore(stats, f.controls);
    function stat(label) {
      var box = ui.el('div', null, stats);
      ui.el('span', { class: 'mip-w-stat-label' }, box, label);
      return ui.el('span', { class: 'mip-w-stat-value' }, box, '');
    }
    var shortOut = stat('Expected shortfall of the plan in hand');
    var bandOut = stat('Plan is kept while the rate is between');
    var verdictOut = stat('Decision');
    ui.legend(el, [
      { color: C.regionWash, label: 'Keep the plan', border: '1px solid ' + C.region },
      { color: C.goal, label: 'Shortfall of the first plan', kind: 'line' },
      { color: C.ink2, label: 'Tolerance', kind: 'line', dash: true },
      { color: C.whole, label: 'What you believe now', kind: 'dot' }
    ]);
    el.insertBefore(el.lastChild, f.controls);

    ui.slider(f.controls, {
      label: 'Lowland rate you now believe', min: 0, max: d.rates.length - 1, step: 1, value: start,
      format: function (i) { return fmt(d.rates[i], 3); },
      onInput: function (i) { state.i = i; draw(); }
    });
    ui.slider(f.controls, {
      label: 'Tolerance', min: 1, max: 10, step: 1, value: 2,
      format: function (v) { return v + '%'; },
      onInput: function (v) { state.tolerance = v / 100; draw(); }
    });

    function draw() {
      var rate = d.rates[state.i];
      var loss = at(d.rates, d.shortfall, rate);
      var lim = limits(d.rates, d.shortfall, state.tolerance);
      var verdict = decide(loss, state.tolerance);
      var P = svg.plot(f.stage, {
        x: [0, 1], y: [0, top], aspect: 0.5, maxHeight: 300,
        xLabel: 'Lowland establishment rate', yLabel: 'Shortfall of the first plan (%)',
        label: 'The shortfall of the first plan at every lowland establishment rate'
      });
      if (lim) {
        svg.el('rect', { x: P.sx(lim[0]), y: P.sy(top), width: P.sx(lim[1]) - P.sx(lim[0]), height: P.sy(0) - P.sy(top), fill: C.regionWash }, P.g);
      }
      svg.el('line', { x1: P.sx(0), x2: P.sx(1), y1: P.sy(100 * state.tolerance), y2: P.sy(100 * state.tolerance), stroke: C.ink2, 'stroke-width': 1.2, 'stroke-dasharray': '5 4' }, P.g);
      svg.el('line', { x1: P.sx(d.believed), x2: P.sx(d.believed), y1: P.sy(0), y2: P.sy(top), stroke: C.axis, 'stroke-width': 1.2 }, P.g);
      svg.label(P.g, P.sx(d.believed) + 5, P.sy(top) + 13, 'plan built here');
      var pts = d.rates.map(function (r, i) { return P.sx(r) + ',' + P.sy(100 * d.shortfall[i]); }).join(' ');
      svg.el('polyline', { points: pts, fill: 'none', stroke: C.goal, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, P.g);
      svg.el('line', { x1: P.sx(rate), x2: P.sx(rate), y1: P.sy(0), y2: P.sy(100 * loss), stroke: C.ink2, 'stroke-width': 1, 'stroke-dasharray': '3 3' }, P.g);
      svg.el('circle', { cx: P.sx(rate), cy: P.sy(100 * loss), r: 7, fill: C.whole, stroke: C.ink, 'stroke-width': 1.5 }, P.g);

      shortOut.textContent = fmt(100 * loss, 1) + '%';
      bandOut.textContent = lim ? fmt(lim[0], 3) + ' and ' + fmt(lim[1], 3) : 'no rate';
      verdictOut.textContent = verdict === 'keep' ? 'Keep the plan' : 'Re-plan';

      var share = Math.round(100 * at(d.rates, d.lowland_share, rate));
      var first = Math.round(100 * d.first_share);
      var text = 'If the lowland rate is ' + fmt(rate, 3) + ', keeping the first plan is expected to lose ' + fmt(100 * loss, 1) +
        '% of what a new plan would deliver. ';
      if (verdict === 'keep') {
        text += 'That is within your tolerance of ' + Math.round(100 * state.tolerance) + '%, so the plan stands. Revising it would change little and disturb a lot.';
      } else {
        text += 'That is more than your tolerance of ' + Math.round(100 * state.tolerance) + '%, so it is time to re-plan. A new plan would put ' + share +
          '% of its spending in the lowland, against ' + first + '% in the first plan.';
      }
      f.status.textContent = text;
    }
    ui.onResize(f.stage, draw);
  };
})();
