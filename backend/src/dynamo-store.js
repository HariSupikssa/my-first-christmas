// The AWS SDK is included in the Lambda runtime, so it isn't in package.json.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';

const KEEP_DAYS = 30;

// One group is one partition: a META item plus one item per member.
export function createDynamoStore(TableName) {
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const expiresAt = () => Math.floor(Date.now() / 1000) + KEEP_DAYS * 86400;
  const memberItem = (groupId, member) => ({
    pk: groupId,
    sk: `MEMBER#${member.id}`,
    expiresAt: expiresAt(),
    ...member,
  });

  return {
    async createGroup(group, member) {
      await db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName,
                Item: { pk: group.id, sk: 'META', name: group.name, memberCount: 1, expiresAt: expiresAt() },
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
      return { id, name: meta.name, members };
    },

    // Counting and adding happen together, so two people can't take the last place.
    async addMember(groupId, member, max) {
      const command = () =>
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName,
                Key: { pk: groupId, sk: 'META' },
                UpdateExpression: 'ADD memberCount :one',
                ConditionExpression: 'memberCount < :max',
                ExpressionAttributeValues: { ':one': 1, ':max': max },
              },
            },
            { Put: { TableName, Item: memberItem(groupId, member) } },
          ],
        });
      for (let attempt = 1; ; attempt++) {
        try {
          await db.send(command());
          return true;
        } catch (error) {
          const reasons = error.CancellationReasons?.map((reason) => reason.Code) ?? [];
          if (reasons.includes('ConditionalCheckFailed')) return false;
          // Friends opening the link at the same moment can collide. Try again.
          if (!reasons.includes('TransactionConflict') || attempt === 4) throw error;
          await new Promise((resolve) => setTimeout(resolve, attempt * 50));
        }
      }
    },
  };
}
