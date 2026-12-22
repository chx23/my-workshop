import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Forged, lamp, printed, roundedRect, washer, type Forge } from './forge.tsx';
import { BLOCKS, CELL, changedBlocks, drawFrame, FRAMES } from './horse.ts';
import { ramp, smooth, type ExhibitProps } from './wake.ts';

const REELS = [[-1.32, 5.05], [1.32, 5.05]] as const;
const REEL = 1.2;
const PACK = [0.98, 0.66] as const;
const SCREEN = { w: 3.7, h: 2.775, at: [2.35, 3.85, -2.0], yaw: -0.5 } as const;
/** The viewing strip stands on the front of the plinth, bent to its edge. */
const BEND = 3.72, STRIP = 1.2;
const EDGE = 26;
const PER_FRAME = (STRIP * CELL.w) / (CELL.h + EDGE * 2);

function forgeProjector(f: Forge) {
  f.block('iron', [3.7, 0.36, 2.1], [0, 0.2, 0], { r: 0.1 });
  for (const x of [-1.5, 1.5]) for (const z of [-0.75, 0.75]) f.rod('rubber', 0.22, 0.12, [x, 0.02, z]);
  f.block('enamel', [2.7, 3.1, 1.2], [0, 1.95, -0.1], { r: 0.22, tint: '#3d5a52' });
  f.block('aluminium', [2.2, 2.6, 0.06], [0, 1.98, 0.52], { r: 0.03 });
  for (const x of [-1, 1]) for (const y of [0.8, 3.16]) f.rod('steel', 0.055, 0.04, [x, y, 0.565], { rot: [Math.PI / 2, 0, 0] });
  // lamp house at the back, slotted so that its own light leaks out
  f.rod('blackSteel', 0.68, 2.0, [-1.72, 2.2, -0.1]);
  f.rod('brass', 0.71, 0.08, [-1.72, 3.2, -0.1]);
  f.turned('blackSteel', [[0, 0.42], [0.3, 0.4], [0.52, 0.2], [0.6, 0]], [-1.72, 3.24, -0.1]);
  for (let i = 0; i < 7; i += 1) f.ring(lamp('#ffb45a', 1.5), 0.684, 0.012, [-1.72, 1.5 + i * 0.22, -0.1]);
  // reel arms
  for (const [x, y] of REELS) {
    const dx = x * 0.42, len = Math.hypot(x - dx, y - 3.2) + 0.2;
    f.block('blackSteel', [0.34, len, 0.2], [(x + dx) / 2, (3.2 + y) / 2, 0.12], { rot: [0, 0, -Math.atan2(x - dx, y - 3.2)], r: 0.06 });
    f.rod('steel', 0.2, 0.34, [x, y, 0.16], { rot: [Math.PI / 2, 0, 0] });
  }
  // lens: three stepped barrels in brass and black
  const side: [number, number, number] = [0, 0, Math.PI / 2];
  f.rod('blackSteel', 0.56, 0.3, [1.45, 2.35, 0.2], { rot: side });
  f.rod('brass', 0.46, 0.5, [1.78, 2.35, 0.2], { rot: side });
  f.rod('blackSteel', 0.52, 0.26, [2.1, 2.35, 0.2], { rot: side });
  f.rod('brass', 0.4, 0.3, [2.34, 2.35, 0.2], { rot: side });
  for (let i = 0; i < 4; i += 1) f.ring('steel', 0.525, 0.014, [2.02 + i * 0.055, 2.35, 0.2], { rot: side });
  f.rod(lamp('#ffe4b0', 2.6), 0.31, 0.02, [2.5, 2.35, 0.2], { rot: side });
  f.ring('steel', 0.34, 0.03, [2.5, 2.35, 0.2], { rot: side });
  // sprockets, rollers and the gate
  for (const [x, y] of [[0.55, 3.05], [0.55, 1.2], [-0.62, 0.98]] as const) {
    f.rod('steel', 0.27, 0.5, [x, y, 0.8], { rot: [Math.PI / 2, 0, 0] });
    f.rod('blackSteel', 0.12, 0.6, [x, y, 0.82], { rot: [Math.PI / 2, 0, 0] });
    for (let k = 0; k < 10; k += 1) f.block('steel', [0.05, 0.05, 0.06], [x + 0.28 * Math.cos(k * 0.628), y + 0.28 * Math.sin(k * 0.628), 0.97], { rot: [0, 0, k * 0.628] });
  }
  f.block('blackSteel', [0.24, 1.0, 0.46], [0.98, 2.28, 0.76], { r: 0.04 });
  f.block('brass', [0.1, 1.06, 0.1], [1.12, 2.28, 1.0], { r: 0.02 });
  f.rod('brass', 0.32, 0.12, [-0.45, 2.1, 0.62], { rot: [Math.PI / 2, 0, 0] });
  f.rod('blackSteel', 0.2, 0.3, [-0.45, 2.1, 0.7], { rot: [Math.PI / 2, 0, 0] });
  f.block('ceramic', [0.07, 0.24, 0.02], [-0.45, 2.17, 0.86]);
  // film between the reels, along the rollers
  const path: [number, number][] = [[1.32 + PACK[1] * 0.1, 5.05 - PACK[1]], [0.84, 3.1], [0.84, 2.75], [0.86, 1.7], [0.84, 1.16], [0.5, 0.92], [-0.6, 0.7], [-0.9, 0.96], [-1.32 - PACK[0] * 0.98, 4.9]];
  for (let i = 1; i < path.length; i += 1) {
    const [x0, y0] = path[i - 1], [x1, y1] = path[i];
    f.block('plastic', [Math.hypot(x1 - x0, y1 - y0) + 0.03, 0.024, 0.4], [(x0 + x1) / 2, (y0 + y1) / 2, 0.8], { rot: [0, 0, Math.atan2(y1 - y0, x1 - x0)], tint: '#3a2413', r: 0.004 });
  }
  f.tube('blackSteel', [[-0.7, 3.5, -0.1], [-0.55, 3.95, -0.1], [0.55, 3.95, -0.1], [0.7, 3.5, -0.1]], 0.08, { tension: 0.2 });
}
function forgeReel(f: Forge, pack: number) {
  const s = washer(REEL, 0.1);
  for (let k = 0; k < 5; k += 1) {
    const h = new THREE.Path(), a = (k / 5) * Math.PI * 2;
    h.absarc(0.72 * Math.cos(a), 0.72 * Math.sin(a), 0.29, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  f.cut('aluminium', s, 0.045, [0, 0, 0.62], { bevel: 0.01, curve: 48 });
  f.cut('aluminium', washer(REEL, 0.1), 0.03, [0, 0, 0.18], { bevel: 0.006, curve: 48 });
  f.rod('plastic', pack, 0.4, [0, 0, 0.41], { rot: [Math.PI / 2, 0, 0], tint: '#35200f' });
  for (let r = 0.4; r < pack; r += 0.09) f.ring('plastic', r, 0.006, [0, 0, 0.612], { rot: [Math.PI / 2, 0, 0], tint: '#6a4120', sides: 60 });
  f.rod('blackSteel', 0.26, 0.5, [0, 0, 0.44], { rot: [Math.PI / 2, 0, 0] });
  f.rod('brass', 0.09, 0.2, [0, 0, 0.76], { rot: [Math.PI / 2, 0, 0] });
  f.block('steel', [0.3, 0.07, 0.07], [0, 0, 0.8], { r: 0.02 });
}
function forgeScreen(f: Forge) {
  const { w, h } = SCREEN;
  const frame = roundedRect(w + 0.34, h + 0.34, 0.12);
  frame.holes.push(new THREE.Path(roundedRect(w, h, 0.03).getPoints(6).reverse()));
  f.cut('walnut', frame, 0.2, [0, 0, -0.1], { bevel: 0.03 });
  f.block('blackSteel', [w + 0.1, h + 0.1, 0.06], [0, 0, -0.08]);
  f.rod('steel', 0.09, 2.6, [0, -h / 2 - 1.2, -0.12]);
  f.rod('brass', 0.14, 0.2, [0, -h / 2 - 0.28, -0.12]);
  for (const a of [0.5, 2.6, 4.7]) f.rod('blackSteel', 0.06, 1.7, [0.62 * Math.cos(a), -h / 2 - 1.95, -0.12 + 0.62 * Math.sin(a)], { rot: [-0.72 * Math.sin(a), 0, 0.72 * Math.cos(a)] });
}
/** Rails and end posts that hold the strip; a brass window marks the frame now on the screen. */
function forgeTrack(f: Forge) {
  const arc = (y: number, r: number, wire: number) => {
    const pts = Array.from({ length: 25 }, (_, i) => {
      const a = -SPAN + (i / 24) * SPAN * 2;
      return [BEND * Math.sin(a) * r, y, BEND * Math.cos(a) * r] as const;
    });
    f.tube('brass', pts, wire, { steps: 90 });
  };
  arc(0.12, 1.006, 0.05);
  arc(0.12 + STRIP + 0.06, 1.006, 0.035);
  for (const s of [-1, 1]) {
    const x = BEND * Math.sin(SPAN * s), z = BEND * Math.cos(SPAN);
    f.rod('blackSteel', 0.24, STRIP + 0.36, [x, 0.12 + STRIP / 2, z]);
    f.rod('brass', 0.3, 0.07, [x, 0.12 + STRIP + 0.2, z]);
    f.rod('brass', 0.3, 0.07, [x, 0.05, z]);
    f.ball('brass', 0.09, [x, 0.12 + STRIP + 0.28, z]);
  }
  const g = PER_FRAME / 2 + 0.03;
  for (const s of [-1, 1]) f.block('brass', [0.06, STRIP + 0.24, 0.07], [s * g, 0.14 + STRIP / 2, BEND + 0.06], { r: 0.015 });
  f.block('brass', [g * 2 + 0.06, 0.06, 0.07], [0, 0.14 + STRIP + 0.09, BEND + 0.06], { r: 0.015 });
}
const SPAN = 0.98;

interface Reelful {
  readonly strip: THREE.Texture;
  readonly frame: THREE.Texture;
  readonly changes: readonly (readonly boolean[])[];
}
let reelful: Reelful | null = null;
function film(): Reelful {
  if (reelful) return reelful;
  const strip = printed(CELL.w * FRAMES, CELL.h + EDGE * 2, (c, w, h) => {
    c.fillStyle = '#1b0f06';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < FRAMES; i += 1) {
      c.save();
      c.translate(i * CELL.w + 5, EDGE + 4);
      c.scale((CELL.w - 10) / CELL.w, (CELL.h - 8) / CELL.h);
      drawFrame(c, i, 0, 0);
      c.restore();
    }
    c.fillStyle = '#e9b566';
    for (let i = 0; i < FRAMES * 5; i += 1) for (const y of [6, h - 20]) {
      c.beginPath();
      c.roundRect(i * (CELL.w / 5) + 9, y, 14, 14, 3);
      c.fill();
    }
  });
  strip.wrapS = THREE.RepeatWrapping;
  const looks: Uint8ClampedArray[] = [];
  const frame = printed(CELL.w * FRAMES, CELL.h, (c) => {
    for (let i = 0; i < FRAMES; i += 1) {
      drawFrame(c, i, i * CELL.w, 0);
      looks.push(c.getImageData(i * CELL.w, 0, CELL.w, CELL.h).data);
    }
  });
  frame.wrapS = THREE.RepeatWrapping;
  frame.repeat.set(1 / FRAMES, 1);
  reelful = { strip, frame, changes: looks.map((now, i) => changedBlocks(looks[(i + FRAMES - 1) % FRAMES], now)) };
  return reelful;
}

function bentStrip(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(BEND, BEND, STRIP, 72, 1, true, -SPAN, SPAN * 2);
  const uv = g.getAttribute('uv');
  const frames = (BEND * SPAN * 2) / PER_FRAME;
  // frame boundaries fall so that a whole frame rests inside the brass window
  for (let i = 0; i < uv.count; i += 1) uv.setX(i, ((uv.getX(i) - 0.5) * frames + 0.5) / FRAMES);
  return g;
}
function beamCone(): THREE.BufferGeometry {
  // from the lens to the four corners of the screen, in the exhibit's own space
  const { w, h, at, yaw } = SCREEN;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
  const corner = (x: number, y: number) => new THREE.Vector3((x * w) / 2, (y * h) / 2, 0.06).applyQuaternion(q).add(new THREE.Vector3(...at));
  const c = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  const pos: number[] = [], uv: number[] = [];
  for (let i = 0; i < 4; i += 1) {
    const a = c[i], b = c[(i + 1) % 4];
    pos.push(...LENS.toArray(), ...a.toArray(), ...b.toArray());
    uv.push(0.5, 1, 0, 0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
const BODY = { at: [-1.75, 0.02, -0.7] as const, yaw: 0.42 };
const LENS = new THREE.Vector3(2.5, 2.35, 0.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), BODY.yaw).add(new THREE.Vector3(...BODY.at));
const beam = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
  uniforms: { gain: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: 'varying vec2 vUv; uniform float gain; void main(){ gl_FragColor = vec4(vec3(1.,.83,.55) * (.05 + .2*pow(clamp(vUv.y,0.,1.),1.6)) * gain, 1.); }',
});
const stripMat = new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide, color: new THREE.Color(1.05, 1.0, 0.92) });
const screenMat = new THREE.MeshBasicMaterial({ toneMapped: false });
const blockMat = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.55, depthWrite: false, color: new THREE.Color('#3fd0c4').multiplyScalar(1.4) });

