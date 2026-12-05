import { z } from '@hono/zod-openapi';
import { sanitizeText } from '../lib/sanitize.js';

export const bodyRegionSchema = z.enum([
  'chest',
  'back',
  'shoulders',
  'arms',
  'core',
  'legs',
  'cardio_mobility',
]);

export type BodyRegion = z.infer<typeof bodyRegionSchema>;

export const exerciseDifficultySchema = z.enum(['beginner', 'intermediate', 'advanced']);
export const exerciseEquipmentSchema = z.enum(['bodyweight', 'dumbbells', 'bands', 'gym']);
export const exerciseTypeSchema = z.enum(['reps', 'timed']);

export const workoutExerciseSchema = z.object({
  id: z.string(),
  name: z.string(),
  bodyRegion: bodyRegionSchema,
  bodyPartLabel: z.string(),
  musclesTargeted: z.array(z.string()),
  howItHelps: z.string(),
  type: exerciseTypeSchema,
  sets: z.number().int().min(1).max(10),
  reps: z.number().int().min(1).max(100).nullable(),
  durationSeconds: z.number().int().min(5).max(600).nullable(),
  restSeconds: z.number().int().min(5).max(180),
  difficulty: exerciseDifficultySchema,
  equipment: exerciseEquipmentSchema,
  instructions: z.array(z.string()).min(2),
  breathingCue: z.string(),
  commonMistake: z.string(),
});

export type WorkoutExercise = z.infer<typeof workoutExerciseSchema>;

export const bodyPartGuideSchema = z.object({
  region: bodyRegionSchema,
  label: z.string(),
  keyMuscles: z.array(z.string()),
  roleInBody: z.string(),
  trainingPrinciples: z.string(),
  recoveryHours: z.number().int(),
});

export type BodyPartGuide = z.infer<typeof bodyPartGuideSchema>;

export const workoutDaySchema = z.object({
  dayIndex: z.number().int().min(0).max(6),
  dayLabel: z.string(),
  isRestDay: z.boolean(),
  focusTitle: z.string(),
  targetBodyParts: z.array(z.string()),
  estimatedMinutes: z.number().int().min(0).max(180),
  warmupTip: z.string(),
  cooldownTip: z.string(),
  exercises: z.array(workoutExerciseSchema),
});

export type WorkoutDay = z.infer<typeof workoutDaySchema>;

export const workoutPlanSchema = z.object({
  id: z.string(),
  title: z.string(),
  goal: z.string(),
  fitnessLevel: exerciseDifficultySchema,
  equipment: exerciseEquipmentSchema,
  daysPerWeek: z.number().int().min(1).max(7),
  schedule: z.array(workoutDaySchema).length(7),
  coachNotes: z.string(),
  active: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type WorkoutPlan = z.infer<typeof workoutPlanSchema>;

export const workoutLogSchema = z.object({
  id: z.string(),
  planId: z.string().nullable(),
  dayIndex: z.number().int().min(0).max(6),
  focusTitle: z.string(),
  exercisesCompleted: z.number().int().min(0),
  durationSeconds: z.number().int().min(0),
  xpEarned: z.number().int().min(0),
  completedAt: z.string(),
});

export const workoutLibraryResponseSchema = z.object({
  bodyParts: z.array(bodyPartGuideSchema),
  exercises: z.array(workoutExerciseSchema),
});

export const workoutPlanResponseSchema = z.object({
  plan: workoutPlanSchema.nullable(),
  recentLogs: z.array(workoutLogSchema),
});

export const draftWorkoutRequestSchema = z.object({
  goal: z
    .string()
    .trim()
    .transform(sanitizeText)
    .pipe(z.string().min(2).max(120))
    .default('Full-Body Strength & Fitness')
    .openapi({ example: 'Build upper body strength and core stability' }),
  fitnessLevel: exerciseDifficultySchema.default('beginner'),
  equipment: exerciseEquipmentSchema.default('bodyweight'),
  daysPerWeek: z.number().int().min(3).max(7).default(5),
  focusBodyParts: z.array(bodyRegionSchema).max(7).optional(),
  savePlan: z.boolean().default(true),
  createDailyHabit: z.boolean().default(false),
});

export const draftWorkoutResponseSchema = z.object({
  plan: workoutPlanSchema,
  generatedBy: z.enum(['ai', 'encyclopedia_engine']),
  habitCreated: z.boolean(),
});

export const completeWorkoutRequestSchema = z.object({
  planId: z.string().nullable().optional(),
  dayIndex: z.number().int().min(0).max(6),
  focusTitle: z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(120)),
  exercisesCompleted: z.number().int().min(1).max(50),
  durationSeconds: z.number().int().min(1).max(14400),
});

export const completeWorkoutResponseSchema = z.object({
  log: workoutLogSchema,
  xpEarned: z.number().int(),
});
