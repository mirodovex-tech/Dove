// Bounce Loader (Copy): made with Swishy (https://swishy.ai/templates/bounce-loader-copy)
// Generated scene implementation (plain JS). Edit params through the props of bounce-loader-copy.tsx.
import * as React from "react";
import { AbsoluteFill, SwishyPlayer, kit, random, useCurrentFrame, useGoogleFonts, usePointer, usePress, useVideoConfig } from "@/lib/swishy-motion";

/** Param definitions from the Swishy scene; values are the defaults */
const PARAM_DEFS = {
  backgroundColor: {
    type: "color",
    label: "Background",
    value: "#edf162"
  },
  inkColor: {
    type: "color",
    label: "Ink",
    value: "#17181a"
  },
  shape: {
    type: "select",
    label: "Shape",
    value: "round",
    options: [{
      label: "Round",
      value: "round"
    }, {
      label: "Square",
      value: "square"
    }]
  },
  speed: {
    type: "number",
    label: "Speed",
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
function Scene() {
  const SCENE_PARAMS = useSceneParams();
  const frame = useCurrentFrame();
  const {
    width,
    height,
    fps,
    durationInFrames
  } = useVideoConfig();
  const pointer = usePointer();
  const press = usePress();
  const P = SCENE_PARAMS;
  const minDim = Math.min(width, height);
  const u = minDim / 1080 * P.size.value;
  const cx = width / 2;
  const cy = height / 2;
  const font = P.fontFamily.value + ", system-ui, sans-serif";
  const cycles = Math.max(1, Math.round(P.cycles.value));
  const t = frame / durationInFrames * cycles % 1;
  const clamp01 = function (v) {
    return Math.min(1, Math.max(0, v));
  };
  const lerp = function (a, b, k) {
    return a + (b - a) * k;
  };
  const ease = function (v) {
    const x = clamp01(v);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const hexA = function (hex, a) {
    const h = String(hex).replace("#", "");
    const f = h.length === 3 ? h.split("").map(function (c) {
      return c + c;
    }).join("") : h.slice(0, 6);
    const n = parseInt(f, 16);
    return "rgba(" + (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + a + ")";
  };
  const mix = function (a, b, k) {
    const pa = String(a).replace("#", ""),
      pb = String(b).replace("#", "");
    const ca = [0, 2, 4].map(function (i) {
      return parseInt(pa.slice(i, i + 2), 16);
    });
    const cb = [0, 2, 4].map(function (i) {
      return parseInt(pb.slice(i, i + 2), 16);
    });
    return "rgb(" + ca.map(function (v, i) {
      return Math.round(v + (cb[i] - v) * clamp01(k));
    }).join(",") + ")";
  };
  const rnd = function (seed) {
    return random("el-" + seed);
  };
  // Live pointer, eased (exports see the rest value: not over the canvas)
  const S = React.useRef({
    x: 0.5,
    y: 0.5,
    a: 0,
    h: 0,
    p: 0
  }).current;
  S.x += (pointer.x - S.x) * 0.25;
  S.y += (pointer.y - S.y) * 0.25;
  S.a += ((pointer.inside ? 1 : 0) - S.a) * 0.2;
  const demoHover = function () {
    return ease((t - 0.12) / 0.14) * (1 - ease((t - 0.62) / 0.14));
  };
  const hoverOf = function (x0, y0, x1, y1) {
    const px = pointer.x * width,
      py = pointer.y * height;
    const over = pointer.inside && px >= x0 && px <= x1 && py >= y0 && py <= y1 ? 1 : 0;
    S.h += (over - S.h) * 0.18;
    return Math.max(demoHover(), S.h);
  };
  const aim = function (dx, dy) {
    return {
      x: lerp(dx, S.x * width, S.a),
      y: lerp(dy, S.y * height, S.a)
    };
  };
  const pressOf = function () {
    S.p += ((press && press.down ? 1 : 0) - S.p) * 0.35;
    const d = Math.sin(Math.PI * clamp01((t - 0.36) / 0.14));
    return Math.max(d, S.p);
  };
  const CL = durationInFrames / cycles / fps;
  const rgbOf = function (c) {
    const s = String(c);
    if (s.indexOf("rgb") === 0) return s.replace(/[^0-9.,]/g, "").split(",").slice(0, 3).map(Number);
    const h = s.replace("#", "");
    const f = h.length === 3 ? h.split("").map(function (q) {
      return q + q;
    }).join("") : h.slice(0, 6);
    const n = parseInt(f, 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  };
  const mx = function (a, b, k) {
    const A = rgbOf(a),
      B = rgbOf(b),
      q = clamp01(k);
    return "rgb(" + Math.round(A[0] + (B[0] - A[0]) * q) + "," + Math.round(A[1] + (B[1] - A[1]) * q) + "," + Math.round(A[2] + (B[2] - A[2]) * q) + ")";
  };
  const ha = function (c, a) {
    const A = rgbOf(c);
    return "rgba(" + A[0] + "," + A[1] + "," + A[2] + "," + clamp01(a) + ")";
  };
  const T = t * CL;
  const at = function (a, d) {
    return clamp01((T - a) / d);
  };
  const eo = function (x) {
    const v = clamp01(x);
    return 1 - Math.pow(1 - v, 3);
  };
  const eo5 = function (x) {
    const v = clamp01(x);
    return 1 - Math.pow(1 - v, 5);
  };
  const ei = function (x) {
    const v = clamp01(x);
    return v * v * v;
  };
  const bk = function (x, s) {
    const v = clamp01(x),
      c = s === undefined ? 1.7 : s;
    return 1 + (c + 1) * Math.pow(v - 1, 3) + c * Math.pow(v - 1, 2);
  };
  const spr = function (x, b) {
    const v = clamp01(x);
    if (v >= 1) return 1;
    const z = Math.min(0.98, Math.max(0.18, 1 - (b === undefined ? 0.3 : b)));
    const w = 6.5 / z,
      wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * v) * (Math.cos(wd * v) + z * w / wd * Math.sin(wd * v));
  };
  const tl = function (init, evs, dur, fn) {
    const f = fn || eo5;
    let v = init,
      prev = init;
    for (let i = 0; i < evs.length; i++) {
      v += (evs[i][1] - prev) * f((T - evs[i][0]) / dur);
      prev = evs[i][1];
    }
    return v;
  };
  const lastEv = function (times) {
    let r = -99;
    for (let i = 0; i < times.length; i++) if (times[i] <= T) r = Math.max(r, times[i]);
    return r;
  };
  const live = S.a;
  S.v = S.v || {};
  S.f = S.f || {};
  S.c = S.c || {};
  const lv = function (key, target, k, d) {
    let s = S.v[key];
    if (!s) {
      s = {
        x: target,
        v: 0
      };
      S.v[key] = s;
    }
    s.v = (s.v + (target - s.x) * (k || 0.16)) * (d || 0.72);
    s.x += s.v;
    return s.x;
  };
  const L = function (demo, lval) {
    return demo + (lval - demo) * live;
  };
  const curAt = function (keys, tm) {
    const TT = tm === undefined ? T : tm;
    if (TT <= keys[0][0]) return {
      x: keys[0][1],
      y: keys[0][2]
    };
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i],
        b = keys[i + 1];
      if (TT < b[0]) {
        const k = ease((TT - a[0]) / Math.max(0.001, b[0] - a[0]));
        return {
          x: lerp(a[1], b[1], k),
          y: lerp(a[2], b[2], k)
        };
      }
    }
    const z = keys[keys.length - 1];
    return {
      x: z[1],
      y: z[2]
    };
  };
  const clickAt = function (times, w) {
    let d = 0;
    for (let i = 0; i < times.length; i++) d = Math.max(d, 1 - Math.abs(T - times[i]) / (w || 0.12));
    return clamp01(d);
  };
  const soft = function (p, x0, y0, x1, y1, f) {
    const dx = Math.max(x0 - p.x, 0, p.x - x1),
      dy = Math.max(y0 - p.y, 0, p.y - y1);
    return clamp01(1 - Math.hypot(dx, dy) / (f || 14 * u));
  };
  const inR = function (p, x0, y0, x1, y1) {
    return p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
  };
  const tapped = function (key, x0, y0, x1, y1) {
    const n = press ? press.count : 0;
    const last = S.c[key];
    S.c[key] = n;
    if (last === undefined || n === last || !pointer.inside) return false;
    const px = press.x * width,
      py = press.y * height;
    return px >= x0 && px <= x1 && py >= y0 && py <= y1;
  };
  const held = !!(press && press.down) && pointer.inside;
  const LP = {
    x: S.x * width,
    y: S.y * height
  };
  const LH = function (x0, y0, x1, y1, f) {
    return live * soft(LP, x0, y0, x1, y1, f || 60 * u);
  };
  const CURSOR = function (p, down, col) {
    if (live > 0.98) return null;
    return /*#__PURE__*/React.createElement("div", {
      style: {
        position: "absolute",
        left: 0,
        top: 0,
        opacity: 1 - live
      }
    }, kit.cursor([[p.x, p.y]], 1, {
      size: 44 * u,
      color: col || "#15161a",
      down: down
    }));
  };
  const tw = function (str, fs, wgt) {
    const f = kit.fitText(String(str) || " ", 1000, {
      weight: wgt || 500,
      family: P.fontFamily.value,
      max: 1000000,
      min: 0.0001
    });
    return 1.1 * 1000 * fs / f;
  };
  const fr = function (x) {
    return x - Math.floor(x);
  };
  const CB = function (x1, y1, x2, y2) {
    return function (x) {
      const v = clamp01(x);
      if (v <= 0 || v >= 1) return v;
      let lo = 0,
        hi = 1,
        s = v;
      for (let i = 0; i < 24; i++) {
        s = (lo + hi) / 2;
        const xs = 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s;
        if (xs < v) lo = s;else hi = s;
      }
      return 3 * (1 - s) * (1 - s) * s * y1 + 3 * (1 - s) * s * s * y2 + s * s * s;
    };
  };
  const EASE = CB(0.25, 0.1, 0.25, 1),
    EIO = CB(0.42, 0, 0.58, 1),
    EIN = CB(0.42, 0, 1, 1),
    EOUT = CB(0, 0, 0.58, 1);
  const KF = function (p, stops, fn) {
    const x = fr(p);
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i],
        b = stops[i + 1];
      if (x <= b[0]) {
        const k = b[0] > a[0] ? (x - a[0]) / (b[0] - a[0]) : 1;
        const f = Array.isArray(fn) ? fn[i] : fn || EASE;
        return a[1] + (b[1] - a[1]) * f(k);
      }
    }
    return stops[stops.length - 1][1];
  };
  const bump = function (x, r, f) {
    const a = r || 0.25,
      b = f || 0.5;
    return x < a ? eo(x / a) : 1 - ease((x - a) / b);
  };
  const per = function (base) {
    return Math.max(1, Math.round(CL * (P.speed ? P.speed.value : 1) / base));
  };
  const wob = function (i, salt) {
    return rnd("w" + i + "-" + (salt || 0)) * 2 - 1;
  };
  const BLUR = function (ink, k, r) {
    const q = clamp01(k);
    return {
      color: ha(ink, 1 - 0.82 * q),
      textShadow: q > 0.01 ? "0 0 " + (r || 14 * u) * q + "px " + ha(ink, 0.7 * q) : "none"
    };
  };
  const keys = function (str, t0, base, seed) {
    const s = String(str),
      out = [];
    let tm = t0;
    for (let i = 0; i < s.length; i++) {
      out.push(tm);
      const ch = s.charAt(i),
        nx = s.charAt(i + 1);
      let g = base * (0.55 + 0.9 * rnd((seed || "k") + i));
      if (ch === " " || nx === " ") g *= 1.35;
      if (ch === "@" || ch === "." || ch === ",") g *= 1.6;
      if (rnd((seed || "k") + "p" + i) > 0.9) g += base * 2.2;
      tm += g;
    }
    return out;
  };
  const typed = function (ks) {
    let n = 0;
    for (let i = 0; i < ks.length; i++) if (ks[i] <= T) n = i + 1;
    return n;
  };
  const CARET = function (h, col, lastKey, show) {
    const since = T - lastKey;
    const blink = since < 0.45 ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * 2 * (since - 0.45) / 1.05);
    const a = (show === undefined ? 1 : show) * clamp01(blink * 1.6 - 0.3);
    return /*#__PURE__*/React.createElement("span", {
      style: {
        display: "inline-block",
        width: Math.max(2, 3 * u),
        height: h,
        marginLeft: 2 * u,
        borderRadius: 2 * u,
        backgroundColor: col,
        opacity: a,
        verticalAlign: "middle"
      }
    });
  };
  const WRAP = function (text, fs, wgt, maxW) {
    const sp = Math.max(fs * 0.2, tw("a a", fs, wgt) - tw("aa", fs, wgt));
    const lines = [];
    let cur = [],
      x = 0;
    String(text).split(/\s+/).filter(Boolean).forEach(function (w) {
      const ww = tw(w, fs, wgt);
      if (cur.length && x + ww > maxW) {
        lines.push({
          words: cur,
          w: x - sp
        });
        cur = [];
        x = 0;
      }
      cur.push({
        text: w,
        x: x,
        w: ww
      });
      x += ww + sp;
    });
    if (cur.length) lines.push({
      words: cur,
      w: x - sp
    });
    return {
      lines: lines,
      sp: sp
    };
  };
  const expo = function (x) {
    const v = clamp01(x);
    return v >= 1 ? 1 : 1 - Math.pow(2, -10 * v);
  };
  const K = 5.8 * u * 0.8;
  const ph = t * per(1);
  const up = CB(0.25, 0.6, 0.4, 1),
    down = CB(0.6, 0, 0.75, 0.4);
  const r = P.shape.value === "square" ? 2 : 4.5;
  const dots = [];
  for (let i = 0; i < 3; i++) {
    const p = ph - i * 0.14;
    const ty = KF(p, [[0, 0], [0.45, -9], [1, 0]], [up, down]);
    const sx = KF(p, [[0, 1.1], [0.45, 1], [1, 1.1]], [up, down]);
    const sy = KF(p, [[0, 0.9], [0.45, 1], [1, 0.9]], [up, down]);
    const x = -21.5 + i * 17 + 4.5;
    dots.push(/*#__PURE__*/React.createElement("g", {
      key: i,
      transform: "translate(" + x + " " + (4 + ty) + ") scale(" + sx + " " + sy + ")"
    }, /*#__PURE__*/React.createElement("rect", {
      x: -4.5,
      y: -9,
      width: 9,
      height: 9,
      rx: r,
      fill: P.inkColor.value
    })));
  }
  return /*#__PURE__*/React.createElement(AbsoluteFill, {
    style: {
      backgroundColor: P.backgroundColor.value,
      fontFamily: font
    }
  }, /*#__PURE__*/React.createElement("svg", {
    width: width,
    height: height,
    style: {
      position: "absolute",
      left: 0,
      top: 0
    }
  }, /*#__PURE__*/React.createElement("g", {
    transform: "translate(" + cx + " " + cy + ") scale(" + K + ")"
  }, dots)));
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
export function BounceLoaderCopyImpl({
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
