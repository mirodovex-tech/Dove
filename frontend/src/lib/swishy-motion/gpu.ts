/**
 * GPU shader surface for scene code: `kit.useShader(options)` returns a
 * <canvas> that draws one full-canvas fragment shader. WebGPU is used in live
 * views when the scene supplies WGSL and the browser has it; WebGL2 is used
 * everywhere else, and always while a video is being rendered (WebGL2 draws
 * synchronously, so each frame is on the canvas before it is captured).
 *
 * Exact twin of the plain-JS copy in lib/scene-kit/gpu-code.ts (iframes).
 *
 * The shader contract (identical in GLSL ES 3.00 and WGSL):
 *   - write `render(uv)` returning a premultiplied RGBA colour; uv is 0..1
 *     with (0, 0) at the TOP-left in both languages
 *   - uniforms are all vec4 in one block `u`: u.iResolution (css width,
 *     height, aspect, min side), u.iTime (phase 0..1, phase * 2PI, 0, 0),
 *     u.iPointer (x, y, active 0..1, 0) and one field per `uniforms` key
 *     (numbers fill .x, arrays fill xyzw, colour strings become rgba 0..1)
 *   - `include` adds shared functions in both languages (see SHADER_CHUNK_NAMES):
 *     hash (hash11/21/22/33), simplex2, simplex3, fbm (fbm2/fbm3), domainWarp,
 *     voronoi, roundedBoxSdf, smin, rotate2d, fresnelSchlick, refractRgb,
 *     kawaseBloom, gaussian9, filmGrain, srgb, luma, palette, hsv, bayer,
 *     bayer4, bayer8, glyph5x5
 *   - textures are iChannel0..3 (premultiplied, clamp, linear); sample with
 *     texture(iChannel0, uv) in GLSL, textureSampleLevel(iChannel0, iSampler, uv, 0.0)
 *     in WGSL
 * No feedback buffers: a frame depends only on its uniforms, so exports can
 * render frames in any order and loops close when `time` does.
 */
import * as React from "react"
import { include as includeChunks, CHUNK_NAMES } from "./shader-chunks"

export type ShaderUniform = number | string | readonly number[]

export type ShaderTexture = {
  /** The 2D canvas is repainted and re-uploaded only when this changes (and when fonts or the image finish loading). */
  key: string
  width: number
  height: number
  /** Image drawn first ("cover" fit), loaded with crossOrigin="anonymous". */
  src?: string
  /** Paints the texture; `image` is the loaded src image or null. */
  draw?: (ctx: CanvasRenderingContext2D, width: number, height: number, image: HTMLImageElement | null) => void
}

export type ShaderOptions = {
  width: number
  height: number
  /** GLSL ES 3.00 body that defines `vec4 render(vec2 uv)`. Required: every runtime can fall back to it. */
  glsl: string
  /** WGSL body that defines `fn render(uv: vec2f) -> vec4f`. Optional; enables WebGPU in live views. */
  wgsl?: string
  /** "webgpu" uses WebGPU live when available (needs wgsl); default "webgl2". Exports always use WebGL2. */
  prefer?: "webgl2" | "webgpu"
  /** Shared shader chunks to prepend in both languages, e.g. ["fbm", "voronoi"]. */
  include?: string[]
  /** Loop phase 0..1 (kit.loopT). */
  time?: number
  /** Pointer 0..1 with activity `a` (kit.useSmoothPointer). */
  pointer?: { x: number; y: number; a?: number }
  uniforms?: Record<string, ShaderUniform>
  /** Up to four textures, bound as iChannel0..3. */
  textures?: ShaderTexture[]
  /** Canvas pixels per CSS pixel. Default: devicePixelRatio (max 2) live, 1 while rendering. */
  pixelRatio?: number
  /** CSS background shown before the first frame or when no GPU is available. */
  background?: string
  style?: React.CSSProperties
  /** Optional: the export runtimes already make shaders wait for fonts and images. */
  delay?: { delayRender: (label?: string) => number; continueRender: (handle: number) => void }
}

/** Names accepted by the `include` option. */
export const SHADER_CHUNK_NAMES: readonly string[] = CHUNK_NAMES

