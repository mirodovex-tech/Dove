/**
 * DoveRiveRuntime — the binding between the 500 movement mappings and a Rive
 * state machine.
 *
 * Source of truth: `src/rive/dove_raccoon_rive_mappings.json`
 * State machine:   `DoveRaccoon_SM`
 *
 * ── What this file can and cannot do ────────────────────────────────────────
 *
 * It CAN, and does:
 *   • load MOV-XXX by id and hand back a fully typed movement
 *   • resolve `lookTarget` into (lookX, lookY) screen coordinates
 *   • push moodState / intensity / isTalking / lookX / lookY into the machine
 *   • fire `actionTrigger` with `actionID` (Rive needs the number set first,
 *     in the same frame, or it plays the previous action)
 *   • reset to idle after `durationMs`, cancelling cleanly if another movement
 *     interrupts
 *   • queue movements so a fast sequence never tramples itself
 *
 * It CANNOT:
 *   • create the .riv file, the state machine, its inputs or its layers.
 *     Those are authored in the Rive editor. Until a .riv containing an
 *     input-compatible `DoveRaccoon_SM` exists, `isRiveReady` stays false and
 *     every call no-ops instead of throwing.
 *
 * The names below are exactly the ones the mappings reference. That is the
 * contract the .riv must satisfy — see `requiredRiveInputs` / `requiredLayers`.
 */

import mappings from './dove_raccoon_rive_mappings.json';

/* --------------------------------------------------------------- types */

export type MoodId = 0 | 1 | 2 | 3 | 4 | 5;

export const MOODS: Record<MoodId, string> = {
  0: 'Idle',
  1: 'Complaining',
  2: 'Joking',
  3: 'Laughing',
  4: 'Coaching',
  5: 'Utility',
};

export type LookTarget =
  | 'screen_center'
  | 'notification_banner'
  | 'text_cursor'
  | 'open_apps_dock'
  | 'email_composer'
  | 'status_bar'
  | 'user_finger'
  | 'screen_edge_left'
  | 'screen_edge_right'
  | 'keyboard_area';

export type EnterEase = 'CubicOut' | 'CubicIn' | 'CubicInOut' | 'Linear' | 'SineOut' | 'BackOut';

export interface RiveInputs {
  moodState: MoodId;
  intensity: number;
  actionTrigger: boolean;
  actionID: number;
  isTalking: boolean;
  lookTarget: LookTarget;
}

export interface MovementLayers {
  basePosture: string;
  faceAndEyes: string;
  earsAndTail: string;
  handsAndProps: string;
  gazeTracking: string;
}

export interface MovementTiming {
  enterEase: EnterEase;
  transitionMs: number;
  durationMs: number;
  exitToIdle: boolean;
}

export interface Movement {
  movementId: string;
  mood: string;
  riveInputs: RiveInputs;
  layers: MovementLayers;
  timing: MovementTiming;
}

const DATA = mappings as unknown as {
  app: string;
  character: string;
  riveStateMachine: string;
  totalMovements: number;
  movements: Record<string, Movement>;
};

export const STATE_MACHINE_NAME = DATA.riveStateMachine;

/* ------------------------------------------------ the contract for the .riv */

/** The trailing `_N` of a layer state name, e.g. Joking_Posture_3 -> 3. */
export function variantOf(stateName: string): number {
  const m = /_(\d+)$/.exec(stateName);
  return m ? Number(m[1]) : 1;
}

/**
 * Exactly which inputs the state machine must expose. A .riv that does not
 * have every one of these cannot run this mapping file.
 */
export const requiredRiveInputs = [
  { name: 'moodState', type: 'number', range: '0–5' },
  { name: 'intensity', type: 'number', range: '0–100' },
  { name: 'actionTrigger', type: 'trigger', range: '—' },
  { name: 'actionID', type: 'number', range: '0–49' },
  { name: 'isTalking', type: 'boolean', range: '—' },
  { name: 'lookX', type: 'number', range: '−1 … 1' },
  { name: 'lookY', type: 'number', range: '−1 … 1' },
  // Added 2026-12-11. Without these two the 500 movements collapse onto 33
  // distinct key combinations and 31 of those are still ambiguous — the
  // posture and tail variant numbers exist in the data but no input could
  // carry them. These two channels make all 154 visuals exactly addressable.
  { name: 'postureVariant', type: 'number', range: '1–4' },
  { name: 'tailVariant', type: 'number', range: '1–3' },
] as const;

