/**
 * validateMappings — task 4 of the brief, as code rather than a claim.
 *
 * Checks every MOV-001 … MOV-500 entry against the schema, and reports the
 * animation states the .riv must contain. Runs in CI, in the app, and on the
 * command line (see scripts/validate-mappings.mjs).
 */

import mappings from './dove_raccoon_rive_mappings.json';
import type { Movement } from './doveRiveRuntime';

const DATA = mappings as unknown as {
  riveStateMachine: string;
  totalMovements: number;
  movements: Record<string, Movement>;
};

export interface ValidationIssue {
  movementId: string;
  field: string;
  problem: string;
}

export interface ValidationReport {
  ok: boolean;
  checked: number;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  /** Mood states actually used, and how many movements each covers. */
  moodHistogram: Record<number, number>;
  /** actionIDs referenced. Anything in 0–49 missing here has no hands/props layer. */
  actionIdsUsed: number[];
  actionIdsUnused: number[];
  /** Every distinct state name the .riv must provide, per layer. */
  requiredStates: Record<string, string[]>;
  intensity: { min: number; max: number; mean: number };
  durationMs: { min: number; max: number; mean: number };
  /** Variant numbers the data asks for, per layer. These are the values the
   *  postureVariant / tailVariant inputs must carry. */
  postureVariants: number[];
  tailVariants: number[];
  /**
   * How many of the 500 movements a given input set can tell apart.
   * With the 2 variant channels each movement resolves to exactly one visual.
   */
  addressability: {
    uniqueVisuals: number;
    duplicateMovements: number;
    keysWithSevenInputs: number;
    ambiguousWithSevenInputs: number;
    ambiguousWithNineInputs: number;
  };
}

const LAYER_KEYS = ['basePosture', 'faceAndEyes', 'earsAndTail', 'handsAndProps', 'gazeTracking'] as const;
const TIMING_KEYS = ['enterEase', 'transitionMs', 'durationMs', 'exitToIdle'] as const;
const VALID_LOOK_TARGETS = new Set([
  'screen_center', 'notification_banner', 'text_cursor', 'open_apps_dock',
  'email_composer', 'status_bar', 'user_finger', 'screen_edge_left',
  'screen_edge_right', 'keyboard_area',
]);

