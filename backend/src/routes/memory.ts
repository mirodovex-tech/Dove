import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import { createRequireAuth } from '../middleware/auth.js';
import { commonErrors, jsonContent } from '../openapi.js';
import { sanitizeText } from '../lib/sanitize.js';
import { mutateDoveMemory, readDoveMemory } from '../services/dove-memory.js';
import type { AppBindings } from '../types.js';

const stateSchema = z.object({
  enabled: z.boolean(),
  limit: z.number(),
  memories: z.array(
    z.object({ id: z.string(), content: z.string(), createdAt: z.string(), updatedAt: z.string() }),
  ),
});
const contentSchema = z.object({
  content: z
    .string()
    .trim()
    .transform(sanitizeText)
    .pipe(
      z
        .string()
        .trim()
        .min(1)
        .max(300)
        .refine((v) => !v.startsWith('enc:v1:'), 'Enter a plain-text preference.'),
    ),
});
const params = z.object({ id: z.string().uuid() });
const responses = {
  200: { description: 'Current consent and user-saved preferences', ...jsonContent(stateSchema) },
  ...commonErrors,
};
const tags = ['Memory'];

export function createMemoryRoutes(db: AppDatabase) {
  const app = new OpenAPIHono<AppBindings>();
  app.use('*', createRequireAuth(db));
  app.openapi(createRoute({ method: 'get', path: '/', tags, responses }), async (c) =>
    c.json(await readDoveMemory(db, c.get('user').id), 200),
  );
  app.openapi(
    createRoute({
      method: 'patch',
      path: '/consent',
      tags,
      request: { body: { required: true, ...jsonContent(z.object({ enabled: z.boolean() })) } },
      responses,
    }),
    async (c) =>
      c.json(
        await mutateDoveMemory(db, c.get('user').id, { kind: 'consent', ...c.req.valid('json') }),
        200,
      ),
  );
  app.openapi(
    createRoute({
      method: 'post',
      path: '/',
      tags,
      request: { body: { required: true, ...jsonContent(contentSchema) } },
      responses,
    }),
    async (c) =>
      c.json(
        await mutateDoveMemory(db, c.get('user').id, { kind: 'save', ...c.req.valid('json') }),
        200,
      ),
  );
  app.openapi(
    createRoute({
      method: 'patch',
      path: '/{id}',
      tags,
      request: { params, body: { required: true, ...jsonContent(contentSchema) } },
      responses,
    }),
    async (c) =>
      c.json(
        await mutateDoveMemory(db, c.get('user').id, {
          kind: 'edit',
          id: c.req.valid('param').id,
          ...c.req.valid('json'),
        }),
        200,
      ),
  );
  app.openapi(createRoute({ method: 'delete', path: '/', tags, responses }), async (c) =>
    c.json(await mutateDoveMemory(db, c.get('user').id, { kind: 'forget_all' }), 200),
  );
  app.openapi(
    createRoute({ method: 'delete', path: '/{id}', tags, request: { params }, responses }),
    async (c) =>
      c.json(
        await mutateDoveMemory(db, c.get('user').id, {
          kind: 'forget',
          id: c.req.valid('param').id,
        }),
        200,
      ),
  );
  return app;
}
