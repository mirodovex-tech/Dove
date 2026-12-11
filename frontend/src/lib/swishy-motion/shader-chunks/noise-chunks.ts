/**
 * Gradient and cellular noise: simplex2, simplex3, fbm (fbm2/fbm3),
 * domainWarp and voronoi. Gradients come from the `hash` chunk (no
 * permutation tables), so the same lattice is reproducible in JS (`noise.ts`).
 */
import type { Chunk } from "./types";

export const simplex2: Chunk = {
  deps: ["hash"],
  wgsl: /* wgsl */ `
fn simplexCorner2(cell: vec2f, d: vec2f) -> f32 {
  let t = 0.5 - dot(d, d);
  if (t <= 0.0) { return 0.0; }
  let a = hash21(cell) * 6.283185307179586;
  let t2 = t * t;
  return t2 * t2 * dot(vec2f(cos(a), sin(a)), d);
}
fn simplex2(p: vec2f) -> f32 {
  let i = floor(p + (p.x + p.y) * 0.36602540378443865);
  let x0 = p - i + (i.x + i.y) * 0.21132486540518713;
  let o = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), x0.x > x0.y);
  let x1 = x0 - o + 0.21132486540518713;
  let x2 = x0 - 1.0 + 0.42264973081037427;
  let n = simplexCorner2(i, x0) + simplexCorner2(i + o, x1) + simplexCorner2(i + vec2f(1.0), x2);
  return clamp(96.0 * n, -1.0, 1.0);
}
`,
  glsl: /* glsl */ `
float simplexCorner2(vec2 cell, vec2 d) {
  float t = 0.5 - dot(d, d);
  if (t <= 0.0) { return 0.0; }
  float a = hash21(cell) * 6.283185307179586;
  float t2 = t * t;
  return t2 * t2 * dot(vec2(cos(a), sin(a)), d);
}
float simplex2(vec2 p) {
  vec2 i = floor(p + (p.x + p.y) * 0.36602540378443865);
  vec2 x0 = p - i + (i.x + i.y) * 0.21132486540518713;
  vec2 o = x0.x > x0.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec2 x1 = x0 - o + 0.21132486540518713;
  vec2 x2 = x0 - 1.0 + 0.42264973081037427;
  float n = simplexCorner2(i, x0) + simplexCorner2(i + o, x1) + simplexCorner2(i + vec2(1.0), x2);
  return clamp(96.0 * n, -1.0, 1.0);
}
`,
};

export const simplex3: Chunk = {
  deps: ["hash"],
  wgsl: /* wgsl */ `
fn simplexCorner3(cell: vec3f, d: vec3f) -> f32 {
  let t = 0.5 - dot(d, d);
  if (t <= 0.0) { return 0.0; }
  let h = hash33(cell);
  let z = h.x * 2.0 - 1.0;
  let a = h.y * 6.283185307179586;
  let r = sqrt(max(1.0 - z * z, 0.0));
  let t2 = t * t;
  return t2 * t2 * dot(vec3f(r * cos(a), r * sin(a), z), d);
}
fn simplex3(p: vec3f) -> f32 {
  let i = floor(p + (p.x + p.y + p.z) * (1.0 / 3.0));
  let x0 = p - i + (i.x + i.y + i.z) * (1.0 / 6.0);
  // Rank the axes with a strict tie-break (x > y > z) so equal components never collapse corners.
  let g = vec3f(step(x0.y, x0.x), step(x0.z, x0.y), 1.0 - step(x0.z, x0.x));
  let l = vec3f(1.0) - g;
  let i1 = min(g, l.zxy);
  let i2 = max(g, l.zxy);
  let x1 = x0 - i1 + (1.0 / 6.0);
  let x2 = x0 - i2 + (2.0 / 6.0);
  let x3 = x0 - 0.5;
  var n = simplexCorner3(i, x0);
  n = n + simplexCorner3(i + i1, x1);
  n = n + simplexCorner3(i + i2, x2);
  n = n + simplexCorner3(i + vec3f(1.0), x3);
  return clamp(104.0 * n, -1.0, 1.0);
}
`,
  glsl: /* glsl */ `
float simplexCorner3(vec3 cell, vec3 d) {
  float t = 0.5 - dot(d, d);
  if (t <= 0.0) { return 0.0; }
  vec3 h = hash33(cell);
  float z = h.x * 2.0 - 1.0;
  float a = h.y * 6.283185307179586;
  float r = sqrt(max(1.0 - z * z, 0.0));
  float t2 = t * t;
  return t2 * t2 * dot(vec3(r * cos(a), r * sin(a), z), d);
}
float simplex3(vec3 p) {
  vec3 i = floor(p + (p.x + p.y + p.z) * (1.0 / 3.0));
  vec3 x0 = p - i + (i.x + i.y + i.z) * (1.0 / 6.0);
  // Rank the axes with a strict tie-break (x > y > z) so equal components never collapse corners.
  vec3 g = vec3(step(x0.y, x0.x), step(x0.z, x0.y), 1.0 - step(x0.z, x0.x));
  vec3 l = vec3(1.0) - g;
  vec3 i1 = min(g, l.zxy);
  vec3 i2 = max(g, l.zxy);
  vec3 x1 = x0 - i1 + (1.0 / 6.0);
  vec3 x2 = x0 - i2 + (2.0 / 6.0);
  vec3 x3 = x0 - 0.5;
  float n = simplexCorner3(i, x0);
  n += simplexCorner3(i + i1, x1);
  n += simplexCorner3(i + i2, x2);
  n += simplexCorner3(i + vec3(1.0), x3);
  return clamp(104.0 * n, -1.0, 1.0);
}
`,
};

