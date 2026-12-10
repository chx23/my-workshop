import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, Label, PulseRing, glowColor, lerpColor, type V3 } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { ENCODING_NAMES, decodeInt, rangeOf, toBits, type IntEncoding } from '../engine/integers.ts';
import { D02_BITS, D02_ROUNDS, fmt4, fmtSigned, patternOf, sumOf, type D02Action, type D02State } from '../levels/D02.runtime.ts';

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
  const reduced = prefersReducedMotion();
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

export function RingScene({ state, dispatch, autoPlaying }: LevelViewProps<D02State, D02Action>) {
  const round = D02_ROUNDS[state.round];
  const view = state.view;
  const f = fmt4(view);
  const seams = useMemo(() => seamsOf(view), [view]);
  const pick = state.picks[state.round];
  const add = round.kind === 'add' ? round : null;
  const sum = add ? sumOf(add) : null;
  const walked = add ? state.walked[state.round] : false;
  const flags = round.kind === 'find'
    ? D02_ROUNDS.flatMap((r, i) => (r.kind === 'find' && state.picks[i] !== null ? [{ encoding: r.encoding, pattern: state.picks[i] as number, current: i === state.round }] : []))
    : [];

  const arc = useMemo<V3[] | null>(() => {
    if (!add || !walked) return null;
    const a0 = angleOf(patternOf('twosComplement', add.a));
    const pts: V3[] = [];
    const n = Math.abs(add.b) * 6;
    for (let i = 0; i <= n; i += 1) pts.push(ringPoint(a0 + (i / n) * add.b * ((Math.PI * 2) / SIZE), R - 1.05, 0.08));
    return pts;
  }, [add, walked]);

  return (
    <group>
      <DieFloor size={36} color={COLORS.world.bits} />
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
            <group position={[x, 0, z]} rotation={[0, -ang, 0]}>
              <ChipBlock
                position={[0, h / 2, 0]}
                size={[0.92, h, 0.7]}
                color={color}
                glow={isPick ? 1 : isStart ? 0.6 : 0.12 + t * 0.25}
                onClick={
                  autoPlaying
                    ? undefined
                    : (e) => {
                        e.stopPropagation();
                        dispatch({ type: 'pick', pattern: p });
                      }
                }
              />
            </group>
            <Label position={[lx, 0.1, lz]} tone={isPick ? 'gold' : isStart ? 'cyan' : 'default'} size="sm">
              <span className="mono">{toBits(p, D02_BITS)}</span> {fmtSigned(v)}
            </Label>
          </group>
        );
      })}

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
      {add && walked && sum?.overflow ? <PulseRing position={ringPoint(angleOf(SIZE / 2 - 0.5), R, 0.06)} color={COLORS.coral} radius={1.6} trigger={state.walkTick} /> : null}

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
    </group>
  );
}
