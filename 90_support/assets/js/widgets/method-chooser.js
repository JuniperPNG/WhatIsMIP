/* =================================================================================================
   method-chooser.js — which family of method suits a decision? Answers in, families out
   =================================================================================================
   Module C11. Twelve plain questions about a decision. The answers say how mixed integer
   programming stands (the right core, the core with other methods around it, possible once
   reshaped, not yet, or not needed) and which other families are worth a look, each with the
   answers that brought it in. No scores are shown: the rules are a table, not a measurement.
   The table is 90_support/data/methods.yml, which also builds the "families at a glance" table on
   the page; 90_support/R/build_site_data.R copies it into window.MIP_DATA.methods.
   90_support/tests/test_widgets.js checks the rules against A2's "When not to use it" table, row by
   row. Pure functions: MIP.chooser.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;

  // ==== the rules =================================================================================

  /** The starting answers: the first option of every question. */
  function defaults(M) {
    var a = {};
    M.questions.forEach(function (q) { a[q.id] = q.options[0].value; });
    return a;
  }

  /** True when every answer named in `when` is the one given. */
  function holds(when, answers) {
    return Object.keys(when || {}).every(function (q) { return answers[q] === when[q]; });
  }

  /** How MIP stands, every sentence that holds, and the families brought in, in table order.
      Sentences at level "core", and triggers marked while_mip, speak for using a MIP: they are
      dropped when the level sets the MIP aside (a level marked mip: false). */
  function evaluate(M, answers) {
    var order = M.levels.map(function (l) { return l.level; });
    var held = M.standing.filter(function (r) { return holds(r.when, answers); });
    var level = 'core';
    held.forEach(function (r) { if (order.indexOf(r.level) < order.indexOf(level)) level = r.level; });
    var named = M.levels.filter(function (l) { return l.level === level; })[0];
    var inPlay = !(named && named.mip === false);
    var notes = held.filter(function (r) { return inPlay || r.level !== 'core'; })
      .map(function (r) { return r.text; });
    var families = [];
    M.families.forEach(function (f) {
      var reasons = (f.triggers || []).filter(function (t) { return holds(t.when, answers) && (inPlay || !t.while_mip); })
        .map(function (t) { return t.reason; });
      if (reasons.length) families.push({ key: f.key, name: f.name, href: f.href, linkText: f.link_text, reasons: reasons });
    });
    return { level: level, label: named ? named.label : level, notes: notes, families: families };
  }

  MIP.chooser = { defaults: defaults, holds: holds, evaluate: evaluate };

  // ==== the figure ================================================================================

  MIP.widgets = MIP.widgets || {};
  MIP.widgets['method-chooser'] = function (el) {
    var ui = MIP.ui;
    var M = window.MIP_DATA && window.MIP_DATA.methods;
    if (!M) throw new Error('method-chooser: the methods table is missing from course-data.js');
    var answers = defaults(M);
    el.classList.add('mip-w-chooser');

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Which family of method?',
      sub: 'Answer what you can about your decision. The starting answers describe a problem mixed integer programming suits. Change one at a time and watch what it brings in.'
    });
    f.stage.style.display = 'none';                  // nothing to draw: the answer is in words
    var out = ui.el('div', { class: 'mip-w-out', 'aria-live': 'polite' });
    f.status.parentNode.insertBefore(out, f.status);

    M.questions.forEach(function (q) {
      var field = ui.el('div', { class: 'mip-w-field' }, f.controls);
      ui.el('span', null, field, q.text);
      ui.segmented(field, q.options.map(function (o) { return { label: o.label, value: o.value }; }),
        answers[q.id], function (v) { answers[q.id] = v; draw(); }, q.text);
    });

    function draw() {
      var r = evaluate(M, answers);
      out.innerHTML = '';
      ui.el('p', { class: 'mip-w-out-head' }, out, 'Mixed integer programming: ' + r.label.toLowerCase());
      var notes = r.notes.length ? r.notes : ['Many places, choices to make, limits to keep and outcomes that add up: the rest of this course applies.'];
      var ul = ui.el('ul', null, out);
      notes.forEach(function (n) { ui.el('li', null, ul, n); });
      if (r.families.length) {
        ui.el('p', { class: 'mip-w-out-head' }, out, 'Worth a look');
        var fl = ui.el('ul', null, out);
        r.families.forEach(function (fam) {
          var li = ui.el('li', null, fl);
          var a = ui.el('a', { href: fam.href }, li, fam.name);
          if (!/^#/.test(fam.href)) a.setAttribute('title', 'Go to ' + fam.linkText);
          ui.el('span', null, li, ': ' + fam.reasons.join(' '));
        });
      }
      f.status.textContent = r.families.length ? r.families.length + ' other famil' + (r.families.length === 1 ? 'y' : 'ies') + ' worth a look.' : 'No other family is needed for these answers.';
    }
    draw();
  };
})();
