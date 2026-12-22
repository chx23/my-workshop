import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Halo, PushButton, useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { MAX_DEPTH, activationsAt, nextBeat, type Activation } from '../../engine/recursion.ts';
import type { EventOf, StepEvent } from '../../engine/steps.ts';
import { QUESTION_OF, REC_QUESTIONS, currentEvent, liveProgramOf, liveTraceOf, replayUnlocked, type RecAction, type RecProgramId, type RecState } from '../../levels/recursionRuntime.ts';
import { isRevealed } from '../../levels/quiz.ts';
import { AnswerDesk, type Tool } from '../archive/AnswerDesk.tsx';
import { CodeBoard } from '../archive/CodeBoard.tsx';
import { Grab } from '../archive/Grab.tsx';
import { Counter, Glide, HitBox, Key, Plate, Rows, press, useChime, type At } from '../archive/parts.tsx';
import { DESK } from './layout.ts';
import { LEDGER, PILE, SMALL, SUPPLY, TROLLEY, doneAt, pileAt, toppled } from './wellMath.ts';

export const LEATHER = ['#7c3428', '#34584b', '#7d5b2a', '#2f4b66', '#5f3150', '#4c5a2c'];
const TOOLS: Readonly<Record<string, Tool>> = {
  test1: { kind: 'tiles', tokens: ['1', '2', '3', '4', '5'] },
  test2: { kind: 'tiles', tokens: ['1', '2', '3', '4', '5'] },
  mystery: { kind: 'tiles', tokens: ['0', '1', '2', '3', '4', '5'] },
  factorial: { kind: 'wheels', groups: [{ digits: 2, after: '层' }] },
};
const EVERY_MS = 620;

/* ---------------- a ledger: one call ---------------- */

const leaves: readonly At[] = Array.from({ length: 6 }, (_, i): At => [0.04, 0.12 + i * 0.06, 0.0]);
export function Ledger({ title, note, tint, active, hot = false }: { title: string; note: string; tint: string; active: boolean; hot?: boolean }) {
  const { w, h, d } = LEDGER;
  return (
    <group>
      <Block mat="felt" tint={tint} size={[w, 0.07, d]} position={[0, 0.035, 0]} bevel={0.02} />
      <Block mat="paper" tint="#d9cba6" size={[w - 0.16, h - 0.14, d - 0.12]} position={[0.02, h / 2, -0.02]} bevel={0.02} />
      <Rows at={leaves} size={[w - 0.15, 0.008, d - 0.11]} mat="paper" tint="#8d7b57" bevel={0.002} cast={false} />
      <Block mat="felt" tint={tint} size={[w, 0.07, d]} position={[0, h - 0.035, 0]} bevel={0.02} />
      <Block mat="felt" tint={tint} size={[w, h, 0.16]} position={[0, h / 2, d / 2 - 0.02]} bevel={0.07} />
      {[-0.46, 0.46].map((x) => (
        <Block key={x} mat="brass" size={[0.07, h + 0.02, 0.17]} position={[x * w, h / 2, d / 2 - 0.018]} bevel={0.02} cast={false} />
      ))}
      <group position={[0, h / 2, d / 2 + 0.065]}>
        <Block mat="paper" tint={active ? '#f6d98c' : hot ? '#fff3d6' : '#eadfc2'} size={[w - 0.6, h - 0.15, 0.02]} bevel={0.005} cast={false} />
        <Engraving text={title} height={0.38} mono weight={700} color="#23170b" align="left" position={[-w / 2 + 0.36, 0, 0.012]} />
        <Engraving text={note} height={0.31} weight={600} color={active ? '#7a3d10' : '#6b5a40'} align="right" position={[w / 2 - 0.36, 0, 0.012]} />
      </group>
    </group>
  );
}

const noteOf = (a: Activation, top: boolean) => (a.waiting >= 0 ? `停在第 ${a.waiting + 1} 行` : a.got.length ? `拿到 ${a.got[a.got.length - 1]}` : top ? '正在做' : '');

