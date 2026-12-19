// Stands in for DynamoDB in tests and local development.
export function createMemoryStore() {
  const groups = new Map();
  return {
    async createGroup(group, member) {
      groups.set(group.id, { ...group, unlocked: false, members: [member] });
    },
    async getGroup(id) {
      return structuredClone(groups.get(id));
    },
    async addMember(groupId, member, max) {
      const group = groups.get(groupId);
      if (group.members.length >= max) return false;
      group.members.push(member);
      return true;
    },
    async setAnswer(groupId, memberId, answer) {
      const group = groups.get(groupId);
      if (answer === 'no' && group.unlocked) return false;
      group.members.find((m) => m.id === memberId).answer = answer;
      return true;
    },
    async unlock(groupId, yesIds) {
      const group = groups.get(groupId);
      const stillYes = (id) => group.members.find((m) => m.id === id).answer === 'yes';
      return (group.unlocked ||= yesIds.every(stillYes));
    },
  };
}
