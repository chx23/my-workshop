import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, Label, PulseRing, glowColor, lerpColor, type V3 } from '../../../platform/three/primitives.tsx';
import { ENCODING_NAMES, decodeInt, rangeOf, toBits, type IntEncoding } from '../engine/integers.ts';
import { D02_BITS, D02_ROUNDS, fmt4, fmtSigned, patternOf, sumOf, type D02Action, type D02State } from '../levels/D02.runtime.ts';
import { motionReduced, useFollowCamera, useOnChange, usePlaneDrag } from './stageKit.tsx';
import { bump, damp, ringSlotAt, seamStep } from './stageMath.ts';

/*
 * The 16 patterns stand in a ring, clockwise in binary order, 0000 at the back. Each column's
 * height is the value it holds in the encoding being viewed, so a continuous encoding is a
 * ramp and the place where the value jumps (the seam) is a cliff.
 */

const SIZE = 2 ** D02_BITS;
const R = 4.2;
const STEP_S = 0.24;

export const FLAG_COLORS: Readonly<Record<IntEncoding, string>> = {
  unsigned: COLORS.ink2,
  signMagnitude: COLORS.cyan,
  onesComplement: COLORS.world.algo,
  twosComplement: COLORS.gold,
  excess: COLORS.green,
};

function angleOf(p: number): number {
  return (p / SIZE) * Math.PI * 2;
}

function ringPoint(angle: number, r = R, y = 0): V3 {
  return [r * Math.sin(angle), y, -r * Math.cos(angle)];
}

function heightOf(view: IntEncoding, p: number): number {
  const f = fmt4(view);
  const { min, max } = rangeOf(f);
  const v = decodeInt(f, p);
  return 0.35 + ((v - min) / (max - min)) * 2.3;
}

/** Edges p → p+1 where the value jumps by more than one step. */
function seamsOf(view: IntEncoding): number[] {
  const f = fmt4(view);
  const out: number[] = [];
  for (let p = 0; p < SIZE; p += 1) {
    const a = decodeInt(f, p);
    const b = decodeInt(f, (p + 1) % SIZE);
    if (Math.abs(b - a) > 1) out.push(p);
  }
  return out;
}

/** The puck that rides the tops of the columns and walks the sum. */
function Marker({ state }: { state: D02State }) {
  const ref = useRef<THREE.Group>(null);
  const round = D02_ROUNDS[state.round];
  const anim = useRef<{ from: number; steps: number; t: number } | null>(null);
  const reduced = motionReduced();
  const add = round.kind === 'add' ? round : null;
  const start = add ? patternOf('twosComplement', add.a) : 0;
  const end = add ? sumOf(add).pattern : 0;
  const rest = add && state.walked[state.round] ? end : start;

  useEffect(() => {
    if (!add || state.walkTick === 0) return;
    anim.current = reduced ? null : { from: start, steps: add.b, t: 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.walkTick]);

  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const a = anim.current;
    if (a) {
      a.t += dt;
      const total = Math.abs(a.steps) * STEP_S;
      if (a.t >= total) anim.current = null;
      else {
        const k = a.t / STEP_S;
        const i = Math.floor(k);
        const f = k - i;
        const dir = Math.sign(a.steps);
        const p0 = (((a.from + dir * i) % SIZE) + SIZE) % SIZE;
        const p1 = (((p0 + dir) % SIZE) + SIZE) % SIZE;
        const ang0 = angleOf(p0);
        let ang1 = angleOf(p1);
        if (dir > 0 && ang1 < ang0) ang1 += Math.PI * 2;
        if (dir < 0 && ang1 > ang0) ang1 -= Math.PI * 2;
        const h = heightOf('twosComplement', p0) * (1 - f) + heightOf('twosComplement', p1) * f;
        const [x, , z] = ringPoint(ang0 + (ang1 - ang0) * f);
        g.position.set(x, h + 0.28 + Math.sin(f * Math.PI) * 0.45, z);
        return;
      }
    }
    const [x, , z] = ringPoint(angleOf(rest));
    g.position.set(x, heightOf('twosComplement', rest) + 0.28, z);
  });

  if (!add) return null;
  return (
    <group ref={ref}>
      <mesh>
        <cylinderGeometry args={[0.32, 0.32, 0.16, 28]} />
        <meshBasicMaterial color={glowColor(COLORS.cyan, 2.2)} toneMapped={false} />
      </mesh>
    </group>
  );
}


