// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/compat/colors.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * CSS color parsing and interpolateColors() with Remotion's output: each
 * channel interpolated in sRGB (alpha quantized to 8 bits), clamped, and
 * printed as `rgba(r, g, b, a)`. Parses hex, rgb(a), hsl(a), hwb, named
 * colors, transparent, oklab, oklch, lab and lch.
 */
import { interpolate, type InterpolateOptions } from "./interpolate";

/** [r, g, b] 0..255 integers, a 0..1 (8-bit steps). */
export type RGBA = [number, number, number, number];

const NAMED: Record<string, string> = {
  aliceblue: "f0f8ff", antiquewhite: "faebd7", aqua: "00ffff", aquamarine: "7fffd4", azure: "f0ffff", beige: "f5f5dc", bisque: "ffe4c4",
  black: "000000", blanchedalmond: "ffebcd", blue: "0000ff", blueviolet: "8a2be2", brown: "a52a2a", burlywood: "deb887", cadetblue: "5f9ea0",
  chartreuse: "7fff00", chocolate: "d2691e", coral: "ff7f50", cornflowerblue: "6495ed", cornsilk: "fff8dc", crimson: "dc143c", cyan: "00ffff",
  darkblue: "00008b", darkcyan: "008b8b", darkgoldenrod: "b8860b", darkgray: "a9a9a9", darkgreen: "006400", darkgrey: "a9a9a9", darkkhaki: "bdb76b",
  darkmagenta: "8b008b", darkolivegreen: "556b2f", darkorange: "ff8c00", darkorchid: "9932cc", darkred: "8b0000", darksalmon: "e9967a",
  darkseagreen: "8fbc8f", darkslateblue: "483d8b", darkslategray: "2f4f4f", darkslategrey: "2f4f4f", darkturquoise: "00ced1", darkviolet: "9400d3",
  deeppink: "ff1493", deepskyblue: "00bfff", dimgray: "696969", dimgrey: "696969", dodgerblue: "1e90ff", firebrick: "b22222", floralwhite: "fffaf0",
  forestgreen: "228b22", fuchsia: "ff00ff", gainsboro: "dcdcdc", ghostwhite: "f8f8ff", gold: "ffd700", goldenrod: "daa520", gray: "808080",
  green: "008000", greenyellow: "adff2f", grey: "808080", honeydew: "f0fff0", hotpink: "ff69b4", indianred: "cd5c5c", indigo: "4b0082",
  ivory: "fffff0", khaki: "f0e68c", lavender: "e6e6fa", lavenderblush: "fff0f5", lawngreen: "7cfc00", lemonchiffon: "fffacd", lightblue: "add8e6",
  lightcoral: "f08080", lightcyan: "e0ffff", lightgoldenrodyellow: "fafad2", lightgray: "d3d3d3", lightgreen: "90ee90", lightgrey: "d3d3d3",
  lightpink: "ffb6c1", lightsalmon: "ffa07a", lightseagreen: "20b2aa", lightskyblue: "87cefa", lightslategray: "778899", lightslategrey: "778899",
  lightsteelblue: "b0c4de", lightyellow: "ffffe0", lime: "00ff00", limegreen: "32cd32", linen: "faf0e6", magenta: "ff00ff", maroon: "800000",
  mediumaquamarine: "66cdaa", mediumblue: "0000cd", mediumorchid: "ba55d3", mediumpurple: "9370db", mediumseagreen: "3cb371",
  mediumslateblue: "7b68ee", mediumspringgreen: "00fa9a", mediumturquoise: "48d1cc", mediumvioletred: "c71585", midnightblue: "191970",
  mintcream: "f5fffa", mistyrose: "ffe4e1", moccasin: "ffe4b5", navajowhite: "ffdead", navy: "000080", oldlace: "fdf5e6", olive: "808000",
  olivedrab: "6b8e23", orange: "ffa500", orangered: "ff4500", orchid: "da70d6", palegoldenrod: "eee8aa", palegreen: "98fb98",
  paleturquoise: "afeeee", palevioletred: "db7093", papayawhip: "ffefd5", peachpuff: "ffdab9", peru: "cd853f", pink: "ffc0cb", plum: "dda0dd",
  powderblue: "b0e0e6", purple: "800080", rebeccapurple: "663399", red: "ff0000", rosybrown: "bc8f8f", royalblue: "4169e1", saddlebrown: "8b4513",
  salmon: "fa8072", sandybrown: "f4a460", seagreen: "2e8b57", seashell: "fff5ee", sienna: "a0522d", silver: "c0c0c0", skyblue: "87ceeb",
  slateblue: "6a5acd", slategray: "708090", slategrey: "708090", snow: "fffafa", springgreen: "00ff7f", steelblue: "4682b4", tan: "d2b48c",
  teal: "008080", thistle: "d8bfd8", tomato: "ff6347", turquoise: "40e0d0", violet: "ee82ee", wheat: "f5deb3", white: "ffffff",
  whitesmoke: "f5f5f5", yellow: "ffff00", yellowgreen: "9acd32",
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const to8 = (n: number) => Math.round(clamp01(n) * 255);

/** Linear-light sRGB channel → gamma-encoded 0..1. */
const gamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

function oklabToRgb(L: number, a: number, b: number): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** CIE Lab (D50, as CSS defines it) → sRGB 0..1. */
function labToRgb(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const e = 216 / 24389;
  const k = 24389 / 27;
  const inv = (f: number) => (f ** 3 > e ? f ** 3 : (116 * f - 16) / k);
  // D50 white
  const X = inv(fx) * 0.3457 / 0.3585;
  const Y = L > k * e ? fy ** 3 : L / k;
  const Z = inv(fz) * (1 - 0.3457 - 0.3585) / 0.3585;
  // Bradford D50 → D65, then XYZ → linear sRGB
  const X65 = 0.9554734527042182 * X - 0.023098536874261423 * Y + 0.0632593086610217 * Z;
  const Y65 = -0.028369706963208136 * X + 1.0099954580058226 * Y + 0.021041398966943008 * Z;
  const Z65 = 0.012314001688319899 * X - 0.020507696433477912 * Y + 1.3303659366080753 * Z;
  return [
    gamma(3.2409699419045226 * X65 - 1.537383177570094 * Y65 - 0.4986107602930034 * Z65),
    gamma(-0.9692436362808796 * X65 + 1.8759675015077202 * Y65 + 0.04155505740717559 * Z65),
    gamma(0.05563007969699366 * X65 - 0.20397695888897652 * Y65 + 1.0569715142428786 * Z65),
  ];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

/** Parses a number with optional %, deg, rad, turn; `pct` = what 100% means. */
function num(token: string, pct = 1): number {
  const t = token.trim();
  if (t === "none") return 0;
  if (t.endsWith("%")) return (parseFloat(t) / 100) * pct;
  if (t.endsWith("deg")) return parseFloat(t);
  if (t.endsWith("grad")) return parseFloat(t) * 0.9;
  if (t.endsWith("rad")) return (parseFloat(t) * 180) / Math.PI;
  if (t.endsWith("turn")) return parseFloat(t) * 360;
  const n = parseFloat(t);
  if (Number.isNaN(n)) throw new Error(`invalid color component "${token}"`);
  return n;
}

function args(body: string): { parts: string[]; alpha?: string } {
  const [main, alpha] = body.split("/");
  const parts = main.includes(",") ? main.split(",").map((s) => s.trim()) : main.trim().split(/\s+/);
  if (!alpha && parts.length === 4) return { parts: parts.slice(0, 3), alpha: parts[3] };
  return { parts, alpha: alpha?.trim() };
}

const alphaOf = (a?: string) => (a === undefined ? 1 : clamp01(num(a, 1)));

export function parseColor(input: string): RGBA {
  const c = input.trim().toLowerCase();
  if (c === "transparent") return [0, 0, 0, 0];
  const named = NAMED[c];
  const hex = named ?? (c.startsWith("#") ? c.slice(1) : undefined);
  if (hex !== undefined) {
    if (!/^([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(hex)) throw new Error(`invalid color string ${input} provided`);
    const full = hex.length <= 4 ? [...hex].map((ch) => ch + ch).join("") : hex;
    const v = [0, 2, 4, 6].map((i) => (i < full.length ? parseInt(full.slice(i, i + 2), 16) : 255));
    return [v[0], v[1], v[2], v[3] / 255];
  }
  const m = /^([a-z]+)\((.*)\)$/.exec(c);
  if (!m) throw new Error(`invalid color string ${input} provided`);
  const [, fn, body] = m;
  const { parts, alpha } = args(body);
  if (parts.length !== 3) throw new Error(`invalid color string ${input} provided`);
  let rgb: [number, number, number];
  switch (fn) {
    case "rgb":
    case "rgba":
      rgb = parts.map((p) => num(p, 255) / 255) as [number, number, number];
      break;
    case "hsl":
    case "hsla":
      rgb = hslToRgb(((num(parts[0]) % 360) + 360) % 360, clamp01(num(parts[1], 1) / (parts[1].endsWith("%") ? 1 : 100)), clamp01(num(parts[2], 1) / (parts[2].endsWith("%") ? 1 : 100)));
      break;
    case "hwb": {
      const w = num(parts[1], 1);
      const bl = num(parts[2], 1);
      if (w + bl >= 1) {
        const g = w / (w + bl);
        rgb = [g, g, g];
      } else rgb = hslToRgb(((num(parts[0]) % 360) + 360) % 360, 1, 0.5).map((x) => x * (1 - w - bl) + w) as [number, number, number];
      break;
    }
    case "oklab":
      rgb = oklabToRgb(num(parts[0], 1), num(parts[1], 0.4), num(parts[2], 0.4));
      break;
    case "oklch": {
      const h = (num(parts[2]) * Math.PI) / 180;
      const ch = num(parts[1], 0.4);
      rgb = oklabToRgb(num(parts[0], 1), ch * Math.cos(h), ch * Math.sin(h));
      break;
    }
    case "lab":
      rgb = labToRgb(num(parts[0], 100), num(parts[1], 125), num(parts[2], 125));
      break;
    case "lch": {
      const h = (num(parts[2]) * Math.PI) / 180;
      const ch = num(parts[1], 150);
      rgb = labToRgb(num(parts[0], 100), ch * Math.cos(h), ch * Math.sin(h));
      break;
    }
    default:
      throw new Error(`invalid color string ${input} provided`);
  }
  return [to8(rgb[0]), to8(rgb[1]), to8(rgb[2]), to8(alphaOf(alpha)) / 255];
}

export type InterpolateColorsOptions = Pick<InterpolateOptions, "easing" | "posterize">;

export function interpolateColors(input: number, inputRange: readonly number[], outputRange: readonly string[], options?: InterpolateColorsOptions): string {
  if (input === undefined || inputRange === undefined || outputRange === undefined) throw new TypeError("input, inputRange and outputRange are required");
  if (inputRange.length !== outputRange.length) {
    throw new TypeError(`inputRange (${inputRange.length} values provided) and outputRange (${outputRange.length} values provided) must have the same length`);
  }
  const colors = outputRange.map(parseColor);
  const channel = (k: number) =>
    interpolate(
      input,
      inputRange,
      colors.map((c) => c[k]),
      { easing: options?.easing, posterize: options?.posterize, extrapolateLeft: "clamp", extrapolateRight: "clamp" },
    );
  return `rgba(${Math.round(channel(0))}, ${Math.round(channel(1))}, ${Math.round(channel(2))}, ${Number(channel(3).toFixed(3))})`;
}
