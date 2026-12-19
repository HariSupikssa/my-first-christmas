import { ApiError } from './api.js';

const reply = (statusCode, data) => ({
  statusCode,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  body: JSON.stringify(data),
});

function parseBody(event) {
  if (!event.body) return {};
  const text = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body;
  try {
    const body = JSON.parse(text);
    if (body && typeof body === 'object') return body;
  } catch {}
  throw new ApiError(400, 'That request was not valid JSON.');
}

// Takes an API Gateway HTTP API event. The local server sends the same shape.
export function createHandler(api) {
  return async (event) => {
    try {
      const method = event.requestContext.http.method;
      const [root, groupId, action, extra] = event.rawPath.split('/').filter(Boolean);
      const token = (event.headers?.authorization ?? '').replace(/^Bearer /, '');

      if (root === 'groups' && !extra) {
        if (method === 'POST' && !groupId) return reply(201, await api.createGroup(parseBody(event)));
        if (method === 'GET' && groupId && !action) return reply(200, await api.getInvite(groupId));
        if (method === 'POST' && action === 'members') {
          return reply(201, await api.joinGroup(groupId, parseBody(event)));
        }
        if (method === 'POST' && action === 'answer') {
          return reply(200, await api.setAnswer(groupId, token, parseBody(event)));
        }
        if (method === 'POST' && action === 'prefs') {
          return reply(200, await api.setPrefs(groupId, token, parseBody(event)));
        }
        if (method === 'POST' && action === 'plan') {
          return reply(200, await api.updatePlan(groupId, token, parseBody(event)));
        }
        if (method === 'POST' && action === 'spy') {
          return reply(200, await api.updateSpy(groupId, token, parseBody(event)));
        }
        if (method === 'GET' && action === 'me') return reply(200, await api.getView(groupId, token));
      }
      throw new ApiError(404, 'Not found.');
    } catch (error) {
      if (error instanceof ApiError) return reply(error.status, { error: error.message });
      console.error(error);
      return reply(500, { error: 'Something went wrong on our side. Try again.' });
    }
  };
}