const MAX_TEXTURES = 4
const MAX_LIVE_PIXELS = 2200000
const BUILTINS = ["iResolution", "iTime", "iPointer"]
const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/
/**
 * Uniform names that are keywords (or reserved) in WGSL or GLSL ES 3.00. Such a name is kept: it
 * is declared in the block as `<name>_` and every `u.<name>` in the scene's shader source is
 * rewritten to it (fieldName / rewriteUniformRefs), so a scene that names a uniform `ptr` or
 * `filter` still compiles. Before 2026-11-10 the uniform was skipped, which left `u.ptr` undeclared
 * and the whole shader failed to compile.
 */
const RESERVED = (
  "loop var let fn struct if else for while return break continue continuing discard switch case default true false const " +
  "in out inout uniform buffer layout precision highp mediump lowp sampler texture filter enable requires alias override " +
  "bool int uint float double vec2 vec3 vec4 mat2 mat3 mat4 f32 i32 u32 f16 ptr array atomic void main render u " +
  "attribute varying centroid flat smooth invariant input output active common partition target module self super type"
).split(" ")

type AnyGpu = any // WebGPU types are not in every TS lib; the twin is plain JS anyway

type TexState = { key: string; canvas: HTMLCanvasElement | null; version: number; src: string }

type ShaderState = {
  opts: ShaderOptions
  backend: "" | "webgpu-pending" | "webgpu" | "webgl2" | "failed"
  gpuFailed: boolean
  canvasKey: number
  canvas: HTMLCanvasElement | null
  sourceKey: string
  tex: TexState[]
  images: Record<string, { img: HTMLImageElement | null; done: boolean }>
  fontsVersion: number
  bump: () => void
  gl: null | {
    gl: WebGL2RenderingContext
    program: WebGLProgram | null
    ubo: WebGLBuffer | null
    textures: (WebGLTexture | null)[]
    uploaded: number[]
    lost: boolean
    failedKey: string
  }
  gpu: null | {
    device: AnyGpu
    context: AnyGpu
    format: string
    pipeline: AnyGpu
    layout: AnyGpu
    buffer: AnyGpu
    sampler: AnyGpu
    textures: AnyGpu[]
    sizes: string[]
    uploaded: number[]
    bindGroup: AnyGpu
    bufferSize: number
  }
  disposed: boolean
  /** On screen (IntersectionObserver); off-screen canvases give their GPU context back */
  visible: boolean
  released: boolean
  offTimer: ReturnType<typeof setTimeout> | null
  io: IntersectionObserver | null
  lastRecover: number
}

const useIsoLayoutEffect = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect

/** True while a video export is rendering (set by the export runtimes). */
function isRendering(): boolean {
  return typeof globalThis !== "undefined" && (globalThis as Record<string, unknown>).__SWISHY_RENDERING__ === true
}

type DelayFns = { delayRender: (label?: string) => number; continueRender: (handle: number) => void }

/**
 * Called by the export runtimes on every frame: shaders draw synchronously
 * with WebGL2 from now on, and wait for fonts and images through the
 * runtime's (scoped) delayRender, so scene code never needs to pass it.
 */
export function markShaderRendering(delay?: DelayFns): void {
  const g = globalThis as Record<string, unknown>
  g.__SWISHY_RENDERING__ = true
  if (delay) g.__SWISHY_RENDER_DELAY__ = delay
}

function delayOf(s: ShaderState): DelayFns | null {
  if (s.opts.delay) return s.opts.delay
  if (!isRendering()) return null
  const d = (globalThis as Record<string, unknown>).__SWISHY_RENDER_DELAY__ as DelayFns | undefined
  return d || null
}

function hexToVec(color: string): number[] {
  const h = String(color).trim().replace("#", "")
  const full = h.length === 3 || h.length === 4 ? h.split("").map((c) => c + c).join("") : h
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(full)) return [0, 0, 0, 1]
  const n = (i: number) => parseInt(full.slice(i, i + 2), 16) / 255
  return [n(0), n(2), n(4), full.length === 8 ? n(6) : 1]
}

function toVec4(v: ShaderUniform | undefined): number[] {
  if (typeof v === "number") return [isFinite(v) ? v : 0, 0, 0, 0]
  if (typeof v === "string") return hexToVec(v)
  const out = [0, 0, 0, 0]
  if (v && typeof v.length === "number") {
    for (let i = 0; i < 4 && i < v.length; i++) out[i] = isFinite(Number(v[i])) ? Number(v[i]) : 0
  }
  return out
}

