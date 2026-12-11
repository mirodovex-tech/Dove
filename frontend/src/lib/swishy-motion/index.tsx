"use client"
/**
 * @swishy/motion: the runtime for Swishy components on any React site.
 *
 *   <SwishyPlayer width={1920} height={1080} fps={30} durationInFrames={300}>
 *     <AuroraGradient title="Ship faster" />
 *   </SwishyPlayer>
 *
 * A compiled Swishy component reads the frame with useCurrentFrame() and the
 * canvas with useVideoConfig(), exactly like it does inside Swishy. The player
 * runs a requestAnimationFrame clock, scales the fixed canvas to fit its
 * container (or fills it with fit="fill"), pauses off-screen, honours
 * prefers-reduced-motion and reports the pointer to usePointer().
 *
 * MIT. No Remotion dependency.
 */
import * as React from "react"

export * from "./maths"
export { kit, type Kit, type KitPointer } from "./kit"

// ── context ─────────────────────────────────────────────────────────────

export interface VideoConfig {
  id: string
  fps: number
  width: number
  height: number
  durationInFrames: number
}

export interface Pointer {
  x: number
  y: number
  inside: boolean
}

/**
 * useScroll(): where the player is in the page. progress is 0 as its top
 * enters from the bottom of the viewport, 0.5 centred, 1 as its bottom leaves
 * at the top; velocity is progress per second (smoothed, +-4, decays to 0).
 */
export interface Scroll {
  progress: number
  velocity: number
  active: boolean
}

/**
 * usePress(): clicks / taps on the player. x / y are the last press in 0..1
 * (same space as usePointer); since is frames since the last press.
 */
export interface Press {
  count: number
  x: number
  y: number
  down: boolean
  since: number
}

interface PressRecord {
  count: number
  x: number
  y: number
  down: boolean
  at: number
}

interface FrameState extends VideoConfig {
  frame: number
  scale: number
  pointer: Pointer
  press: PressRecord
  scroll: ScrollStore
}

/** usePointer() outside an interactive player (and in every video export). */
export const POINTER_REST: Pointer = Object.freeze({ x: 0.5, y: 0.5, inside: false })
/** useScroll() at rest, on the server, with reduced motion and in video exports. */
export const SCROLL_REST: Scroll = Object.freeze({ progress: 0.5, velocity: 0, active: false })
/** `since` when never pressed: large and finite, so springs read as settled. */
export const PRESS_IDLE_FRAMES = 100000
/** usePress() before any press (and in video exports). */
export const PRESS_REST: Press = Object.freeze({ count: 0, x: 0.5, y: 0.5, down: false, since: PRESS_IDLE_FRAMES })

const FrameContext = React.createContext<FrameState | null>(null)

// ── scroll store (listeners attach only while a scene reads useScroll) ──

interface ScrollStore {
  subscribe: (listener: () => void) => () => void
  get: () => Scroll
}

function createScrollStore(getBox: () => HTMLElement | null): ScrollStore {
  let value: Scroll = SCROLL_REST
  let last = { p: 0.5, t: 0 }
  const listeners = new Set<() => void>()
  let raf = 0
  const measure = () => {
    raf = 0
    const el = getBox()
    if (!el || typeof window === "undefined") return
    const r = el.getBoundingClientRect()
    const vh = window.innerHeight || 1
    const p = Math.min(1, Math.max(0, (vh - r.top) / (vh + (r.height || 1))))
    const now = performance.now()
    const dt = last.t ? Math.max(1, now - last.t) / 1000 : 1
    let v = Math.max(-4, Math.min(4, value.velocity * 0.7 + ((p - last.p) / dt) * 0.3))
    if (Math.abs(v) < 0.001) v = 0
    last = { p, t: now }
    if (p !== value.progress || v !== value.velocity || !value.active) {
      value = { progress: p, velocity: v, active: true }
      listeners.forEach((l) => l())
    }
    // Keep measuring while velocity decays back to 0
    if (v !== 0) schedule()
  }
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(measure)
  }
  return {
    subscribe(listener) {
      listeners.add(listener)
      if (listeners.size === 1 && typeof window !== "undefined") {
        // Capture phase also catches scrolling inside nested scroll containers
        window.addEventListener("scroll", schedule, { passive: true, capture: true })
        window.addEventListener("resize", schedule, { passive: true })
        schedule()
      }
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0 && typeof window !== "undefined") {
          window.removeEventListener("scroll", schedule, { capture: true })
          window.removeEventListener("resize", schedule)
          if (raf) cancelAnimationFrame(raf)
          raf = 0
        }
      }
    },
    get: () => value,
  }
}

const restSnapshot = () => SCROLL_REST
const noopSubscribe = () => () => {}

function useFrameState(hook: string): FrameState {
  const state = React.useContext(FrameContext)
  if (!state) throw new Error(`${hook}() must be used inside <SwishyPlayer> (from @swishy/motion)`)
  return state
}

