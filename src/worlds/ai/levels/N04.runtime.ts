import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { evaluateMlp, initMlpParams } from '../engine/autograd.ts';
import { LOGIC_GATE_DATASETS } from '../engine/datasets.ts';
import { BOWL_START, descentTrail, diverges, lineLoss, stabilityLimit, type WB } from '../engine/descent.ts';
import { fmt, gradeFromChecks, isIntIn, isNumIn, isRecord, listOf, neuralChecks, oneOf, scriptBuilder, snap } from './common.ts';
import { N04_TARGET_LOSS, gradeN04, runMlpAutogradTraining, type LossHistoryPoint, type N04State } from './neuralLevels.ts';

/**
 * N04 梯度下降: roll a ball down the loss bowl of a line fit with a learning rate of your
 * choice (too small crawls, too big flies out), then train the real XOR network with the
 * same update rule.
 */

export const BOWL_BUDGET = 12;
export const BOWL_TARGET = 0.05;
export const LR_RANGE = [0.05, 0.7] as const;
export const LR_STEP = 0.05;
export const MAX_TRAIL = 40;
export const MLP_LRS: readonly number[] = [0.05, 0.5, 2];
export const MLP_CHUNK = 25;
export const MLP_BUDGET = 150;
export const N04_ROUNDS = ['石盆里的球', '自己练的网'] as const;

export interface MlpSegment {
  readonly lr: number;
  readonly steps: number;
}

export interface N04LevelState {
  readonly round: number;
  readonly lr: number;
  /** Learning rate of every step of the current descent, in order. */
  readonly bowlLrs: readonly number[];
  /** A learning rate the player saw throw the ball out of the bowl. */
  readonly divergedLr: number | null;
  readonly mlpLr: number;
  readonly segments: readonly MlpSegment[];
  /** Asked before the first step: what does the largest learning rate do? Not graded. */
  readonly guess: N04Guess | null;
}

export type N04Guess = 'faster' | 'out';
export const N04_GUESSES: readonly { readonly value: N04Guess; readonly label: string }[] = [
  { value: 'faster', label: '更快到底' },
  { value: 'out', label: '飞出去' },
];

export type N04Action =
  | { readonly type: 'setGuess'; readonly guess: N04Guess }
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'setLr'; readonly lr: number }
  | { readonly type: 'step'; readonly count: number }
  | { readonly type: 'resetBall' }
  | { readonly type: 'setMlpLr'; readonly lr: number }
  | { readonly type: 'train' }
  | { readonly type: 'resetNet' };

const isLr = (v: unknown): v is number => isNumIn(v, LR_RANGE[0], LR_RANGE[1]);
const isSeg = (v: unknown): v is MlpSegment => isRecord(v) && oneOf(v.lr, MLP_LRS) && isIntIn(v.steps, 1, MLP_CHUNK);

export function createN04State(draft?: unknown): N04LevelState {
  const base: N04LevelState = { round: 0, lr: 0.05, bowlLrs: [], divergedLr: null, mlpLr: 0.05, segments: [], guess: null };
  if (!isRecord(draft)) return base;
  const bowlLrs = listOf(draft.bowlLrs, MAX_TRAIL, isLr);
  const segments = listOf(draft.segments, MLP_BUDGET / MLP_CHUNK + 4, isSeg);
  if (!isIntIn(draft.round, 0, 1) || !isLr(draft.lr) || !bowlLrs || !(draft.divergedLr === null || isLr(draft.divergedLr)) || !oneOf(draft.mlpLr, MLP_LRS) || !segments) return base;
  return { round: draft.round, lr: draft.lr, bowlLrs, divergedLr: draft.divergedLr, mlpLr: draft.mlpLr, segments: segments.map((g) => ({ lr: g.lr, steps: g.steps })), guess: oneOf(draft.guess, ['faster', 'out'] as const) ? draft.guess : null };
}

