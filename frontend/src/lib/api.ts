import type {
  AiStatus,
  ApiErrorBody,
  AuthResponse,
  BusyBlock,
  ChatIntent,
  ChatResponse,
  ChatTurn,
  Checkin,
  CheckinPage,
  CheckinStatus,
  ChecklistHabitsResponse,
  CrossAppTaskReceipt,
  CurrentSubscriptionResponse,
  CustomerTestResponse,
  EcosystemApp,
  EnergyLevel,
  HabitProposal,
  HabitWithStats,
  OnboardingProfile,
  OnboardingRequest,
  OnboardingResponse,
  ParseHabitsResponse,
  SelectSubscriptionResponse,
  SubscriptionPlan,
  SubscriptionTierId,
  SuggestionsResponse,
  TimeOfDay,
  TodayResponse,
  User,
  VoiceStatus,
  WorkWindow,
} from './types';

/**
 * Where the API lives. Empty means "this origin", which is what the dev
 * server's proxy and a same-host deployment use.
 */
const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

const ACCESS_KEY = 'habit-tracker.accessToken';
const REFRESH_KEY = 'habit-tracker.refreshToken';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: { field: string; message: string }[];

  constructor(
    status: number,
    code: string,
    message: string,
    details: { field: string; message: string }[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let accessToken: string | null = null;
let refreshToken: string | null = null;
try {
  accessToken = localStorage.getItem(ACCESS_KEY);
  refreshToken = localStorage.getItem(REFRESH_KEY);
} catch {
  // Storage is unavailable (private mode, blocked cookies): the session
  // simply lasts until the page is closed.
}

let onSessionExpired: (() => void) | null = null;

/** Called when a refresh fails, so the app can send the user back to sign in. */
export function setSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler;
}

export function hasSession(): boolean {
  return accessToken !== null;
}

export function setSession(tokens: { accessToken: string; refreshToken: string } | null): void {
  accessToken = tokens?.accessToken ?? null;
  refreshToken = tokens?.refreshToken ?? null;
  try {
    if (tokens) {
      localStorage.setItem(ACCESS_KEY, tokens.accessToken);
      localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
    } else {
      localStorage.removeItem(ACCESS_KEY);
      localStorage.removeItem(REFRESH_KEY);
    }
  } catch {
    // See above.
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  let body: ApiErrorBody | null = null;
  try {
    body = (await response.json()) as ApiErrorBody;
  } catch {
    // Not JSON (a proxy error page, for example).
  }
  return new ApiError(
    response.status,
    body?.error?.code ?? 'UNKNOWN',
    body?.error?.message ?? `The request failed (${response.status}).`,
    body?.error?.details,
  );
}

let refreshInFlight: Promise<boolean> | null = null;

function refreshSession(): Promise<boolean> {
  if (!refreshToken) return Promise.resolve(false);
  if (!refreshInFlight) {
    const current = refreshToken;
    refreshInFlight = (async () => {
      try {
        const response = await fetch(`${BASE}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: current }),
        });
        if (!response.ok) return false;
        const tokens = (await response.json()) as { accessToken: string; refreshToken: string };
        setSession(tokens);
        return true;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  /** Send the access token. Defaults to true. */
  auth?: boolean;
  signal?: AbortSignal;
};

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, signal } = options;

  const send = () =>
    fetch(`${BASE}${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(auth && accessToken
          ? {
              Authorization: `Bearer ${accessToken}`,
              'X-Access-Token': accessToken,
            }
          : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });

  let response = await send();

  if (response.status === 401 && auth && refreshToken) {
    if (await refreshSession()) {
      response = await send();
    } else {
      setSession(null);
      onSessionExpired?.();
    }
  }

  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function requestResponse(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<Response> {
  const { method = 'POST', body, signal } = options;

  const send = () =>
    fetch(`${BASE}${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken
          ? {
              Authorization: `Bearer ${accessToken}`,
              'X-Access-Token': accessToken,
            }
          : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });

  let response = await send();

  if (response.status === 401 && refreshToken) {
    if (await refreshSession()) {
      response = await send();
    } else {
      setSession(null);
      onSessionExpired?.();
    }
  }

  if (!response.ok) throw await toApiError(response);
  return response;
}

async function requestBlob(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<Blob> {
  const response = await requestResponse(path, options);
  return response.blob();
}

const query = (params: Record<string, string | number | boolean | undefined>): string => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

export type HabitInput = {
  name: string;
  description?: string | null;
  icon?: string | null;
  color?: string | null;
  schedule: HabitProposal['schedule'];
  startDate?: string | null;
  endDate?: string | null;
  startTime?: string | null;
  durationMinutes?: number | null;
  timeOfDay?: TimeOfDay | null;
  energyLevel?: EnergyLevel | null;
  stackedAfterHabitId?: string | null;
  targetValue?: number | null;
  targetUnit?: string | null;
  minimumLabel?: string | null;
  reminderTime?: string | null;
};

/** Creating a habit takes optional fields without nulls, so empty ones are omitted. */
function toCreateInput(values: HabitInput): Record<string, unknown> {
  return {
    name: values.name,
    schedule: values.schedule,
    ...(values.description ? { description: values.description } : {}),
    ...(values.icon ? { icon: values.icon } : {}),
    ...(values.color ? { color: values.color } : {}),
    ...(values.startDate ? { startDate: values.startDate } : {}),
    ...(values.endDate ? { endDate: values.endDate } : {}),
    ...(values.startTime ? { startTime: values.startTime } : {}),
    ...(values.durationMinutes ? { durationMinutes: values.durationMinutes } : {}),
    ...(values.timeOfDay ? { timeOfDay: values.timeOfDay } : {}),
    ...(values.energyLevel ? { energyLevel: values.energyLevel } : {}),
    ...(values.stackedAfterHabitId ? { stackedAfterHabitId: values.stackedAfterHabitId } : {}),
    ...(values.targetValue ? { targetValue: values.targetValue } : {}),
    ...(values.targetUnit ? { targetUnit: values.targetUnit } : {}),
    ...(values.minimumLabel ? { minimumLabel: values.minimumLabel } : {}),
    ...(values.reminderTime ? { reminderTime: values.reminderTime } : {}),
  };
}

export type CheckinPayload = {
  note?: string | null;
  progressValue?: number | null;
  isMinimum?: boolean;
  status?: CheckinStatus;
};

export const api = {
  // Accounts
  register: (body: { email: string; password: string; name: string; timezone: string }) =>
    request<AuthResponse>('/api/v1/auth/register', { method: 'POST', body, auth: false }),
  login: (body: { email: string; password: string }) =>
    request<AuthResponse>('/api/v1/auth/login', { method: 'POST', body, auth: false }),
  logout: () =>
    refreshToken
      ? request<void>('/api/v1/auth/logout', { method: 'POST', body: { refreshToken } })
      : Promise.resolve(),
  me: (signal?: AbortSignal) => request<{ user: User }>('/api/v1/auth/me', { signal }),
  updateProfile: (body: {
    name?: string;
    avatarId?: string | null;
    timezone?: string;
    weekStartsOn?: number;
    wakeTime?: string;
    sleepTime?: string;
    workHoursJson?: WorkWindow[];
    calendarIcsUrl?: string | null;
    vacationStart?: string | null;
    vacationEnd?: string | null;
  }) => request<{ user: User }>('/api/v1/auth/me', { method: 'PATCH', body }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    request<void>('/api/v1/auth/change-password', { method: 'POST', body }),

  // Onboarding
  getOnboarding: (signal?: AbortSignal) =>
    request<OnboardingProfile>('/api/v1/onboarding', { signal }),
  completeOnboarding: (body: OnboardingRequest) =>
    request<OnboardingResponse>('/api/v1/onboarding', { method: 'POST', body }),

  // Subscriptions
  subscriptionPlans: (signal?: AbortSignal) =>
    request<{ plans: SubscriptionPlan[] }>('/api/v1/subscriptions/plans', { auth: false, signal }),
  subscription: (signal?: AbortSignal) =>
    request<CurrentSubscriptionResponse>('/api/v1/subscriptions', { signal }),
  selectSubscription: (tier: SubscriptionTierId) =>
    request<SelectSubscriptionResponse>('/api/v1/subscriptions/select', {
      method: 'POST',
      body: { tier },
    }),

  // Habits, check-ins, and scheduling
  today: (signal?: AbortSignal) => request<TodayResponse>('/api/v1/today', { signal }),
  rescheduleToday: (body: {
    mode: 'single' | 'auto_missed';
    habitId?: string;
    originalDate?: string;
    movedToDate?: string;
    startTime?: string | null;
  }) =>
    request<{ movedCount: number; schedule: TodayResponse }>('/api/v1/today/reschedule', {
      method: 'POST',
      body,
    }),
  habits: (includeArchived: boolean, signal?: AbortSignal) =>
    request<{ habits: HabitWithStats[] }>(
      `/api/v1/habits${query({ includeArchived: includeArchived ? 'true' : undefined })}`,
      { signal },
    ),
  habit: (habitId: string, days: number, signal?: AbortSignal) =>
    request<HabitWithStats>(`/api/v1/habits/${habitId}${query({ days })}`, { signal }),
  createHabit: (body: HabitInput) =>
    request<HabitWithStats>('/api/v1/habits', { method: 'POST', body: toCreateInput(body) }),
  updateHabit: (habitId: string, body: Partial<HabitInput> & { archived?: boolean }) =>
    request<HabitWithStats>(`/api/v1/habits/${habitId}`, { method: 'PATCH', body }),
  deleteHabit: (habitId: string) =>
    request<void>(`/api/v1/habits/${habitId}`, { method: 'DELETE' }),
  checkins: (habitId: string, from: string, to: string, signal?: AbortSignal) =>
    request<CheckinPage>(`/api/v1/habits/${habitId}/checkins${query({ from, to, limit: 200 })}`, {
      signal,
    }),
  checkin: (habitId: string, date: string, noteOrPayload?: string | null | CheckinPayload) => {
    const body =
      noteOrPayload === undefined
        ? {}
        : typeof noteOrPayload === 'string' || noteOrPayload === null
          ? { note: noteOrPayload }
          : noteOrPayload;
    return request<Checkin>(`/api/v1/habits/${habitId}/checkins/${date}`, {
      method: 'PUT',
      body,
    });
  },
  uncheck: (habitId: string, date: string) =>
    request<void>(`/api/v1/habits/${habitId}/checkins/${date}`, { method: 'DELETE' }),

  // Calendar sync & busy blocks
  calendarFeedUrl: (token: string) =>
    `${window.location.origin}/api/v1/calendar/feed.ics?token=${encodeURIComponent(token)}`,
  listBusyBlocks: (from?: string, to?: string, signal?: AbortSignal) =>
    request<{ busyBlocks: BusyBlock[] }>(`/api/v1/calendar/busy${query({ from, to })}`, {
      signal,
    }),
  createBusyBlock: (body: { title: string; date: string; startTime: string; endTime: string }) =>
    request<BusyBlock>('/api/v1/calendar/busy', { method: 'POST', body }),
  deleteBusyBlock: (blockId: string) =>
    request<void>(`/api/v1/calendar/busy/${blockId}`, { method: 'DELETE' }),
  syncIcs: (body: { icsUrl?: string; icsContent?: string }) =>
    request<{ importedCount: number; busyBlocks: BusyBlock[] }>('/api/v1/calendar/sync-ics', {
      method: 'POST',
      body,
    }),

  // AI (Dove)
  aiStatus: (signal?: AbortSignal) => request<AiStatus>('/api/v1/ai/status', { signal }),
  parseHabits: (text: string) =>
    request<ParseHabitsResponse>('/api/v1/ai/habits/from-text', { method: 'POST', body: { text } }),
  suggestHabits: (goal: string, count: number) =>
    request<SuggestionsResponse>('/api/v1/ai/habits/suggestions', {
      method: 'POST',
      body: { goal, count },
    }),
  createHabitsFromChecklist: (items: string[]) =>
    request<ChecklistHabitsResponse>('/api/v1/ai/habits/from-checklist', {
      method: 'POST',
      body: { items },
    }),
  chat: (message: string, history: ChatTurn[], intent: ChatIntent = 'chat') =>
    request<ChatResponse>('/api/v1/ai/chat', { method: 'POST', body: { message, history, intent } }),
  customerTest: (pitch: string, catalog?: string) =>
    request<CustomerTestResponse>('/api/v1/ai/customer-test', {
      method: 'POST',
      body: catalog?.trim() ? { pitch, catalog: catalog.trim() } : { pitch },
    }),

  // Autonomous Cross-App Agent
  agentApps: (signal?: AbortSignal) =>
    request<{ apps: EcosystemApp[]; recentTasks: CrossAppTaskReceipt[] }>('/api/v1/agent/apps', {
      signal,
    }),
  agentToggleApp: (appId: string, installed?: boolean) =>
    request<{ app: EcosystemApp }>(`/api/v1/agent/apps/${encodeURIComponent(appId)}/toggle`, {
      method: 'POST',
      body: installed === undefined ? {} : { installed },
    }),
  agentExecute: (body: { query: string; appId?: string; confirmAction?: boolean }) =>
    request<{ receipt: CrossAppTaskReceipt }>('/api/v1/agent/execute', {
      method: 'POST',
      body,
    }),

  // Voice (Neural TTS + status)
  voiceStatus: (signal?: AbortSignal) => request<VoiceStatus>('/api/v1/voice/status', { signal }),
  voiceSpeak: (
    body: {
      text: string;
      mood?: 'encouraging' | 'focused' | 'celebratory';
      voice?: string;
      gender?: 'female' | 'male';
      rate?: number;
    },
    signal?: AbortSignal,
  ) => requestBlob('/api/v1/voice/speak', { method: 'POST', body, signal }),
  voiceSpeakStream: (
    body: {
      text: string;
      mood?: 'encouraging' | 'focused' | 'celebratory';
      voice?: string;
      gender?: 'female' | 'male';
      rate?: number;
    },
    signal?: AbortSignal,
  ) => requestResponse('/api/v1/voice/stream', { method: 'POST', body, signal }),
};

/** Turns any thrown value into a message that is safe to show. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong. Please try again.';
}
