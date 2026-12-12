import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { LevelViewProps, ResolvedQuality } from '../../../platform/contracts.ts';
import { Burst, COLORS, DieFloor, InstancedCells, Label, lerpColor, type CellSpec } from '../../../platform/three/primitives.tsx';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { readAt, type TmFrame, type TmRule, type TmStop } from '../engine/turing.ts';
import { describeRule, symbolText } from '../levels/tmTable.ts';
import { GLIDE_AT, ETCH_AT } from './tapeArm.ts';
import { BAND_H, CELL, RAIL_Y, SHOULDER, TIP, TapeArm, TapeBand, TapeCell, newTapeClock, symbolColor, useTapeKit } from './tapeParts.tsx';

export { symbolColor };

/** At most this many cells either side of the view centre. */
const HALF = 6;
/** Never fewer: the head may sit up to 3 cells off centre and must stay labelled. */
const MIN_HALF = 4;
const HISTORY = 6;
const ROW_GAP = 0.62;
/** Camera distance both tape levels frame the tape from (their `camera` is [0, 2.6, 17.5] → [0, -0.4, 0]). */
const VIEW_Z = 17.5;
const FOLLOW_Y = -0.4;
/** Pass show repeats calmly while the result is up. */
const PASS_PERIOD_S = 6.5;
/** The show waits for the platform's generic celebration (light column, sparks) to settle first. */
const PASS_DELAY_S = 1.6;
/** Share of the head's offset from the view centre the camera pans by (the tape already re-centres itself). */
const FOLLOW_LEAN = 0.45;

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
  /** Level phase: the camera follows the head only in play / result. */
  readonly phase?: LevelViewProps<unknown, unknown>['phase'];
  /** Plays the level's pass show (tape lights left to right, the arm salutes). */
  readonly passed?: boolean;
  /** Clicking the arm runs one step (the panel's own `step` action). */
  readonly onStep?: () => void;
}

/** Centre of the written stretch, nudged so the head stays within three cells of it. */
function viewCentre(frame: TmFrame): number {
  const { left, cells } = frame.tape;
  const mid = cells.length > 0 ? Math.round(left + (cells.length - 1) / 2) : frame.head;
  return Math.max(frame.head - 3, Math.min(frame.head + 3, mid));
}

/** A pinch roller turns exactly the distance travelled by the strip along its tangent. */
function PinchRoller({ x, high, strip }: { x: number; high: boolean; strip: { current: THREE.Group | null } }) {
  const drum = useRef<THREE.Group>(null);
  const radius = 0.29;
  useFrame(() => {
    if (drum.current && strip.current) drum.current.rotation.z = -strip.current.position.x / radius;
  });
  const notches = useMemo(() => {
    const dots: CellSpec[] = [];
    for (let k = 0; k < (high ? 12 : 6); k++) {
      const a = k * Math.PI / (high ? 6 : 3);
      dots.push({ position: [0.21 * Math.sin(a), 0.21 * Math.cos(a), 0.185], scale: [0.043, 0.043, 0.03], color: k ? COLORS.ink2 : COLORS.gold });
    }
    return dots;
  }, [high]);
  return (
    <group position={[x, -BAND_H / 2 - radius - 0.05, 0]}>
      <mesh position-z={-0.29}>
        <boxGeometry args={[0.48, 1.19, 0.18]} />
        <meshStandardMaterial color={COLORS.ink3} metalness={0.9} roughness={0.33} />
      </mesh>
      <group ref={drum}>
        <mesh rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[radius, radius, 0.35, high ? 40 : 16]} />
          <meshStandardMaterial color={COLORS.oxide2} metalness={0.46} roughness={0.42} />
        </mesh>
        <mesh position-z={0.19} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.14, 0.16, 0.08, 6]} />
          <meshStandardMaterial color={COLORS.ink} metalness={0.81} roughness={0.25} />
        </mesh>
        <InstancedCells size={1} cells={notches} emissive={0.22} />
      </group>
    </group>
  );
}

