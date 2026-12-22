import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import type { Piece } from '../../../platform/exhibits/forge.tsx';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { endOf, PASS, RPM, SECTORS, TRACKS, TURN } from '../engine/drive.ts';
import type { Cell } from '../engine/files.ts';
import type { Run } from '../model.ts';
import { clock, stageAt, trackAt } from './clock.ts';
import { DECKS, type DiskParts } from './forge.ts';
import { ARM, armAngle, blockUnder, headAngle, headAt, INNER_TRACK, PIVOT, PLATTER, RIM_TRACK, STAND, trackRadius, trackUnder, turnOf } from './layout.ts';
import { MagneticLayer, type Glow } from './Surface.tsx';

const unseen = () => undefined;
export const Pieces = ({ of, cast = true }: { of: readonly Piece[]; cast?: boolean }) => of.map((p, i) => <mesh key={i} geometry={p.geometry} material={p.material} castShadow={cast} receiveShadow raycast={unseen} />);

const TRACK_LIST = Array.from({ length: TRACKS }, (_, t) => t);
const nearest = (angle: number) => TRACK_LIST.reduce((best, t) => (Math.abs(armAngle(t) - angle) < Math.abs(armAngle(best) - angle) ? t : best), 0);
const DIGIT_AT = 2.84;
const flagAt = (track: number): [number, number] => {
  const [x, y] = headAt(track);
  return [x - 0.2, y + 0.62];
};

