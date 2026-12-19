import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createApi } from '../src/api.js';
import { createMemoryStore } from '../src/memory-store.js';

let api, groupId, people;
const prefs = (change) => ({ budget: 200, from: 1080, to: 1380, limits: [], ...change });
const view = (name) => api.getView(groupId, people[name]);
const save = (name, change) => api.setPrefs(groupId, people[name], prefs(change));
const plan = (name, change) => api.updatePlan(groupId, people[name], change);

beforeEach(async () => {
  api = createApi(createMemoryStore());
  const created = await api.createGroup({ groupName: 'Room 204', name: 'Asha' });
  groupId = created.groupId;
  people = { Asha: created.token };
  for (const name of ['Ravi', 'Meera', 'Dev']) people[name] = (await api.joinGroup(groupId, { name })).token;
  for (const name of ['Asha', 'Ravi', 'Meera']) await api.setAnswer(groupId, people[name], { answer: 'yes' });
});

async function started() {
  await save('Asha', { budget: 137, limits: ['church'] });
  await save('Ravi');
  await save('Meera');
  return (await plan('Asha', { action: 'start', version: null })).plan;
}

test('three sets of answers make one plan that everyone sees', async () => {
  await save('Asha');
  await save('Ravi');
  await assert.rejects(plan('Asha', { action: 'start', version: null }), { status: 409 });
  await save('Meera');
  const { plan: made } = await plan('Asha', { action: 'start', version: null });
  assert.ok(made.items.length >= 2);
  assert.deepEqual((await view('Ravi')).plan, made);
});

test("nobody can see someone else's budget or limits", async () => {
  await started();
  const seen = JSON.stringify(await view('Ravi'));
  assert.doesNotMatch(seen, /\b137\b|"church"|rules/);
  assert.equal((await view('Asha')).prefs.budget, 137);
});

test('people who are not in cannot see or touch the plan', async () => {
  const { version } = await started();
  assert.equal('plan' in (await view('Dev')), false);
  await assert.rejects(save('Dev'), { status: 403 });
  await assert.rejects(plan('Dev', { action: 'reset', version }), { status: 403 });
});

test('done, failed, late and start over all work', async () => {
  let now = await started();
  now = (await plan('Ravi', { action: 'done', missionId: now.items[0].id, version: now.version })).plan;
  assert.equal(now.items[0].done, true);
  const gone = now.items[1].id;
  now = (await plan('Meera', { action: 'failed', missionId: gone, lost: 15, version: now.version })).plan;
  assert.ok(!now.items.some((i) => i.id === gone));
  assert.match(now.note, /is off/);
  now = (await plan('Asha', { action: 'late', lost: 30, version: now.version })).plan;
  assert.match(now.note, /30 minutes behind/);
  await assert.rejects(save('Asha'), { status: 409 });
  assert.equal((await plan('Asha', { action: 'reset', version: now.version })).plan, null);
  await save('Asha');
});

test('two people changing the plan at once: only the first one counts', async () => {
  const { items, version } = await started();
  const change = { action: 'failed', missionId: items[0].id, version };
  const results = await Promise.allSettled([plan('Asha', change), plan('Ravi', change)]);
  assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
});

test('bad answers and bad changes are refused', async () => {
  const bad = [{ budget: -1 }, { budget: '5' }, { from: 1380, to: 1080 }, { from: 1081 }, { to: 1500 }, { limits: ['x'] }, { limits: 'egg' }];
  for (const change of bad) await assert.rejects(save('Asha', change), { status: 400 });
  const { items, version } = await started();
  for (const change of [{ action: 'done', missionId: items[1].id }, { action: 'failed', missionId: 'x' }, { action: 'late', lost: 7 }, { action: 'late' }, {}]) {
    await assert.rejects(plan('Asha', { ...change, version }), { status: 400 });
  }
});

test('explains why no evening fits', async () => {
  await save('Asha', { to: 1110 });
  await save('Ravi', { from: 1200 });
  await save('Meera');
  await assert.rejects(plan('Asha', { action: 'start', version: null }), { status: 422, message: /don't overlap/ });
});
