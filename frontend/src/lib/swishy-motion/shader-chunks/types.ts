/**
 * Shared shader chunk contract. A chunk is one named snippet written in
 * both WGSL and GLSL ES 3.00 with identical function names and signatures,
 * so effect code can call `simplex2(p)` the same way in either backend.
 */
export type ShaderLang = "wgsl" | "glsl";

export type Chunk = {
  /** WGSL source (functions only, no module-scope bindings). */
  wgsl: string;
  /** GLSL ES 3.00 source (functions only, no #version or precision). */
  glsl: string;
  /** Chunks this one calls; included first by `include()`. */
  deps?: string[];
};
