import type { R2Bucket } from '@cloudflare/workers-types';
import type { WorkWindow } from './db/schema.js';
import type { PrimaryModeId, SubscriptionTierId } from './lib/subscriptions.js';

/**
 * The slice of a user that handlers need. It is loaded from the database on
 * every authenticated request, so it is always current (e.g. the timezone).
 */
export type AuthUser = {
  id: string;
  email: string;
  name: string;
  avatarId: string | null;
  bodyWeightKg: number | null;
  heightCm: number | null;
  timezone: string;
  /** 0 = weeks start on Sunday, 1 = weeks start on Monday. */
  weekStartsOn: number;
  subscriptionTier: SubscriptionTierId;
  primaryMode: PrimaryModeId;
  useCases: string[];
  tierAllocationReason: string | null;
  onboardingCompleted: boolean;
  wakeTime: string;
  sleepTime: string;
  workHoursJson: WorkWindow[];
  calendarIcsUrl: string | null;
  vacationStart: string | null;
  vacationEnd: string | null;
  acceptedTermsAt?: string | null;
  termsVersion?: string | null;
  subscriptionCancelAtPeriodEnd?: boolean;
  stripeManaged?: boolean;
  paymentProvider?: string | null;
  billingCycle?: string | null;
  subscriptionCurrentPeriodEnd?: string | null;
  calendarFeedToken: string;
  createdAt: string;
};

export type WorkerBindings = {
  DATABASE_URL?: string;
  JWT_SECRET?: string;
  CORS_ORIGINS?: string;
  CLERK_SECRET_KEY?: string;
  CLERK_PUBLISHABLE_KEY?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  CLOUDFLARE_R2_PUBLIC_URL?: string;
  STORAGE?: R2Bucket;
  [key: string]: unknown;
};

/** Variables and bindings attached to a Hono request context. */
export type AppBindings = {
  Bindings: WorkerBindings;
  Variables: {
    user: AuthUser;
  };
};