export function serializeN04(s: N04LevelState): unknown {
  return { round: s.round, lr: s.lr, bowlLrs: s.bowlLrs, divergedLr: s.divergedLr, mlpLr: s.mlpLr, segments: s.segments, guess: s.guess };
}

export function bowlTrail(s: N04LevelState): WB[] {
  return descentTrail(s.bowlLrs, BOWL_START);
}

/** Replays every training chunk with real autograd from the fixed seed. */
export function trainedNet(s: N04LevelState): N04State {
  const xor = LOGIC_GATE_DATASETS.XOR.points;
  let params = initMlpParams(2, 4, 42);
  const init = evaluateMlp(params, xor, 'tanh');
  const history: LossHistoryPoint[] = [{ step: 0, loss: init.loss, accuracy: init.accuracy }];
  let step = 0;
  let lastSnapshot: N04State['lastSnapshot'] = null;
  for (const seg of s.segments) {
    const r = runMlpAutogradTraining(params, xor, { hiddenActivation: 'tanh', learningRate: seg.lr, steps: seg.steps, startStep: step });
    params = r.params;
    step = r.finalStep;
    lastSnapshot = r.lastSnapshot;
    history.push(...r.history);
  }
  const lr = s.segments.length ? s.segments[s.segments.length - 1].lr : s.mlpLr;
  return { hiddenDim: 4, activation: 'tanh', learningRate: lr, seed: 42, stepBudget: MLP_BUDGET, targetLoss: N04_TARGET_LOSS, step, params, lossHistory: history, lastSnapshot };
}

export function reduceN04(s: N04LevelState, a: N04Action): N04LevelState {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, 1) ? { ...s, round: a.index } : s;
    case 'setLr': {
      const lr = snap(a.lr, LR_STEP);
      return isLr(lr) ? { ...s, lr } : s;
    }
    case 'step': {
      if (!isIntIn(a.count, 1, 10)) return s;
      const room = MAX_TRAIL - s.bowlLrs.length;
      if (room <= 0) return s;
      const bowlLrs = [...s.bowlLrs, ...new Array<number>(Math.min(room, a.count)).fill(s.lr)];
      const last = lineLoss(descentTrail(bowlLrs)[bowlLrs.length]);
      const blewUp = !Number.isFinite(last) || last > lineLoss(BOWL_START);
      return { ...s, bowlLrs, divergedLr: blewUp && diverges(s.lr) ? s.lr : s.divergedLr };
    }
    case 'setGuess':
      return oneOf(a.guess, ['faster', 'out'] as const) ? { ...s, guess: a.guess } : s;
    case 'resetBall':
      return { ...s, bowlLrs: [] };
    case 'setMlpLr':
      return oneOf(a.lr, MLP_LRS) ? { ...s, mlpLr: a.lr } : s;
    case 'train': {
      const used = s.segments.reduce((n, g) => n + g.steps, 0);
      const steps = Math.min(MLP_CHUNK, MLP_BUDGET - used);
      return steps > 0 ? { ...s, segments: [...s.segments, { lr: s.mlpLr, steps }] } : s;
    }
    case 'resetNet':
      return { ...s, segments: [] };
    default:
      return s;
  }
}

