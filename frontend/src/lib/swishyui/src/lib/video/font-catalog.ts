// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/font-catalog.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Curated Google Fonts: the ~70 families scenes and pages actually reach
 * for, with the weights, styles and variable axes Google serves for each.
 * Not the full 1,800+ family index; any other family can still be loaded by
 * name through loadGoogleFont(), it just skips validation.
 *
 * Pure data, Node-runnable.
 */

export type FontCategory = "sans-serif" | "serif" | "display" | "handwriting" | "monospace";

export const FONT_CATEGORIES: readonly FontCategory[] = ["sans-serif", "serif", "display", "handwriting", "monospace"];

export type FontAxis = { tag: string; min: number; max: number };

export type CatalogFont = {
  family: string;
  category: FontCategory;
  /** Upright weights Google serves (for variable fonts: the named stops inside the wght range). */
  weights: readonly number[];
  /** Italic weights; empty when the family has no italic. */
  italicWeights: readonly number[];
  /** Variable axes, when the family is variable on Google Fonts. */
  axes?: readonly FontAxis[];
  /** Short mood tags for search. */
  tags?: readonly string[];
};

const ALL = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;
const range = (min: number, max: number): number[] => ALL.filter((w) => w >= min && w <= max);
const R = [400] as const;

type Spec = [family: string, category: FontCategory, weights: readonly number[], italic: boolean | readonly number[], axes?: readonly FontAxis[], tags?: readonly string[]];

const wght = (min: number, max: number, ...rest: FontAxis[]): FontAxis[] => [{ tag: "wght", min, max }, ...rest];
const ax = (tag: string, min: number, max: number): FontAxis => ({ tag, min, max });

