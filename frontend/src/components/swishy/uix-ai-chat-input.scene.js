// AI Chat Input: made with Swishy (https://swishy.ai/templates/uix-ai-chat-input)
// Generated scene implementation (plain JS). Edit params through the props of uix-ai-chat-input.tsx.
import * as React from "react";
import { AbsoluteFill, SwishyPlayer, kit, random, useCurrentFrame, useGoogleFonts, usePointer, usePress, useVideoConfig } from "@/lib/swishy-motion";

/** Param definitions from the Swishy scene; values are the defaults */
const PARAM_DEFS = {
  backgroundColor: {
    type: "color",
    label: "Background",
    value: "#f1f1f1"
  },
  placeholder: {
    type: "text",
    label: "Placeholder",
    value: "Ask anything…"
  },
  prompt: {
    type: "text",
    label: "Typed",
    value: "Plan three slow days in Porto"
  },
  models: {
    type: "text",
    label: "Models",
    value: "Nova 1, Nova 1 Mini, Nova 1 Pro"
  },
  bounce: {
    type: "number",
    label: "Bounce",
    value: 40,
    min: 0,
    max: 100,
    step: 1
  },
  attach: {
    type: "boolean",
    label: "Attach",
    value: true
  },
  pickModel: {
    type: "boolean",
    label: "Model menu",
    value: true
  },
  pickEffort: {
    type: "boolean",
    label: "Effort",
    value: true
  },
  inkColor: {
    type: "color",
    label: "Ink",
    value: "#17181a"
  },
  cardColor: {
    type: "color",
    label: "Box",
    value: "#ffffff"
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
  const erased = function (t0, rate) {
    return Math.max(0, Math.floor((T - t0) * (rate || 22)));
  };
  const shake = function (t0, amp) {
    const x = T - t0;
    if (x < 0 || x > 0.6) return 0;
    return amp * Math.sin(x * Math.PI * 2 * 7) * Math.exp(-x * 7);
  };
  const K = 3.1 * u;
  const ink = P.inkColor.value,
    card = P.cardColor.value;
  const mute = mx(card, ink, 0.52),
    faint = mx(card, ink, 0.32),
    wash = ha(ink, 0.06),
    line = ha(ink, 0.12);
  const MODELS = String(P.models.value).split(",").map(function (s) {
    return s.trim();
  }).filter(Boolean);
  const EFF = ["Low", "Medium", "High"];
  const lift = 1 + clamp01(P.bounce.value / 100) * 0.85;
  const POP = CB(0.24, lift, 0.38, 1),
    OUT = CB(0.22, 1, 0.36, 1);
  // the script
  const openT = 0.8,
    menuT = 1.6,
    pickT = 2.2,
    effT = [2.8, 3.3, 3.8];
  const ks = keys(P.prompt.value, 4.2, 0.06, "ac");
  const sendT = ks[ks.length - 1] + 0.45,
    closeT = sendT + 0.6;
  const now = T;
  const open = now >= openT && now < closeT;
  const ok = open ? POP((now - openT) / 0.42) : now >= closeT ? 1 - POP((now - closeT) / 0.42) : 0;
  const bw = lerp(240, 340, ok),
    bh = lerp(48, 116, ok);
  const x0 = cx - bw / 2 * K,
    y0 = cy - bh / 2 * K;
  const menuOn = now >= menuT && now < pickT;
  const menuK = menuOn ? OUT((now - menuT) / 0.16) : now >= pickT ? 1 - EASE((now - pickT) / 0.16) : 0;
  let effort = 1;
  effT.forEach(function (t2) {
    if (now >= t2) effort = (effort + 1) % 3;
  });
  const text = now >= ks[0] && now < sendT ? String(P.prompt.value).slice(0, typed(ks)) : "";
  const full = text.trim().length > 0;
  const fk = full ? EASE((now - ks[0]) / 0.16) : now >= sendT && now < sendT + 0.3 ? 1 - EASE((now - sendT) / 0.16) : 0;
  const upS = full ? OUT((now - ks[0]) / 0.22) : 1 - OUT((now - sendT) / 0.22);
  // tools, staggered
  const tools = [];
  let n = 0;
  const beat = function () {
    const i = n++;
    return open ? OUT((now - openT - i * 0.04) / 0.22) : now >= closeT ? 1 - EASE((now - closeT) / 0.16) : 0;
  };
  let tx = 8;
  const hot = function (x, w, times) {
    return times.some(function (q) {
      return now >= q - 0.35 && now < q + 0.25;
    }) ? 1 : 0;
  };
  if (P.attach.value) {
    const k = beat();
    tools.push(/*#__PURE__*/React.createElement("div", {
      key: "a",
      style: {
        position: "absolute",
        left: tx * K,
        top: (bh - 8 - 32) * K,
        width: 32 * K,
        height: 32 * K,
        borderRadius: 16 * K,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        opacity: k,
        transform: "translateY(" + (1 - k) * 6 * K + "px)"
      }
    }, /*#__PURE__*/React.createElement("svg", {
      width: 16 * K,
      height: 16 * K,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: mute,
      strokeWidth: 2,
      strokeLinecap: "round"
    }, /*#__PURE__*/React.createElement("path", {
      d: "M5 12 H19"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M12 5 V19"
    }))));
    tx += 36;
  }
  let modelX = tx;
  if (P.pickModel.value) {
    const k = beat(),
      mw = 24 + tw(MODELS[0] || "", 13, 500),
      h = hot(0, 0, [menuT, pickT]) || menuOn ? 1 : 0;
    tools.push(/*#__PURE__*/React.createElement("div", {
      key: "m",
      style: {
        position: "absolute",
        left: tx * K,
        top: (bh - 8 - 32) * K,
        height: 32 * K,
        padding: "0 " + 12 * K + "px",
        borderRadius: 16 * K,
        display: "flex",
        alignItems: "center",
        backgroundColor: h ? wash : "rgba(0,0,0,0)",
        color: h ? ink : mute,
        fontSize: 13 * K,
        fontWeight: 500,
        whiteSpace: "nowrap",
        opacity: k,
        transform: "translateY(" + (1 - k) * 6 * K + "px)"
      }
    }, MODELS[0]));
    tx += mw + 4;
  }
  let effX = tx;
  if (P.pickEffort.value) {
    const k = beat(),
      h = hot(0, 0, effT);
    tools.push(/*#__PURE__*/React.createElement("div", {
      key: "e",
      style: {
        position: "absolute",
        left: tx * K,
        top: (bh - 8 - 32) * K,
        height: 32 * K,
        padding: "0 " + 12 * K + "px",
        borderRadius: 16 * K,
        display: "flex",
        alignItems: "center",
        gap: 4 * K,
        backgroundColor: h ? wash : "rgba(0,0,0,0)",
        color: h ? ink : mute,
        fontSize: 13 * K,
        fontWeight: 500,
        whiteSpace: "nowrap",
        opacity: k,
        transform: "translateY(" + (1 - k) * 6 * K + "px)"
      }
    }, /*#__PURE__*/React.createElement("span", {
      style: {
        display: "inline-flex",
        alignItems: "flex-end",
        gap: 2 * K,
        height: 12 * K
      }
    }, [5, 8, 12].map(function (hh, b) {
      return /*#__PURE__*/React.createElement("span", {
        key: b,
        style: {
          width: 3 * K,
          height: hh * K,
          borderRadius: K,
          backgroundColor: b <= effort ? h ? ink : mute : faint
        }
      });
    })), EFF[effort]));
  }
  const lastKey = typed(ks) ? ks[typed(ks) - 1] : openT;
  const since = now - lastKey;
  const blink = since < 0.5 ? 1 : Math.floor((since - 0.5) / 0.53) % 2 ? 0 : 1;
  const fieldTop = 4 * ok;
  const cpK = [[0, cx + 220 * K, cy + 90 * K], [openT - 0.45, cx - 30 * K, cy + 4 * K], [openT + 0.3, cx - 28 * K, cy + 6 * K], [menuT - 0.4, cx + (-170 + modelX + 30) * K, cy + (58 - 8 - 16) * K], [menuT + 0.2, cx + (-170 + modelX + 32) * K, cy + (58 - 8 - 15) * K], [pickT - 0.3, cx + (-170 + modelX + 40) * K, cy + (58 - 8 - 32 - 8 - 4 - 3 * 32 + 16) * K], [pickT + 0.2, cx + (-170 + modelX + 41) * K, cy + (58 - 8 - 32 - 8 - 4 - 3 * 32 + 17) * K], [effT[0] - 0.35, cx + (-170 + effX + 30) * K, cy + (58 - 24) * K], [effT[2] + 0.3, cx + (-170 + effX + 31) * K, cy + (58 - 23) * K], [sendT - 0.5, cx + (170 - 24) * K, cy + (58 - 24) * K], [sendT + 0.2, cx + (170 - 23) * K, cy + (58 - 23) * K], [closeT - 0.25, cx + 220 * K, cy + 110 * K], [closeT + 0.1, cx + 215 * K, cy + 108 * K], [CL, cx + 220 * K, cy + 90 * K]];
  const cp = curAt(cpK);
  return /*#__PURE__*/React.createElement(AbsoluteFill, {
    style: {
      backgroundColor: P.backgroundColor.value,
      fontFamily: font
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      position: "absolute",
      left: x0,
      top: y0,
      width: bw * K,
      height: bh * K,
      borderRadius: 24 * K,
      backgroundColor: card,
      color: ink,
      overflow: ok > 0.98 ? "visible" : "hidden"
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      position: "absolute",
      left: 20 * K,
      top: fieldTop * K,
      height: 48 * K,
      display: "flex",
      alignItems: "center",
      fontSize: 14 * K,
      letterSpacing: "-0.01em",
      whiteSpace: "pre"
    }
  }, text ? /*#__PURE__*/React.createElement("span", null, text) : /*#__PURE__*/React.createElement("span", {
    style: {
      color: mute
    }
  }, P.placeholder.value), open && blink ? /*#__PURE__*/React.createElement("span", {
    style: {
      display: "inline-block",
      width: Math.max(1, 1.1 * K),
      height: 17 * K,
      marginLeft: text ? 0.5 * K : -tw(P.placeholder.value, 14, 400) * K,
      backgroundColor: ink
    }
  }) : null), tools, menuK > 0.01 ? /*#__PURE__*/React.createElement("div", {
    style: {
      position: "absolute",
      left: modelX * K,
      top: (bh - 8 - 32 - 8 - (8 + MODELS.length * 32)) * K,
      width: 160 * K,
      padding: 4 * K,
      boxSizing: "border-box",
      borderRadius: 14 * K,
      backgroundColor: card,
      boxShadow: "0 0 0 " + K + "px " + line,
      opacity: menuK,
      transformOrigin: "0 100%",
      transform: "scale(" + (0.96 + 0.04 * menuK) + ")"
    }
  }, MODELS.map(function (m, i) {
    return /*#__PURE__*/React.createElement("div", {
      key: i,
      style: {
        height: 32 * K,
        padding: "0 " + 8 * K + "px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        borderRadius: 10 * K,
        fontSize: 13 * K,
        color: i === 0 ? ink : mute,
        fontWeight: i === 0 ? 500 : 400,
        backgroundColor: i === 0 && now > pickT - 0.3 ? wash : "rgba(0,0,0,0)",
        whiteSpace: "nowrap"
      }
    }, m, i === 0 ? /*#__PURE__*/React.createElement("svg", {
      width: 14 * K,
      height: 14 * K,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: ink,
      strokeWidth: 2,
      strokeLinecap: "round",
      strokeLinejoin: "round"
    }, /*#__PURE__*/React.createElement("path", {
      d: "M20 6 L9 17 L4 12"
    })) : null);
  })) : null, /*#__PURE__*/React.createElement("div", {
    style: {
      position: "absolute",
      right: 8 * K,
      top: (bh - 8 - 32) * K,
      width: 32 * K,
      height: 32 * K,
      borderRadius: 16 * K,
      backgroundColor: mx(mx(card, ink, 0.06), ink, fk),
      transform: "scale(" + (1 - 0.04 * clickAt([sendT], 0.1)) + ")"
    }
  }, /*#__PURE__*/React.createElement("svg", {
    width: 16 * K,
    height: 16 * K,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: ink,
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    style: {
      position: "absolute",
      left: 8 * K,
      top: 8 * K,
      opacity: 1 - fk,
      transform: "scale(" + (1 - 0.4 * (1 - upS)) + ")"
    }
  }, /*#__PURE__*/React.createElement("path", {
    d: "M12 2 A3 3 0 0 0 9 5 V12 A3 3 0 0 0 15 12 V5 A3 3 0 0 0 12 2 Z"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M19 10 V12 A7 7 0 0 1 5 12 V10"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 19 V22"
  })), /*#__PURE__*/React.createElement("svg", {
    width: 16 * K,
    height: 16 * K,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: card,
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    style: {
      position: "absolute",
      left: 8 * K,
      top: 8 * K,
      opacity: fk,
      transform: "scale(" + (0.6 + 0.4 * upS) + ")"
    }
  }, /*#__PURE__*/React.createElement("path", {
    d: "M5 12 L12 5 L19 12"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 19 V5"
  })))), CURSOR(cp, clickAt([openT, menuT, pickT].concat(effT).concat([sendT, closeT]), 0.1)));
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
export function UixAiChatInputImpl({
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
    durationInFrames: 246,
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
