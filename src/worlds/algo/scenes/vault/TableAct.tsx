import { useEffect, useState } from 'react';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { PushButton, ThrowLever } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { entryAt, formulaText, offsetOf } from '../../engine/arrays.ts';
import { ARRAY_QUESTIONS, BASE, COLS, ROWS, specOf, unfoldUnlocked, type ArrayAction, type ArrayState } from '../../levels/arrayRuntime.ts';
import { AnswerDesk, Roller, type Tool } from '../archive/AnswerDesk.tsx';
import { Plate, Rows, Sheet, useChime, type At } from '../archive/parts.tsx';
import { Wing } from '../archive/strings.tsx';
import { BED, BOARD, LYING, STANDING, TILES, bedAt, boardAt } from './bedMath.ts';
import { DESK } from './layout.ts';
import type { Face } from './Tray.tsx';

export const ROW_NAMES = ['Alice', 'Bill', 'Carol', 'David'] as const;
export const ROW_TINTS = ['#e6c98f', '#a9c7a6', '#e0ac92', '#a9bfd2'] as const;
const TOOLS: Readonly<Record<string, Tool>> = {
  row: { kind: 'wheels', groups: [{ digits: 3 }] },
  column: { kind: 'wheels', groups: [{ digits: 3 }] },
  reverse: { kind: 'wheels', groups: [{ before: '第', digits: 1, after: '行' }, { before: '第', digits: 1, after: '列' }] },
};
const cells = Array.from({ length: TILES }, (_, k) => ({ id: String(k), at: bedAt(k), reach: 62 }));

export interface TableHands {
  readonly state: ArrayState;
  readonly dispatch: (a: ArrayAction) => void;
  readonly refuse: (text: string) => void;
}

/** Puts one tile into memory by hand; only the next one in the chosen order fits. */
export function layTile({ state, dispatch, refuse }: TableHands, i: number, j: number, cell: number | null): void {
  dispatch({ type: 'pick', i, j });
  if (!unfoldUnlocked(state)) return refuse(`先猜 A[3,4] 的地址，盖章，再动手排。`);
  if (state.cursor >= TILES) return;
  const next = entryAt(specOf(state.order), BASE + state.cursor)!;
  const mine = offsetOf(specOf(state.order), i, j);
  if (i !== next.i || j !== next.j) return refuse(`${state.order === 'row' ? '行优先：一行排完再排下一行' : '列优先：一列排完再排下一列'}。现在轮到 A[${next.i},${next.j}]，不是 A[${i},${j}]。`);
  if (cell !== null && cell !== mine) return refuse(`中间不能空着：A[${i},${j}] 紧接着放进地址 ${BASE + mine}。`);
  dispatch({ type: 'cursor', cursor: state.cursor + 1 });
}

export function tableFaces(h: TableHands): Face[] {
  const { state } = h;
  return Array.from({ length: TILES }, (_, t) => {
    const i = Math.floor(t / COLS) + 1, j = (t % COLS) + 1;
    const at = offsetOf(specOf(state.order), i, j);
    const laid = at < state.cursor;
    const mine = state.picked?.i === i && state.picked.j === j;
    return {
      at: laid ? bedAt(at) : boardAt(i, j),
      rotation: laid ? LYING : STANDING,
      scale: laid ? 1 : 0.94,
      text: `${i},${j}`,
      tint: mine ? '#ffd25e' : ROW_TINTS[i - 1],
      hop: 0.12,
      grab: { spots: laid ? [] : cells, onDrop: (c) => (laid ? undefined : c !== null && layTile(h, i, j, Number(c))), onTap: () => (laid || at !== state.cursor ? h.dispatch({ type: 'pick', i, j }) : layTile(h, i, j, null)) },
    };
  });
}

const holes: readonly At[] = Array.from({ length: TILES }, (_, t): At => {
  const p = boardAt(Math.floor(t / COLS) + 1, (t % COLS) + 1);
  return [p[0], p[1], p[2] - 0.1, 0, -0.14];
});

