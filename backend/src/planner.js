import { createHash } from 'node:crypto';
import { MISSIONS, PHASES } from './missions.js';

const GAP = 10; // minutes between missions
const FEWEST = 2; // anything less isn't an evening

// Everyone's answers combined: the plan has to suit all of them at once.
export function combine(prefs) {
  return {
    budget: Math.min(...prefs.map((p) => p.budget)),
    from: Math.max(...prefs.map((p) => p.from)),
    to: Math.min(...prefs.map((p) => p.to)),
    limits: [...new Set(prefs.flatMap((p) => p.limits))],
  };
}

// A small fixed number per group and mission, so different groups get different evenings.
const taste = (seed, id) => createHash('sha256').update(seed + id).digest()[0] / 10;

// Tries every combination of at most one mission per phase and returns the best.
// There are only a few thousand, so this takes milliseconds.
function choose({ rules, missions, seed, skip = [], keep = [], afterPhase = -1 }) {
  const usable = missions.filter(
    (m) => !skip.includes(m.id) && !m.tags.some((tag) => rules.limits.includes(tag)),
  );
  const window = rules.to - rules.from;
  let best = { score: 0, picks: [] };

  function walk(phase, picks, minutes, cost, score) {
    if (phase === PHASES.length) {
      const total = score + (picks.length ? (40 * minutes) / window : 0);
      if (total > best.score) best = { score: total, picks };
      return;
    }
    walk(phase + 1, picks, minutes, cost, score);
    for (const m of usable) {
      if (m.phase !== PHASES[phase]) continue;
      const nextMinutes = minutes + m.minutes + (picks.length ? GAP : 0);
      const nextCost = cost + m.cost;
      if (nextMinutes > window || nextCost > rules.budget) continue;
      // Keeping what people already agreed to matters more than adding something new.
      const value = 100 + (keep.includes(m.id) ? 150 : 0) + taste(seed, m.id);
      walk(phase + 1, [...picks, m], nextMinutes, nextCost, score + value);
    }
  }
  walk(afterPhase + 1, [], 0, 0, 0);
  return best.picks;
}

function schedule(picks, from, people, oldItems = []) {
  let start = from;
  return picks.map((m, slot) => {
    const old = oldItems.find((item) => item.missionId === m.id);
    const item = {
      missionId: m.id,
      start,
      end: start + m.minutes,
      done: false,
      roles: old?.roles ?? giveRoles(m, people, slot),
    };
    start = item.end + GAP;
    return item;
  });
}

// Everyone gets a role. The turn moves along so nobody is the photographer all night.
function giveRoles(mission, people, slot) {
  return mission.roles
    .map((role, i) => ({
      role,
      people: people.filter((_, p) => (p + slot) % mission.roles.length === i),
    }))
    .filter((r) => r.people.length);
}

export function buildPlan({ prefs, people, seed, missions = MISSIONS }) {
  const rules = combine(prefs);
  const picks = choose({ rules, missions, seed });
  if (picks.length < FEWEST) return { problem: whyNothingFits(rules, missions, seed) };
  return {
    plan: { rules, people, seed, failed: [], items: schedule(picks, rules.from, people), note: null },
  };
}

// Loosens one rule at a time to find the one in the way. Never says whose it is.
function whyNothingFits(rules, missions, seed) {
  if (rules.to <= rules.from) return "Your free hours don't overlap. Someone needs to shift theirs.";
  const works = (change) =>
    choose({ rules: { ...rules, ...change }, missions, seed }).length >= FEWEST;
  if (works({ to: rules.from + 600 })) return "You don't share enough free time. Someone needs to add an hour.";
  if (works({ budget: Infinity })) return 'The lowest budget in the group is too tight. Try raising it a little.';
  if (works({ limits: [] })) return 'Too many things are ruled out between you. See if one can go.';
  return "We couldn't fit an evening. Try more time and fewer limits.";
}

const byId = (missions, id) => missions.find((m) => m.id === id);

// Rebuilds what's left of the evening after a mission fails or time slips away.
export function repairPlan(plan, { failedId, lost = 0, missions = MISSIONS }) {
  const done = plan.items.filter((i) => i.done);
  const left = plan.items.filter((i) => !i.done);
  const failed = failedId ? [...plan.failed, failedId] : plan.failed;
  const kept = left.filter((i) => i.missionId !== failedId);
  const rules = {
    ...plan.rules,
    from: left[0].start + lost,
    budget: plan.rules.budget - done.reduce((sum, i) => sum + byId(missions, i.missionId).cost, 0),
  };
  const picks = choose({
    rules,
    missions,
    seed: plan.seed,
    skip: failed,
    keep: kept.map((i) => i.missionId),
    afterPhase: Math.max(-1, ...done.map((i) => PHASES.indexOf(byId(missions, i.missionId).phase))),
  });
  const items = [...done, ...schedule(picks, rules.from, plan.people, plan.items)];
  const note = explain({ missions, failedId, lost, kept, picks });
  return { ...plan, failed, items, note };
}

const list = (names) => new Intl.ListFormat('en-GB').format(names);

function explain({ missions, failedId, lost, kept, picks }) {
  const added = picks.filter((m) => !kept.some((i) => i.missionId === m.id)).map((m) => m.title);
  const dropped = kept
    .filter((i) => !picks.some((m) => m.id === i.missionId))
    .map((i) => byId(missions, i.missionId).title);
  const parts = [];
  if (failedId) parts.push(`“${byId(missions, failedId).title}” is off.`);
  if (lost) parts.push(`You're ${lost} minutes behind.`);
  if (added.length) parts.push(`New: ${list(added)}.`);
  if (dropped.length) parts.push(`Dropped to make it fit: ${list(dropped)}.`);
  if (!picks.length) parts.push('Nothing else fits in the time left.');
  else if (!dropped.length && kept.length) parts.push('Everything else stays.');
  return parts.join(' ');
}
