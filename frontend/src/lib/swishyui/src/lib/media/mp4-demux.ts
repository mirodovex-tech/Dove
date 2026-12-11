// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/media/mp4-demux.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * MP4 / MOV demuxer (progressive ISO BMFF): tracks, codec configuration,
 * sample tables, keyframes and rotation, plus WebCodecs codec strings, so
 * samples can be fed straight to VideoDecoder / AudioDecoder.
 */
import { ByteReader } from "./bytes";

export type Mp4Sample = {
  /** Byte offset in the file. */
  offset: number;
  size: number;
  /** Decode timestamp, in track timescale. */
  dts: number;
  /** Composition (presentation) timestamp, in track timescale. */
  cts: number;
  duration: number;
  key: boolean;
};

export type Mp4Track = {
  id: number;
  type: "video" | "audio" | "other";
  /** Sample entry fourcc: avc1, hvc1, hev1, vp09, av01, mp4a, Opus, ... */
  fourcc: string;
  /** WebCodecs codec string, when known. */
  codec?: string;
  timescale: number;
  /** In track timescale. */
  duration: number;
  width?: number;
  height?: number;
  /** Display rotation in degrees (0, 90, 180, 270). */
  rotation: number;
  sampleRate?: number;
  channels?: number;
  /** Codec configuration record (avcC, hvcC, vpcC, av1C, AudioSpecificConfig, OpusHead). */
  description?: Uint8Array;
  samples: Mp4Sample[];
};

export type Mp4File = {
  /** Movie duration in seconds. */
  duration: number;
  tracks: Mp4Track[];
  brand: string;
};

type Box = { type: string; start: number; body: number; end: number };

function boxes(r: ByteReader, start: number, end: number): Box[] {
  const out: Box[] = [];
  let p = start;
  while (p + 8 <= end) {
    r.pos = p;
    let size = r.u32();
    const type = r.ascii(4);
    let body = p + 8;
    if (size === 1) {
      size = r.u64();
      body = p + 16;
    } else if (size === 0) size = end - p;
    if (size < 8 || p + size > end) break;
    out.push({ type, start: p, body, end: p + size });
    p += size;
  }
  return out;
}

const find = (r: ByteReader, parent: Box | { body: number; end: number }, type: string) => boxes(r, parent.body, parent.end).find((b) => b.type === type);
const path = (r: ByteReader, parent: Box | { body: number; end: number }, ...types: string[]) => {
  let cur: Box | { body: number; end: number } | undefined = parent;
  for (const t of types) {
    cur = cur && find(r, cur, t);
    if (!cur) return undefined;
  }
  return cur as Box;
};

const hex2 = (n: number) => n.toString(16).padStart(2, "0");

function avcCodec(avcC: Uint8Array): string {
  return `avc1.${hex2(avcC[1])}${hex2(avcC[2])}${hex2(avcC[3])}`.toLowerCase();
}

function hevcCodec(fourcc: string, h: Uint8Array): string {
  const r = new ByteReader(h);
  r.u8();
  const b = r.u8();
  const space = ["", "A", "B", "C"][b >> 6];
  const tier = (b >> 5) & 1 ? "H" : "L";
  const profile = b & 31;
  const compat = r.u32();
  const constraint = r.take(6);
  const level = r.u8();
  let rev = 0;
  for (let i = 0; i < 32; i++) rev |= ((compat >>> i) & 1) << (31 - i);
  const cons = [...constraint];
  while (cons.length && cons[cons.length - 1] === 0) cons.pop();
  return [fourcc, `${space}${profile}`, (rev >>> 0).toString(16), `${tier}${level}`, ...cons.map((c) => c.toString(16))].join(".");
}

function vp9Codec(vpcC: Uint8Array): string {
  const r = new ByteReader(vpcC, 4); // full box header
  const profile = r.u8();
  const level = r.u8();
  const bitDepth = r.u8() >> 4;
  return `vp09.${String(profile).padStart(2, "0")}.${String(level).padStart(2, "0")}.${String(bitDepth).padStart(2, "0")}`;
}