const SPECS: Spec[] = [
  // sans-serif
  ["Inter", "sans-serif", range(100, 900), true, wght(100, 900, ax("opsz", 14, 32)), ["ui", "neutral", "product"]],
  ["Roboto", "sans-serif", range(100, 900), true, wght(100, 900, ax("wdth", 75, 100)), ["neutral", "android"]],
  ["Open Sans", "sans-serif", range(300, 800), true, wght(300, 800, ax("wdth", 75, 100)), ["neutral", "friendly"]],
  ["Montserrat", "sans-serif", range(100, 900), true, wght(100, 900), ["geometric", "bold", "headline"]],
  ["Poppins", "sans-serif", range(100, 900), true, undefined, ["geometric", "friendly"]],
  ["Lato", "sans-serif", [100, 300, 400, 700, 900], true, undefined, ["warm", "neutral"]],
  ["Raleway", "sans-serif", range(100, 900), true, wght(100, 900), ["elegant", "thin"]],
  ["Nunito", "sans-serif", [...range(200, 900), 1000], true, wght(200, 1000), ["rounded", "friendly"]],
  ["Work Sans", "sans-serif", range(100, 900), true, wght(100, 900), ["grotesque", "neutral"]],
  ["DM Sans", "sans-serif", [...range(100, 900), 1000], true, wght(100, 1000, ax("opsz", 9, 40)), ["geometric", "product"]],
  ["Space Grotesk", "sans-serif", range(300, 700), false, wght(300, 700), ["tech", "quirky"]],
  ["Archivo", "sans-serif", range(100, 900), true, wght(100, 900, ax("wdth", 62, 125)), ["grotesque", "editorial"]],
  ["Manrope", "sans-serif", range(200, 800), false, wght(200, 800), ["modern", "product"]],
  ["Plus Jakarta Sans", "sans-serif", range(200, 800), true, wght(200, 800), ["modern", "product"]],
  ["Outfit", "sans-serif", range(100, 900), false, wght(100, 900), ["geometric", "modern"]],
  ["Sora", "sans-serif", range(100, 800), false, wght(100, 800), ["tech", "modern"]],
  ["Lexend", "sans-serif", range(100, 900), false, wght(100, 900), ["readable", "wide"]],
  ["Rubik", "sans-serif", range(300, 900), true, wght(300, 900), ["rounded", "friendly"]],
  ["Karla", "sans-serif", range(200, 800), true, wght(200, 800), ["grotesque", "quirky"]],
  ["IBM Plex Sans", "sans-serif", range(100, 700), true, wght(100, 700, ax("wdth", 85, 100)), ["corporate", "tech"]],
  ["Source Sans 3", "sans-serif", range(200, 900), true, wght(200, 900), ["neutral", "readable"]],
  ["Barlow", "sans-serif", range(100, 900), true, undefined, ["industrial", "grotesque"]],
  ["Kanit", "sans-serif", range(100, 900), true, undefined, ["bold", "headline"]],
  ["Mulish", "sans-serif", [...range(200, 900), 1000], true, wght(200, 1000), ["minimal", "neutral"]],
  ["Quicksand", "sans-serif", range(300, 700), false, wght(300, 700), ["rounded", "soft"]],
  ["Josefin Sans", "sans-serif", range(100, 700), true, wght(100, 700), ["geometric", "vintage"]],
  ["Titillium Web", "sans-serif", [200, 300, 400, 600, 700, 900], [200, 300, 400, 600, 700], undefined, ["tech", "sport"]],
  ["Exo 2", "sans-serif", range(100, 900), true, wght(100, 900), ["tech", "futuristic"]],
  ["Noto Sans", "sans-serif", range(100, 900), true, wght(100, 900, ax("wdth", 62.5, 100)), ["neutral", "multilingual"]],
  ["Figtree", "sans-serif", range(300, 900), true, wght(300, 900), ["friendly", "product"]],
  ["Geist", "sans-serif", range(100, 900), true, wght(100, 900), ["ui", "vercel", "product"]],
  ["Libre Franklin", "sans-serif", range(100, 900), true, wght(100, 900), ["editorial", "news"]],
  ["Bricolage Grotesque", "sans-serif", range(200, 800), false, wght(200, 800, ax("opsz", 12, 96), ax("wdth", 75, 100)), ["quirky", "editorial"]],
  ["Ubuntu", "sans-serif", [300, 400, 500, 700], true, undefined, ["humanist", "linux"]],
  ["PT Sans", "sans-serif", [400, 700], true, undefined, ["humanist", "readable"]],

  // serif
  ["Playfair Display", "serif", range(400, 900), true, wght(400, 900), ["elegant", "editorial", "luxury"]],
  ["Merriweather", "serif", range(300, 900), true, wght(300, 900, ax("opsz", 18, 144), ax("wdth", 87, 112)), ["readable", "editorial"]],
  ["IBM Plex Serif", "serif", range(100, 700), true, undefined, ["corporate", "editorial"]],
  ["Source Serif 4", "serif", range(200, 900), true, wght(200, 900, ax("opsz", 8, 60)), ["editorial", "readable"]],
  ["Libre Baskerville", "serif", range(400, 700), true, wght(400, 700), ["classic", "book"]],
  ["Cormorant Garamond", "serif", range(300, 700), true, wght(300, 700), ["elegant", "luxury", "classic"]],
  ["EB Garamond", "serif", range(400, 800), true, wght(400, 800), ["classic", "book"]],
  ["Lora", "serif", range(400, 700), true, wght(400, 700), ["warm", "editorial"]],
  ["Crimson Pro", "serif", range(200, 900), true, wght(200, 900), ["book", "classic"]],
  ["Instrument Serif", "serif", R, true, undefined, ["editorial", "elegant", "condensed"]],
  ["Fraunces", "serif", range(100, 900), true, wght(100, 900, ax("opsz", 9, 144), ax("SOFT", 0, 100), ax("WONK", 0, 1)), ["soft", "quirky", "editorial"]],
  ["Noto Serif", "serif", range(100, 900), true, wght(100, 900, ax("wdth", 62.5, 100)), ["neutral", "multilingual"]],
  ["Roboto Slab", "serif", range(100, 900), false, wght(100, 900), ["slab", "sturdy"]],
  ["PT Serif", "serif", [400, 700], true, undefined, ["readable", "news"]],
  ["DM Serif Display", "serif", R, true, undefined, ["headline", "elegant"]],
  ["Cinzel", "serif", range(400, 900), false, wght(400, 900), ["roman", "epic", "luxury"]],

  // display
  ["Oswald", "display", range(200, 700), false, wght(200, 700), ["condensed", "headline", "bold"]],
  ["Bebas Neue", "display", R, false, undefined, ["condensed", "headline", "poster"]],
  ["Anton", "display", R, false, undefined, ["condensed", "impact", "poster"]],
  ["Syne", "display", range(400, 800), false, wght(400, 800), ["art", "quirky"]],
  ["Unbounded", "display", range(200, 900), false, wght(200, 900), ["wide", "futuristic"]],
  ["Righteous", "display", R, false, undefined, ["retro", "rounded"]],
  ["Press Start 2P", "display", R, false, undefined, ["pixel", "retro", "game"]],
  ["Orbitron", "display", range(400, 900), false, wght(400, 900), ["futuristic", "sci-fi"]],
  ["Abril Fatface", "display", R, false, undefined, ["fat", "editorial", "poster"]],
  ["Archivo Black", "display", R, false, undefined, ["heavy", "headline"]],
  ["Teko", "display", range(300, 700), false, wght(300, 700), ["condensed", "sport"]],
  ["Lobster", "display", R, false, undefined, ["script", "retro"]],

  // handwriting
  ["Pacifico", "handwriting", R, false, undefined, ["script", "surf", "fun"]],
  ["Caveat", "handwriting", range(400, 700), false, wght(400, 700), ["handwritten", "casual"]],
  ["Permanent Marker", "handwriting", R, false, undefined, ["marker", "casual"]],
  ["Dancing Script", "handwriting", range(400, 700), false, wght(400, 700), ["script", "elegant"]],
  ["Shadows Into Light", "handwriting", R, false, undefined, ["handwritten", "casual"]],

  // monospace
  ["JetBrains Mono", "monospace", range(100, 800), true, wght(100, 800), ["code", "tech"]],
  ["Fira Code", "monospace", range(300, 700), false, wght(300, 700), ["code", "ligatures"]],
  ["IBM Plex Mono", "monospace", range(100, 700), true, undefined, ["code", "corporate"]],
  ["Space Mono", "monospace", [400, 700], true, undefined, ["retro", "tech"]],
  ["VT323", "monospace", R, false, undefined, ["terminal", "pixel", "retro"]],
  ["Major Mono Display", "monospace", R, false, undefined, ["display", "geometric"]],
  ["Noto Sans Mono", "monospace", range(100, 900), false, wght(100, 900, ax("wdth", 62.5, 100)), ["code", "neutral"]],
  ["Roboto Mono", "monospace", range(100, 700), true, wght(100, 700), ["code", "neutral"]],
  ["Inconsolata", "monospace", range(200, 900), false, wght(200, 900, ax("wdth", 50, 200)), ["code", "terminal"]],
  ["Geist Mono", "monospace", range(100, 900), true, wght(100, 900), ["code", "vercel"]],
];

