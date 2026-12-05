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
      dailyTokenLimit: 20_000,
      deepTurnsPerDay: 0,
      customerTestDailyLimit: 0,
      customerTestMonthlyLimit: 0,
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
  mid: {
    tier: 'mid',
    limits: {
      maxActiveHabits: null,
      aiDailyLimit: 50,
      dailyTokenLimit: 65_000,
      deepTurnsPerDay: 5,
      customerTestDailyLimit: 0,
      customerTestMonthlyLimit: 0,
      voiceDailyLimit: 80,
      streakFreezesPerMonth: null,
      autoReschedulesPerWeek: null,
      calendarSyncDailyLimit: null,
      maxManualBusyBlocks: null,
    },
    capabilities: {
      allNeuralVoices: true,
      voiceboxStudio: false,
      handsFreeAutoSend: false,
      vacationMode: true,
      customerTest: false,
    },
  },
  plus: {
    tier: 'plus',
    limits: {
      maxActiveHabits: null,
      aiDailyLimit: 100,
      dailyTokenLimit: 100_000,
      deepTurnsPerDay: 15,
      customerTestDailyLimit: 2,
      customerTestMonthlyLimit: null,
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
      customerTest: true,
    },
  },
  ultra: {
    tier: 'ultra',
    limits: {
      maxActiveHabits: null,
      aiDailyLimit: 500,
      dailyTokenLimit: 400_000,
      deepTurnsPerDay: 100,
      customerTestDailyLimit: 15,
      customerTestMonthlyLimit: null,
      voiceDailyLimit: 600,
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

export function normalizeTierId(tier: string | null | undefined): SubscriptionTierId {
  if (tier === 'free' || tier === 'mid' || tier === 'plus' || tier === 'ultra') return tier;
  if (tier === 'business') return 'ultra';
  return 'free';
}

export function getTierEntitlements(
  tier: SubscriptionTierId | string | null | undefined,
  primaryMode?: PrimaryModeId | string | null,
): TierEntitlements {
  const normalized = normalizeTierId(tier);
  const base = ENTITLEMENTS_BY_TIER[normalized];

  if (primaryMode === 'business') {
    if (normalized === 'free') {
      return {
        ...base,
        limits: {
          ...base.limits,
          customerTestDailyLimit: 1,
          customerTestMonthlyLimit: 1,
        },
        capabilities: {
          ...base.capabilities,
          customerTest: true,
        },
      };
    }
    if (normalized === 'mid') {
      return {
        ...base,
        limits: {
          ...base.limits,
          customerTestDailyLimit: 5,
          customerTestMonthlyLimit: 5,
        },
        capabilities: {
          ...base.capabilities,
          customerTest: true,
        },
      };
    }
  }
  return base;
}
