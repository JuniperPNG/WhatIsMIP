/* =================================================================================================
   risk-dial.js — turn up the weight on bad years and watch the plan and its outcomes change
   =================================================================================================
   Module C3. Eleven plans, one for each weight on bad years from 0 to 1, were solved in the page's
   R chunk with HiGHS and scored in all 300 scenarios. They arrive in the JSON block named by
   data-source. This file draws the plan on the map and the spread of its outcomes, and reads off
   the two summary numbers. It does no arithmetic of its own beyond percentages.
   Colour (viridis): yellow-green with a dark outline = sites in the plan, teal = the spread of
   outcomes, indigo = the average, dark = the average of the worst tenth.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  MIP.widgets['risk-dial'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.plans || !d.sites) throw new Error('risk-dial: no data');
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var fmt = ui.fmt;
    var state = { i: 0 };
    var base = d.plans[0];
    var maxCount = 0;
    d.plans.forEach(function (p) { p.counts.forEach(function (n) { if (n > maxCount) maxCount = n; }); });

    while (el.firstChild) el.removeChild(el.firstChild);
    el.classList.add('is-live');
    ui.el('p', { class: 'mip-w-title' }, el, el.getAttribute('data-title') || 'Turn up the weight on bad years');
    ui.el('p', { class: 'mip-w-sub' }, el, 'Left: the sites in the plan. Lowland sites promise more and share one large risk. Right: how the plan performs across the ' +
      d.n_scenarios + ' possible futures.');
    var cols = ui.el('div', { class: 'mip-w-cols' }, el);
    var mapStage = ui.el('div', { class: 'mip-w-stage' }, cols);
    var histStage = ui.el('div', { class: 'mip-w-stage' }, cols);
    var stats = ui.el('div', { class: 'mip-w-stats' }, el);
    function stat(label) {
      var box = ui.el('div', null, stats);
      ui.el('span', { class: 'mip-w-stat-label' }, box, label);
      return ui.el('span', { class: 'mip-w-stat-value' }, box, '');
    }
    var avgOut = stat('Average over all futures');
    var badOut = stat('Average of the worst tenth');
    var mixOut = stat('Sites: lowland and upland');
    ui.legend(el, [
      { color: C.whole, label: 'Site in the plan', border: '1px solid ' + C.ink },
      { color: C.regionWash, label: 'Futures', border: '1px solid ' + C.region },
      { color: C.goal, label: 'Average', kind: 'line' },
      { color: C.ink, label: 'Average of the worst tenth', kind: 'line', dash: true }
    ]);
    var controls = ui.el('div', { class: 'mip-w-controls' }, el);
    ui.slider(controls, {
      label: 'Weight on bad years', min: 0, max: d.plans.length - 1, step: 1, value: 0,
      format: function (i) { return fmt(d.plans[i].lambda, 1); },
      onInput: function (i) { state.i = i; draw(); }
    });
    var status = ui.el('p', { class: 'mip-w-status', role: 'status', 'aria-live': 'polite' }, el);

    function drawMap(plan) {
      var W = Math.max(200, Math.floor(mapStage.clientWidth || 300));
      var pad = 22;
      var cell = (W - 2) / d.n_side;
      var H = Math.round(cell * d.n_side + pad + 2);
      var s = mapStage.querySelector('svg');
      if (!s) s = svg.el('svg', { role: 'img' }, mapStage);
      svg.clear(s);
      s.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      s.setAttribute('width', W);
      s.setAttribute('height', H);
      s.setAttribute('aria-label', 'Map of the sites. ' + plan.lowland + ' lowland and ' + (plan.n - plan.lowland) + ' upland sites are in the plan.');
      var half = d.n_side / 2;
      svg.el('text', { x: 1 + cell * half / 2, y: 14, 'text-anchor': 'middle', 'font-size': 12.5, fill: C.ink2 }, s, 'lowland');
      svg.el('text', { x: 1 + cell * (half + half / 2), y: 14, 'text-anchor': 'middle', 'font-size': 12.5, fill: C.ink2 }, s, 'upland');
      var inPlan = {};
      plan.chosen.forEach(function (id) { inPlan[id] = true; });
      d.sites.forEach(function (site) {
        var x = 1 + (site.col - 1) * cell;
        var y = pad + (d.n_side - site.row) * cell;
        svg.el('rect', {
          x: x + 1.5, y: y + 1.5, width: cell - 3, height: cell - 3,
          fill: inPlan[site.id] ? C.whole : (site.region === 'lowland' ? '#e4e8e0' : '#f0f2ed'),
          stroke: inPlan[site.id] ? C.ink : C.rule, 'stroke-width': inPlan[site.id] ? 1.6 : 1
        }, s);
      });
      svg.el('line', { x1: 1 + cell * half, x2: 1 + cell * half, y1: pad - 2, y2: H - 1, stroke: C.ink, 'stroke-width': 1.2 }, s);
    }

    function drawHist(plan) {
      var P = svg.plot(histStage, {
        x: [d.bins.lo, d.bins.hi], y: [0, maxCount * 1.08], aspect: 0.72, maxHeight: 300,
        xLabel: 'Total benefit of the plan', yLabel: 'Number of futures',
        label: 'How the plan performs across the possible futures'
      });
      var width = (d.bins.hi - d.bins.lo) / d.bins.n;
      plan.counts.forEach(function (n, k) {
        if (n === 0) return;
        var x0 = P.sx(d.bins.lo + k * width);
        var x1 = P.sx(d.bins.lo + (k + 1) * width);
        svg.el('rect', { x: x0 + 0.5, y: P.sy(n), width: Math.max(1, x1 - x0 - 1), height: P.sy(0) - P.sy(n), fill: C.regionWash, stroke: C.region, 'stroke-width': 1 }, P.g);
      });
      var top = P.sy(maxCount * 1.08);
      svg.el('line', { x1: P.sx(plan.worst_tenth), x2: P.sx(plan.worst_tenth), y1: P.sy(0), y2: top, stroke: C.ink, 'stroke-width': 1.6, 'stroke-dasharray': '5 4' }, P.g);
      svg.el('line', { x1: P.sx(plan.average), x2: P.sx(plan.average), y1: P.sy(0), y2: top, stroke: C.goal, 'stroke-width': 2.2 }, P.g);
    }

    function draw() {
      var plan = d.plans[state.i];
      drawMap(plan);
      drawHist(plan);
      avgOut.textContent = fmt(plan.average, 1);
      badOut.textContent = fmt(plan.worst_tenth, 1);
      mixOut.textContent = plan.lowland + ' and ' + (plan.n - plan.lowland);
      var lost = 100 * (base.average - plan.average) / base.average;
      var gained = 100 * (plan.worst_tenth - base.worst_tenth) / base.worst_tenth;
      var text;
      if (state.i === 0) {
        text = 'A weight of 0 is the plan for the average alone. It puts ' + plan.lowland + ' of its ' + plan.n +
          ' sites in the lowland, and its outcomes spread widely: in the worst tenth of futures it delivers ' + fmt(plan.worst_tenth, 1) +
          ' against an average of ' + fmt(plan.average, 1) + '.';
      } else {
        text = 'With a weight of ' + fmt(plan.lambda, 1) + ' on bad years the plan holds ' + plan.lowland + ' lowland and ' + (plan.n - plan.lowland) +
          ' upland sites. Compared with planning for the average alone it gives up ' + fmt(lost, 1) + '% of the average and gains ' +
          fmt(gained, 1) + '% in the worst tenth of futures.';
      }
      status.textContent = text;
    }
    ui.onResize(el, draw);
  };
})();
