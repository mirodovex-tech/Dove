// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/keyframe-text.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Keyframe text: the one-string form keyframes take in source, shared by Swish
 * (`keys(opacity="0:0 15:1:out")`), TSX (`keyframes={{ opacity: "0:0 15:1:out" }}`)
 * and the runtime that plays them (./keyframe-host.tsx, the Swish scene prelude).
 *
 *   text   = entry *(" " entry)
 *   entry  = frame ":" value [":" easing]
 *   frame  = integer >= 0, local to the clip's start
 *   value  = number | color (#hex, rgb(...)/rgba(...)/hsl(...) without spaces, or a color word)
 *   easing = linear | step | ease | in | out | inOut | swish | swishIn | swishInOut | cinematic
 *          | b(x1,y1,x2,y2) | spring | spring(damping,stiffness,mass)
 *
 * An entry's easing shapes the segment that leaves it (./keyframes.ts). Values hold before the
 * first and after the last keyframe. Pure, Node-runnable.
 */

import { evaluateKeyframes, type Keyframe, type KeyframeEasing } from "./keyframes";
import { ease as easeTokens } from "../tokens/motion";

export type KeyText = { frame: number; value: number | string; easing: string };

export type KeyTextParse = { ok: true; keys: KeyText[] } | { ok: false; error: string };

/** Named easings (bezier control points) the picker offers; `linear` and `step` are special. */
export const EASING_PRESETS: readonly { token: string; label: string; bezier?: readonly [number, number, number, number] }[] = [
  { token: "linear", label: "Linear" },
  { token: "ease", label: "Ease", bezier: [0.25, 0.1, 0.25, 1] },
  { token: "in", label: "Ease in", bezier: [0.42, 0, 1, 1] },
  { token: "out", label: "Ease out", bezier: [0, 0, 0.58, 1] },
  { token: "inOut", label: "Ease in-out", bezier: [0.42, 0, 0.58, 1] },
  { token: "swish", label: "Swish", bezier: [...easeTokens.swish] as [number, number, number, number] },
  { token: "swishIn", label: "Swish in", bezier: [...easeTokens.swishIn] as [number, number, number, number] },
  { token: "swishInOut", label: "Swish in-out", bezier: [...easeTokens.swishInOut] as [number, number, number, number] },
  { token: "cinematic", label: "Cinematic", bezier: [...easeTokens.cinematic] as [number, number, number, number] },
  { token: "step", label: "Hold" },
  { token: "spring", label: "Spring" },
];

const NAMED = new Map(EASING_PRESETS.filter((p) => p.bezier).map((p) => [p.token, p.bezier!]));

const NUM = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i;
const COLOR_FN = /^(?:rgba?|hsla?)\([-\d.,%\s]*\)$/i;
const COLOR_HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const COLOR_WORD = /^[a-z]+$/i;

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

function fmtNum(n: number): string {
  return Object.is(n, -0) ? "0" : String(r6(n));
}

/** Parses an easing token; null when it is not one. */
export function parseEasing(token: string): KeyframeEasing | null {
  const t = token.trim();
  if (t === "" || t === "linear") return "linear";
  if (t === "step") return "step";
  const named = NAMED.get(t);
  if (named) return { bezier: named };
  const b = /^b\(([^)]*)\)$/.exec(t);
  if (b) {
    const n = b[1].split(",").map((x) => Number(x.trim()));
    if (n.length !== 4 || n.some((x) => !Number.isFinite(x))) return null;
    if (n[0] < 0 || n[0] > 1 || n[2] < 0 || n[2] > 1) return null;
    return { bezier: [n[0], n[1], n[2], n[3]] };
  }
  if (t === "spring") return { spring: {} };
  const s = /^spring\(([^)]*)\)$/.exec(t);
  if (s) {
    const n = s[1].split(",").map((x) => x.trim());
    if (n.length > 3) return null;
    const v = n.map((x) => (x === "" ? undefined : Number(x)));
    if (v.some((x) => x !== undefined && (!Number.isFinite(x) || x <= 0))) return null;
    const cfg: { damping?: number; stiffness?: number; mass?: number } = {};
    if (v[0] !== undefined) cfg.damping = v[0];
    if (v[1] !== undefined) cfg.stiffness = v[1];
    if (v[2] !== undefined) cfg.mass = v[2];
    return { spring: cfg };
  }
  return null;
}

