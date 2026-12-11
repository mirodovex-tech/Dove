"use client";
import * as React from "react";
import { Film, type FilmConfig } from "./src/lib/video/film";
import { SceneHost, SCENE_SYMBOLS, LEGACY_SYMBOLS, SCENE_TRANSITION_SYMBOLS, SCENE_KEYFRAME_SYMBOLS, type CompiledScene } from "./src/lib/video/scene";
import { kit } from "../swishy-motion/kit";

// Each installed scene has its own component map: multiple installs never compete
// for the runtime's global lazy-library registration.
export function compiledScene(js: string, library: Record<string, unknown>): CompiledScene {
  const names = [...SCENE_SYMBOLS, ...LEGACY_SYMBOLS, ...SCENE_TRANSITION_SYMBOLS, ...SCENE_KEYFRAME_SYMBOLS];
  const entries = Object.keys(library);
  const fn = new Function(...names, ...entries, "return (function(){" + js + "\n;return {Scene, params: typeof SCENE_PARAMS === 'undefined' ? null : SCENE_PARAMS};})();");
  return { params: null, library: entries.length > 0, run: values => fn(...names.map(n => values[n]), ...entries.map(n => library[n])) };
}

export interface ScenePlayerProps {
  className?: string;
  style?: React.CSSProperties;
  fit?: 'contain' | 'fill';
  autoplay?: boolean;
  loop?: boolean;
  params?: Record<string, string | number | boolean>;
}

export function ScenePlayer({ compiled, config, font, className, style, fit = 'contain', autoplay = true, loop = true, params = {} }: ScenePlayerProps & { compiled: CompiledScene; config: FilmConfig; font: string }) {
  const host = React.useRef<HTMLDivElement>(null);
  const [frame, setFrame] = React.useState(0);
  const [size, setSize] = React.useState({ width: config.width, height: config.height });
  const [playing, setPlaying] = React.useState(false);
  const [pointer, setPointer] = React.useState({ x: 0.5, y: 0.5, inside: false });
  React.useEffect(() => {
    const el = host.current;
    if (!el) return;
    const resize = () => {
      const width = el.clientWidth, height = el.clientHeight;
      if (width > 0 && height > 0) setSize(previous => previous.width === width && previous.height === height ? previous : { width, height });
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(el);
    return () => ro.disconnect();
  }, [config.width, config.height]);
  React.useEffect(() => {
    setFrame(0);
    setPlaying(false);
    if (!autoplay || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let id = 0, elapsed = 0, start: number | null = null, finished = false;
    const tick = (now: number) => {
      if (document.hidden) { pause(); return; }
      const f = Math.floor((elapsed + (start === null ? 0 : Math.max(0, now - start))) * config.fps / 1000);
      setFrame(loop ? f % config.durationInFrames : Math.min(f, config.durationInFrames - 1));
      finished = !loop && f >= config.durationInFrames - 1;
      if (!finished) id = requestAnimationFrame(tick);
      else setPlaying(false);
    };
    const pause = () => {
      if (start !== null) elapsed += Math.max(0, performance.now() - start);
      start = null; cancelAnimationFrame(id); setPlaying(false);
    };
    const resume = () => {
      if (document.hidden || finished || start !== null) return;
      start = performance.now(); setPlaying(true); id = requestAnimationFrame(tick);
    };
    const visibility = () => { if (document.hidden) pause(); else resume(); };
    document.addEventListener('visibilitychange', visibility);
    resume();
    return () => { cancelAnimationFrame(id); document.removeEventListener('visibilitychange', visibility); };
  }, [autoplay, loop, config.fps, config.durationInFrames]);
  const adjusted = React.useMemo<CompiledScene>(() => ({ ...compiled, run(values) {
    const module = compiled.run(values);
    if (module.params) for (const [key, value] of Object.entries(params)) if (module.params[key]) module.params[key].value = value;
    return module;
  }}), [compiled, params]);
  const width = fit === 'fill' ? size.width : config.width;
  const height = fit === 'fill' ? size.height : config.height;
  const scale = fit === 'fill' ? 1 : Math.min(size.width / width, size.height / height);
  const overrides = React.useMemo(() => ({ getInputProps: () => ({ transparent: false, stage: 'preview', aspectRatio: width === height ? 'square' : width > height ? 'landscape' : 'portrait' }) }), [width, height]);
  return <div ref={host} className={className} style={{ position: 'relative', width: '100%', aspectRatio: config.width + '/' + config.height, overflow: 'hidden', ...style }}>
    <div style={{ position: 'absolute', left: (size.width - width * scale) / 2, top: (size.height - height * scale) / 2, width, height, transform: 'scale(' + scale + ')', transformOrigin: 'top left' }}
      onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); if (r.width > 0 && r.height > 0) setPointer({ x: Math.max(0, Math.min(1, (e.clientX-r.left)/r.width)), y: Math.max(0, Math.min(1, (e.clientY-r.top)/r.height)), inside: true }); }}
      onPointerLeave={() => setPointer({ x: 0.5, y: 0.5, inside: false })}>
      <Film {...config} width={width} height={height} frame={frame} scale={scale} pointer={pointer} playing={playing} muted>
        <SceneHost compiled={adjusted} kit={kit} font={font} overrides={overrides} />
      </Film>
    </div>
  </div>;
}
