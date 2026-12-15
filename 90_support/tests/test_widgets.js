/* =================================================================================================
   test_widgets.js — the arithmetic inside the interactive figures, checked from the command line
   =================================================================================================
   USAGE   node 90_support/tests/test_widgets.js        (from the course folder)
   WHAT    The figures for modules B9 to B12 and C1, C4, C5, C6, C7, C15 and C16 do a little arithmetic in the
           browser, and every figure places labels with the same rule. Each keeps that arithmetic in
           a plain function with no page code in it, and this file checks those functions against
           values worked out by hand, or by R, on the module pages. The C4 learning figure must
           reproduce every value stored by 90_support/R/simulations/c4_learning.R.
   ================================================================================================= */
'use strict';
global.window = { MIP: { widgets: {}, ui: {}, svg: {} } };
require('../assets/js/widgets/voi-table.js');
require('../assets/js/widgets/trigger-band.js');
require('../assets/js/widgets/kernel-map.js');
require('../assets/js/svgkit.js');                 // only its box arithmetic is used below
const MIP = global.window.MIP;

let failed = 0;
let count = 0;
function close(a, b) { return Math.abs(a - b) < 1e-9; }
function check(name, ok) { count += 1; if (!ok) { failed += 1; console.log('FAIL  ' + name); } }

// ---- C5: what is finding out worth? (two actions, two states) ------------------------------------
const evpi = MIP.voi.evpi;
let r = evpi({ lowGood: 80, lowPoor: 20, upland: 55 }, 0.5);        // the table on the page
check('C5 table: deciding now gives 55, by choosing the upland', close(r.now, 55) && r.nowAction === 'upland');
check('C5 table: finding out first gives 67.5', close(r.first, 67.5));
check('C5 table: finding out is worth 12.5', close(r.evpi, 12.5));
r = evpi({ lowGood: 80, lowPoor: 20, upland: 85 }, 0.5);            // "suppose the upland paid 85"
check('C5 upland at 85: finding out is worth nothing', close(r.evpi, 0) && r.nowAction === 'upland');
r = evpi({ lowGood: 70, lowPoor: 30, upland: 45 }, 0.5);            // the first self-check question
check('C5 quiz: worth 7.5, and deciding now picks the lowland', close(r.evpi, 7.5) && r.nowAction === 'lowland');
check('C5 certainty: worth nothing when the lowland is surely good', close(evpi({ lowGood: 80, lowPoor: 20, upland: 55 }, 1).evpi, 0));
check('C5 certainty: worth nothing when the lowland is surely poor', close(evpi({ lowGood: 80, lowPoor: 20, upland: 55 }, 0).evpi, 0));
let negative = false;
for (let p = 0; p <= 1.0001; p += 0.05) {
  for (let u = 0; u <= 100; u += 5) if (evpi({ lowGood: 80, lowPoor: 20, upland: u }, p).evpi < -1e-12) negative = true;
}
check('C5: the worth of finding out is never negative', !negative);

// ---- C4: the band of beliefs inside which a plan is kept -----------------------------------------
const band = MIP.band;
const rates = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const short = rates.map(function (v) { return Math.abs(v - 0.5) * 0.2; });   // 0 at 0.5, 0.02 at 0.4 and 0.6
let b = band.limits(rates, short, 0.02);
check('C4 band: tolerance 0.02 keeps the plan from 0.4 to 0.6', close(b[0], 0.4) && close(b[1], 0.6));
b = band.limits(rates, short, 0.05);
check('C4 band: a looser tolerance gives a wider band', close(b[0], 0.3) && close(b[1], 0.7));
check('C4 band: nothing inside an impossible tolerance', band.limits(rates, short, -1) === null);
check('C4 shortfall: read off at a swept rate', close(band.at(rates, short, 0.7), 0.04));
check('C4 shortfall: interpolated between swept rates', close(band.at(rates, short, 0.75), 0.05));
check('C4 decision: inside the tolerance means keep', band.decide(0.019, 0.02) === 'keep' && band.decide(0.021, 0.02) === 'replan');

// ---- C1: adding effects up, with and without the cap ---------------------------------------------
const score = MIP.kernel.score;
// one coffee cell with 10 at risk; two restorable cells that each remove 0.35 of its damage; cap 0.5
const tiny = { atRisk: [10], cap: 0.5, effects: [[[0, 0.35]], [[0, 0.35]]] };
let k = score(tiny, [true, false]);
check('C1 one patch: 3.5 claimed and 3.5 delivered', close(k.claimed, 3.5) && close(k.delivered, 3.5));
k = score(tiny, [true, true]);
check('C1 two patches: 7 claimed, only 5 delivered because of the cap', close(k.claimed, 7) && close(k.delivered, 5));
check('C1 two patches: the share removed is held at the cap', close(k.share[0], 0.5));
k = score(tiny, [false, false]);
check('C1 nothing restored: nothing claimed or delivered', close(k.claimed, 0) && close(k.delivered, 0));

// ---- labels: a label goes to the first spot that touches no other label --------------------------
const firstClear = MIP.svg.firstClear;
check('labels: svgkit hands out firstClear()', typeof firstClear === 'function');
if (typeof firstClear === 'function') {
  const frame = { x: 0, y: 0, width: 300, height: 200 };
  const coffee = { x: 100, y: 40, width: 120, height: 14 };   // a label already drawn
  const spots = [{ x: 150, y: 44, width: 40, height: 14 },       // on top of it
    { x: 150, y: 70, width: 40, height: 14 },                    // clear, below it
    { x: 10, y: 10, width: 40, height: 14 }];
  check('labels: a spot on top of another label is passed over', firstClear(spots, [coffee], frame, 2) === 1);
  check('labels: the first spot is kept when it is clear', firstClear(spots.slice(1), [coffee], frame, 2) === 0);
  check('labels: a spot that runs out of the picture is passed over',
    firstClear([{ x: 280, y: 100, width: 40, height: 14 }, spots[2]], [], frame, 2) === 1);
  check('labels: a spot closer than the padding counts as touching',
    firstClear([{ x: 221, y: 40, width: 30, height: 14 }, spots[2]], [coffee], frame, 2) === 1);
  check('labels: with no clear spot and no choice, the only one is kept', firstClear([spots[0]], [coffee], frame, 2) === 0);
  // spots[0] covers 40 x 10 of the coffee label; this one only 20 x 10
  check('labels: with no clear spot, the one that covers least is used',
    firstClear([spots[0], { x: 200, y: 44, width: 40, height: 14 }], [coffee], frame, 2) === 1);
  check('labels: covering less does not excuse leaving the picture',
    firstClear([spots[0], { x: 200, y: 190, width: 40, height: 14 }, { x: 290, y: 44, width: 40, height: 14 }], [coffee, { x: 190, y: 185, width: 60, height: 20 }], frame, 2) === 0);
}

// ---- B9: expected benefit minus risk on the farm region --------------------------------------------
// maximise 7x + 6y - lambda * (x, y) S (x, y) over the B2 farm region. S: restoration steadier (sd 1.5)
// than agroforestry (sd 3), correlation 0.2. Hand-worked answers for each phase of the path.
try { require('../assets/js/widgets/qp-bowl.js'); } catch (e) { /* the check below reports it */ }
const qp = MIP.qp;
check('B9: qp-bowl.js hands out MIP.qp.best()', !!(qp && typeof qp.best === 'function'));
if (qp && typeof qp.best === 'function') {
  const farm = [[0, 0], [8, 0], [8, 4], [6, 8], [3, 9], [0, 9]];
  const mu = [7, 6];
  const S = [[2.25, 0.9], [0.9, 9]];
  const near = (p, q, tol) => Math.abs(p[0] - q[0]) < tol && Math.abs(p[1] - q[1]) < tol;
  let b0 = qp.best(farm, mu, S, 0);
  check('B9 no risk: the B2 corner (6, 8), worth 90', near(b0.point, [6, 8], 1e-9) && close(b0.value, 90) && b0.where === 'corner');
  const xb = (684 - 5 / 0.03) / 69.3;   // on the budget edge 4x + 2y = 40
  b0 = qp.best(farm, mu, S, 0.03);
  check('B9 lambda 0.03: slides along the budget edge', near(b0.point, [xb, 20 - 2 * xb], 1e-6) && b0.where === 'edge');
  b0 = qp.best(farm, mu, S, 0.05);
  check('B9 lambda 0.05: the corner (8, 4)', near(b0.point, [8, 4], 1e-9) && b0.where === 'corner');
  b0 = qp.best(farm, mu, S, 0.1);
  check('B9 lambda 0.1: down the restoration edge to y = 2.533', near(b0.point, [8, (60 - 14.4) / 18], 1e-6) && b0.where === 'edge');
  b0 = qp.best(farm, mu, S, 0.3);
  check('B9 lambda 0.3: inside the region, at the bowl\'s own top', near(b0.point, [57.6 / 19.44 / 0.6, 7.2 / 19.44 / 0.6], 1e-6) && b0.where === 'inside');
  // brute force: no plan on a fine grid of the region does better, and the best grid plan is close
  const inFarm = (x, y) => 4 * x + 2 * y <= 40 + 1e-9 && x + 3 * y <= 30 + 1e-9 && x <= 8 && y <= 9;
  const f = (lam, x, y) => 7 * x + 6 * y - lam * (2.25 * x * x + 1.8 * x * y + 9 * y * y);
  let agrees = true;
  [0.01, 0.025, 0.04, 0.08, 0.15, 0.25].forEach((lam) => {
    let top = -Infinity;
    for (let x = 0; x <= 8 + 1e-9; x += 0.02) for (let y = 0; y <= 9 + 1e-9; y += 0.02) if (inFarm(x, y)) top = Math.max(top, f(lam, x, y));
    const v = qp.best(farm, mu, S, lam).value;
    if (!(v >= top - 1e-9 && v - top < 0.05)) agrees = false;
  });
  check('B9 brute force: no plan on a 0.02 grid beats it, and the grid comes within 0.05', agrees);
  // money must be spent: the region is the budget segment from (6, 8) to (8, 4)
  const spendAll = [[6, 8], [8, 4]];
  check('B9 spend all, lambda 0.03: the same point on the budget line', near(qp.best(spendAll, mu, S, 0.03).point, [xb, 20 - 2 * xb], 1e-6));
  check('B9 spend all, lambda 0.1: stays at (8, 4) instead of doing less', near(qp.best(spendAll, mu, S, 0.1).point, [8, 4], 1e-9));
}

