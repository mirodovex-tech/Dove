// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/offthread-video.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
"use client";

/**
 * <OffthreadVideo>: frame-exact video for renders and exports.
 *
 * In render, still and capture modes the frame for the current media time is
 * decoded with WebCodecs (VideoSource: our own MP4/WebM demuxers feeding a
 * VideoDecoder) and drawn into a <canvas> sized to the video, so the captured
 * frame never depends on <video> seeking or network timing. The frame is held
 * with delayRender until it is on the canvas. VP8/VP9 alpha WebM keeps its
 * alpha (the canvas is transparent), and the track's rotation metadata is
 * applied when drawing. CSS `object-fit` works on the canvas like on <video>
 * (default `contain`, like the <video> UA style), and `width`/`height` set the
 * display size like on <video>.
 *
 * In the player it is the regular synced <Video>, so previews stay cheap.
 * Without WebCodecs, or when the file cannot be opened (unsupported codec,
 * fetch failure), it falls back to the <Video> exact-seek path and warns once.
 *
 * Media time math and audio registration are shared with <Video>
 * (useMediaClock / useMediaAudioRegistration), so both show the same frame
 * and mix the same sound. Layers with the same src share one VideoSource.
 */

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ComponentProps } from "react";
import { useFilm } from "./film";
import { resolveSrc } from "./assets";
import { MediaAudioIdContext, Video, splitMedia, useIsoLayoutEffect, useMediaAudioRegistration, useMediaClock, type MediaProps, type VideoProps } from "./media";
import { cancelRender, continueRender, delayRender } from "./render-gate";
import { cssLength, rotatedDraw } from "./media-timing";
import { createSharedCache, delayedSchedule } from "./shared-source";
import { VideoSource, findSampleAt } from "../media/decode/video-source";

export type OffthreadVideoProps = VideoProps & {
  /**
   * Keep the alpha channel of transparent video (VP8/VP9 alpha WebM). Default
   * true, unlike Remotion (false, which renders JPEG frames): the player path
   * is a <video>, which always shows alpha, so preview and render match.
   * `false` flattens onto black like an opaque JPEG frame would.
   */
  transparent?: boolean;
  /**
   * Accepted for Remotion compatibility. Frames are drawn through a 2D canvas
   * in sRGB, which already tone-maps; there is no HDR passthrough.
   */
  toneMapped?: boolean;
  /** Called with the canvas after each frame is drawn (render, capture and still modes). */
  onVideoFrame?: (frame: CanvasImageSource) => void;
  /**
   * Render no element: frames are decoded into a detached canvas and only
   * handed to `onVideoFrame`, in the player too (e.g. a texture inside a
   * <ThreeCanvas>, where a DOM node would break the 3D tree).
   */
  headless?: boolean;
};

const warned = new Set<string>();

/** Reports a fallback to the <video> path once per source and reason. */
function warnOnce(src: string, reason: string) {
  const key = `${src}\u0000${reason}`;
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`<OffthreadVideo src="${src}"> is using the <video> seek path instead of frame-exact decoding: ${reason}`);
}

/**
 * One fetched + demuxed VideoSource per resolved src, shared by every layer
 * using it. Closed shortly after the last layer lets go, so Loop iterations
 * and remounting Sequences reuse it instead of loading the file again.
 */
const sources = createSharedCache(
  (src) => VideoSource.open(src),
  (s: VideoSource) => s.close(),
  delayedSchedule(2000),
);

const noopSubscribe = () => () => {};
const isSupported = () => VideoSource.isSupported();
const serverSupported = () => false;

