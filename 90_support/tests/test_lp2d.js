/* =================================================================================================
   test_lp2d.js — checks the figures' maths (90_support/assets/js/lp2d.js) against answers from HiGHS
   =================================================================================================
   USAGE   node 90_support/tests/test_lp2d.js        (run from the course folder)
   NEEDS   90_support/tests/expected.json, written by:  Rscript 90_support/tests/make_expected.R
   ================================================================================================= */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const lp = require(path.join(root, 'assets', 'js', 'lp2d.js'));
const ref = JSON.parse(fs.readFileSync(path.join(__dirname, 'expected.json'), 'utf8'));
const instances = ref.instances;
const expected = ref.expected;

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed += 1; } catch (e) { failures.push(name + '\n    ' + e.message); }
}
function near(a, b, tol, what) {
  tol = tol === undefined ? 1e-6 : tol;
  if (!(typeof a === 'number' && Math.abs(a - b) <= tol)) {
    throw new Error((what || 'value') + ': expected ' + b + ', got ' + a);
  }
}
function same(a, b, what) {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error((what || 'value') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }
}
function ok(cond, what) { if (!cond) throw new Error(what); }
const round6 = (pts) => pts.map((p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6]);
const value = (prob, p) => prob.c[0] * p[0] + prob.c[1] * p[1];
const isWhole = (v) => Math.abs(v - Math.round(v)) < 1e-6;

const farm = instances.farm_lp;
const integerIds = Object.keys(instances).filter((id) => instances[id].integer === true);

// ---- the farm linear programme (B2, B3) ---------------------------------------------------------
test('farm LP: the best plan is 6 ha restoration and 8 ha agroforestry, worth 90', () => {
  const s = lp.solve(farm);
  same(s.status, 'optimal'); near(s.x, 6); near(s.y, 8); near(s.value, 90);
});
test('farm LP: budget and labour are the binding constraints', () => {
  same(lp.solve(farm).binding.slice().sort(), ['budget', 'labour']);
});
test('farm LP: shadow prices are 1.5 for budget, 1.0 for labour, 0 for slack constraints', () => {
  const d = lp.duals(farm);
  near(d.budget, 1.5); near(d.labour, 1.0); near(d.land_x, 0); near(d.land_y, 0);
});
test('farm LP: the feasible region has exactly its six corners', () => {
  const corners = round6(lp.polygon(farm, farm.box)).map((p) => p.join(',')).sort();
  same(corners, ['0,0', '0,9', '3,9', '6,8', '8,0', '8,4']);
});
test('farm LP: the corner walk from "do nothing" climbs edge by edge to the optimum', () => {
  same(round6(lp.simplexPath(farm, [0, 0])), [[0, 0], [8, 0], [8, 4], [6, 8]]);
});
test('farm LP: the interior path stays strictly inside and ends at the optimum', () => {
  const pts = lp.centralPath(farm, 40);
  ok(pts.length === 40, 'expected 40 points, got ' + pts.length);
  pts.forEach((p, i) => {
    ok(p[0] > 0 && p[1] > 0, 'point ' + i + ' is not strictly positive');
    farm.cons.forEach((k) => ok(k.a[0] * p[0] + k.a[1] * p[1] < k.b, 'point ' + i + ' touches ' + k.id));
  });
  const last = pts[pts.length - 1];
  ok(Math.hypot(last[0] - 6, last[1] - 8) < 0.05, 'last point ' + last + ' is not within 0.05 of (6, 8)');
  for (let i = 1; i < pts.length; i += 1) {
    ok(value(farm, pts[i]) >= value(farm, pts[i - 1]) - 1e-9, 'objective fell at point ' + i);
  }
});
test('farm LP: a shadow price predicts the gain from one more unit of budget', () => {
  const more = lp.solve(lp.withRhs(farm, 'budget', 41));
  near(more.value - 90, lp.duals(farm).budget, 1e-9);
});

