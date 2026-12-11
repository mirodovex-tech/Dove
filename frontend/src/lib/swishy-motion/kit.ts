/**
 * Swishy scene kit: small, pure, deterministic helpers scene code reaches
 * through the `kit` runtime global (loops, easing, noise, colour, text,
 * layout, pointer easing, SVG data). Exact twin of the plain-JS copy in
 * lib/scene-kit/kit-code.ts (iframes); a parity test keeps them identical.
 * No DOM, no timers, no Math.random: the same inputs give the same output
 * in the preview, the embed, the video export and installed React files.
 * One exception: kit.sound (WebAudio), inert unless a live host enables it.
 */
import * as React from "react"
import { useShader } from "./gpu"

const TAU = Math.PI * 2
const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}
function clamp01(n: number): number {
  return clamp(n, 0, 1)
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}
function map(x: number, inLo: number, inHi: number, outLo: number, outHi: number, clampResult = true): number {
  const t = inHi === inLo ? 0 : (x - inLo) / (inHi - inLo)
  return outLo + (outHi - outLo) * (clampResult ? clamp01(t) : t)
}

// ── loops (phase units: 0..1 over one loop) ─────────────────────────────

/** Phase 0..1 of a seamless loop that runs `cycles` whole times per clip. */
function loopT(frame: number, durationInFrames: number, cycles = 1): number {
  const d = Math.max(1, durationInFrames)
  const t = ((frame * cycles) / d) % 1
  return t < 0 ? t + 1 : t
}
/** loopT in radians, for Math.sin / Math.cos. */
function cycle(frame: number, durationInFrames: number, cycles = 1): number {
  return loopT(frame, durationInFrames, cycles) * TAU
}
/** 0 to 1 to 0 over one phase, smooth at both ends. */
function wave(t: number): number {
  return (1 - Math.cos(TAU * t)) / 2
}
/** 0 to 1 to 0 over one phase, linear. */
function pingPong(t: number): number {
  const u = ((t % 1) + 1) % 1
  return u < 0.5 ? u * 2 : 2 - u * 2
}
/** 0 before `start`, 1 after `end`, eased in between (entrance and exit windows in phase units). */
function span(t: number, start: number, end: number, ease?: (x: number) => number): number {
  if (end <= start) return t >= start ? 1 : 0
  const u = clamp01((t - start) / (end - start))
  return ease ? ease(u) : u
}
/** Delay (phase units) for item i of n, spread over `spread` of the phase. */
function stagger(i: number, n: number, spread = 0.5): number {
  return n <= 1 ? 0 : (i / (n - 1)) * spread
}

// ── easing ───────────────────────────────────────────────────────────────

function easeIn(t: number): number {
  return t * t * t
}
function easeOut(t: number): number {
  return 1 - Math.pow(1 - t, 3)
}
function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}
function backOut(t: number, s = 1.70158): number {
  const u = t - 1
  return 1 + (s + 1) * u * u * u + s * u * u
}
function overshoot(t: number, amount = 0.15): number {
  return easeOut(t) + Math.sin(Math.PI * t) * amount
}
function smoothstep(a: number, b: number, x: number): number {
  const t = clamp01(a === b ? 0 : (x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// ── numbers ──────────────────────────────────────────────────────────────

function group(intPart: string): string {
  let out = ""
  for (let i = 0; i < intPart.length; i++) {
    const fromEnd = intPart.length - i
    out += intPart[i]
    if (fromEnd > 1 && (fromEnd - 1) % 3 === 0) out += ","
  }
  return out
}
/** "12,345" or "1.2k" / "3.4M" / "1.1B" with compact. Deterministic (no locale). */
function formatNumber(n: number, opts?: { decimals?: number; compact?: boolean }): string {
  const decimals = opts && typeof opts.decimals === "number" ? opts.decimals : 0
  const compact = !!(opts && opts.compact)
  if (!isFinite(n)) return "0"
  const sign = n < 0 ? "-" : ""
  const abs = Math.abs(n)
  if (compact && abs >= 1000) {
    const units: [number, string][] = [
      [1e9, "B"],
      [1e6, "M"],
      [1e3, "k"],
    ]
    for (let i = 0; i < units.length; i++) {
      if (abs >= units[i][0]) {
        const v = abs / units[i][0]
        const s = v >= 100 ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, "")
        return sign + s + units[i][1]
      }
    }
  }
  const fixed = abs.toFixed(decimals)
  const dot = fixed.indexOf(".")
  const intPart = dot < 0 ? fixed : fixed.slice(0, dot)
  const frac = dot < 0 ? "" : fixed.slice(dot)
  return sign + group(intPart) + frac
}

// ── seeded noise ─────────────────────────────────────────────────────────

function mulberry32(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash |= 0
  }
  return hash
}
/** Deterministic 0..1 for a number or string seed (same formula as random()). */
function rand(seed: number | string): number {
  if (typeof seed === "string") return mulberry32(hashString(seed))
  return mulberry32(seed * 10000000000)
}
function lattice(ix: number, iy: number, seed: number): number {
  return mulberry32((ix * 374761393 + iy * 668265263 + (seed | 0) * 1274126177) | 0)
}
function fade(t: number): number {
  return t * t * (3 - 2 * t)
}
/** Smooth value noise, -1..1. Features are about 1 unit wide. */
function noise2D(x: number, y: number, seed = 0): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = fade(x - x0)
  const fy = fade(y - y0)
  const a = lattice(x0, y0, seed)
  const b = lattice(x0 + 1, y0, seed)
  const c = lattice(x0, y0 + 1, seed)
  const d = lattice(x0 + 1, y0 + 1, seed)
  const v = lerp(lerp(a, b, fx), lerp(c, d, fx), fy)
  return v * 2 - 1
}
function noise1D(x: number, seed = 0): number {
  return noise2D(x, 0.5, seed)
}
/** Layered noise, -1..1. */
function fbm2D(x: number, y: number, opts?: { octaves?: number; lacunarity?: number; gain?: number }, seed = 0): number {
  const octaves = opts && typeof opts.octaves === "number" ? Math.max(1, Math.floor(opts.octaves)) : 3
  const lacunarity = opts && typeof opts.lacunarity === "number" ? opts.lacunarity : 2
  const gain = opts && typeof opts.gain === "number" ? opts.gain : 0.5
  let sum = 0
  let amp = 1
  let norm = 0
  let fx = 1
  for (let i = 0; i < octaves; i++) {
    sum += noise2D(x * fx, y * fx, seed + i * 101) * amp
    norm += amp
    amp *= gain
    fx *= lacunarity
  }
  return norm > 0 ? sum / norm : 0
}
/** Noise that is periodic in t (0..1): sampled on a circle, so loops close. */
function noiseLoop(t: number, seed = 0, radius = 1): number {
  const a = t * TAU
  return noise2D(Math.cos(a) * radius + 10.5, Math.sin(a) * radius + 10.5, seed)
}

