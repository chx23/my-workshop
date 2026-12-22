import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { PushButton, ThrowLever, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { OP_LIMIT, QUEUE_QUESTIONS, STACK_CAPACITY, playerQueue, playerStack, queueLetter, queueOpen, stackLetter, stackOpen, type QueueLevelAction, type QueueLevelState } from '../../levels/queueRuntime.ts';
import { courseQueue } from '../../engine/stackQueue.ts';
import { letterNumber } from '../../levels/relics.ts';
import { activationsAt } from '../../engine/recursion.ts';
import type { StepEvent } from '../../engine/steps.ts';
import { liveTraceOf, type RecState } from '../../levels/recursionRuntime.ts';
import { LEATHER, Ledger } from './Tower.tsx';
import { AnswerDesk, type Tool } from '../archive/AnswerDesk.tsx';
import { Wing } from '../archive/strings.tsx';
import { Grab, type Spot } from '../archive/Grab.tsx';
import { Glide, LeverPlate, Plate, useChime } from '../archive/parts.tsx';
import { DESK } from './layout.ts';
import { CELLS, LEDGER, RING, SMALL, cellAngle, cellAt, turnTo } from './wellMath.ts';

const TOOLS: Readonly<Record<string, Tool>> = {
  head: { kind: 'wheels', groups: [{ before: '第', digits: 2, after: '格' }] },
  tail: { kind: 'wheels', groups: [{ before: '第', digits: 2, after: '格' }] },
  free: { kind: 'wheels', groups: [{ digits: 2, after: '个' }] },
  stack: { kind: 'tiles', tokens: ['A', 'B', 'C', 'D'] },
};
const CUBE = 0.8;
const PAINT = ['#d9c79a', '#c9a07c', '#a9bb98', '#b7a9c0', '#d3b285', '#9fb4bf'];

/** A letter block: heavy enough to stack, its number in the corner. */
function LetterBlock({ letter, size = CUBE, hot = false, glow = false, number = false }: { letter: string; size?: number; hot?: boolean; glow?: boolean; /** Its place in the alphabet, which the keepsake keeps. */ number?: boolean }) {
  const s = size;
  return (
    <group>
      <Block mat="beech" tint={hot || glow ? '#ffe2a0' : PAINT[letterNumber(letter) % PAINT.length]} size={[s, s, s]} bevel={0.09} />
      {/* an ivory inlay in front, the letter burnt in again on top for the ring, which is seen from above */}
      <Block mat="ceramic" tint={hot || glow ? '#fff1c8' : '#f1e7cf'} size={[s * 0.8, s * 0.8, 0.03]} position={[0, 0, s / 2]} bevel={0.012} cast={false} />
      <Engraving text={letter} height={s * 0.86} weight={700} color="#1d1208" position={[-0.05 * s, 0.02 * s, s / 2 + 0.018]} />
      {number ? <Engraving text={String(letterNumber(letter))} height={0.33} mono weight={700} color="#8a5a24" position={[s * 0.26, -s * 0.26, s / 2 + 0.018]} /> : null}
      {number ? null : <Engraving text={letter} height={s * 0.8} weight={700} color="#24180c" position={[0, s / 2 + 0.004, 0.02]} rotation={[-Math.PI / 2, 0, 0]} />}
    </group>
  );
}

const glass = new THREE.MeshPhysicalMaterial({ color: '#d8efe8', transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0, side: THREE.DoubleSide, depthWrite: false });
const noHit = () => null;

/* ---------------- the stack: a glass well ---------------- */

const WELL = { x: -4.9, z: -1.0, base: 0.42, cell: 0.9 } as const;
const wellAt = (slot: number): V3 => [WELL.x, WELL.base + CUBE / 2 + slot * WELL.cell, WELL.z];
const SUPPLY_S: V3 = [-8.0, 0.6, 1.5];
const poppedAt = (k: number): V3 => [-6.6 + k * 0.66, 0.5, 2.75];

function GlassWell({ top }: { top: number }) {
  const arrow = useRef<THREE.Group>(null);
  const y = useSpring(top, 170, 17);
  useFrame(() => {
    arrow.current!.position.y = WELL.base + (y.current - 0.5) * WELL.cell;
  });
  const tall = STACK_CAPACITY * WELL.cell + 0.16;
  const half = CUBE / 2 + 0.14;
  return (
    <group position={[WELL.x, 0, WELL.z]}>
      <mesh material={material('ceramic', '#cdbf9f')} position={[0, 0.12, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.35, 1.5, 0.24, 56]} />
      </mesh>
      <Block mat="brass" size={[half * 2 + 0.2, 0.16, half * 2 + 0.2]} position={[0, 0.32, 0]} bevel={0.05} />
      {[-1, 1].flatMap((a) => [-1, 1].map((b) => <Block key={`${a}${b}`} mat="brass" size={[0.1, tall, 0.1]} position={[a * half, WELL.base + tall / 2, b * half]} bevel={0.03} />))}
      {[0, 1].map((k) => (
        <group key={k} position={[0, WELL.base + tall, 0]}>
          <Block mat="brass" size={[half * 2 + 0.2, 0.12, 0.12]} position={[0, 0, (k ? 1 : -1) * half]} bevel={0.03} />
          <Block mat="brass" size={[0.12, 0.12, half * 2 + 0.2]} position={[(k ? 1 : -1) * half, 0, 0]} bevel={0.03} />
        </group>
      ))}
      {[0, 1, 2].map((k) => (
        <mesh key={k} material={glass} raycast={noHit} position={[(k === 0 ? -1 : k === 1 ? 1 : 0) * half, WELL.base + tall / 2, (k === 2 ? -1 : k === 3 ? 1 : 0) * half]} rotation={[0, k < 2 ? Math.PI / 2 : 0, 0]} renderOrder={4}>
          <planeGeometry args={[half * 2 - 0.1, tall]} />
        </mesh>
      ))}
      {Array.from({ length: STACK_CAPACITY }, (_, i) => (
        <Plate key={i} text={String(i)} width={0.44} height={0.42} mono position={[-half - 0.32, WELL.base + (i + 0.5) * WELL.cell, half - 0.1]} />
      ))}
      <group ref={arrow}>
        <group position={[half + 0.14, 0, half - 0.1]}>
          <mesh material={material('enamel', '#c9452f')} rotation={[0, 0, Math.PI / 2]} castShadow>
            <coneGeometry args={[0.15, 0.3, 4]} />
          </mesh>
          <Plate text={top ? '栈顶' : '空的'} height={0.4} position={[0.68, 0, 0]} tint="#e8a08a" />
        </group>
      </group>
    </group>
  );
}

/* ---------------- the queue: a leaning ring ---------------- */

const pad = new THREE.CylinderGeometry(1, 1, 1, 64);
const EXIT = (k: number): V3 => [0.85 + k * 0.62, 0.42, 3.2];
const SUPPLY_Q: V3 = [7.35, 0.62, 1.5];

/** One hand of the dial. It keeps turning the way it was going: past the last cell comes 0. */
function Hand({ cell, text, tint, reach, lift, label }: { cell: number; text: string; tint: string; reach: number; lift: number; label: number }) {
  const ref = useRef<THREE.Group>(null);
  const goal = useRef(cellAngle(cell));
  goal.current = turnTo(goal.current, cell);
  const a = useSpring(goal.current, 120, 14);
  useFrame(() => {
    ref.current!.rotation.y = -a.current;
  });
  return (
    <group ref={ref} position={[0, lift, 0]}>
      <Block mat="enamel" tint={tint} size={[0.2, 0.08, reach]} position={[0, 0, -reach / 2]} bevel={0.03} />
      <mesh material={material('enamel', tint)} position={[0, 0, -reach - 0.12]} rotation={[-Math.PI / 2, 0, 0]} castShadow>
        <coneGeometry args={[0.24, 0.42, 4]} />
      </mesh>
      <Upright angle={a} position={[0, 0.07, -label]}>
        <Block mat="enamel" tint={tint} size={[0.62, 0.08, 0.5]} bevel={0.03} />
        <Engraving text={text} height={0.44} color="#fff6e0" weight={700} glow position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      </Upright>
    </group>
  );
}
/** Keeps the name on a hand upright while the hand turns. */
function Upright({ angle, position, children }: { angle: { readonly current: number }; position: V3; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    ref.current!.rotation.y = angle.current;
  });
  return (
    <group ref={ref} position={[...position]}>
      {children}
    </group>
  );
}

