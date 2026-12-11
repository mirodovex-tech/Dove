/** Geometry helpers: roundedBoxSdf, smin, rotate2d. */
import type { Chunk } from "./types";

/** Signed distance to a box centred at the origin with rounded corners. */
export const roundedBoxSdf: Chunk = {
  wgsl: /* wgsl */ `
fn roundedBoxSdf(p: vec2f, halfSize: vec2f, radius: f32) -> f32 {
  let q = abs(p) - halfSize + radius;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}
`,
  glsl: /* glsl */ `
float roundedBoxSdf(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - halfSize + radius;
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}
`,
};

/** Polynomial smooth minimum; `k` is the blend width in distance units. */
export const smin: Chunk = {
  wgsl: /* wgsl */ `
fn smin(a: f32, b: f32, k: f32) -> f32 {
  let kk = max(k, 1e-6);
  let h = max(kk - abs(a - b), 0.0) / kk;
  return min(a, b) - h * h * kk * 0.25;
}
`,
  glsl: /* glsl */ `
float smin(float a, float b, float k) {
  float kk = max(k, 1e-6);
  float h = max(kk - abs(a - b), 0.0) / kk;
  return min(a, b) - h * h * kk * 0.25;
}
`,
};

/**
 * Rotation matrix (column-major in both languages): rotate2d(a) * v maps
 * (1,0) to (cos a, sin a). That is counter-clockwise in y-up math space but
 * CLOCKWISE on screen for positive `a` in the graph's uv space (y down).
 */
export const rotate2d: Chunk = {
  wgsl: /* wgsl */ `
fn rotate2d(angle: f32) -> mat2x2f {
  let c = cos(angle);
  let s = sin(angle);
  return mat2x2f(c, s, -s, c);
}
`,
  glsl: /* glsl */ `
mat2 rotate2d(float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return mat2(c, s, -s, c);
}
`,
};
