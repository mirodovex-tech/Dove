import { z } from '@hono/zod-openapi';
import { sanitizeText } from '../lib/sanitize.js';
import { dateStringSchema } from './common.js';
import { scheduleSchema } from './habits.js';

const name = z.string().trim().max(160).transform(sanitizeText).pipe(z.string().min(1).max(80));
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable();
const fields = { name, startTime: time, durationMinutes: z.number().int().min(5).max(480) };
export const dayPlanItemSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('task'), ...fields }),
  z.strictObject({ kind: z.literal('habit'), ...fields, schedule: scheduleSchema }),
]);
export const reviewedDayPlanSchema = z.strictObject({
  date: dateStringSchema,
  items: z.array(dayPlanItemSchema).min(1).max(3),
}).superRefine((plan, ctx) => {
  const seen = new Set<string>();
  plan.items.forEach((item, index) => {
    const key = item.name.toLocaleLowerCase();
    if (seen.has(key)) ctx.addIssue({ code: 'custom', path: ['items', index, 'name'], message: 'Use a distinct next step instead of duplicating an item.' });
    seen.add(key);
    if (item.startTime) {
      const [hours, minutes] = item.startTime.split(':').map(Number);
      if (hours * 60 + minutes + item.durationMinutes > 1440)
        ctx.addIssue({ code: 'custom', path: ['items', index, 'startTime'], message: 'This step runs into tomorrow. Choose an earlier time or shorter duration.' });
    }
  });
  const timed = plan.items.filter((item) => item.startTime).map((item) => {
    const [hours, minutes] = item.startTime!.split(':').map(Number);
    return { start: hours * 60 + minutes, duration: item.durationMinutes };
  }).sort((a, b) => a.start - b.start);
  for (let index = 1; index < timed.length; index++) {
    if (timed[index].start < timed[index - 1].start + timed[index - 1].duration)
      ctx.addIssue({ code: 'custom', path: ['items'], message: 'These timed steps overlap. Adjust them before saving.' });
  }
});
export const saveDayPlanSchema = z.strictObject({
  requestId: z.string().uuid(),
  confirmed: z.literal(true),
  plan: reviewedDayPlanSchema,
});
export const savedDayPlanItemSchema = z.object({
  id: z.string().uuid(), kind: z.enum(['task', 'habit']), name,
  startTime: time, durationMinutes: z.number().int().min(5).max(480),
  schedule: scheduleSchema.nullable(), habitId: z.string().uuid().nullable(), completed: z.boolean(),
});
export const storedDayPlanSchema = z.object({
  request: reviewedDayPlanSchema, items: z.array(savedDayPlanItemSchema).min(1).max(3),
});
export const dayPlanResponseSchema = z.object({
  id: z.string().uuid(), requestId: z.string().uuid(), date: dateStringSchema,
  version: z.number().int().positive(), createdAt: z.string(), updatedAt: z.string(),
  request: reviewedDayPlanSchema, items: z.array(savedDayPlanItemSchema),
});
export type ReviewedDayPlan = z.infer<typeof reviewedDayPlanSchema>;
export type SavedDayPlan = z.infer<typeof dayPlanResponseSchema>;
