/* =================================================================================================
   course.js — what every page does once it has loaded
   =================================================================================================
   1. module pages: the header strip (B2, part, time) and the "Mark as done" button
   2. glossary terms: the definition pop-up (hover, keyboard focus, or tap)
   3. self-checks: instant feedback
   4. interactive figures: load each figure's script on demand; keep the fallback text if it fails
   5. the dashboard: ticks, progress bar, "next up"
   Progress is stored in this browser only (localStorage). Nothing is sent anywhere.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP = window.MIP || {};
  var DATA = window.MIP_DATA || { modules: [], parts: [], glossary: {}, lookup: {}, instances: {} };
  var base = MIP.base || './';
  var ui = MIP.ui;
  MIP.widgets = MIP.widgets || {};
  MIP.data = DATA;

  // ==== progress store ===========================================================================

  var KEY = 'mip-course:v1:done';
  var memory = [];
  var canStore = true;
  function readDone() {
    try {
      var raw = window.localStorage.getItem(KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { canStore = false; return memory; }
  }
  function writeDone(list) {
    memory = list;
    try { window.localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { canStore = false; }
  }
  function readyModules() { return DATA.modules.filter(function (m) { return m.status === 'ready'; }); }
  function partOf(m) { return DATA.parts.filter(function (p) { return p.id === m.part; })[0]; }

  function currentModule() {
    var path = decodeURIComponent(window.location.pathname).replace(/\\/g, '/');
    return DATA.modules.filter(function (m) { return m.href && path.slice(-(m.href.length + 1)) === '/' + m.href; })[0] || null;
  }

  // ==== 1. module pages ==========================================================================

  function setUpModulePage() {
    var mod = currentModule();
    if (!mod) return;
    var part = partOf(mod);
    var title = document.querySelector('#title-block-header h1.title');
    if (title && part) {
      var strip = ui.el('div', { class: 'mip-sheet' });
      ui.el('span', { class: 'mip-sheet-code' }, strip, mod.id.toUpperCase());
      ui.el('span', { class: 'mip-sheet-item' }, strip, 'Part ' + part.id.toUpperCase() + ', ' + part.title);
      if (mod.minutes) ui.el('span', { class: 'mip-sheet-item' }, strip, 'About ' + mod.minutes + ' minutes');
      title.parentNode.insertBefore(strip, title);
    }

    var main = document.querySelector('main.content') || document.querySelector('main');
    if (!main) return;
    var box = ui.el('div', { class: 'mip-done' });
    var btn = ui.el('button', { type: 'button', class: 'mip-btn', 'aria-pressed': 'false' }, box, 'Mark as done');
    var note = ui.el('span', { class: 'mip-done-note' }, box, '');
    function paint() {
      var done = readDone().indexOf(mod.id) >= 0;
      btn.setAttribute('aria-pressed', done ? 'true' : 'false');
      btn.textContent = done ? 'Marked as done' : 'Mark as done';
      note.textContent = !canStore
        ? 'This browser is blocking storage, so progress will not be remembered.'
        : (done ? 'Select again to undo. Saved in this browser only.' : 'Saved in this browser only.');
    }
    btn.addEventListener('click', function () {
      var list = readDone().slice();
      var at = list.indexOf(mod.id);
      if (at >= 0) list.splice(at, 1); else list.push(mod.id);
      writeDone(list);
      paint();
    });
    paint();
    var nav = main.querySelector('nav.page-navigation');
    if (nav) main.insertBefore(box, nav); else main.appendChild(box);
  }

  // ==== 2. glossary pop-ups ======================================================================

  function normTerm(s) { return String(s).toLowerCase().replace(/\s+/g, ' ').trim(); }

  function setUpGlossary() {
    var terms = document.querySelectorAll('span.g');
    if (terms.length === 0) return;
    var tip = ui.el('div', { class: 'mip-tip', role: 'tooltip', id: 'mip-tip', hidden: true }, document.body);
    var owner = null;
    var pinned = false;
    var hideTimer = null;

    function place(target) {
      var r = target.getBoundingClientRect();
      tip.style.left = '0px';
      tip.style.top = '0px';
      var tw = tip.offsetWidth;
      var th = tip.offsetHeight;
      var left = Math.min(Math.max(8, r.left), document.documentElement.clientWidth - tw - 8);
      var below = r.bottom + 8;
      var top = (below + th > window.innerHeight && r.top - th - 8 > 0) ? r.top - th - 8 : below;
      tip.style.left = (left + window.scrollX) + 'px';
      tip.style.top = (top + window.scrollY) + 'px';
    }
    function show(target) {
      var key = target.getAttribute('data-k') || DATA.lookup[normTerm(target.textContent)];
      var entry = DATA.glossary[key];
      if (!entry) return;
      window.clearTimeout(hideTimer);
      while (tip.firstChild) tip.removeChild(tip.firstChild);
      ui.el('span', { class: 'mip-tip-term' }, tip, entry.term);
      ui.el('span', null, tip, entry.plain);
      var links = ui.el('span', { class: 'mip-tip-links' }, tip);
      ui.el('a', { href: base + '06_shelf/01-glossary.html#g-' + key }, links, 'Open in the glossary');
      // software and websites carry their own address (the `link` field in
      // 90_support/data/glossary.yml)
      if (entry.link) ui.el('a', { href: entry.link, target: '_blank', rel: 'noopener' }, links, 'Its website');
      tip.hidden = false;
      owner = target;
      target.setAttribute('aria-describedby', 'mip-tip');
      place(target);
    }
    function hide() {
      tip.hidden = true;
      pinned = false;
      if (owner) owner.removeAttribute('aria-describedby');
      owner = null;
    }
    function hideSoon() { window.clearTimeout(hideTimer); hideTimer = window.setTimeout(function () { if (!pinned) hide(); }, 180); }

    Array.prototype.forEach.call(terms, function (t) {
      t.setAttribute('tabindex', '0');
      t.addEventListener('mouseenter', function () { if (!pinned) show(t); });
      t.addEventListener('mouseleave', hideSoon);
      t.addEventListener('focus', function () { if (!pinned) show(t); });
      t.addEventListener('blur', hideSoon);
      t.addEventListener('click', function (evt) {
        evt.stopPropagation();
        if (pinned && owner === t) { hide(); return; }
        show(t);
        pinned = true;
      });
      t.addEventListener('keydown', function (evt) {
        if (evt.key === 'Enter' || evt.key === ' ') { evt.preventDefault(); t.click(); }
      });
    });
    tip.addEventListener('mouseenter', function () { window.clearTimeout(hideTimer); });
    tip.addEventListener('mouseleave', hideSoon);
    tip.addEventListener('click', function (evt) { evt.stopPropagation(); });
    document.addEventListener('click', function () { if (!tip.hidden) hide(); });
    document.addEventListener('keydown', function (evt) { if (evt.key === 'Escape' && !tip.hidden) hide(); });
    window.addEventListener('resize', function () { if (owner) place(owner); });
  }

  function setUpGlossaryPage() {
    var input = document.getElementById('mip-glossary-filter');
    if (!input) return;
    var count = document.getElementById('mip-glossary-count');
    input.addEventListener('input', function () {
      var q = normTerm(input.value);
      var shown = 0;
      Array.prototype.forEach.call(document.querySelectorAll('.mip-glossary dt'), function (dt) {
        var dd = dt.nextElementSibling;
        var hit = q === '' || normTerm(dt.textContent + ' ' + (dd ? dd.textContent : '')).indexOf(q) >= 0;
        dt.hidden = !hit;
        if (dd) dd.hidden = !hit;
        if (hit) shown += 1;
      });
      Array.prototype.forEach.call(document.querySelectorAll('.mip-glossary section, .mip-glossary .level2'), function (sec) {
        var any = Array.prototype.some.call(sec.querySelectorAll('dt'), function (dt) { return !dt.hidden; });
        sec.hidden = !any && sec.querySelectorAll('dt').length > 0;
      });
      if (count) count.textContent = q === '' ? '' : shown + (shown === 1 ? ' term matches' : ' terms match');
    });
  }

  // ==== 3. self-checks ===========================================================================

  function setUpQuizzes() {
    Array.prototype.forEach.call(document.querySelectorAll('div.quiz'), function (quiz) {
      var items = quiz.querySelectorAll('li');
      if (items.length === 0) return;
      quiz.classList.add('is-live');
      var feedback = ui.el('p', { class: 'quiz-feedback', role: 'status', 'aria-live': 'polite' }, quiz, '');
      var solved = false;
      Array.prototype.forEach.call(items, function (li) {
        var span = li.querySelector('span.ok, span.no');
        if (!span) return;
        var right = span.classList.contains('ok');
        var why = span.getAttribute('data-why') || '';
        var b = ui.el('button', { type: 'button', class: 'quiz-option' });
        while (span.firstChild) b.appendChild(span.firstChild);
        while (li.firstChild) li.removeChild(li.firstChild);
        li.appendChild(b);
        b.addEventListener('click', function () {
          if (solved) return;
          b.classList.add(right ? 'is-right' : 'is-wrong');
          feedback.textContent = (right ? 'Yes. ' : 'Not quite. ') + why;
          if (right) {
            solved = true;
            Array.prototype.forEach.call(quiz.querySelectorAll('.quiz-option'), function (o) { o.disabled = true; });
          }
        });
      });
    });
  }

  // ==== 4. interactive figures ===================================================================

  var loading = {};

  function startFigure(el) {
    var name = el.getAttribute('data-widget');
    if (el.__mipStarted) return;
    el.__mipStarted = true;
    var options = {};
    Array.prototype.forEach.call(el.attributes, function (a) {
      if (a.name.indexOf('data-') === 0) options[a.name.slice(5)] = a.value;
    });
    var source = el.getAttribute('data-source');
    if (source) {
      var holder = document.getElementById(source);
      if (holder) { try { options.payload = JSON.parse(holder.textContent); } catch (e) { options.payload = null; } }
    }
    var fallback = el.innerHTML;
    try {
      MIP.widgets[name](el, options);
    } catch (err) {
      el.innerHTML = fallback;
      el.classList.remove('is-live');
      el.classList.add('is-unavailable');
      if (window.console) window.console.error('Figure "' + name + '" could not start:', err);
    }
  }

  function setUpFigures() {
    Array.prototype.forEach.call(document.querySelectorAll('.mip-widget[data-widget], .mip-standalone[data-widget]'), function (el) {
      var name = el.getAttribute('data-widget');
      if (MIP.widgets[name]) { startFigure(el); return; }
      if (!loading[name]) {
        loading[name] = [];
        var s = document.createElement('script');
        s.src = base + '90_support/assets/js/widgets/' + name + '.js';
        s.onload = function () {
          loading[name].forEach(function (e) {
            if (MIP.widgets[name]) startFigure(e); else e.classList.add('is-unavailable');
          });
        };
        s.onerror = function () {
          loading[name].forEach(function (e) { e.classList.add('is-unavailable'); });
        };
        document.body.appendChild(s);
      }
      loading[name].push(el);
    });
  }

  // ==== 5. dashboard =============================================================================

  function setUpDashboard() {
    var index = document.querySelector('.mip-index');
    if (!index) return;
    var done = readDone();
    var ready = readyModules();
    var doneReady = ready.filter(function (m) { return done.indexOf(m.id) >= 0; });
    var next = ready.filter(function (m) { return done.indexOf(m.id) < 0; })[0] || null;

    Array.prototype.forEach.call(index.querySelectorAll('.mip-row[data-module]'), function (row) {
      var id = row.getAttribute('data-module');
      if (done.indexOf(id) >= 0) {
        row.classList.add('is-done');
        var code = row.querySelector('.mip-row-code');
        if (code) code.setAttribute('aria-label', id.toUpperCase() + ', done');
      }
      if (next && next.id === id) row.classList.add('is-next');
    });

    var label = document.querySelector('.mip-progress-label');
    var fill = document.querySelector('.mip-progress-fill');
    var track = document.querySelector('.mip-progress-track');
    if (label) label.textContent = doneReady.length + ' of ' + ready.length + ' available modules done';
    if (fill) fill.style.width = (ready.length ? 100 * doneReady.length / ready.length : 0) + '%';
    if (track) {
      track.setAttribute('aria-valuenow', String(doneReady.length));
      track.setAttribute('aria-valuemax', String(ready.length));
    }
    var cta = document.querySelector('.mip-next-link');
    if (cta) {
      if (next) {
        cta.textContent = (doneReady.length === 0 ? 'Start with ' : 'Continue with ') + next.id.toUpperCase() + ': ' + next.title;
        cta.setAttribute('href', next.href);
      } else {
        var all = (window.MIP_DATA && window.MIP_DATA.modules) || [];
        var anyComing = all.some(function (m) { return m.status === 'coming'; });
        cta.textContent = anyComing ? 'All available modules done. See what is coming'
                                    : 'Every module done. See the reading paths, and ideas for what could come next';
        cta.setAttribute('href', '06_shelf/03-roadmap.html');
      }
    }
  }

  // ==== 6. "Hear it": read a phrase aloud ========================================================
  // Uses a voice that is already installed on the reader's computer. Voices that work by sending
  // the text to a server are never used, so nothing leaves the machine.

  function setUpSpeech() {
    var phrases = document.querySelectorAll('.say');
    if (phrases.length === 0) return;
    var synth = window.speechSynthesis;
    var notice = document.getElementById('mip-say-notice');

    function pickVoice() {
      if (!synth) return null;
      var voices = synth.getVoices().filter(function (v) { return /^en([-_]|$)/i.test(v.lang) && v.localService; });
      var order = ['en-AU', 'en-GB', 'en-NZ', 'en-IE', 'en-US'];
      for (var i = 0; i < order.length; i += 1) {
        for (var j = 0; j < voices.length; j += 1) {
          if (voices[j].lang.replace('_', '-') === order[i]) return voices[j];
        }
      }
      return voices[0] || null;
    }
    function speak(text) {
      var voice = pickVoice();
      if (!voice) return false;
      synth.cancel();
      var u = new window.SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = 0.88;
      synth.speak(u);
      return true;
    }
    Array.prototype.forEach.call(phrases, function (p) {
      var b = ui.el('button', { type: 'button', class: 'mip-say', 'aria-label': 'Hear it: ' + p.textContent }, null, 'Hear it');
      p.parentNode.insertBefore(b, p.nextSibling);
      b.addEventListener('click', function () {
        if (!speak(p.getAttribute('data-say') || p.textContent)) {
          b.disabled = true;
          if (notice) notice.hidden = false;
        }
      });
    });
    function check() {
      if (!notice) return;
      if (!synth || (synth.getVoices().length > 0 && !pickVoice())) notice.hidden = false;
    }
    if (synth && typeof synth.onvoiceschanged !== 'undefined') synth.onvoiceschanged = check;
    window.setTimeout(check, 1000);
  }

  // ==== go =======================================================================================

  function go() {
    [setUpModulePage, setUpGlossary, setUpGlossaryPage, setUpQuizzes, setUpDashboard, setUpFigures, setUpSpeech].forEach(function (fn) {
      try { fn(); } catch (err) { if (window.console) window.console.error(err); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
  else go();
})();
