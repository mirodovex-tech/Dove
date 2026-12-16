import { z } from 'zod';
import type {
  BodyPartGuide,
  BodyRegion,
  WorkoutDay,
  WorkoutExercise,
} from '../../schemas/workouts.js';
import type { AuthUser } from '../../types.js';
import type { AiClient } from './types.js';

export const BODY_PARTS_STUDY_GUIDE: BodyPartGuide[] = [
  {
    region: 'chest',
    label: 'Chest (Pectorals)',
    keyMuscles: ['Pectoralis Major', 'Pectoralis Minor', 'Anterior Deltoids', 'Serratus Anterior'],
    roleInBody:
      'Powers horizontal pushing movements, stabilizes the shoulder joint, and supports healthy upper-torso posture.',
    trainingPrinciples:
      'Combine flat, incline, and decline pushing angles with full scapular control; allow 48 hours of recovery between heavy chest sessions.',
    recoveryHours: 48,
  },
  {
    region: 'back',
    label: 'Back & Posture',
    keyMuscles: ['Latissimus Dorsi', 'Rhomboids', 'Middle & Lower Trapezius', 'Erector Spinae'],
    roleInBody:
      'Pulls the shoulders back against desk slouch, protects the spine, and drives pulling power.',
    trainingPrinciples:
      'Focus on squeezing the shoulder blades together at peak contraction and balancing every chest push day with equal or greater back pulling volume.',
    recoveryHours: 48,
  },
  {
    region: 'shoulders',
    label: 'Shoulders (Deltoids)',
    keyMuscles: ['Anterior Deltoid', 'Lateral Deltoid', 'Posterior Deltoid', 'Rotator Cuff'],
    roleInBody:
      'Enables overhead reaching, arm rotation, and joint stability across every upper-body lift.',
    trainingPrinciples:
      'Train all three deltoid heads—pressing overhead for front/side delts and pulling/raising laterally for balanced shoulder health.',
    recoveryHours: 48,
  },
  {
    region: 'arms',
    label: 'Arms (Biceps & Triceps)',
    keyMuscles: ['Triceps Brachii (3 Heads)', 'Biceps Brachii', 'Brachialis', 'Forearm Flexors'],
    roleInBody:
      'Triceps create ~2/3 of upper-arm size and lock out pushes; biceps and forearms control elbow flexion and grip strength.',
    trainingPrinciples:
      'Use full range of motion without swinging the torso; pair close-grip pushing for triceps with controlled curls or chin-ups for biceps.',
    recoveryHours: 36,
  },
  {
    region: 'core',
    label: 'Core & Abs',
    keyMuscles: [
      'Rectus Abdominis',
      'Internal & External Obliques',
      'Transverse Abdominis',
      'Multifidus',
    ],
    roleInBody:
      'Acts as the body’s anti-rotation and spinal-bracing corset, transferring force cleanly between legs and upper body.',
    trainingPrinciples:
      'Blend timed anti-extension holds (planks, hollow holds) with rotational/flexion movements while keeping ribs tucked and lower back neutral.',
    recoveryHours: 24,
  },
  {
    region: 'legs',
    label: 'Legs & Glutes',
    keyMuscles: [
      'Quadriceps',
      'Gluteus Maximus & Medius',
      'Hamstrings',
      'Calves (Gastrocnemius & Soleus)',
    ],
    roleInBody:
      'The largest metabolic engine in the body—supports walking, running, jumping, knee health, and lower-back protection.',
    trainingPrinciples:
      'Pair knee-dominant squats/lunges with hip-hinge glute/hamstring work and single-leg stability drills.',
    recoveryHours: 48,
  },
  {
    region: 'cardio_mobility',
    label: 'Heart, Conditioning & Mobility',
    keyMuscles: ['Cardiovascular System', 'Hip Flexors', 'Thoracic Spine', 'Full-Body Stabilizers'],
    roleInBody:
      'Improves VO2 max, circulation, joint range of motion, and recovery speed between intense strength sets.',
    trainingPrinciples:
      'Mix brisk rhythmic intervals (timed conditioning) with controlled dynamic mobility flows on active recovery days.',
    recoveryHours: 24,
  },
];

