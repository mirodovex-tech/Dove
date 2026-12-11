// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/media/decode/video-source.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Frame-exact video for renders and exports: our demuxers feed a WebCodecs
 * VideoDecoder, so `frameAt(t)` returns exactly the frame whose presentation
 * interval contains t, independent of <video> seeking, playback rate or
 * network timing. Sequential requests (the render case) keep decoding forward
 * from where the last one stopped; only backward or far jumps re-seek to a
 * keyframe.
 *
 * The top half is pure (index, lookup, decode planning) and runs in Node; the
 * VideoSource class needs WebCodecs and only touches it when called.
 */
import { demuxMp4, sampleData } from "../mp4-demux";
import { demuxWebm } from "../webm";
import { FrameCache } from "./frame-cache";

export type VideoContainer = "mp4" | "webm";

export type VideoSourceInfo = {
  /** Display size (after rotation). Frames from `frameAt` are in coded orientation. */
  width: number;
  height: number;
  /** Seconds, end of the last frame. */
  duration: number;
  fps: number;
  /** Clockwise display rotation in degrees (0, 90, 180, 270); `drawAt` applies it. */
  rotation: number;
  codec: string;
  hasAlpha: boolean;
  container: VideoContainer;
};

export type SampleEntry = {
  /** Position in decode (file) order. */
  decodeIndex: number;
  /** Position in presentation order. */
  presentIndex: number;
  /**
   * Presentation start in track ticks (`SampleIndex.timescale`), relative to
   * the timeline origin. Lookups compare in ticks so coarse timebases (1 ms
   * WebM, timescale-1000 MP4) stay frame-exact.
   */
  ticks: number;
  /** Presentation start in seconds; negative for frames an edit list hides before the start. */
  time: number;
  /** Presentation interval length in seconds (gap to the next frame). */
  duration: number;
  /** `time` in integer microseconds: the WebCodecs chunk timestamp and the cache key. */
  timestamp: number;
  durationUs: number;
  key: boolean;
  /** Highest decode index that must be fed before this frame can be output (B-frames). */
  feedThrough: number;
  data: Uint8Array;
  /** WebM alpha side data (BlockAdditional, id 1). */
  alpha?: Uint8Array;
};

export type SampleIndex = {
  container: VideoContainer;
  codec: string;
  description?: Uint8Array;
  /** Coded size. */
  width: number;
  height: number;
  rotation: number;
  hasAlpha: boolean;
  /** Ticks per second of `SampleEntry.ticks`. */
  timescale: number;
  fps: number;
  /** Seconds of visible timeline (clamped to the edit list when there is one). */
  duration: number;
  /** `duration` in ticks: lookups at or past it hold the last visible frame. */
  endTicks: number;
  /** Decode order. */
  samples: SampleEntry[];
  /** Presentation order (same objects). */
  byTime: SampleEntry[];
};

/** Raw per-sample input to `buildIndex`, in decode order, in integer ticks of the track timescale. */
export type RawSample = { pts: number; duration: number; key: boolean; data: Uint8Array; alpha?: Uint8Array };

/** The visible window of an MP4 edit list: where presentation starts (media ticks) and how long it lasts (seconds, 0 = to the end). */
export type EditWindow = { mediaTime: number; duration: number };

export type DecodePlan = {
  /** Decode index of the next sample to feed. Always a keyframe when `reset`. */
  startAt: number;
  /** Drop decoder state (reset + configure) before feeding. */
  reset: boolean;
};

/** Decoder progress used by `planDecode`. */
export type DecodeState = {
  /** Decode index of the last sample fed since the last reset; -1 when the decoder needs a keyframe. */
  lastFed: number;
  /** Highest timestamp (µs) output since the last reset; -Infinity when none. */
  lastOutput: number;
};

/* ------------------------------------------------------------------- pure */

/** Container from magic bytes: EBML header for WebM/Matroska, an ISO BMFF box type for MP4/MOV. */
export function detectContainer(bytes: Uint8Array): VideoContainer | null {
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "webm";
  if (bytes.length >= 8) {
    const type = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    if (["ftyp", "moov", "mdat", "free", "wide", "skip", "pnot"].includes(type)) return "mp4";
  }
  return null;
}

/** Common frame rates; a measured rate within 0.5% of one snaps to the nearest. */
const STANDARD_FPS = [24000 / 1001, 24, 25, 30000 / 1001, 30, 48, 50, 60000 / 1001, 60, 120];

/**
 * Frame rate from the mean interval over the whole track. A median gap would
 * read 33 or 34 ms for 30 fps in millisecond timebases; the mean of many
 * gaps averages the rounding out, and snapping recovers the exact rate.
 */
