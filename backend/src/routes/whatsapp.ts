import { randomUUID } from 'node:crypto';
import { and, desc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { OpenAPIHono } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import {
  users,
  whatsAppBusinessConnections as connections,
  whatsAppWebhookInbox as inbox,
} from '../db/schema.js';
import type { AppBindings } from '../types.js';
import { createRequireAuth } from '../middleware/auth.js';
import { normalizeTier, resolveEffectiveTierAndBonuses } from '../lib/subscriptions.js';
import { canConnectBusinessNumber, whatsAppPlan } from '../integrations/whatsapp/entitlements.js';
import { trustedMessageCategories } from '../integrations/whatsapp/trusted-rules.js';
import {
  missingTestSettings,
  testOptionsFromEnvironment,
  verifyTestAssetAccess,
  type WhatsAppTestOptions,
} from '../integrations/whatsapp/test-provider.js';
import { AppError } from '../lib/errors.js';
const approval = z
  .object({ approveReceiveOnly: z.literal(true), phoneNumberId: z.string(), wabaId: z.string() })
  .strict();
/** Operator-pinned, explicitly approved, receive-only test setup. Not customer
 * Embedded Signup, a production sender, a scheduler or trusted-rule activation. */
export function createWhatsAppRoutes(
  db: AppDatabase,
  options: WhatsAppTestOptions = testOptionsFromEnvironment(),
) {
  const app = new OpenAPIHono<AppBindings>();
  app.use('*', createRequireAuth(db));
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  let nextVerifyAt = 0; // only the configured exact owner can reach this guard
  app.get('/status', async (c) => {
    const user = c.get('user'),
      { effectiveTier } = await resolveEffectiveTierAndBonuses(db, user),
      now = new Date().toISOString();
    const owned = await db.select().from(connections).where(eq(connections.userId, user.id));
    const active = owned.filter(
      (row) => row.status === 'active' && !!row.expiresAt && row.expiresAt > now,
    );
    const [latest] = await db
      .select({ receivedAt: inbox.receivedAt })
      .from(inbox)
      .where(eq(inbox.userId, user.id))
      .orderBy(desc(inbox.receivedAt))
      .limit(1);
    const isOwner = !!options.ownerUserId && options.ownerUserId === user.id;
    const ready =
      isOwner &&
      options.enabled &&
      !!options.receiveReady &&
      missingTestSettings(options).length === 0;
    return c.json({
      provider: 'whatsapp_business',
      state: active.length ? 'test_receive_only' : 'awaiting_setup',
      connected: active.length > 0,
      connectionEnabled: ready,
      sendingEnabled: false,
      schedulingEnabled: false,
      ruleEditingEnabled: false,
      plan: whatsAppPlan(effectiveTier),
      usage: { connectedNumbers: active.length, aiOperationsToday: 0, activeRules: 0 },
      testSetup: {
        userId: user.id,
        operatorPinned: isOwner,
        ready,
        receiveOnly: true,
        callbackPath: '/api/v1/whatsapp/webhook',
        assets: isOwner
          ? { phoneNumberId: options.phoneNumberId ?? null, wabaId: options.wabaId ?? null }
          : null,
        connections: owned.map((row) => ({
          id: row.id,
          phoneNumberId: row.phoneNumberId,
          wabaId: row.wabaId,
          status:
            row.status === 'active' && (!row.expiresAt || row.expiresAt <= now)
              ? 'expired'
              : row.status,
          expiresAt: row.expiresAt,
        })),
        lastEventReceivedAt: latest?.receivedAt ?? null,
      },
      trustedRules: {
        state: 'planned_not_active',
        requiresExplicitUserRequest: true,
        permittedCategories: [...trustedMessageCategories],
        requiresExactSenderAndRecipient: true,
      },
      setupSteps: [
        'Create the Dove Meta developer app and business portfolio.',
        'Configure the WhatsApp use case with test assets.',
        'Pin your exact signed-in Dove user ID in backend runtime settings.',
        'Configure server-side secrets, verified webhooks and retention for the receive-only test.',
        'Approve the exact test assets here; Meta access is verified with read-only API requests.',
        'Complete customer onboarding and messaging safety before enabling any future sending.',
      ],
      notice: active.length
        ? 'Receive-only test authorization. Incoming events are quarantined; no AI replies, outgoing messages, trusted rules or schedules are enabled.'
        : 'Setup required. No WhatsApp test connection is active for this account.',
    });
  });
  app.post('/connect', async (c) => {
    if (!options.enabled || !options.receiveReady || missingTestSettings(options).length)
      throw new AppError(
        503,
        'WHATSAPP_SETUP_REQUIRED',
        'Receive-only test setup is not configured. No connection was created.',
      );
    const user = c.get('user');
    if (user.id !== options.ownerUserId)
      throw new AppError(
        403,
        'WHATSAPP_TEST_OWNER_REQUIRED',
        'This limited test rollout is restricted to the operator-pinned Dove account.',
      );
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      throw new AppError(
        400,
        'WHATSAPP_APPROVAL_REQUIRED',
        'Approve the exact receive-only test assets.',
      );
    }
    const parsed = approval.safeParse(body);
    if (
      !parsed.success ||
      parsed.data.phoneNumberId !== options.phoneNumberId ||
      parsed.data.wabaId !== options.wabaId
    )
      throw new AppError(
        400,
        'WHATSAPP_APPROVAL_REQUIRED',
        'Approve the exact receive-only test assets shown in setup.',
      );
    const { effectiveTier } = await resolveEffectiveTierAndBonuses(db, user);
    if (!whatsAppPlan(effectiveTier).maxBusinessNumbers)
      throw new AppError(
        403,
        'WHATSAPP_UPGRADE_REQUIRED',
        'Your current tier does not include connected WhatsApp Business numbers.',
      );
    if (Date.now() < nextVerifyAt)
      throw new AppError(
        429,
        'WHATSAPP_VERIFICATION_RATE_LIMIT',
        'Wait 30 seconds before verifying again.',
        undefined,
        { 'Retry-After': '30' },
      );
    nextVerifyAt = Date.now() + 30000;
    // Persist an approval generation before the network read. Disconnect rotates
    // it under the same owner lock, so an in-flight verification cannot resurrect
    // a connection revoked while Meta was responding (including across replicas).
    const approvalVersion = randomUUID();
    try {
      await db.transaction(async (tx) => {
        await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update');
        const [existing] = await tx
          .select()
          .from(connections)
          .where(eq(connections.phoneNumberId, options.phoneNumberId!))
          .for('update');
        if (existing && existing.userId !== user.id)
          throw new AppError(
            409,
            'WHATSAPP_ASSET_UNAVAILABLE',
            'This test asset cannot be connected to this account.',
          );
        const active = await tx
          .select({ id: connections.id })
          .from(connections)
          .where(
            and(
              eq(connections.userId, user.id),
              eq(connections.status, 'active'),
              gt(connections.expiresAt, new Date().toISOString()),
            ),
          );
        if (
          !canConnectBusinessNumber(
            effectiveTier,
            active.length - (existing && active.some((row) => row.id === existing.id) ? 1 : 0),
            true,
          ).allowed
        )
          throw new AppError(403, 'WHATSAPP_NUMBER_LIMIT', 'No business-number slot is available.');
        if (existing)
          await tx
            .update(connections)
            .set({ approvalVersion })
            .where(eq(connections.id, existing.id));
        else
          await tx.insert(connections).values({
            id: randomUUID(),
            userId: user.id,
            wabaId: options.wabaId!,
            phoneNumberId: options.phoneNumberId!,
            status: 'disabled',
            approvalVersion,
            createdAt: new Date().toISOString(),
          });
      });
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        503,
        'WHATSAPP_TEST_CONNECTION_FAILED',
        'Test approval could not be saved.',
      );
    }
    const expiresAt = await verifyTestAssetAccess(options);
    try {
      const connection = await db.transaction(async (tx) => {
        // Serialize number allocation per owner and recheck current effective tier.
        const [locked] = await tx.select().from(users).where(eq(users.id, user.id)).for('update');
        if (!locked)
          throw new AppError(403, 'WHATSAPP_TEST_OWNER_REQUIRED', 'Dove account unavailable.');
        const { effectiveTier: currentTier } = await resolveEffectiveTierAndBonuses(
          tx as unknown as AppDatabase,
          { ...user, subscriptionTier: normalizeTier(locked.subscriptionTier) },
        );
        const [existing] = await tx
          .select()
          .from(connections)
          .where(eq(connections.phoneNumberId, options.phoneNumberId!))
          .for('update');
        if (existing && existing.userId !== user.id)
          throw new AppError(
            409,
            'WHATSAPP_ASSET_UNAVAILABLE',
            'This test asset cannot be connected to this account.',
          );
        if (!existing || existing.approvalVersion !== approvalVersion)
          throw new AppError(
            409,
            'WHATSAPP_APPROVAL_REVOKED',
            'This approval was revoked or replaced. Review setup again.',
          );
        if (expiresAt.getTime() <= Date.now())
          throw new AppError(
            403,
            'WHATSAPP_META_TOKEN_EXPIRING',
            'Test authorization expired during setup.',
          );
        const now = new Date().toISOString();
        const rows = await tx
          .select({ id: connections.id })
          .from(connections)
          .where(
            and(
              eq(connections.userId, user.id),
              eq(connections.status, 'active'),
              gt(connections.expiresAt, now),
            ),
          );
        const alreadyActive = !!existing && rows.some((row) => row.id === existing.id);
        const gate = canConnectBusinessNumber(
          currentTier,
          rows.length - (alreadyActive ? 1 : 0),
          true,
        );
        if (!gate.allowed)
          throw new AppError(
            403,
            'WHATSAPP_NUMBER_LIMIT',
            'Your current plan does not have an available business-number slot.',
          );
        const values = {
          userId: user.id,
          wabaId: options.wabaId!,
          phoneNumberId: options.phoneNumberId!,
          status: 'active',
          approvedAt: now,
          expiresAt: expiresAt.toISOString(),
        };
        if (existing) {
          await tx.update(connections).set(values).where(eq(connections.id, existing.id));
          return existing.id;
        }
        const id = randomUUID();
        await tx.insert(connections).values({ id, ...values, createdAt: now });
        return id;
      });
      return c.json({
        connected: true,
        receiveOnly: true,
        connectionId: connection,
        expiresAt: expiresAt.toISOString(),
        sendingEnabled: false,
      });
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        503,
        'WHATSAPP_TEST_CONNECTION_FAILED',
        'Test connection could not be saved. No outgoing action occurred.',
      );
    }
  });
  // Always available to the owning signed-in account regardless of tier/config.
  app.post('/disconnect', async (c) => {
    try {
      await db.transaction(async (tx) => {
        await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, c.get('user').id))
          .for('update');
        await tx
          .update(connections)
          .set({ status: 'revoked', approvalVersion: randomUUID() })
          .where(eq(connections.userId, c.get('user').id));
        await tx.delete(inbox).where(eq(inbox.userId, c.get('user').id));
      });
    } catch {
      throw new AppError(
        503,
        'WHATSAPP_DISCONNECT_FAILED',
        'Disconnect could not be saved. Please retry.',
      );
    }
    return c.json({ connected: false, sendingEnabled: false });
  });
  return app;
}
