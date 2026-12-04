import type {
  BodyPartGuide,
  BodyRegion,
  DraftWorkoutRequest,
  ExerciseDifficulty,
  ExerciseEquipment,
  WorkoutDay,
  WorkoutExercise,
  WorkoutPlan,
} from './types';

export const BODY_PART_GUIDES: BodyPartGuide[] = [
  {
    region: 'chest',
    label: 'Chest (Pectorals)',
    keyMuscles: ['Pectoralis Major', 'Pectoralis Minor', 'Anterior Deltoids', 'Serratus Anterior'],
    roleInBody:
      'Powers horizontal pushing movements, stabilizes the shoulder joint, and supports healthy upper-torso posture.',
    trainingPrinciples:
      'Combine flat, incline, and decline pushing angles with full scapular control; allow 48h recovery between heavy sessions.',
    recoveryHours: 48,
  },
  {
    region: 'back',
    label: 'Back & Posture',
    keyMuscles: ['Latissimus Dorsi', 'Rhomboids', 'Middle & Lower Traps', 'Erector Spinae'],
    roleInBody:
      'Pulls shoulders back against desk slouch, protects the spine, and drives pulling strength.',
    trainingPrinciples:
      'Squeeze shoulder blades together at peak contraction and balance chest push days with equal back pulling volume.',
    recoveryHours: 48,
  },
  {
    region: 'shoulders',
    label: 'Shoulders (Deltoids)',
    keyMuscles: ['Anterior Deltoid', 'Lateral Deltoid', 'Posterior Deltoid', 'Rotator Cuff'],
    roleInBody:
      'Enables overhead reaching, arm rotation, and joint stability across every upper-body movement.',
    trainingPrinciples:
      'Train all three deltoid heads—pressing overhead for front/side delts and raising laterally for shoulder balance.',
    recoveryHours: 48,
  },
  {
    region: 'arms',
    label: 'Arms (Biceps & Triceps)',
    keyMuscles: ['Triceps Brachii', 'Biceps Brachii', 'Brachialis', 'Forearm Flexors'],
    roleInBody:
      'Triceps power push lockouts; biceps and forearms control elbow flexion and grip endurance.',
    trainingPrinciples:
      'Use full range of motion without swinging; pair close-grip pushing for triceps with controlled pulls/curls for biceps.',
    recoveryHours: 36,
  },
  {
    region: 'core',
    label: 'Core & Abs',
    keyMuscles: ['Rectus Abdominis', 'Obliques', 'Transverse Abdominis', 'Multifidus'],
    roleInBody:
      'Acts as the spine’s anti-rotation corset, transferring force cleanly between legs and upper body.',
    trainingPrinciples:
      'Blend timed anti-extension holds (planks) with controlled rotational/flexion drills while keeping ribs tucked.',
    recoveryHours: 24,
  },
  {
    region: 'legs',
    label: 'Legs & Glutes',
    keyMuscles: ['Quadriceps', 'Gluteus Maximus & Medius', 'Hamstrings', 'Calves'],
    roleInBody:
      'The body’s largest metabolic engine—supports walking, running, jumping, knee health, and lower-back protection.',
    trainingPrinciples:
      'Pair knee-dominant squats/lunges with hip-hinge glute/hamstring drills and single-leg balance work.',
    recoveryHours: 48,
  },
  {
    region: 'cardio_mobility',
    label: 'Heart, Conditioning & Mobility',
    keyMuscles: ['Cardiovascular System', 'Hip Flexors', 'Thoracic Spine', 'Full-Body Stabilizers'],
    roleInBody:
      'Improves VO2 max, circulation, joint range of motion, and recovery speed between strength sets.',
    trainingPrinciples:
      'Mix brisk timed conditioning intervals with controlled dynamic mobility flows on recovery days.',
    recoveryHours: 24,
  },
];

