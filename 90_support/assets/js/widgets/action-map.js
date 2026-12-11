/* =================================================================================================
   action-map.js — plan a toy coffee landscape plot by plot, with three possible actions per plot
   =================================================================================================
   Lab D3. Every plot is coffee or open land. Selecting a plot changes its action: coffee goes from
   "as it is" to "shade trees" to "forest" and back; open land from "as it is" to "forest" and back.
   Forest and shade shelter the natural enemies of the coffee berry borer, so they remove part of
   the borer's loss in coffee nearby (the kernel), up to a cap. Shade trees cost part of a plot's
   coffee each year. The figure keeps the money spent, the yearly income and the loss removed up
   to date, and can load the solver's best plans for two budgets.
   Data: 90_support/data/sim/d3_coffee.json, written by 90_support/R/simulations/d3_coffee.R and
   embedded by the lab's R chunk. The arithmetic is score(), checked by
   90_support/tests/test_widgets.js against R's coffee_score().
   Colour: coffee runs from pale to dark with the share of loss removed (viridis, reversed); forest
   is the course's forest green with the letter F; shade keeps the coffee colour and adds S.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  /**
   * data.now[q]         'coffee' or 'open'
   * data.value[q]       $1,000 a year the coffee would earn with no borer (0 on open land)
   * data.damage[q]      share of that value the borer takes when nothing protects the plot
   * data.costShade[q]   $1,000 to plant shade trees (coffee plots only)
   * data.costForest[q]  $1,000 to restore the plot to forest
   * data.effects[q]     list of [p, k]: habitat on plot q removes share k of coffee plot p's loss
   * data.rules          { cap, shade_habitat, shade_loss }
   * plan[q]             'keep', 'shade' or 'forest'
   */
  function score(data, plan) {
    var n = data.now.length;
    var raw = [];
    var q;
    for (q = 0; q < n; q++) raw.push(0);
    for (q = 0; q < n; q++) {
      var h = plan[q] === 'forest' ? 1 : (plan[q] === 'shade' ? data.rules.shade_habitat : 0);
      if (h === 0) continue;
      data.effects[q].forEach(function (pair) { raw[pair[0]] += h * pair[1]; });
    }
    var out = { income: 0, cost: 0, base: 0, saved: 0, shadeLoss: 0, share: [], raw: raw };
    for (q = 0; q < n; q++) {
      if (plan[q] === 'shade' && data.now[q] !== 'coffee') throw new Error('action-map: only coffee plots can be shaded');
      var growing = data.now[q] === 'coffee' && plan[q] !== 'forest';
      var s = growing ? Math.min(data.rules.cap, raw[q]) : 0;
      out.share.push(s);
      if (growing) out.base += data.value[q] * (1 - data.damage[q]);
      if (plan[q] === 'shade') { out.shadeLoss += data.rules.shade_loss * data.value[q]; out.cost += data.costShade[q]; }
      if (plan[q] === 'forest') out.cost += data.costForest[q];
      out.saved += data.value[q] * data.damage[q] * s;
    }
    out.income = out.base - out.shadeLoss + out.saved;
    return out;
  }

  /** The next action when a plot is selected. */
  function next(now, action) {
    if (now === 'coffee') return action === 'keep' ? 'shade' : (action === 'shade' ? 'forest' : 'keep');
    return action === 'keep' ? 'forest' : 'keep';
  }
  MIP.actionMap = { score: score, next: next };

  // ==== the figure ===============================================================================

  var RAMP = ['#cfd4cb', '#d8e219', '#7ad151', '#22a884', '#2a788e', '#414487', '#440154'];   // none, then little to a lot
  var FOREST = '#1f6b4a';

  MIP.widgets['action-map'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.plots || !d.effects || !d.plans) throw new Error('action-map: no data');
    var ui = MIP.ui;
    var data = {
      now: d.plots.map(function (p) { return p.now; }),
      value: d.plots.map(function (p) { return p.value; }),
      damage: d.plots.map(function (p) { return p.damage; }),
      costShade: d.plots.map(function (p) { return p.cost_shade == null ? 0 : p.cost_shade; }),
      costForest: d.plots.map(function (p) { return p.cost_forest; }),
      effects: d.effects.map(function (list) { return (Array.isArray(list) ? list : []).map(function (p) { return [p[0], p[1]]; }); }),
      rules: d.rules
    };
    var n = data.now.length;
    var state = { plan: [], story: '' };
    for (var q = 0; q < n; q++) state.plan.push('keep');
    var nothing = score(data, state.plan);
    function dollars(thousands) { return '$' + Math.round(1000 * thousands).toLocaleString('en-AU'); }
    var NAMES = { keep: 'as it is', shade: 'shade trees', forest: 'forest' };

    while (el.firstChild) el.removeChild(el.firstChild);
    el.classList.add('is-live');
    ui.el('p', { class: 'mip-w-title' }, el, el.getAttribute('data-title') || 'Plan the landscape plot by plot');
    ui.el('p', { class: 'mip-w-sub' }, el, 'Select a plot to change what happens to it. Coffee goes from as it is, to shade trees (S), to forest (F), and back; open land goes from as it is to forest. ' +
      'Coffee darkens as more of its borer loss is removed, up to ' + Math.round(100 * d.rules.cap) + ' per cent.');
    var cols = ui.el('div', { class: 'mip-w-cols' }, el);
    var left = ui.el('div', null, cols);
    var right = ui.el('div', { class: 'mip-anatomy-read' }, cols);
    var grid = ui.el('div', { class: 'mip-cells is-plots', role: 'group', 'aria-label': 'The landscape, ' + d.n_side + ' plots by ' + d.n_side }, left);
    grid.style.gridTemplateColumns = 'repeat(' + d.n_side + ', minmax(0, 1fr))';

    var tiles = [];
    var order = d.plots.map(function (p, i) { return i; }).sort(function (a, b) {
      return d.plots[b].row - d.plots[a].row || d.plots[a].col - d.plots[b].col;
    });
    order.forEach(function (i) {
      var b = ui.el('button', { type: 'button', class: 'mip-cell' + (data.now[i] === 'coffee' ? ' is-coffee-plot' : ' is-open') }, grid);
      b.__mark = ui.el('span', { class: 'mip-cell-mark', 'aria-hidden': 'true' }, b, '');
      b.addEventListener('click', function () { state.plan[i] = next(data.now[i], state.plan[i]); state.story = ''; paint(); });
      tiles[i] = b;
    });
    var legend = ui.el('ul', { class: 'mip-w-legend' }, left);
    [['Coffee, no loss removed', RAMP[0], ''], ['some removed', RAMP[2], ''], ['more', RAMP[4], ''], ['half, the cap', RAMP[6], ''],
     ['Open land', '#fcfcfb', ''], ['S shade trees', RAMP[0], 'S'], ['F forest', FOREST, 'F']].forEach(function (it) {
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
    var incomeB = block('Yearly income of the landscape');
    var savedB = block('Borer loss removed each year');

    var controls = ui.el('div', { class: 'mip-w-controls' }, el);
    function load(key, story) {
      d.plans[key].forEach(function (a, i) { state.plan[i] = a; });
      state.story = story;
      paint();
    }
    ui.button(controls, 'Best plan for ' + dollars(d.budget), function () {
      load('best', 'This is the solver\'s plan for ' + dollars(d.budget) + ', proved best.');
    }, { primary: true });
    ui.button(controls, 'Best plan for ' + dollars(d.smaller), function () {
      load('cheaper', 'This is the solver\'s plan for ' + dollars(d.smaller) + '. Compare it with the plan for ' + dollars(d.budget) + ': a few plots planted here are left as they are there.');
    });
    ui.button(controls, 'Clear', function () { for (var k = 0; k < n; k++) state.plan[k] = 'keep'; state.story = ''; paint(); });
    var status = ui.el('p', { class: 'mip-w-status', role: 'status', 'aria-live': 'polite' }, el);

    function paint() {
      var s = score(data, state.plan);
      var counts = { keep: 0, shade: 0, forest: 0 };
      state.plan.forEach(function (a, i) {
        counts[a] += 1;
        var t = tiles[i];
        var coffee = data.now[i] === 'coffee';
        var bg;
        var dark = false;
        if (a === 'forest') { bg = FOREST; dark = true; }
        else if (!coffee) { bg = '#fcfcfb'; }
        else {
          var v = s.share[i];
          var step = v <= 1e-9 ? 0 : Math.min(RAMP.length - 1, 1 + Math.floor((RAMP.length - 1) * v / d.rules.cap - 1e-9));
          if (v >= d.rules.cap - 1e-9) step = RAMP.length - 1;
          bg = RAMP[step];
          dark = step >= 4;
        }
        t.style.background = bg;
        t.style.color = dark ? '#fcfcfb' : '#17231d';
        t.classList.toggle('is-forest', a === 'forest');
        t.classList.toggle('is-shade', a === 'shade');
        t.__mark.textContent = a === 'forest' ? 'F' : (a === 'shade' ? 'S' : '');
        var label = (coffee ? 'Coffee plot' : 'Open plot') + ', ' + NAMES[a];
        if (coffee && a !== 'forest') label += ', ' + Math.round(100 * s.share[i]) + ' per cent of borer loss removed';
        t.setAttribute('aria-label', label);
      });
      var over = s.cost - d.budget;
      var isOver = over > 5e-4;
      moneyB.value.textContent = dollars(s.cost);
      moneyB.detail.textContent = isOver ? 'Over budget by ' + dollars(over) : (over > -5e-4 ? 'Exactly on budget' : dollars(-over) + ' unspent');
      moneyB.wrap.classList.toggle('is-broken', isOver);
      fill.style.width = Math.min(100, 100 * s.cost / d.budget) + '%';
      var gain = s.income - nothing.income;
      incomeB.value.textContent = dollars(s.income);
      incomeB.detail.textContent = Math.abs(gain) < 5e-4 ? 'The same as doing nothing' : (gain > 0 ? dollars(gain) + ' more than doing nothing' : dollars(-gain) + ' less than doing nothing');
      savedB.value.textContent = dollars(s.saved);
      savedB.detail.textContent = s.shadeLoss > 5e-4 ? 'Shade trees take ' + dollars(s.shadeLoss) + ' of coffee a year' : 'No shade trees planted';

      var text;
      if (counts.shade + counts.forest === 0) {
        text = 'Every plot is as it is. Plant shade or forest somewhere and watch the coffee around it darken.';
      } else {
        text = (state.story ? state.story + ' ' : '') + counts.shade + (counts.shade === 1 ? ' plot' : ' plots') + ' with shade trees and ' +
          counts.forest + ' of forest. The landscape earns ' + dollars(s.income) + ' a year, ' +
          (gain >= 0 ? dollars(gain) + ' more' : dollars(-gain) + ' less') + ' than with nothing done.';
        if (isOver) text += ' This plan is over budget, so it is not allowed.';
      }
      status.textContent = text;
    }
    paint();
  };
})();
