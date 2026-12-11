/* =================================================================================================
   log-reader.js — a real solver log with each part explained
   =================================================================================================
   Module B6. The log text is a genuine HiGHS log saved by 90_support/R/capture_log.R and handed to
   this figure as JSON (data-source). Choose a topic and the matching part of the log is highlighted
   and explained. The explanations are specific to the layout HiGHS prints.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  var ui = MIP.ui;

  // Each topic says which lines it concerns and, for the progress table, which column.
  var TOPICS = [
    { id: 'size', label: 'Model size', lines: /^MIP\s+has/,
      text: 'The first line is the size of what the solver received. Rows are constraints, cols are variables, and nonzeros are the entries of the constraint matrix that are not zero. Here every variable is a yes-or-no (binary) one.' },
    { id: 'ranges', label: 'Coefficient ranges', lines: /^(Coefficient ranges|\s+(Matrix|Cost|Bound|RHS)\s)/,
      text: 'The smallest and largest numbers in each part of the model. These are all within a few powers of ten of each other, which is healthy. If you see something like [1e-07, 1e+09], rescale your data: solvers lose accuracy when numbers differ that much.' },
    { id: 'presolve', label: 'Presolve', lines: /^(Presolving model|\d+ rows, \d+ cols|Presolve reductions|Objective function is integral)/,
      text: 'Presolve is the clean-up before the search. It reports how many rows and columns it could remove. Here it removed none ("Not reduced"), because this model was built without spare parts. On models assembled from real data it often removes a large share.' },
    { id: 'src', label: 'How each plan was found', column: ['Src', 'Proc.'], lines: /^(Src:|\s{5}[A-Z] =>)/,
      text: 'A letter in the first column marks a line where a better plan was found, and says how. The key above the table lists the letters. Here they are J, R, C and L: all quick heuristics. Not one of the improvements came from branching.' },
    { id: 'bound', label: 'BestBound (the ceiling)', column: ['BestBound', 'BestSol'],
      text: 'The proven ceiling: no plan can be worth more than this. Read down the column and it only ever falls, from 52.73 to 51.5. Early drops come from cutting planes, later ones from branching.' },
    { id: 'sol', label: 'BestSol (best plan found)', column: ['BestSol', 'Gap'],
      text: 'The value of the best whole-number plan found so far, the incumbent. It only ever rises: 29.5, then 51, 51.25 and finally 51.5. Notice how quickly a good plan appears. After 3.3 seconds the plan in hand is already within 1 per cent of the final answer.' },
    { id: 'gap', label: 'Gap', column: ['Gap', '|   Cuts'],
      text: 'The distance between the two previous columns, as a percentage. It starts at 78.76 per cent and closes to 0.00. Most of the run is spent on the last 2 per cent: finding a good plan took 3 seconds, proving it best took another 14.' },
    { id: 'cuts', label: 'Cuts', column: ['Cuts', 'InLp'],
      text: 'How many cutting planes have been generated so far. Hundreds were created at the root node before any branching happened. InLp is how many are currently in use.' },
    { id: 'nodes', label: 'Nodes', column: ['Proc.', 'InQueue'],
      text: 'Proc. is the number of nodes of the search tree processed so far, and InQueue the number waiting. This whole run processed 9 nodes. Almost all the work happened at the root, in cuts and heuristics.' },
    { id: 'time', label: 'Time', column: ['Time', null],
      text: 'Seconds since the start. A line is printed when something changes or after an interval, so the gaps between lines are uneven.' },
    { id: 'restart', label: 'Restart', lines: /(restarting|Model after restart)/,
      text: 'Part-way through, the solver noticed that some variables could be fixed for good, shrank the model from 600 to 561 columns, and began the root again. You did nothing to cause this. It is the solver helping itself.' },
    { id: 'report', label: 'Final report', lines: /^(Solving report|\s+(Status|Primal bound|Dual bound|Gap|Nodes|Timing|LP iterations)\b|\s+\d+ \((strong br\.|separation|heuristics)\))/,
      text: 'Read these four first in any log. Status says how it ended: Optimal, or Time limit reached. Primal bound is the best plan. Dual bound is the ceiling. Gap is what separates them, with the tolerance that counts as zero. The last lines show where the effort went: here mostly into strong branching, the careful choice of which variable to split on.' }
  ];

  MIP.widgets['log-reader'] = function (el, options) {
    var lines = options.payload && options.payload.lines;
    if (!lines || !lines.length) throw new Error('log-reader: no log');
    var header = -1;
    lines.forEach(function (ln, i) { if (header < 0 && /^Src\s+Proc\./.test(ln)) header = i; });
    var tableEnd = lines.length;
    lines.forEach(function (ln, i) { if (/^Solving report/.test(ln)) tableEnd = i; });

    while (el.firstChild) el.removeChild(el.firstChild);
    el.classList.add('is-live');
    ui.el('p', { class: 'mip-w-title' }, el, el.getAttribute('data-title') || 'A real solver log, part by part');
    ui.el('p', { class: 'mip-w-sub' }, el, 'This is exactly what HiGHS printed while solving a model with 600 yes-or-no variables. Choose a topic to see where it is and what it means.');
    var topics = ui.el('div', { class: 'mip-w-controls', role: 'group', 'aria-label': 'Topics' }, el);
    var pre = ui.el('pre', { class: 'mip-log', tabindex: '0', 'aria-label': 'Solver log' }, el);
    var status = ui.el('p', { class: 'mip-w-status', role: 'status', 'aria-live': 'polite' }, el, 'Choose a topic above.');
    var buttons = [];

    function colRange(topic) {
      if (!topic.column || header < 0) return null;
      var h = lines[header];
      var a = h.indexOf(topic.column[0]);
      var b = topic.column[1] === null ? h.length + 40 : h.indexOf(topic.column[1]);
      if (topic.id === 'src') return [0, a + 4];
      if (topic.id === 'gap') { a = h.indexOf('Gap') - 8; b = h.indexOf('Gap') + 4; }
      if (topic.id === 'sol') { a = h.indexOf('BestSol'); b = h.indexOf('Gap') - 9; }
      if (topic.id === 'bound') { a = h.indexOf('BestBound'); b = h.indexOf('BestSol') - 1; }
      if (topic.id === 'cuts') { a = h.indexOf('Cuts') - 3; b = h.indexOf('Confl.') - 1; }
      if (topic.id === 'nodes') { a = h.indexOf('Proc.') - 2; b = h.indexOf('|') - 1; }
      if (topic.id === 'time') { a = h.indexOf('Time') - 4; }
      return [Math.max(0, a), b];
    }

    function paint(topic) {
      while (pre.firstChild) pre.removeChild(pre.firstChild);
      var range = topic ? colRange(topic) : null;
      var first = null;
      lines.forEach(function (ln, i) {
        var row = ui.el('span', null, pre);
        var inTable = header >= 0 && i >= header && i < tableEnd && !/restarting|Model after restart/.test(ln);
        var whole = topic && topic.lines && topic.lines.test(ln);
        if (topic && range && inTable) {
          var a = Math.min(range[0], ln.length);
          var b = Math.min(range[1], ln.length);
          row.appendChild(document.createTextNode(ln.slice(0, a)));
          if (b > a) { ui.el('span', { class: 'is-hot' }, row, ln.slice(a, b)); if (first === null) first = row; }
          row.appendChild(document.createTextNode(ln.slice(b)));
        } else if (whole) {
          ui.el('span', { class: 'is-hot' }, row, ln);
          if (first === null) first = row;
        } else {
          row.appendChild(document.createTextNode(ln));
        }
        pre.appendChild(document.createTextNode('\n'));
      });
      if (first && first.scrollIntoView && pre.scrollHeight > pre.clientHeight) {
        pre.scrollTop = Math.max(0, first.offsetTop - pre.offsetTop - 40);
      }
    }

    TOPICS.forEach(function (topic) {
      var b = ui.el('button', { type: 'button', class: 'mip-btn', 'aria-pressed': 'false' }, topics, topic.label);
      b.addEventListener('click', function () {
        buttons.forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', 'true');
        paint(topic);
        status.textContent = topic.label + '. ' + topic.text;
      });
      buttons.push(b);
    });
    paint(null);
  };
})();
