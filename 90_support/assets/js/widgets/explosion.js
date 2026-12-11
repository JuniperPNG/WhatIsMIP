/* =================================================================================================
   explosion.js — how fast the number of possible plans grows
   =================================================================================================
   Module B4. Each site can take one of k actions, so n sites give k^n plans. The chart plots the
   number of plans on a scale where each step up is ten times more, against three reference
   lines: what a computer checking a billion plans a second gets through in a second, in a year,
   and in the age of the universe. Pure arithmetic; nothing here is estimated.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var svg = MIP.svg;
  var ui = MIP.ui;

  var PER_SECOND = 1e9;
  var YEAR = 365.25 * 24 * 3600;
  var UNIVERSE_YEARS = 1.38e10;

  function duration(seconds) {
    if (seconds < 1e-3) return 'well under a thousandth of a second';
    if (seconds < 1) return 'under a second';
    if (seconds < 90) return Math.round(seconds) + ' seconds';
    if (seconds < 5400) return Math.round(seconds / 60) + ' minutes';
    if (seconds < 36 * 3600) return Math.round(seconds / 3600) + ' hours';
    if (seconds < 2 * YEAR) return Math.round(seconds / 86400).toLocaleString('en-AU') + ' days';
    var years = seconds / YEAR;
    if (years < 1e6) return Math.round(years).toLocaleString('en-AU') + ' years';
    if (years < UNIVERSE_YEARS) return ui.big(years) + ' years';
    var ratio = years / UNIVERSE_YEARS;
    return (ratio < 10 ? ratio.toFixed(1) : ui.big(ratio)) + ' times the age of the universe';
  }

  MIP.widgets.explosion = function (el) {
    var C = svg.colours();
    var state = { n: 30, k: 2 };
    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'How many plans are there?',
      sub: 'Choose how many sites there are and how many actions each can take. The vertical scale multiplies by ten at every step.'
    });
    var stats = ui.el('div', { class: 'mip-w-stats' });
    el.insertBefore(stats, f.controls);
    var a = ui.el('div', null, stats);
    ui.el('span', { class: 'mip-w-stat-label' }, a, 'Possible plans');
    var plansOut = ui.el('span', { class: 'mip-w-stat-value' }, a, '');
    var b = ui.el('div', null, stats);
    ui.el('span', { class: 'mip-w-stat-label' }, b, 'Time to check them all, at a billion a second');
    var timeOut = ui.el('span', { class: 'mip-w-stat-value' }, b, '');

    ui.slider(f.controls, {
      label: 'Sites', min: 1, max: 120, step: 1, value: state.n,
      onInput: function (v) { state.n = v; draw(); }
    });
    ui.segmented(f.controls, [
      { value: 2, label: '2 actions (yes or no)' },
      { value: 3, label: '3 actions' },
      { value: 4, label: '4 actions' }
    ], state.k, function (v) { state.k = v; draw(); }, 'Actions per site');

    var refs = [
      { label: 'one second of checking', value: PER_SECOND },
      { label: 'one year', value: PER_SECOND * YEAR },
      { label: 'the age of the universe', value: PER_SECOND * YEAR * UNIVERSE_YEARS }
    ];

    function draw() {
      var n = state.n;
      var k = state.k;
      var logPlans = n * Math.log10(k);
      var top = 75;
      var P = svg.plot(f.stage, {
        x: [0, 120], y: [0, top], aspect: 0.5, maxHeight: 330,
        xLabel: 'Number of sites', yLabel: 'Possible plans',
        yTicks: [0, 15, 30, 45, 60, 75],
        yTickFormat: function (v) { return v === 0 ? '1' : '10^' + v; },
        margin: { left: 56, right: 18, top: 16, bottom: 44 },
        label: 'The number of possible plans against the number of sites, on a scale of powers of ten'
      });
      var g = P.g;
      refs.forEach(function (r) {
        var y = P.sy(Math.log10(r.value));
        svg.el('line', { x1: P.sx(0), x2: P.sx(120), y1: y, y2: y, stroke: C.ink2, 'stroke-width': 1, 'stroke-dasharray': '5 4' }, g);
        svg.label(g, P.sx(120) - 4, y - 5, r.label, { 'text-anchor': 'end' });
      });
      var endN = Math.min(120, top / Math.log10(k));
      svg.el('line', { x1: P.sx(0), y1: P.sy(0), x2: P.sx(endN), y2: P.sy(endN * Math.log10(k)), stroke: C.region, 'stroke-width': 2, 'stroke-linecap': 'round' }, g);
      if (logPlans <= top) {
        svg.el('circle', { cx: P.sx(n), cy: P.sy(logPlans), r: 7, fill: C.goal, stroke: C.surface, 'stroke-width': 2 }, g);
      } else {
        svg.label(g, P.sx(n) + 8, P.sy(top) + 16, 'off the top of the chart', { 'font-weight': 700 });
        svg.el('line', { x1: P.sx(n), x2: P.sx(n), y1: P.sy(0), y2: P.sy(top), stroke: C.goal, 'stroke-width': 2 }, g);
      }

      var plans = Math.pow(k, n);
      plansOut.textContent = ui.big(plans);
      var seconds = plans / PER_SECOND;
      timeOut.textContent = duration(seconds);
      var crossed = refs.filter(function (r) { return plans >= r.value; });
      f.status.textContent = n + (n === 1 ? ' site' : ' sites') + ' with ' + k + ' possible actions each give ' + k + ' multiplied by itself ' + n +
        (n === 1 ? ' time' : ' times') + ': ' + ui.big(plans) + ' plans. ' +
        (crossed.length === 0 ? 'A computer could simply check every one.' :
          crossed.length === 1 ? 'Checking every one takes more than a second, but it is still possible.' :
            crossed.length === 2 ? 'Checking every one would take more than a year.' :
              'Checking every one would take longer than the universe has existed.') +
        ' Adding one more site multiplies the count by ' + k + '.';
    }
    ui.onResize(f.stage, draw);
  };
})();