/** Kept for every later visit, like the forged parts. */
let shapes: { bent: THREE.BufferGeometry; cone: THREE.BufferGeometry } | null = null;

/**
 * A film projector. Asleep it steps frame by frame, so each still picture can be looked at; awake
 * it runs fast enough for the stills to become a gallop, then marks which blocks really changed.
 */
export function VideoExhibit({ wake }: ExhibitProps) {
  const reels = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const blocks = useRef<THREE.InstancedMesh>(null);
  const { strip, frame, changes } = useMemo(film, []);
  const { bent, cone } = useMemo(() => {
    stripMat.map = strip;
    screenMat.map = frame;
    return (shapes ??= { bent: bentStrip(), cone: beamCone() });
  }, [strip, frame]);
  const s = useRef({ p: 0, shown: -1, marks: -1 });
  const m = useMemo(() => new THREE.Matrix4(), []);
  useFrame((_, raw) => {
    const w = wake.current;
    const o = s.current;
    if (!w.live && o.shown >= 0) return;
    const rate = 1.1 + 9.4 * smooth(w.k);
    o.p += w.since > 50 ? 0 : rate * Math.min(raw, 0.05);
    const whole = Math.floor(o.p), part = o.p - whole;
    // the claw pulls one frame down and lets it rest; at speed the rest disappears
    const moved = whole + THREE.MathUtils.lerp(ramp(part, 0.55, 1), part, w.k);
    strip.offset.x = (moved % FRAMES) / FRAMES;
    reels.forEach((r, i) => (r.current!.rotation.z = (-moved * 0.34) / PACK[i]));
    const now = whole % FRAMES;
    beam.uniforms.gain.value = 0.75 + 0.25 * w.k + (w.k > 0.5 ? 0.1 * Math.sin(o.p * 6.28) : 0);
    const marks = Math.round(ramp(w.since, 2.6, 3.4) * w.k * 8) / 8;
    if (now === o.shown && marks === o.marks) return;
    o.shown = now;
    o.marks = marks;
    frame.offset.x = now / FRAMES;
    const cw = SCREEN.w / BLOCKS.cols, ch = SCREEN.h / BLOCKS.rows;
    changes[now].forEach((changed, i) => {
      const k = changed ? marks * 0.9 : 0;
      m.makeScale(cw * k, ch * k, 1).setPosition(((i % BLOCKS.cols) + 0.5) * cw - SCREEN.w / 2, SCREEN.h / 2 - (Math.floor(i / BLOCKS.cols) + 0.5) * ch, 0);
      blocks.current!.setMatrixAt(i, m);
    });
    blocks.current!.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <group position={[...BODY.at]} rotation={[0, BODY.yaw, 0]}>
        <Forged name="projector" make={forgeProjector} />
        {REELS.map(([x, y], i) => (
          <group key={x} ref={reels[i]} position={[x, y, 0]}>
            <Forged name={`film-reel${i}`} make={(f) => forgeReel(f, PACK[i])} />
          </group>
        ))}
      </group>
      <group position={[...SCREEN.at]} rotation={[0, SCREEN.yaw, 0]}>
        <Forged name="screen" make={forgeScreen} />
        <mesh position={[0, 0, 0.04]} material={screenMat} raycast={() => undefined}>
          <planeGeometry args={[SCREEN.w, SCREEN.h]} />
        </mesh>
        <instancedMesh ref={blocks} position={[0, 0, 0.06]} args={[undefined, blockMat, BLOCKS.cols * BLOCKS.rows]} frustumCulled={false} raycast={() => undefined}>
          <planeGeometry />
        </instancedMesh>
      </group>
      <mesh geometry={cone} material={beam} renderOrder={4} raycast={() => undefined} />
      <Forged name="track" make={forgeTrack} />
      <mesh geometry={bent} material={stripMat} position={[0, 0.14 + STRIP / 2, 0]} raycast={() => undefined} />
    </group>
  );
}