/** A rule across the platter, so a track can be told by its number. */
function Ruler() {
  return (
    <group position={[-(INNER_TRACK + RIM_TRACK) / 2, 0, 0.3]}>
      <Block mat="plastic" tint="#0c1318" size={[RIM_TRACK - INNER_TRACK + 0.34, 0.44, 0.04]} bevel={0.02} cast={false} />
      {[0, 5, 10, 15].map((t) => (
        <group key={t} position={[(INNER_TRACK + RIM_TRACK) / 2 - trackRadius(t), 0, 0.025]}>
          <Engraving glow text={String(t)} height={0.27} weight={700} color="#bfe9f2" position={[0, 0.06, 0]} />
          <mesh position={[0, -0.15, 0.002]} raycast={unseen}>
            <planeGeometry args={[0.024, 0.12]} />
            <meshBasicMaterial color="#bfe9f2" toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** What the picture does to time, riveted to the casting: it changes with every run. */
function SpeedPlate({ active }: { active: boolean }) {
  const [slow, setSlow] = useState(clock.slow);
  useFrame(() => {
    if (active && clock.slow !== slow) setSlow(clock.slow);
  });
  return (
    <group position={[4.0, 2.62, 0.33]}>
      <Block mat="plastic" tint="#0b1115" size={[2.5, 0.74, 0.05]} bevel={0.03} cast={false} />
      <Engraving glow text={`${RPM.toLocaleString('en-US')} 转/分`} height={0.31} weight={600} color="#bcd3df" position={[0, 0.165, 0.032]} />
      <Engraving glow text={`画面放慢 ${slow} 倍`} height={0.31} weight={600} color="#ffc65a" position={[0, -0.165, 0.032]} />
    </group>
  );
}

/** The open disk on its stand. It shows a run while there is one, and otherwise where the arm rests. */
export function DriveUnit({ parts, cells, rest, active, run, seen, wanted = [], aim = null, onAim, onMove, onSector, children }: {
  parts: DiskParts;
  cells: readonly (Cell | null)[];
  /** Track the arm rests on between runs. */
  rest: number;
  /** The clock belongs to this bench. */
  active: boolean;
  run: Run | null;
  /** Blocks read by the run before this one: they stay lit. */
  seen: readonly number[];
  /** Blocks somebody is looking for. */
  wanted?: readonly number[];
  /** A second, see-through arm shows where the real one will be sent. */
  aim?: number | null;
  onAim?: (track: number | null) => void;
  onMove?: (track: number, now: number) => void;
  onSector?: (block: number, now: number) => void;
  children?: ReactNode;
}) {
  const plate = useRef<THREE.Group>(null), disc = useRef<THREE.Group>(null), arm = useRef<THREE.Group>(null), spark = useRef<THREE.Mesh>(null), ring = useRef<THREE.Mesh>(null), ghost = useRef<THREE.Group>(null), ghostRing = useRef<THREE.Mesh>(null);
  const head = useRef(rest), from = useRef(rest), heat = useRef(new Float32Array(TRACKS * SECTORS)), read = useRef(new Uint8Array(TRACKS * SECTORS)), upTo = useRef({ n: -1, part: -1, op: 0 }), knock = useRef(0), knocked = useRef(-1);
  const [held, setHeld] = useState<number | null>(null);
  const target = held ?? aim;
  const ghostAngle = useSpring(armAngle(target ?? rest), 900, 60);
  const start = useBenchDrag(Boolean(onMove));
  const { hot, handlers } = useHot(Boolean(onMove), 'grab');
  const { handlers: discHandlers } = useHot(Boolean(onSector), 'pointer');

  useFrame((_, dt) => {
    if (!active) return;
    const film = clock.film, m = run && film?.run.n === run.n ? clock.moment : null;
    disc.current!.rotation.z = turnOf(clock.shown);
    const warm = heat.current, fade = Math.exp(-3.2 * Math.min(dt, 0.05));
    for (let i = 0; i < warm.length; i += 1) warm[i] *= fade;
    let lit = 0;
    if (m && run) {
      const { ops } = run.parts[m.part], mark = upTo.current;
      if (mark.n !== run.n || mark.part !== m.part) {
        upTo.current = { n: run.n, part: m.part, op: 0 };
        read.current.fill(0);
        knocked.current = -1;
        from.current = head.current;
      }
      if (m.op < 0) head.current = from.current + (ops[0].from - from.current) * m.lead * m.lead * (3 - 2 * m.lead);
      else {
        const op = ops[m.op];
        head.current = trackAt(op, m.time);
        for (; upTo.current.op < m.op; upTo.current.op += 1) read.current[ops[upTo.current.op].block] = 1;
        if (op.seek && m.time < op.start + op.seek && knocked.current !== m.op) {
          knocked.current = m.op;
          const at = performance.now();
          if (at - knock.current > 90) {
            knock.current = at;
            sfx('relay', { gain: 0.32, pitch: 1.5 - 0.04 * Math.abs(op.from - Math.floor(op.block / SECTORS)) });
          }
        }
        const stage = stageAt(op, m.time);
        if (stage === 'transfer' || stage === 'done') {
          lit = 1;
          warm[op.block] = 1;
          if (m.time >= endOf(op)) read.current[op.block] = 1;
        }
      }
    } else {
      if (upTo.current.n !== -1) upTo.current = { n: -1, part: -1, op: 0 };
      const k = stageBridge.motionReduced() ? 1 : 1 - Math.exp(-9 * Math.min(dt, 0.05));
      head.current += (rest - head.current) * k;
    }
    arm.current!.rotation.z = armAngle(head.current);
    ring.current!.scale.setScalar(trackRadius(head.current));
    spark.current!.scale.setScalar(0.55 + 0.75 * lit);
    const g = ghost.current!;
    g.visible = ghostRing.current!.visible = target !== null;
    if (target !== null) {
      g.rotation.z = ghostAngle.current;
      ghostRing.current!.scale.setScalar(trackRadius(target));
    }
  });
  const glow = useMemo((): Glow => {
    const lasting = new Set(seen), sought = new Set(wanted);
    return {
      hot: (b) => heat.current[b],
      seen: (b) => (read.current[b] || (!run && lasting.has(b)) ? 1 : 0),
      wanted: (b) => (sought.has(b) ? (stageBridge.motionReduced() ? 0.8 : 0.62 + 0.38 * Math.sin(performance.now() / 260)) : 0),
    };
  }, [seen, run, wanted]);
  // a new arrangement has not been read yet
  useEffect(() => void read.current.fill(0), [cells]);
  // nothing moves for those who asked for it, but what was read still lights up
  useEffect(() => {
    if (!run || !active || !stageBridge.motionReduced()) return;
    read.current.fill(0);
    for (const o of run.parts[run.parts.length - 1].ops) read.current[o.block] = 1;
  }, [run, active]);
  const blur = () => (active && !stageBridge.motionReduced() ? THREE.MathUtils.smoothstep(clock.turned, 0.1, 0.24) : 0);

  const grab = (e: ThreeEvent<PointerEvent>) => {
    const g = plate.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld), g.localToWorld(new THREE.Vector3(0, 0, 0.16)));
    const angleOf = (p: THREE.Vector3) => {
      const q = g.worldToLocal(p.clone());
      return Math.atan2(q.y - PIVOT[1], q.x - PIVOT[0]);
    };
    const rested = armAngle(rest), grip = angleOf(e.ray.intersectPlane(plane, new THREE.Vector3()) ?? e.point);
    let track = rest;
    const send = (t: number | null) => {
      setHeld(t);
      onAim?.(t);
    };
    send(rest);
    start(e, {
      plane,
      move(p) {
        const next = nearest(rested + angleOf(p) - grip);
        if (next === track) return;
        track = next;
        sfx('tick', { gain: 0.6, pitch: 1.25 - track * 0.025 });
        send(track);
      },
      finish(commit) {
        send(null);
        if (!commit) return;
        sfx('relay', { gain: 0.7 });
        onMove!(track, Math.round(clock.shown));
      },
    });
  };
  const touch = (e: ThreeEvent<MouseEvent>) => {
    if (!onSector || e.delta > 6) return;
    e.stopPropagation();
    const q = plate.current!.worldToLocal(e.point.clone());
    const block = blockUnder(q.x, q.y, turnOf(clock.shown));
    if (block === null || trackUnder(q.x, q.y) === null) return;
    sfx('press');
    onSector(block, Math.round(clock.shown));
  };

  return (
    <group position={[...STAND.at]} rotation={[STAND.lean, 0, 0]} scale={STAND.scale}>
      <group ref={plate}>
        <Pieces of={parts.pieces.chassis} />
        <group ref={disc}>
          {DECKS.map((z, i) => (
            <mesh key={z} geometry={parts.platter} material={parts.mirror} position={[0, 0, z]} castShadow={!i} receiveShadow raycast={unseen} />
          ))}
          <Pieces of={parts.pieces.hub} />
          <group position={[0, 0, 0.034]}>
            <MagneticLayer cells={cells} glow={glow} blur={blur} />
          </group>
          {Array.from({ length: SECTORS }, (_, s) => {
            const a = headAngle(DIGIT_AT) - ((s + 0.5) * PASS * Math.PI * 2) / TURN;
            return <Engraving key={s} glow text={String(s)} height={0.32} weight={700} color={wanted.length === 1 && wanted[0] % SECTORS === s ? '#ffc65a' : '#a9bfcc'} position={[DIGIT_AT * Math.cos(a), DIGIT_AT * Math.sin(a), 0.036]} rotation={[0, 0, a - Math.PI / 2]} />;
          })}
        </group>
        <mesh position={[0, 0, 0.05]} {...discHandlers} onClick={onSector ? touch : undefined} visible={false}>
          <circleGeometry args={[PLATTER, 48]} />
        </mesh>
        <mesh ref={ring} position={[0, 0, 0.04]} raycast={unseen} renderOrder={4}>
          <ringGeometry args={[0.992, 1.008, 160]} />
          <meshBasicMaterial color="#9fe8f4" transparent opacity={0.5} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh ref={ghostRing} position={[0, 0, 0.044]} raycast={unseen} renderOrder={4} visible={false}>
          <ringGeometry args={[0.98, 1.02, 160]} />
          <primitive object={parts.aim} attach="material" />
        </mesh>
        <group ref={arm} position={[PIVOT[0], PIVOT[1], 0]}>
          <Pieces of={parts.pieces.comb} />
          <mesh ref={spark} position={[ARM, 0, 0.11]} raycast={unseen}>
            <sphereGeometry args={[0.055, 16, 12]} />
            <meshBasicMaterial color={hot ? '#fff3cf' : '#ffd37a'} toneMapped={false} />
          </mesh>
          {onMove ? (
            <group {...handlers} onPointerDown={grab}>
              <mesh visible={false} position={[ARM / 2 + 0.1, 0, 0.2]}>
                <boxGeometry args={[ARM + 0.5, 0.95, 0.5]} />
              </mesh>
              <mesh visible={false} position={[ARM, 0, 0.2]}>
                <boxGeometry args={[1.1, 1.1, 0.5]} />
              </mesh>
            </group>
          ) : null}
        </group>
        <group ref={ghost} position={[PIVOT[0], PIVOT[1], 0.24]} visible={false}>
          <mesh geometry={parts.ghost} material={parts.aim} raycast={unseen} renderOrder={6} />
        </group>
        <Ruler />
        <SpeedPlate active={active} />
        {target !== null ? (
          <group position={[...flagAt(target), 0.62]}>
            <Block mat="plastic" tint="#1c1405" size={[1.5, 0.46, 0.05]} bevel={0.02} cast={false} />
            <Engraving glow text={`第 ${target} 道`} height={0.36} weight={700} color="#ffc65a" position={[0, 0, 0.032]} />
          </group>
        ) : null}
        {children}
      </group>
      {/* the jig it is clamped to */}
      <Block mat="aluminium" tint="#7d878f" size={[10.3, 0.4, 0.5]} position={[1.35, -3.62, -0.72]} bevel={0.06} />
      {[-2.6, 5.3].map((x) => (
        <group key={x}>
          <Block mat="blackSteel" size={[0.5, 0.5, 0.3]} position={[x, -3.44, 0.12]} bevel={0.06} />
          <Block mat="aluminium" tint="#6d767e" size={[0.44, 6.4, 0.34]} position={[x, -0.4, -1.42]} bevel={0.06} />
        </group>
      ))}
    </group>
  );
}
