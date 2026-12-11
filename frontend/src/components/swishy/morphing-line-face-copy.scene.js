// Morphing Line Face (Copy): made with Swishy (https://swishy.ai/templates/morphing-line-face-copy)
// Generated scene implementation (plain JS). Edit params through the props of morphing-line-face-copy.tsx.
import * as React from "react";
import { AbsoluteFill, Easing, SwishyPlayer, kit, useCurrentFrame, useGoogleFonts, useVideoConfig } from "@/lib/swishy-motion";

/** Param definitions from the Swishy scene; values are the defaults */
const PARAM_DEFS = {
  backgroundColor: {
    type: "color",
    label: "Background",
    value: "#f7ff6e"
  },
  inkColor: {
    type: "color",
    label: "Lines",
    value: "#0a0a0a"
  },
  faceSize: {
    type: "number",
    label: "Face size",
    value: 1,
    min: 0.4,
    max: 2.2,
    step: 0.05
  },
  lineWeight: {
    type: "number",
    label: "Line weight",
    value: 1,
    min: 0.4,
    max: 2,
    step: 0.05
  },
  size: {
    type: "number",
    label: "Size",
    value: 1,
    min: 0.4,
    max: 2.5,
    step: 0.05
  },
  cycles: {
    type: "number",
    label: "Demo loops per clip",
    value: 1,
    min: 1,
    max: 6,
    step: 1
  },
  fontFamily: {
    type: "font",
    label: "Font",
    value: "Inter"
  },
  scale: {
    type: "number",
    label: "Scale",
    value: 1,
    min: 0.5,
    max: 2,
    step: 0.05
  },
  animationSpeed: {
    type: "number",
    label: "Animation Speed",
    value: 1,
    min: 0.5,
    max: 2,
    step: 0.1
  }
};

/** Values baked in when this component was copied */
const PRESET = {};
const ParamsContext = /*#__PURE__*/React.createContext(PARAM_DEFS);
function useSceneParams() {
  return React.useContext(ParamsContext);
}
function useSceneFont() {
  const params = React.useContext(ParamsContext);
  const font = params.fontFamily && params.fontFamily.value;
  return typeof font === "string" && font ? font : "Inter";
}
function withValues(values) {
  const out = {};
  for (const key of Object.keys(PARAM_DEFS)) {
    const value = values[key] !== undefined ? values[key] : PRESET[key] !== undefined ? PRESET[key] : PARAM_DEFS[key].value;
    out[key] = {
      ...PARAM_DEFS[key],
      value
    };
  }
  return out;
}

// ── Scene (from Swishy) ─────────────────────────────────────────────────
// Concept: one drawn face continuously morphs through a loop of distinct emotions

