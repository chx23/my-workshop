import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Crank } from '../../../../platform/three/kit/handling.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { BLANK, readAt, type TmFrame, type TmStop } from '../../engine/turing.ts';
import { Jewel, Plate, Print, useGeometry, useNotches } from '../kit.tsx';
import { ETCH_AT, etchDip, solveArm } from '../tapeArm.ts';
import { gear, paperMap, ribbon } from '../paper.ts';
import { MOON } from './Room.tsx';
import { ATTIC_CAMERAS } from './layout.ts';

/** Width of one cell and where the tape runs. */
export const CELL = 1;
export const TAPE_Y = 0.72;
export const TAPE_Z = 1.55;
const RAIL_Y = 2.3;
const RAIL_Z = 0.1;
const SHOULDER: V3 = [0, -0.06, 0.34];
const L1 = 0.85, L2 = 0.75, LS = 0.42;
const STYLUS = Math.PI - 0.42;
const EYE = ATTIC_CAMERAS[0].position;
/** Cells drawn either side of the middle. */
const HALF = 9;
/** The tape only moves under the machine when the head would leave this reach. */
const REACH = 5;

const paper = new THREE.MeshStandardMaterial({ map: null, color: '#cdc3ae', roughness: 0.92, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.35 });
const outside = new THREE.MeshBasicMaterial({ map: null, color: '#dfe6ff', side: THREE.DoubleSide, fog: false, toneMapped: false });
const shine = new THREE.MeshBasicMaterial({ color: '#ffd98a', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });

/** Ink colours of the symbols a tape can hold. */
export const INK: Readonly<Record<string, string>> = { '0': '#24405e', '1': '#8a2f14', '*': '#1d1408', X: '#255c3b', Y: '#5a2b6b' };

interface Ends {
  readonly out: THREE.BufferGeometry;
  readonly sky: THREE.BufferGeometry;
}

/** Where the paper leaves the machine on the right: over a roller, up through the skylight, out to the moon. */
function useEnds(window: V3): Ends {
  const [x, y, z] = window;
  const out = useGeometry(
    () =>
      ribbon(
        [
          { at: [5.4, TAPE_Y, TAPE_Z], across: [0, 0, -1], width: 1.1 },
          { at: [6.5, TAPE_Y + 0.02, TAPE_Z], across: [0, 0, -1], width: 1.1 },
          { at: [7.15, TAPE_Y + 0.75, TAPE_Z - 0.35], across: [0.25, 0.2, -1], width: 1.1 },
          { at: [7.1, 2.3, -0.5], across: [0.85, 0.3, -0.5], width: 1.08 },
          { at: [x + 0.7, y - 1.3, z + 2.3], across: [1, 0.12, 0], width: 1.04 },
          { at: [x, y, z], across: [1, 0, 0], width: 1 },
          { at: [x + 0.12, y + 0.1, z - 2.4], across: [1, 0, 0.1], width: 1 },
        ],
        5.4,
        1,
        120
      ),
    [x, y, z]
  );
  const sky = useGeometry(() => {
    // laid out along the lines of sight of the working camera, so that it climbs to the moon
    const far = (slopeX: number, slopeY: number, depth: number, width: number, across: V3) => ({ at: [EYE[0] + slopeX * depth, EYE[1] + slopeY * depth, EYE[2] - depth] as V3, across, width });
    return ribbon(
      [
        { at: [x + 0.12, y + 0.1, z - 2.4], across: [1, 0, 0.1], width: 1 },
        far(0.176, -0.156, 33, 1.06, [1, 0.05, 0]),
        far(0.204, -0.146, 43, 1.02, [1, 0.12, 0]),
        far(0.216, -0.134, 54, 0.9, [1, 0.1, 0]),
        far(0.21, -0.12, 66, 0.6, [1, 0, 0]),
        far(MOON[0], MOON[1], 78, 0.1, [1, -0.2, 0]),
      ],
      16,
      1,
      170
    );
  }, [x, y, z]);
  return { out, sky };
}

