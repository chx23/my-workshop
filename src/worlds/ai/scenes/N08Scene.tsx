import { RoundedBox } from '@react-three/drei';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, ChipBlock, DieFloor, InstancedCells, Label, Packet, glowColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { MINI_GPT_VOCAB } from '../engine/miniTransformer.ts';
import { getN08AttributionOracle } from '../levels/neuralLevels.ts';
import { nextForward, promptIds, type N08Action, type N08LevelState } from '../levels/N08.runtime.ts';
import { Beams, TokenOrbs } from './AttentionBeams.tsx';
import { TokenStream } from './TokenStream.tsx';

const ROW_Y = 1.99;
const PLATE_Y = [2.85, 3.88] as const;
const BAR_Y = 4.9;
const BAR_H = 1.8;

const PLATE_D = 2.2;
const PLATE_H = 0.14;

/** A Transformer layer as a slab of glass with a glowing rim; `lit` when the player inspects it. */
function GlassPlate({ position, width, lit, high, weights, spacing }: {
  position: V3; width: number; lit: boolean; high: boolean; spacing: number; weights?: readonly number[];
}) {
  const contacts = useMemo(() => {
    const pins: CellSpec[] = [];
    const count = Math.round(width * (high ? 4 : 1.5));
    for (const sign of [-1, 1]) {
      pins.push({ position: [0, 0, sign * PLATE_D / 2], scale: [width + 0.12, PLATE_H, 0.105], color: lit ? COLORS.world.ai : COLORS.ink3 });
      for (let i = 0; i < count; i++) {
        pins.push({
          position: [width * ((i + 0.5) / count - 0.5), 0, sign * (PLATE_D / 2 + 0.05)],
          scale: [0.08, PLATE_H * 0.65, 0.16],
          color: lit ? COLORS.gold : COLORS.ink2,
        });
      }
    }
    return pins;
  }, [width, high, lit]);
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(width, PLATE_H, PLATE_D)), [width]);
  useEffect(() => () => edges.dispose(), [edges]);
  return (
    <group position={[...position]}>
      <InstancedCells cells={contacts} size={1} emissive={0.22} />
      {weights?.map((weight, i) => (
        <mesh key={i} position={[(i - (weights.length - 1) / 2) * spacing, 0.105, 0]} rotation-x={-Math.PI / 2}>
          <torusGeometry args={[0.26, 0.018 + weight * 0.1, 6, high ? 36 : 16]} />
          <meshBasicMaterial color={glowColor(COLORS.gold, 0.5 + weight)} toneMapped={false} />
        </mesh>
      ))}
      <RoundedBox args={[width, PLATE_H, PLATE_D]} radius={0.05} smoothness={3}>
        <meshPhysicalMaterial
          color={COLORS.world.ai}
          emissive={COLORS.world.ai}
          emissiveIntensity={lit ? 0.45 : 0.12}
          metalness={0}
          roughness={0.1}
          clearcoat={1}
          clearcoatRoughness={0.06}
          envMapIntensity={1.2}
          transparent
          opacity={lit ? 0.45 : 0.28}
          depthWrite={false}
        />
      </RoundedBox>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={glowColor(COLORS.world.ai, lit ? 2.2 : 1.1)} transparent opacity={lit ? 0.95 : 0.55} toneMapped={false} />
      </lineSegments>
    </group>
  );
}

/** The whole sentence (prompt + generated words) surfacing word by word; generated words in gold. */
function EmergingSentence({ words, nPrompt }: { words: readonly string[]; nPrompt: number }) {
  const still = stageBridge.motionReduced();
  let k = 0;
  return (
    <span className={`ai-emerge${still ? ' ai-emerge--still' : ''}`}>
      {words.map((w, i) =>
        /^<.*>$/.test(w) ? null : (
          <span key={i} className={`ai-emerge__w${i >= nPrompt ? ' ai-emerge__w--new' : ''}`} style={{ ['--i' as string]: k++ }}>
            {w}
          </span>
        )
      )}
    </span>
  );
}

/**
 * The prompt rides up through two Transformer plates; above the top plate the next-token
 * distribution stands as a row of bars. In round 2 the chosen head's attention is drawn as
 * beams inside its plate.
 */
