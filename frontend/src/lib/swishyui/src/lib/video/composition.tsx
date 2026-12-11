// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/composition.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
"use client";

import { createContext, use, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { validateComposition, type CompositionDef } from "./composition-core";

export * from "./composition-core";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/* ------------------------------------------------------------ React registry */

type Registry = { add: (def: CompositionDef) => () => void };
const RegistryContext = createContext<Registry | null>(null);

/**
 * Synchronous collector: compositions rendered inside register during render,
 * so a root can be walked with renderToStaticMarkup (Node, no DOM, no effects).
 * Used by collectCompositions() in ./root.tsx.
 */
export const CompositionCollectorContext = createContext<CompositionDef[] | null>(null);
const FolderContext = createContext<string>("");

/** Collects <Composition> and <Still> elements rendered inside it. */
export function CompositionRoot({ children, onChange }: { children: ReactNode; onChange?: (defs: CompositionDef[]) => void }) {
  const [defs, setDefs] = useState<CompositionDef[]>([]);
  const registry = useMemo<Registry>(
    () => ({
      add: (def) => {
        setDefs((d) => {
          if (!d.some((x) => x.id === def.id)) return [...d, def];
          console.error(`two compositions share the id "${def.id}"; keeping the first`);
          return d;
        });
        return () => setDefs((d) => d.filter((x) => x.id !== def.id));
      },
    }),
    [],
  );
  useEffect(() => onChange?.(defs), [defs, onChange]);
  return (
    <RegistryContext value={registry}>
      <CompositionsContext value={defs}>{children}</CompositionsContext>
    </RegistryContext>
  );
}

const CompositionsContext = createContext<CompositionDef[]>([]);

/** Compositions registered under the nearest CompositionRoot. */
export function useCompositions(): CompositionDef[] {
  return use(CompositionsContext);
}

/** Declares a composition. Renders nothing; register it inside a CompositionRoot. */
export function Composition<P extends Record<string, unknown>>(def: CompositionDef<P>) {
  const registry = use(RegistryContext);
  const folder = use(FolderContext);
  const collector = use(CompositionCollectorContext);
  if (collector) {
    validateComposition(def as unknown as CompositionDef<never>);
    if (collector.some((d) => d.id === def.id)) throw new Error(`Multiple composition with id ${def.id} are registered.`);
    collector.push({ ...(def as unknown as CompositionDef), folder: folder || undefined });
  }
  useIsoLayoutEffect(() => {
    if (!registry) return;
    validateComposition(def as unknown as CompositionDef<never>);
    return registry.add({ ...(def as unknown as CompositionDef), folder: folder || undefined });
  }, [registry, folder, def.id, def.width, def.height, def.fps, def.durationInFrames]);
  return null;
}

/** A single-frame composition (thumbnails, posters, social images). */
export function Still<P extends Record<string, unknown>>(def: Omit<CompositionDef<P>, "fps" | "durationInFrames">) {
  return <Composition<P> {...(def as CompositionDef<P>)} fps={1} durationInFrames={1} />;
}

/** Groups compositions in the registry. */
export function Folder({ name, children }: { name: string; children: ReactNode }) {
  const parent = use(FolderContext);
  return <FolderContext value={parent ? `${parent}/${name}` : name}>{children}</FolderContext>;
}

