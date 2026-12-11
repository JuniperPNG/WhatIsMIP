/* =================================================================================================
   product-lin.js — "both chosen": pinning the product of two yes/no variables with inequalities
   =================================================================================================
   Module B7. w should equal x times y, but a product is not linear. Three inequalities do the
   job:  w <= x,  w <= y,  w >= x + y - 1.  Set x and y and see the range they leave for w.
   With yes/no values the range is a single number, the product. With fractions (as in a
   relaxation) it is an interval. Pure arithmetic.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var svg = MIP.svg;
  var ui = MIP.ui;

  MIP.widgets['product-lin'] = function (el) {
    var C = svg.colours();
    var fmt = ui.fmt;
    var state = { x: 1, y: 0, fractions: false };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Are both sites chosen?',
      sub: 'x and y say whether two neighbouring sites are chosen. w should be 1 only when both are. Set x and y and see what the three inequalities allow.'
    });
    var table = ui.el('table', { class: 'mip-w-table' });
    f.stage.appendChild(table);
    var head = ui.el('tr', null, ui.el('thead', null, table));
    ['Inequality', 'With these values', 'What it does'].forEach(function (h) { ui.el('th', null, head, h); });
    var body = ui.el('tbody', null, table);
    var rows = [0, 1, 2].map(function () {
      var tr = ui.el('tr', null, body);
      return [ui.el('td', null, tr), ui.el('td', null, tr), ui.el('td', null, tr)];
    });
    var line = ui.el('div', { class: 'mip-w-stage' });
    f.stage.appendChild(line);

    var sx = ui.slider(f.controls, { label: 'x', min: 0, max: 1, step: 1, value: state.x, format: function (v) { return fmt(v, 2); }, onInput: function (v) { state.x = v; draw(); } });
    var sy = ui.slider(f.controls, { label: 'y', min: 0, max: 1, step: 1, value: state.y, format: function (v) { return fmt(v, 2); }, onInput: function (v) { state.y = v; draw(); } });
    var lab = ui.el('label', null, f.controls);
    var box = ui.el('input', { type: 'checkbox' }, lab);
    ui.el('span', null, lab, 'Allow fractions, as a relaxation does');
    box.addEventListener('change', function () {
      state.fractions = box.checked;
      [sx, sy].forEach(function (s) { s.input.step = state.fractions ? 0.25 : 1; });
      if (!state.fractions) { state.x = Math.round(state.x); state.y = Math.round(state.y); sx.set(state.x); sy.set(state.y); }
      draw();
    });

    function draw() {
      var x = state.x;
      var y = state.y;
      var lo = Math.max(0, x + y - 1);
      var hi = Math.min(x, y);
      rows[0][0].textContent = 'w ≤ x';
      rows[0][1].textContent = 'w ≤ ' + fmt(x, 2);
      rows[0][2].textContent = x < 1 ? 'Holds w down: site x is not fully chosen' : 'No limit from this one';
      rows[1][0].textContent = 'w ≤ y';
      rows[1][1].textContent = 'w ≤ ' + fmt(y, 2);
      rows[1][2].textContent = y < 1 ? 'Holds w down: site y is not fully chosen' : 'No limit from this one';
      rows[2][0].textContent = 'w ≥ x + y − 1';
      rows[2][1].textContent = 'w ≥ ' + fmt(x + y - 1, 2);
      rows[2][2].textContent = x + y - 1 > 0 ? 'Pushes w up: both are chosen' : 'No push: the right side is not above 0';

      var W = Math.max(260, Math.floor(line.clientWidth));
      var H = 78;
      var s = line.querySelector('svg') || svg.el('svg', { role: 'img' }, line);
      svg.clear(s);
      s.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      s.setAttribute('width', W);
      s.setAttribute('height', H);
      s.setAttribute('aria-label', 'w may lie between ' + fmt(lo, 2) + ' and ' + fmt(hi, 2));
      var px = svg.scale(0, 1, 40, W - 40);
      svg.el('line', { x1: px(0), x2: px(1), y1: 40, y2: 40, stroke: C.axis, 'stroke-width': 2 }, s);
      [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
        svg.el('line', { x1: px(t), x2: px(t), y1: 34, y2: 46, stroke: C.axis, 'stroke-width': 1.5 }, s);
        svg.el('text', { x: px(t), y: 64, 'text-anchor': 'middle', 'font-size': 12, fill: C.muted }, s, fmt(t, 2));
      });
      svg.el('text', { x: 8, y: 44, 'font-size': 13, fill: C.ink2 }, s, 'w');
      if (hi - lo > 1e-9) {
        svg.el('line', { x1: px(lo), x2: px(hi), y1: 40, y2: 40, stroke: C.region, 'stroke-width': 9 }, s);
        svg.label(s, (px(lo) + px(hi)) / 2, 24, 'w may be anything from ' + fmt(lo, 2) + ' to ' + fmt(hi, 2), { 'text-anchor': 'middle' });
      } else {
        svg.el('circle', { cx: px(lo), cy: 40, r: 8, fill: C.goal, stroke: C.surface, 'stroke-width': 2 }, s);
        svg.label(s, Math.min(Math.max(px(lo), 70), W - 70), 24, 'w must be exactly ' + fmt(lo, 2), { 'text-anchor': 'middle', 'font-weight': 700 });
      }
      // where the true product sits
      svg.el('line', { x1: px(x * y), x2: px(x * y), y1: 30, y2: 50, stroke: C.ink, 'stroke-width': 2 }, s);

      var text;
      if (hi - lo <= 1e-9) {
        text = 'x = ' + fmt(x, 2) + ' and y = ' + fmt(y, 2) + '. The three inequalities leave w exactly one value, ' + fmt(lo, 2) + ', which is x times y. ' +
          (state.fractions ? '' : 'Try all four combinations of 0 and 1: w is 1 only when both are 1. The product has been written without multiplying anything.');
      } else {
        text = 'x = ' + fmt(x, 2) + ' and y = ' + fmt(y, 2) + '. The true product is ' + fmt(x * y, 3) + ' (the black tick), but the inequalities allow any w from ' + fmt(lo, 2) + ' to ' + fmt(hi, 2) +
          '. With fractions the three inequalities are only a loose fit. A solver that is rewarded for w will take the top of the range, ' + fmt(hi, 2) + ', which flatters the ceiling.';
      }
      f.status.textContent = text;
    }
    ui.onResize(line, draw);
  };
})();