// ---- B10: two regions, one budget ------------------------------------------------------------------
// Region A: expected 10, spread 6. Region B: expected 7, spread 3. w = share of the effort in A.
try { require('../assets/js/widgets/portfolio-mix.js'); } catch (e) { /* the check below reports it */ }
const pf = MIP.portfolio;
check('B10: portfolio-mix.js hands out MIP.portfolio', !!(pf && typeof pf.bestWeight === 'function'));
if (pf && typeof pf.bestWeight === 'function') {
  const muAB = [10, 7];
  const sdAB = [6, 3];
  const half1 = pf.stats(0.5, muAB, sdAB, 1);
  check('B10 correlation 1: a half-and-half mix is as risky as the average of the two (4.5)', close(half1.sd, 4.5) && close(half1.mean, 8.5));
  const wNeg = pf.minVarWeight(sdAB, -1);
  check('B10 correlation -1: a third in A removes all risk', close(wNeg, 1 / 3) && pf.stats(wNeg, muAB, sdAB, -1).sd < 1e-6);
  const w02 = pf.minVarWeight(sdAB, 0.2);
  check('B10 correlation 0.2: the least risky mix is 1/7 in A, with risk 2.87, below B alone (3)',
    close(w02, 5.4 / 37.8) && Math.abs(pf.stats(w02, muAB, sdAB, 0.2).sd - 2.86855) < 1e-5);
  check('B10 no penalty for risk: everything in A, which pays more', close(pf.bestWeight(muAB, sdAB, 0.2, 0), 1));
  check('B10 penalty 0.1: 54% in A', close(pf.bestWeight(muAB, sdAB, 0.2, 0.1), 20.4 / 37.8));
  check('B10 a huge penalty: the least risky mix', Math.abs(pf.bestWeight(muAB, sdAB, 0.2, 1e6) - w02) < 1e-6);
  let seed = 11;                                   // a small seeded generator, so the 200 cases never change
  const r = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let ok = true;
  for (let i = 0; i < 200; i += 1) {
    const m2 = [2 + 10 * r(), 2 + 10 * r()];
    const s2 = [0.5 + 6 * r(), 0.5 + 6 * r()];
    const rh = -1 + 2 * r();
    const lam = 2 * r() * r();
    const fbest = (w) => pf.stats(w, m2, s2, rh).mean - lam * Math.pow(pf.stats(w, m2, s2, rh).sd, 2);
    let top = -Infinity;
    for (let w = 0; w <= 1.00001; w += 0.0005) top = Math.max(top, fbest(Math.min(1, w)));
    const got = fbest(pf.bestWeight(m2, s2, rh, lam));
    if (!(got >= top - 1e-9 && got - top < 1e-4)) ok = false;
  }
  check('B10 brute force: on 200 random cases no split on a 0.0005 grid beats it', ok);
}

// ---- B11: straight pieces for a curve ----------------------------------------------------------------
try { require('../assets/js/widgets/pieces-fill.js'); } catch (e) { /* the check below reports it */ }
const pc = MIP.pieces;
check('B11: pieces-fill.js hands out MIP.pieces', !!(pc && typeof pc.fill === 'function'));
if (pc && typeof pc.fill === 'function') {
  let sameForConcave = true;
  [1, 3, 6, 11].forEach((n) => {
    for (let a = 0; a <= 100; a += 2.5) {
      if (Math.abs(pc.fill('levels', n, a, false) - pc.fill('levels', n, a, true)) > 1e-9) sameForConcave = false;
    }
  });
  check('B11 levels off: filling the steepest pieces first is the same as filling in order', sameForConcave);
  const cheat = pc.fill('late', 8, 20, false);
  const fair = pc.fill('late', 8, 20, true);
  check('B11 kicks in late: without order the model claims more for 20 ha than in order', cheat > fair + 5);
  check('B11 kicks in late: and more than the true curve gives', cheat > pc.curve('late', 20) + 5);
  let atBreaks = true;
  for (let k = 0; k <= 8; k += 1) {
    const a = 100 * k / 8;
    if (Math.abs(pc.fill('late', 8, a, true) - pc.curve('late', a)) > 1e-9) atBreaks = false;
  }
  check('B11 in order, the pieces meet the curve at every break point', atBreaks);
  check('B11 more pieces, smaller gap (16 against 4)', pc.maxGap('levels', 16) < pc.maxGap('levels', 4) && pc.maxGap('late', 16) < pc.maxGap('late', 4));
}

// ---- B12: Bayesian optimisation ----------------------------------------------------------------------
try { require('../assets/js/widgets/bayes-opt.js'); } catch (e) { /* the check below reports it */ }
const bo = MIP.bayesopt;
check('B12: bayes-opt.js hands out MIP.bayesopt', !!(bo && typeof bo.posterior === 'function'));
if (bo && typeof bo.posterior === 'function') {
  const xs = [0.1, 0.5, 0.9];
  const ys = xs.map(bo.truth);
  const post = bo.posterior(xs, ys, [0.1, 0.5, 0.9, 0.3]);
  check('B12 the guess passes through the runs', [0, 1, 2].every((i) => Math.abs(post.mean[i] - ys[i]) < 1e-3));
  check('B12 and is almost certain there', [0, 1, 2].every((i) => post.sd[i] < 1e-2));
  check('B12 but uncertain between runs (x = 0.3)', post.sd[3] > 1);
  const grid = bo.grid();
  const pg = bo.posterior(xs, ys, grid);
  const best = Math.max.apply(null, ys);
  const ei = grid.map((x, i) => bo.ei(pg.mean[i], pg.sd[i], best, 0.01));
  check('B12 expected improvement is never negative', ei.every((v) => v >= 0));
  check('B12 and is (almost) nothing at a run already made', bo.ei(post.mean[1], post.sd[1], best, 0.01) < 1e-6);
  const run = bo.loop(xs, 10, 0.01);
  const trueMax = Math.max.apply(null, grid.map(bo.truth));
  check('B12 ten guided runs come within 1% of the true best', run.bestY >= 0.99 * trueMax);
  check('B12 and find the better of the two regimes (above 0.6)', run.bestX > 0.6);
}

// ---- C7: boundary length on a grid ------------------------------------------------------------------
// cells numbered from 0, column first then row, as make_landscape() numbers them from 1
try { require('../assets/js/widgets/clump-map.js'); } catch (e) { /* the check below reports it */ }
const cl = MIP.clump;
check('C7: clump-map.js hands out MIP.clump', !!(cl && typeof cl.boundary === 'function'));
if (cl && typeof cl.boundary === 'function') {
  check('C7 a 10 by 10 grid has 180 pairs of edge neighbours', cl.pairs(10).length === 180);
  check('C7 no cells: no boundary', cl.boundary([], 4) === 0);
  check('C7 one cell: 4 edges, the map edge included', cl.boundary([0], 4) === 4);
  check('C7 a 2 by 2 block: 8 edges', cl.boundary([0, 1, 4, 5], 4) === 8);
  check('C7 four scattered cells: 16 edges', cl.boundary([0, 6, 13, 11], 4) === 16);
  check('C7 a line of three: 8 edges', cl.boundary([4, 5, 6], 4) === 8);
  const sp = [[0], [0, 1], [1], [2]];
  const h = cl.held([1, 3], sp, [1, 1, 1]);
  check('C7 species held: counts and targets met', h.counts.join() === '1,1,1' && h.met === 3);
  check('C7 species held: a target of 2 not met by one site', cl.held([1], sp, [2, 1, 1]).met === 1);
}

