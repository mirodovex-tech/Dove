// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/media/webm.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * WebM / Matroska: demuxer and muxer. WebM: video VP8, VP9, AV1 (with VP8/VP9
 * alpha via BlockAdditions), audio Opus and Vorbis. With `docType:
 * "matroska"` (.mkv) the muxer also takes H.264, H.265, AAC, FLAC and 16-bit
 * PCM. Clusters start on video keyframes; Cues are written so players can seek.
 */
import { ByteReader, ByteWriter } from "./bytes";

const ID = {
  EBML: 0x1a45dfa3,
  EBMLVersion: 0x4286,
  EBMLReadVersion: 0x42f7,
  EBMLMaxIDLength: 0x42f2,
  EBMLMaxSizeLength: 0x42f3,
  DocType: 0x4282,
  DocTypeVersion: 0x4287,
  DocTypeReadVersion: 0x4285,
  Segment: 0x18538067,
  SeekHead: 0x114d9b74,
  Info: 0x1549a966,
  TimecodeScale: 0x2ad7b1,
  Duration: 0x4489,
  MuxingApp: 0x4d80,
  WritingApp: 0x5741,
  Tracks: 0x1654ae6b,
  TrackEntry: 0xae,
  TrackNumber: 0xd7,
  TrackUID: 0x73c5,
  TrackType: 0x83,
  FlagLacing: 0x9c,
  CodecID: 0x86,
  CodecPrivate: 0x63a2,
  CodecDelay: 0x56aa,
  SeekPreRoll: 0x56bb,
  DefaultDuration: 0x23e383,
  Video: 0xe0,
  PixelWidth: 0xb0,
  PixelHeight: 0xba,
  AlphaMode: 0x53c0,
  Audio: 0xe1,
  SamplingFrequency: 0xb5,
  Channels: 0x9f,
  BitDepth: 0x6264,
  Cluster: 0x1f43b675,
  Timecode: 0xe7,
  SimpleBlock: 0xa3,
  BlockGroup: 0xa0,
  Block: 0xa1,
  BlockDuration: 0x9b,
  ReferenceBlock: 0xfb,
  BlockAdditions: 0x75a1,
  BlockMore: 0xa6,
  BlockAddID: 0xee,
  BlockAdditional: 0xa5,
  DiscardPadding: 0x75a2,
  Cues: 0x1c53bb6b,
  CuePoint: 0xbb,
  CueTime: 0xb3,
  CueTrackPositions: 0xb7,
  CueTrack: 0xf7,
  CueClusterPosition: 0xf1,
  Void: 0xec,
  Tags: 0x1254c367,
  Chapters: 0x1043a770,
  Attachments: 0x1941a469,
} as const;

/* ------------------------------------------------------------ EBML reading */

function readVint(r: ByteReader, keepMarker: boolean): number {
  const first = r.u8();
  let len = 1;
  let mask = 0x80;
  while (len <= 8 && !(first & mask)) {
    len++;
    mask >>= 1;
  }
  if (len > 8) throw new Error("invalid EBML vint");
  let v = keepMarker ? first : first & (mask - 1);
  let allOnes = (first & (mask - 1)) === mask - 1;
  for (let i = 1; i < len; i++) {
    const b = r.u8();
    if (b !== 0xff) allOnes = false;
    v = v * 256 + b;
  }
  if (!keepMarker && allOnes) return -1; // unknown size
  return v;
}

type El = { id: number; start: number; data: number; end: number; unknown: boolean };

function readEl(r: ByteReader, limit: number): El | null {
  if (r.pos >= limit) return null;
  const start = r.pos;
  const id = readVint(r, true);
  const size = readVint(r, false);
  const data = r.pos;
  const unknown = size < 0;
  return { id, start, data, end: unknown ? limit : Math.min(limit, data + size), unknown };
}

