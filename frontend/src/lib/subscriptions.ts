import type {
  PrimaryModeId,
  SubscriptionCapabilities,
  SubscriptionPlan,
  SubscriptionTierId,
} from './types';

export type TierEntitlements = {
  tier: SubscriptionTierId;
  limits: SubscriptionPlan['limits'];
  capabilities: SubscriptionCapabilities;
};

const ENTITLEMENTS_BY_TIER: Record<SubscriptionTierId, TierEntitlements> = {
  free: {
    tier: 'free',
    limits: {
      maxActiveHabits: 5,
      aiDailyLimit: 10,
      customerTestDailyLimit: 0,
      voiceDailyLimit: 20,
      streakFreezesPerMonth: 2,
      autoReschedulesPerWeek: 2,
      calendarSyncDailyLimit: 1,
      maxManualBusyBlocks: 5,
    },
    capabilities: {
      allNeuralVoices: false,
      voiceboxStudio: false,
      handsFreeAutoSend: false,
      vacationMode: false,
      customerTest: false,
    },
  },
  plus: {
    tier: 'plus',
    limits: {
      maxActiveHabits: null,
      aiDailyLimit: 100,
      customerTestDailyLimit: 0,
      voiceDailyLimit: 150,
      streakFreezesPerMonth: null,
      autoReschedulesPerWeek: null,
      calendarSyncDailyLimit: null,
      maxManualBusyBlocks: null,
    },
    capabilities: {
      allNeuralVoices: true,
      voiceboxStudio: true,
      handsFreeAutoSend: true,
      vacationMode: true,
      customerTest: false,
    },
  },
  business: {
    tier: 'business',
    limits: {
      maxActiveHabits: null,
      aiDailyLimit: 250,
      customerTestDailyLimit: 10,
      voiceDailyLimit: 500,
      streakFreezesPerMonth: null,
      autoReschedulesPerWeek: null,
      calendarSyncDailyLimit: null,
      maxManualBusyBlocks: null,
    },
    capabilities: {
      allNeuralVoices: true,
      voiceboxStudio: true,
      handsFreeAutoSend: true,
      vacationMode: true,
      customerTest: true,
    },
  },
};

export function getTierEntitlements(
  tier: SubscriptionTierId | null | undefined,
  primaryMode?: PrimaryModeId | string | null,
): TierEntitlements {
  const base =
    tier === 'plus' || tier === 'business'
      ? ENTITLEMENTS_BY_TIER[tier]
      : ENTITLEMENTS_BY_TIER.free;

  if (primaryMode === 'business') {
    const businessLimit =
      base.tier === 'business' ? 10 : base.tier === 'plus' ? 6 : 3;
    return {
      ...base,
      limits: {
        ...base.limits,
        customerTestDailyLimit: businessLimit,
      },
      capabilities: {
        ...base.capabilities,
        customerTest: true,
      },
    };
  }
  return base;
}