export const WORKOUT_ENCYCLOPEDIA: WorkoutExercise[] = [
  // CHEST
  {
    id: 'push-ups',
    name: 'Standard Push-Ups',
    bodyRegion: 'chest',
    bodyPartLabel: 'Chest, Front Shoulders & Triceps',
    musclesTargeted: ['Pectoralis Major', 'Anterior Deltoids', 'Triceps Brachii', 'Core'],
    howItHelps:
      'Builds foundational chest pushing strength and teaches total-body plank tension from head to heel.',
    type: 'reps',
    sets: 3,
    reps: 12,
    durationSeconds: null,
    restSeconds: 30,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Place hands slightly wider than shoulder-width apart with fingers spread and arms locked.',
      'Brace your abs and squeeze your glutes so your body forms one straight line.',
      'Lower your chest toward the floor until elbows bend to ~90 degrees at a 45-degree angle from your ribs.',
      'Press powerfully through your palms back to the top without letting your hips sag.',
    ],
    breathingCue: 'Inhale on the way down, exhale forcefully as you press up.',
    commonMistake:
      'Flaring elbows out to 90 degrees or letting the lower back arch toward the floor.',
  },
  {
    id: 'incline-push-ups',
    name: 'Incline Push-Ups',
    bodyRegion: 'chest',
    bodyPartLabel: 'Lower Chest & Triceps',
    musclesTargeted: ['Lower Pectoralis Major', 'Triceps Brachii', 'Anterior Deltoids'],
    howItHelps:
      'Reduces bodyweight load for clean beginner chest mechanics while emphasizing the lower pectoral fibers.',
    type: 'reps',
    sets: 3,
    reps: 14,
    durationSeconds: null,
    restSeconds: 25,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Place hands firmly on a sturdy bench, chair, or wall edge wider than shoulder-width.',
      'Walk feet back until your torso and legs form a straight diagonal plank.',
      'Lower your chest slowly toward the edge while keeping elbows tucked at ~45 degrees.',
      'Drive through your palms to return to straight arms.',
    ],
    breathingCue: 'Inhale lowering your chest, exhale pushing away.',
    commonMistake: 'Piking the hips up instead of keeping a straight line from shoulders to heels.',
  },
  {
    id: 'decline-push-ups',
    name: 'Decline Push-Ups',
    bodyRegion: 'chest',
    bodyPartLabel: 'Upper Chest & Front Deltoids',
    musclesTargeted: ['Clavicular (Upper) Pectoralis', 'Anterior Deltoids', 'Triceps Brachii'],
    howItHelps:
      'Elevating the feet shifts resistance upward onto the upper chest shelf and front shoulders.',
    type: 'reps',
    sets: 3,
    reps: 10,
    durationSeconds: null,
    restSeconds: 35,
    difficulty: 'intermediate',
    equipment: 'bodyweight',
    instructions: [
      'Place your toes on a low step or bench and hands on the floor just outside shoulder width.',
      'Tighten your core so your lower back does not dip.',
      'Lower your upper chest smoothly toward the floor between your hands.',
      'Press back up cleanly until arms are extended.',
    ],
    breathingCue: 'Inhale during the 2-second descent, exhale on the press.',
    commonMistake: 'Dropping the head forward before the chest reaches the bottom.',
  },
  {
    id: 'wide-chest-push-ups',
    name: 'Wide-Grip Chest Push-Ups',
    bodyRegion: 'chest',
    bodyPartLabel: 'Outer Chest',
    musclesTargeted: ['Pectoralis Major (Sternal)', 'Pectoralis Minor', 'Anterior Deltoids'],
    howItHelps:
      'Widening hand placement increases pectoral stretch and isolates chest fibers over triceps.',
    type: 'reps',
    sets: 3,
    reps: 12,
    durationSeconds: null,
    restSeconds: 30,
    difficulty: 'intermediate',
    equipment: 'bodyweight',
    instructions: [
      'Set hands roughly 1.5x shoulder-width apart with fingers angled slightly outward.',
      'Keep shoulder blades pulled down away from your ears.',
      'Lower slowly until your chest hovers an inch above the floor.',
      'Squeeze your chest inward as you press back up.',
    ],
    breathingCue: 'Inhale deep at the bottom stretch, exhale as you drive up.',
    commonMistake: 'Rushing half-reps without feeling the chest stretch at the bottom.',
  },
  {
    id: 'dumbbell-floor-press',
    name: 'Dumbbell Floor Chest Press',
    bodyRegion: 'chest',
    bodyPartLabel: 'Chest & Triceps',
    musclesTargeted: ['Pectoralis Major', 'Triceps Brachii', 'Anterior Deltoids'],
    howItHelps:
      'Builds heavy chest pressing power safely because the floor stops the elbows at a shoulder-friendly depth.',
    type: 'reps',
    sets: 3,
    reps: 12,
    durationSeconds: null,
    restSeconds: 40,
    difficulty: 'beginner',
    equipment: 'dumbbells',
    instructions: [
      'Lie flat on your back with knees bent and feet planted, holding dumbbells over your chest.',
      'Lower your upper arms slowly at a 45-degree angle until triceps lightly touch the floor.',
      'Pause for 1 second without bouncing.',
      'Press the dumbbells back up until your arms lock smoothly above mid-chest.',
    ],
    breathingCue: 'Inhale lowering to the floor, exhale pressing overhead.',
    commonMistake: 'Bouncing elbows off the floor or flaring wrists backward.',
  },

  // BACK & POSTURE
  {
    id: 'superman-hold',
    name: 'Superman Back Extension Hold',
    bodyRegion: 'back',
    bodyPartLabel: 'Lower Back, Glutes & Posture',
    musclesTargeted: ['Erector Spinae', 'Gluteus Maximus', 'Posterior Deltoids', 'Trapezius'],
    howItHelps:
      'Strengthens the entire spinal extensor chain to reverse prolonged sitting and build lower-back resilience.',
    type: 'timed',
    sets: 3,
    reps: null,
    durationSeconds: 30,
    restSeconds: 20,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Lie face down on a mat with arms extended straight ahead and legs straight behind you.',
      'Keep your neck neutral by looking straight down at the floor.',
      'Simultaneously lift your chest, arms, and thighs a few inches off the mat by squeezing glutes and back.',
      'Hold steady without holding your breath for the full countdown.',
    ],
    breathingCue: 'Take slow, steady belly breaths throughout the hold.',
    commonMistake: 'Craning the neck upward instead of keeping the chin slightly tucked.',
  },
  {
    id: 'reverse-snow-angels',
    name: 'Prone Reverse Snow Angels',
    bodyRegion: 'back',
    bodyPartLabel: 'Upper Back & Rear Shoulders',
    musclesTargeted: ['Rhomboids', 'Middle & Lower Traps', 'Posterior Deltoids', 'Lats'],
    howItHelps:
      'Opens rounded shoulders and activates mid-back posture muscles with zero equipment.',
    type: 'reps',
    sets: 3,
    reps: 12,
    durationSeconds: null,
    restSeconds: 25,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Lie face down with forehead hovering 1 inch off the mat and arms extended overhead, palms down.',
      'Lift your hands slightly off the floor and sweep them in wide arcs down toward your hips.',
      'Squeeze your shoulder blades tightly together at the bottom.',
      'Sweep back overhead slowly with total control for 1 rep.',
    ],
    breathingCue: 'Exhale as you sweep down and squeeze; inhale returning overhead.',
    commonMistake: 'Shrugging shoulders toward the ears instead of pulling them down and back.',
  },
  {
    id: 'prone-ytw-raises',
    name: 'Prone Y-T-W Posture Raises',
    bodyRegion: 'back',
    bodyPartLabel: 'Mid Back & Rotator Cuff',
    musclesTargeted: ['Lower Trapezius', 'Rhomboids', 'Posterior Deltoids', 'Infraspinatus'],
    howItHelps:
      'Targets the small scapular stabilizers that keep your shoulders healthy and upright.',
    type: 'timed',
    sets: 2,
    reps: null,
    durationSeconds: 35,
    restSeconds: 25,
    difficulty: 'intermediate',
    equipment: 'bodyweight',
    instructions: [
      'Lie face down with chest slightly lifted off the mat.',
      'Raise straight arms into a Y shape with thumbs up, lower gently.',
      'Raise arms straight out into a T shape squeezing shoulder blades, then pull elbows into a W.',
      'Cycle smoothly between Y, T, and W until the timer finishes.',
    ],
    breathingCue: 'Exhale gently on every lift, inhale on the lower.',
    commonMistake: 'Swinging fast with momentum instead of pausing 1 second at each top letter.',
  },
  {
    id: 'dumbbell-bent-over-row',
    name: 'Bent-Over Dumbbell Rows',
    bodyRegion: 'back',
    bodyPartLabel: 'Lats, Mid-Back & Biceps',
    musclesTargeted: ['Latissimus Dorsi', 'Rhomboids', 'Trapezius', 'Biceps Brachii'],
    howItHelps: 'Builds thick back strength and posture support through strong horizontal pulling.',
    type: 'reps',
    sets: 3,
    reps: 12,
    durationSeconds: null,
    restSeconds: 35,
    difficulty: 'beginner',
    equipment: 'dumbbells',
    instructions: [
      'Stand hip-width apart holding dumbbells, push hips back 45 degrees with a flat spine.',
      'Let the weights hang cleanly below your shoulders.',
      'Drive elbows up toward your hips, squeezing your back muscles at the top for 1 second.',
      'Lower the dumbbells smoothly with control.',
    ],
    breathingCue: 'Exhale as you row up, inhale as you lower.',
    commonMistake: 'Rounding the lower back or jerking the torso upright to pull the weight.',
  },
  {
    id: 'band-seated-row',
    name: 'Resistance Band Seated Rows',
    bodyRegion: 'back',
    bodyPartLabel: 'Mid-Back & Lats',
    musclesTargeted: ['Rhomboids', 'Latissimus Dorsi', 'Rear Delts', 'Biceps'],
    howItHelps:
      'Delivers continuous tension on the upper back to build posture endurance and pulling power.',
    type: 'reps',
    sets: 3,
    reps: 15,
    durationSeconds: null,
    restSeconds: 30,
    difficulty: 'beginner',
    equipment: 'bands',
    instructions: [
      'Sit tall with legs extended and loop a resistance band securely around both feet.',
      'Hold the ends with palms facing each other and chest lifted.',
      'Pull handles back to your lower ribs while squeezing shoulder blades together.',
      'Extend arms slowly back to start without slouching.',
    ],
    breathingCue: 'Exhale pulling back, inhale extending forward.',
    commonMistake:
      'Leaning way back with the lower back instead of pulling with the arms and shoulder blades.',
  },

  // SHOULDERS
  {
    id: 'pike-push-ups',
    name: 'Pike Shoulder Push-Ups',
    bodyRegion: 'shoulders',
    bodyPartLabel: 'Shoulders & Upper Triceps',
    musclesTargeted: ['Anterior Deltoids', 'Lateral Deltoids', 'Triceps', 'Upper Traps'],
    howItHelps:
      'Mimics an overhead shoulder press using only bodyweight to sculpt strong, cap-shaped deltoids.',
    type: 'reps',
    sets: 3,
    reps: 10,
    durationSeconds: null,
    restSeconds: 35,
    difficulty: 'intermediate',
    equipment: 'bodyweight',
    instructions: [
      'Start in a downward-dog inverted V position with hips lifted high and hands shoulder-width apart.',
      'Bend elbows back and slightly out as you lower the top of your head toward a spot ahead of your hands.',
      'Keep your hips high throughout the rep.',
      'Press forcefully overhead back into the pike position.',
    ],
    breathingCue: 'Inhale lowering your head toward the mat, exhale pressing overhead.',
    commonMistake: 'Dropping hips down into a standard push-up instead of pressing vertically.',
  },
  {
    id: 'arm-circles-burnout',
    name: 'Weighted/Bodyweight Shoulder Circles',
    bodyRegion: 'shoulders',
    bodyPartLabel: 'Full Deltoid Endurance & Rotator Cuff',
    musclesTargeted: [
      'Lateral Deltoids',
      'Anterior Deltoids',
      'Posterior Deltoids',
      'Supraspinatus',
    ],
    howItHelps:
      'Increases blood flow, rotator-cuff stamina, and shoulder stability without joint strain.',
    type: 'timed',
    sets: 2,
    reps: null,
    durationSeconds: 35,
    restSeconds: 20,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Stand tall with feet hip-width apart and raise both arms straight out to a T at shoulder height.',
      'Keep shoulders packed down away from your ears and brace your core.',
      'Draw tight, controlled forward circles for half the timer, then reverse direction.',
      'Resist dropping your arms until the timer reaches zero.',
    ],
    breathingCue: 'Keep breathing rhythmically—do not hold your breath as shoulders burn.',
    commonMistake: 'Shrugging traps upward toward the neck as fatigue builds.',
  },
  {
    id: 'dumbbell-overhead-press',
    name: 'Standing Dumbbell Shoulder Press',
    bodyRegion: 'shoulders',
    bodyPartLabel: 'Shoulders, Upper Chest & Core',
    musclesTargeted: ['Anterior Deltoids', 'Lateral Deltoids', 'Triceps Brachii', 'Core'],
    howItHelps:
      'Builds functional overhead strength while forcing your core to stabilize your ribcage.',
    type: 'reps',
    sets: 3,
    reps: 10,
    durationSeconds: null,
    restSeconds: 40,
    difficulty: 'beginner',
    equipment: 'dumbbells',
    instructions: [
      'Stand tall holding dumbbells at shoulder height with palms facing forward and elbows slightly tucked.',
      'Squeeze your glutes and ribs down so your lower back stays neutral.',
      'Press the weights straight overhead until biceps align near your ears.',
      'Lower slowly back to shoulder height in 2 seconds.',
    ],
    breathingCue: 'Exhale pressing overhead, inhale lowering smoothly.',
    commonMistake: 'Arching the lower back backward when pressing heavy.',
  },
  {
    id: 'dumbbell-lateral-raises',
    name: 'Dumbbell Lateral Raises',
    bodyRegion: 'shoulders',
    bodyPartLabel: 'Side Shoulders',
    musclesTargeted: ['Lateral Deltoids', 'Supraspinatus', 'Upper Trapezius'],
    howItHelps: 'Directly widens shoulder silhouette and improves lateral shoulder stability.',
    type: 'reps',
    sets: 3,
    reps: 14,
    durationSeconds: null,
    restSeconds: 30,
    difficulty: 'beginner',
    equipment: 'dumbbells',
    instructions: [
      'Hold light dumbbells at your sides with a soft bend in the elbows.',
      'Lead with your elbows and raise arms out to the sides until parallel to the floor.',
      'Pause for 1 beat at shoulder height.',
      'Lower slowly over 2 seconds resisting gravity.',
    ],
    breathingCue: 'Exhale lifting out to the sides, inhale lowering.',
    commonMistake: 'Swinging hips for momentum or lifting hands higher than shoulders.',
  },

  // ARMS
  {
    id: 'tricep-bench-dips',
    name: 'Chair / Bench Tricep Dips',
    bodyRegion: 'arms',
    bodyPartLabel: 'Triceps & Front Shoulders',
    musclesTargeted: ['Triceps Brachii', 'Anterior Deltoids', 'Lower Chest'],
    howItHelps: 'Tones and strengthens the back of the upper arms using your own bodyweight.',
    type: 'reps',
    sets: 3,
    reps: 12,
    durationSeconds: null,
    restSeconds: 30,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Sit on the edge of a sturdy chair or bench and grip the edge beside your hips.',
      'Slide your hips just off the front edge with knees bent (easier) or legs straight (harder).',
      'Lower your body straight down until elbows reach a 90-degree bend, keeping your back close to the bench.',
      'Press through your palms to lock out your triceps at the top.',
    ],
    breathingCue: 'Inhale lowering down, exhale pressing up.',
    commonMistake:
      'Sliding too far forward away from the bench, which stresses the front shoulder.',
  },
  {
    id: 'diamond-push-ups',
    name: 'Diamond (Close-Grip) Push-Ups',
    bodyRegion: 'arms',
    bodyPartLabel: 'Triceps & Inner Chest',
    musclesTargeted: ['Triceps Brachii', 'Inner Pectoralis Major', 'Core'],
    howItHelps: 'Maximizes tricep activation and lockout strength without needing dumbbells.',
    type: 'reps',
    sets: 3,
    reps: 10,
    durationSeconds: null,
    restSeconds: 35,
    difficulty: 'intermediate',
    equipment: 'bodyweight',
    instructions: [
      'Assume a plank position with thumbs and index fingers touching under your chest to form a diamond.',
      'Brace your core and keep your hips completely level.',
      'Lower your chest smoothly toward your hands while keeping elbows tucked near your ribs.',
      'Drive up forcefully squeezing your triceps at lockout.',
    ],
    breathingCue: 'Inhale going down, exhale pushing up.',
    commonMistake:
      'Letting elbows flare straight sideways or placing hands too high near the face.',
  },
  {
    id: 'plank-up-downs',
    name: 'Commandos (Plank Up-Downs)',
    bodyRegion: 'arms',
    bodyPartLabel: 'Arms, Shoulders & Core',
    musclesTargeted: ['Triceps Brachii', 'Deltoids', 'Rectus Abdominis', 'Obliques'],
    howItHelps: 'Combines dynamic arm pressing endurance with anti-rotation core stability.',
    type: 'timed',
    sets: 3,
    reps: null,
    durationSeconds: 30,
    restSeconds: 25,
    difficulty: 'intermediate',
    equipment: 'bodyweight',
    instructions: [
      'Start in a strong forearm plank with feet slightly wider than hip-width for balance.',
      'Place one palm flat on the floor under your shoulder and press up, followed by the second hand.',
      'Pause briefly in high plank, then lower back down one forearm at a time.',
      'Alternate which arm leads on every rep while minimizing hip sway.',
    ],
    breathingCue: 'Exhale as you press up onto your hands; keep breathing steady.',
    commonMistake: 'Twisting hips wildly from side to side instead of bracing the abs.',
  },
  {
    id: 'dumbbell-bicep-curls',
    name: 'Standing Dumbbell Bicep Curls',
    bodyRegion: 'arms',
    bodyPartLabel: 'Biceps & Forearms',
    musclesTargeted: ['Biceps Brachii', 'Brachialis', 'Brachioradialis'],
    howItHelps:
      'Isolates elbow flexors to build arm strength and grip endurance for pulling movements.',
    type: 'reps',
    sets: 3,
    reps: 12,
    durationSeconds: null,
    restSeconds: 30,
    difficulty: 'beginner',
    equipment: 'dumbbells',
    instructions: [
      'Stand upright holding dumbbells at your sides with palms facing forward and elbows pinned to your ribs.',
      'Curl the weights smoothly toward your shoulders without swinging your torso.',
      'Squeeze your biceps hard at the top for 1 full second.',
      'Lower slowly for 2–3 seconds until arms are fully straight.',
    ],
    breathingCue: 'Exhale curling up, inhale lowering slowly.',
    commonMistake: 'Rocking the lower back backward or letting elbows drift forward.',
  },

  // CORE & ABS
  {
    id: 'forearm-plank',
    name: 'Forearm Plank Hold',
    bodyRegion: 'core',
    bodyPartLabel: 'Deep Core, Abs & Lower Back',
    musclesTargeted: ['Transverse Abdominis', 'Rectus Abdominis', 'Obliques', 'Glutes'],
    howItHelps:
      'Strengthens the deep inner corset muscles that protect your spine and flatten/tighten the midsection.',
    type: 'timed',
    sets: 3,
    reps: null,
    durationSeconds: 35,
    restSeconds: 20,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Rest on your forearms with elbows directly underneath your shoulders and toes tucked.',
      'Squeeze your quads, glutes, and abs while gently pulling your belly button toward your spine.',
      'Keep your head, shoulders, hips, and heels in one rigid straight line.',
      'Hold without letting hips sag or pike upward until the countdown finishes.',
    ],
    breathingCue: 'Breathe steadily through your nose and mouth—never hold your breath.',
    commonMistake:
      'Letting the hips drop toward the floor, which shifts tension into the lower back.',
  },
  {
    id: 'side-plank',
    name: 'Side Plank Hold (Switch Halfway)',
    bodyRegion: 'core',
    bodyPartLabel: 'Obliques & Hip Stabilizers',
    musclesTargeted: ['Internal & External Obliques', 'Quadratus Lumborum', 'Gluteus Medius'],
    howItHelps:
      'Builds lateral core stability to safeguard your spine and tone the sides of your waist.',
    type: 'timed',
    sets: 2,
    reps: null,
    durationSeconds: 40,
    restSeconds: 20,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Lie on one side with your forearm flat and elbow directly beneath your shoulder.',
      'Stack your feet (or bend bottom knee for support) and lift your hips into a straight diagonal line.',
      'Keep your top shoulder stacked cleanly over your bottom shoulder.',
      'Switch sides cleanly at the halfway cue and hold strong.',
    ],
    breathingCue: 'Smooth, rhythmic breaths while keeping the waist lifted.',
    commonMistake: 'Letting the top hip roll forward or hips sag toward the mat.',
  },
  {
    id: 'bicycle-crunches',
    name: 'Controlled Bicycle Crunches',
    bodyRegion: 'core',
    bodyPartLabel: 'Upper/Lower Abs & Obliques',
    musclesTargeted: ['Rectus Abdominis', 'External Obliques', 'Hip Flexors'],
    howItHelps:
      'Activates both the front abdominal wall and rotational oblique muscles in one smooth movement.',
    type: 'reps',
    sets: 3,
    reps: 20,
    durationSeconds: null,
    restSeconds: 25,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Lie on your back with fingertips lightly behind your ears and lower back pressed into the floor.',
      'Lift shoulder blades slightly and bring knees to tabletop.',
      'Rotate your opposite shoulder toward one bent knee while extending the other leg straight at 45 degrees.',
      'Switch sides smoothly without pulling on your neck (count 1 per side).',
    ],
    breathingCue: 'Exhale on every twist, keeping your core tight.',
    commonMistake:
      'Pulling the head forward with your hands or rushing too fast without rotating the torso.',
  },
  {
    id: 'mountain-climbers',
    name: 'Fast Mountain Climbers',
    bodyRegion: 'core',
    bodyPartLabel: 'Core, Shoulders & Cardio',
    musclesTargeted: ['Rectus Abdominis', 'Transverse Abdominis', 'Hip Flexors', 'Shoulders'],
    howItHelps:
      'Spikes heart rate for calorie burn while challenging your core to stay steady during rapid leg drives.',
    type: 'timed',
    sets: 3,
    reps: null,
    durationSeconds: 30,
    restSeconds: 25,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Start in a crisp high plank with hands right beneath your shoulders.',
      'Drive your right knee toward your chest without letting your hips bounce up.',
      'Quickly switch legs, driving your left knee forward as the right foot steps back.',
      'Maintain a steady, brisk sprint pace until the timer hits zero.',
    ],
    breathingCue: 'Quick rhythmic breaths matching your knee drives.',
    commonMistake: 'Piking hips high in the air instead of staying in a low plank.',
  },
  {
    id: 'dead-bug',
    name: 'Dead Bug Core Stabilizer',
    bodyRegion: 'core',
    bodyPartLabel: 'Deep Core & Spine Protection',
    musclesTargeted: ['Transverse Abdominis', 'Rectus Abdominis', 'Pelvic Stabilizers'],
    howItHelps:
      'Teaches your core to lock the lower back flat while your arms and legs move independently.',
    type: 'reps',
    sets: 3,
    reps: 14,
    durationSeconds: null,
    restSeconds: 20,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Lie on your back with arms reaching straight up and knees bent at 90 degrees over hips.',
      'Press your lower back firmly into the floor so no gap remains.',
      'Slowly extend your right arm overhead and left leg straight just above the mat.',
      'Return to center and alternate sides without letting your lower back arch.',
    ],
    breathingCue: 'Exhale fully as you extend arm and leg; inhale returning.',
    commonMistake: 'Allowing the lower back to peel off the mat as the leg lowers.',
  },
  {
    id: 'leg-raises',
    name: 'Lying Straight-Leg Raises',
    bodyRegion: 'core',
    bodyPartLabel: 'Lower Abs & Hip Flexors',
    musclesTargeted: ['Lower Rectus Abdominis', 'Iliopsoas', 'Transverse Abdominis'],
    howItHelps: 'Targets the lower abdominal region and improves controlled hip flexion.',
    type: 'reps',
    sets: 3,
    reps: 12,
    durationSeconds: null,
    restSeconds: 25,
    difficulty: 'intermediate',
    equipment: 'bodyweight',
    instructions: [
      'Lie flat on your back with legs straight and hands tucked slightly under your outer glutes for support.',
      'Brace your abs and lift both straight legs together until vertical (90 degrees).',
      'Lower your heels slowly toward the floor over 3 seconds, stopping 2 inches above the mat.',
      'Immediately lift back up without letting your lower back arch.',
    ],
    breathingCue: 'Exhale lifting legs, inhale during the slow 3-second descent.',
    commonMistake: 'Dropping legs fast and arching the lower back off the mat.',
  },

  // LEGS & GLUTES
  {
    id: 'bodyweight-squats',
    name: 'Bodyweight Squats',
    bodyRegion: 'legs',
    bodyPartLabel: 'Quads, Glutes & Core',
    musclesTargeted: ['Quadriceps', 'Gluteus Maximus', 'Adductors', 'Core'],
    howItHelps: 'Builds lower-body power, knee stability, and hip mobility for everyday movement.',
    type: 'reps',
    sets: 3,
    reps: 15,
    durationSeconds: null,
    restSeconds: 30,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Stand with feet shoulder-width apart and toes turned slightly outward (10–15 degrees).',
      'Keep chest lifted and reach arms forward for counterbalance.',
      'Sit hips back and down until thighs are at least parallel to the floor, keeping knees tracking over toes.',
      'Drive hard through your mid-foot and heels to stand tall and squeeze your glutes.',
    ],
    breathingCue: 'Inhale sitting down, exhale driving back up.',
    commonMistake: 'Letting knees cave inward or heels lift off the floor.',
  },
  {
    id: 'reverse-lunges',
    name: 'Alternating Reverse Lunges',
    bodyRegion: 'legs',
    bodyPartLabel: 'Glutes, Quads & Balance',
    musclesTargeted: ['Gluteus Maximus', 'Quadriceps', 'Hamstrings', 'Gluteus Medius'],
    howItHelps:
      'Fixes left-right leg strength imbalances and builds strong glutes with minimal knee stress.',
    type: 'reps',
    sets: 3,
    reps: 14,
    durationSeconds: null,
    restSeconds: 30,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Stand tall with feet hip-width apart and hands on hips or chest.',
      'Step one foot straight back onto the ball of the foot and lower both knees to ~90 degrees.',
      'Keep your front shin vertical and chest upright.',
      'Drive through your front heel to step back to standing, then switch legs.',
    ],
    breathingCue: 'Inhale stepping back, exhale pushing through the front heel.',
    commonMistake:
      'Stepping directly behind the front foot like a tightrope instead of staying hip-width.',
  },
  {
    id: 'glute-bridges',
    name: 'Glute Bridges',
    bodyRegion: 'legs',
    bodyPartLabel: 'Glutes & Hamstrings',
    musclesTargeted: ['Gluteus Maximus', 'Hamstrings', 'Lower Back', 'Core'],
    howItHelps:
      'Wakes up dormant glutes from sitting, relieves lower-back tension, and strengthens hip extension.',
    type: 'reps',
    sets: 3,
    reps: 15,
    durationSeconds: null,
    restSeconds: 25,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Lie on your back with knees bent, feet flat hip-width apart about 6 inches from your glutes.',
      'Tuck your tailbone slightly and brace your core.',
      'Drive through your heels to lift your hips until knees, hips, and shoulders form a straight line.',
      'Squeeze your glutes hard for 1–2 seconds at the top, then lower smoothly.',
    ],
    breathingCue: 'Exhale driving hips up, inhale lowering down.',
    commonMistake: 'Over-arching the lower back at the top instead of squeezing the glutes.',
  },
  {
    id: 'wall-sit',
    name: 'Isometric Wall Sit Hold',
    bodyRegion: 'legs',
    bodyPartLabel: 'Quads & Knee Endurance',
    musclesTargeted: ['Quadriceps', 'Glutes', 'Calves'],
    howItHelps:
      'Builds deep muscular endurance in the thighs and stabilizes the knee tendons safely.',
    type: 'timed',
    sets: 3,
    reps: null,
    durationSeconds: 35,
    restSeconds: 30,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Press your upper and lower back flat against a sturdy wall.',
      'Walk feet out roughly 2 feet and slide down until your thighs are parallel to the floor (90-degree knees).',
      'Keep knees stacked directly over ankles and do not rest hands on your thighs.',
      'Hold steady and breathe through the burn until the timer ends.',
    ],
    breathingCue: 'Deep, calm breaths—avoid panicking as quads heat up.',
    commonMistake: 'Leaning hands on knees or sliding only halfway down.',
  },
  {
    id: 'bulgarian-split-squats',
    name: 'Bulgarian Split Squats',
    bodyRegion: 'legs',
    bodyPartLabel: 'Quads, Glutes & Single-Leg Power',
    musclesTargeted: ['Quadriceps', 'Gluteus Maximus', 'Gluteus Medius', 'Core'],
    howItHelps:
      'One of the highest-return unilateral leg builders for athletic power, balance, and glute development.',
    type: 'reps',
    sets: 3,
    reps: 16,
    durationSeconds: null,
    restSeconds: 40,
    difficulty: 'intermediate',
    equipment: 'bodyweight',
    instructions: [
      'Stand 2 feet ahead of a chair or couch and rest the top of one foot behind you on the cushion.',
      'Keep your torso tall or slightly hinged forward for glute focus.',
      'Lower your back knee straight toward the floor until your front thigh is parallel.',
      'Push powerfully through your front heel back up; do half the reps per leg.',
    ],
    breathingCue: 'Inhale lowering down, exhale driving up.',
    commonMistake: 'Standing too close to the bench so the front knee shoots way past the toes.',
  },
  {
    id: 'standing-calf-raises',
    name: 'Slow Standing Calf Raises',
    bodyRegion: 'legs',
    bodyPartLabel: 'Calves & Ankle Stability',
    musclesTargeted: ['Gastrocnemius', 'Soleus', 'Ankle Stabilizers'],
    howItHelps: 'Strengthens lower-leg tendons for running, jumping, and ankle injury prevention.',
    type: 'reps',
    sets: 3,
    reps: 20,
    durationSeconds: null,
    restSeconds: 20,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Stand tall with feet hip-width apart (or balls of feet on a step edge) lightly touching a wall for balance.',
      'Press up onto your big toes as high as possible.',
      'Pause and squeeze your calves for 1 full second at peak height.',
      'Lower your heels smoothly for 2 seconds before the next rep.',
    ],
    breathingCue: 'Exhale pressing up onto toes, inhale lowering.',
    commonMistake: 'Bouncing rapidly at the bottom without pausing at the top.',
  },
  {
    id: 'dumbbell-romanian-deadlift',
    name: 'Dumbbell Romanian Deadlifts',
    bodyRegion: 'legs',
    bodyPartLabel: 'Hamstrings, Glutes & Lower Back',
    musclesTargeted: ['Hamstrings', 'Gluteus Maximus', 'Erector Spinae', 'Forearms'],
    howItHelps:
      'Strengthens the entire posterior chain—protecting hamstrings and building athletic hip hinge power.',
    type: 'reps',
    sets: 3,
    reps: 12,
    durationSeconds: null,
    restSeconds: 35,
    difficulty: 'intermediate',
    equipment: 'dumbbells',
    instructions: [
      'Stand hip-width apart holding dumbbells in front of your thighs with knees slightly unlocked.',
      'Keep your back completely flat and push your hips straight backward like closing a car door.',
      'Slide dumbbells closely down your shins until you feel a deep stretch in your hamstrings.',
      'Drive hips forward and squeeze glutes to stand tall.',
    ],
    breathingCue: 'Inhale hinging hips back, exhale driving hips forward.',
    commonMistake: 'Squatting the knees down or rounding the spine to reach lower.',
  },

  // CARDIO, CONDITIONING & MOBILITY
  {
    id: 'jumping-jacks',
    name: 'Rhythmic Jumping Jacks',
    bodyRegion: 'cardio_mobility',
    bodyPartLabel: 'Heart, Lungs, Calves & Shoulders',
    musclesTargeted: ['Cardiovascular System', 'Calves', 'Deltoids', 'Adductors/Abductors'],
    howItHelps:
      'Elevates heart rate fast, warms every major joint, and boosts daily cardiovascular stamina.',
    type: 'timed',
    sets: 3,
    reps: null,
    durationSeconds: 35,
    restSeconds: 20,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Stand upright with feet together and arms resting at your sides.',
      'Jump feet out wide while swinging arms smoothly overhead until hands nearly meet.',
      'Spring lightly on the balls of your feet back to the starting stance.',
      'Keep a crisp, athletic rhythm until the countdown finishes.',
    ],
    breathingCue: 'Inhale and exhale every 2 jumps in a steady beat.',
    commonMistake: 'Landing heavily on flat heels instead of soft knees and toes.',
  },
  {
    id: 'high-knees',
    name: 'High-Knee Sprint March',
    bodyRegion: 'cardio_mobility',
    bodyPartLabel: 'Cardio, Hip Flexors & Lower Abs',
    musclesTargeted: ['Cardiovascular System', 'Hip Flexors', 'Calves', 'Lower Abs'],
    howItHelps:
      'Drives rapid fat-burning conditioning while strengthening hip-flexor speed and ankle elasticity.',
    type: 'timed',
    sets: 3,
    reps: null,
    durationSeconds: 30,
    restSeconds: 25,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Stand tall with core braced and elbows bent at 90 degrees like a sprinter.',
      'Drive one knee rapidly up to waist height while pumping the opposite arm.',
      'Switch legs quickly on the balls of your feet (or march fast for low-impact).',
      'Stay tall—do not lean backward—through the full countdown.',
    ],
    breathingCue: 'Sharp rhythmic exhales on every second knee drive.',
    commonMistake: 'Leaning the torso back or letting knees stay below mid-thigh.',
  },
  {
    id: 'burpees',
    name: 'Full-Body Athletic Burpees',
    bodyRegion: 'cardio_mobility',
    bodyPartLabel: 'Full Body & Conditioning',
    musclesTargeted: ['Chest', 'Shoulders', 'Core', 'Quads', 'Cardiovascular System'],
    howItHelps:
      'Challenges nearly every major muscle and spikes metabolic conditioning in minimal time.',
    type: 'reps',
    sets: 3,
    reps: 10,
    durationSeconds: null,
    restSeconds: 40,
    difficulty: 'intermediate',
    equipment: 'bodyweight',
    instructions: [
      'Stand hip-width apart, squat down, and plant hands firmly on the floor.',
      'Jump or step both feet back into a solid high plank (add a push-up if intermediate+).',
      'Jump or step feet right back outside your hands.',
      'Stand tall and finish with a soft athletic hop overhead.',
    ],
    breathingCue: 'Exhale stepping/jumping back to plank, inhale landing, exhale on the jump.',
    commonMistake: 'Letting the lower back sag into a banana shape when landing in plank.',
  },
  {
    id: 'worlds-greatest-stretch',
    name: "World's Greatest Mobility Flow",
    bodyRegion: 'cardio_mobility',
    bodyPartLabel: 'Hips, Hamstrings, Thoracic Spine & Shoulders',
    musclesTargeted: ['Hip Flexors', 'Thoracic Spine', 'Hamstrings', 'Glutes'],
    howItHelps:
      'Unlocks stiff hips and upper back tightness while restoring smooth whole-body range of motion.',
    type: 'timed',
    sets: 2,
    reps: null,
    durationSeconds: 45,
    restSeconds: 15,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Step your right foot outside your right hand into a long runner’s lunge.',
      'Drop your right elbow briefly toward your ankle, then rotate your chest open reaching your right arm to the sky.',
      'Place hand back down, gently straighten front knee for a hamstring stretch, then switch legs.',
      'Flow calmly from side to side for the entire timer.',
    ],
    breathingCue: 'Deep 3-second inhale before each twist, long exhale opening to the ceiling.',
    commonMistake: 'Rushing the rotation without pausing to feel the upper-back and hip stretch.',
  },
  {
    id: 'inchworms',
    name: 'Inchworm Walkouts',
    bodyRegion: 'cardio_mobility',
    bodyPartLabel: 'Hamstrings, Core & Shoulders',
    musclesTargeted: ['Hamstrings', 'Shoulders', 'Core', 'Calves'],
    howItHelps:
      'Warms up the posterior chain and shoulders simultaneously before strength training.',
    type: 'reps',
    sets: 2,
    reps: 8,
    durationSeconds: null,
    restSeconds: 20,
    difficulty: 'beginner',
    equipment: 'bodyweight',
    instructions: [
      'Stand tall with feet hip-width apart, hinge at the hips, and touch the floor ahead of your toes.',
      'Walk your hands forward step by step until you reach a tight high plank.',
      'Hold the plank for 1 beat with abs braced.',
      'Walk your hands back toward your feet (keeping legs as straight as comfortable) and stand up.',
    ],
    breathingCue: 'Inhale walking out, exhale walking back to standing.',
    commonMistake: 'Dropping hips below plank line at the bottom of the walkout.',
  },
];

