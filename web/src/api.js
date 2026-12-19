const BASE = import.meta.env.VITE_API_URL || '/api';
const key = (groupId) => `mfc:${groupId}`;

export const getToken = (groupId) => localStorage.getItem(key(groupId));
export const saveToken = (groupId, token) => localStorage.setItem(key(groupId), token);

async function call(path, { body, token } = {}) {
  let response;
  let data;
  try {
    response = await fetch(BASE + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(body && { 'content-type': 'application/json' }),
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
    data = await response.json();
  } catch {
    throw new Error("We can't reach the server. Check your connection.");
  }
  if (!response.ok) {
    throw Object.assign(new Error(data.error ?? 'Something went wrong.'), { status: response.status });
  }
  return data;
}

export const createGroup = (body) => call('/groups', { body });
export const getInvite = (id) => call(`/groups/${id}`);
export const joinGroup = (id, body) => call(`/groups/${id}/members`, { body });
export const sendAnswer = (id, token, answer) => call(`/groups/${id}/answer`, { body: { answer }, token });
export const sendPrefs = (id, token, prefs) => call(`/groups/${id}/prefs`, { body: prefs, token });
export const sendPlan = (id, token, change) => call(`/groups/${id}/plan`, { body: change, token });
export const sendSpy = (id, token, change) => call(`/groups/${id}/spy`, { body: change, token });
export const getView = (id, token) => call(`/groups/${id}/me`, { token });
