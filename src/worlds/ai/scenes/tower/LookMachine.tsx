import { useState } from 'react';
import { sfx } from '../../../../platform/audio/sfx.ts';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting } from '../../../../platform/three/kit/Painting.tsx';
import { PushButton } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { Carry } from '../../../../platform/three/kit/handling.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { ATTENTION_SCENARIOS } from '../../engine/datasets.ts';
import { SCENARIO_IDS, THREAD, attentionOf, meddled, threadNext, type N06Action, type N06LevelState } from '../../levels/N06.runtime.ts';
import { Hang } from '../observatory/Hang.tsx';
import { Console, KeyRow, Lever, Plate, Tag } from '../observatory/parts.tsx';
import { Arc } from './Arc.tsx';
import { STOPS, seatsOf } from './layout.ts';
import { PLATE_TOP, Tappable, Trolley, WordPlate } from './Sentence.tsx';
import { plain } from './stars.ts';

/** Second station: six words on a rail, the looks between them, and the travelling sentence to spoil. */
const RAIL_Z = -1.5;
const SPAN = 12.6;

export function LookMachine({ state, live, grade, dispatch }: { state: N06LevelState; live: boolean; grade: GradeResult | null; dispatch: (a: N06Action) => void }) {
  const sc = ATTENTION_SCENARIOS[state.scenarioId];
  const att = attentionOf(state);
  const row = att.weights[state.selectedHead][state.selectedQueryIdx];
  const xs = sc.tokens.map((_, i) => -6.1 + (i * SPAN) / 5);
  const [holding, setHolding] = useState(false);
  const wrong = (i: number) => Boolean(grade && !grade.passed && grade.checks[i] && !grade.checks[i].passed);
  const q = state.selectedQueryIdx;
  const target = state.identifiedAntecedentIdx;
  const press = (i: number) => {
    if (holding) {
      setHolding(false);
      dispatch({ type: 'answerTarget', index: i });
    } else dispatch({ type: 'setQuery', index: i });
  };
  const leak = row.reduce((s, v, k) => s + (k > q ? v : 0), 0);
  return (
    <group>
      <group position={[0, 0, RAIL_Z]}>
        <Block mat="walnut" tint="#7d5f46" size={[SPAN + 2.6, 0.2, 1.1]} position={[0.2, 0.1, 0]} bevel={0.05} />
        <Block mat="brass" size={[SPAN + 2.62, 0.04, 0.06]} position={[0.2, 0.21, 0.5]} bevel={0.01} cast={false} />
        {sc.tokens.map((t, i) => (
          <Tappable key={`${t}${i}`} live={live} onTap={() => press(i)}>
            {(hot) => (
              <group>
                <mesh material={material('brass')} position={[xs[i], 0.42, -0.12]} castShadow>
                  <cylinderGeometry args={[0.09, 0.16, 0.6, 20]} />
                </mesh>
                <WordPlate position={[xs[i], 0.5, 0]} text={t} width={1.7} tone={i === q ? 'lit' : 'plain'} hot={hot || holding} />
              </group>
            )}
          </Tappable>
        ))}
        {row.map((w, k) => {
          if (w < 1e-4) return null;
          const top = 0.5 + PLATE_TOP;
          if (k === q)
            return (
              <mesh key={k} position={[xs[k], top + 0.22, -0.1]} material={material('brass', state.selectedHead ? '#7fc6d8' : '#ffc45e')}>
                <torusGeometry args={[0.24, 0.012 + 0.1 * w, 10, 36]} />
              </mesh>
            );
          return <Arc key={k} from={[xs[q], top, -0.1]} to={[xs[k], top, -0.1]} weight={w} tone={k > q ? 'leak' : state.selectedHead ? 'second' : 'first'} rise={0.72} />;
        })}
        {row.map((w, k) => (
          <Tag key={k} position={[xs[k], 0.34, 0.62]} text={w < 1e-4 ? '看不见' : `${Math.round(w * 100)}%`} height={0.33} bad={k > q && w >= 1e-4} />
        ))}
        {state.causalMask && q < 5 ? <Shutter x0={(xs[q] + xs[q + 1]) / 2} x1={xs[5] + 1.05} /> : null}
      </group>
      <Hang
        at={target === null ? [5.9, 0.12, 1.5] : [xs[target], 0.12, RAIL_Z + 1.52]}
        xs={xs}
        face={RAIL_Z + 0.7}
        reach={1.9}
        disabled={!live}
        onDrop={(index) => dispatch({ type: 'answerTarget', index })}
        onTap={() => setHolding(!holding)}
      >
        {({ hot, held }) => (
          <group rotation={[-0.8, 0, 0]} position={[0, 0.16, 0]}>
            <Block mat="ceramic" tint={wrong(2) ? '#b8503f' : holding || held ? '#e8b95c' : hot ? '#d6a548' : '#b98a34'} size={[2.05, 0.5, 0.07]} bevel={0.03} />
            <Engraving text="“它”就是这个" height={0.33} weight={700} color="#1f1206" position={[0, 0, 0.038]} />
          </group>
        )}
      </Hang>
      <Chart weights={att.weights[state.selectedHead]} query={q} />
      <Console position={[-1.1, 0, 5.9]} width={10.2} depth={1.9} lean={0.5}>
        <Lever position={[-4.1, 0.02, 0.3]} on={state.causalMask} length={0.95} disabled={!live} onThrow={() => dispatch({ type: 'toggleMask' })} />
        <Engraving text={state.causalMask ? '挡板合上了' : leak > 1e-6 ? `偷看了 ${Math.round(leak * 100)}%` : '挡板开着'} height={0.3} color={!state.causalMask && leak > 1e-6 ? '#ffab90' : '#f2dcaa'} align="left" position={[-4.9, 0.02, -0.66]} rotation={[-Math.PI / 2, 0, 0]} />
        <Engraving text="换一副眼镜" height={0.3} color="#f2dcaa" align="left" position={[-2.7, 0.02, -0.66]} rotation={[-Math.PI / 2, 0, 0]} />
        <KeyRow position={[-2.7, 0, 0.1]} height={0.3} options={[{ value: 0, label: '第 1 个头' }, { value: 1, label: '第 2 个头' }]} value={state.selectedHead} disabled={!live} onPick={(h) => dispatch({ type: 'setHead', head: h as 0 | 1 })} />
        <Engraving text="哪个头在找“它”是谁" height={0.3} color={wrong(1) ? '#ffab90' : '#f2dcaa'} align="left" position={[1.1, 0.02, -0.66]} rotation={[-Math.PI / 2, 0, 0]} />
        <KeyRow position={[1.1, 0, 0.1]} height={0.3} options={[{ value: 0, label: '第 1 个头', tone: wrong(1) ? 'bad' : undefined }, { value: 1, label: '第 2 个头', tone: wrong(1) ? 'bad' : undefined }]} value={state.identifiedCorefHead} disabled={!live} onPick={(h) => dispatch({ type: 'answerHead', head: h as 0 | 1 })} />
      </Console>
      <PushButton
        position={[5.9, 0.02, 4.7]}
        radius={0.27}
        color="#e0a23c"
        disabled={!live}
        onPress={() => dispatch({ type: 'setScenario', id: SCENARIO_IDS[(SCENARIO_IDS.indexOf(state.scenarioId) + 1) % SCENARIO_IDS.length] })}
      />
      <Tag position={[5.9, 0.16, 5.35]} text="换一句" height={0.31} />
    </group>
  );
}