function av1Codec(av1C: Uint8Array): string {
  const b1 = av1C[1];
  const b2 = av1C[2];
  const profile = b1 >> 5;
  const level = b1 & 31;
  const tier = b2 >> 7 ? "H" : "M";
  const high = (b2 >> 6) & 1;
  const twelve = (b2 >> 5) & 1;
  const depth = high ? (twelve ? 12 : 10) : 8;
  return `av01.${profile}.${String(level).padStart(2, "0")}${tier}.${String(depth).padStart(2, "0")}`;
}

/** Parses an esds box body and returns { objectType, asc } (AudioSpecificConfig). */
function parseEsds(r: ByteReader, start: number, end: number): { objectType: number; asc?: Uint8Array } {
  r.pos = start + 4; // version + flags
  const readLen = () => {
    let n = 0;
    for (let i = 0; i < 4; i++) {
      const b = r.u8();
      n = (n << 7) | (b & 127);
      if (!(b & 128)) break;
    }
    return n;
  };
  let objectType = 0;
  let asc: Uint8Array | undefined;
  while (r.pos < end) {
    const tag = r.u8();
    const len = readLen();
    const next = r.pos + len;
    if (tag === 0x03) {
      r.u16();
      const flags = r.u8();
      if (flags & 0x80) r.u16();
      if (flags & 0x40) r.skip(r.u8());
      if (flags & 0x20) r.u16();
      continue; // children follow inline
    }
    if (tag === 0x04) {
      objectType = r.u8();
      r.skip(12);
      continue;
    }
    if (tag === 0x05) asc = r.take(len);
    r.pos = next;
  }
  return { objectType, asc };
}

function rotationFrom(a: number, b: number): number {
  const deg = Math.round((Math.atan2(b, a) * 180) / Math.PI);
  return ((deg % 360) + 360) % 360;
}