export function measureFps(frames: number, span: number): number {
  if (frames < 2 || !(span > 0)) return 0;
  const fps = (frames - 1) / span;
  // Nearest, not first match: 30 and 30000/1001 are only 0.1% apart.
  let best = 0;
  for (const std of STANDARD_FPS) if (Math.abs(fps - std) / std < 0.005 && (!best || Math.abs(fps - std) < Math.abs(fps - best))) best = std;
  return best || Math.round(fps * 1000) / 1000;
}

/**
 * Builds the index from decode-ordered samples. Presentation intervals are
 * taken from the gap to the next frame rather than the stored durations, so
 * intervals tile the timeline with no holes even when timestamps jitter.
 */
export function buildIndex(
  raw: RawSample[],
  timescale: number,
  meta: Omit<SampleIndex, "samples" | "byTime" | "fps" | "duration" | "endTicks" | "timescale">,
  edit?: EditWindow,
): SampleIndex {
  if (raw.length === 0) throw new Error(`the ${meta.container} video track has no samples`);
  if (!(timescale > 0)) throw new Error(`invalid ${meta.container} video timescale ${timescale}`);
  // The edit list says where presentation starts. Without one, rebase to the
  // first presented frame: MP4 B-frame streams start at a composition offset
  // that players hide.
  let origin = Infinity;
  for (const s of raw) origin = Math.min(origin, s.pts);
  if (edit) origin = edit.mediaTime;
  const samples: SampleEntry[] = raw.map((s, i) => ({
    decodeIndex: i,
    presentIndex: 0,
    ticks: s.pts - origin,
    time: (s.pts - origin) / timescale,
    duration: 0,
    timestamp: Math.round(((s.pts - origin) / timescale) * 1e6),
    durationUs: 0,
    key: s.key,
    feedThrough: i,
    data: s.data,
    alpha: s.alpha,
  }));
  const byTime = samples.slice().sort((a, b) => a.ticks - b.ticks || a.decodeIndex - b.decodeIndex);
  let maxDecode = -1;
  byTime.forEach((e, p) => {
    e.presentIndex = p;
    const next = byTime[p + 1];
    e.duration = next ? next.time - e.time : raw[e.decodeIndex].duration / timescale;
    e.durationUs = next ? next.timestamp - e.timestamp : Math.round(e.duration * 1e6);
    // A frame is output in presentation order, so every earlier-presented
    // frame has to be in the decoder before it can come out.
    maxDecode = Math.max(maxDecode, e.decodeIndex);
    e.feedThrough = maxDecode;
  });
  const first = byTime[0];
  const last = byTime[byTime.length - 1];
  const fps = measureFps(byTime.length, last.time - first.time);
  let lastTicks = raw[last.decodeIndex].duration;
  // WebM often leaves the last block without a duration; assume a typical frame.
  if (!(lastTicks > 0)) {
    lastTicks = byTime.length > 1 ? (last.ticks - first.ticks) / (byTime.length - 1) : 0;
    last.duration = lastTicks / timescale;
    last.durationUs = Math.round(last.duration * 1e6);
  }
  let endTicks = last.ticks + lastTicks;
  if (edit && edit.duration > 0) endTicks = Math.min(endTicks, Math.round(edit.duration * timescale));
  return { ...meta, timescale, fps, duration: endTicks / timescale, endTicks, samples, byTime };
}

const hex2 = (n: number) => n.toString(16).padStart(2, "0");

