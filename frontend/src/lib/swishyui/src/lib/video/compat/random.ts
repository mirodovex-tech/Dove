// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/compat/random.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Seeded random with Remotion's results: mulberry32 over the seed (numbers
 * scaled by 1e10, strings hashed with the classic 31x string hash), so
 * templates lay out exactly as they did.
 */

function mulberry32(a: number): number {
  let t = (a + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return h;
}

export type RandomSeed = number | string | null;

/** Deterministic number in [0, 1) for a seed; `null` is truly random. */
export function random(seed: RandomSeed, ...rest: unknown[]): number {
  if (rest.length) throw new TypeError("random() takes only one argument");
  if (seed === null) return Math.random();
  if (typeof seed === "string") return mulberry32(hashString(seed));
  if (typeof seed === "number") return mulberry32(seed * 10000000000);
  throw new TypeError("random() argument must be a number or a string");
}
