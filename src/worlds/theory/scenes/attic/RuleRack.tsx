import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { ANY, BLANK, type Move, type TmRule } from '../../engine/turing.ts';
import { Jewel, Plate, Press, Print } from '../kit.tsx';
import { INK } from './TapeMachine.tsx';

const LABEL = 1.85;
const COL = 1.8;
const ROW = 0.66;
const CARD: V3 = [1.68, 0.54, 0.05];

const arrow = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.17, -0.032);
  s.lineTo(0.03, -0.032);
  s.lineTo(0.03, -0.1);
  s.lineTo(0.18, 0);
  s.lineTo(0.03, 0.1);
  s.lineTo(0.03, 0.032);
  s.lineTo(-0.17, 0.032);
  s.closePath();
  return new THREE.ShapeGeometry(s);
})();
const dot = new THREE.CircleGeometry(0.06, 20);
const ink = new THREE.MeshStandardMaterial({ color: '#7a4a12', roughness: 0.8, side: THREE.DoubleSide });
const inkRed = new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.8, side: THREE.DoubleSide });

/** Which way the head goes: an arrow, or a dot for staying put. */
export function MoveMark({ move, position, scale = 1, hot = false }: { move: Move; position: V3; scale?: number; hot?: boolean }) {
  return <mesh geometry={move === 'N' ? dot : arrow} material={hot ? inkRed : ink} position={[...position]} scale={[move === 'L' ? -scale : scale, scale, scale]} />;
}

export function SymbolMark({ symbol, height, position }: { symbol: string; height: number; position: V3 }) {
  if (symbol === BLANK) return <Print text="空白" height={height * 0.56} color="#7a6a50" position={position} />;
  return <Print text={symbol} mono weight={700} height={height} color={INK[symbol] ?? '#1d1408'} position={position} />;
}

function Card({ rule, wide, fired, count, shake, selected, disabled, onPress }: { rule: TmRule; wide: boolean; fired: boolean; count: number; shake: number; selected: boolean; disabled: boolean; onPress: () => void }) {
  const ref = useRef<THREE.Group>(null);
  // a card turns over once each time the machine uses it
  const turns = useRef(0);
  const seen = useRef(count);
  if (seen.current !== count) {
    seen.current = count;
    if (fired) turns.current += 1;
  }
  const flip = useSpring(turns.current * Math.PI * 2, 95, 15);
  const lift = useSpring(fired || selected ? 1 : 0, 220, 22);
  const jolt = useRef(9);
  useEffect(() => {
    if (shake > 0) jolt.current = stageBridge.motionReduced() ? 9 : 0;
  }, [shake]);
  useFrame((_, dt) => {
    const g = ref.current!;
    jolt.current += dt;
    g.rotation.x = -flip.current;
    const over = Math.abs(Math.sin(flip.current / 2));
    g.position.z = 0.06 + lift.current * 0.12 + over * 0.42;
    g.position.x = Math.sin(jolt.current * 46) * 0.07 * Math.exp(-jolt.current * 7);
  });
  const w = wide ? COL * 3 + CARD[0] : CARD[0];
  return (
    <group ref={ref}>
      <Press onPress={onPress} disabled={disabled} sound="tick">
        {(hot) => (
          <group position={[wide ? (COL * 3) / 2 : 0, 0, hot ? 0.06 : 0]}>
            <Block mat="ceramic" tint={fired ? '#fff0c4' : selected ? '#ffe7b0' : hot ? '#fff6de' : '#e4d9c0'} size={[w, CARD[1], CARD[2]]} bevel={0.03} />
            <Block mat="brass" size={[w, 0.05, 0.07]} position={[0, CARD[1] / 2 - 0.02, 0]} bevel={0.015} cast={false} />
            {wide ? <Print text="不管读到什么" height={0.31} color="#6a4a20" position={[-1.75, -0.02, 0.032]} /> : null}
            <SymbolMark symbol={rule.write} height={0.5} position={[wide ? -0.35 : -0.68, -0.02, 0.032]} />
            <MoveMark move={rule.move} position={[wide ? 0.15 : -0.36, -0.02, 0.032]} hot={fired} />
            {/* the longest name of the book is set a little narrower */}
            <group position={[wide ? 0.95 : 0.36, -0.02, 0.032]} scale={[rule.next.length > 6 ? 0.76 : 1, 1, 1]}>
              <Print text={rule.next} mono weight={700} height={0.32} color="#2c1c08" position={[0, 0, 0]} />
            </group>
          </group>
        )}
      </Press>
    </group>
  );
}

