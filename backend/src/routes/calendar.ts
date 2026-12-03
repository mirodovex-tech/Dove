import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { getCookie } from 'hono/cookie';
import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import { calendarBusyBlocks, habitOverrides, habits, users } from '../db/schema.js';
import { addDays, isValidDateString, todayInTimezone } from '../lib/dates.js';
import { AppError, badRequest, notFound, unauthorized } from '../lib/errors.js';
import { assertCanCreateBusyBlock, getPlan } from '../lib/subscriptions.js';
import { createAiRateLimiter } from '../integrations/ai/rate-limit.js';
import { verifyAccessToken, verifyCalendarFeedToken } from '../lib/tokens.js';
import { ACCESS_TOKEN_COOKIE, createRequireAuth } from '../middleware/auth.js';
import { commonErrors, jsonContent } from '../openapi.js';
import { busyBlockSchema } from '../schemas/overview.js';
import {
  generateUserIcsFeed,
  getBusyBlocksInRange,
  parseIcsEvents,
} from '../services/schedule.js';
import type { AppBindings } from '../types.js';

const TAGS = ['Calendar'];

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time such as 09:00');

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine(isValidDateString, 'Not a real calendar date');

function assertSafeIcsUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw badRequest('Invalid calendar URL', 'INVALID_ICS_URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw badRequest('Calendar URL must use http:// or https://', 'INVALID_ICS_URL');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.')
  ) {
    throw badRequest('Private or local network URLs are not allowed', 'INVALID_ICS_URL');
  }
  return parsed;
}

const listBusyRoute = createRoute({
  method: 'get',
  path: '/busy',
  tags: TAGS,
  summary: 'List calendar busy blocks',
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      from: dateSchema.optional(),
      to: dateSchema.optional(),
    }),
  },
  responses: {
    200: {
      description: 'Busy blocks in date range',
      ...jsonContent(z.object({ busyBlocks: z.array(busyBlockSchema) })),
    },
    ...commonErrors,
  },
});

const createBusyRoute = createRoute({
  method: 'post',
  path: '/busy',
  tags: TAGS,
  summary: 'Add a manual calendar busy block',
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      ...jsonContent(
        z.object({
          title: z.string().trim().min(1).max(120),
          date: dateSchema,
          startTime: timeSchema,
          endTime: timeSchema,
        }),
      ),
    },
  },
  responses: {
    201: { description: 'Busy block created', ...jsonContent(busyBlockSchema) },
    ...commonErrors,
  },
});

const deleteBusyRoute = createRoute({
  method: 'delete',
  path: '/busy/{blockId}',
  tags: TAGS,
  summary: 'Delete a calendar busy block',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ blockId: z.string().min(1) }) },
  responses: {
    204: { description: 'Deleted' },
    ...commonErrors,
  },
});

const syncIcsRoute = createRoute({
  method: 'post',
  path: '/sync-ics',
  tags: TAGS,
  summary: 'Import or refresh busy blocks from an .ics feed URL or raw .ics text',
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: false,
      ...jsonContent(
        z.object({
          icsUrl: z.string().trim().url().max(1000).optional(),
          icsContent: z.string().max(500_000).optional(),
        }),
      ),
    },
  },
  responses: {
    200: {
      description: 'Imported busy blocks',
      ...jsonContent(
        z.object({
          importedCount: z.number().int(),
          busyBlocks: z.array(busyBlockSchema),
        }),
      ),
    },
    ...commonErrors,
  },
});