function children(r: ByteReader, el: { data: number; end: number }): El[] {
  const out: El[] = [];
  r.pos = el.data;
  while (r.pos < el.end) {
    const c = readEl(r, el.end);
    if (!c) break;
    out.push(c);
    r.pos = c.end;
  }
  return out;
}

const uint = (r: ByteReader, el: El) => {
  r.pos = el.data;
  let v = 0;
  for (let i = el.data; i < el.end; i++) v = v * 256 + r.u8();
  return v;
};
const float = (r: ByteReader, el: El) => {
  r.pos = el.data;
  return el.end - el.data === 4 ? r.f32() : r.f64();
};
const str = (r: ByteReader, el: El) => {
  r.pos = el.data;
  return new TextDecoder().decode(r.take(el.end - el.data)).replace(/\0+$/, "");
};
const bin = (r: ByteReader, el: El) => r.bytes.slice(el.data, el.end);

export type WebmTrack = {
  number: number;
  type: "video" | "audio" | "other";
  codecId: string;
  /** WebCodecs codec string. */
  codec?: string;
  codecPrivate?: Uint8Array;
  width?: number;
  height?: number;
  alpha?: boolean;
  sampleRate?: number;
  channels?: number;
};

export type WebmBlock = {
  track: number;
  /** Milliseconds (TimecodeScale applied). */
  time: number;
  key: boolean;
  data: Uint8Array;
  /** Alpha channel bitstream (BlockAddID 1), if present. */
  alpha?: Uint8Array;
  duration?: number;
};

export type WebmFile = { duration: number; timecodeScale: number; tracks: WebmTrack[]; blocks: WebmBlock[] };

const codecFor = (id: string): string | undefined =>
  ({ V_VP8: "vp8", V_VP9: "vp09.00.10.08", V_AV1: "av01.0.08M.08", A_OPUS: "opus", A_VORBIS: "vorbis", "V_MPEG4/ISO/AVC": "avc1.42001f", A_AAC: "mp4a.40.2", A_FLAC: "flac" })[id];

function parseBlock(r: ByteReader, start: number, end: number, simple: boolean, clusterTime: number, scale: number): WebmBlock & { lacing: number } {
  r.pos = start;
  const track = readVint(r, false);
  const rel = r.i16();
  const flags = r.u8();
  const lacing = (flags >> 1) & 3;
  return { track, time: ((clusterTime + rel) * scale) / 1e6, key: simple ? !!(flags & 0x80) : false, data: r.bytes.slice(r.pos, end), lacing };
}

/** Splits laced frames (Xiph, fixed or EBML lacing) into separate blocks. */
function unlace(b: WebmBlock & { lacing: number }, frameMs: number): WebmBlock[] {
  if (!b.lacing) return [b];
  const r = new ByteReader(b.data);
  const count = r.u8() + 1;
  const sizes: number[] = [];
  if (b.lacing === 1) {
    for (let i = 0; i < count - 1; i++) {
      let s = 0;
      let x: number;
      do {
        x = r.u8();
        s += x;
      } while (x === 255);
      sizes.push(s);
    }
  } else if (b.lacing === 3) {
    let s = readVint(r, false);
    sizes.push(s);
    for (let i = 1; i < count - 1; i++) {
      const start = r.pos;
      const raw = readVint(r, false);
      const len = r.pos - start;
      const bias = 2 ** (7 * len - 1) - 1;
      s += raw - bias;
      sizes.push(s);
    }
  }
  const rest = b.data.length - r.pos;
  if (b.lacing === 2) for (let i = 0; i < count - 1; i++) sizes.push(rest / count);
  sizes.push(rest - sizes.reduce((a, c) => a + c, 0));
  const out: WebmBlock[] = [];
  let o = r.pos;
  sizes.forEach((s, i) => {
    out.push({ track: b.track, time: b.time + i * frameMs, key: b.key, data: b.data.slice(o, o + s) });
    o += s;
  });
  return out;
}

