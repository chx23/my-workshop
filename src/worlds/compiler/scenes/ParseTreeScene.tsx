import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, Label, PulseRing, type V3 } from '../../../platform/three/primitives.tsx';
import { prettySymbol, type ParseOutcome, type ParseTree } from '../engine/grammar.ts';
import { analyse, currentSentence, explainFailure, verdictOf, type GrammarAction, type GrammarState } from '../levels/grammarRuntime.ts';
import { useReplayClock } from './useReplayClock.ts';

/*
 * The parse tree grows from the start symbol (top) down to the sentence, which lies on a
 * ribbon at the front. Nodes appear in leftmost-derivation order.
 */

const TOP_Y = 6.6;
const RIBBON_Y = 0.35;
const RIBBON_Z = 0.9;
const WIDTH = 5.4;
const GROW_END = 5;

const SYMBOL_COLOR: Record<string, string> = {
  Statement: COLORS.gold,
  Expression: COLORS.violet,
  Term: COLORS.cyan,
  Factor: COLORS.green,
};

interface PlacedNode {
  readonly key: string;
  readonly tree: ParseTree;
  readonly position: V3;
  readonly parent: string | null;
  /** Leftmost-derivation order of internal nodes (terminals reuse their parent's). */
  readonly order: number;
}

export function layoutParseTree(tree: ParseTree, tokenCount: number): { nodes: PlacedNode[]; leafX: number[]; steps: number } {
  const dx = tokenCount > 1 ? Math.min(0.85, WIDTH / (tokenCount - 1)) : 0;
  const leafX = Array.from({ length: tokenCount }, (_, i) => (i - (tokenCount - 1) / 2) * dx);
  let maxDepth = 0;
  const depthScan = (t: ParseTree, d: number) => {
    if (t.productionId === null) return;
    maxDepth = Math.max(maxDepth, d);
    t.children.forEach((c) => depthScan(c, d + 1));
  };
  depthScan(tree, 0);
  const dy = Math.min(1.0, (TOP_Y - 1.3) / Math.max(1, maxDepth));
  const nodes: PlacedNode[] = [];
  let order = 0;
  const visit = (t: ParseTree, d: number, parent: string | null, path: string, parentOrder: number) => {
    const key = `${path}:${t.symbol}`;
    if (t.productionId === null) {
      const x = t.tokenIndex !== null ? leafX[t.tokenIndex] : 0;
      nodes.push({ key, tree: t, position: [x, RIBBON_Y, RIBBON_Z], parent, order: parentOrder });
      return;
    }
    const mine = order;
    order += 1;
    const span = t.end > t.start ? (leafX[t.start] + leafX[t.end - 1]) / 2 : 0;
    nodes.push({ key, tree: t, position: [span, TOP_Y - d * dy, 0], parent, order: mine });
    t.children.forEach((c, i) => visit(c, d + 1, key, `${path}.${i}`, mine));
  };
  visit(tree, 0, null, 'r', 0);
  return { nodes, leafX, steps: order };
}

function Ribbon({ outcome, xs, failAt }: { outcome: ParseOutcome; xs: number[]; failAt: number | null }) {
  const n = outcome.tokens.length;
  const width = Math.max(1.2, (xs[n - 1] ?? 0) - (xs[0] ?? 0) + 1.2);
  return (
    <group>
      <ChipBlock position={[0, 0.05, RIBBON_Z]} size={[width, 0.08, 0.7]} color={COLORS.oxide2} />
      {outcome.tokens.map((tok, i) => {
        const bad = failAt === i;
        const ok = failAt !== null && i < failAt;
        return (
          <group key={i}>
            <ChipBlock position={[xs[i], RIBBON_Y, RIBBON_Z]} size={[0.5, 0.3, 0.46]} color={bad ? COLORS.coral : ok ? COLORS.green : COLORS.ink2} glow={bad ? 1 : 0.35} />
            <Label position={[xs[i], RIBBON_Y - 0.02, RIBBON_Z + 0.42]} tone={bad ? 'coral' : 'default'} size="md" className="mc-token-label">
              {prettySymbol(tok)}
            </Label>
          </group>
        );
      })}
    </group>
  );
}

