/**
 * Dither and grain: bayer (shared index), bayer4, bayer8, filmGrain.
 * Bayer thresholds are (index + 0.5) / N^2, so they never hit 0 or 1.
 */
import type { Chunk } from "./types";

/** Recursive Bayer index for a 2^levels square (levels <= 4), periodic for negative px. */
export const bayer: Chunk = {
  wgsl: /* wgsl */ `
fn bayerIndex(px: vec2f, levels: i32) -> f32 {
  let x = i32(floor(px.x));
  let y = i32(floor(px.y));
  var v = 0;
  for (var k = 0; k < 4; k = k + 1) {
    if (k >= levels) { break; }
    let bx = (x >> u32(k)) & 1;
    let by = (y >> u32(k)) & 1;
    v = v * 4 + (((bx ^ by) << 1u) | by);
  }
  return f32(v);
}
`,
  glsl: /* glsl */ `
float bayerIndex(vec2 px, int levels) {
  int x = int(floor(px.x));
  int y = int(floor(px.y));
  int v = 0;
  for (int k = 0; k < 4; k++) {
    if (k >= levels) { break; }
    int bx = (x >> k) & 1;
    int by = (y >> k) & 1;
    v = v * 4 + (((bx ^ by) << 1) | by);
  }
  return float(v);
}
`,
};

export const bayer4: Chunk = {
  deps: ["bayer"],
  wgsl: /* wgsl */ `
fn bayer4(px: vec2f) -> f32 {
  return (bayerIndex(px, 2) + 0.5) / 16.0;
}
`,
  glsl: /* glsl */ `
float bayer4(vec2 px) {
  return (bayerIndex(px, 2) + 0.5) / 16.0;
}
`,
};

export const bayer8: Chunk = {
  deps: ["bayer"],
  wgsl: /* wgsl */ `
fn bayer8(px: vec2f) -> f32 {
  return (bayerIndex(px, 3) + 0.5) / 64.0;
}
`,
  glsl: /* glsl */ `
float bayer8(vec2 px) {
  return (bayerIndex(px, 3) + 0.5) / 64.0;
}
`,
};

/**
 * Per-pixel signed grain, triangle distributed in [-amount, amount).
 * `px` = pixel coordinates (floored), `seed` = frame number or quantised time.
 */
export const filmGrain: Chunk = {
  deps: ["hash"],
  wgsl: /* wgsl */ `
fn filmGrain(px: vec2f, seed: f32, amount: f32) -> f32 {
  let p = floor(px);
  let h = pcgHash(pcgHash(pcgHash(hashBits(p.x)) ^ hashBits(p.y)) ^ hashBits(seed));
  let a = hashToUnit(h);
  let b = hashToUnit(pcgHash(h ^ 2654435769u));
  return (a + b - 1.0) * amount;
}
`,
  glsl: /* glsl */ `
float filmGrain(vec2 px, float seed, float amount) {
  vec2 p = floor(px);
  uint h = pcgHash(pcgHash(pcgHash(hashBits(p.x)) ^ hashBits(p.y)) ^ hashBits(seed));
  float a = hashToUnit(h);
  float b = hashToUnit(pcgHash(h ^ 2654435769u));
  return (a + b - 1.0) * amount;
}
`,
};
