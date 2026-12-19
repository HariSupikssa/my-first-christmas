// Stands in for DynamoDB in tests and local development.
export function createMemoryStore() {
  const groups = new Map();
  return {
    async createGroup(group, member) {
      groups.set(group.id, { ...group, unlocked: false, plan: null, planVersion: 0, members: [member] });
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
    async setPrefs(groupId, memberId, prefs) {
      groups.get(groupId).members.find((m) => m.id === memberId).prefs = prefs;
      return true;
    },
    async savePlan(groupId, plan, version) {
      const group = groups.get(groupId);
      if (group.planVersion !== version) return false;
      Object.assign(group, { plan: structuredClone(plan), planVersion: version + 1 });
      return true;
    },
    async unlock(groupId, yesIds) {
      const group = groups.get(groupId);
      const stillYes = (id) => group.members.find((m) => m.id === id).answer === 'yes';
      return (group.unlocked ||= yesIds.every(stillYes));
    },
  };
}
