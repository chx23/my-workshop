import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { PushButton, useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay, type DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { isFinished } from '../engine/controller.ts';
import { counted, ENDING_TEXT, isWritten, type ArmAction, type ArmState } from '../model.ts';
import { cellAt, PITCH, SECONDS, STAND, TILE_H, TRAY } from './layout.ts';
import type { ArmOrder } from './RobotArm.tsx';
import { ThinkTree, type RoundClock } from './ThinkTree.tsx';
import { TileBody, useInk, usePen } from './tiles.tsx';
import { Vision } from './Vision.tsx';

const REST = new THREE.Vector3(3.9, 3.4, -1.4);
const ease = (u: number) => u * u * (3 - 2 * u);
const standQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(STAND.pitch, STAND.yaw, 0, 'YXZ'));
const flat = new THREE.Quaternion();

/** Share of a push spent reaching, lowering, sliding and letting go. */
const PUSH = { reach: 0.34, press: 0.46, slide: 0.9 } as const;
export const slideAt = (u: number) => ease(THREE.MathUtils.clamp((u - PUSH.press) / (PUSH.slide - PUSH.press), 0, 1));

function Tile({ digit, state, clock, live, dispatch }: { digit: number; state: ArmState; clock: RefObject<RoundClock>; live: boolean; dispatch: (a: ArmAction) => void }) {
  const group = useRef<THREE.Group>(null);
  const strokes = state.ink[digit - 1];
  const sheet = useInk(strokes, undefined, String(digit));
  const cell = state.board.indexOf(digit);
  const hole = state.board.indexOf(0);
  const writing = state.writing === digit;
  const near = Math.abs((cell % 3) - (hole % 3)) + Math.abs(Math.floor(cell / 3) - Math.floor(hole / 3)) === 1;
  const idle = live && (!state.run || state.run.stage === 'end');
  const slides = idle && state.writing === null && isWritten(state) && near;
  const { hot, handlers } = useHot(idle && !writing && (slides || !isWritten(state) || state.writing !== null));
  const pen = usePen(group, live && writing, sheet, (points) => dispatch({ type: 'stroke', digit, points }));
  const { hot: writeHot, handlers: writeHandlers } = useHot(live && writing, 'crosshair');
  const target = useMemo(() => ({ p: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3() }), []);
  const { run } = state;
  const planned = run?.stage === 'move' ? run.round.plan!.cells[run.moved] : -1;
  const first = useRef(true);
  const lift = useRef(0);
  useFrame((_, raw) => {
    const g = group.current!;
    const { p, a, b } = target;
    p.set(...cellAt(cell));
    if (cell === planned) {
      const c = clock.current;
      a.copy(p);
      b.set(...cellAt(hole));
      p.lerpVectors(a, b, c.stage === 'move' && c.moved === run!.moved ? slideAt(c.t / SECONDS.move) : 0);
    }
    if (writing) p.set(...STAND.at);
    else if (hot) p.y += 0.12;
    const jump = first.current || stageBridge.motionReduced();
    first.current = false;
    // a tile being pushed sticks to the finger; one carried to the stand floats
    const far = g.position.distanceTo(p) > 1.8;
    const k = jump ? 1 : 1 - Math.exp(-(far || writing ? 7 : 26) * Math.min(raw, 0.05));
    lift.current += ((far ? 1 : 0) - lift.current) * k;
    g.position.lerp(p, k);
    if (far && !writing) g.position.y += 0.05 * lift.current;
    g.quaternion.slerp(writing ? standQ : flat, k);
    const s = g.scale.x + ((writing ? STAND.scale : 1) - g.scale.x) * k;
    g.scale.setScalar(s);
  });
  const seen = run && run.stage !== 'scan' ? run.round.seen : null;
  // the machine's label stays with the tile while it is pushed around
  const label = useRef<{ round: unknown; said: number; share: number } | null>(null);
  if (!run) label.current = null;
  else if (seen && label.current?.round !== run.round) label.current = { round: run.round, said: seen[cell], share: run.round.shares[cell]?.[seen[cell] - 1] ?? 0 };
  const said = label.current;
  const wrong = said !== null && ((run!.stage === 'end' && said.said !== digit) || (run!.stage === 'end' && run!.round.repeated.includes(said.said)));
  return (
    <group
      ref={group}
      {...(writing ? writeHandlers : handlers)}
      onPointerDown={writing ? pen : undefined}
      onClick={
        writing || !idle
          ? undefined
          : (e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              if (e.delta > 6) return;
              if (slides) {
                sfx('toggle');
                dispatch({ type: 'slide', cell });
              } else if (!isWritten(state) || state.writing !== null) {
                sfx('press');
                dispatch({ type: 'write', digit });
              }
            }
      }
    >
      <TileBody sheet={sheet} edge={writeHot ? '#f0b069' : undefined} />
      {said ? <Verdict said={said.said} share={said.share} wrong={wrong} clock={clock} cell={cell} /> : null}
    </group>
  );
}

