import type { Hook } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';
import { AppError, type ErrorDetail } from '../lib/errors.js';
import type { AppBindings } from '../types.js';

const STATUS_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'RATE_LIMITED',
};

/** Turns Zod validation issues into a flat, client-friendly list. */
export function formatZodIssues(error: ZodError): ErrorDetail[] {
  return error.issues.map((issue) => ({
    field: issue.path.map(String).join('.') || '(body)',
    message: issue.message,
  }));
}

/**
 * Formats request validation failures (bad body, query or path parameters) the
 * same way as every other error. Set as the default hook on the OpenAPI app.
 */
export const validationHook: Hook<any, AppBindings, any, any> = (result, c) => {
  if (result.success) return;
  return c.json(
    {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: formatZodIssues(result.error),
      },
    },
    400,
  );
};

/** Last line of defence: turns anything thrown in a handler into a JSON error. */
export function errorHandler(err: Error, c: Context): Response {
  if (err instanceof AppError) {
    return c.json(
      { error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } },
      err.status,
      err.headers,
    );
  }

  if (err instanceof HTTPException) {
    return c.json(
      { error: { code: STATUS_CODES[err.status] ?? 'ERROR', message: err.message || 'Request failed' } },
      err.status,
    );
  }

  if (err instanceof ZodError) {
    return c.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          details: formatZodIssues(err),
        },
      },
      400,
    );
  }

  // Unexpected errors are logged in full but never described to the client.
  console.error('[error]', err);
  return c.json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' } }, 500);
}

export function notFoundHandler(c: Context): Response {
  return c.json(
    {
      error: {
        code: 'NOT_FOUND',
        message: `No route for ${c.req.method} ${new URL(c.req.url).pathname}`,
      },
    },
    404,
  );
}
