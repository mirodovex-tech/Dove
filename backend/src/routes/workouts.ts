import { randomUUID } from 'node:crypto';
import { OpenAPIHono, createRoute } from '@hono/zod-openapi';
import { and, desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import { habits, workoutLogs, workoutPlans, type WorkoutPlanRow } from '../db/schema.js';
import type { AiClient } from '../integrations/ai/types.js';
import {
  BODY_PARTS_STUDY_GUIDE,
  WORKOUT_ENCYCLOPEDIA,
  draftWorkoutSchedule,
} from '../integrations/ai/workouts.js';
import { createRequireAuth } from '../middleware/auth.js';
import { errorResponse, jsonContent } from '../openapi.js';
import {
  completeWorkoutRequestSchema,
  completeWorkoutResponseSchema,
  draftWorkoutRequestSchema,
  draftWorkoutResponseSchema,
  workoutLibraryResponseSchema,
  workoutPlanResponseSchema,
  type WorkoutDay,
  type WorkoutPlan,
} from '../schemas/workouts.js';
import { toScheduleColumns } from '../services/habits.js';
import { assertCanCreateHabits, normalizeTier } from '../lib/subscriptions.js';
import { todayInTimezone } from '../lib/dates.js';
import { awardTokens } from '../lib/dove-tokens.js';
import { notFound } from '../lib/errors.js';
import type { AppBindings } from '../types.js';

const TAGS = ['Workouts'];

const libraryRoute = createRoute({
  method: 'get',
  path: '/library',
  tags: TAGS,
  summary: 'Study all workouts and body parts',
  description:
    'Returns the complete anatomical study guide (muscle groups, roles, recovery) and exercise encyclopedia with form instructions.',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Body parts & exercise encyclopedia',
      ...jsonContent(workoutLibraryResponseSchema),
    },
    401: errorResponse('Missing, invalid or expired credentials'),
  },
});

const guidesAliasRoute = createRoute({
  method: 'get',
  path: '/guides',
  tags: TAGS,
  summary: 'Alias for workout study guides & exercise library',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Body parts & exercise encyclopedia',
      ...jsonContent(workoutLibraryResponseSchema),
    },
    401: errorResponse('Missing, invalid or expired credentials'),
  },
});

const getPlanRoute = createRoute({
  method: 'get',
  path: '/plan',
  tags: TAGS,
  summary: 'Get active workout schedule',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Active weekly workout plan and recent completed workouts',
      ...jsonContent(workoutPlanResponseSchema),
    },
    401: errorResponse('Missing, invalid or expired credentials'),
  },
});

const draftPlanRoute = createRoute({
  method: 'post',
  path: '/draft',
  tags: TAGS,
  summary: 'Draft a daily workout schedule with AI',
  description:
    'Uses Dove’s workout & body-part study guide to draft a 7-day exercise schedule with target muscles, timed/rep exercises, and step-by-step instructions.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(draftWorkoutRequestSchema) } },
  responses: {
    200: {
      description: 'Drafted weekly workout schedule',
      ...jsonContent(draftWorkoutResponseSchema),
    },
    401: errorResponse('Missing, invalid or expired credentials'),
  },
});

const completeWorkoutRoute = createRoute({
  method: 'post',
  path: '/complete',
  tags: TAGS,
  summary: 'Log a completed guided workout session',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(completeWorkoutRequestSchema) } },
  responses: {
    200: {
      description: 'Workout completion recorded',
      ...jsonContent(completeWorkoutResponseSchema),
    },
    401: errorResponse('Missing, invalid or expired credentials'),
  },
});

