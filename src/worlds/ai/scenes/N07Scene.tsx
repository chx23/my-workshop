import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, ChipBlock, DieFloor, GlowLine, Label, type V3 } from '../../../platform/three/primitives.tsx';
import { BLOCK_ZH, executeTransformerBlockGraph, runResidualAblation, type BlockNodeId, type N07State, type SimpleEdge } from '../levels/neuralLevels.ts';
import { N07_CANDIDATES, hasEdge, isResidual, type N07Action } from '../levels/N07.runtime.ts';

const ORDER: readonly BlockNodeId[] = ['input', 'ln1', 'mha', 'add1', 'ln2', 'ffn', 'add2', 'output'];
const TX = -6;
const GAP = 1.15;
const PLATE: Readonly<Record<BlockNodeId, string>> = {
  input: COLORS.ink3,
  ln1: COLORS.cyan,
  mha: COLORS.world.ai,
  add1: COLORS.gold,
  ln2: COLORS.cyan,
  ffn: COLORS.green,
  add2: COLORS.gold,
  output: COLORS.ink3,
};
const yOf = (id: string) => 0.3 + ORDER.indexOf(id as BlockNodeId) * GAP;

function edgePath(e: SimpleEdge): V3[] {
  const a = yOf(e.source);
  const b = yOf(e.target);
  const span = ORDER.indexOf(e.target as BlockNodeId) - ORDER.indexOf(e.source as BlockNodeId);
  if (span === 1) return [[TX, a + 0.2, 0], [TX, b - 0.2, 0]];
  const side = isResidual(e) ? 1 : -1;
  const out = 2.1 + span * 0.25;
  return [
    [TX + side * 1.5, a, 0],
    [TX + side * out, a + 0.3, 0],
    [TX + side * out, b - 0.3, 0],
    [TX + side * 1.5, b, 0],
  ];
}

export function N07Scene({ state, dispatch, autoPlaying }: LevelViewProps<N07State, N07Action>) {
  const exec = useMemo(() => executeTransformerBlockGraph(state.edges), [state.edges]);
  const abl = useMemo(() => runResidualAblation(), []);
  const ok = exec.topologyValid && exec.maxAbsDiff < 1e-5;
  return (
    <group>
      <DieFloor size={44} y={-0.2} color={COLORS.world.ai} />
      {ORDER.map((id) => (
        <group key={id}>
          <ChipBlock position={[TX, yOf(id), 0]} size={[2.8, 0.32, 1.8]} color={PLATE[id]} glow={id === 'input' || id === 'output' ? 0.15 : 0.35} />
          <Label position={[TX - 2.1, yOf(id), 0.9]} size="sm" tone="default">
            {BLOCK_ZH[id]}
          </Label>
        </group>
      ))}
      {N07_CANDIDATES.map((e) => {
        const on = hasEdge(state, e);
        const canon = N07_CANDIDATES.indexOf(e) < 9;
        if (!on && !canon) return null;
        const pts = edgePath(e);
        const color = !canon ? COLORS.coral : isResidual(e) ? COLORS.gold : COLORS.cyan;
        const mid = pts.length === 2 ? ([(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2, 0] as V3) : ([(pts[1][0] + pts[2][0]) / 2, (pts[1][1] + pts[2][1]) / 2, 0] as V3);
        return (
          <group key={`${e.source}-${e.target}`}>
            <GlowLine points={pts} color={on ? color : COLORS.ink3} width={on ? 3.5 : 1.5} dashed={!on} opacity={on ? 1 : 0.7} />
            <mesh
              position={mid}
              onClick={(ev) => {
                ev.stopPropagation();
                if (!autoPlaying) dispatch({ type: 'toggleEdge', source: e.source, target: e.target });
              }}
              onPointerOver={() => (document.body.style.cursor = 'pointer')}
              onPointerOut={() => (document.body.style.cursor = '')}
            >
              <sphereGeometry args={[0.16, 12, 12]} />
              <meshBasicMaterial color={on ? color : COLORS.coral} transparent opacity={on ? 0.5 : 0.9} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
      <Label position={[TX, yOf('output') + 1.1, 0]} size="lg" tone={ok ? 'green' : 'coral'}>
        {ok ? `和真实的层一致（误差 ${exec.maxAbsDiff.toExponential(1)}）` : exec.errors[0] ?? '还算不出输出'}
      </Label>
      {/* residual ablation: how much of the input survives after k stacked layers */}
      <group position={[-1.8, 0, -0.5]}>
        <Label position={[2.6, 5.4, 0]} size="md" tone={state.ablationChecked ? 'default' : 'dim'}>
          {state.ablationChecked ? '叠 6 层后，输出还像输入吗（余弦相似度）' : '点「叠 6 层比一比」看残差的作用'}
        </Label>
        {state.ablationChecked
          ? abl.map((s, i) => (
              <group key={i}>
                <ChipBlock position={[i * 1.0, (s.withResCosToInput * 4) / 2, 0]} size={[0.38, Math.max(0.05, s.withResCosToInput * 4), 0.38]} color={COLORS.gold} glow={0.5} />
                <ChipBlock position={[i * 1.0 + 0.42, (Math.max(0, s.withoutResCosToInput) * 4) / 2, 0]} size={[0.38, Math.max(0.05, Math.max(0, s.withoutResCosToInput) * 4), 0.38]} color={COLORS.coral} glow={0.5} />
                <Label position={[i + 0.2, -0.35, 0.4]} size="sm" tone="dim">
                  第 {s.layerDepth} 层
                </Label>
              </group>
            ))
          : null}
        {state.ablationChecked ? (
          <>
            <Label position={[5.6, abl[5].withResCosToInput * 4 + 0.4, 0]} size="sm" tone="gold">
              有残差 {abl[5].withResCosToInput.toFixed(2)}
            </Label>
            <Label position={[5.9, Math.max(0, abl[5].withoutResCosToInput) * 4 + 0.9, 0]} size="sm" tone="coral">
              没有残差 {abl[5].withoutResCosToInput.toFixed(2)}
            </Label>
          </>
        ) : null}
      </group>
    </group>
  );
}