export function OffthreadVideo({ transparent, toneMapped, onVideoFrame, headless = false, ...props }: OffthreadVideoProps) {
  void toneMapped;
  // One export-mixer id for both paths: a fallback to <Video> mid-render keeps
  // adding to the same audio asset instead of registering a second one.
  const audioId = useId();
  const film = useFilm();
  const exact = film.mode !== "player" || film.capture;
  const supported = useSyncExternalStore(noopSubscribe, isSupported, serverSupported);
  const [failed, setFailed] = useState<string | null>(null);
  // Bridges the switch to <Video> so nothing releases the frame in between:
  // taken before the canvas path unmounts, released after <Video> holds it.
  const bridge = useRef<number | null>(null);
  const src = props.src;

  const fail = useCallback(
    (reason: string) => {
      warnOnce(src, reason);
      if (bridge.current === null) bridge.current = delayRender(`Switching <OffthreadVideo src="${src}"> to <video>`);
      setFailed(src);
    },
    [src],
  );

  useEffect(() => {
    if (bridge.current === null) return;
    continueRender(bridge.current);
    bridge.current = null;
  }, [failed]);
  useEffect(
    () => () => {
      if (bridge.current !== null) continueRender(bridge.current);
      bridge.current = null;
    },
    [],
  );

  const canvasPath = (exact || headless) && supported && failed !== src;
  useEffect(() => {
    if ((exact || headless) && !supported) warnOnce(src, "WebCodecs (VideoDecoder) is not available");
  }, [exact, headless, supported, src]);

  // A headless layer has no element to fall back to.
  if (headless && !canvasPath) return null;

  return (
    <MediaAudioIdContext.Provider value={audioId}>
      {canvasPath ? (
        <FrameExactVideo key={src} {...props} transparent={transparent ?? true} onVideoFrame={onVideoFrame} headless={headless} onOpenFailed={fail} />
      ) : (
        <Video {...props} />
      )}
    </MediaAudioIdContext.Provider>
  );
}

/** Props of <video> with no meaning on a canvas. */
const VIDEO_ONLY = new Set(["poster", "controls", "controlsList", "autoPlay", "preload", "playsInline", "disablePictureInPicture", "disableRemotePlayback", "crossOrigin", "showInTimeline"]);

type FrameExactProps = VideoProps & {
  transparent: boolean;
  onVideoFrame?: (frame: CanvasImageSource) => void;
  headless: boolean;
  onOpenFailed: (reason: string) => void;
};

