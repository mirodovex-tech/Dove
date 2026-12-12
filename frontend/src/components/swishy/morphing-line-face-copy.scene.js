// Morphing Line Face (Copy): made with Swishy (https://swishy.ai/templates/morphing-line-face-copy)
// Generated scene implementation (plain JS). Edit params through the props of morphing-line-face-copy.tsx.
import * as React from "react";
import { AbsoluteFill, Easing, SwishyPlayer, useCurrentFrame, useGoogleFonts, useVideoConfig } from "@/lib/swishy-motion";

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
// Concept: one drawn face continuously morphs through a loop of distinct emotions, speaking in each one

const BlinkContext = React.createContext(0);
const PoseContext = React.createContext(null);
const MouthContext = React.createContext(null);

function Scene() {
  const SCENE_PARAMS = useSceneParams();
  const blinkAmount = React.useContext(BlinkContext);
  const expression = React.useContext(PoseContext);
  const mouth = React.useContext(MouthContext);
  const frame = useCurrentFrame();
  const {
    width,
    height,
    durationInFrames
  } = useVideoConfig();
  const P = SCENE_PARAMS;
  const minDim = Math.min(width, height);
  const u = minDim / 1080 * P.size.value;
  const font = P.fontFamily.value + ", system-ui, sans-serif";
  const cycles = Math.max(1, Math.round(P.cycles.value));
  const cycleFrame = (frame * cycles % durationInFrames + durationInFrames) % durationInFrames;
  const clamp = v => Math.max(0, Math.min(1, v));
  const swish = Easing.bezier(0.22, 1, 0.36, 1);
  const swishIn = Easing.bezier(0.55, 0, 1, 0.45);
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
    talk: 1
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
    open: 1,
    my: 5,
    tilt: -2,
    talk: 0.8
  }, {
    ...neutral,
    eye: 45,
    py: 1,
    pupil: 6,
    lid: 0.2,
    brow: 3,
    pinch: 23,
    mw: 65,
    curve: 7,
    open: 4,
    my: 3,
    tilt: -3
  }, {
    ...neutral,
    left: 0.67,
    right: 0.78,
    px: -8,
    py: 11,
    brow: -4,
    pinch: -11,
    asym: 5,
    mw: 46,
    curve: 19,
    open: 1,
    mx: -5,
    slant: 4,
    tilt: 3,
    talk: 0.7
  }, {
    ...neutral,
    left: 0.88,
    right: 0.96,
    px: 6,
    py: -1,
    brow: 8,
    asym: 5,
    mw: 70,
    curve: -23,
    open: 5,
    mx: 4,
    tongue: 0.5,
    tilt: 4,
    talk: 1.12
  }, {
    ...neutral,
    left: 0.025,
    right: 0.95,
    px: 12,
    py: 0,
    brow: 8,
    asym: 18,
    mw: 68,
    curve: -22,
    open: 1,
    mx: 8,
    slant: -6,
    tilt: -5,
    talk: 0.85
  }, {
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
    open: 2,
    my: 12,
    tilt: 4,
    face: 0.94,
    talk: 0.6
  }, {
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
    curve: -17,
    open: 12,
    my: 1,
    teeth: 1,
    tilt: -5,
    face: 1.04,
    talk: 1.25
  }, {
    ...neutral,
    left: 0.7,
    right: 0.9,
    px: 13,
    py: 3,
    brow: 4,
    asym: 12,
    mw: 68,
    curve: -12,
    open: 1,
    mx: 9,
    slant: -12,
    tilt: 3,
    talk: 0.8
  }, {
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
    tilt: -2,
    talk: 0.7
  }, {
    ...neutral,
    left: 0.92,
    right: 0.92,
    px: 2,
    py: 2,
    brow: 3,
    mw: 57,
    curve: -4,
    open: 3,
    my: 2,
    talk: 1.1
  }, neutral];

  // Longer, separate holds give every emotion its own speaking performance.
  const landings = [0, 0.08, 0.17, 0.26, 0.35, 0.44, 0.53, 0.62, 0.71, 0.8, 0.89, 0.985];
  const at = i => Math.round(durationInFrames * landings[i]);
  const attackFor = i => Math.max(1, Math.min((at(i) - at(i - 1)) * 0.75, (at(i) - at(i - 1)) * 0.24 / P.animationSpeed.value));
  let from = expressions[0];
  let to = expressions[0];
  let amount = 0;
  let poseIndex = 0;
  for (let i = 1; i < landings.length; i++) {
    const landing = at(i);
    if (cycleFrame < landing) {
      from = expressions[i - 1];
      to = expressions[i];
      poseIndex = i - 1;
      amount = swish(clamp((cycleFrame - (landing - attackFor(i))) / attackFor(i)));
      break;
    }
    from = expressions[i];
    to = expressions[i];
    poseIndex = i;
  }
  const V = {};
  Object.keys(neutral).forEach(key => {
    V[key] = from[key] + (to[key] - from[key]) * amount;
  });
  // Override the drawing, not the clock: lip-sync and blinking remain independent.
  if (expression) Object.keys(neutral).forEach(key => {
    if (Number.isFinite(expression[key])) V[key] = expression[key];
  });
  const t = cycleFrame / durationInFrames;
  const blinkAt = (a, b) => Math.max(0, Math.sin(Math.PI * clamp((t - a) / (b - a))));
  const authoredBlink = Math.max(blinkAt(0.12, 0.16), blinkAt(0.7, 0.735));
  const blink = Math.max(authoredBlink, Math.max(0, Math.min(1, blinkAmount)));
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
    // Past ~62% shut, a squashed ellipse reads as a squint and the pupil still
    // shows through. Crossfade into a single lash line instead: that is what a
    // closed eye looks like on a face drawn entirely in strokes.
    const shutT = Math.max(0, Math.min(1, (closed - 0.62) / 0.24));
    const shut = shutT * shutT * (3 - 2 * shutT);
    const lidLineY = Math.min(ry * 0.35, 14);
    const lift = V.brow + (side < 0 ? V.asym : -V.asym) * 0.5;
    const outerY = -V.eye - 27 - lift - V.pinch;
    const innerY = -V.eye - 27 - lift + V.pinch;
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
      strokeWidth: lw,
      opacity: 1 - shut
    }), /*#__PURE__*/React.createElement("circle", {
      cx: V.px + side * V.spread,
      cy: Math.max(-ry + V.pupil + 3, Math.min(ry - V.pupil - 3, V.py)),
      r: V.pupil,
      fill: ink,
      opacity: clamp((1 - closed) * 4) * (1 - shut)
    }), shut > 0.01 ? /*#__PURE__*/React.createElement("path", {
      d: "M " + -V.eye + " " + lidLineY + " Q 0 " + (lidLineY + ry * 0.9 + 6) + " " + V.eye + " " + lidLineY,
      fill: "none",
      stroke: ink,
      strokeWidth: lw,
      strokeLinecap: "round",
      opacity: shut
    }) : null, V.lid > 0.01 && shut < 0.99 ? /*#__PURE__*/React.createElement("path", {
      d: "M " + -lidHalfWidth + " " + lidY + " L " + lidHalfWidth + " " + lidY,
      fill: "none",
      stroke: ink,
      strokeWidth: lw,
      strokeLinecap: "round",
      opacity: clamp(V.lid * 3)
    }) : null, /*#__PURE__*/React.createElement("path", {
      d: "M -26 " + (side < 0 ? outerY : innerY) + " L 26 " + (side < 0 ? innerY : outerY),
      fill: "none",
      stroke: ink,
      strokeWidth: lw * 1.1,
      strokeLinecap: "butt"
    }));
  };

  // Speech starts and finishes within each held expression, rather than running across its morph.
  const poseStart = at(poseIndex);
  const nextLanding = poseIndex + 1 < landings.length ? at(poseIndex + 1) : durationInFrames;
  const poseSpan = Math.max(1, nextLanding - poseStart);
  const nextMorphStart = poseIndex + 1 < landings.length ? nextLanding - attackFor(poseIndex + 1) : durationInFrames;
  const localT = clamp((cycleFrame - poseStart) / poseSpan);
  const speechIn = swish(clamp((cycleFrame - poseStart) / (poseSpan * 0.13)));
  const speechOut = swishIn(clamp((nextMorphStart - cycleFrame) / (poseSpan * 0.12)));
  const speechGate = poseIndex === expressions.length - 1 ? 0 : speechIn * speechOut;
  const phase = 2 * Math.PI * 4 * localT;
  const syllable = Math.pow(Math.max(0, Math.sin(phase) + 0.18 * Math.sin(2 * phase)), 1.1) * speechGate;
  // External aligned speech bypasses the template oscillator completely.
  // Keep the emotional corners at rest; rounded vowels narrow and round the lips.
  const opening = mouth ? clamp(mouth.openness) * 30 : Math.max(0, V.open + 24 * V.talk * syllable);
  const mouthWidth = V.mw * (mouth ? Math.max(0.35, Math.min(1.4, mouth.width)) : (1 - 0.12 * V.talk * syllable));
  const round = mouth ? clamp(mouth.roundness) : 0;
  const curve = V.curve * (1 - round * 0.85);
  const leftY = -curve * 0.4;
  const rightY = -curve * 0.2;
  const mouthTop = "M " + -mouthWidth / 2 + " " + leftY + " Q 0 " + (curve - opening * round * 0.6) + " " + mouthWidth / 2 + " " + rightY;
  const mouthShape = mouthTop + " Q 0 " + (curve + opening * 1.45) + " " + -mouthWidth / 2 + " " + leftY + " Z";
  const nose = "M -6 22 Q 12 30 2 48";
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
    fill: ink,
    fillOpacity: clamp(opening / 9),
    stroke: ink,
    strokeOpacity: clamp(opening / 7),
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
    d: "M " + -mouthWidth * 0.25 + " " + (V.curve + opening * 0.35) + " Q 0 " + (V.curve + opening * 0.48) + " " + mouthWidth * 0.25 + " " + (V.curve + opening * 0.35),
    fill: "none",
    stroke: ground,
    strokeWidth: 5,
    opacity: V.teeth
  }) : null, V.tongue > 0.01 && opening > 8 ? /*#__PURE__*/React.createElement("path", {
    d: "M 5 " + (V.curve + opening * 0.75) + " Q 15 " + (V.curve + opening * 1.1) + " 25 " + (V.curve + opening * 0.8),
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
  blinkAmount = 0,
  expression,
  mouth,
  ...values
}) {
  const key = JSON.stringify(values);
  const params = React.useMemo(() => withValues(values), [key]);
  const font = params.fontFamily && typeof params.fontFamily.value === "string" ? params.fontFamily.value : null;
  useGoogleFonts(font ? [font, ...FONTS.filter(f => f !== font)] : FONTS, loadFonts);
  return /*#__PURE__*/React.createElement(SwishyPlayer, {
    width: 1080,
    height: 1920,
    fps: 30,
    durationInFrames: 660,
    fit: fit,
    loop: loop,
    autoplay: autoplay,
    frame: frame,
    className: className,
    style: style
  }, /*#__PURE__*/React.createElement(ParamsContext.Provider, {
    value: params
  }, /*#__PURE__*/React.createElement(BlinkContext.Provider, {
    value: blinkAmount
  }, /*#__PURE__*/React.createElement(SceneFont, null, /*#__PURE__*/React.createElement(PoseContext.Provider, { value: expression }, React.createElement(MouthContext.Provider, { value: mouth }, React.createElement(Scene, null)))))));
}
