import { addAfterEffect, createPortal, useThree } from '@react-three/fiber';
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../audio/sfx.ts';
import type { KeepsakeSpot } from '../contracts.ts';
import { carry, useCarry, type Load } from './carry.ts';
import { curtain } from './curtain.ts';
import { isDrawable, link, materialsOf, type Drawable } from './programs.ts';
import type { StageSet } from './sets/types.ts';
import { stageBridge } from './stageBridge.ts';

const Keepsake = lazy(() => import('./kit/Keepsake.tsx').then((m) => ({ default: m.Keepsake })));

const LIFT_MS = 520;
const LOWER_MS = 860;
/** Given up when no bench asks for it: the new page failed to load, or was left again. */
const FORGET_MS = 4000;
/** Held in front of the camera: right, up and away from it, the base of the plinth being its origin. */
const GRIP = new THREE.Vector3(0, -1.12, -6.6);
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;

interface Pose {
  readonly at: THREE.Vector3;
  readonly turn: THREE.Quaternion;
  scale: number;
}
const pose = (): Pose => ({ at: new THREE.Vector3(), turn: new THREE.Quaternion(), scale: 1 });
const E = new THREE.Euler();
function standing({ position, rotation, scale = 1 }: KeepsakeSpot, into: Pose): Pose {
  into.at.set(...position);
  into.turn.setFromEuler(E.set(...(rotation ?? ([0, 0, 0] as const))));
  into.scale = scale;
  return into;
}
const Q = new THREE.Quaternion();
function inHand(camera: THREE.Camera, seconds: number, into: Pose): Pose {
  into.at.copy(GRIP);
  into.at.y += Math.sin(seconds * 2.1) * 0.05;
  into.at.applyQuaternion(camera.quaternion).add(camera.position);
  into.turn.copy(camera.quaternion).multiply(Q.setFromEuler(E.set(0.1, Math.sin(seconds * 1.7) * 0.16, 0)));
  into.scale = 1;
  return into;
}

/** On top of the finished frame, developed the way the effect chain develops the room. */
function drawOver(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const { autoClear, toneMapping } = gl;
  gl.autoClear = false;
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.setRenderTarget(null);
  gl.clearDepth();
  gl.render(scene, camera);
  gl.autoClear = autoClear;
  gl.toneMapping = toneMapping;
}

/**
 * Draws the travelling keepsake over everything, the falling pixels of the old room included. It
 * is lit by the room where it stands and by a lamp of its own in between.
 */