/** The travelling sentence on its trolley. Drag a word to another seat, tap one to put the felt cap over it. */
export function Spoiler({ state, live, dispatch }: { state: N06LevelState; live: boolean; dispatch: (a: N06Action) => void }) {
  const texts = state.order.map((i) => THREAD[i]);
  const seats = seatsOf(texts);
  const next = threadNext(state);
  const [first, second] = next.ranked;
  const { effect, was } = meddled(state);
  const straight = effect === 'none';
  const last = seats[seats.length - 1];
  const looks = next.attention[1][0][next.from].slice(1);
  const reader = next.from - 1;
  return (
    <group>
      <Trolley width={last.x + last.w / 2 - seats[0].x + seats[0].w / 2} />
      {texts.map((t, i) => (
        <Carry
          key={state.order[i]}
          at={[seats[i].x, 0.1, 0]}
          docks={seats.map((s, k) => ({ id: String(k), at: [s.x, 0.1, 0] as const, radius: s.w / 2 + 0.2 })).filter((d) => d.id !== String(i))}
          disabled={!live}
          lift={0.5}
          onDrop={(d) => d !== null && (sfx('relay'), dispatch({ type: 'swapWords', a: i, b: Number(d) }))}
          onTap={() => dispatch({ type: 'coverWord', seat: state.covered === i ? null : i })}
        >
          {({ hot, held }) => (
            <group>
              <WordPlate position={[0, 0, 0]} text={t} width={seats[i].w} hot={hot || held} />
              {state.covered === i ? <Block mat="felt" tint="#5a2a2a" size={[seats[i].w + 0.16, 0.92, 0.42]} position={[0, 0.56, 0.02]} rotation={[-0.3, 0, 0]} bevel={0.1} /> : null}
            </group>
          )}
        </Carry>
      ))}
      {looks.map((w, k) => (k === reader || w < 0.02 ? null : <Arc key={k} from={[seats[reader].x, PLATE_TOP + 0.1, -0.15]} to={[seats[k].x, PLATE_TOP + 0.1, -0.15]} weight={w * 0.7} tone="first" rise={0.42} />))}
      <GlassDisplay
        position={[last.x + last.w / 2 + 2.05, 0.78, 0.5]}
        rotation={[-0.5, -0.05, 0]}
        width={2.9}
        height={1.35}
        lines={[
          { text: { none: '它接着会说', same: '还是这个词', changed: '接的词变了' }[effect], size: 0.33, color: { none: '#cdb98c', same: '#a9e08a', changed: '#ff9d84' }[effect] },
          { text: `${plain(first.token)} ${Math.round(first.prob * 100)}%`, size: 0.42, color: '#ffc766' },
          { text: straight ? `${plain(second.token)} ${Math.round(second.prob * 100)}%` : `原来${effect === 'same' ? '' : plain(was.token)} ${Math.round(was.prob * 100)}%`, size: 0.33, color: '#cdb98c' },
        ]}
      />
      {straight ? (
        <Tag position={[last.x + last.w / 2 + 2.05, 0.1, 1.45]} text="拖动换位，点一下盖住" height={0.31} />
      ) : (
        <group position={[last.x + last.w / 2 + 2.05, 0, 1.4]}>
          <PushButton position={[-0.75, 0.02, 0]} radius={0.22} color="#d9662b" disabled={!live} onPress={() => dispatch({ type: 'tidyWords' })} />
          <Tag position={[0.35, 0.12, 0.05]} text="摆回原样" height={0.31} />
        </group>
      )}
    </group>
  );
}