function Dial({ head, tail, lid }: { head: number; tail: number; lid: boolean }) {
  const caps = useRef<THREE.Group>(null);
  const k = useSpring(lid ? 1 : 0, 110, 15);
  useFrame(() => {
    caps.current!.position.y = (1 - k.current) * 5;
    caps.current!.visible = k.current > 0.03;
  });
  const cells = useMemo(() => Array.from({ length: CELLS }, (_, i) => cellAngle(i)), []);
  return (
    <group>
      <Block mat="walnut" tint="#a08468" size={[3.2, 1.9, 1.6]} position={[RING.x, 0.8, RING.z - 1.3]} bevel={0.1} />
      <group position={[RING.x, RING.y, RING.z]} rotation={[RING.tilt, 0, 0]}>
        <mesh geometry={pad} material={material('walnut', '#a08468')} position={[0, -0.18, 0]} scale={[3.72, 0.3, 3.72]} castShadow receiveShadow />
        <mesh material={material('brass')} position={[0, -0.03, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[3.7, 0.08, 14, 120]} />
        </mesh>
        <mesh geometry={pad} material={material('felt', '#1f4a3a')} position={[0, -0.02, 0]} scale={[1.98, 0.04, 1.98]} receiveShadow />
        {cells.map((a, i) => (
          <group key={i} rotation={[0, -a, 0]}>
            <Block mat="ceramic" tint={i === head ? '#9fc3b0' : i === tail ? '#e3b3a2' : '#d8caa6'} size={[1.06, 0.08, 1.06]} position={[0, 0.0, -RING.r]} bevel={0.04} cast={false} />
            {Math.cos(a) > 0.8 ? (
              // behind the far blocks a number on the rim cannot be seen: it stands above them
              <group position={[0, 0, -3.5]} rotation={[0, a, 0]}>
                <Block mat="brass" size={[0.06, 1.1, 0.06]} position={[0, 0.55, 0]} />
                <group position={[0, 1.12, 0.04]} rotation={[-0.75, 0, 0]}>
                  <Block mat="blackSteel" size={[0.62, 0.42, 0.05]} bevel={0.03} cast={false} />
                  <Engraving text={String(i)} height={0.39} mono glow color="#ffe9b8" position={[0, 0, 0.03]} />
                </group>
              </group>
            ) : (
              <group position={[0, 0.03, -3.47]} rotation={[0, a, 0]}>
                <Engraving text={String(i)} height={0.39} mono glow color="#ffe9b8" position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} />
              </group>
            )}
          </group>
        ))}
        <Hand cell={head} text="头" tint="#1f7a5c" reach={1.62} lift={0.12} label={0.72} />
        <Hand cell={tail} text="尾" tint="#c9452f" reach={1.62} lift={0.24} label={1.32} />
        <mesh material={material('brass')} position={[0, 0.3, 0]} castShadow>
          <cylinderGeometry args={[0.2, 0.24, 0.26, 32]} />
        </mesh>
        {/* the lid: with every cell under a cap only the hands are left to read */}
        <group ref={caps}>
          {cells.map((a, i) => (
            <group key={i} rotation={[0, -a, 0]}>
              <group position={[0, 0.52, -RING.r]} rotation={[0, a, 0]}>
                <Block mat="brass" size={[0.92, 0.98, 0.98]} bevel={0.16} />
                <Engraving text="？" height={0.66} color="#3a2408" weight={700} position={[0, 0, 0.495]} />
              </group>
            </group>
          ))}
        </group>
      </group>
    </group>
  );
}