/** Lets go of its child once the pile tips over. */
function Topple({ i, y0, on, children }: { i: number; y0: number; on: boolean; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(0);
  useFrame((_, dt) => {
    if (!on && t.current === 0) return;
    t.current = on ? (stageBridge.motionReduced() ? 9 : t.current + Math.min(dt, 0.05)) : 0;
    const p = toppled(i, y0, t.current);
    const k = on ? 1 : 0;
    ref.current!.position.set(p.at[0] * k, p.at[1] * k, p.at[2] * k);
    ref.current!.rotation.set(p.turn[0] * k, p.turn[1] * k, p.turn[2] * k);
  });
  return <group ref={ref}>{children}</group>;
}

/* ---------------- the numbering press ---------------- */

function Printer({ printed, ready, live, onPress }: { printed: readonly number[]; ready: boolean; live: boolean; onPress: () => void }) {
  const head = useRef<THREE.Group>(null);
  const kick = useRef(0);
  const { hot, handlers } = useHot(live);
  useChime(printed.length, () => {
    kick.current = 1;
  });
  useFrame((_, dt) => {
    kick.current = Math.max(0, kick.current - dt * 4);
    head.current!.position.y = 1.22 - 0.42 * Math.sin(Math.min(1, kick.current) * Math.PI);
  });
  const shown = printed.slice(-7);
  const from = printed.length - shown.length;
  return (
    <group position={[6.3, 0, 0.5]}>
      <Halo on={ready} radius={1.25} y={0.03} color="#f5c451" />
      <group {...handlers} onClick={press(live, onPress)}>
        <Block mat="blackSteel" size={[1.7, 0.4, 1.3]} position={[0, 0.2, 0]} bevel={0.08} />
        <Block mat="blackSteel" size={[0.3, 1.5, 0.4]} position={[-0.62, 0.9, -0.35]} bevel={0.08} />
        <Block mat="blackSteel" size={[1.3, 0.34, 0.46]} position={[-0.1, 1.68, -0.32]} bevel={0.1} />
        <group ref={head} position={[0, 1.22, 0]}>
          <mesh material={material('steel')} position={[0.1, 0.3, -0.2]} castShadow>
            <cylinderGeometry args={[0.09, 0.09, 0.8, 20]} />
          </mesh>
          <Block mat="brass" tint={ready || hot ? '#f3cf86' : undefined} size={[0.8, 0.22, 0.66]} position={[0.1, -0.12, -0.1]} bevel={0.06} />
        </group>
        <mesh material={material('enamel', ready ? '#f0bd4c' : '#8a3a2c')} position={[0.1, 2.2, -0.24]} castShadow>
          <sphereGeometry args={[0.2, 28, 20]} />
        </mesh>
        <Plate text="打印" height={0.36} position={[0, 0.2, 0.68]} tint={ready ? '#f2c65c' : undefined} />
        <HitBox size={[1.9, 2.5, 1.5]} position={[0, 1.2, 0]} />
      </group>
      {/* the strip that comes out of it */}
      <group position={[-0.7, 0, 1.95]}>
        <Block mat="walnut" tint="#a08468" size={[5.0, 0.24, 0.9]} position={[0, 0.12, 0]} bevel={0.05} />
        <Plate text="打印出来的" height={0.32} position={[-1.62, 0.2, 0.48]} rotation={[-0.5, 0, 0]} />
        {shown.map((v, k) => (
          <Glide key={from + k} at={[-2.05 + k * 0.68, 0.58, -0.05]} rotation={[-0.3, 0, 0]} rate={9} hop={0.8}>
            <FromPress>
              <Block mat="paper" tint="#f1e8cf" size={[0.58, 0.68, 0.04]} bevel={0.01} />
              <Engraving text={String(v)} height={0.62} mono weight={700} color="#1d1208" position={[0, 0, 0.024]} />
            </FromPress>
          </Glide>
        ))}
      </group>
    </group>
  );
}
/** New tiles start under the press. */
function FromPress({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current = stageBridge.motionReduced() ? 1 : Math.min(1, t.current + Math.min(dt, 0.05) * 2.6);
    const k = (1 - t.current) ** 3;
    ref.current!.position.set(0.6 * k, 0.3 * k, -2 * k);
  });
  return <group ref={ref}>{children}</group>;
}

