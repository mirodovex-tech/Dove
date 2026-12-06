/** Shapes returned by the API. They mirror backend/src/schemas. */

export type SubscriptionTierId = 'free' | 'mid' | 'plus' | 'ultra';
export type PaidSubscriptionTierId = 'mid' | 'plus' | 'ultra';

export type PrimaryModeId = 'chat' | 'coach' | 'business' | 'secretary';

export type SubscriptionCapabilities = {
  allNeuralVoices: boolean;
  voiceboxStudio: boolean;
  handsFreeAutoSend: boolean;
  vacationMode: boolean;
  customerTest: boolean;
};

export type BillingCycle = 'monthly' | 'annual';
export type PaymentGatewayProvider = 'stripe' | 'flutterwave';

export type PaymentGatewayStatus = {
  stripe: boolean;
  flutterwave: boolean;
  sandboxAllowed: boolean;
  strictProduction: boolean;
};

export type PaymentInvoiceItem = {
  id: string;
  provider: string;
  txRef: string;
  tier: string;
  billingCycle: string;
  amountCents: number;
  currency: string;
  status: string;
  receiptUrl: string | null;
  paidAt: string | null;
  createdAt: string;
};

export type SubscriptionPlan = {
  id: SubscriptionTierId;
  name: string;
  tagline: string;
  priceMonthly: number;
  priceAnnual?: number;
  priceLabel: string;
  annualPriceLabel?: string;
  description: string;
  limits: {
    maxActiveHabits: number | null;
    aiDailyLimit: number;
    dailyTokenLimit?: number;
    deepTurnsPerDay?: number;
    customerTestDailyLimit: number;
    customerTestMonthlyLimit?: number | null;
    voiceDailyLimit: number;
    streakFreezesPerMonth: number | null;
    autoReschedulesPerWeek: number | null;
    calendarSyncDailyLimit: number | null;
    maxManualBusyBlocks: number | null;
  };
  capabilities: SubscriptionCapabilities;
  features: string[];
};

export type SubscriptionUsage = {
  activeHabits: number;
  maxActiveHabits: number | null;
  aiDailyLimit: number;
  customerTestDailyLimit: number;
};

export type SubscriptionAllowances = {
  voiceDailyLimit: number;
  dailyTokenLimit?: number;
  deepTurnsPerDay?: number;
  customerTestMonthlyLimit?: number | null;
  streakFreezesUsedThisMonth: number;
  streakFreezesPerMonth: number | null;
  autoReschedulesUsedThisWeek: number;
  autoReschedulesPerWeek: number | null;
  manualBusyBlocks: number;
  maxManualBusyBlocks: number | null;
  calendarSyncDailyLimit: number | null;
  capabilities: SubscriptionCapabilities;
};

export type CurrentSubscriptionResponse = {
  currentTier: SubscriptionTierId;
  plan: SubscriptionPlan;
  usage: SubscriptionUsage;
  allowances: SubscriptionAllowances;
  plans: SubscriptionPlan[];
};

export type SelectSubscriptionResponse = {
  user: User;
  currentTier: SubscriptionTierId;
  plan: SubscriptionPlan;
  usage: SubscriptionUsage;
  allowances: SubscriptionAllowances;
};

export type WorkWindow = {
  days: number[];
  start: string;
  end: string;
  label?: string;
};