export function demuxWebm(bytes: Uint8Array): WebmFile {
  const r = new ByteReader(bytes);
  const header = readEl(r, bytes.length);
  if (!header || header.id !== ID.EBML) throw new Error("not a WebM/Matroska file");
  r.pos = header.end;
  const seg = readEl(r, bytes.length);
  if (!seg || seg.id !== ID.Segment) throw new Error("no Segment element");
  let scale = 1_000_000;
  let duration = 0;
  const tracks: WebmTrack[] = [];
  const blocks: WebmBlock[] = [];
  r.pos = seg.data;
  while (r.pos < seg.end) {
    const el = readEl(r, seg.end);
    if (!el) break;
    if (el.id === ID.Info) {
      for (const c of children(r, el)) {
        if (c.id === ID.TimecodeScale) scale = uint(r, c);
        if (c.id === ID.Duration) duration = float(r, c);
      }
    } else if (el.id === ID.Tracks) {
      for (const te of children(r, el).filter((c) => c.id === ID.TrackEntry)) {
        const t: WebmTrack = { number: 0, type: "other", codecId: "" };
        for (const c of children(r, te)) {
          if (c.id === ID.TrackNumber) t.number = uint(r, c);
          else if (c.id === ID.TrackType) {
            const v = uint(r, c);
            t.type = v === 1 ? "video" : v === 2 ? "audio" : "other";
          } else if (c.id === ID.CodecID) t.codecId = str(r, c);
          else if (c.id === ID.CodecPrivate) t.codecPrivate = bin(r, c);
          else if (c.id === ID.Video)
            for (const v of children(r, c)) {
              if (v.id === ID.PixelWidth) t.width = uint(r, v);
              if (v.id === ID.PixelHeight) t.height = uint(r, v);
              if (v.id === ID.AlphaMode) t.alpha = uint(r, v) === 1;
            }
          else if (c.id === ID.Audio)
            for (const a of children(r, c)) {
              if (a.id === ID.SamplingFrequency) t.sampleRate = float(r, a);
              if (a.id === ID.Channels) t.channels = uint(r, a);
            }
        }
        t.codec = codecFor(t.codecId);
        tracks.push(t);
      }
    } else if (el.id === ID.Cluster) {
      let clusterTime = 0;
      r.pos = el.data;
      while (r.pos < el.end) {
        const c = readEl(r, el.end);
        if (!c) break;
        // An unknown-size cluster ends where the next top-level element starts.
        if (el.unknown && (c.id === ID.Cluster || c.id === ID.Cues || c.id === ID.Tags)) {
          r.pos = c.start;
          break;
        }
        if (c.id === ID.Timecode) clusterTime = uint(r, c);
        else if (c.id === ID.SimpleBlock) {
          const track = tracks.find((t) => t.number === new ByteReader(bytes, c.data).u8() - 0x80);
          const frameMs = track?.type === "audio" ? 20 : 1000 / 30;
          blocks.push(...unlace(parseBlock(r, c.data, c.end, true, clusterTime, scale), frameMs));
        } else if (c.id === ID.BlockGroup) {
          let block: (WebmBlock & { lacing: number }) | undefined;
          let alpha: Uint8Array | undefined;
          let hasRef = false;
          let blockDuration: number | undefined;
          for (const g of children(r, c)) {
            if (g.id === ID.Block) block = parseBlock(r, g.data, g.end, false, clusterTime, scale);
            else if (g.id === ID.ReferenceBlock) hasRef = true;
            else if (g.id === ID.BlockDuration) blockDuration = (uint(r, g) * scale) / 1e6;
            else if (g.id === ID.BlockAdditions)
              for (const more of children(r, g).filter((m) => m.id === ID.BlockMore)) {
                let addId = 1;
                let data: Uint8Array | undefined;
                for (const m of children(r, more)) {
                  if (m.id === ID.BlockAddID) addId = uint(r, m);
                  if (m.id === ID.BlockAdditional) data = bin(r, m);
                }
                if (addId === 1) alpha = data;
              }
          }
          if (block) blocks.push({ ...block, key: !hasRef, alpha, duration: blockDuration });
        }
        r.pos = c.end;
      }
      if (!el.unknown) r.pos = el.end;
      continue;
    }
    r.pos = el.end;
  }
  // Durations from next block time when missing.
  const byTrack = new Map<number, WebmBlock[]>();
  for (const b of blocks) byTrack.set(b.track, [...(byTrack.get(b.track) ?? []), b]);
  for (const list of byTrack.values()) {
    list.sort((a, b) => a.time - b.time);
    for (let i = 0; i < list.length; i++) list[i].duration ??= i + 1 < list.length ? list[i + 1].time - list[i].time : undefined;
  }
  return { duration: (duration * scale) / 1e6, timecodeScale: scale, tracks, blocks };
}