/* ---------------- the station ---------------- */

const expected = (e: StepEvent, pile: readonly Activation[]): string => {
  const top = pile[pile.length - 1];
  switch (e.kind) {
    case 'call':
      return top ? `${top.proc}(${top.arg}) 走到第 ${e.line + 1} 行，要调用 ${e.proc}(${e.arg})：压一本新的上去。` : `从 ${e.proc}(${e.arg}) 开始：把第一本账册放上底座。`;
    case 'overflow':
      return `还要调用下一层，再压一本。`;
    case 'print':
      return `${top.proc}(${top.arg}) 这时打印 ${e.value}：压一下打印机。`;
    case 'return':
      return e.value === null ? `${top.proc}(${top.arg}) 做完了：把最上面这本拿走。` : pile.length === 1 ? `${top.proc}(${top.arg}) 算出了 ${e.value}，这就是最后的结果。把最后这本拿走。` : `${top.proc}(${top.arg}) 算出了 ${e.value}：拿走它，把结果留给下面那本。`;
    default:
      return '';
  }
};
type Hand = 'call' | 'print' | 'return';
const handOf = (e: StepEvent): Hand => (e.kind === 'print' ? 'print' : e.kind === 'return' ? 'return' : 'call');

export function Tower({ state, dispatch, live, focus }: { state: RecState; dispatch: (a: RecAction) => void; live: boolean; focus: boolean }) {
  const { events } = liveTraceOf(state);
  const program = liveProgramOf(state);
  const open = replayUnlocked(state);
  const { pile, done } = useMemo(() => activationsAt(events, state.cursor), [events, state.cursor]);
  const beat = nextBeat(events, state.cursor);
  const event = currentEvent(state);
  const fell = event?.kind === 'overflow';
  const printed = useMemo(() => events.slice(0, state.cursor).filter((e): e is EventOf<'print'> => e.kind === 'print').map((e) => e.value), [events, state.cursor]);
  const [running, setRunning] = useState(false);
  const [nope, setNope] = useState<string | null>(null);

  useEffect(() => setNope(null), [state.cursor, state.program, state.wild]);
  useEffect(() => setRunning(false), [state.program, state.wild]);
  useEffect(() => {
    if (!running || !live) return;
    if (!beat) return setRunning(false);
    const t = window.setTimeout(() => dispatch({ type: 'cursor', cursor: beat.at }), state.wild && pile.length > 4 ? 95 : EVERY_MS);
    return () => window.clearTimeout(t);
  }, [running, live, beat?.at, dispatch, state.wild, pile.length]);
  useChime(`${state.program}${state.wild}${state.cursor}`, () => {
    if (!focus || !event) return;
    if (event.kind === 'call') sfx('relay', { pitch: Math.min(1.6, 0.6 + pile.length * 0.07), gain: 0.7 });
    if (event.kind === 'print') sfx('press', { pitch: 1.1 });
    if (event.kind === 'return') sfx('whoosh', { pitch: 1.1, gain: 0.5 });
    if (event.kind === 'overflow') sfx('error');
    if (!beat && event.kind !== 'overflow') sfx('success', { gain: 0.7 });
  });

  const does = (h: Hand) => {
    if (!open) return refuse('先在桌上摆出你的预测，盖章以后才能动手。');
    if (!beat) return refuse(fell ? '栈已经塌了。换个程序，或从头再来。' : '这个程序做完了。');
    if (handOf(beat.event) === h) return dispatch({ type: 'cursor', cursor: beat.at });
    refuse(h === 'return' ? `最上面这本还没做完，拿不走。${expected(beat.event, pile)}` : h === 'call' ? `现在还不用压新的。${expected(beat.event, pile)}` : `现在还不该打印。${expected(beat.event, pile)}`);
  };
  const refuse = (text: string) => {
    sfx('error', { gain: 0.5 });
    setNope(text);
  };
  const next = pile.length + done.length;
  const waits = open && live && beat ? handOf(beat.event) : null;
  const all = [...pile.map((a, i) => ({ a, i, over: false })), ...done.map((a, i) => ({ a, i, over: true }))].sort((x, y) => x.a.frame - y.a.frame);
  const words = nope ?? (!open ? '先猜结果，盖章。然后你来当电脑：一本本压上去，再一本本拿下来。' : fell ? `压到 ${MAX_DEPTH} 层，栈满了，全塌了。从 6 往上加，永远碰不到 5，它停不下来。` : beat ? expected(beat.event, pile) : `做完了。${printed.length ? `打印出 ${printed.join(' ')}。` : done.length ? `最后算出 ${done[done.length - 1].value}。` : ''}`);
  const line = event && 'line' in event ? (event.kind === 'call' ? 0 : event.line) : -1;
  const source = program.procs[program.entry].source;
  const drop = { id: 'pile', at: [PILE[0], PILE[1] + (pile.length + 0.5) * LEDGER.h, PILE[2]] as const, reach: 190 };
  return (
    <group>
      {/* the plinth */}
      <mesh material={material('ceramic', '#cdbf9f')} position={[PILE[0], 0.1, PILE[2]]} castShadow receiveShadow>
        <cylinderGeometry args={[2.75, 2.95, 0.2, 64]} />
      </mesh>
      <mesh material={material('brass')} position={[PILE[0], 0.24, PILE[2]]} castShadow receiveShadow>
        <cylinderGeometry args={[2.6, 2.6, 0.1, 64]} />
      </mesh>
      <Halo on={waits === 'call'} radius={2.9} y={0.03} color="#f5c451" />
      <CodeBoard lines={source} on={source.map((_, i) => i === line)} position={[-7.3, 0, 0.9]} width={3.9} size={31} />
      {/* blank ledgers, waiting to be used */}
      <group position={[SUPPLY[0], 0, SUPPLY[2]]}>
        <Block mat="walnut" tint="#a08468" size={[2.7, 0.12, 1.4]} position={[0, 0.06, 0]} bevel={0.04} />
        <group scale={SMALL} position={[0, 0.12, 0]}>
          <Ledger title="" note="" tint={LEATHER[1]} active={false} />
        </group>
        <group scale={SMALL} position={[0.04, 0.12 + LEDGER.h * SMALL, 0.02]} rotation={[0, 0.05, 0]}>
          <Ledger title="" note="" tint={LEATHER[3]} active={false} />
        </group>
      </group>
      {all.map(({ a, i, over }) => {
        const top = !over && i === pile.length - 1;
        const at = over ? doneAt(i) : pileAt(i);
        return (
          <Grab key={a.frame} at={at} rotation={[0, over ? ((i * 5) % 3) * 0.04 - 0.04 : ((i * 3) % 5) * 0.018 - 0.036, 0]} scale={over ? SMALL : 1} spots={[]} disabled={!live || over || fell} onDrop={() => (top ? does('return') : refuse(`上面还压着 ${pile.length - 1 - i} 本，只能先拿最上面的。`))} onTap={() => (top ? does('return') : refuse(`上面还压着 ${pile.length - 1 - i} 本，只能先拿最上面的。`))}>
            {({ hot }) => (
              <Topple i={i} y0={at[1]} on={fell && !over}>
                <Ledger title={over ? '' : `${a.proc}(${a.arg})`} note={over ? '' : noteOf(a, top)} tint={LEATHER[a.frame % LEATHER.length]} active={top} hot={hot} />
              </Topple>
            )}
          </Grab>
        );
      })}
      <Plate text="新的账册" height={0.38} position={[SUPPLY[0], 0.12, SUPPLY[2] + 0.82]} rotation={[-0.5, 0, 0]} />
      {fell ? null : (
        <Grab key={next} at={[SUPPLY[0], SUPPLY[1] + 2 * LEDGER.h * SMALL, SUPPLY[2]]} scale={SMALL} spots={[drop]} disabled={!live} onDrop={(s) => s && does('call')} onTap={() => does('call')}>
          {({ hot }) => <Ledger title="" note="" tint={LEATHER[next % LEATHER.length]} active={waits === 'call'} hot={hot} />}
        </Grab>
      )}
      <Counter value={pile.length} digits={2} position={[3.35, 0.52, -1.7]} label="叠了几层" />
      <Printer printed={printed} ready={waits === 'print'} live={live} onPress={() => does('print')} />
      {/* ledgers whose call is over */}
      <group position={[TROLLEY[0], 0, TROLLEY[2]]}>
        <Block mat="walnut" tint="#a08468" size={[2.9, 0.16, 1.5]} position={[0, TROLLEY[1] - 0.08, 0]} bevel={0.05} />
        {[-1.2, 1.2].flatMap((x) => [-0.5, 0.5].map((z) => <Block key={`${x}${z}`} mat="brass" size={[0.1, TROLLEY[1] - 0.1, 0.1]} position={[x, (TROLLEY[1] - 0.1) / 2, z]} />))}
        <Plate text={done.length ? `做完 ${done.length} 本` : '做完的'} height={0.44} position={[0, TROLLEY[1] - 0.12, 0.8]} rotation={[-0.2, 0, 0]} />
      </group>
      <Plate text={words} height={0.44} width={10.4} position={[0.3, 0.16, 3.55]} rotation={[-0.85, 0, 0]} tint={nope || fell ? '#e8a08a' : !beat && open ? '#b9d08a' : '#dcbd80'} />
      <PushButton position={[-4.4, 0, 1.9]} radius={0.36} lit={running} disabled={!live || !open || !beat} color={running ? '#e8894b' : '#f5c451'} onPress={() => setRunning((r) => !r)}>
        <Plate text={running ? '停一停' : '自动走'} height={0.36} position={[0, 0.04, 0.8]} rotation={[-0.95, 0, 0]} />
      </PushButton>
      <PushButton position={[-3.1, 0, 1.9]} radius={0.3} disabled={!live || state.cursor === 0} color="#8fbf9a" onPress={() => dispatch({ type: 'cursor', cursor: 0 })}>
        <Plate text="从头来" height={0.36} position={[0, 0.04, 0.8]} rotation={[-0.95, 0, 0]} />
      </PushButton>
      {isRevealed(state.quiz, 'test1') ? (
        <group position={[-7.0, 0.42, 3.3]} rotation={[-0.55, 0.2, 0]}>
          <Key position={[-0.72, 0, 0]} width={1.36} text="Test1(6)" on={state.wild} live={live} onPress={() => dispatch({ type: 'wild', on: !state.wild })} />
          <Key position={[0.72, 0, 0]} width={1.2} text="Fib(4)" on={state.program === 'fib'} live={live} onPress={() => dispatch({ type: 'program', id: state.program === 'fib' ? 'test1' : 'fib' })} />
        </group>
      ) : null}
      <AnswerDesk questions={REC_QUESTIONS} quiz={state.quiz} dispatch={dispatch} live={live} tools={TOOLS} position={DESK} onOpen={(id) => dispatch({ type: 'program', id: (Object.keys(QUESTION_OF) as RecProgramId[]).find((k) => QUESTION_OF[k] === id)! })} />
    </group>
  );
}
