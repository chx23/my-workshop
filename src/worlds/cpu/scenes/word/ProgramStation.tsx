import { useMemo, useRef } from 'react';
import type * as THREE from 'three';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { REG_NAMES, toI16 } from '../../engine/isa.ts';
import type { MachineState } from '../../engine/machine.ts';
import { lastBitOp } from '../../levels/bitMoves.ts';
import { RISC_LEVEL_BY_ID } from '../../levels/riscLevels.ts';
import { ASK_WAIT, comparesOf, cursorOf, isOmitted, placedAt, rackRows, regText, RISC_PLAY } from '../../levels/riscPlay.ts';
import { askAnswer, bootMachine, currentLine, publicCases, runCorrect, type RiscAction, type RiscState } from '../../levels/riscRuntime.ts';
import { Dial } from '../hall/Dial.tsx';
import { FACE_Z, OnDesk, PRINT } from '../hall/Hall.tsx';
import { AMBER, DIM, GREEN, Key, RED, Window } from '../hall/parts.tsx';
import { BitBoard } from './BitBoard.tsx';
import { CardTray } from './CardTray.tsx';
import { Drawers } from './Drawers.tsx';
import { LampScreen } from './LampScreen.tsx';
import { ProgramRack, RACK_W, type Plate } from './ProgramRack.tsx';
import { StackTower } from './StackTower.tsx';

/** One place at the sixteen-bit machine: the program on the left, what it works on to the right, cards on the desk. */

const RACK: V3 = [-4.28 + RACK_W / 2, 6.34, FACE_Z + 0.1];
const DEVICE_X = 1.98;
const DEVICE: V3 = [DEVICE_X, 5.86, FACE_Z + 0.12];
const WORD_MARKS = [0, 32767, -32768] as const;
const minus = (text: string) => text.replace(/-(?=\d)/g, '−');

export interface StationProps {
  state: RiscState;
  dispatch: (a: RiscAction) => void;
  live: boolean;
  /** The chapter's first place shares its desk with the keepsake. */
  first?: boolean;
  /** Lines of the act before, kept on the rack above this program. */
  past?: readonly string[];
  /** Shown instead of the live machine while the closing scene replays the program. */
  film?: MachineState | null;
}

export function ProgramStation({ state, dispatch, live, first, past, film }: StationProps) {
  const play = RISC_PLAY[state.levelId];
  const spec = RISC_LEVEL_BY_ID[state.levelId];
  const m = film ?? state.machine;
  // before the first step the machine is shown as it will start
  const idle = useMemo(() => (m ? null : bootMachine(state)), [m, state.assembled, state.inputCase]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = m ?? idle;
  const plates = useMemo<Plate[]>(
    () => [
      ...(past ?? []).map((text, i): Plate => ({ line: -1000 + i, kind: 'code', text, addr: null, own: false, past: true })),
      ...rackRows(state.levelId, state.source, state.assembled.lineToAddr),
    ],
    [past, state.levelId, state.source, state.assembled]
  );
  const cursor = cursorOf(state);
  const placed = useMemo(() => play.cards.map((c) => placedAt(state.levelId, state.source, c) !== null), [play, state.levelId, state.source]);
  const rowAt = useRef<((ray: THREE.Ray) => number | null) | null>(null);
  const cases = publicCases(spec);
  const omitted = isOmitted(state.source, play.omit.code);
  const truth = useMemo(() => askAnswer(state), [state]);
  const pointed = plates.find((p) => !p.past && p.line === cursor);
  const canTake = Boolean(pointed && pointed.kind !== 'todo');

  const lines = useMemo(() => statusLines(film ? { ...state, machine: film } : state, truth, omitted), [state, film, truth, omitted]);
  const touched = m?.trace.lastWrittenReg ?? null;
  const cw = 5.1 / play.watch.length;
  const optionW = Math.min(2.1, (8.1 - cases.length * 1.36) / play.ask.options.length);
  return (
    <group>
      <ProgramRack position={RACK} plates={plates} exec={film ? (state.assembled.addrToLine[film.fetchedPc ?? film.pc] ?? null) : currentLine(state)} cursor={cursor} live={live} onPoint={(line) => dispatch({ type: 'cursor', line })} rowAt={rowAt} />
      {play.watch.map((r, i) => (
        <Window
          key={r.reg}
          position={[DEVICE_X - 2.55 + (i + 0.5) * cw, 8.36, FACE_Z + 0.12]}
          width={cw - 0.2}
          height={0.5}
          size={0.46}
          text={minus(regText(shown?.regs[r.reg] ?? 0, r.as))}
          color={touched === r.reg ? '#9ff0b8' : m ? AMBER : '#b08a50'}
          frame="steel"
        >
          <Stamp text={`${REG_NAMES[r.reg]} ${r.role === REG_NAMES[r.reg] ? '' : r.role}`} y={0.48} />
        </Window>
      ))}
      <Device state={state} m={m} shown={shown} dispatch={dispatch} live={live} first={first} />

      <OnDesk x={0}>
        <CardTray
          cards={play.cards}
          placed={placed}
          beside={first}
          live={live}
          onPut={(card, under) => dispatch({ type: 'putCard', card, under })}
          onTake={(card) => dispatch({ type: 'takeCard', card })}
          rowAt={rowAt}
        />
        {(
          [
            ['走一条', () => dispatch({ type: 'step', unit: 'instruction' }), state.assembled.ok, undefined, false],
            ['跑完', () => dispatch({ type: 'run' }), state.assembled.ok, '#9ccf9b', false],
            ['复位', () => dispatch({ type: 'resetMachine' }), m !== null, undefined, false],
            ['取下这行', () => dispatch({ type: 'takeLine', line: cursor }), canTake && !m, undefined, false],
            [omitted ? '放回去' : play.omit.label, () => dispatch({ type: 'omit' }), omitted || state.source.includes(play.omit.code), '#e0836a', omitted],
          ] as const
        ).map(([label, act, on, tint, active], i) => (
          <Key key={i} position={[(i - 2) * 1.62, 0.02, 1.2]} width={1.5} depth={0.44} label={label} size={0.29} state="none" tint={on ? tint : '#a39a86'} active={active} disabled={!live || !on} onPress={act} />
        ))}
        {cases.map((tc, i) => (
          <Key key={tc.id} position={[-3.42 + i * 1.36, 0.02, 1.76]} width={1.26} depth={0.42} label={caseLabel(tc.inputs, i)} size={0.28} state="none" active={state.inputCase === i} disabled={!live} onPress={() => dispatch({ type: 'selectInputs', index: i })} />
        ))}
        {play.ask.options.map((text, i) => (
          <Key key={text} position={[4.05 - (play.ask.options.length - i - 0.5) * optionW, 0.02, 1.76]} width={optionW - 0.1} depth={0.42} label={text} size={Math.min(0.28, (optionW - 0.2) / (wideOf(text) * 0.76))} state="none" tint={truth === i && state.guess !== undefined ? '#9ccf9b' : '#c3d3d8'} active={state.guess === i && truth !== i} disabled={!live} onPress={() => dispatch({ type: 'guess', option: i })} />
        ))}
      </OnDesk>
      <group position={[0, 0.72, 5.35]} rotation={[-0.62, 0, 0]}>
        <GlassDisplay position={[0, 0, 0]} width={7.5} height={1.14} lines={lines} />
      </group>
      <Block mat="iron" size={[5.6, 0.7, 0.5]} position={[0, 0.3, 5.0]} bevel={0.06} />
    </group>
  );
}

const wideOf = (text: string) => [...text].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 1 : 0.58), 0);
const caseLabel = (inputs: readonly number[] | undefined, i: number) => (inputs?.length === 1 ? (inputs[0] > 999 ? inputs[0].toString(16).toUpperCase() : `输入 ${inputs[0]}`) : `第 ${i + 1} 组`);

