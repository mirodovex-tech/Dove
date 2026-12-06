import { addDays, isDue, todayIn } from './dates';
import { allocateTierClient } from './modes';
import type {
  AiStatus,
  AuthResponse,
  BusyBlock,
  ChatIntent,
  ChatResponse,
  ChatTurn,
  Checkin,
  CheckinPage,
  CheckinStatus,
  CompleteWorkoutResponse,
  CurrentSubscriptionResponse,
  DraftWorkoutRequest,
  DraftWorkoutResponse,
  DreamAnalysisQuestion,
  DreamAnalysisRequest,
  DreamAnalysisResponse,
  HabitWithStats,
  OnboardingProfile,
  OnboardingRequest,
  OnboardingResponse,
  PrimaryModeId,
  SelectSubscriptionResponse,
  SubscriptionAllowances,
  SubscriptionPlan,
  SubscriptionTierId,
  SubscriptionUsage,
  TodayHabit,
  TodayResponse,
  User,
  VoiceStatus,
  WorkoutLibraryResponse,
  WorkoutLog,
  WorkoutPlan,
  WorkoutPlanResponse,
} from './types';
import {
  BODY_PART_GUIDES,
  LOCAL_WORKOUT_EXERCISES,
  buildLocalWorkoutPlan,
} from './workoutCatalog';

const STORE_KEY = 'dove.offline.state.v1';

type OfflineState = {
  user: User | null;
  onboarding: OnboardingProfile | null;
  habits: HabitWithStats[];
  checkins: Record<string, Checkin[]>;
  busyBlocks: BusyBlock[];
  workoutPlan?: WorkoutPlan | null;
  workoutLogs?: WorkoutLog[];
};

const PLANS: SubscriptionPlan[] = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'Starter',
    priceMonthly: 0,
    priceAnnual: 0,
    priceLabel: '$0 / mo',
    annualPriceLabel: '$0 / yr',
    description: 'Essential daily tracking and fast starter Dove chat.',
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
    features: ['Up to 5 active habits', '10 Dove chats/day (14 fast models)', '20 voice clips/day'],
  },
  {
    id: 'mid',
    name: 'Mid',
    tagline: 'Essential',
    priceMonthly: 10,
    priceAnnual: 96,
    priceLabel: '$10 / mo',
    annualPriceLabel: '$96 / yr ($8/mo)',
    description: 'Unlimited habits, smart reasoning, all neural accents, Vacation Mode, and full .ics sync.',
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
    features: ['Unlimited habits', '50 Dove chats/day (23 smart models)', '80 voice clips/day + Vacation Mode'],
  },
  {
    id: 'plus',
    name: 'Plus',
    tagline: 'Value Pro',
    priceMonthly: 15,
    priceAnnual: 144,
    priceLabel: '$15 / mo',
    annualPriceLabel: '$144 / yr ($12/mo)',
    description: 'Voicebox Studio, hands-free voice, 100 chats/day, and 2 Market Tests/day.',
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
    features: ['100 Dove chats/day (31 specialist models)', 'Voicebox Studio & hands-free', '2 Market Tests/day'],
  },
  {
    id: 'ultra',
    name: 'Ultra',
    tagline: 'Maximum Cap',
    priceMonthly: 39,
    priceAnnual: 372,
    priceLabel: '$39 / mo',
    annualPriceLabel: '$372 / yr ($31/mo)',
    description: 'Priority flagship Dove intelligence, 500 chats/day, 600 voice clips/day, and 15 Market Tests/day.',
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
    features: ['500 Dove chats/day (all 38 flagship models)', '600 voice clips/day', '15 Market Tests/day'],
  },
];

function emptyState(): OfflineState {
  return {
    user: null,
    onboarding: null,
    habits: [],
    checkins: {},
    busyBlocks: [],
  };
}

function loadState(): OfflineState {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as Partial<OfflineState>;
    return {
      ...emptyState(),
      ...parsed,
      habits: Array.isArray(parsed.habits) ? parsed.habits : [],
      checkins: parsed.checkins && typeof parsed.checkins === 'object' ? parsed.checkins : {},
      busyBlocks: Array.isArray(parsed.busyBlocks) ? parsed.busyBlocks : [],
    };
  } catch {
    return emptyState();
  }
}

function saveState(state: OfflineState): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function isNativeApkRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  if (window.location.protocol === 'capacitor:') return true;
  if (window.location.hostname === 'localhost' && window.location.port === '') return true;
  return false;
}

