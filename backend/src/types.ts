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
  calendarFeedToken: string;
  createdAt: string;
};

/** Variables that middleware can attach to a Hono request context. */
export type AppBindings = {
  Variables: {
    user: AuthUser;
  };
};
