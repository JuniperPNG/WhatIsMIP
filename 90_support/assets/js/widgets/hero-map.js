/* =================================================================================================
   hero-map.js — the live map on the home page
   =================================================================================================
   A toy landscape of sites. For every budget, R + HiGHS has already computed a proven-best plan
   (most species protected) and what "take the richest sites first" would pick. This figure only
   displays those results; it does no optimisation itself.
   Data: a JSON block written by index.qmd (found through data-source).
   Layout: a square map with a narrow margin of controls beside it, like the margin of a map sheet.
   The stylesheet sizes the whole figure to the height of the text next to it (see .mip-hero in
   course.scss), so the map is drawn once in its own units and scaled by the browser.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var svg = MIP.svg;
  var ui = MIP.ui;
  var RAMP = ['#fde725', '#7ad151', '#22a884', '#2a788e', '#414487', '#440154'];   // viridis, light = few, dark = many
  var CELL = 40;   // one site, in the map's own units
  var GAP = 2;

  function money(thousands) { return '$' + thousands + ',000'; }

  MIP.widgets['hero-map'] = function (el, options) {
    var data = options.payload;
    if (!data || !data.plans) throw new Error('hero-map: no data');
    var C = svg.colours();
    var n = data.n_side;
    var side = n * CELL + (n - 1) * GAP;
    var maxRich = Math.max.apply(null, data.sites.map(function (s) { return s.richness; }));
    var budgets = data.plans.map(function (p) { return p.budget; });
    var state = { at: 0, mode: 'best' };
    data.plans.forEach(function (p, i) { if (p.budget === data.start) state.at = i; });

    function shade(r) {
      var i = Math.min(RAMP.length - 1, Math.floor((r / Math.max(1, maxRich)) * RAMP.length));
      return RAMP[Math.max(0, i)];
    }

    // ---- build once -----------------------------------------------------------------------------
    svg.clear(el);
    el.classList.add('is-live');
    var wrap = ui.el('div', { class: 'mip-hero-map' }, el);
    var map = svg.el('svg', { role: 'img', viewBox: '0 0 ' + side + ' ' + side }, wrap);
    var marks = {};
    data.sites.forEach(function (site) {
      var x = (site.col - 1) * (CELL + GAP);
      var y = (n - site.row) * (CELL + GAP);
      var g = svg.el('g', null, map);
      svg.el('rect', { x: x, y: y, width: CELL, height: CELL, fill: shade(site.richness) }, g);
      var tip = svg.el('title', null, g, '');
      // a chosen site carries a light band under a dark one, so the outline reads on every shade
      var ring = svg.el('g', { 'pointer-events': 'none' }, g);
      svg.el('rect', { x: x + 3, y: y + 3, width: CELL - 6, height: CELL - 6, fill: 'none', stroke: C.surface, 'stroke-width': 6 }, ring);
      svg.el('rect', { x: x + 3, y: y + 3, width: CELL - 6, height: CELL - 6, fill: 'none', stroke: C.ink, 'stroke-width': 3 }, ring);
      marks[site.id] = { ring: ring, tip: tip, site: site };
    });

    var aside = ui.el('div', { class: 'mip-hero-side' }, wrap);
    var words = ui.el('div', { role: 'status', 'aria-live': 'polite' }, aside);
    var readout = ui.el('p', { class: 'mip-hero-readout' }, words);
    var note = ui.el('p', { class: 'mip-hero-note' }, words);
    var controls = ui.el('div', { class: 'mip-w-controls' }, aside);
    ui.slider(controls, {
      label: 'Budget', min: 0, max: budgets.length - 1, step: 1, value: state.at,
      format: function (i) { return money(budgets[i]); },
      onInput: function (i) { state.at = i; draw(); }
    });
    ui.segmented(controls, [
      { value: 'best', label: 'Optimised' },
      { value: 'ranked', label: 'Richest first' }
    ], state.mode, function (v) { state.mode = v; draw(); }, 'Which plan to show');
    // the key: what the shades mean, and the mark for a chosen site (each part stays in one piece)
    var key = ui.el('p', { class: 'mip-hero-key' }, aside);
    var ramp = ui.el('span', null, key);
    ui.el('span', null, ramp, 'Species at a site: 0');
    RAMP.forEach(function (c) { ui.el('i', { style: 'background:' + c, 'aria-hidden': 'true' }, ramp); });
    ui.el('span', null, ramp, String(maxRich));
    var mark = ui.el('span', null, key);
    ui.el('i', { class: 'is-chosen', 'aria-hidden': 'true' }, mark);
    ui.el('span', null, mark, 'chosen');

    // ---- show one plan --------------------------------------------------------------------------
    function sentence(parent, parts) {
      svg.clear(parent);
      parts.forEach(function (part) {
        if (typeof part === 'string') parent.appendChild(document.createTextNode(part));
        else ui.el('strong', null, parent, part.strong);
      });
    }

    function draw() {
      var plan = data.plans[state.at];
      var best = state.mode === 'best';
      var chosen = best ? plan.best : plan.ranked;
      var covered = best ? plan.best_covered : plan.ranked_covered;
      Object.keys(marks).forEach(function (id) {
        var m = marks[id];
        var isChosen = chosen.indexOf(m.site.id) >= 0;
        m.ring.setAttribute('display', isChosen ? 'inline' : 'none');
        m.tip.textContent = 'Site in row ' + m.site.row + ', column ' + m.site.col + ': ' + m.site.richness +
          ' species, costs ' + money(m.site.cost) + (isChosen ? ', chosen' : '');
      });
      map.setAttribute('aria-label', 'Map of ' + data.sites.length + ' sites. ' + chosen.length + ' are chosen, protecting ' +
        covered + ' of ' + data.n_species + ' species.');
      if (best) {
        sentence(readout, ['With ' + money(plan.budget) + ' the best plan protects ', { strong: covered + ' of ' + data.n_species }, ' species.']);
        note.textContent = 'No plan within budget protects more. Taking the richest sites first would protect ' + plan.ranked_covered + '.';
      } else {
        sentence(readout, ['Taking the richest sites first protects ', { strong: covered + ' of ' + data.n_species }, ' species for ' + money(plan.budget) + '.']);
        note.textContent = 'Those sites share many of the same species. The optimised plan protects ' + plan.best_covered + ' for the same money.';
      }
    }
    draw();
  };
})();