/* ------------------------------------------------------------ EBML writing */

function vintSize(n: number): Uint8Array {
  for (let len = 1; len <= 8; len++) {
    if (n < 2 ** (7 * len) - 1) {
      const out = new Uint8Array(len);
      let v = n;
      for (let i = len - 1; i >= 0; i--) {
        out[i] = v & 255;
        v = Math.floor(v / 256);
      }
      out[0] |= 1 << (8 - len);
      return out;
    }
  }
  throw new Error("EBML size too large");
}

function idBytes(id: number): number[] {
  const out: number[] = [];
  let v = id;
  while (v > 0) {
    out.unshift(v & 255);
    v = Math.floor(v / 256);
  }
  return out;
}

type Node = { id: number; value: Uint8Array | Node[] };

const uintBytes = (v: number) => {
  const out: number[] = [];
  let x = v;
  do {
    out.unshift(x & 255);
    x = Math.floor(x / 256);
  } while (x > 0);
  return new Uint8Array(out);
};
const u = (id: number, v: number): Node => ({ id, value: uintBytes(v) });
/** Signed integer element holding a non-negative value (top bit kept clear). */
const sint = (id: number, v: number): Node => {
  const bytes = uintBytes(v);
  return { id, value: bytes[0] & 0x80 ? new Uint8Array([0, ...bytes]) : bytes };
};
const f64 = (id: number, v: number): Node => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setFloat64(0, v);
  return { id, value: b };
};
const s = (id: number, v: string): Node => ({ id, value: new TextEncoder().encode(v) });
const b = (id: number, v: Uint8Array): Node => ({ id, value: v });
const n = (id: number, kids: Node[]): Node => ({ id, value: kids });

