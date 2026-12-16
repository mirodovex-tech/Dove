import { AppError } from '../../lib/errors.js';

/** Instance-local overload protection, NOT a distributed queue or 1000-user
 * capacity certification. Acquire before the first await. Keep leases while work
 * is really running, including after a browser disconnect; no stale timeout may
 * silently allow a concurrent action. Release must live in the worker's finally.
 */
export function createAiAdmission(maxConcurrent = 8) {
  if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1)
    throw new Error('Invalid AI concurrency capacity');
  const users = new Set<string>();
  return {
    acquire(userId: string) {
      if (users.has(userId))
        throw new AppError(
          429,
          'AI_RATE_LIMITED',
          'Your previous request is still processing. Check its status before repeating an action.',
          undefined,
          { 'Retry-After': '2' },
        );
      if (users.size >= maxConcurrent)
        throw new AppError(
          503,
          'AI_BUSY',
          'Dove is at capacity right now. Your new request was not started.',
          undefined,
          { 'Retry-After': '2' },
        );
      users.add(userId);
      let released = false;
      return () => {
        if (!released) {
          released = true;
          users.delete(userId);
        }
      };
    },
    get active() {
      return users.size;
    },
  };
}