const recess = new THREE.MeshStandardMaterial({ color: '#17100a', roughness: 0.95 });
const recessHot = new THREE.MeshStandardMaterial({ color: '#4a3517', roughness: 0.9 });
const slotGeometry = new THREE.PlaneGeometry(CARD[0], CARD[1]);

export interface RuleRackProps {
  readonly position: V3;
  readonly scale?: number;
  readonly states: readonly string[];
  readonly alphabet: readonly string[];
  readonly rules: readonly TmRule[];
  readonly current: string;
  /** Index of the rule used last, and how many steps have been taken: a card turns when both change. */
  readonly fired: number | null;
  readonly count: number;
  readonly wrong: { readonly rule: number; readonly n: number } | null;
  readonly selected: { readonly state: string; readonly read: string } | null;
  readonly live: boolean;
  /** One line behind glass above the cards. */
  readonly line: { readonly text: string; readonly tone: 'plain' | 'good' | 'bad' };
  readonly onCard: (rule: number, state: string, read: string) => void;
  /** Undefined: empty places cannot be filled (the book's machine). */
  readonly onSlot?: (state: string, read: string) => void;
  readonly onRemove?: (state: string) => void;
}

const TONE = { plain: '#ffd48a', good: '#8df0b4', bad: '#ff9a7c' } as const;

