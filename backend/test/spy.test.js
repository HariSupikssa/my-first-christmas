import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createApi } from '../src/api.js';
import { createMemoryStore } from '../src/memory-store.js';
import { drawNames, IDEAS, openPoll } from '../src/spy.js';

const names = ['Asha', 'Ravi', 'Meera', 'Dev'];
let api, groupId, people;
const view = async (name) => (await api.getView(groupId, people[name])).spy;
const act = async (name, change) =>
  (await api.updateSpy(groupId, people[name], { round: (await view(name))?.round, ...change })).spy;

beforeEach(async () => {
  api = createApi(createMemoryStore());
  const created = await api.createGroup({ groupName: 'Room 204', name: 'Asha' });
  groupId = created.groupId;
  people = { Asha: created.token };
  for (const name of names.slice(1)) people[name] = (await api.joinGroup(groupId, { name })).token;
  for (const name of names) await api.setAnswer(groupId, people[name], { answer: 'yes' });
});

const answersFrom = (name, poll) => Object.fromEntries(poll.map((q) => [q.id, `${name} on ${q.text}`]));
async function playToPoll() {
  await act('Asha', { action: 'draw' });
  for (const name of names) await act(name, { action: 'ask', question: `Secret thing from ${'xyzw'[names.indexOf(name)]}?` });
}

test('a draw never gives anyone themselves, and everyone gets one gift', () => {
  const santasOfA = new Set();
  for (let i = 0; i < 500; i++) {
    const { people: ids, targets } = drawNames(['a', 'b', 'c', 'd']);
    assert.ok(ids.every((id) => targets[id] !== id));
    assert.deepEqual(Object.values(targets).sort(), ids);
    santasOfA.add(ids.find((id) => targets[id] === 'a'));
  }
  assert.equal(santasOfA.size, 3);
});

test('every Santa gets their own person’s answer to their own question', async () => {
  await playToPoll();
  for (const name of names) await act(name, { action: 'answer', answers: answersFrom(name, (await view(name)).poll) });
  for (const name of names) {
    const { target, question, reply } = await view(name);
    assert.equal(reply, `${target} on ${question}`);
  }
});

test('nobody learns who asked, who drew whom, or other answers', async () => {
  await playToPoll();
  for (const name of names) await act(name, { action: 'answer', answers: answersFrom(name, (await view(name)).poll) });
  for (const name of names) {
    const seen = await view(name);
    assert.deepEqual(Object.keys(seen).sort(), ['answered', 'included', 'open', 'people', 'poll', 'question', 'reply', 'round', 'target']);
    for (const q of seen.poll) assert.deepEqual(Object.keys(q).sort(), ['id', 'text']);
    for (const p of seen.people) assert.deepEqual(Object.keys(p).sort(), ['id', 'name', 'ready']);
    // The only answer anywhere in the whole response is the one reply.
    assert.equal(JSON.stringify(await api.getView(groupId, people[name])).match(/ on Secret| on What| on Which/g).length, 1);
  }
});

test('before the poll opens, others see only that you have picked something', async () => {
  await act('Asha', { action: 'draw' });
  await act('Dev', { action: 'ask', question: 'Do you like purple?' });
  assert.doesNotMatch(JSON.stringify(await view('Ravi')), /purple/);
  assert.equal((await view('Ravi')).people.find((p) => p.name === 'Dev').ready, true);
});

test('the poll has fakes, and can open without slow people', async () => {
  await act('Asha', { action: 'draw' });
  await act('Asha', { action: 'ask', question: IDEAS[0] });
  const { poll, open } = await act('Asha', { action: 'open' });
  assert.equal(open, true);
  assert.equal(poll.length, names.length + 3);
  assert.equal(new Set(poll.map((q) => q.text)).size, poll.length);
  assert.ok((await view('Dev')).question);
});

test('slow people never get a question someone already picked', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  for (let i = 0; i < 500; i++) {
    const { poll, asked } = openPoll({ ...drawNames(ids), asked: { a: IDEAS[0], b: IDEAS[1] } });
    assert.equal(new Set(Object.values(asked)).size, ids.length);
    assert.equal(poll.length, ids.length + 3);
  }
});

test('two Santas asking the same thing share one question', async () => {
  await act('Asha', { action: 'draw' });
  for (const name of names) await act(name, { action: 'ask', question: IDEAS[2] });
  const { poll } = await view('Asha');
  assert.equal(poll.filter((q) => q.text === IDEAS[2]).length, 1);
  for (const name of names) await act(name, { action: 'answer', answers: answersFrom(name, poll) });
  assert.match((await view('Ravi')).reply, /Tea/);
});

test('everyone can draw, ask and answer at the same moment', async () => {
  const rounds = await Promise.all(names.map((name) => act(name, { action: 'draw' })));
  assert.equal(new Set(rounds.map((r) => r.round)).size, 1);
  await Promise.all(names.map((name, i) => act(name, { action: 'ask', question: IDEAS[i] })));
  const { poll } = await view('Asha');
  await Promise.all(names.map((name) => act(name, { action: 'answer', answers: answersFrom(name, poll) })));
  assert.ok((await view('Asha')).people.every((p) => p.ready));
});

test('names in questions, missing answers and old rounds are refused', async () => {
  await act('Asha', { action: 'draw' });
  await assert.rejects(act('Asha', { action: 'ask', question: 'What does ravi want?' }), { status: 400, message: /Ravi's name/ });
  await act('Asha', { action: 'ask', question: 'Which device do you want?' }); // "Dev" inside a word is fine
  await act('Asha', { action: 'open' });
  await assert.rejects(act('Asha', { action: 'answer', answers: {} }), { status: 400 });
  await assert.rejects(act('Asha', { action: 'ask', question: 'Late?' }), { status: 409 });
  await assert.rejects(act('Asha', { action: 'reset', round: 'old' }), { status: 409 });
  assert.equal(await act('Asha', { action: 'reset' }), null);
});

test('someone who joins after the draw is told so, and sees nothing', async () => {
  await act('Asha', { action: 'draw' });
  people.Zoya = (await api.joinGroup(groupId, { name: 'Zoya' })).token;
  assert.equal(await view('Zoya'), undefined);
  await api.setAnswer(groupId, people.Zoya, { answer: 'yes' });
  const seen = await view('Zoya');
  assert.equal(seen.included, false);
  assert.equal('target' in seen, false);
  await assert.rejects(act('Zoya', { action: 'open' }), { status: 403 });
});
