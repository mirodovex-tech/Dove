import { isNativeApkRuntime, offlineStore } from './offlineStore';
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
  CompleteWorkoutResponse,
  CurrentSubscriptionResponse,
  CustomerTestResponse,
  DraftWorkoutRequest,
  DraftWorkoutResponse,
  EnergyLevel,
  HabitProposal,
  HabitWithStats,
  DreamAnalysisRequest,
  DreamAnalysisResponse,
  OnboardingProfile,
  OnboardingRequest,
  OnboardingResponse,
  ParseHabitsResponse,
  PrimaryModeId,
  SelectSubscriptionResponse,
  SubscriptionPlan,
  SubscriptionTierId,
  SuggestionsResponse,
  TimeOfDay,
  ThinkingMode,
  TodayResponse,
  User,
  VoiceStatus,
  WorkWindow,
  WorkoutLibraryResponse,
  WorkoutPlanResponse,
} from './types';

/**
 * Resolved API endpoint. Web browsers use same-origin (''), while native
 * Capacitor APK builds always connect directly to Dove Cloud so users never
 * configure or see raw API URLs.
 */
const DEFAULT_CLOUD_API_URL = 'https://dove-vqpqz.sevalla.app';
const ENV_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/+$/, '');
const LEGACY_API_BASE_KEY = 'dove.apiBaseUrl';
const SYNC_QUEUE_KEY = 'dove.syncQueue.v1';
const REQUEST_TIMEOUT_MS = 15_000;

try {
  localStorage.removeItem(LEGACY_API_BASE_KEY);
} catch {
  // ignore storage errors
}

export function getApiBaseUrl(): string {
  if (ENV_BASE) return ENV_BASE;
  return isNativeApkRuntime() ? DEFAULT_CLOUD_API_URL : '';
}

type QueuedSyncAction =
  | { kind: 'checkin'; habitId: string; date: string; body: CheckinPayload; queuedAt: number }
  | { kind: 'uncheck'; habitId: string; date: string; queuedAt: number };

function loadSyncQueue(): QueuedSyncAction[] {
  try {
    const raw = localStorage.getItem(SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedSyncAction[]) : [];
  } catch {
    return [];
  }
}

function saveSyncQueue(queue: QueuedSyncAction[]): void {
  try {
    if (queue.length === 0) localStorage.removeItem(SYNC_QUEUE_KEY);
    else localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore storage quota errors
  }
}

function enqueueSyncAction(action: QueuedSyncAction): void {
  const queue = loadSyncQueue().filter(
    (item) => !(item.habitId === action.habitId && item.date === action.date),
  );
  queue.push(action);
  saveSyncQueue(queue);
}

export function getPendingSyncCount(): number {
  return loadSyncQueue().length;
}

function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (err instanceof ApiError) return err.status >= 502 || err.status === 0;
  return err instanceof TypeError || (err instanceof DOMException && err.name === 'AbortError');
}

function withTimeoutSignal(callerSignal?: AbortSignal): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onAbort);
    },
  };
}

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
let externalTokenGetter: (() => Promise<string | null>) | null = null;

/** Called when a refresh fails, so the app can send the user back to sign in. */
export function setSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler;
}

/** Registers an external auth token provider (such as Clerk's `getToken`). */
export function setExternalTokenGetter(getter: (() => Promise<string | null>) | null): void {
  externalTokenGetter = getter;
}

