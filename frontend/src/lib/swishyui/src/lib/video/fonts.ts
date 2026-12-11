// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/fonts.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Google Fonts loading with @remotion/google-fonts-like ergonomics. Faces are
 * registered as FontFace objects tagged the way ./assets.tsx loadFont tags
 * them (`_suiSrc`), so export capture embeds them; the render is held per
 * caller (holdRender) and failures are handled per caller (onError).
 *
 *   const { fontFamily, waitUntilDone } = loadGoogleFont("Inter", { weights: [400, 700] });
 *
 * The URL builder, CSS parser and font stacks are pure and Node-tested; the
 * loaders only touch the network and the DOM when called in a browser.
 */
import type { LoadFontOptions } from "./assets";
import { getCatalogFont, normalizeFamily, weightAxis, type CatalogFont, type FontCategory } from "./font-catalog";
import { cancelRender, continueRender, delayRender } from "./render-gate";

export type FontStyleName = "normal" | "italic";

export type GoogleFontOptions = {
  /** Weights to load. Default "all": the full wght range for variable families, every served weight otherwise. */
  weights?: readonly number[] | "all";
  /** Styles to load. Default ["normal"]; "all" adds italic when the family has one. */
  styles?: readonly FontStyleName[] | "all";
  /**
   * Unicode subsets to register (by Google's `/* latin *\/` comments). Default ["latin"].
   * Large families (CJK) are also split into numbered slices (`[0]`...`[119]`);
   * those load only with "all" or when listed by label ("[5]").
   */
  subsets?: readonly string[] | "all";
  /** CSS font-display. Default "block" so frames never capture a fallback flash. */
  display?: FontDisplay;
  /** Only the glyphs of this text (Google's `text=` parameter). Faces carry no subset. */
  text?: string;
  /** Hold film renders until loaded. Default true. */
  holdRender?: boolean;
  /**
   * What a failure (stylesheet or any face file) does: "cancel" rejects and,
   * when holding, fails the render (default); "warn" logs and resolves with no
   * faces, so text falls back to the stack's next family.
   */
  onError?: "cancel" | "warn";
  /**
   * A requested named subset with no labelled face in the stylesheet loads
   * every numbered slice instead (CJK families ship `japanese` etc. only as
   * slices; @remotion/google-fonts semantics). Default false.
   */
  sliceFallback?: boolean;
  /**
   * Also register the family's other subsets without downloading them, so
   * text in another script (latin-ext accents, cyrillic, greek, CJK slices...)
   * uses the font instead of a fallback; files load only when that text
   * appears. Default true.
   */
  lazySubsets?: boolean;
  /** Test hook: registers a face without loading it. Default registerLazyFontFace. */
  lazyFace?: (face: LoadFontOptions) => void;
  /** Stylesheet URL to load instead of the one built from family/weights/styles (callers that build their own CSS2 query). */
  stylesheet?: string;
  /** Family names to register the faces under. Default: the family. */
  registerAs?: readonly string[];
  /** Injection points (tests, custom hosts). */
  fetch?: (url: string) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
  loadFace?: (face: LoadFontOptions) => Promise<void>;
};

/** One @font-face block from a CSS2 API response. */
export type ParsedFontFace = {
  family: string;
  style: string;
  /** "400", or "100 900" for variable faces. */
  weight: string;
  stretch?: string;
  unicodeRange?: string;
  display?: string;
  src: string;
  format?: string;
  /** Subset label from the comment above the block (`latin`, `cyrillic-ext`..., or `[3]` for numbered slices). */
  subset?: string;
};

export type LoadedGoogleFont = {
  /** Plain family name for `font-family` (quote it, or use fontStack). */
  fontFamily: string;
  /** Family plus category fallbacks, ready for `font-family`. */
  fontStack: string;
  /** The CSS2 stylesheet URL that was requested. */
  url: string;
  /** Resolves with the registered faces once all of them are ready. */
  waitUntilDone: () => Promise<ParsedFontFace[]>;
};

/* ------------------------------------------------------------ font stacks */

