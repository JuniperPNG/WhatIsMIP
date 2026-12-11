/* =================================================================================================
   near-optimal.js — how many good plans there are, and which plots they agree on
   =================================================================================================
   Module C10. For lab D3's landscape, plans earning at least the best income less a slack (1%, 2%
   or 5%) were generated on purpose to differ (90_support/R/simulations/c10_alternatives.R). The map
   shades each plot by the share of those plans that act on it; stepping through shows each plan in
   turn. The arithmetic is frequency(), checked by 90_support/tests/test_widgets.js against the
   stored plans.
   Colour: share of plans acting on a plot, pale (none) to dark (all), viridis reversed; a plan
   shown alone marks shade with S and forest with F.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  /** Share of plans that act on each plot, and counts of plots acted on always, sometimes, never. */
  function frequency(plans) {
    var n = plans[0].length, k = plans.length, share = [];
    for (var p = 0; p < n; p++) {
      var c = 0;
      for (var j = 0; j < k; j++) if (plans[j][p] !== 'keep') c += 1;
      share.push(c / k);
    }
    return {
      share: share,
      always: share.filter(function (s) { return s === 1; }).length,
      sometimes: share.filter(function (s) { return s > 0 && s < 1; }).length,
      never: share.filter(function (s) { return s === 0; }).length
    };
  }
  MIP.nearOptimal = { frequency: frequency };

  // ==== the figure ===============================================================================

  var RAMP = ['#f1f2ee', '#d8e219', '#7ad151', '#22a884', '#2a788e', '#414487', '#440154'];

  MIP.widgets['near-optimal'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.sets) throw new Error('near-optimal: no data');
    var ui = MIP.ui;
    var state = { set: 0, plan: -1 };
    function dollars(k) { return '$' + Math.round(1000 * k).toLocaleString('en-AU'); }

    while (el.firstChild) el.removeChild(el.firstChild);
    el.classList.add('is-live');
    ui.el('p', { class: 'mip-w-title' }, el, el.getAttribute('data-title') || 'Many plans, nearly as good');
    ui.el('p', { class: 'mip-w-sub' }, el, 'Every plan behind this map earns within the chosen slack of the best possible income. Darker plots are acted on by more of them. Step through to see the plans one at a time.');
    var cols = ui.el('div', { class: 'mip-w-cols' }, el);
    var left = ui.el('div', null, cols);
    var right = ui.el('div', { class: 'mip-anatomy-read' }, cols);
    var grid = ui.el('div', { class: 'mip-cells is-plots', role: 'img', 'aria-label': 'The landscape' }, left);
    grid.style.gridTemplateColumns = 'repeat(' + d.n_side + ', minmax(0, 1fr))';
    var tiles = [];
    var order = d.now.map(function (x, i) { return i; }).sort(function (a, b) {
      var ra = Math.floor(a / d.n_side), rb = Math.floor(b / d.n_side);
      return rb - ra || (a % d.n_side) - (b % d.n_side);
    });
    order.forEach(function (i) {
      var t = ui.el('div', { class: 'mip-cell' + (d.now[i] === 'coffee' ? ' is-coffee-plot' : ' is-open') }, grid);
      t.__mark = ui.el('span', { class: 'mip-cell-mark', 'aria-hidden': 'true' }, t, '');
      tiles[i] = t;
    });
    var legend = ui.el('ul', { class: 'mip-w-legend' }, left);
    [['No plan acts here', RAMP[0]], ['a few', RAMP[2]], ['half', RAMP[4]], ['every plan', RAMP[6]]].forEach(function (it) {
      var li = ui.el('li', null, legend);
      var key = ui.el('span', { class: 'mip-w-key', 'aria-hidden': 'true' }, li);
      key.style.background = it[1]; key.style.border = '1px solid #17231d';
      ui.el('span', null, li, it[0]);
    });
    function block(label) {
      var wrap = ui.el('div', { class: 'mip-anatomy-block' }, right);
      ui.el('span', { class: 'mip-w-stat-label' }, wrap, label);
      var value = ui.el('span', { class: 'mip-w-stat-value' }, wrap, '');
      var detail = ui.el('span', { class: 'mip-anatomy-detail' }, wrap, '');
      return { value: value, detail: detail };
    }
    var plansB = block('Plans found');
    var alwaysB = block('Plots acted on in every plan');
    var someB = block('Plots acted on in some');

    var controls = ui.el('div', { class: 'mip-w-controls' }, el);
    ui.segmented(controls, d.sets.map(function (s, i) { return { value: i, label: 'Within ' + Math.round(100 * s.slack) + '%' }; }), 0,
      function (v) { state.set = v; state.plan = -1; paint(); }, 'Slack below the best income');
    ui.button(controls, 'Next plan', function () { state.plan = (state.plan + 1) % d.sets[state.set].plans.length; paint(); });
    ui.button(controls, 'Back to the map of all', function () { state.plan = -1; paint(); });
    var status = ui.el('p', { class: 'mip-w-status', role: 'status', 'aria-live': 'polite' }, el);

    function paint() {
      var s = d.sets[state.set];
      var fq = frequency(s.plans);
      d.now.forEach(function (x, i) {
        var t = tiles[i], v = fq.share[i];
        var step = v <= 0 ? 0 : Math.min(RAMP.length - 1, 1 + Math.floor((RAMP.length - 1) * v - 1e-9));
        if (v >= 1) step = RAMP.length - 1;
        var a = state.plan >= 0 ? s.plans[state.plan][i] : null;
        t.style.background = state.plan >= 0 ? (a === 'forest' ? '#1f6b4a' : (a === 'shade' ? '#22a884' : (x === 'coffee' ? '#cfd4cb' : '#fcfcfb'))) : RAMP[step];
        t.style.color = (state.plan >= 0 && a !== 'keep') || (state.plan < 0 && step >= 4) ? '#fcfcfb' : '#17231d';
        t.__mark.textContent = state.plan >= 0 ? (a === 'forest' ? 'F' : (a === 'shade' ? 'S' : '')) : '';
      });
      plansB.value.textContent = String(s.plans.length);
      plansB.detail.textContent = 'Each earns at least ' + dollars(s.floor) + ' a year';
      alwaysB.value.textContent = String(fq.always);
      alwaysB.detail.textContent = fq.always === 1 ? 'A plot every good plan agrees on' : (fq.always === 0 ? 'No plot is in every plan' : 'Plots every good plan agrees on');
      someB.value.textContent = String(fq.sometimes);
      someB.detail.textContent = fq.never + ' plots are in none';
      if (state.plan >= 0) {
        status.textContent = 'Plan ' + (state.plan + 1) + ' of ' + s.plans.length + (s.method[state.plan] === 'best' ? ', the best plan' : ', found by ' + (s.method[state.plan] === 'avoid' ? 'avoiding earlier plans’ actions' : 'a random weighting')) +
          ': it earns ' + dollars(s.income[state.plan]) + ' a year, ' + dollars(d.best - s.income[state.plan]) + ' below the best.';
      } else {
        status.textContent = 'Within ' + Math.round(100 * s.slack) + '% of the best income, ' + s.plans.length + ' different plans act on ' + (fq.always + fq.sometimes) +
          ' different plots between them, and ' + (fq.always === 0 ? 'no plot is' : fq.always + (fq.always === 1 ? ' plot is' : ' plots are')) + ' in all of them.';
      }
    }
    paint();
  };
})();