const WARNED: Record<string, boolean> = {}

/** True when `k` cannot be a field name as written (a keyword, a reserved prefix, or a double underscore). */
export function isReservedUniformName(k: string): boolean {
  return RESERVED.indexOf(k) >= 0 || k.indexOf("__") >= 0 || /^(gl_|webgl_|_webgl_|swishy)/i.test(k)
}

/** The block field a uniform key is declared as: the key itself, or the key with a trailing underscore when it is reserved. */
export function fieldName(k: string): string {
  return isReservedUniformName(k) ? k + "_" : k
}

/** `u.<key>` in the scene's shader source becomes `u.<field>` for every renamed uniform. */
export function rewriteUniformRefs(source: string, names: string[]): string {
  let out = source
  for (const k of names) {
    const f = fieldName(k)
    if (f !== k) out = out.replace(new RegExp("\\bu\\." + k + "\\b", "g"), "u." + f)
  }
  return out
}

function uniformNames(opts: ShaderOptions): string[] {
  const names: string[] = []
  const u = opts.uniforms || {}
  for (const k of Object.keys(u)) {
    if (!IDENT_RE.test(k) || BUILTINS.indexOf(k) >= 0) continue
    // A renamed key that collides with another key is dropped (only "ptr" next to "ptr_")
    if (isReservedUniformName(k) && Object.prototype.hasOwnProperty.call(u, fieldName(k))) continue
    if (isReservedUniformName(k) && !WARNED[k] && typeof console !== "undefined") {
      console.warn('[kit.useShader] uniform "' + k + '" is a reserved word; it is exposed as u.' + fieldName(k) + " (references rewritten)")
      WARNED[k] = true
    }
    names.push(k)
  }
  return names
}