async function resolveAuthToken(): Promise<string | null> {
  if (accessToken) return accessToken;
  if (externalTokenGetter) {
    try {
      return await externalTokenGetter();
    } catch {
      return null;
    }
  }
  return null;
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
      const { signal, cleanup } = withTimeoutSignal();
      try {
        const response = await fetch(`${getApiBaseUrl()}/api/v1/auth/refresh`, {
          method: 'POST',
          credentials: isNativeApkRuntime() ? 'omit' : 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: current }),
          signal,
        });
        if (!response.ok) return false;
        const tokens = (await response.json()) as { accessToken: string; refreshToken: string };
        setSession(tokens);
        return true;
      } catch {
        return false;
      } finally {
        cleanup();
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

  const send = async () => {
    const token = auth ? await resolveAuthToken() : null;
    const { signal: timedSignal, cleanup } = withTimeoutSignal(signal);
    try {
      return await fetch(`${getApiBaseUrl()}${path}`, {
        method,
        credentials: isNativeApkRuntime() ? 'omit' : 'same-origin',
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token
            ? {
                Authorization: `Bearer ${token}`,
                'X-Access-Token': token,
              }
            : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: timedSignal,
      });
    } finally {
      cleanup();
    }
  };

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
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    throw new ApiError(
      response.status || 503,
      'SERVER_UNAVAILABLE',
      'Unable to reach Dove Cloud sync right now. Please check your internet connection.',
    );
  }
  return (await response.json()) as T;
}

async function requestResponse(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<Response> {
  const { method = 'POST', body, signal } = options;

  const send = async () => {
    const token = await resolveAuthToken();
    const { signal: timedSignal, cleanup } = withTimeoutSignal(signal);
    try {
      return await fetch(`${getApiBaseUrl()}${path}`, {
        method,
        credentials: isNativeApkRuntime() ? 'omit' : 'same-origin',
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token
            ? {
                Authorization: `Bearer ${token}`,
                'X-Access-Token': token,
              }
            : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: timedSignal,
      });
    } finally {
      cleanup();
    }
  };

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

export function isOfflineStandalone(): boolean {
  return false;
}

export async function flushSyncQueue(): Promise<{ synced: number; remaining: number }> {
  const queue = loadSyncQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  let synced = 0;
  const remaining: QueuedSyncAction[] = [];

  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i];
    try {
      if (item.kind === 'checkin') {
        await request<Checkin>(`/api/v1/habits/${item.habitId}/checkins/${item.date}`, {
          method: 'PUT',
          body: item.body,
        });
      } else {
        await request<void>(`/api/v1/habits/${item.habitId}/checkins/${item.date}`, {
          method: 'DELETE',
        });
      }
      synced += 1;
    } catch (err) {
      if (isNetworkFailure(err)) {
        remaining.push(...queue.slice(i));
        break;
      }
      // Drop permanently rejected invalid items so they do not wedge the queue.
    }
  }

  saveSyncQueue(remaining);
  return { synced, remaining: remaining.length };
}

export async function pingServer(signal?: AbortSignal): Promise<boolean> {
  try {
    await request<{ status: string }>('/health', { auth: false, signal });
    return true;
  } catch {
    return false;
  }
}

