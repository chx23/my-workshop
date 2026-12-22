import { evaluateMlpPoint } from '../../engine/autograd.ts';
import { LOGIC_GATE_DATASETS } from '../../engine/datasets.ts';
import type { N01LevelState } from '../../levels/N01.runtime.ts';
import { foldSum, type Fold, type N02LevelState } from '../../levels/N02.runtime.ts';
import { edgeMask, n03Params, type N03LevelState } from '../../levels/N03.runtime.ts';
import { trainedNet, type N04LevelState } from '../../levels/N04.runtime.ts';
import { evaluateMpGate, type N04State } from '../../levels/neuralLevels.ts';
import { fmt } from '../../levels/common.ts';
import type { Ball } from './Bed.tsx';
import { MARGIN } from './layout.ts';

/** The sheet on the travelling board, computed by the machine it currently lies in. */
export interface Sheet {
  readonly surface: (x1: number, x2: number) => readonly [number, number];
  readonly version: string;
  readonly balls: readonly Ball[];
  readonly cloth: boolean;
}

const XOR = LOGIC_GATE_DATASETS.XOR.points;

export function cutSheet(s: N01LevelState): Sheet {
  const p = s.params[s.activeGate];
  const r = evaluateMpGate(s.activeGate, p);
  return {
    version: `cut ${s.activeGate} ${p.w1} ${p.w2} ${p.b}`,
    surface: (x1, x2) => [0, 0.5 + (p.w1 * x1 + p.w2 * x2 + p.b) * 9],
    balls: r.rows.map((q) => ({ x1: q.x1, x2: q.x2, target: q.target, says: q.predicted, tag: `z ${fmt(q.z, 1)}` })),
    cloth: false,
  };
}

/** Heights of the folded sheet are stretched to one table height, whatever the function's range. */
export function foldSheet(s: N02LevelState): Sheet {
  const [lo, hi] = foldRange(s.fold);
  const at = (x1: number, x2: number) => (hi - lo < 1e-9 ? 0.5 : (foldSum(s.fold, x1, x2) - lo) / (hi - lo));
  return {
    version: `fold ${s.fold}`,
    surface: (x1, x2) => [0.12 + at(x1, x2) * 1.7, at(x1, x2)],
    balls: XOR.map((q) => ({ x1: q.input[0], x2: q.input[1], target: q.target, says: null, tag: fmt(foldSum(s.fold, q.input[0], q.input[1]), 2) })),
    cloth: true,
  };
}

export function foldRange(fold: Fold): readonly [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i <= 24; i += 1) {
    const s = -2 * MARGIN + (i / 24) * (2 + 4 * MARGIN);
    const v = foldSum(fold, s / 2, s / 2);
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return [lo, hi];
}

/** Low enough that the corner behind the ridge stays in sight. */
const LIFT = 1.1;
export function wiredSheet(s: N03LevelState): Sheet {
  const params = n03Params(s);
  const mask = edgeMask(s);
  const at = (x1: number, x2: number) => evaluateMlpPoint(params, [x1, x2], 'sigmoid', mask).prediction;
  return {
    version: `wired ${s.hidden.join()} ${s.output} ${[...mask].sort().join()}`,
    surface: (x1, x2) => [0.1 + at(x1, x2) * LIFT, at(x1, x2)],
    balls: XOR.map((q) => {
      const v = at(q.input[0], q.input[1]);
      return { x1: q.input[0], x2: q.input[1], target: q.target, says: v > 0.5 ? 1 : 0, tag: fmt(v, 2) };
    }),
    cloth: true,
  };
}

const nets = new Map<string, N04State>();
/** Training replays from the seed; the same history is only replayed once. */
export function netOf(s: N04LevelState): N04State {
  const key = JSON.stringify(s.segments);
  let n = nets.get(key);
  if (!n) {
    if (nets.size > 24) nets.clear();
    nets.set(key, (n = trainedNet(s)));
  }
  return n;
}

export function learnedSheet(s: N04LevelState): Sheet {
  const net = netOf(s);
  const at = (x1: number, x2: number) => evaluateMlpPoint(net.params, [x1, x2], 'tanh').prediction;
  return {
    version: `learned ${JSON.stringify(s.segments)}`,
    surface: (x1, x2) => [0.1 + at(x1, x2) * LIFT, at(x1, x2)],
    balls: XOR.map((q) => {
      const v = at(q.input[0], q.input[1]);
      return { x1: q.input[0], x2: q.input[1], target: q.target, says: v > 0.5 ? 1 : 0, tag: fmt(v, 2) };
    }),
    cloth: true,
  };
}