export const fbm: Chunk = {
  deps: ["simplex2", "simplex3"],
  wgsl: /* wgsl */ `
fn fbm2(p: vec2f, octaves: i32) -> f32 {
  var q = p;
  var sum = 0.0;
  var amp = 0.5;
  var norm = 0.0;
  let n = clamp(octaves, 1, 12);
  for (var k = 0; k < 12; k = k + 1) {
    if (k >= n) { break; }
    sum = sum + amp * simplex2(q);
    norm = norm + amp;
    q = vec2f(0.8 * q.x - 0.6 * q.y, 0.6 * q.x + 0.8 * q.y) * 2.03 + vec2f(1.7, 9.2);
    amp = amp * 0.5;
  }
  return sum / norm;
}
fn fbm3(p: vec3f, octaves: i32) -> f32 {
  var q = p;
  var sum = 0.0;
  var amp = 0.5;
  var norm = 0.0;
  let n = clamp(octaves, 1, 12);
  for (var k = 0; k < 12; k = k + 1) {
    if (k >= n) { break; }
    sum = sum + amp * simplex3(q);
    norm = norm + amp;
    q = vec3f(0.8 * q.x - 0.6 * q.y, 0.6 * q.x + 0.8 * q.y, q.z) * 2.03 + vec3f(1.7, 9.2, 4.3);
    amp = amp * 0.5;
  }
  return sum / norm;
}
`,
  glsl: /* glsl */ `
float fbm2(vec2 p, int octaves) {
  vec2 q = p;
  float sum = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  int n = clamp(octaves, 1, 12);
  for (int k = 0; k < 12; k++) {
    if (k >= n) { break; }
    sum += amp * simplex2(q);
    norm += amp;
    q = vec2(0.8 * q.x - 0.6 * q.y, 0.6 * q.x + 0.8 * q.y) * 2.03 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return sum / norm;
}
float fbm3(vec3 p, int octaves) {
  vec3 q = p;
  float sum = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  int n = clamp(octaves, 1, 12);
  for (int k = 0; k < 12; k++) {
    if (k >= n) { break; }
    sum += amp * simplex3(q);
    norm += amp;
    q = vec3(0.8 * q.x - 0.6 * q.y, 0.6 * q.x + 0.8 * q.y, q.z) * 2.03 + vec3(1.7, 9.2, 4.3);
    amp *= 0.5;
  }
  return sum / norm;
}
`,
};

export const domainWarp: Chunk = {
  deps: ["fbm"],
  wgsl: /* wgsl */ `
fn domainWarp(p: vec2f, amount: f32, octaves: i32) -> vec2f {
  let q = vec2f(fbm2(p, octaves), fbm2(p + vec2f(5.2, 1.3), octaves));
  return p + amount * q;
}
`,
  glsl: /* glsl */ `
vec2 domainWarp(vec2 p, float amount, int octaves) {
  vec2 q = vec2(fbm2(p, octaves), fbm2(p + vec2(5.2, 1.3), octaves));
  return p + amount * q;
}
`,
};

export const voronoi: Chunk = {
  deps: ["hash"],
  wgsl: /* wgsl */ `
fn voronoi(p: vec2f) -> vec3f {
  let cell = floor(p);
  let f = p - cell;
  var f1 = 8.0;
  var f2 = 8.0;
  var id = 0.0;
  for (var y = -1; y <= 1; y = y + 1) {
    for (var x = -1; x <= 1; x = x + 1) {
      let o = vec2f(f32(x), f32(y));
      let c = cell + o;
      let d = length(o + hash22(c) - f);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = hash21(c + vec2f(0.5, 0.25));
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return vec3f(f1, f2, id);
}
`,
  glsl: /* glsl */ `
vec3 voronoi(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = p - cell;
  float f1 = 8.0;
  float f2 = 8.0;
  float id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 c = cell + o;
      float d = length(o + hash22(c) - f);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = hash21(c + vec2(0.5, 0.25));
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return vec3(f1, f2, id);
}
`,
};
