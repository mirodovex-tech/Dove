import { isNativeApkRuntime, offlineStore } from './offlineStore';
import type {
  AiStatus,
  ApiErrorBody,
  AuthResponse,
  BillingCycle,
  BlockedUserItem,
  BusyBlock,
  ChatIntent,
  ChatResponse,
  ChatTurn,
  Checkin,
  CheckinPage,
  CheckinStatus,
  ChecklistHabitsResponse,
  CompleteWorkoutResponse,
  ContentReportItem,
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
  PaidSubscriptionTierId,
  PaymentGatewayProvider,
  PaymentGatewayStatus,
  PaymentInvoiceItem,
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
  TokenLeaderboardResponse,
  TokenStoreItem,
  TokenWalletResponse,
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
const VOICE_TIMEOUT_MS = 30_000;
const AI_TIMEOUT_MS = 90_000;
const RETRYABLE_HTTP_STATUSES = new Set([429, 502, 503, 504]);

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

function withTimeoutSignal(callerSignal?: AbortSignal, timeoutMs = REQUEST_TIMEOUT_MS): {
  signal: AbortSignal;
  timedOut: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let didTimeout = false;
  const timer = window.setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    timedOut: () => didTimeout,
    cleanup: () => {
      window.clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onAbort);
    },
  };
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('The operation was aborted.', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function retryDelayMs(response: Response | null, attempt: number): number {
  if (response) {
    const raw = response.headers.get('retry-after');
    const sec = raw ? Number(raw) : NaN;
    if (Number.isFinite(sec) && sec > 0) {
      return Math.min(3500, Math.round(sec * 1000));
    }
  }
  const base = 280 * Math.pow(2, attempt);
  const jitter = Math.round(Math.random() * 180);
  return Math.min(3000, base + jitter);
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
      localStorage.removeItem(SYNC_QUEUE_KEY);
      if (!isNativeApkRuntime()) {
        localStorage.removeItem('dove.offline.state.v1');
      }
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

let refreshInFlight: Promise<'ok' | 'rejected' | 'transient'> | null = null;

function refreshSession(): Promise<'ok' | 'rejected' | 'transient'> {
  if (!refreshToken) return Promise.resolve('rejected');
  if (!refreshInFlight) {
    const current = refreshToken;
    refreshInFlight = (async () => {
      const { signal, cleanup } = withTimeoutSignal(undefined, REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(`${getApiBaseUrl()}/api/v1/auth/refresh`, {
          method: 'POST',
          credentials: isNativeApkRuntime() ? 'omit' : 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: current }),
          signal,
        });
        if (response.status === 401 || response.status === 403) return 'rejected' as const;
        if (!response.ok) return 'transient' as const;
        const tokens = (await response.json()) as { accessToken: string; refreshToken: string };
        setSession(tokens);
        return 'ok' as const;
      } catch {
        return 'transient' as const;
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
  timeoutMs?: number;
  retries?: number;
};

const inFlightGets = new Map<string, Promise<unknown>>();

function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('The operation was aborted.', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    method = 'GET',
    body,
    auth = true,
    signal,
    timeoutMs = REQUEST_TIMEOUT_MS,
    retries = method === 'GET' ? 2 : 0,
  } = options;

  const dedupeKey = method === 'GET' ? `${auth ? '1' : '0'}:${getApiBaseUrl()}${path}` : null;
  if (dedupeKey && inFlightGets.has(dedupeKey)) {
    return raceWithAbort(inFlightGets.get(dedupeKey) as Promise<T>, signal);
  }

  const execute = async (): Promise<T> => {
    const send = async () => {
      const token = auth ? await resolveAuthToken() : null;
      const { signal: timedSignal, timedOut, cleanup } = withTimeoutSignal(
        dedupeKey ? undefined : signal,
        timeoutMs,
      );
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
      } catch (err) {
        if (timedOut()) {
          throw new ApiError(504, 'REQUEST_TIMEOUT', 'The request took too long. Please try again.');
        }
        throw err;
      } finally {
        cleanup();
      }
    };

    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        let response = await send();

        if (response.status === 401 && auth && refreshToken) {
          const refreshed = await refreshSession();
          if (refreshed === 'ok') {
            response = await send();
          } else if (refreshed === 'rejected') {
            setSession(null);
            onSessionExpired?.();
          }
        }

        if (!response.ok) {
          if (RETRYABLE_HTTP_STATUSES.has(response.status) && attempt < retries) {
            await sleepWithSignal(retryDelayMs(response, attempt), dedupeKey ? undefined : signal);
            continue;
          }
          throw await toApiError(response);
        }

        if (response.status === 204) return undefined as T;
        const contentType = response.headers.get('content-type') ?? '';
        if (!contentType.includes('application/json')) {
          if (attempt < retries) {
            await sleepWithSignal(retryDelayMs(response, attempt), dedupeKey ? undefined : signal);
            continue;
          }
          throw new ApiError(
            response.status || 503,
            'SERVER_UNAVAILABLE',
            'Unable to reach Dove Cloud sync right now. Please check your internet connection.',
          );
        }
        return (await response.json()) as T;
      } catch (err) {
        lastError = err;
        const isCallerAbort =
          !dedupeKey && signal?.aborted && err instanceof DOMException && err.name === 'AbortError';
        if (isCallerAbort) throw err;

        const retryableError =
          err instanceof TypeError ||
          (err instanceof ApiError && RETRYABLE_HTTP_STATUSES.has(err.status));
        if (retryableError && attempt < retries) {
          await sleepWithSignal(retryDelayMs(null, attempt), dedupeKey ? undefined : signal);
          continue;
        }
        throw err;
      }
    }
    throw lastError;
  };

  if (!dedupeKey) return execute();

  const shared = execute().finally(() => {
    inFlightGets.delete(dedupeKey);
  });
  inFlightGets.set(dedupeKey, shared);
  return raceWithAbort(shared, signal);
}