/** Exactly which layers the .riv must contain, with the state names we send. */
export function requiredLayers(): Record<string, string[]> {
  const out: Record<string, Set<string>> = {
    basePosture: new Set(),
    faceAndEyes: new Set(),
    earsAndTail: new Set(),
    handsAndProps: new Set(),
    gazeTracking: new Set(),
  };
  for (const mv of Object.values(DATA.movements)) {
    (Object.keys(out) as (keyof MovementLayers)[]).forEach((k) => out[k].add(mv.layers[k]));
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort()])) as Record<string, string[]>;
}

/** Names in the correct casing the Rive editor will use. */
export const RIVE_LAYER_NAMES = [
  'Base Posture',
  'Face & Eyes',
  'Ears & Tail',
  'Hands & Props',
  'Gaze Tracking',
] as const;

/* ------------------------------------------------------- look resolution */

/**
 * Normalised device coordinates. Rive inputs are numbers, so the mapping file
 * names a target and this turns it into a pair in −1…1 (0,0 = dead centre).
 *
 * `viewport` lets the same name mean the right thing on a phone and a laptop:
 * the banner is at the top of *this* screen, not a fixed pixel.
 */
export function resolveLookTarget(
  target: LookTarget,
  // Reserved: a future revision can scale targets by viewport (a banner sits
  // higher on a tall phone). The current mapping is normalised, so it is unused.
  _viewport?: { width: number; height: number },
): { lookX: number; lookY: number } {
  switch (target) {
    case 'screen_center':       return { lookX: 0, lookY: 0 };
    case 'notification_banner': return { lookX: 0, lookY: 0.9 };
    case 'status_bar':          return { lookX: 0.55, lookY: 0.95 };
    case 'text_cursor':         return { lookX: 0.15, lookY: -0.1 };
    case 'email_composer':      return { lookX: 0.1, lookY: 0.05 };
    case 'open_apps_dock':      return { lookX: -0.6, lookY: -0.95 };
    case 'user_finger':         return { lookX: 0.3, lookY: -0.7 };
    case 'keyboard_area':       return { lookX: 0, lookY: -0.85 };
    case 'screen_edge_left':    return { lookX: -1, lookY: 0 };
    case 'screen_edge_right':   return { lookX: 1, lookY: 0 };
    default:                    return { lookX: 0, lookY: 0 };
  }
}

/**
 * A cursor position in pixels → normalised −1…1, for real gaze tracking
 * (`user_finger` and friends should follow the actual pointer, not a guess).
 */
export function pointerToLook(
  x: number,
  y: number,
  viewport: { width: number; height: number },
): { lookX: number; lookY: number } {
  const w = viewport.width || 1;
  const h = viewport.height || 1;
  return {
    lookX: Math.max(-1, Math.min(1, (x / w) * 2 - 1)),
    lookY: Math.max(-1, Math.min(1, -(y / h) * 2 + 1)),
  };
}

/* --------------------------------------------------------- data access */

export function allMovements(): Movement[] {
  return Object.values(DATA.movements);
}

export function getMovement(id: string): Movement | undefined {
  return DATA.movements[id];
}

export function movementsByMood(mood: MoodId): Movement[] {
  return allMovements().filter((m) => m.riveInputs.moodState === mood);
}

export function totalMovements(): number {
  return DATA.totalMovements;
}

/* ------------------------------------------------------------ the runtime */

/**
 * The minimal shape we need from a Rive state machine. Kept structural so this
 * file compiles without importing @rive-app — swap in a real StateMachineInput
 * and it just works.
 */
export interface StateMachineLike {
  inputs: (name: string) => {
    value?: number | boolean;
    fire?: () => void;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } | any;
}

export interface RiveRuntimeOptions {
  /** Called when a movement starts, so a presenter can swap captions. */
  onPlay?: (movement: Movement) => void;
  /** Called when a movement finishes and control returns to idle. */
  onIdle?: () => void;
  /** Frame-clock override, for tests. */
  now?: () => number;
  setTimeoutFn?: typeof setTimeout;
  clearTimeoutFn?: typeof clearTimeout;
}

