/* =================================================================================================
   test_site_tools.js — the arithmetic behind the menu, the theme switch and the scroll-up button
   =================================================================================================
   USAGE   node 90_support/tests/test_site_tools.js        (from the course folder)
   WHAT    90_support/assets/js/site-tools.js adds three things to every page: the Course map menu
           in the top bar (parts, then their modules), a labelled theme switch in the footer, and a
           button back to the top. It keeps its decisions in plain functions with no page code in
           them; this file checks those functions, partly against the course's own module list
   ================================================================================================= */
'use strict';
global.window = { MIP: {} };
require('../assets/js/course-data.js');
try { require('../assets/js/site-tools.js'); } catch (e) { /* the checks below report it */ }
const DATA = global.window.MIP_DATA;
const T = global.window.MIP.siteTools || {};

let failed = 0;
let count = 0;
function check(name, ok) { count += 1; if (!ok) { failed += 1; console.log('FAIL  ' + name); } }
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function run(name, fn) { try { return fn(); } catch (e) { check(name + ' (threw: ' + e.message + ')', false); return undefined; } }

// ---- module codes: the same as on the course map (R: toupper(id)) -----------------------------------
check('the script loads and offers its helpers', typeof T.moduleCode === 'function' && typeof T.menuModel === 'function');
run('codes', function () {
  check('module code: a1 is A1', T.moduleCode('a1') === 'A1');
  check('module code: b16 is B16', T.moduleCode('b16') === 'B16');
  check('module code: c0 is C0', T.moduleCode('c0') === 'C0');
});

// ---- the menu: parts in course order, each with its ready modules, links from the site root ---------
run('menu', function () {
  const toy = {
    parts: [{ id: 'a', title: 'Orientation' }, { id: 'b', title: 'Theory' }],
    modules: [
      { id: 'a1', part: 'a', title: 'Predicting versus deciding', href: '01_orientation/a01-x.html', status: 'ready' },
      { id: 'b1', part: 'b', title: 'Anatomy of a model', href: '02_theory/b01-x.html', status: 'ready' },
      { id: 'b2', part: 'b', title: 'Not yet', href: '02_theory/b02-x.html', status: 'coming' },
      { id: 'a2', part: 'a', title: 'Pros and cons', href: '01_orientation/a02-x.html', status: 'ready' }
    ]
  };
  const m = T.menuModel(toy, '../');
  check('menu: two parts, in the order of the course data', same(m.map(function (p) { return p.id; }), ['a', 'b']));
  check('menu: a part shows its letter and its title', m[0].letter === 'A' && m[0].title === 'Orientation');
  check('menu: modules keep the order of the course data within their part',
    same(m[0].modules.map(function (x) { return x.code; }), ['A1', 'A2']));
  check('menu: a module that is not ready yet is left out', same(m[1].modules.map(function (x) { return x.id; }), ['b1']));
  check('menu: every link starts from the site root the page found (MIP.base)', m[0].modules[0].href === '../01_orientation/a01-x.html');
  check('menu: a module keeps its title', m[1].modules[0].title === 'Anatomy of a model');
  check('menu: no course data gives an empty menu, not an error', same(T.menuModel({ parts: [], modules: [] }, './'), []));

  const real = T.menuModel(DATA, './');
  const counts = real.map(function (p) { return p.letter + p.modules.length; }).join(' ');
  const ready = DATA.modules.filter(function (x) { return x.status === 'ready'; }).length;
  check('menu from the course data: five parts, A to E', same(real.map(function (p) { return p.letter; }), ['A', 'B', 'C', 'D', 'E']));
  check('menu from the course data: every ready module appears once (' + ready + ')',
    real.reduce(function (n, p) { return n + p.modules.length; }, 0) === ready);
  check('menu from the course data: A5 B16 C17 D10 E7 (was ' + counts + ')', counts === 'A5 B16 C17 D10 E7');
});

// ---- the page the reader is on --------------------------------------------------------------------
run('current', function () {
  const mods = T.menuModel(DATA, './').reduce(function (all, p) { return all.concat(p.modules); }, []);
  check('current module: found from the address on the public site',
    T.currentModuleId(mods, '/WhatIsMIP/02_theory/b16-reinforcement-learning.html') === 'b16');
  check('current module: found from the address on the local preview',
    T.currentModuleId(mods, '/docs/01_orientation/a01-predicting-vs-deciding.html') === 'a1');
  check('current module: none on the course map', T.currentModuleId(mods, '/WhatIsMIP/index.html') === null);
  check('current module: none on the site root', T.currentModuleId(mods, '/WhatIsMIP/') === null);
  check('current module: none on a shelf page', T.currentModuleId(mods, '/WhatIsMIP/06_shelf/01-glossary.html') === null);
});