function makeHabit(
  input: {
    name: string;
    description?: string | null;
    icon?: string | null;
    color?: string | null;
    schedule: HabitWithStats['schedule'];
    startTime?: string | null;
    durationMinutes?: number | null;
    timeOfDay?: HabitWithStats['timeOfDay'];
    energyLevel?: HabitWithStats['energyLevel'];
    minimumLabel?: string | null;
  },
  index = 0,
): HabitWithStats {
  const now = new Date().toISOString();
  return {
    id: `local-habit-${Date.now()}-${index}`,
    name: input.name,
    description: input.description ?? null,
    icon: input.icon ?? 'Sparkles',
    color: input.color ?? '#10b981',
    schedule: input.schedule,
    startDate: null,
    endDate: null,
    startTime: input.startTime ?? null,
    durationMinutes: input.durationMinutes ?? 20,
    timeOfDay: input.timeOfDay ?? 'morning',
    energyLevel: input.energyLevel ?? 'medium',
    stackedAfterHabitId: null,
    targetValue: null,
    targetUnit: null,
    minimumLabel: input.minimumLabel ?? null,
    reminderTime: null,
    archived: false,
    createdAt: now,
    updatedAt: now,
    stats: {
      completedToday: false,
      currentStreak: 0,
      longestStreak: 0,
      streakUnit: 'days',
      totalCheckins: 0,
      range: { days: 30, completed: 0, scheduled: 30, rate: 0 },
    },
  };
}

function buildStarterHabits(body: OnboardingRequest): HabitWithStats[] {
  const skills = body.interestedSkills ?? [];
  const firstSkill = skills[0] ?? 'Deep Work';
  const secondSkill = skills[1] ?? 'Health & Fitness';
  return [
    makeHabit(
      {
        name: `${firstSkill} Focus Block`,
        description: `Daily deliberate practice toward: ${body.dreamsText.slice(0, 90)}`,
        icon: 'Zap',
        color: '#10b981',
        schedule: { type: 'daily' },
        startTime: '07:00',
        durationMinutes: 30,
        timeOfDay: 'morning',
        energyLevel: 'deep',
        minimumLabel: '10 focused minutes',
      },
      0,
    ),
    makeHabit(
      {
        name: `${secondSkill} Protocol`,
        description: 'Proven daily progression block to keep energy and discipline high.',
        icon: 'Flame',
        color: '#38bdf8',
        schedule: { type: 'specific_days', daysOfWeek: [1, 2, 3, 4, 5] },
        startTime: '17:30',
        durationMinutes: 25,
        timeOfDay: 'evening',
        energyLevel: 'medium',
        minimumLabel: '10 minutes movement',
      },
      1,
    ),
    makeHabit(
      {
        name: 'Evening Reflection & Tomorrow Plan',
        description: 'Review wins, clear open loops, and lock tomorrow’s top priority.',
        icon: 'Moon',
        color: '#a78bfa',
        schedule: { type: 'daily' },
        startTime: '21:00',
        durationMinutes: 10,
        timeOfDay: 'evening',
        energyLevel: 'low',
        minimumLabel: 'Write 1 line',
      },
      2,
    ),
  ];
}

function buildTodayResponse(state: OfflineState, requestedDate?: string): TodayResponse {
  const tz = state.user?.timezone || 'UTC';
  const today = todayIn(tz);
  const date = requestedDate && requestedDate <= today ? requestedDate : today;
  const active = state.habits.filter((h) => !h.archived && isDue(h.schedule, date));

  const todayHabits: TodayHabit[] = active.map((h) => {
    const list = state.checkins[h.id] ?? [];
    const todayEntry = list.find((c) => c.date === date) ?? null;
    const completed = todayEntry?.status === 'completed';
    return {
      id: h.id,
      name: h.name,
      description: h.description,
      color: h.color,
      icon: h.icon,
      schedule: h.schedule,
      startDate: h.startDate,
      endDate: h.endDate,
      startTime: h.startTime,
      durationMinutes: h.durationMinutes,
      timeOfDay: h.timeOfDay,
      effectiveSection: h.timeOfDay ?? 'anytime',
      energyLevel: h.energyLevel,
      stackedAfterHabitId: h.stackedAfterHabitId,
      stackedAfterHabitName: null,
      targetValue: h.targetValue,
      targetUnit: h.targetUnit,
      minimumLabel: h.minimumLabel,
      reminderTime: h.reminderTime,
      completed,
      status: todayEntry?.status ?? 'pending',
      progressValue: todayEntry?.progressValue ?? null,
      isMinimum: todayEntry?.isMinimum ?? false,
      note: todayEntry?.note ?? null,
      isRescheduled: false,
      originalDate: null,
      conflicts: [],
    };
  });

  const completed = todayHabits.filter((h) => h.completed).length;
  const plannedMinutes = todayHabits.reduce((sum, h) => sum + (h.durationMinutes ?? 20), 0);

  return {
    date,
    timezone: tz,
    isVacation: false,
    vacationStart: null,
    vacationEnd: null,
    availability: {
      wakeTime: state.user?.wakeTime ?? '06:30',
      sleepTime: state.user?.sleepTime ?? '22:30',
      workHoursJson: state.user?.workHoursJson ?? [],
      totalAvailableMinutes: 960,
      plannedMinutes,
      busyMinutes: 0,
      freeMinutes: Math.max(0, 960 - plannedMinutes),
      overbooked: false,
    },
    habits: todayHabits,
    conflicts: [],
    busyBlocks: state.busyBlocks.filter((b) => b.date === date),
    missedSuggestions: [],
    statusCounts: {
      partial: todayHabits.filter((h) => h.status === 'partial').length,
      frozen: todayHabits.filter((h) => h.status === 'frozen').length,
    },
    summary: {
      total: todayHabits.length,
      completed,
      remaining: Math.max(0, todayHabits.length - completed),
    },
  };
}

