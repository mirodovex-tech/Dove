/**
 * DoveReaction — the 3D Dove, with all 111 animation clips and a scheduler.
 *
 * The GLB carries the whole gesture vocabulary from REACTIONS.md: arrival,
 * sleep, talking, twenty emotions, locomotion, dances, props, and the
 * phone-awareness set. This file is the runtime that makes it act.
 *
 * Why it is written this way
 * --------------------------
 * 1. ONE renderer, ONE model, pooled across every mount. Creating a WebGL
 *    context per component exhausts the browser's context budget after about
 *    16 mounts (and Android Chrome is worse). The renderer is module-level and
 *    is handed to whichever component is currently mounted.
 * 2. Assets are resolved against the document base URL, so the same build
 *    works at a subpath on the web and at the Capacitor app root.
 * 3. If anything fails — no WebGL, missing GLB, a parse error — it degrades to
 *    the SVG Dove. A broken 3D path must never leave the screen empty.
 * 4. Clips are driven by an AnimationMixer, not by hand-rolled keyframe math,
 *    so blending and looping are three's problem and not ours.
 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeLipSync } from './lipsync';

/* ------------------------------------------------------------------ types */

export type Dove3DMood =
  | 'idle'
  | 'encouraging'
  | 'focused'
  | 'celebratory'
  | 'inquisitive'
  | 'empathetic';

export type Dove3DSize = 'sm' | 'md' | 'lg' | 'hero';

const PX: Record<Dove3DSize, number> = { sm: 64, md: 104, lg: 150, hero: 232 };

/** Mood → the clip that loops while the user is not speaking. */
const MOOD_LOOP: Record<Dove3DMood, string> = {
  idle: 'idle',
  encouraging: 'idle_breathe',
  focused: 'think_blank',
  celebratory: 'dance_1',
  inquisitive: 'listen_tilt',
  empathetic: 'listen_nod',
};

/** Mood → the one-shot that plays when the mood *changes*. */
const MOOD_REACT: Partial<Record<Dove3DMood, string>> = {
  celebratory: 'hop_small',
  empathetic: 'nod_hello',
  inquisitive: 'look_up',
  encouraging: 'notice_you',
  focused: 'think_hmm',
};

const ASSET = 'dove/dove3d.glb';

/* ------------------------------------------------------- shared renderer */

let renderer: THREE.WebGLRenderer | null = null;
let rendererFailed = false;

function getRenderer(): THREE.WebGLRenderer | null {
  if (renderer) return renderer;
  if (rendererFailed) return null;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      powerPreference: 'low-power',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearAlpha(0);
    return renderer;
  } catch {
    // No WebGL (old device, hardened browser, headless). Fall back to SVG.
    rendererFailed = true;
    return null;
  }
}

/* --------------------------------------------------------------- the view */

export interface Dove3DHandle {
  /** Play a named clip once and return to the idle loop. */
  react: (clip: string) => void;
  /** Loop a named clip instead of the mood default. */
  loop: (clip: string | null) => void;
}

