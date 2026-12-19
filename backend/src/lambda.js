import { createApi } from './api.js';
import { createDynamoStore } from './dynamo-store.js';
import { createHandler } from './http.js';

export const handler = createHandler(createApi(createDynamoStore(process.env.TABLE_NAME)));
