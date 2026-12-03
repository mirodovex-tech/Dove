import { z } from '@hono/zod-openapi';
import { dateStringSchema } from './common.js';
import { scheduleSchema } from './habits.js';

/** A habit the AI proposes. Send it to `POST /habits` to create it. */
export const habitProposalSchema = z
  .object({
    name: z.string(),
    description: z.string().nullable(),
    icon: z.string().nullable(),
    color: z.string().nullable(),
    schedule: scheduleSchema,
    reason: z.string().nullable().openapi({ description: 'Why the AI chose this habit or schedule.' }),
  })
  .openapi('HabitProposal');

export const parseHabitsRequestSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, 'Describe your habits')
      .max(1000)
      .openapi({ example: 'Run on Mon, Wed and Fri, and read 20 pages every night' }),
  })
  .openapi('ParseHabitsRequest');

export const parseHabitsResponseSchema = z
  .object({
    habits: z.array(habitProposalSchema),
    notes: z.string().nullable().openapi({ description: 'A remark from the AI, if it has one.' }),
  })
  .openapi('ParseHabitsResponse');

export const suggestionsRequestSchema = z
  .object({
    goal: z.string().trim().min(1, 'Describe your goal').max(500).openapi({ example: 'Sleep better' }),
    count: z.number().int().min(1).max(8).default(4),
  })
  .openapi('HabitSuggestionsRequest');

export const suggestionsResponseSchema = z
  .object({ suggestions: z.array(habitProposalSchema) })
  .openapi('HabitSuggestionsResponse');

export const coachRequestSchema = z
  .object({
    days: z
      .number()
      .int()
      .min(7)
      .max(90)
      .default(30)
      .openapi({ description: 'How many days to review, ending today.' }),
  })
  .openapi('CoachRequest');

export const coachResponseSchema = z
  .object({
    period: z.object({ from: dateStringSchema, to: dateStringSchema }),
    habitsReviewed: z.number().int(),
    headline: z.string(),
    wins: z.array(z.string()),
    watchOuts: z.array(z.string()),
    nextSteps: z.array(z.string()),
    focusHabit: z.string().nullable(),
  })
  .openapi('CoachReview');

export const chatTurnSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(2000),
});

export const chatRequestSchema = z
  .object({
    message: z.string().trim().min(1, 'Type a message').max(2000),
    history: z
      .array(chatTurnSchema)
      .max(20)
      .default([])
      .openapi({
        description:
          'Earlier messages, oldest first. Send back the `history` from the previous reply, keeping only the most recent 20.',
      }),
  })
  .openapi('ChatRequest');

export const chatResponseSchema = z
  .object({
    reply: z.string(),
    actions: z
      .array(z.object({ tool: z.string(), summary: z.string() }))
      .openapi({ description: 'What the assistant changed, in the order it happened.' }),
    history: z.array(chatTurnSchema),
  })
  .openapi('ChatResponse');

export const aiStatusSchema = z
  .object({
    configured: z.boolean(),
    model: z.string().nullable(),
  })
  .openapi('AiStatus');
