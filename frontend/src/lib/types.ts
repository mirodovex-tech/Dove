/** Shapes returned by the API. They mirror backend/src/schemas. */

export type SubscriptionTierId = 'free' | 'plus' | 'business';

export type SubscriptionPlan = {
  id: SubscriptionTierId;
  name: string;
  tagline: string;
  priceMonthly: number;
  priceLabel: string;
  description: string;
  limits: {
    maxActiveHabits: number | null;
    aiDailyLimit: number;
    customerTestDailyLimit: number;
  };
  features: string[];
};

export type SubscriptionUsage = {
  activeHabits: number;
  maxActiveHabits: number | null;
  aiDailyLimit: number;
  customerTestDailyLimit: number;
};

export type CurrentSubscriptionResponse = {
  currentTier: SubscriptionTierId;
  plan: SubscriptionPlan;
  usage: SubscriptionUsage;
  plans: SubscriptionPlan[];
};

export type SelectSubscriptionResponse = {
  user: User;
  currentTier: SubscriptionTierId;
  plan: SubscriptionPlan;
  usage: SubscriptionUsage;
};

export type User = {
  id: string;
  email: string;
  name: string;
  timezone: string;
  weekStartsOn: number;
  subscriptionTier: SubscriptionTierId;
  onboardingCompleted: boolean;
  createdAt: string;
};

export type OnboardingRequest = {
  gender: string;
  age: number;
  educationLevel: string;
  interestedSkills: string[];
  dreamsText: string;
};

export type OnboardingProfile = {
  gender: string | null;
  age: number | null;
  educationLevel: string | null;
  interestedSkills: string[];
  dreamsText: string | null;
  onboardingPlanNote: string | null;
  onboardingCompleted: boolean;
};

export type OnboardingResponse = {
  user: User;
  profile: OnboardingProfile;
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
  | { type: 'times_per_week'; targetPerWeek: number };

export type Habit = {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  icon: string | null;
  schedule: Schedule;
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
  reminderTime: string | null;
  completed: boolean;
  note: string | null;
};

export type TodayResponse = {
  date: string;
  timezone: string;
  habits: TodayHabit[];
  summary: { total: number; completed: number; remaining: number };
};

export type Checkin = {
  id: string;
  habitId: string;
  date: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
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

export type DoveReply = {
  bubble_mood: BubbleMood;
  cards: DoveCard[];
  quick_replies: string[];
};

export type ChatTurn = { role: 'user' | 'assistant'; content: string };
export type ChatIntent = 'chat' | 'check_in';

export type ChatResponse = DoveReply & {
  actions: { tool: string; summary: string }[];
  history: ChatTurn[];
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
};

export type AiStatus = { configured: boolean; model: string | null; videoSearch: boolean };

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: { field: string; message: string }[];
  };
};
