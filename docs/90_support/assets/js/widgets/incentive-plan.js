/* =================================================================================================
   incentive-plan.js — a plan the programme chooses against a price the farmers choose to take
   =================================================================================================
   Module C14. Forty farms could plant shade trees, each at its own yearly cost and with its own
   habitat value. With a fixed budget, a programme that knew every farm's cost could pay each
   chosen farm exactly that (targeted: a knapsack, the best any scheme could do). A programme that
   offers one price pays every farm that joins the same amount, so farms whose cost is lower keep
   the difference (an information rent), and the budget buys less.
   The arithmetic is plan(): an exact knapsack by dynamic programming over whole-number costs, and
   a scan over prices. 90_support/tests/test_widgets.js checks both against HiGHS
   (90_support/R/simulations/c14_incentives.R).
   Colour: chosen by the targeted plan = teal ring; joined at one price = dark violet fill.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  /** Exact 0-1 knapsack: most habitat for whole-number costs within the budget. */
  function knapsack(cost, value, budget) {
    var B = Math.floor(budget + 1e-9), n = cost.length;
    var best = []; var take = [];
    for (var b = 0; b <= B; b++) best.push(0);
    for (var i = 0; i < n; i++) {
      var row = [];
      for (var c = B; c >= 0; c--) {
        row[c] = false;
        if (cost[i] <= c && best[c - cost[i]] + value[i] > best[c] + 1e-12) { best[c] = best[c - cost[i]] + value[i]; row[c] = true; }
      }
      take.push(row);
    }
    var chosen = []; var cap = B;
    for (var k = n - 1; k >= 0; k--) { if (take[k][cap]) { chosen.push(k); cap -= cost[k]; } }
    return { habitat: best[B], chosen: chosen.sort(function (a, b) { return a - b; }) };
  }

  /** The best single price: every farm whose cost is at most the price joins and is paid it. */
  function singlePrice(cost, value, budget) {
    var prices = cost.slice().sort(function (a, b) { return a - b; }).filter(function (p, i, a) { return i === 0 || p !== a[i - 1]; });
    var best = { price: 0, habitat: 0, joined: [], paid: 0 };
    prices.forEach(function (p) {
      var joined = [], h = 0;
      cost.forEach(function (c, i) { if (c <= p) { joined.push(i); h += value[i]; } });
      var paid = p * joined.length;
      if (paid <= budget + 1e-9 && h > best.habitat + 1e-12) best = { price: p, habitat: h, joined: joined, paid: paid };
    });
    var own = 0;
    best.joined.forEach(function (i) { own += cost[i]; });
    best.rent = best.paid - own;
    return best;
  }

  function plan(cost, value, budget) { return { targeted: knapsack(cost, value, budget), price: singlePrice(cost, value, budget) }; }
  MIP.incentives = { plan: plan, knapsack: knapsack, singlePrice: singlePrice };

  // ==== the figure ===============================================================================

  MIP.widgets['incentive-plan'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.cost) throw new Error('incentive-plan: no data');
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var state = { budget: d.budget || 100 };
    function dollars(h) { return '$' + Math.round(100 * h).toLocaleString('en-AU'); }

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'A plan, or a price?',
      sub: 'Each dot is a farm, placed by what shade trees would cost it each year and the habitat they would add. Move the budget and compare what it buys when every cost is known with what one price for all buys.'
    });
    var stats = ui.el('div', { class: 'mip-w-stats' });
    el.insertBefore(stats, f.controls);
    function stat(label) {
      var box = ui.el('div', null, stats);
      ui.el('span', { class: 'mip-w-stat-label' }, box, label);
      return ui.el('span', { class: 'mip-w-stat-value' }, box, '');
    }
    var tOut = stat('Habitat, costs known');
    var pOut = stat('Habitat, one price');
    var rOut = stat('Paid above farms’ own costs');
    ui.legend(el, [
      { color: '#fcfcfb', label: 'Chosen when costs are known', border: '2px solid #22a884' },
      { color: '#440154', label: 'Joins at the single price', border: '1px solid #17231d' },
      { color: C.ink2, label: 'The single price', kind: 'line', dash: true }
    ]);
    el.insertBefore(el.lastChild, f.controls);
    ui.slider(f.controls, {
      label: 'Yearly budget', min: 40, max: 160, step: 10, value: state.budget,
      format: dollars, onInput: function (v) { state.budget = v; draw(); }
    });

    function draw() {
      var r = plan(d.cost, d.habitat, state.budget);
      var inT = {}; r.targeted.chosen.forEach(function (i) { inT[i] = true; });
      var inP = {}; r.price.joined.forEach(function (i) { inP[i] = true; });
      var maxH = Math.ceil(Math.max.apply(null, d.habitat) + 1);
      var P = svg.plot(f.stage, {
        x: [0, 13], y: [0, maxH], aspect: 0.5, maxHeight: 300,
        xLabel: 'Cost to the farm ($100 a year)', yLabel: 'Habitat added',
        xTickFormat: function (v) { return String(Math.round(v)); }, yTickFormat: function (v) { return String(Math.round(v)); },
        label: 'Forty farms by cost and habitat value; the chosen farms are marked'
      });
      if (r.price.price > 0) {
        svg.el('line', { x1: P.sx(r.price.price + 0.5), x2: P.sx(r.price.price + 0.5), y1: P.sy(0), y2: P.sy(maxH), stroke: C.ink2, 'stroke-width': 1.3, 'stroke-dasharray': '5 4' }, P.g);
        svg.label(P.g, P.sx(r.price.price + 0.5) + 5, P.sy(maxH) + 14, 'price ' + dollars(r.price.price));
      }
      d.cost.forEach(function (c, i) {
        svg.el('circle', { cx: P.sx(c), cy: P.sy(d.habitat[i]), r: inT[i] ? 7.5 : 5.5, fill: inP[i] ? '#440154' : '#fcfcfb',
          stroke: inT[i] ? '#22a884' : '#17231d', 'stroke-width': inT[i] ? 2.6 : 1 }, P.g);
      });
      tOut.textContent = r.targeted.habitat.toFixed(1);
      pOut.textContent = r.price.habitat.toFixed(1);
      rOut.textContent = dollars(r.price.rent);
      var share = r.targeted.habitat > 0 ? Math.round(100 * r.price.habitat / r.targeted.habitat) : 0;
      f.status.textContent = 'Knowing every farm’s cost, ' + dollars(state.budget) + ' buys ' + r.targeted.chosen.length + ' farms and ' +
        r.targeted.habitat.toFixed(1) + ' units of habitat. One price of ' + dollars(r.price.price) + ' brings in ' + r.price.joined.length +
        ' farms, pays them ' + dollars(r.price.paid) + ', of which ' + dollars(r.price.rent) + ' is above their own costs, and buys ' + share +
        '% as much habitat. The next price up would cost more than the budget.';
    }
    ui.onResize(f.stage, draw);
  };
})();
