import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import { withRlsContext } from '../db/rls.js';
import { blockedUsers, contentReports, dmcaNotices } from '../db/schema.js';
import { sanitizeText } from '../lib/sanitize.js';
import { AppError } from '../lib/errors.js';
import { createRequireAuth } from '../middleware/auth.js';
import { commonErrors, jsonContent } from '../openapi.js';
import type { AppBindings } from '../types.js';

const TAGS = ['Safety'];

const reportReasonSchema = z.enum([
  'harassment',
  'hate_speech',
  'illegal_content',
  'spam',
  'misinformation',
  'copyright',
  'other',
]);

const createReportSchema = z
  .object({
    targetType: z.enum(['ai_message', 'card', 'persona_post', 'workout', 'user', 'other']),
    targetId: z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(160)),
    reportedUserId: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(1).max(160))
      .optional(),
    reason: reportReasonSchema,
    details: z.string().trim().transform(sanitizeText).pipe(z.string().max(1500)).optional(),
    contentSnapshot: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().max(1000))
      .optional(),
  })
  .openapi('CreateContentReportRequest');

const reportItemSchema = z.object({
  id: z.string(),
  targetType: z.string(),
  targetId: z.string(),
  reportedUserId: z.string().nullable(),
  reason: z.string(),
  details: z.string().nullable(),
  status: z.string(),
  createdAt: z.string(),
});

const blockUserSchema = z
  .object({
    blockedTargetId: z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(160)),
    blockedLabel: z.string().trim().transform(sanitizeText).pipe(z.string().max(120)).optional(),
    reason: z.string().trim().transform(sanitizeText).pipe(z.string().max(400)).optional(),
  })
  .openapi('BlockUserRequest');

const blockedItemSchema = z.object({
  id: z.string(),
  blockedTargetId: z.string(),
  blockedLabel: z.string().nullable(),
  reason: z.string().nullable(),
  createdAt: z.string(),
});

const dmcaRequestSchema = z
  .object({
    claimantName: z.string().trim().transform(sanitizeText).pipe(z.string().min(2).max(120)),
    claimantEmail: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    workDescription: z.string().trim().transform(sanitizeText).pipe(z.string().min(10).max(2000)),
    infringingLocation: z.string().trim().transform(sanitizeText).pipe(z.string().min(5).max(1000)),
    goodFaithStatement: z.literal(true),
    accuracyStatement: z.literal(true),
    signature: z.string().trim().transform(sanitizeText).pipe(z.string().min(2).max(120)),
  })
  .openapi('DmcaNoticeRequest');

const createReportRoute = createRoute({
  method: 'post',
  path: '/report',
  tags: TAGS,
  summary: 'Report harmful, illegal, or abusive content',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(createReportSchema) } },
  responses: {
    201: { description: 'Report recorded', ...jsonContent(z.object({ report: reportItemSchema })) },
    ...commonErrors,
  },
});

const listReportsRoute = createRoute({
  method: 'get',
  path: '/reports',
  tags: TAGS,
  summary: 'List content reports submitted by the signed-in user',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'User reports',
      ...jsonContent(z.object({ reports: z.array(reportItemSchema) })),
    },
    ...commonErrors,
  },
});

const blockUserRoute = createRoute({
  method: 'post',
  path: '/block',
  tags: TAGS,
  summary: 'Block a user, author, or persona',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(blockUserSchema) } },
  responses: {
    201: { description: 'Target blocked', ...jsonContent(z.object({ block: blockedItemSchema })) },
    ...commonErrors,
  },
});

const unblockUserRoute = createRoute({
  method: 'delete',
  path: '/block/{targetId}',
  tags: TAGS,
  summary: 'Unblock a previously blocked target',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ targetId: z.string().min(1) }) },
  responses: {
    204: { description: 'Target unblocked' },
    ...commonErrors,
  },
});

const listBlocksRoute = createRoute({
  method: 'get',
  path: '/blocks',
  tags: TAGS,
  summary: 'List blocked users/targets for the signed-in account',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Blocked targets',
      ...jsonContent(z.object({ blocks: z.array(blockedItemSchema) })),
    },
    ...commonErrors,
  },
});

const submitDmcaRoute = createRoute({
  method: 'post',
  path: '/dmca',
  tags: TAGS,
  summary: 'Submit a DMCA copyright takedown notice',
  request: { body: { required: true, ...jsonContent(dmcaRequestSchema) } },
  responses: {
    201: {
      description: 'DMCA notice logged',
      ...jsonContent(
        z.object({ referenceId: z.string(), status: z.string(), createdAt: z.string() }),
      ),
    },
    400: commonErrors[400],
  },
});

