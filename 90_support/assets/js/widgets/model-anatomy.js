/* =================================================================================================
   model-anatomy.js — select sites on a tiny landscape and watch the three parts of a model respond
   =================================================================================================
   Module B1. The reader's choices are the decision variables. The figure adds up the objective and
   checks each constraint. The best plans shown were computed by HiGHS in the page's R chunk and
   arrive in the JSON block named by data-source; this file only does the adding up.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var ui = MIP.ui;

  function money(thousands) { return thousands === 0 ? '$0' : '$' + thousands + ',000'; }

  MIP.widgets['model-anatomy'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.sites) throw new Error('model-anatomy: no data');
    var state = { chosen: {}, rule: true };
    var nCols = Math.max.apply(null, d.sites.map(function (s) { return s.col; }));

    while (el.firstChild) el.removeChild(el.firstChild);
    el.classList.add('is-live');
    ui.el('p', { class: 'mip-w-title' }, el, el.getAttribute('data-title') || 'Twelve sites, one budget, one rule');
    ui.el('p', { class: 'mip-w-sub' }, el, 'Select sites to buy. Each shows its benefit (large) and its price. The bottom row lies along the river.');
    var cols = ui.el('div', { class: 'mip-w-cols' }, el);
    var left = ui.el('div', null, cols);
    var right = ui.el('div', { class: 'mip-anatomy-read' }, cols);
    var grid = ui.el('div', { class: 'mip-cells', role: 'group', 'aria-label': 'Sites' }, left);
    grid.style.gridTemplateColumns = 'repeat(' + nCols + ', minmax(0, 1fr))';

    var buttons = {};
    d.sites.slice().sort(function (a, b) { return b.row - a.row || a.col - b.col; }).forEach(function (s) {
      var b = ui.el('button', { type: 'button', class: 'mip-cell' + (s.river ? ' is-river' : ''), 'aria-pressed': 'false' }, grid);
      ui.el('span', { class: 'mip-cell-benefit' }, b, String(s.benefit));
      ui.el('span', { class: 'mip-cell-cost' }, b, '$' + s.cost + 'k');
      b.setAttribute('aria-label', 'Site ' + s.id + ': benefit ' + s.benefit + ', price ' + money(s.cost) + (s.river ? ', riverside' : ''));
      b.addEventListener('click', function () { state.chosen[s.id] = !state.chosen[s.id]; paint(); });
      buttons[s.id] = b;
    });

    function block(labelText) {
      var wrap = ui.el('div', { class: 'mip-anatomy-block' }, right);
      ui.el('span', { class: 'mip-w-stat-label' }, wrap, labelText);
      var value = ui.el('span', { class: 'mip-w-stat-value' }, wrap, '');
      var detail = ui.el('span', { class: 'mip-anatomy-detail' }, wrap, '');
      return { wrap: wrap, value: value, detail: detail };
    }
    var objB = block('Objective: total benefit');
    var costB = block('Constraint 1: total price, at most ' + money(d.budget));
    var track = ui.el('div', { class: 'mip-meter', role: 'presentation' }, costB.wrap);
    var fill = ui.el('div', { class: 'mip-meter-fill' }, track);
    var riverB = block('Constraint 2: riverside sites, at least 1');

    var controls = ui.el('div', { class: 'mip-w-controls' }, el);
    ui.button(controls, 'Show the best plan', function () {
      var plan = state.rule ? d.with_rule.plan : d.without_rule.plan;
      state.chosen = {};
      plan.forEach(function (id) { state.chosen[id] = true; });
      paint();
    }, { primary: true });
    ui.button(controls, 'Clear', function () { state.chosen = {}; paint(); });
    var lab = ui.el('label', null, controls);
    var box = ui.el('input', { type: 'checkbox', checked: true }, lab);
    ui.el('span', null, lab, 'Require a riverside site');
    box.addEventListener('change', function () { state.rule = box.checked; paint(); });
    var status = ui.el('p', { class: 'mip-w-status', role: 'status', 'aria-live': 'polite' }, el);

    function paint() {
      var ids = d.sites.filter(function (s) { return state.chosen[s.id]; });
      var benefit = 0;
      var cost = 0;
      var river = 0;
      ids.forEach(function (s) { benefit += s.benefit; cost += s.cost; river += s.river ? 1 : 0; });
      d.sites.forEach(function (s) { buttons[s.id].setAttribute('aria-pressed', state.chosen[s.id] ? 'true' : 'false'); });

      objB.value.textContent = String(benefit);
      objB.detail.textContent = ids.length ? ids.map(function (s) { return s.benefit; }).join(' + ') + ' = ' + benefit : 'Nothing chosen yet';

      var over = cost - d.budget;
      costB.value.textContent = money(cost);
      costB.detail.textContent = over > 0 ? 'Over budget by ' + money(over) : (over === 0 ? 'Exactly on budget' : money(-over) + ' unspent');
      costB.wrap.classList.toggle('is-broken', over > 0);
      fill.style.width = Math.min(100, 100 * cost / d.budget) + '%';

      riverB.wrap.style.display = state.rule ? '' : 'none';
      riverB.value.textContent = String(river);
      riverB.detail.textContent = river >= 1 ? 'Rule met' : 'Rule broken: none chosen';
      riverB.wrap.classList.toggle('is-broken', river < 1);

      var best = state.rule ? d.with_rule.value : d.without_rule.value;
      var problems = [];
      if (over > 0) problems.push('it is over budget by ' + money(over));
      if (state.rule && river < 1) problems.push('it has no riverside site');
      var text;
      if (problems.length > 0) {
        text = 'Not feasible: ' + problems.join(' and ') + '. A plan that breaks a constraint is not allowed, however much benefit it has.';
      } else if (benefit === best) {
        text = 'Feasible, and worth ' + benefit + '. This is the best possible plan: the solver proved that no allowed choice of sites is worth more.';
      } else {
        text = 'Feasible, and worth ' + benefit + '. The best possible plan is worth ' + best + ', so this one is ' + (best - benefit) + ' short.';
      }
      if (!state.rule) text += ' Without the riverside rule the best possible rises from ' + d.with_rule.value + ' to ' + d.without_rule.value + '.';
      status.textContent = text;
    }
    paint();
  };
})();
