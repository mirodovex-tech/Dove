/** Optics: fresnelSchlick and per-channel refraction offsets (refractRgb). */
import type { Chunk } from "./types";

/** Schlick's Fresnel approximation; `f0` is reflectance at normal incidence. */
export const fresnelSchlick: Chunk = {
  wgsl: /* wgsl */ `
fn fresnelSchlick(cosTheta: f32, f0: f32) -> f32 {
  return f0 + (1.0 - f0) * pow(1.0 - clamp(cosTheta, 0.0, 1.0), 5.0);
}
`,
  glsl: /* glsl */ `
float fresnelSchlick(float cosTheta, float f0) {
  return f0 + (1.0 - f0) * pow(1.0 - clamp(cosTheta, 0.0, 1.0), 5.0);
}
`,
};

/**
 * Screen-space UV offsets for red, green and blue refracting through a
 * surface with normal `n` (z towards the viewer; n.xy in uv space, so
 * n.y > 0 points DOWN on screen under the graph's y-down uv) and per-channel index of
 * refraction `ior`, scaled by `thickness`. Columns 0/1/2 = r/g/b:
 *   let o = refractRgb(n, vec3(1.0, 1.02, 1.04), 0.05);
 *   col.r = tex(scene, uv + o[0]).r;  // same for [1].g and [2].b
 * Total internal reflection yields a zero offset.
 */
export const refractRgb: Chunk = {
  wgsl: /* wgsl */ `
fn refractRgb(n: vec3f, ior: vec3f, thickness: f32) -> mat3x2f {
  let nn = normalize(n + vec3f(0.0, 0.0, 1e-6));
  let i = vec3f(0.0, 0.0, -1.0);
  let r = refract(i, nn, 1.0 / max(ior.x, 1e-3));
  let g = refract(i, nn, 1.0 / max(ior.y, 1e-3));
  let b = refract(i, nn, 1.0 / max(ior.z, 1e-3));
  return mat3x2f(r.xy * thickness, g.xy * thickness, b.xy * thickness);
}
`,
  glsl: /* glsl */ `
mat3x2 refractRgb(vec3 n, vec3 ior, float thickness) {
  vec3 nn = normalize(n + vec3(0.0, 0.0, 1e-6));
  vec3 i = vec3(0.0, 0.0, -1.0);
  vec3 r = refract(i, nn, 1.0 / max(ior.x, 1e-3));
  vec3 g = refract(i, nn, 1.0 / max(ior.y, 1e-3));
  vec3 b = refract(i, nn, 1.0 / max(ior.z, 1e-3));
  return mat3x2(r.xy * thickness, g.xy * thickness, b.xy * thickness);
}
`,
};
