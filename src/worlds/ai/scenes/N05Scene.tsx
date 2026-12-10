import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, GlowLine, InstancedCells, Label, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import type { TokenCategory } from '../engine/miniGptWeights.ts';
import { TOKEN_TO_ID, projectEmbeddingsTo3D } from '../engine/miniTransformer.ts';
import { evaluatePeDifferentiation } from '../levels/neuralLevels.ts';
import { N05_QUESTIONS, PE_TOKEN, cosToken, type N05Action, type N05LevelState } from '../levels/N05.runtime.ts';

const R = 3.9;
const C: V3 = [-3.4, 2.6, 0];
const CAT_COLOR: Readonly<Record<TokenCategory, string>> = { special: COLORS.ink3, hardware: COLORS.cyan, software: COLORS.gold, neural: COLORS.world.ai, connector: COLORS.green };

export function N05Scene({ state, dispatch, autoPlaying }: LevelViewProps<N05LevelState, N05Action>) {
  const stars = useMemo(() => projectEmbeddingsTo3D(), []);
  const pos = useMemo(() => new Map(stars.map((s) => [s.tokenId, [C[0] + s.x * R, C[1] + s.y * R * 0.7, C[2] + s.z * R] as V3])), [stars]);
  const sel = state.selected !== null ? stars.find((s) => s.tokenId === state.selected) ?? null : null;
  const neighbours = useMemo(() => {
    if (!sel) return [];
    return stars
      .filter((s) => s.tokenId !== sel.tokenId)
      .map((s) => ({ s, cos: cosToken(sel.token, s.token) }))
      .sort((a, b) => b.cos - a.cos)
      .slice(0, 3);
  }, [sel, stars]);
  const q = state.round === 0 ? N05_QUESTIONS[state.matchCpu ? 1 : 0] : null;
  const named = new Set<string>(q ? [q.query, ...q.candidates] : [PE_TOKEN]);
  if (sel) named.add(sel.token);
  for (const n of neighbours) named.add(n.s.token);

  const peId = TOKEN_TO_ID.get(PE_TOKEN) as number;
  const pe = useMemo(() => evaluatePeDifferentiation(PE_TOKEN), []);
  const split = state.round === 1 && state.pe ? 1.4 + (1 - pe.cosWithPe) * 2.4 : 0;

  const cells: CellSpec[] = stars.map((s) => {
    const p = pos.get(s.tokenId) as V3;
    const hot = s.tokenId === state.selected;
    const dim = state.round === 1 && s.tokenId !== peId;
    return { position: p, scale: hot ? [2, 2, 2] : named.has(s.token) ? [1.4, 1.4, 1.4] : [1, 1, 1], color: dim ? COLORS.bit0 : hot ? COLORS.ink : CAT_COLOR[s.category] };
  });
  const pPe = pos.get(peId) as V3;
  return (
    <group>
      <InstancedCells
        cells={cells}
        size={0.17}
        emissive={0.9}
        onPick={autoPlaying ? undefined : (i) => dispatch({ type: 'selectToken', id: stars[i].tokenId })}
      />
      {sel
        ? neighbours.map((n) => (
            <GlowLine key={n.s.tokenId} points={[pos.get(sel.tokenId) as V3, pos.get(n.s.tokenId) as V3]} color={COLORS.gold} width={1.5 + n.cos * 2} opacity={0.8} />
          ))
        : null}
      {state.round === 0
        ? stars
            .filter((s) => named.has(s.token))
            .map((s) => {
              const p = pos.get(s.tokenId) as V3;
              const n = neighbours.find((x) => x.s.tokenId === s.tokenId);
              return (
                <Label key={s.tokenId} position={[p[0], p[1] + 0.45, p[2]]} size="sm" tone={s.tokenId === state.selected ? 'gold' : q && s.token === q.query ? 'accent' : 'default'} onClick={autoPlaying ? undefined : () => dispatch({ type: 'selectToken', id: s.tokenId })}>
                  {s.token}
                  {n ? <span className="mono"> {n.cos.toFixed(2)}</span> : null}
                </Label>
              );
            })
        : null}
      {state.round === 1 ? (
        <group>
          {[0, 4].map((at, k) => {
            const p: V3 = [pPe[0] + (k === 0 ? -split : split) * 0.5, pPe[1] + (k === 0 ? 0.4 : -0.4) * (split > 0 ? 1 : 0), pPe[2]];
            return (
              <group key={at}>
                <mesh position={p}>
                  <sphereGeometry args={[0.3, 24, 24]} />
                  <meshStandardMaterial color={k === 0 ? COLORS.world.ai : COLORS.cyan} emissive={k === 0 ? COLORS.world.ai : COLORS.cyan} emissiveIntensity={0.9} transparent opacity={0.9} />
                </mesh>
                <Label position={[p[0], p[1] + 0.6, p[2]]} size="sm" tone={k === 0 ? 'accent' : 'cyan'}>
                  {PE_TOKEN}（第 {at} 位）
                </Label>
              </group>
            );
          })}
          {split > 0 ? <GlowLine points={[[pPe[0] - split * 0.5, pPe[1] + 0.4, pPe[2]], [pPe[0] + split * 0.5, pPe[1] - 0.4, pPe[2]]]} color={COLORS.gold} width={1.5} dashed /> : null}
          <Label position={[pPe[0], pPe[1] - 1.4, pPe[2]]} size="lg" tone={state.peVerified ? 'green' : state.pe ? 'accent' : 'dim'}>
            {!state.pe ? '没有位置信息：两个位置的向量完全重合' : state.peVerified ? `余弦相似度 ${pe.cosWithoutPe.toFixed(2)} → ${pe.cosWithPe.toFixed(2)}` : '加上位置编码后，两颗星分开了'}
          </Label>
        </group>
      ) : null}
    </group>
  );
}
