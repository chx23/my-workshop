import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../audio/sfx.ts';
import { Dust } from '../three/backdrop.tsx';
import { Engraving } from '../three/kit/Engraving.tsx';
import { material } from '../three/kit/materials.ts';
import { stageBridge } from '../three/stageBridge.ts';
import { EXHIBITS } from './catalog.ts';
import { Forged, type Forge } from './forge.tsx';
import { PLINTH_Y, SUN, TABLE_Y } from './hallSet.ts';
import { showExhibit, table, useStand } from './stand.ts';
import { COUNT, offset, placeOf, RADIUS, STEP } from './turntable.ts';
import type { Wake } from './wake.ts';
import { MODELS } from './models.ts';
import { LEAN } from './view.ts';

const RIM = RADIUS + 5.6;
/** Half a turn away the hall is black: nothing there needs drawing. */
const SEEN = 2.6;

const granite = material('granite');
function forgeTable(f: Forge) {
  const top = new THREE.RingGeometry(RADIUS - 9, RIM - 1.35, 160, 3);
  top.rotateX(-Math.PI / 2);
  // stone at the scale of stone: the sheet repeats every seven units
  const p = top.getAttribute('position'), uv = top.getAttribute('uv');
  for (let i = 0; i < p.count; i += 1) uv.setXY(i, p.getX(i) / 7, p.getZ(i) / 7);
  f.add(granite, top);
  f.turned('blackSteel', [[RADIUS - 9.2, -1.2], [RADIUS - 9.2, 0.04], [RADIUS - 8.9, 0.04], [RADIUS - 8.9, -0.02]], undefined, { sides: 128 });
  // the graduated rim
  f.turned('blackSteel', [[RIM - 1.36, 0.0], [RIM - 1.32, 0.05], [RIM - 0.12, 0.05], [RIM, -0.06], [RIM, -1.3], [RIM - 0.5, -1.45]], undefined, { sides: 160 });
  f.ring('brass', RIM - 1.34, 0.045, [0, 0.03, 0], { sides: 200 });
  f.ring('brass', RIM - 0.06, 0.05, [0, 0.0, 0], { sides: 200 });
  f.ring('brass', RADIUS - 8.9, 0.05, [0, 0.03, 0], { sides: 140 });
}

/** Brass graduations: ten to an exhibit, a long one in front of each. */
function Scale() {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = ref.current!, o = new THREE.Object3D();
    const n = COUNT * 20;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2, main = i % 20 === 0, half = i % 10 === 0;
      const long = main ? 0.92 : half ? 0.62 : i % 2 ? 0.26 : 0.4;
      const r = RIM - 0.24 - long / 2;
      o.position.set(r * Math.sin(a), 0.06, r * Math.cos(a));
      o.rotation.set(0, a, 0);
      o.scale.set(main ? 0.1 : 0.045, 0.03, long);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, []);
  return <instancedMesh ref={ref} args={[undefined, material('brass', '#d8b06c'), COUNT * 20]} receiveShadow raycast={() => undefined}><boxGeometry /></instancedMesh>;
}

function forgePlinth(f: Forge) {
  const h = PLINTH_Y - TABLE_Y;
  f.turned('blackSteel', [[0, h], [4.18, h], [4.26, h - 0.06], [4.26, h - 0.3], [4.42, h - 0.36], [4.42, 0.12], [4.6, 0.02], [4.6, 0]], undefined, { sides: 96 });
  f.turned('walnut', [[0, h + 0.012], [3.98, h + 0.012]], undefined, { sides: 96 });
  f.ring('brass', 4.02, 0.045, [0, h, 0], { sides: 128 });
  f.ring('brass', 4.44, 0.035, [0, h - 0.36, 0], { sides: 128 });
}
/** The console does not stand on a drum: a steel cradle holds it at the angle of a reading desk. */
function forgeCradle(f: Forge) {
  const front = TABLE_Y, slope = Math.tan(LEAN);
  for (const x of [-5.4, 5.4]) {
    const s = new THREE.Shape();
    s.moveTo(-4.0, 0);
    s.lineTo(3.7, 0);
    s.lineTo(3.7, 0.35);
    s.lineTo(-3.4, 0.35 + 7.1 * slope);
    s.lineTo(-4.0, 0.35 + 7.1 * slope);
    s.lineTo(-4.0, 0);
    f.cut('blackSteel', s, 0.34, [x + 0.17, front, 0], { rot: [0, -Math.PI / 2, 0], bevel: 0.05 });
    f.block('brass', [0.42, 0.06, 7.9], [x, front + 0.03, -0.1]);
  }
  f.rod('steel', 0.16, 10.8, [0, front + 0.72, 2.6], { rot: [0, 0, Math.PI / 2] });
  f.rod('steel', 0.16, 10.8, [0, front + 1.6, -2.9], { rot: [0, 0, Math.PI / 2] });
}