// ── colour ───────────────────────────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] | null {
  const s = String(hex).trim()
  if (!HEX_RE.test(s)) return null
  let h = s.slice(1)
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}
function toHex(r: number, g: number, b: number): string {
  const c = (v: number) => {
    const s = Math.round(clamp(v, 0, 255)).toString(16)
    return s.length < 2 ? "0" + s : s
  }
  return "#" + c(r) + c(g) + c(b)
}
/** "rgba(r, g, b, a)" for a hex colour (returns the input unchanged when it is not hex). */
function rgba(hex: string, alpha: number): string {
  const c = hexToRgb(hex)
  if (!c) return hex
  return "rgba(" + c[0] + ", " + c[1] + ", " + c[2] + ", " + clamp01(alpha) + ")"
}
function mix(hexA: string, hexB: string, t: number): string {
  const a = hexToRgb(hexA)
  const b = hexToRgb(hexB)
  if (!a || !b) return hexA
  const u = clamp01(t)
  return toHex(lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u))
}
function lighten(hex: string, amount: number): string {
  return mix(hex, "#ffffff", amount)
}
function darken(hex: string, amount: number): string {
  return mix(hex, "#000000", amount)
}
/** Relative luminance 0..1 (WCAG). */
function luminance(hex: string): number {
  const c = hexToRgb(hex)
  if (!c) return 0
  const lin = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
}
/** Dark or light ink that reads on `bg`. */
function contrastInk(bg: string, dark = "#111111", light = "#ffffff"): string {
  return luminance(bg) > 0.45 ? dark : light
}
function hsl(h: number, s: number, l: number): string {
  return "hsl(" + h + ", " + s + "%, " + l + "%)"
}

// ── text and layout ──────────────────────────────────────────────────────

function splitWords(text: string): string[] {
  return String(text)
    .split(/\s+/)
    .filter((w) => w.length > 0)
}
function splitChars(text: string): string[] {
  return Array.from(String(text))
}
/** Greedy word wrap into lines of at most maxChars (long words stay whole). */
function wrapWords(text: string, maxChars: number): string[] {
  const words = splitWords(text)
  const lines: string[] = []
  let line = ""
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    if (line.length === 0) line = w
    else if (line.length + 1 + w.length <= maxChars) line = line + " " + w
    else {
      lines.push(line)
      line = w
    }
  }
  if (line.length > 0) lines.push(line)
  return lines.length ? lines : [""]
}
/** Font size (px) so one line of `text` fits `maxWidth`, using an average glyph width of `ratio` em. */
function fitFontSize(text: string, maxWidth: number, opts?: { ratio?: number; min?: number; max?: number }): number {
  const ratio = opts && typeof opts.ratio === "number" ? opts.ratio : 0.55
  const min = opts && typeof opts.min === "number" ? opts.min : 8
  const max = opts && typeof opts.max === "number" ? opts.max : Infinity
  const len = Math.max(1, String(text).length)
  return clamp(maxWidth / (len * ratio), min, max)
}
const fitCache: Record<string, number> = {}
/** Families the browser always has: a measurement in them is final at once. */
const FIT_SYSTEM_FAMILIES = ["sans-serif", "serif", "monospace", "system-ui", "ui-sans-serif", "ui-serif", "ui-monospace", "ui-rounded", "cursive", "fantasy", "math", "emoji", "-apple-system", "blinkmacsystemfont", "arial", "helvetica", "georgia", "times new roman", "courier new", "verdana", "tahoma", "segoe ui", "menlo", "consolas"]
type FitFace = { family: string; weight: string; status: string }
/**
 * Whether a measurement in `family` at `weight` can be kept. document.fonts.check() answers true
 * while the family's stylesheet has not arrived yet (no face declared, nothing to load), and the
 * canvas then measures the fallback face. So a web family counts only once one of its declared
 * faces that covers the weight has loaded (any loaded face when none covers it: the browser
 * synthesizes the weight from that one).
 */