function Glyph({ symbol, lit }: { symbol: string; lit: boolean }) {
  if (symbol === BLANK) return null;
  return <Print text={symbol} mono weight={700} height={0.98} color={lit ? '#c2410c' : (INK[symbol] ?? '#1d1408')} rotation={[-Math.PI / 2, 0, 0]} />;
}

export interface TapeMachineProps {
  readonly frames: readonly TmFrame[];
  readonly step: number;
  readonly stop: TmStop | null;
  readonly live: boolean;
  /** Absolute position of the cell in the middle of the bed. */
  readonly middle: number;
  /** Middle of the skylight, in the machine's own frame. */
  readonly window?: V3;
  /** Light runs along the whole tape and out into the night. */
  readonly glory: boolean;
  /** The tape as it was before the last step, for the moment the pen touches it. */
  readonly onStep: () => void;
  readonly onBack: () => void;
}

/**
 * The tape machine. The paper lies still; the carriage rides along it, reads one cell through its
 * lens, stamps one symbol, moves one cell. The crank does one step per sixth of a turn.
 */
export function TapeMachine({ frames, step, stop, live, middle, window = [5.35, 4.62, -6.0], glory, onStep, onBack }: TapeMachineProps) {
  const frame = frames[Math.min(step, frames.length - 1)];
  const before = step > 0 ? frames[step - 1] : null;
  const paperTexture = paperMap();
  if (!paper.map) paper.map = outside.map = paperTexture;

  // the bed is as long as most tapes; longer ones are drawn through under the head
  const shift = useRef(0);
  if (step === 0) shift.current = 0;
  const off = frame.head - middle - shift.current;
  if (Math.abs(off) > REACH) shift.current += off - Math.sign(off) * REACH;
  const slide = useSpring(-shift.current * CELL, 120, 20);
  const headX = useSpring((frame.head - middle - shift.current) * CELL, 150, 17);

  const { out, sky } = useEnds(window);
  const flat = useGeometry(
    () =>
      ribbon(
        [
          { at: [-14, TAPE_Y - 0.6, TAPE_Z + 0.2], across: [0, 0, -1], width: 1.1 },
          { at: [-9.6, TAPE_Y, TAPE_Z], across: [0, 0, -1], width: 1.1 },
          { at: [-2, TAPE_Y, TAPE_Z], across: [0, 0, -1], width: 1.1 },
          { at: [5.4, TAPE_Y, TAPE_Z], across: [0, 0, -1], width: 1.1 },
        ],
        0,
        1,
        90
      ),
    []
  );
  // re-anchor the cells of the flat piece: a rule must lie half a cell from every position
  useMemo(() => {
    for (const g of [flat, out]) {
      const p = g.getAttribute('position'), uv = g.getAttribute('uv');
      const end = g === flat;
      const n = p.count;
      const base = end ? uv.getX(n - 1) - (p.getX(n - 1) + 0.5) : uv.getX(0) - (p.getX(0) + 0.5);
      for (let i = 0; i < n; i += 1) uv.setX(i, uv.getX(i) - base);
      uv.needsUpdate = true;
    }
  }, [flat, out]);

  const cells = useRef<THREE.Group>(null);
  const carriage = useRef<THREE.Group>(null);
  const [shoulder, elbow, wrist] = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const wheels = useRef<(THREE.Mesh | null)[]>([]);
  const anchor = useRef<THREE.Mesh>(null);
  const stamp = useRef<THREE.Group>(null);
  const glow = useRef<THREE.Mesh>(null);
  const clock = useRef({ t: 9, run: -1 });
  const last = useRef(step);
  /* the new symbol appears when the pen touches the paper, not before */
  const [inked, setInked] = useState(step);
  useEffect(() => {
    if (last.current === step) return;
    const forward = step === last.current + 1;
    last.current = step;
    if (!forward || stageBridge.motionReduced()) {
      clock.current.t = 9;
      setInked(step);
      if (forward) sfx('relay', { gain: 0.6 });
      return;
    }
    clock.current.t = 0;
    sfx('tick', { gain: 0.7, pitch: 0.8 });
    const id = globalThis.setTimeout(() => {
      setInked(step);
      sfx('relay', { gain: 0.7 });
    }, ETCH_AT * 1000 + 30);
    return () => globalThis.clearTimeout(id);
  }, [step]);
  useEffect(() => {
    clock.current.run = glory ? 0 : -1;
  }, [glory]);

  const written = inked === step ? frame : (before ?? frame);
  const touched = before && inked === step && before.tape !== frame.tape && readAt(before.tape, before.head) !== readAt(frame.tape, before.head) ? before.head : null;

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const c = clock.current;
    c.t += dt;
    cells.current!.position.x = slide.current;
    paperTexture.offset.x = -slide.current;
    const x = headX.current;
    carriage.current!.position.x = x;
    const dip = etchDip(c.t);
    const tipY = TAPE_Y + 0.02 + 0.34 * (1 - dip) - (RAIL_Y + SHOULDER[1]);
    const tipZ = TAPE_Z - 0.02 - (RAIL_Z + SHOULDER[2]);
    const pose = solveArm(tipY, tipZ, L1, L2, LS, STYLUS);
    shoulder.current!.rotation.x = pose.shoulder;
    elbow.current!.rotation.x = pose.elbow;
    wrist.current!.rotation.x = pose.wrist;
    wheels.current.forEach((w, i) => w && (w.rotation.z = (i % 2 ? 1.6 : -1) * x * 2.2));
    anchor.current!.rotation.z = Math.sin(x * Math.PI * 2) * 0.16;
    if (stamp.current) stamp.current.scale.setScalar(1 + 0.42 * Math.exp(-Math.max(0, c.t - ETCH_AT) * 9));
    if (c.run >= 0) {
      c.run += dt;
      shine.opacity = stageBridge.motionReduced() ? 0.25 : Math.max(0.1, 0.6 * Math.exp(-(((c.run % 5) - 0.8) ** 2) * 1.2));
    } else shine.opacity = Math.max(0, shine.opacity - dt * 2);
    glow.current!.visible = shine.opacity > 0.01;
  });

  const { angle, turn, release } = useNotches(onStep, onBack);
  const centreNow = middle + shift.current;
  const symbol = readAt(written.tape, frame.head);
  const halted = stop === 'halt';
  return (
    <group>
      {/* bed */}
      <Block mat="iron" size={[15.4, 0.5, 1.7]} position={[-1.5, 0.3, TAPE_Z]} bevel={0.06} />
      <Block mat="blackSteel" size={[15.2, 0.1, 1.24]} position={[-1.5, 0.6, TAPE_Z]} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[15.4, 0.14, 0.12]} position={[-1.5, 0.7, TAPE_Z + s * 0.68]} bevel={0.03} />
      ))}
      {[-8.4, -3.6, 1.2, 5.6].map((x) => (
        <Block key={x} mat="brass" size={[0.5, 0.14, 2]} position={[x, 0.07, TAPE_Z]} bevel={0.04} />
      ))}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[6.5, TAPE_Y - 0.16, TAPE_Z]} material={material('brass')} castShadow>
        <cylinderGeometry args={[0.16, 0.16, 1.5, 28]} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0.28]} position={[6.96, 1.45, TAPE_Z - 0.36]} material={material('steel')} castShadow>
        <cylinderGeometry args={[0.13, 0.13, 1.5, 28]} />
      </mesh>
      <Block mat="brass" size={[0.14, 1.7, 0.14]} position={[7.2, 0.8, TAPE_Z - 1.14]} />
      <Block mat="brass" size={[0.14, 1.5, 0.14]} position={[7.0, 0.72, TAPE_Z + 0.44]} />

      {/* the tape itself: endless on both sides */}
      <mesh geometry={flat} material={paper} receiveShadow castShadow />
      <mesh geometry={out} material={paper} castShadow />
      <mesh geometry={sky} material={outside} />
      <group ref={glow} visible={false}>
        <mesh geometry={flat} material={shine} position={[0, 0.012, 0]} />
        <mesh geometry={out} material={shine} position={[0, 0.012, 0.012]} />
        <mesh geometry={sky} material={shine} position={[0, 0.02, 0.02]} />
      </group>
      <group ref={cells}>
        {Array.from({ length: HALF * 2 + 1 }, (_, i) => {
          const p = centreNow - HALF + i;
          const mark = p === touched;
          return (
            <group key={p} position={[(p - middle) * CELL, TAPE_Y + 0.012, TAPE_Z]}>
              <group ref={mark ? stamp : undefined}>
                <Glyph symbol={readAt(written.tape, p)} lit={mark} />
              </group>
            </group>
          );
        })}
      </group>

      {/* rails */}
      {[0, 0.42].map((dy) => (
        <mesh key={dy} rotation={[0, 0, Math.PI / 2]} position={[-1.5, RAIL_Y + dy, RAIL_Z]} material={material('steel')} castShadow>
          <cylinderGeometry args={[0.055, 0.055, 14.6, 14]} />
        </mesh>
      ))}
      {[-8.7, 5.75].map((x) => (
        <group key={x} position={[x, 0, RAIL_Z]}>
          <Block mat="brass" size={[0.22, 2.9, 0.3]} position={[0, 1.45, 0]} bevel={0.05} />
          <Block mat="iron" size={[0.7, 0.2, 1.1]} position={[0, 0.1, 0]} bevel={0.05} />
        </group>
      ))}

      <group ref={carriage} position={[headX.current, 0, 0]}>
        <group position={[0, RAIL_Y, RAIL_Z]}>
          <Block mat="walnut" tint="#c49a72" size={[1.7, 0.78, 0.34]} position={[0, 0.2, 0]} bevel={0.06} />
          <Block mat="brass" size={[1.76, 0.07, 0.4]} position={[0, 0.6, 0]} bevel={0.02} />
          <Block mat="brass" size={[1.76, 0.07, 0.4]} position={[0, -0.2, 0]} bevel={0.02} />
          <Wheelwork wheels={wheels} />
          <mesh ref={anchor} position={[0, 0.62, 0.26]} material={material('steel')} castShadow>
            <torusGeometry args={[0.2, 0.035, 8, 24, Math.PI]} />
          </mesh>
          {/* what the machine remembers: one word */}
          <group position={[0, 0.98, 0.1]}>
            <Block mat="blackSteel" size={[1.9, 0.56, 0.14]} position={[0, 0, -0.06]} bevel={0.05} />
            <Print key={frame.state} text={frame.state} glow mono weight={700} height={0.5} color={halted ? '#8df0b4' : stop === 'stuck' ? '#ff8b7c' : '#ffce73'} position={[0, 0, 0.02]} />
          </group>
          <group position={[...SHOULDER]}>
            <mesh rotation={[0, 0, Math.PI / 2]} material={material('brass')} castShadow>
              <cylinderGeometry args={[0.13, 0.13, 0.34, 24]} />
            </mesh>
            <group ref={shoulder}>
              <Block mat="brass" size={[0.13, L1, 0.1]} position={[0, L1 / 2, 0]} bevel={0.04} />
              <group ref={elbow} position={[0, L1, 0]}>
                <mesh rotation={[0, 0, Math.PI / 2]} material={material('steel')} castShadow>
                  <cylinderGeometry args={[0.095, 0.095, 0.26, 20]} />
                </mesh>
                <Block mat="brass" size={[0.1, L2, 0.08]} position={[0, L2 / 2, 0]} bevel={0.03} />
                <group ref={wrist} position={[0, L2, 0]}>
                  <mesh rotation={[0, 0, Math.PI / 2]} material={material('steel')}>
                    <cylinderGeometry args={[0.07, 0.07, 0.2, 18]} />
                  </mesh>
                  <mesh position={[0, LS * 0.4, 0]} material={material('blackSteel')} castShadow>
                    <cylinderGeometry args={[0.06, 0.06, LS * 0.8, 16]} />
                  </mesh>
                  <mesh position={[0, LS * 0.9, 0]} material={material('brass')}>
                    <cylinderGeometry args={[0.012, 0.055, LS * 0.2, 14]} />
                  </mesh>
                </group>
              </group>
            </group>
          </group>
        </group>
        <Lens symbol={symbol} />
      </group>

      {/* the crank: one notch, one step */}
      <Crank position={[5.55, 0.02, 3.1]} radius={0.78} angle={angle} disabled={!live} onTurn={turn} onRelease={release}>
        <Plate text="转一格，走一步" position={[0, 0.14, 1.06]} rotation={[-0.85, 0, 0]} width={2.3} height={0.42} size={0.34} />
      </Crank>
      <group position={[4.75, 0.33, TAPE_Z + 0.87]}>
        <Block mat="blackSteel" size={[2.5, 0.46, 0.06]} position={[0, 0, -0.02]} bevel={0.03} />
        <Jewel position={[-0.95, 0, 0.04]} radius={0.12} color={stop === 'stuck' ? '#ff5a48' : stop === 'limit' ? '#ff9b3d' : '#54e08d'} on={stop !== null} />
        <Print text={stop === 'halt' ? '停机' : stop === 'stuck' ? '卡住了' : stop === 'limit' ? '还没停' : `第 ${step} 步`} glow height={0.38} color={stop === null ? '#e9cf9a' : stop === 'halt' ? '#8df0b4' : '#ff9a8c'} position={[0.2, 0, 0.02]} />
      </group>
    </group>
  );
}

