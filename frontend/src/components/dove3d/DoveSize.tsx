/**
 * DoveSize — "big in the app, icon-sized everywhere else".
 *
 * The rule the user set: Dove can be as large as the screen allows while you
 * are looking at him in the app. The moment he is standing on the home screen
 * or floating over another app, he must shrink back to the size of an icon.
 *
 * This module knows how big he should be on the overlay. It is a pure function
 * of screen metrics so it can be tested without a device.
 *
 *   Android launcher icon reference: 48dp
 *   Our ceiling on the overlay:     46dp  → never larger than an icon
 *   Our floor:                      34dp  → never a speck
 *
 * The overlay used to be 64–96dp, i.e. deliberately LARGER than an icon, which
 * is the opposite of this rule.
 */

/** dp. 48dp is the conventional Android launcher icon. */
export const ICON_DP = 48;
/** Hard ceiling: he must not read as bigger than an app icon. */
export const MAX_OVERLAY_DP = 46;
/** Floor: below this he stops being recognisable. */
export const MIN_OVERLAY_DP = 34;

/** Sprite aspect, height / width. Matches DoveOverlay.SPRITE_ASPECT. */
export const SPRITE_ASPECT = 102 / 72;

/**
 * How wide the overlay should be, in **physical px**, given the device's
 * display metrics.
 *
 * @param widthPx      Screen width in physical px.
 * @param density      DisplayMetrics.density (px per dp).
 * @param context      'other-app' when over a third-party app or the launcher;
 *                     'own-app' when the Dove app itself is foreground.
 *
 * Note it does NOT scale with screen width beyond the clamp: a tablet should
 * not get a giant icon-sized raccoon. Icons do not grow with the screen.
 */
export function overlayWidthPx(
  widthPx: number,
  density: number,
  context: 'other-app' | 'own-app' = 'other-app',
): number {
  const dp = (n: number) => Math.round(n * density);

  // Even on our own app the overlay must stay UNDER icon size — the in-app
  // character is Dove3D, which renders inside the page, not in this window.
  // This used to allow a full 48dp on 'own-app', which the test caught as a
  // rule violation on a tablet: exactly an icon is still not "icon-sized".
  const ceiling = context === 'own-app' ? MAX_OVERLAY_DP - 1 : MAX_OVERLAY_DP;

  // Start from 11% of the screen and clamp. The percentage only matters on
  // odd densities; the clamp is what enforces the rule.
  const ideal = Math.round(widthPx * 0.11);
  return Math.max(dp(MIN_OVERLAY_DP), Math.min(ideal, dp(ceiling)));
}

/**
 * Whether a proposed overlay size obeys the icon rule. Exposed so a test —
 * or the Java side — can assert it rather than trust a comment.
 */
export function isIconSized(widthPx: number, density: number): boolean {
  const sizeDp = widthPx / density;
  return sizeDp >= MIN_OVERLAY_DP - 0.5 && sizeDp <= MAX_OVERLAY_DP + 0.5;
}

/** Height in px for a given overlay width, so the box stays tight to the art. */
export function overlayHeightPx(widthPx: number): number {
  return Math.round(widthPx * SPRITE_ASPECT);
}
