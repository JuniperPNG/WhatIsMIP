/* =================================================================================================
   model-chart.js — module C15: "Which optimisation model should I build?", to click through
   =================================================================================================
   The learner's chart of 26 November 2026 (../97_Model_choice_chart/), converted to data by
   90_support/tools/chart_to_yaml.py and linked to the course by 90_support/data/model_chart_links.yml. Two views:
   "Find my model" asks the chart's questions one at a time; a slider moves back and forth along the
   route, and the model the route ends at opens as a card. "All models" shows every model by panel:
   its first sentence on hover or focus, its card on click. A card gives what the model is for, R
   code and packages, the studies, the field guide's maths read aloud, and the course modules that
   teach it. Text with links arrives as small HTML (links, bold, italics, sub- and superscripts);
   the figure keeps nothing else. Pure functions: MIP.chart; tests in 90_support/tests/test_widgets.js.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var CAT = {
    'cat-not': ['#cfd4cb', '#17231d'], 'cat-amt': ['#414487', '#ffffff'], 'cat-int': ['#440154', '#ffffff'],
    'cat-unc': ['#2a788e', '#ffffff'], 'cat-stg': ['#22a884', '#0b1f17'], 'cat-goal': ['#7ad151', '#17231d'],
    'cat-sim': ['#d8e219', '#17231d'], 'cat-tac': ['#68716b', '#ffffff']
  };
  var PANEL_ORDER = ['start', 'A', 'B', 'C', 'D', 'E', 'F'];

  // ==== the arithmetic of routes ==================================================================

  function index(data) {
    var q = {}, m = {}, p = {}, g = {};
    data.questions.forEach(function (x) { q[x.id] = x; });
    data.models.forEach(function (x) { m[x.id] = x; });
    data.panels.forEach(function (x) { p[x.id] = x; });
    (data.guide || []).forEach(function (x) { g[x.id] = x; });
    return { q: q, m: m, p: p, g: g };
  }

  /** Where answer i of question qid leads: { question, panel } or { model }. */
  function target(data, qid, i) {
    var ix = data.__ix || (data.__ix = index(data));
    var a = ix.q[qid].answers[i];
    return a ? a.to : null;
  }

  /** Where a route can start: the first question, and the entry of any panel that no answer leads to
   *  (panel F, which the chart reaches from a note, "whichever panel it came from"). */
  function roots(data) {
    var targeted = {};
    data.questions.forEach(function (q) { q.answers.forEach(function (a) { if (a.to.question) targeted[a.to.question] = true; }); });
    return [data.start].concat(data.panels.filter(function (p) { return p.entry && !targeted[p.entry]; }).map(function (p) { return p.entry; }));
  }

  /** Follow a list of answers (by position) from the first question, or from another root. */
  function follow(data, answers, from) {
    var qid = from || data.start, steps = [], end = { question: qid };
    for (var k = 0; k < answers.length; k += 1) {
      var t = target(data, qid, answers[k]);
      if (!t) return { steps: steps, end: null };
      steps.push({ question: qid, answer: answers[k] });
      end = t;
      if (t.model) break;
      qid = t.question;
    }
    return { steps: steps, end: end };
  }

  /** Every model a route from the first question can reach. */
  function reachable(data) {
    var seen = {}, models = {}, stack = roots(data);
    var ix = data.__ix || (data.__ix = index(data));
    while (stack.length) {
      var id = stack.pop();
      if (seen[id]) continue;
      seen[id] = true;
      ix.q[id].answers.forEach(function (a) {
        if (a.to.model) models[a.to.model] = true;
        else if (a.to.question) stack.push(a.to.question);
      });
    }
    return Object.keys(models);
  }

  /** True when some route can come back to a question it has already asked. */
  function hasCycle(data) {
    var ix = data.__ix || (data.__ix = index(data));
    var state = {};
    function visit(id) {
      if (state[id] === 1) return true;
      if (state[id] === 2) return false;
      state[id] = 1;
      var found = ix.q[id].answers.some(function (a) { return a.to.question ? visit(a.to.question) : false; });
      state[id] = 2;
      return found;
    }
    return roots(data).some(visit);
  }

  /** Where an answer leads, in words. */
  function leadsTo(data, qid, i) {
    var ix = data.__ix || (data.__ix = index(data));
    var t = target(data, qid, i);
    if (!t) return '';
    if (t.model) return 'Leads to: ' + ix.m[t.model].name;
    if (t.panel) return 'Leads to panel ' + t.panel + ': ' + ix.p[t.panel].title;
    return 'Leads to the next question';
  }

  // ==== the chart's layout, as a plan ==============================================================

  /** The two columns of the drawing, top to bottom: the start column first, then the panels. */
  var COLUMNS = [['start', 'C', 'D', 'E'], ['A', 'B', 'F']];

  /** The drawing plan: the start rows, and for each panel a tree of questions, answers and boxes.
   *  Pure data, so that the widget only has to draw it and the tests can walk it. */
  function plan(data) {
    var ix = data.__ix || (data.__ix = index(data));

    // The node an answer leads to, drawn inside panel `home` ('start' for the start column)
    function node(to, home) {
      if (to.model) {
        var m = ix.m[to.model];
        return m.panel === home ? { kind: 'model', model: m.id } : { kind: 'goto', panel: m.panel, label: m.name, model: m.id };
      }
      var q = ix.q[to.question];
      if (q.panel === home) return question(q.id, home);
      return { kind: 'goto', panel: q.panel, label: ix.p[q.panel].short, question: q.id };
    }

    function arm(qid, i, home) { return { answer: i, to: node(ix.q[qid].answers[i].to, home) }; }

    function question(qid, home) {
      return { kind: 'question', question: qid, arms: ix.q[qid].answers.map(function (a, i) { return arm(qid, i, home); }) };
    }

    // The start rows: each question has one way down (to the next start question, or into panel A) and one exit
    var rows = [], qid = data.start;
    while (qid) {
      var q = ix.q[qid], down = -1, next = null;
      q.answers.forEach(function (a, i) {
        if (down < 0 && a.to.question && ix.q[a.to.question].panel === 'start') { down = i; next = a.to.question; }
      });
      if (down < 0) {
        q.answers.forEach(function (a, i) { if (down < 0 && a.to.question && a.to.panel === 'A') down = i; });
      }
      var exit = down === 0 ? 1 : 0;
      var row = { question: qid, down: { answer: down, to: null }, exit: arm(qid, exit, 'start') };
      if (!next) row.down.to = arm(qid, down, 'start').to;
      rows.push(row);
      qid = next;
    }

    // The note under Start here: the data's words without the final panel letter, and a badge for that panel
    var words = (data.start_note || []).join(' ');
    var letter = (words.match(/\s([A-Z])$/) || [])[1];
    var notePanel = ix.p[letter];
    var note = {
      text: words.replace(/\s+[A-Z]$/, ''),
      goto: { kind: 'goto', panel: letter, label: notePanel.short, question: notePanel.entry }
    };

    var panels = {};
    data.panels.forEach(function (p) {
      panels[p.id] = { id: p.id, title: p.title, short: p.short, lede: p.lede, tree: question(p.entry, p.id) };
    });
    return { columns: COLUMNS, start: { lede: data.start_lede, rows: rows, note: note }, panels: panels };
  }

  /** The steps from a root to question qid, by the first answer that leads to each question on the way
   *  back; empty for a root. Each step is { question, answer }. */
  function pathTo(data, qid) {
    var ix = data.__ix || (data.__ix = index(data));
    var parent = {};
    data.questions.forEach(function (q) {
      q.answers.forEach(function (a, i) {
        if (a.to.question && !parent[a.to.question]) parent[a.to.question] = { question: q.id, answer: i };
      });
    });
    var steps = [], at = qid;
    while (parent[at] && ix.q[at]) { steps.unshift(parent[at]); at = parent[at].question; }
    return steps;
  }

  /** The steps to a model's box: the way to the question that draws the box in the model's own panel,
   *  and that question's answer to the model. */
  function pathToModel(data, modelId) {
    var ix = data.__ix || (data.__ix = index(data));
    var home = ix.m[modelId].panel, found = null;
    data.questions.forEach(function (q) {
      if (found || q.panel !== home) return;
      q.answers.forEach(function (a, i) { if (!found && a.to.model === modelId) found = { question: q.id, answer: i }; });
    });
    return pathTo(data, found.question).concat([found]);
  }

  MIP.chart = { index: index, roots: roots, target: target, follow: follow, reachable: reachable, hasCycle: hasCycle, leadsTo: leadsTo,
    COLUMNS: COLUMNS, plan: plan, pathTo: pathTo, pathToModel: pathToModel };

  // ==== small, safe HTML ===========================================================================

  var KEEP = { A: 1, B: 1, I: 1, SUB: 1, SUP: 1, BR: 1 };
  function safeHTML(el, html) {
    var tpl = document.createElement('template');
    tpl.innerHTML = html || '';
    (function scrub(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 1) {
          if (!KEEP[c.tagName]) { while (c.firstChild) node.insertBefore(c.firstChild, c); node.removeChild(c); scrub(node); return; }
          Array.prototype.slice.call(c.attributes).forEach(function (at) {
            if (!(c.tagName === 'A' && at.name === 'href' && /^https?:\/\//.test(at.value))) c.removeAttribute(at.name);
          });
          if (c.tagName === 'A') { c.setAttribute('rel', 'noopener'); c.setAttribute('target', '_blank'); }
          scrub(c);
        } else if (c.nodeType !== 3) node.removeChild(c);
      });
    })(tpl.content);
    el.appendChild(tpl.content);
    return el;
  }

  // ==== the figure ================================================================================

  MIP.widgets = MIP.widgets || {};
  MIP.widgets['model-chart'] = function (el, options) {
    var data = options.payload;
    if (!data || !data.questions || !data.models) throw new Error('model-chart: no chart');
    var ui = MIP.ui, ix = index(data);
    data.__ix = ix;
    var state = { view: 'find', route: [], pos: 0, model: null, from: data.start };

    var f = ui.frame(el, {
      title: el.getAttribute('data-title') || 'Which optimisation model should I build?',
      sub: 'Answer the chart\'s questions one at a time, or browse every model. Hover over or focus an answer to see where it leads; the slider moves back along your route so you can change an answer.'
    });
    f.stage.parentNode.insertBefore(f.controls, f.stage);
    var sw = ui.el('div', { class: 'mip-w-field' }, f.controls);
    ui.el('span', null, sw, 'View');
    ui.segmented(sw, [{ label: 'Find my model', value: 'find' }, { label: 'All models', value: 'all' }], state.view,
      function (v) { state.view = v; draw(); }, 'View');
    var restart = ui.button(f.controls, 'Start again', function () { state.route = []; state.pos = 0; state.from = data.start; draw(); });
    var slider = ui.slider(f.controls, { label: 'Step along your route', min: 0, max: 0, step: 1, value: 0,
      onInput: function (v) { state.pos = v; draw(); } });
    var main = ui.el('div', null, f.stage);
    var cardBox = ui.el('div', { class: 'mip-w-out', 'aria-live': 'polite' }, f.stage);

    function chip(parent, model, onClick) {
      var c = CAT[model.category_class] || CAT['cat-not'];
      var b = ui.el('button', { type: 'button', class: 'mip-btn', title: model.summary }, parent, model.name);
      b.style.background = c[0]; b.style.color = c[1]; b.style.borderColor = c[0];
      b.style.textAlign = 'left'; b.style.margin = '0 0.35rem 0.35rem 0'; b.style.fontWeight = '600';
      if (onClick) b.addEventListener('click', onClick);
      return b;
    }

    function modulesLine(parent, link) {
      if (!link) return;
      var ids = link.taught || link.closest || [];
      if (!ids.length) return;
      var p = ui.el('p', null, parent);
      ui.el('b', null, p, link.taught ? 'Taught in this course: ' : 'Closest in this course: ');
      ids.forEach(function (id, k) {
        var mod = data.modules[id];
        if (!mod) return;
        if (k > 0) p.appendChild(document.createTextNode('; '));
        ui.el('a', { href: mod.href }, p, mod.label + ' ' + mod.title);
      });
    }

    function card(model) {
      MIP.svg.clear(cardBox);
      if (!model) return;
      var c = CAT[model.category_class] || CAT['cat-not'];
      var head = ui.el('p', { class: 'mip-w-out-head' }, cardBox);
      var tag = ui.el('span', null, head, model.category);
      tag.style.background = c[0]; tag.style.color = c[1]; tag.style.padding = '0.1rem 0.45rem'; tag.style.marginRight = '0.5rem'; tag.style.fontSize = '0.85rem';
      ui.el('span', null, head, model.name);
      safeHTML(ui.el('p', null, cardBox), model.what);
      if (model.code) {
        var pre = ui.el('pre', { class: 'mip-log', 'aria-label': 'R code' }, cardBox);
        ui.el('code', null, pre, model.code);
      }
      if (model.packages.length || model.tools.length) {
        var pk = ui.el('p', null, cardBox);
        ui.el('b', null, pk, 'R and tools: ');
        model.packages.forEach(function (x, k) {
          if (k > 0) pk.appendChild(document.createTextNode(', '));
          ui.el('a', { href: x.href, rel: 'noopener', target: '_blank' }, pk, x.label);
        });
        if (model.tools.length) pk.appendChild(document.createTextNode((model.packages.length ? '; ' : '') + model.tools.join('; ')));
      }
      if (model.reads.length) {
        var rd = ui.el('p', null, cardBox);
        ui.el('b', null, rd, 'Studies: ');
        model.reads.forEach(function (x, k) {
          if (k > 0) rd.appendChild(document.createTextNode(', '));
          ui.el('a', { href: x.href, rel: 'noopener', target: '_blank' }, rd, x.label);
        });
      }
      var link = data.links[model.id];
      modulesLine(cardBox, link);
      var g = link && link.guide ? ix.g[link.guide] : null;
      if (g) {
        var det = ui.el('details', null, cardBox);
        ui.el('summary', null, det, 'The maths, from the field guide: ' + g.title);
        g.parts.forEach(function (part) {
          if (part.kind === 'math') {
            var m = safeHTML(ui.el('p', null, det), part.html);
            m.style.fontFamily = 'serif'; m.style.margin = '0.5rem 0 0.5rem 1rem';
          } else if (part.kind === 'aloud') {
            var a = ui.el('p', null, det);
            ui.el('b', null, a, 'Say it aloud. ');
            a.appendChild(document.createTextNode(part.text));
          } else if (part.kind === 'read') {
            var r = ui.el('p', null, det);
            ui.el('b', null, r, 'Read: ');
            safeHTML(r, part.html);
          } else {
            var t = ui.el('p', null, det);
            if (part.head) ui.el('b', null, t, part.head + '. ');
            safeHTML(t, part.html);
          }
        });
      }
    }

    function drawFind() {
      var route = state.route;
      slider.input.max = route.length;
      slider.set(Math.min(state.pos, route.length));
      restart.disabled = route.length === 0 && state.from === data.start;
      // the route so far
      if (route.length) {
        var ol = ui.el('ol', { class: 'mip-w-legend', 'aria-label': 'Your route' }, main);
        route.forEach(function (s, k) {
          var q = ix.q[s.question], a = q.answers[s.answer];
          var li = ui.el('li', null, ol);
          var b = ui.el('button', { type: 'button', class: 'mip-btn', 'aria-pressed': k === state.pos ? 'true' : 'false' }, li,
            (k + 1) + '. ' + a.answer);
          b.title = q.text;
          b.style.textAlign = 'left';
          b.addEventListener('click', function () { state.pos = k; draw(); });
        });
      }
      // the question at the slider's position, or the end of the route
      var qid, chosen = null;
      if (state.pos < route.length) { qid = route[state.pos].question; chosen = route[state.pos].answer; }
      else {
        var fol = follow(data, route.map(function (s) { return s.answer; }), state.from);
        if (fol.end && fol.end.model) {
          var done = ui.el('p', null, main);
          ui.el('b', null, done, 'Your route ends at: ');
          done.appendChild(document.createTextNode(ix.m[fol.end.model].name + '. Its card is below; move the slider back to change an answer.'));
          card(ix.m[fol.end.model]);
          f.status.textContent = route.length + ' answers lead to ' + ix.m[fol.end.model].name + '.';
          return;
        }
        qid = fol.end ? fol.end.question : state.from;
      }
      var q = ix.q[qid];
      var panel = data.panels.filter(function (p) { return p.entry === qid; })[0];
      if (panel) {
        var pl = ui.el('p', null, main);
        ui.el('b', null, pl, 'Panel ' + panel.id + ': ' + panel.title + '. ');
        safeHTML(pl, panel.lede);
      }
      var qp = ui.el('p', { class: 'mip-w-out-head' }, main, (state.pos + 1) + '. ' + q.text);
      qp.style.fontSize = '1.02rem';
      if (q.hint) ui.el('p', { class: 'mip-w-note' }, main, q.hint);
      var list = ui.el('div', { role: 'group', 'aria-label': 'Answers' }, main);
      list.style.display = 'flex'; list.style.flexDirection = 'column'; list.style.alignItems = 'flex-start'; list.style.gap = '0.35rem'; list.style.marginTop = '0.4rem';
      var peek = ui.el('p', { class: 'mip-w-note', 'aria-live': 'polite' }, main, 'Hover over or focus an answer to see where it leads.');
      q.answers.forEach(function (a, i) {
        var b = ui.el('button', { type: 'button', class: 'mip-btn', 'aria-pressed': chosen === i ? 'true' : 'false' }, list, a.answer);
        b.style.textAlign = 'left';
        var where = leadsTo(data, qid, i);
        b.title = where;
        b.addEventListener('mouseenter', function () { peek.textContent = where; });
        b.addEventListener('focus', function () { peek.textContent = where; });
        b.addEventListener('click', function () {
          state.route = state.route.slice(0, state.pos).concat([{ question: qid, answer: i }]);
          state.pos = state.route.length;
          draw();
        });
      });
      var side = roots(data).slice(1);
      if (q.id === data.start && side.length) {
        var note = ui.el('p', { class: 'mip-w-note' }, main, (data.start_note || []).join(' ').replace(/:\s*F$/, '') + ': ');
        side.forEach(function (entry) {
          var pan = data.panels.filter(function (p) { return p.entry === entry; })[0];
          var go = ui.button(note, 'start at panel ' + pan.id + ', ' + pan.title, function () { state.from = entry; state.route = []; state.pos = 0; draw(); });
          go.style.marginLeft = '0.3rem';
        });
      }
      card(null);
      f.status.textContent = route.length ? 'Question ' + (state.pos + 1) + ' of your route: ' + q.text : 'Start with the first question: ' + q.text;
    }

    function drawAll() {
      slider.input.max = 0; slider.set(0); restart.disabled = true;
      var peek = ui.el('p', { class: 'mip-w-note', 'aria-live': 'polite' }, main, 'Hover over or focus a model for its first sentence; click it for its card.');
      PANEL_ORDER.forEach(function (pid) {
        var models = data.models.filter(function (m) { return m.panel === pid; });
        if (!models.length) return;
        var panel = ix.p[pid];
        ui.el('p', { class: 'mip-w-out-head' }, main, pid === 'start' ? 'Start here: not optimisation' : 'Panel ' + pid + ': ' + panel.title);
        var row = ui.el('div', null, main);
        models.forEach(function (m) {
          var b = chip(row, m, function () { state.model = m.id; card(m); f.status.textContent = m.name + ': ' + m.summary; });
          b.setAttribute('aria-pressed', state.model === m.id ? 'true' : 'false');
          b.addEventListener('mouseenter', function () { peek.textContent = m.name + ': ' + m.summary; });
          b.addEventListener('focus', function () { peek.textContent = m.name + ': ' + m.summary; });
        });
      });
      card(state.model ? ix.m[state.model] : null);
      f.status.textContent = data.models.length + ' models in ' + data.panels.length + ' panels' + (state.model ? '; showing ' + ix.m[state.model].name + '.' : '.');
    }

    function draw() {
      MIP.svg.clear(main);
      slider.input.parentNode.style.display = state.view === 'find' ? '' : 'none';
      restart.style.display = state.view === 'find' ? '' : 'none';
      if (state.view === 'find') drawFind(); else drawAll();
    }
    draw();
  };
})();
