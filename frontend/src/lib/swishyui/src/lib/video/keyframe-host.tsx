// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/keyframe-host.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Runtime for TSX keyframes: scene code writes `keyframes={{ opacity: "0:0 15:1:out" }}` on an
 * element (see ./keyframe-text.ts). Scene JSX goes through `sceneCreateElement`, which wraps
 * such elements in a host that evaluates the keyframes at the element's local frame each
 * render and applies them (channels -> style, other names -> props). The same code runs in the
 * preview, browser export and server renders, so they match frame for frame.
 *
 * Local frame = the frame of the element's parent minus the element's `from` when it is a
 * <Sequence> (its own start), else the parent's frame.
 */
import * as React from "react";
import { createElement, type ReactNode } from "react";
import { useFilm, useFrame } from "./film";
import { Sequence } from "./compat";
import { applyKeyValues, evaluateKeyText } from "./keyframe-text";

type HostProps = { t: unknown; p: Record<string, unknown>; k: Record<string, unknown>; c: ReactNode[] };

/** True for the `{ prop: "keyframe text" }` objects the runtime animates. */
export function isKeyframeMap(v: unknown): v is Record<string, string> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  return Object.values(v).every((x) => typeof x === "string");
}

/** Evaluated values of a keyframe map at a local frame (invalid entries are skipped). */
export function keyValuesAt(map: Readonly<Record<string, unknown>>, local: number, fps: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [prop, text] of Object.entries(map)) {
    if (typeof text !== "string") continue;
    const v = evaluateKeyText(text, local, fps);
    if (v !== undefined) out[prop] = v;
  }
  return out;
}

function KeyframeHost({ t, p, k, c }: HostProps) {
  const frame = useFrame();
  const { fps } = useFilm();
  const from = t === Sequence && typeof p.from === "number" ? p.from : 0;
  const props = applyKeyValues(p, keyValuesAt(k, frame - from, fps));
  // the original varargs children, so React sees the same shape as without keyframes
  return createElement(t as Parameters<typeof createElement>[0], props as never, ...c);
}

/** `React.createElement` for scene code: elements with a `keyframes` map get animated. */
export function sceneCreateElement(type: unknown, props: Record<string, unknown> | null, ...children: ReactNode[]): ReactNode {
  if (props && isKeyframeMap(props.keyframes)) {
    const { keyframes, key, ...rest } = props;
    const hostProps: Record<string, unknown> = { t: type, p: rest, k: keyframes, c: children };
    if (key !== undefined) hostProps.key = key;
    return createElement(KeyframeHost as never, hostProps as never);
  }
  return createElement(type as Parameters<typeof createElement>[0], props as never, ...children);
}

/** The `React` object scene code sees: React with `sceneCreateElement`. */
export const SceneReact: typeof React = { ...React, createElement: sceneCreateElement as typeof React.createElement };
