import { z } from '@hono/zod-openapi';
import { isValidDateString, isValidTimezone } from '../lib/dates.js';
import { sanitizeText } from '../lib/sanitize.js';
import { PRIMARY_MODES, SUBSCRIPTION_TIER_IDS } from '../lib/subscriptions.js';

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time such as 07:30');

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine(isValidDateString, 'Not a real calendar date');

export const workWindowSchema = z
  .object({
    days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    start: timeSchema,
    end: timeSchema,
    label: z.string().trim().max(60).optional(),
  })
  .openapi('WorkWindow');

/** Trimmed and lowercased before it is checked, so " You@Example.com " works. */
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254))
  .openapi({ format: 'email', example: 'you@example.com' });

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .refine((val) => /[A-Z]/.test(val), 'Include at least one uppercase letter')
  .refine((val) => /[a-z]/.test(val), 'Include at least one lowercase letter')
  .refine((val) => /\d/.test(val), 'Include at least one number')
  .refine((val) => /[^A-Za-z0-9]/.test(val), 'Include at least one special character (e.g. !@#$%)');

const timezoneSchema = z
  .string()
  .refine(isValidTimezone, 'Unknown timezone. Use an IANA name such as "Africa/Lusaka"');

const nameSchema = z
  .string()
  .trim()
  .transform(sanitizeText)
  .pipe(z.string().min(1, 'Name is required').max(80));

const avatarIdSchema = z
  .string()
  .trim()
  .max(90_000, 'Profile picture must be under 65 KB')
  .refine(
    (value) =>
      /^preset:[a-z0-9-]{2,40}$/.test(value) ||
      /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value),
    'Choose a built-in avatar or upload a valid PNG/JPEG/WebP image',
  )
  .nullable();

const bodyWeightKgSchema = z
  .number()
  .min(20, 'Weight must be at least 20 kg')
  .max(500, 'Weight must be at most 500 kg')
  .nullable();

const heightCmSchema = z
  .number()
  .min(50, 'Height must be at least 50 cm')
  .max(300, 'Height must be at most 300 cm')
  .nullable();

export const registerSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    name: nameSchema,
    timezone: timezoneSchema.optional().openapi({ example: 'Africa/Lusaka' }),
    avatarId: avatarIdSchema.optional(),
    bodyWeightKg: bodyWeightKgSchema.optional(),
    heightCm: heightCmSchema.optional(),
    primaryMode: z.enum(PRIMARY_MODES).optional(),
    useCases: z
      .array(z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(60)))
      .max(10)
      .optional(),
    acceptedTerms: z.boolean().optional(),
    termsVersion: z.string().trim().max(32).optional(),
    isAtLeast13: z.boolean().optional(),
    birthYear: z.number().int().min(1900).max(2030).optional().openapi({
      description:
        'Birth year. Required for 13–17 year olds: under-18 accounts must prove age rather than only ticking a box.',
    }),
  })
  .openapi('RegisterRequest');

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required'),
    primaryMode: z.enum(PRIMARY_MODES).optional(),
    useCases: z
      .array(z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(60)))
      .max(10)
      .optional(),
  })
  .openapi('LoginRequest');

export const refreshSchema = z
  .object({
    refreshToken: z.string().min(1, 'Refresh token is required'),
  })
  .openapi('RefreshRequest');

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: passwordSchema,
  })
  .openapi('ChangePasswordRequest');

export const changeEmailSchema = z
  .object({
    newEmail: emailSchema,
    currentPassword: z.string().min(1, 'Current password is required').optional(),
  })
  .openapi('ChangeEmailRequest');

export const forgotPasswordSchema = z
  .object({
    email: emailSchema,
  })
  .openapi('ForgotPasswordRequest');

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16, 'Reset token is invalid').max(256),
    newPassword: passwordSchema,
  })
  .openapi('ResetPasswordRequest');

export const deleteAccountSchema = z
  .object({
    password: z.string().min(1).optional(),
    confirmText: z.string().trim().optional(),
  })
  .openapi('DeleteAccountRequest');

export const updateProfileSchema = z
  .object({
    name: nameSchema.optional(),
    avatarId: avatarIdSchema.optional(),
    bodyWeightKg: bodyWeightKgSchema.optional(),
    heightCm: heightCmSchema.optional(),
    primaryMode: z.enum(PRIMARY_MODES).optional(),
    useCases: z
      .array(z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(60)))
      .max(10)
      .optional(),
    timezone: timezoneSchema.optional(),
    weekStartsOn: z
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .openapi({ description: '0 = weeks start on Sunday, 1 = weeks start on Monday' }),
    wakeTime: timeSchema.optional(),
    sleepTime: timeSchema.optional(),
    workHoursJson: z.array(workWindowSchema).max(14).optional(),
    calendarIcsUrl: z
      .string()
      .trim()
      .url('Enter a valid https:// or http:// .ics calendar URL')
      .max(1000)
      .nullable()
      .optional(),
    vacationStart: dateSchema.nullable().optional(),
    vacationEnd: dateSchema.nullable().optional(),
  })
  .openapi('UpdateProfileRequest');

/** A user as the API exposes them. Never includes the password hash. */
export const userSchema = z
  .object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
    avatarId: z.string().nullable(),
    bodyWeightKg: z.number().nullable(),
    heightCm: z.number().nullable(),
    timezone: z.string(),
    weekStartsOn: z.number().int().min(0).max(1),
    subscriptionTier: z.enum(SUBSCRIPTION_TIER_IDS),
    primaryMode: z.enum(PRIMARY_MODES),
    useCases: z.array(z.string()),
    tierAllocationReason: z.string().nullable(),
    gender: z.string().nullable().optional(),
    age: z.number().int().nullable().optional(),
    birthYear: z.number().int().nullable().optional(),
    educationLevel: z.string().nullable().optional(),
    interestedSkills: z.array(z.string()).optional(),
    onboardingCompleted: z.boolean(),
    wakeTime: z.string(),
    sleepTime: z.string(),
    workHoursJson: z.array(workWindowSchema),
    calendarIcsUrl: z.string().nullable(),
    vacationStart: z.string().nullable(),
    vacationEnd: z.string().nullable(),
    calendarFeedToken: z.string(),
    acceptedTermsAt: z.string().nullable().optional(),
    termsVersion: z.string().nullable().optional(),
    subscriptionCancelAtPeriodEnd: z.boolean().optional(),
    stripeManaged: z.boolean().optional(),
    paymentProvider: z.string().nullable().optional(),
    billingCycle: z.string().nullable().optional(),
    subscriptionCurrentPeriodEnd: z.string().nullable().optional(),
    createdAt: z.string(),
  })
  .openapi('User');

export const authResponseSchema = z
  .object({
    user: userSchema,
    accessToken: z.string().openapi({ description: 'Send as "Authorization: Bearer <token>".' }),
    refreshToken: z.string().openapi({ description: 'Used to obtain a new access token.' }),
  })
  .openapi('AuthResponse');

export const tokenResponseSchema = z
  .object({
    accessToken: z.string(),
    refreshToken: z.string(),
  })
  .openapi('TokenResponse');