function Wheelwork({ wheels }: { wheels: { readonly current: (THREE.Mesh | null)[] } }) {
  const big = useGeometry(() => gear(30, 0.3, 0.045, 0.05, 5, 0.25), []);
  const small = useGeometry(() => gear(16, 0.17, 0.045, 0.05, 4), []);
  return (
    <>
      <mesh ref={(m) => void (wheels.current[0] = m)} geometry={big} material={material('brass', '#e2b662')} position={[0, 0.26, 0.22]} castShadow />
      <mesh ref={(m) => void (wheels.current[1] = m)} geometry={small} material={material('copper')} position={[0.5, 0.2, 0.22]} castShadow />
      <mesh ref={(m) => void (wheels.current[2] = m)} geometry={small} material={material('steel')} position={[-0.5, 0.2, 0.22]} castShadow />
    </>
  );
}

const lensGlass = new THREE.MeshPhysicalMaterial({ color: '#fff4dc', emissive: '#ffcf87', emissiveIntensity: 0.55, roughness: 0.12, clearcoat: 1, transparent: true, opacity: 0.94 });

/** The reading lens: the one cell the machine can see, much enlarged. */
function Lens({ symbol }: { symbol: string }) {
  return (
    <group position={[0, 2.02, TAPE_Z + 0.5]} rotation={[-0.36, 0, 0]} scale={0.86}>
      <mesh material={material('brass')} castShadow>
        <torusGeometry args={[0.62, 0.075, 16, 64]} />
      </mesh>
      <mesh material={lensGlass} position={[0, 0, -0.02]}>
        <circleGeometry args={[0.6, 48]} />
      </mesh>
      {symbol === BLANK ? <Print text="空白" height={0.42} color="#7a5a30" position={[0, 0, 0.02]} /> : <Print text={symbol} mono weight={700} height={1.24} color={INK[symbol] ?? '#1d1408'} position={[0, 0, 0.02]} />}
      <mesh rotation={[0, 0, Math.PI / 2]} position={[0, 0.72, -0.5]} material={material('steel')}>
        <cylinderGeometry args={[0.03, 0.03, 1, 10]} />
      </mesh>
      <mesh rotation={[0.95, 0, 0]} position={[0, 0.76, -0.62]} material={material('brass')}>
        <cylinderGeometry args={[0.035, 0.035, 1.3, 12]} />
      </mesh>
    </group>
  );
}