const EXERCISE_BY_ID = new Map(WORKOUT_ENCYCLOPEDIA.map((ex) => [ex.id, ex]));

const DAY_LABELS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function scaleExercise(
  base: WorkoutExercise,
  level: 'beginner' | 'intermediate' | 'advanced',
): WorkoutExercise {
  const setsDelta = level === 'advanced' ? 1 : 0;
  const repMult = level === 'beginner' ? 0.85 : level === 'advanced' ? 1.25 : 1;
  const timeMult = level === 'beginner' ? 0.85 : level === 'advanced' ? 1.3 : 1;
  return {
    ...base,
    sets: Math.min(5, Math.max(2, base.sets + setsDelta)),
    reps: base.reps ? Math.max(6, Math.round(base.reps * repMult)) : null,
    durationSeconds: base.durationSeconds
      ? Math.max(20, Math.round((base.durationSeconds * timeMult) / 5) * 5)
      : null,
  };
}

function pickExercisesForRegions(
  regions: BodyRegion[],
  equipment: 'bodyweight' | 'dumbbells' | 'bands' | 'gym',
  level: 'beginner' | 'intermediate' | 'advanced',
  countPerRegion = 2,
): WorkoutExercise[] {
  const allowedEquip =
    equipment === 'bodyweight'
      ? new Set(['bodyweight'])
      : equipment === 'dumbbells'
        ? new Set(['bodyweight', 'dumbbells'])
        : equipment === 'bands'
          ? new Set(['bodyweight', 'bands'])
          : new Set(['bodyweight', 'dumbbells', 'bands', 'gym']);

  const picked: WorkoutExercise[] = [];
  const usedIds = new Set<string>();

  for (const region of regions) {
    const candidates = WORKOUT_ENCYCLOPEDIA.filter(
      (ex) => ex.bodyRegion === region && allowedEquip.has(ex.equipment) && !usedIds.has(ex.id),
    );
    // Prefer equipment-specific moves first if user chose dumbbells/bands, plus bodyweight anchors
    const sorted = [...candidates].sort((a, b) => {
      if (equipment !== 'bodyweight') {
        const aMatch = a.equipment === equipment ? 0 : 1;
        const bMatch = b.equipment === equipment ? 0 : 1;
        if (aMatch !== bMatch) return aMatch - bMatch;
      }
      return a.difficulty === level ? -1 : b.difficulty === level ? 1 : 0;
    });

    for (const ex of sorted.slice(0, countPerRegion)) {
      usedIds.add(ex.id);
      picked.push(scaleExercise(ex, level));
    }
  }

  return picked;
}

