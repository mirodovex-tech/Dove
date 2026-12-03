import { z } from '@hono/zod-openapi';
import { isValidDateString } from '../lib/dates.js';

/** The shape of every error response. */
export const errorSchema = z
  .object({
    error: z.object({
      code: z.string().openapi({ example: 'NOT_FOUND' }),
      message: z.string().openapi({ example: 'Habit not found' }),
      details: z
        .array(z.object({ field: z.string(), message: z.string() }))
        .optional()
        .openapi({ description: 'Present on validation errors.' }),
    }),
  })
  .openapi('Error');

/** A calendar date, "YYYY-MM-DD". */
export const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date in YYYY-MM-DD format')
  .refine(isValidDateString, 'Not a real calendar date')
  .openapi({ description: 'Calendar date, YYYY-MM-DD', example: '2026-12-03' });

/** Query strings carry booleans as the text "true" or "false". */
export const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');
