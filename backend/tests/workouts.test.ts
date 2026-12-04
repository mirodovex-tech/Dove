import { beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, registerTestUser, request, type TestApp } from './helpers.js';

describe('workouts', () => {
  let app: TestApp;

  beforeEach(async () => {
    ({ app } = await createTestApp());
  });

  it('serves the anatomical body-part guide and exercise encyclopedia', async () => {
    const { token } = await registerTestUser(app);
    const res = await request(app, '/api/v1/workouts/library', { token });

    expect(res.status).toBe(200);
    expect(res.body.bodyParts.length).toBeGreaterThanOrEqual(7);
    expect(res.body.exercises.length).toBeGreaterThanOrEqual(25);

    const hasChest = res.body.bodyParts.some((b: { region: string }) => b.region === 'chest');
    const hasCore = res.body.bodyParts.some((b: { region: string }) => b.region === 'core');
    expect(hasChest).toBe(true);
    expect(hasCore).toBe(true);

    for (const ex of res.body.exercises) {
      expect(ex.musclesTargeted.length).toBeGreaterThan(0);
      expect(ex.instructions.length).toBeGreaterThanOrEqual(2);
      expect(ex.howItHelps.length).toBeGreaterThan(10);
    }
  });

  it('drafts a 7-day exercise schedule, persists it, and logs completion', async () => {
    const { token } = await registerTestUser(app);

    const draftRes = await request(app, '/api/v1/workouts/draft', {
      method: 'POST',
      token,
      body: {
        goal: 'Strength, Core & Mobility',
        fitnessLevel: 'intermediate',
        equipment: 'bodyweight',
        daysPerWeek: 5,
        focusBodyParts: ['chest', 'core'],
        savePlan: true,
        createDailyHabit: true,
      },
    });

    expect(draftRes.status).toBe(200);
    expect(draftRes.body.habitCreated).toBe(true);
    expect(draftRes.body.plan.schedule).toHaveLength(7);

    const activeDays = draftRes.body.plan.schedule.filter(
      (d: { isRestDay: boolean }) => !d.isRestDay,
    );
    expect(activeDays.length).toBe(5);
    expect(activeDays[0].exercises.length).toBeGreaterThanOrEqual(3);

    const planRes = await request(app, '/api/v1/workouts/plan', { token });
    expect(planRes.status).toBe(200);
    expect(planRes.body.plan.id).toBe(draftRes.body.plan.id);

    const completeRes = await request(app, '/api/v1/workouts/complete', {
      method: 'POST',
      token,
      body: {
        planId: draftRes.body.plan.id,
        dayIndex: 0,
        focusTitle: activeDays[0].focusTitle,
        exercisesCompleted: activeDays[0].exercises.length,
        durationSeconds: 720,
      },
    });

    expect(completeRes.status).toBe(200);
    expect(completeRes.body.xpEarned).toBe(2);
    expect(completeRes.body.log.exercisesCompleted).toBe(activeDays[0].exercises.length);
  });
});
