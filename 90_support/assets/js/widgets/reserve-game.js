/* =================================================================================================
   reserve-game.js — choose sites within a budget, then compare with three ways of choosing
   =================================================================================================
   Module C2. The reader protects sites on a small landscape and tries to hold as many species as
   the budget allows. Three other plans are waiting: richest sites first, greedy, and the plan a
   solver proved to be best. All three, and the landscape itself, were computed in the page's R
   chunk (HiGHS for the best plan) and arrive in the JSON block named by data-source. This file
   only counts: money spent, species held, and what each site would add.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var ui = MIP.ui;

  function asList(v) { return Array.isArray(v) ? v : (v === null || v === undefined ? [] : [v]); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  var METHODS = [
    { key: 'ranking', label: 'Richest sites first', button: 'Richest first',
      story: 'Richest sites first: go down the list of sites by number of species while the money lasts. Rich sites tend to hold the same common species, so much of the money buys species already held.' },
    { key: 'greedy', label: 'Greedy', button: 'Greedy',
      story: 'Greedy: add the site with the most new species per dollar, then do it again. Every step is the best single step, and the plan as a whole is still not the best plan.' },
    { key: 'optimal', label: 'Solver (proven best)', button: 'Solver',
      story: 'The solver’s plan comes with a proof: no choice of sites within this budget holds more species.' }
  ];

  MIP.widgets['reserve-game'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.levels || !d.levels.length) throw new Error('reserve-game: no data');
    var levels = asList(d.levels);
    var state = { level: 0, chosen: {}, showGain: false, species: null, revealed: {}, lastStory: '' };
    var L = null;          // the level in play
    var tiles = {};        // site id -> button
    var chips = {};        // species number -> button

    while (el.firstChild) el.removeChild(el.firstChild);
    el.classList.add('is-live');
    ui.el('p', { class: 'mip-w-title' }, el, el.getAttribute('data-title') || 'Can you beat the solver?');
    ui.el('p', { class: 'mip-w-sub' }, el, 'Select sites to protect. Each tile shows how many species live there (large) and its price. Hold as many species as the budget allows.');

    var top = ui.el('div', { class: 'mip-w-controls' }, el);
    if (levels.length > 1) {
      ui.segmented(top, levels.map(function (lev, i) { return { label: lev.name, value: i }; }), 0, function (v) {
        state.level = v;
        start();
      }, 'Landscape');
    }
    var gainLabel = ui.el('label', null, top);
    var gainBox = ui.el('input', { type: 'checkbox' }, gainLabel);
    ui.el('span', null, gainLabel, 'Show what each site would add now');
    gainBox.addEventListener('change', function () { state.showGain = gainBox.checked; paint(); });

    var cols = ui.el('div', { class: 'mip-w-cols' }, el);
    var left = ui.el('div', null, cols);
    var right = ui.el('div', { class: 'mip-anatomy-read' }, cols);
    var grid = ui.el('div', { class: 'mip-cells is-dense', role: 'group', 'aria-label': 'Sites' }, left);

    function block(labelText) {
      var wrap = ui.el('div', { class: 'mip-anatomy-block' }, right);
      ui.el('span', { class: 'mip-w-stat-label' }, wrap, labelText);
      var value = ui.el('span', { class: 'mip-w-stat-value' }, wrap, '');
      var detail = ui.el('span', { class: 'mip-anatomy-detail' }, wrap, '');
      return { wrap: wrap, value: value, detail: detail };
    }
    var moneyB = block('Money spent');
    var track = ui.el('div', { class: 'mip-meter', role: 'presentation' }, moneyB.wrap);
    var fill = ui.el('div', { class: 'mip-meter-fill' }, track);
    var speciesB = block('Species held');
    var chipList = ui.el('div', { class: 'mip-chips', role: 'group', 'aria-label': 'Species. Select one to see where it lives.' }, speciesB.wrap);

    var scoreWrap = ui.el('div', { class: 'mip-anatomy-block' }, right);
    ui.el('span', { class: 'mip-w-stat-label' }, scoreWrap, 'Scoreboard: species held within the budget');
    var table = ui.el('table', { class: 'mip-score' }, scoreWrap);
    var rows = {};
    function scoreRow(key, labelText) {
      var tr = ui.el('tr', key === 'you' ? { class: 'is-you' } : null, table);
      ui.el('th', { scope: 'row' }, tr, labelText);
      rows[key] = ui.el('td', null, tr, '');
    }
    scoreRow('you', 'Your plan');
    METHODS.forEach(function (m) { scoreRow(m.key, m.label); });

    var controls = ui.el('div', { class: 'mip-w-controls' }, el);
    METHODS.forEach(function (m) {
      ui.button(controls, m.button, function () {
        state.chosen = {};
        asList(L.plans[m.key].sites).forEach(function (id) { state.chosen[id] = true; });
        state.revealed[m.key] = true;
        state.lastStory = m.story;
        paint();
      }, { primary: m.key === 'optimal' });
    });
    ui.button(controls, 'Reveal the scores', function () {
      METHODS.forEach(function (m) { state.revealed[m.key] = true; });
      state.lastStory = '';
      paint();
    });
    ui.button(controls, 'Clear', function () { state.chosen = {}; state.lastStory = ''; paint(); });
    var status = ui.el('p', { class: 'mip-w-status', role: 'status', 'aria-live': 'polite' }, el);

    // ---- one landscape ---------------------------------------------------------------------------
    function start() {
      L = levels[state.level];
      state.chosen = {};
      state.species = null;
      state.revealed = {};
      state.lastStory = '';
      tiles = {};
      chips = {};
      while (grid.firstChild) grid.removeChild(grid.firstChild);
      while (chipList.firstChild) chipList.removeChild(chipList.firstChild);
      grid.style.gridTemplateColumns = 'repeat(' + L.n_side + ', minmax(0, 1fr))';
      asList(L.sites).slice().sort(function (a, b) { return b.row - a.row || a.col - b.col; }).forEach(function (s) {
        var b = ui.el('button', { type: 'button', class: 'mip-cell', 'aria-pressed': 'false' }, grid);
        b.__big = ui.el('span', { class: 'mip-cell-benefit' }, b, '');
        ui.el('span', { class: 'mip-cell-cost' }, b, '$' + s.cost);
        b.addEventListener('click', function () {
          state.chosen[s.id] = !state.chosen[s.id];
          state.lastStory = '';
          paint();
        });
        tiles[s.id] = b;
      });
      for (var k = 1; k <= L.n_species; k++) {
        (function (k) {
          var c = ui.el('button', { type: 'button', class: 'mip-chip', 'aria-pressed': 'false' }, chipList, String(k));
          c.addEventListener('click', function () { state.species = state.species === k ? null : k; paint(); });
          chips[k] = c;
        })(k);
      }
      paint();
    }

    function paint() {
      var sites = asList(L.sites);
      var held = {};
      var cost = 0;
      var count = 0;
      sites.forEach(function (s) {
        if (!state.chosen[s.id]) return;
        cost += s.cost;
        count += 1;
        asList(s.species).forEach(function (k) { held[k] = true; });
      });
      var nHeld = Object.keys(held).length;
      var over = cost - L.budget;

      sites.forEach(function (s) {
        var b = tiles[s.id];
        var sp = asList(s.species);
        var adds = sp.filter(function (k) { return !held[k]; }).length;
        var on = !!state.chosen[s.id];
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.__big.textContent = String(state.showGain && !on ? adds : sp.length);
        b.classList.toggle('is-empty', state.showGain && !on && adds === 0);
        b.classList.toggle('is-home', state.species !== null && sp.indexOf(state.species) >= 0);
        b.setAttribute('aria-label', 'Site ' + s.id + ': ' + plural(sp.length, 'species', 'species') + ', price $' + s.cost +
          (on ? ', selected' : ', would add ' + adds + ' not yet held'));
      });
      for (var k = 1; k <= L.n_species; k++) {
        chips[k].classList.toggle('is-held', !!held[k]);
        chips[k].setAttribute('aria-pressed', state.species === k ? 'true' : 'false');
        chips[k].setAttribute('aria-label', 'Species ' + k + (held[k] ? ', held' : ', not held'));
      }

      moneyB.value.textContent = '$' + cost + ' of $' + L.budget;
      moneyB.detail.textContent = over > 0 ? 'Over budget by $' + over : (over === 0 ? 'Exactly on budget' : '$' + (-over) + ' unspent');
      moneyB.wrap.classList.toggle('is-broken', over > 0);
      fill.style.width = Math.min(100, 100 * cost / L.budget) + '%';
      speciesB.value.textContent = nHeld + ' of ' + L.n_species;
      speciesB.detail.textContent = state.species === null
        ? 'Select a species number to see where it lives.'
        : 'Species ' + state.species + ' lives in the outlined sites.';

      rows.you.textContent = over > 0 ? 'not allowed: over budget' : nHeld + ' (' + plural(count, 'site', 'sites') + ', $' + cost + ')';
      METHODS.forEach(function (m) {
        var p = L.plans[m.key];
        rows[m.key].textContent = state.revealed[m.key] ? p.covered + ' (' + plural(asList(p.sites).length, 'site', 'sites') + ', $' + p.cost + ')' : 'hidden';
      });

      var best = L.plans.optimal.covered;
      var text;
      if (count === 0) {
        text = 'Nothing chosen yet. There are ' + Math.round(L.ways).toLocaleString('en-AU') + ' ways to pick ' + L.picks + ' sites from these ' + sites.length + ', and more if you pick fewer or more.';
      } else if (over > 0) {
        text = 'Over budget by $' + over + '. A plan that breaks the budget is not allowed, however many species it holds. Remove a site.';
      } else if (state.lastStory) {
        text = state.lastStory + ' It holds ' + nHeld + ' of ' + L.n_species + ' species for $' + cost + '.';
      } else if (!state.revealed.optimal) {
        text = 'You hold ' + nHeld + ' of ' + L.n_species + ' species for $' + cost + '. When you think you cannot do better, reveal the scores.';
      } else if (nHeld >= best) {
        text = 'You hold ' + nHeld + ' of ' + L.n_species + ' species, which equals the proven best. You found it by trying. The solver also proved that nothing better exists, which no amount of trying can do.';
      } else {
        text = 'You hold ' + nHeld + ' of ' + L.n_species + ' species. The solver proved that ' + best + ' is possible within this budget, so this plan is ' + (best - nHeld) + ' short.';
      }
      status.textContent = text;
    }

    start();
  };
})();