function textureCount(opts: ShaderOptions): number {
  return Math.min(MAX_TEXTURES, opts.textures ? opts.textures.length : 0)
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

/** Uniform block contents: builtins then user uniforms, one vec4 each. */
function uniformData(opts: ShaderOptions, names: string[]): Float32Array {
  const w = Math.max(1, opts.width)
  const h = Math.max(1, opts.height)
  const t = typeof opts.time === "number" && isFinite(opts.time) ? opts.time : 0
  const p = opts.pointer || { x: 0.5, y: 0.5, a: 0 }
  const data = new Float32Array((BUILTINS.length + names.length) * 4)
  data.set([w, h, w / h, Math.min(w, h)], 0)
  data.set([t, t * Math.PI * 2, 0, 0], 4)
  data.set([p.x, p.y, typeof p.a === "number" ? p.a : 0, 0], 8)
  const u = opts.uniforms || {}
  for (let i = 0; i < names.length; i++) data.set(toVec4(u[names[i]]), (BUILTINS.length + i) * 4)
  return data
}

/** Short, stable description of what the canvas shows (SSR markup and checks see params change). */
function signature(opts: ShaderOptions, names: string[]): string {
  const u = opts.uniforms || {}
  const parts = ["t=" + round4(typeof opts.time === "number" ? opts.time : 0)]
  for (const n of names) parts.push(n + "=" + toVec4(u[n]).map(round4).join(","))
  const tex = opts.textures || []
  for (let i = 0; i < textureCount(opts); i++) parts.push("c" + i + "=" + tex[i].key)
  return parts.join(";")
}

function glslSource(opts: ShaderOptions, names: string[]): string {
  const fields = BUILTINS.concat(names.map(fieldName)).map((n) => "  vec4 " + n + ";").join("\n")
  const lines = [
    "#version 300 es",
    "precision highp float;",
    "precision highp int;",
    "in vec2 vUv;",
    "out vec4 swishyFragColor;",
    "layout(std140) uniform SwishyU {",
    fields,
    "} u;",
  ]
  for (let i = 0; i < textureCount(opts); i++) lines.push("uniform sampler2D iChannel" + i + ";")
  if (opts.include && opts.include.length) lines.push(includeChunks(opts.include, "glsl"))
  lines.push(rewriteUniformRefs(opts.glsl, names))
  lines.push("void main() { swishyFragColor = render(vUv); }")
  return lines.join("\n")
}

const GLSL_VERTEX = [
  "#version 300 es",
  "out vec2 vUv;",
  "void main() {",
  "  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;",
  "  vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);",
  "  gl_Position = vec4(p, 0.0, 1.0);",
  "}",
].join("\n")

function wgslSource(opts: ShaderOptions, names: string[]): string {
  const fields = BUILTINS.concat(names.map(fieldName)).map((n) => "  " + n + ": vec4f,").join("\n")
  const lines = [
    "struct SwishyU {",
    fields,
    "};",
    "@group(0) @binding(0) var<uniform> u: SwishyU;",
    "@group(0) @binding(1) var iSampler: sampler;",
  ]
  for (let i = 0; i < textureCount(opts); i++) lines.push("@group(0) @binding(" + (i + 2) + ") var iChannel" + i + ": texture_2d<f32>;")
  lines.push("struct SwishyVOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };")
  lines.push("@vertex fn swishyVs(@builtin(vertex_index) i: u32) -> SwishyVOut {")
  lines.push("  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;")
  lines.push("  var o: SwishyVOut;")
  lines.push("  o.pos = vec4f(p, 0.0, 1.0);")
  lines.push("  o.uv = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);")
  lines.push("  return o;")
  lines.push("}")
  if (opts.include && opts.include.length) lines.push(includeChunks(opts.include, "wgsl"))
  lines.push(rewriteUniformRefs(opts.wgsl || "", names))
  lines.push("@fragment fn swishyFs(v: SwishyVOut) -> @location(0) vec4f { return render(v.uv); }")
  return lines.join("\n")
}

function pixelRatioOf(opts: ShaderOptions): number {
  if (typeof opts.pixelRatio === "number" && opts.pixelRatio > 0) return Math.min(4, opts.pixelRatio)
  if (isRendering() || typeof window === "undefined") return 1
  // Live: sharp on retina, but never more than ~2.2 MP per frame
  const budget = Math.sqrt(MAX_LIVE_PIXELS / Math.max(1, opts.width * opts.height))
  return Math.max(0.5, Math.min(2, window.devicePixelRatio || 1, budget))
}

// ── textures (2D canvases) ───────────────────────────────────────────────

function loadImage(s: ShaderState, src: string): HTMLImageElement | null {
  const entry = s.images[src]
  if (entry) return entry.done ? entry.img : null
  const rec: { img: HTMLImageElement | null; done: boolean } = { img: null, done: false }
  s.images[src] = rec
  const delay = delayOf(s)
  let handle: number | null = null
  try {
    if (delay) handle = delay.delayRender("Loading shader image " + src)
  } catch {
    handle = null
  }
  const img = new Image()
  img.crossOrigin = "anonymous"
  const finish = (ok: boolean) => {
    rec.img = ok ? img : null
    rec.done = true
    for (const t of s.tex) if (t.src === src) t.key = ""
    if (!s.disposed) {
      drawNow(s)
      s.bump()
    }
    if (delay && handle !== null) delay.continueRender(handle)
  }
  img.onload = () => finish(true)
  img.onerror = () => finish(false)
  img.src = src
  return null
}

function paintTextures(s: ShaderState): void {
  const list = (s.opts.textures || []).slice(0, MAX_TEXTURES)
  for (let i = 0; i < list.length; i++) {
    const def = list[i]
    const want = def.key + "|" + (def.src || "") + "|" + s.fontsVersion + "|" + def.width + "x" + def.height
    let t = s.tex[i]
    if (!t) {
      t = { key: "", canvas: null, version: 0, src: "" }
      s.tex[i] = t
    }
    if (t.key === want && t.canvas) continue
    const w = Math.max(1, Math.round(def.width))
    const h = Math.max(1, Math.round(def.height))
    if (!t.canvas) t.canvas = document.createElement("canvas")
    if (t.canvas.width !== w) t.canvas.width = w
    if (t.canvas.height !== h) t.canvas.height = h
    const ctx = t.canvas.getContext("2d")
    if (!ctx) continue
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, w, h)
    t.src = def.src || ""
    const img = def.src ? loadImage(s, def.src) : null
    if (img && img.naturalWidth > 0) {
      const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight)
      const dw = img.naturalWidth * scale
      const dh = img.naturalHeight * scale
      try {
        ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh)
      } catch {
        // drawing failed; leave the texture to draw()
      }
    }
    if (def.draw) {
      try {
        ctx.save()
        def.draw(ctx, w, h, img)
        ctx.restore()
      } catch (e) {
        console.error("[kit.useShader] texture draw failed", e)
      }
    }
    t.key = want
    t.version++
  }
  s.tex.length = list.length
}

