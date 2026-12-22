import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../audio/sfx.ts';
import { Dust } from '../three/backdrop.tsx';
import { useFxFlags as useFlags } from '../three/fxStore.ts';
import { Engraving } from '../three/kit/Engraving.tsx';
import { material } from '../three/kit/materials.ts';
import { Reflection } from '../three/primitives.tsx';
import { stageBridge } from '../three/stageBridge.ts';
import { EXHIBITS } from './catalog.ts';
import { Forged, type Forge } from './forge.tsx';
import { PLINTH_Y, SUN, TABLE_Y } from './hallSet.ts';
import { COUNT, offset, placeOf } from './arc.ts';
import { open, stepLamps } from './lamps.ts';
import { Letters } from './Letters.tsx';
import { opening } from './opening.ts';
import { showExhibit, useStand, walk } from './stand.ts';
import type { Wake } from './wake.ts';
import { MODELS } from './models.ts';
import { LEAN } from './view.ts';

/** One floor of polished stone; the mirror under it comes and goes with the effect ladder. */
function Floor() {
  const { reflections } = useFlags();
  const map = useMemo(() => {
    const t = (material('granite') as THREE.MeshStandardMaterial).map!.clone();
    t.repeat.set(16, 16);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }, []);
  // a pool of light: beyond the last exhibit the stone goes black instead of running on to a horizon
  const pool = useMemo(() => {
    const g = new THREE.RingGeometry(0.01, 40, 72, 24);
    const at = g.getAttribute('position');
    const shade = new Float32Array(at.count * 4).fill(1);
    for (let i = 0; i < at.count; i += 1) shade[i * 4 + 3] = 1 - THREE.MathUtils.smoothstep(Math.hypot(at.getX(i), at.getY(i)), 22, 38);
    g.setAttribute('color', new THREE.BufferAttribute(shade, 4));
    const uv = g.getAttribute('uv');
    for (let i = 0; i < at.count; i += 1) uv.setXY(i, at.getX(i) / 170, at.getY(i) / 170);
    return g;
  }, []);
  useEffect(
    () => () => {
      map.dispose();
      pool.dispose();
    },
    [map, pool]
  );
  return (
    <group position={[0, 0, -8]}>
      {reflections ? <Reflection size={64} y={TABLE_Y - 0.05} /> : null}
      <mesh geometry={pool} rotation={[-Math.PI / 2, 0, 0]} position={[0, TABLE_Y, 0]} receiveShadow renderOrder={-1} raycast={() => undefined}>
        <meshStandardMaterial vertexColors map={map} color="#8b919c" roughness={0.42} metalness={0.2} envMapIntensity={0.25} transparent opacity={reflections ? 0.72 : 1} />
      </mesh>
    </group>
  );
}

/**
 * Brass in the floor from the console to every application, laid like the traces of a circuit board.
 * The current runs along one when its lamp comes on.
 */
