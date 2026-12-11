/**
 * Shared shader chunk library (contract 2). Every chunk exists in WGSL and
 * GLSL ES 3.00 with identical function names and signatures:
 *
 *   const src = include(["fbm", "voronoi", "bayer8"], "wgsl");
 *
 * `include` resolves dependencies (deps first), dedupes, and keeps the
 * order stable (request order, depth first). Chunks hold functions only;
 * the graph provides the header (uniforms, textures, built-ins).
 */
import type { Chunk, ShaderLang } from "./types";
import { hash } from "./hash";
import { simplex2, simplex3, fbm, domainWarp, voronoi } from "./noise-chunks";
import { roundedBoxSdf, smin, rotate2d } from "./shape";
import { fresnelSchlick, refractRgb } from "./optics";
import { kawaseBloom, gaussian9 } from "./blur";
import { srgb, luma, palette, hsv } from "./color";
import { bayer, bayer4, bayer8, filmGrain } from "./dither";
import { glyph5x5 } from "./glyph";

export type { Chunk, ShaderLang } from "./types";

export const CHUNKS = {
  hash,
  simplex2,
  simplex3,
  fbm,
  domainWarp,
  voronoi,
  roundedBoxSdf,
  smin,
  fresnelSchlick,
  refractRgb,
  kawaseBloom,
  gaussian9,
  filmGrain,
  srgb,
  luma,
  palette,
  rotate2d,
  bayer,
  bayer4,
  bayer8,
  hsv,
  glyph5x5,
} as const satisfies Record<string, Chunk>;

export type ChunkName = keyof typeof CHUNKS;

export const CHUNK_NAMES = Object.keys(CHUNKS) as ChunkName[];

export function isChunkName(name: string): name is ChunkName {
  return Object.prototype.hasOwnProperty.call(CHUNKS, name);
}

/** Ordered, deduped chunk list for `names` (dependencies before dependants). */
export function resolveChunks(names: readonly string[]): ChunkName[] {
  const out: ChunkName[] = [];
  const done = new Set<string>();
  const visiting = new Set<string>();
  const visit = (name: string, from: string | null) => {
    if (done.has(name)) return;
    if (!isChunkName(name)) {
      const where = from ? ` (dependency of "${from}")` : "";
      throw new Error(`Unknown shader chunk "${name}"${where}. Known: ${CHUNK_NAMES.join(", ")}`);
    }
    if (visiting.has(name)) throw new Error(`Shader chunk dependency cycle at "${name}"`);
    visiting.add(name);
    const chunk: Chunk = CHUNKS[name];
    for (const dep of chunk.deps ?? []) visit(dep, name);
    visiting.delete(name);
    done.add(name);
    out.push(name);
  };
  for (const name of names) visit(name, null);
  return out;
}

/** Source text for `names` and their dependencies in one language. */
export function include(names: readonly string[], lang: ShaderLang): string {
  return resolveChunks(names)
    .map((name) => {
      const chunk: Chunk = CHUNKS[name];
      return `// chunk: ${name}\n${chunk[lang].trim()}\n`;
    })
    .join("\n");
}
