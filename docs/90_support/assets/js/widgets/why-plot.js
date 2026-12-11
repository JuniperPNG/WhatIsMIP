/* =================================================================================================
   why-plot.js — select a plot of the best plan and read why it gets its action
   =================================================================================================
   Module E4. Lab D3's best plan for $15,000, plot by plot. Selecting a plot shows two
   counterfactual explanations, both computed by re-solving the model
   (90_support/R/simulations/e4_explanations.R):
     override  what the landscape would lose each year if this plot were forced to its best other
               action, everything else re-planned
     tipping   how far this plot's own cost of restoration would have to move for the plan to change
               its action (only where such a point exists within three times its cost)
   The arithmetic is sentence(), which turns one plot's record into words;
   90_support/tests/test_widgets.js checks it and the stored records.
   Colour: as lab D3's map: forest = forest green with F; shade = S; plots are outlined when chosen.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  function dollars(k) { return '$' + Math.round(1000 * k).toLocaleString('en-AU'); }
  var NAMES = { keep: 'left as it is', shade: 'shade trees', forest: 'forest' };

  /** One plot's explanation in words. r: one record of e4_explanations.json. */
  function sentence(r) {
    var what = (r.now === 'coffee' ? 'Coffee plot ' : 'Open plot ') + r.plot + ' gets ' + NAMES[r.action] + '. ';
    var other = r.best_other === 'keep' ? 'Leaving it as it is instead' : (r.best_other === 'shade' ? 'Giving it shade trees instead' : 'Turning it to forest instead');
    var why = r.override > 5e-4
      ? other + ', and re-planning everything else, would cost the landscape ' + dollars(r.override) + ' a year. '
      : other + ' would cost nothing: another plan does exactly as well. ';
    var tip = '';
    if (r.tipping_cost !== null && r.tipping_cost !== undefined) {
      tip = r.action === 'forest'
        ? 'It would stop being restored if restoring it cost more than about ' + dollars(r.tipping_cost) + ', against ' + dollars(r.cost_forest) + ' now.'
        : 'It would be restored if restoring it cost less than about ' + dollars(r.tipping_cost) + ', against ' + dollars(r.cost_forest) + ' now.';
    } else if (r.action === 'forest') {
      tip = 'Even at three times its cost of restoration it would still be restored.';
    } else if (r.action === 'keep') {
      tip = 'Even if restoring it cost nothing, the plan would not restore it.';
    }
    return what + why + tip;
  }
  MIP.whyPlot = { sentence: sentence };

  // ==== the figure ===============================================================================

  var MARK = { keep: '', shade: 'S', forest: 'F' };

  MIP.widgets['why-plot'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.plots) throw new Error('why-plot: no data');
    var ui = MIP.ui;
    var state = { p: null };
    var top = Math.max.apply(null, d.plots.map(function (r) { return r.override; }));

    while (el.firstChild) el.removeChild(el.firstChild);
    el.classList.add('is-live');
    ui.el('p', { class: 'mip-w-title' }, el, el.getAttribute('data-title') || 'Why does this plot get its action?');
    ui.el('p', { class: 'mip-w-sub' }, el, 'The best plan for ' + dollars(d.budget) + '. Darker plots cost more to overrule. Select any plot for its explanation.');
    var cols = ui.el('div', { class: 'mip-w-cols' }, el);
    var left = ui.el('div', null, cols);
    var right = ui.el('div', { class: 'mip-anatomy-read' }, cols);
    var grid = ui.el('div', { class: 'mip-cells is-plots', role: 'group', 'aria-label': 'The landscape' }, left);
    grid.style.gridTemplateColumns = 'repeat(' + d.n_side + ', minmax(0, 1fr))';
    var RAMP = ['#f1f2ee', '#d8e219', '#7ad151', '#22a884', '#2a788e', '#414487', '#440154'];
    var tiles = [];
    var order = d.plots.map(function (r, i) { return i; }).sort(function (a, b) {
      var ra = Math.floor(a / d.n_side), rb = Math.floor(b / d.n_side);
      return rb - ra || (a % d.n_side) - (b % d.n_side);
    });
    order.forEach(function (i) {
      var r = d.plots[i];
      var t = ui.el('button', { type: 'button', class: 'mip-cell' + (r.now === 'coffee' ? ' is-coffee-plot' : ' is-open'), 'aria-pressed': 'false' }, grid);
      var v = top > 0 ? r.override / top : 0;
      var step = v <= 1e-6 ? 0 : Math.min(RAMP.length - 1, 1 + Math.floor((RAMP.length - 1) * v - 1e-9));
      t.style.background = RAMP[step];
      t.style.color = step >= 4 ? '#fcfcfb' : '#17231d';
      ui.el('span', { class: 'mip-cell-mark', 'aria-hidden': 'true' }, t, MARK[r.action]);
      t.setAttribute('aria-label', sentence(r));
      t.addEventListener('click', function () { state.p = i; paint(); });
      tiles[i] = t;
    });
    var legend = ui.el('ul', { class: 'mip-w-legend' }, left);
    [['Costs nothing to overrule', RAMP[0]], ['a little', RAMP[2]], ['more', RAMP[4]], ['most', RAMP[6]]].forEach(function (it) {
      var li = ui.el('li', null, legend);
      var key = ui.el('span', { class: 'mip-w-key', 'aria-hidden': 'true' }, li);
      key.style.background = it[1]; key.style.border = '1px solid #17231d';
      ui.el('span', null, li, it[0]);
    });
    var head = ui.el('span', { class: 'mip-w-stat-label' }, right, 'Explanation');
    var body = ui.el('p', { class: 'mip-anatomy-detail' }, right, 'Select a plot.');
    head.setAttribute('aria-hidden', 'true');
    var status = ui.el('p', { class: 'mip-w-status', role: 'status', 'aria-live': 'polite' }, el);

    function paint() {
      tiles.forEach(function (t, i) { t.setAttribute('aria-pressed', i === state.p ? 'true' : 'false'); t.style.outline = i === state.p ? '3px solid #440154' : 'none'; });
      if (state.p === null) { status.textContent = 'Select a plot to read why it gets its action.'; return; }
      var text = sentence(d.plots[state.p]);
      body.textContent = text;
      status.textContent = text;
    }
    paint();
  };
})();