export function demuxMp4(bytes: Uint8Array): Mp4File {
  const r = new ByteReader(bytes);
  const top = boxes(r, 0, bytes.length);
  const ftyp = top.find((b) => b.type === "ftyp");
  let brand = "";
  if (ftyp) {
    r.pos = ftyp.body;
    brand = r.ascii(4);
  }
  const moov = top.find((b) => b.type === "moov");
  if (!moov) throw new Error("not an MP4: no moov box (fragmented or truncated file?)");
  const mvhd = find(r, moov, "mvhd")!;
  r.pos = mvhd.body;
  const v = r.u8();
  r.skip(3);
  let movieScale: number;
  let movieDuration: number;
  if (v === 1) {
    r.skip(16);
    movieScale = r.u32();
    movieDuration = r.u64();
  } else {
    r.skip(8);
    movieScale = r.u32();
    movieDuration = r.u32();
  }

  const tracks: Mp4Track[] = [];
  for (const trak of boxes(r, moov.body, moov.end).filter((b) => b.type === "trak")) {
    const tkhd = find(r, trak, "tkhd")!;
    r.pos = tkhd.body;
    const tv = r.u8();
    r.skip(3);
    r.skip(tv === 1 ? 16 : 8);
    const id = r.u32();
    r.skip(4);
    r.skip(tv === 1 ? 8 : 4);
    r.skip(8 + 2 + 2 + 2 + 2);
    const m = [r.fixed32(), r.fixed32()];
    r.skip(4 * 7);
    const tw = r.fixed32();
    const th = r.fixed32();

    const mdhd = path(r, trak, "mdia", "mdhd")!;
    r.pos = mdhd.body;
    const mv = r.u8();
    r.skip(3);
    r.skip(mv === 1 ? 16 : 8);
    const timescale = r.u32();
    const duration = mv === 1 ? r.u64() : r.u32();

    const hdlr = path(r, trak, "mdia", "hdlr")!;
    r.pos = hdlr.body + 8;
    const handler = r.ascii(4);
    const type = handler === "vide" ? "video" : handler === "soun" ? "audio" : "other";

    const stbl = path(r, trak, "mdia", "minf", "stbl");
    if (!stbl) continue;
    const stsd = find(r, stbl, "stsd")!;
    r.pos = stsd.body + 8;
    const entryStart = r.pos;
    const entrySize = r.u32();
    const fourcc = r.ascii(4);
    const entryEnd = entryStart + entrySize;
    const track: Mp4Track = { id, type, fourcc, timescale, duration, rotation: rotationFrom(m[0], m[1]), samples: [] };
    if (type === "video") {
      r.pos = entryStart + 8 + 24;
      track.width = r.u16();
      track.height = r.u16();
      const children = boxes(r, entryStart + 8 + 78, entryEnd);
      const cfg = children.find((c) => ["avcC", "hvcC", "vpcC", "av1C"].includes(c.type));
      if (cfg) {
        track.description = bytes.slice(cfg.body, cfg.end);
        if (cfg.type === "avcC") track.codec = avcCodec(track.description);
        else if (cfg.type === "hvcC") track.codec = hevcCodec(fourcc, track.description);
        else if (cfg.type === "vpcC") track.codec = vp9Codec(track.description);
        else if (cfg.type === "av1C") track.codec = av1Codec(track.description);
        if (cfg.type === "vpcC" || cfg.type === "av1C") track.description = undefined;
      }
      if (!track.width && tw) track.width = tw;
      if (!track.height && th) track.height = th;
    } else if (type === "audio") {
      r.pos = entryStart + 8 + 8;
      const version = r.u16();
      r.skip(6);
      track.channels = r.u16();
      r.skip(6);
      track.sampleRate = r.u32() >>> 16;
      if (version === 2) {
        // QuickTime v2 sound description: real rate is a float64 after the fixed fields.
        r.pos = entryStart + 8 + 28 + 4;
        track.sampleRate = Math.round(r.f64());
        track.channels = r.u32();
      }
      const childStart = entryStart + 8 + 28 + (version === 1 ? 16 : version === 2 ? 36 : 0);
      const children = boxes(r, childStart, entryEnd);
      const esds = children.find((c) => c.type === "esds") ?? boxes(r, childStart, entryEnd).flatMap((c) => (c.type === "wave" ? boxes(r, c.body, c.end) : [])).find((c) => c.type === "esds");
      if (esds) {
        const { objectType, asc } = parseEsds(r, esds.body, esds.end);
        track.description = asc?.slice();
        if (objectType === 0x40 && asc) track.codec = `mp4a.40.${asc[0] >> 3}`;
        else if (objectType === 0x6b || objectType === 0x69) track.codec = "mp3";
      }
      const dOps = children.find((c) => c.type === "dOps");
      if (fourcc === "Opus") {
        track.codec = "opus";
        if (dOps) track.description = opusHeadFromDops(bytes.subarray(dOps.body, dOps.end));
      }
      if (fourcc === "lpcm" || fourcc === "sowt" || fourcc === "twos") track.codec = "pcm";
    }

    // sample tables
    const read = (t: string) => find(r, stbl, t);
    const sizes: number[] = [];
    const stsz = read("stsz");
    const stz2 = read("stz2");
    if (stsz) {
      r.pos = stsz.body + 4;
      const fixed = r.u32();
      const count = r.u32();
      for (let i = 0; i < count; i++) sizes.push(fixed || r.u32());
    } else if (stz2) {
      r.pos = stz2.body + 4 + 3;
      const field = r.u8();
      const count = r.u32();
      for (let i = 0; i < count; i++) sizes.push(field === 16 ? r.u16() : field === 8 ? r.u8() : i % 2 ? r.bytes[r.pos++] & 15 : r.bytes[r.pos] >> 4);
    }
    const chunks: number[] = [];
    const stco = read("stco");
    const co64 = read("co64");
    if (stco) {
      r.pos = stco.body + 4;
      const n = r.u32();
      for (let i = 0; i < n; i++) chunks.push(r.u32());
    } else if (co64) {
      r.pos = co64.body + 4;
      const n = r.u32();
      for (let i = 0; i < n; i++) chunks.push(r.u64());
    }
    const stsc: { first: number; count: number }[] = [];
    const stscBox = read("stsc");
    if (stscBox) {
      r.pos = stscBox.body + 4;
      const n = r.u32();
      for (let i = 0; i < n; i++) {
        const first = r.u32();
        const count = r.u32();
        r.u32();
        stsc.push({ first, count });
      }
    }
    const durations: number[] = [];
    const stts = read("stts");
    if (stts) {
      r.pos = stts.body + 4;
      const n = r.u32();
      for (let i = 0; i < n; i++) {
        const count = r.u32();
        const delta = r.u32();
        for (let k = 0; k < count; k++) durations.push(delta);
      }
    }
    const ctsOffsets: number[] = [];
    const ctts = read("ctts");
    if (ctts) {
      r.pos = ctts.body;
      const cv = r.u8();
      r.skip(3);
      const n = r.u32();
      for (let i = 0; i < n; i++) {
        const count = r.u32();
        const off = cv === 1 ? r.i32() : r.u32();
        for (let k = 0; k < count; k++) ctsOffsets.push(off);
      }
    }
    let keys: Set<number> | null = null;
    const stss = read("stss");
    if (stss) {
      r.pos = stss.body + 4;
      const n = r.u32();
      keys = new Set();
      for (let i = 0; i < n; i++) keys.add(r.u32() - 1);
    }

    let sample = 0;
    let dts = 0;
    for (let c = 0; c < chunks.length; c++) {
      let per = 0;
      for (const e of stsc) if (e.first - 1 <= c) per = e.count;
      let offset = chunks[c];
      for (let k = 0; k < per && sample < sizes.length; k++, sample++) {
        const d = durations[sample] ?? durations[durations.length - 1] ?? 0;
        track.samples.push({ offset, size: sizes[sample], dts, cts: dts + (ctsOffsets[sample] ?? 0), duration: d, key: keys ? keys.has(sample) : true });
        offset += sizes[sample];
        dts += d;
      }
    }
    tracks.push(track);
  }
  return { duration: movieScale ? movieDuration / movieScale : 0, tracks, brand };
}

