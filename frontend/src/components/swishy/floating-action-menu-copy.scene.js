// Floating Action Menu (Copy): made with Swishy (https://swishy.ai/templates/floating-action-menu-copy)
// Generated scene implementation (plain JS). Edit params through the props of floating-action-menu-copy.tsx.
import * as React from "react";
import { AbsoluteFill, SwishyPlayer, kit, useCurrentFrame, useGoogleFonts, useVideoConfig } from "@/lib/swishy-motion";

/** Param definitions from the Swishy scene; values are the defaults */
const PARAM_DEFS = {
  backgroundColor: {
    type: "color",
    label: "Background",
    value: "#f6ebfd"
  },
  topColor: {
    type: "color",
    label: "Top button",
    value: "#ffffff"
  },
  mainColor: {
    type: "color",
    label: "Main button",
    value: "#ffffff"
  },
  iconColor: {
    type: "color",
    label: "Icons",
    value: "#7a3ee6"
  },
  buttonSize: {
    type: "number",
    label: "Button size",
    value: 190,
    min: 80,
    max: 300,
    step: 2
  },
  spacing: {
    type: "number",
    label: "Spacing",
    value: 236,
    min: 120,
    max: 400,
    step: 2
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
// Concept: five white icon buttons collapse into the left-hand home button, then reopen.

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
  const u = minDim / 1080 * P.size.value * P.scale.value;
  const cx = width / 2;
  const cycles = Math.max(1, Math.round(P.cycles.value));
  const t = kit.loopT(frame, durationInFrames, cycles);
  const clamp01 = v => Math.min(1, Math.max(0, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const speed = P.animationSpeed.value;
  const timed = (a, b) => {
    const cycleLength = durationInFrames / cycles;
    const start = Math.round(cycleLength * a);
    const end = Math.round(cycleLength * b);
    const local = t * cycleLength;
    const p = clamp01((local - start) / Math.max(1, end - start));
    return 1 - Math.pow(1 - p, speed);
  };
  const io5 = x => {
    const v = clamp01(x);
    return v < 0.5 ? 16 * v * v * v * v * v : 1 - Math.pow(-2 * v + 2, 5) / 2;
  };
  const spr = x => x <= 0 ? 0 : 1 - Math.exp(-7 * x) * Math.cos(10 * x);
  const requestedD = P.buttonSize.value * u;
  const requestedSp = P.spacing.value * u;
  const fit = Math.min(1, safeW / (4.6 * requestedSp + requestedD * 1.15), (height - 2 * safe) / (requestedD * 1.3));
  const d = requestedD * fit;
  const sp = requestedSp * fit;
  const cy = height - safe - d * 0.65;
  const tap = Math.sin(Math.PI * timed(0.4, 0.47));
  const open = i => {
    const stagger = (3 - i) / 3;
    if (t < 0.5) return 1 - timed(0.18 + stagger * 0.05, 0.31 + stagger * 0.05);
    const x = (t - 0.5 - stagger * 0.09) * 5.5;
    return spr(x * speed);
  };
  const mainX = cx - 2 * sp;
  const icon = i => {
    const common = {
      fill: "none",
      stroke: P.iconColor.value,
      strokeWidth: 1.9,
      strokeLinecap: "round",
      strokeLinejoin: "round"
    };
    if (i === 0) return /*#__PURE__*/React.createElement("g", common, /*#__PURE__*/React.createElement("path", {
      d: "M -11 -1 L 0 -11 L 11 -1 M -8 -3 V 10 H -3 V 3 H 3 V 10 H 8 V -3"
    }));
    if (i === 1) return /*#__PURE__*/React.createElement("g", common, /*#__PURE__*/React.createElement("path", {
      d: "M -7 -9 H 7 Q 11 -9 11 -5 V 4 Q 11 8 7 8 H -3 L -9 12 V 7 Q -11 6 -11 3 V -5 Q -11 -9 -7 -9 Z"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M -6 -2 H 6 M -6 3 H 3"
    }));
    if (i === 2) return /*#__PURE__*/React.createElement("g", common, /*#__PURE__*/React.createElement("rect", {
      x: "-11",
      y: "-6",
      width: "22",
      height: "16",
      rx: "2"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M -5 -6 V -9 Q -5 -11 -3 -11 H 3 Q 5 -11 5 -9 V -6 M -11 -1 Q 0 5 11 -1 M 0 1 V 5"
    }));
    if (i === 3) return /*#__PURE__*/React.createElement("g", common, /*#__PURE__*/React.createElement("rect", {
      x: "-10",
      y: "-8",
      width: "20",
      height: "19",
      rx: "2"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M -5 -11 V -5 M 5 -11 V -5 M -10 -2 H 10 M -5 3 H -4 M 0 3 H 1 M 5 3 H 6 M -5 7 H -4 M 0 7 H 1"
    }));
    return /*#__PURE__*/React.createElement("g", common, /*#__PURE__*/React.createElement("path", {
      d: "M -3 -11 H 3 L 4 -8 L 6 -7 L 9 -8 L 12 -3 L 9 -1 V 1 L 12 3 L 9 8 L 6 7 L 4 8 L 3 11 H -3 L -4 8 L -6 7 L -9 8 L -12 3 L -9 1 V -1 L -12 -3 L -9 -8 L -6 -7 L -4 -8 Z"
    }), /*#__PURE__*/React.createElement("circle", {
      cx: "0",
      cy: "0",
      r: "4"
    }));
  };
  const btn = (i, x, y, s, a) => {
    if (s <= 0.01) return null;
    const colorIndex = i === 0 ? 4 : i - 1;
    const c0 = kit.mix(P.topColor.value, P.mainColor.value, colorIndex / 4);
    const c1 = kit.mix(P.topColor.value, P.mainColor.value, Math.min(1, colorIndex / 4 + 0.3));
    const r = d / 2 * s;
    return /*#__PURE__*/React.createElement("g", {
      key: i,
      opacity: a
    }, /*#__PURE__*/React.createElement("defs", null, /*#__PURE__*/React.createElement("linearGradient", {
      id: "white-fab-" + i,
      x1: "0.2",
      y1: "0",
      x2: "0.8",
      y2: "1"
    }, /*#__PURE__*/React.createElement("stop", {
      offset: "0",
      stopColor: c0
    }), /*#__PURE__*/React.createElement("stop", {
      offset: "1",
      stopColor: c1
    }))), /*#__PURE__*/React.createElement("circle", {
      cx: x,
      cy: y + r * 0.08,
      r: r * 1.02,
      fill: kit.rgba(P.iconColor.value, 0.12)
    }), /*#__PURE__*/React.createElement("circle", {
      cx: x,
      cy: y,
      r: r,
      fill: "url(#white-fab-" + i + ")"
    }), /*#__PURE__*/React.createElement("g", {
      transform: "translate(" + x + " " + y + ") scale(" + r / 22 + ")"
    }, icon(i)));
  };
  const items = [];
  for (let i = 0; i < 4; i++) {
    const o = open(i);
    const tx = cx + (i - 1) * sp;
    items.push(btn(i + 1, lerp(mainX, tx, o), cy, Math.max(0, Math.min(1.15, 0.35 + 0.65 * o)), clamp01(o * 3)));
  }
  return /*#__PURE__*/React.createElement(AbsoluteFill, {
    style: {
      backgroundColor: P.backgroundColor.value,
      fontFamily: SCENE_PARAMS.fontFamily.value + ", system-ui, sans-serif"
    }
  }, /*#__PURE__*/React.createElement("svg", {
    width: width,
    height: height,
    style: {
      position: "absolute",
      left: 0,
      top: 0
    }
  }, items, btn(0, mainX, cy, 1 - 0.1 * tap, 1)));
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
export function FloatingActionMenuCopyImpl({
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
    width: 1080,
    height: 1920,
    fps: 30,
    durationInFrames: 180,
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
