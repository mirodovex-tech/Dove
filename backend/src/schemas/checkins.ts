import { z } from '@hono/zod-openapi';
import { dateStringSchema } from './common.js';
import { habitIdParamSchema } from './habits.js';

export const checkinSchema = z
  .object({
    id: z.string(),
    habitId: z.string(),
    date: dateStringSchema,
    note: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .openapi('Checkin');

export const upsertCheckinSchema = z
  .object({
    note: z.string().trim().max(280).nullable().optional(),
  })
  .openapi('UpsertCheckinRequest');

export const checkinParamsSchema = habitIdParamSchema.extend({
  date: dateStringSchema,
});

export const listCheckinsQuerySchema = z.object({
  from: dateStringSchema.optional().openapi({ description: 'Earliest date to include.' }),
  to: dateStringSchema.optional().openapi({ description: 'Latest date to include.' }),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
