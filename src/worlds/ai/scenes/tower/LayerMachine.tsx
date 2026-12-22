import type { ThreeEvent } from '@react-three/fiber';
import { useMemo } from 'react';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { PushButton, useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { usePatchCable } from '../../../../platform/three/useBenchDrag.ts';
import { BLOCK_ORDER, traceBlock, type BlockStation } from '../../engine/blockTrace.ts';
import { MINI_GPT_WEIGHTS } from '../../engine/miniTransformer.ts';
import { N07_CANDIDATES, N07_GUESSES, hasEdge, isResidual, type N07Action, type N07LevelState } from '../../levels/N07.runtime.ts';
import { BLOCK_ZH, executeTransformerBlockGraph, getN07TestInput, runResidualAblation } from '../../levels/neuralLevels.ts';
import { Cable } from '../observatory/Cable.tsx';
import { Console, KeyRow, Tag } from '../observatory/parts.tsx';
import { STATIONS } from './layout.ts';
import { PIN_ROW, Pins } from './Pins.tsx';

/** Third station: one layer laid out as eight trays, each showing the same word's sixteen numbers as they stand there. */
const X = [-7.0, -3.75, -0.5, 2.75] as const;
const ROW = [-2.7, 1.7] as const;
const TRAY = Object.fromEntries(BLOCK_ORDER.map((id, i): [string, V3] => [id, [X[i % 4], 0, ROW[i < 4 ? 0 : 1]]])) as Record<BlockStation, V3>;
const HALF = PIN_ROW / 2 + 0.12;
/** Two inlets a tray: the trunk in front, the bypass behind. */
const outlet = (id: BlockStation): V3 => [TRAY[id][0] + HALF + 0.1, 0.24, TRAY[id][2]];
const inlet = (e: { source: string; target: string }): V3 => {
  const t = TRAY[e.target as BlockStation];
  return [t[0] - HALF - 0.1, 0.24, t[2] + (isResidual(e) || !trunk(e) ? -0.42 : 0.08)];
};
const trunk = (e: { source: string; target: string }) => BLOCK_ORDER.indexOf(e.target as BlockStation) === BLOCK_ORDER.indexOf(e.source as BlockStation) + 1;
/** From the end of the back row to the start of the front row, laid in the gap between them. */
const TURN: readonly V3[] = [[X[3] + HALF + 0.75, 0.16, ROW[0] + 0.5], [X[3] + HALF + 0.2, 0.09, -0.85], [0, 0.09, -0.55], [X[0] - HALF + 0.2, 0.09, -0.25], [X[0] - HALF - 0.75, 0.16, ROW[1] - 0.6]];
const world = (p: V3): V3 => [p[0] + STATIONS[2], p[1], p[2]];

export function LayerMachine({ state, live, dispatch }: { state: N07LevelState; live: boolean; dispatch: (a: N07Action) => void }) {
  const trace = useMemo(() => traceBlock(state.edges, getN07TestInput(), MINI_GPT_WEIGHTS.layers[0]), [state.edges]);
  const check = useMemo(() => executeTransformerBlockGraph(state.edges), [state.edges]);
  const right = check.topologyValid;
  const { plug, wire } = usePatchCable<{ point: V3; to: string }>(live);
  const toggle = (e: { source: string; target: string }) => {
    sfx('relay');
    dispatch({ type: 'toggleEdge', source: e.source, target: e.target });
  };
  const pull = (id: BlockStation) => (ev: ThreeEvent<PointerEvent>) =>
    plug(ev, world(outlet(id)), N07_CANDIDATES.filter((e) => e.source === id && !hasEdge(state, e)).map((e) => ({ point: world(inlet(e)), to: e.target })), 1.3, (t) => dispatch({ type: 'toggleEdge', source: id, target: t.to }));
  return (
    <group>
      <Pins rows={BLOCK_ORDER.map((id) => ({ at: TRAY[id], values: trace[id]?.[trace[id]!.length - 1] ?? null }))} />
      {BLOCK_ORDER.map((id) => (
        <group key={id} position={[...TRAY[id]]}>
          <Tag position={[0, 0.2, 0.52]} text={BLOCK_ZH[id]} height={0.33} />
          {id === 'output' ? null : <Outlet at={[HALF + 0.1, 0.24, 0]} live={live} onPull={pull(id)} />}
        </group>
      ))}
      {N07_CANDIDATES.map((e) => {
        const on = hasEdge(state, e);
        const far = !trunk(e);
        return <Cable key={`${e.source}${e.target}`} from={outlet(e.source as BlockStation)} to={inlet(e)} via={e.source === 'add1' && e.target === 'ln2' ? TURN : undefined} tone={on ? (far ? 'minus' : 'plus') : 'ghost'} radius={on ? 0.07 : 0.028} sag={far ? 2.1 : 0.35} onPress={live ? () => toggle(e) : undefined} />;
      })}
      {wire ? <Cable from={[wire.source[0] - STATIONS[2], wire.source[1], wire.source[2]]} to={[wire.tip[0] - STATIONS[2], wire.tip[1], wire.tip[2]]} tone="plus" radius={0.07} /> : null}
      <GlassDisplay
        position={[6.4, 1.0, 1.6]}
        rotation={[-0.42, -0.2, 0]}
        width={2.7}
        height={1.4}
        lines={[
          { text: '和真正的一层比', size: 0.33, color: '#cdb98c' },
          { text: right ? '一个数不差' : check.userOutput ? `差 ${check.maxAbsDiff.toFixed(2)}` : '没算出来', size: 0.44, color: right ? '#a9e08a' : '#ff8f77' },
          { text: right ? '接对了' : `还有 ${check.errors.length} 处不对`, size: 0.33, color: '#cdb98c' },
        ]}
      />
      <Stacks shown={state.ablationChecked} />
      <Console position={[-3.0, 0, 5.9]} width={7.4} depth={1.9} lean={0.5}>
        <Engraving text="叠六层，哪一摞还留着原来的词" height={0.3} color={state.ablationChecked && state.guess ? (state.guess === 'with' ? '#b9e39a' : '#ffab90') : '#f2dcaa'} align="left" position={[-3.4, 0.02, -0.62]} rotation={[-Math.PI / 2, 0, 0]} />
        <KeyRow position={[-3.4, 0, 0.12]} height={0.32} options={N07_GUESSES.map((g) => ({ ...g, tone: state.ablationChecked && g.value === state.guess ? (g.value === 'with' ? 'good' : 'bad') : undefined }))} value={state.guess} disabled={!live} onPick={(guess) => dispatch({ type: 'setGuess', guess })} />
        <PushButton position={[0.65, 0.02, 0.16]} radius={0.3} color="#5fae5a" disabled={!live} onPress={() => dispatch({ type: 'runAblation' })} />
        <Engraving text="叠起来量" height={0.32} color="#f2dcaa" align="left" position={[1.1, 0.02, 0.16]} rotation={[-Math.PI / 2, 0, 0]} />
      </Console>
    </group>
  );
}

function Outlet({ at, live, onPull }: { at: V3; live: boolean; onPull: (e: ThreeEvent<PointerEvent>) => void }) {
  const { hot, handlers } = useHot(live, 'grab');
  return (
    <group position={[...at]}>
      <mesh material={material('brass', hot ? '#ffe0a0' : undefined)} castShadow>
        <sphereGeometry args={[0.15, 24, 16]} />
      </mesh>
      <mesh visible={false} {...handlers} onPointerDown={live ? onPull : undefined}>
        <sphereGeometry args={[0.36, 12, 8]} />
      </mesh>
    </group>
  );
}

/** Six layers piled up twice, with the bypasses and without. Bar length: how much of the word is left. */
function Stacks({ shown }: { shown: boolean }) {
  const steps = useMemo(() => runResidualAblation(6), []);
  const LONG = 1.5;
  return (
    <group position={[6.3, 0, -3.1]} rotation={[0, -0.12, 0]} scale={0.86}>
      <Block mat="walnut" tint="#6f5540" size={[4.0, 2.7, 0.24]} position={[0, 1.6, -0.2]} rotation={[-0.12, 0, 0]} bevel={0.05} />
      <Block mat="brass" size={[4.1, 0.08, 0.5]} position={[0, 0.2, 0]} bevel={0.03} />
      {([0, 1] as const).map((k) => (
        <group key={k} position={[k ? 0.15 : -1.8, 0, -0.02]}>
          {steps.map((s, i) => {
            const v = Math.max(0, k ? s.withoutResCosToInput : s.withResCosToInput);
            const len = shown ? Math.max(0.04, v * LONG) : 0.04;
            return (
              <group key={i} position={[0, 0.56 + i * 0.31, -0.03 - i * 0.036]}>
                <Block mat="blackSteel" size={[LONG + 0.1, 0.2, 0.05]} position={[LONG / 2, 0, 0]} bevel={0.02} cast={false} />
                <Block mat="enamel" tint={k ? '#c8553c' : '#e0a23c'} size={[len, 0.17, 0.09]} position={[len / 2, 0, 0.05]} bevel={0.02} cast={false} />
              </group>
            );
          })}
          <Tag position={[LONG / 2, 2.62, -0.2]} rotation={[-0.12, 0, 0]} text={shown ? `${k ? '没旁路' : '有旁路'} ${Math.abs(k ? steps[5].withoutResCosToInput : steps[5].withResCosToInput).toFixed(2)}` : k ? '没旁路' : '有旁路'} height={0.38} />
        </group>
      ))}
    </group>
  );
}
