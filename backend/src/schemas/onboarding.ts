import { z } from '@hono/zod-openapi';
import { userSchema } from './auth.js';
import { habitWithStatsSchema } from './habits.js';

export const onboardingRequestSchema = z
  .object({
    gender: z.string().trim().min(1, 'Please select or enter your gender').max(60),
    age: z.coerce.number().int().min(10, 'Age must be at least 10').max(120, 'Age must be at most 120'),
    educationLevel: z.string().trim().min(1, 'Please select your education level').max(80),
    interestedSkills: z
      .array(z.string().trim().min(1).max(60))
      .min(1, 'Pick at least one skill you want to learn')
      .max(12),
    dreamsText: z
      .string()
      .trim()
      .min(5, 'Tell Dove a little more about your dreams or goals')
      .max(2000),
  })
  .openapi('OnboardingRequest');

export const onboardingProfileSchema = z
  .object({
    gender: z.string().nullable(),
    age: z.number().int().nullable(),
    educationLevel: z.string().nullable(),
    interestedSkills: z.array(z.string()),
    dreamsText: z.string().nullable(),
    onboardingPlanNote: z.string().nullable(),
    onboardingCompleted: z.boolean(),
  })
  .openapi('OnboardingProfile');

export const onboardingResponseSchema = z
  .object({
    user: userSchema,
    profile: onboardingProfileSchema,
    strategyNote: z.string(),
    generatedBy: z.enum(['ai', 'fallback']),
    warning: z.string().nullable(),
    habits: z.array(habitWithStatsSchema),
  })
  .openapi('OnboardingResponse');
