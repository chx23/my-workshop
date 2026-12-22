import { useFrame } from '@react-three/fiber';
import { useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { BLANK, type Move, type TmRule } from '../../engine/turing.ts';
import { HALT } from '../../levels/tmTable.ts';
import { Jewel, Plate, Press, Print, Reel } from '../kit.tsx';
import { SymbolMark } from './RuleRack.tsx';

/** What lies in front of the tape machine: tiles to predict with, and a stand to write a card on. */

/** Sinks into the bench while it is not needed. */
export function Riser({ up, depth = 1.6, children }: { up: boolean; depth?: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const k = useSpring(up ? 1 : 0, 130, 20);
  useFrame(() => {
    ref.current!.position.y = (k.current - 1) * depth;
    ref.current!.visible = k.current > 0.02;
  });
  return <group ref={ref}>{children}</group>;
}

/** One tile of a prediction: a die that turns to its next symbol when it is touched. */
function Tile({ symbol, position, live, verdict, onPress }: { symbol: string; position: V3; live: boolean; verdict: boolean | null; onPress: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const turns = useRef(0);
  const seen = useRef(symbol);
  if (seen.current !== symbol) {
    seen.current = symbol;
    turns.current += 1;
  }
  const a = useSpring(turns.current * Math.PI * 2, 120, 15);
  useFrame(() => {
    ref.current!.rotation.x = a.current;
  });
  return (
    <group position={[...position]}>
      <Block mat="blackSteel" size={[0.92, 0.12, 0.9]} position={[0, -0.18, 0]} bevel={0.03} />
      <group ref={ref}>
        <Press onPress={onPress} disabled={!live} sound="tick" reach={[0.96, 0.4, 0.96]}>
          {(hot) => (
            <group position={[0, hot ? 0.05 : 0, 0]}>
              <Block mat="ceramic" tint={verdict === false ? '#f0a58c' : verdict ? '#bfe6c2' : hot ? '#fff6de' : '#e9dfc8'} size={[0.82, 0.2, 0.82]} bevel={0.06} />
              {symbol === BLANK ? null : (
                <group rotation={[-Math.PI / 2, 0, 0]}>
                  <SymbolMark symbol={symbol} height={0.8} position={[0, 0, 0.106]} />
                </group>
              )}
            </group>
          )}
        </Press>
      </group>
    </group>
  );
}

export function GuessTiles({ cells, truth, x0, live, filled, onTurn }: { cells: readonly string[]; truth: readonly string[] | null; x0: number; live: boolean; filled: boolean; onTurn: (cell: number) => void }) {
  const right = truth ? cells.every((c, i) => c === truth[i]) : null;
  return (
    <group position={[0, 0.5, 3.3]} rotation={[0.24, 0, 0]}>
      <Block mat="walnut" tint="#b08a68" size={[cells.length + 0.5, 0.2, 1.24]} position={[x0 + (cells.length - 1) / 2, -0.3, 0]} bevel={0.05} />
      {cells.map((c, i) => (
        <Tile key={i} symbol={c} position={[x0 + i, 0, 0]} live={live} verdict={truth ? c === truth[i] : null} onPress={() => onTurn(i)} />
      ))}
      <group position={[x0 + (cells.length - 1) / 2, -0.2, 0.74]} rotation={[-0.75, 0, 0]}>
        <Plate
          text={right === null ? (filled ? '你猜停机时的纸带，跑完再对' : '先猜：停机时纸带会变成什么？点牌子翻面') : right ? '猜对了，和纸带一模一样' : '和纸带不一样：红的几格再想想'}
          width={cells.length + 0.4}
          height={0.44}
          size={0.38}
          color={right === null ? undefined : right ? '#8df0b4' : '#ff9a7c'}
        />
      </group>
    </group>
  );
}

const MOVE_OPTIONS = [
  { value: 'L', text: '左移' },
  { value: 'R', text: '右移' },
  { value: 'N', text: '不动' },
];

/** Three drums that together make one card: what to write, which way to go, what to become. */
export function CardStand({ selected, rule, alphabet, states, live, onSet, onClear, x = 0 }: {
  selected: { readonly state: string; readonly read: string } | null;
  rule: TmRule | undefined;
  alphabet: readonly string[];
  states: readonly string[];
  live: boolean;
  onSet: (patch: Partial<Pick<TmRule, 'write' | 'move' | 'next'>>) => void;
  onClear: () => void;
  x?: number;
}) {
  const on = live && selected !== null;
  return (
    <group position={[x, 0.72, 3.22]} rotation={[-0.72, 0, 0]}>
      <Block mat="walnut" tint="#b08a68" size={[8.3, 1.36, 0.3]} position={[0, -0.02, -0.42]} bevel={0.08} />
      <Block mat="brass" size={[8.36, 0.06, 0.34]} position={[0, 0.67, -0.4]} bevel={0.02} />
      <Block mat="brass" size={[8.36, 0.06, 0.34]} position={[0, -0.7, -0.4]} bevel={0.02} />
      <group position={[-2.95, 0.06, -0.22]}>
        <Block mat="ceramic" tint="#b3a78d" size={[2.0, 0.84, 0.08]} bevel={0.04} />
        {selected ? (
          <>
            <Print text={selected.state} mono weight={700} height={selected.state.length > 6 ? 0.3 : 0.38} color="#2c1c08" position={[0, 0.2, 0.05]} />
            <Print text="读到" height={0.32} color="#7a5a30" position={[-0.36, -0.2, 0.05]} />
            <SymbolMark symbol={selected.read} height={0.5} position={[0.36, -0.2, 0.05]} />
          </>
        ) : (
          <>
            <Print text="先在架子上" height={0.3} color="#7a5a30" position={[0, 0.18, 0.05]} />
            <Print text="点一个牌位" height={0.3} color="#7a5a30" position={[0, -0.18, 0.05]} />
          </>
        )}
      </group>
      <Print text="写下" height={0.3} color="#f3dcae" glow position={[-1.66, 0.02, 0]} />
      <Reel position={[-0.75, 0.02, 0.06]} options={alphabet.map((s) => ({ value: s, text: s === BLANK ? '空白' : s }))} value={rule?.write ?? ''} width={0.86} size={0.52} disabled={!on} onChange={(write) => onSet({ write })} />
      <Print text="走" height={0.3} color="#f3dcae" glow position={[0.05, 0.02, 0]} />
      <Reel position={[0.8, 0.02, 0.06]} options={MOVE_OPTIONS} value={rule?.move ?? ''} width={1.0} size={0.46} disabled={!on} onChange={(move) => onSet({ move: move as Move })} />
      <Print text="变成" height={0.3} color="#f3dcae" glow position={[1.7, 0.02, 0]} />
      <Reel position={[2.93, 0.02, 0.06]} options={[...states, HALT].map((s) => ({ value: s, text: s }))} value={rule?.next ?? ''} width={1.72} size={0.44} mono disabled={!on} onChange={(next) => onSet({ next })} />
      <group position={[-2.95, -0.53, -0.2]}>
        <Press onPress={onClear} disabled={!on || !rule} sound="relay">
          {(hot) => <Plate text="收走这张牌" width={1.6} height={0.3} size={0.27} mat={hot ? 'copper' : 'iron'} color={rule ? '#ffe2c4' : '#8a7a66'} glow />}
        </Press>
      </group>
    </group>
  );
}

export interface CasePlate {
  readonly text: string;
  readonly state: 'todo' | 'done' | 'fail';
}

/** Strips of tape waiting on a sloped shelf behind the machine: pick one to thread it. */
export function CaseRack({ position, title, cases, value, live, width: W = 2.05, size = 0.5, onPick }: { position: V3; title: string; cases: readonly CasePlate[]; value: number; live: boolean; width?: number; size?: number; onPick: (i: number) => void }) {
  const span = cases.length * W + 1.5;
  return (
    <group position={[...position]}>
      <Block mat="walnut" tint="#a07e62" size={[span + 0.2, 0.5, 0.9]} position={[0, 0.14, 0]} bevel={0.08} />
      <group position={[0, 0.62, 0.02]} rotation={[-0.7, 0, 0]}>
        <Block mat="walnut" tint="#8d6c52" size={[span + 0.2, 0.86, 0.12]} position={[0, 0, -0.09]} bevel={0.05} />
        <Print text={title} height={0.36} color="#f0dcb4" glow position={[-span / 2 + 0.74, 0, -0.02]} />
        {cases.map((c, i) => {
          const on = i === value;
          return (
            <group key={c.text} position={[-span / 2 + 1.46 + W * (i + 0.5), 0, on ? 0.09 : 0.01]}>
              <Press onPress={() => onPick(i)} disabled={!live || on} sound="relay" reach={[W, 0.8, 0.2]}>
                {(hot) => (
                  <>
                    <Block mat="paper" tint={on ? '#fff0cf' : hot ? '#f6e8c8' : '#b5a88a'} size={[W - 0.16, 0.6, 0.06]} bevel={0.02} />
                    {on ? <Block mat="brass" size={[W - 0.1, 0.07, 0.1]} position={[0, -0.33, 0]} bevel={0.02} /> : null}
                    <Print text={c.text} mono weight={700} height={size} color="#241608" position={[-0.16, 0, 0.034]} />
                    <Jewel position={[W / 2 - 0.26, 0, 0.04]} radius={0.1} color={c.state === 'fail' ? '#ff6a4d' : '#43d17c'} on={c.state !== 'todo'} />
                  </>
                )}
              </Press>
            </group>
          );
        })}
      </group>
    </group>
  );
}
