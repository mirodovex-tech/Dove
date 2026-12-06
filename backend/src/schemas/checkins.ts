import { z } from '@hono/zod-openapi';
import { sanitizeText } from '../lib/sanitize.js';
import { dateStringSchema } from './common.js';
import { habitIdParamSchema } from './habits.js';

export const CHECKIN_STATUS_VALUES = ['completed', 'partial', 'frozen'] as const;

export const checkinSchema = z
  .object({
    id: z.string(),
    habitId: z.string(),
    date: dateStringSchema,
    note: z.string().nullable(),
    progressValue: z.number().int().nullable(),
    isMinimum: z.boolean(),
    status: z.enum(CHECKIN_STATUS_VALUES),
    createdAt: z.string(),
    updatedAt: z.string(),
    tokenReward: z
      .object({
        tokensAwarded: z.number().int(),
        xpAwarded: z.number().int(),
        metal: z.enum(['wood', 'bronze', 'silver', 'gold']),
        unlockedMilestones: z.array(z.string()),
      })
      .optional(),
  })
  .openapi('Checkin');

export const upsertCheckinSchema = z
  .object({
    note: z.string().trim().transform(sanitizeText).pipe(z.string().max(280)).nullable().optional(),
    progressValue: z.number().int().min(0).max(100_000).nullable().optional(),
    isMinimum: z.boolean().optional(),
    status: z.enum(CHECKIN_STATUS_VALUES).optional(),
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