/* ---------------- dial, crack and the wheel of light ---------------- */

/** Level framing (D02.level.tsx uses it too, so the follow camera leans from the same view). */
export const D02_CAMERA = { position: [3, 16.5, 16], target: [3, -2.8, 0.6] } as const;
const CENTRE: V3 = [0, 1.2, 0];
/** Two's complement seam: the edge 0111 → 1000. */
const SEAM = SIZE / 2 - 1;
const RIM_IN = R + 0.46;
const RIM_OUT = R + 0.66;
const SPOKE_IN = 0.8;
const SPOKE_OUT = R - 0.52;
const PASS_REV_S = 1.15;
const PASS_REVS = 2;

const tangentOf = (ang: number): V3 => [Math.cos(ang), 0, Math.sin(ang)];

/** Circular distance (in slots) between slot centre `i` and a position `x` on the ring. */
function slotDist(i: number, x: number): number {
  const d = Math.abs((((i - x) % SIZE) + SIZE) % SIZE);
  return Math.min(d, SIZE - d);
}

function addTo(c: THREE.Color, add: THREE.Color, k: number): THREE.Color {
  c.r += add.r * k;
  c.g += add.g * k;
  c.b += add.b * k;
  return c;
}

/** Flat zigzag ribbon (local x across, `axis` along) for the seam crack. */
function crackGeometry(points: readonly [number, number][], width: number, vertical: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  points.forEach(([across, along], k) => {
    const w = width * (1 - (k / (points.length - 1)) * 0.6);
    if (vertical) pos.push(across - w, along, 0, across + w, along, 0);
    else pos.push(across - w, 0, along, across + w, 0, along);
    if (k > 0) {
      const a = (k - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

interface RingFxProps {
  view: IntEncoding;
  pick: number | null;
  dragging: { current: boolean };
  passed: boolean;
  /** Overflowing walk on screen: crossing step (−1 = none), replay key, persistent crack. */
  crack: { step: number; tick: number; active: boolean };
  columns: { current: (THREE.Group | null)[] };
  onCrack: () => void;
}

function RingFx({ view, pick, dragging, passed, crack, columns, onCrack }: RingFxProps) {
  const spokes = useRef<THREE.InstancedMesh>(null);
  const rim = useRef<THREE.InstancedMesh>(null);
  const caps = useRef<THREE.InstancedMesh>(null);
  const comet = useRef<THREE.Mesh>(null);
  const floorCrack = useRef<THREE.Mesh>(null);
  const bolt = useRef<THREE.Mesh>(null);
  const clock = useRef({ crack: 99, pass: -1, drag: 0, fired: true });
  const live = useRef({ pick, passed, crack });
  live.current = { pick, passed, crack };

  const geo = useMemo(() => {
    const half = (Math.PI / SIZE) * 0.84;
    const rimG = new THREE.RingGeometry(RIM_IN, RIM_OUT, 10, 1, Math.PI / 2 - half, half * 2).rotateX(-Math.PI / 2);
    const spokeG = new THREE.BoxGeometry(0.07, 0.02, SPOKE_OUT - SPOKE_IN).translate(0, 0.03, -(SPOKE_IN + SPOKE_OUT) / 2);
    const capG = new THREE.BoxGeometry(0.98, 0.03, 0.76);
    const zig = (n: number, len: number, amp: number, seed: number) =>
      Array.from({ length: n + 1 }, (_, k) => [k === 0 || k === n ? 0 : (((k * 7 + seed) % 5) / 4 - 0.5) * 2 * amp, (k / n) * len] as [number, number]);
    const floorG = crackGeometry(zig(9, 2.3, 0.2, 3), 0.07, false).translate(0, 0.025, -(R + 1.0));
    const boltG = crackGeometry(zig(8, 2.9, 0.16, 1), 0.05, true);
    return { rimG, spokeG, capG, floorG, boltG };
  }, []);
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);

  const mats = useMemo(() => {
    const add = () => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const crackM = new THREE.MeshBasicMaterial({ color: glowColor(COLORS.coral, 2.4), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const boltM = new THREE.MeshBasicMaterial({ color: glowColor('#ffd0d8', 2.6), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const cometM = new THREE.MeshBasicMaterial({ color: glowColor(COLORS.gold, 4), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    return { spokes: add(), rim: add(), caps: add(), crackM, boltM, cometM };
  }, []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  // instance transforms: spokes and rim pieces follow the slot angle; caps sit on the column tops
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const pos = new THREE.Vector3();
    const black = new THREE.Color(0, 0, 0);
    for (let p = 0; p < SIZE; p += 1) {
      const ang = angleOf(p);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -ang);
      m.compose(pos.set(0, 0, 0), q, one);
      spokes.current?.setMatrixAt(p, m);
      rim.current?.setMatrixAt(p, m);
      const [x, , z] = ringPoint(ang);
      m.compose(pos.set(x, heightOf(view, p) + 0.02, z), q, one);
      caps.current?.setMatrixAt(p, m);
      for (const mesh of [spokes.current, rim.current, caps.current]) mesh?.setColorAt(p, black);
    }
    for (const mesh of [spokes.current, rim.current, caps.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }, [view]);

  // a new overflowing walk: count down to the moment the puck crosses the seam
  useEffect(() => {
    if (crack.step < 0 || crack.tick === 0) return;
    clock.current.crack = motionReduced() ? 0 : -(crack.step + 0.5) * STEP_S;
    clock.current.fired = false;
  }, [crack.tick, crack.step]);

  useEffect(() => {
    clock.current.pass = passed ? (motionReduced() ? PASS_REV_S * PASS_REVS : 0) : -1;
  }, [passed]);

  const tone = useMemo(() => ({ c: new THREE.Color(), gold: new THREE.Color(COLORS.gold), coral: new THREE.Color(COLORS.coral), track: new THREE.Color(COLORS.ink3) }), []);

  useFrame((_, dt) => {
    const c = clock.current;
    const { pick: pk, crack: ck } = live.current;
    c.crack += dt;
    if (!c.fired && c.crack >= 0) {
      c.fired = true;
      onCrack();
    }
    c.drag = damp(c.drag, dragging.current ? 1 : 0, 10, dt);
    if (c.pass >= 0) c.pass += dt;

    const showCrack = ck.active && c.crack >= 0;
    const flash = showCrack ? Math.exp(-c.crack * 2.2) : 0;
    const wave = c.crack * 11;
    const sweeping = c.pass >= 0 && c.pass < PASS_REV_S * PASS_REVS + 0.4;
    const head = c.pass >= 0 ? (c.pass / PASS_REV_S) * SIZE : -1;
    const lit = c.pass >= 0 ? Math.min(1, c.pass / (PASS_REV_S * PASS_REVS)) : 0;

    for (let p = 0; p < SIZE; p += 1) {
      const first = head >= 0 ? THREE.MathUtils.clamp(head - p + 1, 0, 1) : 0;
      const near = sweeping ? bump(slotDist(p, head % SIZE), 0, 2.4) : 0;
      const passGlow = first * (0.35 + 0.35 * lit) + near * 1.4;
      const red = showCrack ? flash * (0.35 + 1.1 * bump(slotDist(p, SEAM + 0.5), wave, 3)) + (p === SEAM || p === SEAM + 1 ? 0.28 : 0) : 0;
      // rim: faint track, gold where picked, coral wave on overflow, gold wheel on pass
      tone.c.copy(tone.track).multiplyScalar(0.16);
      if (pk === p) tone.c.copy(tone.gold).multiplyScalar(0.7 + c.drag * 0.8);
      addTo(addTo(tone.c, tone.gold, passGlow), tone.coral, red);
      rim.current?.setColorAt(p, tone.c);
      // spokes: the dial needle on the pick, every spoke on pass
      tone.c.setRGB(0, 0, 0);
      if (pk === p) tone.c.copy(tone.gold).multiplyScalar(0.45 + c.drag * 0.9);
      addTo(addTo(tone.c, tone.gold, passGlow * 0.8), tone.coral, red * 0.5);
      spokes.current?.setColorAt(p, tone.c);
      // caps: the column tops catch the sweep / the red flash
      addTo(addTo(tone.c.setRGB(0, 0, 0), tone.gold, near * 1.2 + first * lit * 0.25), tone.coral, red * 0.9);
      caps.current?.setColorAt(p, tone.c);
    }
    for (const mesh of [spokes.current, rim.current, caps.current]) if (mesh?.instanceColor) mesh.instanceColor.needsUpdate = true;

    const cm = comet.current;
    if (cm) {
      cm.visible = sweeping;
      if (sweeping) {
        const [x, , z] = ringPoint(angleOf(head), (RIM_IN + RIM_OUT) / 2, 0.12);
        cm.position.set(x, 0.12, z);
        mats.cometM.opacity = Math.min(1, (PASS_REV_S * PASS_REVS + 0.4 - c.pass) * 2.5);
      }
    }

    mats.crackM.opacity = showCrack ? 0.55 + flash * 0.45 : 0;
    if (floorCrack.current) floorCrack.current.visible = showCrack;
    mats.boltM.opacity = showCrack ? flash : 0;
    if (bolt.current) bolt.current.visible = showCrack && flash > 0.02;

    // the two columns either side of the seam jolt apart and stay split while it is cracked
    const gap = showCrack ? 0.07 + 0.22 * flash * Math.cos(c.crack * 34) * Math.exp(-c.crack * 3) : 0;
    for (const p of [SEAM, SEAM + 1]) {
      const g = columns.current[p];
      if (!g) continue;
      const ang = angleOf(p);
      const [x, , z] = ringPoint(ang);
      const [tx, , tz] = tangentOf(ang);
      const s = p === SEAM ? -gap : gap;
      g.position.set(x + tx * s, 0, z + tz * s);
    }
  });

  const seamAng = angleOf(SEAM + 0.5);
  const [bx, , bz] = ringPoint(seamAng, R + 0.42);
  return (
    <group>
      <instancedMesh ref={spokes} args={[geo.spokeG, mats.spokes, SIZE]} frustumCulled={false} />
      <instancedMesh ref={rim} args={[geo.rimG, mats.rim, SIZE]} frustumCulled={false} />
      <instancedMesh ref={caps} args={[geo.capG, mats.caps, SIZE]} frustumCulled={false} />
      <mesh ref={comet} material={mats.cometM} visible={false}>
        <sphereGeometry args={[0.2, 16, 12]} />
      </mesh>
      <mesh ref={floorCrack} geometry={geo.floorG} material={mats.crackM} rotation={[0, -seamAng, 0]} visible={false} />
      <mesh ref={bolt} geometry={geo.boltG} material={mats.boltM} position={[bx, 0.05, bz]} rotation={[0, -seamAng, 0]} visible={false} />
    </group>
  );
}

/** The index arm takes the shorter route across the two's complement wrap. */
function Dial({ slot, overflow }: { slot: number | null; overflow: boolean }) {
  const hand = useRef<THREE.Group>(null);
  const marks = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < SIZE * 8; i++) {
      const angle = angleOf(i / 8);
      matrix.makeScale(i % 8 ? 0.024 : 0.055, 0.035, i % 8 ? 0.095 : 0.24);
      matrix.premultiply(new THREE.Matrix4().makeRotationY(-angle));
      matrix.setPosition(...ringPoint(angle, R - 0.81, 0.072));
      marks.current?.setMatrixAt(i, matrix);
    }
    if (marks.current) marks.current.instanceMatrix.needsUpdate = true;
  }, []);
  useFrame((_, dt) => {
    const g = hand.current;
    if (!g || slot === null) return;
    const diff = -angleOf(slot) - g.rotation.y;
    g.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * (motionReduced() ? 1 : 1 - Math.exp(-16 * dt));
  });
  const color = overflow ? COLORS.coral : COLORS.gold;
  return (
    <group>
      <instancedMesh ref={marks} args={[undefined, undefined, SIZE * 8]}>
        <boxGeometry />
        <meshStandardMaterial color={COLORS.ink} metalness={0.74} roughness={0.28} />
      </instancedMesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.065, 0]}>
        <torusGeometry args={[R - 1.02, 0.055, 8, 96]} />
        <meshStandardMaterial color={COLORS.ink2} roughness={0.21} metalness={0.87} />
      </mesh>
      <group ref={hand} visible={slot !== null}>
        <mesh position={[0, 0.15, -1.75]}>
          <boxGeometry args={[0.075, 0.06, 3.5]} />
          <meshStandardMaterial color={color} metalness={0.72} emissive={color} emissiveIntensity={0.45} />
        </mesh>
        <mesh position={[0, 0.15, -3.36]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.17, 0.4, 4]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      </group>
      <mesh position={[0, 0.14, 0]}>
        <cylinderGeometry args={[0.21, 0.27, 0.25, 12]} />
        <meshStandardMaterial color={COLORS.ink} metalness={0.85} roughness={0.26} />
      </mesh>
    </group>
  );
}

export function RingScene({ state, dispatch, autoPlaying, phase, grade }: LevelViewProps<D02State, D02Action>) {
  const round = D02_ROUNDS[state.round];
  const view = state.view;
  const f = fmt4(view);
  const seams = useMemo(() => seamsOf(view), [view]);
  const pick = state.picks[state.round];
  const add = round.kind === 'add' ? round : null;
  const sum = add ? sumOf(add) : null;
  const walked = add ? state.walked[state.round] : false;
  const passed = phase === 'result' && Boolean(grade?.passed);
  const flags = round.kind === 'find'
    ? D02_ROUNDS.flatMap((r, i) => (r.kind === 'find' && state.picks[i] !== null ? [{ encoding: r.encoding, pattern: state.picks[i] as number, current: i === state.round }] : []))
    : [];
  const columns = useRef<(THREE.Group | null)[]>([]);
  const crossing = add && sum?.overflow ? seamStep(patternOf('twosComplement', add.a), add.b, SIZE, SEAM) : -1;

  const arc = useMemo<V3[] | null>(() => {
    if (!add || !walked) return null;
    const a0 = angleOf(patternOf('twosComplement', add.a));
    const pts: V3[] = [];
    const n = Math.abs(add.b) * 6;
    for (let i = 0; i <= n; i += 1) pts.push(ringPoint(a0 + (i / n) * add.b * ((Math.PI * 2) / SIZE), R - 1.05, 0.08));
    return pts;
  }, [add, walked]);

  /* drag along the ring = pick; camera leans towards the pick, a walk's landing, the seam when it cracks */
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const drag = usePlaneDrag(
    (pt) => {
      const p = ringSlotAt(pt.x, pt.z, SIZE);
      if (p === pickRef.current) return;
      pickRef.current = p;
      sfx('tick', { pitch: 0.8 + p / 40, gain: 0.5 });
      dispatch({ type: 'pick', pattern: p });
    },
    () => {
      if (pickRef.current !== null) cam.follow(colTop(pickRef.current), 0.32);
    }
  );
  const cam = useFollowCamera(D02_CAMERA, CENTRE, phase, () => drag.dragging.current);
  const colTop = (p: number): V3 => {
    const [x, , z] = ringPoint(angleOf(p));
    return [x, heightOf(view, p), z];
  };
  useOnChange(pick, () => {
    if (pick !== null) cam.follow(colTop(pick), 0.32);
  });
  useOnChange(state.round, () => cam.home());
  useOnChange(state.walkTick, () => {
    if (sum && !sum.overflow) cam.follow(colTop(sum.pattern), 0.32);
  });
  useOnChange(passed, () => passed && cam.home());
  const onCrack = () => cam.follow(ringPoint(angleOf(SEAM + 0.5), R, 1.2), 0.4, 0.86);

  const interactive = !autoPlaying;
  const grab = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return;
    drag.start(e, Math.max(0.3, e.point.y));
  };

  return (
    <group>
      <DieFloor size={36} color={COLORS.world.bits} />
      <Dial slot={add ? (walked ? sum!.pattern : patternOf('twosComplement', add.a)) : pick} overflow={Boolean(walked && sum?.overflow)} />
      <group onPointerDown={grab}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} onPointerOver={() => interactive && (document.body.style.cursor = 'grab')} onPointerOut={() => (document.body.style.cursor = '')}>
          <ringGeometry args={[R - 1.0, R + 0.95, 64]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        {Array.from({ length: SIZE }, (_, p) => {
          const ang = angleOf(p);
          const h = heightOf(view, p);
          const [x, , z] = ringPoint(ang);
          const v = decodeInt(f, p);
          const t = (h - 0.35) / 2.3;
          const isPick = pick === p;
          const isStart = add !== null && patternOf('twosComplement', add.a) === p;
          const color = isPick ? COLORS.gold : lerpColor(COLORS.bit0, COLORS.world.bits, 0.25 + t * 0.6);
          const [lx, , lz] = ringPoint(ang, R + 1.05);
          return (
            <group key={p}>
              <group ref={(g) => void (columns.current[p] = g)} position={[x, 0, z]} rotation={[0, -ang, 0]}>
                <ChipBlock
                  position={[0, h / 2, 0]}
                  size={[0.92, h, 0.7]}
                  color={color}
                  glow={isPick ? 1 : isStart ? 0.6 : passed ? 0.5 : 0.12 + t * 0.25}
                  onClick={
                    interactive
                      ? (e) => {
                          e.stopPropagation();
                          dispatch({ type: 'pick', pattern: p });
                        }
                      : undefined
                  }
                />
              </group>
              <Label position={[lx, 0.1, lz]} tone={isPick ? 'gold' : isStart ? 'cyan' : 'default'} size="sm">
                <span className="mono">{toBits(p, D02_BITS)}</span> {fmtSigned(v)}
              </Label>
            </group>
          );
        })}
      </group>

      <RingFx
        view={view}
        pick={pick}
        dragging={drag.dragging}
        passed={passed}
        crack={{ step: crossing, tick: state.walkTick, active: Boolean(add && walked && sum?.overflow) }}
        columns={columns}
        onCrack={onCrack}
      />

      {seams.map((p) => {
        const ang = (angleOf(p) + angleOf(p + 1)) / 2;
        const [x, , z] = ringPoint(ang);
        return (
          <group key={`seam-${p}`}>
            <group position={[x, 1.5, z]} rotation={[0, -ang, 0]}>
              <mesh>
                <boxGeometry args={[0.06, 3, 1.1]} />
                <meshBasicMaterial color={glowColor(COLORS.coral, 1.6)} transparent opacity={0.55} toneMapped={false} />
              </mesh>
            </group>
            {view === 'twosComplement' || seams.length <= 2 ? (
              <Label position={[x * 1.3, 3.25, z * 1.3]} tone="coral" size="sm">
                接缝 {fmtSigned(decodeInt(f, p))} → {fmtSigned(decodeInt(f, (p + 1) % SIZE))}
              </Label>
            ) : null}
          </group>
        );
      })}

      {flags.map(({ encoding, pattern, current }) => {
        const ang = angleOf(pattern);
        const [x, , z] = ringPoint(ang);
        const top = heightOf(view, pattern);
        const offset = ['signMagnitude', 'onesComplement', 'twosComplement', 'excess'].indexOf(encoding) * 0.18 - 0.27;
        return (
          <group key={encoding} position={[x + offset, top, z]}>
            <mesh position={[0, 0.5, 0]}>
              <cylinderGeometry args={[0.025, 0.025, 1, 8]} />
              <meshBasicMaterial color={glowColor(FLAG_COLORS[encoding], 1.4)} toneMapped={false} />
            </mesh>
            <mesh position={[0.14, 0.88, 0]}>
              <boxGeometry args={[0.28, 0.18, 0.02]} />
              <meshBasicMaterial color={glowColor(FLAG_COLORS[encoding], current ? 2.4 : 1.2)} toneMapped={false} />
            </mesh>
          </group>
        );
      })}

      <Marker state={state} />
      {arc ? <GlowLine points={arc} color={sum?.overflow ? COLORS.coral : COLORS.cyan} width={3} /> : null}

      <Label position={[0, 1.5, 0]} tone="dim" size="sm">
        {add ? '补码加法' : `正在用${ENCODING_NAMES[view]}读数`}
      </Label>
      <Label position={[0, 0.45, 0]} tone={add && walked ? (sum?.overflow ? 'coral' : 'green') : 'gold'} size="lg">
        {add
          ? walked && sum
            ? `${fmtSigned(add.a)} + ${fmtSigned(add.b)} → ${sum.bits} = ${fmtSigned(sum.value)}${sum.overflow ? '，溢出' : ''}`
            : `${fmtSigned(add.a)} + ${fmtSigned(add.b)} = ?`
          : `找 ${fmtSigned(round.kind === "find" ? round.value : 0)}`}
      </Label>
      {pick === null && interactive ? (
        <Label position={[0, 0.05, R + 1.75]} tone="dim" size="sm">
          按住柱子沿着环拖动，也能选位置
        </Label>
      ) : null}
    </group>
  );
}