// ── WebGL2 ───────────────────────────────────────────────────────────────

function compileGl(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type)
  if (!sh) return null
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error("[kit.useShader] GLSL compile error\n" + gl.getShaderInfoLog(sh))
    gl.deleteShader(sh)
    return null
  }
  return sh
}

function initGl(s: ShaderState, canvas: HTMLCanvasElement): boolean {
  if (s.gl && s.gl.lost) return false
  if (!s.gl) {
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false })
    if (!gl) return false
    s.gl = { gl, program: null, ubo: null, textures: [], uploaded: [], lost: false, failedKey: "" }
    const state = s.gl
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault()
      state.lost = true
    })
  }
  const g = s.gl
  const gl = g.gl
  const names = uniformNames(s.opts)
  const key = "gl|" + names.join(",") + "|" + textureCount(s.opts) + "|" + (s.opts.include || []).join(",") + "|" + s.opts.glsl
  if (g.program && s.sourceKey === key) return true
  // A shader that failed to compile is not retried every frame
  if (g.failedKey === key) return false
  if (g.program) gl.deleteProgram(g.program)
  g.program = null
  s.sourceKey = key
  g.failedKey = key
  let fragSource: string
  try {
    fragSource = glslSource(s.opts, names)
  } catch (e) {
    console.error("[kit.useShader]", e)
    return false
  }
  const vs = compileGl(gl, gl.VERTEX_SHADER, GLSL_VERTEX)
  const fs = compileGl(gl, gl.FRAGMENT_SHADER, fragSource)
  if (!vs || !fs) return false
  const program = gl.createProgram()
  if (!program) return false
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("[kit.useShader] GLSL link error\n" + gl.getProgramInfoLog(program))
    gl.deleteProgram(program)
    return false
  }
  g.program = program
  g.failedKey = ""
  const block = gl.getUniformBlockIndex(program, "SwishyU")
  if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, block, 0)
  if (!g.ubo) g.ubo = gl.createBuffer()
  gl.useProgram(program)
  for (let i = 0; i < textureCount(s.opts); i++) {
    const loc = gl.getUniformLocation(program, "iChannel" + i)
    if (loc) gl.uniform1i(loc, i)
  }
  g.uploaded = []
  return true
}

function drawGl(s: ShaderState, canvas: HTMLCanvasElement): boolean {
  if (!initGl(s, canvas) || !s.gl || !s.gl.program) return false
  const g = s.gl
  const gl = g.gl
  const names = uniformNames(s.opts)
  gl.viewport(0, 0, canvas.width, canvas.height)
  gl.useProgram(g.program)
  gl.bindBuffer(gl.UNIFORM_BUFFER, g.ubo)
  gl.bufferData(gl.UNIFORM_BUFFER, uniformData(s.opts, names), gl.DYNAMIC_DRAW)
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, g.ubo)
  for (let i = 0; i < s.tex.length; i++) {
    const t = s.tex[i]
    if (!g.textures[i]) {
      g.textures[i] = gl.createTexture()
      g.uploaded[i] = -1
    }
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, g.textures[i])
    if (g.uploaded[i] !== t.version && t.canvas) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, t.canvas)
      } catch (e) {
        console.error("[kit.useShader] texture upload failed", e)
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      g.uploaded[i] = t.version
    }
  }
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  return true
}

// ── WebGPU ───────────────────────────────────────────────────────────────

