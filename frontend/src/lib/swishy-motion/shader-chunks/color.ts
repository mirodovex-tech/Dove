/** Colour helpers: srgb (toLinear/toSrgb), luma, palette, hsv (rgb2hsv/hsv2rgb). */
import type { Chunk } from "./types";

/** Exact piecewise sRGB transfer functions. */
export const srgb: Chunk = {
  wgsl: /* wgsl */ `
fn toLinear(c: vec3f) -> vec3f {
  let lo = c / 12.92;
  let hi = pow(max((c + 0.055) / 1.055, vec3f(0.0)), vec3f(2.4));
  return mix(lo, hi, step(vec3f(0.04045), c));
}
fn toSrgb(c: vec3f) -> vec3f {
  let lo = c * 12.92;
  let hi = 1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3f(0.0031308), c));
}
`,
  glsl: /* glsl */ `
vec3 toLinear(vec3 c) {
  vec3 lo = c / 12.92;
  vec3 hi = pow(max((c + 0.055) / 1.055, vec3(0.0)), vec3(2.4));
  return mix(lo, hi, step(vec3(0.04045), c));
}
vec3 toSrgb(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}
`,
};

/** Rec. 709 relative luminance (expects linear or display RGB consistently). */
export const luma: Chunk = {
  wgsl: /* wgsl */ `
fn luma(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}
`,
  glsl: /* glsl */ `
float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}
`,
};

/** Cosine gradient palette: a + b * cos(2pi * (c * t + d)). */
export const palette: Chunk = {
  wgsl: /* wgsl */ `
fn palette(t: f32, a: vec3f, b: vec3f, c: vec3f, d: vec3f) -> vec3f {
  return a + b * cos(6.283185307179586 * (c * t + d));
}
`,
  glsl: /* glsl */ `
vec3 palette(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
  return a + b * cos(6.283185307179586 * (c * t + d));
}
`,
};

/** HSV conversions; hue in [0, 1). */
export const hsv: Chunk = {
  wgsl: /* wgsl */ `
fn rgb2hsv(c: vec3f) -> vec3f {
  let mx = max(c.r, max(c.g, c.b));
  let mn = min(c.r, min(c.g, c.b));
  let d = mx - mn;
  var h = 0.0;
  if (d > 1e-6) {
    if (mx == c.r) {
      h = (c.g - c.b) / d + select(0.0, 6.0, c.g < c.b);
    } else if (mx == c.g) {
      h = (c.b - c.r) / d + 2.0;
    } else {
      h = (c.r - c.g) / d + 4.0;
    }
    h = h / 6.0;
  }
  let s = select(0.0, d / mx, mx > 1e-6);
  return vec3f(h, s, mx);
}
fn hsv2rgb(c: vec3f) -> vec3f {
  let k = fract(vec3f(c.x) + vec3f(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0;
  return c.z * mix(vec3f(1.0), clamp(abs(k) - 1.0, vec3f(0.0), vec3f(1.0)), c.y);
}
`,
  glsl: /* glsl */ `
vec3 rgb2hsv(vec3 c) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float d = mx - mn;
  float h = 0.0;
  if (d > 1e-6) {
    if (mx == c.r) {
      h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    } else if (mx == c.g) {
      h = (c.b - c.r) / d + 2.0;
    } else {
      h = (c.r - c.g) / d + 4.0;
    }
    h = h / 6.0;
  }
  float s = mx > 1e-6 ? d / mx : 0.0;
  return vec3(h, s, mx);
}
vec3 hsv2rgb(vec3 c) {
  vec3 k = fract(vec3(c.x) + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0;
  return c.z * mix(vec3(1.0), clamp(abs(k) - 1.0, 0.0, 1.0), c.y);
}
`,
};
