// Word Reveal Headline (Copy): made with Swishy (https://swishy.ai/templates/word-reveal-headline-copy)
// Generated scene implementation (plain JS). Edit params through the props of word-reveal-headline-copy.tsx.
import * as React from "react";
import { AbsoluteFill, Easing, SwishyPlayer, interpolate, interpolateColors, spring, useCurrentFrame, useGoogleFonts, usePointer, useVideoConfig } from "@/lib/swishy-motion";

/** Param definitions from the Swishy scene; values are the defaults */
const PARAM_DEFS = {
  fontFamily: {
    type: 'font',
    label: 'Font',
    value: 'Inter'
  },
  showNav: {
    type: 'boolean',
    label: 'Show Nav',
    value: true
  },
  brandName: {
    type: 'text',
    label: 'Brand',
    value: 'Dove'
  },
  navLinks: {
    type: 'text',
    label: 'Nav Links',
    value: 'Product, Templates, Pricing, Docs'
  },
  navCta: {
    type: 'text',
    label: 'Nav Button',
    value: 'Sign in'
  },
  headline: {
    type: 'text',
    label: 'Headline',
    value: 'get ur life straight and work easire with dove'
  },
  keyword: {
    type: 'text',
    label: 'Keyword (word or phrase)',
    value: 'dove'
  },
  highlightStyle: {
    type: 'select',
    label: 'Highlight',
    value: 'marker',
    options: [{
      label: 'Marker',
      value: 'marker'
    }, {
      label: 'Underline',
      value: 'underline'
    }, {
      label: 'Colour',
      value: 'color'
    }]
  },
  subhead: {
    type: 'text',
    label: 'Subhead',
    value: 'Plan your day, stay on top of what matters, and give every task a place to land.'
  },
  ctaLabel: {
    type: 'text',
    label: 'Button',
    value: 'Get started'
  },
  secondaryLabel: {
    type: 'text',
    label: 'Link',
    value: 'See how it works'
  },
  backgroundColor: {
    type: 'color',
    label: 'Background',
    value: '#f5f3ee'
  },
  textColor: {
    type: 'color',
    label: 'Text',
    value: '#121212'
  },
  accentColor: {
    type: 'color',
    label: 'Highlight Colour',
    value: '#d9ff45'
  },
  mutedColor: {
    type: 'color',
    label: 'Muted',
    value: '#6b6a66'
  },
  ctaColor: {
    type: 'color',
    label: 'Button Colour',
    value: '#121212'
  },
  ctaTextColor: {
    type: 'color',
    label: 'Button Text',
    value: '#ffffff'
  },
  headlineSize: {
    type: 'number',
    label: 'Headline Size',
    value: 1,
    min: 0.6,
    max: 1.5,
    step: 0.05
  },
  stagger: {
    type: 'number',
    label: 'Stagger',
    value: 1,
    min: 0.3,
    max: 2.5,
    step: 0.1
  },
  scale: {
    type: 'number',
    label: 'Scale',
    value: 1,
    min: 0.5,
    max: 2,
    step: 0.05
  },
  animationSpeed: {
    type: 'number',
    label: 'Speed',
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
// Concept: a product promise unfolds word by word, with its key idea swept into focus.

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
  const P = SCENE_PARAMS;
  const minDim = Math.min(width, height);
  const font = P.fontFamily.value + ', system-ui, sans-serif';
  const dur = durationInFrames;
  const local = frame * P.animationSpeed.value;
  const clamp = {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  };
  function hexA(hex, a) {
    const h = String(hex).replace('#', '');
    const full = h.length === 3 ? h.split('').map(function (c) {
      return c + c;
    }).join('') : h.slice(0, 6);
    const n = parseInt(full, 16);
    if (full.length !== 6 || !isFinite(n)) return hex;
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  const follow = React.useRef(null);
  if (!follow.current) follow.current = {
    x: 0.5,
    y: 0.5,
    a: 0
  };
  const ease = follow.current;
  ease.x += (pointer.x - ease.x) * 0.08;
  ease.y += (pointer.y - ease.y) * 0.08;
  ease.a += ((pointer.inside ? 1 : 0) - ease.a) * 0.06;
  const exitStart = dur * 0.85;
  function exitAt(delay) {
    return interpolate(frame, [exitStart + delay, exitStart + delay + dur * 0.05], [0, 1], {
      ...clamp,
      easing: Easing.in(Easing.cubic)
    });
  }
  function enter(delay, config) {
    return spring({
      frame: local - delay,
      fps: fps,
      config: config || {
        damping: 20,
        stiffness: 140
      }
    });
  }
  const portrait = width < height * 0.9;
  const headSize = minDim * (portrait ? 0.1 : 0.088) * P.headlineSize.value * P.scale.value;
  const words = String(P.headline.value).split(' ').filter(function (w) {
    return w.length > 0;
  });
  function cleanWord(w) {
    return String(w).toLowerCase().replace(/[^a-z0-9-]/g, '');
  }
  const keyWords = String(P.keyword.value).split(' ').map(cleanWord).filter(function (w) {
    return w.length > 0;
  });
  let keyFrom = -1;
  for (let s = 0; keyWords.length > 0 && s + keyWords.length <= words.length && keyFrom < 0; s++) {
    let ok = true;
    for (let j = 0; j < keyWords.length; j++) if (cleanWord(words[s + j]) !== keyWords[j]) ok = false;
    if (ok) keyFrom = s;
  }
  const keyTo = keyFrom < 0 ? -1 : keyFrom + keyWords.length - 1;
  const style = P.highlightStyle.value;
  const stagger0 = 3.2 * P.stagger.value;
  const naturalEnd = 12 + (words.length - 1) * stagger0 + 8 + 14 + 25;
  const tl = Math.min(1, (exitStart * P.animationSpeed.value - 6) / naturalEnd);
  const stagger = stagger0 * tl;
  const wordStart = 12 * tl;
  const lastWordAt = wordStart + (words.length - 1) * stagger;
  const sweepFrom = lastWordAt + 10 * tl;
  const sweepTo = lastWordAt + 26 * tl;
  const shimmerT = frame % 90 / 90 * 1.8 - 0.4;
  const wordEls = words.map(function (word, i) {
    const isKey = keyFrom >= 0 && i >= keyFrom && i <= keyTo;
    const first = i === keyFrom;
    const last = i === keyTo;
    const rise = enter(wordStart + i * stagger, {
      damping: 18,
      stiffness: 120
    });
    const out = exitAt(i * 0.9);
    const y = (1 - rise) * 110 - out * 110;
    const sweepAll = interpolate(local, [sweepFrom, sweepTo], [0, 1], {
      ...clamp,
      easing: Easing.inOut(Easing.cubic)
    });
    const parts = Math.max(1, keyTo - keyFrom + 1);
    const sweep = isKey ? Math.max(0, Math.min(1, sweepAll * parts - (i - keyFrom))) * (1 - out) : 0;
    const keyColor = isKey && style === 'color' ? interpolateColors(sweep, [0, 1], [P.textColor.value, P.accentColor.value]) : P.textColor.value;
    const s0 = Math.max(0, Math.min(100, (shimmerT - 0.18) * 100));
    const s1 = Math.max(0, Math.min(100, shimmerT * 100));
    const s2 = Math.max(0, Math.min(100, (shimmerT + 0.18) * 100));
    const shine = hexA(P.ctaTextColor.value, 0.55);
    const fill = sweep >= 1 ? 'linear-gradient(100deg, ' + P.accentColor.value + ' ' + s0 + '%, ' + shine + ' ' + s1 + '%, ' + P.accentColor.value + ' ' + s2 + '%), ' + P.accentColor.value : P.accentColor.value;
    const padL = isKey && first ? 0.08 : 0;
    const padR = isKey ? last ? 0.08 : 0.24 : 0;
    return /*#__PURE__*/React.createElement("div", {
      key: i,
      style: {
        position: 'relative',
        overflow: 'hidden',
        padding: '0 ' + padR + 'em 0.12em ' + padL + 'em',
        margin: '0 ' + -padR + 'em 0 ' + -padL + 'em'
      }
    }, isKey && style === 'marker' ? /*#__PURE__*/React.createElement("div", {
      style: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: '0.14em',
        bottom: '0.1em',
        borderRadius: (first ? '0.12em ' : '0 ') + (last ? '0.12em 0.12em ' : '0 0 ') + (first ? '0.12em' : '0'),
        background: fill,
        transform: 'scaleX(' + sweep + ')',
        transformOrigin: 'left center'
      }
    }) : null, isKey && style === 'underline' ? /*#__PURE__*/React.createElement("div", {
      style: {
        position: 'absolute',
        left: first ? '0.08em' : 0,
        right: last ? '0.08em' : 0,
        bottom: '0.06em',
        height: '0.08em',
        borderRadius: '0.08em',
        background: fill,
        transform: 'scaleX(' + sweep + ')',
        transformOrigin: 'left center'
      }
    }) : null, /*#__PURE__*/React.createElement("div", {
      style: {
        position: 'relative',
        transform: 'translateY(' + y + '%)',
        color: keyColor
      }
    }, word));
  });
  const afterWords = lastWordAt + 8 * tl;
  const subIn = enter(afterWords + 6 * tl);
  const subOut = exitAt(dur * 0.02);
  const ctaIn = enter(afterWords + 14 * tl, {
    damping: 15,
    stiffness: 150
  });
  const nudgePh = frame % 90 / 90;
  const nudge = (nudgePh < 0.22 ? Math.sin(nudgePh / 0.22 * Math.PI) : 0) * Math.min(1, ctaIn);
  const ctaOut = exitAt(dur * 0.03);
  const navIn = enter(0, {
    damping: 22,
    stiffness: 100
  });
  const navOut = exitAt(dur * 0.045);
  const navVis = navIn * (1 - navOut);
  const links = String(P.navLinks.value).split(',').map(function (s) {
    return s.trim();
  }).filter(function (s) {
    return s.length > 0;
  });
  const drift = frame / dur * Math.PI * 2;
  const glowX = width * (0.5 + 0.06 * Math.sin(drift) * (1 - ease.a) + (ease.x - 0.5) * 0.5 * ease.a);
  const glowY = height * (0.42 + 0.04 * Math.sin(drift * 2 + 1) * (1 - ease.a) + (ease.y - 0.5) * 0.4 * ease.a);
  const parX = (ease.x - 0.5) * ease.a * minDim * 0.03;
  const parY = (ease.y - 0.5) * ease.a * minDim * 0.02;
  const pad = minDim * 0.06;
  const navSize = minDim * 0.019;
  const subSize = minDim * (portrait ? 0.03 : 0.026);
  const ctaSize = minDim * (portrait ? 0.028 : 0.022);
  return /*#__PURE__*/React.createElement(AbsoluteFill, {
    style: {
      backgroundColor: P.backgroundColor.value,
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement("svg", {
    width: width,
    height: height,
    viewBox: '0 0 ' + width + ' ' + height,
    style: {
      position: 'absolute',
      left: 0,
      top: 0
    }
  }, /*#__PURE__*/React.createElement("defs", null, /*#__PURE__*/React.createElement("radialGradient", {
    id: "wrvh-glow"
  }, /*#__PURE__*/React.createElement("stop", {
    offset: "0%",
    stopColor: P.accentColor.value,
    stopOpacity: 0.35
  }), /*#__PURE__*/React.createElement("stop", {
    offset: "60%",
    stopColor: P.accentColor.value,
    stopOpacity: 0.1
  }), /*#__PURE__*/React.createElement("stop", {
    offset: "100%",
    stopColor: P.accentColor.value,
    stopOpacity: 0
  }))), /*#__PURE__*/React.createElement("ellipse", {
    cx: glowX,
    cy: glowY,
    rx: Math.min(width * 0.45, minDim * 0.85),
    ry: minDim * 0.42,
    fill: "url(#wrvh-glow)",
    opacity: 0.7 * navVis
  }), /*#__PURE__*/React.createElement("line", {
    x1: pad,
    y1: height - pad * 0.9,
    x2: width - pad,
    y2: height - pad * 0.9,
    stroke: hexA(P.textColor.value, 0.08),
    strokeWidth: 1
  })), P.showNav.value ? /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'absolute',
      left: pad,
      right: pad,
      top: pad * 0.6,
      height: navSize * 3,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      fontFamily: font,
      fontSize: navSize,
      color: P.textColor.value,
      opacity: navVis,
      transform: 'translateY(' + (1 - navIn) * -navSize * 1.5 + 'px)'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: navSize * 0.6,
      fontWeight: 600,
      fontSize: navSize * 1.15,
      letterSpacing: '-0.02em'
    }
  }, /*#__PURE__*/React.createElement("svg", {
    width: navSize * 1.5,
    height: navSize * 1.5,
    viewBox: "0 0 24 24"
  }, /*#__PURE__*/React.createElement("rect", {
    x: "2",
    y: "2",
    width: "14",
    height: "14",
    rx: "4",
    fill: P.textColor.value
  }), /*#__PURE__*/React.createElement("rect", {
    x: "8",
    y: "8",
    width: "14",
    height: "14",
    rx: "4",
    fill: P.accentColor.value,
    stroke: P.backgroundColor.value,
    strokeWidth: "1.5"
  })), /*#__PURE__*/React.createElement("div", null, P.brandName.value)), !portrait ? /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: navSize * 2.2,
      color: hexA(P.textColor.value, 0.7),
      fontWeight: 500
    }
  }, links.map(function (l, i) {
    return /*#__PURE__*/React.createElement("div", {
      key: i
    }, l);
  })) : null, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: navSize * 0.55 + 'px ' + navSize * 1.1 + 'px',
      borderRadius: navSize * 2,
      border: '1px solid ' + hexA(P.textColor.value, 0.18),
      fontWeight: 500
    }
  }, P.navCta.value)) : null, /*#__PURE__*/React.createElement(AbsoluteFill, {
    style: {
      alignItems: 'center',
      justifyContent: 'center',
      padding: pad
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      textAlign: 'center',
      marginTop: minDim * 0.04,
      transform: 'translate(' + parX + 'px,' + parY + 'px)'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexWrap: 'wrap',
      justifyContent: 'center',
      columnGap: '0.24em',
      maxWidth: Math.min(width - pad * 2, headSize * (portrait ? 8 : 11.5)),
      fontFamily: font,
      fontSize: headSize,
      fontWeight: 600,
      lineHeight: 1.0,
      letterSpacing: '-0.045em'
    }
  }, wordEls), P.subhead.value ? /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: font,
      fontSize: subSize,
      lineHeight: 1.5,
      color: P.mutedColor.value,
      maxWidth: Math.min(width - pad * 2, minDim * 0.85),
      marginTop: minDim * 0.03,
      textWrap: 'balance',
      opacity: subIn * (1 - subOut),
      transform: 'translateY(' + ((1 - subIn) * subSize * 0.8 - subOut * subSize) + 'px)'
    }
  }, P.subhead.value) : null, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: ctaSize * 1.4,
      marginTop: minDim * 0.045,
      opacity: Math.min(1, ctaIn) * (1 - ctaOut),
      transform: 'translateY(' + ((1 - ctaIn) * ctaSize - ctaOut * ctaSize * 1.5) + 'px) scale(' + (0.94 + 0.06 * ctaIn) + ')'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: ctaSize * 0.6,
      padding: ctaSize * 0.85 + 'px ' + ctaSize * 1.5 + 'px',
      borderRadius: ctaSize * 3,
      background: P.ctaColor.value,
      color: P.ctaTextColor.value,
      fontFamily: font,
      fontSize: ctaSize,
      fontWeight: 600,
      boxShadow: '0 ' + ctaSize * 0.5 + 'px ' + ctaSize * 1.4 + 'px ' + hexA(P.ctaColor.value, 0.22)
    }
  }, /*#__PURE__*/React.createElement("div", null, P.ctaLabel.value), /*#__PURE__*/React.createElement("svg", {
    width: ctaSize * 0.9,
    height: ctaSize * 0.9,
    viewBox: "0 0 24 24",
    style: {
      transform: 'translateX(' + nudge * ctaSize * 0.28 + 'px)'
    }
  }, /*#__PURE__*/React.createElement("path", {
    d: "M5 12 H19 M13 6 L19 12 L13 18",
    fill: "none",
    stroke: P.ctaTextColor.value,
    strokeWidth: "2.4",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }))), P.secondaryLabel.value ? /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: ctaSize * 0.5,
      fontFamily: font,
      fontSize: ctaSize,
      fontWeight: 500,
      color: P.textColor.value
    }
  }, /*#__PURE__*/React.createElement("svg", {
    width: ctaSize * 1.3,
    height: ctaSize * 1.3,
    viewBox: "0 0 24 24"
  }, /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "11",
    fill: "none",
    stroke: hexA(P.textColor.value, 0.25),
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M10 8 L16 12 L10 16 Z",
    fill: P.textColor.value
  })), /*#__PURE__*/React.createElement("div", null, P.secondaryLabel.value)) : null))));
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
export function WordRevealHeadlineCopyImpl({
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
