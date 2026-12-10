import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, DieFloor, Label, type V3 } from '../../../platform/three/primitives.tsx';
import { ATTENTION_SCENARIOS } from '../engine/datasets.ts';
import type { N06State } from '../levels/neuralLevels.ts';
import { attentionOf, futureLeak, type N06Action } from '../levels/N06.runtime.ts';
import { AttentionCarpet, Beams, TokenOrbs } from './AttentionBeams.tsx';

const SP = 2.1;
const ROW: V3 = [-9, 1.2, 1.5];
const CARPET: V3 = [-5.6, -0.5, -6.5];

export function N06Scene({ state, dispatch, autoPlaying, quality }: LevelViewProps<N06State, N06Action>) {
  const sc = ATTENTION_SCENARIOS[state.scenarioId];
  const att = useMemo(() => attentionOf(state), [state.scenarioId, state.causalMask]); // eslint-disable-line react-hooks/exhaustive-deps
  const leak = futureLeak(state);
  const w = att.weights[state.selectedHead];
  const q = state.selectedQueryIdx;
  const n = sc.tokens.length;
  return (
    <group>
      <DieFloor size={44} y={-0.55} color={COLORS.world.ai} />
      <TokenOrbs tokens={sc.tokens} origin={ROW} spacing={SP} query={q} onPick={autoPlaying ? undefined : (index) => dispatch({ type: 'setQuery', index })} />
      <Beams weights={w[q]} query={q} origin={ROW} spacing={SP} quality={quality} maskFrom={q} />
      {state.causalMask ? (
        <mesh position={[ROW[0] + (q + 0.5) * SP + ((n - q - 0.5) * SP) / 2, ROW[1] + 1.2, ROW[2]]}>
          <boxGeometry args={[(n - q - 0.5) * SP, 3.4, 0.04]} />
          <meshBasicMaterial color={COLORS.ink3} transparent opacity={0.12} />
        </mesh>
      ) : null}
      <AttentionCarpet weights={w} origin={CARPET} cell={0.7} query={q} />
      <Label position={[CARPET[0] + 1.75, 2.4, CARPET[2] - 0.8]} size="sm" tone="dim">
        第 {state.selectedHead + 1} 个头的注意力矩阵：每行一个查询，越高越关注
      </Label>
      <Label position={[ROW[0] + ((n - 1) * SP) / 2, 5.4, ROW[2]]} size="lg" tone={state.causalMask ? 'green' : 'coral'}>
        {state.causalMask ? '因果遮罩已打开：只能看自己和前面的词' : `没有遮罩：看向后面的权重合计 ${leak.toFixed(2)}`}
      </Label>
    </group>
  );
}