/** Dark lettering stamped into the cream cabinet. */
function Stamp({ text, y = 0 }: { text: string; y?: number }) {
  return <Engraving text={text} height={0.3} weight={700} color={PRINT} position={[0, y, 0.02]} />;
}

/** Splits a long sentence at its first stop, so it never runs off the glass. */
function twoLines(text: string, size: number, color: string) {
  const parts = text.split(/(?<=[。；，])(?=.)/);
  if (wideOf(text) < 24 || parts.length < 2) return [{ text, size: Math.min(size, 7.1 / (wideOf(text) * 0.76)), color }];
  const half = Math.ceil(parts.length / 2);
  return [parts.slice(0, half).join(''), parts.slice(half).join('')].map((t) => ({ text: t, size: Math.min(0.32, 7.1 / (wideOf(t) * 0.76)), color }));
}

function statusLines(state: RiscState, truth: number, omitted: boolean) {
  const play = RISC_PLAY[state.levelId];
  const m = state.machine;
  if (!state.assembled.ok) {
    const d = state.assembled.diagnostics[0];
    return [{ text: `第 ${d?.line ?? '?'} 行有错，机器读不懂`, size: 0.38, color: RED }, ...twoLines(d?.message ?? '', 0.3, '#f0dfb8').slice(0, 1)];
  }
  if (m?.fault) return [{ text: omitted ? '弄坏了。机器停在这里：' : '机器停住了：', size: 0.36, color: RED }, ...twoLines(faultText(m), 0.32, '#f0dfb8').slice(0, 1)];
  if (m?.halted) {
    const out = m.outNum.length ? `输出 ${m.outNum.map((v) => (state.levelId === 'R01' ? v.toString(16).toUpperCase().padStart(4, '0') : toI16(v))).join('，')}` : state.levelId === 'R06' ? `屏幕上亮了 ${m.framebuffer.reduce((n, v) => n + (v ? 1 : 0), 0)} 个灯` : '停机了，没有输出';
    const wrong = runCorrect(state) === false;
    const told = state.guess === undefined ? '' : wrong ? ASK_WAIT : truth < 0 ? '' : state.guess === truth ? '你猜对了。' : `你猜错了，答案是「${play.ask.options[truth]}」`;
    return [{ text: minus(out), size: 0.42, color: wrong ? AMBER : GREEN }, { text: told || `一共做了 ${m.instructionCount} 条指令`, size: 0.32, color: '#cfe6d2' }];
  }
  if (m) {
    const line = state.assembled.addrToLine[m.fetchedPc ?? m.pc];
    const text = state.source.split('\n')[(line ?? 1) - 1]?.replace(/;.*$/, '').trim() ?? '';
    return [{ text: `刚做完 ${text}`, size: 0.38, color: AMBER }, { text: minus(m.trace.summary.replace(/^[A-Z]+:\s*/, '')), size: Math.min(0.32, 7.1 / (wideOf(m.trace.summary) * 0.72)), color: '#f0dfb8' }];
  }
  return [...twoLines(play.ask.question, 0.38, AMBER), { text: state.guess === undefined ? '先按一个答案，再跑程序' : `你猜「${play.ask.options[state.guess]}」。跑一遍看看`, size: 0.31, color: DIM }];
}

