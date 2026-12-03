import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { OpenAPIHono, createRoute } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import { habits, users, type HabitRow } from '../db/schema.js';
import { generateDreamSchedule } from '../integrations/ai/onboarding.js';
import type { AiClient } from '../integrations/ai/types.js';
import { todayInTimezone } from '../lib/dates.js';
import { countActiveHabits, getPlan } from '../lib/subscriptions.js';
import { createRequireAuth } from '../middleware/auth.js';
import { commonErrors, jsonContent } from '../openapi.js';
import { createHabitSchema } from '../schemas/habits.js';
import {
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

export function createOnboardingRoutes({
  db,
  ai,
  costTracker,
}: {
  db: AppDatabase;
  ai: AiClient | null;
  costTracker?: { isMonthlyBudgetDowngraded(): boolean };
}) {
  const app = new OpenAPIHono<AppBindings>();
  app.use('*', createRequireAuth(db));

  app.openapi(getOnboardingRoute, (c) => {
    const authUser = c.get('user');
    const row = db.select().from(users).where(eq(users.id, authUser.id)).get();

    return c.json(
      {
        gender: row?.gender ?? null,
        age: row?.age ?? null,
        educationLevel: row?.educationLevel ?? null,
        interestedSkills: row?.interestedSkills ?? [],
        dreamsText: row?.dreamsText ?? null,
        onboardingPlanNote: row?.onboardingPlanNote ?? null,
        onboardingCompleted: Boolean(row?.onboardingCompleted),
      },
      200,
    );
  });

  app.openapi(completeOnboardingRoute, async (c) => {
    const authUser = c.get('user');
    const body = c.req.valid('json');
    const firstName = authUser.name.trim().split(/\s+/)[0] || null;

    const plan = getPlan(authUser.subscriptionTier);
    const activeCount = countActiveHabits(db, authUser.id);
    const availableSlots =
      plan.limits.maxActiveHabits === null
        ? 4
        : Math.max(0, plan.limits.maxActiveHabits - activeCount);
    const targetActivities = Math.min(4, availableSlots);

    const schedule = await generateDreamSchedule({
      ai,
      profile: {
        firstName,
        gender: body.gender,
        age: body.age,
        educationLevel: body.educationLevel,
        interestedSkills: body.interestedSkills,
        dreamsText: body.dreamsText,
      },
      maxActivities: targetActivities,
      tier: authUser.subscriptionTier,
      userId: authUser.id,
      isBudgetDowngraded: costTracker?.isMonthlyBudgetDowngraded() ?? false,
    });

    const now = new Date().toISOString();
    const today = todayInTimezone(authUser.timezone);

    const { updatedUser, insertedHabits } = db.transaction(() => {
      const updated = db
        .update(users)
        .set({
          gender: body.gender,
          age: body.age,
          educationLevel: body.educationLevel,
          interestedSkills: body.interestedSkills,
          dreamsText: body.dreamsText,
          onboardingPlanNote: schedule.strategyNote,
          onboardingCompleted: true,
          updatedAt: now,
        })
        .where(eq(users.id, authUser.id))
        .returning()
        .get();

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
        db.insert(habits).values(row).run();
        inserted.push(row);
      }

      return { updatedUser: updated, insertedHabits: inserted };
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
        },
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
