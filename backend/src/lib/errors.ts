import type { ContentfulStatusCode } from 'hono/utils/http-status';

export type ErrorDetail = {
  /** Dotted path of the offending field, e.g. "schedule.daysOfWeek". */
  field: string;
  message: string;
};

/**
 * An error that is safe to show the client. Anything else that reaches the
 * error handler is reported as a generic 500 so internals never leak.
 */
export class AppError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: string;
  readonly details?: ErrorDetail[];
  /** Extra response headers, e.g. `Retry-After` on a 429. */
  readonly headers?: Record<string, string>;

  constructor(
    status: ContentfulStatusCode,
    code: string,
    message: string,
    details?: ErrorDetail[],
    headers?: Record<string, string>,
  ) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.headers = headers;
  }
}

export const badRequest = (message: string, code = 'BAD_REQUEST', details?: ErrorDetail[]) =>
  new AppError(400, code, message, details);

export const unauthorized = (message = 'Authentication required', code = 'UNAUTHORIZED') =>
  new AppError(401, code, message);

export const forbidden = (
  message = 'You do not have access to this resource',
  code = 'FORBIDDEN',
) => new AppError(403, code, message);

export const notFound = (message = 'Resource not found', code = 'NOT_FOUND') =>
  new AppError(404, code, message);

export const conflict = (message: string, code = 'CONFLICT') => new AppError(409, code, message);