function startGpu(s: ShaderState, canvas: HTMLCanvasElement): void {
  const nav = navigator as unknown as { gpu?: AnyGpu }
  const fail = (why: unknown) => {
    if (why) console.warn("[kit.useShader] WebGPU unavailable, using WebGL2", why)
    s.gpuFailed = true
    s.gpu = null
    s.backend = ""
    s.canvasKey++
    if (!s.disposed) s.bump()
  }
  s.backend = "webgpu-pending"
  Promise.resolve()
    .then(() => nav.gpu.requestAdapter())
    .then((adapter: AnyGpu) => {
      if (!adapter) throw new Error("no adapter")
      return adapter.requestDevice()
    })
    .then((device: AnyGpu) => {
      if (s.disposed) {
        device.destroy()
        return
      }
      const context = canvas.getContext("webgpu" as "2d") as unknown as AnyGpu
      if (!context) throw new Error("no webgpu context")
      const format = nav.gpu.getPreferredCanvasFormat()
      context.configure({ device, format, alphaMode: "premultiplied" })
      s.gpu = {
        device,
        context,
        format,
        pipeline: null,
        layout: null,
        buffer: null,
        sampler: device.createSampler({ magFilter: "linear", minFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" }),
        textures: [],
        sizes: [],
        uploaded: [],
        bindGroup: null,
        bufferSize: 0,
      }
      device.lost.then(() => {
        if (!s.disposed && s.gpu && s.gpu.device === device) fail("device lost")
      })
      return buildGpuPipeline(s).then((ok) => {
        if (!ok) throw new Error("WGSL compile failed")
        s.backend = "webgpu"
        drawNow(s)
        if (!s.disposed) s.bump()
      })
    })
    .catch(fail)
}

function gpuKey(opts: ShaderOptions, names: string[]): string {
  return "gpu|" + names.join(",") + "|" + textureCount(opts) + "|" + (opts.include || []).join(",") + "|" + opts.wgsl
}

function buildGpuPipeline(s: ShaderState): Promise<boolean> {
  const g = s.gpu
  if (!g) return Promise.resolve(false)
  const device = g.device
  const names = uniformNames(s.opts)
  const n = textureCount(s.opts)
  s.sourceKey = gpuKey(s.opts, names)
  let code: string
  try {
    code = wgslSource(s.opts, names)
  } catch (e) {
    console.error("[kit.useShader]", e)
    return Promise.resolve(false)
  }
  const module = device.createShaderModule({ code })
  return module.getCompilationInfo().then((info: AnyGpu) => {
    const errors = (info.messages || []).filter((m: AnyGpu) => m.type === "error")
    if (errors.length) {
      console.error("[kit.useShader] WGSL compile error\n" + errors.map((m: AnyGpu) => m.lineNum + ":" + m.linePos + " " + m.message).join("\n"))
      return false
    }
    const entries: AnyGpu[] = [
      { binding: 0, visibility: 2 /* FRAGMENT */, buffer: { type: "uniform" } },
      { binding: 1, visibility: 2, sampler: { type: "filtering" } },
    ]
    for (let i = 0; i < n; i++) entries.push({ binding: i + 2, visibility: 2, texture: { sampleType: "float" } })
    g.layout = device.createBindGroupLayout({ entries })
    g.pipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [g.layout] }),
      vertex: { module, entryPoint: "swishyVs" },
      fragment: { module, entryPoint: "swishyFs", targets: [{ format: g.format }] },
      primitive: { topology: "triangle-list" },
    })
    g.bindGroup = null
    g.uploaded = []
    return true
  })
}

function drawGpu(s: ShaderState): boolean {
  const g = s.gpu
  if (!g || !g.pipeline) return false
  const names = uniformNames(s.opts)
  if (gpuKey(s.opts, names) !== s.sourceKey) {
    // Shader changed while live: rebuild, draw when ready
    g.pipeline = null
    buildGpuPipeline(s).then((ok) => {
      if (!ok) {
        s.gpuFailed = true
        s.backend = ""
        s.gpu = null
        s.canvasKey++
      }
      if (!s.disposed) s.bump()
    })
    return false
  }
  const device = g.device
  const data = uniformData(s.opts, names)
  if (!g.buffer || g.bufferSize !== data.byteLength) {
    if (g.buffer) g.buffer.destroy()
    g.buffer = device.createBuffer({ size: data.byteLength, usage: 0x40 | 0x8 /* UNIFORM | COPY_DST */ })
    g.bufferSize = data.byteLength
    g.bindGroup = null
  }
  device.queue.writeBuffer(g.buffer, 0, data)
  for (let i = 0; i < s.tex.length; i++) {
    const t = s.tex[i]
    if (!t.canvas) continue
    const size = t.canvas.width + "x" + t.canvas.height
    if (!g.textures[i] || g.sizes[i] !== size) {
      if (g.textures[i]) g.textures[i].destroy()
      g.textures[i] = device.createTexture({
        size: [t.canvas.width, t.canvas.height],
        format: "rgba8unorm",
        usage: 0x4 | 0x2 | 0x10 /* TEXTURE_BINDING | COPY_DST | RENDER_ATTACHMENT */,
      })
      g.sizes[i] = size
      g.uploaded[i] = -1
      g.bindGroup = null
    }
    if (g.uploaded[i] !== t.version) {
      try {
        device.queue.copyExternalImageToTexture({ source: t.canvas }, { texture: g.textures[i], premultipliedAlpha: true }, [t.canvas.width, t.canvas.height])
      } catch (e) {
        console.error("[kit.useShader] texture upload failed", e)
      }
      g.uploaded[i] = t.version
    }
  }
  if (s.tex.length < textureCount(s.opts)) return false
  if (!g.bindGroup) {
    const entries: AnyGpu[] = [
      { binding: 0, resource: { buffer: g.buffer } },
      { binding: 1, resource: g.sampler },
    ]
    for (let i = 0; i < textureCount(s.opts); i++) entries.push({ binding: i + 2, resource: g.textures[i].createView() })
    g.bindGroup = device.createBindGroup({ layout: g.layout, entries })
  }
  const encoder = device.createCommandEncoder()
  const pass = encoder.beginRenderPass({
    colorAttachments: [{ view: g.context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 0 } }],
  })
  pass.setPipeline(g.pipeline)
  pass.setBindGroup(0, g.bindGroup)
  pass.draw(3)
  pass.end()
  device.queue.submit([encoder.finish()])
  return true
}