/** Pure: demux `bytes` (MP4/MOV or WebM) and index its first video track. */
export function buildSampleIndex(bytes: Uint8Array): SampleIndex {
  const container = detectContainer(bytes);
  if (!container) {
    const head = Array.from(bytes.subarray(0, 8), hex2).join(" ");
    throw new Error(`unrecognized video container (first bytes: ${head || "none"}); expected MP4/MOV or WebM`);
  }
  if (container === "mp4") {
    const file = demuxMp4(bytes);
    const track = file.tracks.find((t) => t.type === "video");
    if (!track) throw new Error("no video track in MP4 file");
    if (!track.codec) throw new Error(`MP4 video codec "${track.fourcc}" has no WebCodecs equivalent`);
    if (!track.width || !track.height) throw new Error("MP4 video track has no dimensions");
    if (track.samples.length === 0 && isFragmentedMp4(bytes)) {
      throw new Error("fragmented MP4 (moof/mdat) is not supported; remux it to a progressive file, e.g. ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4");
    }
    const raw = track.samples.map((s) => ({ pts: s.cts, duration: s.duration, key: s.key, data: sampleData(bytes, s) }));
    const edit = mp4EditWindow(bytes, track.id) ?? undefined;
    return buildIndex(raw, track.timescale, {
      container,
      codec: track.codec,
      description: track.description,
      width: track.width,
      height: track.height,
      rotation: track.rotation,
      hasAlpha: false,
    }, edit);
  }
  const file = demuxWebm(bytes);
  const track = file.tracks.find((t) => t.type === "video");
  if (!track) throw new Error("no video track in WebM file");
  let codec = track.codec;
  // Matroska H.264 keeps an avcC record in CodecPrivate; derive the real profile/level from it.
  if (track.codecId === "V_MPEG4/ISO/AVC" && track.codecPrivate && track.codecPrivate.length >= 4) {
    const d = track.codecPrivate;
    codec = `avc1.${hex2(d[1])}${hex2(d[2])}${hex2(d[3])}`;
  }
  if (!codec) throw new Error(`WebM video codec "${track.codecId}" has no WebCodecs equivalent`);
  if (!track.width || !track.height) throw new Error("WebM video track has no dimensions");
  const blocks = file.blocks.filter((b) => b.track === track.number);
  // Block times come back in ms with TimecodeScale applied; go back to the
  // file's own ticks (1 ms for the default scale) so lookups round like it does.
  const scale = file.timecodeScale > 0 ? file.timecodeScale : 1e6;
  const toTicks = (ms: number) => Math.round((ms * 1e6) / scale);
  const raw = blocks.map((b) => ({ pts: toTicks(b.time), duration: b.duration ? toTicks(b.duration) : 0, key: b.key, data: b.data, alpha: b.alpha }));
  const usesDescription = codec.startsWith("avc") || codec.startsWith("av01");
  return buildIndex(raw, 1e9 / scale, {
    container,
    codec,
    description: usesDescription ? track.codecPrivate : undefined,
    width: track.width,
    height: track.height,
    rotation: 0,
    hasAlpha: !!track.alpha && blocks.some((b) => b.alpha),
  });
}

/* ISO BMFF box walking for what mp4-demux does not expose (edit lists, fragments). */

type BoxSpan = { type: string; body: number; end: number };

function childBoxes(view: DataView, start: number, end: number): BoxSpan[] {
  const out: BoxSpan[] = [];
  let p = start;
  while (p + 8 <= end) {
    let size = view.getUint32(p);
    const type = String.fromCharCode(view.getUint8(p + 4), view.getUint8(p + 5), view.getUint8(p + 6), view.getUint8(p + 7));
    let body = p + 8;
    if (size === 1) {
      if (p + 16 > end) break;
      size = Number(view.getBigUint64(p + 8));
      body = p + 16;
    } else if (size === 0) size = end - p;
    if (size < body - p || p + size > end) break;
    out.push({ type, body, end: p + size });
    p += size;
  }
  return out;
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const child = (view: DataView, box: BoxSpan | undefined, type: string) => (box ? childBoxes(view, box.body, box.end).find((b) => b.type === type) : undefined);

/** True when the file carries movie fragments (top-level moof, or mvex in moov). */
export function isFragmentedMp4(bytes: Uint8Array): boolean {
  const view = viewOf(bytes);
  const top = childBoxes(view, 0, bytes.length);
  return top.some((b) => b.type === "moof") || !!child(view, top.find((b) => b.type === "moov"), "mvex");
}

/**
 * The visible window from track `trackId`'s edit list. Leading empty edits
 * (media_time -1) are skipped: the first real edit's media_time is where
 * presentation starts, and the summed durations of the real edits bound it.
 * Null when there is no edit list. Only the common single-window case is
 * modelled; later edits that jump around in the media are not.
 */
export function mp4EditWindow(bytes: Uint8Array, trackId: number): EditWindow | null {
  const view = viewOf(bytes);
  const moov = childBoxes(view, 0, bytes.length).find((b) => b.type === "moov");
  const mvhd = child(view, moov, "mvhd");
  if (!moov || !mvhd) return null;
  const movieScale = view.getUint32(mvhd.body + (view.getUint8(mvhd.body) === 1 ? 20 : 12));
  for (const trak of childBoxes(view, moov.body, moov.end)) {
    if (trak.type !== "trak") continue;
    const tkhd = child(view, trak, "tkhd");
    if (!tkhd || view.getUint32(tkhd.body + (view.getUint8(tkhd.body) === 1 ? 20 : 12)) !== trackId) continue;
    const elst = child(view, child(view, trak, "edts"), "elst");
    if (!elst || !movieScale) return null;
    const v1 = view.getUint8(elst.body) === 1;
    const count = view.getUint32(elst.body + 4);
    let p = elst.body + 8;
    let mediaTime: number | null = null;
    let duration = 0;
    for (let i = 0; i < count && p + (v1 ? 20 : 12) <= elst.end; i++) {
      const segment = v1 ? Number(view.getBigUint64(p)) : view.getUint32(p);
      const media = v1 ? Number(view.getBigInt64(p + 8)) : view.getInt32(p + 4);
      p += v1 ? 20 : 12;
      if (media < 0) continue;
      mediaTime ??= media;
      // A zero segment duration (fragmented files) means "to the end of the media".
      if (segment === 0) {
        duration = 0;
        break;
      }
      duration += segment / movieScale;
    }
    if (mediaTime === null) return null;
    return { mediaTime, duration };
  }
  return null;
}

/**
 * The sample whose presentation interval contains `seconds`. Like Remotion's
 * compositor, the request is first rounded to the nearest tick of the track
 * timebase and the latest frame at or before that tick wins: a 30 fps WebM
 * stores frame 2 at 67 ms, and a request at 2/30 s (66.67 ms) must land on it,
 * not on frame 1. The rounding also absorbs `frame / fps` float noise. Times
 * before the start clamp to the first visible frame and times at or past the
 * end hold the last one, which is what a render wants at the edges.
 */
export function findSampleAt(index: SampleIndex, seconds: number): SampleEntry {
  if (!Number.isFinite(seconds)) throw new Error(`frame time must be a finite number of seconds, got ${seconds}`);
  let t = Math.round(seconds * index.timescale);
  if (t >= index.endTicks) t = index.endTicks - 1;
  if (t < 0) t = 0;
  const list = index.byTime;
  if (t < list[0].ticks) return list[0];
  let lo = 0;
  let hi = list.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid].ticks <= t) lo = mid;
    else hi = mid - 1;
  }
  return list[lo];
}

