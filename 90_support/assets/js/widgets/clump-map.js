/* =================================================================================================
   clump-map.js — the price of compactness: plans for several boundary penalties, and your own
   =================================================================================================
   Module C7. A 10 by 10 landscape of sites, each with a cost; 30 species each need a share of their
   occurrences protected. The page's R code solved "cheapest plan meeting the targets, plus a penalty
   for each edge of boundary" to a proven optimum for six penalties and sends the plans here. The
   reader can show each, or build a plan of their own and see its cost, its boundary and how many
   targets it meets. The boundary is counted exactly as in R: 4 edges per chosen cell, minus 2 for
   each edge two chosen cells share, the edges of the map included. Pure functions are exported as
   MIP.clump for 90_support/tests/test_widgets.js.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic =============================================================================

  /** Pairs of cells that share an edge, each listed once. Cells are numbered from 0: column first. */
  function pairs(nSide) {
    var out = [];
    for (var row = 0; row < nSide; row += 1) {
      for (var col = 0; col < nSide; col += 1) {
        var id = col + row * nSide;
        if (col < nSide - 1) out.push([id, id + 1]);
        if (row < nSide - 1) out.push([id, id + nSide]);
      }
    }
    return out;
  }

  function boundary(selected, nSide) {
    var on = {};
    selected.forEach(function (i) { on[i] = true; });
    var shared = 0;
    pairs(nSide).forEach(function (p) { if (on[p[0]] && on[p[1]]) shared += 1; });
    return 4 * selected.length - 2 * shared;
  }

  function cost(selected, costs) { return selected.reduce(function (s, i) { return s + costs[i]; }, 0); }

  /** How many times each species is held, and how many species meet their target. */
  function held(selected, species, targets) {
    var counts = targets.map(function () { return 0; });
    selected.forEach(function (i) { species[i].forEach(function (k) { counts[k] += 1; }); });
    var met = counts.filter(function (c, k) { return c >= targets[k]; }).length;
    return { counts: counts, met: met };
  }

  MIP.clump = { pairs: pairs, boundary: boundary, cost: cost, held: held };

  // ==== the figure ================================================================================

  MIP.widgets = MIP.widgets || {};
  MIP.widgets['clump-map'] = function (el, options) {
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var fmt = ui.fmt;
    var d = options.payload;
    if (!d || !d.plans) throw new Error('clump-map: no data');
    var nSide = d.n_side;
    var costs = d.cost;
    var species = d.species.map(function (s) { return Array.isArray(s) ? s : (s === null || s === undefined ? [] : [s]); });
    var targets = d.targets;
    var plans = d.plans.map(function (p) {
      var sel = (Array.isArray(p.selected) ? p.selected : [p.selected]).map(function (i) { return i - 1; });   // from R's numbering
      return { penalty: p.penalty, selected: sel, cost: p.cost, boundary: p.boundary };
    });
    var state = { mode: 'solver', pIndex: 0, mine: {} };

    while (el.firstChild) el.removeChild(el.firstChild);
    el.classList.add('is-live');
    ui.el('p', { class: 'mip-w-title' }, el, el.getAttribute('data-title') || 'What does compactness cost?');
    ui.el('p', { class: 'mip-w-sub' }, el, 'Each tile is a site with its cost. Every one of ' + targets.length +
      ' species needs about 30% of its occurrences protected. Show the solver\'s best plan for each boundary penalty, or build your own.');
    var top = ui.el('div', { class: 'mip-w-controls' }, el);
    ui.segmented(top, [{ label: 'Solver\'s plans', value: 'solver' }, { label: 'Your plan', value: 'mine' }], 'solver',
      function (v) { state.mode = v; paint(); }, 'Whose plan');
    ui.segmented(top, plans.map(function (p, i) { return { label: String(p.penalty), value: i }; }), 0,
      function (v) { state.pIndex = v; paint(); }, 'Boundary penalty');
    var cols = ui.el('div', { class: 'mip-w-cols' }, el);
    var left = ui.el('div', null, cols);
    var right = ui.el('div', { class: 'mip-anatomy-read' }, cols);
    var grid = ui.el('div', { class: 'mip-cells is-dense', role: 'group', 'aria-label': 'Sites' }, left);
    grid.style.gridTemplateColumns = 'repeat(' + nSide + ', minmax(0, 1fr))';
    var tiles = [];
    for (var row = nSide - 1; row >= 0; row -= 1) {
      for (var col = 0; col < nSide; col += 1) {
        (function (id) {
          var b = ui.el('button', { type: 'button', class: 'mip-cell', 'aria-pressed': 'false' }, grid);
          ui.el('span', { class: 'mip-cell-cost' }, b, '$' + costs[id]);
          b.addEventListener('click', function () {
            if (state.mode !== 'mine') { state.mode = 'mine'; segMode(); }
            state.mine[id] = !state.mine[id];
            paint();
          });
          tiles[id] = b;
        })(col + row * nSide);
      }
    }
    function block(labelText) {
      var wrap = ui.el('div', { class: 'mip-anatomy-block' }, right);
      ui.el('span', { class: 'mip-w-stat-label' }, wrap, labelText);
      return { value: ui.el('span', { class: 'mip-w-stat-value' }, wrap, ''), detail: ui.el('span', { class: 'mip-anatomy-detail' }, wrap, '') };
    }
    var bCost = block('Cost');
    var bEdge = block('Boundary');
    var bHeld = block('Species meeting their target');
    var bObj = block('Cost plus penalty times boundary');
    var chart = ui.el('div', { class: 'mip-w-stage' }, right);
    var actions = ui.el('div', { class: 'mip-w-controls' }, el);
    ui.button(actions, 'Copy the solver\'s plan into yours', function () {
      state.mine = {};
      plans[state.pIndex].selected.forEach(function (i) { state.mine[i] = true; });
      state.mode = 'mine'; segMode(); paint();
    });
    ui.button(actions, 'Clear your plan', function () { state.mine = {}; state.mode = 'mine'; segMode(); paint(); });
    var status = ui.el('p', { class: 'mip-w-status', role: 'status', 'aria-live': 'polite' }, el);

    function segMode() {
      var btns = top.querySelectorAll('.mip-w-seg')[0].querySelectorAll('button');
      btns[0].setAttribute('aria-pressed', state.mode === 'solver' ? 'true' : 'false');
      btns[1].setAttribute('aria-pressed', state.mode === 'mine' ? 'true' : 'false');
    }
    function mineList() { return Object.keys(state.mine).filter(function (k) { return state.mine[k]; }).map(Number); }

    function paint() {
      var p = plans[state.pIndex];
      var sel = state.mode === 'solver' ? p.selected : mineList();
      var on = {};
      sel.forEach(function (i) { on[i] = true; });
      tiles.forEach(function (b, id) {
        b.setAttribute('aria-pressed', on[id] ? 'true' : 'false');
        b.setAttribute('aria-label', 'Site ' + (id + 1) + ', cost $' + costs[id] + ', ' + species[id].length + ' species' + (on[id] ? ', chosen' : ''));
      });
      var c = cost(sel, costs);
      var e = boundary(sel, nSide);
      var h = held(sel, species, targets);
      bCost.value.textContent = '$' + c;
      bCost.detail.textContent = sel.length + ' site' + (sel.length === 1 ? '' : 's');
      bEdge.value.textContent = e + ' edges';
      bEdge.detail.textContent = 'Each chosen site has 4; each edge two chosen sites share removes 2.';
      bHeld.value.textContent = h.met + ' of ' + targets.length;
      bHeld.detail.textContent = h.met === targets.length ? 'Every target met.' : 'A plan must meet every target to count.';
      bObj.value.textContent = fmt(c + p.penalty * e, 2);
      bObj.detail.textContent = 'With the penalty set to ' + p.penalty + '.';

      // cost against boundary: the solver's plans, and yours
      var maxE = Math.max.apply(null, plans.map(function (q) { return q.boundary; }).concat([e])) * 1.1;
      var maxC = Math.max.apply(null, plans.map(function (q) { return q.cost; }).concat([c])) * 1.1;
      var minC = Math.min.apply(null, plans.map(function (q) { return q.cost; })) * 0.85;
      var Q = svg.plot(chart, { x: [0, Math.max(10, maxE)], y: [Math.min(minC, c * 0.9), Math.max(10, maxC)], aspect: 0.62, maxHeight: 190,
        xLabel: 'Boundary (edges)', yLabel: 'Cost', label: 'Cost against boundary for the solver\'s plans and yours' });
      svg.el('path', { d: plans.map(function (q, i) { return (i ? 'L' : 'M') + Q.sx(q.boundary).toFixed(1) + ' ' + Q.sy(q.cost).toFixed(1); }).join(' '),
        fill: 'none', stroke: C.goal, 'stroke-width': 1.5, 'stroke-dasharray': '3 4' }, Q.g);
      plans.forEach(function (q, i) {
        svg.el('circle', { cx: Q.sx(q.boundary), cy: Q.sy(q.cost), r: i === state.pIndex ? 6 : 4,
          fill: i === state.pIndex ? C.goal : C.surface, stroke: C.goal, 'stroke-width': 2 }, Q.g);
      });
      if (state.mode === 'mine' && sel.length) {
        svg.el('rect', { x: Q.sx(e) - 5, y: Q.sy(c) - 5, width: 10, height: 10, fill: h.met === targets.length ? C.whole : C.surface, stroke: C.ink, 'stroke-width': 1.5 }, Q.g);
      }

      var text;
      if (state.mode === 'solver') {
        text = 'The solver\'s plan for a penalty of ' + p.penalty + ': ' + sel.length + ' sites costing $' + c + ', with a boundary of ' + e + ' edges. It is the proven cheapest plan once each edge costs ' + p.penalty + '. ' +
          (state.pIndex === 0 ? 'With no penalty the plan is as scattered as the cheapest sites happen to be.' : 'Compared with no penalty it pays $' + (c - plans[0].cost) + ' more for ' + (plans[0].boundary - e) + ' fewer edges.');
      } else if (!sel.length) {
        text = 'Your plan is empty. Select sites, or copy the solver\'s plan and try to improve on it.';
      } else if (h.met < targets.length) {
        text = 'Your plan meets ' + h.met + ' of ' + targets.length + ' targets, so it does not count yet. It costs $' + c + ' with a boundary of ' + e + ' edges.';
      } else {
        var best = p.cost + p.penalty * p.boundary;
        var mineV = c + p.penalty * e;
        text = 'Your plan meets every target: $' + c + ' and ' + e + ' edges. With the penalty at ' + p.penalty + ' it scores ' + fmt(mineV, 2) + ' against the solver\'s ' + fmt(best, 2) + '. ' +
          (mineV <= best + 1e-9 ? 'That equals the proven best.' : 'The solver\'s plan is proven to be the lowest possible.');
      }
      status.textContent = text;
    }
    ui.onResize(chart, paint);
  };
})();