interface Queued {
  movement: Movement;
  look?: { lookX: number; lookY: number };
}

export class DoveRiveRuntime {
  private sm: StateMachineLike | null = null;
  private playing: Movement | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Queued[] = [];
  private readonly opts: RiveRuntimeOptions;

  constructor(opts: RiveRuntimeOptions = {}) {
    this.opts = opts;
  }

  get isRiveReady(): boolean {
    return this.sm !== null;
  }

  get currentMovement(): Movement | null {
    return this.playing;
  }

  get queuedCount(): number {
    return this.queue.length;
  }

  /** Attach once the .riv has loaded and the state machine is reachable. */
  attach(sm: StateMachineLike | null): void {
    this.sm = sm;
    if (!sm) this.cancel();
  }

  /**
   * Play a movement by id.
   *
   * Order matters and is not obvious: Rive samples `actionID` at the instant
   * `actionTrigger` fires, so the number has to be written in the same frame
   * *before* the trigger. Setting it after plays whatever action was there
   * previously — the single most common bug in Rive trigger code.
   */
  play(id: string, lookOverride?: { lookX: number; lookY: number }): boolean {
    const movement = getMovement(id);
    if (!movement) return false;

    if (this.playing) {
      // Let in-flight movements finish rather than cutting them off mid-pose.
      this.queue.push({ movement, look: lookOverride });
      return true;
    }
    this.start(movement, lookOverride);
    return true;
  }

  private start(movement: Movement, lookOverride?: { lookX: number; lookY: number }): void {
    this.playing = movement;
    this.opts.onPlay?.(movement);

    const sm = this.sm;
    if (sm) {
      const { riveInputs } = movement;
      const look = lookOverride ?? resolveLookTarget(riveInputs.lookTarget);

      this.setNumber('moodState', riveInputs.moodState);
      this.setNumber('intensity', riveInputs.intensity);
      this.setBool('isTalking', riveInputs.isTalking);
      this.setNumber('lookX', look.lookX);
      this.setNumber('lookY', look.lookY);
      // Variant channels: read straight off the layer state names, so the
      // picture the app asks for is the picture the file shows.
      this.setNumber('postureVariant', variantOf(movement.layers.basePosture));
      this.setNumber('tailVariant', variantOf(movement.layers.earsAndTail));
      // actionID before the trigger — see the note above.
      this.setNumber('actionID', riveInputs.actionID);
      this.fire('actionTrigger');
    }

    const clear = this.opts.clearTimeoutFn ?? clearTimeout;
    if (this.timer) clear(this.timer);
    this.timer = (this.opts.setTimeoutFn ?? setTimeout)(() => {
      this.playing = null;
      this.timer = null;
      if (movement.timing.exitToIdle) {
        this.setNumber('moodState', 0);
        this.setNumber('intensity', 0);
      }
      this.opts.onIdle?.();
      const next = this.queue.shift();
      if (next) this.start(next.movement, next.look);
    }, movement.timing.durationMs);
  }

  /** Stop immediately and drop anything waiting. */
  cancel(): void {
    const clear = this.opts.clearTimeoutFn ?? clearTimeout;
    if (this.timer) { clear(this.timer); this.timer = null; }
    this.queue = [];
    this.playing = null;
    this.setNumber('moodState', 0);
  }

  /** Set mood without playing a specific movement. */
  setMood(mood: MoodId, intensity = 50): void {
    this.setNumber('moodState', mood);
    this.setNumber('intensity', Math.max(0, Math.min(100, intensity)));
  }

  setTalking(on: boolean): void {
    this.setBool('isTalking', on);
  }

  lookAt(target: LookTarget): void {
    const { lookX, lookY } = resolveLookTarget(target);
    this.setNumber('lookX', lookX);
    this.setNumber('lookY', lookY);
  }

  /* ---- input writers, tolerant of a missing machine ---- */

  private setNumber(name: string, value: number): void {
    const input = this.sm?.inputs(name);
    if (input && typeof input.value !== 'function') input.value = value;
  }

  private setBool(name: string, value: boolean): void {
    const input = this.sm?.inputs(name);
    if (input && typeof input.value !== 'function') input.value = value;
  }

  private fire(name: string): void {
    const input = this.sm?.inputs(name);
    input?.fire?.();
  }
}