export const api = {
  // Accounts
  register: (body: {
    email: string;
    password: string;
    name: string;
    timezone: string;
    avatarId?: string | null;
    bodyWeightKg?: number | null;
    heightCm?: number | null;
    primaryMode?: PrimaryModeId;
    useCases?: string[];
  }) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.register(body))
      : request<AuthResponse>('/api/v1/auth/register', { method: 'POST', body, auth: false }),
  login: (body: {
    email: string;
    password: string;
    primaryMode?: PrimaryModeId;
    useCases?: string[];
  }) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.login(body))
      : request<AuthResponse>('/api/v1/auth/login', { method: 'POST', body, auth: false }),
  logout: () =>
    isOfflineStandalone()
      ? Promise.resolve()
      : refreshToken
        ? request<void>('/api/v1/auth/logout', { method: 'POST', body: { refreshToken } })
        : Promise.resolve(),
  me: (signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.me())
      : request<{ user: User }>('/api/v1/auth/me', { signal }),
  updateProfile: (body: {
    name?: string;
    avatarId?: string | null;
    bodyWeightKg?: number | null;
    heightCm?: number | null;
    primaryMode?: PrimaryModeId;
    useCases?: string[];
    timezone?: string;
    weekStartsOn?: number;
    wakeTime?: string;
    sleepTime?: string;
    workHoursJson?: WorkWindow[];
    calendarIcsUrl?: string | null;
    vacationStart?: string | null;
    vacationEnd?: string | null;
  }) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.updateProfile(body))
      : request<{ user: User }>('/api/v1/auth/me', { method: 'PATCH', body }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    isOfflineStandalone()
      ? Promise.resolve()
      : request<void>('/api/v1/auth/change-password', { method: 'POST', body }),

  // Onboarding
  getOnboarding: (signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.getOnboarding())
      : request<OnboardingProfile>('/api/v1/onboarding', { signal }),
  analyzeDream: (body: DreamAnalysisRequest) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.analyzeDream(body))
      : request<DreamAnalysisResponse>('/api/v1/onboarding/analyze-dream', {
          method: 'POST',
          body,
        }),
  completeOnboarding: (body: OnboardingRequest) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.completeOnboarding(body))
      : request<OnboardingResponse>('/api/v1/onboarding', { method: 'POST', body }),

  // Subscriptions
  subscriptionPlans: (signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.subscriptionPlans())
      : request<{ plans: SubscriptionPlan[] }>('/api/v1/subscriptions/plans', { auth: false, signal }),
  subscription: (signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.subscription())
      : request<CurrentSubscriptionResponse>('/api/v1/subscriptions', { signal }),
  selectSubscription: (tier: SubscriptionTierId) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.selectSubscription(tier))
      : request<SelectSubscriptionResponse>('/api/v1/subscriptions/select', {
          method: 'POST',
          body: { tier },
        }),

  // Habits, check-ins, and scheduling
  today: (signal?: AbortSignal, date?: string) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.today(date))
      : request<TodayResponse>(`/api/v1/today${query({ date })}`, { signal }),
  rescheduleToday: (body: {
    mode: 'single' | 'auto_missed';
    habitId?: string;
    originalDate?: string;
    movedToDate?: string;
    startTime?: string | null;
  }) =>
    isOfflineStandalone()
      ? Promise.resolve({ movedCount: 0, schedule: offlineStore.today() })
      : request<{ movedCount: number; schedule: TodayResponse }>('/api/v1/today/reschedule', {
          method: 'POST',
          body,
        }),
  habits: (includeArchived: boolean, signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.habits(includeArchived))
      : request<{ habits: HabitWithStats[] }>(
          `/api/v1/habits${query({ includeArchived: includeArchived ? 'true' : undefined })}`,
          { signal },
        ),
  habit: (habitId: string, days: number, signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.habit(habitId))
      : request<HabitWithStats>(`/api/v1/habits/${habitId}${query({ days })}`, { signal }),
  createHabit: (body: HabitInput) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.createHabit(toCreateInput(body)))
      : request<HabitWithStats>('/api/v1/habits', { method: 'POST', body: toCreateInput(body) }),
  updateHabit: (habitId: string, body: Partial<HabitInput> & { archived?: boolean }) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.updateHabit(habitId, body as Partial<HabitWithStats>))
      : request<HabitWithStats>(`/api/v1/habits/${habitId}`, { method: 'PATCH', body }),
  deleteHabit: (habitId: string) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.deleteHabit(habitId))
      : request<void>(`/api/v1/habits/${habitId}`, { method: 'DELETE' }),
  checkins: (habitId: string, from: string, to: string, signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.checkins(habitId))
      : request<CheckinPage>(`/api/v1/habits/${habitId}/checkins${query({ from, to, limit: 200 })}`, {
          signal,
        }),
  checkin: async (
    habitId: string,
    date: string,
    noteOrPayload?: string | null | CheckinPayload,
  ): Promise<Checkin> => {
    const body: CheckinPayload =
      noteOrPayload === undefined
        ? {}
        : typeof noteOrPayload === 'string' || noteOrPayload === null
          ? { note: noteOrPayload }
          : noteOrPayload;
    try {
      return await request<Checkin>(`/api/v1/habits/${habitId}/checkins/${date}`, {
        method: 'PUT',
        body,
      });
    } catch (err) {
      if (isNetworkFailure(err)) {
        enqueueSyncAction({
          kind: 'checkin',
          habitId,
          date,
          body,
          queuedAt: Date.now(),
        });
        const now = new Date().toISOString();
        return {
          id: `queued-${habitId}-${date}`,
          habitId,
          date,
          status: body.status ?? 'completed',
          isMinimum: Boolean(body.isMinimum),
          progressValue: body.progressValue ?? null,
          note: body.note ?? null,
          createdAt: now,
          updatedAt: now,
        };
      }
      throw err;
    }
  },
  uncheck: async (habitId: string, date: string): Promise<void> => {
    try {
      return await request<void>(`/api/v1/habits/${habitId}/checkins/${date}`, {
        method: 'DELETE',
      });
    } catch (err) {
      if (isNetworkFailure(err)) {
        enqueueSyncAction({
          kind: 'uncheck',
          habitId,
          date,
          queuedAt: Date.now(),
        });
        return;
      }
      throw err;
    }
  },

  // Calendar sync & busy blocks
  calendarFeedUrl: (token: string) =>
    `${getApiBaseUrl() || window.location.origin}/api/v1/calendar/feed.ics?token=${encodeURIComponent(token)}`,
  listBusyBlocks: (from?: string, to?: string, signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve({ busyBlocks: [] })
      : request<{ busyBlocks: BusyBlock[] }>(`/api/v1/calendar/busy${query({ from, to })}`, {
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
  aiStatus: (signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.aiStatus())
      : request<AiStatus>('/api/v1/ai/status', { signal }),
  aiUsage: (signal?: AbortSignal) =>
    request<import('./types').AiUsageResponse>('/api/v1/ai/usage', { signal }),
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
  chat: (
    message: string,
    history: ChatTurn[],
    intent: ChatIntent = 'chat',
    thinkingMode: ThinkingMode = 'auto',
  ) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.chat(message, history, intent))
      : request<ChatResponse>('/api/v1/ai/chat', {
          method: 'POST',
          body: { message, history, intent, thinkingMode },
        }),
  customerTest: (pitch: string, catalog?: string) =>
    request<CustomerTestResponse>('/api/v1/ai/customer-test', {
      method: 'POST',
      body: catalog?.trim() ? { pitch, catalog: catalog.trim() } : { pitch },
    }),

  // Voice (Neural TTS + status)
  voiceStatus: (signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.voiceStatus())
      : request<VoiceStatus>('/api/v1/voice/status', { signal }),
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

  // Workouts (Anatomy Study, AI Schedule Drafter, Guided Workout Completion)
  workoutLibrary: (signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.workoutLibrary())
      : request<WorkoutLibraryResponse>('/api/v1/workouts/library', { signal }),
  workoutPlan: (signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.workoutPlan())
      : request<WorkoutPlanResponse>('/api/v1/workouts/plan', { signal }),
  draftWorkout: (body: DraftWorkoutRequest) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.draftWorkout(body))
      : request<DraftWorkoutResponse>('/api/v1/workouts/draft', { method: 'POST', body }),
  completeWorkout: (body: {
    planId?: string | null;
    dayIndex: number;
    focusTitle: string;
    exercisesCompleted: number;
    durationSeconds: number;
  }) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.completeWorkout(body))
      : request<CompleteWorkoutResponse>('/api/v1/workouts/complete', { method: 'POST', body }),

  // Cloudflare R2 Cloud Storage & System Stack
  systemStack: (signal?: AbortSignal) =>
    request<{
      hosting: { provider: string; runtime: string };
      database: { provider: string; connected: boolean };
      auth: { provider: string; clerkConfigured: boolean };
      email: { provider: string; configured: boolean };
      storage: { provider: string; configured: boolean };
    }>('/api/v1/system/stack', { auth: false, signal }),

  uploadMediaBase64: (body: {
    base64: string;
    contentType: string;
    folder?: 'avatars' | 'media' | 'voice' | 'attachments';
  }) =>
    request<{ key: string; url: string; contentType: string; size: number }>(
      '/api/v1/storage/upload',
      { method: 'POST', body },
    ),
};

/** Turns any thrown value into a message that is safe to show. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong. Please try again.';
}
