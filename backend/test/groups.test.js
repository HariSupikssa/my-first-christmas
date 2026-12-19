import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createApi, MAX_MEMBERS } from '../src/api.js';
import { createHandler } from '../src/http.js';
import { createMemoryStore } from '../src/memory-store.js';

let handler;
beforeEach(() => {
  handler = createHandler(createApi(createMemoryStore()));
});

async function call(method, rawPath, { body, token } = {}) {
  const result = await handler({
    rawPath,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: body && JSON.stringify(body),
    requestContext: { http: { method } },
  });
  return { status: result.statusCode, data: JSON.parse(result.body), raw: result.body };
}
const create = async () =>
  (await call('POST', '/groups', { body: { groupName: 'Room 204', name: 'Asha' } })).data;

test('a friend can join by link and both see the same group', async () => {
  const { groupId, token } = await create();
  assert.deepEqual((await call('GET', `/groups/${groupId}`)).data, { name: 'Room 204', full: false });
  const joined = await call('POST', `/groups/${groupId}/members`, { body: { name: 'Ravi' } });
  assert.equal(joined.status, 201);
  for (const t of [token, joined.data.token]) {
    const view = await call('GET', `/groups/${groupId}/me`, { token: t });
    assert.deepEqual(view.data.members.map((m) => m.name), ['Asha', 'Ravi']);
  }
});

test('the group is closed to missing, wrong and other-group tokens', async () => {
  const { groupId, token } = await create();
  const other = await create();
  for (const t of [undefined, 'x', `${token}x`, `${token.split('.')[0]}.`, other.token]) {
    assert.equal((await call('GET', `/groups/${groupId}/me`, { token: t })).status, 401);
  }
});

test('responses never include secret hashes', async () => {
  const { groupId, token } = await create();
  assert.doesNotMatch((await call('GET', `/groups/${groupId}/me`, { token })).raw, /secret/i);
});

test('bad names, duplicate names and bad JSON are refused', async () => {
  const { groupId } = await create();
  const join = (name) => call('POST', `/groups/${groupId}/members`, { body: { name } });
  for (const name of ['', '   ', 'x'.repeat(31), 5, undefined]) assert.equal((await join(name)).status, 400);
  assert.equal((await join(' asha ')).status, 409);
  const bad = await handler({ rawPath: '/groups', body: '{', requestContext: { http: { method: 'POST' } } });
  assert.equal(bad.statusCode, 400);
});

test('a full group refuses more people', async () => {
  const { groupId } = await create();
  const joins = await Promise.all(
    Array.from({ length: MAX_MEMBERS }, (_, i) =>
      call('POST', `/groups/${groupId}/members`, { body: { name: `Friend ${i}` } }),
    ),
  );
  assert.equal(joins.filter((j) => j.status === 201).length, MAX_MEMBERS - 1);
  assert.equal((await call('GET', `/groups/${groupId}`)).data.full, true);
});

test('unknown groups and routes return 404', async () => {
  assert.equal((await call('GET', '/groups/nope')).status, 404);
  assert.equal((await call('GET', '/else')).status, 404);
});