function NamePlate({ text, y, z, width, lean }: { text: string; y: number; z: number; width: number; lean: number }) {
  return (
    <group position={[0, y, z]} rotation={[lean, 0, 0]}>
      <mesh material={material('brass')} raycast={() => undefined}>
        <boxGeometry args={[width, 0.6, 0.05]} />
      </mesh>
      <mesh material={material('blackSteel')} position={[0, 0, 0.02]} raycast={() => undefined}>
        <boxGeometry args={[width - 0.1, 0.5, 0.05]} />
      </mesh>
      <Engraving text={text} height={0.44} glow color="#e3bd78" weight={600} position={[0, 0, 0.05]} />
    </group>
  );
}

/** One place on the table. A plain box answers the pointer for the whole machine. */
function Place({ i, shown, home, onEnter }: { i: number; shown: boolean; home: boolean; onEnter: (i: number) => void }) {
  const e = EXHIBITS[i];
  const Model = MODELS[e.id];
  const ref = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const rise = useRef(stageBridge.motionReduced() ? 1 : 0);
  const wake = useRef<Wake>({ k: 0, t: i * 3.7, since: 0, live: false });
  useFrame((_, raw) => {
    const d = Math.abs(offset(i, table.pos));
    const g = ref.current!;
    g.visible = d < SEEN;
    const w = wake.current;
    w.live = d < 1.7;
    if (!g.visible) return;
    const p = placeOf(i, table.pos);
    g.position.set(p.x, 0, p.z);
    g.rotation.y = p.yaw;
    const still = stageBridge.motionReduced();
    const dt = Math.min(raw, 0.05);
    const { hover, entering } = useStand.getState();
    const on = (home && d < 0.12) || hover === i || entering === i;
    if (still) {
      w.k = on ? 1 : 0;
      w.since = on ? 60 : 0;
    } else {
      w.k += (Number(on) - w.k) * (1 - Math.exp(-(on ? 3.4 : 2.2) * dt));
      w.t += dt;
      w.since = on ? w.since + dt : w.k < 0.02 ? 0 : w.since;
    }
    if (body.current && rise.current < 1) {
      rise.current = still ? 1 : Math.min(1, rise.current + dt / 1.1);
      body.current.position.y = PLINTH_Y - 5.2 * (1 - rise.current) ** 3;
    }
  });
  /** Undrawn machines behind the axis are still in the way of the pointer's ray: they must not answer it. */
  const reachable = () => home && Math.abs(offset(i, table.pos)) < SEEN;
  const over = (e2: ThreeEvent<PointerEvent>) => {
    if (!reachable() || table.held) return;
    e2.stopPropagation();
    useStand.setState({ hover: i });
    document.body.style.cursor = 'pointer';
    sfx('hover');
  };
  const out = () => {
    if (useStand.getState().hover === i) useStand.setState({ hover: null });
    if (!table.held) document.body.style.cursor = '';
  };
  const click = (e2: ThreeEvent<MouseEvent>) => {
    if (!reachable() || e2.delta > 6) return;
    e2.stopPropagation();
    if (Math.abs(offset(i, table.pos)) < 0.3 && i > 0) onEnter(i);
    else if (Math.abs(offset(i, table.pos)) >= 0.3) showExhibit(i);
  };
  return (
    <group ref={ref}>
      {i === 0 ? (
        <Forged name="cradle" make={forgeCradle} />
      ) : (
        <group position={[0, TABLE_Y, 0]}>
          <Forged name="plinth" make={forgePlinth} />
        </group>
      )}
      <NamePlate text={e.name} y={TABLE_Y + (i ? 0.52 : 0.3)} z={i ? 4.5 : 4.35} lean={i ? -0.12 : -0.5} width={0.5 * e.name.length + 0.7} />
      {Model && shown ? (
        <group ref={body} position={[0, PLINTH_Y - (rise.current < 1 ? 5.2 : 0), 0]}>
          <Model wake={wake} />
        </group>
      ) : null}
      {i > 0 ? (
        <mesh visible={false} position={[0, PLINTH_Y + 2.9, 0]} onPointerOver={over} onPointerOut={out} onClick={click}>
          <boxGeometry args={[8.4, 6.6, 6.4]} />
        </mesh>
      ) : home ? (
        <FarConsole over={over} out={out} click={click} />
      ) : null}
    </group>
  );
}
/** While the console is not in front, a click on it brings it back instead of working its controls. */
function FarConsole({ over, out, click }: { over: (e: ThreeEvent<PointerEvent>) => void; out: () => void; click: (e: ThreeEvent<MouseEvent>) => void }) {
  const front = useStand((s) => s.front);
  if (front === 0) return null;
  return (
    <mesh visible={false} position={[0, 0.8, 0]} onPointerOver={over} onPointerOut={out} onClick={click}>
      <boxGeometry args={[14.6, 5, 9]} />
    </mesh>
  );
}

const gobo = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
/**
 * One lamp for the whole hall: a plate with a round hole hangs in front of the key light, so it
 * reaches only the exhibit in front. Nothing of the plate is drawn except its shadow.
 */
function Gobo() {
  const { at, q } = useMemo(() => {
    const from = new THREE.Vector3(...SUN.at), to = new THREE.Vector3(...SUN.look);
    const dir = to.clone().sub(from).normalize();
    return { at: from.clone().addScaledVector(dir, 4), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir) };
  }, []);
  return (
    <mesh position={at} quaternion={q} material={gobo} castShadow frustumCulled={false} raycast={() => undefined}>
      <ringGeometry args={[9.4, 40, 96, 1]} />
    </mesh>
  );
}

function beamMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { gain: { value: 0 }, time: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN, vV;
      void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vN, vV; uniform float gain, time;
      void main(){
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.4);
        float fall = smoothstep(0.0, .22, vUv.y) * mix(.35, 1., vUv.y);
        float drift = .86 + .14*sin(vUv.x*37. + time*.21 + sin(vUv.y*5. + time*.13)*2.);
        gl_FragColor = vec4(vec3(1.,.9,.74) * edge * fall * drift * gain, 1.);
      }`,
  });
}
/** The visible part of the key light, thinner while the table turns. */
function Beam() {
  const mat = useMemo(beamMaterial, []);
  useEffect(() => () => mat.dispose(), [mat]);
  const { mid, q, length } = useMemo(() => {
    const from = new THREE.Vector3(...SUN.at), foot = new THREE.Vector3(0, TABLE_Y, 0);
    const dir = from.clone().sub(foot).normalize();
    const length = 30;
    return { mid: foot.clone().addScaledVector(dir, length / 2), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir), length };
  }, []);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const rest = 1 - Math.min(1, Math.abs(table.v) * 1.3 + (table.held ? 0.4 : 0));
    const u = mat.uniforms;
    u.gain.value += ((0.035 + 0.05 * rest) - u.gain.value) * (stageBridge.motionReduced() ? 1 : 1 - Math.exp(-3 * dt));
    if (!stageBridge.motionReduced()) u.time.value += dt;
  });
  return (
    <mesh position={mid} quaternion={q} material={mat} renderOrder={3} raycast={() => undefined}>
      <cylinderGeometry args={[4.4, 9.2, length, 72, 1, true]} />
    </mesh>
  );
}

/** Far walls: a colonnade of thin light slits, only there to show how large and how dark the room is. */
function Colonnade() {
  const mat = useMemo(
    () => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.); }',
      fragmentShader: 'varying vec2 vUv; void main(){ float a = smoothstep(0.,.5,vUv.y)*smoothstep(1.,.35,vUv.y); float x = 1.-abs(vUv.x*2.-1.); gl_FragColor = vec4(vec3(1.,.72,.42)*a*x*.34, a*x*.5); }',
    }),
    []
  );
  useEffect(() => () => mat.dispose(), [mat]);
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const o = new THREE.Object3D();
    for (let i = 0; i < 40; i += 1) {
      const a = (i / 40) * Math.PI * 2;
      o.position.set(Math.sin(a) * 66, 7, -RADIUS + Math.cos(a) * 66);
      o.rotation.y = a;
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    }
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, []);
  return <instancedMesh ref={ref} args={[undefined, mat, 40]} raycast={() => undefined}><planeGeometry args={[0.5, 26]} /></instancedMesh>;
}

/**
 * The exhibition around the console. It arrives after the console is already on screen, one machine
 * a moment, so the first picture never waits for it. Inside the console the whole hall sinks away.
 */
export default function Hall({ home, high, onEnter }: { home: boolean; high: boolean; onEnter: (i: number) => void }) {
  const [count, setCount] = useState(1);
  useEffect(() => {
    if (count >= COUNT) return;
    const id = window.setTimeout(() => setCount((n) => n + 1), 90);
    return () => window.clearTimeout(id);
  }, [count]);
  // nearest first, whichever exhibit the visitor starts at
  const [order] = useState(() => Array.from({ length: COUNT }, (_, i) => i).sort((a, b) => Math.abs(offset(a, table.pos)) - Math.abs(offset(b, table.pos))));
  const root = useRef<THREE.Group>(null);
  const disc = useRef<THREE.Group>(null);
  const sunk = useRef(home ? 0 : 1);
  useFrame((_, raw) => {
    const still = stageBridge.motionReduced();
    sunk.current += (Number(!home) - sunk.current) * (still ? 1 : 1 - Math.exp(-(home ? 4 : 7) * Math.min(raw, 0.05)));
    const g = root.current!;
    g.position.y = -16 * sunk.current;
    g.visible = sunk.current < 0.96;
    disc.current!.rotation.y = -table.pos * STEP;
  });
  return (
    <group ref={root}>
      <group ref={disc} position={[0, TABLE_Y, -RADIUS]}>
        <Forged name="table" make={forgeTable} cast={false} />
        <Scale />
      </group>
      {EXHIBITS.map((_, i) => (
        <Place key={i} i={i} shown={order.indexOf(i) < count} home={home} onEnter={onEnter} />
      ))}
      <mesh position={[0, -9, -RADIUS]} rotation={[-Math.PI / 2, 0, 0]} material={material('plastic', '#0b0d13')} receiveShadow raycast={() => undefined}>
        <circleGeometry args={[80, 64]} />
      </mesh>
      <Colonnade />
      {high ? <Gobo /> : null}
      <Beam />
      <Dust count={high ? 60 : 20} spread={12} height={12} />
    </group>
  );
}
