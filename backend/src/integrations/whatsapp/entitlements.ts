/** Approved product policy. Exposed in read-only setup status, not a live sender.
 * Callers must use the verified effective subscription tier from the server;
 * never trust a tier, account owner or usage count supplied by the browser.
 * Actual connection/usage enforcement must be transactional in the integration.
 */
import { normalizeTier, type SubscriptionTierId } from '../../lib/subscriptions.js';
export type WhatsAppPlan = Readonly<{
  tier: SubscriptionTierId;
  maxBusinessNumbers: number;
  dailyAiOperations: number;
  sharedDoveAiBudget: true;
  personalDraftHandoff: false;
  personalInboxRead: false;
  personalAutomaticSend: false;
  metaFeesIncluded: false;
}>;
const allocations = {
  free: { maxBusinessNumbers: 0, dailyAiOperations: 0 },
  mid: { maxBusinessNumbers: 1, dailyAiOperations: 25 },
  plus: { maxBusinessNumbers: 1, dailyAiOperations: 75 },
  ultra: { maxBusinessNumbers: 3, dailyAiOperations: 250 },
} as const;
export function whatsAppPlan(verifiedTier: string | null | undefined): WhatsAppPlan {
  const tier = normalizeTier(verifiedTier);
  return Object.freeze({
    tier,
    ...allocations[tier],
    sharedDoveAiBudget: true,
    personalDraftHandoff: false,
    personalInboxRead: false,
    personalAutomaticSend: false,
    metaFeesIncluded: false,
  });
}
export type WhatsAppGate =
  | { allowed: true }
  | {
      allowed: false;
      reason:
        | 'invalid_usage'
        | 'upgrade_required'
        | 'provider_not_ready'
        | 'number_limit'
        | 'daily_limit'
        | 'shared_ai_limit';
    };
function nonnegativeInteger(n: number) {
  return Number.isSafeInteger(n) && n >= 0;
}
/** Decision helper, NOT a usage reservation. A later route must atomically reserve
 * slots/operations, also enforce existing AI token limits, then recheck at execution.
 * Disconnect/delete/opt-out must remain available regardless of tier or quota.
 */
export function canConnectBusinessNumber(
  tier: string | null | undefined,
  serverOwnedNumberCount: number,
  providerReady: boolean,
): WhatsAppGate {
  if (!nonnegativeInteger(serverOwnedNumberCount))
    return { allowed: false, reason: 'invalid_usage' };
  const plan = whatsAppPlan(tier);
  if (!plan.maxBusinessNumbers) return { allowed: false, reason: 'upgrade_required' };
  if (!providerReady) return { allowed: false, reason: 'provider_not_ready' };
  if (serverOwnedNumberCount >= plan.maxBusinessNumbers)
    return { allowed: false, reason: 'number_limit' };
  return { allowed: true };
}
export function canUseWhatsAppAi(
  tier: string | null | undefined,
  serverDailyUsage: number,
  sharedDoveAiAllowed: boolean,
  providerReady: boolean,
): WhatsAppGate {
  if (!nonnegativeInteger(serverDailyUsage)) return { allowed: false, reason: 'invalid_usage' };
  const plan = whatsAppPlan(tier);
  if (!plan.dailyAiOperations) return { allowed: false, reason: 'upgrade_required' };
  if (!providerReady) return { allowed: false, reason: 'provider_not_ready' };
  if (serverDailyUsage >= plan.dailyAiOperations) return { allowed: false, reason: 'daily_limit' };
  if (!sharedDoveAiAllowed) return { allowed: false, reason: 'shared_ai_limit' };
  return { allowed: true };
}
