import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { OpenAPIHono, createRoute } from '@hono/zod-openapi';
import { config } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { habits, users, type HabitRow } from '../db/schema.js';
import { analyzeDreamSpecificity, generateDreamSchedule } from '../integrations/ai/onboarding.js';
import type { AiClient } from '../integrations/ai/types.js';
import { todayInTimezone } from '../lib/dates.js';
import { awardTokens } from '../lib/dove-tokens.js';
import {
  allocateIntelligentTier,
  countActiveHabits,
  getPlan,
  getThinkingPowerForTier,
  normalizeMode,
  normalizeTier,
} from '../lib/subscriptions.js';
import { createRequireAuth } from '../middleware/auth.js';
import { commonErrors, jsonContent } from '../openapi.js';
import { createHabitSchema } from '../schemas/habits.js';
import {
  dreamAnalysisRequestSchema,
  dreamAnalysisResponseSchema,
  onboardingProfileSchema,
  onboardingRequestSchema,
  onboardingResponseSchema,
} from '../schemas/onboarding.js';
import { buildStats, toHabitResponse, toScheduleColumns } from '../services/habits.js';
import type { AppBindings } from '../types.js';
import { toPublicUser } from './auth.js';

const TAGS = ['Onboarding'];

const getOnboardingRoute = createRoute({
  method: 'get',
  path: '/',
  tags: TAGS,
  summary: 'Get saved onboarding profile and dreams',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Saved onboarding profile',
      ...jsonContent(onboardingProfileSchema),
    },
    ...commonErrors,
  },
});

const completeOnboardingRoute = createRoute({
  method: 'post',
  path: '/',
  tags: TAGS,
  summary: 'Save onboarding answers & generate daily schedule',
  description:
    'Registers gender, age, education level, interested skills, and spoken/written dreams, then generates personalized daily activities to tick off.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(onboardingRequestSchema) } },
  responses: {
    200: {
      description: 'Profile saved and personalized daily schedule created',
      ...jsonContent(onboardingResponseSchema),
    },
    ...commonErrors,
  },
});

const analyzeDreamRoute = createRoute({
  method: 'post',
  path: '/analyze-dream',
  tags: TAGS,
  summary: 'Critically analyze dream specificity and generate clarifying questions',
  description:
    'Evaluates whether the stated dream is specific and schedulable, returns warm voice praise + schedule transition script, and generates clarifying questions.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(dreamAnalysisRequestSchema) } },
  responses: {
    200: {
      description: 'Dream specificity critique, voice script, and clarifying questions',
      ...jsonContent(dreamAnalysisResponseSchema),
    },
    ...commonErrors,
  },
});

