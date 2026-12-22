import type { ChapterRelic } from '../../../../platform/contracts.ts';
import { recommendedMove } from '../../engine/search/mcts.ts';
import { CELL_NAMES } from '../../engine/search/tictactoe.ts';
import { RUN_BUDGET, runOf, type I01State } from '../../levels/I01.runtime.ts';
import { configName, lastRun, runConfig, type I02State } from '../../levels/I02.runtime.ts';
import { mctsRun, type I03State } from '../../levels/I03.runtime.ts';

/** The tree the player's guided search grew. Without one (they skipped ahead), the sampled tree, then the blind one. */
export function treeRelic(acts: readonly unknown[]): ChapterRelic | null {
  const guided = acts[1] as I02State | undefined;
  const last = guided ? lastRun(guided) : null;
  const sampled = (acts[2] as I03State | undefined)?.runs.at(-1);
  if (!last && sampled) return sampledTree(sampled);
  const blind = acts[0] as I01State | undefined;
  const run = last ? runConfig(last) : blind?.ran ? runOf(blind.ran, RUN_BUDGET) : null;
  if (!run || run.goalId === null) return null;
  return {
    kind: 'searchTree',
    data: { parents: run.nodes.map((n) => n.parent ?? -1), path: [...run.path] },
    caption: `${last ? configName(last) : blind?.ran?.strategy === 'bfs' ? '宽度优先' : '深度优先'}：翻看 ${run.nodes.length} 个局面，展开 ${run.order.length} 个，走 ${run.path.length - 1} 步到终点`,
  };
}

/** The way marked in it is the one most games were spent on. */
function sampledTree(games: number): ChapterRelic {
  const { nodes, ...t } = mctsRun(games);
  const path = [0];
  for (let at = nodes[0]; at.children.length; at = nodes[path[path.length - 1]]) path.push(at.children.reduce((a, b) => (nodes[b].visits > nodes[a].visits ? b : a)));
  return {
    kind: 'searchTree',
    data: { parents: nodes.map((n) => n.parent ?? -1), path },
    caption: `抽样下了 ${games} 局，翻看 ${nodes.length} 个局面，最粗的一枝落在${CELL_NAMES[recommendedMove({ nodes, ...t })!]}`,
  };
}
