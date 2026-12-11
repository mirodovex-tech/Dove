// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/media/wav.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * WAV (RIFF/WAVE) encode and decode for audio export and tests.
 *
 * Integer PCM quantizes as round(x * 2^(bits-1)) clamped to the signed
 * range, and decodes as n / 2^(bits-1) (ffmpeg's convention), so samples on
 * the k / 2^(bits-1) grid round-trip exactly.
 */

export type WavEncodeOptions = { bitDepth?: 16 | 24 | 32; float?: boolean };
export type WavDecoded = {
  sampleRate: number;
  channels: Float32Array[];
  bitDepth: number;
  float: boolean;
};

const FORMAT_PCM = 1;
const FORMAT_FLOAT = 3;
const FORMAT_EXTENSIBLE = 0xfffe;
// KSDATAFORMAT_SUBTYPE_* GUIDs share this tail after the 2-byte format code.
const GUID_TAIL = [0x00, 0x00, 0x00, 0x00, 0x10, 0x00, 0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71];
// dwChannelMask for common layouts (mono, stereo, 3.0, quad, 5.0, 5.1, 6.1, 7.1).
const CHANNEL_MASKS = [0, 0x4, 0x3, 0x7, 0x33, 0x37, 0x3f, 0x13f, 0x63f];

/**
 * Interleaves `channels` into a WAV file. Shorter channels are padded with
 * silence; samples clamp to [-1, 1] and NaN becomes 0. `float: true` writes
 * 32-bit IEEE float (ignores `bitDepth`). WAVE_FORMAT_EXTENSIBLE is used for
 * more than two channels or more than 16 bits, as the spec asks.
 */
export function encodeWav(channels: Float32Array[], sampleRate: number, opts: WavEncodeOptions = {}): Uint8Array {
  const nch = channels.length;
  if (nch < 1 || nch > 0xffff) throw new Error(`wav: bad channel count ${nch}`);
  if (!Number.isInteger(sampleRate) || sampleRate <= 0) throw new Error(`wav: bad sample rate ${sampleRate}`);
  const float = opts.float === true;
  const bits = float ? 32 : (opts.bitDepth ?? 16);
  if (bits !== 16 && bits !== 24 && bits !== 32) throw new Error(`wav: unsupported bit depth ${bits}`);

  const frames = channels.reduce((n, c) => Math.max(n, c.length), 0);
  const bytesPer = bits / 8;
  const blockAlign = bytesPer * nch;
  // These header fields are 16/32 bits wide and DataView would silently wrap.
  if (blockAlign > 0xffff) throw new Error(`wav: ${nch} channels x ${bits} bits overflows blockAlign`);
  if (sampleRate > 0xffffffff || sampleRate * blockAlign > 0xffffffff)
    throw new Error(`wav: sample rate ${sampleRate} overflows the 32-bit rate fields`);
  const dataSize = frames * blockAlign;
  const extensible = nch > 2 || bits > 16;
  const fmtSize = extensible ? 40 : 16;
  const pad = dataSize & 1;
  const riffSize = 4 + (8 + fmtSize) + (8 + dataSize + pad);
  if (riffSize > 0xffffffff) throw new Error("wav: data exceeds the 4 GiB RIFF limit");

  const out = new Uint8Array(8 + riffSize);
  const v = new DataView(out.buffer);
  let p = 0;
  const tag = (s: string) => {
    for (let i = 0; i < 4; i++) out[p++] = s.charCodeAt(i);
  };
  const u16 = (x: number) => {
    v.setUint16(p, x, true);
    p += 2;
  };
  const u32 = (x: number) => {
    v.setUint32(p, x, true);
    p += 4;
  };

  tag("RIFF");
  u32(riffSize);
  tag("WAVE");
  tag("fmt ");
  u32(fmtSize);
  const code = float ? FORMAT_FLOAT : FORMAT_PCM;
  u16(extensible ? FORMAT_EXTENSIBLE : code);
  u16(nch);
  u32(sampleRate);
  u32(sampleRate * blockAlign);
  u16(blockAlign);
  u16(bits);
  if (extensible) {
    u16(22); // cbSize
    u16(bits); // valid bits per sample
    u32(CHANNEL_MASKS[nch] ?? 0);
    u16(code);
    for (const b of GUID_TAIL) out[p++] = b;
  }
  tag("data");
  u32(dataSize);

  const scale = 2 ** (bits - 1);
  const max = scale - 1;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < nch; c++) {
      const ch = channels[c];
      let s = i < ch.length ? ch[i] : 0;
      s = s > 1 ? 1 : s < -1 ? -1 : s === s ? s : 0;
      if (float) {
        v.setFloat32(p, s, true);
      } else {
        const n = Math.min(max, Math.round(s * scale));
        if (bits === 16) v.setInt16(p, n, true);
        else if (bits === 32) v.setInt32(p, n, true);
        else {
          out[p] = n & 255;
          out[p + 1] = (n >> 8) & 255;
          out[p + 2] = (n >> 16) & 255;
        }
      }
      p += bytesPer;
    }
  }
  return out; // pad byte (if any) is already zero
}

