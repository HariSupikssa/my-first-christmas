import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { LIMITS, MISSIONS } from './missions.js';
import { buildPlan, repairPlan } from './planner.js';
import * as spyGame from './spy.js';

export const MAX_MEMBERS = 8;
export const YES_NEEDED = 3;

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const newId = (bytes) => randomBytes(bytes).toString('base64url');
const hash = (text) => createHash('sha256').update(text).digest('hex');

function cleanText(value, label, max) {
  const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!text) throw new ApiError(400, `${label} can't be empty.`);
  if (text.length > max) throw new ApiError(400, `${label} must be ${max} characters or fewer.`);
  return text;
}
const cleanName = (value, label) => cleanText(value, label, 30);

// Times are minutes since midnight, in half hours from 4 PM to midnight.
function cleanPrefs({ budget, from, to, limits }) {
  const isTime = (t) => Number.isInteger(t) && t >= 960 && t <= 1440 && t % 30 === 0;
  if (!Number.isInteger(budget) || budget < 0 || budget > 5000) {
    throw new ApiError(400, 'Budget must be between ₹0 and ₹5,000.');
  }
  if (!isTime(from) || !isTime(to) || from >= to) {
    throw new ApiError(400, 'Your finish time must be later than your start time.');
  }
  if (!Array.isArray(limits) || !limits.every((limit) => LIMITS.includes(limit))) {
    throw new ApiError(400, "We don't know one of those limits.");
  }
  return { budget, from, to, limits: [...new Set(limits)] };
}

// Only a hash of the secret is stored, so reading the table doesn't let anyone in.
function newMember(name) {
  const id = newId(6);
  const secret = newId(18);
  return {
    member: { id, name, secretHash: hash(secret), joinedAt: new Date().toISOString() },
    token: `${id}.${secret}`,
  };
}