export const LOCAL_WORKOUT_EXERCISES: WorkoutExercise[] = [
  {
    id: 'push-ups',
    name: 'Standard Push-Ups',
    bodyRegion: 'chest',
    bodyPartLabel: 'Chest, Front Shoulders & Triceps',
    musclesTargeted: ['Pectoralis Major', 'Anterior Deltoids', 'Triceps Brachii'],
    howItHelps: 'Builds chest pushing strength and total-body plank stability.',
    type: 'reps',
    sets: 3,
    reps: 12,
    durationSeconds: null,
    restSeconds: 30,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Place hands slightly wider than shoulder-width apart with arms locked.',
      'Brace abs and glutes so your body forms one straight line.',
      'Lower chest until elbows bend to ~90 degrees at a 45-degree angle.',
      'Press powerfully through palms back to straight arms.',
    ],
    breathingCue: 'Inhale lowering down, exhale pressing up.',
    commonMistake: 'Letting hips sag or flaring elbows out to 90 degrees.',
  },
  {
    id: 'superman-hold',
    name: 'Superman Back Extension Hold',
    bodyRegion: 'back',
    bodyPartLabel: 'Lower Back, Glutes & Posture',
    musclesTargeted: ['Erector Spinae', 'Gluteus Maximus', 'Posterior Deltoids'],
    howItHelps: 'Strengthens spinal extensors to counteract sitting and protect the lower back.',
    type: 'timed',
    sets: 3,
    reps: null,
    durationSeconds: 30,
    restSeconds: 20,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Lie face down with arms extended straight ahead and legs straight.',
      'Look straight down at the floor to keep your neck neutral.',
      'Lift chest, arms, and thighs off the mat by squeezing glutes and back.',
      'Hold steady and breathe calmly until the timer hits zero.',
    ],
    breathingCue: 'Steady belly breaths throughout the hold.',
    commonMistake: 'Craning the neck upward instead of looking down.',
  },
  {
    id: 'pike-push-ups',
    name: 'Pike Shoulder Push-Ups',
    bodyRegion: 'shoulders',
    bodyPartLabel: 'Shoulders & Upper Triceps',
    musclesTargeted: ['Anterior Deltoids', 'Lateral Deltoids', 'Triceps'],
    howItHelps: 'Builds overhead shoulder strength using only bodyweight.',
    type: 'reps',
    sets: 3,
    reps: 10,
    durationSeconds: null,
    restSeconds: 35,
    difficulty: 'intermediate',
    equipment: 'bodyweight',
    instructions: [
      'Start in an inverted V pike with hips high and hands shoulder-width apart.',
      'Bend elbows back to lower the top of your head toward a spot ahead of your hands.',
      'Keep hips lifted high throughout the movement.',
      'Press forcefully back up into pike.',
    ],
    breathingCue: 'Inhale lowering head, exhale pressing overhead.',
    commonMistake: 'Dropping hips down into a flat plank.',
  },
  {
    id: 'tricep-bench-dips',
    name: 'Chair / Bench Tricep Dips',
    bodyRegion: 'arms',
    bodyPartLabel: 'Triceps & Front Shoulders',
    musclesTargeted: ['Triceps Brachii', 'Anterior Deltoids'],
    howItHelps: 'Tones and strengthens the back of the upper arms.',
    type: 'reps',
    sets: 3,
    reps: 12,
    durationSeconds: null,
    restSeconds: 30,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Grip the edge of a sturdy chair beside your hips.',
      'Slide hips just off the edge with knees bent or straight.',
      'Lower straight down until elbows hit 90 degrees.',
      'Press through palms to lock out triceps at the top.',
    ],
    breathingCue: 'Inhale going down, exhale pressing up.',
    commonMistake: 'Sliding too far forward from the chair.',
  },
  {
    id: 'forearm-plank',
    name: 'Forearm Plank Hold',
    bodyRegion: 'core',
    bodyPartLabel: 'Deep Core, Abs & Lower Back',
    musclesTargeted: ['Transverse Abdominis', 'Rectus Abdominis', 'Obliques'],
    howItHelps: 'Tightens deep inner core stabilizers to protect the spine.',
    type: 'timed',
    sets: 3,
    reps: null,
    durationSeconds: 35,
    restSeconds: 20,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Rest on forearms with elbows directly under shoulders.',
      'Squeeze quads, glutes, and abs into one rigid straight line.',
      'Hold without letting hips sag or pike upward.',
    ],
    breathingCue: 'Steady nose-and-mouth breaths—never hold your breath.',
    commonMistake: 'Dropping hips toward the floor.',
  },
  {
    id: 'mountain-climbers',
    name: 'Fast Mountain Climbers',
    bodyRegion: 'core',
    bodyPartLabel: 'Core, Shoulders & Cardio',
    musclesTargeted: ['Rectus Abdominis', 'Hip Flexors', 'Shoulders'],
    howItHelps: 'Spikes heart rate while challenging core bracing.',
    type: 'timed',
    sets: 3,
    reps: null,
    durationSeconds: 30,
    restSeconds: 25,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Start in a crisp high plank with hands under shoulders.',
      'Drive one knee toward your chest without bouncing hips.',
      'Switch legs rapidly in a steady sprint until the timer ends.',
    ],
    breathingCue: 'Quick rhythmic exhales matching knee drives.',
    commonMistake: 'Piking hips high in the air.',
  },
  {
    id: 'bodyweight-squats',
    name: 'Bodyweight Squats',
    bodyRegion: 'legs',
    bodyPartLabel: 'Quads, Glutes & Core',
    musclesTargeted: ['Quadriceps', 'Gluteus Maximus', 'Core'],
    howItHelps: 'Builds lower-body strength, knee stability, and hip mobility.',
    type: 'reps',
    sets: 3,
    reps: 15,
    durationSeconds: null,
    restSeconds: 30,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Stand shoulder-width apart with toes slightly turned out.',
      'Keep chest lifted and sit hips back and down until thighs are parallel.',
      'Drive through mid-foot and heels to stand tall and squeeze glutes.',
    ],
    breathingCue: 'Inhale sitting down, exhale driving up.',
    commonMistake: 'Letting knees cave inward or heels lift.',
  },
  {
    id: 'glute-bridges',
    name: 'Glute Bridges',
    bodyRegion: 'legs',
    bodyPartLabel: 'Glutes & Hamstrings',
    musclesTargeted: ['Gluteus Maximus', 'Hamstrings', 'Core'],
    howItHelps: 'Activates glutes and relieves lower-back stiffness.',
    type: 'reps',
    sets: 3,
    reps: 15,
    durationSeconds: null,
    restSeconds: 25,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Lie on back with knees bent and feet flat hip-width apart.',
      'Drive through heels to lift hips into a straight line.',
      'Squeeze glutes hard at the top for 1 second, then lower.',
    ],
    breathingCue: 'Exhale lifting hips, inhale lowering.',
    commonMistake: 'Over-arching lower back at the top.',
  },
  {
    id: 'jumping-jacks',
    name: 'Rhythmic Jumping Jacks',
    bodyRegion: 'cardio_mobility',
    bodyPartLabel: 'Heart, Lungs, Calves & Shoulders',
    musclesTargeted: ['Cardiovascular System', 'Calves', 'Deltoids'],
    howItHelps: 'Elevates heart rate fast and warms every major joint.',
    type: 'timed',
    sets: 3,
    reps: null,
    durationSeconds: 35,
    restSeconds: 20,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Stand upright with feet together and arms at sides.',
      'Jump feet out wide while swinging arms overhead.',
      'Spring lightly on the balls of feet back to start.',
    ],
    breathingCue: 'Steady rhythmic breaths every 2 jumps.',
    commonMistake: 'Landing heavily on flat heels.',
  },
  {
    id: 'worlds-greatest-stretch',
    name: "World's Greatest Mobility Flow",
    bodyRegion: 'cardio_mobility',
    bodyPartLabel: 'Hips, Hamstrings, Spine & Shoulders',
    musclesTargeted: ['Hip Flexors', 'Thoracic Spine', 'Hamstrings'],
    howItHelps: 'Unlocks stiff hips and upper back tightness.',
    type: 'timed',
    sets: 2,
    reps: null,
    durationSeconds: 45,
    restSeconds: 15,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Step right foot outside right hand into a long runner’s lunge.',
      'Rotate chest open reaching right arm toward the ceiling.',
      'Switch sides smoothly and flow until the timer ends.',
    ],
    breathingCue: 'Long exhale as you twist open toward the sky.',
    commonMistake: 'Rushing the rotation without pausing.',
  },
];

