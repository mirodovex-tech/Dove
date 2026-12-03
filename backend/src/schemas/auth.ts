import { z } from '@hono/zod-openapi';
import { isValidTimezone } from '../lib/dates.js';
import { SUBSCRIPTION_TIER_IDS } from '../lib/subscriptions.js';

/** Trimmed and lowercased before it is checked, so " You@Example.com " works. */
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254))
  .openapi({ format: 'email', example: 'you@example.com' });

const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Use at most 128 characters');

const timezoneSchema = z
  .string()
  .refine(isValidTimezone, 'Unknown timezone. Use an IANA name such as "Africa/Lusaka"');

const nameSchema = z.string().trim().min(1, 'Name is required').max(80);

export const registerSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    name: nameSchema,
    timezone: timezoneSchema.optional().openapi({ example: 'Africa/Lusaka' }),
  })
  .openapi('RegisterRequest');

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required'),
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

export const updateProfileSchema = z
  .object({
    name: nameSchema.optional(),
    timezone: timezoneSchema.optional(),
    weekStartsOn: z
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .openapi({ description: '0 = weeks start on Sunday, 1 = weeks start on Monday' }),
  })
  .openapi('UpdateProfileRequest');

/** A user as the API exposes them. Never includes the password hash. */
export const userSchema = z
  .object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
    timezone: z.string(),
    weekStartsOn: z.number().int().min(0).max(1),
    subscriptionTier: z.enum(SUBSCRIPTION_TIER_IDS),
    onboardingCompleted: z.boolean(),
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