const FALLBACKS: Record<FontCategory, string> = {
  "sans-serif": "ui-sans-serif, system-ui, sans-serif",
  serif: "ui-serif, Georgia, serif",
  display: "ui-sans-serif, system-ui, sans-serif",
  handwriting: "cursive",
  monospace: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
};

const GENERIC = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-sans-serif", "ui-serif", "ui-monospace", "ui-rounded", "math", "emoji", "fangsong", "inherit", "initial", "unset"]);

/** Removes characters that could break out of a CSS string or a style attribute. */
export function sanitizeFamily(name: string): string {
  return String(name).replace(/["'\\<>;{}]/g, "").replace(/\s+/g, " ").trim();
}

/** Generic fallback list for a category: fontFallbacks("serif") → `ui-serif, Georgia, serif`. */
export function fontFallbacks(category: FontCategory = "sans-serif"): string {
  return FALLBACKS[category] ?? FALLBACKS["sans-serif"];
}

/** True for families in the curated catalog (case- and quote-insensitive). */
export function isCatalogFont(name: string): boolean {
  return getCatalogFont(name) !== undefined;
}

/**
 * CSS `font-family` value with fallbacks by category:
 * fontStack("Inter") → `"Inter", ui-sans-serif, system-ui, sans-serif`.
 * Strings that are already stacks (contain a comma) or generic keywords pass through.
 */
export function fontStack(name: string, category?: FontCategory): string {
  const raw = String(name ?? "").trim();
  if (!raw) return FALLBACKS["sans-serif"];
  if (raw.includes(",") || GENERIC.has(raw.toLowerCase())) return raw;
  const entry = getCatalogFont(raw);
  const family = entry?.family ?? sanitizeFamily(raw);
  return `"${family}", ${FALLBACKS[category ?? entry?.category ?? "sans-serif"]}`;
}

/**
 * What a scene's font name becomes: catalog families resolve to their
 * canonical name (to load) and full stack; anything else passes through
 * sanitized with nothing to load, as scenes always behaved.
 */
export function resolveSceneFont(name: string): { load?: string; value: string } {
  const raw = String(name ?? "");
  const parts = raw.split(",").map(sanitizeFamily).filter(Boolean);
  const entry = parts.length ? getCatalogFont(parts[0]) : undefined;
  if (!entry) return { value: sanitizeFamily(raw) };
  if (parts.length === 1) return { load: entry.family, value: fontStack(entry.family) };
  // A stack led by a catalog family: load the family, keep the caller's fallbacks.
  const rest = parts.slice(1).map((p) => (GENERIC.has(p.toLowerCase()) ? p : `"${p}"`));
  return { load: entry.family, value: [`"${entry.family}"`, ...rest].join(", ") };
}

/* ------------------------------------------------------------ CSS2 URL */

export type ResolvedSpec = {
  family: string;
  /** Per style: the weight tokens requested ("400" or "100..900"). */
  normal: string[];
  italic: string[];
};

function fmt(w: number): string {
  return String(w);
}

/** Validates options against the catalog and picks the weight tokens per style. */
export function resolveFontSpec(family: string, opts: Pick<GoogleFontOptions, "weights" | "styles"> = {}): ResolvedSpec {
  const entry = getCatalogFont(family);
  const name = entry?.family ?? sanitizeFamily(family);
  if (!name) throw new Error("loadGoogleFont() needs a family name");
  const wantItalic = opts.styles === "all" ? !!entry && entry.italicWeights.length > 0 : (opts.styles ?? ["normal"]).includes("italic");
  const wantNormal = opts.styles === "all" ? true : (opts.styles ?? ["normal"]).includes("normal");
  if (!wantNormal && !wantItalic) throw new Error(`loadGoogleFont("${name}"): styles must include "normal" or "italic"`);
  if (wantItalic && entry && entry.italicWeights.length === 0) throw new Error(`loadGoogleFont("${name}"): ${name} has no italic. Available styles: normal`);
  const pick = (style: FontStyleName): string[] => tokensFor(name, entry, style, opts.weights);
  return { family: name, normal: wantNormal ? pick("normal") : [], italic: wantItalic ? pick("italic") : [] };
}

function tokensFor(name: string, entry: CatalogFont | undefined, style: FontStyleName, weights: GoogleFontOptions["weights"]): string[] {
  if (!entry) {
    const list = weights === undefined || weights === "all" ? [400] : weights;
    if (list.length === 0) throw new Error(`loadGoogleFont("${name}"): weights is empty`);
    for (const w of list) {
      if (typeof w !== "number" || !Number.isFinite(w) || w < 1 || w > 1000) throw new Error(`loadGoogleFont("${name}"): weight ${w} is invalid. Weights are numbers from 1 to 1000`);
    }
    return uniqSorted(list).map(fmt);
  }
  const served = style === "italic" ? entry.italicWeights : entry.weights;
  const axis = weightAxis(entry);
  if (weights === undefined || weights === "all") {
    if (axis) return axis.min === axis.max ? [fmt(axis.min)] : [`${fmt(axis.min)}..${fmt(axis.max)}`];
    return uniqSorted(served).map(fmt);
  }
  if (weights.length === 0) throw new Error(`loadGoogleFont("${name}"): weights is empty`);
  for (const w of weights) {
    const ok = axis ? w >= axis.min && w <= axis.max : served.includes(w);
    if (!ok || !Number.isFinite(w)) {
      const avail = axis ? `${axis.min}..${axis.max}` : served.join(", ");
      throw new Error(`loadGoogleFont("${name}"): weight ${w} is not available${style === "italic" ? " in italic" : ""}. Available: ${avail}`);
    }
  }
  return uniqSorted(weights).map(fmt);
}

function uniqSorted(list: readonly number[]): number[] {
  return [...new Set(list)].sort((a, b) => a - b);
}

/** The CSS2 `family=` value: `Inter:ital,wght@0,400;1,400`. Tuples sorted as the API requires. */
export function familyParam(spec: ResolvedSpec): string {
  const name = spec.family.replace(/ /g, "+");
  const onlyDefault = spec.italic.length === 0 && spec.normal.length === 1 && spec.normal[0] === "400";
  if (onlyDefault) return name;
  if (spec.italic.length === 0) return `${name}:wght@${spec.normal.join(";")}`;
  const tuples = [...spec.normal.map((w) => `0,${w}`), ...spec.italic.map((w) => `1,${w}`)];
  return `${name}:ital,wght@${tuples.join(";")}`;
}

/** Full CSS2 stylesheet URL for a family. */
export function googleFontsUrl(family: string, opts: Pick<GoogleFontOptions, "weights" | "styles" | "display" | "text"> = {}): string {
  const spec = resolveFontSpec(family, opts);
  const enc = encodeURIComponent(familyParam(spec)).replace(/%2B/g, "+").replace(/%3A/gi, ":").replace(/%2C/gi, ",").replace(/%40/g, "@").replace(/%3B/gi, ";");
  let url = `https://fonts.googleapis.com/css2?family=${enc}&display=${opts.display ?? "block"}`;
  if (opts.text) url += `&text=${encodeURIComponent(opts.text)}`;
  return url;
}

/* ------------------------------------------------------------ CSS parser */

/** Splits on `sep` outside quotes and parentheses. */
function splitTop(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === "\\" && i + 1 < s.length) {
        cur += c + s[++i];
        continue;
      }
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === sep && depth === 0) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

function unquote(s: string): string {
  const t = s.trim();
  return (t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")) ? t.slice(1, -1) : t;
}

/** Picks the best url() from a `src` descriptor: woff2 first, then the first url. */
export function parseSrc(src: string): { url: string; format?: string } | null {
  const entries = splitTop(src, ",")
    .map((e) => {
      const u = /url\(\s*([^)]*?)\s*\)/i.exec(e);
      if (!u) return null;
      const f = /format\(\s*([^)]*?)\s*\)/i.exec(e);
      return { url: unquote(u[1]), format: f ? unquote(f[1]) : undefined };
    })
    .filter((e): e is { url: string; format: string | undefined } => !!e && !!e.url);
  if (!entries.length) return null;
  const best = entries.find((e) => e.format === "woff2") ?? entries[0];
  return best.format ? { url: best.url, format: best.format } : { url: best.url };
}