// ── drawing ──────────────────────────────────────────────────────────────

/** Starts over on a fresh canvas (a canvas whose context was lost or released can't get a new one). */
function freshCanvas(s: ShaderState): void {
  const now = Date.now()
  if (now - s.lastRecover < 1000) return
  s.lastRecover = now
  s.gl = null
  s.gpu = null
  s.backend = ""
  s.sourceKey = ""
  s.released = false
  s.canvasKey++
  if (!s.disposed) s.bump()
}

function drawNow(s: ShaderState): void {
  const canvas = s.canvas
  if (!canvas || s.disposed || typeof document === "undefined") return
  if (!isRendering()) {
    // Browsers cap live GPU contexts per page (~16): only on-screen canvases hold one
    if (!s.visible) return
    if (s.released || (s.gl && s.gl.lost)) {
      freshCanvas(s)
      return
    }
  }
  const pr = pixelRatioOf(s.opts)
  const w = Math.max(1, Math.round(s.opts.width * pr))
  const h = Math.max(1, Math.round(s.opts.height * pr))
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h
  if (!s.backend) {
    const nav = typeof navigator !== "undefined" ? (navigator as unknown as { gpu?: AnyGpu }) : null
    // WebGPU is opt-in (prefer: "webgpu"): in Chrome its canvas can stay uncomposited
    // inside the CSS-scaled preview iframes, while WebGL2 always shows
    if (!isRendering() && s.opts.prefer === "webgpu" && s.opts.wgsl && nav && nav.gpu && !s.gpuFailed) {
      startGpu(s, canvas)
      return
    }
    s.backend = "webgl2"
  }
  if (s.backend === "webgpu-pending" || s.backend === "failed") return
  // Which backend drew, for debugging and the GPU harness
  if (canvas.getAttribute("data-backend") !== s.backend) canvas.setAttribute("data-backend", s.backend)
  paintTextures(s)
  if (s.backend === "webgpu") {
    if (drawGpu(s) && canvas.getAttribute("data-presented") !== "1") {
      // Chrome can leave the first WebGPU frames uncomposited inside a CSS-scaled
      // iframe (the editor and playground preview); one style flip repaints it
      canvas.setAttribute("data-presented", "1")
      requestAnimationFrame(() => {
        canvas.style.visibility = "hidden"
        requestAnimationFrame(() => {
          canvas.style.visibility = ""
        })
      })
    }
    return
  }
  try {
    drawGl(s, canvas)
  } catch (e) {
    console.error("[kit.useShader] draw failed", e)
  }
}