// ---- the button back to the top ------------------------------------------------------------------
run('top', function () {
  check('scroll-up button: hidden at the top of the page', T.showTop(0, 900) === false);
  check('scroll-up button: still hidden after exactly one screen', T.showTop(900, 900) === false);
  check('scroll-up button: shown once the reader is more than one screen down', T.showTop(901, 900) === true);
  check('scroll-up button: no lift while the footer is below the window', T.footerLift(1500, 900) === 0);
  check('scroll-up button: no lift when the footer starts exactly at the bottom edge', T.footerLift(900, 900) === 0);
  check('scroll-up button: rises by as much footer as is in view', T.footerLift(700, 900) === 200);
});

// ---- where the keyboard lands after the button: the first heading that is drawn. The course map
// hides Quarto's title block, because its hero carries the page title itself; focus cannot go to a
// hidden heading (it stays on the button that has scrolled away) ---------------------------------
run('focus heading', function () {
  function node(name, drawn) { return { name: name, getClientRects: function () { return drawn ? [{}] : []; } }; }
  var hidden = node('title block', false), hero = node('hero', true), later = node('later', true);
  check('scroll-up button: skips a hidden heading for the first one drawn', T.firstDrawn([hidden, hero, later]) === hero);
  check('scroll-up button: takes the first heading when all are drawn', T.firstDrawn([hero, later]) === hero);
  check('scroll-up button: no heading when none is drawn (the page itself takes focus)', T.firstDrawn([hidden]) === null);
  check('scroll-up button: no heading on a page without one', T.firstDrawn([]) === null);
});

// ---- the theme switch ----------------------------------------------------------------------------
run('theme', function () {
  check('theme: dark when the page carries quarto-dark', T.schemeOf('nav-fixed quarto-dark') === 'dark');
  check('theme: light when the page carries quarto-light', T.schemeOf('quarto-light nav-fixed') === 'light');
  check('theme: unknown before Quarto has set either', T.schemeOf('nav-fixed') === null);
  check('theme: a class that merely contains the word does not count', T.schemeOf('not-quarto-darkish') === null);
  const b = T.themeButtons('light');
  check('theme switch: two buttons, labelled Dark and Light', same(b.map(function (x) { return x.label; }), ['Dark', 'Light']));
  check('theme switch: only the theme in use is pressed', b[0].pressed === false && b[1].pressed === true);
  check('theme switch: neither is pressed while the theme is unknown',
    T.themeButtons(null).every(function (x) { return x.pressed === false; }));
});

// ---- the menu and a scrolling page: on a wide screen it floats over the page and closes rather than
// ride along; in the folded phone bar it is part of the bar's list, and a swipe past the end of that
// list scrolls the page behind, which must not shut it (found on 15 Dec 2026 with a wheel test)
run('scroll-close', function () {
  check('menu: on a wide screen, a page scroll of more than 48 pixels closes it', T.closesOnScroll(49, true) === true);
  check('menu: on a wide screen, scrolling back up more than 48 pixels closes it too', T.closesOnScroll(-49, true) === true);
  check('menu: on a wide screen, a scroll of 48 pixels or less leaves it open', T.closesOnScroll(48, true) === false);
  check('menu: in the folded phone bar, even a long page scroll leaves it open', T.closesOnScroll(500, false) === false);
});

// ---- the course map box: as tall as part A, so it ends just under A5; the rest is reached with its
// own scroll bar. It opens at the top and never scrolls itself (15 Dec 2026) ---------------------
run('preview height', function () {
  check('map box: ends just under the last row of part A, with room for its bottom edge', T.previewHeight(900, 400, 0, 1) === 501);
  check('map box: the same height when the box has been scrolled', T.previewHeight(800, 400, 100, 1) === 501);
  check('map box: rounded up, so the last row is never cut by part of a pixel', T.previewHeight(900.2, 400, 0, 1) === 502);
});

console.log(failed === 0 ? 'all ' + count + ' site tool tests passed' : failed + ' of ' + count + ' site tool tests FAILED');
process.exit(failed === 0 ? 0 : 1);