function Shutter({ x0, x1 }: { x0: number; x1: number }) {
  const w = x1 - x0;
  return (
    <group position={[(x0 + x1) / 2, 1.42, 0.5]} rotation={[-0.16, 0, 0]}>
      <Block mat="walnut" tint="#5f4937" size={[w, 1.5, 0.1]} bevel={0.04} />
      {[-0.5, -0.17, 0.17, 0.5].map((y) => (
        <Block key={y} mat="walnut" tint="#87684b" size={[w - 0.24, 0.27, 0.06]} position={[0, y, 0.06]} rotation={[-0.3, 0, 0]} bevel={0.02} cast={false} />
      ))}
      <Engraving text="还没说到" height={0.36} weight={700} color="#ffe2a8" glow position={[0, 0, 0.14]} />
    </group>
  );
}

/** Every word's looks at once: a row per asking word, a dot per word looked at. */
function Chart({ weights, query }: { weights: readonly (readonly number[])[]; query: number }) {
  const S = 2.5;
  return (
    <group position={[8.5, 1.05, 3.7]} rotation={[-0.55, -0.22, 0]}>
      <Block mat="brass" size={[S + 0.2, S + 0.2, 0.1]} position={[0, 0, -0.06]} bevel={0.04} />
      <Block mat="enamel" tint="#18222c" size={[S, S, 0.05]} bevel={0.02} cast={false} />
      <Painting
        width={S}
        height={S}
        px={150}
        transparent
        position={[0, 0, 0.03]}
        deps={[weights, query]}
        draw={(c, w) => {
          const u = w / 6.6;
          c.fillStyle = 'rgba(255,214,140,0.16)';
          c.fillRect(u * 0.15, u * (0.3 + query), w - u * 0.3, u);
          weights.forEach((r, q) =>
            r.forEach((v, k) => {
              c.fillStyle = k > q && v > 1e-4 ? '#ff7a5f' : '#ffc45e';
              c.beginPath();
              c.arc(u * (0.8 + k), u * (0.8 + q), Math.max(1.5, u * 0.46 * Math.sqrt(v)), 0, 7);
              c.fill();
            })
          );
        }}
      />
    </group>
  );
}
