/**
 * The API client.
 *
 * One place for the base URL, the bearer token and error shapes, so no page
 * ever hand-rolls a fetch. The backend mounts everything under /api/v1.
 */

const TOKEN_KEY = 'dove.token';

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* private mode: stay in memory-less, logged-out state */
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  retryAfterSeconds?: number;

  constructor(message: string, status: number, code?: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Set false for the endpoints that must work signed out. */
  auth?: boolean;
  signal?: AbortSignal;
};

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, signal } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };

  if (body !== undefined) headers['Content-Type'] = 'application/json';

  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`/api/v1${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }

  if (!response.ok) {
    // The backend answers with { error: { code, message, details } } for
    // validation failures and { message } for everything else.
    const record = (payload ?? {}) as Record<string, unknown>;
    const nested = (record.error ?? {}) as Record<string, unknown>;
    const detail = Array.isArray(nested.details)
      ? (nested.details as { message?: string }[])
          .filter(
            (item): item is { message: string } =>
              typeof item === 'object' && item !== null && typeof item.message === 'string',
          )
          .map((item) => item.message)
          .filter(Boolean)
          .join('. ')
      : '';
    const message =
      (typeof nested.message === 'string' && detail ? `${nested.message}: ${detail}.` : '') ||
      (typeof nested.message === 'string' && nested.message) ||
      (typeof record.message === 'string' && record.message) ||
      `Request failed (${response.status})`;
    const retry = Number(response.headers.get('Retry-After'));
    const retryAfter =
      Number.isFinite(retry) && retry > 0 ? Math.min(86400, Math.ceil(retry)) : undefined;
    throw new ApiError(
      message,
      response.status,
      typeof nested.code === 'string'
        ? nested.code
        : typeof record.code === 'string'
          ? record.code
          : undefined,
      retryAfter,
    );
  }

  if (text && typeof payload === 'string') {
    throw new ApiError(
      'The server returned an unexpected response. Please try again.',
      502,
      'INVALID_RESPONSE',
    );
  }
  return payload as T;
}