function buildPlanDetails(state: OfflineState): {
  currentTier: SubscriptionTierId;
  plan: SubscriptionPlan;
  usage: SubscriptionUsage;
  allowances: SubscriptionAllowances;
} {
  const tierId: SubscriptionTierId = state.user?.subscriptionTier ?? 'free';
  const plan = PLANS.find((p) => p.id === tierId) ?? PLANS[0];
  return {
    currentTier: tierId,
    plan,
    usage: {
      activeHabits: state.habits.filter((h) => !h.archived).length,
      maxActiveHabits: plan.limits.maxActiveHabits,
      aiDailyLimit: plan.limits.aiDailyLimit,
      customerTestDailyLimit: plan.limits.customerTestDailyLimit,
    },
    allowances: {
      voiceDailyLimit: plan.limits.voiceDailyLimit,
      streakFreezesUsedThisMonth: 0,
      streakFreezesPerMonth: plan.limits.streakFreezesPerMonth,
      autoReschedulesUsedThisWeek: 0,
      autoReschedulesPerWeek: plan.limits.autoReschedulesPerWeek,
      manualBusyBlocks: state.busyBlocks.length,
      maxManualBusyBlocks: plan.limits.maxManualBusyBlocks,
      calendarSyncDailyLimit: plan.limits.calendarSyncDailyLimit,
      capabilities: plan.capabilities,
    },
  };
}

