/**
 * Blur sample patterns. Chunks cannot know texture names, so they return
 * tap offsets and weights; the effect does the sampling with `tex()`.
 */
import type { Chunk } from "./types";

/**
 * Kawase / dual-filter bloom helpers.
 * - kawaseOffset(i, iteration, texel): 4 diagonal taps (i = 0..3) at
 *   (iteration + 0.5) texels, the classic Kawase pass (average them).
 * - kawaseUpOffset(i, texel) + kawaseUpWeight(i): 8-tap dual-filter
 *   upsample (i = 0..3 edges at 2 texels weight 1/12, 4..7 diagonals
 *   weight 2/12; weights sum to 1).
 * - bloomThreshold(c, threshold, knee): soft-knee bright pass.
 */
export const kawaseBloom: Chunk = {
  wgsl: /* wgsl */ `
fn kawaseOffset(i: i32, iteration: f32, texel: vec2f) -> vec2f {
  let sx = select(-1.0, 1.0, (i & 1) != 0);
  let sy = select(-1.0, 1.0, (i & 2) != 0);
  return vec2f(sx, sy) * (iteration + 0.5) * texel;
}
fn kawaseUpOffset(i: i32, texel: vec2f) -> vec2f {
  let k = i & 3;
  let sx = select(-1.0, 1.0, (k & 1) != 0);
  let sy = select(-1.0, 1.0, (k & 2) != 0);
  if (i < 4) {
    // bit 0 = sign, bit 1 = axis: (-2,0) (2,0) (0,-2) (0,2)
    let edge = select(vec2f(0.0, 2.0 * sx), vec2f(2.0 * sx, 0.0), (k & 2) == 0);
    return edge * texel;
  }
  return vec2f(sx, sy) * texel;
}
fn kawaseUpWeight(i: i32) -> f32 {
  return select(1.0 / 12.0, 2.0 / 12.0, i >= 4);
}
fn bloomThreshold(c: vec3f, threshold: f32, knee: f32) -> vec3f {
  let br = max(c.r, max(c.g, c.b));
  var soft = clamp(br - threshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-5);
  let w = max(soft, br - threshold) / max(br, 1e-5);
  return c * max(w, 0.0);
}
`,
  glsl: /* glsl */ `
vec2 kawaseOffset(int i, float iteration, vec2 texel) {
  float sx = (i & 1) != 0 ? 1.0 : -1.0;
  float sy = (i & 2) != 0 ? 1.0 : -1.0;
  return vec2(sx, sy) * (iteration + 0.5) * texel;
}
vec2 kawaseUpOffset(int i, vec2 texel) {
  int k = i & 3;
  float sx = (k & 1) != 0 ? 1.0 : -1.0;
  float sy = (k & 2) != 0 ? 1.0 : -1.0;
  if (i < 4) {
    // bit 0 = sign, bit 1 = axis: (-2,0) (2,0) (0,-2) (0,2)
    vec2 edge = (k & 2) == 0 ? vec2(2.0 * sx, 0.0) : vec2(0.0, 2.0 * sx);
    return edge * texel;
  }
  return vec2(sx, sy) * texel;
}
float kawaseUpWeight(int i) {
  return i >= 4 ? 2.0 / 12.0 : 1.0 / 12.0;
}
vec3 bloomThreshold(vec3 c, float threshold, float knee) {
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - threshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-5);
  float w = max(soft, br - threshold) / max(br, 1e-5);
  return c * max(w, 0.0);
}
`,
};

/**
 * Separable 9-tap Gaussian folded into 5 bilinear taps:
 *   for i in 0..4: acc += tex(src, uv + dir * texel * gaussian9Offset(i)) * gaussian9Weight(i)
 * Run once horizontally and once vertically.
 */
export const gaussian9: Chunk = {
  wgsl: /* wgsl */ `
fn gaussian9Offset(i: i32) -> f32 {
  if (i == 0) { return 0.0; }
  let m = select(3.2307692308, 1.3846153846, i <= 2);
  return select(-m, m, (i & 1) != 0);
}
fn gaussian9Weight(i: i32) -> f32 {
  if (i == 0) { return 0.2270270270; }
  return select(0.0702702703, 0.3162162162, i <= 2);
}
`,
  glsl: /* glsl */ `
float gaussian9Offset(int i) {
  if (i == 0) { return 0.0; }
  float m = i <= 2 ? 1.3846153846 : 3.2307692308;
  return (i & 1) != 0 ? m : -m;
}
float gaussian9Weight(int i) {
  if (i == 0) { return 0.2270270270; }
  return i <= 2 ? 0.3162162162 : 0.0702702703;
}
`,
};
