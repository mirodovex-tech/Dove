// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/assets.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties } from "react";
import { cancelRender, continueRender, delayRender, type DelayRenderOptions } from "./render-gate";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/* ------------------------------------------------------------ staticFile */

/** Base URL for staticFile(); set `globalThis.__suiStaticBase` when serving assets from a sub-path or CDN. */
function staticBase(): string {
  const b = (globalThis as { __suiStaticBase?: string }).__suiStaticBase ?? "/";
  return b.endsWith("/") ? b : `${b}/`;
}

/** URL of a file in the app's public folder, with each path segment encoded. */
export function staticFile(path: string): string {
  if (typeof path !== "string") throw new TypeError(`staticFile() expects a string, got ${typeof path}`);
  if (/^(https?:|data:|blob:)/.test(path)) throw new Error(`staticFile() takes a path inside public/, not a URL: "${path}". Use the URL directly.`);
  if (path.startsWith("../") || path.includes("/../")) throw new Error(`staticFile() paths cannot leave public/: "${path}"`);
  const clean = path.replace(/^\.?\/+/, "");
  return staticBase() + clean.split("/").map(encodeURIComponent).join("/");
}

/* ------------------------------------------------------------ prefetch */

const prefetched = new Map<string, { url: string; refs: number }>();

/** The prefetched local URL for `src`, if any (Img, Video and Audio use it automatically). */
export function resolveSrc(src: string): string {
  return prefetched.get(src)?.url ?? src;
}

export type PrefetchOnProgress = (progress: { totalBytes: number | null; loadedBytes: number }) => void;
export type PrefetchOptions = { method?: "blob-url" | "base64"; contentType?: string; credentials?: RequestCredentials; onProgress?: PrefetchOnProgress };

async function readWithProgress(res: Response, onProgress?: PrefetchOnProgress): Promise<Blob> {
  if (!onProgress || !res.body) return res.blob();
  const header = res.headers.get("content-length");
  const totalBytes = header ? Number(header) : null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;
  onProgress({ totalBytes, loadedBytes });
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loadedBytes += value.byteLength;
    onProgress({ totalBytes, loadedBytes });
  }
  return new Blob(chunks as BlobPart[], { type: res.headers.get("content-type") ?? "" });
}

/** Downloads `src` ahead of time so it plays without buffering. */
export function prefetch(src: string, options: PrefetchOptions = {}): { free: () => void; waitUntilDone: () => Promise<string> } {
  let freed = false;
  const done = (async () => {
    const existing = prefetched.get(src);
    if (existing) {
      existing.refs++;
      return existing.url;
    }
    const res = await fetch(src, options.credentials ? { credentials: options.credentials } : undefined);
    if (!res.ok) throw new Error(`prefetch(${src}) failed with HTTP ${res.status}`);
    const blob = await readWithProgress(res, options.onProgress);
    const typed = options.contentType ? new Blob([blob], { type: options.contentType }) : blob;
    const url =
      options.method === "base64"
        ? await new Promise<string>((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(String(r.result));
            r.onerror = () => reject(r.error);
            r.readAsDataURL(typed);
          })
        : URL.createObjectURL(typed);
    if (freed) {
      if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      return src;
    }
    prefetched.set(src, { url, refs: 1 });
    return url;
  })();
  return {
    waitUntilDone: () => done,
    free: () => {
      freed = true;
      const e = prefetched.get(src);
      if (!e) return;
      if (--e.refs <= 0) {
        if (e.url.startsWith("blob:")) URL.revokeObjectURL(e.url);
        prefetched.delete(src);
      }
    },
  };
}

/* ------------------------------------------------------------ delayRender hook */

/** delayRender scoped to a component: handles still open on unmount are released. */
export function useDelayRender() {
  const open = useRef(new Set<number>());
  useEffect(() => {
    const set = open.current;
    return () => {
      set.forEach((h) => continueRender(h));
      set.clear();
    };
  }, []);
  return {
    delayRender: useCallback((label?: string, options?: DelayRenderOptions) => {
      const h = delayRender(label, options);
      open.current.add(h);
      return h;
    }, []),
    continueRender: useCallback((h: number) => {
      open.current.delete(h);
      continueRender(h);
    }, []),
    cancelRender,
  };
}

/** Holds the frame while `active` is true; releases it when false or on unmount. */
export function useHoldRender(active: boolean, label: string) {
  useIsoLayoutEffect(() => {
    if (!active || typeof window === "undefined") return;
    const h = delayRender(label);
    return () => continueRender(h);
  }, [active, label]);
}

/* ------------------------------------------------------------ Img */