/** Canonical token for an easing (named presets win over `b(...)`). */
export function easingToken(e: KeyframeEasing | undefined): string {
  if (e === undefined || e === "linear") return "linear";
  if (e === "step") return "step";
  if ("bezier" in e) {
    const [a, b, c, d] = e.bezier.map(r6);
    for (const [token, bz] of NAMED) if (bz[0] === a && bz[1] === b && bz[2] === c && bz[3] === d) return token;
    if (a === 0 && b === 0 && c === 1 && d === 1) return "linear";
    return `b(${[a, b, c, d].map(fmtNum).join(",")})`;
  }
  const s = e.spring;
  if (s.damping === undefined && s.stiffness === undefined && s.mass === undefined) return "spring";
  const parts = [s.damping, s.stiffness, s.mass].map((x) => (x === undefined ? "" : fmtNum(x)));
  while (parts.length && parts[parts.length - 1] === "") parts.pop();
  return `spring(${parts.join(",")})`;
}

/** Normalizes an easing token (`b(0.42,0,1,1)` -> `in`); null when invalid. */
export function normalizeEasing(token: string): string | null {
  const e = parseEasing(token);
  return e ? easingToken(e) : null;
}

/** Bezier control points of an easing for drawing (linear = the diagonal); null for step / spring. */
export function easingBezier(token: string): [number, number, number, number] | null {
  const e = parseEasing(token);
  if (!e) return null;
  if (e === "linear") return [0, 0, 1, 1];
  if (e === "step" || "spring" in e) return null;
  return [e.bezier[0], e.bezier[1], e.bezier[2], e.bezier[3]];
}

/** Parses one keyframe value: a number or a color string. */
export function parseKeyValue(text: string): number | string | null {
  const t = text.trim();
  if (NUM.test(t)) return Number(t);
  if (COLOR_HEX.test(t) || COLOR_FN.test(t) || COLOR_WORD.test(t)) return t.replace(/\s+/g, "");
  return null;
}

export function formatKeyValue(v: number | string): string {
  return typeof v === "number" ? fmtNum(v) : v.replace(/\s+/g, "");
}

/** Parses keyframe text. Frames are sorted; a later entry for the same frame wins. */
export function parseKeyText(text: string): KeyTextParse {
  const entries = text.trim().split(/\s+/).filter(Boolean);
  if (!entries.length) return { ok: false, error: "no keyframes" };
  const byFrame = new Map<number, KeyText>();
  let kind: "number" | "color" | undefined;
  for (const entry of entries) {
    const parts = entry.split(":");
    if (parts.length < 2 || parts.length > 3) return { ok: false, error: `${JSON.stringify(entry)} is not frame:value or frame:value:easing` };
    const frame = Number(parts[0]);
    if (!/^\d+$/.test(parts[0]) || !Number.isSafeInteger(frame)) return { ok: false, error: `${JSON.stringify(entry)}: frame must be a whole number >= 0` };
    const value = parseKeyValue(parts[1]);
    if (value === null) return { ok: false, error: `${JSON.stringify(entry)}: value must be a number or a color` };
    const k = typeof value === "number" ? "number" : "color";
    if (kind && kind !== k) return { ok: false, error: "keyframes of one prop must all be numbers or all colors" };
    kind = k;
    const easing = parts.length === 3 ? normalizeEasing(parts[2]) : "linear";
    if (easing === null) return { ok: false, error: `${JSON.stringify(entry)}: unknown easing ${JSON.stringify(parts[2])}` };
    byFrame.set(frame, { frame, value, easing });
  }
  return { ok: true, keys: [...byFrame.values()].sort((a, b) => a.frame - b.frame) };
}

/** Writes keyframe text (sorted, `:linear` omitted). */
export function formatKeyText(keys: readonly KeyText[]): string {
  return [...keys]
    .sort((a, b) => a.frame - b.frame)
    .map((k) => `${Math.round(k.frame)}:${formatKeyValue(k.value)}${k.easing && k.easing !== "linear" ? `:${k.easing}` : ""}`)
    .join(" ");
}

/** Keyframes for ./keyframes.ts. */
export function toKeyframes(keys: readonly KeyText[]): Keyframe<number | string>[] {
  return keys.map((k) => {
    const easing = parseEasing(k.easing) ?? "linear";
    return easing === "linear" ? { frame: k.frame, value: k.value } : { frame: k.frame, value: k.value, easing };
  });
}

const cache = new Map<string, Keyframe<number | string>[] | null>();