export function createApi(store) {
  async function getGroup(groupId) {
    const group = await store.getGroup(groupId);
    if (!group) throw new ApiError(404, "We couldn't find that group. Check the link.");
    return group;
  }

  function findMember(group, token) {
    const [id, secret] = (token ?? '').split('.');
    const member = group.members.find((m) => m.id === id);
    const ok =
      member && secret && timingSafeEqual(Buffer.from(hash(secret)), Buffer.from(member.secretHash));
    if (!ok) throw new ApiError(401, "You're not in this group yet.");
    return member;
  }

  // Runs on reads too, so a group still unlocks if an earlier request died halfway.
  async function unlockIfReady(group) {
    const yes = group.members.filter((m) => m.answer === 'yes').map((m) => m.id);
    if (!group.unlocked && yes.length >= YES_NEEDED) {
      group.unlocked = await store.unlock(group.id, yes.slice(0, YES_NEEDED));
    }
    return group;
  }

  // Builds the response field by field, so nothing private leaks by accident.
  // Someone who said no must look exactly like someone who hasn't answered.
  function viewFor(me, group) {
    return {
      id: group.id,
      name: group.name,
      unlocked: group.unlocked,
      yesNeeded: YES_NEEDED,
      me: { id: me.id, name: me.name, answer: me.answer ?? null },
      members: group.members.map((m) => ({
        id: m.id,
        name: m.name,
        // "ready" says that they've answered, never what they said.
        ...(group.unlocked && { in: m.answer === 'yes', ready: m.answer === 'yes' && Boolean(m.prefs) }),
      })),
      ...(group.unlocked && me.answer === 'yes' && {
        prefs: me.prefs ?? null,
        plan: planView(group),
        spy: group.spy && spyGame.spyView(group.spy, me.id, nameIn(group)),
      }),
    };
  }

  const nameIn = (group) => (id) => group.members.find((m) => m.id === id).name;

  function planView({ plan, planVersion, members }) {
    if (!plan) return null;
    return {
      version: planVersion,
      note: plan.note,
      items: plan.items.map(({ missionId, start, end, done, roles }) => {
        const { title, how, phase, cost } = MISSIONS.find((m) => m.id === missionId);
        return {
          id: missionId, title, how, phase, cost, start, end, done,
          roles: roles.map(({ role, people }) => ({
            role,
            people: people.map((id) => ({ id, name: members.find((m) => m.id === id).name })),
          })),
        };
      }),
    };
  }

  async function getEvening(groupId, token) {
    const group = await unlockIfReady(await getGroup(groupId));
    const me = findMember(group, token);
    if (!group.unlocked || me.answer !== 'yes') throw new ApiError(403, "You're not part of this evening yet.");
    return { group, me };
  }

  function startPlan(group) {
    const ready = group.members.filter((m) => m.answer === 'yes' && m.prefs);
    if (ready.length < YES_NEEDED) throw new ApiError(409, `At least ${YES_NEEDED} people need to fill this in first.`);
    const { plan, problem } = buildPlan({
      prefs: ready.map((m) => m.prefs),
      people: ready.map((m) => m.id),
      seed: group.id,
    });
    if (problem) throw new ApiError(422, problem);
    return plan;
  }

  function changePlan(plan, { action, missionId, lost = 0 }) {
    const next = plan.items.find((i) => !i.done);
    const target = plan.items.find((i) => i.missionId === missionId && !i.done);
    if (![0, 15, 30, 60].includes(lost)) throw new ApiError(400, 'Pick how much time you lost.');
    if (action === 'done' && target && target === next) {
      return {
        ...plan,
        note: null,
        items: plan.items.map((i) => (i === target ? { ...i, done: true } : i)),
      };
    }
    // Only the current mission can cost you time. Later ones haven't started.
    if (action === 'failed' && target) {
      return repairPlan(plan, { failedId: missionId, lost: target === next ? lost : 0 });
    }
    if (action === 'late' && next && lost) return repairPlan(plan, { lost });
    throw new ApiError(400, "That can't be done to this plan.");
  }

  function changeSpy(group, me, body) {
    const { spy } = group;
    if (body.action === 'draw') {
      if (spy) return spy; // Someone else drew first. Use theirs.
      const people = group.members.filter((m) => m.answer === 'yes').map((m) => m.id);
      return spyGame.drawNames(people);
    }
    if (!spy || body.round !== spy.round) throw new ApiError(409, 'The names were drawn again. Take another look.');
    if (!spy.people.includes(me.id)) throw new ApiError(403, "You joined after the names were drawn.");
    if (body.action === 'reset') return null;
    if (body.action === 'ask' && !spy.poll) {
      const question = cleanText(body.question, 'Your question', 80);
      const words = question.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u);
      const named = spy.people.map(nameIn(group)).find((name) => words.includes(name.toLowerCase()));
      if (named) throw new ApiError(400, `Leave ${named}'s name out, or everyone will know who it's for.`);
      return spyGame.ask(spy, me.id, question);
    }
    if (body.action === 'open' && !spy.poll) return spyGame.openPoll(spy);
    if (body.action === 'answer' && spy.poll) {
      const answers = spy.poll.map((q) => [q.id, cleanText(body.answers?.[q.id], 'Each answer', 120)]);
      return spyGame.answer(spy, me.id, Object.fromEntries(answers));
    }
    throw new ApiError(409, 'The poll has moved on. Take another look.');
  }

  return {
    async createGroup(body) {
      const groupName = cleanName(body.groupName, 'Group name');
      const { member, token } = newMember(cleanName(body.name, 'Your name'));
      const groupId = newId(9);
      await store.createGroup({ id: groupId, name: groupName }, member);
      return { groupId, token };
    },

    // What someone holding the invite link sees before joining.
    async getInvite(groupId) {
      const group = await getGroup(groupId);
      return { name: group.name, full: group.members.length >= MAX_MEMBERS };
    },

    async joinGroup(groupId, body) {
      const name = cleanName(body.name, 'Your name');
      const group = await getGroup(groupId);
      if (group.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
        throw new ApiError(409, 'Someone here already has that name. Add an initial?');
      }
      const { member, token } = newMember(name);
      if (!(await store.addMember(groupId, member, MAX_MEMBERS))) {
        throw new ApiError(409, `This group is full (${MAX_MEMBERS} people).`);
      }
      return { groupId, token };
    },

    async getView(groupId, token) {
      const group = await getGroup(groupId);
      const me = findMember(group, token);
      return viewFor(me, await unlockIfReady(group));
    },

    // Answers can change until the evening unlocks. After that, a yes is final.
    async setAnswer(groupId, token, body) {
      if (body.answer !== 'yes' && body.answer !== 'no') throw new ApiError(400, 'Answer yes or no.');
      const me = findMember(await getGroup(groupId), token);
      if (!(await store.setAnswer(groupId, me.id, body.answer))) {
        throw new ApiError(409, 'The evening is already on, so answers are final.');
      }
      return this.getView(groupId, token);
    },

    async setPrefs(groupId, token, body) {
      const { group, me } = await getEvening(groupId, token);
      if (group.plan) throw new ApiError(409, 'The evening is already planned. Start it over to change this.');
      await store.setPrefs(groupId, me.id, cleanPrefs(body));
      return this.getView(groupId, token);
    },

    // The version stops two people changing the same plan at the same time.
    async updatePlan(groupId, token, body) {
      const { group } = await getEvening(groupId, token);
      const stale = new ApiError(409, 'Someone just changed the plan. Take another look.');
      if (body.version !== (group.plan ? group.planVersion : null)) throw stale;
      let plan = null;
      if (body.action === 'start') plan = startPlan(group);
      else if (!group.plan) throw stale;
      else if (body.action !== 'reset') plan = changePlan(group.plan, body);
      if (!(await store.save(groupId, 'plan', plan, group.planVersion))) throw stale;
      return this.getView(groupId, token);
    },

    // Friends often send answers at the same moment, so a clash is simply retried.
    async updateSpy(groupId, token, body) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const { group, me } = await getEvening(groupId, token);
        const spy = changeSpy(group, me, body);
        if (spy === group.spy || (await store.save(groupId, 'spy', spy, group.spyVersion))) {
          return this.getView(groupId, token);
        }
      }
      throw new ApiError(409, 'Everyone tapped at once. Try again.');
    },
  };
}