export function Carry({ set, navId }: { set: StageSet; navId: number }) {
  const { gl, scene: room, get } = useThree();
  const load = useCarry((s) => s.load);
  const hand = useCarry((s) => s.hand);
  const turn = useCarry((s) => s.turn);
  const body = useRef<THREE.Group>(null);
  const place = useRef(set);
  place.current = set;
  /** The visit whose room is on stage; it lags behind the page while the old room is still up. */
  const shown = useRef(navId);
  shown.current = navId;
  const rig = useMemo(() => {
    const scene = new THREE.Scene();
    const key = new THREE.DirectionalLight();
    const lamp = new THREE.PointLight();
    const sky = new THREE.HemisphereLight();
    const fill = new THREE.AmbientLight('#ffffff', 0.25);
    scene.add(key, key.target, lamp, sky, fill);
    return { scene, key, lamp, sky, a: pose(), b: pose(), v: new THREE.Vector3(), w: new THREE.Vector3(), tint: new THREE.Color() };
  }, []);

  const rehearsal = useRef<{ load: Load; left: Drawable[] } | null>(null);
  /* everything it needs is made ready while the player reads the card */
  const prepare = useMemo(
    () => (group: THREE.Group | null) => {
      const { load: wanted, hand: h } = useCarry.getState();
      if (!group || !wanted || h !== 'offered') return;
      const all: Drawable[] = [];
      group.traverse((o) => void (isDrawable(o) && all.push(o)));
      rig.scene.environment = room.environment;
      // twice: its pictures are repainted once their typeface has arrived
      window.setTimeout(() => {
        if (useCarry.getState().load !== wanted) return;
        for (const m of all.flatMap(materialsOf)) {
          const { map } = m as THREE.MeshStandardMaterial;
          if (map?.image) gl.initTexture(map);
        }
        // linked, each still has to be drawn once: one a frame, on a single pixel in the corner
        const rehearse = () => {
          // it may have been taken along meanwhile, or this may be the second call for the same one
          if (useCarry.getState().load !== wanted || useCarry.getState().hand !== 'offered' || rehearsal.current?.load === wanted) return;
          rehearsal.current = { load: wanted, left: [...all] };
          for (const o of all) o.layers.disableAll();
        };
        link(gl, all, true, rig.scene, get().camera).then(rehearse, rehearse);
      }, 260);
    },
    [gl, room, rig, get]
  );

  const clock = useRef({ since: 0, from: 0, risen: false, navId: 0, start: null as KeepsakeSpot | null });
  useLayoutEffect(() => {
    if (hand === 'held' || hand === 'down') gl.domElement.dataset.carrying = hand;
    else delete gl.domElement.dataset.carrying;
    if (hand !== 'held') return;
    clock.current = { since: 0, from: performance.now(), risen: false, navId: stageBridge.currentNavId(), start: useCarry.getState().spot };
    sfx('whoosh', { gain: 0.5 });
  }, [hand, gl]);

  /* a new shadow for the one that takes its place, in rooms whose shadows are at rest */
  const before = useRef(hand);
  useEffect(() => {
    if (before.current === 'down' && hand === 'empty') {
      let n = 3;
      const again = () => {
        gl.shadowMap.needsUpdate = true;
        if ((n -= 1)) requestAnimationFrame(again);
      };
      requestAnimationFrame(again);
    }
    before.current = hand;
  }, [hand, gl]);

  useLayoutEffect(
    () =>
      addAfterEffect(() => {
        const { hand: h, spot, load: wanted } = useCarry.getState();
        const g = body.current;
        const r = rehearsal.current;
        if (r && (r.load !== wanted || !r.left.length)) {
          rehearsal.current = null;
          carry.prepared(r.load);
        } else if (r) {
          const o = r.left.pop()!;
          o.layers.set(0);
          const culled = o.frustumCulled;
          o.frustumCulled = false;
          const { width, height } = get().size;
          gl.setViewport(0, 0, 1, 1);
          drawOver(gl, rig.scene, get().camera);
          gl.setViewport(0, 0, width, height);
          o.frustumCulled = culled;
          return;
        }
        if (!g || !spot || (h !== 'held' && h !== 'down')) return;
        const t = performance.now();
        const c = clock.current;
        const { camera } = get();
        const { a, b, key, lamp, sky, scene, v, w } = rig;
        const s = place.current;
        if (h === 'held') {
          const { phase } = stageBridge.transfer();
          // the player took hold of the camera instead, or nobody wants it
          const stayed = phase === 'idle' && t - c.from > 60 && c.navId === stageBridge.currentNavId();
          if (stayed || t - c.from > FORGET_MS) return carry.landed();
        }
        if (h === 'down' && !c.risen && shown.current === stageBridge.currentNavId() && !curtain.covering()) {
          c.risen = true;
          c.since = t;
        }
        inHand(camera, (t - c.from) / 1000, b);
        // 1 on the bench, 0 in the hand
        const home = c.risen ? ease(Math.min(1, (t - c.since) / LOWER_MS)) : 1 - easeOut(Math.min(1, (t - c.from) / LIFT_MS));
        // the next bench may name its place while this one is still being left
        standing(c.risen ? spot : (c.start ?? spot), a);
        const arc = Math.sin(home * Math.PI) * 0.5;
        g.position.lerpVectors(b.at, a.at, home);
        g.position.y += arc;
        g.quaternion.slerpQuaternions(b.turn, a.turn, home);
        g.scale.setScalar(THREE.MathUtils.lerp(b.scale, a.scale, home));

        v.set(-4, 6, 3).applyQuaternion(camera.quaternion).add(b.at);
        key.position.lerpVectors(v, w.set(...s.sun.at), home);
        key.target.position.lerpVectors(b.at, w.set(...(s.sun.look ?? ([0, 0, 0] as const))), home);
        key.intensity = THREE.MathUtils.lerp(2.6, s.sun.intensity, home);
        key.color.set('#fff1dc').lerp(rig.tint.set(s.sun.color), home);
        lamp.position.set(...s.lamp.at);
        lamp.color.set(s.lamp.color);
        lamp.distance = s.lamp.distance;
        lamp.intensity = s.lamp.intensity * home;
        sky.color.set(s.sky[0]);
        sky.groundColor.set(s.sky[1]);
        sky.intensity = s.sky[2];
        scene.environment = room.environment;

        drawOver(gl, scene, camera);

        if (h === 'down' && c.risen && home >= 1) {
          sfx('press', { gain: 0.9 });
          carry.landed();
        }
      }),
    [gl, room, rig, get]
  );

  if (!load) return null;
  return createPortal(
    <Suspense fallback={null}>
      <group ref={body}>
        <group key={turn} ref={prepare}>
          <Keepsake {...load} position={[0, 0, 0]} />
        </group>
      </group>
    </Suspense>,
    rig.scene
  );
}