export function useCurrentFrame(): number {
  return useFrameState("useCurrentFrame").frame
}

export function useVideoConfig(): VideoConfig {
  const { id, fps, width, height, durationInFrames } = useFrameState("useVideoConfig")
  return { id, fps, width, height, durationInFrames }
}

/** Scale between the scene canvas and its on-screen size. */
export function useCurrentScale(): number {
  return useFrameState("useCurrentScale").scale
}

export function usePointer(): Pointer {
  return useFrameState("usePointer").pointer
}

export function useScroll(): Scroll {
  const store = useFrameState("useScroll").scroll
  const reduced = usePrefersReducedMotion()
  return React.useSyncExternalStore(reduced ? noopSubscribe : store.subscribe, reduced ? restSnapshot : store.get, restSnapshot)
}

export function usePress(): Press {
  const { press, fps } = useFrameState("usePress")
  if (!press.at) return PRESS_REST
  const since = Math.floor(((performance.now() - press.at) * fps) / 1000)
  return { count: press.count, x: press.x, y: press.y, down: press.down, since: Math.min(Math.max(0, since), PRESS_IDLE_FRAMES) }
}

// ── player ──────────────────────────────────────────────────────────────

export interface SwishyPlayerProps {
  /** Scene canvas size; the scene is laid out at this size and scaled to fit */
  width: number
  height: number
  fps?: number
  durationInFrames: number
  /** "contain" (default) letterboxes the fixed canvas; "fill" makes the canvas the container size */
  fit?: "contain" | "fill"
  loop?: boolean
  autoplay?: boolean
  /** Control the frame yourself (e.g. scroll-linked); disables the clock */
  frame?: number
  /** Pause while the player is off-screen (default true) */
  pauseWhenHidden?: boolean
  className?: string
  style?: React.CSSProperties
  children?: React.ReactNode
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(false)
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = () => setReduced(mq.matches)
    update()
    mq.addEventListener?.("change", update)
    return () => mq.removeEventListener?.("change", update)
  }, [])
  return reduced
}

export function SwishyPlayer({
  width,
  height,
  fps = 30,
  durationInFrames,
  fit = "contain",
  loop = true,
  autoplay = true,
  frame: controlledFrame,
  pauseWhenHidden = true,
  className,
  style,
  children,
}: SwishyPlayerProps) {
  const boxRef = React.useRef<HTMLDivElement>(null)
  const [box, setBox] = React.useState({ w: 0, h: 0 })
  const [visible, setVisible] = React.useState(true)
  const [pointer, setPointer] = React.useState<Pointer>(POINTER_REST)
  const [press, setPress] = React.useState<PressRecord>({ count: 0, x: 0.5, y: 0.5, down: false, at: 0 })
  const [, setBurst] = React.useState(0)
  const scrollStore = React.useMemo(() => createScrollStore(() => boxRef.current), [])
  const reduced = usePrefersReducedMotion()
  const total = Math.max(1, Math.round(durationInFrames))
  const [frame, setFrame] = React.useState(0)

  // Container size
  React.useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const update = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    update()
    if (typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Visibility
  React.useEffect(() => {
    const el = boxRef.current
    if (!el || !pauseWhenHidden || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: "100px" })
    io.observe(el)
    return () => io.disconnect()
  }, [pauseWhenHidden])

  // Clock: frame derived from elapsed time, so it does not drift when the page is busy
  const running = controlledFrame === undefined && autoplay && !reduced && visible
  const frameRef = React.useRef(0)
  React.useEffect(() => {
    if (!running) return
    let raf = 0
    const t0 = performance.now()
    const start = frameRef.current
    const tick = (now: number) => {
      let next = start + Math.floor(((now - t0) * fps) / 1000)
      if (loop) next %= total
      else next = Math.min(next, total - 1)
      if (next !== frameRef.current) {
        frameRef.current = next
        setFrame(next)
      }
      if (loop || next < total - 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [running, fps, total, loop])

  const shownFrame = controlledFrame !== undefined
    ? Math.max(0, Math.min(total - 1, Math.round(controlledFrame)))
    : reduced
      ? Math.floor(total * 0.8)
      : frame

  const canvasW = fit === "fill" && box.w > 0 ? box.w : width
  const canvasH = fit === "fill" && box.h > 0 ? box.h : height
  const scale = fit === "fill" ? 1 : box.w > 0 && box.h > 0 ? Math.min(box.w / width, box.h / height) : 1
  const offsetX = fit === "fill" ? 0 : (box.w - width * scale) / 2
  const offsetY = fit === "fill" ? 0 : (box.h - height * scale) / 2

  // Pointer position in canvas space (0..1), same maths for contain and fill
  const toCanvasPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - rect.left - offsetX) / (canvasW * scale)
    const y = (e.clientY - rect.top - offsetY) / (canvasH * scale)
    return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) }
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => setPointer({ ...toCanvasPoint(e), inside: true })
  const onPointerLeave = () => setPointer((p) => ({ ...p, inside: false }))
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const p = toCanvasPoint(e)
    setPress((prev) => ({ count: prev.count + 1, x: p.x, y: p.y, down: true, at: performance.now() }))
  }
  const onPointerUp = () => setPress((prev) => (prev.down ? { ...prev, down: false } : prev))

  // While the clock is stopped, keep re-rendering for a moment after a press so press animations play
  React.useEffect(() => {
    if (!press.at || running) return
    let raf = 0
    const until = press.at + 2000
    const tick = () => {
      setBurst((n) => n + 1)
      if (performance.now() < until) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [press.at, running])

  const state: FrameState = {
    id: "swishy",
    fps,
    width: canvasW,
    height: canvasH,
    durationInFrames: total,
    frame: shownFrame,
    scale,
    pointer,
    press,
    scroll: scrollStore,
  }

  return (
    <div
      ref={boxRef}
      className={className}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{
        position: "relative",
        width: "100%",
        overflow: "hidden",
        ...(fit === "contain" ? { aspectRatio: `${width} / ${height}` } : { height: "100%" }),
        ...style,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: canvasW,
          height: canvasH,
          overflow: "hidden",
          transformOrigin: "0 0",
          transform: `translate(${offsetX}px, ${offsetY}px) scale(${scale})`,
          visibility: box.w > 0 ? "visible" : "hidden",
        }}
      >
        <FrameContext.Provider value={state}>{children}</FrameContext.Provider>
      </div>
    </div>
  )
}