/** Parsed keyframes for runtime use (cached); null when the text is invalid. */
export function compiledKeyText(text: string): Keyframe<number | string>[] | null {
  let hit = cache.get(text);
  if (hit !== undefined) return hit;
  const p = parseKeyText(text);
  hit = p.ok ? toKeyframes(p.keys) : null;
  if (cache.size > 500) cache.clear();
  cache.set(text, hit);
  return hit;
}

/** Value of keyframe text at a local frame; undefined when the text is invalid. */
export function evaluateKeyText(text: string, localFrame: number, fps = 30): number | string | undefined {
  const keys = compiledKeyText(text);
  if (!keys) return undefined;
  return evaluateKeyframes({ type: "keyframed", keyframes: keys }, localFrame, fps);
}

/* ------------------------------------------------------------ channels */

export type ChannelSpec = { label: string; unit: string; rest: number; min?: number; max?: number; step: number };

/**
 * Visual channels every visual clip can animate (they become `opacity` and a `transform`
 * prefix on the clip's style). Other keyframed props are passed to the element as props.
 */
export const TRANSFORM_CHANNELS: Readonly<Record<string, ChannelSpec>> = {
  opacity: { label: "Opacity", unit: "", rest: 1, min: 0, max: 1, step: 0.01 },
  x: { label: "X", unit: "px", rest: 0, step: 1 },
  y: { label: "Y", unit: "px", rest: 0, step: 1 },
  scale: { label: "Scale", unit: "", rest: 1, min: 0, step: 0.01 },
  rotate: { label: "Rotate", unit: "deg", rest: 0, step: 1 },
};

export const CHANNEL_NAMES = Object.keys(TRANSFORM_CHANNELS);

export function isChannel(prop: string): boolean {
  return Object.prototype.hasOwnProperty.call(TRANSFORM_CHANNELS, prop);
}

/** The transform the channels make (`translate(...) rotate(...) scale(...)`), or "" when none is set. */
export function channelTransform(v: Readonly<Record<string, unknown>>): string {
  const num = (k: string) => (typeof v[k] === "number" && Number.isFinite(v[k] as number) ? (v[k] as number) : undefined);
  const parts: string[] = [];
  const x = num("x");
  const y = num("y");
  if (x !== undefined || y !== undefined) parts.push(`translate(${x ?? 0}px, ${y ?? 0}px)`);
  const r = num("rotate");
  if (r !== undefined) parts.push(`rotate(${r}deg)`);
  const s = num("scale");
  if (s !== undefined) parts.push(`scale(${s})`);
  return parts.join(" ");
}

/**
 * Props with the evaluated channels applied: `opacity` multiplies style opacity when that is a
 * number, the transform goes before the element's own; other keyframed props replace props.
 */
export function applyKeyValues(props: Readonly<Record<string, unknown>>, values: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...props };
  let style: Record<string, unknown> | undefined;
  const styleOf = () => (style ??= { ...((props.style as Record<string, unknown> | undefined) ?? {}) });
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined || isChannel(k)) continue;
    out[k] = v;
  }
  if (typeof values.opacity === "number") {
    const s = styleOf();
    s.opacity = typeof s.opacity === "number" ? s.opacity * values.opacity : values.opacity;
  }
  const tf = channelTransform(values);
  if (tf) {
    const s = styleOf();
    s.transform = typeof s.transform === "string" && s.transform.trim() && s.transform !== "none" ? `${tf} ${s.transform}` : tf;
  }
  if (style) out.style = style;
  return out;
}

/** Numeric value of keyframe text at a local frame (0 when invalid or not a number). For emitted TSX. */
export function keyNumberAt(text: string, localFrame: number, fps = 30): number {
  const v = evaluateKeyText(text, localFrame, fps);
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

/**
 * Style of keyframed channels (`{ opacity: "0:0 15:1" }`) at a local frame: `opacity` and a
 * `transform`. Emitted Swish TSX wraps keyed layers in a div with this style.
 */
export function keyStyle(channels: Readonly<Record<string, string>>, localFrame: number, fps = 30): { opacity?: number; transform?: string } {
  const values: Record<string, unknown> = {};
  for (const [k, text] of Object.entries(channels)) {
    if (!isChannel(k)) continue;
    const v = evaluateKeyText(text, localFrame, fps);
    if (typeof v === "number") values[k] = v;
  }
  return (applyKeyValues({}, values).style ?? {}) as { opacity?: number; transform?: string };
}