type DayTemplate = {
  focusTitle: string;
  regions: BodyRegion[];
  targetBodyParts: string[];
  perRegion?: number;
};

export function buildRuleBasedWorkoutSchedule(input: {
  goal: string;
  fitnessLevel: 'beginner' | 'intermediate' | 'advanced';
  equipment: 'bodyweight' | 'dumbbells' | 'bands' | 'gym';
  daysPerWeek: number;
  focusBodyParts?: BodyRegion[];
}): {
  title: string;
  coachNotes: string;
  schedule: WorkoutDay[];
} {
  const { goal, fitnessLevel, equipment, daysPerWeek, focusBodyParts } = input;
  const focusSet = new Set(focusBodyParts ?? []);

  const templatesByCount: Record<number, Array<DayTemplate | null>> = {
    3: [
      {
        focusTitle: 'Full-Body Foundation A (Push, Legs & Core)',
        regions: ['chest', 'legs', 'core'],
        targetBodyParts: ['Chest', 'Quads & Glutes', 'Core'],
      },
      null,
      {
        focusTitle: 'Full-Body Foundation B (Back, Shoulders & Arms)',
        regions: ['back', 'shoulders', 'arms'],
        targetBodyParts: ['Back & Posture', 'Shoulders', 'Arms'],
      },
      null,
      {
        focusTitle: 'Full-Body Athletic Conditioning & Legs',
        regions: ['legs', 'core', 'cardio_mobility'],
        targetBodyParts: ['Legs & Glutes', 'Core', 'Cardio'],
      },
      null,
      null,
    ],
    4: [
      {
        focusTitle: 'Upper Body Push & Arms',
        regions: ['chest', 'shoulders', 'arms'],
        targetBodyParts: ['Chest', 'Shoulders', 'Triceps & Biceps'],
      },
      {
        focusTitle: 'Lower Body Power & Core',
        regions: ['legs', 'core'],
        targetBodyParts: ['Quads & Glutes', 'Hamstrings', 'Abs & Obliques'],
        perRegion: 3,
      },
      null,
      {
        focusTitle: 'Upper Body Back, Posture & Arms',
        regions: ['back', 'arms', 'shoulders'],
        targetBodyParts: ['Lats & Mid-Back', 'Arms', 'Rear Shoulders'],
      },
      {
        focusTitle: 'Athletic Conditioning, Legs & Core',
        regions: ['cardio_mobility', 'legs', 'core'],
        targetBodyParts: ['Cardio', 'Legs', 'Deep Core'],
      },
      null,
      null,
    ],
    5: [
      {
        focusTitle: 'Chest, Shoulders & Triceps (Push)',
        regions: ['chest', 'shoulders', 'arms'],
        targetBodyParts: ['Chest', 'Shoulders', 'Triceps'],
      },
      {
        focusTitle: 'Legs & Glutes Strength',
        regions: ['legs', 'core'],
        targetBodyParts: ['Quads', 'Glutes & Hamstrings', 'Core'],
        perRegion: 3,
      },
      {
        focusTitle: 'Back, Posture & Biceps (Pull)',
        regions: ['back', 'arms'],
        targetBodyParts: ['Back & Posture', 'Biceps & Forearms'],
        perRegion: 3,
      },
      null,
      {
        focusTitle: 'Core Sculpt & Cardio Conditioning',
        regions: ['core', 'cardio_mobility'],
        targetBodyParts: ['Abs & Obliques', 'Heart & Conditioning'],
        perRegion: 3,
      },
      {
        focusTitle: 'Full-Body Athletic Finisher',
        regions: ['chest', 'back', 'legs'],
        targetBodyParts: ['Chest', 'Back', 'Legs & Glutes'],
      },
      null,
    ],
    6: [
      {
        focusTitle: 'Push Day (Chest, Shoulders & Arms)',
        regions: ['chest', 'shoulders', 'arms'],
        targetBodyParts: ['Chest', 'Shoulders', 'Arms'],
      },
      {
        focusTitle: 'Pull Day (Back, Posture & Biceps)',
        regions: ['back', 'arms', 'core'],
        targetBodyParts: ['Back', 'Biceps', 'Core'],
      },
      {
        focusTitle: 'Leg Day (Quads, Glutes & Calves)',
        regions: ['legs', 'core'],
        targetBodyParts: ['Quads', 'Glutes', 'Calves & Core'],
        perRegion: 3,
      },
      {
        focusTitle: 'Upper Body Power & Conditioning',
        regions: ['chest', 'back', 'cardio_mobility'],
        targetBodyParts: ['Chest', 'Back', 'Conditioning'],
      },
      {
        focusTitle: 'Shoulders, Arms & Deep Core',
        regions: ['shoulders', 'arms', 'core'],
        targetBodyParts: ['Shoulders', 'Arms', 'Abs & Obliques'],
      },
      {
        focusTitle: 'Lower Body Mobility & Endurance',
        regions: ['legs', 'cardio_mobility'],
        targetBodyParts: ['Legs', 'Hip Mobility', 'Cardio'],
        perRegion: 3,
      },
      null,
    ],
    7: [
      {
        focusTitle: 'Chest & Shoulders Push',
        regions: ['chest', 'shoulders'],
        targetBodyParts: ['Chest', 'Shoulders'],
        perRegion: 3,
      },
      {
        focusTitle: 'Legs & Glutes Strength',
        regions: ['legs'],
        targetBodyParts: ['Quads', 'Glutes', 'Hamstrings'],
        perRegion: 4,
      },
      {
        focusTitle: 'Back & Arms Pull',
        regions: ['back', 'arms'],
        targetBodyParts: ['Back & Posture', 'Biceps & Triceps'],
        perRegion: 3,
      },
      {
        focusTitle: 'Active Recovery & Core Flow',
        regions: ['core', 'cardio_mobility'],
        targetBodyParts: ['Deep Core', 'Mobility'],
      },
      {
        focusTitle: 'Upper Body Conditioning',
        regions: ['chest', 'back', 'shoulders'],
        targetBodyParts: ['Chest', 'Back', 'Shoulders'],
      },
      {
        focusTitle: 'Lower Body & Cardio Burn',
        regions: ['legs', 'cardio_mobility'],
        targetBodyParts: ['Legs', 'Heart & Lungs'],
      },
      {
        focusTitle: 'Sunday Mobility, Posture & Core Reset',
        regions: ['cardio_mobility', 'core'],
        targetBodyParts: ['Spine & Hips', 'Core'],
      },
    ],
  };

  const slots = templatesByCount[Math.min(7, Math.max(3, daysPerWeek))] ?? templatesByCount[5];

  const schedule: WorkoutDay[] = slots.map((tpl, dayIndex) => {
    const dayLabel = DAY_LABELS[dayIndex];
    if (!tpl) {
      return {
        dayIndex,
        dayLabel,
        isRestDay: true,
        focusTitle: 'Active Recovery & Muscle Rebuild',
        targetBodyParts: ['Joint Mobility', 'Recovery'],
        estimatedMinutes: 10,
        warmupTip: 'Take a relaxed 10–15 minute walk and stay hydrated.',
        cooldownTip: 'Gentle neck, shoulder, and hamstring stretches before sleep.',
        exercises: [],
      };
    }

    // Prioritize user's requested focusBodyParts if they fit or inject 1 bonus exercise from focus
    const regions = [...tpl.regions];
    if (focusSet.size > 0) {
      for (const r of focusSet) {
        if (!regions.includes(r) && regions.length < 4) {
          regions.push(r);
          break;
        }
      }
    }

    const exercises = pickExercisesForRegions(regions, equipment, fitnessLevel, tpl.perRegion ?? 2);
    const totalSeconds = exercises.reduce((sum, ex) => {
      const work = ex.type === 'timed' ? (ex.durationSeconds ?? 30) : (ex.reps ?? 12) * 3;
      return sum + ex.sets * (work + ex.restSeconds);
    }, 180);

    return {
      dayIndex,
      dayLabel,
      isRestDay: false,
      focusTitle: tpl.focusTitle,
      targetBodyParts: tpl.targetBodyParts,
      estimatedMinutes: Math.max(12, Math.round(totalSeconds / 60)),
      warmupTip: '2 minutes of brisk arm circles, torso twists, and marching in place.',
      cooldownTip: 'Breathe slowly for 60 seconds and gently stretch the muscles worked today.',
      exercises,
    };
  });

  const focusSummary =
    focusBodyParts && focusBodyParts.length > 0
      ? ` with priority focus on ${focusBodyParts.join(', ')}`
      : '';

  return {
    title: `${daysPerWeek}-Day ${fitnessLevel[0].toUpperCase()}${fitnessLevel.slice(1)} ${goal.slice(0, 48)}`,
    coachNotes: `Built from Dove’s 7-region anatomical study${focusSummary}: alternating push, pull, leg, core, and conditioning sessions with 24–48h recovery windows so every muscle grows stronger safely.`,
    schedule,
  };
}

