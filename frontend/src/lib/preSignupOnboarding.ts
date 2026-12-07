import type { PrimaryModeId, SubscriptionTierId } from './types';

const PRE_SIGNUP_STORAGE_KEY = 'dove.preSignupOnboarding.v1';

export type PreSignupOnboardingState = {
  countryCode: string;
  countryName: string;
  flag: string;
  timezone: string;
  languageCode: string;
  languageName: string;
  primaryMode: PrimaryModeId;
  useCases: string[];
  gender: string;
  age: number;
  educationLevel: string;
  interestedSkills: string[];
  chosenTier: SubscriptionTierId;
  dreamsText: string;
  completedPreSignup: boolean;
  savedAt: string;
};

export function loadPreSignupOnboarding(): PreSignupOnboardingState | null {
  try {
    const raw = window.localStorage.getItem(PRE_SIGNUP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PreSignupOnboardingState>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!parsed.countryCode || !parsed.primaryMode) return null;
    return {
      countryCode: parsed.countryCode,
      countryName: parsed.countryName ?? 'United States',
      flag: parsed.flag ?? '🌍',
      timezone: parsed.timezone ?? 'UTC',
      languageCode: parsed.languageCode ?? 'en-US',
      languageName: parsed.languageName ?? 'English',
      primaryMode: parsed.primaryMode,
      useCases: Array.isArray(parsed.useCases) ? parsed.useCases : ['personal_coach'],
      gender: parsed.gender ?? 'Prefer not to say',
      age: typeof parsed.age === 'number' && Number.isFinite(parsed.age) ? parsed.age : 29,
      educationLevel: parsed.educationLevel ?? "Bachelor's Degree",
      interestedSkills:
        Array.isArray(parsed.interestedSkills) && parsed.interestedSkills.length > 0
          ? parsed.interestedSkills
          : ['Productivity & Habits'],
      chosenTier: parsed.chosenTier ?? 'free',
      dreamsText: typeof parsed.dreamsText === 'string' ? parsed.dreamsText : '',
      completedPreSignup: Boolean(parsed.completedPreSignup),
      savedAt: parsed.savedAt ?? new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function savePreSignupOnboarding(state: PreSignupOnboardingState): void {
  try {
    window.localStorage.setItem(PRE_SIGNUP_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function clearPreSignupOnboarding(): void {
  try {
    window.localStorage.removeItem(PRE_SIGNUP_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
