import { z } from '@hono/zod-openapi';
import { sanitizeText } from '../lib/sanitize.js';
import { PRIMARY_MODES, SUBSCRIPTION_TIER_IDS } from '../lib/subscriptions.js';
import { userSchema } from './auth.js';
import { habitWithStatsSchema } from './habits.js';

export const dreamClarificationAnswerSchema = z
  .object({
    questionId: z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(60)),
    question: z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(200)),
    answer: z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(400)),
  })
  .openapi('DreamClarificationAnswer');

export const dreamAnalysisRequestSchema = z
  .object({
    dreamsText: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(3, 'Tell Dove a little more about your dream').max(2000)),
    gender: z.string().trim().transform(sanitizeText).pipe(z.string().max(60)).optional(),
    age: z.coerce.number().int().min(10).max(120).optional(),
    educationLevel: z.string().trim().transform(sanitizeText).pipe(z.string().max(80)).optional(),
    interestedSkills: z
      .array(z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(60)))
      .max(12)
      .optional(),
    primaryMode: z.enum(PRIMARY_MODES).optional(),
    useCases: z
      .array(z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(60)))
      .max(10)
      .optional(),
    country: z.string().trim().transform(sanitizeText).pipe(z.string().max(100)).optional(),
    language: z.string().trim().transform(sanitizeText).pipe(z.string().max(60)).optional(),
    clarifications: z.array(dreamClarificationAnswerSchema).max(6).optional(),
  })
  .openapi('DreamAnalysisRequest');

export const dreamAnalysisQuestionSchema = z
  .object({
    id: z.string().min(1),
    question: z.string().min(1),
    whyItMatters: z.string().min(1),
    quickOptions: z.array(z.string()).max(5),
    placeholder: z.string().min(1),
  })
  .openapi('DreamAnalysisQuestion');

export const dreamAnalysisResponseSchema = z
  .object({
    specificityScore: z.number().int().min(0).max(100),
    isSpecific: z.boolean(),
    clarityVerdict: z.enum(['needs_clarity', 'mostly_clear', 'crystal_clear']),
    strengths: z.array(z.string()),
    missingDimensions: z.array(z.string()),
    critiqueSummary: z.string(),
    warmPraise: z.string(),
    scheduleTransitionLine: z.string(),
    spokenScript: z.string(),
    followUpQuestions: z.array(dreamAnalysisQuestionSchema),
    refinedDreamPreview: z.string(),
    analyzedBy: z.enum(['ai', 'heuristic']),
  })
  .openapi('DreamAnalysisResponse');

export const onboardingRequestSchema = z
  .object({
    gender: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(1, 'Please select or enter your gender').max(60))
      .optional(),
    age: z.coerce
      .number()
      .int()
      .min(10, 'Age must be at least 10')
      .max(120, 'Age must be at most 120')
      .optional(),
    educationLevel: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(1, 'Please select your education level').max(80))
      .optional(),
    interestedSkills: z
      .array(z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(60)))
      .max(12)
      .optional(),
    dreamsText: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(5, 'Tell Dove a little more about your dreams or goals').max(2000)),
    primaryMode: z.enum(PRIMARY_MODES).optional(),
    useCases: z
      .array(z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(60)))
      .max(10)
      .optional(),
    clarifications: z.array(dreamClarificationAnswerSchema).max(6).optional(),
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
    primaryMode: z.enum(PRIMARY_MODES),
    useCases: z.array(z.string()),
    tierAllocationReason: z.string().nullable(),
  })
  .openapi('OnboardingProfile');

export const onboardingResponseSchema = z
  .object({
    user: userSchema,
    profile: onboardingProfileSchema,
    allocatedTier: z.enum(SUBSCRIPTION_TIER_IDS),
    thinkingPower: z.string(),
    tierAllocationReason: z.string(),
    strategyNote: z.string(),
    generatedBy: z.enum(['ai', 'fallback']),
    warning: z.string().nullable(),
    habits: z.array(habitWithStatsSchema),
  })
  .openapi('OnboardingResponse');
