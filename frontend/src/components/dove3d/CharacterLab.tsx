/**
 * CharacterLab — a workbench for Dove's performance.
 *
 * This is not a product screen. It is the room where the character gets built:
 * every clip on a button, every stage direction as a pose, every expression
 * dialled by hand, a live readout of what the rig is doing, and a log you can
 * copy so a bug found here becomes a line item.
 *
 * Design decisions that matter:
 *
 *  - **Its own renderer.** Dove3D shares one module-level canvas because the
 *    app mounts him in several places. The lab owns the whole viewport, so it
 *    makes its own — deliberately, and it disposes it on unmount.
 *  - **Orbit is the camera; direction is the character.** dragging the mouse
 *    orbits the camera to inspect him. The "facing away / left / right" poses
 *    rotate *him*, because he is a one-sided model and orbiting past 90° shows
 *    the inside of his head.
 *  - **Code owns what no clip provides.** There is exactly one pointing clip
 *    and it points at the floor; there are no smile blend shapes. So pointing
 *    is quaternion aim, and expression is jaw + lids + tilt + ears.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  EXPRESSIONS,
  POINT_TARGETS,
  STAGE_DIRECTIONS,
  aimArm,
  type Expression,
  type PointTarget,
  type PoseOffsets,
  type StageBone,
} from './stage';

const ASSET = 'dove/dove3d.glb';

interface BoneMap {
  [name: string]: THREE.Object3D;
}

interface ClipInfo {
  name: string;
  duration: number;
}

export function CharacterLab() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    mixer: THREE.AnimationMixer;
    root: THREE.Object3D;
    bones: BoneMap;
    clips: Map<string, THREE.AnimationClip>;
    actions: Map<string, THREE.AnimationAction>;
    current: THREE.AnimationAction | null;
  } | null>(null);

  const restRotRef = useRef<Record<string, THREE.Euler>>({});
  const [clipList, setClipList] = useState<ClipInfo[]>([]);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState<string>('idle');
  const [direction, setDirection] = useState<string>('front');
  const [expression, setExpression] = useState<string>('neutral');
  const [pointTarget, setPointTarget] = useState<PointTarget | null>(null);
  const [propMug, setPropMug] = useState(true);
  const [propLaptop, setPropLaptop] = useState(true);
  const [propPhone, setPropPhone] = useState(true);
  const [loop, setLoop] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [filter, setFilter] = useState('');
  const [log, setLog] = useState<string[]>([]);

  // Pose/expression live in refs so the render loop reads them without
  // re-subscribing every time a button is pressed.
  const poseRef = useRef<PoseOffsets>({});
  const exprRef = useRef<Expression>(EXPRESSIONS[0]);
  const pointRef = useRef<PointTarget | null>(null);
  const loopRef = useRef(true);
  const speedRef = useRef(1);

  const pushLog = useCallback((line: string) => {
    setLog((prev) => [...prev.slice(-80), line]);
  }, []);

  /* ------------------------------------------------------------- boot */
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const width = host.clientWidth || 800;
    const height = host.clientHeight || 600;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0d0f12');

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 0.55, 3.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.15, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.2;
    controls.maxDistance = 6;
    controls.maxPolarAngle = Math.PI * 0.92;
    controls.update();

    // Three-point-ish light so the ink layers read and the tail separates.
    scene.add(new THREE.HemisphereLight(0xffffff, 0x30343c, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(2.2, 3.2, 2.6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fd8ff, 0.9);
    rim.position.set(-2.4, 1.2, -2.2);
    scene.add(rim);

    // A ground disc so he is standing on something, and a faint grid so the
    // orbit angle is legible when he is rotated away.
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(1.15, 48),
      new THREE.MeshStandardMaterial({ color: 0x1a1f26, roughness: 0.9 }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = -0.42;
    scene.add(disc);
    const grid = new THREE.GridHelper(6, 24, 0x2a3340, 0x1b2129);
    grid.position.y = -0.419;
    scene.add(grid);

    let turnGroup: THREE.Group | null = null;
    const mixer: THREE.AnimationMixer = new THREE.AnimationMixer(scene);
    const bones: BoneMap = {};
    const clips = new Map<string, THREE.AnimationClip>();
    const actions = new Map<string, THREE.AnimationAction>();
    let root: THREE.Object3D | null = null;
    let disposed = false;
    let raf = 0;

    new GLTFLoader().load(ASSET, (gltf) => {
      if (disposed) return;
      root = gltf.scene;
      // He is turned with this group, never with the root BONE. Rotating the
      // bone fights every clip that moves it; rotating the parent is exactly
      // what "he turns to face away" means, and costs the rig nothing.
      turnGroup = new THREE.Group();
      turnGroup.add(root);
      scene.add(turnGroup);

      // Bind pose must be read HERE — before any AnimationAction is created —
      // otherwise the "rest" we snapshot is already the first frame of idle,
      // and every pose is layered on top of a moving target.
      const restRot: Record<string, THREE.Euler> = {};
      const OWNED_NAMES = ['spine', 'head', 'tail1', 'tail2', 'tail3', 'tail4'];
      root.traverse((o) => {
        const n = o.name;
        if (n) bones[n] = o;
        if (n && OWNED_NAMES.includes(n)) restRot[n] = o.rotation.clone();
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.frustumCulled = false;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => {
            const std = m as THREE.MeshStandardMaterial;
            if (std) {
              std.roughness = 0.68;
              std.metalness = 0.0;
            }
          });
        }
      });

      restRotRef.current = restRot;

      const list: ClipInfo[] = gltf.animations.map((c) => ({ name: c.name, duration: c.duration }));
      list.sort((a, b) => a.name.localeCompare(b.name));
      gltf.animations.forEach((c) => clips.set(c.name, c));
      setClipList(list);

      const m = new THREE.AnimationMixer(root);
      // The lab owns these bones outright. Strip their tracks from every clip
      // so the mixer can never write them — this is the bone-mask pattern from
      // the Codrops tutorial, and it is what makes set-not-accumulate safe.
      const OWNED = /^(spine|head|tail1|tail2|tail3|tail4)\./;
      gltf.animations.forEach((c) => {
        const masked = c.clone();
        masked.tracks = masked.tracks.filter((t) => !OWNED.test(t.name));
        masked.resetDuration();
        const a = m.clipAction(masked);
        a.clampWhenFinished = false;
        actions.set(c.name, a);
      });

      const first = actions.get('idle') ?? actions.get(gltf.animations[0]?.name ?? '');
      if (first) { first.reset().play(); }

      sceneRef.current = {
        renderer, scene, camera, controls, mixer: m, root, bones, clips, actions, current: first ?? null,
      };

      setReady(true);
      pushLog(`loaded ${gltf.animations.length} clips · ${Object.keys(bones).length} named nodes`);

      // Debug hook: the lab is a workbench, so it should be inspectable from
      // the console instead of guessed at from screenshots.
      (window as unknown as { __labDebug?: unknown }).__labDebug = () => {
        const out: Record<string, unknown> = {};
        ['root','spine','head','jaw','lid_l','lid_r','tail1','tail4','arm_l','arm_r','mug'].forEach((n) => {
          const b = bones[n];
          if (!b) return;
          out[n] = {
            rot: [b.rotation.x.toFixed(3), b.rotation.y.toFixed(3), b.rotation.z.toFixed(3)],
            rest: restRotRef.current[n] ? [restRotRef.current[n].x.toFixed(3), restRotRef.current[n].y.toFixed(3), restRotRef.current[n].z.toFixed(3)] : null,
            scl: [b.scale.x.toFixed(3), b.scale.y.toFixed(3), b.scale.z.toFixed(3)],
          };
        });
        return out;
      };
    }, undefined, (err) => {
      pushLog(`LOAD FAILED: ${String(err).slice(0, 120)}`);
    });

    const clock = new THREE.Clock();

    /**
     * Runs every frame AFTER the mixer, which is the whole trick: the clip
     * says what the body does, then these overrides say how he reacts. Order
     * is not optional — the mixer would stomp anything applied before it.
     */
    const applyOverrides = () => {
      if (!root) return;
      const pose = poseRef.current;
      const rest = restRotRef.current;
      const setOffset = (boneName: string, x: number, y: number, z: number) => {
        const b = bones[boneName];
        if (!b) return;
        const r = rest[boneName];
        b.rotation.set((r?.x ?? 0) + x, (r?.y ?? 0) + y, (r?.z ?? 0) + z);
      };

      // Reset every bone we own to its bind pose first. Without this, choosing a
      // new direction left the previous turn frozen on the model (measured:
      // root stayed at 2.953 rad after switching back to "facing you").
      (Object.keys(rest) as string[]).forEach((n) => {
        const b = bones[n];
        if (b && rest[n]) b.rotation.copy(rest[n]);
      });
      (Object.keys(pose) as StageBone[]).forEach((k) => {
        const v = pose[k];
        if (v) setOffset(k, v[0], v[1], v[2]);
      });

      // ---- expression: the only rig we have is jaw + lids + ears + spine
      const e = exprRef.current;
      const jaw = bones.jaw;
      if (jaw) jaw.scale.set(1, e.jaw, 1);
      const lidL = bones.lid_l;
      const lidR = bones.lid_r;
      if (lidL) lidL.position.y = e.lid;
      if (lidR) lidR.position.y = e.lid;
      // head wants the direction pose AND the expression — one set, both added
      {
        const [hx, hy, hz] = pose.head ?? [0, 0, 0];
        setOffset('head', hx + e.head[0], hy + e.head[1], hz + e.head[2]);
      }
      if (bones.spine) {
        const [sx, sy, sz] = pose.spine ?? [0, 0, 0];
        setOffset('spine', sx + e.spine, sy, sz);
      }

      // ---- tongue: the mesh is a skinned child of the rig, so scaling the
      // node is the only lever. Verified: 0.067 x 0.002 -> 0.175 x 0.005.
      const tongue = bones.tongue_0 as THREE.Mesh | undefined;
      if (tongue) {
        const on = (e as Expression & { tongue?: boolean }).tongue;
        tongue.scale.setScalar(on ? 2.4 : 1);
        if (!tongue.userData.restZ) tongue.userData.restZ = tongue.position.z;
        tongue.position.z = (tongue.userData.restZ as number) + (on ? 0.012 : 0);
      }

      // ---- pointing: aim the arm at a compass direction
      const pt = pointRef.current;
      if (pt && bones.arm_l) {
        const target = POINT_TARGETS.find((p) => p.id === pt);
        if (target) aimArm(bones.arm_l, target.dir);
      }

      // ---- whole-body turn: parent group, not the root bone
      if (turnGroup) {
        const rootOffset = pose.root?.[1] ?? 0;
        turnGroup.rotation.y += (rootOffset - turnGroup.rotation.y) * 0.25;
      }

      // ---- props. Only the laptop and phone have their own weighted meshes.
      // The mug is baked into ink_3's geometry and its bone drives nothing,
      // so there is no code path that hides it. Proven, not assumed.
      if (bones.prop_laptop) bones.prop_laptop.visible = propLaptopRef.current;
      if (bones.prop_phone) bones.prop_phone.visible = propPhoneRef.current;
    };

    const animate = () => {
      raf = requestAnimationFrame(animate);
      const dt = clock.getDelta();
      if (sceneRef.current) {
        sceneRef.current.mixer.update(dt * speedRef.current);
        applyOverrides();
        controls.update();
        renderer.render(scene, camera);
      }
    };
    animate();

    const onResize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    void mixer;

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
      sceneRef.current = null;
    };
  }, [pushLog]);

  // Props live in refs so the loop can read them without restarting.
  const propMugRef = useRef(propMug);
  const propLaptopRef = useRef(propLaptop);
  const propPhoneRef = useRef(propPhone);
  useEffect(() => { propMugRef.current = propMug; }, [propMug]);
  useEffect(() => { propLaptopRef.current = propLaptop; }, [propLaptop]);
  useEffect(() => { propPhoneRef.current = propPhone; }, [propPhone]);

  /* ----------------------------------------------------------- controls */

  const playClip = useCallback((name: string, opts?: { once?: boolean }) => {
    const s = sceneRef.current;
    if (!s) return;
    const next = s.actions.get(name);
    if (!next) return;
    const prev = s.current;
    if (prev && prev !== next) prev.fadeOut(0.16);
    next.reset();
    next.setLoop(opts?.once || !loopRef.current ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = opts?.once || !loopRef.current;
    next.fadeIn(0.16).play();
    s.current = next;
    setPlaying(name);
    pushLog(`play ${name}${opts?.once ? ' (once)' : ''}`);
  }, [pushLog]);

  const onDirection = (id: string) => {
    setDirection(id);
    const d = STAGE_DIRECTIONS.find((x) => x.id === id);
    poseRef.current = d?.pose ?? {};
    pushLog(`direction → ${d?.label ?? id}`);
  };

  const onExpression = (id: string) => {
    setExpression(id);
    const e = EXPRESSIONS.find((x) => x.id === id) ?? EXPRESSIONS[0];
    exprRef.current = e;
    pushLog(`expression → ${e.label}`);
  };

  const onPoint = (t: PointTarget | null) => {
    setPointTarget(t);
    pointRef.current = t;
    pushLog(t ? `point → ${POINT_TARGETS.find((p) => p.id === t)?.label}` : 'point → cleared');
  };

  const onLoop = (v: boolean) => { setLoop(v); loopRef.current = v; };
  const onSpeed = (v: number) => { setSpeed(v); speedRef.current = v; };

  const filtered = useMemo(
    () => clipList.filter((c) => c.name.toLowerCase().includes(filter.toLowerCase())),
    [clipList, filter],
  );

  const copyLog = async () => {
    const text = log.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      pushLog('log copied to clipboard');
    } catch {
      pushLog('clipboard blocked — select the log manually');
    }
  };

  /* ------------------------------------------------------------- ui */
  return (
    <div className="flex min-h-[100dvh] flex-col gap-3 bg-[#0a0c0f] p-3 text-zinc-200 lg:flex-row">
      {/* ------------------------------------------------ viewport */}
      <div className="relative min-h-[52vh] flex-1 overflow-hidden rounded-2xl border border-white/10">
        <div ref={hostRef} className="absolute inset-0" />
        {!ready && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-zinc-400">
            loading the rig…
          </div>
        )}
        <div className="pointer-events-none absolute top-3 left-3 rounded-lg bg-black/55 px-2.5 py-1.5 text-[11px] font-medium leading-tight backdrop-blur">
          <div className="text-zinc-400">clip</div>
          <div className="text-zinc-100">{playing}</div>
        </div>
        <div className="pointer-events-none absolute top-3 right-3 rounded-lg bg-black/55 px-2.5 py-1.5 text-[11px] leading-tight backdrop-blur">
          <div><span className="text-zinc-400">dir</span> {direction}</div>
          <div><span className="text-zinc-400">expr</span> {expression}</div>
          {pointTarget && <div><span className="text-zinc-400">point</span> {pointTarget}</div>}
        </div>
        <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-md bg-black/50 px-2 py-1 text-[10px] text-zinc-400">
          drag to orbit · scroll to zoom
        </div>
      </div>

      {/* ------------------------------------------------ controls */}
      <div className="w-full shrink-0 space-y-3 overflow-y-auto lg:max-h-[calc(100dvh-1.5rem)] lg:w-[380px]">
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <h2 className="mb-2 text-xs font-bold tracking-wider text-zinc-400 uppercase">Facing &amp; aim</h2>
          <div className="grid grid-cols-3 gap-1.5">
            {STAGE_DIRECTIONS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => onDirection(d.id)}
                title={d.note}
                className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                  direction === d.id
                    ? 'border-emerald-400 bg-emerald-400/15 text-emerald-200'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09]'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[10px] leading-snug text-zinc-500">
            {STAGE_DIRECTIONS.find((d) => d.id === direction)?.note}
          </p>

          <h3 className="mt-3 mb-1.5 flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
            Point (arm aim)
            <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-[9px] font-bold text-red-300">BLOCKED</span>
          </h3>
          <p className="mb-1.5 text-[10px] leading-snug text-red-300/80">
            <code>arm_l</code> has <b>0</b> skinned vertices. Rotating it moves nothing — verified by
            sampling 967 verts. Needs a Blender re-weight before pointing can exist.
          </p>
          <div className="grid grid-cols-5 gap-1">
            {POINT_TARGETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onPoint(pointTarget === p.id ? null : p.id)}
                className={`rounded-md border px-1 py-1 text-[10px] font-semibold transition ${
                  pointTarget === p.id
                    ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                    : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-white/[0.09]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <h2 className="mb-2 text-xs font-bold tracking-wider text-zinc-400 uppercase">Expression</h2>
          <div className="grid grid-cols-2 gap-1.5">
            {EXPRESSIONS.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => onExpression(e.id)}
                title={e.note}
                className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-semibold transition ${
                  expression === e.id
                    ? 'border-sky-400 bg-sky-400/15 text-sky-200'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09]'
                }`}
              >
                {e.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[10px] leading-snug text-zinc-500">
            {EXPRESSIONS.find((e) => e.id === expression)?.note}
          </p>
        </section>

        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <h2 className="mb-2 text-xs font-bold tracking-wider text-zinc-400 uppercase">Props</h2>
          <div className="flex flex-wrap gap-2 text-[11px]">
            {[
              { label: 'Mug', on: propMug, set: setPropMug, dead: true },
              { label: 'Laptop', on: propLaptop, set: setPropLaptop, dead: false },
              { label: 'Phone', on: propPhone, set: setPropPhone, dead: false },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                disabled={p.dead}
                onClick={() => { p.set(!p.on); pushLog(`prop ${p.label} ${!p.on ? 'on' : 'off'}`); }}
                className={`rounded-lg border px-2.5 py-1.5 font-semibold transition ${
                  p.dead
                    ? 'cursor-not-allowed border-red-500/30 bg-red-500/10 text-red-300/60 line-through'
                    : p.on
                      ? 'border-emerald-400 bg-emerald-400/15 text-emerald-200'
                      : 'border-white/10 bg-white/[0.04] text-zinc-500'
                }`}
              >
                {p.label}{p.dead ? ' ✕' : ''}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[10px] leading-snug text-red-300/80">
            <b>Mug cannot be hidden.</b> It is not a separate mesh — it is baked into
            <code> ink_3</code>'s geometry, and the <code>mug</code> bone has 0 weighted vertices.
            It must be split out in Blender or deleted from the source art.
          </p>
        </section>

        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-bold tracking-wider text-zinc-400 uppercase">
              Clips <span className="text-zinc-600">({filtered.length}/{clipList.length})</span>
            </h2>
            <label className="flex items-center gap-1.5 text-[10px] text-zinc-400">
              <input type="checkbox" checked={loop} onChange={(e) => onLoop(e.target.checked)} />
              loop
            </label>
          </div>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="filter clips…"
            className="mb-2 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-[11px] text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-white/25"
          />
          <div className="mb-2 flex items-center gap-2 text-[10px] text-zinc-400">
            <span>speed</span>
            <input
              type="range" min={0.15} max={2} step={0.05} value={speed}
              onChange={(e) => onSpeed(Number(e.target.value))}
              className="flex-1 accent-emerald-400"
            />
            <span className="w-8 text-right tabular-nums">{speed.toFixed(2)}×</span>
          </div>
          <div className="grid max-h-64 grid-cols-2 gap-1 overflow-y-auto pr-1">
            {filtered.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => playClip(c.name)}
                className={`flex items-center justify-between rounded-md border px-2 py-1 text-[11px] transition ${
                  playing === c.name
                    ? 'border-emerald-400 bg-emerald-400/15 text-emerald-200'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09]'
                }`}
              >
                <span className="truncate">{c.name}</span>
                <span className="ml-1 shrink-0 text-[9px] text-zinc-500">{c.duration.toFixed(1)}s</span>
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <h2 className="text-xs font-bold tracking-wider text-zinc-400 uppercase">Log</h2>
            <button type="button" onClick={() => void copyLog()} className="text-[10px] font-semibold text-emerald-300 hover:underline">
              copy
            </button>
          </div>
          <pre className="max-h-32 overflow-y-auto rounded-lg bg-black/50 p-2 text-[10px] leading-relaxed whitespace-pre-wrap text-zinc-400">
{log.length ? log.join('\n') : 'actions you take here appear here'}
          </pre>
        </section>
      </div>
    </div>
  );
}