const aiDayDraftSchema = z.object({
  dayIndex: z.number().int().min(0).max(6),
  isRestDay: z.boolean(),
  focusTitle: z.string().trim().min(1).max(100),
  targetBodyParts: z.array(z.string().trim().min(1).max(40)).max(6),
  warmupTip: z.string().trim().min(1).max(200),
  cooldownTip: z.string().trim().min(1).max(200),
  exerciseIds: z.array(z.string().trim()).max(10),
});

const aiScheduleDraftSchema = z.object({
  title: z.string().trim().min(1).max(100),
  coachNotes: z.string().trim().min(1).max(400),
  days: z.array(aiDayDraftSchema).length(7),
});

export async function draftWorkoutSchedule(options: {
  ai: AiClient | null;
  user: AuthUser;
  input: {
    goal: string;
    fitnessLevel: 'beginner' | 'intermediate' | 'advanced';
    equipment: 'bodyweight' | 'dumbbells' | 'bands' | 'gym';
    daysPerWeek: number;
    focusBodyParts?: BodyRegion[];
  };
}): Promise<{
  title: string;
  coachNotes: string;
  schedule: WorkoutDay[];
  generatedBy: 'ai' | 'encyclopedia_engine';
}> {
  const { ai, user, input } = options;
  const fallback = buildRuleBasedWorkoutSchedule(input);

  if (!ai) {
    return { ...fallback, generatedBy: 'encyclopedia_engine' };
  }

  const catalogSummary = WORKOUT_ENCYCLOPEDIA.map(
    (ex) =>
      `${ex.id} | ${ex.name} | region=${ex.bodyRegion} | equip=${ex.equipment} | diff=${ex.difficulty} | type=${ex.type} | helps=${ex.musclesTargeted.join(', ')}`,
  ).join('\n');

  const bodyMetricsNote =
    user.bodyWeightKg || user.heightCm
      ? `User optional biometrics: weight=${user.bodyWeightKg ?? 'unknown'} kg, height=${user.heightCm ?? 'unknown'} cm.`
      : '';

  const systemPrompt = `You are Dove's sports science and anatomy coach. You have studied every exercise in the catalog below and exactly which muscles and body parts they strengthen.

BODY PART STUDY PRINCIPLES:
${BODY_PARTS_STUDY_GUIDE.map((b) => `- ${b.label}: ${b.roleInBody} Recovery: ${b.recoveryHours}h.`).join('\n')}

EXERCISE CATALOG (use ONLY these exact exerciseIds):
${catalogSummary}

Draft a balanced 7-day weekly workout schedule (dayIndex 0=Monday .. 6=Sunday) matching the user's goal, fitnessLevel, equipment, daysPerWeek (${input.daysPerWeek} active workout days and ${7 - input.daysPerWeek} rest days), and optional focusBodyParts.
Each active day must pick 4 to 7 distinct exerciseIds that fit the user's equipment (${input.equipment}) or 'bodyweight', mixing timed holds/cardio and rep exercises appropriately.`;

  const userPrompt = `Goal: ${input.goal}
Fitness level: ${input.fitnessLevel}
Equipment: ${input.equipment}
Active workout days per week: ${input.daysPerWeek}
Priority body regions: ${input.focusBodyParts?.length ? input.focusBodyParts.join(', ') : 'Balanced full body'}
${bodyMetricsNote}`;

  try {
    const draft = await ai.generateObject({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      schema: aiScheduleDraftSchema,
      name: 'workout_schedule_draft',
      maxTokens: 1600,
      meta: {
        userId: user.id,
        task: 'draft_workout_schedule',
        activity: 'draft_workout_schedule',
        complexity: user.subscriptionTier === 'free' ? 'low' : 'medium',
        tier: user.subscriptionTier,
      },
    });

    const schedule: WorkoutDay[] = draft.days
      .slice()
      .sort((a, b) => a.dayIndex - b.dayIndex)
      .map((day, idx) => {
        const dayLabel = DAY_LABELS[idx] ?? `Day ${idx + 1}`;
        if (day.isRestDay) {
          return {
            dayIndex: idx,
            dayLabel,
            isRestDay: true,
            focusTitle: day.focusTitle || 'Active Recovery & Muscle Rebuild',
            targetBodyParts: day.targetBodyParts.length ? day.targetBodyParts : ['Recovery'],
            estimatedMinutes: 10,
            warmupTip: day.warmupTip,
            cooldownTip: day.cooldownTip,
            exercises: [],
          };
        }
        const resolvedExercises = day.exerciseIds
          .map((id) => EXERCISE_BY_ID.get(id))
          .filter((ex): ex is WorkoutExercise => Boolean(ex))
          .map((ex) => scaleExercise(ex, input.fitnessLevel));

        const exercises =
          resolvedExercises.length >= 2
            ? resolvedExercises
            : (fallback.schedule[idx]?.exercises ?? []);

        const totalSeconds = exercises.reduce((sum, ex) => {
          const work = ex.type === 'timed' ? (ex.durationSeconds ?? 30) : (ex.reps ?? 12) * 3;
          return sum + ex.sets * (work + ex.restSeconds);
        }, 180);

        return {
          dayIndex: idx,
          dayLabel,
          isRestDay: exercises.length === 0,
          focusTitle: day.focusTitle,
          targetBodyParts: day.targetBodyParts.length
            ? day.targetBodyParts
            : Array.from(new Set(exercises.map((e) => e.bodyPartLabel))).slice(0, 3),
          estimatedMinutes: Math.max(12, Math.round(totalSeconds / 60)),
          warmupTip: day.warmupTip,
          cooldownTip: day.cooldownTip,
          exercises,
        };
      });

    return {
      title: draft.title,
      coachNotes: draft.coachNotes,
      schedule,
      generatedBy: 'ai',
    };
  } catch {
    return { ...fallback, generatedBy: 'encyclopedia_engine' };
  }
}