/** Decode index of the last keyframe at or before decode index `i`. */
export function keyframeFor(index: SampleIndex, i: number): number {
  for (let k = i; k >= 0; k--) if (index.samples[k].key) return k;
  return 0;
}

/**
 * Where to resume feeding to reach decode index `target`. Continue forward
 * when the decoder is already on the target's GOP (or the target is fed but
 * still held in the reorder buffer); otherwise reset and start at the
 * target's keyframe. Jumping is also chosen when a newer keyframe lies ahead
 * of the decoder, since everything before it would be decoded for nothing.
 */
export function planDecode(index: SampleIndex, state: DecodeState, target: number): DecodePlan {
  if (target < 0 || target >= index.samples.length) throw new Error(`sample ${target} is out of range (0..${index.samples.length - 1})`);
  const key = keyframeFor(index, target);
  const { lastFed, lastOutput } = state;
  if (lastFed < 0) return { startAt: key, reset: true };
  if (target <= lastFed) {
    // Fed already: either still pending output (keep going) or emitted and gone (re-seek).
    return index.samples[target].timestamp > lastOutput ? { startAt: lastFed + 1, reset: false } : { startAt: key, reset: true };
  }
  if (key > lastFed + 1) return { startAt: key, reset: true };
  return { startAt: lastFed + 1, reset: false };
}

/** WebCodecs config for the index. Only avc/hevc/av1 take an out-of-band description. */
export function decoderConfig(index: SampleIndex): VideoDecoderConfig {
  const config: VideoDecoderConfig = { codec: index.codec, codedWidth: index.width, codedHeight: index.height, optimizeForLatency: true };
  if (index.description && /^(avc1|avc3|hvc1|hev1|av01)/.test(index.codec)) config.description = index.description;
  return config;
}

/** An 8-bit luma plane: `data[offset + y * stride + x]` for x < width, y < height. */
export type LumaPlane = { data: Uint8Array; offset: number; stride: number; width: number; height: number };

/** 8-bit formats whose first plane is full-resolution Y. */
const Y_FIRST_8BIT = new Set(["I420", "I420A", "I422", "I422A", "I444", "I444A", "NV12"]);

/** Copies a decoded alpha frame's Y plane out byte-exact; null when its format has no 8-bit Y plane. */
export async function alphaPlane(frame: Pick<VideoFrame, "format" | "visibleRect" | "allocationSize" | "copyTo">): Promise<LumaPlane | null> {
  const rect = frame.visibleRect;
  if (!frame.format || !Y_FIRST_8BIT.has(frame.format) || !rect) return null;
  const data = new Uint8Array(frame.allocationSize());
  const layout = await frame.copyTo(data);
  return { data, offset: layout[0].offset, stride: layout[0].stride, width: rect.width, height: rect.height };
}

/**
 * Writes `plane` into the A channel of a w x h RGBA buffer, untouched (no
 * range conversion). Nearest-neighbour scaling covers an alpha stream coded
 * at a different size than the color display size.
 */
export function writeAlpha(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number, plane: LumaPlane): void {
  const { data, offset, stride, width, height } = plane;
  for (let y = 0; y < h; y++) {
    const row = offset + Math.min(height - 1, Math.floor((y * height) / h)) * stride;
    for (let x = 0; x < w; x++) rgba[(y * w + x) * 4 + 3] = data[row + Math.min(width - 1, Math.floor((x * width) / w))];
  }
}