export function Dove3D({
  size = 'md',
  mood = 'idle',
  speaking = false,
  speechText = '',
  speakingKey = '',
  onReady,
  onFail,
  className = '',
  label,
}: {
  size?: Dove3DSize;
  mood?: Dove3DMood;
  speaking?: boolean;
  /** The line being spoken. Drives the jaw while `speaking` is true. */
  speechText?: string;
  speakingKey?: string;
  onReady?: (h: Dove3DHandle) => void;
  onFail?: () => void;
  className?: string;
  label?: string;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);
  const handleRef = useRef<Dove3DHandle | null>(null);
  // The jaw is found while the GLB loads but driven by a different
  // effect, so it has to live at component scope, not inside the loader.
  const jawRef = useRef<THREE.Bone | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const rend = getRenderer();
    if (!rend) {
      setFailed(true);
      onFail?.();
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    camera.position.set(0.55, 0.32, 8.4);
    camera.lookAt(0.42, 0.05, 0);

    // Three-quarter key light plus a cool rim, so the paper layers read.
    const key = new THREE.HemisphereLight(0xffffff, 0x9d9c96, 2.0);
    scene.add(key);
    const dir = new THREE.DirectionalLight(0xffffff, 1.5);
    dir.position.set(-2.2, 3.0, 4.0);
    scene.add(dir);
    const rim = new THREE.DirectionalLight(0xbfd4ff, 0.7);
    rim.position.set(3.0, 1.0, -2.5);
    scene.add(rim);

    rend.setSize(PX[size], PX[size], false);
    host.replaceChildren(rend.domElement);
    rend.domElement.style.width = '100%';
    rend.domElement.style.height = '100%';
    rend.domElement.style.display = 'block';

    let mixer: THREE.AnimationMixer | null = null;
    let actions: Record<string, THREE.AnimationAction> = {};
    let loopName = MOOD_LOOP[mood] ?? 'idle';
    let currentLoop: THREE.AnimationAction | null = null;
    let oneShot: THREE.AnimationAction | null = null;
    let disposed = false;
    let raf = 0;
    const clock = new THREE.Clock();

    const loader = new GLTFLoader();
    const url = new URL(ASSET, document.baseURI).href;

    loader.load(
      url,
      (gltf) => {
        if (disposed) return;
        const root = gltf.scene;
        scene.add(root);

        // Fit the camera to the model instead of guessing. Hard-coding the
        // distance left Dove occupying about a third of his own box with dead
        // air above and below, which read as "tiny toy on a big page".
        // FILL is the fraction of the box he should span; the remainder is
        // headroom for hops, spins and the portal.
        const box = new THREE.Box3().setFromObject(root);
        const extent = box.getSize(new THREE.Vector3());
        const centre = box.getCenter(new THREE.Vector3());
        const FILL = 0.80;
        const halfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const dist =
          Math.max(extent.y, extent.x) / (2 * FILL * halfTan);
        // A touch of orbit so the paper layers overlap and he reads solid.
        const az = THREE.MathUtils.degToRad(11);
        camera.position.set(
          centre.x + Math.sin(az) * dist,
          centre.y + 0.06 * dist,
          centre.z + Math.cos(az) * dist,
        );
        camera.lookAt(centre.x, centre.y, centre.z);
        // eslint-disable-next-line no-console
        console.debug('[dove3d] fit', {
          extent: extent.toArray().map((n) => +n.toFixed(3)),
          dist: +dist.toFixed(3),
        });

        root.traverse((o) => {
          if ((o as THREE.Bone).isBone && o.name === 'jaw') {
            jawRef.current = o as THREE.Bone;
          }
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.frustumCulled = false;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            const std = m as THREE.MeshStandardMaterial;
            if (std) {
              std.roughness = 0.72;
              std.metalness = 0;
            }
          }
        });

        mixer = new THREE.AnimationMixer(root);
        for (const clip of gltf.animations) {
          const a = mixer.clipAction(clip);
          a.clampWhenFinished = true;
          actions[clip.name] = a;
        }

        const startLoop = (name: string) => {
          const next = actions[name] ?? actions.idle;
          if (!next || next === currentLoop) return;
          next.reset();
          next.setLoop(THREE.LoopRepeat, Infinity);
          next.enabled = true;
          next.setEffectiveWeight(1);
          next.fadeIn(0.35).play();
          if (currentLoop) currentLoop.fadeOut(0.35);
          currentLoop = next;
          loopName = name;
        };

        // A mistyped clip name used to fail completely silently, which looks
        // exactly like "the animation system is broken". Say so instead.
        const warned = new Set<string>();
        const playOnce = (name: string) => {
          const a = actions[name];
          if (!a) {
            if (!warned.has(name)) {
              warned.add(name);
              console.warn(
                `[dove3d] no clip named "${name}" — falling back to idle`,
              );
            }
            return;
          }
          if (oneShot) oneShot.fadeOut(0.12);
          a.reset();
          a.setLoop(THREE.LoopOnce, 1);
          a.enabled = true;
          a.setEffectiveWeight(1);
          a.fadeIn(0.12).play();
          oneShot = a;
        };

        mixer.addEventListener('finished', (e) => {
          if (e.action === oneShot) {
            oneShot.fadeOut(0.2);
            oneShot = null;
          }
        });

        startLoop(loopName);
        handleRef.current = {
          react: playOnce,
          loop: (n) => startLoop(n ?? MOOD_LOOP[mood] ?? 'idle'),
        };
        onReady?.(handleRef.current);

        const tick = () => {
          if (disposed) return;
          raf = requestAnimationFrame(tick);
          const dt = Math.min(clock.getDelta(), 0.05);
          mixer?.update(dt);
          rend.render(scene, camera);
        };
        raf = requestAnimationFrame(tick);
      },
      undefined,
      (err) => {
        console.warn('[Dove3D] could not load', url, err);
        if (!disposed) {
          setFailed(true);
          onFail?.();
        }
      },
    );

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      handleRef.current = null;
      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(mixer.getRoot() as THREE.Object3D);
      }
      scene.clear();
    };
    // Re-mount only when the render size changes; everything else is handled
    // by the effects below so the model is never rebuilt for a mood change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);

  /* ---- mood changes: play the mood's one-shot, then settle on its loop -- */
  useEffect(() => {
    const h = handleRef.current;
    if (!h) return;
    const react = MOOD_REACT[mood];
    if (react) h.react(react);
    h.loop(MOOD_LOOP[mood] ?? 'idle');
  }, [mood]);

  /* ---- speaking: drive the jaw, and let the head do a talk beat --------- */
  useEffect(() => {
    if (!speaking) return;
    const h = handleRef.current;
    if (h) h.react('talk_loop');
    // The jaw follows the actual phonemes of `speechText`, not a rhythm.
    // The line's length sets how long the timeline runs, so the mouth and the
    // bubble finish together instead of the mouth running out early.
    let cancelled = false;
    const started = performance.now();
    const spokenMs = Math.max(1800, Math.min(11_000, speechText.length * 46));
    const sync = makeLipSync(speechText, spokenMs);
    const tick = () => {
      if (cancelled || !jawRef.current) return;
      const t = performance.now() - started;
      const open = sync.sample(t);
      jawRef.current.scale.y = 0.06 + 2.9 * open;
      if (t > sync.duration + 120) {
        jawRef.current.scale.y = 0.06;
        return;
      }
      requestAnimationFrame(tick);
    };
    const raf = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (jawRef.current) jawRef.current.scale.y = 0.06;
    };
  }, [speaking, speakingKey, speechText]);

  const px = PX[size];

  if (failed) {
    return null; // caller shows the SVG fallback
  }

  return (
    <div
      ref={hostRef}
      className={className}
      style={{ width: px, height: px }}
      role={label ? 'img' : undefined}
      aria-label={label}
    />
  );
}
