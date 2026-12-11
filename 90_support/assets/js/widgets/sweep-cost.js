/* =================================================================================================
   sweep-cost.js — what a sensitivity analysis costs
   =================================================================================================
   Module B8. A sweep solves the whole model once for every combination of settings. The counts
   multiply. Choose how many inputs to vary, how many values each takes, how many scenarios or
   repeats, and how long one solve takes; the figure draws one small square per solve and adds up
   the time. The default solve time is the average measured in this course's own sweep
   (90_support/data/timings/sweep.csv), passed in by the page. Pure arithmetic.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var svg = MIP.svg;
  var ui = MIP.ui;

  function duration(seconds) {
    if (seconds < 90) return Math.round(seconds) + ' seconds';
    if (seconds < 5400) return Math.round(seconds / 60) + ' minutes';
    if (seconds < 48 * 3600) return (seconds / 3600).toFixed(1) + ' hours';
    if (seconds < 60 * 86400) return (seconds / 86400).toFixed(1) + ' days';
    if (seconds < 3 * 365.25 * 86400) return (seconds / (30.44 * 86400)).toFixed(1) + ' months';
    return (seconds / (365.25 * 86400)).toFixed(1) + ' years';
  }

  MIP.widgets['sweep-cost'] = function (el, options) {
    var C = svg.colours();
    var measured = options.payload || {};
    var perSolveOptions = [
      { label: (measured.mean_seconds || 2).toFixed(1) + ' s (measured here)', value: measured.mean_seconds || 2 },
      { label: '30 s', value: 30 },
      { label: '5 min', value: 300 },
      { label: '1 hour', value: 3600 }
    ];
    var state = { inputs: 2, levels: 5, scenarios: 1, per: perSolveOptions[0].value, cores: 1, factorial: true };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'How many solves is that?',
      sub: 'Each small square is one complete solve of the model. Change the settings and watch the count multiply.'
    });
    var stats = ui.el('div', { class: 'mip-w-stats' });
    el.insertBefore(stats, f.controls);
    function stat(label) {
      var d = ui.el('div', null, stats);
      ui.el('span', { class: 'mip-w-stat-label' }, d, label);
      return ui.el('span', { class: 'mip-w-stat-value' }, d, '');
    }
    var nOut = stat('Solves');
    var tOut = stat('Total time');

    ui.slider(f.controls, { label: 'Inputs varied', min: 1, max: 6, step: 1, value: state.inputs, onInput: function (v) { state.inputs = v; draw(); } });
    ui.slider(f.controls, { label: 'Values tried for each', min: 2, max: 10, step: 1, value: state.levels, onInput: function (v) { state.levels = v; draw(); } });
    ui.slider(f.controls, { label: 'Scenarios or repeats', min: 1, max: 100, step: 1, value: state.scenarios, onInput: function (v) { state.scenarios = v; draw(); } });
    ui.slider(f.controls, { label: 'Computer cores used', min: 1, max: 64, step: 1, value: state.cores, onInput: function (v) { state.cores = v; draw(); } });
    var row2 = ui.el('div', { class: 'mip-w-controls' });
    el.insertBefore(row2, f.status);
    ui.el('span', null, row2, 'One solve takes');
    ui.segmented(row2, perSolveOptions, state.per, function (v) { state.per = v; draw(); }, 'Time for one solve');
    ui.segmented(row2, [
      { value: true, label: 'Every combination' },
      { value: false, label: 'One input at a time' }
    ], state.factorial, function (v) { state.factorial = v; draw(); }, 'Design');

    function draw() {
      var combos = state.factorial ? Math.pow(state.levels, state.inputs) : 1 + state.inputs * (state.levels - 1);
      var solves = combos * state.scenarios;
      var seconds = solves * state.per / state.cores;

      var W = Math.max(260, Math.floor(f.stage.clientWidth));
      var shown = Math.min(solves, 2000);
      var cell = solves <= 100 ? 14 : solves <= 500 ? 9 : 6;
      var gap = cell >= 9 ? 2 : 1;
      var perRow = Math.max(1, Math.floor((W + gap) / (cell + gap)));
      var rows = Math.ceil(shown / perRow);
      var H = rows * (cell + gap) + (solves > shown ? 22 : 4);
      var s = f.stage.querySelector('svg') || svg.el('svg', { role: 'img' }, f.stage);
      svg.clear(s);
      s.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      s.setAttribute('width', W);
      s.setAttribute('height', H);
      s.setAttribute('aria-label', solves.toLocaleString('en-AU') + ' solves');
      var d = '';
      for (var i = 0; i < shown; i += 1) {
        var x = (i % perRow) * (cell + gap);
        var y = Math.floor(i / perRow) * (cell + gap);
        d += 'M' + x + ' ' + y + 'h' + cell + 'v' + cell + 'h-' + cell + 'z';
      }
      svg.el('path', { d: d, fill: C.goal }, s);
      if (solves > shown) {
        svg.el('text', { x: 0, y: H - 6, 'font-size': 12.5, fill: C.ink2 }, s,
          'Showing the first 2,000 squares of ' + solves.toLocaleString('en-AU') + '.');
      }

      nOut.textContent = solves.toLocaleString('en-AU');
      tOut.textContent = duration(seconds);
      var design = state.factorial
        ? state.levels + ' values for each of ' + state.inputs + (state.inputs === 1 ? ' input' : ' inputs') + ' gives ' + state.levels +
          (state.inputs === 1 ? '' : ' multiplied by itself ' + state.inputs + ' times, which is ' + combos.toLocaleString('en-AU')) + (state.inputs === 1 ? '' : ' combinations')
        : 'Varying one input at a time from a base case needs 1 + ' + state.inputs + ' × ' + (state.levels - 1) + ' = ' + combos + ' cases, but it cannot show how inputs interact';
      f.status.textContent = design + '. ' + (state.scenarios > 1 ? 'Each is solved for ' + state.scenarios + ' scenarios. ' : '') +
        'That is ' + solves.toLocaleString('en-AU') + ' complete solves. At ' + (state.per < 60 ? state.per.toFixed(1) + ' seconds' : duration(state.per)) + ' each' +
        (state.cores > 1 ? ', shared across ' + state.cores + ' cores' : '') + ', the sweep takes ' + duration(seconds) + '. ' +
        'This assumes every solve takes the average time. In the measured sweep the slowest solve took about ' + (measured.spread || 90) + ' times as long as the fastest.';
    }
    ui.onResize(f.stage, draw);
  };
})();