function Scene() {
  const SCENE_PARAMS = useSceneParams();
  const frame = useCurrentFrame();
  const {
    width,
    height,
    durationInFrames
  } = useVideoConfig();
  const P = SCENE_PARAMS;
  const minDim = Math.min(width, height);
  const safe = minDim * 0.06;
  const safeW = width - 2 * safe;
  const u = minDim / 1080 * P.size.value;
  const font = P.fontFamily.value + ", system-ui, sans-serif";
  const cycles = Math.max(1, Math.round(P.cycles.value));
  const cycleFrame = (frame * cycles % durationInFrames + durationInFrames) % durationInFrames;
  const clamp = v => Math.max(0, Math.min(1, v));
  const swish = Easing.bezier(0.22, 1, 0.36, 1);

  // Eye openness, pupils, brows and mouth all interpolate as parts of the same drawing.
  const neutral = {
    eye: 48,
    left: 1,
    right: 1,
    px: 0,
    spread: 0,
    py: 4,
    pupil: 7,
    lid: 0,
    brow: 0,
    pinch: 0,
    asym: 0,
    mw: 52,
    curve: 0,
    open: 0,
    mx: 4,
    my: 0,
    slant: 0,
    tilt: 0,
    face: 1,
    teeth: 0,
    tongue: 0,
    talk: 0
  };
  const expressions = [neutral, {
    ...neutral,
    left: 0.78,
    right: 0.78,
    py: 12,
    brow: 7,
    pinch: -19,
    mw: 51,
    curve: 24,
    my: 5,
    tilt: -2
  },
  // sad
  {
    ...neutral,
    eye: 45,
    px: 0,
    py: 1,
    pupil: 6,
    lid: 0.2,
    brow: 3,
    pinch: 23,
    mw: 65,
    curve: 7,
    open: 9,
    my: 3,
    tilt: -3
  },
  // angry
  {
    ...neutral,
    left: 0.78,
    right: 0.94,
    px: -8,
    py: 8,
    brow: 2,
    pinch: -8,
    asym: 14,
    mw: 46,
    curve: 17,
    open: 7,
    mx: -9,
    slant: 10,
    tilt: 4
  },
  // upset
  {
    ...neutral,
    left: 0.82,
    right: 1,
    px: 12,
    py: -2,
    brow: 9,
    asym: 14,
    mw: 68,
    curve: -21,
    open: 13,
    mx: 9,
    tongue: 1,
    tilt: 5
  },
  // cheeky
  {
    ...neutral,
    left: 0.025,
    right: 0.95,
    px: 12,
    py: 0,
    brow: 8,
    asym: 18,
    mw: 68,
    curve: -22,
    mx: 8,
    slant: -6,
    tilt: -5
  },
  // winking
  {
    ...neutral,
    left: 0.34,
    right: 0.31,
    py: 14,
    pupil: 8,
    lid: 0.35,
    brow: -8,
    pinch: -5,
    mw: 40,
    curve: 8,
    open: 10,
    my: 12,
    tilt: 4,
    face: 0.94
  },
  // tired
  {
    ...neutral,
    eye: 54,
    left: 1.1,
    right: 1.1,
    spread: 12,
    py: -9,
    pupil: 4,
    brow: 14,
    asym: 9,
    mw: 73,
    curve: -4,
    open: 43,
    my: 1,
    teeth: 1,
    tilt: -5,
    face: 1.04
  },
  // freaky
  {
    ...neutral,
    left: 0.7,
    right: 0.9,
    px: 13,
    py: 3,
    brow: 4,
    asym: 12,
    mw: 68,
    curve: -12,
    mx: 9,
    slant: -12,
    tilt: 3
  },
  // smirk
  {
    ...neutral,
    left: 0.53,
    right: 0.58,
    px: 12,
    py: 8,
    lid: 0.17,
    brow: -5,
    mw: 54,
    curve: 1,
    mx: 6,
    slant: 5,
    tilt: -2
  },
  // nonchalant
  {
    ...neutral,
    left: 0.92,
    right: 0.92,
    px: 2,
    py: 2,
    brow: 3,
    mw: 57,
    curve: -4,
    open: 26,
    my: 2,
    talk: 1
  },
  // talking
  neutral];
  const landings = [0, 0.08, 0.17, 0.26, 0.35, 0.44, 0.53, 0.62, 0.71, 0.8, 0.89, 0.985];
  let from = expressions[0];
  let to = expressions[0];
  let amount = 0;
  for (let i = 1; i < landings.length; i++) {
    const previous = Math.round(durationInFrames * landings[i - 1]);
    const landing = Math.round(durationInFrames * landings[i]);
    if (cycleFrame < landing) {
      const attack = Math.min(landing - previous, Math.max(1, (landing - previous) * 0.55 / P.animationSpeed.value));
      const start = landing - attack;
      from = expressions[i - 1];
      to = expressions[i];
      amount = swish(clamp((cycleFrame - start) / attack));
      break;
    }
    from = expressions[i];
    to = expressions[i];
  }
  const V = {};
  Object.keys(neutral).forEach(key => {
    V[key] = from[key] + (to[key] - from[key]) * amount;
  });
  const t = cycleFrame / durationInFrames;
  const blinkAt = (a, b) => Math.max(0, Math.sin(Math.PI * clamp((t - a) / (b - a))));
  const blink = Math.max(blinkAt(0.12, 0.16), blinkAt(0.7, 0.735));
  const ink = P.inkColor.value;
  const ground = P.backgroundColor.value;
  const lw = 11 * P.lineWeight.value;
  const sc = 2.6 * u * P.faceSize.value * P.scale.value * V.face;
  const eye = (x, side) => {
    const openness = side < 0 ? V.left : V.right;
    const closed = Math.max(1 - Math.min(1, openness), blink * 0.96);
    const ry = Math.max(2, V.eye * openness * (1 - blink * 0.96));
    const lidY = -ry + V.lid * ry * 1.65;
    const lidHalfWidth = V.eye * Math.sqrt(Math.max(0, 1 - lidY / ry * (lidY / ry)));
    const lift = V.brow + (side < 0 ? V.asym : -V.asym) * 0.5;
    const outerY = -V.eye - 27 - lift - V.pinch;
    const innerY = -V.eye - 27 - lift + V.pinch;
    const browStartY = side < 0 ? outerY : innerY;
    const browEndY = side < 0 ? innerY : outerY;
    return /*#__PURE__*/React.createElement("g", {
      key: side,
      transform: "translate(" + x + " 0)"
    }, /*#__PURE__*/React.createElement("ellipse", {
      cx: "0",
      cy: "0",
      rx: V.eye,
      ry: ry,
      fill: "none",
      stroke: ink,
      strokeWidth: lw
    }), /*#__PURE__*/React.createElement("circle", {
      cx: V.px + side * V.spread,
      cy: Math.max(-ry + V.pupil + 3, Math.min(ry - V.pupil - 3, V.py)),
      r: V.pupil,
      fill: ink,
      opacity: clamp((1 - closed) * 3)
    }), V.lid > 0.01 ? /*#__PURE__*/React.createElement("path", {
      d: "M " + -lidHalfWidth + " " + lidY + " L " + lidHalfWidth + " " + lidY,
      fill: "none",
      stroke: ink,
      strokeWidth: lw,
      strokeLinecap: "round",
      opacity: clamp(V.lid * 3)
    }) : null, /*#__PURE__*/React.createElement("path", {
      d: "M -26 " + browStartY + " L 26 " + browEndY,
      fill: "none",
      stroke: ink,
      strokeWidth: lw * 1.1,
      strokeLinecap: "butt"
    }));
  };
  const speech = V.talk * (8 + 10 * Math.sin(cycleFrame * 0.48));
  const opening = Math.max(0, V.open + speech);
  const leftY = -V.curve * 0.4;
  const rightY = -V.curve * 0.2;
  const mouthTop = "M " + -V.mw / 2 + " " + leftY + " Q 0 " + V.curve + " " + V.mw / 2 + " " + rightY;
  const mouthShape = mouthTop + " Q 0 " + (V.curve * 0.25 + opening * 1.5) + " " + -V.mw / 2 + " " + leftY + " Z";
  const nose = "M -6 22 Q 12 30 2 48";
  const mouthInk = kit.surface("field", minDim, {
    ground: ink,
    ink: ground
  }).backgroundColor || ink;
  return /*#__PURE__*/React.createElement(AbsoluteFill, {
    style: {
      backgroundColor: ground,
      fontFamily: font
    }
  }, /*#__PURE__*/React.createElement("svg", {
    width: width,
    height: height,
    viewBox: "0 0 " + width + " " + height,
    style: {
      position: "absolute",
      left: 0,
      top: 0
    }
  }, /*#__PURE__*/React.createElement("g", {
    transform: "translate(" + width / 2 + " " + (height / 2 - 20 * u) + ") scale(" + sc + ") rotate(" + V.tilt + ")"
  }, eye(-62, -1), eye(62, 1), /*#__PURE__*/React.createElement("path", {
    d: nose,
    fill: "none",
    stroke: ink,
    strokeWidth: lw,
    strokeLinecap: "round"
  }), /*#__PURE__*/React.createElement("g", {
    transform: "translate(" + V.mx + " " + (96 + V.my) + ") rotate(" + V.slant + ")"
  }, /*#__PURE__*/React.createElement("path", {
    d: mouthShape,
    fill: mouthInk,
    fillOpacity: clamp(opening / 9),
    stroke: ink,
    strokeWidth: lw,
    strokeLinejoin: "round",
    strokeLinecap: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: mouthTop,
    fill: "none",
    stroke: ink,
    strokeWidth: lw,
    strokeLinecap: "round"
  }), V.teeth > 0.01 && opening > 10 ? /*#__PURE__*/React.createElement("path", {
    d: "M " + -V.mw * 0.25 + " 8 Q 0 12 " + V.mw * 0.25 + " 8",
    fill: "none",
    stroke: ground,
    strokeWidth: 5,
    opacity: V.teeth
  }) : null, V.tongue > 0.01 ? /*#__PURE__*/React.createElement("path", {
    d: "M 5 " + opening * 0.75 + " Q 15 " + (opening + 14) + " 25 " + opening * 0.64,
    fill: "none",
    stroke: ground,
    strokeWidth: 7,
    strokeLinecap: "round",
    opacity: V.tongue * clamp(opening / 9)
  }) : null))));
}
// ────────────────────────────────────────────────────────────────────────