/** The score table on its easel, the order lever, and the machine that works out an address. */
export function TableAct({ hands, on, live, words, bad }: { hands: TableHands; on: boolean; live: boolean; words: string; bad: boolean }) {
  const { state, dispatch, refuse } = hands;
  const open = unfoldUnlocked(state);
  const [running, setRunning] = useState(false);
  useEffect(() => setRunning(false), [state.order, on]);
  useEffect(() => {
    if (!running || !live) return;
    if (state.cursor >= TILES) return setRunning(false);
    const t = window.setTimeout(() => dispatch({ type: 'cursor', cursor: state.cursor + 1 }), 130);
    return () => window.clearTimeout(t);
  }, [running, live, state.cursor, dispatch]);
  useChime(state.cursor, () => on && state.cursor && sfx('press', { pitch: 0.7 + state.cursor * 0.03, gain: 0.6 }));
  const p = state.picked ?? { i: 3, j: 4 };
  const spec = specOf(state.order);
  const sum = open ? formulaText(spec, p.i, p.j) : `${BASE} + ？ = ？`;
  const pick = (d: Partial<{ i: number; j: number }>) => dispatch({ type: 'pick', i: Math.min(ROWS, Math.max(1, d.i ?? p.i)), j: Math.min(COLS, Math.max(1, d.j ?? p.j)) });
  return (
    <>
      <Wing on={on} from={[0, 6, 0]}>
        <Block mat="walnut" tint="#8d6f52" size={[COLS * BOARD.dx + 2.5, ROWS * BOARD.dy + 1.0, 0.12]} position={[BOARD.x - 0.7, BOARD.y + 0.16, BOARD.z - 0.12]} rotation={[-0.14, 0, 0]} bevel={0.05} />
        <Rows at={holes} size={[0.99, 0.66, 0.04]} mat="felt" tint="#33473c" bevel={0.02} cast={false} />
        {ROW_NAMES.map((n, i) => {
          const a = boardAt(i + 1, 1);
          return <Plate key={n} text={`${i + 1} ${n}`} width={1.36} height={0.42} position={[a[0] - 1.32, a[1], a[2] - 0.08]} rotation={[-0.14, 0, 0]} tint={ROW_TINTS[i]} />;
        })}
        {[1, 2, 3, 4, 5].map((j) => {
          const a = boardAt(1, j);
          return <Engraving key={j} text={`第 ${j} 列`} height={0.3} glow color="#f6e6bf" position={[a[0], a[1] + 0.56, a[2] - 0.12]} rotation={[-0.14, 0, 0]} />;
        })}
        {[-3.6, 3.0].map((x) => (
          <Block key={x} mat="walnut" tint="#7a5c42" size={[0.16, 5.4, 0.16]} position={[x, 2.5, BOARD.z - 0.5]} rotation={[0.05, 0, 0]} bevel={0.04} />
        ))}
      </Wing>
      <Wing on={on} from={[0, -5, 0]}>
        <ThrowLever position={[-6.5, 0, 2.9]} length={0.86} on={state.order === 'column'} disabled={!live} onThrow={(c) => dispatch({ type: 'order', order: c ? 'column' : 'row' })}>
          <Plate text="行优先" height={0.36} position={[-0.66, 0.06, 0.62]} rotation={[-0.9, 0, 0]} tint={state.order === 'row' ? '#f2c65c' : '#b99a62'} />
          <Plate text="列优先" height={0.36} position={[0.66, 0.06, 0.62]} rotation={[-0.9, 0, 0]} tint={state.order === 'column' ? '#f2c65c' : '#b99a62'} />
        </ThrowLever>
        <PushButton position={[-6.6, 0, 0.9]} radius={0.36} lit={running} disabled={!live} color={running ? '#e8894b' : '#f5c451'} onPress={() => (open ? setRunning((r) => !r) : refuse('先猜 A[3,4] 的地址，盖章，再动手排。'))}>
          <Plate text={running ? '停一停' : '排完它'} height={0.36} position={[0, 0.04, 0.78]} rotation={[-0.95, 0, 0]} />
        </PushButton>
        <group position={[5.35, 2.25, -2.9]} rotation={[0, -0.1, 0]} scale={1.22}>
          {[-1.1, 1.1].map((x) => (
            <Block key={x} mat="brass" size={[0.1, 2.2, 0.1]} position={[x, -0.9, -0.4]} bevel={0.03} />
          ))}
          <Block mat="walnut" tint="#a08468" size={[3.0, 2.2, 0.7]} position={[0, 1.1, -0.3]} rotation={[-0.2, 0, 0]} bevel={0.08} />
          <group position={[0, 1.16, 0.12]} rotation={[-0.2, 0, 0]}>
            <Plate text="算地址" height={0.4} position={[0, 0.84, 0.03]} />
            <Engraving text="行" height={0.38} glow color="#f6e6bf" position={[-1.1, 0.22, 0.04]} />
            <Engraving text="列" height={0.38} glow color="#f6e6bf" position={[0.32, 0.22, 0.04]} />
            <group position={[-0.5, 0.22, 0.12]} scale={0.8}>
              <Roller digit={p.i} x={0} live={live} onChange={(d) => pick({ i: d === 0 ? 1 : d })} />
            </group>
            <group position={[0.92, 0.22, 0.12]} scale={0.8}>
              <Roller digit={p.j} x={0} live={live} onChange={(d) => pick({ j: d === 0 ? 1 : d })} />
            </group>
            <Sheet width={2.72} height={0.72} position={[0, -0.68, 0.04]} text={sum.replace(' = ', '\n= ')} size={0.21} ground={open ? '#f0dfa8' : undefined} />
          </group>
        </group>
        <Plate text={words} height={0.42} width={9.4} position={[BED.x + 0.2, 0.14, 3.5]} rotation={[-0.85, 0, 0]} tint={bad ? '#e8a08a' : state.cursor >= TILES ? '#b9d08a' : '#dcbd80'} />
      </Wing>
      {on ? <AnswerDesk questions={ARRAY_QUESTIONS} quiz={state.quiz} dispatch={dispatch} live={live} tools={TOOLS} position={DESK} onOpen={(id) => dispatch({ type: 'order', order: id === 'column' ? 'column' : 'row' })} /> : null}
    </>
  );
}

export function tableWords(s: ArrayState): string {
  if (!unfoldUnlocked(s)) return s.order === 'row' ? '内存只有一长条。4 行 5 列的表要一格接一格排进去：先排哪个？' : '换成一列一列地排。A[3,4] 前面现在有几个？';
  if (s.cursor >= TILES) return '排好了。拨右边的行和列：不用一格格找，一次就算出地址。';
  const n = entryAt(specOf(s.order), BASE + s.cursor)!;
  return `把 A[${n.i},${n.j}] 拖进地址 ${BASE + s.cursor}，或者点它。排几个看出规律以后，按「排完它」。`;
}