/** The pile from the floor below, as tall as it ever got: the same way of stacking. */
function Tallest({ state }: { state: RecState }) {
  const pile = useMemo(() => {
    const { events } = liveTraceOf({ program: state.program, wild: false });
    let best = 0;
    let depth = 0;
    events.forEach((e, i) => {
      if (e.kind === 'call') depth += 1;
      if (e.kind === 'return') depth -= 1;
      if (e.kind === 'call' && depth > activationsAt(events, best).pile.length) best = i + 1;
    });
    return activationsAt(events, best).pile;
  }, [state.program]);
  return (
    <group position={[-2.4, 0, -4.8]}>
      <Block mat="walnut" tint="#a08468" size={[2.7, 0.3, 1.5]} position={[0, 0.15, 0]} bevel={0.05} />
      <Plate text={`刚才叠到 ${pile.length} 层`} height={0.44} position={[0, 0.16, 0.8]} rotation={[-0.2, 0, 0]} />
      <group position={[0, 0.3, 0]} scale={SMALL}>
        {pile.map((a, i) => (
          <group key={a.frame} position={[(i % 3) * 0.05, i * LEDGER.h, 0]}>
            <Ledger title="" note="" tint={LEATHER[i % LEATHER.length]} active={false} />
          </group>
        ))}
      </group>
    </group>
  );
}