export function createSafetyRoutes(db: AppDatabase) {
  const app = new OpenAPIHono<AppBindings>();
  const requireAuth = createRequireAuth(db);
  const safetyBuckets = new Map<string, number[]>();

  const consumeSafetyLimit = (bucketKey: string, maxPerWindow: number, windowMs: number) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (safetyBuckets.get(bucketKey) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= maxPerWindow) {
      safetyBuckets.set(bucketKey, recent);
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Too many requests. Please wait before submitting again.',
        undefined,
        { 'Retry-After': String(Math.ceil(windowMs / 1000)) },
      );
    }
    recent.push(now);
    safetyBuckets.set(bucketKey, recent);
    if (safetyBuckets.size > 5000) {
      for (const [k, list] of safetyBuckets.entries()) {
        if (list.every((ts) => ts <= cutoff)) safetyBuckets.delete(k);
      }
    }
  };

  app.openapi(submitDmcaRoute, async (c) => {
    const ip =
      c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
      c.req.header('x-real-ip')?.trim() ||
      'local';
    consumeSafetyLimit(`dmca:${ip}`, 5, 15 * 60_000);
    const body = c.req.valid('json');
    const now = new Date().toISOString();
    const id = randomUUID();
    await db.insert(dmcaNotices).values({
      id,
      claimantName: body.claimantName,
      claimantEmail: body.claimantEmail,
      workDescription: body.workDescription,
      infringingLocation: body.infringingLocation,
      goodFaithStatement: body.goodFaithStatement,
      accuracyStatement: body.accuracyStatement,
      signature: body.signature,
      status: 'received',
      createdAt: now,
    });
    return c.json({ referenceId: id, status: 'received', createdAt: now }, 201);
  });

  app.use('/report', requireAuth);
  app.use('/reports', requireAuth);
  app.use('/block', requireAuth);
  app.use('/block/*', requireAuth);
  app.use('/blocks', requireAuth);

  app.openapi(createReportRoute, async (c) => {
    const user = c.get('user');
    consumeSafetyLimit(`report:${user.id}`, 15, 10 * 60_000);
    const body = c.req.valid('json');
    const now = new Date().toISOString();
    const id = randomUUID();

    await withRlsContext(db, user.id, (tx) =>
      tx.insert(contentReports).values({
        id,
        reporterUserId: user.id,
        targetType: body.targetType,
        targetId: body.targetId,
        reportedUserId: body.reportedUserId ?? null,
        reason: body.reason,
        details: body.details ?? null,
        contentSnapshot: body.contentSnapshot ?? null,
        status: 'open',
        createdAt: now,
      }),
    );

    return c.json(
      {
        report: {
          id,
          targetType: body.targetType,
          targetId: body.targetId,
          reportedUserId: body.reportedUserId ?? null,
          reason: body.reason,
          details: body.details ?? null,
          status: 'open',
          createdAt: now,
        },
      },
      201,
    );
  });

  app.openapi(listReportsRoute, async (c) => {
    const user = c.get('user');
    const rows = await withRlsContext(db, user.id, (tx) =>
      tx
        .select()
        .from(contentReports)
        .where(eq(contentReports.reporterUserId, user.id))
        .orderBy(desc(contentReports.createdAt))
        .limit(100),
    );
    return c.json(
      {
        reports: rows.map((r) => ({
          id: r.id,
          targetType: r.targetType,
          targetId: r.targetId,
          reportedUserId: r.reportedUserId,
          reason: r.reason,
          details: r.details,
          status: r.status,
          createdAt: r.createdAt,
        })),
      },
      200,
    );
  });

  app.openapi(blockUserRoute, async (c) => {
    const user = c.get('user');
    const body = c.req.valid('json');
    const now = new Date().toISOString();

    const block = await withRlsContext(db, user.id, async (tx) => {
      const [existing] = await tx
        .select()
        .from(blockedUsers)
        .where(
          and(
            eq(blockedUsers.userId, user.id),
            eq(blockedUsers.blockedTargetId, body.blockedTargetId),
          ),
        )
        .limit(1);
      if (existing) return existing;

      const id = randomUUID();
      const [inserted] = await tx
        .insert(blockedUsers)
        .values({
          id,
          userId: user.id,
          blockedTargetId: body.blockedTargetId,
          blockedLabel: body.blockedLabel ?? null,
          reason: body.reason ?? null,
          createdAt: now,
        })
        .returning();
      return inserted;
    });

    return c.json(
      {
        block: {
          id: block.id,
          blockedTargetId: block.blockedTargetId,
          blockedLabel: block.blockedLabel,
          reason: block.reason,
          createdAt: block.createdAt,
        },
      },
      201,
    );
  });

  app.openapi(unblockUserRoute, async (c) => {
    const user = c.get('user');
    const { targetId } = c.req.valid('param');
    await withRlsContext(db, user.id, (tx) =>
      tx
        .delete(blockedUsers)
        .where(and(eq(blockedUsers.userId, user.id), eq(blockedUsers.blockedTargetId, targetId))),
    );
    return c.body(null, 204);
  });

  app.openapi(listBlocksRoute, async (c) => {
    const user = c.get('user');
    const rows = await withRlsContext(db, user.id, (tx) =>
      tx
        .select()
        .from(blockedUsers)
        .where(eq(blockedUsers.userId, user.id))
        .orderBy(desc(blockedUsers.createdAt)),
    );
    return c.json(
      {
        blocks: rows.map((b) => ({
          id: b.id,
          blockedTargetId: b.blockedTargetId,
          blockedLabel: b.blockedLabel,
          reason: b.reason,
          createdAt: b.createdAt,
        })),
      },
      200,
    );
  });

  return app;
}