/** The rule table as a rack of cards: one row for each state, one column for each symbol. */
export function RuleRack({ position, scale = 1, states, alphabet, rules, current, fired, count, wrong, selected, live, line, onCard, onSlot, onRemove }: RuleRackProps) {
  const rows = Math.max(5, states.length);
  const squeeze = 5 / rows;
  const width = LABEL + COL * alphabet.length + 0.2;
  const height = 5 * ROW + 0.72;
  const slots = useMemo(() => states.flatMap((state) => alphabet.map((read) => ({ state, read, rule: rules.findIndex((r) => r.state === state && (r.read === read || r.read === ANY)) }))), [states, alphabet, rules]);
  const x = (c: number) => -width / 2 + 0.1 + LABEL + COL * (c + 0.5);
  const y = (r: number) => height - 0.78 - ROW * squeeze * (r + 0.5);
  return (
    <group position={[...position]} rotation={[-0.16, 0, 0]} scale={scale}>
      <Block mat="walnut" tint="#a07e62" size={[width + 0.36, height + 0.2, 0.16]} position={[0, height / 2, -0.12]} bevel={0.06} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Block mat="brass" size={[0.14, height + 0.3, 0.26]} position={[s * (width / 2 + 0.2), height / 2, -0.06]} bevel={0.04} />
          <Block mat="brass" size={[0.12, position[1] / scale + 0.4, 0.12]} position={[s * (width / 2 - 0.6), -position[1] / scale / 2, -0.24]} bevel={0.03} />
        </group>
      ))}
      <Block mat="brass" size={[width + 0.4, 0.12, 0.3]} position={[0, -0.04, -0.06]} bevel={0.04} />

      {/* what is going on, in one line */}
      <group position={[0, height + 0.42, -0.02]}>
        <Block mat="blackSteel" size={[width + 0.3, 0.66, 0.2]} position={[0, 0, -0.1]} bevel={0.06} />
        <Block mat="brass" size={[width + 0.34, 0.05, 0.24]} position={[0, -0.33, -0.08]} cast={false} />
        <Block mat="brass" size={[width + 0.34, 0.05, 0.24]} position={[0, 0.33, -0.08]} cast={false} />
        <Engraving key={line.text} glow text={line.text} height={0.4} color={TONE[line.tone]} position={[0, 0, 0.012]} />
      </group>

      <Print text="状态" height={0.3} color="#e8cf9e" position={[-width / 2 + 0.1 + LABEL / 2, height - 0.36, -0.03]} glow />
      {alphabet.map((s, c) => (
        <group key={s} position={[x(c), height - 0.36, -0.02]}>
          <Print text="读到" height={0.31} color="#c9ac78" position={[-0.34, 0, 0.012]} glow />
          <Print text={s === BLANK ? '空白' : s} mono={s !== BLANK} weight={700} height={s === BLANK ? 0.31 : 0.42} color="#ffe7bd" position={[0.28, 0, 0.012]} glow />
        </group>
      ))}
      {states.map((state, r) => {
        const on = state === current;
        return (
          <group key={state} position={[-width / 2 + 0.1, y(r), 0]} scale={[1, squeeze, 1]}>
            <Block mat={on ? 'brass' : 'blackSteel'} tint={on ? '#ffd27a' : undefined} size={[LABEL - 0.12, 0.54, 0.08]} position={[LABEL / 2, 0, 0]} bevel={0.03} />
            <Jewel position={[0.26, 0, 0.05]} radius={0.12} color="#ffb340" on={on} />
            <Print text={state} mono weight={700} height={state.length > 6 ? 0.315 : 0.325} color={on ? '#2a1602' : '#e7d6b2'} glow={!on} position={[LABEL / 2 + 0.16, 0, 0.045]} />
            {onRemove && state !== 'START' ? (
              <group position={[-0.6, 0, 0.03]}>
                <Press onPress={() => onRemove(state)} disabled={!live} reach={[0.44, 0.5, 0.2]}>
                  {(hot) => (
                    <>
                      <Block mat={hot ? 'copper' : 'iron'} tint={hot ? undefined : '#9aa3ae'} size={[0.42, 0.42, 0.08]} bevel={0.06} />
                      <Print text="拆" height={0.38} color="#ffe2c4" glow position={[0, 0, 0.045]} />
                    </>
                  )}
                </Press>
              </group>
            ) : null}
          </group>
        );
      })}
      {slots.map(({ state, read, rule }) => {
        const r = states.indexOf(state), c = alphabet.indexOf(read);
        const wide = rule >= 0 && rules[rule].read === ANY;
        const chosen = selected?.state === state && selected.read === read;
        return (
          <group key={state + read} position={[x(c), y(r), 0]} scale={[1, squeeze, 1]}>
            {rule < 0 && onSlot ? (
              <Press onPress={() => onSlot(state, read)} disabled={!live} sound="tick">
                {(hot) => (
                  <>
                    <mesh geometry={slotGeometry} material={hot || chosen ? recessHot : recess} position={[0, 0, -0.03]} receiveShadow />
                    <Print text={chosen ? '放在这里' : '没有牌'} height={0.32} color={chosen ? '#ffd48a' : '#8d7553'} glow position={[0, 0, -0.02]} />
                  </>
                )}
              </Press>
            ) : (
              <mesh geometry={slotGeometry} material={recess} position={[0, 0, -0.03]} receiveShadow />
            )}
            {rule >= 0 && (!wide || c === 0) ? (
              <Card rule={rules[rule]} wide={wide} fired={fired === rule} count={count} shake={wrong?.rule === rule ? wrong.n : 0} selected={chosen} disabled={!live} onPress={() => onCard(rule, state, read)} />
            ) : null}
          </group>
        );
      })}
    </group>
  );
}

/** A brass name plate that hangs over the rack; the one in use is lit. */
export function NamePlate({ position, text, on, done = false, disabled, onPress }: { position: V3; text: string; on: boolean; done?: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <group position={[...position]}>
      <Press onPress={onPress} disabled={disabled || on} sound="relay">
        {(hot) => (
          <group position={[0, on ? 0 : -0.04, on ? 0.1 : 0]}>
            <Plate text={text} width={text.length * 0.36 + 1.1} height={0.6} size={0.44} tint={on ? '#3a2408' : hot ? '#243432' : undefined} color={on ? '#ffd27a' : '#b9a883'} align="center" />
            <Jewel position={[-text.length * 0.18 - 0.3, 0, 0.03]} radius={0.1} color={done ? '#43d17c' : '#ffb340'} on={on || done} />
            {[-1, 1].map((s) => (
              <mesh key={s} position={[s * text.length * 0.15, 0.5, -0.03]} material={material('steel')}>
                <cylinderGeometry args={[0.018, 0.018, 0.44, 8]} />
              </mesh>
            ))}
          </group>
        )}
      </Press>
    </group>
  );
}
