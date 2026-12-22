import type { AppTrace } from '../../platform/apps.ts';
import { assemble } from '../../worlds/cpu/engine/assembler.ts';
import { toI16 } from '../../worlds/cpu/engine/isa.ts';
import { createMachine, stepInstruction } from '../../worlds/cpu/engine/machine.ts';
import { BUDGET, METHODS } from './engine/methods.ts';
import { think, type Thought } from './engine/search.ts';
import { given, HALF, thoughtOf, thousands, waysTo, wayText, type TreeState } from './model.ts';

/** Moves the machine looks ahead where a comparison has to be made up. */
const AGAIN = 3;
/** What a comparison comes from: the player's game as it was played, a move of it thought over again, or an example (`other`: there is a game, but nothing to prune in it). */
type Source = 'played' | 'again' | 'other' | 'example';
/** The last search of the player's game that cut something; without a game, one on the half-played board. */
function searchOf(s: TreeState): { thought: Thought; source: Source } | null {
  const last = thoughtOf(s);
  if (last?.refuted) return { thought: last, source: 'played' };
  // the machine's own moves, newest first
  const turns: number[] = [];
  for (let n = s.moves.length - 1; n >= Math.max(1, given(s.moves)); n -= 1) if ((n & 1) !== s.mine) turns.push(n);
  const at = (n: number, depth: number) => think(s.moves.slice(0, n), METHODS.value, { depth, budget: BUDGET }, true);
  // one move ahead there is nothing to prune
  if (s.look > 1) for (const n of turns) {
    const thought = at(n, s.look);
    // how far it looks may have been changed in between: only what led to its real move counts
    if (thought.refuted && thought.rod === s.moves[n]) return { thought, source: 'played' };
  }
  for (const n of turns) {
    const thought = at(n, AGAIN);
    if (thought.refuted) return { thought, source: 'again' };
  }
  const thought = think(HALF, METHODS.value, { depth: AGAIN, budget: BUDGET }, true);
  return thought.refuted ? { thought, source: turns.length ? 'other' : 'example' } : null;
}
const LEAD: Readonly<Record<Source, string>> = {
  played: '机器想你这盘棋的时候，想到',
  again: `把你这盘棋里的一步拿出来，让机器往前看 ${AGAIN} 步重新想一遍。想到`,
  other: '换一盘示例棋来看。机器想到',
  example: '你还没下过棋，先用一盘示例棋。机器想到',
};

/**
 * One comparison that cut a branch: the score of a reply against the best the other side is already
 * sure of. The processor has no comparison of its own for that, it subtracts: every bit turned
 * over, one more, and an addition. The sign of the result decides.
 */
export function trace(s: TreeState): AppTrace | null {
  const found = searchOf(s);
  if (!found) return null;
  const { thought, source } = found, { at, score, limit } = thought.refuted!, tree = thought.tree!;
  const way = waysTo(tree, at);
  // of the two, the one that must not be larger comes first
  const mine = tree.ply[at] % 2 === 1;
  const [small, large] = mine ? [score, limit] : [limit, score];
  const program = `MOVI R1, ${small}\nMOVI R2, ${large}\nNOT R3, R2\nMOVI R4, 1\nADD R5, R3, R4\nADD R6, R1, R5\nOUT R6\nHLT`;
  const machine = createMachine(assemble(program));
  const steps: { text: string; regs: number[]; wrote: number | null }[] = [];
  for (const line of program.split('\n')) {
    const before = Array.from(machine.regs.slice(0, 8));
    stepInstruction(machine);
    const regs = Array.from(machine.regs.slice(0, 8));
    const wrote = regs.findIndex((v, i) => v !== before[i]);
    steps.push({ text: line, regs: regs.map(toI16), wrote: wrote < 0 ? null : wrote });
  }
  const left = tree.parent.reduce((n, p, i) => n + (p === at && tree.state[i] !== 0 ? 1 : 0), 0);
  return {
    lead: `${LEAD[source]} ${wayText(way)} 之后，有一种应法的分数是 ${score}。${
      mine ? `它手里已经有一条保证 ${limit} 分的路，这里最多只有 ${score} 分` : `你已经有办法把它压到 ${limit} 分，这里至少有 ${score} 分，你不会让棋走到这里`
    }。相减不大于 0，剩下的 ${left} 种走法就不用看了。`,
    note: `想这一步棋，机器看了 ${thousands(thought.nodes)} 个局面，每个局面都要这样比一次，这里只看其中一次。分数在机器里存成整数：0.42 分记作 420。（α-β 剪枝是拓展）`,
    // subtracting is adding the opposite: the page shows it as one multiply–add
    terms: [
      { name: mine ? '这种应法的分数' : '你能压到的分数', value: small },
      { name: '取原数', value: 1 },
      { name: mine ? '已经有保证的分数' : '这种应法的分数', value: large },
      { name: '取相反数', value: -1 },
    ],
    program,
    steps,
    add: { a: machine.regs[1], b: machine.regs[5], sum: machine.regs[6] },
  };
}