/** Which block lies where. The alphabet comes round again, so a letter alone does not tell two blocks apart. */
function numbered(events: readonly StepEvent[], start: readonly (string | null)[]) {
  const cells = start.map((c, i) => (c === null ? null : -1 - i));
  const gone: number[] = [];
  let next = 0;
  for (const e of events) {
    if (e.kind === 'push' || e.kind === 'enqueue') {
      if (e.ok) cells[e.slot] = next;
      next += 1;
    } else if ((e.kind === 'pop' || e.kind === 'dequeue') && e.ok) gone.push(cells[e.slot]!);
  }
  return { cells, gone, next };
}

/* ---------------- the station ---------------- */

export function Stacks({ state, before, dispatch, live, focus, closing }: { state: QueueLevelState; /** The pile of calls downstairs. */ before: RecState; dispatch: (a: QueueLevelAction) => void; live: boolean; focus: boolean; closing: boolean }) {
  const qt = useMemo(() => playerQueue(state), [state]);
  const st = useMemo(() => playerStack(state), [state]);
  const q = qt.result;
  const { state: s, popped } = st.result;
  const qOn = queueOpen(state);
  const sOn = stackOpen(state);
  const [nope, setNope] = useState<{ readonly side: 'q' | 's'; readonly text: string } | null>(null);
  const [lid, setLid] = useState(false);
  useEffect(() => setNope(null), [state.qOps.length, state.sOps.length, state.spare]);
  const lastQ = qt.events[qt.events.length - 1];
  const lastS = st.events[st.events.length - 1];
  const badQ = state.refused || (lastQ && 'ok' in lastQ && !lastQ.ok);
  const badS = lastS && 'ok' in lastS && !lastS.ok;
  useChime(`${state.qOps.length}${state.sOps.length}${state.refused}`, () => {
    if (!focus) return;
    if (badQ || (badS && !state.qOps.length)) return sfx('error', { gain: 0.6 });
    sfx('relay', { pitch: 0.8 + q.count * 0.03 });
  });
  const refuse = (side: 'q' | 's', text: string) => {
    sfx('error', { gain: 0.5 });
    setNope({ side, text });
  };

  // letters keep their identity from the tray, through the machine, to the way out
  const sRun = useMemo(() => numbered(st.events, []), [st]);
  const qRun = useMemo(() => numbered(qt.events, courseQueue().cells), [qt]);
  const sNext = stackLetter(sRun.next);
  const qNext = queueLetter(qRun.next);
  const gone = qt.events.flatMap((e) => (e.kind === 'dequeue' && e.ok && e.value ? [e.value] : []));
  const mouth: Spot = { id: 'well', at: [WELL.x, WELL.base + STACK_CAPACITY * WELL.cell - 0.6, WELL.z], reach: 150 };
  const worn = `已经搬了 ${OP_LIMIT} 次。按「重摆」从头再来。`;
  const push = () => {
    if (!sOn) return refuse('s', '先答第 4 题：猜弹出的顺序，盖章。');
    if (state.sOps.length >= OP_LIMIT) return refuse('s', worn);
    dispatch({ type: 'push' });
  };
  const pop = (slot: number) => {
    if (slot < s.top - 1) return refuse('s', `${s.cells[slot]} 上面还压着 ${s.top - 1 - slot} 块，只能先拿栈顶的 ${s.cells[s.top - 1]}。`);
    if (state.sOps.length >= OP_LIMIT) return refuse('s', worn);
    dispatch({ type: 'pop' });
  };
  const ring: Spot[] = Array.from({ length: CELLS }, (_, i) => ({ id: String(i), at: cellAt(i, 0.4), reach: 52 }));
  const join = (cell: string | null) => {
    if (!qOn) return refuse('q', '先答第 1、2 题：猜头尾指针走到哪里，盖章。');
    // under the lid the answer must not say what is in a cell
    if (cell !== null && Number(cell) !== q.tail) return refuse('q', !lid && q.cells[Number(cell)] ? `第 ${cell} 格有人了。新来的排在尾指针那一格：第 ${q.tail} 格。` : `不能插队。新来的只能排在尾指针那一格：第 ${q.tail} 格。`);
    if (state.qOps.length >= OP_LIMIT) return refuse('q', worn);
    dispatch({ type: 'enqueue' });
  };
  const leave = (cell: number) => {
    if (!qOn) return refuse('q', '先答第 1、2 题：猜头尾指针走到哪里，盖章。');
    if (cell !== q.head) return refuse('q', lid ? `不能从中间拿。只能从头指针那一格拿：第 ${q.head} 格。` : `${q.cells[cell]} 前面还有人。只能从头指针那一格拿：第 ${q.head} 格的 ${q.cells[q.head]}。`);
    if (state.qOps.length >= OP_LIMIT) return refuse('q', worn);
    dispatch({ type: 'dequeue' });
  };
  const meet = q.head === q.tail;
  const qWords =
    nope?.side === 'q'
      ? nope.text
      : state.refused
        ? '再放一块，两根指针就重合了，和空的时候一样。所以留一格不用，到此为止。'
        : meet && lid
          ? '两根指针重合。只看指针，说得出是满了还是空了吗？掀开盖子看看。'
          : meet
            ? q.count
              ? `装满了：${CELLS} 格都有人，头和尾重合在一起。`
              : '空了：一块也没有，头和尾也重合在一起。'
            : !qOn
              ? '头指针管出，尾指针管进。先猜它们会走到哪里。'
              : lastQ
                ? lastQ.note
                : '把头指针那一块拖出来，就是出队；把右边的新字母拖到尾指针那格，就是入队。';
  const sWords = nope?.side === 's' ? nope.text : !sOn ? '一口窄井，只有上面开口。' : lastS ? lastS.note : '把左边的字母拖进井口。';
  return (
    <group>
      <GlassWell top={s.top} />
      <Tallest state={before} />
      <Block mat="walnut" tint="#a08468" size={[1.3, 0.2, 1.2]} position={[SUPPLY_S[0], 0.1, SUPPLY_S[2]]} bevel={0.05} />
      <Plate text="要压的" height={0.34} position={[SUPPLY_S[0], 0.14, SUPPLY_S[2] + 0.72]} rotation={[-0.5, 0, 0]} />
      <Block mat="walnut" tint="#a08468" size={[5.0, 0.2, 0.9]} position={[-4.65, 0.1, 2.75]} bevel={0.05} />
      <Plate text="弹出来的" height={0.32} position={[-6.25, 0.14, 3.27]} rotation={[-0.5, 0, 0]} />
      {s.cells.map((c, slot) =>
        c === null ? null : (
          <Grab key={`s${sRun.cells[slot]}`} at={wellAt(slot)} spots={[]} hop={1.1} disabled={!live} onDrop={() => pop(slot)} onTap={() => pop(slot)}>
            {({ hot }) => <LetterBlock letter={c} hot={hot && slot === s.top - 1} number />}
          </Grab>
        )
      )}
      {popped.slice(-7).map((c, k) => (
        <Glide key={`s${sRun.gone.slice(-7)[k]}`} at={poppedAt(k)} scale={0.82} hop={0.5}>
          <LetterBlock letter={c} />
        </Glide>
      ))}
      <Grab key={`s${sRun.next}`} at={SUPPLY_S} hop={1.1} spots={[mouth]} disabled={!live} onDrop={(d) => d && push()} onTap={push}>
        {({ hot }) => <LetterBlock letter={sNext} hot={hot} number />}
      </Grab>

      <Dial head={q.head} tail={q.tail} lid={lid} />
      <Block mat="walnut" tint="#a08468" size={[1.3, 0.2, 1.2]} position={[SUPPLY_Q[0], 0.1, SUPPLY_Q[2]]} bevel={0.05} />
      <Plate text="要排队的" height={0.34} position={[SUPPLY_Q[0], 0.14, SUPPLY_Q[2] + 0.72]} rotation={[-0.5, 0, 0]} />
      <Block mat="walnut" tint="#a08468" size={[5.2, 0.2, 0.9]} position={[3.0, 0.1, 3.1]} bevel={0.05} />
      <Plate text="出队的" height={0.32} position={[6.15, 0.14, 3.15]} rotation={[-0.7, 0, 0]} />
      {q.cells.map((c, i) =>
        c === null ? null : (
          <Grab key={`q${qRun.cells[i]}`} at={cellAt(i, 0.45)} rotation={[RING.tilt, 0, 0]} spots={[]} disabled={!live} onDrop={() => leave(i)} onTap={() => leave(i)}>
            {({ hot }) => <LetterBlock letter={c} hot={hot && i === q.head} />}
          </Grab>
        )
      )}
      {gone.slice(-7).map((c, k) => (
        <Glide key={`q${qRun.gone.slice(-7)[k]}`} at={EXIT(k)} rotation={[0, 0, 0]} scale={0.6} hop={0.5}>
          <LetterBlock letter={c} />
        </Glide>
      ))}
      <Grab key={`q${qRun.next}`} at={SUPPLY_Q} spots={ring} disabled={!live} onDrop={(d) => d !== null && join(d)} onTap={() => join(null)}>
        {({ hot }) => <LetterBlock letter={qNext} hot={hot} />}
      </Grab>

      <Wing on={!closing} from={[0, -5, 0]}>
        <Plate text={sWords} height={0.42} width={5.2} position={[-5.0, 0.14, 3.95]} rotation={[-0.85, 0, 0]} tint={nope?.side === 's' || badS ? '#e8a08a' : '#dcbd80'} />
        <Plate text={qWords} height={0.42} width={8.6} position={[2.7, 0.14, 3.95]} rotation={[-0.85, 0, 0]} tint={nope?.side === 'q' || badQ ? '#e8a08a' : meet ? '#f0d27c' : '#dcbd80'} />
      </Wing>
      <PushButton position={[-1.85, 0, 2.35]} radius={0.26} disabled={!live || (!state.qOps.length && !state.sOps.length)} color="#8fbf9a" onPress={() => (dispatch({ type: 'resetQueue' }), dispatch({ type: 'resetStack' }))}>
        <Plate text="重摆" height={0.36} position={[0, 0.04, 0.62]} rotation={[-0.95, 0, 0]} />
      </PushButton>
      <ThrowLever position={[-1.85, 0, -1.5]} length={0.8} on={lid} disabled={!live} onThrow={setLid}>
        <LeverPlate text={lid ? '掀开盖子' : '盖上盖子'} height={0.4} position={[0, 0.08, 0.66]} rotation={[-0.7, 0, 0]} tint={lid ? '#f2c65c' : undefined} live={live} onPress={() => setLid(!lid)} />
      </ThrowLever>
      <ThrowLever position={[-1.85, 0, 0.5]} length={0.8} on={state.spare} disabled={!live} onThrow={(on) => dispatch({ type: 'spare', on })}>
        <LeverPlate text={state.spare ? '留一格不用' : `${CELLS} 格全用`} height={0.38} position={[0, 0.08, 0.66]} rotation={[-0.7, 0, 0]} tint={state.spare ? '#f2c65c' : undefined} live={live} onPress={() => dispatch({ type: 'spare', on: !state.spare })} />
      </ThrowLever>
      <AnswerDesk questions={QUEUE_QUESTIONS} quiz={state.quiz} dispatch={dispatch} live={live} tools={TOOLS} position={DESK} away={closing} />
    </group>
  );
}