// ---- C6: the optimizer's curse ---------------------------------------------------------------------
// True values ~ N(5, 1.5); each prediction adds an unbiased error. The plan picks the k highest.
try { require('../assets/js/widgets/curse-sim.js'); } catch (e) { /* the check below reports it */ }
const curse = MIP.curse;
check('C6: curse-sim.js hands out MIP.curse', !!(curse && typeof curse.average === 'function'));
if (curse && typeof curse.average === 'function') {
  const base = { n: 50, sd: 1, m: 5, tau: 1.5 };
  const d0 = curse.draw(Object.assign({}, base, { sd: 0, unequal: false, seed: 3 }));
  const o0 = curse.outcome(d0, 5, false, 5, 1.5);
  check('C6 no error: the plan delivers what it promises', close(o0.promised, o0.delivered));
  check('C6 unbiased errors: over all sites they average about zero',
    Math.abs(curse.average(Object.assign({}, base, { unequal: false, seed: 1 }), 5, false, 2000).meanError) < 0.02);
  const eq = curse.average(Object.assign({}, base, { unequal: false, seed: 1 }), 5, false, 3000);
  const eqS = curse.average(Object.assign({}, base, { unequal: false, seed: 1 }), 5, true, 3000);
  check('C6 equal errors: the picked sites disappoint, by more than 0.5 on average', eq.gap > 0.5);
  check('C6 equal errors: shrinking makes the promise honest (gap within 0.05 of zero)', Math.abs(eqS.gap) < 0.05);
  check('C6 equal errors: shrinking picks the same sites, so delivers the same', close(eq.delivered, eqS.delivered));
  let same = true;
  for (let s = 1; s <= 20; s += 1) {
    const d = curse.draw(Object.assign({}, base, { unequal: false, seed: s }));
    if (curse.outcome(d, 5, false, 5, 1.5).picked.join() !== curse.outcome(d, 5, true, 5, 1.5).picked.join()) same = false;
  }
  check('C6 equal errors: the same five sites in every one of 20 draws', same);
  const un = curse.average(Object.assign({}, base, { unequal: true, seed: 1 }), 5, false, 3000);
  const unS = curse.average(Object.assign({}, base, { unequal: true, seed: 1 }), 5, true, 3000);
  check('C6 uneven errors: shrinking picks better sites (delivers more by over 0.05)', unS.delivered - un.delivered > 0.05);
  check('C6 uneven errors: and its promise is honest too (gap within 0.05 of zero)', Math.abs(unS.gap) < 0.05);
  // the cut-off line stops just under the "promise = truth" label instead of running through it
  const tag = { x: 315, y: 17, width: 87, height: 16 };
  check('C6 cut line: stops 4 px under a label it would cross', typeof curse.lineTop === 'function' && curse.lineTop(317, 14, tag, 4) === 37);
  check('C6 cut line: runs to the top when the label is elsewhere', typeof curse.lineTop === 'function' && curse.lineTop(250, 14, tag, 4) === 14);
  check('C6 cut line: runs to the top when the label could not be measured', typeof curse.lineTop === 'function' && curse.lineTop(317, 14, null, 4) === 14);
}