function faultText(m: MachineState): string {
  const hex = (v: number) => v.toString(16).toUpperCase().padStart(3, '0');
  if (m.fault?.code === 'INVALID_PC') return `RET 把 ${hex(m.fault.pc ?? m.pc)} 当成返回地址，跳到了没有程序的地方`;
  if (m.fault?.code === 'STACK_OVERFLOW') return `一层压一层，塔里已有 ${m.stats.maxCallDepth} 层，栈用光了`;
  return m.fault?.message ?? '';
}

function Device({ state, m, shown, dispatch, live, first }: { first?: boolean; state: RiscState; m: MachineState | null; shown: MachineState | null; dispatch: (a: RiscAction) => void; live: boolean }) {
  const bit = useMemo(() => (state.levelId === 'R01' && m ? lastBitOp(bootMachine(state)!, m.instructionCount) : null), [state, m]);
  const compare = useMemo(() => {
    if (state.levelId !== 'R02' || !m) return null;
    const all = comparesOf(bootMachine(state)!, 0, 2, m.instructionCount).filter((c) => c.at <= m.instructionCount);
    return all[all.length - 1] ?? null;
  }, [state, m]);
  switch (state.levelId) {
    case 'R01':
      return <BitBoard position={DEVICE} x={shown?.inputQueue[0] ?? 0} op={bit} />;
    case 'R02': {
      const plain = compare ? compare.a - compare.b : 0;
      const [a, b] = compare ? [compare.a, compare.b] : [toI16(shown?.inputQueue[1] ?? 0), toI16(shown?.inputQueue[2] ?? 0)];
      return (
        <group>
          <Dial
            position={[DEVICE_X - 0.5, 5.82, FACE_Z + 0.12]}
            half={32768}
            marks={WORD_MARKS}
            from={a}
            pin={b}
            walk={compare ? { from: a, by: -b } : null}
            lines={
              compare
                ? [
                    { text: `${minus(String(a))} − ${b < 0 ? `(${minus(String(b))})` : b}`, color: '#f4dfae' },
                    { text: minus(compare.v ? `该到 ${plain}，越过接缝` : `得 ${plain}`), color: compare.v ? RED : GREEN },
                  ]
                : [
                    { text: minus(`max = ${a}`), color: '#f4dfae' },
                    { text: minus(`x = ${b}`), color: '#8fd8e8' },
                  ]
            }
          />
          {(['N', 'V'] as const).map((f, i) => {
            const on = compare ? (f === 'N' ? compare.n : compare.v) : false;
            return (
              <Window key={f} position={[DEVICE_X + 2.02, 6.62 - i * 1.18, FACE_Z + 0.12]} width={0.62} height={0.5} text={compare ? (on ? '1' : '0') : '-'} color={on ? '#ff8a5c' : AMBER} frame="steel">
                <Stamp text={f === 'N' ? 'N 负' : 'V 溢出'} y={0.48} />
              </Window>
            );
          })}
          <group position={[DEVICE_X + 2.02, 4.36, FACE_Z + 0.06]}>
            {compare ? <Stamp text={compare.n === compare.v ? 'N = V' : 'N ≠ V'} /> : null}
            {compare ? <Stamp text={(compare.swapped ? ['x', 'max'] : ['max', 'x']).join(compare.n === compare.v ? ' ≥ ' : ' < ')} y={-0.32} /> : null}
          </group>
        </group>
      );
    }
    case 'R03':
      return <Drawers position={DEVICE} read={(a) => shown?.memory[a] ?? 0} pointer={shown?.regs[1] ?? 0} hot={m?.trace.lastAccessAddr ?? null} kind={m?.trace.lastAccessKind ?? null} />;
    case 'R06':
      return <LampScreen position={[DEVICE_X, 5.78, FACE_Z + 0.12]} size={3.86} pixels={shown?.framebuffer ?? []} picked={state.pixel} onPick={live || state.pixel !== undefined ? (index) => dispatch({ type: 'pixel', index }) : undefined} stagger={0.03} />;
    default:
      return <StackTower position={[DEVICE_X - 0.18, 4.06, FACE_Z + 0.4]} machine={m} name={state.levelId === 'R04' ? 'square' : 'fact'} aside={first} />;
  }
}
