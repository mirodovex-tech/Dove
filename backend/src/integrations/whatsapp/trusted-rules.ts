/** Policy groundwork ONLY: no persistence, scheduler, model call or provider send.
 * These types do not turn user/model text into authorization. Future callers must
 * load owned records + counters from the server, reserve budgets atomically,
 * validate content against the user-authorized purpose, then recheck at execution.
 */
import { z } from 'zod';
export const trustedMessageCategories = [
  'greeting',
  'appointment_follow_up',
  'order_update',
  'apology',
  'check_in',
] as const;
const id = z.string().uuid();
const timestamp = z.iso.datetime({ offset: true });
const phone = z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use a full international phone number.');
export const trustedBusinessRuleSchema = z
  .object({
    id,
    ownerId: id,
    connectionId: id,
    recipient: phone,
    categories: z
      .array(z.enum(trustedMessageCategories))
      .min(1)
      .max(5)
      .refine((a) => new Set(a).size === a.length, 'Categories must be unique.'),
    maxPerDay: z.number().int().min(1).max(250),
    enabled: z.boolean(),
    allowAiWritten: z.literal(true),
    approvedAt: timestamp,
    expiresAt: timestamp,
    revokedAt: timestamp.nullable(),
    version: z.number().int().min(1),
  })
  .strict()
  .refine(
    (v) => Date.parse(v.expiresAt) > Date.parse(v.approvedAt),
    'Expiry must follow approval.',
  );
export type TrustedBusinessRule = z.infer<typeof trustedBusinessRuleSchema>;
export type TrustedBusinessRequest = {
  ownerId: string;
  connectionId: string;
  recipient: string;
  category: (typeof trustedMessageCategories)[number];
  /** Must originate from a verified user action, NEVER an inbound webhook or tool text. */
  explicitUserRequest: boolean;
  scheduledFor: string;
  /** Version of the rule explicitly attached to this request; edit/revocation invalidates it. */
  ruleVersion: number;
};
export type RuleDecision =
  | { allowed: true }
  | {
      allowed: false;
      reason:
        | 'invalid_rule'
        | 'invalid_request'
        | 'not_authorized'
        | 'scope_mismatch'
        | 'expired_or_revoked'
        | 'rule_limit';
    };
/** A rule can waive a fresh preview only within its exact scope, not bypass Meta
 * policy, opt-out, quota, cost checks, ownership, sensitive-content review or scheduling safety. */
export function evaluateTrustedBusinessRule(
  rawRule: unknown,
  request: TrustedBusinessRequest,
  serverUsageToday: number,
  nowMs = Date.now(),
): RuleDecision {
  const result = trustedBusinessRuleSchema.safeParse(rawRule);
  if (!result.success) return { allowed: false, reason: 'invalid_rule' };
  const r = result.data;
  const requestedTime = z.iso.datetime({ offset: true }).safeParse(request.scheduledFor);
  if (
    !Number.isFinite(nowMs) ||
    !requestedTime.success ||
    !phone.safeParse(request.recipient).success ||
    !Number.isSafeInteger(serverUsageToday) ||
    serverUsageToday < 0
  )
    return { allowed: false, reason: 'invalid_request' };
  if (request.explicitUserRequest !== true) return { allowed: false, reason: 'not_authorized' };
  if (
    r.ownerId !== request.ownerId ||
    r.connectionId !== request.connectionId ||
    r.recipient !== request.recipient ||
    r.version !== request.ruleVersion ||
    !r.categories.includes(request.category)
  )
    return { allowed: false, reason: 'scope_mismatch' };
  const due = Date.parse(request.scheduledFor);
  if (
    !r.enabled ||
    r.revokedAt !== null ||
    Date.parse(r.approvedAt) > nowMs ||
    Date.parse(r.expiresAt) <= nowMs ||
    due < nowMs ||
    due >= Date.parse(r.expiresAt)
  )
    return { allowed: false, reason: 'expired_or_revoked' };
  if (serverUsageToday >= r.maxPerDay) return { allowed: false, reason: 'rule_limit' };
  return { allowed: true };
}
