// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/pitched-preview.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Preview pitch (`toneFrequency`): a media element can only shift pitch together with speed,
 * so the player plays a pitch-shifted copy of the sound instead. The copy is made with the
 * same `pitchShift` the export mixer uses (src/lib/media/audio/mix.ts), encoded as WAV and
 * played from an object URL, so the preview sounds like the export. Browser only; the result
 * is cached per (src, factor). Renders never use this (they mix from the registry).
 *
 * The copy is made in time-boxed slices (steps.ts), so the film keeps drawing while a long
 * sound is processed; until it is ready the player shifts the original live
 * (pitch-bridge.ts), so there is no silent gap. Mounting the layer (also while it is
 * premounted) starts the work, so a premounted clip usually has its copy when it starts.
 */
import { useEffect, useState } from "react";
import { pitchShift, pitchStretchSteps } from "../media/audio/pitch";
import { runSliced } from "../media/audio/steps";
import { nowSeconds } from "../motion/dom/ticker";
import { encodeWav } from "../media/wav";

export type PitchedState = { status: "off" } | { status: "pending" } | { status: "ready"; url: string } | { status: "error"; message: string };

const cache = new Map<string, Promise<string>>();

/** WAV bytes of the pitch-shifted sound (pure; the export mixer runs the same pitchShift). */
export function pitchedWav(channels: Float32Array[], sampleRate: number, factor: number): Uint8Array {
  return encodeWav(factor === 1 ? channels : pitchShift(channels, sampleRate, factor), sampleRate, { bitDepth: 16 });
}

/** Slice budget (ms) for making the copy: about React's own scheduler slice. */
const SLICE_MS = 5;

/** Gives the thread back for one task (MessageChannel: not throttled like setTimeout). */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      resolve();
    };
    ch.port2.postMessage(0);
  });
}

/** `pitchedWav` made in slices between browser tasks (same bytes). */
export async function pitchedWavSliced(channels: Float32Array[], sampleRate: number, factor: number, pause: () => Promise<void> = nextTask, now: () => number = () => nowSeconds() * 1000): Promise<Uint8Array> {
  const out = factor === 1 ? channels : await runSliced(pitchStretchSteps(channels, sampleRate, 1, factor), SLICE_MS, now, pause);
  await pause();
  return encodeWav(out, sampleRate, { bitDepth: 16 });
}

/** Cache key; factors are rounded so float noise does not re-render the copy. */
export function pitchedKey(src: string, factor: number): string {
  return `${Math.round(factor * 1000) / 1000}|${src}`;
}

/** Object URL of `src` with every frequency multiplied by `factor` (same length). */
export function pitchedPreviewUrl(src: string, factor: number): Promise<string> {
  const key = pitchedKey(src, factor);
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const res = await fetch(src);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const Ctx = globalThis.OfflineAudioContext;
      if (!Ctx) throw new Error("Web Audio is not available");
      const buf = await new Ctx(1, 1, 48000).decodeAudioData(await res.arrayBuffer());
      const channels = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c).slice());
      const wav = await pitchedWavSliced(channels, buf.sampleRate, factor);
      return URL.createObjectURL(new Blob([wav as BlobPart], { type: "audio/wav" }));
    })();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** The pitched copy for the player while `enabled` (tone != 1, not rendering); "off" otherwise. */
export function usePitchedSrc(src: string, factor: number, enabled: boolean): PitchedState {
  const key = enabled && factor !== 1 && src ? pitchedKey(src, factor) : "";
  const [state, setState] = useState<{ key: string; s: PitchedState }>({ key: "", s: { status: "off" } });
  useEffect(() => {
    if (!key) return;
    let live = true;
    pitchedPreviewUrl(src, factor).then(
      (url) => live && setState({ key, s: { status: "ready", url } }),
      (e: unknown) => live && setState({ key, s: { status: "error", message: e instanceof Error ? e.message : String(e) } }),
    );
    return () => {
      live = false;
    };
  }, [key, src, factor]);
  if (!key) return { status: "off" };
  return state.key === key ? state.s : { status: "pending" };
}
