/* =================================================================================================
   kernel-map.js — restore cells and watch a neighbour effect spread, overlap and level off
   =================================================================================================
   Module C1. A farm of coffee cells and restorable cells. Restoring a cell removes part of the
   borer damage in the coffee cells within reach, less with distance (the kernel). Effects from
   several restored cells add up, but only as far as a cap. The figure shows the two totals side by
   side: what you get by simply adding effects up, and what is really delivered once the cap bites.
   The farm, the kernel table and the two solver plans come from the page's R chunk (HiGHS) in the
   JSON block named by data-source. The adding-up is in score(), checked by
   90_support/tests/test_widgets.js.
   Colour: coffee cells run from pale to dark with the share of damage removed (viridis, reversed);
   restored cells are yellow-green with a dark outline.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  /**
   * data.atRisk[i]   value at risk in coffee cell i
   * data.effects[j]  list of [i, e]: restoring cell j removes share e of the damage in coffee cell i
   * data.cap         the share of damage that can be removed at most
   * chosen[j]        true if restorable cell j is restored
   */
  function score(data, chosen) {
    var raw = data.atRisk.map(function () { return 0; });
    chosen.forEach(function (on, j) {
      if (on) data.effects[j].forEach(function (pair) { raw[pair[0]] += pair[1]; });
    });
    var claimed = 0;
    var delivered = 0;
    var share = raw.map(function (t, i) {
      var s = Math.min(data.cap, t);
      claimed += data.atRisk[i] * t;       // effects simply added up
      delivered += data.atRisk[i] * s;     // what the cap allows
      return s;
    });
    return { claimed: claimed, delivered: delivered, share: share, raw: raw };
  }
  MIP.kernel = { score: score };

  // ==== the figure ===============================================================================

  var RAMP = ['#cfd4cb', '#d8e219', '#7ad151', '#22a884', '#2a788e', '#414487', '#440154'];   // none, then little to a lot

  MIP.widgets['kernel-map'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.cells || !d.effects) throw new Error('kernel-map: no data');
    var ui = MIP.ui;
    var data = {
      atRisk: d.at_risk,
      cap: d.cap,
      effects: d.effects.map(function (list) { return (Array.isArray(list) ? list : []).map(function (p) { return [p[0], p[1]]; }); })
    };
    var nCand = data.effects.length;
    var state = { chosen: [] };
    for (var j = 0; j < nCand; j++) state.chosen.push(false);
    function dollars(thousands) { return '$' + Math.round(1000 * thousands).toLocaleString('en-AU'); }

    while (el.firstChild) el.removeChild(el.firstChild);
    el.classList.add('is-live');
    ui.el('p', { class: 'mip-w-title' }, el, el.getAttribute('data-title') || 'Restore cells and watch the protection spread');
    ui.el('p', { class: 'mip-w-sub' }, el, 'Cells with a price can be restored. The others are coffee, and darken as more of their borer damage is removed. No coffee cell can be protected beyond ' +
      Math.round(100 * d.cap) + ' per cent, however much forest surrounds it.');
    var cols = ui.el('div', { class: 'mip-w-cols' }, el);
    var left = ui.el('div', null, cols);
    var right = ui.el('div', { class: 'mip-anatomy-read' }, cols);
    var grid = ui.el('div', { class: 'mip-cells is-dense is-farm', role: 'group', 'aria-label': 'The farm' }, left);
    grid.style.gridTemplateColumns = 'repeat(' + d.n_side + ', minmax(0, 1fr))';

    var coffeeTiles = [];
    var candTiles = [];
    d.cells.slice().sort(function (a, b) { return b.row - a.row || a.col - b.col; }).forEach(function (c) {
      if (c.use === 'coffee') {
        var t = ui.el('div', { class: 'mip-cell is-coffee', role: 'img' }, grid);
        coffeeTiles[c.k] = t;
      } else {
        var b = ui.el('button', { type: 'button', class: 'mip-cell', 'aria-pressed': 'false' }, grid);
        ui.el('span', { class: 'mip-cell-cost' }, b, String(c.cost));
        b.addEventListener('click', function () { state.chosen[c.k] = !state.chosen[c.k]; state.story = ''; paint(); });
        b.__cost = c.cost;
        candTiles[c.k] = b;
      }
    });
    var legend = ui.el('ul', { class: 'mip-w-legend' }, left);
    [['Coffee, no protection', RAMP[0]], ['some', RAMP[2]], ['more', RAMP[4]], ['at the cap', RAMP[6]], ['Restored', '#bddf26']].forEach(function (it) {
      var li = ui.el('li', null, legend);
      var key = ui.el('span', { class: 'mip-w-key', 'aria-hidden': 'true' }, li);
      key.style.background = it[1];
      key.style.border = '1px solid #17231d';
      ui.el('span', null, li, it[0]);
    });

    function block(labelText) {
      var wrap = ui.el('div', { class: 'mip-anatomy-block' }, right);
      ui.el('span', { class: 'mip-w-stat-label' }, wrap, labelText);
      var value = ui.el('span', { class: 'mip-w-stat-value' }, wrap, '');
      var detail = ui.el('span', { class: 'mip-anatomy-detail' }, wrap, '');
      return { wrap: wrap, value: value, detail: detail };
    }
    var moneyB = block('Money spent, of ' + dollars(d.budget));
    var track = ui.el('div', { class: 'mip-meter', role: 'presentation' }, moneyB.wrap);
    var fill = ui.el('div', { class: 'mip-meter-fill' }, track);
    var claimB = block('If effects are simply added up');
    var realB = block('Really delivered, with the cap');

    var controls = ui.el('div', { class: 'mip-w-controls' }, el);
    function load(key, story) {
      for (var q = 0; q < nCand; q++) state.chosen[q] = false;
      (Array.isArray(d.plans[key]) ? d.plans[key] : [d.plans[key]]).forEach(function (q) { state.chosen[q] = true; });
      state.story = story;
      paint();
    }
    ui.button(controls, 'Plan from one benefit layer', function () {
      load('fold1', 'This is the plan a solver makes when it is given one benefit number for each cell. It piles restoration around the most valuable coffee, well past the cap.');
    });
    ui.button(controls, 'Plan from the kernel table', function () {
      load('fold2', 'This is the plan a solver makes when it is given the kernel table and the cap. It spreads restoration to where each new patch still adds protection.');
    }, { primary: true });
    ui.button(controls, 'Clear', function () { for (var q = 0; q < nCand; q++) state.chosen[q] = false; state.story = ''; paint(); });
    var status = ui.el('p', { class: 'mip-w-status', role: 'status', 'aria-live': 'polite' }, el);

    function paint() {
      var s = score(data, state.chosen);
      var cost = 0;
      var count = 0;
      state.chosen.forEach(function (on, q) {
        candTiles[q].setAttribute('aria-pressed', on ? 'true' : 'false');
        candTiles[q].setAttribute('aria-label', 'Restorable cell, price ' + dollars(candTiles[q].__cost) + (on ? ', restored' : ''));
        if (on) { cost += candTiles[q].__cost; count += 1; }
      });
      var capped = 0;
      s.share.forEach(function (v, i) {
        var step = v <= 1e-9 ? 0 : Math.min(RAMP.length - 1, 1 + Math.floor((RAMP.length - 1) * v / d.cap - 1e-9));
        if (v >= d.cap - 1e-9) { step = RAMP.length - 1; capped += 1; }
        coffeeTiles[i].style.background = RAMP[step];
        coffeeTiles[i].setAttribute('aria-label', 'Coffee cell, ' + Math.round(100 * v) + ' per cent of damage removed');
      });
      var over = cost - d.budget;
      moneyB.value.textContent = dollars(cost);
      // prices have one decimal place, so anything within half a dollar of the budget is "on budget"
      var isOver = over > 5e-4;
      moneyB.detail.textContent = isOver ? 'Over budget by ' + dollars(over) : (over > -5e-4 ? 'Exactly on budget' : dollars(-over) + ' unspent');
      moneyB.wrap.classList.toggle('is-broken', isOver);
      fill.style.width = Math.min(100, 100 * cost / d.budget) + '%';
      claimB.value.textContent = dollars(s.claimed) + ' a year';
      realB.value.textContent = dollars(s.delivered) + ' a year';
      var gap = s.claimed - s.delivered;
      claimB.detail.textContent = 'What a single benefit layer promises';
      realB.detail.textContent = gap > 1e-9 ? dollars(gap) + ' of the promise is not there' : 'Nothing is lost to the cap';

      var text;
      if (count === 0) {
        text = 'Nothing restored yet. Restore one cell and look at how far its protection reaches, and how it fades with distance.';
      } else {
        text = (state.story ? state.story + ' ' : '') + 'With ' + count + (count === 1 ? ' cell' : ' cells') + ' restored, adding effects up promises ' +
          dollars(s.claimed) + ' a year. ';
        text += gap > 1e-9
          ? 'The cap holds the real figure to ' + dollars(s.delivered) + ': ' + capped + (capped === 1 ? ' coffee cell is' : ' coffee cells are') +
            ' already at the cap, and more forest beside them adds nothing.'
          : 'No coffee cell has reached the cap yet, so the two figures agree. Restore a second cell beside the first and watch them part.';
        if (isOver) text += ' This plan is over budget.';
      }
      status.textContent = text;
    }
    paint();
  };
})();