export const offlineStore = {
  register(body: {
    email: string;
    password: string;
    name: string;
    timezone: string;
    avatarId?: string | null;
    bodyWeightKg?: number | null;
    heightCm?: number | null;
    primaryMode?: PrimaryModeId;
    useCases?: string[];
  }): AuthResponse {
    const state = emptyState();
    const user: User = {
      id: `local-user-${Date.now()}`,
      email: body.email.trim().toLowerCase(),
      name: body.name.trim() || 'Dove Explorer',
      avatarId: body.avatarId ?? null,
      bodyWeightKg: body.bodyWeightKg ?? null,
      heightCm: body.heightCm ?? null,
      timezone: body.timezone || 'UTC',
      weekStartsOn: 1,
      wakeTime: '06:30',
      sleepTime: '22:30',
      workHoursJson: [],
      calendarFeedToken: 'local-feed',
      calendarIcsUrl: null,
      vacationStart: null,
      vacationEnd: null,
      subscriptionTier: 'free',
      primaryMode: body.primaryMode ?? 'coach',
      useCases: body.useCases ?? [],
      tierAllocationReason: null,
      onboardingCompleted: false,
      createdAt: new Date().toISOString(),
    };
    state.user = user;
    saveState(state);
    return {
      user,
      accessToken: 'offline-local-access-token',
      refreshToken: 'offline-local-refresh-token',
    };
  },

  login(body: {
    email: string;
    password: string;
    primaryMode?: PrimaryModeId;
    useCases?: string[];
  }): AuthResponse {
    const state = loadState();
    const cleanEmail = body.email.trim().toLowerCase();
    if (state.user && (state.user.email === cleanEmail || cleanEmail === 'demo@example.com')) {
      if (body.primaryMode || body.useCases) {
        state.user = {
          ...state.user,
          ...(body.primaryMode ? { primaryMode: body.primaryMode } : {}),
          ...(body.useCases ? { useCases: body.useCases } : {}),
        };
        saveState(state);
      }
      return {
        user: state.user,
        accessToken: 'offline-local-access-token',
        refreshToken: 'offline-local-refresh-token',
      };
    }
    const isDemo = cleanEmail === 'demo@example.com';
    const user: User = {
      id: `local-user-${Date.now()}`,
      email: cleanEmail || 'demo@example.com',
      name: isDemo ? 'Alex Rivera' : cleanEmail.split('@')[0] || 'Dove User',
      avatarId: 'preset:obsidian-wing',
      bodyWeightKg: null,
      heightCm: null,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      weekStartsOn: 1,
      wakeTime: '06:30',
      sleepTime: '22:30',
      workHoursJson: [],
      calendarFeedToken: 'local-feed',
      calendarIcsUrl: null,
      vacationStart: null,
      vacationEnd: null,
      subscriptionTier: isDemo ? 'ultra' : 'free',
      primaryMode: body.primaryMode ?? 'coach',
      useCases: body.useCases ?? [],
      tierAllocationReason: null,
      onboardingCompleted: true,
      createdAt: new Date().toISOString(),
    };
    const nextState: OfflineState = {
      ...emptyState(),
      user,
      habits: buildStarterHabits({
        gender: 'Prefer not to say',
        age: 26,
        educationLevel: "Bachelor's Degree",
        interestedSkills: ['Software & Tech', 'Health & Fitness'],
        dreamsText: 'Build extraordinary daily discipline and launch a new product.',
      }),
    };
    saveState(nextState);
    return {
      user,
      accessToken: 'offline-local-access-token',
      refreshToken: 'offline-local-refresh-token',
    };
  },

  me(): { user: User } {
    const state = loadState();
    if (!state.user) {
      throw new Error('No local offline session found.');
    }
    return { user: state.user };
  },

  updateProfile(patch: Partial<User>): { user: User } {
    const state = loadState();
    if (!state.user) throw new Error('Not signed in');
    state.user = { ...state.user, ...patch };
    saveState(state);
    return { user: state.user };
  },

  analyzeDream(body: DreamAnalysisRequest): DreamAnalysisResponse {
    const state = loadState();
    const firstName = state.user?.name?.trim().split(/\s+/)[0] || null;
    const raw = body.dreamsText.trim();
    const lower = raw.toLowerCase();
    const clarifications = body.clarifications ?? [];
    const words = raw.split(/\s+/).filter(Boolean);
    const vague =
      /\b(be great|be successful|get rich|make money|be better|be happy|change my life|be the best|succeed)\b/i.test(
        lower,
      );
    const hasDomain =
      /\b(app|saas|software|ai|code|business|company|startup|brand|fitness|muscle|weight|run|design|write|book|invest|career|job)\b/i.test(
        lower,
      );
    const hasMetric = /(\d+|\$|%|kg|lbs|users|clients|sales|hours|mins)/i.test(lower);
    let score = 28 + (words.length >= 6 ? 12 : 0) + (hasDomain ? 20 : 0) + (hasMetric ? 18 : 0);
    if (vague && !hasMetric) score -= 18;
    score += Math.min(40, clarifications.length * 15);
    score = Math.max(15, Math.min(98, score));

    const missing: string[] = [];
    if (!hasDomain && !clarifications.some((c) => c.questionId === 'exact_target')) {
      missing.push('Exact domain or tangible outcome');
    }
    if (!hasMetric && !clarifications.some((c) => c.questionId === 'milestone_90d')) {
      missing.push('Measurable 90-day milestone');
    }
    if (!clarifications.some((c) => c.questionId === 'daily_budget')) {
      missing.push('Daily time budget & preferred clock window');
    }

    const followUpQuestions: DreamAnalysisQuestion[] = [];
    if (!hasDomain && !clarifications.some((c) => c.questionId === 'exact_target')) {
      followUpQuestions.push({
        id: 'exact_target',
        question: 'What exact outcome does that look like for you first?',
        whyItMatters: 'Turns a broad wish into concrete daily execution blocks.',
        quickOptions: [
          'Launch a profitable business or side project',
          'Master a high-value technical or creative skill',
          'Transform my fitness & physical strength',
          'Advance my career or academic standing',
        ],
        placeholder: 'e.g. Build a SaaS tool reaching my first 10 customers',
      });
    }
    if (!hasMetric && !clarifications.some((c) => c.questionId === 'milestone_90d')) {
      followUpQuestions.push({
        id: 'milestone_90d',
        question: 'What measurable milestone in 90 days proves you are winning?',
        whyItMatters: 'Lets Dove pace your weekly intensity accurately.',
        quickOptions: [
          'Ship 1 complete project or portfolio piece',
          'Land my first 5 paying customers or clients',
          'Complete 36 structured training sessions',
        ],
        placeholder: 'e.g. Ship MVP and get 20 user signups',
      });
    }
    if (!clarifications.some((c) => c.questionId === 'daily_budget')) {
      followUpQuestions.push({
        id: 'daily_budget',
        question: 'How many minutes per day—and at what time—can you protect?',
        whyItMatters: 'Calibrates exact calendar times and realistic durations.',
        quickOptions: [
          '30 mins in the morning',
          '45–60 mins in the evening',
          '90+ mins split morning & evening',
        ],
        placeholder: 'e.g. 45 mins at 7:00 AM',
      });
    }

    const isSpecific = score >= 70 && missing.length <= 1;
    const prefix = firstName ? `${firstName}, ` : '';
    const warmPraise = isSpecific
      ? `${prefix}that is a truly inspiring, focused dream—defining the details like that shows real commitment.`
      : `${prefix}I love the ambition and heart behind your dream—aiming high takes real courage.`;
    const scheduleTransitionLine = "Okay, I'll get you right on schedule for your dreams.";
    return {
      specificityScore: score,
      isSpecific,
      clarityVerdict: score >= 80 ? 'crystal_clear' : score >= 62 ? 'mostly_clear' : 'needs_clarity',
      strengths: ['Clear personal drive and commitment to daily progress.'],
      missingDimensions: missing,
      critiqueSummary: isSpecific
        ? `Your dream is clear and schedulable (${score}/100).`
        : `Great ambition (${score}/100), and narrowing down the exact outcome and daily schedule window will make your plan far more personal.`,
      warmPraise,
      scheduleTransitionLine,
      spokenScript: `${warmPraise} ${scheduleTransitionLine}`,
      followUpQuestions,
      refinedDreamPreview:
        clarifications.length > 0
          ? `${raw} — ${clarifications.map((c) => c.answer).join(' · ')}`
          : raw,
      analyzedBy: 'heuristic',
    };
  },

  completeOnboarding(body: OnboardingRequest): OnboardingResponse {
    const state = loadState();
    const user = state.user ?? this.login({ email: 'user@dove.local', password: '' }).user;
    const primaryMode = body.primaryMode ?? user.primaryMode ?? 'coach';
    const useCases = body.useCases ?? user.useCases ?? [];
    const allocation = allocateTierClient({
      primaryMode,
      useCases,
      dreamsText: body.dreamsText,
    });
    const updatedUser: User = {
      ...user,
      primaryMode,
      useCases,
      subscriptionTier: allocation.tier,
      tierAllocationReason: allocation.reason,
      onboardingCompleted: true,
    };
    const skills = body.interestedSkills ?? [];
    const starterHabits = buildStarterHabits({ ...body, interestedSkills: skills });
    const strategyNote = `Locked in ${starterHabits.length} daily blocks around ${(skills.length > 0 ? skills : ['your goals']).slice(0, 2).join(' & ')} on your device.`;
    const profile: OnboardingProfile = {
      gender: body.gender ?? null,
      age: body.age ?? null,
      educationLevel: body.educationLevel ?? null,
      interestedSkills: skills,
      dreamsText: body.dreamsText,
      onboardingPlanNote: strategyNote,
      onboardingCompleted: true,
      primaryMode,
      useCases,
      tierAllocationReason: allocation.reason,
    };
    state.user = updatedUser;
    state.onboarding = profile;
    if (state.habits.length === 0) state.habits = starterHabits;
    saveState(state);
    return {
      user: updatedUser,
      profile,
      allocatedTier: allocation.tier,
      thinkingPower: allocation.thinkingPower,
      tierAllocationReason: allocation.reason,
      habits: starterHabits,
      strategyNote,
      generatedBy: 'fallback',
      warning: null,
    };
  },

  getOnboarding(): OnboardingProfile {
    const state = loadState();
    return (
      state.onboarding ?? {
        gender: null,
        age: null,
        educationLevel: null,
        interestedSkills: [],
        dreamsText: null,
        onboardingPlanNote: null,
        onboardingCompleted: Boolean(state.user?.onboardingCompleted),
        primaryMode: state.user?.primaryMode ?? 'coach',
        useCases: state.user?.useCases ?? [],
        tierAllocationReason: state.user?.tierAllocationReason ?? null,
      }
    );
  },

  subscriptionPlans(): { plans: SubscriptionPlan[] } {
    return { plans: PLANS };
  },

  subscription(): CurrentSubscriptionResponse {
    const state = loadState();
    return {
      ...buildPlanDetails(state),
      plans: PLANS,
    };
  },

  selectSubscription(tierId: SubscriptionTierId): SelectSubscriptionResponse {
    const state = loadState();
    if (!state.user) throw new Error('Not signed in');
    state.user = { ...state.user, subscriptionTier: tierId };
    saveState(state);
    return {
      user: state.user,
      ...buildPlanDetails(state),
    };
  },

  today(date?: string): TodayResponse {
    return buildTodayResponse(loadState(), date);
  },

  habits(includeArchived: boolean): { habits: HabitWithStats[] } {
    const state = loadState();
    const items = includeArchived ? state.habits : state.habits.filter((h) => !h.archived);
    return { habits: items };
  },

  habit(habitId: string): HabitWithStats {
    const state = loadState();
    const found = state.habits.find((h) => h.id === habitId);
    if (!found) throw new Error('Habit not found');
    return found;
  },

  createHabit(body: Record<string, unknown>): HabitWithStats {
    const state = loadState();
    const created = makeHabit(
      {
        name: String(body.name ?? 'New Habit'),
        description: (body.description as string | null) ?? null,
        icon: (body.icon as string | null) ?? 'Sparkles',
        color: (body.color as string | null) ?? '#10b981',
        schedule: (body.schedule as HabitWithStats['schedule']) ?? { type: 'daily' },
        startTime: (body.startTime as string | null) ?? null,
        durationMinutes: (body.durationMinutes as number | null) ?? 20,
        timeOfDay: (body.timeOfDay as HabitWithStats['timeOfDay']) ?? 'anytime',
        energyLevel: (body.energyLevel as HabitWithStats['energyLevel']) ?? 'medium',
        minimumLabel: (body.minimumLabel as string | null) ?? null,
      },
      state.habits.length,
    );
    state.habits.push(created);
    saveState(state);
    return created;
  },

  updateHabit(habitId: string, body: Partial<HabitWithStats>): HabitWithStats {
    const state = loadState();
    const idx = state.habits.findIndex((h) => h.id === habitId);
    if (idx === -1) throw new Error('Habit not found');
    state.habits[idx] = { ...state.habits[idx], ...body, updatedAt: new Date().toISOString() };
    saveState(state);
    return state.habits[idx];
  },

  deleteHabit(habitId: string): void {
    const state = loadState();
    state.habits = state.habits.filter((h) => h.id !== habitId);
    delete state.checkins[habitId];
    saveState(state);
  },

  checkins(habitId: string): CheckinPage {
    const state = loadState();
    const list = state.checkins[habitId] ?? [];
    return { checkins: list, total: list.length, limit: 200, offset: 0 };
  },

  checkin(
    habitId: string,
    date: string,
    payload?: {
      note?: string | null;
      status?: CheckinStatus;
      isMinimum?: boolean;
      progressValue?: number | null;
    },
  ): Checkin {
    const state = loadState();
    const now = new Date().toISOString();
    const entry: Checkin = {
      id: `local-chk-${Date.now()}`,
      habitId,
      date,
      status: payload?.status ?? 'completed',
      note: payload?.note ?? null,
      progressValue: payload?.progressValue ?? null,
      isMinimum: payload?.isMinimum ?? false,
      createdAt: now,
      updatedAt: now,
    };
    const list = state.checkins[habitId] ?? [];
    const filtered = list.filter((c) => c.date !== date);
    filtered.unshift(entry);
    state.checkins[habitId] = filtered;
    const h = state.habits.find((item) => item.id === habitId);
    if (h) {
      const today = todayIn(state.user?.timezone || 'UTC');
      const doneDates = new Set(
        filtered.filter((c) => c.status === 'completed' || c.status === 'frozen').map((c) => c.date),
      );
      let streak = 0;
      let cursor = doneDates.has(today) ? today : addDays(today, -1);
      while (doneDates.has(cursor) && streak < 365) {
        streak += 1;
        cursor = addDays(cursor, -1);
      }
      const doneTotal = filtered.filter((c) => c.status === 'completed').length;
      h.stats = {
        ...h.stats,
        completedToday: doneDates.has(today),
        totalCheckins: doneTotal,
        currentStreak: streak,
        longestStreak: Math.max(h.stats.longestStreak, streak),
        range: {
          days: 30,
          completed: doneTotal,
          scheduled: 30,
          rate: Math.min(1, doneTotal / 30),
        },
      };
    }
    saveState(state);
    return entry;
  },

  uncheck(habitId: string, date: string): void {
    const state = loadState();
    const list = state.checkins[habitId] ?? [];
    const remaining = list.filter((c) => c.date !== date);
    state.checkins[habitId] = remaining;
    const h = state.habits.find((item) => item.id === habitId);
    if (h) {
      const today = todayIn(state.user?.timezone || 'UTC');
      const doneDates = new Set(
        remaining.filter((c) => c.status === 'completed' || c.status === 'frozen').map((c) => c.date),
      );
      let streak = 0;
      let cursor = doneDates.has(today) ? today : addDays(today, -1);
      while (doneDates.has(cursor) && streak < 365) {
        streak += 1;
        cursor = addDays(cursor, -1);
      }
      const doneTotal = remaining.filter((c) => c.status === 'completed').length;
      h.stats = {
        ...h.stats,
        completedToday: doneDates.has(today),
        totalCheckins: doneTotal,
        currentStreak: streak,
        range: {
          days: 30,
          completed: doneTotal,
          scheduled: 30,
          rate: Math.min(1, doneTotal / 30),
        },
      };
    }
    saveState(state);
  },

  aiStatus(): AiStatus {
    return { configured: true, model: 'dove-edge-local', videoSearch: false };
  },

  voiceStatus(): VoiceStatus {
    return {
      configured: false,
      provider: 'browser',
      providerLabel: 'On-Device Instant Voice',
      defaultVoice: 'instant',
      voices: [],
    };
  },

  chat(message: string, history: ChatTurn[], intent: ChatIntent): ChatResponse {
    const state = loadState();
    const trimmed = message.trim();
    const lower = trimmed.toLowerCase();
    const today = buildTodayResponse(state);
    const todayDate = today.date;
    const actions: Array<{ tool: string; summary: string }> = [];

    if (/(who made|created|built)\s+dove/.test(lower)) {
      const body =
        'Dove was made by a group of friends who call themselves Mirodove — and honestly, they prefer to keep their identities a secret for now!';
      return {
        bubble_mood: 'celebratory',
        cards: [
          {
            type: 'dove_message',
            title: 'About Mirodove',
            body,
            items: null,
            video_query: null,
            action_label: null,
          },
        ],
        quick_replies: ['Consistency score', 'List my habits'],
        actions,
        history: [...history, { role: 'user', content: message }, { role: 'assistant', content: body }],
      };
    }

    // Batch check-in offline
    if (/^(complete|check\s*off|finish|mark)\s+(all|every)/i.test(lower)) {
      const pending = today.habits.filter((h) => h.status === 'pending' || h.status === 'partial');
      for (const h of pending) {
        this.checkin(h.id, todayDate, { status: 'completed' });
      }
      const msg =
        pending.length > 0
          ? `Checked off ${pending.length} habits (${pending.map((p) => p.name).join(', ')}) locally on-device.`
          : 'All scheduled habits for today are already complete.';
      if (pending.length > 0) {
        actions.push({ tool: 'batch_checkin', summary: `Completed ${pending.length} habits` });
      }
      return {
        bubble_mood: 'celebratory',
        cards: [
          {
            type: 'dove_message',
            title: pending.length > 0 ? `Completed ${pending.length} habits` : 'All done today',
            body: msg,
            items: pending.length > 0 ? pending.map((p) => p.name) : null,
            video_query: null,
            action_label: null,
          },
        ],
        quick_replies: ['Consistency score', 'List my habits'],
        actions,
        history: [...history, { role: 'user', content: message }, { role: 'assistant', content: msg }],
      };
    }

    // Add habit offline: "add habit <name>" or "create habit <name>"
    const addMatch = trimmed.match(/^(?:add|create|new)\s+(?:a\s+)?habit(?:\s+to|\s*:)?\s+(.+)$/i);
    if (addMatch && addMatch[1].trim().length >= 2) {
      const habitName = addMatch[1].trim().slice(0, 80);
      this.createHabit({ name: habitName, schedule: { type: 'daily' } });
      actions.push({ tool: 'create_habit', summary: `Created habit "${habitName}" (Every day)` });
      const msg = `Created "${habitName}" as a daily habit on your device.`;
      return {
        bubble_mood: 'celebratory',
        cards: [
          {
            type: 'dove_message',
            title: 'Habit created',
            body: msg,
            items: null,
            video_query: null,
            action_label: null,
          },
        ],
        quick_replies: ['List my habits', 'Consistency score'],
        actions,
        history: [...history, { role: 'user', content: message }, { role: 'assistant', content: msg }],
      };
    }

    // Single check-in offline: "mark/check off/complete <name>"
    const checkMatch = trimmed.match(/^(?:mark|check off|check|log|complete|finish|did)\s+(.+?)(?:\s+(?:as\s+)?(?:done|completed?|today))?[!.\s]*$/i);
    if (checkMatch) {
      const target = checkMatch[1].trim().toLowerCase().replace(/^my\s+/, '');
      const found = today.habits.find(
        (h) => h.name.toLowerCase() === target || h.name.toLowerCase().includes(target),
      );
      if (found) {
        this.checkin(found.id, todayDate, { status: 'completed' });
        actions.push({ tool: 'log_checkin', summary: `Marked "${found.name}" done` });
        const msg = `Marked "${found.name}" complete for today on-device.`;
        return {
          bubble_mood: 'celebratory',
          cards: [
            {
              type: 'dove_message',
              title: 'Nice work',
              body: msg,
              items: null,
              video_query: null,
              action_label: null,
            },
          ],
          quick_replies: ['Consistency score', 'Complete all today'],
          actions,
          history: [...history, { role: 'user', content: message }, { role: 'assistant', content: msg }],
        };
      }
    }

    // List or consistency/progress report offline
    if (
      intent === 'check_in' ||
      /consistency|stats|analytics|habit|progress|today|streak|list|summary|how am i/i.test(lower)
    ) {
      const active = state.habits.filter((h) => !h.archived);
      const avg30 =
        active.length > 0
          ? Math.round(
              (active.reduce((sum, h) => sum + (h.stats?.range.rate ?? 0), 0) / active.length) * 100,
            )
          : 0;
      const topHabit = [...active].sort(
        (a, b) => (b.stats?.currentStreak ?? 0) - (a.stats?.currentStreak ?? 0),
      )[0];
      const rate =
        today.summary.total > 0 ? Math.round((today.summary.completed / today.summary.total) * 100) : 0;
      const replyBody = `Today you completed ${today.summary.completed} of ${today.summary.total} habits (${rate}%). Overall consistency sits at ${avg30}%.`;
      return {
        bubble_mood: rate >= 75 ? 'celebratory' : 'focused',
        cards: [
          {
            type: 'dove_message',
            title: `Consistency Score: ${avg30}%`,
            body: replyBody,
            items: null,
            video_query: null,
            action_label: null,
          },
          {
            type: 'insight_stat',
            title: 'On-Device Metrics',
            body: 'Live local habit telemetry.',
            items: [
              `Today: ${today.summary.completed}/${today.summary.total} completed (${rate}%)`,
              `Remaining today: ${today.summary.remaining}`,
              `Active habits: ${active.length}`,
              ...(topHabit
                ? [`Top streak: ${topHabit.name} (${topHabit.stats?.currentStreak ?? 0}d)`]
                : []),
            ],
            video_query: null,
            action_label: null,
          },
        ],
        quick_replies: ['Complete all today', 'Add habit Read 15m'],
        actions,
        history: [
          ...history,
          { role: 'user', content: message },
          { role: 'assistant', content: replyBody },
        ],
      };
    }

    const replyBody =
      'Running in Offline Device Mode. I can check off habits, create habits, complete all remaining tasks, or analyze your consistency locally. Connect your live server URL in Settings for cloud Dove & live web search.';

    return {
      bubble_mood: 'encouraging',
      cards: [
        {
          type: 'dove_message',
          title: 'Dove · On-Device Intelligence',
          body: replyBody,
          items: null,
          video_query: null,
          action_label: null,
        },
      ],
      quick_replies: ['Consistency score', 'Complete all today'],
      actions,
      history: [...history, { role: 'user', content: message }, { role: 'assistant', content: replyBody }],
    };
  },

  workoutLibrary(): WorkoutLibraryResponse {
    return {
      bodyParts: BODY_PART_GUIDES,
      exercises: LOCAL_WORKOUT_EXERCISES,
    };
  },

  workoutPlan(): WorkoutPlanResponse {
    const state = loadState();
    return {
      plan: state.workoutPlan ?? null,
      recentLogs: state.workoutLogs ?? [],
    };
  },

  draftWorkout(body: DraftWorkoutRequest): DraftWorkoutResponse {
    const state = loadState();
    const plan = buildLocalWorkoutPlan(body);
    if (body.savePlan !== false) {
      state.workoutPlan = plan;
      saveState(state);
    }
    return {
      plan,
      generatedBy: 'encyclopedia_engine',
      habitCreated: false,
    };
  },

  completeWorkout(body: {
    planId?: string | null;
    dayIndex: number;
    focusTitle: string;
    exercisesCompleted: number;
    durationSeconds: number;
  }): CompleteWorkoutResponse {
    const state = loadState();
    const log: WorkoutLog = {
      id: `local-wlog-${Date.now()}`,
      planId: body.planId ?? null,
      dayIndex: body.dayIndex,
      focusTitle: body.focusTitle,
      exercisesCompleted: body.exercisesCompleted,
      durationSeconds: body.durationSeconds,
      xpEarned: 2,
      completedAt: new Date().toISOString(),
    };
    state.workoutLogs = [log, ...(state.workoutLogs ?? [])].slice(0, 14);
    saveState(state);
    return { log, xpEarned: 2 };
  },
};