// ---- C4: what learning is worth, computed exactly (must equal 90_support/R/simulations/c4_learning.R) ----
try { require('../assets/js/widgets/learning-value.js'); } catch (e) { /* the check below reports it */ }
const learn = MIP.learning;
check('C4 learning: learning-value.js hands out MIP.learning', !!(learn && typeof learn.values === 'function'));
if (learn && typeof learn.values === 'function') {
  const fs = require('fs');
  const path = require('path');
  const lines = fs.readFileSync(path.join(__dirname, '..', 'data', 'sim', 'c4_learning.csv'), 'utf8').trim().split(/\r?\n/);
  const head = lines.shift().split(',').map(function (s) { return s.replace(/"/g, ''); });
  const at = function (cells, name) { return Number(cells[head.indexOf(name)]); };
  let worst = 0;
  let splitsAgree = true;
  lines.forEach(function (line) {
    const c = line.split(',').map(function (s) { return s.replace(/"/g, ''); });
    const up = [at(c, 'upland_established'), at(c, 'upland_tried') - at(c, 'upland_established')];
    const low = [at(c, 'lowland_established'), at(c, 'lowland_tried') - at(c, 'lowland_established')];
    const v = learn.values(up, low, at(c, 'sites_per_year'), at(c, 'years'));
    worst = Math.max(worst, Math.abs(v.resolve - at(c, 'resolve')), Math.abs(v.trial - at(c, 'trial')), Math.abs(v.best - at(c, 'best')));
    if (v.firstLowland !== at(c, 'first_lowland')) splitsAgree = false;
  });
  check('C4 learning: all 30 stored R values reproduced within 1e-9', lines.length === 30 && worst < 1e-9);
  check('C4 learning: the best first-year split equals R\'s in every row', splitsAgree);
  check('C4 learning: one year, nothing to learn for: best = re-solve = 4 x 0.7', close(learn.values([14, 6], [2, 2], 4, 1).best, 2.8));
  const curve = typeof learn.curve === 'function' ? learn.curve([7, 3], [1, 1], 4, 10) : null;
  check('C4 learning: the curve gives one row per programme length, and the best never loses',
    !!curve && curve.length === 10 && curve.every(function (r) { return r.best >= r.resolve - 1e-12 && r.best >= r.trial - 1e-12; }));
}

// ---- C11: which family of method? One table, 90_support/data/methods.yml, read through course-data.js ----
// The cases are A2's table "When not to use it", row by row, so the chooser cannot contradict it.
try { require('../assets/js/course-data.js'); } catch (e) { /* the check below reports it */ }
try { require('../assets/js/widgets/method-chooser.js'); } catch (e) { /* the check below reports it */ }
const chooser = MIP.chooser;
const methods = global.window.MIP_DATA && global.window.MIP_DATA.methods;
check('C11: method-chooser.js hands out MIP.chooser, and course-data.js carries the methods table',
  !!(chooser && typeof chooser.evaluate === 'function' && methods && methods.families));
if (chooser && typeof chooser.evaluate === 'function' && methods && methods.families) {
  const start = chooser.defaults(methods);
  const run = function (changes) { return chooser.evaluate(methods, Object.assign({}, start, changes)); };
  const has = function (r, key) { return r.families.some(function (f) { return f.key === key; }); };
  let r = run({});
  check('C11 starting answers: MIP is the right core and nothing else is suggested', r.level === 'core' && r.families.length === 0);
  r = run({ decision: 'describe' });
  check('C11 A2 row 1: no decision yet -> a predictive model first; MIP not needed', r.level === 'not-needed' && has(r, 'predictive'));
  r = run({ plans: 'few' });
  check('C11 A2 row 2: a handful of plans -> compare them directly; MIP not needed', r.level === 'not-needed' && has(r, 'compare'));
  r = run({ framed: 'unclear' });
  check('C11 A2 row 3: no goal or limits yet -> frame the problem; MIP not yet', r.level === 'not-yet' && has(r, 'framing'));
  r = run({ scale: 'one', time: 'learn' });
  check('C11 A2 row 4: one system managed as you learn -> dynamic programming, not re-solving a MIP',
    r.level === 'not-needed' && has(r, 'sequence') && !has(r, 'resolve'));
  r = run({ outcome: 'simulation', shape: 'curved', proof: 'enough' });
  check('C11 A2 row 5: a non-linear simulation -> search it, or a heuristic; MIP only reshaped',
    r.level === 'reshaped' && has(r, 'simulator') && has(r, 'heuristic'));
  r = run({ output: 'ranking' });
  check('C11 A2 row 6: a fine-scale ranking of a whole region -> a ranking method', r.level === 'not-needed' && has(r, 'ranking'));
  r = run({ data: 'rough' });
  check('C11 A2 row 7: data too rough to tell plans apart -> a simple rule, then better data', r.level === 'not-needed' && has(r, 'simple'));
  r = run({ time: 'learn' });
  check('C11 C4: many places revised as you learn -> MIP stays the core, re-solved with a trigger, listed first',
    r.level === 'core-plus' && r.families.length > 0 && r.families[0].key === 'resolve' && has(r, 'sequence'));
  r = run({ futures: 'deep' });
  check('C11: deep uncertainty adds stress tests around the MIP rather than replacing it', r.level === 'core-plus' && has(r, 'robust'));
  r = run({ people: 'respond' });
  check('C11: people who respond add a behaviour model around the MIP', r.level === 'core-plus' && has(r, 'people'));
  r = run({ shape: 'curved' });
  check('C11: curved formulas -> straight pieces or constraint programming; MIP reshaped', r.level === 'reshaped' && has(r, 'pieces') && has(r, 'cp'));
  r = run({ decision: 'describe', plans: 'few', futures: 'deep' });
  check('C11: the most serious level wins, and every sentence that holds is kept', r.level === 'not-needed' && r.notes.length === 3);
  check('C11: every family shown says which answers brought it in', [run({ time: 'learn', futures: 'deep', people: 'respond' })]
    .every(function (x) { return x.families.every(function (f) { return f.reasons.length > 0; }); }));
  r = run({ scale: 'one' });
  check('C11: one site decided once, too many combinations to list -> still the right core, with a sentence of its own',
    r.level === 'core' && r.notes.length === 1);
  r = run({ proof: 'enough' });
  check('C11: good is good enough -> still the right core, with heuristic search worth a look',
    r.level === 'core' && has(r, 'heuristic'));
  r = run({ data: 'rough', proof: 'enough' });
  check('C11: rough data, no proof needed -> not needed here, with no advice on solvers and no heuristic search',
    r.level === 'not-needed' && r.notes.length === 1 && has(r, 'simple') && !has(r, 'heuristic'));
  // The figure must never contradict itself. Every changed answer brings a sentence of its own (so
  // the starting sentence, "Many places...", shows only for the starting answers), and a level below
  // "the right core" always comes with a family to look at. A sentence at level "core", and a trigger
  // marked while_mip, speak for using a MIP, so neither may show under a heading that sets the MIP
  // aside ("not needed here", "not yet"). All 4,096 combinations are checked.
  const qs = methods.questions;
  const aside = ['not-needed', 'not-yet'];
  const forMip = methods.standing.filter(function (s) { return s.level === 'core'; }).map(function (s) { return s.text; });
  const forMipReasons = [];
  methods.families.forEach(function (f) {
    (f.triggers || []).forEach(function (t) { if (t.while_mip) forMipReasons.push(t.reason); });
  });
  let quiet = [];
  let bare = [];
  let speaks = [];
  for (let mask = 1; mask < (1 << qs.length); mask++) {
    const changes = {};
    qs.forEach(function (q, i) { if (mask & (1 << i)) changes[q.id] = q.options[1].value; });
    const x = run(changes);
    const name = Object.keys(changes).join('+');
    if (x.notes.length === 0) quiet.push(name);
    if (x.level !== 'core' && x.families.length === 0) bare.push(name);
    if (aside.indexOf(x.level) >= 0 && (x.notes.some(function (n) { return forMip.indexOf(n) >= 0; }) ||
        x.families.some(function (f) { return f.reasons.some(function (t) { return forMipReasons.indexOf(t) >= 0; }); }))) speaks.push(name);
  }
  check('C11, all combinations of answers: every change brings a sentence' + (quiet.length ? ' (silent: ' + quiet.slice(0, 3).join(', ') + ')' : ''),
    quiet.length === 0);
  check('C11, all combinations of answers: a level below "the right core" always lists a family' + (bare.length ? ' (bare: ' + bare.slice(0, 3).join(', ') + ')' : ''),
    bare.length === 0);
  check('C11, all combinations of answers: under "not needed here" or "not yet" nothing speaks for the MIP' +
    (speaks.length ? ' (' + speaks.length + ', e.g. ' + speaks.slice(0, 2).join(', ') + ')' : ''),
    speaks.length === 0 && forMipReasons.length > 0);
  // The heading alone says how MIP stands. Sentences give advice that holds whichever level wins, so
  // none may claim a level: "Still the core" under "Not needed here" would contradict it.
  const claims = methods.standing.filter(function (s) { return /\bcore\b/i.test(s.text); });
  check('C11: no sentence claims a level of its own' + (claims.length ? ' (' + claims.length + ' do)' : ''), claims.length === 0);
}

// ---- D3: the toy coffee landscape, scored in the browser (must equal 90_support/R/coffee.R's coffee_score) ----
try { require('../assets/js/widgets/action-map.js'); } catch (e) { /* the check below reports it */ }
check('D3 action-map: loads and defines its scoring', !!(MIP.actionMap && MIP.actionMap.score));
if (MIP.actionMap) {
  const am = MIP.actionMap;
  const d3 = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'sim', 'd3_coffee.json'), 'utf8'));
  const d3data = {
    now: d3.plots.map(function (p) { return p.now; }), value: d3.plots.map(function (p) { return p.value; }),
    damage: d3.plots.map(function (p) { return p.damage; }),
    costShade: d3.plots.map(function (p) { return p.cost_shade == null ? 0 : p.cost_shade; }),
    costForest: d3.plots.map(function (p) { return p.cost_forest; }),
    effects: d3.effects, rules: d3.rules
  };
  ['best', 'cheaper'].forEach(function (key) {
    const s = am.score(d3data, d3.plans[key]);
    const r = d3.scores[key];
    check('D3 ' + key + ' plan: income, cost, loss removed and shade cost equal R\'s',
      close(s.income, r.income) && close(s.cost, r.cost) && close(s.saved, r.saved) && close(s.shadeLoss, r.shade_loss) && close(s.base, r.base));
    check('D3 ' + key + ' plan: equals the value the solver reported', close(s.income, d3.solver_values[key]));
  });
  const none = d3.plots.map(function () { return 'keep'; });
  const s0 = am.score(d3data, none);
  check('D3 nothing done: income equals R\'s, nothing removed, nothing spent',
    close(s0.income, d3.scores.nothing.income) && close(s0.saved, 0) && close(s0.cost, 0));
  // one coffee plot: shade, then forest; forest on a coffee plot ends its income and its own protection
  const i = d3.plots.findIndex(function (p) { return p.now === 'coffee'; });
  const o = d3.plots.findIndex(function (p) { return p.now === 'open'; });
  check('D3 cycle: coffee goes keep, shade, forest, keep', am.next('coffee', 'keep') === 'shade' && am.next('coffee', 'shade') === 'forest' && am.next('coffee', 'forest') === 'keep');
  check('D3 cycle: open land goes keep, forest, keep', am.next('open', 'keep') === 'forest' && am.next('open', 'forest') === 'keep');
  const forestPlan = none.slice(); forestPlan[i] = 'forest';
  const sf = am.score(d3data, forestPlan);
  check('D3 a coffee plot turned to forest earns nothing and has no share', close(sf.share[i], 0) && sf.base < s0.base);
  let threw = false;
  const wrong = none.slice(); wrong[o] = 'shade';
  try { am.score(d3data, wrong); } catch (e) { threw = true; }
  check('D3 shade on open land is refused', threw);
  // the cap: shade every coffee plot and restore every open one; no share may pass the cap
  const all = d3.plots.map(function (p) { return p.now === 'coffee' ? 'shade' : 'forest'; });
  const sa = am.score(d3data, all);
  check('D3 cap: no plot has more than half its loss removed, and some reach it',
    sa.share.every(function (v) { return v <= d3.rules.cap + 1e-12; }) && sa.share.some(function (v) { return close(v, d3.rules.cap); }));
}

// ---- C13: what a comparison of farms reports, with and without the confounder -------------------
try { require('../assets/js/widgets/confounding-dial.js'); } catch (e) { /* the check below reports it */ }
check('C13 confounding-dial: loads and defines its arithmetic', !!(MIP.confound && MIP.confound.slopes));
if (MIP.confound) {
  const sl = MIP.confound.slopes;
  const start = sl(-0.15, 0.10, -0.05, 0.15);                 // the page's settings
  check('C13 start: comparing farms reports -0.15 - 0.005/0.0325', close(start.naive, -0.15 - 0.005 / 0.0325));
  check('C13 start: about twice the true effect', start.ratio > 2 && start.ratio < 2.05);
  check('C13 adjusted for elevation: the true effect', close(start.adjusted, -0.15));
  check('C13 no tie from elevation to forest: no bias', close(sl(-0.15, 0, -0.05, 0.15).bias, 0));
  check('C13 elevation does not act on the borer: no bias', close(sl(-0.15, 0.1, 0, 0.15).bias, 0));
  check('C13 the bias grows as elevation explains more of the forest', sl(-0.15, 0.15, -0.05, 0.15).bias < start.bias && sl(-0.15, 0.10, -0.05, 0.25).bias > start.bias);
}

// ---- C8: sparing or sharing (must agree with HiGHS, 90_support/R/simulations/c8_spare_share.R) ----
try { require('../assets/js/widgets/spare-share.js'); } catch (e) { /* the check below reports it */ }
check('C8 spare-share: loads and defines its arithmetic', !!(MIP.spareShare && MIP.spareShare.allocate));
if (MIP.spareShare) {
  const ss = MIP.spareShare;
  const c8 = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'sim', 'c8_spare_share.json'), 'utf8'));
  let worst = 0; let bad = 0;
  c8.cases.forEach(function (k) {
    const a = ss.allocate(k.T, k.y, k.q, c8.b_int);
    if (!a) { bad += 1; return; }
    worst = Math.max(worst, Math.abs(a.wildlife - k.best));
    if (Math.abs(a.intensive + a.shared + a.natural - 1) > 1e-9 || a.intensive + k.y * a.shared < k.T - 1e-9) bad += 1;
  });
  check('C8: the best wildlife equals HiGHS in all ' + c8.cases.length + ' settings (worst gap ' + worst.toExponential(1) + ')', worst < 1e-9);
  check('C8: every best mix uses all the land and meets the target', bad === 0);
  const below = ss.allocate(0.6, 0.6, 0.2, 0.1);                  // under the line (0.46): pure sparing
  check('C8 below the line: sparing, 60% intensive and 40% natural', close(below.shared, 0) && close(below.intensive, 0.6) && close(below.natural, 0.4));
  const above = ss.allocate(0.6, 0.6, 0.7, 0.1);                  // above the line: all land shared
  check('C8 above the line: all of it wildlife-friendly farming', close(above.shared, 1) && close(above.wildlife, 0.7));
  check('C8 the line at a yield of 60%: 0.1 x 0.6 + 0.4 = 0.46', close(ss.line(0.6, 0.1), 0.46));
}

// ---- B13: plant now or replant later (must agree with HiGHS, 90_support/R/simulations/b13_two_stage.R) ----
try { require('../assets/js/widgets/two-stage.js'); } catch (e) { /* the check below reports it */ }
check('B13 two-stage: loads and defines its arithmetic', !!(MIP.twoStage && MIP.twoStage.solve));
if (MIP.twoStage) {
  const b13 = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'sim', 'b13_two_stage.json'), 'utf8'));
  let gapRp = 0, gapEev = 0, gapWs = 0, order = true;
  b13.cases.forEach(function (k) {
    const r = MIP.twoStage.solve(b13.D, b13.c1, k.c2, b13.s, k.p);
    gapRp = Math.max(gapRp, Math.abs(r.rp - k.rp)); gapEev = Math.max(gapEev, Math.abs(r.eev - k.eev)); gapWs = Math.max(gapWs, Math.abs(r.ws - k.ws));
    if (!(r.ws <= r.rp + 1e-9 && r.rp <= r.eev + 1e-9)) order = false;
  });
  check('B13: the stochastic solution costs what HiGHS found, in all ' + b13.cases.length + ' settings', gapRp < 1e-6);
  check('B13: the average-year plan and foresight cost what R computed', gapEev < 1e-9 && gapWs < 1e-9);
  check('B13: foresight <= stochastic plan <= average-year plan, always', order);
}