function FrameExactVideo({ style, className, objectFit, transparent, onVideoFrame, headless, onOpenFailed, width, height, ref: _ref, ...rest }: FrameExactProps) {
  void _ref;
  const [p, domAll] = splitMedia(rest as MediaProps & Record<string, unknown>);
  const dom: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(domAll)) if (!VIDEO_ONLY.has(k)) dom[k] = v;

  const [source, setSource] = useState<VideoSource | null>(null);
  const clock = useMediaClock(p, source ? source.info.duration : null);
  useMediaAudioRegistration(p, clock);
  const { media, time } = clock;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadHold = useRef<number | null>(null);
  const drawn = useRef<{ canvas: HTMLCanvasElement | null; ts: number }>({ canvas: null, ts: NaN });
  const seq = useRef(0);
  // Set when the layer unmounts (or its src changes): draws still in flight
  // then only release their hold; they never report errors or fall back.
  const disposed = useRef(false);
  const label = `<OffthreadVideo src="${p.src}">`;
  const onError = p.onError;
  const timeout = p.delayRenderTimeoutInMilliseconds;
  const failRef = useRef(onOpenFailed);
  const frameCb = useRef(onVideoFrame);
  useEffect(() => {
    failRef.current = onOpenFailed;
    frameCb.current = onVideoFrame;
  });

  // Lease the shared source, holding the frame until the first draw takes over.
  useIsoLayoutEffect(() => {
    if (typeof window === "undefined") return;
    disposed.current = false;
    loadHold.current = delayRender(`Loading ${label}`, { timeoutInMilliseconds: timeout });
    let cancelled = false;
    const lease = sources.acquire(resolveSrc(p.src));
    lease.value.then(
      (s) => {
        if (!cancelled) setSource(s);
      },
      (e: unknown) => {
        if (!cancelled) failRef.current(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      cancelled = true;
      disposed.current = true;
      // Drop the result of any pending draw.
      seq.current++;
      lease.release();
      if (loadHold.current !== null) continueRender(loadHold.current);
      loadHold.current = null;
    };
    // label and timeout only matter for the hold taken at open time.
  }, [p.src]);

  // Draw the exact frame for the current media time.
  useIsoLayoutEffect(() => {
    if (headless && source && !canvasRef.current) {
      const detached = document.createElement("canvas");
      detached.width = source.info.width;
      detached.height = source.info.height;
      canvasRef.current = detached;
    }
    const canvas = canvasRef.current;
    if (!source || !canvas || disposed.current) return;
    const releaseLoad = () => {
      if (loadHold.current !== null) continueRender(loadHold.current);
      loadHold.current = null;
    };
    const ts = findSampleAt(source.index, media).timestamp;
    if (drawn.current.canvas === canvas && drawn.current.ts === ts) {
      // Back on the frame already shown (e.g. A -> B -> A): drop any pending draw of B.
      seq.current++;
      return releaseLoad();
    }
    // Take the draw hold before dropping the load hold so the gate never empties in between.
    const h = delayRender(`Drawing ${label} at ${media.toFixed(3)}s`, { timeoutInMilliseconds: timeout });
    releaseLoad();
    const n = ++seq.current;
    source.frameAt(media).then(
      (frame) => {
        try {
          if (disposed.current || n !== seq.current || canvasRef.current !== canvas) return;
          drawFrame(canvas, frame, source.info.rotation, transparent);
          drawn.current = { canvas, ts };
          canvas.dataset.mediaTime = (frame.timestamp / 1e6).toFixed(6);
          frameCb.current?.(canvas);
        } catch (e) {
          report(e);
        } finally {
          frame.close();
          continueRender(h);
        }
      },
      (e: unknown) => {
        report(e);
        continueRender(h);
      },
    );
    function report(e: unknown) {
      // Superseded by a newer draw, or the layer is gone (its source may have
      // been closed under the pending decode): only the hold is released.
      if (disposed.current || n !== seq.current) return;
      // Nothing decoded yet (e.g. the decoder accepted the config but cannot
      // decode this stream): fall back to the <video> path instead of failing.
      if (drawn.current.canvas === null) return failRef.current(`decoding failed: ${e instanceof Error ? e.message : String(e)}`);
      const err = new Error(`${label} could not draw the frame at ${media.toFixed(3)}s: ${e instanceof Error ? e.message : String(e)}`);
      if (onError) onError(err);
      else cancelRender(err);
    }
  }, [source, media, transparent, headless]);

  // The source lease is released by the open effect's cleanup (unmount or src change).
  const info = source?.info;
  if (headless) return null;
  return (
    <canvas
      {...(dom as ComponentProps<"canvas">)}
      key={transparent ? "alpha" : "opaque"}
      ref={canvasRef}
      data-slot="film-offthread-video"
      data-frame-exact=""
      role={(dom.role as string | undefined) ?? "img"}
      aria-label={(dom["aria-label"] as string | undefined) ?? p.name ?? "Video"}
      width={info?.width ?? 0}
      height={info?.height ?? 0}
      className={className}
      // <video> letterboxes by default (UA object-fit: contain); a canvas would stretch.
      // width/height size the element like on <video>; the backing store stays at the decoded size.
      style={{
        objectFit: objectFit ?? "contain",
        width: cssLength(width),
        height: cssLength(height),
        ...style,
        ...(time.inactive ? { visibility: "hidden" } : null),
      }}
    />
  );
}

/** Clears the canvas and draws `frame` upright for its clockwise display `rotation`. */
function drawFrame(canvas: HTMLCanvasElement, frame: VideoFrame, rotation: number, transparent: boolean) {
  const ctx = canvas.getContext("2d", { alpha: transparent });
  if (!ctx) throw new Error("canvas 2D context unavailable");
  const d = rotatedDraw(canvas.width, canvas.height, rotation);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (transparent) ctx.clearRect(0, 0, d.width, d.height);
  else {
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, d.width, d.height);
  }
  ctx.translate(d.width / 2, d.height / 2);
  if (d.radians) ctx.rotate(d.radians);
  ctx.drawImage(frame as unknown as CanvasImageSource, -d.drawWidth / 2, -d.drawHeight / 2, d.drawWidth, d.drawHeight);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