/** What the machine thinks this tile says, on a little lit flag behind it. */
function Verdict({ said, share, wrong, clock, cell }: { said: number; share: number; wrong: boolean; clock: RefObject<RoundClock>; cell: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const { stage, t } = clock.current;
    const u = stage === 'read' ? THREE.MathUtils.smootherstep(t, SECONDS.read - 1.0 + cell * 0.05, SECONDS.read - 0.45 + cell * 0.05) : 1;
    ref.current!.scale.setScalar(Math.max(0.001, u));
    ref.current!.position.y = 0.05 + 2.8 * (1 - u);
  });
  const color = wrong ? '#ff7d6e' : '#7fe6f5';
  return (
    <group ref={ref} position={[0.41, 0.03, -0.41]} rotation={[-Math.PI / 2 + 0.12, 0, 0]}>
      <Block mat="blackSteel" size={[0.38, 0.42, 0.05]} bevel={0.05} cast={false} />
      <Engraving glow text={String(said)} height={0.4} weight={700} color={color} position={[0, 0.03, 0.03]} />
      <mesh position={[-0.15 * (1 - share), -0.165, 0.032]}>
        <planeGeometry args={[0.3 * share, 0.03]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Tray() {
  const size = PITCH * 3 + 0.34;
  return (
    <group position={[TRAY[0], 0, TRAY[2]]}>
      <Block mat="blackSteel" size={[size, 0.14, size]} position={[0, 0.07, 0]} bevel={0.05} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Block mat="aluminium" size={[size, 0.34, 0.12]} position={[0, 0.17, (s * (size - 0.04)) / 2]} />
          <Block mat="aluminium" size={[0.12, 0.34, size]} position={[(s * (size - 0.04)) / 2, 0.17, 0]} />
        </group>
      ))}
      {Array.from({ length: 9 }, (_, i) => (
        <Engraving key={i} text={i === 8 ? '空' : String(i + 1)} height={0.52} weight={500} color="#7f8b97" position={[((i % 3) - 1) * PITCH, 0.146, (Math.floor(i / 3) - 1) * PITCH]} rotation={[-Math.PI / 2, 0, 0]} />
      ))}
    </group>
  );
}

