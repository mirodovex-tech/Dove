import type { z } from '@hono/zod-openapi';
import { errorSchema } from './schemas/common.js';

/** Wraps a Zod schema as an `application/json` body or response. */
export function jsonContent<T extends z.ZodType>(schema: T) {
  return { content: { 'application/json': { schema } } };
}

export function errorResponse(description: string) {
  return { description, ...jsonContent(errorSchema) };
}

/** Error responses that nearly every route can produce. */
export const commonErrors = {
  400: errorResponse('The request was invalid'),
  401: errorResponse('Missing, invalid or expired credentials'),
  404: errorResponse('The resource does not exist'),
} as const;