export type User = {
  id: string;
  email: string;
  name: string;
  avatarId: string | null;
  bodyWeightKg: number | null;
  heightCm: number | null;
  timezone: string;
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

export type ContentReportItem = {
  id: string;
  targetType: string;
  targetId: string;
  reportedUserId: string | null;
  reason: string;
  details: string | null;
  status: string;
  createdAt: string;
};

export type BlockedUserItem = {
  id: string;
  blockedTargetId: string;
  blockedLabel: string | null;
  reason: string | null;
  createdAt: string;
};

export type DreamClarificationAnswer = {
  questionId: string;
  question: string;
  answer: string;
};

export type DreamAnalysisRequest = {
  dreamsText: string;
  gender?: string;
  age?: number;
  educationLevel?: string;
  interestedSkills?: string[];
  primaryMode?: PrimaryModeId;
  useCases?: string[];
  country?: string;
  language?: string;
  clarifications?: DreamClarificationAnswer[];
};

export type DreamAnalysisQuestion = {
  id: string;
  question: string;
  whyItMatters: string;
  quickOptions: string[];
  placeholder: string;
};

export type DreamAnalysisResponse = {
  specificityScore: number;
  isSpecific: boolean;
  clarityVerdict: 'needs_clarity' | 'mostly_clear' | 'crystal_clear';
  strengths: string[];
  missingDimensions: string[];
  critiqueSummary: string;
  warmPraise: string;
  scheduleTransitionLine: string;
  spokenScript: string;
  followUpQuestions: DreamAnalysisQuestion[];
  refinedDreamPreview: string;
  analyzedBy: 'ai' | 'heuristic';
};

export type OnboardingRequest = {
  gender?: string;
  age?: number;
  educationLevel?: string;
  interestedSkills?: string[];
  dreamsText: string;
  primaryMode?: PrimaryModeId;
  useCases?: string[];
  clarifications?: DreamClarificationAnswer[];
};

export type OnboardingProfile = {
  gender: string | null;
  age: number | null;
  educationLevel: string | null;
  interestedSkills: string[];
  dreamsText: string | null;
  onboardingPlanNote: string | null;
  onboardingCompleted: boolean;
  primaryMode: PrimaryModeId;
  useCases: string[];
  tierAllocationReason: string | null;
};

export type OnboardingResponse = {
  user: User;
  profile: OnboardingProfile;
  allocatedTier: SubscriptionTierId;
  thinkingPower: string;
  tierAllocationReason: string;
  strategyNote: string;
  generatedBy: 'ai' | 'fallback';
  warning: string | null;
  habits: HabitWithStats[];
};

export type AuthResponse = {
  user: User;
  accessToken: string;
  refreshToken: string;
};

export type Schedule =
  | { type: 'daily' }
  | { type: 'specific_days'; daysOfWeek: number[] }
  | { type: 'times_per_week'; targetPerWeek: number }
  | { type: 'every_n_days'; intervalDays: number }
  | { type: 'monthly'; dayOfMonth: number };

export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'anytime';
export type EnergyLevel = 'low' | 'medium' | 'deep';
export type CheckinStatus = 'completed' | 'partial' | 'frozen';

export type Habit = {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  icon: string | null;
  schedule: Schedule;
  startDate: string | null;
  endDate: string | null;
  startTime: string | null;
  durationMinutes: number | null;
  timeOfDay: TimeOfDay | null;
  energyLevel: EnergyLevel | null;
  stackedAfterHabitId: string | null;
  targetValue: number | null;
  targetUnit: string | null;
  minimumLabel: string | null;
  reminderTime: string | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
};

export type HabitStats = {
  completedToday: boolean;
  currentStreak: number;
  longestStreak: number;
  streakUnit: 'days' | 'weeks';
  totalCheckins: number;
  range: { days: number; completed: number; scheduled: number; rate: number };
};

export type HabitWithStats = Habit & { stats: HabitStats };

export type TodayHabit = {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  icon: string | null;
  schedule: Schedule;
  startDate: string | null;
  endDate: string | null;
  startTime: string | null;
  durationMinutes: number | null;
  timeOfDay: TimeOfDay | null;
  effectiveSection: TimeOfDay;
  energyLevel: EnergyLevel | null;
  stackedAfterHabitId: string | null;
  stackedAfterHabitName: string | null;
  targetValue: number | null;
  targetUnit: string | null;
  minimumLabel: string | null;
  reminderTime: string | null;
  completed: boolean;
  status: 'pending' | CheckinStatus;
  progressValue: number | null;
  isMinimum: boolean;
  note: string | null;
  isRescheduled: boolean;
  originalDate: string | null;
  conflicts: string[];
};

export type ScheduleConflict = {
  habitId: string;
  habitName: string;
  type: 'habit_overlap' | 'busy_conflict' | 'work_conflict' | 'outside_awake';
  message: string;
  withTitle?: string;
  startTime: string;
  endTime: string;
};

export type MissedSuggestion = {
  habitId: string;
  habitName: string;
  icon: string | null;
  color: string | null;
  originalDate: string;
  suggestedStartTime: string | null;
  durationMinutes: number;
  reason: string;
};

export type BusyBlock = {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  source: string;
};

export type TodayResponse = {
  date: string;
  timezone: string;
  isVacation: boolean;
  vacationStart: string | null;
  vacationEnd: string | null;
  availability: {
    wakeTime: string;
    sleepTime: string;
    workHoursJson: WorkWindow[];
    totalAvailableMinutes: number;
    plannedMinutes: number;
    busyMinutes: number;
    freeMinutes: number;
    overbooked: boolean;
  };
  habits: TodayHabit[];
  conflicts: ScheduleConflict[];
  busyBlocks: BusyBlock[];
  missedSuggestions: MissedSuggestion[];
  statusCounts: { partial: number; frozen: number };
  summary: { total: number; completed: number; remaining: number };
};

export type Checkin = {
  id: string;
  habitId: string;
  date: string;
  note: string | null;
  progressValue: number | null;
  isMinimum: boolean;
  status: CheckinStatus;
  createdAt: string;
  updatedAt: string;
  tokenReward?: {
    tokensAwarded: number;
    xpAwarded: number;
    metal: 'wood' | 'bronze' | 'silver' | 'gold';
    unlockedMilestones: string[];
  };
};

export type CheckinPage = {
  checkins: Checkin[];
  total: number;
  limit: number;
  offset: number;
};

/** A habit the AI proposes. It can be sent straight to POST /habits. */
export type HabitProposal = {
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  schedule: Schedule;
  startTime?: string | null;
  durationMinutes?: number | null;
  timeOfDay?: TimeOfDay | null;
  energyLevel?: EnergyLevel | null;
  targetValue?: number | null;
  targetUnit?: string | null;
  minimumLabel?: string | null;
  reason: string | null;
};

export type ParseHabitsResponse = { habits: HabitProposal[]; notes: string | null };
export type SuggestionsResponse = { suggestions: HabitProposal[] };

export type BubbleMood = 'encouraging' | 'focused' | 'celebratory';

export type DoveCardType =
  | 'dove_message'
  | 'quote_banner'
  | 'task_checklist'
  | 'video_card'
  | 'action_draft'
  | 'insight_stat';

export type VideoResult = {
  title: string | null;
  channel: string | null;
  url: string;
  thumbnailUrl: string | null;
  isDirectVideo: boolean;
};

export type DoveCard = {
  type: DoveCardType;
  title: string;
  body: string;
  items: string[] | null;
  video_query: string | null;
  action_label: string | null;
  video?: VideoResult | null;
};

export type Day1StressRound = {
  round: number;
  label: string;
  focus: string;
  wouldBuy: number;
  maybe: number;
  wouldNot: number;
  averageInterest: number;
  typicalPrice: number | null;
  deltaBuyers: number;
  insight: string;
};

export type SimulatedMarketDay = {
  day: number;
  title: string;
  subtitle: string;
  passesRun: number;
  wouldBuy: number;
  maybe: number;
  wouldNot: number;
  averageInterest: number;
  typicalPrice: number | null;
  retentionRatePct: number | null;
  keySignal: string;
};

export type SimulationDepthReport = {
  tier: SubscriptionTierId;
  depthLabel: string;
  daysSimulated: number;
  day1Passes: number;
  isPremiumMultiDay: boolean;
  day1Rounds: Day1StressRound[];
  days: SimulatedMarketDay[];
  convergenceDeltaPct: number;
  day3RetentionPct: number | null;
  verdict: string;
};

export type MarketTestReport = {
  productPitch: string;
  stats: CustomerTestStats;
  topPositiveFeedback: string[];
  topReasonsNotToBuy: string[];
  personas: PersonaResult[];
  simulationDepth?: SimulationDepthReport;
};

export type DoveReply = {
  bubble_mood: BubbleMood;
  cards: DoveCard[];
  quick_replies: string[];
  marketTest?: MarketTestReport;
};

export type ChatTurn = { role: 'user' | 'assistant'; content: string };
export type ChatIntent = 'chat' | 'check_in';
export type ThinkingMode = 'auto' | 'fast' | 'deep';

export type AiRoutingInfo = {
  thinkingMode: ThinkingMode;
  complexity: 'low' | 'medium' | 'high';
  model: string;
  slotName?: string;
  lane?: 'low' | 'medium' | 'high';
  escalated?: boolean;
  downgraded?: boolean;
  cached?: boolean;
  localZeroCost?: boolean;
};

export type AiUsageResponse = {
  userDailyTokensUsed: number;
  userDailyTokenLimit: number;
  userSoftThrottled: boolean;
  monthlySpentUsd: number;
  monthlyBudgetUsd: number;
  budgetStatus: 'healthy' | 'soft_throttle' | 'cheap_only';
  callsThisMonth: number;
  cachedHits: number;
  localZeroCostHits: number;
  byLane: Array<{
    slotName: string;
    model: string;
    calls: number;
    tokens: number;
    microUsd: number;
  }>;
};

export type ChatResponse = DoveReply & {
  actions: { tool: string; summary: string }[];
  history: ChatTurn[];
  routing?: AiRoutingInfo;
};

export type ChecklistHabitsResponse = {
  habits: HabitWithStats[];
};

export type CustomerTestStats = {
  tested: number;
  wouldBuy: number;
  maybe: number;
  wouldNot: number;
  averageInterest: number;
  currency: string;
  typicalPrice: number | null;
  priceLow: number | null;
  priceHigh: number | null;
};

export type PersonaResult = {
  id: number;
  name: string;
  age: number;
  role: string;
  income: string;
  location: string;
  context: string;
  interest: number;
  wouldBuy: 'yes' | 'maybe' | 'no';
  maxPrice: number | null;
  liked: string;
  objection: string;
};

export type CustomerTestResponse = DoveReply & {
  stats: CustomerTestStats;
  personas: PersonaResult[];
  simulationDepth?: SimulationDepthReport;
};

export type AiStatus = { configured: boolean; model: string | null; videoSearch: boolean };

export type VoiceGender = 'female' | 'male';

export type VoiceStatus = {
  configured: boolean;
  provider: string | null;
  providerLabel: string | null;
  defaultVoice: string | null;
  voices: { id: string; label: string; gender?: VoiceGender }[];
};

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: { field: string; message: string }[];
  };
};

