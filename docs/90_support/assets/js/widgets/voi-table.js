/* =================================================================================================
   voi-table.js — two actions, one unknown: what is finding out worth?
   =================================================================================================
   Module C5. The reader changes how likely the lowland is to turn out well, and what the reliable
   upland pays. The figure shows the two ways of deciding ("choose now" and "find out first") and
   the gap between them, which is the expected value of perfect information.
   The arithmetic is in evpi(), a plain function checked by 90_support/tests/test_widgets.js.
   Colour (viridis): indigo = the value of finding out, yellow-green = where you are now.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  /** payoff = { lowGood, lowPoor, upland }; pGood = chance that the lowland turns out well. */
  function evpi(payoff, pGood) {
    var avgLow = pGood * payoff.lowGood + (1 - pGood) * payoff.lowPoor;
    var avgUp = payoff.upland;
    var now = Math.max(avgLow, avgUp);                               // the best of the averages
    var first = pGood * Math.max(payoff.lowGood, payoff.upland) +    // the average of the best
      (1 - pGood) * Math.max(payoff.lowPoor, payoff.upland);
    return {
      avgLowland: avgLow, avgUpland: avgUp,
      now: now, nowAction: avgLow > avgUp ? 'lowland' : 'upland',
      first: first, evpi: first - now,
      ifGood: payoff.lowGood > payoff.upland ? 'lowland' : 'upland',
      ifPoor: payoff.lowPoor > payoff.upland ? 'lowland' : 'upland'
    };
  }
  MIP.voi = { evpi: evpi };

  // ==== the figure ===============================================================================

  MIP.widgets['voi-table'] = function (el) {
    var svg = MIP.svg;
    var ui = MIP.ui;
    var C = svg.colours();
    var fmt = ui.fmt;
    var payoff = { lowGood: 80, lowPoor: 20, upland: 55 };
    var state = { p: 0.5 };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'What is finding out worth?',
      sub: 'Two actions and one thing you do not know. Change how likely the lowland is to turn out well, and what the reliable upland pays.'
    });

    // the payoff table, above the chart
    var table = ui.el('table', { class: 'mip-w-table' });
    el.insertBefore(table, f.stage);
    var head = ui.el('tr', null, ui.el('thead', null, table));
    ui.el('th', { scope: 'col' }, head, '');
    var thGood = ui.el('th', { scope: 'col' }, head, '');
    var thPoor = ui.el('th', { scope: 'col' }, head, '');
    ui.el('th', { scope: 'col' }, head, 'Average');
    var body = ui.el('tbody', null, table);
    function row(label) {
      var tr = ui.el('tr', null, body);
      ui.el('th', { scope: 'row' }, tr, label);
      return { tr: tr, good: ui.el('td', null, tr, ''), poor: ui.el('td', null, tr, ''), avg: ui.el('td', null, tr, '') };
    }
    var rowLow = row('Restore the lowland');
    var rowUp = row('Restore the upland');

    var stats = ui.el('div', { class: 'mip-w-stats' });
    el.insertBefore(stats, f.stage);
    function stat(label) {
      var d = ui.el('div', null, stats);
      ui.el('span', { class: 'mip-w-stat-label' }, d, label);
      return ui.el('span', { class: 'mip-w-stat-value' }, d, '');
    }
    var nowOut = stat('Decide now');
    var firstOut = stat('Find out first');
    var worthOut = stat('Worth of finding out');

    ui.slider(f.controls, {
      label: 'Chance the lowland turns out well', min: 0, max: 100, step: 5, value: 50,
      format: function (v) { return v + '%'; },
      onInput: function (v) { state.p = v / 100; draw(); }
    });
    ui.slider(f.controls, {
      label: 'What the upland pays', min: 20, max: 90, step: 5, value: payoff.upland,
      onInput: function (v) { payoff.upland = v; draw(); }
    });

    function mark(cell, on) { cell.classList.toggle('is-hot', on); }

    function draw() {
      var r = evpi(payoff, state.p);
      var pct = Math.round(state.p * 100);
      thGood.textContent = 'Lowland turns out well (' + pct + '%)';
      thPoor.textContent = 'Lowland turns out badly (' + (100 - pct) + '%)';
      rowLow.good.textContent = String(payoff.lowGood);
      rowLow.poor.textContent = String(payoff.lowPoor);
      rowLow.avg.textContent = fmt(r.avgLowland, 1);
      rowUp.good.textContent = String(payoff.upland);
      rowUp.poor.textContent = String(payoff.upland);
      rowUp.avg.textContent = fmt(r.avgUpland, 1);
      mark(rowLow.tr, r.nowAction === 'lowland');
      mark(rowUp.tr, r.nowAction === 'upland');
      nowOut.textContent = fmt(r.now, 1);
      firstOut.textContent = fmt(r.first, 1);
      worthOut.textContent = fmt(r.evpi, 1);

      // the worth of finding out, for every chance from 0 to 100 per cent
      var top = 16;
      var P = svg.plot(f.stage, {
        x: [0, 100], y: [0, top], aspect: 0.42, maxHeight: 250,
        xLabel: 'Chance the lowland turns out well (%)', yLabel: 'Worth of finding out',
        label: 'The worth of finding out, for every chance from 0 to 100 per cent'
      });
      var pts = [];
      for (var q = 0; q <= 100; q += 1) pts.push(P.sx(q) + ',' + P.sy(Math.min(top, evpi(payoff, q / 100).evpi)));
      svg.el('polyline', { points: pts.join(' '), fill: 'none', stroke: C.goal, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, P.g);
      svg.el('line', { x1: P.sx(pct), x2: P.sx(pct), y1: P.sy(0), y2: P.sy(r.evpi), stroke: C.ink2, 'stroke-width': 1, 'stroke-dasharray': '3 3' }, P.g);
      svg.el('circle', { cx: P.sx(pct), cy: P.sy(Math.min(top, r.evpi)), r: 7, fill: C.whole, stroke: C.ink, 'stroke-width': 1.5 }, P.g);

      var name = { lowland: 'the lowland', upland: 'the upland' };
      var text;
      if (r.evpi < 1e-9 && r.ifGood === r.ifPoor) {
        text = 'Finding out is worth nothing. ' + (r.ifGood === 'upland' ? 'The upland' : 'The lowland') +
          ' is the better choice whether the lowland turns out well or badly, so no answer would change what you do. The lowland is as uncertain as ever.';
      } else if (r.evpi < 1e-9) {
        text = 'Finding out is worth nothing here, because there is nothing left to find out: the chance is ' + pct + '%.';
      } else {
        text = 'Deciding now, ' + name[r.nowAction] + ' is the better bet: ' + fmt(r.now, 1) + ' on average against ' +
          fmt(r.nowAction === 'lowland' ? r.avgUpland : r.avgLowland, 1) + '. Finding out first, you would restore ' + name[r.ifGood] +
          ' if the news is good and ' + name[r.ifPoor] + ' if it is bad, for ' + fmt(r.first, 1) + ' on average. Finding out is worth ' +
          fmt(r.evpi, 1) + '. It is worth most where the two actions are closest to a tie.';
      }
      f.status.textContent = text;
    }
    ui.onResize(f.stage, draw);
  };
})();