async function requestResponse(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<Response> {
  const { method = 'POST', body, signal, timeoutMs = VOICE_TIMEOUT_MS } = options;

  const send = async () => {
    const token = await resolveAuthToken();
    const { signal: timedSignal, timedOut, cleanup } = withTimeoutSignal(signal, timeoutMs);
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
    } catch (err) {
      if (timedOut()) {
        throw new ApiError(504, 'REQUEST_TIMEOUT', 'Voice request timed out. Please try again.');
      }
      throw err;
    } finally {
      cleanup();
    }
  };

  let response = await send();

  if (response.status === 401 && refreshToken) {
    const refreshed = await refreshSession();
    if (refreshed === 'ok') {
      response = await send();
    } else if (refreshed === 'rejected') {
      setSession(null);
      onSessionExpired?.();
    }
  }

  if (!response.ok) throw await toApiError(response);
  return response;
}

async function requestBlob(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal; timeoutMs?: number } = {},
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
    acceptedTerms?: boolean;
    termsVersion?: string;
    isAtLeast13?: boolean;
    birthYear?: number;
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
  forgotPassword: (body: { email: string }) =>
    request<{ requested: boolean; expiresInMinutes: number }>('/api/v1/auth/forgot-password', {
      method: 'POST',
      body,
      auth: false,
    }),
  resetPassword: (body: { token: string; newPassword: string }) =>
    request<void>('/api/v1/auth/reset-password', {
      method: 'POST',
      body,
      auth: false,
    }),
  changeEmail: (body: { newEmail: string; currentPassword?: string }) =>
    request<{ user: User }>('/api/v1/auth/change-email', { method: 'POST', body }),
  exportMyData: (format: 'json' | 'csv') =>
    requestBlob(`/api/v1/auth/export${query({ format })}`, { method: 'GET', timeoutMs: VOICE_TIMEOUT_MS }),
  deleteAccount: (body: { password?: string; confirmText?: string }) =>
    request<void>('/api/v1/auth/delete-account', { method: 'POST', body }),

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
          timeoutMs: AI_TIMEOUT_MS,
        }),
  completeOnboarding: (body: OnboardingRequest) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.completeOnboarding(body))
      : request<OnboardingResponse>('/api/v1/onboarding', {
          method: 'POST',
          body,
          timeoutMs: AI_TIMEOUT_MS,
        }),

  // Subscriptions & Dual-Gateway Payments (Stripe + Flutterwave)
  subscriptionPlans: (signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve(offlineStore.subscriptionPlans())
      : request<{ plans: SubscriptionPlan[] }>('/api/v1/subscriptions/plans', { auth: false, signal }),
  paymentGateways: (signal?: AbortSignal) =>
    request<PaymentGatewayStatus>('/api/v1/subscriptions/gateways', { auth: false, signal }),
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
  checkoutSubscription: (
    tier: PaidSubscriptionTierId,
    billingCycle: BillingCycle = 'monthly',
    provider: PaymentGatewayProvider = 'stripe',
  ) =>
    request<{
      mode: 'stripe' | 'flutterwave' | 'sandbox';
      provider: 'stripe' | 'flutterwave' | 'sandbox';
      txRef: string;
      checkoutUrl: string | null;
      user?: User;
      currentTier?: SubscriptionTierId;
      message: string;
    }>('/api/v1/subscriptions/checkout', {
      method: 'POST',
      body: { tier, billingCycle, provider },
    }),
  verifyCheckout: (body: {
    provider: PaymentGatewayProvider;
    sessionId?: string;
    transactionId?: string;
    txRef?: string;
  }) =>
    request<
      SelectSubscriptionResponse & { alreadyProcessed: boolean; invoice?: PaymentInvoiceItem }
    >('/api/v1/subscriptions/verify', {
      method: 'POST',
      body,
    }),
  cancelSubscription: () =>
    request<SelectSubscriptionResponse & { message: string }>('/api/v1/subscriptions/cancel', {
      method: 'POST',
    }),
  resumeSubscription: () =>
    request<SelectSubscriptionResponse & { message: string }>('/api/v1/subscriptions/resume', {
      method: 'POST',
    }),
  listInvoices: (signal?: AbortSignal) =>
    request<{ invoices: PaymentInvoiceItem[] }>('/api/v1/subscriptions/invoices', { signal }),
  billingPortal: () =>
    request<{ mode: 'stripe' | 'sandbox'; portalUrl: string | null }>(
      '/api/v1/subscriptions/portal',
      { method: 'POST' },
    ),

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
      const result = await request<Checkin>(`/api/v1/habits/${habitId}/checkins/${date}`, {
        method: 'PUT',
        body,
      });
      // One place, so no completion path can forget to tell Dove. He has been
      // listening for `dove:checkin` since he was built and nothing sent it.
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('dove:checkin', {
            detail: { habitId, date, status: result.status },
          }),
        );
      }
      return result;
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
    request<ParseHabitsResponse>('/api/v1/ai/habits/from-text', {
      method: 'POST',
      body: { text },
      timeoutMs: AI_TIMEOUT_MS,
    }),
  suggestHabits: (goal: string, count: number) =>
    request<SuggestionsResponse>('/api/v1/ai/habits/suggestions', {
      method: 'POST',
      body: { goal, count },
      timeoutMs: AI_TIMEOUT_MS,
    }),
  createHabitsFromChecklist: (items: string[]) =>
    request<ChecklistHabitsResponse>('/api/v1/ai/habits/from-checklist', {
      method: 'POST',
      body: { items },
      timeoutMs: AI_TIMEOUT_MS,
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
          timeoutMs: AI_TIMEOUT_MS,
        }),
  chatStream: async (
    message: string,
    history: ChatTurn[],
    intent: ChatIntent = 'chat',
    thinkingMode: ThinkingMode = 'auto',
    onStage?: (stage: { stage: string; label: string; detail?: string; model?: string }) => void,
    /** Called with each spoken sentence as it arrives, in listening order. */
    onSentence?: (sentence: { text: string; index: number; offsetMs: number }) => void,
  ): Promise<ChatResponse> => {
    if (isOfflineStandalone()) {
      return offlineStore.chat(message, history, intent);
    }

    const token = await resolveAuthToken();
    const { signal: timedSignal, timedOut, cleanup } = withTimeoutSignal(undefined, AI_TIMEOUT_MS);
    try {
      const response = await fetch(`${getApiBaseUrl()}/api/v1/ai/chat/stream`, {
        method: 'POST',
        credentials: isNativeApkRuntime() ? 'omit' : 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          ...(token
            ? {
                Authorization: `Bearer ${token}`,
                'X-Access-Token': token,
              }
            : {}),
        },
        body: JSON.stringify({ message, history, intent, thinkingMode }),
        signal: timedSignal,
      });

      if (response.status === 404 || !response.body) {
        return request<ChatResponse>('/api/v1/ai/chat', {
          method: 'POST',
          body: { message, history, intent, thinkingMode },
          timeoutMs: AI_TIMEOUT_MS,
        });
      }

      if (!response.ok) {
        throw await toApiError(response);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalResult: ChatResponse | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          if (!frame.trim() || frame.startsWith(':')) continue;
          let eventName = 'message';
          const dataLines: string[] = [];
          for (const line of frame.split(/\r?\n/)) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }
          const rawData = dataLines.join('\n');
          if (!rawData || eventName === 'ping') continue;

          if (eventName === 'stage') {
            try {
              const parsed = JSON.parse(rawData) as {
                stage: string;
                label: string;
                detail?: string;
                model?: string;
              };
              onStage?.(parsed);
            } catch {
              // ignore malformed stage payload
            }
          } else if (eventName === 'sentence') {
            try {
              const parsed = JSON.parse(rawData) as { text: string; index: number; offsetMs: number };
              onSentence?.(parsed);
            } catch {
              // ignore malformed sentence payload
            }
          } else if (eventName === 'result') {
            finalResult = JSON.parse(rawData) as ChatResponse;
          } else if (eventName === 'error') {
            let errObj: { status?: number; code?: string; message?: string } = {};
            try {
              errObj = JSON.parse(rawData) as typeof errObj;
            } catch {
              // ignore
            }
            throw new ApiError(
              errObj.status ?? 500,
              errObj.code ?? 'AI_ERROR',
              errObj.message ?? 'Dove ran into a snag while thinking. Please try again.',
            );
          }
        }
      }

      if (!finalResult) {
        throw new ApiError(502, 'AI_STREAM_INCOMPLETE', 'The response stream ended before finishing.');
      }
      return finalResult;
    } catch (err) {
      if (timedOut()) {
        throw new ApiError(504, 'REQUEST_TIMEOUT', 'The request took too long. Please try again.');
      }
      throw err;
    } finally {
      cleanup();
    }
  },
  customerTest: (pitch: string, catalog?: string) =>
    request<CustomerTestResponse>('/api/v1/ai/customer-test', {
      method: 'POST',
      body: catalog?.trim() ? { pitch, catalog: catalog.trim() } : { pitch },
      timeoutMs: AI_TIMEOUT_MS,
    }),
  interviewSimulatedBuyer: (body: {
    pitch?: string;
    question: string;
    persona: {
      id: number | string;
      name: string;
      age: number;
      role: string;
      income?: string;
      location: string;
      wouldBuy: 'yes' | 'maybe' | 'no';
      interest: number;
      maxPrice: number | null;
      currency?: string;
      liked: string;
      objection: string;
    };
    history?: Array<{ role: 'user' | 'buyer'; text: string }>;
  }) =>
    request<{
      personaName: string;
      reply: string;
      followUpSuggestions: string[];
      mode: 'ai' | 'grounded';
    }>('/api/v1/ai/customer-test/interview', {
      method: 'POST',
      body,
      timeoutMs: AI_TIMEOUT_MS,
    }),

  // Voice (Neural TTS + STT + status)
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
  ) => requestBlob('/api/v1/voice/speak', { method: 'POST', body, signal, timeoutMs: VOICE_TIMEOUT_MS }),
  voiceSpeakStream: (
    body: {
      text: string;
      mood?: 'encouraging' | 'focused' | 'celebratory';
      voice?: string;
      gender?: 'female' | 'male';
      rate?: number;
    },
    signal?: AbortSignal,
  ) => requestResponse('/api/v1/voice/stream', { method: 'POST', body, signal, timeoutMs: VOICE_TIMEOUT_MS }),
  voiceTranscribeStatus: (signal?: AbortSignal) =>
    isOfflineStandalone()
      ? Promise.resolve({ configured: false, provider: null as string | null })
      : request<{ configured: boolean; provider: string | null }>('/api/v1/voice/transcribe/status', { signal }),
  voiceTranscribe: (
    body: { audioBase64: string; mimeType?: string; language?: string },
    signal?: AbortSignal,
  ) =>
    request<{ text: string; provider: string }>('/api/v1/voice/transcribe', {
      method: 'POST',
      body,
      signal,
      timeoutMs: VOICE_TIMEOUT_MS,
    }),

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
      : request<DraftWorkoutResponse>('/api/v1/workouts/draft', {
          method: 'POST',
          body,
          timeoutMs: AI_TIMEOUT_MS,
        }),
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

  // Safety, Moderation & DMCA
  reportContent: (body: {
    targetType: 'ai_message' | 'card' | 'persona_post' | 'workout' | 'user' | 'other';
    targetId: string;
    reportedUserId?: string;
    reason:
      | 'harassment'
      | 'hate_speech'
      | 'illegal_content'
      | 'spam'
      | 'misinformation'
      | 'copyright'
      | 'other';
    details?: string;
    contentSnapshot?: string;
  }) => request<{ report: ContentReportItem }>('/api/v1/safety/report', { method: 'POST', body }),
  listReports: (signal?: AbortSignal) =>
    request<{ reports: ContentReportItem[] }>('/api/v1/safety/reports', { signal }),
  blockUser: (body: { blockedTargetId: string; blockedLabel?: string; reason?: string }) =>
    request<{ block: BlockedUserItem }>('/api/v1/safety/block', { method: 'POST', body }),
  unblockUser: (targetId: string) =>
    request<void>(`/api/v1/safety/block/${encodeURIComponent(targetId)}`, { method: 'DELETE' }),
  listBlockedUsers: (signal?: AbortSignal) =>
    request<{ blocks: BlockedUserItem[] }>('/api/v1/safety/blocks', { signal }),
  submitDmca: (body: {
    claimantName: string;
    claimantEmail: string;
    workDescription: string;
    infringingLocation: string;
    goodFaithStatement: true;
    accuracyStatement: true;
    signature: string;
  }) =>
    request<{ referenceId: string; status: string; createdAt: string }>('/api/v1/safety/dmca', {
      method: 'POST',
      body,
      auth: false,
    }),

  // Dove Tokens, Store & XP Leaderboard
  tokenWallet: (signal?: AbortSignal) =>
    request<TokenWalletResponse>('/api/v1/tokens/wallet', { signal }),
  tokenStore: (signal?: AbortSignal) =>
    request<{
      powerBalance: number;
      currentMetal: TokenWalletResponse['currentMetal'];
      items: TokenStoreItem[];
    }>('/api/v1/tokens/store', { signal }),
  redeemTokenItem: (itemId: string) =>
    request<{
      message: string;
      redeemedItemId: string;
      wallet: TokenWalletResponse;
    }>('/api/v1/tokens/redeem', { method: 'POST', body: { itemId } }),
  tokenLeaderboard: (scope: 'weekly' | 'all_time' = 'weekly', signal?: AbortSignal) =>
    request<TokenLeaderboardResponse>(`/api/v1/tokens/leaderboard?scope=${scope}`, { signal }),
  updateTokenProfile: (body: {
    leaderboardHandle?: string | null;
    showOnLeaderboard?: boolean;
  }) =>
    request<TokenWalletResponse>('/api/v1/tokens/profile', { method: 'PATCH', body }),
  claimReferralCode: (code: string) =>
    request<{
      message: string;
      tokensAwarded: number;
      wallet: TokenWalletResponse;
    }>('/api/v1/tokens/referral/claim', { method: 'POST', body: { code } }),
};

/** Turns any thrown value into a message that is safe to show. */
export function sanitizeUserErrorMessage(raw: string | undefined | null): string {
  const msg = typeof raw === 'string' ? raw.trim() : '';
  if (!msg || msg === 'undefined' || msg === 'null' || msg === '[object Object]') {
    return 'Something went wrong. Please try again.';
  }
  if (
    /\b(ECONNREFUSED|ETIMEDOUT|SQLITE|POSTGRES|SELECT\s+|INSERT\s+INTO|UPDATE\s+\w+\s+SET|relation\s+"|syntax error at|<!doctype|<html|TypeError:|ReferenceError:)\b/i.test(
      msg,
    )
  ) {
    return 'We could not complete that right now. Please try again in a moment.';
  }
  return msg;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return sanitizeUserErrorMessage(error.message);
  if (error instanceof Error && error.message) return sanitizeUserErrorMessage(error.message);
  return 'Something went wrong. Please try again.';
}