export type BodyRegion =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'arms'
  | 'core'
  | 'legs'
  | 'cardio_mobility';

export type ExerciseDifficulty = 'beginner' | 'intermediate' | 'advanced';
export type ExerciseEquipment = 'bodyweight' | 'dumbbells' | 'bands' | 'gym';

export type WorkoutExercise = {
  id: string;
  name: string;
  bodyRegion: BodyRegion;
  bodyPartLabel: string;
  musclesTargeted: string[];
  howItHelps: string;
  type: 'reps' | 'timed';
  sets: number;
  reps: number | null;
  durationSeconds: number | null;
  restSeconds: number;
  difficulty: ExerciseDifficulty;
  equipment: ExerciseEquipment;
  instructions: string[];
  breathingCue: string;
  commonMistake: string;
};

export type BodyPartGuide = {
  region: BodyRegion;
  label: string;
  keyMuscles: string[];
  roleInBody: string;
  trainingPrinciples: string;
  recoveryHours: number;
};

export type WorkoutDay = {
  dayIndex: number; // 0 = Monday .. 6 = Sunday
  dayLabel: string;
  isRestDay: boolean;
  focusTitle: string;
  targetBodyParts: string[];
  estimatedMinutes: number;
  warmupTip: string;
  cooldownTip: string;
  exercises: WorkoutExercise[];
};