function fitFontReady(fonts: { forEach?(cb: (f: FitFace) => void): void } | undefined, family: string, weight: number | string): boolean {
  const first = family.split(",")[0].trim().replace(/^["']|["']$/g, "").toLowerCase()
  if (!first || FIT_SYSTEM_FAMILIES.indexOf(first) >= 0) return true
  if (!fonts || typeof fonts.forEach !== "function") return true
  const want = Number(weight)
  let declared = false
  let covering = false
  let loaded = false
  let coveringLoaded = false
  fonts.forEach(function (f) {
    if (String(f.family).replace(/^["']|["']$/g, "").toLowerCase() !== first) return
    declared = true
    const isLoaded = f.status === "loaded"
    if (isLoaded) loaded = true
    const parts = String(f.weight === "normal" ? "400" : f.weight === "bold" ? "700" : f.weight).split(/\s+/).map(Number)
    const lo = parts[0]
    const hi = parts.length > 1 ? parts[1] : parts[0]
    if (isFinite(want) && isFinite(lo) && isFinite(hi) && want >= lo && want <= hi) {
      covering = true
      if (isLoaded) coveringLoaded = true
    }
  })
  if (!declared) return false
  return covering ? coveringLoaded : loaded
}
let fitCanvas: { font: string; measureText(s: string): { width: number } } | null | undefined
/**
 * Width (px) of one line at 100 px in the scene font: canvas measureText once the font is loaded
 * (document.fonts.check; the export loads the scene font behind delayRender before any frame),
 * else the layout checks' estimate (0.62 em for weight 600 or more, 0.58 below). A width is cached
 * only when fitFontReady says the face itself answered, so a measurement taken before the font's
 * stylesheet arrived (the fallback face) is replaced on a later frame.
 */
function measureLine100(line: string, weight: number | string, family: string): number {
  const key = weight + "|" + family + "|" + line
  if (fitCache[key] !== undefined) return fitCache[key]
  let w: number | null = null
  try {
    const fam = family.indexOf(",") >= 0 || family.indexOf('"') >= 0 ? family : '"' + family + '"'
    const font = weight + " 100px " + fam
    const doc = typeof document !== "undefined" ? (document as unknown as { fonts?: { check(f: string): boolean; forEach?(cb: (f: FitFace) => void): void }; createElement(t: string): { getContext?(k: string): unknown } }) : null
    if (doc && doc.fonts && doc.fonts.check(font)) {
      if (fitCanvas === undefined) {
        const el = doc.createElement("canvas")
        fitCanvas = (el && el.getContext ? (el.getContext("2d") as typeof fitCanvas) : null) || null
      }
      if (fitCanvas) {
        fitCanvas.font = font
        const m = fitCanvas.measureText(line).width
        if (m > 0) {
          w = m
          // Kept only once the real face answers; until then every call measures again
          if (fitFontReady(doc.fonts, family, weight)) fitCache[key] = m
        }
      }
    }
  } catch (e) {
    w = null
  }
  if (w === null) w = Math.max(1, line.length) * 100 * (Number(weight) >= 600 ? 0.62 : 0.58)
  return w
}
/**
 * Font size (px) so every line of `text` (split on newlines) fits `maxWidth` in the scene font:
 * measured with canvas when the font is loaded, else estimated like the layout checks. Divide
 * maxWidth by the largest scale the line reaches to size its end state.
 */
function fitText(text: string, maxWidth: number, opts?: { weight?: number | string; family?: string; max?: number; min?: number }): number {
  const weight = opts && opts.weight !== undefined ? opts.weight : 700
  const family = opts && opts.family ? opts.family : "sans-serif"
  const max = opts && typeof opts.max === "number" ? opts.max : Infinity
  const min = opts && typeof opts.min === "number" ? opts.min : 8
  const lines = String(text === undefined || text === null ? "" : text).split(/\r?\n/)
  let widest = 1
  for (let i = 0; i < lines.length; i++) widest = Math.max(widest, measureLine100(lines[i], weight, family))
  return clamp((maxWidth * 100) / widest, min, max)
}

// ── cursor ───────────────────────────────────────────────────────────────

/** The point at eased progress t (0..1, easeInOut) along a polyline of [x, y] px points. */
function cursorAt(path: number[][], t: number): { x: number; y: number } {
  if (!path || !path.length) return { x: 0, y: 0 }
  if (path.length === 1) return { x: path[0][0], y: path[0][1] }
  let total = 0
  const segs: number[] = []
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1])
    segs.push(d)
    total += d
  }
  let s = easeInOut(clamp01(t)) * total
  for (let i = 0; i < segs.length; i++) {
    if (s <= segs[i] || i === segs.length - 1) {
      const k = segs[i] > 0 ? clamp01(s / segs[i]) : 1
      return { x: lerp(path[i][0], path[i + 1][0], k), y: lerp(path[i][1], path[i + 1][1], k) }
    }
    s -= segs[i]
  }
  return { x: path[path.length - 1][0], y: path[path.length - 1][1] }
}
/**
 * An arrow cursor (absolutely positioned SVG, tip at the point) at eased progress t along `path`
 * ([x, y] px points). down 0..1 presses it (scale 0.88 at 1). Arrive 4-6 frames before the tap.
 */
function cursor(path: number[][], t: number, opts?: { size?: number; color?: string; down?: number }): React.ReactElement {
  const p = cursorAt(path, t)
  const size = opts && typeof opts.size === "number" ? opts.size : 32
  const color = opts && opts.color ? opts.color : "#111111"
  const down = clamp01(opts && typeof opts.down === "number" ? opts.down : 0)
  return React.createElement(
    "svg",
    { width: size, height: size * 1.25, viewBox: "0 0 24 30", style: { position: "absolute", left: p.x, top: p.y, transform: "scale(" + (1 - 0.12 * down) + ")", transformOrigin: "0 0", overflow: "visible", pointerEvents: "none" } },
    React.createElement("path", { d: "M2 2 L2 24 L8 18.5 L12.5 28 L16.5 26.2 L12 16.8 L20 16.8 Z", fill: color, stroke: "#ffffff", strokeWidth: 1.6, strokeLinejoin: "round" }),
  )
}

/** Layout facts for a canvas size. pad is a safe inset. */
function breakpoint(width: number, height: number) {
  const isWide = width > height * 1.3
  const isTall = height > width
  const minDim = Math.min(width, height)
  const maxDim = Math.max(width, height)
  return { isWide, isTall, isSquare: !isWide && !isTall, minDim, maxDim, pad: minDim * 0.06 }
}

// ── pointer ──────────────────────────────────────────────────────────────

export interface KitPointer {
  x: number
  y: number
  inside: boolean
}
/**
 * The pointer eased across renders: x, y follow while inside; a eases 0..1
 * with presence. Never moves while the pointer has never been inside, so
 * video exports (rest pointer) are deterministic. Call unconditionally.
 */
function useSmoothPointer(pointer: KitPointer, opts?: { follow?: number; settle?: number }): { x: number; y: number; a: number } {
  const follow = opts && typeof opts.follow === "number" ? opts.follow : 0.12
  const settle = opts && typeof opts.settle === "number" ? opts.settle : 0.06
  const store = React.useRef<{ x: number; y: number; a: number } | null>(null)
  if (store.current === null) store.current = { x: 0.5, y: 0.5, a: 0 }
  const s = store.current
  const target = pointer && pointer.inside ? 1 : 0
  s.a += (target - s.a) * settle
  if (Math.abs(target - s.a) < 0.002) s.a = target
  if (pointer && pointer.inside) {
    s.x += (pointer.x - s.x) * follow
    s.y += (pointer.y - s.y) * follow
  }
  return { x: s.x, y: s.y, a: s.a }
}

// ── SVG data ─────────────────────────────────────────────────────────────

function num(v: number): string {
  return String(Math.round(v * 100) / 100)
}
/** SVG path through the points (Catmull-Rom as cubic Beziers). */
function catmullRomPath(points: [number, number][], closed = false, tension = 0.5): string {
  const n = points.length
  if (n === 0) return ""
  if (n === 1) return "M " + num(points[0][0]) + " " + num(points[0][1])
  const pt = (i: number) => {
    if (closed) return points[((i % n) + n) % n]
    return points[clamp(i, 0, n - 1)]
  }
  let d = "M " + num(points[0][0]) + " " + num(points[0][1])
  const segments = closed ? n : n - 1
  for (let i = 0; i < segments; i++) {
    const p0 = pt(i - 1)
    const p1 = pt(i)
    const p2 = pt(i + 1)
    const p3 = pt(i + 2)
    const c1x = p1[0] + ((p2[0] - p0[0]) * tension) / 3
    const c1y = p1[1] + ((p2[1] - p0[1]) * tension) / 3
    const c2x = p2[0] - ((p3[0] - p1[0]) * tension) / 3
    const c2y = p2[1] - ((p3[1] - p1[1]) * tension) / 3
    d += " C " + num(c1x) + " " + num(c1y) + ", " + num(c2x) + " " + num(c2y) + ", " + num(p2[0]) + " " + num(p2[1])
  }
  return closed ? d + " Z" : d
}
/** points="" for a regular polygon. */
function polygonPoints(cx: number, cy: number, r: number, sides: number, rotation = 0): string {
  const n = Math.max(3, Math.floor(sides))
  const out: string[] = []
  for (let i = 0; i < n; i++) {
    const a = rotation + (i / n) * TAU
    out.push(num(cx + Math.cos(a) * r) + "," + num(cy + Math.sin(a) * r))
  }
  return out.join(" ")
}
/** Stops for a soft radial glow (map to <stop> elements). */
function radialStops(color: string, opts?: { core?: number; mid?: number; edge?: number }) {
  const core = opts && typeof opts.core === "number" ? opts.core : 0.9
  const mid = opts && typeof opts.mid === "number" ? opts.mid : 0.45
  const edge = opts && typeof opts.edge === "number" ? opts.edge : 0
  return [
    { offset: "0%", color, opacity: core },
    { offset: "45%", color, opacity: mid },
    { offset: "100%", color, opacity: edge },
  ]
}

// ── tokens (type scale, spacing ladder, surfaces) ─────────────────────────
// Styling the model does not have to compute: SwishyUI's film type scale and spacing ladder,
// designed at a 720 px short side and scaled by minDim / 720, plus the surface recipes a card,
// an overlay plate, a pill or an input field take from the ground and ink colours.

const TOKEN_BASE = 720
const round2 = (n: number) => Math.round(n * 100) / 100
/** [size px, weight, lineHeight, letterSpacing em] at a 720 px short side (SwishyUI emit/scene.ts TYPE). */
const TYPE_SCALE: Record<string, [number, number, number, number]> = {
  display: [92, 600, 1.02, -0.035],
  headline: [60, 600, 1.08, -0.025],
  title: [36, 600, 1.25, -0.015],
  lead: [28, 400, 1.5, 0],
  body: [22, 400, 1.6, 0],
  caption: [18, 400, 1.4, 0],
}
const SERIF_FACE = /serif|garamond|playfair|fraunces|cormorant|lora|merriweather|libre|spectral|newsreader|literata|bodoni|didot/i
/**
 * Type by role: { fontSize, fontWeight, lineHeight, letterSpacing } for display | headline | title |
 * lead | body | caption at this canvas (minDim), optionally capped (max px), reweighted, or scaled.
 * A serif face drops the negative tracking. Unknown roles read as body.
 */
function type(role: string, minDim: number, opts?: { weight?: number | string; face?: string; max?: number; scale?: number }): { fontSize: number; fontWeight: number | string; lineHeight: number; letterSpacing: string } {
  const row = TYPE_SCALE[role] || TYPE_SCALE.body
  const k = ((minDim > 0 ? minDim : TOKEN_BASE) / TOKEN_BASE) * (opts && typeof opts.scale === "number" ? opts.scale : 1)
  let fontSize = row[0] * k
  if (opts && typeof opts.max === "number") fontSize = Math.min(fontSize, opts.max)
  const serif = !!(opts && opts.face && SERIF_FACE.test(opts.face) && !/sans/i.test(opts.face))
  const tracking = serif && row[3] < 0 ? 0 : row[3]
  return { fontSize: round2(fontSize), fontWeight: opts && opts.weight !== undefined ? opts.weight : row[1], lineHeight: row[2], letterSpacing: tracking + "em" }
}
/** Spacing ladder at a 720 px short side (SwishyUI GAP: Tailwind steps x 22/16). */
const GAP_SCALE: Record<string, number> = { none: 0, xs: 5.5, sm: 11, md: 22, lg: 33, xl: 55, stack: 44 }
/** A gap step (none | xs | sm | md | lg | xl | stack) in px at this canvas; unknown steps are 0. */
function gap(step: string, minDim: number): number {
  const g = GAP_SCALE[step]
  if (g === undefined) return 0
  return round2((g * (minDim > 0 ? minDim : TOKEN_BASE)) / TOKEN_BASE)
}
/**
 * A surface's style from the ground and ink colours: card (lifted on dark, white on light, hairline
 * border, two-layer shadow), plate (an overlay's translucent plate), pill (a tinted capsule) or
 * field (an input). Padding comes from the gap ladder; radius from the canvas. Unknown kinds read as card.
 */
function surface(kind: string, minDim: number, opts?: { ground?: string; ink?: string }): Record<string, string | number> {
  const ground = opts && opts.ground ? opts.ground : "#ffffff"
  const ink = opts && opts.ink ? opts.ink : contrastInk(ground)
  const dark = luminance(ground) < 0.5
  const m = minDim > 0 ? minDim : TOKEN_BASE
  if (kind === "plate") {
    return { background: rgba(dark ? "#000000" : "#ffffff", 0.72), color: ink, borderRadius: round2(m * 0.02), paddingTop: gap("md", m), paddingBottom: gap("md", m), paddingLeft: gap("lg", m), paddingRight: gap("lg", m) }
  }
  if (kind === "pill") {
    return { background: rgba(ink, 0.08), color: ink, border: "1px solid " + rgba(ink, 0.12), borderRadius: 9999, paddingTop: gap("xs", m), paddingBottom: gap("xs", m), paddingLeft: gap("sm", m), paddingRight: gap("sm", m) }
  }
  if (kind === "field") {
    return { background: dark ? rgba("#ffffff", 0.06) : "#ffffff", color: ink, border: "1px solid " + rgba(ink, 0.16), borderRadius: round2(m * 0.012), paddingTop: gap("sm", m), paddingBottom: gap("sm", m), paddingLeft: gap("md", m), paddingRight: gap("md", m) }
  }
  return {
    background: dark ? lighten(ground, 0.09) : "#ffffff",
    color: ink,
    border: "1px solid " + rgba(ink, dark ? 0.12 : 0.08),
    borderRadius: round2(m * 0.028),
    padding: gap("lg", m),
    boxShadow: dark
      ? "0 1px 0 rgba(255,255,255,0.04), 0 " + round2(m * 0.033) + "px " + round2(m * 0.066) + "px -" + round2(m * 0.022) + "px rgba(0,0,0,0.5)"
      : "0 1px 2px rgba(16,24,40,0.06), 0 " + round2(m * 0.033) + "px " + round2(m * 0.066) + "px -" + round2(m * 0.022) + "px rgba(16,24,40,0.18)",
  }
}

// ── sound (live interaction only) ─────────────────────────────────────────
// Short UI sounds synthesized with WebAudio: no files, no network. The one side effect in the kit,
// and inert by default: it plays only when the host has set globalThis.__swishySound (SoundEnv)
// with live true, a user gesture seen and not muted. The live iframes do (lib/swishyui/live-sound.ts);
// video export, server renders, the checks harness and installed components never do, so
// kit.sound is a no-op there. Scenes call it from render on a live press edge, never on the demo.

/** Host contract on globalThis.__swishySound (set by the live iframe runtime). */
export type SoundEnv = {
  live?: boolean
  gestured?: boolean
  muted?: boolean
  /** Master volume 0..1 (default 1) */
  volume?: number
  ctx?: AudioContext | null
  /** Last start (performance.now ms) per dedupe key */
  last?: Record<string, number>
  noise?: AudioBuffer | null
}
type SoundVoice = { w: string; f: number; f2?: number; at?: number; d: number; g: number; a?: number; ft?: string; q?: number }
const SOUND_DEDUPE_MS = 30
/** [wave, freq, glide-to freq, start s, duration s, peak gain, attack s, noise filter type, filter Q] per voice */
const SOUND_TABLE: Record<string, (string | number)[][]> = {
  tick: [["sine", 2400, 1500, 0, 0.03, 0.22, 0.002]],
  click: [["noise", 3200, 0, 0, 0.018, 0.22, 0.001, "highpass", 0.7], ["sine", 900, 480, 0, 0.045, 0.28, 0.002]],
  tap: [["sine", 540, 380, 0, 0.07, 0.34, 0.003]],
  pop: [["sine", 380, 1150, 0, 0.08, 0.4, 0.003]],
  "toggle-on": [["sine", 660, 0, 0, 0.07, 0.26, 0.003], ["sine", 990, 0, 0.055, 0.09, 0.26, 0.003]],
  "toggle-off": [["sine", 990, 0, 0, 0.07, 0.24, 0.003], ["sine", 660, 0, 0.055, 0.09, 0.24, 0.003]],
  success: [["triangle", 523.25, 0, 0, 0.22, 0.24, 0.004], ["triangle", 659.25, 0, 0.07, 0.22, 0.24, 0.004], ["triangle", 783.99, 0, 0.14, 0.34, 0.26, 0.004]],
  error: [["triangle", 233, 196, 0, 0.11, 0.3, 0.003], ["triangle", 233, 185, 0.13, 0.16, 0.3, 0.003]],
  whoosh: [["noise", 380, 2600, 0, 0.36, 0.32, 0.14, "bandpass", 0.9]],
  swish: [["noise", 2800, 900, 0, 0.19, 0.28, 0.03, "bandpass", 1.2]],
  confetti: [
    ["noise", 5200, 2600, 0, 0.32, 0.16, 0.01, "highpass", 0.8],
    ["sine", 1400, 1900, 0, 0.05, 0.14, 0.002], ["sine", 2100, 2600, 0.03, 0.05, 0.12, 0.002], ["sine", 1700, 2300, 0.07, 0.05, 0.12, 0.002],
    ["sine", 2500, 3000, 0.11, 0.05, 0.1, 0.002], ["sine", 1900, 2400, 0.16, 0.05, 0.09, 0.002],
  ],
  like: [["sine", 620, 1240, 0, 0.09, 0.32, 0.003], ["sine", 1245, 0, 0.07, 0.16, 0.2, 0.004]],
}
const NOTE_RE = /^([a-g])(#|b|s)?(-?\d)$/i
const NOTE_STEPS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
/** MIDI number of a note: a number as given, or a name like "C4", "F#3", "Bb5" (C4 = 60). Null when unreadable. */
function noteMidi(note: unknown): number | null {
  if (typeof note === "number") return isFinite(note) ? note : null
  const m = NOTE_RE.exec(String(note === undefined || note === null ? "" : note).trim())
  if (!m) return null
  const acc = m[2] === "#" || m[2] === "s" ? 1 : m[2] === "b" ? -1 : 0
  return (parseInt(m[3], 10) + 1) * 12 + NOTE_STEPS[m[1].toLowerCase()] + acc
}
/** A piano-ish note: four slightly stretched partials, the higher ones dying first, and a soft hammer. */
function noteVoices(hz: number, dur: number): (string | number)[][] {
  return [
    ["triangle", hz, 0, 0, dur, 0.3, 0.004],
    ["sine", hz * 2.003, 0, 0, dur * 0.6, 0.14, 0.003],
    ["sine", hz * 3.008, 0, 0, dur * 0.38, 0.06, 0.003],
    ["sine", hz * 4.02, 0, 0, dur * 0.25, 0.03, 0.002],
    ["noise", Math.min(9000, hz * 6), 0, 0, 0.03, 0.04, 0.001, "bandpass", 1.5],
  ]
}
function soundNoise(env: SoundEnv, ctx: AudioContext): AudioBuffer {
  if (env.noise && env.noise.sampleRate === ctx.sampleRate) return env.noise
  const n = Math.max(1, Math.floor(ctx.sampleRate * 0.5))
  const buf = ctx.createBuffer(1, n, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < n; i++) data[i] = mulberry32(i * 7919 + 13) * 2 - 1
  env.noise = buf
  return buf
}
function playVoice(env: SoundEnv, ctx: AudioContext, row: (string | number)[], t0: number, mul: number, vol: number) {
  const v: SoundVoice = { w: String(row[0]), f: Number(row[1]), f2: Number(row[2]) || 0, at: Number(row[3]) || 0, d: Number(row[4]), g: Number(row[5]), a: Number(row[6]) || 0.003, ft: row[7] ? String(row[7]) : "bandpass", q: Number(row[8]) || 1 }
  const start = t0 + (v.at || 0)
  const end = start + v.d
  const peak = Math.max(0.0002, v.g * vol)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, start)
  g.gain.exponentialRampToValueAtTime(peak, start + Math.min(v.a || 0.003, v.d * 0.5))
  g.gain.exponentialRampToValueAtTime(0.0001, end)
  g.connect(ctx.destination)
  let src: AudioScheduledSourceNode
  if (v.w === "noise") {
    const b = ctx.createBufferSource()
    b.buffer = soundNoise(env, ctx)
    const flt = ctx.createBiquadFilter()
    flt.type = v.ft as BiquadFilterType
    flt.frequency.setValueAtTime(v.f * mul, start)
    if (v.f2) flt.frequency.exponentialRampToValueAtTime(v.f2 * mul, end)
    flt.Q.value = v.q || 1
    b.connect(flt)
    flt.connect(g)
    src = b
  } else {
    const o = ctx.createOscillator()
    o.type = v.w as OscillatorType
    o.frequency.setValueAtTime(v.f * mul, start)
    if (v.f2) o.frequency.exponentialRampToValueAtTime(v.f2 * mul, end)
    o.connect(g)
    src = o
  }
  src.start(start)
  src.stop(end + 0.02)
}
/**
 * Plays a short synthesized UI sound on a live user interaction: tick | click | tap | pop |
 * toggle-on | toggle-off | success | error | whoosh | swish | confetti | like, or "note" with
 * opts.note (MIDI number or "C4" / "F#3" / "Bb5") and opts.duration (s, default 1.1).
 * opts.volume 0..2 (default 1), opts.pitch (semitones) and opts.detune (cents) shift it; opts.key
 * names the source for dedupe (the same name + key within 30 ms plays once). A no-op (false) outside
 * the live preview / embed, before the visitor's first click or key, and while muted. Call it on a
 * press edge (usePress().count changed), never from the scripted demo.
 */
function sound(name: string, opts?: { note?: number | string; duration?: number; volume?: number; pitch?: number; detune?: number; key?: string | number }): boolean {
  const g = (typeof globalThis !== "undefined" ? globalThis : null) as (Record<string, unknown> & { __swishySound?: SoundEnv }) | null
  const env = g ? g.__swishySound : undefined
  if (!env || typeof env !== "object" || !env.live || !env.gestured || env.muted) return false
  const vol = clamp(opts && typeof opts.volume === "number" ? opts.volume : 1, 0, 2) * clamp(typeof env.volume === "number" ? env.volume : 1, 0, 1)
  if (!(vol > 0)) return false
  let rows: (string | number)[][] | undefined
  let tag = ""
  if (name === "note") {
    const midi = noteMidi(opts ? opts.note : undefined)
    if (midi === null) return false
    const dur = clamp(opts && typeof opts.duration === "number" ? opts.duration : 1.1, 0.05, 4)
    rows = noteVoices(440 * Math.pow(2, (midi - 69) / 12), dur)
    tag = String(midi)
  } else rows = SOUND_TABLE[name]
  if (!rows) return false
  const now = typeof performance !== "undefined" && performance.now ? performance.now() : 0
  const key = name + "|" + (opts && opts.key !== undefined ? String(opts.key) : tag)
  if (!env.last) env.last = {}
  const prev = env.last[key]
  if (prev !== undefined && now - prev >= 0 && now - prev < SOUND_DEDUPE_MS) return false
  env.last[key] = now
  let ctx = env.ctx
  try {
    if (!ctx) {
      const AC = (g!.AudioContext || g!.webkitAudioContext) as (new () => AudioContext) | undefined
      if (!AC) return false
      ctx = env.ctx = new AC()
    }
    if (ctx.state === "suspended" && ctx.resume) {
      const r = ctx.resume()
      if (r && r.catch) r.catch(() => {})
    }
    const mul = Math.pow(2, ((opts && typeof opts.pitch === "number" ? opts.pitch : 0) * 100 + (opts && typeof opts.detune === "number" ? opts.detune : 0)) / 1200)
    const t0 = ctx.currentTime + 0.005
    for (let i = 0; i < rows.length; i++) playVoice(env, ctx, rows[i], t0, mul, vol)
    return true
  } catch {
    return false
  }
}

// ── live inputs: keyboard, microphone, camera ─────────────────────────────
// Read-only views of globalThis.__swishyInputs (InputsEnv), which only a live host sets: the
// editor preview and the JS embed (lib/swishyui/live-inputs.ts in the iframe, fed by the parent
// page through postMessage, since the sandboxed frame has an opaque origin and cannot hold a
// camera or microphone permission itself). Video exports, server renders, the checks harness and
// installed components never set it, so the hooks return their rest values there: a scene must
// look complete with no key held, silence and no camera. Each hook marks its kind as wanted, so a
// host asks for the camera or the microphone only when the scene actually reads it.

/** Host contract on globalThis.__swishyInputs. */
export type InputsEnv = {
  live?: boolean
  keys?: { down: string[]; last: string | null; count: number; at: number }
  mic?: { active: boolean; level: number; bass: number; mid: number; treble: number; wave: number[] }
  camera?: { active: boolean; image: CanvasImageSource | null; width: number; height: number }
  want?: { keys?: boolean; mic?: boolean; camera?: boolean }
  /** Called the first time a kind is wanted (the host starts capturing it). */
  onWant?: (kind: "keys" | "mic" | "camera") => void
}
export type KeysState = { down: string[]; last: string | null; count: number; since: number; has: (key: string) => boolean }
export type MicState = { active: boolean; level: number; bass: number; mid: number; treble: number; wave: number[] }
export type CameraState = { active: boolean; image: CanvasImageSource | null; width: number; height: number }

/** `since` at rest and after a long idle (frames), like usePress. */
export const KEYS_IDLE_FRAMES = 600
/** Samples in MicState.wave (-1..1 each) */
export const MIC_WAVE_SAMPLES = 32
const EMPTY_KEYS: string[] = []
const KEYS_REST: KeysState = { down: EMPTY_KEYS, last: null, count: 0, since: KEYS_IDLE_FRAMES, has: () => false }
const WAVE_REST: number[] = (() => {
  const a: number[] = []
  for (let i = 0; i < MIC_WAVE_SAMPLES; i++) a.push(0)
  return a
})()
const MIC_REST: MicState = { active: false, level: 0, bass: 0, mid: 0, treble: 0, wave: WAVE_REST }
const CAMERA_REST: CameraState = { active: false, image: null, width: 0, height: 0 }

function inputsEnv(kind: "keys" | "mic" | "camera"): InputsEnv | null {
  const g = (typeof globalThis !== "undefined" ? globalThis : null) as (Record<string, unknown> & { __swishyInputs?: InputsEnv }) | null
  const env = g ? g.__swishyInputs : undefined
  if (!env || typeof env !== "object" || !env.live) return null
  if (!env.want) env.want = {}
  if (!env.want[kind]) {
    env.want[kind] = true
    if (typeof env.onWant === "function") env.onWant(kind)
  }
  return env
}

/** A key name as the kit reports it: single characters lowercase, " " as "Space", others as KeyboardEvent.key. */
export function keyName(key: string): string {
  if (key === " " || key === "Spacebar") return "Space"
  return key.length === 1 ? key.toLowerCase() : key
}

/** Live keyboard: keys held, the last key, presses so far and frames since the last press (fps for the frame count). */
function useKeys(fps = 30): KeysState {
  const env = inputsEnv("keys")
  const k = env && env.keys
  if (!k) return KEYS_REST
  const now = typeof performance !== "undefined" && performance.now ? performance.now() : 0
  const since = k.at ? Math.floor(((now - k.at) * (fps > 0 ? fps : 30)) / 1000) : KEYS_IDLE_FRAMES
  const down = k.down
  return {
    down,
    last: k.last,
    count: k.count,
    since: Math.min(Math.max(0, since), KEYS_IDLE_FRAMES),
    has: (key: string) => down.indexOf(keyName(key)) >= 0,
  }
}

/** Live microphone: level and three bands 0..1 (smoothed by the host), a short waveform -1..1. */
function useMic(): MicState {
  const env = inputsEnv("mic")
  const m = env && env.mic
  return m && m.active ? m : MIC_REST
}

/** Live camera: the latest frame as a drawable image (for CameraView, canvas or kit.useShader textures). */
function useCamera(): CameraState {
  const env = inputsEnv("camera")
  const c = env && env.camera
  return c && c.active && c.image ? c : CAMERA_REST
}

/**
 * Draws the live camera into a canvas that fills its box (`fit` cover | contain, mirrored like a
 * selfie by default). Without a camera (exports, permission refused) it renders `fallback`, or a
 * plain dark panel, in the same box: design that state too.
 */
function CameraView(props: { style?: React.CSSProperties; fit?: "cover" | "contain"; mirror?: boolean; fallback?: React.ReactNode }): React.ReactElement {
  const cam = useCamera()
  const ref = React.useRef<HTMLCanvasElement | null>(null)
  const img = cam.image
  React.useEffect(() => {
    const el = ref.current
    if (!el || !img) return
    if (el.width !== cam.width || el.height !== cam.height) {
      el.width = cam.width
      el.height = cam.height
    }
    const ctx = el.getContext("2d")
    if (ctx) ctx.drawImage(img, 0, 0, cam.width, cam.height)
  })
  const base: React.CSSProperties = { display: "block", width: "100%", height: "100%", ...(props.style || {}) }
  if (!cam.active) {
    return React.createElement("div", { "data-camera": "off", style: { background: "linear-gradient(160deg, #1b1f2a, #0b0d12)", overflow: "hidden", ...base } }, props.fallback === undefined ? null : props.fallback)
  }
  return React.createElement("canvas", {
    "data-camera": "on",
    ref,
    width: cam.width,
    height: cam.height,
    style: { objectFit: props.fit || "cover", transform: props.mirror === false ? undefined : "scaleX(-1)", ...base },
  })
}

// ── sample images ─────────────────────────────────────────────────────────
// Original procedural artwork as an SVG data URL, for an image param nobody has filled yet.
// Deterministic (seeded), no network, renders in <Img> on every surface and in exports.

export type SampleImageKind = "portrait" | "landscape" | "product" | "abstract" | "avatar" | "logo"
const SAMPLE_PALETTES: string[][] = [
  ["#1c2541", "#3a506b", "#5bc0be", "#f7f3e9"],
  ["#2b1d2a", "#6d3b47", "#e08e79", "#f6e7cb"],
  ["#10231c", "#1f6f5c", "#8fd3b6", "#eef7f1"],
  ["#241c3b", "#5a4b9c", "#c7b9ff", "#f4f1ff"],
  ["#2d2a1e", "#8a6d3b", "#e6c27a", "#fbf6e8"],
  ["#1b1f2a", "#3b4a6b", "#9fb3d9", "#eef2fb"],
]
function r2(n: number): string {
  return String(Math.round(n * 100) / 100)
}
/** `kit.sampleImage(kind, seed, { width, height })` -> data URL of an original SVG illustration. */
function sampleImage(kind: SampleImageKind | string, seed: number | string = 1, opts?: { width?: number; height?: number }): string {
  const s = rand(seed)
  const pal = SAMPLE_PALETTES[Math.floor(s * SAMPLE_PALETTES.length) % SAMPLE_PALETTES.length]
  const w = opts && opts.width ? opts.width : kind === "landscape" ? 1600 : kind === "portrait" ? 900 : 1200
  const h = opts && opts.height ? opts.height : kind === "landscape" ? 1000 : kind === "portrait" ? 1200 : 1200
  const s2 = rand(s + 1)
  const s3 = rand(s + 2)
  let body = ""
  const bg = '<rect width="' + w + '" height="' + h + '" fill="url(#g)"/>'
  const grad = '<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + pal[0] + '"/><stop offset="1" stop-color="' + pal[1] + '"/></linearGradient>'
  if (kind === "portrait") {
    const cx = w * (0.44 + s2 * 0.12)
    body =
      '<circle cx="' + r2(w * (0.3 + s3 * 0.4)) + '" cy="' + r2(h * 0.3) + '" r="' + r2(w * 0.38) + '" fill="' + pal[2] + '" opacity="0.35"/>' +
      '<ellipse cx="' + r2(cx) + '" cy="' + r2(h * 1.02) + '" rx="' + r2(w * 0.36) + '" ry="' + r2(h * 0.34) + '" fill="' + pal[1] + '"/>' +
      '<rect x="' + r2(cx - w * 0.07) + '" y="' + r2(h * 0.52) + '" width="' + r2(w * 0.14) + '" height="' + r2(h * 0.14) + '" rx="' + r2(w * 0.05) + '" fill="' + pal[3] + '"/>' +
      '<circle cx="' + r2(cx) + '" cy="' + r2(h * 0.4) + '" r="' + r2(w * 0.17) + '" fill="' + pal[3] + '"/>' +
      '<path d="M' + r2(cx - w * 0.19) + ' ' + r2(h * 0.4) + ' a' + r2(w * 0.19) + ' ' + r2(w * 0.19) + ' 0 0 1 ' + r2(w * 0.38) + ' 0 v' + r2(-h * 0.04) + ' a' + r2(w * 0.19) + ' ' + r2(w * 0.12) + ' 0 0 0 -' + r2(w * 0.38) + ' 0 z" fill="' + pal[0] + '"/>'
  } else if (kind === "landscape") {
    const sun = w * (0.2 + s2 * 0.6)
    body =
      '<circle cx="' + r2(sun) + '" cy="' + r2(h * 0.34) + '" r="' + r2(h * 0.13) + '" fill="' + pal[3] + '" opacity="0.9"/>' +
      '<path d="M0 ' + r2(h * 0.72) + ' Q' + r2(w * 0.25) + ' ' + r2(h * (0.5 + s3 * 0.1)) + ' ' + r2(w * 0.5) + ' ' + r2(h * 0.68) + ' T' + w + ' ' + r2(h * 0.6) + ' V' + h + ' H0 z" fill="' + pal[1] + '"/>' +
      '<path d="M0 ' + r2(h * 0.82) + ' Q' + r2(w * 0.35) + ' ' + r2(h * (0.66 + s2 * 0.08)) + ' ' + r2(w * 0.65) + ' ' + r2(h * 0.8) + ' T' + w + ' ' + r2(h * 0.76) + ' V' + h + ' H0 z" fill="' + pal[2] + '"/>' +
      '<path d="M0 ' + r2(h * 0.9) + ' Q' + r2(w * 0.5) + ' ' + r2(h * 0.84) + ' ' + w + ' ' + r2(h * 0.92) + ' V' + h + ' H0 z" fill="' + pal[0] + '"/>'
  } else if (kind === "product") {
    const bw = w * 0.42
    const bh = h * (0.36 + s2 * 0.12)
    body =
      '<ellipse cx="' + r2(w * 0.5) + '" cy="' + r2(h * 0.76) + '" rx="' + r2(bw * 0.7) + '" ry="' + r2(h * 0.04) + '" fill="' + pal[0] + '" opacity="0.45"/>' +
      '<rect x="' + r2(w * 0.5 - bw / 2) + '" y="' + r2(h * 0.7 - bh) + '" width="' + r2(bw) + '" height="' + r2(bh) + '" rx="' + r2(w * 0.04) + '" fill="' + pal[3] + '"/>' +
      '<rect x="' + r2(w * 0.5 - bw / 2) + '" y="' + r2(h * 0.7 - bh) + '" width="' + r2(bw * 0.5) + '" height="' + r2(bh) + '" rx="' + r2(w * 0.04) + '" fill="' + pal[2] + '" opacity="0.85"/>' +
      '<circle cx="' + r2(w * 0.5 + bw * 0.22) + '" cy="' + r2(h * 0.7 - bh * 0.5) + '" r="' + r2(bw * 0.1) + '" fill="' + pal[1] + '"/>'
  } else if (kind === "avatar") {
    body =
      '<circle cx="' + r2(w * 0.5) + '" cy="' + r2(h * 0.5) + '" r="' + r2(Math.min(w, h) * 0.46) + '" fill="' + pal[2] + '"/>' +
      '<circle cx="' + r2(w * 0.5) + '" cy="' + r2(h * 0.42) + '" r="' + r2(Math.min(w, h) * 0.15) + '" fill="' + pal[3] + '"/>' +
      '<path d="M' + r2(w * 0.24) + ' ' + r2(h * 0.86) + ' a' + r2(w * 0.26) + ' ' + r2(h * 0.26) + ' 0 0 1 ' + r2(w * 0.52) + ' 0 z" fill="' + pal[3] + '"/>'
  } else if (kind === "logo") {
    const m = Math.min(w, h)
    body =
      '<rect x="' + r2(w * 0.5 - m * 0.3) + '" y="' + r2(h * 0.5 - m * 0.3) + '" width="' + r2(m * 0.6) + '" height="' + r2(m * 0.6) + '" rx="' + r2(m * 0.16) + '" fill="' + pal[3] + '"/>' +
      '<path d="M' + r2(w * 0.5 - m * 0.16) + ' ' + r2(h * 0.5 + m * 0.14) + ' L' + r2(w * 0.5) + ' ' + r2(h * 0.5 - m * (0.1 + s2 * 0.08)) + ' L' + r2(w * 0.5 + m * 0.16) + ' ' + r2(h * 0.5 + m * 0.14) + ' z" fill="' + pal[1] + '"/>' +
      '<circle cx="' + r2(w * 0.5) + '" cy="' + r2(h * 0.5 + m * 0.06) + '" r="' + r2(m * 0.05) + '" fill="' + pal[2] + '"/>'
  } else {
    // abstract
    body = ""
    for (let i = 0; i < 5; i++) {
      const a = rand(s + 3 + i)
      const b = rand(s + 9 + i)
      body += '<circle cx="' + r2(w * a) + '" cy="' + r2(h * b) + '" r="' + r2(Math.min(w, h) * (0.12 + 0.2 * rand(s + 20 + i))) + '" fill="' + pal[2 + (i % 2)] + '" opacity="' + r2(0.35 + 0.4 * ((i + 1) / 5)) + '"/>'
    }
  }
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '"><defs>' + grad + "</defs>" + bg + body + "</svg>"
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)
}

export const kit = {
  sound,
  type,
  gap,
  surface,
  loopT,
  cycle,
  wave,
  pingPong,
  span,
  stagger,
  easeIn,
  easeOut,
  easeInOut,
  backOut,
  overshoot,
  smoothstep,
  clamp,
  lerp,
  map,
  formatNumber,
  rand,
  noise1D,
  noise2D,
  fbm2D,
  noiseLoop,
  hexToRgb,
  rgba,
  mix,
  lighten,
  darken,
  luminance,
  contrastInk,
  hsl,
  splitWords,
  splitChars,
  wrapWords,
  fitFontSize,
  fitText,
  breakpoint,
  cursorAt,
  cursor,
  useSmoothPointer,
  useKeys,
  useMic,
  useCamera,
  CameraView,
  sampleImage,
  useShader,
  catmullRomPath,
  polygonPoints,
  radialStops,
}

export type Kit = typeof kit
