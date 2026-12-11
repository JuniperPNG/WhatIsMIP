/* =================================================================================================
   heat-network.js — module E4's explanations, carried over to a toy heat network
   =================================================================================================
   Module E7. The best design for module E7's toy town: which pipes to lay from the plant, and
   which buildings to connect. Selecting a building gives the two explanations of module E4,
   computed by re-solving the model (90_support/R/simulations/e7_network.R):
     override  what the network would lose each year if the plan were overruled for this building
     tipping   the yearly revenue at which its place in the plan would change (exact here, because
               a building's revenue enters the profit linearly)
   A second view shows the best plan with the building overruled, and marks the other buildings
   whose place changes with + (now connected) or − (now left out): in a network, explanations are
   not local. The arithmetic is sentence() and changes(); 90_support/tests/test_widgets.js checks
   both and the stored plans.
   Colour: connected buildings filled in viridis blue (#2a788e) with a white dot; buildings left out
   are open circles; the plant is a dark square marked P; built pipes are thick dark lines, pipes
   that could be laid are thin and pale; the selected building is ringed in dark violet (#440154).
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  function dollars(k) { return '$' + Math.round(1000 * k).toLocaleString('en-AU'); }

  /** The other buildings whose place changes when building r is overruled. */
  function changes(base, r) {
    var now = {}; base.forEach(function (b) { now[b.id] = !!b.connected; });
    var after = {}; (r.flip_connected || []).forEach(function (id) { after[id] = true; });
    var plus = [], minus = [];
    base.forEach(function (b) {
      if (b.id === r.id) return;
      if (!now[b.id] && after[b.id]) plus.push(b.id);
      if (now[b.id] && !after[b.id]) minus.push(b.id);
    });
    return { plus: plus, minus: minus };
  }

  /** One building's explanation in words. r: one record of e7_network.json; n: how many others change. */
  function sentence(r, n) {
    var what = 'Building ' + r.id + (r.connected ? ' is connected. ' : ' is not connected. ');
    var flip = r.connected ? 'Leaving it out' : 'Connecting it';
    var cost = r.override > 5e-4
      ? flip + ', and re-planning the rest, would cost the network ' + dollars(r.override) + ' a year'
      : flip + ' would cost nothing: another design does exactly as well';
    var knock = n > 0 ? ', and would change the plan for ' + n + (n === 1 ? ' other building. ' : ' other buildings. ') : '. ';
    var tip = r.connected
      ? 'It stays connected as long as its revenue is above ' + dollars(r.tipping_revenue) + ' a year (it is ' + dollars(r.revenue) + ' now).'
      : 'It would be connected if its revenue rose above ' + dollars(r.tipping_revenue) + ' a year (it is ' + dollars(r.revenue) + ' now).';
    return what + cost + knock + tip;
  }

  /** Can every connected building be reached from the plant along these pipes? */
  function reachable(plant, pipes, connected) {
    var seen = {}; seen[plant] = true; var frontier = [plant];
    while (frontier.length) {
      var next = [];
      pipes.forEach(function (p) {
        if (seen[p.from] && !seen[p.to]) { seen[p.to] = true; next.push(p.to); }
        if (seen[p.to] && !seen[p.from]) { seen[p.from] = true; next.push(p.from); }
      });
      frontier = next;
    }
    return connected.every(function (id) { return !!seen[id]; });
  }
  MIP.heatNet = { sentence: sentence, changes: changes, reachable: reachable };

  // ==== the figure ===============================================================================

  var BLUE = '#2a788e', VIOLET = '#440154';

  MIP.widgets['heat-network'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.buildings || !d.pipes) throw new Error('heat-network: no data');
    var ui = MIP.ui, S = MIP.svg, C = S.colours();
    var byId = {}; d.buildings.forEach(function (b) { byId[b.id] = b; });
    var state = { b: d.start || null, view: 'best' };

    while (el.firstChild) el.removeChild(el.firstChild);
    el.classList.add('is-live');
    ui.el('p', { class: 'mip-w-title' }, el, el.getAttribute('data-title') || 'Why is this building connected?');
    ui.el('p', { class: 'mip-w-sub' }, el, 'The best design for a plant that can make ' + d.capacity + ' units of heat a year. Select a building for its explanation, then switch views to see the best design with that building overruled.');
    var controls = ui.el('div', { class: 'mip-w-controls' }, el);
    ui.segmented(controls, [{ value: 'best', label: 'Best design' }, { value: 'flip', label: 'With this building overruled' }], 'best',
      function (v) { state.view = v; paint(); }, 'Which design');
    var cols = ui.el('div', { class: 'mip-w-cols' }, el);
    var stage = ui.el('div', { class: 'mip-w-stage' }, cols);
    var right = ui.el('div', { class: 'mip-anatomy-read' }, cols);
    var head = ui.el('span', { class: 'mip-w-stat-label' }, right, 'Explanation');
    var body = ui.el('p', { class: 'mip-anatomy-detail' }, right, 'Select a building.');
    var totals = ui.el('p', { class: 'mip-anatomy-detail' }, right, '');
    head.setAttribute('aria-hidden', 'true');
    var legend = ui.el('ul', { class: 'mip-w-legend' }, el);
    [['Connected building', 'fill'], ['Building left out', 'open'], ['Pipe laid', 'pipe'], ['Changes when overruled: + or −', 'mark']].forEach(function (it) {
      var li = ui.el('li', null, legend);
      var key = ui.el('span', { class: 'mip-w-key', 'aria-hidden': 'true' }, li);
      if (it[1] === 'fill') { key.style.background = BLUE; key.style.borderRadius = '50%'; }
      if (it[1] === 'open') { key.style.background = '#fcfcfb'; key.style.border = '2px solid ' + C.ink2; key.style.borderRadius = '50%'; }
      if (it[1] === 'pipe') { key.style.background = C.ink; key.style.height = '4px'; key.style.alignSelf = 'center'; }
      if (it[1] === 'mark') { key.textContent = '±'; key.style.fontWeight = '700'; key.style.lineHeight = '1'; }
      ui.el('span', null, li, it[0]);
    });
    var status = ui.el('p', { class: 'mip-w-status', role: 'status', 'aria-live': 'polite' }, el);

    function design() {
      var r = state.b !== null ? byId[state.b] : null;
      if (state.view === 'flip' && r) {
        var on = {}; r.flip_connected.forEach(function (id) { on[id] = true; });
        var laid = {}; r.flip_pipes.forEach(function (k) { laid[k] = true; });
        return { connected: function (id) { return !!on[id]; }, laid: function (k) { return !!laid[k]; }, r: r };
      }
      return { connected: function (id) { return id !== d.plant && !!byId[id].connected; }, laid: function (k) { return !!d.pipes[k - 1].built; }, r: r };
    }

    function paint() {
      var W = Math.max(240, Math.min(440, Math.floor(stage.clientWidth || 360)));
      var pad = 22, step = (W - 2 * pad) / (d.n_side - 1), H = W;
      var svg = stage.querySelector('svg') || S.el('svg', { role: 'group' }, stage);
      svg.style.touchAction = 'manipulation';   // nothing here is dragged: let a swipe on the map scroll the page
      S.clear(svg);
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('width', W); svg.setAttribute('height', H);
      svg.setAttribute('aria-label', 'Map of the toy town: ' + d.n_side + ' by ' + d.n_side + ' buildings, the plant at the bottom left');
      function px(col) { return pad + (col - 1) * step; }
      function py(row) { return H - pad - (row - 1) * step; }
      var g = design(), r = g.r;
      var ch = (state.view === 'flip' && r) ? changes(d.buildings, r) : { plus: [], minus: [] };
      var plus = {}, minus = {}; ch.plus.forEach(function (id) { plus[id] = true; }); ch.minus.forEach(function (id) { minus[id] = true; });
      function pos(id) { var b = id === d.plant ? d.plant_building : byId[id]; return [px(b.col), py(b.row)]; }
      d.pipes.forEach(function (p) {
        var a = pos(p.from), b = pos(p.to), on = g.laid(p.k);
        S.el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: on ? C.ink : C.axis, 'stroke-width': on ? 4 : 1, 'stroke-linecap': 'square', 'stroke-dasharray': on ? null : '3 3' }, svg);
      });
      var pl = pos(d.plant);
      S.el('rect', { x: pl[0] - 11, y: pl[1] - 11, width: 22, height: 22, fill: C.ink }, svg);
      S.el('text', { x: pl[0], y: pl[1] + 4.5, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, style: 'fill: #fcfcfb' }, svg, 'P');   // style, not fill: the plate's text rule would win over an attribute
      var rad = Math.max(7, Math.min(11, step * 0.2));
      d.buildings.forEach(function (b) {
        var p = pos(b.id), on = g.connected(b.id), sel = state.b === b.id;
        var node = S.el('g', { tabindex: 0, role: 'button', class: 'mip-net-node', style: 'cursor: pointer', 'aria-pressed': sel ? 'true' : 'false',
          'aria-label': 'Building ' + b.id + (on ? ', connected' : ', left out') + (plus[b.id] ? ', newly connected' : '') + (minus[b.id] ? ', newly left out' : '') }, svg);
        S.el('circle', { cx: p[0], cy: p[1], r: rad + 7, fill: 'transparent' }, node);       // a larger target
        if (sel) S.el('circle', { cx: p[0], cy: p[1], r: rad + 4, fill: 'none', stroke: VIOLET, 'stroke-width': 3 }, node);
        S.el('circle', { cx: p[0], cy: p[1], r: rad, fill: on ? BLUE : '#fcfcfb', stroke: on ? BLUE : C.ink2, 'stroke-width': 2 }, node);
        if (on) S.el('circle', { cx: p[0], cy: p[1], r: 2, fill: '#fcfcfb' }, node);
        if (plus[b.id] || minus[b.id]) S.el('text', { x: p[0] + rad + 1, y: p[1] - rad + 2, 'font-size': 19, 'font-weight': 700, style: 'fill: ' + C.ink }, node, plus[b.id] ? '+' : '−');
        function pick() { state.b = b.id; paint(); }
        node.addEventListener('click', pick);
        node.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(); } });
      });
      if (!r) {
        body.textContent = 'Select a building.'; totals.textContent = '';
        status.textContent = 'Select a building to read why it is connected or left out.';
        return;
      }
      var n = changes(d.buildings, r);
      var text = sentence(r, n.plus.length + n.minus.length);
      body.textContent = text;
      totals.textContent = state.view === 'flip'
        ? 'With building ' + r.id + ' overruled: ' + (n.plus.length ? n.plus.length + ' connected instead (+)' : 'none connected instead') + ', ' + (n.minus.length ? n.minus.length + ' left out instead (−).' : 'none left out instead.')
        : 'Heat used: ' + d.heat + ' of ' + d.capacity + ' units. Yearly profit of the design: ' + dollars(d.best) + '.';
      status.textContent = text;
    }
    paint();
    ui.onResize(el, paint);
  };
})();
