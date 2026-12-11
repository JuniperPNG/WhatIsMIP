/* =================================================================================================
   matrix-check.js — "A x is at most b", worked out one row at a time
   =================================================================================================
   Module A4. The matrix A holds one row per constraint and one column per variable. Multiplying
   A by a plan x means: for each row, multiply matching entries and add. This figure does that
   arithmetic in the open for the farm problem and compares each result with its limit.
   Pure arithmetic on the instance in 90_support/data/instances.yml.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var ui = MIP.ui;

  MIP.widgets['matrix-check'] = function (el, options) {
    var prob = MIP.data.instances[options.instance || 'farm_lp'];
    if (!prob) throw new Error('matrix-check: unknown instance');
    var fmt = ui.fmt;
    var best = prob.expect;
    var state = { x: best.x, y: best.y };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'A times x, one row at a time',
      sub: 'Choose a plan (x, y). Each row of A is multiplied by the plan, entry by entry, and added. The result is compared with that row’s limit in b.'
    });
    var table = ui.el('table', { class: 'mip-w-table' });
    f.stage.appendChild(table);
    var head = ui.el('tr', null, ui.el('thead', null, table));
    ['Constraint', 'Row of A', 'Row times the plan', 'Result', 'Limit in b', 'Holds?'].forEach(function (h) { ui.el('th', null, head, h); });
    var body = ui.el('tbody', null, table);
    var rows = prob.cons.map(function (k) {
      var tr = ui.el('tr', null, body);
      var cells = [0, 1, 2, 3, 4, 5].map(function () { return ui.el('td', null, tr); });
      cells[0].textContent = k.label;
      cells[1].textContent = k.a[0] + '   ' + k.a[1];
      cells[4].textContent = '≤ ' + k.b;
      return cells;
    });
    var objRow = ui.el('tr', null, ui.el('tfoot', null, table));
    var objCells = [0, 1, 2, 3, 4, 5].map(function () { return ui.el('td', null, objRow); });
    objCells[0].textContent = 'Objective (c)';
    objCells[1].textContent = prob.c[0] + '   ' + prob.c[1];
    objCells[4].textContent = 'as large as possible';

    var sx = ui.slider(f.controls, { label: 'x, ' + prob.vars[0].label.toLowerCase(), min: 0, max: prob.box[0], step: 0.5, value: state.x, format: function (v) { return fmt(v, 1); }, onInput: function (v) { state.x = v; draw(); } });
    var sy = ui.slider(f.controls, { label: 'y, ' + prob.vars[1].label.toLowerCase(), min: 0, max: prob.box[1], step: 0.5, value: state.y, format: function (v) { return fmt(v, 1); }, onInput: function (v) { state.y = v; draw(); } });
    ui.button(f.controls, 'Show the best plan', function () { state.x = best.x; state.y = best.y; sx.set(best.x); sy.set(best.y); draw(); });

    function draw() {
      var x = state.x;
      var y = state.y;
      var results = [];
      var broken = [];
      prob.cons.forEach(function (k, i) {
        var v = k.a[0] * x + k.a[1] * y;
        results.push(v);
        rows[i][2].textContent = k.a[0] + ' × ' + fmt(x, 1) + ' + ' + k.a[1] + ' × ' + fmt(y, 1);
        rows[i][3].textContent = fmt(v, 2);
        var spare = k.b - v;
        var ok = spare >= -1e-9;
        rows[i][5].textContent = !ok ? 'No: over by ' + fmt(-spare, 2) : (Math.abs(spare) < 1e-9 ? 'Yes, exactly' : 'Yes, ' + fmt(spare, 2) + ' to spare');
        rows[i][5].className = ok ? '' : 'is-bad';
        rows[i][5].parentNode.className = ok ? '' : 'is-hot';
        if (!ok) broken.push(k.label.toLowerCase());
      });
      var value = prob.c[0] * x + prob.c[1] * y;
      objCells[2].textContent = prob.c[0] + ' × ' + fmt(x, 1) + ' + ' + prob.c[1] + ' × ' + fmt(y, 1);
      objCells[3].textContent = fmt(value, 2);
      var ax = '(' + results.map(function (v) { return fmt(v, 2); }).join(', ') + ')';
      var b = '(' + prob.cons.map(function (k) { return k.b; }).join(', ') + ')';
      f.status.textContent = 'For the plan x = (' + fmt(x, 1) + ', ' + fmt(y, 1) + '), A times x is ' + ax + '. Compared row by row with b = ' + b + ', ' +
        (broken.length === 0 ? 'every row holds, so A x ≤ b is true and the plan is feasible. Its value, c times x, is ' + fmt(value, 2) + '.'
          : 'the ' + broken.join(' and ') + ' row' + (broken.length > 1 ? 's fail' : ' fails') + ', so A x ≤ b is false and the plan is not feasible. One failed row is enough.');
    }
    draw();
  };
})();