// ── components ──────────────────────────────────────────────────────────

export const AbsoluteFill = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(function AbsoluteFill(
  { style, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      {...props}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        ...style,
      }}
    />
  )
})

export function Img(props: React.ImgHTMLAttributes<HTMLImageElement>) {
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  return <img decoding="async" {...props} />
}

/**
 * Sequence, Series and Loop show or hide their children by frame. Like the
 * Swishy scene runtime, they do not shift useCurrentFrame() for children.
 */
export function Sequence({
  from = 0,
  durationInFrames,
  layout = "absolute-fill",
  children,
}: {
  from?: number
  durationInFrames?: number
  layout?: "absolute-fill" | "none"
  name?: string
  children?: React.ReactNode
}) {
  const frame = useCurrentFrame()
  if (frame < from) return null
  if (durationInFrames !== undefined && frame >= from + durationInFrames) return null
  return layout === "absolute-fill" ? <AbsoluteFill>{children}</AbsoluteFill> : <>{children}</>
}

function SeriesSequence(props: { durationInFrames: number; offset?: number; children?: React.ReactNode }) {
  return <>{props.children}</>
}

export function Series({ children }: { children?: React.ReactNode }) {
  const frame = useCurrentFrame()
  let offset = 0
  for (const child of React.Children.toArray(children)) {
    if (!React.isValidElement(child)) continue
    const props = child.props as { durationInFrames?: number; offset?: number }
    const duration = props.durationInFrames ?? 30
    offset += props.offset ?? 0
    if (frame >= offset && frame < offset + duration) return <AbsoluteFill>{child}</AbsoluteFill>
    offset += duration
  }
  return null
}
Series.Sequence = SeriesSequence

export function Loop({ durationInFrames, times = Infinity, children }: { durationInFrames: number; times?: number; children?: React.ReactNode }) {
  const frame = useCurrentFrame()
  if (times !== Infinity && Math.floor(frame / Math.max(1, durationInFrames)) >= times) return null
  return <AbsoluteFill>{children}</AbsoluteFill>
}

export function Freeze({ children }: { frame?: number; children?: React.ReactNode }) {
  return <AbsoluteFill>{children}</AbsoluteFill>
}

export function staticFile(path: string): string {
  return path
}

// ── fonts ───────────────────────────────────────────────────────────────

const requestedFonts = new Set<string>()

/**
 * Loads Google Fonts families once per page (adds a stylesheet link on the
 * client). Compiled Swishy components call it for the fonts their scene uses;
 * pass loadFonts={false} to a component to manage fonts yourself.
 */
export function useGoogleFonts(families: string[], enabled = true): void {
  const key = families.join("|")
  React.useEffect(() => {
    if (!enabled || typeof document === "undefined") return
    const missing = families.map((f) => f.trim()).filter((f) => f && !requestedFonts.has(f) && !/^(system-ui|sans-serif|serif|monospace)$/i.test(f))
    if (missing.length === 0) return
    missing.forEach((f) => requestedFonts.add(f))
    const link = document.createElement("link")
    link.rel = "stylesheet"
    link.href =
      "https://fonts.googleapis.com/css2?" +
      missing.map((f) => "family=" + encodeURIComponent(f).replace(/%20/g, "+") + ":wght@400;500;600;700;800").join("&") +
      "&display=swap"
    document.head.appendChild(link)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled])
}