// ---- C14: a plan against one price (must agree with HiGHS, 90_support/R/simulations/c14_incentives.R) ----
try { require('../assets/js/widgets/incentive-plan.js'); } catch (e) { /* the check below reports it */ }
check('C14 incentive-plan: loads and defines its arithmetic', !!(MIP.incentives && MIP.incentives.plan));
if (MIP.incentives) {
  const c14 = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'sim', 'c14_incentives.json'), 'utf8'));
  let gapT = 0, gapP = 0, joinedOk = true, rentOk = true;
  c14.cases.forEach(function (k) {
    const r = MIP.incentives.plan(c14.cost, c14.habitat, k.budget);
    gapT = Math.max(gapT, Math.abs(r.targeted.habitat - k.targeted_habitat));
    gapP = Math.max(gapP, Math.abs(r.price.habitat - k.price_habitat));
    if (r.price.price !== k.price || r.price.joined.length !== k.price_joined || r.price.paid !== k.price_paid) joinedOk = false;
    if (r.price.rent < 0 || r.price.habitat > r.targeted.habitat + 1e-9) rentOk = false;
  });
  check('C14: the knapsack equals HiGHS at every budget (worst gap ' + gapT.toExponential(1) + ')', gapT < 1e-9);
  check('C14: the best single price, its farms and its bill equal R\'s', gapP < 1e-9 && joinedOk);
  check('C14: one price never beats knowing the costs, and never pays below them', rentOk);
}

// ---- C12: five re-planning rules in sixty worlds (must agree with 90_support/R/simulations/c12_summary.R) ----
try { require('../assets/js/widgets/rule-tester.js'); } catch (e) { /* the check below reports it */ }
check('C12 rule-tester: loads and defines its arithmetic', !!(MIP.ruleTester && MIP.ruleTester.summarise));
if (MIP.ruleTester) {
  const fsx = require('fs'), px = require('path');
  const lines12 = fsx.readFileSync(px.join(__dirname, '..', 'data', 'sim', 'c12_rules.csv'), 'utf8').trim().split(/\r?\n/);
  const head12 = lines12[0].split(',').map(function (h) { return h.replace(/"/g, ''); });
  const rows12 = lines12.slice(1).map(function (l) {
    const v = l.split(','); const o = {};
    head12.forEach(function (h, i) { const s = v[i].replace(/"/g, ''); o[h] = (h === 'rule') ? s : (s === 'NA' ? null : Number(s)); });
    return o;
  });
  const mine = MIP.ruleTester.summarise(rows12);
  const theirs = JSON.parse(fsx.readFileSync(px.join(__dirname, '..', 'data', 'sim', 'c12_summary.json'), 'utf8'));
  let worst12 = 0, found12 = 0;
  theirs.forEach(function (t) {
    const m = mine.filter(function (x) { return x.rule === t.rule && Math.abs(x.misread - t.misread) < 1e-9 && Math.abs(x.carried_out - t.carried_out) < 1e-9; })[0];
    if (!m) return;
    found12 += 1;
    worst12 = Math.max(worst12, Math.abs(m.mean_gain - t.mean_gain), Math.abs(m.se - t.se), Math.abs(m.worst_tenth - t.worst_tenth), Math.abs(m.replans - t.replans));
  });
  check('C12: all ' + theirs.length + ' rule-condition summaries found', found12 === theirs.length && mine.length === theirs.length);
  check('C12: gains, standard errors, worst tenths and re-plans equal R\'s (worst gap ' + worst12.toExponential(1) + ')', worst12 < 1e-9);
}

// ---- C9: the income-habitat frontier (must agree with 90_support/R/simulations/c9_frontier.R) ----
try { require('../assets/js/widgets/frontier.js'); } catch (e) { /* the check below reports it */ }
check('C9 frontier: loads and defines its arithmetic', !!(MIP.frontier && MIP.frontier.reachable));
if (MIP.frontier) {
  const c9 = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'sim', 'c9_frontier.json'), 'utf8'));
  const pts9 = c9.points.slice().sort(function (a, b) { return a.habitat - b.habitat; });
  const hit9 = MIP.frontier.reachable(pts9);
  check('C9: the plans a weight can reach are exactly those R found (' + hit9.filter(Boolean).length + ' of ' + pts9.length + ')',
    pts9.every(function (p, i) { return hit9[i] === p.weighted; }));
  check('C9: no frontier plan is beaten on both income and habitat by another',
    pts9.every(function (p) { return !pts9.some(function (q) { return q.income >= p.income - 1e-9 && q.habitat >= p.habitat - 1e-9 && (q.income > p.income + 1e-9 || q.habitat > p.habitat + 1e-9); }); }));
  const top = MIP.frontier.floor(pts9, pts9[0].habitat), all = MIP.frontier.floor(pts9, pts9[pts9.length - 1].habitat);
  check('C9: the lowest floor picks the richest plan; the highest floor the plan with most habitat',
    pts9[top].income === Math.max.apply(null, pts9.map(function (p) { return p.income; })) && all === pts9.length - 1);
}

// ---- C10: near-optimal plans (stored by 90_support/R/simulations/c10_alternatives.R) ------------
try { require('../assets/js/widgets/near-optimal.js'); } catch (e) { /* the check below reports it */ }
check('C10 near-optimal: loads and defines its arithmetic', !!(MIP.nearOptimal && MIP.nearOptimal.frequency));
if (MIP.nearOptimal) {
  const c10 = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'sim', 'c10_alternatives.json'), 'utf8'));
  let okFloor = true, okCount = true;
  c10.sets.forEach(function (s) {
    if (!s.income.every(function (v) { return v >= s.floor - 1e-6 && v <= c10.best + 1e-6; })) okFloor = false;
    const fq = MIP.nearOptimal.frequency(s.plans);
    if (fq.always + fq.sometimes + fq.never !== c10.now.length) okCount = false;
  });
  check('C10: every stored plan earns at least the floor and no more than the best', okFloor);
  check('C10: every plot is counted once as always, sometimes or never acted on', okCount);
  const one = MIP.nearOptimal.frequency(c10.sets[0].plans);
  check('C10: within 1%, ' + c10.sets[0].plans.length + ' plans; 1 plot in every plan and 49 in some', one.always === 1 && one.sometimes === 49);
}

// ---- E1: the pipeline map names only modules that exist ----------------------------------------
try { require('../assets/js/widgets/pipeline-map.js'); } catch (e) { /* the check below reports it */ }
check('E1 pipeline-map: loads and defines its arithmetic', !!(MIP.pipeline && MIP.pipeline.links));
if (MIP.pipeline) {
  const yml = require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'pipeline.yml'), 'utf8');
  const named = [];
  yml.split(/\r?\n/).forEach(function (l) { const m = l.match(/^\s+modules:\s*\[(.*)\]/); if (m) m[1].split(',').forEach(function (s) { named.push(s.trim()); }); });
  const mods = (global.window.MIP_DATA && global.window.MIP_DATA.modules) || [];
  const missing = named.filter(function (id) { return !mods.some(function (m) { return m.id === id; }); });
  check('E1: the pipeline names ' + named.length + ' module ids, all in the course' + (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''), named.length >= 14 && missing.length === 0);
  const l = MIP.pipeline.links({ modules: ['c13', 'zz9'] }, mods);
  check('E1: a ready module gets its address; an unknown one gets none', !!l[0].href && l[1].href === null);
}

// ---- E4: explanations of the best plan (stored by 90_support/R/simulations/e4_explanations.R) ----
try { require('../assets/js/widgets/why-plot.js'); } catch (e) { /* the check below reports it */ }
check('E4 why-plot: loads and defines its sentences', !!(MIP.whyPlot && MIP.whyPlot.sentence));
if (MIP.whyPlot) {
  const e4 = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'sim', 'e4_explanations.json'), 'utf8'));
  check('E4: 100 plots, each overruled at no gain (override never negative)', e4.plots.length === 100 && e4.plots.every(function (r) { return r.override >= -1e-9; }));
  check('E4: a restored plot tips at a higher cost, a plot left alone at a lower one',
    e4.plots.every(function (r) { return r.tipping_cost === null || (r.action === 'forest' ? r.tipping_cost >= r.cost_forest - 1e-9 : r.tipping_cost <= r.cost_forest + 1e-9); }));
  const f = e4.plots.filter(function (r) { return r.action === 'forest' && r.tipping_cost !== null; })[0];
  const s = MIP.whyPlot.sentence(f);
  check('E4: a forest plot\'s sentence names its action, its cost to overrule and its tipping cost',
    s.indexOf('gets forest') > 0 && s.indexOf('would cost the landscape') > 0 && s.indexOf('stop being restored') > 0);
  const k = e4.plots.filter(function (r) { return r.action === 'keep' && r.tipping_cost !== null; })[0];
  check('E4: a plot left alone says when it would be restored', MIP.whyPlot.sentence(k).indexOf('would be restored if restoring it cost less') > 0);
}