/** Parses every @font-face block in a stylesheet (Google CSS2 responses and similar). */
export function parseFontFaceCss(css: string): ParsedFontFace[] {
  const faces: ParsedFontFace[] = [];
  const re = /(?:\/\*\s*([^*]*?)\s*\*\/\s*)?@font-face\s*\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    const decl: Record<string, string> = {};
    for (const part of splitTop(m[2].replace(/\/\*[\s\S]*?\*\//g, ""), ";")) {
      const i = part.indexOf(":");
      if (i < 0) continue;
      decl[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
    }
    const family = decl["font-family"] ? unquote(decl["font-family"]) : "";
    const src = decl.src ? parseSrc(decl.src) : null;
    if (!family || !src) continue;
    const face: ParsedFontFace = {
      family,
      style: decl["font-style"] ?? "normal",
      weight: (decl["font-weight"] ?? "400").replace(/\s+/g, " "),
      src: src.url,
    };
    if (src.format) face.format = src.format;
    if (decl["font-stretch"]) face.stretch = decl["font-stretch"];
    if (decl["unicode-range"]) face.unicodeRange = decl["unicode-range"].replace(/\s+/g, " ");
    if (decl["font-display"]) face.display = decl["font-display"];
    if (m[1]) {
      if (/^[a-z0-9-]+$/i.test(m[1])) face.subset = m[1].toLowerCase();
      else if (/^\[\s*\d+\s*\]$/.test(m[1])) face.subset = `[${m[1].replace(/\D/g, "")}]`;
    }
    // Google now serves CJK slices without the `/* [n] */` comment; the file name still ends in `.<n>.woff2`.
    const slice = face.subset ? null : /\.(\d+)\.woff2$/.exec(face.src);
    if (slice) face.subset = `[${slice[1]}]`;
    faces.push(face);
  }
  return faces;
}

/**
 * Faces in the wanted subsets. Numbered slices (`[n]`) pass only when listed.
 * Unlabelled faces pass only when nothing in the response is labelled
 * (text= responses, plain CSS), so they can never smuggle in a whole family.
 */
export function filterSubsets(faces: readonly ParsedFontFace[], subsets: GoogleFontOptions["subsets"] = ["latin"], sliceFallback = false): ParsedFontFace[] {
  if (subsets === "all") return [...faces];
  const want = new Set(subsets.map((s) => s.toLowerCase().replace(/\s+/g, "")));
  const labelled = faces.some((f) => f.subset);
  if (sliceFallback) {
    const have = new Set(faces.map((f) => f.subset));
    const slices = [...have].filter((s): s is string => !!s && /^\[\d+\]$/.test(s));
    if (slices.length && [...want].some((s) => !have.has(s) && !/^\[\d+\]$/.test(s))) for (const s of slices) want.add(s);
  }
  return faces.filter((f) => (f.subset ? want.has(f.subset) : !labelled));
}

const FORMATS = new Set(["woff2", "woff", "truetype", "opentype"]);

/** loadFont() options for a parsed face, optionally renamed. */
export function toLoadFontOptions(face: ParsedFontFace, opts: { family?: string; display?: FontDisplay } = {}): LoadFontOptions {
  const o: LoadFontOptions = { family: opts.family ?? face.family, url: face.src, weight: face.weight, style: face.style };
  const display = opts.display ?? (face.display as FontDisplay | undefined);
  if (display) o.display = display;
  if (face.stretch) o.stretch = face.stretch;
  if (face.unicodeRange) o.unicodeRange = face.unicodeRange;
  if (face.format && FORMATS.has(face.format)) o.format = face.format as LoadFontOptions["format"];
  return o;
}

/* ------------------------------------------------------------ loaders (browser) */

const inBrowser = () => typeof window !== "undefined" && typeof document !== "undefined";

const faceObjects = new Map<string, FontFace>();
const faces = new Map<string, Promise<void>>();

const faceKey = (o: LoadFontOptions) => `${o.family}|${o.url}|${o.weight ?? ""}|${o.style ?? ""}|${o.unicodeRange ?? ""}`;

/* The FontFace for `o`, created once and tagged with `_suiSrc` (not yet in document.fonts). */
function faceFor(o: LoadFontOptions): FontFace {
  const key = faceKey(o);
  let face = faceObjects.get(key);
  if (!face) {
    face = new FontFace(o.family, `url(${JSON.stringify(o.url)})${o.format ? ` format("${o.format}")` : ""}`, {
      weight: o.weight,
      style: o.style,
      display: o.display ?? "block",
      stretch: o.stretch,
      unicodeRange: o.unicodeRange,
    });
    (face as FontFace & { _suiSrc?: string })._suiSrc = new URL(o.url, document.baseURI).href;
    faceObjects.set(key, face);
  }
  return face;
}

/**
 * Registers one face in document.fonts without touching the render gate. It
 * rejects on failure so the caller decides what happens (hold, warn, cancel).
 * The face joins document.fonts only once loaded, so a file that never
 * arrives cannot stall document.fonts.ready. It is tagged with `_suiSrc` like
 * loadFont's faces, so export capture embeds it. Does nothing outside a browser.
 */
export function registerFontFace(o: LoadFontOptions): Promise<void> {
  if (!inBrowser() || typeof FontFace === "undefined") return Promise.resolve();
  const key = faceKey(o);
  const existing = faces.get(key);
  if (existing) return existing;
  const face = faceFor(o);
  const loading = face.load().then((f) => {
    if (!document.fonts.has(f)) document.fonts.add(f);
  });
  faces.set(key, loading);
  loading.catch(() => {
    if (faces.get(key) !== loading) return;
    faces.delete(key);
    faceObjects.delete(key);
    if (document.fonts.has(face)) document.fonts.delete(face);
  });
  return loading;
}

/**
 * Registers one face without downloading it: the browser fetches the file
 * only when text on the page needs its unicode-range (other scripts of a
 * Google family). Export capture embeds it once it has loaded.
 */
export function registerLazyFontFace(o: LoadFontOptions): void {
  if (!inBrowser() || typeof FontFace === "undefined") return;
  const face = faceFor(o);
  if (!document.fonts.has(face)) document.fonts.add(face);
}

const defaultFetch: NonNullable<GoogleFontOptions["fetch"]> = (url) => fetch(url);

/** Holds film renders while `work` runs (browser only). */
function held<T>(label: string, hold: boolean, work: () => Promise<T>): Promise<T> {
  const h = hold && inBrowser() ? delayRender(label) : null;
  const p = work();
  if (h !== null) p.finally(() => continueRender(h)).catch(() => {});
  return p;
}

/* Injected functions get a stable id, so callers with different injections never share a cache entry. */
const fnIds = new WeakMap<object, number>();
let nextFnId = 1;
function fnId(f: object | undefined): number {
  if (!f) return 0;
  let id = fnIds.get(f);
  if (id === undefined) fnIds.set(f, (id = nextFnId++));
  return id;
}

/* Shared network work per family + URL + subsets + injections. Rejects on any failure. */
const cache = new Map<string, Promise<ParsedFontFace[]>>();

/**
 * Loads a Google Fonts family: fetches the CSS2 stylesheet and registers each
 * face in the requested subsets. The network work is shared per family and
 * options, while holding (holdRender) and failure handling (onError) apply to
 * each caller on its own. Outside a browser it resolves with no faces and
 * makes no request unless `fetch` is injected.
 */
export function loadGoogleFont(family: string, opts: GoogleFontOptions = {}): LoadedGoogleFont {
  const url = opts.stylesheet ?? googleFontsUrl(family, opts);
  const spec = resolveFontSpec(family, opts.stylesheet ? {} : opts);
  const names = opts.registerAs?.length ? [...new Set(opts.registerAs)] : [spec.family];
  const subsets = opts.subsets ?? ["latin"];
  const subsetKey = subsets === "all" ? "*" : [...subsets].map((s) => s.toLowerCase()).sort().join(",");
  const key = `${fnId(opts.fetch)}|${fnId(opts.loadFace)}|${fnId(opts.lazyFace)}|${opts.lazySubsets === false ? 0 : 1}|${names.map(normalizeFamily).join("+")}|${url}|${subsetKey}|${opts.sliceFallback ? 1 : 0}`;
  let shared = cache.get(key);
  if (!shared) {
    const doFetch = opts.fetch ?? (inBrowser() ? defaultFetch : null);
    const loadFace = opts.loadFace ?? registerFontFace;
    // An async IIFE turns a synchronous throw (no fetch, sync injection) into a rejection seen after the entry is set.
    const work = (async () => {
      if (!doFetch) return [];
      const res = await doFetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseFontFaceCss(await res.text());
      const picked = filterSubsets(parsed, subsets, opts.sliceFallback);
      if (!picked.length) {
        const have = [...new Set(parsed.map((f) => f.subset).filter(Boolean))].join(", ");
        throw new Error(`the stylesheet had no @font-face rules for the requested subsets${have ? ` (available: ${have})` : ""}`);
      }
      await Promise.all(picked.flatMap((f) => names.map((family) => loadFace(toLoadFontOptions(f, { family, display: opts.display })))));
      if (opts.lazySubsets !== false && !opts.text) {
        const lazyFace = opts.lazyFace ?? registerLazyFontFace;
        for (const f of parsed) if (!picked.includes(f)) for (const family of names) lazyFace(toLoadFontOptions(f, { family, display: opts.display }));
      }
      return picked;
    })();
    shared = work;
    cache.set(key, work);
    work.catch(() => {
      if (cache.get(key) === work) cache.delete(key);
    });
  }
  const source = shared;
  const hold = opts.holdRender !== false;
  const done = held(`Loading Google Font "${spec.family}"`, hold, () =>
    source.catch((e: unknown): ParsedFontFace[] => {
      const err = new Error(`Failed to load Google Font "${spec.family}" from ${url}: ${e instanceof Error ? e.message : String(e)}`);
      if (opts.onError === "warn") {
        console.warn(err.message);
        return [];
      }
      if (inBrowser() && hold) cancelRender(err);
      throw err;
    }),
  );
  done.catch(() => {});
  return { fontFamily: names[0], fontStack: fontStack(names[0]), url, waitUntilDone: () => done };
}

/** Like loadFont from ./assets.tsx (one self-hosted face; holds the render; a failure cancels it), returning the font stack too. */
export function loadLocalFont(o: LoadFontOptions & { loadFace?: (face: LoadFontOptions) => Promise<void> }): {
  fontFamily: string;
  fontStack: string;
  waitUntilDone: () => Promise<void>;
} {
  const { loadFace = registerFontFace, ...face } = o;
  const p = held(`Loading font "${face.family}"`, true, async () => {
    try {
      await loadFace(face);
    } catch (e) {
      const err = new Error(`Failed to load font "${face.family}" from ${face.url}: ${e instanceof Error ? e.message : String(e)}`);
      if (inBrowser()) cancelRender(err);
      throw err;
    }
  });
  p.catch(() => {});
  return { fontFamily: face.family, fontStack: fontStack(face.family), waitUntilDone: () => p };
}

/* ------------------------------------------------------------ previews (pickers) */

const previews = new Map<string, Promise<string>>();

/** Family name a preview face is registered under, so previews never leak into renders or exports. */
export function previewFamily(family: string): string {
  return `${sanitizeFamily(family)} SUI Preview`;
}

/**
 * Loads just the glyphs of `text` (default: the family name) for a picker
 * preview. Registered under previewFamily(), never holds renders, and is not
 * embedded by export. Resolves with the family name to use.
 */
export function loadFontPreview(family: string, text?: string): Promise<string> {
  const entry = getCatalogFont(family);
  const name = entry?.family ?? sanitizeFamily(family);
  const sample = text ?? name;
  const alias = previewFamily(name);
  const key = `${name}|${sample}`;
  let p = previews.get(key);
  if (!p) {
    p = (async () => {
      if (!inBrowser() || typeof FontFace === "undefined") return alias;
      const served = entry ? (entry.weights.length ? entry.weights : entry.italicWeights) : [400];
      const weight = served.includes(400) ? 400 : served[0];
      const styles: FontStyleName[] = entry && entry.weights.length === 0 ? ["italic"] : ["normal"];
      const res = await fetch(googleFontsUrl(name, { weights: [weight], styles, text: sample, display: "swap" }));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const faces = parseFontFaceCss(await res.text());
      await Promise.all(
        faces.map(async (f) => {
          const face = new FontFace(alias, `url(${JSON.stringify(f.src)})${f.format ? ` format("${f.format}")` : ""}`, { style: f.style, weight: f.weight });
          document.fonts.add(await face.load());
        }),
      );
      return alias;
    })();
    p.catch(() => previews.delete(key));
    previews.set(key, p);
  }
  return p;
}

/** Clears the loader caches (tests). */
export function resetFontCaches(): void {
  cache.clear();
  faces.clear();
  faceObjects.clear();
  previews.clear();
}

/* ------------------------------------------------------------ @remotion/fonts loadFont */

export type FontFormat = "woff2" | "woff" | "opentype" | "truetype";

/** All FontFace descriptors (Remotion's @remotion/fonts option shape). */
export type FontFaceOptions = {
  family: string;
  url: string;
  ascentOverride?: string;
  descentOverride?: string;
  display?: "auto" | "block" | "fallback" | "optional" | "swap";
  featureSettings?: string;
  lineGapOverride?: string;
  stretch?: string;
  style?: string;
  unicodeRange?: string;
  variant?: string;
  weight?: string;
  format?: FontFormat;
};

/** Font format from a URL's extension (throws for unknown extensions, like Remotion). */
export function getFontFormat(url: string): FontFormat {
  if (typeof url !== "string") throw new TypeError(`Expected a URL string but received ${url === undefined ? "undefined" : typeof url}. Make sure to pass a "url" field in the options object of loadFont().`);
  const ext = url.split(/[?#]/)[0].split(".").pop()?.toLowerCase();
  const map: Record<string, FontFormat> = { woff2: "woff2", woff: "woff", otf: "opentype", ttf: "truetype" };
  const f = ext ? map[ext] : undefined;
  if (!f) throw new Error(`Could not automatically derive font format from extension: ${ext}. Pass the "format" parameter explicitly.`);
  return f;
}

/**
 * Loads one self-hosted face with every FontFace descriptor and holds the
 * render until it is in document.fonts; a failure cancels the render.
 * Resolves (doing nothing) outside a browser.
 */
export async function loadFontFace(options: FontFaceOptions): Promise<void> {
  if (typeof options !== "object" || options === null) {
    throw new TypeError(`loadFont() requires an object as its argument, but received ${typeof options === "string" ? `"${options}"` : typeof options}. If you want to load a Google Font, use the @remotion/google-fonts package instead.`);
  }
  const { family, url, format, ...descriptors } = options;
  if (typeof url !== "string") throw new TypeError(`loadFont() requires a "url" field in the options object, but received ${url === undefined ? "undefined" : JSON.stringify(url)}.`);
  if (!inBrowser() || typeof FontFace === "undefined") return;
  const handle = delayRender(`Loading font ${family} (url: ${url})`);
  try {
    const fmt = format ?? getFontFormat(url);
    const face = new FontFace(family, `url(${JSON.stringify(url)}) format("${fmt}")`, descriptors as FontFaceDescriptors);
    (face as FontFace & { _suiSrc?: string })._suiSrc = new URL(url, document.baseURI).href;
    await face.load();
    document.fonts.add(face);
    continueRender(handle);
  } catch (err) {
    cancelRender(err instanceof Error ? err : new Error(String(err)));
  }
}
