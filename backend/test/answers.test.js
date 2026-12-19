import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createApi } from '../src/api.js';
import { createMemoryStore } from '../src/memory-store.js';

let api, groupId, people;

beforeEach(async () => {
  api = createApi(createMemoryStore());
  const created = await api.createGroup({ groupName: 'Room 204', name: 'Asha' });
  groupId = created.groupId;
  people = { Asha: created.token };
  for (const name of ['Ravi', 'Meera', 'Dev']) people[name] = (await api.joinGroup(groupId, { name })).token;
});

const answer = (name, value) => api.setAnswer(groupId, people[name], { answer: value });
const view = (name) => api.getView(groupId, people[name]);
const everyoneElsesView = async (name) =>
  JSON.stringify(await Promise.all(Object.keys(people).filter((n) => n !== name).map(view)));

test('the third yes unlocks the evening for everyone', async () => {
  await answer('Asha', 'yes');
  assert.equal((await answer('Ravi', 'yes')).unlocked, false);
  assert.equal((await answer('Meera', 'yes')).unlocked, true);
  const { unlocked, members } = await view('Dev');
  assert.equal(unlocked, true);
  assert.deepEqual(members.filter((m) => m.in).map((m) => m.name), ['Asha', 'Ravi', 'Meera']);
});

test('before unlocking, other people see no change after a yes or a no', async () => {
  const before = await everyoneElsesView('Dev');
  await answer('Dev', 'yes');
  assert.equal(await everyoneElsesView('Dev'), before);
  await answer('Dev', 'no');
  assert.equal(await everyoneElsesView('Dev'), before);
  assert.equal((await view('Dev')).me.answer, 'no');
});

test('after unlocking, a no looks the same as no answer', async () => {
  await answer('Dev', 'no');
  for (const name of ['Asha', 'Ravi', 'Meera']) await answer(name, 'yes');
  // Zoya joins now and never answers.
  people.Zoya = (await api.joinGroup(groupId, { name: 'Zoya' })).token;
  const { members } = await view('Asha');
  const [dev, zoya] = ['Dev', 'Zoya'].map((name) => {
    const { id, name: _, ...rest } = members.find((m) => m.name === name);
    return rest;
  });
  assert.deepEqual(dev, zoya);
  assert.doesNotMatch(await everyoneElsesView('Dev'), /"no"/);
});

test('changing your mind counts until it unlocks, then a yes is final', async () => {
  await answer('Asha', 'yes');
  await answer('Ravi', 'yes');
  await answer('Ravi', 'no');
  assert.equal((await answer('Meera', 'yes')).unlocked, false);
  assert.equal((await answer('Ravi', 'yes')).unlocked, true);
  await assert.rejects(answer('Ravi', 'no'), { status: 409 });
  assert.equal((await answer('Dev', 'yes')).members.filter((m) => m.in).length, 4);
});

test('answering needs a valid token and a real answer', async () => {
  await assert.rejects(api.setAnswer(groupId, 'nope', { answer: 'yes' }), { status: 401 });
  for (const value of ['maybe', '', undefined, true]) await assert.rejects(answer('Asha', value), { status: 400 });
});