/** Tracks whether the canvas is on screen; off screen for 2 s gives the GPU context back. */
function watchVisibility(s: ShaderState, el: HTMLCanvasElement): void {
  if (s.io) s.io.disconnect()
  s.io = null
  if (isRendering() || typeof IntersectionObserver === "undefined") return
  s.io = new IntersectionObserver(
    (entries) => {
      const vis = entries[entries.length - 1].isIntersecting
      s.visible = vis
      if (vis) {
        if (s.offTimer) clearTimeout(s.offTimer)
        s.offTimer = null
        drawNow(s)
      } else if (!s.offTimer) {
        s.offTimer = setTimeout(() => {
          s.offTimer = null
          if (!s.visible && !s.disposed && (s.gl || s.gpu)) {
            release(s)
            s.released = true
          }
        }, 2000)
      }
    },
    { rootMargin: "200px" },
  )
  s.io.observe(el)
}

/** Releases the GPU context on unmount. Deferred, so a StrictMode remount (cleanup then effect again) keeps it. */
function dispose(s: ShaderState): void {
  s.disposed = true
  setTimeout(() => {
    if (s.disposed) release(s)
  }, 0)
}

function release(s: ShaderState): void {
  if (s.gl) {
    const gl = s.gl.gl
    const ext = gl.getExtension("WEBGL_lose_context")
    if (ext) ext.loseContext()
    s.gl = null
  }
  if (s.gpu) {
    try {
      s.gpu.device.destroy()
    } catch {
      // already gone
    }
    s.gpu = null
  }
}

/**
 * Draws a fragment shader on a canvas sized width x height (CSS pixels).
 * Call it unconditionally, like any hook, and render the element it returns.
 */
export function useShader(opts: ShaderOptions): React.ReactElement {
  const store = React.useRef<ShaderState | null>(null)
  const [, setTick] = React.useState(0)
  if (store.current === null) {
    store.current = {
      opts,
      backend: "",
      gpuFailed: false,
      canvasKey: 0,
      canvas: null,
      sourceKey: "",
      tex: [],
      images: {},
      fontsVersion: 0,
      bump: () => undefined,
      gl: null,
      gpu: null,
      disposed: false,
      visible: true,
      released: false,
      offTimer: null,
      io: null,
      lastRecover: 0,
    }
  }
  const s = store.current
  s.opts = opts
  s.bump = () => setTick((n) => n + 1)
  const canvasKey = s.canvasKey
  const pr = pixelRatioOf(opts)
  useIsoLayoutEffect(() => {
    drawNow(s)
  })
  React.useEffect(() => {
    s.disposed = false
    let handle: number | null = null
    const delay = delayOf(s)
    const fonts = typeof document !== "undefined" ? (document as Document & { fonts?: FontFaceSet }).fonts : undefined
    if (fonts && fonts.ready) {
      try {
        if (delay) handle = delay.delayRender("Waiting for shader fonts")
      } catch {
        handle = null
      }
      const refresh = () => {
        if (s.disposed) return
        s.fontsVersion++
        drawNow(s)
        s.bump()
      }
      fonts.ready.then(() => {
        refresh()
        if (delay && handle !== null) {
          delay.continueRender(handle)
          handle = null
        }
      })
      if (fonts.addEventListener) fonts.addEventListener("loadingdone", refresh)
      return () => {
        if (fonts.removeEventListener) fonts.removeEventListener("loadingdone", refresh)
        if (delay && handle !== null) delay.continueRender(handle)
        dispose(s)
      }
    }
    return () => dispose(s)
  }, [])
  React.useEffect(
    () => () => {
      if (s.io) s.io.disconnect()
      if (s.offTimer) clearTimeout(s.offTimer)
    },
    [],
  )
  const names = uniformNames(opts)
  const style: React.CSSProperties = Object.assign(
    { display: "block", width: opts.width, height: opts.height, background: opts.background },
    opts.style || {},
  )
  return React.createElement("canvas", {
    key: "shader-" + canvasKey,
    ref: (el: HTMLCanvasElement | null) => {
      if (el && s.canvas !== el) {
        // A fresh canvas (first mount, or WebGPU failed over to WebGL2) starts without a context
        if (s.canvas) {
          s.gl = null
          s.sourceKey = ""
        }
        s.canvas = el
        watchVisibility(s, el)
      }
    },
    width: Math.max(1, Math.round(opts.width * pr)),
    height: Math.max(1, Math.round(opts.height * pr)),
    // The pixel size follows devicePixelRatio, which a server render cannot know (it uses 1). The
    // draw sets the real size on the element, so the difference at hydration is expected.
    suppressHydrationWarning: true,
    style,
    "data-shader": signature(opts, names),
  })
}
