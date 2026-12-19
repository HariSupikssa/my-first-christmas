// Runs the same handler as Lambda, but keeps data in memory.
import { createServer } from 'node:http';
import { createApi } from './src/api.js';
import { createHandler } from './src/http.js';
import { createMemoryStore } from './src/memory-store.js';

const handler = createHandler(createApi(createMemoryStore()));

createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  const result = await handler({
    rawPath: new URL(req.url, 'http://localhost').pathname,
    headers: req.headers,
    body,
    requestContext: { http: { method: req.method } },
  });
  res.writeHead(result.statusCode, result.headers).end(result.body);
}).listen(3001, '127.0.0.1', () => console.log('API on http://localhost:3001'));