// ---- every instance, against HiGHS -------------------------------------------------------------
Object.keys(instances).forEach((id) => {
  const inst = instances[id];
  const e = expected[id];
  test(id + ': LP optimum equals HiGHS', () => {
    const s = lp.solve(inst);
    same(s.status, e.lp.status);
    near(s.value, e.lp.value, 1e-6, 'LP value');
    ok(lp.feasible(inst, s.x, s.y), 'the reported LP optimum is not feasible');
  });
  if (e.sweep) {
    test(id + ': value function (fractional) equals the HiGHS sweep', () => {
      const b = e.sweep.b;
      const vf = lp.valueFunction(inst, e.sweep.cons, b[0], b[b.length - 1], b[1] - b[0], false);
      same(vf.length, b.length, 'number of points');
      vf.forEach((pt, i) => near(pt.value, e.sweep.lp[i], 1e-6, 'LP value at b=' + b[i]));
    });
    test(id + ': value function (whole numbers) equals the HiGHS sweep', () => {
      const b = e.sweep.b;
      const vf = lp.valueFunction(inst, e.sweep.cons, b[0], b[b.length - 1], b[1] - b[0], true);
      vf.forEach((pt, i) => near(pt.value, e.sweep.ip[i], 1e-6, 'whole-number value at b=' + b[i]));
    });
  }
  if (e.bigm) {
    test(id + ': relaxed and true optimum equal HiGHS for every M', () => {
      e.bigm.M.forEach((M, i) => {
        const prob = lp.withCoef(inst, inst.bigm.cons, [1, -M]);
        near(lp.solve(prob).value, e.bigm.lp[i], 1e-6, 'relaxed value at M=' + M);
        near(lp.solveMixed(prob, inst.types).value, e.bigm.mip[i], 1e-6, 'true value at M=' + M);
      });
    });
  }
});

integerIds.forEach((id) => {
  const inst = instances[id];
  const e = expected[id];
  test(id + ': whole-number optimum by enumeration equals HiGHS', () => {
    const s = lp.solveInteger(inst, inst.box);
    near(s.value, e.ip.value, 1e-6);
    ok(isWhole(s.x) && isWhole(s.y), 'not whole numbers');
  });
  ['best', 'dfs'].forEach((strategy) => {
    test(id + ': branch-and-bound (' + strategy + ') reaches the HiGHS optimum', () => {
      const t = lp.bnb(inst, { strategy: strategy, branch: 'most-fractional' });
      near(t.best.value, e.ip.value, 1e-6);
      ok(isWhole(t.best.x) && isWhole(t.best.y), 'best is not whole numbers');
    });
    test(id + ': branch-and-bound (' + strategy + ') bounds close and never cross', () => {
      const t = lp.bnb(inst, { strategy: strategy, branch: 'most-fractional' });
      const allowed = ['branched', 'integer', 'pruned-bound', 'infeasible'];
      t.nodes.forEach((n) => ok(allowed.indexOf(n.status) >= 0, 'bad status ' + n.status));
      same(t.steps.length, t.nodes.length, 'one step per node');
      let prevBound = Infinity;
      let prevInc = -Infinity;
      t.steps.forEach((s, i) => {
        const inc = s.incumbent === null ? -Infinity : s.incumbent;
        ok(s.bound <= prevBound + 1e-9, 'bound rose at step ' + i);
        ok(inc >= prevInc - 1e-9, 'incumbent fell at step ' + i);
        ok(s.bound >= inc - 1e-9, 'bound below incumbent at step ' + i);
        prevBound = s.bound; prevInc = inc;
      });
      const last = t.steps[t.steps.length - 1];
      near(last.bound, last.incumbent, 1e-9, 'final bound');
      t.nodes.filter((n) => n.status === 'branched').forEach((n) => {
        same(t.nodes.filter((c) => c.parent === n.id).length, 2, 'children of node ' + n.id);
      });
    });
  });
  test(id + ': every cut keeps all whole-number plans and removes the fractional optimum', () => {
    const rounds = lp.hullCuts(inst, inst.box);
    ok(rounds.length >= 1, 'expected at least one cut');
    const pts = lp.latticePoints(inst, inst.box);
    rounds.forEach((r, i) => {
      pts.forEach((p) => ok(r.a[0] * p[0] + r.a[1] * p[1] <= r.b + 1e-9, 'cut ' + i + ' removes ' + p));
      ok(r.a[0] * r.before.x + r.a[1] * r.before.y > r.b + 1e-9, 'cut ' + i + ' does not cut');
      ok(r.after.value <= r.before.value + 1e-9, 'cut ' + i + ' raised the bound');
    });
    const last = rounds[rounds.length - 1].after;
    ok(isWhole(last.x) && isWhole(last.y), 'final point is not whole numbers');
    near(last.value, e.ip.value, 1e-6, 'final value');
  });
});