/** Converts an MP4 dOps box body to an Ogg OpusHead (what WebCodecs expects as description). */
function opusHeadFromDops(d: Uint8Array): Uint8Array {
  const r = new ByteReader(d);
  r.u8();
  const channels = r.u8();
  const preSkip = r.u16();
  const rate = r.u32();
  const gain = r.i16();
  const family = r.u8();
  const head = new Uint8Array(19 + (family ? 2 + channels : 0));
  const v = new DataView(head.buffer);
  head.set([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64]);
  head[8] = 1;
  head[9] = channels;
  v.setUint16(10, preSkip, true);
  v.setUint32(12, rate, true);
  v.setInt16(16, gain, true);
  head[18] = family;
  if (family) head.set(d.subarray(11), 19);
  return head;
}

/** The sample bytes for a sample of `file` loaded from `bytes`. */
export function sampleData(bytes: Uint8Array, s: Mp4Sample): Uint8Array {
  return bytes.subarray(s.offset, s.offset + s.size);
}

/** Index of the last keyframe at or before presentation time `t` (track timescale). */
export function keyframeBefore(track: Mp4Track, t: number): number {
  let best = 0;
  for (let i = 0; i < track.samples.length; i++) {
    const s = track.samples[i];
    if (s.cts > t) break;
    if (s.key) best = i;
  }
  return best;
}