export function validateMappings(): ValidationReport {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const moodHistogram: Record<number, number> = {};
  const actions = new Set<number>();
  const states: Record<string, Set<string>> = {};
  LAYER_KEYS.forEach((k) => { states[k] = new Set(); });
  const intensities: number[] = [];
  const durations: number[] = [];

  const entries = Object.entries(DATA.movements);

  for (const [id, mv] of entries) {
    const push = (field: string, problem: string) => errors.push({ movementId: id, field, problem });

    if (mv.movementId !== id) push('movementId', `does not match its key (${mv.movementId})`);

    const ri = mv.riveInputs;
    if (!ri) { push('riveInputs', 'missing entirely'); continue; }

    // moodState 0–5
    if (!Number.isInteger(ri.moodState) || ri.moodState < 0 || ri.moodState > 5) {
      push('riveInputs.moodState', `out of range: ${String(ri.moodState)}`);
    } else {
      moodHistogram[ri.moodState] = (moodHistogram[ri.moodState] ?? 0) + 1;
    }

    // intensity 0–100
    if (typeof ri.intensity !== 'number' || ri.intensity < 0 || ri.intensity > 100) {
      push('riveInputs.intensity', `out of range: ${String(ri.intensity)}`);
    } else {
      intensities.push(ri.intensity);
    }

    if (typeof ri.actionTrigger !== 'boolean') push('riveInputs.actionTrigger', 'must be boolean');
    if (typeof ri.isTalking !== 'boolean') push('riveInputs.isTalking', 'must be boolean');

    // actionID 0–49
    if (!Number.isInteger(ri.actionID) || ri.actionID < 0 || ri.actionID > 49) {
      push('riveInputs.actionID', `out of range: ${String(ri.actionID)}`);
    } else {
      actions.add(ri.actionID);
    }

    if (!VALID_LOOK_TARGETS.has(ri.lookTarget)) {
      push('riveInputs.lookTarget', `unknown target: ${String(ri.lookTarget)}`);
    }

    // layers
    for (const k of LAYER_KEYS) {
      const v = mv.layers?.[k];
      if (!v) push(`layers.${k}`, 'missing');
      else states[k].add(v);
    }

    // timing
    for (const k of TIMING_KEYS) {
      if (mv.timing?.[k] === undefined) push(`timing.${k}`, 'missing');
    }
    if (typeof mv.timing?.durationMs === 'number' && mv.timing.durationMs > 0) {
      durations.push(mv.timing.durationMs);
    } else {
      push('timing.durationMs', `invalid: ${String(mv.timing?.durationMs)}`);
    }

    /* ---- warnings, not errors: the data is legal but something is off ---- */

    // handsAndProps must be the state that `actionID` selects, or the body
    // plays one action while the trigger fires another.
    if (mv.layers?.handsAndProps && ri.actionID !== undefined) {
      const expected = `Action_${String(ri.actionID).padStart(2, '0')}`;
      if (mv.layers.handsAndProps !== expected) {
        warnings.push({
          movementId: id,
          field: 'layers.handsAndProps',
          problem: `is "${mv.layers.handsAndProps}" but actionID ${ri.actionID} implies "${expected}"`,
        });
      }
    }

    // A movement that is not supposed to send him back to idle, yet has no
    // exit, will leave him frozen in the last pose.
    if (mv.timing?.exitToIdle === false) {
      warnings.push({ movementId: id, field: 'timing.exitToIdle', problem: 'false — verify this movement is meant to hold its pose' });
    }
  }

  if (entries.length !== DATA.totalMovements) {
    errors.push({
      movementId: '—',
      field: 'totalMovements',
      problem: `declared ${DATA.totalMovements}, found ${entries.length}`,
    });
  }

  const actionIdsUsed = [...actions].sort((a, b) => a - b);
  const actionIdsUnused = Array.from({ length: 50 }, (_, i) => i).filter((i) => !actions.has(i));

  const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

  // ---- addressability: can the inputs name a specific movement? ----------
  const variantOf = (name: string): number => {
    const m = /_(\d+)$/.exec(name);
    return m ? Number(m[1]) : 1;
  };
  const visualOf = (m: Movement): string =>
    [m.layers.basePosture, m.layers.faceAndEyes, m.layers.earsAndTail, m.layers.handsAndProps].join('|');

  const visualCount = new Map<string, number>();
  const sevenKeys = new Map<string, Set<string>>();
  const nineKeys = new Map<string, Set<string>>();
  const postureSet = new Set<number>();
  const tailSet = new Set<number>();

  for (const m of Object.values(DATA.movements)) {
    const v = visualOf(m);
    visualCount.set(v, (visualCount.get(v) ?? 0) + 1);

    const r = m.riveInputs;
    const band = Math.min(Math.floor(r.intensity / 34), 2);
    const k7 = [r.moodState, band, r.actionID, r.lookTarget].join('|');
    const k9 = [k7, variantOf(m.layers.basePosture), variantOf(m.layers.earsAndTail)].join('|');
    if (!sevenKeys.has(k7)) sevenKeys.set(k7, new Set());
    sevenKeys.get(k7)!.add(v);
    if (!nineKeys.has(k9)) nineKeys.set(k9, new Set());
    nineKeys.get(k9)!.add(v);
    postureSet.add(variantOf(m.layers.basePosture));
    tailSet.add(variantOf(m.layers.earsAndTail));
  }

  const dupMovements = [...visualCount.values()]
    .reduce((n, c) => n + Math.max(0, c - 1), 0);

  const addressability = {
    uniqueVisuals: visualCount.size,
    duplicateMovements: dupMovements,
    keysWithSevenInputs: sevenKeys.size,
    ambiguousWithSevenInputs: [...sevenKeys.values()].filter((s) => s.size > 1).length,
    ambiguousWithNineInputs: [...nineKeys.values()].filter((s) => s.size > 1).length,
  };

  return {
    ok: errors.length === 0,
    checked: entries.length,
    errors,
    warnings,
    moodHistogram,
    actionIdsUsed,
    actionIdsUnused,
    requiredStates: Object.fromEntries(Object.entries(states).map(([k, v]) => [k, [...v].sort()])),
    postureVariants: [...postureSet].sort(),
    tailVariants: [...tailSet].sort(),
    addressability,
    intensity: {
      min: intensities.length ? Math.min(...intensities) : 0,
      max: intensities.length ? Math.max(...intensities) : 0,
      mean: Number(mean(intensities).toFixed(1)),
    },
    durationMs: {
      min: durations.length ? Math.min(...durations) : 0,
      max: durations.length ? Math.max(...durations) : 0,
      mean: Math.round(mean(durations)),
    },
  };
}

/** Group warnings by field so 100 "handsAndProps" notes read as one finding. */
export function summariseWarnings(report: ValidationReport): { field: string; count: number; sample: ValidationIssue[] }[] {
  const byField = new Map<string, ValidationIssue[]>();
  for (const w of report.warnings) {
    const list = byField.get(w.field) ?? [];
    list.push(w);
    byField.set(w.field, list);
  }
  return [...byField.entries()]
    .map(([field, list]) => ({ field, count: list.length, sample: list.slice(0, 3) }))
    .sort((a, b) => b.count - a.count);
}
