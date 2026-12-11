// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/pitch-bridge.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Live pitch for the player (`toneFrequency`), so a pitched sound starts with
 * no silence: while the exact pitch-shifted copy (pitched-preview.ts) is being
 * made, the media element itself is routed through Web Audio into an
 * AudioWorklet running the streaming shifter (src/lib/media/audio/stream-pitch.ts,
 * same factor as the export), then a gain node. When the copy is playing in
 * step, media.tsx crossfades from the live route to the copy (both gains ramp).
 *
 * A routed element stays captured by its MediaElementSource (Web Audio cannot
 * give it back): its level then always comes from the gain node (the element
 * is unmuted at volume 1) and its shift is set per sync (1 = straight through).
 * When the layer lets go of the element (unmount, aux copy swapped),
 * `releaseRoute` disconnects source, shifter and gain and stops the processor
 * (its process() returns false), so no worklet keeps running for a gone layer.
 * The source itself is kept per element so a remount of the same element
 * (StrictMode, Suspense) can be routed again.
 *
 * Browser only. The AudioContext is created after the first user activation
 * (earlier ones start suspended and log warnings); until then, and where
 * AudioWorklet is missing, `liveReady()` stays false and the player falls back
 * to waiting for the copy.
 */
import { useEffect, useSyncExternalStore } from "react";
import { createStreamPitchShifter } from "../media/audio/stream-pitch";

const PROCESSOR = "sui-stream-pitch";
/** Port message that stops the processor for good (process() returns false). */
const STOP = "stop";
/** Gain ramp time constant (s): level changes and the handoff settle in ~4x this. */
export const LIVE_RAMP_SEC = 0.012;

type Route = {
  ctx: AudioContext;
  source: AudioNode;
  shifter: AudioWorkletNode;
  gain: GainNode;
  factor: number;
  level: number;
};

/** Source of the worklet module: the shifter's own source text plus a thin processor. */
export function workletSource(): string {
  return `const createStreamPitchShifter = (${createStreamPitchShifter.toString()});
class SuiStreamPitch extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.shifter = createStreamPitchShifter(sampleRate, o.factor || 1);
    this.stopped = false;
    this.port.onmessage = (e) => {
      if (e.data === ${JSON.stringify(STOP)}) this.stopped = true;
      else this.shifter.setFactor(e.data);
    };
  }
  process(inputs, outputs) {
    if (this.stopped) return false;
    const out = outputs[0];
    if (out && out.length) this.shifter.process(inputs[0] || [], out);
    return true;
  }
}
registerProcessor(${JSON.stringify(PROCESSOR)}, SuiStreamPitch);
`;
}

let ctx: AudioContext | null = null;
let ready = false;
let starting: Promise<void> | null = null;
const listeners = new Set<() => void>();
const routes = new WeakMap<HTMLMediaElement, Route>();
/** An element's MediaElementSource: made once per element (a second one throws), reused on re-route. */
const sources = new WeakMap<HTMLMediaElement, AudioNode>();

function notify() {
  for (const l of listeners) l();
}

function activated(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return ua ? ua.hasBeenActive : true;
}

function start(): Promise<void> {
  if (starting) return starting;
  starting = (async () => {
    const Ctx = globalThis.AudioContext;
    if (!Ctx || typeof AudioWorkletNode === "undefined") return;
    const c = new Ctx({ latencyHint: "interactive" });
    if (!c.audioWorklet) return;
    const url = URL.createObjectURL(new Blob([workletSource()], { type: "text/javascript" }));
    try {
      await c.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    if (c.state === "suspended") await c.resume().catch(() => {});
    ctx = c;
    ready = true;
    notify();
  })().catch(() => {});
  return starting;
}

/** Starts the live route's AudioContext now or at the first user activation. */
export function prepareLive(): void {
  if (typeof window === "undefined" || starting) return;
  if (activated()) {
    void start();
    return;
  }
  const go = () => {
    window.removeEventListener("pointerdown", go, true);
    window.removeEventListener("keydown", go, true);
    void start();
  };
  window.addEventListener("pointerdown", go, true);
  window.addEventListener("keydown", go, true);
}

/** True once the live route can be used. */
export function liveReady(): boolean {
  return ready;
}

/** While `enabled`: prepares the live route and reports when it is usable. */
export function useLivePitch(enabled: boolean): boolean {
  useEffect(() => {
    if (enabled) prepareLive();
  }, [enabled]);
  const isReady = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    liveReady,
    () => false,
  );
  return enabled && isReady;
}