export const FONT_CATALOG: readonly CatalogFont[] = SPECS.map(([family, category, weights, italic, axes, tags]) => ({
  family,
  category,
  weights,
  italicWeights: italic === true ? weights : italic === false ? [] : italic,
  ...(axes ? { axes } : {}),
  ...(tags ? { tags } : {}),
}));

/** Lowercase, quotes and extra spaces removed: "'Open  Sans'" → "open sans". */
export function normalizeFamily(name: string): string {
  return name
    .replace(/["']/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const byName = new Map(FONT_CATALOG.map((f) => [normalizeFamily(f.family), f]));

/** The catalog entry for a family name (case- and quote-insensitive), if curated. */
export function getCatalogFont(name: string): CatalogFont | undefined {
  if (typeof name !== "string") return undefined;
  return byName.get(normalizeFamily(name));
}

/** The wght axis range of a variable family, if any. */
export function weightAxis(font: CatalogFont): FontAxis | undefined {
  return font.axes?.find((a) => a.tag === "wght");
}

/**
 * Filters fonts by category and a free-text query (family, category or tag).
 * Families starting with the query rank first; order is otherwise stable.
 */
export function searchFonts(fonts: readonly CatalogFont[], query = "", category: FontCategory | "all" = "all"): CatalogFont[] {
  const q = normalizeFamily(query);
  const pool = category === "all" ? fonts : fonts.filter((f) => f.category === category);
  if (!q) return [...pool];
  const starts: CatalogFont[] = [];
  const contains: CatalogFont[] = [];
  for (const f of pool) {
    const name = f.family.toLowerCase();
    if (name.startsWith(q) || name.split(" ").some((w) => w.startsWith(q))) starts.push(f);
    else if (name.includes(q) || f.category.includes(q) || f.tags?.some((t) => t.includes(q))) contains.push(f);
  }
  return [...starts, ...contains];
}
