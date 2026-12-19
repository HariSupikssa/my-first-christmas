import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIMITS, MISSIONS, PHASES } from '../src/missions.js';
import { buildPlan, combine, repairPlan } from '../src/planner.js';

const people = ['a', 'b', 'c', 'd'];
const pref = (change) => ({ budget: 300, from: 1080, to: 1380, limits: [], ...change });
const find = (id) => MISSIONS.find((m) => m.id === id);

// Every plan, however it was made, must pass this.
function check(plan) {
  const used = plan.items.map((i) => find(i.missionId));
  assert.ok(used.reduce((sum, m) => sum + m.cost, 0) <= plan.rules.budget, 'over budget');
  assert.ok(!used.some((m) => m.tags.some((t) => plan.rules.limits.includes(t))), 'breaks a limit');
  assert.ok(!used.some((m) => plan.failed.includes(m.id)), 'reuses a failed mission');
  assert.equal(new Set(used.map((m) => m.phase)).size, used.length, 'repeats a phase');
  let previous = plan.rules.from;
  for (const item of plan.items) {
    assert.ok(item.start >= previous && item.end <= plan.rules.to, 'outside the shared hours');
    assert.deepEqual(item.roles.flatMap((r) => r.people).sort(), plan.people, 'someone has no role');
    previous = item.end;
  }
}

test('missions are well formed', () => {
  assert.equal(new Set(MISSIONS.map((m) => m.id)).size, MISSIONS.length);
  for (const m of MISSIONS) {
    assert.ok(PHASES.includes(m.phase) && m.roles.length === 3 && m.minutes > 0 && m.cost >= 0, m.id);
    assert.ok(m.tags.every((t) => LIMITS.includes(t)), m.id);
  }
});

test('the strictest answer wins', () => {
  const rules = combine([pref({ budget: 50, limits: ['egg'] }), pref({ from: 1140, limits: ['church', 'egg'] }), pref({ to: 1320 })]);
  assert.deepEqual(rules, { budget: 50, from: 1140, to: 1320, limits: ['egg', 'church'] });
});

test('a relaxed evening covers every phase', () => {
  const { plan } = buildPlan({ prefs: [pref()], people, seed: 's' });
  check(plan);
  assert.equal(plan.items.length, PHASES.length);
});

test('plans and repairs stay valid across many random groups', () => {
  let n = 1;
  const random = (max) => (n = (n * 48271) % 2147483647) % max;
  let repaired = 0;
  for (let round = 0; round < 150; round++) {
    const from = 960 + 30 * random(8);
    const prefs = people.map(() =>
      pref({ budget: random(6) * 50, from, to: from + 120 + 30 * random(8), limits: LIMITS.filter(() => random(5) === 0) }),
    );
    prefs.forEach((p) => (p.to = Math.min(p.to, 1440)));
    let { plan, problem } = buildPlan({ prefs, people, seed: `g${round}` });
    if (problem) continue;
    check(plan);
    while (plan.items.some((i) => !i.done)) {
      const left = plan.items.filter((i) => !i.done);
      if (random(3) === 0) left[0].done = true;
      else {
        plan = repairPlan(plan, { failedId: left[random(left.length)].missionId, lost: random(3) * 15 });
        repaired++;
      }
      check(plan);
    }
  }
  assert.ok(repaired > 100);
});

test('a failed mission is replaced and the rest stays', () => {
  const { plan } = buildPlan({ prefs: [pref({ to: 1440 })], people, seed: 's' });
  plan.items[0].done = true;
  const failed = plan.items[2];
  const next = repairPlan(plan, { failedId: failed.missionId });
  check(next);
  assert.equal(next.items.length, plan.items.length);
  const same = next.items.filter((i) => plan.items.some((o) => o.missionId === i.missionId));
  assert.equal(same.length, plan.items.length - 1);
  assert.equal(find(next.items[2].missionId).phase, find(failed.missionId).phase);
  assert.match(next.note, /is off\. New: .* Everything else stays\./);
});

test('losing time drops something instead of running over', () => {
  const { plan } = buildPlan({ prefs: [pref({ to: 1260 })], people, seed: 's' });
  const next = repairPlan(plan, { lost: 60 });
  check(next);
  assert.match(next.note, /60 minutes behind\..*Dropped/);
});

test('when nothing is left to do, the evening just ends', () => {
  const { plan } = buildPlan({ prefs: [pref()], people, seed: 's' });
  const next = repairPlan(plan, { failedId: plan.items[0].missionId, lost: 295 });
  assert.equal(next.items.length, 0);
  assert.match(next.note, /Nothing else fits/);
});

test('says which rule is in the way', () => {
  const why = (prefs, missions) => buildPlan({ prefs, people, seed: 's', missions }).problem;
  assert.match(why([pref({ to: 1140 }), pref({ from: 1200 })]), /don't overlap/);
  assert.match(why([pref({ to: 1110 })]), /enough free time/);
  const pricey = MISSIONS.map((m) => ({ ...m, cost: 500 }));
  assert.match(why([pref()], pricey), /budget/);
  const eggy = MISSIONS.map((m) => ({ ...m, tags: ['egg'] }));
  assert.match(why([pref({ limits: ['egg'] })], eggy), /ruled out/);
});
