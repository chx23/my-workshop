import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ResolvedQuality } from '../../../platform/contracts.ts';
import { COLORS, ChipBlock, DieFloor, InstancedCells, Label, lerpColor, type CellSpec } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { BLANK, readAt, type TmFrame, type TmRule, type TmStop } from '../engine/turing.ts';
import { describeRule, symbolText } from '../levels/tmTable.ts';

const CELL = 1.0;
/** Cells drawn on each side of the view centre. */
/** At most this many cells either side of the view centre. */
const HALF = 6;
/** Never fewer: the head may sit up to 3 cells off centre and must stay labelled. */
const MIN_HALF = 4;
const HISTORY = 6;
const ROW_GAP = 0.62;

export function symbolColor(sym: string): string {
  switch (sym) {
    case '1':
      return COLORS.gold;
    case '0':
      return lerpColor(COLORS.bit0, COLORS.ink3, 0.35);
    case '*':
      return COLORS.cyan;
    case 'X':
      return COLORS.green;
    case 'Y':
      return COLORS.ink2;
    default:
      return lerpColor(COLORS.oxide2, COLORS.bit0, 0.4);
  }
}

export interface TapeSceneProps {
  /** Every frame of the run; `step` picks the one on show. */
  readonly frames: readonly TmFrame[];
  readonly step: number;
  /** Rule that produced the current frame (null at step 0). */
  readonly fired: TmRule | null;
  /** All state names to light up, HALT last. */
  readonly states: readonly string[];
  /** Set when the current frame is the run's last one. */
  readonly stop: TmStop | null;
  readonly quality: ResolvedQuality;
  readonly title?: string;
}

/** Centre of the written stretch, nudged so the head stays within three cells of it. */
function viewCentre(frame: TmFrame): number {
  const { left, cells } = frame.tape;
  const mid = cells.length > 0 ? Math.round(left + (cells.length - 1) / 2) : frame.head;
  return Math.max(frame.head - 3, Math.min(frame.head + 3, mid));
}

function StateLamps({ states, current, stop }: { states: readonly string[]; current: string; stop: TmStop | null }) {
  const perRow = states.length > 5 ? Math.ceil(states.length / 2) : states.length;
  return (
    <group position={[0, 2.9, -0.6]}>
      {states.map((s, i) => {
        const row = Math.floor(i / perRow);
        const col = i % perRow;
        const inRow = Math.min(perRow, states.length - row * perRow);
        const x = (col - (inRow - 1) / 2) * 1.9;
        const y = -row * 1.05;
        const on = s === current;
        const tone = on ? (s === 'HALT' ? 'green' : stop === 'stuck' ? 'coral' : 'cyan') : 'dim';
        const color = on ? (s === 'HALT' ? COLORS.green : stop === 'stuck' ? COLORS.coral : COLORS.cyan) : COLORS.ink3;
        return (
          <group key={s} position={[x, y, 0]}>
            <mesh>
              <sphereGeometry args={[on ? 0.2 : 0.13, 20, 20]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={on ? 2.2 : 0.25} toneMapped={!on} />
            </mesh>
            <Label position={[0, -0.42, 0]} size="sm" tone={tone}>
              <span className="mono">{s}</span>
            </Label>
          </group>
        );
      })}
    </group>
  );
}

/** Earlier configurations stacked under the live tape, newest on top, like the book's figures. */
function History({ frames, step, centre, half }: { frames: readonly TmFrame[]; step: number; centre: number; half: number }) {
  const cells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    for (let k = 1; k <= HISTORY; k += 1) {
      const f = frames[step - k];
      if (!f) break;
      const y = -1.05 - k * ROW_GAP;
      const fade = 0.25 + 0.5 * (k / HISTORY);
      for (let p = centre - half; p <= centre + half; p += 1) {
        const sym = readAt(f.tape, p);
        out.push({ position: [p * CELL, y, 0], scale: [0.86, 0.46, 0.1], color: lerpColor(symbolColor(sym), COLORS.wafer, fade) });
      }
      out.push({ position: [f.head * CELL, y - 0.3, 0.06], scale: [0.5, 0.07, 0.07], color: lerpColor(COLORS.cyan, COLORS.wafer, fade) });
    }
    return out;
  }, [frames, step, centre, half]);
  return <InstancedCells cells={cells} size={1} emissive={0.45} />;
}

/**
 * How many cells fit either side of the centre at the tape plane for the current canvas
 * aspect, so a narrow (workspace) stage shows a shorter strip instead of clipping cells.
 */