function toWorkoutPlan(row: WorkoutPlanRow): WorkoutPlan {
  let schedule: WorkoutDay[] = [];
  try {
    schedule = JSON.parse(row.scheduleJson) as WorkoutDay[];
  } catch {
    schedule = [];
  }
  return {
    id: row.id,
    title: row.title,
    goal: row.goal,
    fitnessLevel: row.fitnessLevel as WorkoutPlan['fitnessLevel'],
    equipment: row.equipment as WorkoutPlan['equipment'],
    daysPerWeek: row.daysPerWeek,
    schedule,
    coachNotes: row.coachNotes,
    active: row.active,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function createWorkoutRoutes(db: AppDatabase, ai: AiClient | null) {
  const router = new OpenAPIHono<AppBindings>();
  router.use('*', createRequireAuth(db));

  router.openapi(libraryRoute, (c) => {
    c.header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    return c.json(
      {
        bodyParts: BODY_PARTS_STUDY_GUIDE,
        exercises: WORKOUT_ENCYCLOPEDIA,
      },
      200,
    );
  });

  router.openapi(guidesAliasRoute, (c) => {
    c.header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    return c.json(
      {
        bodyParts: BODY_PARTS_STUDY_GUIDE,
        exercises: WORKOUT_ENCYCLOPEDIA,
      },
      200,
    );
  });

  router.openapi(getPlanRoute, async (c) => {
    const user = c.get('user');
    const [activeRow] = await db
      .select()
      .from(workoutPlans)
      .where(and(eq(workoutPlans.userId, user.id), eq(workoutPlans.active, true)))
      .orderBy(desc(workoutPlans.updatedAt))
      .limit(1);

    const logs = await db
      .select()
      .from(workoutLogs)
      .where(eq(workoutLogs.userId, user.id))
      .orderBy(desc(workoutLogs.completedAt))
      .limit(14);

    return c.json(
      {
        plan: activeRow ? toWorkoutPlan(activeRow) : null,
        recentLogs: logs.map((l) => ({
          id: l.id,
          planId: l.planId,
          dayIndex: l.dayIndex,
          focusTitle: l.focusTitle,
          exercisesCompleted: l.exercisesCompleted,
          durationSeconds: l.durationSeconds,
          xpEarned: l.xpEarned,
          completedAt: l.completedAt,
        })),
      },
      200,
    );
  });

  router.openapi(draftPlanRoute, async (c) => {
    const user = c.get('user');
    const body = c.req.valid('json');
    const drafted = await draftWorkoutSchedule({
      ai,
      user,
      input: {
        goal: body.goal,
        fitnessLevel: body.fitnessLevel,
        equipment: body.equipment,
        daysPerWeek: body.daysPerWeek,
        focusBodyParts: body.focusBodyParts,
      },
    });

    const now = new Date().toISOString();
    const planId = randomUUID();
    const row: WorkoutPlanRow = {
      id: planId,
      userId: user.id,
      title: drafted.title,
      goal: body.goal,
      fitnessLevel: body.fitnessLevel,
      equipment: body.equipment,
      daysPerWeek: body.daysPerWeek,
      scheduleJson: JSON.stringify(drafted.schedule),
      coachNotes: drafted.coachNotes,
      active: true,
      createdAt: now,
      updatedAt: now,
    };

    if (body.savePlan) {
      await db
        .update(workoutPlans)
        .set({ active: false, updatedAt: now })
        .where(and(eq(workoutPlans.userId, user.id), eq(workoutPlans.active, true)));
      await db.insert(workoutPlans).values(row);
    }

    let habitCreated = false;
    if (body.createDailyHabit) {
      await assertCanCreateHabits(db, user, 1);
      // Convert active workout days to Sunday=0..Saturday=6 daysOfWeek (dayIndex 0=Mon..6=Sun)
      const activeDays = drafted.schedule
        .filter((d) => !d.isRestDay)
        .map((d) => (d.dayIndex + 1) % 7);
      const scheduleCols = toScheduleColumns(
        activeDays.length === 7
          ? { type: 'daily' }
          : { type: 'specific_days', daysOfWeek: activeDays },
      );
      await db.insert(habits).values({
        id: randomUUID(),
        userId: user.id,
        name: 'Guided Daily Workout',
        description: `${drafted.title}. Open Workouts or press Start Workout for voice-coached countdown & rep tracking.`,
        color: '#5E6AD2',
        icon: '💪',
        ...scheduleCols,
        startTime: user.wakeTime ? '07:30' : '08:00',
        durationMinutes: 25,
        timeOfDay: 'morning',
        energyLevel: 'deep',
        minimumLabel: '10-minute mobility & core',
        createdAt: now,
        updatedAt: now,
      });
      habitCreated = true;
    }

    return c.json(
      {
        plan: toWorkoutPlan(row),
        generatedBy: drafted.generatedBy,
        habitCreated,
      },
      200,
    );
  });

  router.openapi(completeWorkoutRoute, async (c) => {
    const user = c.get('user');
    const body = c.req.valid('json');
    if (body.planId) {
      const [ownedPlan] = await db
        .select({ id: workoutPlans.id })
        .from(workoutPlans)
        .where(and(eq(workoutPlans.id, body.planId), eq(workoutPlans.userId, user.id)))
        .limit(1);
      if (!ownedPlan) {
        throw notFound('Workout plan not found', 'WORKOUT_PLAN_NOT_FOUND');
      }
    }
    const now = new Date().toISOString();
    const xpEarned = 2;
    const entry = {
      id: randomUUID(),
      userId: user.id,
      planId: body.planId ?? null,
      dayIndex: body.dayIndex,
      focusTitle: body.focusTitle,
      exercisesCompleted: body.exercisesCompleted,
      durationSeconds: body.durationSeconds,
      xpEarned,
      completedAt: now,
    };
    await db.insert(workoutLogs).values(entry);
    await awardTokens(db, {
      userId: user.id,
      tier: normalizeTier(user.subscriptionTier),
      timezone: user.timezone,
      tokens: 1,
      source: 'workout_complete',
      idempotencyKey: `workout:${todayInTimezone(user.timezone)}`,
      description: `Completed guided workout "${body.focusTitle}"`,
      metadata: { dayIndex: body.dayIndex, exercisesCompleted: body.exercisesCompleted },
    });
    return c.json({ log: entry, xpEarned }, 200);
  });

  return router;
}