export function ParseTreeScene({ state, quality }: LevelViewProps<GrammarState, GrammarAction>) {
  const sentence = currentSentence(state);
  const outcome = useMemo(() => analyse(state.enabled, sentence), [state.enabled, sentence]);
  const verdict = verdictOf(outcome);
  const tree = outcome.trees[Math.min(state.treeIndex, outcome.trees.length - 1)] ?? null;
  const n = outcome.tokens.length;
  const layout = useMemo(() => (tree ? layoutParseTree(tree, n) : null), [tree, n]);
  const xs = layout?.leafX ?? Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * Math.min(0.85, WIDTH / Math.max(1, n - 1)));
  const t = useReplayClock(state.growTick, GROW_END);
  const stepT = layout ? Math.min(0.32, (GROW_END - 1) / Math.max(1, layout.steps)) : 0.3;
  const shownAt = (order: number) => 0.2 + order * stepT;
  const posOf = new Map(layout?.nodes.map((p) => [p.key, p.position]) ?? []);
  const doneGrowing = layout ? t >= shownAt(layout.steps) : true;

  return (
    <group>
      <DieFloor size={30} color={COLORS.world.compiler} />
      {n > 0 ? <Ribbon outcome={outcome} xs={xs} failAt={verdict === 'rejected' ? outcome.failAt : null} /> : null}

      {layout?.nodes.map((p) => {
        if (!p.parent || t < shownAt(p.order) + 0.1) return null;
        const a = posOf.get(p.parent)!;
        const leaf = p.tree.productionId === null;
        const to: V3 = leaf ? [p.position[0], p.position[1] + 0.18, p.position[2]] : p.position;
        return <GlowLine key={`e-${p.key}`} points={[a, to]} color={leaf ? COLORS.ink3 : SYMBOL_COLOR[p.tree.symbol] ?? COLORS.violet} width={leaf ? 1.2 : 2} intensity={leaf ? 0.3 : 0.7} opacity={0.85} />;
      })}
      {layout?.nodes.map((p) => {
        if (p.tree.productionId === null || t < shownAt(p.order)) return null;
        const s = Math.min(1, (t - shownAt(p.order)) / 0.25);
        const color = SYMBOL_COLOR[p.tree.symbol] ?? COLORS.violet;
        const fresh = !doneGrowing && t - shownAt(p.order) < stepT * 1.5;
        return (
          <group key={p.key} position={[...p.position]} scale={[s, s, s]}>
            <ChipBlock position={[0, 0, 0]} size={[0.92, 0.34, 0.5]} color={color} glow={fresh ? 1 : 0.4} />
            <Label position={[0, 0.02, 0.32]} tone="default" size="sm" className="mc-gram-label">
              {p.tree.symbol}
            </Label>
          </group>
        );
      })}

      {verdict === 'rejected' ? (
        <group>
          <ChipBlock position={[0, TOP_Y, 0]} size={[1.1, 0.36, 0.5]} color={COLORS.coral} glow={0.5} />
          <Label position={[0, TOP_Y + 0.02, 0.32]} size="sm" className="mc-gram-label">
            Statement
          </Label>
          {n > 0 ? (
            <GlowLine
              points={[
                [0, TOP_Y - 0.2, 0],
                [outcome.failAt !== null && outcome.failAt < n ? xs[outcome.failAt] : (xs[n - 1] ?? 0) + 0.7, RIBBON_Y + 0.3, RIBBON_Z],
              ]}
              color={COLORS.coral}
              dashed
              width={1.6}
              intensity={0.8}
            />
          ) : null}
          {outcome.failAt !== null && outcome.failAt >= n ? (
            <group>
              <ChipBlock position={[(xs[n - 1] ?? -0.7) + 0.7, RIBBON_Y, RIBBON_Z]} size={[0.5, 0.3, 0.46]} color={COLORS.coral} glow={1} opacity={0.5} />
              <Label position={[(xs[n - 1] ?? -0.7) + 0.7, RIBBON_Y, RIBBON_Z + 0.42]} tone="coral" size="sm">
                句尾
              </Label>
            </group>
          ) : null}
          <Label position={[0, 2.4, 0.4]} tone="coral" size="md">
            推导失败：{explainFailure(outcome).replace(/ \/ /g, ' 或 ')}
          </Label>
        </group>
      ) : null}

      <Label position={[0, -0.25, RIBBON_Z + 1.3]} tone={verdict === 'one-tree' ? 'green' : 'coral'} size="md">
        {n === 0
          ? '输入一个句子试试'
          : verdict === 'one-tree'
            ? '推导成功：恰好一棵解析树'
            : verdict === 'ambiguous'
              ? `二义：至少两棵解析树，这是第 ${state.treeIndex + 1} 棵`
              : `“${outcome.tokens.map(prettySymbol).join(' ')}” 不属于这门语言`}
      </Label>
      {verdict !== 'rejected' && doneGrowing && n > 0 ? <PulseRing position={[0, 0.06, RIBBON_Z]} color={verdict === 'one-tree' ? COLORS.green : COLORS.coral} radius={quality === 'low' ? 2 : 3} trigger={state.growTick} /> : null}
    </group>
  );
}