export function createOnboardingRoutes({
  db,
  ai,
  costTracker,
}: {
  db: AppDatabase;
  ai: AiClient | null;
  costTracker?: { isMonthlyBudgetDowngraded(): Promise<boolean> };
}) {
  const app = new OpenAPIHono<AppBindings>();
  app.use('*', createRequireAuth(db));

  app.openapi(getOnboardingRoute, async (c) => {
    const authUser = c.get('user');
    const [row] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);

    return c.json(
      {
        gender: row?.gender ?? null,
        age: row?.age ?? null,
        educationLevel: row?.educationLevel ?? null,
        interestedSkills: row?.interestedSkills ?? [],
        dreamsText: row?.dreamsText ?? null,
        onboardingPlanNote: row?.onboardingPlanNote ?? null,
        onboardingCompleted: Boolean(row?.onboardingCompleted),
        primaryMode: normalizeMode(row?.primaryMode),
        useCases: row?.useCasesJson ?? [],
        tierAllocationReason: row?.tierAllocationReason ?? null,
      },
      200,
    );
  });

  app.openapi(analyzeDreamRoute, async (c) => {
    const authUser = c.get('user');
    const body = c.req.valid('json');
    const firstName = authUser.name.trim().split(/\s+/)[0] || null;
    const analysis = await analyzeDreamSpecificity({
      ai,
      firstName,
      dreamsText: body.dreamsText,
      gender: body.gender,
      age: body.age,
      educationLevel: body.educationLevel,
      interestedSkills: body.interestedSkills,
      country: body.country,
      language: body.language,
      clarifications: body.clarifications,
      tier: normalizeTier(authUser.subscriptionTier),
      userId: authUser.id,
    });
    return c.json(analysis, 200);
  });

  app.openapi(completeOnboardingRoute, async (c) => {
    const authUser = c.get('user');
    const body = c.req.valid('json');
    const firstName = authUser.name.trim().split(/\s+/)[0] || null;

    const resolvedMode = normalizeMode(body.primaryMode ?? authUser.primaryMode);
    const resolvedUseCases = body.useCases ?? authUser.useCases ?? [];
    const shouldAllocateTier =
      body.primaryMode !== undefined || body.useCases !== undefined || authUser.useCases.length > 0;

    const allocation = shouldAllocateTier
      ? allocateIntelligentTier({
          primaryMode: resolvedMode,
          useCases: resolvedUseCases,
          dreamsText: body.dreamsText,
        })
      : {
          tier: normalizeTier(authUser.subscriptionTier),
          thinkingPower: getThinkingPowerForTier(normalizeTier(authUser.subscriptionTier)).label,
          reason:
            authUser.tierAllocationReason ??
            'Starter tier preserved for standard onboarding profile.',
        };

    const gender = body.gender ?? 'Prefer not to say';
    const age = body.age ?? 26;
    const educationLevel = body.educationLevel ?? 'Self-Taught / Lifelong Learner';
    const interestedSkills =
      body.interestedSkills && body.interestedSkills.length > 0
        ? body.interestedSkills
        : resolvedUseCases.length > 0
          ? resolvedUseCases.map((u) => u.replace(/_/g, ' '))
          : ['Productivity & Habits'];

    const plan = getPlan(allocation.tier, resolvedMode);
    const activeCount = await countActiveHabits(db, authUser.id);
    const availableSlots =
      plan.limits.maxActiveHabits === null
        ? 5
        : Math.max(0, plan.limits.maxActiveHabits - activeCount);
    const targetActivities = Math.min(5, availableSlots);

    const enrichedDreamText =
      body.clarifications && body.clarifications.length > 0
        ? `${body.dreamsText} (${body.clarifications.map((q) => `${q.question} -> ${q.answer}`).join('; ')})`
        : body.dreamsText;

    const schedule = await generateDreamSchedule({
      ai,
      profile: {
        firstName,
        gender,
        age,
        educationLevel,
        interestedSkills,
        dreamsText: enrichedDreamText,
        clarifications: body.clarifications,
      },
      maxActivities: targetActivities,
      tier: allocation.tier,
      userId: authUser.id,
      isBudgetDowngraded: costTracker ? await costTracker.isMonthlyBudgetDowngraded() : false,
    });

    const now = new Date().toISOString();
    const today = todayInTimezone(authUser.timezone);

    const { updatedUser, insertedHabits } = await db.transaction(async (tx) => {
      // Strict production guard: do not auto-grant unpaid Plus/Business tiers in production;
      // retain the user's verified tier while saving the intelligent recommendation reason.
      const effectiveTier = config.isProduction
        ? normalizeTier(authUser.subscriptionTier)
        : allocation.tier;

      const [updated] = await tx
        .update(users)
        .set({
          gender,
          age,
          educationLevel,
          interestedSkills,
          dreamsText: enrichedDreamText,
          primaryMode: resolvedMode,
          useCasesJson: resolvedUseCases,
          subscriptionTier: effectiveTier,
          subscriptionUpdatedAt: now,
          tierAllocationReason: allocation.reason,
          onboardingPlanNote: schedule.strategyNote,
          onboardingCompleted: true,
          updatedAt: now,
        })
        .where(eq(users.id, authUser.id))
        .returning();

      const inserted: HabitRow[] = [];
      for (const proposal of schedule.activities) {
        const parsed = createHabitSchema.safeParse({
          name: proposal.name,
          description: proposal.description ?? undefined,
          icon: proposal.icon ?? undefined,
          color: proposal.color ?? undefined,
          schedule: proposal.schedule,
        });
        if (!parsed.success) continue;

        const row: HabitRow = {
          id: randomUUID(),
          userId: authUser.id,
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          color: parsed.data.color ?? null,
          icon: parsed.data.icon ?? null,
          ...toScheduleColumns(parsed.data.schedule),
          startDate: null,
          endDate: null,
          startTime: proposal.startTime ?? null,
          durationMinutes: proposal.durationMinutes ?? null,
          timeOfDay: proposal.timeOfDay ?? null,
          energyLevel: proposal.energyLevel ?? null,
          stackedAfterHabitId: null,
          targetValue: proposal.targetValue ?? null,
          targetUnit: proposal.targetUnit ?? null,
          minimumLabel: proposal.minimumLabel ?? null,
          reminderTime: parsed.data.reminderTime ?? null,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        await tx.insert(habits).values(row);
        inserted.push(row);
      }

      return { updatedUser: updated, insertedHabits: inserted };
    });

    // Award +20 Dream Builder tokens on first Dream Schedule completion (idempotent)
    await awardTokens(db, {
      userId: authUser.id,
      tier: allocation.tier,
      timezone: updatedUser.timezone,
      tokens: 20,
      xp:
        150 *
        (allocation.tier === 'ultra'
          ? 5
          : allocation.tier === 'plus'
            ? 3
            : allocation.tier === 'mid'
              ? 2
              : 1),
      source: 'dream_milestone',
      idempotencyKey: 'dream_onboarding:v1',
      description: 'Dream blueprint & daily schedule launched!',
      metadata: { allocatedTier: allocation.tier },
    });

    return c.json(
      {
        user: toPublicUser(updatedUser),
        profile: {
          gender: updatedUser.gender ?? null,
          age: updatedUser.age ?? null,
          educationLevel: updatedUser.educationLevel ?? null,
          interestedSkills: updatedUser.interestedSkills ?? [],
          dreamsText: updatedUser.dreamsText ?? null,
          onboardingPlanNote: updatedUser.onboardingPlanNote ?? null,
          onboardingCompleted: Boolean(updatedUser.onboardingCompleted),
          primaryMode: normalizeMode(updatedUser.primaryMode),
          useCases: updatedUser.useCasesJson ?? [],
          tierAllocationReason: updatedUser.tierAllocationReason ?? null,
        },
        allocatedTier: allocation.tier,
        thinkingPower: allocation.thinkingPower,
        tierAllocationReason: allocation.reason,
        strategyNote: schedule.strategyNote,
        generatedBy: schedule.generatedBy,
        warning: schedule.warning,
        habits: insertedHabits.map((row) => ({
          ...toHabitResponse(row),
          stats: buildStats(row, [], today, authUser),
        })),
      },
      200,
    );
  });

  return app;
}