/** Slides in from the side when there is something to write, and out of the way afterwards. */
function Stand({ out }: { out: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const x = useSpring(out ? 0 : 1, 46, 13);
  useFrame(() => {
    ref.current!.position.x = STAND.at[0] - 7 * x.current;
    ref.current!.visible = x.current < 0.98;
  });
  return (
    <group ref={ref} position={[...STAND.at]} rotation={[STAND.pitch, STAND.yaw, 0, 'YXZ']}>
      <Block mat="beech" tint="#8f7455" size={[3.35, 0.16, 3.35]} position={[0, -TILE_H * STAND.scale - 0.1, 0]} bevel={0.06} />
      <Block mat="steel" size={[3.35, 0.5, 0.12]} position={[0, -0.6, 1.6]} />
      <Block mat="blackSteel" size={[0.26, 3.1, 0.26]} position={[0, -2.1, -0.5]} rotation={[-STAND.pitch, 0, 0]} />
    </group>
  );
}

function lines(s: ArmState): DisplayLine[] {
  const { run } = s;
  if (!run) {
    const left = s.ink.filter((k) => !k.length).length;
    if (left) return [{ text: `还差 ${left} 个字`, size: 0.5, color: '#ffc466' }, { text: s.writing ? `正在写 ${s.writing}` : '点一块棋块来写', size: 0.32, color: '#b9c6d2' }];
    if (isFinished(s.board)) return [{ text: '写好了', size: 0.5, color: '#ffc466' }, { text: '打乱它，或自己推几步', size: 0.32, color: '#b9c6d2' }];
    return [{ text: '等你启动', size: 0.5, color: '#ffc466' }, { text: '它会自己看，自己想', size: 0.32, color: '#b9c6d2' }];
  }
  const { round, stage, moved } = run;
  if (stage === 'scan') return [{ text: '拍照', size: 0.5, color: '#cfe9ff' }, { text: '每个字变成 28 × 28 个亮度', size: 0.32, color: '#b9c6d2' }];
  if (stage === 'read') return [{ text: '认字', size: 0.5, color: '#7fe6f5' }, { text: `八个字共 ${counted(round.ops.eye, '次')}乘加`, size: 0.32, color: '#b9c6d2' }];
  if (stage === 'think') return [{ text: '找路', size: 0.5, color: '#ffc466' }, { text: `翻看 ${round.plan!.expanded.toLocaleString('en-US')} 个局面`, size: 0.32, color: '#b9c6d2' }];
  if (stage === 'move') return [{ text: `第 ${moved + 1} 步，共 ${round.plan!.cells.length} 步`, size: 0.46, color: '#ffc466' }, { text: '推的时候，它不再看', size: 0.32, color: '#b9c6d2' }];
  if (round.ending === 'done') return [{ text: '拼好了', size: 0.54, color: '#7ff0b2' }, { text: `推了 ${round.plan!.cells.length} 步`, size: 0.32, color: '#b9c6d2' }];
  if (round.ending === 'repeat') return [{ text: `看到两个 ${round.repeated[0]}`, size: 0.5, color: '#ff8b7c' }, { text: '自相矛盾，没法往下想', size: 0.32, color: '#d9b0aa' }];
  if (round.ending === 'stuck') return [{ text: ENDING_TEXT.stuck, size: 0.5, color: '#ff8b7c' }, { text: `翻遍 ${round.plan!.expanded.toLocaleString('en-US')} 个局面都不对`, size: 0.32, color: '#d9b0aa' }];
  return [{ text: '它以为拼好了', size: 0.5, color: '#ff8b7c' }, { text: '认错了字，后面全错', size: 0.32, color: '#d9b0aa' }];
}

/** Where the finger should be at this moment of the round. */
export function followRound(state: ArmState, c: RoundClock, order: ArmOrder) {
  const { run } = state;
  order.light = 0;
  order.pace = 7;
  if (!run || run.stage === 'end' || run.stage === 'think') {
    order.tip.copy(REST);
    if (run?.stage === 'end' && run.round.ending !== 'done') order.tip.set(3.9, 2.3, -0.9);
    return;
  }
  if (run.stage === 'scan') {
    order.tip.set(TRAY[0], 3.75, TRAY[2] - 0.15);
    order.light = c.t > 0.75 && c.t < 1.9 ? 1 : 0;
    return;
  }
  if (run.stage === 'read') {
    // out of the light, so the pictures can be seen
    order.tip.set(6.3, 2.6, -3.4);
    order.pace = 5;
    return;
  }
  const from = cellAt(run.round.plan!.cells[run.moved]);
  const to = cellAt(state.board.indexOf(0));
  const u = THREE.MathUtils.clamp(c.t / SECONDS.move, 0, 1);
  const s = slideAt(u);
  const up = u < PUSH.reach ? 0.55 : u < PUSH.press ? 0.55 * (1 - ease((u - PUSH.reach) / (PUSH.press - PUSH.reach))) : u > PUSH.slide ? 0.4 * ease((u - PUSH.slide) / (1 - PUSH.slide)) : 0;
  order.tip.set(from[0] + (to[0] - from[0]) * s, from[1] + 0.05 + up, from[2] + (to[2] - from[2]) * s);
  order.pace = u < PUSH.reach ? 18 : 40;
}

export function PlayStation({ state, dispatch, clock, live }: { state: ArmState; dispatch: (a: ArmAction) => void; clock: RefObject<RoundClock>; live: boolean }) {
  const { run } = state;
  const busy = run !== null && run.stage !== 'end';
  const ready = isWritten(state) && !isFinished(state.board) && !busy;
  const text = useMemo(() => lines(state), [state]);
  return (
    <group>
      <Tray />
      <Stand out={state.writing !== null} />
      {Array.from({ length: 8 }, (_, i) => (
        <Tile key={i} digit={i + 1} state={state} clock={clock} live={live} dispatch={dispatch} />
      ))}
      <Vision state={state} clock={clock} />
      {run?.round.plan ? <ThinkTree key={run.round.plan.expanded} plan={run.round.plan} clock={clock} position={[1.9, 2.95, -5.6]} seconds={SECONDS.think} /> : null}
      <GlassDisplay position={[-6.0, 4.45, -5.2]} rotation={[-0.1, 0.3, 0]} width={5.2} height={1.36} lines={text} frame="aluminium" />
      <Block mat="blackSteel" size={[0.2, 3.8, 0.2]} position={[-6.2, 1.9, -5.4]} />
      <PushButton position={[5.7, 0, 2.85]} radius={0.6} color="#4fd18b" lit={ready} disabled={!live || (!ready && !busy)} onPress={() => dispatch({ type: busy ? 'halt' : 'start' })}>
        <Plate text={busy ? '停下' : '启动'} />
      </PushButton>
      <PushButton position={[5.7, 0, 0.75]} radius={0.44} color="#f5a63b" lit={isWritten(state) && isFinished(state.board) && !busy} disabled={!live || busy || !isWritten(state)} onPress={() => dispatch({ type: 'shuffle' })}>
        <Plate text="打乱" z={0.86} />
      </PushButton>
    </group>
  );
}

function Plate({ text, z = 1.08 }: { text: string; z?: number }) {
  return (
    <group position={[0, 0.07, z]} rotation={[-1.05, 0, 0]}>
      <Block mat="rubber" tint="#0d1218" size={[1.05, 0.38, 0.05]} bevel={0.04} />
      <Engraving text={text} height={0.32} color="#eef3f7" position={[0, 0, 0.03]} />
    </group>
  );
}
