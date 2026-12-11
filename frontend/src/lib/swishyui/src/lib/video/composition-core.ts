// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/composition-core.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Composition definitions, metadata resolution, input-prop serialization and
 * environment detection. Pure (no React, no DOM), so Node scripts and tests
 * use it directly; ./composition.tsx adds the React registry.
 */
import type { ComponentType } from "react";
import type { FilmConfig } from "./film";

export type Codec = "h264" | "h265" | "vp8" | "vp9" | "prores" | "gif" | "png" | "aac" | "mp3" | "wav";

export type CompositionMetadata<P> = Partial<FilmConfig> & {
  props?: P;
  defaultCodec?: Codec | (string & {});
  defaultOutName?: string;
  defaultPixelFormat?: string;
  defaultVideoImageFormat?: string;
  defaultProResProfile?: string;
  defaultSampleRate?: number;
};

export type CalculateMetadata<P> = (o: {
  props: P;
  defaultProps: P;
  abortSignal: AbortSignal;
  compositionId: string;
  isRendering: boolean;
}) => CompositionMetadata<P> | Promise<CompositionMetadata<P>>;

export type CompositionDef<P extends Record<string, unknown> = Record<string, unknown>> = FilmConfig & {
  id: string;
  component?: ComponentType<P>;
  /** Code-split component, loaded on first use. */
  lazyComponent?: () => Promise<{ default: ComponentType<P> }>;
  defaultProps?: P;
  calculateMetadata?: CalculateMetadata<P>;
  /** Prop descriptions for generated controls (Stage 12 props panel). */
  schema?: Record<string, unknown>;
  /** Folder path, set by <Folder>. */
  folder?: string;
};

export type ResolvedComposition<P extends Record<string, unknown> = Record<string, unknown>> = FilmConfig & {
  id: string;
  props: P;
  defaultProps: P;
  component: ComponentType<P>;
  defaultCodec?: Codec | (string & {});
  defaultOutName?: string;
  defaultPixelFormat?: string;
  defaultVideoImageFormat?: string;
  defaultProResProfile?: string;
  defaultSampleRate?: number;
  /** Folder path from <Folder>, when declared inside one. */
  folder?: string;
  /** Schema passed to <Composition> (zod or SwishyUI prop descriptions). */
  schema?: Record<string, unknown>;
};

const ID = /^[a-zA-Z0-9-一-鿿]+$/;

/**
 * Throws on invalid ids, sizes, fps or durations. With `calculateMetadata`
 * the size and timing may be omitted (Remotion allows that); they are
 * checked again after resolution.
 */
export function validateComposition(def: CompositionDef<never>): void {
  if (!ID.test(def.id)) throw new Error(`composition id "${def.id}" may only contain letters, numbers and dashes`);
  for (const k of ["width", "height", "fps", "durationInFrames"] as const) {
    if (def[k] === undefined && def.calculateMetadata) continue;
    if (!(Number.isFinite(def[k]) && def[k] > 0)) throw new Error(`composition "${def.id}": ${k} must be a positive number, got ${def[k]}`);
  }
  if (def.durationInFrames !== undefined && def.durationInFrames % 1 !== 0) throw new Error(`composition "${def.id}": durationInFrames must be an integer`);
  if (!def.component && !def.lazyComponent) throw new Error(`composition "${def.id}" needs component or lazyComponent`);
}

/** Runs calculateMetadata and loads the component: everything needed to play or render. */
export async function resolveComposition<P extends Record<string, unknown>>(
  def: CompositionDef<P>,
  inputProps: Partial<P> = {},
  opts: { signal?: AbortSignal; isRendering?: boolean } = {},
): Promise<ResolvedComposition<P>> {
  validateComposition(def as unknown as CompositionDef<never>);
  const defaultProps = (def.defaultProps ?? {}) as P;
  const props = { ...defaultProps, ...inputProps } as P;
  const meta = def.calculateMetadata
    ? await def.calculateMetadata({ props, defaultProps, abortSignal: opts.signal ?? new AbortController().signal, compositionId: def.id, isRendering: !!opts.isRendering })
    : {};
  const component = def.component ?? (await def.lazyComponent!()).default;
  const out: ResolvedComposition<P> = {
    id: def.id,
    width: meta.width ?? def.width,
    height: meta.height ?? def.height,
    fps: meta.fps ?? def.fps,
    durationInFrames: meta.durationInFrames ?? def.durationInFrames,
    props: (meta.props ?? props) as P,
    defaultProps,
    component,
    defaultCodec: meta.defaultCodec,
    defaultOutName: meta.defaultOutName,
    defaultPixelFormat: meta.defaultPixelFormat,
    defaultVideoImageFormat: meta.defaultVideoImageFormat,
    defaultProResProfile: meta.defaultProResProfile,
    defaultSampleRate: meta.defaultSampleRate,
    folder: def.folder,
    schema: def.schema,
  };
  validateComposition({ ...out, component } as unknown as CompositionDef<never>);
  return out;
}

/* ------------------------------------------------------------ input props + environment */

type Serialized = { __sui: "date"; v: string } | { __sui: "static"; v: string };

/** JSON for input props that keeps Dates and staticFile() references. */
export function serializeProps(props: unknown): string {
  return JSON.stringify(props, function (this: Record<string, unknown>, key, value) {
    const raw = this[key];
    if (raw instanceof Date) return { __sui: "date", v: raw.toISOString() } satisfies Serialized;
    return value;
  });
}

export function deserializeProps<T = Record<string, unknown>>(json: string): T {
  return JSON.parse(json, (_k, v: unknown) => {
    if (v && typeof v === "object" && "__sui" in v) {
      const s = v as Serialized;
      if (s.__sui === "date") return new Date(s.v);
      if (s.__sui === "static") return s.v;
    }
    return v;
  }) as T;
}

/** Input props passed to a render (`globalThis.__suiInputProps` or `?props=` base64url JSON). */
export function getInputProps<T = Record<string, unknown>>(): T {
  const g = globalThis as { __suiInputProps?: unknown; location?: Location };
  if (g.__suiInputProps !== undefined) return g.__suiInputProps as T;
  const raw = g.location ? new URLSearchParams(g.location.search).get("props") : null;
  if (!raw) return {} as T;
  try {
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    return deserializeProps<T>(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  } catch {
    return {} as T;
  }
}

export type FilmEnvironment = { isStudio: boolean; isRendering: boolean; isPlayer: boolean; isReadOnlyStudio: boolean; isClientSideRendering: boolean };

/** Where code is running: the frame renderer, the player, or neither. */
export function getFilmEnvironment(): FilmEnvironment {
  const g = globalThis as { __suiFilm?: unknown; __suiClientRender?: boolean; document?: unknown };
  const rendering = !!g.__suiFilm;
  return { isStudio: false, isRendering: rendering, isPlayer: !rendering && !!g.document, isReadOnlyStudio: false, isClientSideRendering: !!g.__suiClientRender };
}