export function gradeN04Level(s: N04LevelState): GradeResult {
  const checks: GradeCheck[] = [];
  const trail = bowlTrail(s);
  const loss = lineLoss(trail[trail.length - 1]);
  const steps = s.bowlLrs.length;
  const mixed = new Set(s.bowlLrs).size > 1;
  checks.push({
    label: `${BOWL_BUDGET} 步以内把误差降到 ${BOWL_TARGET} 以下`,
    passed: steps > 0 && steps <= BOWL_BUDGET && loss < BOWL_TARGET,
    detail:
      steps === 0
        ? '小球还在起点'
        : !Number.isFinite(loss) || loss > lineLoss(BOWL_START)
          ? `学习率太大，球飞出了石盆（误差 ${fmt(loss, 1)}）；放回起点换小一点的`
          : steps > BOWL_BUDGET
            ? `走了 ${steps} 步，超出 ${BOWL_BUDGET} 步；放回起点${mixed ? '，用一个学习率走到底' : '，把学习率调大一点'}`
            : loss >= BOWL_TARGET
              ? `${steps} 步后误差 ${fmt(loss, 3)}，还没到谷底`
              : `${steps} 步后误差 ${fmt(loss, 4)}`,
  });
  const dv = s.divergedLr !== null && diverges(s.divergedLr);
  checks.push({
    label: '找到一个让球飞出石盆的学习率',
    passed: dv,
    detail: dv ? `η = ${s.divergedLr}：每一步都跨过谷底，越弹越高（稳定上限约 ${stabilityLimit().toFixed(2)}）` : '把学习率拧大，看球什么时候飞出去',
  });
  const net = trainedNet(s);
  const g = neuralChecks(gradeN04(net));
  checks.push(...g);
  const finalLoss = evaluateMlp(net.params, LOGIC_GATE_DATASETS.XOR.points, 'tanh').loss;
  return gradeFromChecks(checks, [0, 0, 1, 1, 1], {
    metrics: [
      { label: '下山步数', value: String(steps) },
      { label: '网的误差', value: finalLoss.toFixed(4) },
    ],
  });
}

export function autoSolveN04(start: N04LevelState): TimedAction<N04Action>[] {
  const b = scriptBuilder(start, reduceN04);
  b.push({ type: 'selectRound', index: 0 }, 600, '石盆的高低就是误差。每一步都朝最陡的下坡走，坡越陡走得越远。');
  b.push({ type: 'setGuess', guess: 'out' }, 1000, '先猜：学习率拧到最大，球会飞出去。');
  if (b.state.bowlLrs.length) b.push({ type: 'resetBall' }, 600, '先把小球放回起点。');
  b.push({ type: 'setLr', lr: 0.05 }, 800, '学习率 0.05：步子很小。');
  b.push({ type: 'step', count: 5 }, 1200, `走 5 步，误差只从 ${fmt(lineLoss(BOWL_START), 1)} 降到 ${fmt(lineLoss(descentTrail([0.05, 0.05, 0.05, 0.05, 0.05]).at(-1) as WB), 1)}，太慢。`);
  b.push({ type: 'resetBall' }, 1600, '放回起点。');
  b.push({ type: 'setLr', lr: 0.6 }, 800, '学习率 0.6：步子太大。');
  b.push({ type: 'step', count: 5 }, 1200, '每一步都跨过谷底落到对面更高的地方，越弹越远，飞出了石盆。');
  b.push({ type: 'resetBall' }, 1800, '放回起点。');
  b.push({ type: 'setLr', lr: 0.3 }, 800, '学习率 0.3：比稳定上限小，又不至于太慢。');
  b.push({ type: 'step', count: 5 }, 1300, '五步就滚到谷底附近。');
  b.push({ type: 'step', count: 1 }, 1100, `第 6 步，误差 ${fmt(lineLoss(descentTrail(new Array(6).fill(0.3)).at(-1) as WB), 4)}，已经在目标以下。`);
  b.push({ type: 'selectRound', index: 1 }, 1100, '同一条规则用到异或上：17 个数一起朝下坡挪。');
  if (b.state.segments.length) b.push({ type: 'resetNet' }, 500, '先把网络恢复成随机初值。');
  b.push({ type: 'setMlpLr', lr: 2 }, 900, '学习率选 2。');
  for (let i = 0; i < 3; i += 1) {
    b.push({ type: 'train' }, 1300, i === 0 ? '练 25 步：误差从输出往回分，每根线分到多少就改多少。' : `再练 25 步，误差降到 ${trainedNet(reduceN04(b.state, { type: 'train' })).lossHistory.at(-1)?.loss.toFixed(3)}。`);
  }
  return b.actions;
}