// ---- E5: the farmer's card, written from module E4's stored explanations -------------------------
try { require('../assets/js/widgets/two-views.js'); } catch (e) { /* the check below reports it */ }
check('E5 two-views: loads and defines its card', !!(MIP.twoViews && MIP.twoViews.card));
if (MIP.twoViews) {
  const e5 = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'sim', 'e4_explanations.json'), 'utf8'));
  const cards = e5.plots.map(MIP.twoViews.card);
  check('E5: every one of the 100 plots gets a card of four lines', cards.length === 100 && cards.every(function (c) { return c.length === 4 && c.every(function (s) { return typeof s === 'string' && s.length > 10; }); }));
  const fo = e5.plots.filter(function (r) { return r.action === 'forest' && r.tipping_cost !== null; })[0];
  const cf = MIP.twoViews.card(fo);
  check('E5: a forest plot\'s card says it is restored, and the cost at which it would drop out',
    cf[0].indexOf('restoring this plot to forest') > 0 && cf[3].indexOf('drop out of the plan if restoring it cost more than $' + Math.round(1000 * fo.tipping_cost).toLocaleString('en-AU')) >= 0);
  const ke = e5.plots.filter(function (r) { return r.action === 'keep' && r.tipping_cost !== null; })[0];
  check('E5: a plot left alone says the cost at which it would come into the plan', MIP.twoViews.card(ke)[3].indexOf('come into the plan if restoring it cost less than') >= 0);
  const sh = e5.plots.filter(function (r) { return r.action === 'shade'; });
  check('E5: no shade plot has a tipping cost, and each card says so', sh.length === 4 && sh.every(function (r) { return MIP.twoViews.card(r)[3] === 'No change in its cost of restoration alone would change this.'; }));
  check('E5: a card calls a choice firm exactly when overruling it costs $500 a year or more',
    e5.plots.every(function (r, i) { return (cards[i][2].indexOf('matters to the whole plan') >= 0) === (r.override >= 0.5); }));
}

// ---- E7: module E4's explanations on a toy heat network (stored by 90_support/R/simulations/e7_network.R) ----
try { require('../assets/js/widgets/heat-network.js'); } catch (e) { /* the check below reports it */ }
check('E7 heat-network: loads and defines its arithmetic', !!(MIP.heatNet && MIP.heatNet.sentence && MIP.heatNet.changes && MIP.heatNet.reachable));
if (MIP.heatNet) {
  const e7 = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'sim', 'e7_network.json'), 'utf8'));
  const B = e7.buildings, H = MIP.heatNet;
  const laid = function (ks) { return ks.map(function (k) { return e7.pipes[k - 1]; }); };
  check('E7: 35 buildings and 60 pipes, the best design within the plant\'s capacity',
    B.length === 35 && e7.pipes.length === 60 && e7.heat <= e7.capacity + 1e-9);
  check('E7: every connected building of the best design is reachable from the plant',
    H.reachable(e7.plant, e7.pipes.filter(function (p) { return p.built; }), B.filter(function (b) { return b.connected; }).map(function (b) { return b.id; })));
  check('E7: every overruled design is reachable from the plant, and flips the overruled building',
    B.every(function (r) { return H.reachable(e7.plant, laid(r.flip_pipes), r.flip_connected) && (r.flip_connected.indexOf(r.id) >= 0) === !r.connected; }));
  check('E7: changes() finds exactly the stored knock-on buildings for every building',
    B.every(function (r) { const c = H.changes(B, r); const got = c.plus.concat(c.minus).sort(function (a, b) { return a - b; }); const want = r.knock.slice().sort(function (a, b) { return a - b; }); return got.length === want.length && got.every(function (v, i) { return v === want[i]; }); }));
  const r5 = B.filter(function (b) { return b.id === 5; })[0];
  const s5 = H.sentence(r5, r5.knock.length);
  check('E7: building 5\'s sentence says it is left out, what connecting it costs, how many others change and its tipping revenue',
    s5.indexOf('is not connected') > 0 && s5.indexOf('Connecting it') >= 0 && s5.indexOf('would change the plan for 7 other buildings') > 0 &&
    s5.indexOf('if its revenue rose above $' + Math.round(1000 * r5.tipping_revenue).toLocaleString('en-AU')) > 0);
  const r17 = B.filter(function (b) { return b.id === 17; })[0];
  check('E7: a connected building\'s sentence gives the revenue it must stay above',
    r17.connected && H.sentence(r17, 4).indexOf('stays connected as long as its revenue is above $' + Math.round(1000 * r17.tipping_revenue).toLocaleString('en-AU')) > 0);
  check('E7: every tipping revenue is the revenue minus (connected) or plus (left out) the cost of overruling',
    B.every(function (r) { return Math.abs(r.tipping_revenue - (r.connected ? r.revenue - r.override : r.revenue + r.override)) < 1e-9 && r.override >= -1e-9; }));
}

// ---- D10: the decision card (must agree with 90_support/data/sim/d10_cards.json and the tree on the page) -
try { require('../assets/js/widgets/decision-card.js'); } catch (e) { /* the check below reports it */ }
const DC = MIP.decisionCard;
check('D10 card: decision-card.js hands out MIP.decisionCard', !!(DC && typeof DC.index === 'function'));
if (DC) {
  const read = function (f) { return JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'sim', f), 'utf8')); };
  const cards = read('d10_cards.json');
  const idx = DC.index(cards.rows);
  const same = function (a, b) { const x = a.slice().sort(); const y = b.slice().sort(); return x.length === y.length && x.every(function (v, i) { return v === y[i]; }); };
  check('D10 card: 416 situations, each once', cards.rows.length === 416 && Object.keys(idx).length === 416);
  check('D10 card: every stored situation is possible, and its belief is (3 + s) / (5 + s + f)',
    cards.rows.every(function (r) { return DC.possible(r.t, r.shaded.length, r.f, cards.crew) && close(DC.belief(cards.prior, r.shaded.length, r.f).mean, r.mean); }));
  let impossible = 0;
  for (let t = 1; t <= 4; t += 1) for (let s = 0; s <= 6; s += 1) for (let f = 0; f <= 8; f += 1) if (DC.possible(t, s, f, cards.crew)) impossible += 0; else impossible += 1;
  check('D10 card: a record with more plantings than the crew could make is refused', !DC.possible(2, 2, 1, 2) && !DC.possible(1, 1, 0, 2) && impossible > 0);
  const start = idx[DC.key(1, [], 0)];
  check('D10 card: in year 1 the exact policy and the scenario MIP plant 3 and 6, the rolling MIP 2 and 5',
    same(start.best, [3, 6]) && same(start.scenario, [3, 6]) && same(start.rolling, [2, 5]));
  check('D10 card: the order of the shaded plots does not change the look-up', DC.key(2, [6, 3], 0) === DC.key(2, [3, 6], 0) && !!idx[DC.key(2, [6, 3], 0)]);
  const tree = read('d10_pomdp.json').tree;
  check('D10 card: the decision tree on the page agrees with the card in all ' + tree.length + ' rows', tree.every(function (r) {
    const shaded = r.shaded === 'none' ? [] : r.shaded.split('+').map(Number);
    const rec = r.record.split(' of ').map(Number);
    const row = idx[DC.key(r.year, shaded, rec[1] - rec[0])];
    return !!row && (r.plants === 'none' ? row.best.length === 0 : same(row.best, r.plants.split('+').map(Number)));
  }));
  let mass = 0;
  for (let i = 1; i < 20000; i += 1) mass += DC.density(5, 2, i / 20000) / 20000;
  check('D10 card: the belief curve for 5 of 7 encloses an area of 1', Math.abs(mass - 1) < 1e-4);
  check('D10 card: plantings are named in words', DC.words([6, 3]) === 'plots 3 and 6' && DC.words([4]) === 'plot 4' && DC.words([]) === 'nothing');
  const agreeBest = cards.rows.filter(function (r) { return same(r.scenario, r.best); }).length;
  check('D10 card: the scenario MIP agrees with the exact policy in all but one situation, as d10_scenario.R found', agreeBest === 415);
}

// ---- B14 to B16: the restoration site (values from 90_support/R/simulations/b14_b16_site.R) -----
const siteRef = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'sim', 'site_reference.json'), 'utf8'));
const STATES = ['D', 'Y', 'E'];

try { require('../assets/js/widgets/value-iteration.js'); } catch (e) { /* the check below reports it */ }
{
  const M = MIP.mdp;
  check('B14 figure: its arithmetic is loaded', !!M && typeof M.solve === 'function');
  if (M) {
    siteRef.mdp.forEach(function (m) {
      const r = M.solve(siteRef.site, m.gamma, 1e-10);
      check('B14 values at discount ' + m.gamma + ' match R', STATES.every(function (s) { return Math.abs(r.V[s] - m.V[s]) < 1e-8; }));
      check('B14 policy at discount ' + m.gamma + ' matches R', STATES.every(function (s) { return r.policy[s] === m.policy[s]; }));
      check('B14 number of sweeps at discount ' + m.gamma + ' matches R', r.iterations === m.iterations);
    });
    const m95 = siteRef.mdp.filter(function (m) { return m.gamma === 0.95; })[0];
    let same = true;
    for (let k = 1; k <= 30; k++) {
      const it = M.iterate(siteRef.site, 0.95, k);
      STATES.forEach(function (s, i) { if (Math.abs(it.V[s] - m95.history[k - 1][i]) > 1e-9) same = false; });
    }
    check('B14 the first 30 sweeps match R one by one', same);
    check('B14 at discount 0.99 it converges within 10,000 sweeps', M.solve(siteRef.site, 0.99, 1e-10).iterations < 10000);
    Object.keys(siteRef.policies).forEach(function (key) {
      const parts = key.split('|');
      const V = M.evaluate(siteRef.site, { D: parts[0], Y: parts[1], E: 'wait' }, 0.95);
      check('B14 the value of the policy ' + key + ' matches R', STATES.every(function (s) { return Math.abs(V[s] - siteRef.policies[key][s]) < 1e-8; }));
    });
  }
}

