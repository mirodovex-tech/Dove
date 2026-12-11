#!/usr/bin/env node
/**
 * Validates the 500 Rive movement mappings. Exits non-zero on any error, so CI
 * fails loudly if someone edits the JSON into an invalid state.
 *
 *   node scripts/validate-mappings.mjs
 *   node scripts/validate-mappings.mjs --json
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const dataPath = resolve(here, '../src/rive/dove_raccoon_rive_mappings.json');
const DATA = JSON.parse(readFileSync(dataPath, 'utf8'));

const LAYER_KEYS = ['basePosture', 'faceAndEyes', 'earsAndTail', 'handsAndProps', 'gazeTracking'];
const TIMING_KEYS = ['enterEase', 'transitionMs', 'durationMs', 'exitToIdle'];
const LOOK_TARGETS = new Set([
  'screen_center', 'notification_banner', 'text_cursor', 'open_apps_dock',
  'email_composer', 'status_bar', 'user_finger', 'screen_edge_left',
  'screen_edge_right', 'keyboard_area',
]);

const errors = [];
const warnings = [];
const moods = {};
const actions = new Set();
const states = Object.fromEntries(LAYER_KEYS.map((k) => [k, new Set()]));
const intensities = [];
const durations = [];
const postureVariants = new Set();
const tailVariants = new Set();
const visualCount = new Map();
const sevenKeys = new Map();
const nineKeys = new Map();

const entries = Object.entries(DATA.movements);
for (const [id, mv] of entries) {
  const err = (field, problem) => errors.push({ id, field, problem });
  if (mv.movementId !== id) err('movementId', `mismatch ${mv.movementId}`);

  const ri = mv.riveInputs ?? {};

  // variant channels + addressability bookkeeping
  const variantOf = (name) => {
    const m = /_(\d+)$/.exec(name ?? '');
    return m ? Number(m[1]) : 1;
  };
  const pv = variantOf(mv.layers?.basePosture);
  const tv = variantOf(mv.layers?.earsAndTail);
  postureVariants.add(pv);
  tailVariants.add(tv);
  const visual = [mv.layers?.basePosture, mv.layers?.faceAndEyes,
                  mv.layers?.earsAndTail, mv.layers?.handsAndProps].join('|');
  visualCount.set(visual, (visualCount.get(visual) ?? 0) + 1);
  {
    const band = Math.min(Math.floor((ri.intensity ?? 0) / 34), 2);
    const k7 = [ri.moodState, band, ri.actionID, ri.lookTarget].join('|');
    const k9 = [k7, pv, tv].join('|');
    if (!sevenKeys.has(k7)) sevenKeys.set(k7, new Set());
    sevenKeys.get(k7).add(visual);
    if (!nineKeys.has(k9)) nineKeys.set(k9, new Set());
    nineKeys.get(k9).add(visual);
  }
  if (!Number.isInteger(ri.moodState) || ri.moodState < 0 || ri.moodState > 5) err('moodState', String(ri.moodState));
  else moods[ri.moodState] = (moods[ri.moodState] ?? 0) + 1;

  if (typeof ri.intensity !== 'number' || ri.intensity < 0 || ri.intensity > 100) err('intensity', String(ri.intensity));
  else intensities.push(ri.intensity);

  if (typeof ri.actionTrigger !== 'boolean') err('actionTrigger', 'not boolean');
  if (typeof ri.isTalking !== 'boolean') err('isTalking', 'not boolean');

  if (!Number.isInteger(ri.actionID) || ri.actionID < 0 || ri.actionID > 49) err('actionID', String(ri.actionID));
  else actions.add(ri.actionID);

  if (!LOOK_TARGETS.has(ri.lookTarget)) err('lookTarget', String(ri.lookTarget));

  for (const k of LAYER_KEYS) {
    if (!mv.layers?.[k]) err(`layers.${k}`, 'missing');
    else states[k].add(mv.layers[k]);
  }
  for (const k of TIMING_KEYS) if (mv.timing?.[k] === undefined) err(`timing.${k}`, 'missing');
  if (typeof mv.timing?.durationMs === 'number' && mv.timing.durationMs > 0) durations.push(mv.timing.durationMs);
  else err('timing.durationMs', String(mv.timing?.durationMs));

  if (mv.layers?.handsAndProps && Number.isInteger(ri.actionID)) {
    const expected = `Action_${String(ri.actionID).padStart(2, '0')}`;
    if (mv.layers.handsAndProps !== expected) {
      warnings.push({ id, field: 'layers.handsAndProps', problem: `"${mv.layers.handsAndProps}" vs actionID ${ri.actionID} → "${expected}"` });
    }
  }
}

if (entries.length !== DATA.totalMovements) {
  errors.push({ id: '—', field: 'totalMovements', problem: `${DATA.totalMovements} declared, ${entries.length} found` });
}

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const report = {
  ok: errors.length === 0,
  checked: entries.length,
  errors: errors.length,
  warnings: warnings.length,
  moodHistogram: moods,
  actionIdsUsed: [...actions].sort((a, b) => a - b),
  actionIdsUnused: Array.from({ length: 50 }, (_, i) => i).filter((i) => !actions.has(i)),
  requiredStates: Object.fromEntries(Object.entries(states).map(([k, v]) => [k, [...v].sort()])),
  intensity: { min: Math.min(...intensities), max: Math.max(...intensities), mean: +mean(intensities).toFixed(1) },
  durationMs: { min: Math.min(...durations), max: Math.max(...durations), mean: Math.round(mean(durations)) },
  postureVariants: [...postureVariants].sort(),
  tailVariants: [...tailVariants].sort(),
  addressability: {
    uniqueVisuals: visualCount.size,
    duplicateMovements: [...visualCount.values()].reduce((n, c) => n + Math.max(0, c - 1), 0),
    keysWithSevenInputs: sevenKeys.size,
    ambiguousWithSevenInputs: [...sevenKeys.values()].filter((s) => s.size > 1).length,
    ambiguousWithNineInputs: [...nineKeys.values()].filter((s) => s.size > 1).length,
  },
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ ...report, errorList: errors, warningList: warnings.slice(0, 20) }, null, 2));
} else {
  const tick = report.ok ? '✓' : '✗';
  console.log(`\n${tick} ${DATA.riveStateMachine} — ${report.checked}/${DATA.totalMovements} movements checked`);
  console.log(`   schema errors : ${report.errors}`);
  console.log(`   warnings      : ${report.warnings}`);
  console.log(`   moodState     : ${JSON.stringify(report.moodHistogram)}`);
  console.log(`   intensity     : ${report.intensity.min}–${report.intensity.max} (mean ${report.intensity.mean})`);
  console.log(`   durationMs    : ${report.durationMs.min}–${report.durationMs.max} (mean ${report.durationMs.mean})`);
  console.log(`   actionIDs used: ${report.actionIdsUsed.length}/50 → ${report.actionIdsUsed.join(', ')}`);
  console.log(`   actionIDs idle: ${report.actionIdsUnused.length} unreferenced`);
  console.log('\n   .riv must provide these states:');
  for (const [k, v] of Object.entries(report.requiredStates)) {
    console.log(`     ${k.padEnd(14)} ${String(v.length).padStart(2)}  ${v.join(', ')}`);
  }
  if (errors.length) {
    console.log('\n   ERRORS:');
    errors.slice(0, 20).forEach((e) => console.log(`     ${e.id} ${e.field}: ${e.problem}`));
  }
  if (warnings.length) {
    const byField = warnings.reduce((acc, w) => { acc[w.field] = (acc[w.field] ?? 0) + 1; return acc; }, {});
    console.log('\n   WARNINGS by field:');
    Object.entries(byField).forEach(([f, c]) => console.log(`     ${f}: ${c}`));
  }
  console.log('');
}

process.exit(errors.length ? 1 : 0);