export function createCalendarRoutes(db: AppDatabase) {
  const app = new OpenAPIHono<AppBindings>();
  const requireAuth = createRequireAuth(db);
  const syncLimiter = createAiRateLimiter({ perMinute: 10, perDay: 100 });

  // Publicly subscribable ICS feed authenticated via signed feed token OR standard bearer/cookie auth.
  app.get('/feed.ics', async (c) => {
    let userId: string | null = null;
    const feedToken = c.req.query('token')?.trim();
    if (feedToken) {
      userId = verifyCalendarFeedToken(feedToken);
    }
    if (!userId) {
      const header = c.req.header('Authorization');
      const bearer = header?.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
      const custom = c.req.header('X-Access-Token')?.trim() ?? '';
      const cookieToken = getCookie(c, ACCESS_TOKEN_COOKIE)?.trim() ?? '';
      const jwt = bearer || custom || cookieToken;
      if (jwt) {
        try {
          ({ userId } = await verifyAccessToken(jwt));
        } catch {
          userId = null;
        }
      }
    }

    if (!userId) {
      throw unauthorized('Missing or invalid calendar token');
    }

    const user = db.select().from(users).where(eq(users.id, userId)).get();
    if (!user) {
      throw unauthorized('Account no longer exists');
    }

    const activeHabits = db
      .select()
      .from(habits)
      .where(and(eq(habits.userId, user.id), isNull(habits.archivedAt)))
      .all();

    const overrides = db
      .select()
      .from(habitOverrides)
      .where(eq(habitOverrides.userId, user.id))
      .all();

    const today = todayInTimezone(user.timezone);
    const ics = generateUserIcsFeed(
      {
        id: user.id,
        name: user.name,
        timezone: user.timezone,
        vacationStart: user.vacationStart ?? null,
        vacationEnd: user.vacationEnd ?? null,
      },
      activeHabits,
      overrides,
      today,
    );

    return c.body(ics, 200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="dove-schedule.ics"',
      'Cache-Control': 'no-cache',
    });
  });

  app.use('/busy', requireAuth);
  app.use('/busy/*', requireAuth);
  app.use('/sync-ics', requireAuth);

  app.openapi(listBusyRoute, (c) => {
    const user = c.get('user');
    const today = todayInTimezone(user.timezone);
    const from = c.req.valid('query').from ?? today;
    const to = c.req.valid('query').to ?? addDays(today, 14);
    if (from > to) {
      throw badRequest('`from` must not be after `to`', 'INVALID_DATE_RANGE');
    }
    const rows = getBusyBlocksInRange(db, user.id, from, to);
    return c.json(
      {
        busyBlocks: rows.map((b) => ({
          id: b.id,
          title: b.title,
          date: b.date,
          startTime: b.startTime,
          endTime: b.endTime,
          source: b.source,
        })),
      },
      200,
    );
  });

  app.openapi(createBusyRoute, (c) => {
    const user = c.get('user');
    assertCanCreateBusyBlock(db, user);
    const body = c.req.valid('json');
    if (body.endTime <= body.startTime) {
      throw badRequest('`endTime` must be after `startTime`', 'INVALID_TIME_RANGE');
    }
    const now = new Date().toISOString();
    const row = {
      id: randomUUID(),
      userId: user.id,
      title: body.title,
      date: body.date,
      startTime: body.startTime,
      endTime: body.endTime,
      source: 'manual',
      externalUid: null,
      createdAt: now,
    };
    db.insert(calendarBusyBlocks).values(row).run();
    return c.json(
      {
        id: row.id,
        title: row.title,
        date: row.date,
        startTime: row.startTime,
        endTime: row.endTime,
        source: row.source,
      },
      201,
    );
  });

  app.openapi(deleteBusyRoute, (c) => {
    const user = c.get('user');
    const { blockId } = c.req.valid('param');
    const res = db
      .delete(calendarBusyBlocks)
      .where(and(eq(calendarBusyBlocks.id, blockId), eq(calendarBusyBlocks.userId, user.id)))
      .run();
    if (res.changes === 0) {
      throw notFound('Busy block not found', 'BUSY_BLOCK_NOT_FOUND');
    }
    return c.body(null, 204);
  });

  app.openapi(syncIcsRoute, async (c) => {
    const user = c.get('user');
    const plan = getPlan(user.subscriptionTier);
    try {
      syncLimiter.consume(user.id, {
        perDay: plan.limits.calendarSyncDailyLimit ?? 100,
      });
    } catch (err) {
      if (err instanceof AppError && err.code === 'AI_DAILY_LIMIT') {
        throw new AppError(
          403,
          'PLAN_LIMIT_REACHED',
          `The ${plan.name} plan includes ${plan.limits.calendarSyncDailyLimit} external .ics calendar sync per day. Upgrade to Plus ($9/month) for unlimited live calendar sync.`,
        );
      }
      throw err;
    }
    const body = c.req.valid('json') ?? {};
    const targetUrl = body.icsUrl ?? user.calendarIcsUrl ?? null;

    let rawIcs = body.icsContent?.trim() ?? '';
    if (!rawIcs) {
      if (!targetUrl) {
        throw badRequest(
          'Provide an .ics calendar URL or paste .ics calendar content.',
          'MISSING_ICS_SOURCE',
        );
      }
      const safeUrl = assertSafeIcsUrl(targetUrl);
      let res: Response;
      try {
        res = await fetch(safeUrl.toString(), { signal: AbortSignal.timeout(10_000) });
      } catch (err) {
        throw new AppError(
          502,
          'ICS_FETCH_FAILED',
          err instanceof Error ? `Could not fetch calendar feed: ${err.message}` : 'Could not fetch calendar feed',
        );
      }
      if (!res.ok) {
        throw new AppError(
          502,
          'ICS_FETCH_FAILED',
          `Calendar server returned HTTP ${res.status}`,
        );
      }
      rawIcs = await res.text();
    }

    if (!rawIcs.includes('BEGIN:VCALENDAR')) {
      throw badRequest('The provided feed does not look like a valid .ics calendar', 'INVALID_ICS');
    }

    const today = todayInTimezone(user.timezone);
    const horizon = addDays(today, 30);
    const parsed = parseIcsEvents(rawIcs, today, horizon, user.timezone);
    const now = new Date().toISOString();

    db.transaction(() => {
      if (body.icsUrl) {
        db.update(users)
          .set({ calendarIcsUrl: body.icsUrl, updatedAt: now })
          .where(eq(users.id, user.id))
          .run();
      }
      db.delete(calendarBusyBlocks)
        .where(and(eq(calendarBusyBlocks.userId, user.id), eq(calendarBusyBlocks.source, 'ics')))
        .run();

      for (const item of parsed) {
        db.insert(calendarBusyBlocks)
          .values({
            id: randomUUID(),
            userId: user.id,
            title: item.title,
            date: item.date,
            startTime: item.startTime,
            endTime: item.endTime,
            source: 'ics',
            externalUid: item.externalUid,
            createdAt: now,
          })
          .run();
      }
    });

    const blocks = getBusyBlocksInRange(db, user.id, today, horizon);
    return c.json(
      {
        importedCount: parsed.length,
        busyBlocks: blocks.map((b) => ({
          id: b.id,
          title: b.title,
          date: b.date,
          startTime: b.startTime,
          endTime: b.endTime,
          source: b.source,
        })),
      },
      200,
    );
  });

  return app;
}