function useVisibleHalf(): number {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  if (!(camera instanceof THREE.PerspectiveCamera) || size.height === 0) return HALF;
  const dist = Math.abs(camera.position.z);
  const halfWidth = dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (size.width / size.height);
  return Math.max(MIN_HALF, Math.min(HALF, Math.floor(halfWidth / CELL - 0.5)));
}

export function TapeScene({ frames, step, fired, states, stop, quality, title }: TapeSceneProps) {
  const frame = frames[Math.min(step, frames.length - 1)];
  const centre = viewCentre(frame);
  const half = useVisibleHalf();
  const strip = useRef<THREE.Group>(null);
  const carriage = useRef<THREE.Group>(null);
  const instant = quality === 'low' || prefersReducedMotion();
  const prev = step > 0 ? frames[step - 1] : null;
  const wrotePos = prev && fired ? prev.head : null;

  useFrame((_, dt) => {
    const k = instant ? 1 : 1 - Math.exp(-dt * 9);
    if (strip.current) strip.current.position.x += (-centre * CELL - strip.current.position.x) * k;
    if (carriage.current) carriage.current.position.x += (frame.head * CELL - carriage.current.position.x) * k;
  });

  const halted = frame.state === 'HALT';
  const lampColor = halted ? COLORS.green : stop === 'stuck' || stop === 'limit' ? COLORS.coral : COLORS.cyan;
  const statusText = halted
    ? `停机，共 ${step} 步`
    : stop === 'stuck'
      ? `卡住：${frame.state} 读到 ${symbolText(readAt(frame.tape, frame.head))} 没有规则`
      : stop === 'limit'
        ? `跑了 ${step} 步还没停`
        : `第 ${step} 步`;
  const caption = stop ? statusText : fired && step > 0 ? describeRule(fired) : `第 0 步：状态 ${frame.state}，读写头在右端的 *`;

  const positions: number[] = [];
  for (let p = centre - half; p <= centre + half; p += 1) positions.push(p);

  return (
    <group>
      <DieFloor size={40} y={-5.6} color={COLORS.world.theory} />
      <StateLamps states={states} current={frame.state} stop={stop} />
      <group ref={strip}>
        {positions.map((p) => {
          const sym = readAt(frame.tape, p);
          const written = p === wrotePos;
          return (
            <group key={p}>
              <ChipBlock
                position={[p * CELL, 0, 0]}
                size={[0.88, 0.88, 0.14]}
                color={symbolColor(sym)}
                glow={written ? 1 : sym === BLANK ? 0.05 : 0.35}
                // the outermost cells fade out: the tape keeps going past the edge of the stage
                opacity={Math.abs(p - centre) >= half ? 0.3 : undefined}
              />
              {Math.abs(p - centre) <= half - 1 ? (
                <Label position={[p * CELL, 0, 0.12]} tone={sym === '1' ? 'gold' : sym === '*' ? 'cyan' : sym === BLANK ? 'dim' : 'default'} size="lg">
                  <span className="mono">{symbolText(sym)}</span>
                </Label>
              ) : null}
            </group>
          );
        })}
        <group ref={carriage} position={[frame.head * CELL, 0, 0]}>
          <ChipBlock position={[0, 1.02, 0]} size={[1.1, 0.42, 0.5]} color={lampColor} glow={0.85} />
          <mesh position={[0, 0.64, 0]} rotation={[Math.PI, 0, 0]}>
            <coneGeometry args={[0.16, 0.26, 4]} />
            <meshBasicMaterial color={lampColor} toneMapped={false} />
          </mesh>
          <mesh position={[0, -0.56, 0.02]}>
            <boxGeometry args={[0.9, 0.05, 0.05]} />
            <meshBasicMaterial color={lampColor} toneMapped={false} />
          </mesh>
          <Label position={[0, 1.02, 0.3]} tone={halted ? 'green' : stop === 'stuck' ? 'coral' : 'cyan'} size="sm">
            <span className="mono">{frame.state}</span>
          </Label>
        </group>
        <History frames={frames} step={step} centre={centre} half={half} />
      </group>
      <Label position={[0, -0.92, 0.3]} tone={halted ? 'green' : stop ? 'coral' : 'default'} size="md">
        {caption}
      </Label>
      {title ? (
        <Label position={[0, -5.25, 0]} tone="dim" size="md">
          {title}
        </Label>
      ) : null}
    </group>
  );
}
