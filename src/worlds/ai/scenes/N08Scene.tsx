import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, ChipBlock, DieFloor, Label, Packet, type V3 } from '../../../platform/three/primitives.tsx';
import { MINI_GPT_VOCAB } from '../engine/miniTransformer.ts';
import { getN08AttributionOracle } from '../levels/neuralLevels.ts';
import { nextForward, promptIds, type N08Action, type N08LevelState } from '../levels/N08.runtime.ts';
import { Beams, TokenOrbs } from './AttentionBeams.tsx';

const SP = 1.55;
const ROW_Y = 0.5;
const PLATE_Y = [2.1, 3.7] as const;
const BAR_Y = 4.9;
const BAR_H = 1.8;

/**
 * The prompt rides up through two Transformer plates; above the top plate the next-token
 * distribution stands as a row of bars. In round 2 the chosen head's attention is drawn as
 * beams inside its plate.
 */
export function N08Scene({ state, quality }: LevelViewProps<N08LevelState, N08Action>) {
  const ids = state.generatedIds;
  const n = ids.length;
  const nPrompt = promptIds(state).length;
  const x0 = -3.2 - ((n - 1) * SP) / 2;
  const fwd = useMemo(() => nextForward(state), [state.generatedIds, state.temperature, state.topK, state.topP]); // eslint-disable-line react-hooks/exhaustive-deps
  const oracle = useMemo(() => (state.round === 1 ? getN08AttributionOracle(promptIds(state), state.inspectLayer, state.inspectHead) : null), [state.round, state.promptText, state.inspectLayer, state.inspectHead]); // eslint-disable-line react-hooks/exhaustive-deps
  const width = Math.max(6, n * SP + 1);
  const cx = x0 + ((n - 1) * SP) / 2;
  const cands = fwd.topCandidates.slice(0, 8);
  const bx0 = -3.2 - (7 * 1.15) / 2;
  const lastX = x0 + (n - 1) * SP;
  return (
    <group>
      <DieFloor size={48} y={-0.4} color={COLORS.world.ai} />
      <TokenOrbs
        tokens={ids.map((id) => MINI_GPT_VOCAB[id])}
        origin={[x0, ROW_Y, 0]}
        spacing={SP}
        query={state.round === 1 && oracle ? nPrompt - 1 : null}
        size={0.36}
        colors={ids.map((_, i) => (state.round === 1 && i === nPrompt - 1 ? COLORS.gold : i >= nPrompt ? COLORS.world.ai : COLORS.cyan))}
      />
      {/* columns of light: each token rising through both layers */}
      {ids.map((_, i) => (
        <mesh key={i} position={[x0 + i * SP, (ROW_Y + PLATE_Y[1]) / 2 + 0.3, 0]}>
          <cylinderGeometry args={[0.035, 0.035, PLATE_Y[1] - ROW_Y + 0.6, 8]} />
          <meshBasicMaterial color={i >= nPrompt ? COLORS.world.ai : COLORS.cyan} transparent opacity={0.35} toneMapped={false} />
        </mesh>
      ))}
      {PLATE_Y.map((y, l) => (
        <group key={l}>
          <mesh position={[cx, y, 0]}>
            <boxGeometry args={[width, 0.12, 2.2]} />
            <meshStandardMaterial color={COLORS.world.ai} emissive={COLORS.world.ai} emissiveIntensity={state.round === 1 && state.inspectLayer === l ? 0.5 : 0.15} transparent opacity={state.round === 1 && state.inspectLayer === l ? 0.35 : 0.18} depthWrite={false} />
          </mesh>
          <Label position={[cx - width / 2 - 0.9, y, 0]} size="sm" tone={state.round === 1 && state.inspectLayer === l ? 'accent' : 'dim'}>
            第 {l + 1} 层
          </Label>
        </group>
      ))}
      {state.round === 1 && oracle ? (
        <Beams weights={[...oracle.weightsRow, ...new Array(Math.max(0, n - oracle.weightsRow.length)).fill(0)]} query={nPrompt - 1} origin={[x0, PLATE_Y[state.inspectLayer] + 0.15, 0]} spacing={SP} quality={quality} />
      ) : null}
      {/* next-token distribution */}
      <Packet from={[lastX, ROW_Y, 0]} to={[bx0 + 3.5 * 1.15, BAR_Y, 0]} trigger={n} color={COLORS.world.ai} duration={0.9} arc={0.4} />
      {cands.map((c, i) => {
        const kept = c.filteredProb > 0;
        const h = Math.max(0.04, c.rawProb * BAR_H);
        const hk = Math.max(0.04, c.filteredProb * BAR_H);
        const x = bx0 + i * 1.15;
        const chosen = state.round === 0 && c.tokenId === fwd.nextTokenId;
        return (
          <group key={c.tokenId}>
            <ChipBlock position={[x, BAR_Y + h / 2, -0.5]} size={[0.5, h, 0.3]} color={COLORS.ink3} glow={0.05} opacity={0.5} />
            {kept ? <ChipBlock position={[x, BAR_Y + hk / 2, 0]} size={[0.6, hk, 0.5]} color={chosen ? COLORS.gold : COLORS.world.ai} glow={chosen ? 0.8 : 0.45} /> : null}
            <Label position={[x, BAR_Y - 0.35, 0.3]} size="sm" tone={chosen ? 'gold' : kept ? 'default' : 'dim'}>
              {c.token}
            </Label>
            <Label position={[x, BAR_Y + Math.max(h, hk) + 0.3, 0]} size="sm" tone={kept ? 'accent' : 'dim'}>
              <span className="mono">{Math.round((kept ? c.filteredProb : c.rawProb) * 100)}%</span>
            </Label>
          </group>
        );
      })}
      <Label position={[bx0 + 3.5 * 1.15, BAR_Y + BAR_H + 0.95, 0]} size="lg" tone="accent">
        下一个词：温度 {state.temperature.toFixed(2)}，Top-K {state.topK}，Top-P {state.topP}
      </Label>
    </group>
  );
}
