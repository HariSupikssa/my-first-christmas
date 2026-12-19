// Stands in for DynamoDB in tests and local development.
export function createMemoryStore() {
  const groups = new Map();
  return {
    async createGroup(group, member) {
      groups.set(group.id, { ...group, members: [member] });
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
  };
}
