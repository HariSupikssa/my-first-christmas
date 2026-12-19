import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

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

function cleanName(value, label) {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!name) throw new ApiError(400, `${label} can't be empty.`);
  if (name.length > 30) throw new ApiError(400, `${label} must be 30 characters or fewer.`);
  return name;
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
        ...(group.unlocked && { in: m.answer === 'yes' }),
      })),
    };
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
  };
}