try { require('../assets/js/widgets/belief-alphas.js'); } catch (e) { /* the check below reports it */ }
{
  const PO = MIP.pomdp;
  check('B15 figure: its arithmetic is loaded', !!PO && typeof PO.alphas === 'function');
  if (PO) {
    const hs = siteRef.hidden;
    siteRef.pomdp.forEach(function (row) {
      const sol = PO.alphas(siteRef.site, hs, row.cost, row.detect);
      const vals = siteRef.beliefs.map(function (p) { return PO.value(sol.alphas, p); });
      check('B15 values match R (survey cost ' + row.cost + ', detection ' + row.detect + ')',
        vals.every(function (v, i) { return Math.abs(v - row.values[i]) < 1e-6; }));
      check('B15 regions match R (survey cost ' + row.cost + ', detection ' + row.detect + ')',
        sol.regions.length === row.regions.length && sol.regions.every(function (r, i) {
          return r.action === row.regions[i].action && Math.abs(r.to - row.regions[i].to) < 1e-6;
        }));
      check('B15 the canopy value matches R (survey cost ' + row.cost + ', detection ' + row.detect + ')', Math.abs(sol.VE - row.VE) < 1e-6);
    });
    check('B15 update: left alone with no canopy, 0.5 becomes 0.25', Math.abs(PO.update(hs, 0.5, 'wait', 'none') - 0.25) < 1e-12);
    check('B15 update: a survey that finds nothing turns 0.5 into 0.0625', Math.abs(PO.update(hs, 0.5, 'survey', 'not found') - 0.0625) < 1e-12);
    check('B15 update: a survey that finds seedlings gives 1', PO.update(hs, 0.5, 'survey', 'found') === 1);
    check('B15 update: an observation that cannot happen gives null', PO.update(Object.assign({}, hs, { detect: 0 }), 0.5, 'survey', 'found') === null);
    const perfect = Object.assign({}, hs, { detect: 1 });
    check('B15 update: a perfect survey that finds nothing gives exactly 0', PO.update(perfect, 0.5, 'survey', 'not found') === 0);
    const blind = PO.alphas(siteRef.site, hs, 0.3, 0);
    check('B15 detection 0: no survey region and no NaN',
      blind.regions.every(function (r) { return r.action !== 'survey'; }) &&
      siteRef.beliefs.every(function (p) { return isFinite(PO.value(blind.alphas, p)); }));
    const free = PO.alphas(siteRef.site, hs, 0, 1);
    check('B15 a free and perfect survey: no NaN', siteRef.beliefs.every(function (p) { return isFinite(PO.value(free.alphas, p)); }));
  }
}

try { require('../assets/js/widgets/learning-curves.js'); } catch (e) { /* the check below reports it */ }
{
  const L = MIP.learn;
  check('B16 figure: its arithmetic is loaded', !!L && typeof L.run === 'function');
  if (L) {
    const best = siteRef.policies['plant|maintain'].D;
    const opts = { method: 'q', episodes: 4000, epsilon: 0.1, stepPower: 0.6, years: 40, seed: 7, every: 500 };
    const a = L.run(siteRef.site, siteRef.policies, opts);
    const b = L.run(siteRef.site, siteRef.policies, opts);
    check('B16 the same seed gives the same curve', JSON.stringify(a.curve) === JSON.stringify(b.curve));
    check('B16 each point of the curve is the value of one of the four policies',
      a.curve.every(function (pt) { return Object.keys(siteRef.policies).some(function (k) { return Math.abs(siteRef.policies[k].D - pt.value) < 1e-12; }); }));
    let good = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const r = L.run(siteRef.site, siteRef.policies, Object.assign({}, opts, { seed: seed, episodes: 20000 }));
      if (r.policy.D === 'plant' && r.policy.Y === 'maintain') good += 1;
    }
    check('B16 with exploration 0.1, at least 4 of 5 seeds end at the best policy', good >= 4);
    const stuck = L.run(siteRef.site, siteRef.policies, Object.assign({}, opts, { epsilon: 0 }));
    check('B16 with no exploration it never plants, and stays well below the best',
      stuck.policy.D === 'wait' && stuck.curve.every(function (pt) { return pt.value < best - 5; }));
    const half = L.run(siteRef.site, siteRef.policies, Object.assign({}, opts, { stepPower: 0.5, episodes: 500 }));
    check('B16 a step-size exponent of 0.5 gives no NaN', half.curve.every(function (pt) { return isFinite(pt.value) && isFinite(pt.estimate); }));
    const sarsa = L.run(siteRef.site, siteRef.policies, Object.assign({}, opts, { method: 'sarsa', epsilon: 0.2, episodes: 20000 }));
    const qlrn = L.run(siteRef.site, siteRef.policies, Object.assign({}, opts, { epsilon: 0.2, episodes: 20000 }));
    check('B16 SARSA with exploration 0.2 estimates less than Q-learning', sarsa.curve[sarsa.curve.length - 1].estimate < qlrn.curve[qlrn.curve.length - 1].estimate);
  }
}

// ---- C16: the theory map — which lines a box lights up ---------------------------------------------
// Pointing at a trait, form or service box lights the lines that touch it: those that start at the
// middle of its right edge or end at the middle of its left edge, within 2 across and 0.6 down, the
// tolerance of the learner's sheet. Theory boxes light their lines by class, not by this rule
{
  let TM = null;
  try { require('../assets/js/widgets/theory-map.js'); TM = MIP.theoryMap || null; } catch (e) { TM = null; }
  const touches = TM && typeof TM.touches === 'function' ? TM.touches : null;
  const box = { x: 100, y: 50, width: 120, height: 40 };          // right edge at 220, middle at 70
  check('C16 touches: a line that leaves the middle of the right edge', !!touches && touches('M220 70 C300 70 300 200 380 200', box));
  check('C16 touches: a line that arrives at the middle of the left edge', !!touches && touches('M0,10 C50,10 50,70 100,70', box));
  check('C16 touches: a line just inside the tolerance', !!touches && touches('M221.5 70.5 C300 70 300 90 400 90', box));
  check('C16 touches: not a line that leaves the right edge above the middle', !!touches && !touches('M220 60 C300 60 300 90 400 90', box));
  check('C16 touches: not a line that ends on the right edge', !!touches && !touches('M400 70 C300 70 300 70 220 70', box));
  check('C16 touches: a line that starts at a negative x', !!touches && touches('M-4 70 C40 70 40 70 100 70', box));
  // the real map: every line can be lit from a trait, form or service box
  const fs = require('fs');
  const path = require('path');
  const sheetFile = path.join(__dirname, '..', 'data', 'sheets', 'c16_sheet.json');
  const drawing = fs.existsSync(sheetFile) ? JSON.parse(fs.readFileSync(sheetFile, 'utf8')).drawing : '';
  const boxes = [];
  drawing.replace(/<g class="ms-nd (ms-\w+)[^"]*"[^>]*>\s*<rect ([^>]*?)\/?>/g, function (all, kind, attrs) {
    const a = {};
    attrs.replace(/(\w+)="([^"]*)"/g, function (x, k, v) { a[k] = +v; });
    boxes.push({ kind: kind, x: a.x, y: a.y, width: a.width, height: a.height });
    return all;
  });
  const lines = (drawing.match(/<path class="ms-lk[^"]*" d="[^"]+"/g) || []).map(function (t) { return t.replace(/^.* d="|"$/g, ''); });
  check('C16 map: 61 boxes and 220 lines read from the converted sheet', boxes.length === 61 && lines.length === 220);
  // Quarto's navigation script reads every <a> on a page as an HTML link and stops at an SVG one, so the
  // boxes that jump to a card carry data-href instead, and theory-map.js makes them jump
  check('C16 map: no <a> inside the drawing', drawing.length > 0 && !/<a[\s>]/.test(drawing));
  check('C16 map: 36 boxes jump to a card (28 theories, 8 forms), each focusable and named a link',
    (drawing.match(/<g class="ms-tl" role="link" tabindex="0" data-href="#c16-[\w-]+">/g) || []).length === 36);
  check('C16 map: every line touches a trait, form or service box', !!touches && lines.length > 0 && lines.every(function (d) {
    return boxes.some(function (b) { return b.kind !== 'ms-theory' && touches(d, b); });
  }));
}

