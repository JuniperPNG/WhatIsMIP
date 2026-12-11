/* =================================================================================================
   pipeline-map.js — the chain from evidence to a plan in use, with the modules and fields at each step
   =================================================================================================
   Module E1. Seven steps in a row. Selecting a step shows what happens there, what usually goes
   wrong at its hand-off to the next step, the course modules that teach it, and an example of the
   same step from another field. The content comes from the page (90_support/data/pipeline.yml via R).
   The arithmetic is links(): which modules a step lists that exist in the course, checked by
   90_support/tests/test_widgets.js against 90_support/data/modules.yml.
   Colour: the selected step is dark violet with light text; the others are outlined.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the arithmetic (no page code) ============================================================

  /** The modules a step names, each with its title and address if the course has a page for it. */
  function links(step, modules) {
    return (step.modules || []).map(function (id) {
      var m = modules.filter(function (x) { return x.id === id; })[0];
      return { id: id, title: m ? m.title : null, href: m && m.status === 'ready' ? m.href : null };
    });
  }
  MIP.pipeline = { links: links };

  // ==== the figure ===============================================================================

  MIP.widgets['pipeline-map'] = function (el, options) {
    var d = options.payload;
    if (!d || !d.steps) throw new Error('pipeline-map: no data');
    var ui = MIP.ui;
    var modules = (window.MIP_DATA && window.MIP_DATA.modules) || [];
    var base = MIP.base || '../';
    var state = { i: 0 };

    while (el.firstChild) el.removeChild(el.firstChild);
    el.classList.add('is-live');
    ui.el('p', { class: 'mip-w-title' }, el, el.getAttribute('data-title') || 'One pipeline, step by step');
    ui.el('p', { class: 'mip-w-sub' }, el, 'Select a step to see what happens there, what tends to break at its hand-off, where the course teaches it, and the same step in another field.');
    var row = ui.el('div', { class: 'mip-pipe', role: 'group', 'aria-label': 'The steps of the pipeline' }, el);
    var buttons = d.steps.map(function (s, i) {
      var b = ui.el('button', { type: 'button', class: 'mip-pipe-step', 'aria-pressed': 'false' }, row);
      ui.el('span', { class: 'mip-pipe-n' }, b, String(i + 1));
      ui.el('span', { class: 'mip-pipe-name' }, b, s.name);
      b.addEventListener('click', function () { state.i = i; paint(); });
      return b;
    });
    var panel = ui.el('div', { class: 'mip-pipe-panel' }, el);
    var status = ui.el('p', { class: 'mip-w-status', role: 'status', 'aria-live': 'polite' }, el);

    function paint() {
      var s = d.steps[state.i];
      buttons.forEach(function (b, i) { b.setAttribute('aria-pressed', i === state.i ? 'true' : 'false'); });
      while (panel.firstChild) panel.removeChild(panel.firstChild);
      ui.el('h4', { class: 'mip-pipe-h' }, panel, (state.i + 1) + '. ' + s.name);
      ui.el('p', null, panel, s.what);
      var br = ui.el('p', null, panel, '');
      ui.el('strong', null, br, 'Where it breaks: ');
      br.appendChild(document.createTextNode(s.breaks));
      var ls = ui.el('p', null, panel, '');
      ui.el('strong', null, ls, 'In this course: ');
      links(s, modules).forEach(function (m, k) {
        if (k > 0) ls.appendChild(document.createTextNode(', '));
        if (m.href) { var a = ui.el('a', { href: base + m.href }, ls, m.id.toUpperCase() + ' ' + m.title); a.setAttribute('data-module', m.id); }
        else ls.appendChild(document.createTextNode(m.id.toUpperCase() + (m.title ? ' ' + m.title : '')));
      });
      var ex = ui.el('p', null, panel, '');
      ui.el('strong', null, ex, 'In another field: ');
      ex.appendChild(document.createTextNode(s.elsewhere + ' '));
      if (s.link) { var src = ui.el('a', { href: s.link, target: '_blank', rel: 'noopener' }, ex, s.cite || 'Source'); src.setAttribute('class', 'mip-pipe-source'); }
      status.textContent = 'Step ' + (state.i + 1) + ' of ' + d.steps.length + ': ' + s.name + '.';
    }
    paint();
  };
})();