/* ---------------------------------------------------------------- browser */

/** How long the decoder may sit idle (queue empty, nothing output) before we feed one more sample. */
const IDLE_MS = 30;
/** Give up when a busy decoder produces nothing for this long. */
const STALL_MS = 10_000;
/** Upper bound on samples fed past `feedThrough` hoping for output (max H.264/HEVC DPB). */
const MAX_EXTRA = 16;
/** Keep at most this many chunks queued before waiting for the decoder to catch up. */
const MAX_QUEUE = 24;
/**
 * No output for this long while the decoder has work: assume its output
 * buffer pool is exhausted by frames we hold and hand one cached frame back.
 * Hardware decoders (D3D11/VA-API/VideoToolbox) allocate a fixed number of
 * output pictures; every VideoFrame we keep (cached or cloned) pins one, and
 * once all are pinned the decoder silently stops emitting until one closes.
 */
const STARVE_MS = 240;

export type VideoSourceOptions = {
  fetch?: typeof fetch;
  /**
   * Decoded frames kept for reuse (default 8). Each pins a decoder output
   * buffer; when a hardware decoder runs out of them the cache shrinks itself.
   */
  cacheSize?: number;
};

export class VideoSource {
  readonly info: VideoSourceInfo;
  readonly index: SampleIndex;
  private config: VideoDecoderConfig;
  private alphaConfig: VideoDecoderConfig | null;
  private decoder: VideoDecoder | null = null;
  private alphaDecoder: VideoDecoder | null = null;
  private cache: FrameCache<VideoFrame>;
  private lastFed = -1;
  private lastOutput = -Infinity;
  /** Samples beyond `feedThrough` this decoder turned out to need; learned so steady state never idles. */
  private extra = 0;
  private error: Error | null = null;
  private closed = false;
  private waiters: ((output: boolean) => void)[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private wantedTs: number | null = null;
  private wantedFrame: VideoFrame | null = null;
  private alphaNeedsKey = true;
  /** Samples were fed since the last configure/reset/flush. */
  private dirty = false;
  private alphaFed = new Set<number>();
  private pendingColor = new Map<number, VideoFrame>();
  private pendingAlpha = new Map<number, VideoFrame>();
  private canvas: OffscreenCanvas | null = null;
  /** Bumped on every reset so merges that finish afterwards drop their stale output. */
  private generation = 0;
  /** Alpha merges in flight (they await `copyTo`). */
  private merges = new Set<Promise<void>>();

  private constructor(index: SampleIndex, config: VideoDecoderConfig, alphaConfig: VideoDecoderConfig | null, cacheSize: number) {
    this.index = index;
    this.config = config;
    this.alphaConfig = alphaConfig;
    this.cache = new FrameCache<VideoFrame>(cacheSize);
    const swap = index.rotation === 90 || index.rotation === 270;
    this.info = {
      width: swap ? index.height : index.width,
      height: swap ? index.width : index.height,
      duration: index.duration,
      fps: index.fps,
      rotation: index.rotation,
      codec: index.codec,
      hasAlpha: !!alphaConfig,
      container: index.container,
    };
  }

  static isSupported(): boolean {
    return typeof VideoDecoder !== "undefined" && typeof EncodedVideoChunk !== "undefined" && typeof VideoFrame !== "undefined";
  }

  static async open(src: string | Uint8Array, opts: VideoSourceOptions = {}): Promise<VideoSource> {
    if (!VideoSource.isSupported()) throw new Error("VideoSource needs WebCodecs (VideoDecoder, EncodedVideoChunk, VideoFrame), which this environment does not provide");
    const bytes = typeof src === "string" ? await load(src, opts.fetch) : src;
    const index = buildSampleIndex(bytes);
    const config = decoderConfig(index);
    const support = await VideoDecoder.isConfigSupported(config).catch((e: unknown) => {
      throw new Error(`VideoDecoder rejected the config for ${index.codec}: ${message(e)}`);
    });
    if (!support.supported) throw new Error(`this browser cannot decode ${index.codec} at ${index.width}x${index.height} (${index.container}) with WebCodecs`);
    // WebM alpha is a second VP8/VP9 bitstream; decode it with its own decoder
    // and fold its luma into the color frame. Needs OffscreenCanvas to combine;
    // without it frames come out opaque and info.hasAlpha reports false.
    let alphaConfig: VideoDecoderConfig | null = null;
    if (index.hasAlpha && typeof OffscreenCanvas !== "undefined") {
      const c: VideoDecoderConfig = { codec: index.codec, codedWidth: index.width, codedHeight: index.height, optimizeForLatency: true };
      const ok = await VideoDecoder.isConfigSupported(c).then((r) => !!r.supported, () => false);
      if (ok) alphaConfig = c;
    }
    return new VideoSource(index, config, alphaConfig, opts.cacheSize ?? 8);
  }

  /** The frame whose presentation interval contains `seconds`. A fresh clone: the caller must close it. */
  frameAt(seconds: number): Promise<VideoFrame> {
    return this.serial(async () => {
      if (this.closed) throw new Error("VideoSource is closed");
      const entry = findSampleAt(this.index, seconds);
      const hit = this.cache.get(entry.timestamp);
      if (hit) return hit.clone();
      return this.decodeTo(entry);
    });
  }

  /** Draws the frame at `seconds` into the destination rect, applying the track's display rotation. */
  async drawAt(
    seconds: number,
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): Promise<void> {
    const frame = await this.frameAt(seconds);
    try {
      const r = this.info.rotation;
      if (!r) {
        ctx.drawImage(frame as unknown as CanvasImageSource, dx, dy, dw, dh);
        return;
      }
      const swap = r === 90 || r === 270;
      ctx.save();
      ctx.translate(dx + dw / 2, dy + dh / 2);
      ctx.rotate((r * Math.PI) / 180);
      const w = swap ? dh : dw;
      const h = swap ? dw : dh;
      ctx.drawImage(frame as unknown as CanvasImageSource, -w / 2, -h / 2, w, h);
      ctx.restore();
    } finally {
      frame.close();
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.teardown();
    this.cache.clear();
    this.wake(false);
  }

  /* -------------------------------------------------------------- internal */

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async decodeTo(entry: SampleEntry): Promise<VideoFrame> {
    if (this.error) this.teardown();
    this.ensureDecoder();
    const plan = planDecode(this.index, { lastFed: this.lastFed, lastOutput: this.lastOutput }, entry.decodeIndex);
    if (plan.reset) {
      // A decoder with nothing queued (fresh or just flushed) only needs its bookkeeping cleared.
      if (this.dirty) this.resetDecoder();
      else this.markReset();
    }
    const n = this.index.samples.length;
    const minFeed = Math.min(n - 1, entry.feedThrough + this.extra);
    const ts = entry.timestamp;
    this.wantedTs = ts;
    let i = plan.startAt;
    let busySince = 0;
    let starving = 0;
    try {
      while (!this.wantedFrame) {
        this.throwIfFailed(entry);
        if (i <= minFeed && this.decoder!.decodeQueueSize <= MAX_QUEUE) {
          this.feed(i++);
          continue;
        }
        // Everything needed is queued (or the queue is full): wait for output.
        const output = await this.waitForProgress(IDLE_MS);
        if (this.wantedFrame) break;
        this.throwIfFailed(entry);
        // Alpha frames can complete out of order, so only the plain path can tell a skip.
        if (!this.alphaDecoder && this.lastOutput > ts) throw new Error(`VideoDecoder skipped the frame at ${ts}µs (sample ${entry.decodeIndex}); the ${this.index.codec} stream may be corrupt`);
        if (output) {
          busySince = 0;
          starving = 0;
          continue;
        }
        const busy = this.decoder!.decodeQueueSize > 0 || this.merges.size > 0;
        if (!busy) {
          // Queue drained: keep feeding what the target needs.
          if (i <= minFeed) continue;
          if (i < n && i - entry.feedThrough <= MAX_EXTRA) {
            // The decoder holds more frames than the index implies (e.g. its DPB
            // size from the SPS); feed one more and remember the extra depth.
            this.extra = Math.max(this.extra, i - entry.feedThrough);
            this.feed(i++);
            continue;
          }
          await this.flush();
          if (!this.wantedFrame) throw new Error(`VideoDecoder never produced the frame at ${ts}µs (sample ${entry.decodeIndex}) even after a flush; the ${this.index.codec} stream may be corrupt`);
          continue;
        }
        // Input queued, nothing coming out. Each idle wait above lasted
        // IDLE_MS; count them instead of reading the wall clock.
        busySince += IDLE_MS;
        starving += IDLE_MS;
        if (starving >= STARVE_MS && this.relieve()) {
          starving = 0;
          continue;
        }
        if (busySince > STALL_MS) throw new Error(this.stallMessage(`stalled for ${STALL_MS / 1000}s`, ts));
      }
      const frame = this.wantedFrame;
      this.wantedFrame = null;
      return frame;
    } finally {
      this.wantedTs = null;
      if (this.wantedFrame) {
        this.wantedFrame.close();
        this.wantedFrame = null;
      }
    }
  }

  private ensureDecoder(): void {
    if (this.decoder) return;
    this.decoder = new VideoDecoder({ output: (f) => this.onColor(f), error: (e) => this.fail(e, "color") });
    this.decoder.configure(this.config);
    if (this.alphaConfig) {
      this.alphaDecoder = new VideoDecoder({ output: (f) => this.onAlpha(f), error: (e) => this.fail(e, "alpha") });
      this.alphaDecoder.configure(this.alphaConfig);
    }
    this.markReset();
  }

  private resetDecoder(): void {
    // reset() drops queued work cheaply (no flush wait); configure is required after it.
    this.decoder!.reset();
    this.decoder!.configure(this.config);
    if (this.alphaDecoder && this.alphaConfig) {
      this.alphaDecoder.reset();
      this.alphaDecoder.configure(this.alphaConfig);
    }
    this.markReset();
  }

  private markReset(): void {
    this.generation++;
    this.dirty = false;
    this.lastFed = -1;
    this.lastOutput = -Infinity;
    this.alphaNeedsKey = true;
    this.alphaFed.clear();
    for (const f of this.pendingColor.values()) f.close();
    for (const f of this.pendingAlpha.values()) f.close();
    this.pendingColor.clear();
    this.pendingAlpha.clear();
  }

  private teardown(): void {
    for (const d of [this.decoder, this.alphaDecoder]) if (d && d.state !== "closed") d.close();
    this.decoder = null;
    this.alphaDecoder = null;
    this.error = null;
    this.markReset();
  }

  private feed(i: number): void {
    const e = this.index.samples[i];
    try {
      this.decoder!.decode(new EncodedVideoChunk({ type: e.key ? "key" : "delta", timestamp: e.timestamp, duration: e.durationUs, data: e.data }));
      if (this.alphaDecoder && e.alpha && (e.key || !this.alphaNeedsKey)) {
        this.alphaDecoder.decode(new EncodedVideoChunk({ type: e.key ? "key" : "delta", timestamp: e.timestamp, duration: e.durationUs, data: e.alpha }));
        this.alphaNeedsKey = false;
        this.alphaFed.add(e.timestamp);
      }
    } catch (err) {
      throw new Error(`could not queue sample ${i} (${e.key ? "key" : "delta"}, ${e.timestamp}µs) for ${this.index.codec}: ${message(err)}`);
    }
    this.lastFed = i;
    this.dirty = true;
  }

  private async flush(): Promise<void> {
    try {
      const done = Promise.all([this.decoder!.flush(), this.alphaDecoder?.flush()]);
      // A flush only resolves once every frame is out, so a decoder starved of
      // output buffers never finishes it: hand cached frames back while waiting.
      let settled = false;
      void done.then(
        () => (settled = true),
        () => (settled = true),
      );
      let waited = 0;
      while (!settled) {
        await Promise.race([done, sleep(STARVE_MS)]);
        if (settled) break;
        if (this.relieve()) waited = 0;
        else if ((waited += STARVE_MS) > STALL_MS) throw new Error(this.stallMessage(`flush stalled for ${STALL_MS / 1000}s`, this.wantedTs ?? this.lastOutput));
      }
      await done;
      // Flushed outputs may still be merging their alpha; wait so the caller sees them.
      while (this.merges.size) await Promise.all(this.merges);
    } catch (err) {
      this.throwIfFailed();
      throw new Error(`VideoDecoder flush failed for ${this.index.codec}: ${message(err)}`);
    }
    // A flushed decoder only accepts a keyframe next.
    this.lastFed = -1;
    this.dirty = false;
    this.alphaNeedsKey = true;
  }

  private onColor(frame: VideoFrame): void {
    if (this.closed) return frame.close();
    const ts = frame.timestamp;
    if (!this.alphaFed.has(ts)) return this.store(frame);
    const alpha = this.pendingAlpha.get(ts);
    if (!alpha) {
      this.pendingColor.set(ts, frame);
      this.wake(true);
      return;
    }
    this.pendingAlpha.delete(ts);
    this.combine(frame, alpha);
  }

  private onAlpha(frame: VideoFrame): void {
    if (this.closed) return frame.close();
    const ts = frame.timestamp;
    const color = this.pendingColor.get(ts);
    if (!color) {
      this.pendingAlpha.get(ts)?.close();
      this.pendingAlpha.set(ts, frame);
      this.wake(true);
      return;
    }
    this.pendingColor.delete(ts);
    this.combine(color, frame);
  }

  /** Starts merging a color frame with its alpha frame; both are closed when done. */
  private combine(color: VideoFrame, alpha: VideoFrame): void {
    this.alphaFed.delete(color.timestamp);
    const generation = this.generation;
    const job: Promise<void> = this.merge(color, alpha, generation).finally(() => this.merges.delete(job));
    this.merges.add(job);
  }

  /**
   * VP8/VP9 alpha streams carry alpha directly in the Y plane at full range
   * (0..255), as libvpx and Chrome's own <video> read it. Drawing that frame
   * through a canvas would apply a limited-range YUV->RGB conversion
   * (1.164 * (Y - 16)) and crush faint edges, so the Y bytes are copied out
   * exactly with `copyTo` and written into A. The RGBA result becomes a
   * VideoFrame straight from the buffer, avoiding the premultiplied
   * round-trip of putImageData.
   */
  private async merge(color: VideoFrame, alpha: VideoFrame, generation: number): Promise<void> {
    const ts = color.timestamp;
    try {
      const w = color.displayWidth;
      const h = color.displayHeight;
      // Await before touching the shared canvas so concurrent merges cannot interleave on it.
      const plane = await alphaPlane(alpha);
      if (this.closed || generation !== this.generation) return;
      if (!this.canvas || this.canvas.width !== w || this.canvas.height !== h) this.canvas = new OffscreenCanvas(w, h);
      const ctx = this.canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("OffscreenCanvas 2D context unavailable");
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(color as unknown as CanvasImageSource, 0, 0, w, h);
      const px = ctx.getImageData(0, 0, w, h).data;
      if (plane) writeAlpha(px, w, h, plane);
      else {
        // Not a Y-first 8-bit format (or opaque): fall back to the canvas
        // conversion, where the grayscale frame's R channel approximates alpha.
        ctx.drawImage(alpha as unknown as CanvasImageSource, 0, 0, w, h);
        const mask = ctx.getImageData(0, 0, w, h).data;
        for (let p = 3; p < px.length; p += 4) px[p] = mask[p - 3];
      }
      const out = new VideoFrame(px, { format: "RGBA", codedWidth: w, codedHeight: h, timestamp: ts, duration: color.duration ?? undefined });
      this.store(out);
    } catch (err) {
      if (generation === this.generation) this.fail(new Error(`could not merge the alpha channel at ${ts}µs: ${message(err)}`), "alpha");
    } finally {
      color.close();
      alpha.close();
    }
  }

  private store(frame: VideoFrame): void {
    const ts = frame.timestamp;
    if (ts === this.wantedTs && !this.wantedFrame) this.wantedFrame = frame.clone();
    this.lastOutput = Math.max(this.lastOutput, ts);
    this.cache.set(ts, frame);
    this.wake(true);
  }

  /**
   * Closes the least recently used cached frame so a starved decoder gets an
   * output buffer back, and lowers the cache capacity to what this decoder
   * tolerates (never below one) so the next frames do not starve again.
   * False when there is nothing to give back.
   */
  private relieve(): boolean {
    if (!this.cache.evictOldest()) return false;
    this.cache.resize(Math.max(1, Math.min(this.cache.capacity, this.cache.size)));
    return true;
  }

  private stallMessage(what: string, ts: number): string {
    const q = this.decoder?.decodeQueueSize ?? 0;
    return (
      `VideoDecoder ${what} decoding ${this.index.codec} near ${ts}µs (${q} chunk${q === 1 ? "" : "s"} queued, ${this.cache.size} cached frame${this.cache.size === 1 ? "" : "s"}); ` +
      `if VideoFrames from frameAt() are kept open, close them: hardware decoders stop emitting when their output buffers are all held`
    );
  }

  private fail(e: unknown, which: "color" | "alpha"): void {
    this.error = new Error(`${which === "alpha" ? "alpha " : ""}VideoDecoder failed on ${this.index.codec} (${this.index.container}): ${message(e)}`);
    this.wake(false);
  }

  private throwIfFailed(entry?: SampleEntry): void {
    if (this.closed) throw new Error("VideoSource was closed while decoding");
    if (this.error) throw new Error(entry ? `${this.error.message} (while seeking to ${entry.time.toFixed(3)}s)` : this.error.message);
  }

  /** Resolves true on the next output, false after `ms` without one (or on error/close). */
  private waitForProgress(ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), ms);
      this.waiters.push((output) => {
        clearTimeout(timer);
        resolve(output);
      });
    });
  }

  private wake(output: boolean): void {
    const list = this.waiters;
    this.waiters = [];
    for (const w of list) w(output);
  }
}

async function load(src: string, f: typeof fetch | undefined): Promise<Uint8Array> {
  const fetcher = f ?? globalThis.fetch;
  if (!fetcher) throw new Error(`cannot load ${src}: no fetch implementation available`);
  let res: Response;
  try {
    res = await fetcher(src);
  } catch (e) {
    throw new Error(`failed to fetch video ${src}: ${message(e)}`);
  }
  if (!res.ok) throw new Error(`failed to fetch video ${src}: HTTP ${res.status} ${res.statusText}`.trim());
  return new Uint8Array(await res.arrayBuffer());
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