/**
 * Decodes PCM 8/16/24/32-bit and IEEE float 32/64 WAV, plain or
 * WAVE_FORMAT_EXTENSIBLE, plus RF64 (ds64) for > 4 GiB files. Unknown chunks
 * (LIST, fact, cue, ...) are skipped; a data chunk whose size runs past the
 * end (streamed writers leave 0xFFFFFFFF) is clamped to what's there. A data
 * size of 0 with bytes after it also means "to end of file" (unpatched
 * placeholder), unless the RIFF size is consistent and those bytes start a
 * valid chunk header, i.e. a genuinely empty data chunk followed by LIST etc.
 */
export function decodeWav(bytes: Uint8Array): WavDecoded {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  if (bytes.length < 12) throw new Error("wav: file too short");
  const riff = tag(0);
  const riffSize = v.getUint32(4, true);
  // Printable FourCC plus a size that fits the file: audio rarely looks like this.
  const isChunkAt = (at: number) => {
    if (at + 8 > bytes.length) return false;
    for (let i = 0; i < 4; i++) if (bytes[at + i] < 0x20 || bytes[at + i] > 0x7e) return false;
    return at + 8 + v.getUint32(at + 4, true) <= bytes.length;
  };
  if ((riff !== "RIFF" && riff !== "RF64") || tag(8) !== "WAVE") throw new Error("wav: not a RIFF/WAVE file");

  let fmt: { code: number; nch: number; rate: number; align: number; bits: number } | null = null;
  let ds64Data = -1;
  let data: Uint8Array | null = null;
  let p = 12;
  while (p + 8 <= bytes.length) {
    const id = tag(p);
    let size = v.getUint32(p + 4, true);
    const body = p + 8;
    if (id === "ds64" && size >= 16) {
      ds64Data = v.getUint32(body + 8, true) + v.getUint32(body + 12, true) * 2 ** 32;
    } else if (id === "fmt ") {
      if (size < 16) throw new Error("wav: fmt chunk too short");
      let code = v.getUint16(body, true);
      if (code === FORMAT_EXTENSIBLE) {
        if (size < 40) throw new Error("wav: extensible fmt chunk too short");
        code = v.getUint16(body + 24, true);
      }
      fmt = {
        code,
        nch: v.getUint16(body + 2, true),
        rate: v.getUint32(body + 4, true),
        align: v.getUint16(body + 12, true),
        bits: v.getUint16(body + 14, true),
      };
    } else if (id === "data") {
      if (riff === "RF64" && size === 0xffffffff && ds64Data >= 0) size = ds64Data;
      else if (size === 0 && body < bytes.length && (riffSize === 0xffffffff || riffSize + 8 <= body || !isChunkAt(body)))
        size = bytes.length - body;
      data = bytes.subarray(body, Math.min(bytes.length, body + size));
      break;
    }
    p = body + size + (size & 1);
  }
  if (!fmt) throw new Error("wav: missing fmt chunk");
  if (!data) throw new Error("wav: missing data chunk");

  const { code, nch, rate, bits } = fmt;
  const float = code === FORMAT_FLOAT;
  if (code !== FORMAT_PCM && !float) throw new Error(`wav: unsupported format code ${code}`);
  if (float ? bits !== 32 && bits !== 64 : bits !== 8 && bits !== 16 && bits !== 24 && bits !== 32)
    throw new Error(`wav: unsupported ${float ? "float" : "PCM"} bit depth ${bits}`);
  if (nch < 1) throw new Error("wav: zero channels");
  const bytesPer = bits / 8;
  const align = Math.max(fmt.align, bytesPer * nch);
  const frames = Math.floor(data.length / align);
  const channels = Array.from({ length: nch }, () => new Float32Array(frames));
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const scale = 1 / 2 ** (bits - 1);

  for (let i = 0; i < frames; i++) {
    const base = i * align;
    for (let c = 0; c < nch; c++) {
      const at = base + c * bytesPer;
      let s: number;
      if (float) s = bits === 32 ? dv.getFloat32(at, true) : dv.getFloat64(at, true);
      else if (bits === 8) s = (data[at] - 128) / 128; // 8-bit WAV is unsigned
      else if (bits === 16) s = dv.getInt16(at, true) * scale;
      else if (bits === 24) s = (((data[at + 2] << 24) | (data[at + 1] << 16) | (data[at] << 8)) >> 8) * scale;
      else s = dv.getInt32(at, true) * scale;
      channels[c][i] = s;
    }
  }
  return { sampleRate: rate, channels, bitDepth: bits, float };
}