// ---- the whole-number teaching instance must have the properties the lessons rely on -----------
test('parcels_ip: suits the lessons (rounding fails; a modest tree with all three prunings)', () => {
  const inst = instances.parcels_ip;
  ok(inst, 'instance parcels_ip is missing');
  const relaxed = lp.solve(inst);
  ok(!isWhole(relaxed.x) && !isWhole(relaxed.y), 'LP optimum should be fractional in both');
  ok(!lp.feasible(inst, Math.round(relaxed.x), Math.round(relaxed.y)), 'nearest rounding should be infeasible');
  const down = [Math.floor(relaxed.x), Math.floor(relaxed.y)];
  ok(lp.feasible(inst, down[0], down[1]), 'rounding down should be feasible');
  ok(value(inst, down) < expected.parcels_ip.ip.value - 1e-9, 'rounding down should not be optimal');
  const t = lp.bnb(inst, { strategy: 'best', branch: 'most-fractional' });
  ok(t.nodes.length >= 7 && t.nodes.length <= 15, 'tree has ' + t.nodes.length + ' nodes');
  ['pruned-bound', 'infeasible', 'integer'].forEach((s) => {
    ok(t.nodes.some((n) => n.status === s), 'no node with status ' + s);
  });
});

// ---- cutting planes (B6) --------------------------------------------------------------------------
test('parcels_ip: adding the two constraints and rounding down gives the valid cut x + y <= 6', () => {
  const inst = instances.parcels_ip;
  const cut = lp.roundingCut(inst, { budget: 0.1, labour: 0.1 });
  same(cut.a, [1, 1]); near(cut.raw, 6.1, 1e-9); near(cut.b, 6);
  lp.latticePoints(inst, inst.box).forEach((p) => ok(p[0] + p[1] <= 6, 'the cut removes the whole-number plan ' + p));
  const s = lp.solve(inst);
  ok(s.x + s.y > 6 + 1e-9, 'the cut should remove the fractional optimum');
});
test('parcels_ip: the cut sequence used in the lesson lowers the ceiling 20.8 -> 20.67 -> 19.33 -> 19', () => {
  const seq = lp.cutSequence(instances.parcels_ip, { budget: 0.1, labour: 0.1 }, instances.parcels_ip.box);
  same(seq.length, 3, 'number of cuts');
  near(seq[0].before.value, 20.8, 1e-9); near(seq[0].after.value, 62 / 3, 1e-9);
  near(seq[1].after.value, 58 / 3, 1e-9); near(seq[2].after.value, 19, 1e-9);
  same([seq[2].after.x, seq[2].after.y], [1, 4]);
  same(seq.map((c) => c.a.join('x+') + 'y<=' + c.b), ['1x+1y<=6', '1x+1y<=5', '0x+1y<=4']);
});

// ---- review focus 3: awkward regions are reported, never thrown --------------------------------
test('an empty region is reported as infeasible', () => {
  const prob = JSON.parse(JSON.stringify(farm));
  prob.cons.push({ id: 'impossible', label: 'Impossible', a: [1, 1], op: '>=', b: 100 });
  same(lp.solve(prob).status, 'infeasible');
  same(lp.polygon(prob, prob.box), []);
  same(lp.bnb(prob, { strategy: 'best', branch: 'most-fractional' }).best, null);
});
test('a region with no ceiling is reported as unbounded', () => {
  const prob = { sense: 'max', c: [7, 6], cons: [{ id: 'floor', label: 'Floor', a: [1, 0], op: '>=', b: 1 }] };
  same(lp.solve(prob).status, 'unbounded');
});
test('a budget of zero leaves only "do nothing"', () => {
  const s = lp.solve(lp.withRhs(farm, 'budget', 0));
  same(s.status, 'optimal'); near(s.x, 0); near(s.y, 0); near(s.value, 0);
});
test('a negative budget is reported as infeasible', () => {
  same(lp.solve(lp.withRhs(farm, 'budget', -5)).status, 'infeasible');
});

// ---- report -------------------------------------------------------------------------------------
if (failures.length > 0) {
  console.log(failures.map((f) => 'FAIL  ' + f).join('\n'));
  console.log('\n' + failures.length + ' failed, ' + passed + ' passed');
  process.exit(1);
}
console.log('all ' + passed + ' tests passed');