export type WorkoutPlan = {
  id: string;
  title: string;
  goal: string;
  fitnessLevel: ExerciseDifficulty;
  equipment: ExerciseEquipment;
  daysPerWeek: number;
  schedule: WorkoutDay[];
  coachNotes: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type WorkoutLog = {
  id: string;
  planId: string | null;
  dayIndex: number;
  focusTitle: string;
  exercisesCompleted: number;
  durationSeconds: number;
  xpEarned: number;
  completedAt: string;
};

export type WorkoutLibraryResponse = {
  bodyParts: BodyPartGuide[];
  exercises: WorkoutExercise[];
};

export type WorkoutPlanResponse = {
  plan: WorkoutPlan | null;
  recentLogs: WorkoutLog[];
};

export type DraftWorkoutRequest = {
  goal: string;
  fitnessLevel: ExerciseDifficulty;
  equipment: ExerciseEquipment;
  daysPerWeek: number;
  focusBodyParts?: BodyRegion[];
  savePlan?: boolean;
  createDailyHabit?: boolean;
};

export type DraftWorkoutResponse = {
  plan: WorkoutPlan;
  generatedBy: 'ai' | 'encyclopedia_engine';
  habitCreated: boolean;
};

export type CompleteWorkoutResponse = {
  log: WorkoutLog;
  xpEarned: number;
};

export type TokenMetalId = 'wood' | 'bronze' | 'silver' | 'gold';

export type TokenMetalSpec = {
  metal: TokenMetalId;
  name: string;
  tierId: SubscriptionTierId;
  tierName: string;
  multiplier: number;
  perTaskTokens: number;
  fullDayBonusTokens: number;
  perTaskXp: number;
  fullDayXp: number;
  accentHex: string;
  tagline: string;
};

export type TokenLeague = {
  id: string;
  name: string;
  minScore: number;
  accent: string;
};

export type TokenWalletResponse = {
  tier: SubscriptionTierId;
  effectiveTier: SubscriptionTierId;
  currentMetal: TokenMetalSpec;
  allMetals: TokenMetalSpec[];
  balances: {
    totalTokensEarned: number;
    powerBalance: number;
    powerEarned: number;
    powerSpent: number;
    byMetal: Record<TokenMetalId, number>;
  };
  xp: {
    xpTotal: number;
    weeklyXp: number;
    level: number;
    fullDayStreak: number;
    lastFullDayDate: string | null;
    weeklyRankingScore: number;
    allTimeRankingScore: number;
    league: TokenLeague;
    nextLeague: TokenLeague | null;
  };
  profile: {
    leaderboardHandle: string | null;
    displayName: string;
    showOnLeaderboard: boolean;
    referralCode: string;
    hasClaimedReferral: boolean;
    hasCrown: boolean;
    rankBoostScore: number;
    activeDiscountPercent: number | null;
  };
  roadmap: Array<{
    id: string;
    title: string;
    tokens: number;
    requirement: string;
    badge: string;
  }>;
  activeRewards: Array<{
    id: string;
    itemId: string;
    kind: string;
    tierGrant: string | null;
    discountPercent: number | null;
    bonusAmount: number;
    remainingUses: number;
    expiresAt: string | null;
    createdAt: string;
  }>;
  recentLedger: Array<{
    id: string;
    metal: string;
    delta: number;
    powerDelta: number;
    xpDelta: number;
    source: string;
    description: string;
    createdAt: string;
  }>;
};

export type TokenStoreItem = {
  id: string;
  name: string;
  description: string;
  category: 'tier_passes' | 'power_ups' | 'discounts' | 'rankings';
  kind: 'tier_pass' | 'quota_boost' | 'discount_coupon' | 'rank_boost' | 'cosmetic_crown';
  powerCost: number;
  tierGrant?: 'mid' | 'plus' | 'ultra';
  discountPercent?: number;
  bonusAmount?: number;
  durationHours?: number;
  badge: string;
  affordable: boolean;
};

export type TokenLeaderboardEntry = {
  rank: number;
  displayName: string;
  tier: SubscriptionTierId;
  metal: TokenMetalId;
  metalName: string;
  xp: number;
  tokensEarned: number;
  rankingScore: number;
  league: string;
  leagueId: string;
  fullDayStreak: number;
  hasCrown: boolean;
  isBoosted: boolean;
  isSelf: boolean;
};

export type TokenLeaderboardResponse = {
  scope: 'weekly' | 'all_time';
  leagues: TokenLeague[];
  totalRankedUsers: number;
  top100: TokenLeaderboardEntry[];
  myEntry: (Omit<TokenLeaderboardEntry, 'rank'> & {
    rank: number | null;
    visiblePublicly: boolean;
  }) | null;
};