const DAY_LABELS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Returns Monday=0 .. Sunday=6 for the user's current local day. */
export function getTodayWorkoutDayIndex(date = new Date()): number {
  const jsDay = date.getDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 6 : jsDay - 1;
}

export function buildLocalWorkoutPlan(input: DraftWorkoutRequest): WorkoutPlan {
  const now = new Date().toISOString();
  const focusRegions: BodyRegion[] = input.focusBodyParts?.length
    ? input.focusBodyParts
    : ['chest', 'legs', 'back', 'core', 'cardio_mobility'];

  const activeDayIndices =
    input.daysPerWeek === 3
      ? new Set([0, 2, 4])
      : input.daysPerWeek === 4
        ? new Set([0, 1, 3, 4])
        : input.daysPerWeek === 6
          ? new Set([0, 1, 2, 3, 4, 5])
          : input.daysPerWeek === 7
            ? new Set([0, 1, 2, 3, 4, 5, 6])
            : new Set([0, 1, 2, 4, 5]);

  const schedule: WorkoutDay[] = DAY_LABELS.map((dayLabel, dayIndex) => {
    if (!activeDayIndices.has(dayIndex)) {
      return {
        dayIndex,
        dayLabel,
        isRestDay: true,
        focusTitle: 'Active Recovery & Muscle Rebuild',
        targetBodyParts: ['Joint Mobility', 'Recovery'],
        estimatedMinutes: 10,
        warmupTip: 'Take a 10-minute walk and hydrate well.',
        cooldownTip: 'Gentle neck and hamstring stretching.',
        exercises: [],
      };
    }

    const rotated = focusRegions.map((_, idx) => focusRegions[(dayIndex + idx) % focusRegions.length]);
    const picked = LOCAL_WORKOUT_EXERCISES.filter((ex) =>
      rotated.slice(0, 3).includes(ex.bodyRegion),
    ).slice(0, 4);

    const exercises = picked.length >= 3 ? picked : LOCAL_WORKOUT_EXERCISES.slice(0, 4);
    return {
      dayIndex,
      dayLabel,
      isRestDay: false,
      focusTitle: `${dayLabel} Strength & Conditioning`,
      targetBodyParts: Array.from(new Set(exercises.map((e) => e.bodyPartLabel))).slice(0, 3),
      estimatedMinutes: 22,
      warmupTip: '2 minutes of brisk arm circles and marching in place.',
      cooldownTip: 'Slow nasal breathing for 60 seconds and light stretching.',
      exercises,
    };
  });

  return {
    id: `local-plan-${Date.now()}`,
    title: `${input.daysPerWeek}-Day ${input.goal}`,
    goal: input.goal,
    fitnessLevel: input.fitnessLevel as ExerciseDifficulty,
    equipment: input.equipment as ExerciseEquipment,
    daysPerWeek: input.daysPerWeek,
    schedule,
    coachNotes: 'Offline workout schedule built from Dove’s anatomical study guide.',
    active: true,
    createdAt: now,
    updatedAt: now,
  };
}