export function N08Scene({ state, quality, phase, grade }: LevelViewProps<N08LevelState, N08Action>) {
  const passed = phase === 'result' && grade?.passed === true;
  // The second round attributes the last prompt word, before any generated continuation.
  const prompt = useMemo(() => promptIds(state), [state.promptText]);
  const ids = state.round === 1 ? prompt : state.generatedIds;
  const n = ids.length;
  const nPrompt = prompt.length;
  const spacing = Math.min(1.55, 14.4 / n);
  // Leave room for the task panel even at the full 16-token context.
  const cx = -5.8;
  const x0 = cx - ((n - 1) * spacing) / 2;
  const fwd = useMemo(() => state.round === 0 ? nextForward(state) : null, [state.round, state.generatedIds, state.temperature, state.topK, state.topP]); // eslint-disable-line react-hooks/exhaustive-deps
  const oracle = useMemo(() => (state.round === 1 ? getN08AttributionOracle(prompt, state.inspectLayer, state.inspectHead) : null), [state.round, prompt, state.inspectLayer, state.inspectHead]);
  const width = Math.max(6, n * spacing + 1);
  const cands = fwd?.topCandidates.slice(0, 8) ?? [];
  const bx0 = cx - (7 * 1.15) / 2;
  const lastX = x0 + (n - 1) * spacing;
  const columnXs = useMemo(() => ids.map((_, i) => x0 + i * spacing), [n, x0]); // eslint-disable-line react-hooks/exhaustive-deps
  const columnColors = useMemo(() => ids.map((_, i) => (i >= nPrompt ? COLORS.world.ai : COLORS.cyan)), [n, nPrompt]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group>
      <DieFloor size={48} y={-0.4} color={COLORS.world.ai} />
      <TokenOrbs
        tokens={ids.map((id) => MINI_GPT_VOCAB[id])}
        origin={[x0, ROW_Y, 0]}
        spacing={spacing}
        query={state.round === 1 && oracle ? nPrompt - 1 : null}
        size={0.29}
        stagger={n >= 8}
        colors={ids.map((_, i) => (state.round === 1 && i === nPrompt - 1 ? COLORS.gold : i >= nPrompt ? COLORS.world.ai : COLORS.cyan))}
      />
      {/* columns of light: each token rising through both layers */}
      {ids.map((_, i) => (
        <mesh key={i} position={[x0 + i * spacing, (ROW_Y + PLATE_Y[1]) / 2 + 0.3, 0]}>
          <cylinderGeometry args={[0.035, 0.035, PLATE_Y[1] - ROW_Y + 0.6, 8]} />
          <meshBasicMaterial color={i >= nPrompt ? COLORS.world.ai : COLORS.cyan} transparent opacity={0.35} toneMapped={false} />
        </mesh>
      ))}
      <TokenStream xs={columnXs} colors={columnColors} y0={ROW_Y + 0.45} y1={PLATE_Y[1] + 0.75} plates={PLATE_Y} perColumn={quality === 'low' ? 1 : 2} boost={passed ? 1 : 0} />
      {PLATE_Y.map((y, l) => (
        <group key={l}>
          <GlassPlate position={[cx, y, 0]} width={width} lit={state.round === 1 && state.inspectLayer === l}
            spacing={spacing} high={quality === 'high'} weights={state.inspectLayer === l ? oracle?.weightsRow : undefined} />
          <Label position={[cx - width / 2 - 0.9, y, 0]} size="sm" tone={state.round === 1 && state.inspectLayer === l ? 'accent' : 'dim'}>
            第 {l + 1} 层
          </Label>
        </group>
      ))}
      {state.round === 1 && oracle ? (
        <Beams weights={oracle.weightsRow} query={nPrompt - 1} origin={[x0, PLATE_Y[state.inspectLayer] + 0.15, 0]} spacing={spacing} quality={quality} />
      ) : null}
      {/* Attention inspection has its own scale. Keep the output histogram out of the arcs. */}
      {fwd ? <>
        <Packet from={[lastX, ROW_Y, 0]} to={[bx0 + 3.5 * 1.15, BAR_Y, 0]} trigger={n} color={COLORS.world.ai} duration={0.9} arc={0.4} />
        {cands.map((c, i) => {
          const kept = c.filteredProb > 0;
          const h = Math.max(0.04, c.rawProb * BAR_H);
          const hk = Math.max(0.04, c.filteredProb * BAR_H);
          const x = bx0 + i * 1.15;
          const chosen = c.tokenId === fwd.nextTokenId;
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
      </> : null}
      <Label position={[bx0 + 3.5 * 1.15, BAR_Y + BAR_H + 1.04, 0]} size="lg" tone={passed ? 'gold' : 'accent'}>
        {passed ? <EmergingSentence words={state.generatedIds.map((id) => MINI_GPT_VOCAB[id])} nPrompt={nPrompt} /> : state.round === 1 ? `第 ${state.inspectLayer + 1} 层第 ${state.inspectHead + 1} 个头，光束越粗权重越大` : `下一个词：温度 ${state.temperature.toFixed(2)}，Top-K ${state.topK}，Top-P ${state.topP}`}
      </Label>
    </group>
  );
}
