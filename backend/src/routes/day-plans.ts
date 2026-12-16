import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import { todayInTimezone } from '../lib/dates.js';
import { badRequest, notFound } from '../lib/errors.js';
import { createRequireAuth } from '../middleware/auth.js';
import { validationHook } from '../middleware/error.js';
import { commonErrors, jsonContent } from '../openapi.js';
import { dateStringSchema } from '../schemas/common.js';
import { dayPlanResponseSchema, saveDayPlanSchema } from '../schemas/day-plans.js';
import { readDayPlan, saveDayPlan, setDayTaskCompletion } from '../services/day-plans.js';
import type { AppBindings } from '../types.js';

const tags = ['Daily focus plans'];
const security = [{ bearerAuth: [] }];
const result = { 200: { description: 'Durable reviewed plan receipt and current task state', ...jsonContent(dayPlanResponseSchema) }, ...commonErrors };
export function createDayPlanRoutes(db: AppDatabase) {
  const app = new OpenAPIHono<AppBindings>({ defaultHook: validationHook });
  app.use('*', createRequireAuth(db));
  app.use('*', async (c, next) => { c.header('Cache-Control', 'no-store'); await next(); });
  app.openapi(createRoute({
    method: 'get', path: '/', tags, security, summary: 'Read an owned focus plan for a day',
    request: { query: z.object({ date: dateStringSchema.optional() }) },
    responses: { 200: { description: 'The requested day and its saved focus plan, if any', ...jsonContent(z.object({ date: dateStringSchema, today: dateStringSchema, timezone: z.string(), plan: dayPlanResponseSchema.nullable() })) }, ...commonErrors },
  }), async (c) => {
    const user = c.get('user');
    const today = todayInTimezone(user.timezone);
    const date = c.req.valid('query').date ?? today;
    if (date > today) throw badRequest('Choose today or an earlier date.', 'FUTURE_DATE');
    return c.json({ date, today, timezone: user.timezone, plan: await readDayPlan(db, user.id, { date }) }, 200);
  });
  app.openapi(createRoute({
    method: 'get', path: '/requests/{requestId}', tags, security, summary: 'Check a reviewed save receipt without resending it',
    request: { params: z.object({ requestId: z.string().uuid() }) }, responses: result,
  }), async (c) => {
    const plan = await readDayPlan(db, c.get('user').id, { requestId: c.req.valid('param').requestId });
    if (!plan) throw notFound('No committed plan is visible for this save reference. This does not cancel a request that is still processing.', 'PLAN_RECEIPT_NOT_FOUND');
    return c.json(plan, 200);
  });
  app.openapi(createRoute({
    method: 'post', path: '/', tags, security, summary: 'Save an explicitly reviewed focus plan atomically',
    description: 'One focus plan of 1–3 steps per local day. Replays with the same per-user request ID return the durable receipt; changed payloads and different plans for an occupied day are rejected. No reminders, calendar bookings or task rewards are created.',
    request: { body: { required: true, ...jsonContent(saveDayPlanSchema) } }, responses: result,
  }), async (c) => {
    const { requestId, plan } = c.req.valid('json');
    return c.json(await saveDayPlan(db, c.get('user'), requestId, plan), 200);
  });
  app.openapi(createRoute({
    method: 'put', path: '/{planId}/tasks/{taskId}', tags, security, summary: 'Set an owned one-off task completion, without habit rewards',
    request: {
      params: z.object({ planId: z.string().uuid(), taskId: z.string().uuid() }),
      body: { required: true, ...jsonContent(z.strictObject({ completed: z.boolean(), expectedVersion: z.number().int().positive() })) },
    }, responses: result,
  }), async (c) => {
    const { planId, taskId } = c.req.valid('param');
    const { completed, expectedVersion } = c.req.valid('json');
    return c.json(await setDayTaskCompletion(db, c.get('user').id, planId, taskId, completed, expectedVersion), 200);
  });
  return app;
}