function encode(node: Node): Uint8Array {
  const body = Array.isArray(node.value) ? concat(node.value.map(encode)) : node.value;
  return concat([new Uint8Array(idBytes(node.id)), vintSize(body.length), body]);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export type WebmMuxTrack =
  | {
      type: "video";
      /** h264 / h265 need `docType: "matroska"`. */
      codec: "vp8" | "vp9" | "av1" | "h264" | "h265";
      width: number;
      height: number;
      alpha?: boolean;
      /** av1C for AV1, avcC for H.264, hvcC for H.265 (required for the last two). */
      codecPrivate?: Uint8Array;
    }
  | {
      type: "audio";
      /** aac / flac / pcm-s16 need `docType: "matroska"`. */
      codec: "opus" | "vorbis" | "aac" | "flac" | "pcm-s16";
      sampleRate: number;
      channels: number;
      /** OpusHead, Vorbis headers, AAC AudioSpecificConfig, or FLAC "fLaC" + metadata blocks. */
      codecPrivate?: Uint8Array;
      /**
       * CodecDelay in ns: decoded audio to skip at the start (encoder priming;
       * the Opus pre-skip). Block times count it, players subtract it. Opus
       * defaults to 6.5 ms (312 samples), other codecs to none.
       */
      codecDelay?: number;
    };

/** One encoded frame; frames of a track are given in decode order, `time` is the presentation time. */
export type WebmMuxFrame = {
  data: Uint8Array;
  /** ms */
  time: number;
  key: boolean;
  alpha?: Uint8Array;
  /** DiscardPadding in ns: decoded audio to drop at the end of this block (the last packet's padding). */
  discardPadding?: number;
};

export type WebmMuxOptions = {
  writingApp?: string;
  /** "webm" (default) or "matroska" for .mkv, which allows H.264/H.265/AAC/FLAC/PCM. */
  docType?: "webm" | "matroska";
};

const CODEC_IDS = {
  vp8: "V_VP8",
  vp9: "V_VP9",
  av1: "V_AV1",
  h264: "V_MPEG4/ISO/AVC",
  h265: "V_MPEGH/ISO/HEVC",
  opus: "A_OPUS",
  vorbis: "A_VORBIS",
  aac: "A_AAC",
  flac: "A_FLAC",
  "pcm-s16": "A_PCM/INT/LIT",
} as const;
const WEBM_CODECS: readonly string[] = ["vp8", "vp9", "av1", "opus", "vorbis"];

function opusHead(channels: number, sampleRate: number): Uint8Array {
  const h = new Uint8Array(19);
  h.set([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64, 1, channels]);
  const v = new DataView(h.buffer);
  v.setUint16(10, 312, true);
  v.setUint32(12, sampleRate, true);
  return h;
}

/** Muxes encoded frames (ms timestamps) into a WebM / Matroska file with clusters on keyframes and cues. */
export function muxWebm(input: { track: WebmMuxTrack; frames: WebmMuxFrame[] }[], opts: WebmMuxOptions = {}): Uint8Array {
  const docType = opts.docType ?? "webm";
  for (const { track } of input) {
    if (docType === "webm" && !WEBM_CODECS.includes(track.codec)) throw new Error(`WebM cannot carry ${track.codec}; use docType "matroska" (.mkv)`);
    if ((track.codec === "h264" || track.codec === "h265") && !track.codecPrivate) throw new Error(`Matroska ${track.codec} needs the decoder configuration record (codecPrivate)`);
  }
  // Interleave by time without reordering a track: frames with B-frame reordering keep decode order.
  const all = input.flatMap((t, i) => {
    let run = -Infinity;
    return t.frames.map((f, k) => {
      run = Math.max(run, f.time);
      return { ...f, track: i + 1, video: t.track.type === "video", order: run, k };
    });
  });
  all.sort((a, b) => a.order - b.order || (a.track === b.track ? a.k - b.k : a.video ? -1 : 1));
  const duration = Math.max(0, ...input.map((t) => {
    const last = t.frames[t.frames.length - 1];
    if (!last) return 0;
    const prev = t.frames[t.frames.length - 2];
    // Presented end: an audio track's priming (CodecDelay) and final padding do not play.
    const trimmed = t.track.type === "audio" ? ((t.track.codecDelay ?? (t.track.codec === "opus" ? 6_500_000 : 0)) + (last.discardPadding ?? 0)) / 1e6 : 0;
    return last.time + (prev ? last.time - prev.time : 0) - trimmed;
  }));

  const trackNodes = input.map(({ track }, i) => {
    const kids: Node[] = [u(ID.TrackNumber, i + 1), u(ID.TrackUID, i + 1), u(ID.FlagLacing, 0), s(ID.CodecID, CODEC_IDS[track.codec])];
    if (track.type === "video") {
      kids.push(u(ID.TrackType, 1));
      if (track.codecPrivate) kids.push(b(ID.CodecPrivate, track.codecPrivate));
      kids.push(n(ID.Video, [u(ID.PixelWidth, track.width), u(ID.PixelHeight, track.height), ...(track.alpha ? [u(ID.AlphaMode, 1)] : [])]));
    } else {
      kids.push(u(ID.TrackType, 2));
      const priv = track.codecPrivate ?? (track.codec === "opus" ? opusHead(track.channels, track.sampleRate) : undefined);
      if (priv) kids.push(b(ID.CodecPrivate, priv));
      const delay = track.codecDelay ?? (track.codec === "opus" ? 6_500_000 : 0);
      if (delay > 0) kids.push(u(ID.CodecDelay, Math.round(delay)));
      if (track.codec === "opus") kids.push(u(ID.SeekPreRoll, 80_000_000));
      kids.push(n(ID.Audio, [f64(ID.SamplingFrequency, track.sampleRate), u(ID.Channels, track.channels), ...(track.codec === "pcm-s16" ? [u(ID.BitDepth, 16)] : [])]));
    }
    return n(ID.TrackEntry, kids);
  });

  const header = encode(
    n(ID.EBML, [u(ID.EBMLVersion, 1), u(ID.EBMLReadVersion, 1), u(ID.EBMLMaxIDLength, 4), u(ID.EBMLMaxSizeLength, 8), s(ID.DocType, docType), u(ID.DocTypeVersion, 4), u(ID.DocTypeReadVersion, 2)]),
  );
  const info = encode(n(ID.Info, [u(ID.TimecodeScale, 1_000_000), s(ID.MuxingApp, "SwishyUI"), s(ID.WritingApp, opts.writingApp ?? "SwishyUI"), f64(ID.Duration, duration)]));
  const tracks = encode(n(ID.Tracks, trackNodes));

  // Clusters: start a new one on each video keyframe (or every 5 s, or when the 16-bit offset would overflow).
  const hasVideo = input.some((t) => t.track.type === "video");
  const clusters: { time: number; frames: typeof all }[] = [];
  for (const f of all) {
    const cur = clusters[clusters.length - 1];
    const startNew = !cur || (hasVideo ? f.video && f.key : false) || f.time - cur.time > 5000 || f.time - cur.time > 32000;
    if (startNew) clusters.push({ time: Math.floor(f.time), frames: [f] });
    else cur.frames.push(f);
  }
  const clusterBytes = clusters.map((c) =>
    encode(
      n(ID.Cluster, [
        u(ID.Timecode, c.time),
        ...c.frames.map((f): Node => {
          const head = new ByteWriter(8);
          head.bytes(vintSize(f.track)).i16(Math.round(f.time - c.time)).u8(f.alpha || (f.discardPadding ?? 0) > 0 ? 0 : f.key ? 0x80 : 0);
          const block = concat([head.result(), f.data]);
          if (f.discardPadding && f.discardPadding > 0 && !f.alpha) return n(ID.BlockGroup, [b(ID.Block, block), sint(ID.DiscardPadding, Math.round(f.discardPadding))]);
          if (!f.alpha) return b(ID.SimpleBlock, block);
          return n(ID.BlockGroup, [
            b(ID.Block, block),
            n(ID.BlockAdditions, [n(ID.BlockMore, [u(ID.BlockAddID, 1), b(ID.BlockAdditional, f.alpha)])]),
            ...(f.key ? [] : [{ id: ID.ReferenceBlock, value: new Uint8Array([0xff]) } as Node]),
          ]);
        }),
      ]),
    ),
  );
  // Cues point at cluster positions relative to the segment data start.
  let pos = info.length + tracks.length;
  const cuePoints: Node[] = [];
  const videoTrack = input.findIndex((t) => t.track.type === "video") + 1 || 1;
  clusters.forEach((c, i) => {
    cuePoints.push(n(ID.CuePoint, [u(ID.CueTime, c.time), n(ID.CueTrackPositions, [u(ID.CueTrack, videoTrack), u(ID.CueClusterPosition, pos)])]));
    pos += clusterBytes[i].length;
  });
  const cues = encode(n(ID.Cues, cuePoints));
  const segmentBody = concat([info, tracks, ...clusterBytes, cues]);
  return concat([header, new Uint8Array(idBytes(ID.Segment)), vintSize(segmentBody.length), segmentBody]);
}