const FONTS = ["Inter"];
function SceneFont({
  children
}) {
  // Like Swishy, the scene font applies to every element without its own font
  return /*#__PURE__*/React.createElement("div", {
    style: {
      position: "absolute",
      inset: 0,
      fontFamily: useSceneFont() + ", system-ui, sans-serif"
    }
  }, children);
}
export function MorphingLineFaceCopyImpl({
  fit,
  loop,
  autoplay,
  frame,
  loadFonts = true,
  className,
  style,
  ...values
}) {
  const key = JSON.stringify(values);
  const params = React.useMemo(() => withValues(values), [key]);
  const font = params.fontFamily && typeof params.fontFamily.value === "string" ? params.fontFamily.value : null;
  useGoogleFonts(font ? [font, ...FONTS.filter(f => f !== font)] : FONTS, loadFonts);
  return /*#__PURE__*/React.createElement(SwishyPlayer, {
    width: 1920,
    height: 1080,
    fps: 30,
    durationInFrames: 300,
    fit: fit,
    loop: loop,
    autoplay: autoplay,
    frame: frame,
    className: className,
    style: style
  }, /*#__PURE__*/React.createElement(ParamsContext.Provider, {
    value: params
  }, /*#__PURE__*/React.createElement(SceneFont, null, /*#__PURE__*/React.createElement(Scene, null))));
}
