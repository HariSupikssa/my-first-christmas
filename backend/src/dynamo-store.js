// The AWS SDK is included in the Lambda runtime, so it isn't in package.json.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';

const KEEP_DAYS = 30;

// One group is one partition: a META item plus one item per member.
export function createDynamoStore(TableName) {
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const expiresAt = () => Math.floor(Date.now() / 1000) + KEEP_DAYS * 86400;
  const metaKey = (groupId) => ({ pk: groupId, sk: 'META' });
  const memberKey = (groupId, memberId) => ({ pk: groupId, sk: `MEMBER#${memberId}` });
  const memberItem = (groupId, member) => ({
    ...memberKey(groupId, member.id),
    expiresAt: expiresAt(),
    ...member,
  });

  // Returns false if a condition wasn't met. Friends tapping at the same moment
  // can collide, so those attempts are retried.
  async function transact(TransactItems) {
    for (let attempt = 1; ; attempt++) {
      try {
        await db.send(new TransactWriteCommand({ TransactItems }));
        return true;
      } catch (error) {
        const reasons = error.CancellationReasons?.map((reason) => reason.Code) ?? [];
        if (reasons.includes('ConditionalCheckFailed')) return false;
        if (!reasons.includes('TransactionConflict') || attempt === 5) throw error;
        await new Promise((resolve) => setTimeout(resolve, attempt * 50));
      }
    }
  }

  return {
    async createGroup(group, member) {
      await db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName,
                Item: { pk: group.id, sk: 'META', name: group.name, memberCount: 1, planVersion: 0, spyVersion: 0, expiresAt: expiresAt() },
                ConditionExpression: 'attribute_not_exists(pk)',
              },
            },
            { Put: { TableName, Item: memberItem(group.id, member) } },
          ],
        }),
      );
    },

    async getGroup(id) {
      const { Items } = await db.send(
        new QueryCommand({
          TableName,
          KeyConditionExpression: 'pk = :id',
          ExpressionAttributeValues: { ':id': id },
          ConsistentRead: true,
        }),
      );
      const meta = Items.find((item) => item.sk === 'META');
      if (!meta) return undefined;
      const members = Items.filter((item) => item.sk.startsWith('MEMBER#')).sort((a, b) =>
        a.joinedAt.localeCompare(b.joinedAt),
      );
      return {
        id,
        name: meta.name,
        unlocked: Boolean(meta.unlockedAt),
        plan: meta.plan ?? null,
        planVersion: meta.planVersion,
        spy: meta.spy ?? null,
        spyVersion: meta.spyVersion,
        members,
      };
    },

    // Counting and adding happen together, so two people can't take the last place.
    addMember: (groupId, member, max) =>
      transact([
        {
          Update: {
            TableName,
            Key: metaKey(groupId),
            UpdateExpression: 'ADD memberCount :one',
            ConditionExpression: 'memberCount < :max',
            ExpressionAttributeValues: { ':one': 1, ':max': max },
          },
        },
        { Put: { TableName, Item: memberItem(groupId, member) } },
      ]),

    // A no is refused once the evening is unlocked. A late yes is always welcome.
    setAnswer: (groupId, memberId, answer) =>
      transact([
        {
          Update: {
            TableName,
            Key: memberKey(groupId, memberId),
            UpdateExpression: 'SET #answer = :answer',
            ConditionExpression: 'attribute_exists(pk)',
            ExpressionAttributeNames: { '#answer': 'answer' },
            ExpressionAttributeValues: { ':answer': answer },
          },
        },
        ...(answer === 'no'
          ? [
              {
                ConditionCheck: {
                  TableName,
                  Key: metaKey(groupId),
                  ConditionExpression: 'attribute_not_exists(unlockedAt)',
                },
              },
            ]
          : []),
      ]),

    setPrefs: (groupId, memberId, prefs) =>
      transact([
        {
          Update: {
            TableName,
            Key: memberKey(groupId, memberId),
            UpdateExpression: 'SET prefs = :prefs',
            ConditionExpression: 'attribute_exists(pk)',
            ExpressionAttributeValues: { ':prefs': prefs },
          },
        },
      ]),

    // field is 'plan' or 'spy'. Saves only if nobody changed it since it was read.
    save: (groupId, field, value, version) =>
      transact([
        {
          Update: {
            TableName,
            Key: metaKey(groupId),
            UpdateExpression: 'SET #field = :value, #version = :next',
            ConditionExpression: '#version = :version',
            ExpressionAttributeNames: { '#field': field, '#version': `${field}Version` },
            ExpressionAttributeValues: { ':value': value, ':version': version, ':next': version + 1 },
          },
        },
      ]),

    // Checks each yes again while unlocking, in case someone just changed their mind.
    unlock: (groupId, yesIds) =>
      transact([
        {
          Update: {
            TableName,
            Key: metaKey(groupId),
            UpdateExpression: 'SET unlockedAt = if_not_exists(unlockedAt, :now)',
            ExpressionAttributeValues: { ':now': new Date().toISOString() },
          },
        },
        ...yesIds.map((id) => ({
          ConditionCheck: {
            TableName,
            Key: memberKey(groupId, id),
            ConditionExpression: '#answer = :yes',
            ExpressionAttributeNames: { '#answer': 'answer' },
            ExpressionAttributeValues: { ':yes': 'yes' },
          },
        })),
      ]),
  };
}
