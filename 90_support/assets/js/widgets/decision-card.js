/* =================================================================================================
   decision-card.js — for any record a farm can have, what each loop would plant next
   =================================================================================================
   Lab D10. Pick the year, the plots whose shade trees have already established, and how many
   plantings have failed. The card shows the belief about the establishment rate (the borrowed
   record of 3 of 5 plus the farm's own) and what four ways of deciding would plant next: the exact
   policy, the rolling MIP, the rolling scenario MIP and Q-learning. Nothing here decides: every
   planting is looked up in the table R wrote (90_support/data/sim/d10_cards.json, by
   90_support/R/simulations/d10_cards.R), and 90_support/tests/test_widgets.js checks the look-up
   against that table and against the decision tree on the page. Pure functions: MIP.decisionCard.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic ============================================================================

  function sorted(plots) { return plots.slice().sort(function (a, b) { return a - b; }); }

  /** The key of a situation: year, shaded plots, failures. */
  function key(t, shaded, f) { return t + '|' + sorted(shaded).join('+') + '|' + f; }

  /** A look-up table from the rows R wrote. */
  function index(rows) {
    var out = {};
    rows.forEach(function (r) { out[key(r.t, r.shaded, r.f)] = r; });
    return out;
  }

  /** Can the record arise by year t? The crew plants at most `crew` plots a year. */
  function possible(t, s, f, crew) { return s >= 0 && f >= 0 && s + f <= crew * (t - 1); }

  /** The belief after s established and f failed, on top of the borrowed prior [a, b]. */
  function belief(prior, s, f) {
    var a = prior[0] + s, b = prior[1] + f;
    return { a: a, b: b, mean: a / (a + b) };
  }

  /** The beta density at x for whole-number counts a and b: B(a, b) = (a - 1)! (b - 1)! / (a + b - 1)!. */
  function density(a, b, x) {
    var logB = 0, i;
    for (i = 1; i < a; i += 1) logB += Math.log(i);
    for (i = 1; i < b; i += 1) logB += Math.log(i);
    for (i = 1; i < a + b; i += 1) logB -= Math.log(i);
    if (x <= 0 || x >= 1) return 0;
    return Math.exp((a - 1) * Math.log(x) + (b - 1) * Math.log(1 - x) - logB);
  }

  /** "plots 3 and 6", "plot 4" or "nothing". */
  function words(plots) {
    var p = sorted(plots);
    if (!p.length) return 'nothing';
    if (p.length === 1) return 'plot ' + p[0];
    return 'plots ' + p.slice(0, -1).join(', ') + ' and ' + p[p.length - 1];
  }

  MIP.decisionCard = { key: key, index: index, possible: possible, belief: belief, density: density, words: words };

  // ==== the figure ================================================================================

  MIP.widgets = MIP.widgets || {};
  MIP.widgets['decision-card'] = function (el, options) {
    var data = options.payload;
    if (!data || !data.rows) throw new Error('decision-card: no table');
    var svg = MIP.svg, ui = MIP.ui, C = svg.colours(), fmt = ui.fmt;
    var table = index(data.rows);
    var prior = data.prior, crew = data.crew;
    var state = { t: 1, shaded: [], f: 0 };
    var LOOPS = [
      { key: 'best', label: 'Exact policy (POMDP)', name: 'exact policy' },
      { key: 'rolling', label: 'Rolling MIP', name: 'rolling MIP' },
      { key: 'scenario', label: 'Rolling scenario MIP', name: 'rolling scenario MIP' },
      { key: 'qlearning', label: 'Q-learner', name: 'Q-learner' }
    ];

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'What would each loop plant next?',
      sub: 'Choose a year, the plots whose shade trees have established, and how many plantings have failed. The curve is the belief about the establishment rate; the list is what each loop would plant this year.'
    });

    // the farm, as six buttons: pressed = shaded trees established
    var holder = ui.el('div', { class: 'mip-w-field' }, f.controls);
    ui.el('span', null, holder, 'Plots already shaded (press to change)');
    var grid = ui.el('div', { class: 'mip-cells is-plots', role: 'group', 'aria-label': 'The farm, three plots across and two up' }, holder);
    grid.style.gridTemplateColumns = 'repeat(3, minmax(0, 1fr))';
    var cells = {};
    data.farm.slice().sort(function (a, b) { return (b.row - a.row) || (a.col - b.col); }).forEach(function (p) {
      var b = ui.el('button', { type: 'button', class: 'mip-cell', 'aria-pressed': 'false' }, grid);
      ui.el('span', { class: 'mip-cell-benefit' }, b, String(p.plot));
      b.__mark = ui.el('span', { class: 'mip-cell-cost' }, b, '');
      b.addEventListener('click', function () {
        var i = state.shaded.indexOf(p.plot);
        if (i >= 0) state.shaded.splice(i, 1); else state.shaded.push(p.plot);
        draw();
      });
      cells[p.plot] = b;
    });
    var yearHolder = ui.el('div', { class: 'mip-w-field' }, f.controls);
    ui.el('span', null, yearHolder, 'Year');
    ui.segmented(yearHolder, [1, 2, 3, 4].map(function (t) { return { label: String(t), value: t }; }), state.t,
      function (v) { state.t = v; draw(); }, 'Year of the programme');
    ui.slider(f.controls, { label: 'Plantings that failed so far', min: 0, max: crew * (data.T - 1), step: 1, value: 0,
      onInput: function (v) { state.f = v; draw(); } });
    var list = ui.el('ul', { class: 'mip-w-legend' });
    el.insertBefore(list, f.status);

    function draw() {
      var s = state.shaded.length;
      var ok = possible(state.t, s, state.f, crew);
      var row = ok ? table[key(state.t, state.shaded, state.f)] : null;
      var bel = belief(prior, s, state.f);
      Object.keys(cells).forEach(function (k) {
        var plot = Number(k), b = cells[k], on = state.shaded.indexOf(plot) >= 0;
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.__mark.textContent = on ? 'shaded' : (row && row.best.indexOf(plot) >= 0 ? 'plant next' : '');
        b.setAttribute('aria-label', 'Plot ' + plot + (on ? ', shaded' : ', sun coffee') + (row && !on && row.best.indexOf(plot) >= 0 ? ', the exact policy plants it next' : ''));
      });
      // the belief about the rate
      var top = 0, xs = [], i;
      for (i = 1; i < 100; i += 1) { xs.push(i / 100); top = Math.max(top, density(bel.a, bel.b, i / 100), density(prior[0], prior[1], i / 100)); }
      var P = svg.plot(f.stage, { x: [0, 1], y: [0, Math.ceil(top + 0.2)], aspect: 0.36, maxHeight: 220,
        xLabel: 'Establishment rate', yLabel: 'Belief', xTicks: [0, 0.2, 0.4, 0.6, 0.8, 1],
        label: 'The belief about the establishment rate: mean ' + fmt(bel.mean, 2) });
      var line = function (a, b) { return xs.map(function (x, j) { return (j ? 'L' : 'M') + P.sx(x) + ' ' + P.sy(density(a, b, x)); }).join(' '); };
      svg.el('path', { d: line(prior[0], prior[1]), fill: 'none', stroke: C.muted, 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }, P.g);
      svg.el('path', { d: line(bel.a, bel.b), fill: 'none', stroke: C.goal, 'stroke-width': 2.5 }, P.g);
      svg.el('line', { x1: P.sx(bel.mean), x2: P.sx(bel.mean), y1: P.sy(0), y2: P.sy(density(bel.a, bel.b, bel.mean)), stroke: C.goal, 'stroke-width': 1.5 }, P.g);
      svg.label(P.g, P.sx(bel.mean) + 6, P.sy(0) - 8, 'estimate ' + fmt(bel.mean, 2));
      // what each loop plants
      svg.clear(list);
      LOOPS.forEach(function (L) {
        ui.el('li', null, list, L.label + ': ' + (row ? 'plant ' + words(row[L.key]) : '—'));
      });
      if (!ok) {
        f.status.textContent = 'That record cannot happen by year ' + state.t + ': the crew has planted at most ' + crew * (state.t - 1) +
          ' times before then, and ' + s + ' established plus ' + state.f + ' failed is ' + (s + state.f) + '.';
      } else {
        var same = LOOPS.slice(1).filter(function (L) { return words(row[L.key]) === words(row.best); }).map(function (L) { return L.name; });
        var agree = same.length === 3 ? '; so do all three others' : same.length === 2 ? '; so do the ' + same.join(' and the ') :
          same.length === 1 ? '; so does the ' + same[0] : '; no other loop agrees';
        var record = s + state.f === 0 ? 'no plantings yet, so the belief is the borrowed one, Beta(' :
          s + ' of ' + (s + state.f) + ' plantings established: the belief is Beta(';
        f.status.textContent = 'Year ' + state.t + ', ' + record + bel.a + ', ' + bel.b +
          '), an estimate of ' + fmt(bel.mean, 2) + '. The exact policy plants ' + words(row.best) + agree + '.';
      }
    }
    ui.onResize(f.stage, draw);
  };
})();
