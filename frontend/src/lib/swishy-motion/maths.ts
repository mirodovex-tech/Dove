/**
 * @swishy/motion maths: frame-based animation helpers with the same call
 * shapes and results as the scene runtime Swishy previews and exports with,
 * so a compiled Swishy component animates identically on any website.
 *
 * Written from the standard formulas (piecewise-linear interpolation, the
 * analytic damped harmonic oscillator, cubic-bezier easing, mulberry32 PRNG).
 * No dependencies. MIT.
 */

// ── interpolate ──────────────────────────────────────────────────────────

export type ExtrapolateType = "extend" | "identity" | "clamp" | "wrap"

export interface InterpolateOptions {
  easing?: (t: number) => number
  extrapolateLeft?: ExtrapolateType
  extrapolateRight?: ExtrapolateType
}

function assertRange(range: readonly number[], name: string) {
  if (range.length < 2) throw new Error(`${name} must have at least 2 elements`)
  for (const v of range) if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${name} must contain only finite numbers`)
}

function segment(
  input: number,
  [inMin, inMax]: [number, number],
  [outMin, outMax]: [number, number],
  easing: (t: number) => number,
  left: ExtrapolateType,
  right: ExtrapolateType,
): number {
  let value = input
  if (value < inMin) {
    if (left === "identity") return value
    if (left === "clamp") value = inMin
    else if (left === "wrap") value = inMin + ((((value - inMin) % (inMax - inMin)) + (inMax - inMin)) % (inMax - inMin))
  }
  if (value > inMax) {
    if (right === "identity") return value
    if (right === "clamp") value = inMax
    else if (right === "wrap") value = inMin + ((value - inMin) % (inMax - inMin))
  }
  if (outMin === outMax) return outMin
  let t = (value - inMin) / (inMax - inMin)
  t = easing(t)
  return outMin + t * (outMax - outMin)
}

export function interpolate(
  input: number,
  inputRange: readonly number[],
  outputRange: readonly number[],
  options: InterpolateOptions = {},
): number {
  if (typeof input !== "number") throw new TypeError("interpolate: input must be a number")
  assertRange(inputRange, "inputRange")
  assertRange(outputRange, "outputRange")
  if (inputRange.length !== outputRange.length) throw new Error("inputRange and outputRange must have the same length")
  for (let i = 1; i < inputRange.length; i++) {
    if (!(inputRange[i] > inputRange[i - 1])) throw new Error("inputRange must be strictly increasing")
  }
  const easing = options.easing ?? ((t: number) => t)
  const left = options.extrapolateLeft ?? "extend"
  const right = options.extrapolateRight ?? "extend"
  // Pick the segment: last one whose start is <= input (or the first)
  let i = 1
  for (; i < inputRange.length - 1; i++) if (inputRange[i] >= input) break
  const a = i - 1
  return segment(input, [inputRange[a], inputRange[i]], [outputRange[a], outputRange[i]], easing, left, right)
}

// ── Easing ───────────────────────────────────────────────────────────────

type EasingFn = (t: number) => number

/** Cubic-bezier easing, solved for x with Newton-Raphson + bisection. */
function bezier(x1: number, y1: number, x2: number, y2: number): EasingFn {
  if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) throw new Error("bezier x values must be in [0, 1]")
  if (x1 === y1 && x2 === y2) return (t) => t
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  const solveX = (x: number) => {
    let t = x
    for (let i = 0; i < 8; i++) {
      const err = sampleX(t) - x
      if (Math.abs(err) < 1e-7) return t
      const d = slopeX(t)
      if (Math.abs(d) < 1e-6) break
      t -= err / d
    }
    let lo = 0
    let hi = 1
    t = x
    for (let i = 0; i < 60 && hi - lo > 1e-9; i++) {
      const v = sampleX(t)
      if (Math.abs(v - x) < 1e-9) return t
      if (v < x) lo = t
      else hi = t
      t = (lo + hi) / 2
    }
    return t
  }
  return (x) => (x <= 0 ? 0 : x >= 1 ? 1 : sampleY(solveX(x)))
}

export const Easing = {
  step0: (n: number) => (n > 0 ? 1 : 0),
  step1: (n: number) => (n >= 1 ? 1 : 0),
  linear: (t: number) => t,
  ease: (t: number) => bezier(0.42, 0, 1, 1)(t),
  quad: (t: number) => t * t,
  cubic: (t: number) => t * t * t,
  poly: (n: number): EasingFn => (t) => t ** n,
  sin: (t: number) => 1 - Math.cos((t * Math.PI) / 2),
  circle: (t: number) => 1 - Math.sqrt(1 - t * t),
  exp: (t: number) => 2 ** (10 * (t - 1)),
  elastic: (bounciness = 1): EasingFn => {
    const p = bounciness * Math.PI
    return (t) => 1 - Math.cos((t * Math.PI) / 2) ** 3 * Math.cos(t * p)
  },
  back: (s = 1.70158): EasingFn => (t) => t * t * ((s + 1) * t - s),
  bounce: (t: number): number => {
    if (t < 1 / 2.75) return 7.5625 * t * t
    if (t < 2 / 2.75) {
      const u = t - 1.5 / 2.75
      return 7.5625 * u * u + 0.75
    }
    if (t < 2.5 / 2.75) {
      const u = t - 2.25 / 2.75
      return 7.5625 * u * u + 0.9375
    }
    const u = t - 2.625 / 2.75
    return 7.5625 * u * u + 0.984375
  },
  bezier: (x1: number, y1: number, x2: number, y2: number): EasingFn => bezier(x1, y1, x2, y2),
  in: (easing: EasingFn): EasingFn => easing,
  out: (easing: EasingFn): EasingFn => (t) => 1 - easing(1 - t),
  inOut: (easing: EasingFn): EasingFn => (t) => (t < 0.5 ? easing(t * 2) / 2 : 1 - easing((1 - t) * 2) / 2),
}

// ── spring ───────────────────────────────────────────────────────────────

export interface SpringConfig {
  damping: number
  mass: number
  stiffness: number
  overshootClamping: boolean
}

const DEFAULT_SPRING: SpringConfig = { damping: 10, mass: 1, stiffness: 100, overshootClamping: false }

interface SpringState {
  current: number
  velocity: number
}

/**
 * Advances a unit spring (from 0 toward 1) by `dtMs` using the closed-form
 * solution of m·x'' + c·x' + k·(x - 1) = 0. Time is in milliseconds and the
 * constants are scaled per millisecond.
 */
function advanceSpring(state: SpringState, dtMs: number, config: SpringConfig): SpringState {
  const c = config.damping
  const m = config.mass
  const k = config.stiffness
  const v0 = -state.velocity
  const x0 = 1 - state.current
  const t = dtMs / 1000
  const zeta = c / (2 * Math.sqrt(k * m))
  const omega0 = Math.sqrt(k / m)
  let x: number
  let v: number
  if (zeta < 1) {
    const omega1 = omega0 * Math.sqrt(1 - zeta * zeta)
    const env = Math.exp(-zeta * omega0 * t)
    const sin1 = Math.sin(omega1 * t)
    const cos1 = Math.cos(omega1 * t)
    x = 1 - env * (((v0 + zeta * omega0 * x0) / omega1) * sin1 + x0 * cos1)
    v =
      zeta * omega0 * env * ((sin1 * (v0 + zeta * omega0 * x0)) / omega1 + x0 * cos1) -
      env * (cos1 * (v0 + zeta * omega0 * x0) - omega1 * x0 * sin1)
  } else {
    const env = Math.exp(-omega0 * t)
    x = 1 - env * (x0 + (v0 + omega0 * x0) * t)
    v = env * (v0 * (t * omega0 - 1) + t * x0 * omega0 * omega0)
  }
  return { current: x, velocity: v }
}

function springProgress(frame: number, fps: number, config: SpringConfig): number {
  const frameClamped = Math.max(0, frame)
  const whole = Math.floor(frameClamped)
  const frac = frameClamped - whole
  let state: SpringState = { current: 0, velocity: 0 }
  const step = 1000 / fps
  for (let i = 0; i < whole; i++) state = advanceSpring(state, step, config)
  if (frac > 0) state = advanceSpring(state, step * frac, config)
  return state.current
}

/** Frames until a unit spring stays within `threshold` of its target. */
export function measureSpring({
  fps,
  config = {},
  threshold = 0.005,
}: {
  fps: number
  config?: Partial<SpringConfig>
  threshold?: number
}): number {
  if (!(threshold > 0 && threshold < 1)) throw new Error("threshold must be between 0 and 1")
  const cfg = { ...DEFAULT_SPRING, ...config }
  let frame = 0
  let state: SpringState = { current: 0, velocity: 0 }
  const step = 1000 / fps
  const settledFor = (start: number, s: SpringState) => {
    // Bouncy springs can pass the threshold and come back out; require 20 calm frames
    let probe = s
    for (let i = 0; i < 20; i++) {
      probe = advanceSpring(probe, step, cfg)
      if (Math.abs(1 - probe.current) >= threshold) return false
    }
    return start >= 0
  }
  while (frame < 100000) {
    if (Math.abs(1 - state.current) < threshold && settledFor(frame, state)) return frame
    state = advanceSpring(state, step, cfg)
    frame++
  }
  return frame
}

export function spring({
  frame,
  fps,
  config = {},
  from = 0,
  to = 1,
  durationInFrames,
  durationRestThreshold,
  delay = 0,
  reverse = false,
}: {
  frame: number
  fps: number
  config?: Partial<SpringConfig>
  from?: number
  to?: number
  durationInFrames?: number
  durationRestThreshold?: number
  delay?: number
  reverse?: boolean
}): number {
  const cfg = { ...DEFAULT_SPRING, ...config }
  const needsNatural = reverse || durationInFrames !== undefined
  const natural = needsNatural ? measureSpring({ fps, config: cfg, threshold: durationRestThreshold }) : 0
  // Reverse plays the spring backwards over its (stretched or natural) length
  const reversed = reverse ? (durationInFrames ?? natural) - frame : frame
  const delayed = reversed + (reverse ? delay : -delay)
  if (durationInFrames && delayed > durationInFrames) return to
  // Stretch the natural motion to the requested length
  const t = durationInFrames === undefined ? delayed : delayed / (durationInFrames / natural)
  const progress = springProgress(t, fps, cfg)
  // Clamp compares unit progress with `to` (same behaviour as the scene runtime)
  const inner = cfg.overshootClamping ? (to >= from ? Math.min(progress, to) : Math.max(progress, to)) : progress
  return from === 0 && to === 1 ? inner : interpolate(inner, [0, 1], [from, to])
}

// ── colours ──────────────────────────────────────────────────────────────

type RGBA = [number, number, number, number]

const NAMED: Record<string, string> = {
  transparent: "#00000000",
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  yellow: "#ffff00",
  orange: "#ffa500",
  purple: "#800080",
  gray: "#808080",
  grey: "#808080",
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  // Channels are stored as whole numbers, like any other parsed colour
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)]
}

export function parseColor(input: string): RGBA {
  const color = input.trim().toLowerCase()
  const named = NAMED[color]
  if (named) return parseColor(named)
  let m = color.match(/^#([0-9a-f]{3,8})$/)
  if (m) {
    let hex = m[1]
    if (hex.length === 3 || hex.length === 4) hex = hex.split("").map((c) => c + c).join("")
    if (hex.length !== 6 && hex.length !== 8) throw new Error(`Invalid color: ${input}`)
    const n = (i: number) => parseInt(hex.slice(i, i + 2), 16)
    return [n(0), n(2), n(4), hex.length === 8 ? n(6) / 255 : 1]
  }
  m = color.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/)
  if (m) {
    const alpha = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4])
    return [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), alpha]
  }
  m = color.match(/^hsla?\(\s*([\d.]+)(?:deg)?\s*[,\s]\s*([\d.]+)%\s*[,\s]\s*([\d.]+)%\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/)
  if (m) {
    const [r, g, b] = hslToRgb(parseFloat(m[1]), parseFloat(m[2]) / 100, parseFloat(m[3]) / 100)
    const alpha = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4])
    return [r, g, b, alpha]
  }
  throw new Error(`Invalid color: ${input}`)
}

export function interpolateColors(input: number, inputRange: readonly number[], outputRange: readonly string[]): string {
  if (inputRange.length !== outputRange.length) throw new Error("inputRange and outputRange must have the same length")
  const colors = outputRange.map(parseColor)
  const channel = (c: number) =>
    interpolate(input, inputRange, colors.map((x) => x[c]), { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
  const r = Math.round(channel(0))
  const g = Math.round(channel(1))
  const b = Math.round(channel(2))
  const a = Number(channel(3).toFixed(3))
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

// ── random ───────────────────────────────────────────────────────────────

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

/** Deterministic pseudo-random number in [0, 1) for a seed (same seed, same number, every render). */
export function random(seed: number | string | null): number {
  if (seed === null) return Math.random()
  if (typeof seed === "string") return mulberry32(hashString(seed))
  if (typeof seed === "number") return mulberry32(seed * 10000000000)
  throw new Error("random() expects a number or string seed")
}