function traceGeometry(i: number): THREE.BufferGeometry {
  const { x, z, yaw } = placeOf(i);
  const end: readonly [number, number] = [x + Math.sin(yaw) * 4.7, z + Math.cos(yaw) * 4.7];
  const start: readonly [number, number] = [(i - 4) * 1.15, -4.6];
  const dx = end[0] - start[0], run = Math.abs(dx);
  // back, across at 45 degrees, then straight to its foot
  const deep = Math.min(start[1] - 0.6 - Math.abs(4 - Math.abs(i - 4)) * 0.9, end[1] + 2);
  const bend = Math.min(run, 3.2) * Math.sign(dx);
  const points: (readonly [number, number])[] = run < 0.1 ? [start, end] : [start, [start[0], deep], [start[0] + bend, deep - Math.abs(bend)], [end[0], deep - Math.abs(bend)], end];
  const pos: number[] = [], uv: number[] = [];
  const total = points.reduce((s, p, k) => (k ? s + Math.hypot(p[0] - points[k - 1][0], p[1] - points[k - 1][1]) : 0), 0);
  let gone = 0;
  const w = 0.07;
  for (let k = 1; k < points.length; k += 1) {
    const [a, b] = [points[k - 1], points[k]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.01) continue;
    const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [-u[1] * w, u[0] * w];
    const at = (p: readonly [number, number], s: number, side: number) => [p[0] + u[0] * s * w + n[0] * side, 0, p[1] + u[1] * s * w + n[1] * side];
    const [A, B, C, D] = [at(a, -1, -1), at(a, -1, 1), at(b, 1, 1), at(b, 1, -1)];
    pos.push(...A, ...B, ...C, ...A, ...C, ...D);
    const [f, t] = [gone / total, (gone + l) / total];
    uv.push(f, 0, f, 1, t, 1, f, 0, t, 1, t, 0);
    gone += l;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
const traceMaterial = () =>
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { lit: { value: 0 }, wake: { value: 0 }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform float lit, wake, time;
      void main(){
        float on = smoothstep(vUv.x - .02, vUv.x + .02, lit * 1.04);
        float head = exp(-pow((vUv.x - lit) * 16., 2.)) * step(lit, .995) * step(.005, lit);
        float pulse = exp(-pow((fract(time * .45) * 1.3 - .15 - vUv.x) * 14., 2.)) * wake;
        gl_FragColor = vec4(vec3(1., .74, .36) * (.05 + .2 * on + .3 * wake * on + 1.6 * head + 1.5 * pulse), 1.);
      }`,
  });
function Trace({ i }: { i: number }) {
  const [g, m] = useMemo(() => [traceGeometry(i), traceMaterial()], [i]);
  useEffect(
    () => () => {
      g.dispose();
      m.dispose();
    },
    [g, m]
  );
  const run = useRef(0);
  useFrame((_, raw) => {
    const still = stageBridge.motionReduced(), dt = Math.min(raw, 0.05);
    const on = open[i] > 0.02;
    run.current = still ? Number(on) : Math.max(0, Math.min(1, run.current + (on ? dt / 0.55 : -dt / 0.8)));
    m.uniforms.lit.value = run.current;
    const { hover, front } = useStand.getState();
    const near = Number(hover === i || front === i);
    m.uniforms.wake.value += (near - m.uniforms.wake.value) * (still ? 1 : 1 - Math.exp(-6 * dt));
    if (!still) m.uniforms.time.value += dt;
  });
  return <mesh geometry={g} material={m} position={[0, TABLE_Y + 0.03, 0]} renderOrder={1} raycast={() => undefined} />;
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

/** Large enough to be read from the middle of the hall: the far ones are larger. */
const letter = (i: number) => (i === 0 ? 0.66 : 0.74 + 0.16 * (1 - Math.abs(i - 4) / 3));
/** Where the plate of an exhibit is, in the hall. */
export function plateOf(i: number, out: THREE.Vector3): THREE.Vector3 {
  const { x, z, yaw } = placeOf(i);
  const d = i ? 5 : 5.1;
  return out.set(x + Math.sin(yaw) * d, TABLE_Y + letter(i) * 0.75, z + Math.cos(yaw) * d);
}
function NamePlate({ i }: { i: number }) {
  const text = EXHIBITS[i].name, h = letter(i), width = h * (text.length + 1.1);
  const lit = useRef<THREE.Group>(null);
  useFrame(() => {
    const { hover, front } = useStand.getState();
    lit.current!.visible = open[i] > 0.3 && (front === 0 && hover === i);
  });
  return (
    <group position={[0, TABLE_Y + h * 0.75, i ? 5 : 5.1]} rotation={[-0.38, 0, 0]}>
      <mesh material={material('brass')} castShadow raycast={() => undefined}>
        <boxGeometry args={[width, h * 1.5, 0.16]} />
      </mesh>
      <mesh material={material('blackSteel')} position={[0, 0, 0.05]} raycast={() => undefined}>
        <boxGeometry args={[width - 0.16, h * 1.5 - 0.16, 0.1]} />
      </mesh>
      <Engraving text={text} height={h * 1.16} glow color="#c9a469" weight={600} position={[0, 0, 0.115]} />
      <group ref={lit}>
        <Engraving text={text} height={h * 1.16} glow color="#ffe2a6" weight={600} position={[0, 0, 0.12]} />
      </group>
    </group>
  );
}

const corner = new THREE.Vector3();
/** Lays the page's own button over every plate, so the keyboard and the screen reader find what the eye finds. */
function PlateButtons({ home }: { home: boolean }) {
  const last = useRef('');
  useFrame(({ camera, size }) => {
    if (!home || useStand.getState().front !== 0) return;
    const now = camera.matrixWorldInverse.elements.map((v) => v.toFixed(2)).join() + size.width + size.height;
    if (now === last.current) return;
    last.current = now;
    for (let i = 0; i < COUNT; i += 1) {
      const el = document.getElementById(`plate-${i}`);
      if (!el) return void (last.current = '');
      plateOf(i, corner);
      const away = corner.distanceTo(camera.position), unit = size.height / (2 * Math.tan((21 * Math.PI) / 180) * away);
      corner.project(camera);
      const w = letter(i) * (EXHIBITS[i].name.length + 1.1) * unit + 10, h = Math.max(24, letter(i) * 1.5 * unit + 8);
      const put = (k: string, v: number) => el.style.setProperty(k, `${v.toFixed(1)}px`);
      put('--w', w);
      put('--h', h);
      put('--x', ((corner.x + 1) / 2) * size.width - w / 2);
      put('--y', ((1 - corner.y) / 2) * size.height - h / 2);
    }
  });
  return null;
}

/** One place in the hall. A plain box answers the pointer for the whole machine. */
function Place({ i, shown, home, onEnter }: { i: number; shown: boolean; home: boolean; onEnter: (i: number) => void }) {
  const e = EXHIBITS[i];
  const at = placeOf(i);
  const Model = MODELS[e.id];
  const wake = useRef<Wake>({ k: 0, t: i * 3.7, since: 0, live: false });
  useFrame((_, raw) => {
    const w = wake.current;
    const { hover, entering, front } = useStand.getState();
    w.live = front === 0 || front === i;
    const dt = Math.min(raw, 0.05);
    const on = hover === i || entering === i || (home && i > 0 && front === i);
    if (stageBridge.motionReduced()) {
      w.k = on ? 1 : 0;
      w.since = on ? 60 : 0;
    } else {
      w.k += (Number(on) - w.k) * (1 - Math.exp(-(on ? 3.4 : 2.2) * dt));
      w.t += dt;
      w.since = on ? w.since + dt : w.k < 0.02 ? 0 : w.since;
    }
  });
  const over = (e2: ThreeEvent<PointerEvent>) => {
    if (!home || walk.held) return;
    e2.stopPropagation();
    useStand.setState({ hover: i });
    document.body.style.cursor = 'pointer';
    sfx('hover');
  };
  const out = () => {
    if (useStand.getState().hover === i) useStand.setState({ hover: null });
    if (!walk.held) document.body.style.cursor = '';
  };
  const click = (e2: ThreeEvent<MouseEvent>) => {
    if (!home || e2.delta > 6) return;
    e2.stopPropagation();
    if (useStand.getState().front === i) {
      if (i > 0) onEnter(i);
    } else showExhibit(i);
  };
  return (
    <group position={[at.x, 0, at.z]} rotation={[0, at.yaw, 0]}>
      {i === 0 ? (
        <Forged name="cradle" make={forgeCradle} />
      ) : (
        <group position={[0, TABLE_Y, 0]}>
          <Forged name="plinth" make={forgePlinth} />
        </group>
      )}
      <NamePlate i={i} />
      {Model && shown ? (
        <group position={[0, PLINTH_Y, 0]}>
          <Model wake={wake} />
        </group>
      ) : null}
      {i > 0 ? (
        <mesh visible={false} position={[0, PLINTH_Y + 2.2, 0.6]} onPointerOver={over} onPointerOut={out} onClick={click}>
          <boxGeometry args={[8.4, 8.2, 7.6]} />
        </mesh>
      ) : home ? (
        <FarConsole over={over} out={out} click={click} />
      ) : null}
    </group>
  );
}
/** While the visitor stands at an application, a click on the console brings the whole hall back instead of working its controls. */
function FarConsole({ over, out, click }: { over: (e: ThreeEvent<PointerEvent>) => void; out: () => void; click: (e: ThreeEvent<MouseEvent>) => void }) {
  const front = useStand((s) => s.front);
  if (front === 0) return null;
  return (
    <mesh visible={false} position={[0, 0.8, 0]} onPointerOver={over} onPointerOut={out} onClick={click}>
      <boxGeometry args={[14.6, 5, 9]} />
    </mesh>
  );
}

const DIR = new THREE.Vector3(...SUN.look).sub(new THREE.Vector3(...SUN.at)).normalize();
const HOLE = (i: number) => (i ? 5.7 : 9.2);
const heartAt = (i: number) => {
  const { x, z } = placeOf(i);
  return new THREE.Vector3(x, i ? PLINTH_Y + 1.6 : -0.6, z);
};
const gobo = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
/**
 * One lamp for the whole hall: a plate with eight round holes hangs in front of the key light, and
 * every hole has its shutter. Nothing of the plate is drawn except its shadow.
 */
function Gobo() {
  const { at, q, depth, holes } = useMemo(() => {
    const at = new THREE.Vector3(...SUN.at).addScaledVector(DIR, 3);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), DIR);
    const back = q.clone().invert();
    const holes = Array.from({ length: COUNT }, (_, i) => {
      const p = heartAt(i).sub(at).applyQuaternion(back);
      return new THREE.Vector3(p.x, p.y, 0);
    });
    const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    depth.onBeforeCompile = (shader) => {
      shader.uniforms.holes = { value: holes };
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec2 vPlate;\nvoid main() {\n  vPlate = position.xy;');
      shader.fragmentShader = shader.fragmentShader.replace(
        'void main() {',
        `varying vec2 vPlate;\nuniform vec3 holes[${COUNT}];\nvoid main() {\n  for (int i = 0; i < ${COUNT}; i++) if (distance(vPlate, holes[i].xy) < holes[i].z) discard;`
      );
    };
    return { at, q, depth, holes };
  }, []);
  useEffect(() => () => depth.dispose(), [depth]);
  useFrame(() => holes.forEach((h, i) => (h.z = HOLE(i) * open[i])));
  return (
    <mesh position={at} quaternion={q} material={gobo} customDepthMaterial={depth} castShadow frustumCulled={false} raycast={() => undefined}>
      <planeGeometry args={[150, 150]} />
    </mesh>
  );
}

const beamMaterial = () =>
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { gain: { value: 0 }, time: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN, vV;
      void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vN, vV; uniform float gain, time;
      void main(){
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.4);
        float fall = smoothstep(0.0, .22, vUv.y) * smoothstep(1., .45, vUv.y);
        float drift = .86 + .14*sin(vUv.x*37. + time*.21 + sin(vUv.y*5. + time*.13)*2.);
        gl_FragColor = vec4(vec3(1.,.9,.74) * edge * fall * drift * gain, 1.);
      }`,
  });
const BEAM = 26;
/** The light over one exhibit made visible: brighter under the pointer, thinner over the others. */
function Beam({ i }: { i: number }) {
  const mat = useMemo(beamMaterial, []);
  useEffect(() => () => mat.dispose(), [mat]);
  const { mid, q } = useMemo(() => {
    const foot = heartAt(i);
    foot.addScaledVector(DIR, (TABLE_Y - foot.y) / DIR.y);
    return { mid: foot.addScaledVector(DIR, -BEAM / 2), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), DIR) };
  }, [i]);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05), still = stageBridge.motionReduced();
    const { hover, front } = useStand.getState();
    const chosen = hover ?? front;
    const goal = open[i] * (chosen === i ? 0.085 : chosen > 0 ? 0.022 : 0.05);
    const u = mat.uniforms;
    u.gain.value += (goal - u.gain.value) * (still ? 1 : 1 - Math.exp(-7 * dt));
    if (!still) u.time.value += dt;
  });
  const r = HOLE(i);
  return (
    <mesh position={mid} quaternion={q} material={mat} renderOrder={3} raycast={() => undefined}>
      <cylinderGeometry args={[r * 0.62, r, BEAM, 56, 1, true]} />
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
      o.position.set(Math.sin(a) * 66, 7, -16 + Math.cos(a) * 66);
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
export default function Hall({ home, high, focus, onEnter }: { home: boolean; high: boolean; /** The console's pixel the opening begins with. */ focus: number; onEnter: (i: number) => void }) {
  const [count, setCount] = useState(1);
  useEffect(() => {
    if (count >= COUNT) return;
    const id = window.setTimeout(() => setCount((n) => n + 1), 60);
    return () => window.clearTimeout(id);
  }, [count]);
  // nearest first, whichever exhibit the visitor starts at
  const [order] = useState(() => Array.from({ length: COUNT }, (_, i) => i).sort((a, b) => Math.abs(offset(a, walk.pos)) - Math.abs(offset(b, walk.pos))));
  const root = useRef<THREE.Group>(null);
  const sunk = useRef(home ? 0 : 1);
  const settled = useRef(0);
  useFrame(({ gl }, raw) => {
    const still = stageBridge.motionReduced();
    sunk.current += (Number(!home) - sunk.current) * (still ? 1 : 1 - Math.exp(-(home ? 4 : 7) * Math.min(raw, 0.05)));
    const g = root.current!;
    g.position.y = -16 * sunk.current;
    g.visible = sunk.current < 0.96;
    if (stepLamps(raw, (i) => sfx('relay', { pitch: 0.55 + 0.05 * Math.abs(i - 4), gain: 0.8, pan: (i - 4) / 5 }))) gl.shadowMap.needsUpdate = true;
    // all of it has been drawn a few times: the opening may look at it now
    if (count >= COUNT && !opening.ready && (settled.current += 1) > 8) opening.ready = true;
  });
  return (
    <group ref={root}>
      <Floor />
      {EXHIBITS.map((_, i) => (
        <Place key={i} i={i} shown={order.indexOf(i) < count} home={home} onEnter={onEnter} />
      ))}
      {EXHIBITS.map((_, i) => (i ? <Trace key={i} i={i} /> : null))}
      <PlateButtons home={home} />
      <Colonnade />
      {high ? <Gobo /> : null}
      {EXHIBITS.map((_, i) => <Beam key={i} i={i} />)}
      <Letters focus={focus} sunk={sunk} />
      <Dust count={high ? 90 : 24} spread={26} height={16} />
    </group>
  );
}