function StateLamps({ states, current, stop }: { states: readonly string[]; current: string; stop: TmStop | null }) {
  const perRow = states.length > 5 ? Math.ceil(states.length / 2) : states.length;
  return (
    <group position={[0, 4.3, -0.6]}>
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
 * How many cells fit either side of the centre at the tape plane for the current canvas aspect,
 * measured from the levels' framing distance (not the live camera, which follows the head and
 * flies the intro), so a narrow (workspace) stage shows a shorter strip instead of clipping cells.
 */
function useVisibleHalf(): number {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  if (!(camera instanceof THREE.PerspectiveCamera) || size.height === 0) return HALF;
  const halfWidth = VIEW_Z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (size.width / size.height);
  return Math.max(MIN_HALF, Math.min(HALF, Math.floor(halfWidth / CELL - 0.5)));
}

export function TapeScene({ frames, step, fired, states, stop, quality, title, phase, passed = false, onStep }: TapeSceneProps) {
  const still = stageBridge.motionReduced();
  const frame = frames[Math.min(step, frames.length - 1)];
  const centre = viewCentre(frame);
  const half = useVisibleHalf();
  const strip = useRef<THREE.Group>(null);
  const carriage = useRef<THREE.Group>(null);
  const clockState = useThree((s) => s.clock);
  const kit = useTapeKit();
  const clock = useMemo(newTapeClock, []);
  clock.cells = 2 * half + 1;
  const prev = step > 0 ? frames[step - 1] : null;
  const wrotePos = prev && fired ? prev.head : null;

  // A single forward step is choreographed: the stylus etches the old cell, then the tape glides.
  const [spark, setSpark] = useState(0);
  const lastStep = useRef(step);
  useLayoutEffect(() => {
    const forward = step === lastStep.current + 1 && prev !== null && !stageBridge.motionReduced();
    lastStep.current = step;
    if (!forward || !prev) {
      clock.stepAt = -Infinity;
      return undefined;
    }
    clock.stepAt = clockState.elapsedTime;
    clock.from = prev.head;
    clock.fromCentre = viewCentre(prev);
    if (wrotePos === null) return undefined;
    const id = window.setTimeout(() => setSpark((k) => k + 1), ETCH_AT * 1000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, still]);

  // Pass show: restart the wave every few seconds while the result is up (once and steady if motion is reduced).
  useEffect(() => {
    if (!passed) {
      clock.passAt = -Infinity;
      clock.passStatic = false;
      return undefined;
    }
    clock.passStatic = still;
    clock.passAt = clockState.elapsedTime + (still ? 0 : PASS_DELAY_S);
    if (still) return undefined;
    const id = window.setInterval(() => {
      clock.passAt = clockState.elapsedTime;
    }, PASS_PERIOD_S * 1000);
    return () => window.clearInterval(id);
  }, [passed, still, clock, clockState]);

  // Camera follows the head along the tape (only when it moves, and never while the player drags).
  const followed = useRef(false);
  useEffect(() => {
    if (!followed.current) {
      followed.current = true;
      return;
    }
    if (phase !== 'play' && phase !== 'result') return;
    const cam = useStageCamera.getState();
    const c = cam.controls;
    if (!c || c.currentAction !== 0) return;
    cam.focusPoint([(frame.head - centre) * CELL * FOLLOW_LEAN, FOLLOW_Y, 0], c.distance);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame.head, centre]);

  useFrame((st, dt) => {
    const instant = stageBridge.motionReduced();
    const k = instant ? 1 : 1 - Math.exp(-dt * 9);
    const holding = !instant && st.clock.elapsedTime - clock.stepAt < GLIDE_AT;
    const stripX = -(holding ? clock.fromCentre : centre) * CELL;
    const headX = (holding ? clock.from : frame.head) * CELL;
    if (strip.current) strip.current.position.x += (stripX - strip.current.position.x) * k;
    if (carriage.current) carriage.current.position.x += (headX - carriage.current.position.x) * k;
  });

  const halted = frame.state === 'HALT';
  const lampColor = halted ? COLORS.green : stop === 'stuck' || stop === 'limit' ? COLORS.coral : COLORS.cyan;
  const lampTone = halted ? 'green' : stop === 'stuck' ? 'coral' : 'cyan';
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
  const bandWidth = (2 * half + 1.6) * CELL;

  return (
    <group>
      <DieFloor size={40} y={-5.6} color={COLORS.world.theory} />
      <StateLamps states={states} current={frame.state} stop={stop} />
      <TapeBand width={bandWidth} />
      {[-1, 1].map((sign) => (
        <group key={sign}>
          <PinchRoller x={sign * (half - 0.54)} high={quality === 'high'} strip={strip} />
          <mesh position={[sign * (bandWidth / 2 - 0.15), RAIL_Y / 2, SHOULDER[2]]}>
            <cylinderGeometry args={[0.095, 0.13, RAIL_Y, 12]} />
            <meshStandardMaterial color={COLORS.ink2} metalness={0.82} roughness={0.23} />
          </mesh>
        </group>
      ))}
      {/* overhead rail the read/write carriage runs on */}
      <mesh position={[0, RAIL_Y, SHOULDER[2]]}>
        <boxGeometry args={[bandWidth, 0.06, 0.12]} />
        <meshPhysicalMaterial color="#3a4080" metalness={0.9} roughness={0.2} clearcoat={1} emissive={COLORS.world.theory} emissiveIntensity={0.1} />
      </mesh>
      <group ref={strip}>
        {positions.map((p) => (
          <TapeCell
            key={p}
            p={p}
            sym={readAt(frame.tape, p)}
            before={p === wrotePos && prev ? readAt(prev.tape, p) : undefined}
            index={p - (centre - half)}
            // the outermost cells fade out: the tape keeps going past the edge of the stage
            faded={Math.abs(p - centre) >= half}
            clock={clock}
            kit={kit}
          />
        ))}
        <group ref={carriage} position={[frame.head * CELL, 0, 0]}>
          <TapeArm color={lampColor} state={frame.state} tone={lampTone} clock={clock} onStep={phase === 'play' && !stop ? onStep : undefined} />
          {/* read window marker under the cell the head is on */}
          <mesh position={[0, -BAND_H / 2 - 0.1, 0.02]}>
            <boxGeometry args={[0.86, 0.045, 0.05]} />
            <meshBasicMaterial color={lampColor} toneMapped={false} />
          </mesh>
        </group>
        {/* etch sparks; mounted from the start (parked out of sight until the first write) so the first spray does not hitch */}
        <Burst
          position={spark > 0 && wrotePos !== null ? [wrotePos * CELL, TIP[1] - 0.08, TIP[2]] : [0, -60, 0]}
          color={COLORS.gold}
          trigger={spark}
          count={quality === 'low' ? 8 : 16}
          speed={1.8}
          size={0.045}
          life={0.55}
          gravity={4}
        />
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
