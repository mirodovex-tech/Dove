import { describe, it, expect } from 'vitest';
import {
  evaluateTrustedBusinessRule,
  trustedBusinessRuleSchema,
  type TrustedBusinessRequest,
} from '../src/integrations/whatsapp/trusted-rules.js';
const now = Date.parse('2026-12-03T08:00:00Z');
const ownerId = '11111111-1111-4111-8111-111111111111',
  connectionId = '22222222-2222-4222-8222-222222222222';
const rule = {
  id: '33333333-3333-4333-8333-333333333333',
  ownerId,
  connectionId,
  recipient: '+260970000001',
  categories: ['greeting', 'apology'],
  maxPerDay: 3,
  enabled: true,
  allowAiWritten: true,
  approvedAt: '2026-12-03T07:00:00Z',
  expiresAt: '2026-12-04T08:00:00Z',
  revokedAt: null,
  version: 1,
};
const request: TrustedBusinessRequest = {
  ownerId,
  connectionId,
  recipient: rule.recipient,
  category: 'greeting',
  explicitUserRequest: true,
  scheduledFor: '2026-12-03T11:00:00+02:00',
  ruleVersion: 1,
};
describe('bounded business-only rule decisions (not execution)', () => {
  it('allows a policy-matching user-requested draft but performs no send', () =>
    expect(evaluateTrustedBusinessRule(rule, request, 0, now)).toEqual({ allowed: true }));
  it.each([
    ['ownerId', '44444444-4444-4444-8444-444444444444'],
    ['connectionId', '55555555-5555-4555-8555-555555555555'],
    ['recipient', '+260970000002'],
    ['category', 'order_update'],
    ['ruleVersion', 2],
  ])('requires review on %s scope change', (key, value) =>
    expect(evaluateTrustedBusinessRule(rule, { ...request, [key]: value }, 0, now)).toEqual({
      allowed: false,
      reason: 'scope_mismatch',
    }),
  );
  it('does not allow unsolicited autonomous or webhook-triggered requests', () =>
    expect(
      evaluateTrustedBusinessRule(rule, { ...request, explicitUserRequest: false }, 0, now),
    ).toEqual({ allowed: false, reason: 'not_authorized' }));
  it.each([
    { enabled: false },
    { revokedAt: '2026-12-03T07:30:00Z' },
    { approvedAt: '2026-12-03T08:30:00Z' },
    { expiresAt: '2026-12-03T08:00:00Z' },
  ])('disabled, revoked, unapproved or expired rules do not authorize', (change) =>
    expect(evaluateTrustedBusinessRule({ ...rule, ...change }, request, 0, now).allowed).toBe(
      false,
    ),
  );
  it('a scheduled time beyond expiry is not allowed even if approved now', () =>
    expect(
      evaluateTrustedBusinessRule(
        rule,
        { ...request, scheduledFor: '2026-12-05T11:00:00+02:00' },
        0,
        now,
      ).allowed,
    ).toBe(false));
  it.each(['11', 'today at11', '2026-12-03T11:00:00', '2026-12-03', 'not a date'])(
    'does not guess ambiguous timestamps: %s',
    (scheduledFor) =>
      expect(evaluateTrustedBusinessRule(rule, { ...request, scheduledFor }, 0, now)).toEqual({
        allowed: false,
        reason: 'invalid_request',
      }),
  );
  it('requires correction of a past due time instead of sending late', () =>
    expect(
      evaluateTrustedBusinessRule(
        rule,
        { ...request, scheduledFor: '2026-12-03T07:59:00Z' },
        0,
        now,
      ).allowed,
    ).toBe(false));
  it('binds the daily counter to a finite nonnegative integer', () => {
    for (const usage of [-1, NaN, Infinity, 0.2])
      expect(evaluateTrustedBusinessRule(rule, request, usage, now)).toEqual({
        allowed: false,
        reason: 'invalid_request',
      });
    expect(evaluateTrustedBusinessRule(rule, request, 3, now)).toEqual({
      allowed: false,
      reason: 'rule_limit',
    });
  });
  it('rejects arbitrary categories, additional capabilities and unbounded rules', () => {
    for (const change of [
      { categories: ['anything'] },
      { categories: ['greeting', 'greeting'] },
      { personalAccount: true },
      { maxPerDay: 0 },
      { maxPerDay: Infinity },
      { allowAiWritten: false },
      { expiresAt: rule.approvedAt },
    ])
      expect(trustedBusinessRuleSchema.safeParse({ ...rule, ...change }).success).toBe(false);
  });
});
