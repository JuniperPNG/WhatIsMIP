/* =================================================================================================
   two-views.js — one plan, shown to a planner and to a farmer
   =================================================================================================
   Module E5. The same plan (lab D3's best plan for $15,000, with module E4's explanations) in two
   interfaces. The planner's view shows the whole landscape and its totals. The farmer's view shows
   one plot: what happens to it, why, what it would take to change that, and who to ask. Neither is
   the right view; each answers its user's questions. The arithmetic is card(), which writes a
   farmer's card from one plot's record; 90_support/tests/test_widgets.js checks it.
   Colour: forest = forest green with F; shade = S; the selected plot is ringed in dark violet.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  function dollars(k) { return '$' + Math.round(1000 * k).toLocaleString('en-AU'); }

  /** A farmer's card for one plot: four short lines in plain words. */
  function card(r) {
    var what = r.action === 'forest' ? 'The plan suggests restoring this plot to forest.'
      : (r.action === 'shade' ? 'The plan suggests planting shade trees in this coffee.' : 'The plan suggests leaving this plot as it is.');
    var why = r.action === 'keep'
      ? 'Other plots protect more coffee for the same money.'
      : 'Habitat here protects the coffee around it from the berry borer.';
    var firm = r.override < 0.5
      ? 'This is one of several good options: the landscape would lose little (' + dollars(r.override) + ' a year) if it were done differently.'
      : 'This choice matters to the whole plan: doing otherwise would cost the landscape ' + dollars(r.override) + ' a year.';
    var change = (r.tipping_cost !== null && r.tipping_cost !== undefined)
      ? (r.action === 'forest' ? 'It would drop out of the plan if restoring it cost more than ' + dollars(r.tipping_cost) + '.'
                                : 'It would come into the plan if restoring it cost less than ' + dollars(r.tipping_cost) + '.')
      : 'No change in its cost of restoration alone would change this.';
    return [what, why, firm, change];
  }
  MIP.twoViews = { card: card };

  // ==== the figure ===============================================================================

  var MARK = { keep: '', shade: 'S', forest: 'F' };

  MIP.widgets['two-views'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.plots) throw new Error('two-views: no data');
    var ui = MIP.ui;
    var state = { view: 'planner', p: d.start || 22 };

    while (el.firstChild) el.removeChild(el.firstChild);
    el.classList.add('is-live');
    ui.el('p', { class: 'mip-w-title' }, el, el.getAttribute('data-title') || 'One plan, two users');
    ui.el('p', { class: 'mip-w-sub' }, el, 'Switch between the view for the person who plans the landscape and the view for the person who farms one plot. Select a plot to see its card.');
    var controls = ui.el('div', { class: 'mip-w-controls' }, el);
    ui.segmented(controls, [{ value: 'planner', label: 'Planner’s view' }, { value: 'farmer', label: 'Farmer’s view' }], 'planner',
      function (v) { state.view = v; paint(); }, 'Whose view');
    var cols = ui.el('div', { class: 'mip-w-cols' }, el);
    var left = ui.el('div', null, cols);
    var right = ui.el('div', { class: 'mip-anatomy-read' }, cols);
    var grid = ui.el('div', { class: 'mip-cells is-plots', role: 'group', 'aria-label': 'The landscape' }, left);
    grid.style.gridTemplateColumns = 'repeat(' + d.n_side + ', minmax(0, 1fr))';
    var tiles = [];
    var order = d.plots.map(function (r, i) { return i; }).sort(function (a, b) {
      var ra = Math.floor(a / d.n_side), rb = Math.floor(b / d.n_side);
      return rb - ra || (a % d.n_side) - (b % d.n_side);
    });
    order.forEach(function (i) {
      var r = d.plots[i];
      var t = ui.el('button', { type: 'button', class: 'mip-cell' + (r.now === 'coffee' ? ' is-coffee-plot' : ' is-open'), 'aria-pressed': 'false' }, grid);
      t.style.background = r.action === 'forest' ? '#1f6b4a' : (r.now === 'coffee' ? '#cfd4cb' : '#fcfcfb');
      t.style.color = r.action === 'forest' ? '#fcfcfb' : '#17231d';
      ui.el('span', { class: 'mip-cell-mark', 'aria-hidden': 'true' }, t, MARK[r.action]);
      t.setAttribute('aria-label', (r.now === 'coffee' ? 'Coffee plot ' : 'Open plot ') + r.plot + ', ' + r.action);
      t.addEventListener('click', function () { state.p = i; state.view = 'farmer'; syncSeg(); paint(); });
      tiles[i] = t;
    });
    var segEl = controls.querySelector('.mip-w-seg');
    function syncSeg() { Array.prototype.forEach.call(segEl.querySelectorAll('button'), function (b, i) { b.setAttribute('aria-pressed', (i === 0) === (state.view === 'planner') ? 'true' : 'false'); }); }
    var status = ui.el('p', { class: 'mip-w-status', role: 'status', 'aria-live': 'polite' }, el);

    function paint() {
      tiles.forEach(function (t, i) { t.style.outline = (state.view === 'farmer' && i === state.p) ? '3px solid #440154' : 'none'; t.setAttribute('aria-pressed', i === state.p ? 'true' : 'false'); });
      while (right.firstChild) right.removeChild(right.firstChild);
      if (state.view === 'planner') {
        var counts = { shade: 0, forest: 0 };
        d.plots.forEach(function (r) { if (r.action !== 'keep') counts[r.action] += 1; });
        [['Yearly income of the landscape', dollars(d.best)], ['Money spent, of ' + dollars(d.budget), dollars(d.spent)],
         ['Plots with shade trees', String(counts.shade)], ['Plots restored to forest', String(counts.forest)]].forEach(function (it) {
          var b = ui.el('div', { class: 'mip-anatomy-block' }, right);
          ui.el('span', { class: 'mip-w-stat-label' }, b, it[0]);
          ui.el('span', { class: 'mip-w-stat-value' }, b, it[1]);
        });
        status.textContent = 'The planner sees the whole landscape: totals, the budget and where each action goes. Select a plot to see what its farmer would see.';
      } else {
        var r = d.plots[state.p];
        ui.el('span', { class: 'mip-w-stat-label' }, right, (r.now === 'coffee' ? 'Your coffee plot' : 'Your plot') + ', number ' + r.plot);
        card(r).forEach(function (line, k) { ui.el('p', { class: k === 0 ? 'mip-w-stat-value is-small' : 'mip-anatomy-detail' }, right, line); });
        ui.el('p', { class: 'mip-anatomy-detail' }, right, 'Questions about this plan: your cooperative’s field officer.');
        status.textContent = card(r).join(' ');
      }
    }
    paint();
  };
})();