export type ImgProps = Omit<ComponentProps<"img">, "src"> & {
  src: string;
  /** Retries with exponential backoff before failing. */
  maxRetries?: number;
  delayRenderTimeoutInMilliseconds?: number;
  /** CSS object-fit (like Video's), so scene code can fit an image in a box without a style object. */
  objectFit?: CSSProperties["objectFit"];
};

/** <img> that holds the frame until the image is decoded, and retries on network errors. */
export function Img({ src, maxRetries = 2, delayRenderTimeoutInMilliseconds, onError, onLoad, ref, objectFit, style, ...rest }: ImgProps) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<string | null>(null);
  const resolved = resolveSrc(src);
  const url = attempt ? `${resolved}${resolved.includes("?") ? "&" : "?"}sui-retry=${attempt}` : resolved;
  const loading = loaded !== url && !!src;
  useIsoLayoutEffect(() => {
    if (!loading || typeof window === "undefined") return;
    const h = delayRender(`Loading <Img src="${src}">`, { timeoutInMilliseconds: delayRenderTimeoutInMilliseconds });
    return () => continueRender(h);
  }, [loading, src, delayRenderTimeoutInMilliseconds]);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- frame-exact renders need a plain img that holds the frame until decoded
    <img
      ref={ref}
      data-slot="film-img"
      alt=""
      src={url || undefined}
      {...rest}
      style={objectFit ? { objectFit, ...style } : style}
      onLoad={(e) => {
        const img = e.currentTarget;
        (img.decode ? img.decode() : Promise.resolve()).catch(() => {}).finally(() => setLoaded(url));
        onLoad?.(e);
      }}
      onError={(e) => {
        if (attempt < maxRetries) {
          setTimeout(() => setAttempt((a) => a + 1), 1000 * 2 ** attempt);
          return;
        }
        setLoaded(url);
        if (onError) onError(e);
        else cancelRender(new Error(`Error loading image "${src}" after ${maxRetries + 1} attempts. Pass onError to handle it.`));
      }}
    />
  );
}

/* ------------------------------------------------------------ IFrame */

export type IFrameProps = ComponentProps<"iframe"> & { delayRenderTimeoutInMilliseconds?: number };

/** <iframe> that holds the frame until it has loaded. */
export function IFrame({ onLoad, onError, delayRenderTimeoutInMilliseconds, title, ...rest }: IFrameProps) {
  const [ready, setReady] = useState(false);
  useIsoLayoutEffect(() => {
    if (ready || typeof window === "undefined") return;
    const h = delayRender(`Loading <IFrame src="${rest.src}">`, { timeoutInMilliseconds: delayRenderTimeoutInMilliseconds });
    return () => continueRender(h);
  }, [ready, rest.src, delayRenderTimeoutInMilliseconds]);
  return (
    <iframe
      data-slot="film-iframe"
      title={title ?? "Embedded content"}
      {...rest}
      onLoad={(e) => {
        setReady(true);
        onLoad?.(e);
      }}
      onError={(e) => {
        setReady(true);
        if (onError) onError(e);
        else cancelRender(new Error(`Error loading iframe "${rest.src}"`));
      }}
    />
  );
}

/* ------------------------------------------------------------ fonts */

export type LoadFontOptions = {
  family: string;
  url: string;
  weight?: string;
  style?: string;
  display?: FontDisplay;
  stretch?: string;
  unicodeRange?: string;
  format?: "woff2" | "woff" | "truetype" | "opentype";
};

const loadedFonts = new Map<string, Promise<void>>();

/** Registers a font face and holds rendering until it is ready. */
export function loadFont(o: LoadFontOptions): { fontFamily: string; waitUntilDone: () => Promise<void> } {
  const key = `${o.family}|${o.url}|${o.weight ?? ""}|${o.style ?? ""}`;
  if (typeof document === "undefined" || typeof FontFace === "undefined") return { fontFamily: o.family, waitUntilDone: () => Promise.resolve() };
  let p = loadedFonts.get(key);
  if (!p) {
    const h = delayRender(`Loading font "${o.family}"`);
    const face = new FontFace(o.family, `url(${JSON.stringify(o.url)})${o.format ? ` format("${o.format}")` : ""}`, {
      weight: o.weight,
      style: o.style,
      display: o.display ?? "block",
      stretch: o.stretch,
      unicodeRange: o.unicodeRange,
    });
    // Export embeds fonts from document.fonts; remember where this one came from.
    (face as FontFace & { _suiSrc?: string })._suiSrc = new URL(o.url, document.baseURI).href;
    p = face
      .load()
      .then((f) => {
        document.fonts.add(f);
      })
      .catch((e: unknown) => cancelRender(new Error(`Failed to load font "${o.family}" from ${o.url}: ${String(e)}`)))
      .finally(() => continueRender(h));
    loadedFonts.set(key, p);
  }
  const done = p;
  return { fontFamily: o.family, waitUntilDone: () => done };
}