/** Minimal Web Audio surface the route needs (a real AudioContext, or a fake in tests). */
export type RouteContext = Pick<AudioContext, "currentTime" | "state" | "resume" | "createGain" | "destination"> & {
  createMediaElementSource(m: HTMLMediaElement): AudioNode;
};

/**
 * Wires `m` as source -> shifter -> gain -> destination on `c`, reusing the
 * element's source from `known` when it was routed before.
 */
export function buildRoute(c: RouteContext, m: HTMLMediaElement, makeShifter: () => AudioWorkletNode, known: WeakMap<HTMLMediaElement, AudioNode>): Route {
  let source = known.get(m);
  if (!source) {
    source = c.createMediaElementSource(m);
    known.set(m, source);
  }
  const shifter = makeShifter();
  const gain = c.createGain();
  gain.gain.value = 0;
  source.connect(shifter).connect(gain).connect(c.destination);
  return { ctx: c as AudioContext, source, shifter, gain, factor: 1, level: 0 };
}

/** Disconnects a route's nodes and stops its processor (process() then returns false). */
export function teardownRoute(r: Route): void {
  for (const n of [r.source, r.shifter, r.gain]) {
    try {
      n.disconnect();
    } catch {
      /* already disconnected */
    }
  }
  try {
    r.shifter.port.postMessage(STOP);
    r.shifter.port.close?.();
  } catch {
    /* port gone */
  }
}

/** The element's route, creating it when `create` is set (or the element was routed before) and the live route is ready. */
export function routeOf(m: HTMLMediaElement, create: boolean): Route | null {
  const have = routes.get(m);
  // An element released before is still captured by its source: it only sounds through a route.
  if (have || !(create || sources.has(m)) || !ctx || !ready) return have ?? null;
  const c = ctx;
  try {
    const r = buildRoute(c, m, () => new AudioWorkletNode(c, PROCESSOR, { numberOfInputs: 1, numberOfOutputs: 1, processorOptions: { factor: 1 } }), sources);
    routes.set(m, r);
    return r;
  } catch {
    return null;
  }
}

/**
 * Releases the element's route when its layer lets go of it: the nodes are
 * disconnected and the processor stops. Returns whether there was a route.
 * The element stays captured by its (now silent) source; routing it again
 * (same element remounted) builds a fresh shifter and gain on that source.
 */
export function releaseRoute(m: HTMLMediaElement | null | undefined): boolean {
  if (!m) return false;
  const r = routes.get(m);
  if (!r) return false;
  routes.delete(m);
  teardownRoute(r);
  return true;
}

/** Sets a routed element's shift and level (ramped); resumes the context while sounding. */
export function applyRoute(r: Route, factor: number, level: number): void {
  if (r.factor !== factor) {
    r.factor = factor;
    r.shifter.port.postMessage(factor);
  }
  if (r.level !== level) {
    r.level = level;
    r.gain.gain.setTargetAtTime(level, r.ctx.currentTime, LIVE_RAMP_SEC);
  }
  if (level > 0 && r.ctx.state === "suspended") void r.ctx.resume().catch(() => {});
}

/** How far (s) the copy may be off the film's time when it takes over. */
export const HANDOFF_SLACK = 0.04;

/**
 * Whether the exact copy (`aux`) can take over from the live route now: at
 * once while the film is paused (as soon as it has data), else when it is
 * playing at the film's time.
 */
export function canHandOff(aux: { readyState: number; paused: boolean; seeking: boolean; currentTime: number }, playing: boolean, target: number, tolerance = HANDOFF_SLACK): boolean {
  if (!playing) return aux.readyState >= 2;
  return aux.readyState >= 3 && !aux.paused && !aux.seeking && Math.abs(aux.currentTime - target) <= tolerance;
}

/** Debug/verification view of an element's route (null when not routed). */
export function routeInfo(m: HTMLMediaElement): { factor: number; level: number } | null {
  const r = routes.get(m);
  return r ? { factor: r.factor, level: r.level } : null;
}