// ---- C15: the model-choice chart as one row — Fit, and the box each answer leads to -------------------
// Fit shrinks the row to the width of its box and never enlarges it. Pointing at an answer lights the
// box it leads to: for a side answer (ms-exit) the next element, a model box or a panel letter; for a
// downward answer (ms-down) the next question, or the panel letter at the end of the Start panel; for
// an answer in a panel's tree (ms-edge) the next element (a model box or a panel letter), or the first
// question of the tree it opens
{
  let MF = null;
  try { require('../assets/js/widgets/model-flow.js'); MF = MIP.modelFlow || null; } catch (e) { MF = null; }
  const fitScale = MF && typeof MF.fitScale === 'function' ? MF.fitScale : null;
  const answerTarget = MF && typeof MF.answerTarget === 'function' ? MF.answerTarget : null;
  check('C15 fit: a 7076-pixel row in a 1455-pixel box is shown at 1455/7076', !!fitScale && close(fitScale(1455, 7076), 1455 / 7076));
  check('C15 fit: a row narrower than its box is not enlarged', !!fitScale && fitScale(2000, 1500) === 1);
  check('C15 fit: an empty row is left at reading size', !!fitScale && fitScale(1455, 0) === 1);
  // the bar marks the panel that shows the most of itself in the box (left and right edges, in pixels)
  const mostShown = MF && typeof MF.mostShown === 'function' ? MF.mostShown : null;
  check('C15 bar: at the start of the row, Start is marked', !!mostShown && mostShown(0, 1453, [[0, 852], [892, 2200]]) === 0);
  check('C15 bar: at the end of the row, F is marked, not the E beside it', !!mostShown && mostShown(0, 1453, [[-328, 650], [690, 1454]]) === 1);
  check('C15 bar: between two panels, the one that shows more is marked', !!mostShown && mostShown(0, 1453, [[-700, 608], [648, 1626]]) === 1);
  check('C15 bar: no panel in the box, none is marked', !!mostShown && mostShown(0, 1453, [[-900, -10], [1500, 2000]]) === -1);
  // where the page stops after a jump, in page pixels: the heading just under the bar when the panel's
  // first question shows too, otherwise that question in the middle of the window under the bar
  // (arguments: heading top, question top, question bottom, window height, height hidden by the bar)
  const landing = MF && typeof MF.landing === 'function' ? MF.landing : null;
  check('C15 jump: a short panel lands with its heading under the bar', !!landing && landing(1000, 1500, 1600, 1080, 61) === 939);
  check('C15 jump: a first question that just fits keeps the heading in view', !!landing && landing(1000, 1900, 2007, 1080, 61) === 939);
  check('C15 jump: in a tall panel the first question lands in the middle', !!landing && landing(1000, 2528, 2661, 1080, 61) === 2024);
  check('C15 jump: a first question taller than the window lands with its top under the bar', !!landing && landing(0, 2000, 3500, 1080, 61) === 1939);
  // a touch is a tap only when the finger lifts where it touched and neither the chart nor the page
  // moved under it (where it touched and where the chart and page stood: x, y, left, top)
  const isTap = MF && typeof MF.isTap === 'function' ? MF.isTap : null;
  const down = { x: 100, y: 200, left: 0, top: 500 };
  check('C15 tap: a finger that lifts where it touched is a tap', !!isTap && isTap(down, { x: 103, y: 198, left: 0, top: 500 }) === true);
  check('C15 tap: a finger that moved 30 pixels is not a tap', !!isTap && isTap(down, { x: 130, y: 200, left: 0, top: 500 }) === false);
  check('C15 tap: a swipe that moved the chart is not a tap', !!isTap && isTap(down, { x: 100, y: 200, left: 169, top: 500 }) === false);
  check('C15 tap: a page that scrolled under the finger is not a tap', !!isTap && isTap(down, { x: 100, y: 200, left: 0, top: 540 }) === false);
  check('C15 tap: without a touch to start from, nothing is a tap', !!isTap && isTap(null, down) === false);
  // a tiny stand-in for page elements: only what answerTarget reads
  function el(classes, children) {
    const node = { classList: { contains: function (c) { return classes.split(' ').indexOf(c) >= 0; } }, name: classes,
      children: children || [], nextElementSibling: null, firstElementChild: null };
    node.firstElementChild = node.children[0] || null;
    return node;
  }
  function row(nodes) { nodes.forEach(function (n, i) { n.nextElementSibling = nodes[i + 1] || null; }); return nodes; }
  const exitToLeaf = row([el('ms-exit'), el('ms-node ms-leaf')]);
  const exitToLetter = row([el('ms-exit'), el('ms-goto')]);
  const downToQuestion = row([el('ms-down'), el('ms-node ms-q')]);
  const letterA = el('ms-goto');
  const downToEnd = row([el('ms-down'), el('ms-end', [letterA])]);
  const rootQ = el('ms-node ms-q');
  const edgeToTree = row([el('ms-edge'), el('ms-tree', [rootQ, el('ms-kids')])]);
  const edgeToLeaf = row([el('ms-edge'), el('ms-node ms-leaf')]);
  const edgeToLetter = row([el('ms-edge'), el('ms-goto')]);
  check('C15 answer: a side answer leads to the model box beside it', !!answerTarget && answerTarget(exitToLeaf[0]) === exitToLeaf[1]);
  check('C15 answer: a side answer leads to the panel letter beside it', !!answerTarget && answerTarget(exitToLetter[0]) === exitToLetter[1]);
  check('C15 answer: a downward answer leads to the next question', !!answerTarget && answerTarget(downToQuestion[0]) === downToQuestion[1]);
  check('C15 answer: the last downward answer leads to the letter A, not to its frame', !!answerTarget && answerTarget(downToEnd[0]) === letterA);
  check('C15 answer: an answer in a tree leads to the first question of the tree it opens', !!answerTarget && answerTarget(edgeToTree[0]) === rootQ);
  check('C15 answer: an answer in a tree leads to the model box beside it', !!answerTarget && answerTarget(edgeToLeaf[0]) === edgeToLeaf[1]);
  check('C15 answer: an answer in a tree leads to the panel letter beside it', !!answerTarget && answerTarget(edgeToLetter[0]) === edgeToLetter[1]);
  check('C15 answer: anything else leads nowhere', !!answerTarget && answerTarget(el('ms-node ms-q')) === null);
  // the converted chart: one row in letter order, letters that link to their panel, and every answer
  // followed by the box it leads to (what answerTarget relies on)
  const fs = require('fs');
  const path = require('path');
  const sheetFile = path.join(__dirname, '..', 'data', 'sheets', 'c15_sheet.json');
  const chart = fs.existsSync(sheetFile) ? JSON.parse(fs.readFileSync(sheetFile, 'utf8')).chart : '';
  const order = (chart.match(/<section class="ms-panel ms-p-(\w+)"/g) || []).map(function (t) { return t.replace(/^.*ms-p-|"$/g, ''); });
  check('C15 chart: one row of seven panels in letter order, Start then A to F',
    /^<div class="ms-cols ms-row">/.test(chart) && order.join(' ') === 'start a b c d e f' && !/class="ms-col"/.test(chart));
  const letters = (chart.match(/<a class="ms-goto" href="#c15-h-\w+"/g) || []).map(function (t) { return t.replace(/^.*#c15-h-|"$/g, ''); });
  check('C15 chart: the seven panel letters link to their panels (E, C, B, D, A and F in Start, E in panel F)', letters.join(' ') === 'e c b d a f e' &&
    letters.every(function (x) { return chart.indexOf('id="c15-h-' + x + '"') >= 0; }));
  check('C15 chart: no panel letter is left without its link', !/<(div|span) class="ms-goto"/.test(chart));
  function followed(answer, next) {
    const all = (chart.match(new RegExp('<div class="' + answer + '">', 'g')) || []).length;
    const ok = (chart.match(new RegExp('<div class="' + answer + '"><span>(?:(?!</span>).)*</span></div>\\s*<(?:div|a) class="(?:' + next + ')', 'gs')) || []).length;
    return all > 0 && all === ok ? all : -1;
  }
  check('C15 chart: each of the 6 side answers is followed by a model box or a panel letter', followed('ms-exit', 'ms-node|ms-goto') === 6);
  check('C15 chart: each of the 6 downward answers is followed by a question or the end', followed('ms-down', 'ms-node ms-q|ms-end') === 6);
  check('C15 chart: each of the 46 answers in the trees is followed by a question tree, a model box or a panel letter', followed('ms-edge', 'ms-tree|ms-node|ms-goto') === 46);
  const trees = (chart.match(/<div class="ms-tree">/g) || []).length;
  check('C15 chart: each of the 16 question trees starts with its question', trees === 16 &&
    (chart.match(/<div class="ms-tree">\s*<div class="ms-node ms-q[ "]/g) || []).length === trees);
  check('C15 chart: the end of the Start panel is the letter A, as a link', /<div class="ms-end"><a class="ms-goto" href="#c15-h-a"/.test(chart));
  const cssFile = path.join(__dirname, '..', 'assets', 'css', 'sheet-c15.css');
  const css = fs.existsSync(cssFile) ? fs.readFileSync(cssFile, 'utf8') : '';
  check('C15 styles: the panels sit in one flex row, and the rule that stacked them is gone',
    /\.mip-standalone-c15 \.ms-cols\.ms-row \{[^}]*display: flex/.test(css) && !/grid-template-columns: max-content/.test(css));
  const page = fs.readFileSync(path.join(__dirname, '..', '..', '03_practice', 'c15-choosing-a-model.qmd'), 'utf8');
  check('C15 page: the chart starts the model-flow script', /sheet_open\("c15", widget = "model-flow"\)/.test(page));
}

console.log(failed === 0 ? 'all ' + count + ' widget tests passed' : failed + ' of ' + count + ' widget tests FAILED');
process.exit(failed === 0 ? 0 : 1);
