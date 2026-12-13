import { Hono } from 'hono';

/** Per-instance boundary only. Operators must also freeze/drain every other writer. */
export function createMaintenanceBoundary(enabled: boolean) {
  const app = new Hono();
  if (enabled) app.use('*', async (c, next) => {
    if (['GET', 'HEAD'].includes(c.req.method) && ['/health', '/ready'].includes(c.req.path)) return next();
    c.header('Retry-After', '60'); c.header('Cache-Control', 'no-store');
    return c.text('Dove is temporarily in maintenance. Please try again shortly.', 503);
  });
  return app;
}
