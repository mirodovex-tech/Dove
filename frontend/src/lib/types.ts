/** Shapes returned by the API. They mirror backend/src/schemas. */

export type User = {
  id: string;
  email: string;
  name: string;
  timezone: string;
  weekStartsOn: number;
  createdAt: string;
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

export type CoachReview = {
  period: { from: string; to: string };
  habitsReviewed: number;
  headline: string;
  wins: string[];
  watchOuts: string[];
  nextSteps: string[];
  focusHabit: string | null;
};

export type ChatTurn = { role: 'user' | 'assistant'; content: string };

export type ChatResponse = {
  reply: string;
  actions: { tool: string; summary: string }[];
  history: ChatTurn[];
};

export type AiStatus = { configured: boolean; model: string | null };

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: { field: string; message: string }[];
  };
};
