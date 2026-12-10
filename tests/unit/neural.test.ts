import { describe, expect, it } from 'vitest';
import { runAutoSolveSequence } from '../../src/platform/autoSolve.ts';
import {
  buildNeuralAutoSolveSteps,
  runNeuralAutoSolveHeadless,
  verifyNeuralAutoSolveFinalStates,
} from '../../src/worlds/ai/levels/neuralAutoSolvePlan.ts';
import {
  multiHeadSelfAttention,
  preLnTransformerBlock,
  scaledDotProductAttention,
  upperTriangleAttentionSum,
} from '../../src/worlds/ai/engine/attention.ts';
import {
  Value,
  evaluateMlp,
  finiteDiffCheck,
  finiteDiffCheckMlp,
  initMlpParams,
  stepMlpTraining,
} from '../../src/worlds/ai/engine/autograd.ts';
import {
  ATTENTION_SCENARIOS,
  CIRCLE_DATASET,
  LOGIC_GATE_DATASETS,
  MINI_GPT_PROMPTS,
} from '../../src/worlds/ai/engine/datasets.ts';
import {
  MINI_GPT_CONFIG,
  MINI_GPT_VOCAB,
  MINI_GPT_WEIGHTS,
  TOKEN_TO_ID,
  forwardMiniGpt,
  generateNextToken,
  generateSequence,
  tokenize,
} from '../../src/worlds/ai/engine/miniTransformer.ts';
import {
  addVec,
  cosineSimilarity,
  createRng,
  dot,
  layerNorm,
  matmul,
  matvec,
  relu,
  reluDeriv,
  sampleFromLogits,
  scaleVec,
  sigmoid,
  sigmoidDeriv,
  sinusoidalPositionalEncoding,
  softmax,
  step,
  tanh,
  tanhDeriv,
  transpose,
} from '../../src/worlds/ai/engine/tensor.ts';
import {
  GRADED_NEURAL_LEVEL_IDS,
  N07_CANONICAL_EDGES,
  createN01InitialState,
  createN01ReferenceSolution,
  createN02InitialState,
  createN02ReferenceSolution,
  createN03InitialState,
  createN03ReferenceSolution,
  createN04InitialState,
  createN04ReferenceSolution,
  createN05InitialState,
  createN05ReferenceSolution,
  createN06InitialState,
  createN06ReferenceSolution,
  createN07InitialState,
  createN07ReferenceSolution,
  createN08InitialState,
  createN08ReferenceSolution,
  executeTransformerBlockGraph,
  gradeN01,
  gradeN02,
  gradeN03,
  gradeN04,
  gradeN05,
  gradeN06,
  gradeN07,
  gradeN08,
  gradeNeuralLevel,
  proveXorLinearInseparability,
  runMlpAutogradTraining,
  runResidualAblation,
  type N01State,
  type N02State,
  type N03State,
  type N04State,
  type N05State,
  type N06State,
  type N07State,
  type N08State,
} from '../../src/worlds/ai/levels/neuralLevels.ts';

describe('neural tensor primitives (tensor.ts)', () => {
  it('provides deterministic Mulberry32 PRNG and exact vector/matrix operations', () => {
    const r1 = createRng(12345);
    const r2 = createRng(12345);
    const seq1 = Array.from({ length: 10 }, () => r1());
    const seq2 = Array.from({ length: 10 }, () => r2());
    expect(seq1).toEqual(seq2);
    for (const v of seq1) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }

    expect(dot([1, 2, 3], [4, 5, 6])).toBe(32);
    expect(addVec([1, -2], [3, 5])).toEqual([4, 3]);
    expect(scaleVec([2, -3], 0.5)).toEqual([1, -1.5]);
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 10);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 10);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1, 10);

    const A = [
      [1, 2, 3],
      [4, 5, 6],
    ];
    const B = [
      [7, 8],
      [9, 10],
      [11, 12],
    ];
    expect(transpose(A)).toEqual([
      [1, 4],
      [2, 5],
      [3, 6],
    ]);
    expect(matvec(A, [1, 0, -1])).toEqual([-2, -2]);
    expect(matmul(A, B)).toEqual([
      [58, 64],
      [139, 154],
    ]);
    expect(() => dot([1, 2], [1])).toThrow(RangeError);
  });

  it('computes numerically stable softmax summing to 1 within 1e-6 and zeros -Infinity', () => {
    const huge = softmax([1000, 1001, 1002], 1.0);
    expect(huge.every((p) => Number.isFinite(p) && p > 0)).toBe(true);
    const sumHuge = huge.reduce((a, b) => a + b, 0);
    expect(Math.abs(sumHuge - 1)).toBeLessThan(1e-6);
    expect(huge[2]).toBeGreaterThan(huge[1]);
    expect(huge[1]).toBeGreaterThan(huge[0]);

    const masked = softmax([1.2, -0.5, -Infinity, -Infinity], 1.0);
    expect(masked[2]).toBe(0);
    expect(masked[3]).toBe(0);
    expect(Math.abs(masked[0] + masked[1] - 1)).toBeLessThan(1e-6);

    const cold = softmax([1, 2, 3], 0.25);
    const warm = softmax([1, 2, 3], 2.0);
    expect(cold[2]).toBeGreaterThan(warm[2]);
  });

  it('normalizes vectors via layerNorm to zero mean and unit variance', () => {
    const x = [2, 4, 6, 8, 10, 12];
    const normed = layerNorm(x);
    const mean = normed.reduce((a, b) => a + b, 0) / normed.length;
    const variance =
      normed.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / normed.length;
    expect(Math.abs(mean)).toBeLessThan(1e-6);
    expect(Math.abs(variance - 1)).toBeLessThan(1e-4);

    const affined = layerNorm(x, [2, 2, 2, 2, 2, 2], [1, 1, 1, 1, 1, 1]);
    const affMean = affined.reduce((a, b) => a + b, 0) / affined.length;
    expect(Math.abs(affMean - 1)).toBeLessThan(1e-6);
  });

  it('computes activations, analytical derivatives, and sinusoidal positional encodings accurately', () => {
    expect(step(-0.1)).toBe(0);
    expect(step(0)).toBe(1);
    expect(relu(-3)).toBe(0);
    expect(relu(3.5)).toBe(3.5);
    expect(reluDeriv(-1)).toBe(0);
    expect(reluDeriv(2)).toBe(1);

    const h = 1e-5;
    for (const x of [-2.5, -0.4, 0.7, 3.1]) {
      expect(sigmoidDeriv(x)).toBeCloseTo((sigmoid(x + h) - sigmoid(x - h)) / (2 * h), 6);
      expect(tanhDeriv(x)).toBeCloseTo((tanh(x + h) - tanh(x - h)) / (2 * h), 6);
    }

    const pe0 = sinusoidalPositionalEncoding(0, 16);
    expect(pe0).toHaveLength(16);
    expect(pe0[0]).toBeCloseTo(0, 10);
    expect(pe0[1]).toBeCloseTo(1, 10);

    const pe1 = sinusoidalPositionalEncoding(1, 16);
    const pe4 = sinusoidalPositionalEncoding(4, 16);
    expect(pe1[0]).toBeCloseTo(Math.sin(1), 10);
    expect(pe1[1]).toBeCloseTo(Math.cos(1), 10);
    expect(cosineSimilarity(pe0, pe4)).toBeLessThan(0.8);
  });

  it('handles greedy argmax, Top-K, Top-P, and deterministic RNG in sampleFromLogits', () => {
    const logits = [0.2, 3.4, 2.9, 1.8, -1.0, -2.5];

    // Greedy when temperature <= 0.05
    const greedy = sampleFromLogits(logits, { temperature: 0.04, topK: 4, topP: 0.9 });
    expect(greedy.mode).toBe('greedy');
    expect(greedy.tokenId).toBe(1);
    expect(greedy.filteredProbs[1]).toBe(1);
    expect(greedy.filteredProbs[2]).toBe(0);
    expect(greedy.keptIndices).toEqual([1]);

    // Top-K = 2 keeps only indices 1 and 2
    const topKRes = sampleFromLogits(logits, {
      temperature: 1.0,
      topK: 2,
      topP: 1.0,
      rng: createRng(7),
    });
    expect(topKRes.mode).toBe('sampled');
    expect(topKRes.keptIndices).toEqual([1, 2]);
    expect(topKRes.filteredProbs[0]).toBe(0);
    expect(topKRes.filteredProbs[3]).toBe(0);
    expect(topKRes.filteredProbs[1] + topKRes.filteredProbs[2]).toBeCloseTo(1, 6);

    // Determinism under identical RNG seed
    const sA = sampleFromLogits(logits, { temperature: 1.2, topK: 4, topP: 0.9, rng: createRng(99) });
    const sB = sampleFromLogits(logits, { temperature: 1.2, topK: 4, topP: 0.9, rng: createRng(99) });
    expect(sA.tokenId).toBe(sB.tokenId);
    expect(sA.filteredProbs).toEqual(sB.filteredProbs);
  });
});

describe('autograd & MLP backprop engine (autograd.ts)', () => {
  it('passes centered finite-difference gradient check (< 1e-4) for ALL scalar operators', () => {
    // Tests add, sub, mul, neg, pow, exp, log, relu, sigmoid, tanh in a rich DAG with shared nodes
    const report = finiteDiffCheck(
      ([a, b, c, d]) => {
        const term1 = a.add(b).mul(c.sub(d));
        const term2 = a.neg().exp().add(b.pow(3));
        const term3 = c.mul(c).add(1.5).log();
        const term4 = d.relu().sigmoid().add(a.mul(0.7).tanh());
        return term1.add(term2).sub(term3).add(term4.mul(2.3));
      },
      [0.65, -0.45, 1.2, 0.85],
      { h: 1e-5, tolerance: 1e-4, labels: ['a', 'b', 'c', 'd'] }
    );

    expect(report.passed).toBe(true);
    expect(report.maxError).toBeLessThan(1e-4);
    for (const entry of report.entries) {
      expect(entry.absError).toBeLessThan(1e-4);
    }

    // Also verify negative-region ReLU gradient == 0
    const reluNeg = finiteDiffCheck(([x]) => x.relu().add(x.mul(0.5)), [-1.3], {
      h: 1e-5,
      tolerance: 1e-4,
    });
    expect(reluNeg.passed).toBe(true);
    expect(reluNeg.entries[0].analytic).toBeCloseTo(0.5, 6);
  });

  it('passes finite-difference gradient check (< 1e-4) across every parameter of a 2-layer MLP', () => {
    const params = initMlpParams(2, 3, 2026);
    const xor = LOGIC_GATE_DATASETS.XOR.points;

    for (const act of ['tanh', 'sigmoid', 'relu'] as const) {
      const report = finiteDiffCheckMlp(params, xor, act, { h: 1e-5, tolerance: 1e-4 });
      expect(report.passed).toBe(true);
      expect(report.maxError).toBeLessThan(1e-4);
      // 3*2 + 3 + 3 + 1 = 13 scalar parameters
      expect(report.entries).toHaveLength(13);
    }
  });

  it('converges on XOR via real autograd SGD (MSE < 0.05, 4/4 accuracy) and exposes edge grads', () => {
    const init = initMlpParams(2, 4, 42);
    const firstStep = stepMlpTraining(init, LOGIC_GATE_DATASETS.XOR.points, {
      hiddenActivation: 'tanh',
      learningRate: 1.0,
      stepIndex: 1,
    });
    expect(firstStep.snapshot.edges.length).toBe(4 * 2 + 4);
    expect(firstStep.snapshot.maxAbsGrad).toBeGreaterThan(1e-4);

    const trained = runMlpAutogradTraining(init, LOGIC_GATE_DATASETS.XOR.points, {
      hiddenActivation: 'tanh',
      learningRate: 1.0,
      steps: 260,
      stopAtLoss: 0.02,
    });
    const evalRes = evaluateMlp(trained.params, LOGIC_GATE_DATASETS.XOR.points, 'tanh');
    expect(evalRes.correctCount).toBe(4);
    expect(evalRes.loss).toBeLessThan(0.05);
  });

  it('trains on non-linear 2D concentric circle dataset cleanly', () => {
    const init = initMlpParams(2, 5, 106);
    const trained = runMlpAutogradTraining(init, CIRCLE_DATASET, {
      hiddenActivation: 'tanh',
      learningRate: 1.2,
      steps: 350,
    });
    const evalRes = evaluateMlp(trained.params, CIRCLE_DATASET, 'tanh');
    expect(evalRes.accuracy).toBeGreaterThanOrEqual(0.875);
    expect(evalRes.loss).toBeLessThan(0.12);
  });
});

describe('multi-head self-attention & Transformer Block (attention.ts)', () => {
  it('enforces exact shapes, row-sum=1, and strict 0 upper triangle under causalMask=true', () => {
    const scenario = ATTENTION_SCENARIOS['cpu-alu'];
    const T = scenario.tokens.length;

    const unmasked = multiHeadSelfAttention(scenario.embeddings, scenario.weights, 2, false);
    const masked = multiHeadSelfAttention(scenario.embeddings, scenario.weights, 2, true);

    expect(masked.dModel).toBe(8);
    expect(masked.dHead).toBe(4);
    expect(masked.weights).toHaveLength(2);
    expect(masked.headOutputs).toHaveLength(2);
    expect(masked.output).toHaveLength(T);
    expect(masked.output[0]).toHaveLength(8);

    // Unmasked scenario genuinely has future leakage in Head 0
    expect(upperTriangleAttentionSum(unmasked.weights[0])).toBeGreaterThan(0.1);

    // Masked scenario has STRICT 0 for EVERY upper-triangular entry j > i
    for (let h = 0; h < 2; h += 1) {
      const W = masked.weights[h];
      expect(upperTriangleAttentionSum(W)).toBe(0);
      for (let i = 0; i < T; i += 1) {
        const rowSum = W[i].reduce((a, b) => a + b, 0);
        expect(Math.abs(rowSum - 1)).toBeLessThan(1e-6);
        for (let j = i + 1; j < T; j += 1) {
          expect(W[i][j]).toBe(0);
          expect(masked.maskedScores[h][i][j]).toBe(-Infinity);
        }
      }
    }

    // Head 0 resolves pronoun "它" (idx 3) -> subject "CPU" (idx 0) strongly
    expect(masked.weights[0][3][0]).toBeGreaterThan(0.6);
    expect(masked.weights[0][3][0]).toBeGreaterThan(masked.weights[1][3][0]);
  });

  it('computes single-head scaledDotProductAttention directly', () => {
    const Q = [
      [1, 0],
      [0, 1],
      [1, 1],
    ];
    const snap = scaledDotProductAttention(Q, Q, Q, true);
    expect(snap.scale).toBeCloseTo(1 / Math.sqrt(2), 10);
    expect(snap.weights[0][1]).toBe(0);
    expect(snap.weights[0][2]).toBe(0);
    expect(snap.weights[1][2]).toBe(0);
    expect(snap.weights[0][0]).toBeCloseTo(1, 10);
  });

  it('verifies Transformer Block numerical equivalence (< 1e-5) and rejects missing residuals or cycles', () => {
    const canonicalExec = executeTransformerBlockGraph(N07_CANONICAL_EDGES);
    expect(canonicalExec.topologyValid).toBe(true);
    expect(canonicalExec.hasResidual1).toBe(true);
    expect(canonicalExec.hasResidual2).toBe(true);
    expect(canonicalExec.hasCycle).toBe(false);
    expect(canonicalExec.maxAbsDiff).toBeLessThan(1e-5);

    // Removing Residual 1 breaks both topology AND numerical equivalence
    const noRes1 = executeTransformerBlockGraph(
      N07_CANONICAL_EDGES.filter((e) => !(e.source === 'input' && e.target === 'add1'))
    );
    expect(noRes1.topologyValid).toBe(false);
    expect(noRes1.hasResidual1).toBe(false);
    expect(noRes1.maxAbsDiff).toBeGreaterThan(0.1);

    // Adding a cycle must be rejected
    const withCycle = executeTransformerBlockGraph([
      ...N07_CANONICAL_EDGES,
      { source: 'add1', target: 'ln1' },
    ]);
    expect(withCycle.hasCycle).toBe(true);
    expect(withCycle.topologyValid).toBe(false);

    // Residual ablation shows real measurable difference over 6 stacked blocks
    const ablation = runResidualAblation(6);
    expect(ablation).toHaveLength(6);
    expect(ablation[5].withResCosToInput).not.toBeCloseTo(ablation[5].withoutResCosToInput, 2);
  });
});

describe('2-layer 2-head Mini-GPT engine (miniTransformer.ts)', () => {
  it('matches frozen architectural hyperparameters and bilingual 64-token vocabulary', () => {
    expect(MINI_GPT_CONFIG).toEqual({
      nLayers: 2,
      nHeads: 2,
      dModel: 16,
      dHead: 8,
      dFF: 32,
      maxSeqLen: 16,
      vocabSize: 64,
    });
    expect(MINI_GPT_VOCAB).toHaveLength(64);
    for (const requiredTok of [
      '<BOS>',
      '<EOS>',
      '<PAD>',
      'CPU',
      'ALU',
      'NAND',
      '内存',
      '栈',
      '递归',
      '编译器',
      '神经元',
      '梯度',
      '注意力',
      'Transformer',
      '预测',
      '下一个',
      'Token',
    ]) {
      expect(TOKEN_TO_ID.has(requiredTok)).toBe(true);
    }

    const tok = tokenize('Transformer 通过 注意力 预测');
    expect(tok.tokens).toEqual(['<BOS>', 'Transformer', '通过', '注意力', '预测']);
    expect(tok.unknownFragments).toEqual([]);
  });

  it('runs deterministic real forward passes with valid probabilities and strict causal attention', () => {
    const promptIds = tokenize('Transformer 通过 注意力 预测').tokenIds;
    const f1 = forwardMiniGpt(promptIds, { sample: { temperature: 0 } });
    const f2 = forwardMiniGpt(promptIds, { sample: { temperature: 0 } });

    expect(f1.logits).toEqual(f2.logits);
    expect(f1.nextTokenId).toBe(f2.nextTokenId);
    expect(f1.logits).toHaveLength(64);
    expect(f1.probs).toHaveLength(64);
    expect(f1.probs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);

    // Verify ALL 4 heads (2 layers x 2 heads) satisfy strict causal mask
    expect(f1.layerAttentions).toHaveLength(2);
    for (let l = 0; l < 2; l += 1) {
      expect(f1.layerAttentions[l]).toHaveLength(2);
      for (let h = 0; h < 2; h += 1) {
        const W = f1.layerAttentions[l][h];
        expect(upperTriangleAttentionSum(W)).toBe(0);
        for (const row of W) {
          expect(Math.abs(row.reduce((a, b) => a + b, 0) - 1)).toBeLessThan(1e-6);
        }
      }
    }

    // Proof of genuine matrix computation (not lookup table): perturbing LM weights changes logits
    const perturbedWeights = {
      ...MINI_GPT_WEIGHTS,
      wLm: MINI_GPT_WEIGHTS.wLm.map((row, r) =>
        r === 0 ? row.map((v) => v + 1.5) : row
      ),
    };
    const fPerturbed = forwardMiniGpt(promptIds, { weights: perturbedWeights });
    expect(Math.abs(fPerturbed.logits[0] - f1.logits[0])).toBeGreaterThan(0.1);
  });

  it('produces coherent top-1 / top-3 semantic predictions across all curated CS/AI prompts', () => {
    for (const preset of MINI_GPT_PROMPTS) {
      const ids = tokenize(preset.prompt).tokenIds;
      const res = generateNextToken(ids, { temperature: 0 });
      const top3Tokens = res.topCandidates.slice(0, 3).map((c) => c.token);
      expect(preset.expectedTopCandidates).toContain(res.nextToken);
      expect(top3Tokens.some((t) => preset.expectedTopCandidates.includes(t))).toBe(true);
    }

    // Autoregressive multi-step rollout on Transformer prompt
    const rollout = generateSequence(tokenize('Transformer 通过 注意力 预测').tokenIds, 3, {
      temperature: 0,
      stopOnEos: true,
    });
    expect(rollout.tokens.slice(-3)).toEqual(['下一个', 'Token', '<EOS>']);
  });

  it('keeps preLnTransformerBlock numerically aligned with layer 0 of Mini-GPT', () => {
    const ids = tokenize('CPU 包含 ALU 与').tokenIds;
    const fwd = forwardMiniGpt(ids);
    const directBlock0 = preLnTransformerBlock(fwd.embeddingsWithPos, MINI_GPT_WEIGHTS.layers[0], {
      causalMask: true,
    });
    expect(directBlock0.output).toEqual(fwd.layerSnapshots[0].output);
  });
});

describe('all 8 Neural Track level graders & anti-fake-pass checks (levels.ts)', () => {
  it('N01: initial fails, reference passes, partial/untested XOR fails, XOR proof caps at <= 3/4', () => {
    expect(gradeN01(createN01InitialState()).passed).toBe(false);
    expect(gradeN01(createN01ReferenceSolution()).passed).toBe(true);

    const proof = proveXorLinearInseparability();
    expect(proof.maxAchievable).toBeLessThanOrEqual(3);

    const noXor = { ...createN01ReferenceSolution(), xorTested: false };
    expect(gradeN01(noXor).passed).toBe(false);

    const badNand = {
      ...createN01ReferenceSolution(),
      params: { ...createN01ReferenceSolution().params, NAND: { w1: 1, w2: 1, b: -1.5 } },
    };
    expect(gradeN01(badNand).passed).toBe(false);
  });

  it('N02: initial fails, reference passes, wrong activation fails', () => {
    expect(gradeN02(createN02InitialState()).passed).toBe(false);
    expect(gradeN02(createN02ReferenceSolution()).passed).toBe(true);

    const wrongSat = { ...createN02ReferenceSolution(), saturatedFn: 'relu' as const };
    expect(gradeN02(wrongSat).passed).toBe(false);

    const wrongZero = { ...createN02ReferenceSolution(), zeroGradientFn: 'tanh' as const };
    expect(gradeN02(wrongZero).passed).toBe(false);
  });

  it('N03: initial fails, reference passes, disconnected edge or high-loss weights fail', () => {
    expect(gradeN03(createN03InitialState()).passed).toBe(false);
    const refGrade = gradeN03(createN03ReferenceSolution());
    expect(refGrade.passed).toBe(true);
    expect(Number(refGrade.metrics?.loss)).toBeLessThan(0.05);

    const brokenWiring = {
      ...createN03ReferenceSolution(),
      edges: createN03ReferenceSolution().edges.slice(0, 5),
    };
    expect(gradeN03(brokenWiring).passed).toBe(false);
  });

  it('N04: initial fails, real autograd reference passes, zero-step or over-budget state fails', () => {
    expect(gradeN04(createN04InitialState()).passed).toBe(false);
    const ref = createN04ReferenceSolution();
    const refGrade = gradeN04(ref);
    expect(refGrade.passed).toBe(true);
    expect(ref.step).toBeGreaterThan(0);
    expect(ref.step).toBeLessThanOrEqual(ref.stepBudget);
    expect(Number(refGrade.metrics?.loss)).toBeLessThan(0.05);

    const overBudget = { ...ref, step: ref.stepBudget + 50 };
    expect(gradeN04(overBudget).passed).toBe(false);

    const spoofedZeroStep = { ...ref, step: 0 };
    expect(gradeN04(spoofedZeroStep).passed).toBe(false);
  });

  it('N05: initial fails, reference passes, wrong neighbor or PE off fails', () => {
    expect(gradeN05(createN05InitialState()).passed).toBe(false);
    expect(gradeN05(createN05ReferenceSolution()).passed).toBe(true);

    const peOff = { ...createN05ReferenceSolution(), enablePositionalEncoding: false };
    expect(gradeN05(peOff).passed).toBe(false);

    const wrongMatch = { ...createN05ReferenceSolution(), matchCpuChoice: '注意力' };
    expect(gradeN05(wrongMatch).passed).toBe(false);
  });

  it('N06: initial fails, reference passes, unmasked or wrong coref head fails', () => {
    expect(gradeN06(createN06InitialState()).passed).toBe(false);
    expect(gradeN06(createN06ReferenceSolution()).passed).toBe(true);

    const unmasked = { ...createN06ReferenceSolution(), causalMask: false };
    expect(gradeN06(unmasked).passed).toBe(false);

    const wrongHead = { ...createN06ReferenceSolution(), identifiedCorefHead: 1 as const };
    expect(gradeN06(wrongHead).passed).toBe(false);
  });

  it('N07: initial fails, reference passes, missing residual or unverified ablation fails', () => {
    expect(gradeN07(createN07InitialState()).passed).toBe(false);
    const refGrade = gradeN07(createN07ReferenceSolution());
    expect(refGrade.passed).toBe(true);
    expect(Number(refGrade.metrics?.maxAbsDiff)).toBeLessThan(1e-5);

    const noRes2 = {
      ...createN07ReferenceSolution(),
      edges: createN07ReferenceSolution().edges.filter(
        (e) => !(e.source === 'add1' && e.target === 'add2')
      ),
    };
    expect(gradeN07(noRes2).passed).toBe(false);

    const noAblation = { ...createN07ReferenceSolution(), ablationChecked: false };
    expect(gradeN07(noAblation).passed).toBe(false);
  });

  it('N08: initial fails, reference passes, missing high-temp or wrong attribution fails', () => {
    expect(gradeN08(createN08InitialState()).passed).toBe(false);
    expect(gradeN08(createN08ReferenceSolution()).passed).toBe(true);

    const noHighTemp = { ...createN08ReferenceSolution(), highTempRecord: null };
    expect(gradeN08(noHighTemp).passed).toBe(false);

    const wrongAttr = { ...createN08ReferenceSolution(), attributionChoice: '不存在的词' };
    expect(gradeN08(wrongAttr).passed).toBe(false);

    const noGeneration = {
      ...createN08ReferenceSolution(),
      generatedIds: tokenize(createN08ReferenceSolution().promptText).tokenIds,
    };
    expect(gradeN08(noGeneration).passed).toBe(false);
  });
});

describe('Neural Track smooth Auto-Solve plans (autoSolvePlan.ts)', () => {
  it('executes runAutoSolveSequence across ALL 8 graded lessons (N01..N08) and passes real gradeNeuralLevel()', async () => {
    const verification = await verifyNeuralAutoSolveFinalStates({ durationScale: 0.02 });
    expect(verification.allPassed).toBe(true);

    for (const id of GRADED_NEURAL_LEVEL_IDS) {
      const report = verification.reports[id];
      expect(report.completed).toBe(true);
      expect(report.stepCount).toBeGreaterThanOrEqual(5);
      expect(report.frameCount).toBeGreaterThanOrEqual(report.stepCount);
      expect(report.grade.passed).toBe(true);
      expect(report.grade.score).toBe(100);
      // Independently re-verify via unified gradeNeuralLevel dispatcher
      expect(gradeNeuralLevel(id, report.finalState).passed).toBe(true);

      // Verify human-readable 1x teaching pacing budget (6.0s - 10.5s)
      const defaultSteps = buildNeuralAutoSolveSteps(id, { applyState: () => {} });
      const totalDurationMs = defaultSteps.reduce((acc, step) => acc + step.durationMs, 0);
      expect(totalDurationMs).toBeGreaterThanOrEqual(6000);
      expect(totalDurationMs).toBeLessThanOrEqual(10500);
    }

    // Verify genuine real-engine trajectories & final math properties on each lesson
    const n01Final = verification.reports.N01.finalState as N01State;
    expect(n01Final.xorTested).toBe(true);
    expect(verification.reports.N01.frameCount).toBeGreaterThan(10);

    const n02Final = verification.reports.N02.finalState as N02State;
    expect(n02Final.probeX).toBeGreaterThanOrEqual(4.5);
    expect(n02Final.probeObservedSaturation).toBe(true);
    expect(n02Final.saturatedFn).toBe('sigmoid');
    expect(n02Final.zeroGradientFn).toBe('step');
    expect(n02Final.nonSaturatingPosFn).toBe('relu');

    const n03Final = verification.reports.N03.finalState as N03State;
    expect(n03Final.edges).toHaveLength(6);
    expect(Number(verification.reports.N03.grade.metrics?.loss)).toBeLessThan(0.05);

    const n04Final = verification.reports.N04.finalState as N04State;
    expect(n04Final.step).toBeGreaterThan(0);
    expect(n04Final.step).toBeLessThanOrEqual(n04Final.stepBudget);
    expect(n04Final.lastSnapshot).not.toBeNull();
    expect(n04Final.lossHistory.length).toBeGreaterThan(10);
    expect(Number(verification.reports.N04.grade.metrics?.loss)).toBeLessThan(0.05);

    const n05Final = verification.reports.N05.finalState as N05State;
    expect(n05Final.enablePositionalEncoding).toBe(true);
    expect(n05Final.peVerified).toBe(true);

    const n06Final = verification.reports.N06.finalState as N06State;
    expect(n06Final.causalMask).toBe(true);
    expect(Number(verification.reports.N06.grade.metrics?.upperTriangleSum)).toBe(0);
    expect(n06Final.identifiedCorefHead).toBe(0);
    expect(n06Final.identifiedAntecedentIdx).toBe(0);

    const n07Final = verification.reports.N07.finalState as N07State;
    expect(n07Final.edges).toHaveLength(N07_CANONICAL_EDGES.length);
    expect(n07Final.ablationChecked).toBe(true);
    expect(Number(verification.reports.N07.grade.metrics?.maxAbsDiff)).toBeLessThan(1e-5);

    const n08Final = verification.reports.N08.finalState as N08State;
    expect(n08Final.greedyRecord?.entropy).toBe(0);
    expect(n08Final.highTempRecord?.temperature).toBeGreaterThanOrEqual(1.1);
    const promptLen = tokenize(n08Final.promptText).tokenIds.length;
    expect(n08Final.generatedIds.length - promptLen).toBe(3);
    expect(n08Final.inspectLayer).toBe(1);
    expect(n08Final.inspectHead).toBe(0);
  });

  it('demonstrates genuine step-by-step progression on N06 (unmasked -> masked) and N07 (sequential edges)', async () => {
    const n06Snapshots: N06State[] = [];
    const n06Steps = buildNeuralAutoSolveSteps(
      'N06',
      { applyState: (s) => n06Snapshots.push(s) },
      { durationScale: 0.015 }
    );
    const n06Done = await runAutoSolveSequence(n06Steps, {}, new AbortController().signal);
    expect(n06Done).toBe(true);
    // First snapshot intentionally shows Causal Mask OFF so students witness upper-triangle leakage
    expect(n06Snapshots[0].causalMask).toBe(false);
    // Subsequent snapshots toggle Causal Mask ON
    expect(n06Snapshots.some((s) => s.causalMask)).toBe(true);
    expect(n06Snapshots[n06Snapshots.length - 1].causalMask).toBe(true);

    const n07EdgeCounts: number[] = [];
    const n07Steps = buildNeuralAutoSolveSteps(
      'N07',
      { applyState: (s) => n07EdgeCounts.push(s.edges.length) },
      { durationScale: 0.015 }
    );
    const n07Done = await runAutoSolveSequence(n07Steps, {}, new AbortController().signal);
    expect(n07Done).toBe(true);
    // Starts cleared (0), then wires edges 1..9 one by one before running ablation
    expect(n07EdgeCounts.slice(0, 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('aborts cleanly mid-way via AbortSignal and never executes remaining steps', async () => {
    const controller = new AbortController();
    const executedStepIndices: number[] = [];
    const appliedStates: N03State[] = [];
    let completedCount = 0;
    let cancelledCount = 0;

    const steps = buildNeuralAutoSolveSteps(
      'N03',
      {
        applyState: (next) => {
          appliedStates.push(next);
        },
      },
      { durationScale: 0.04 }
    );

    const finished = await runAutoSolveSequence(
      steps,
      {
        onStepStart: (idx) => {
          executedStepIndices.push(idx);
          // Abort mid-way during sequential edge wiring (step 3 of 9)
          if (idx === 3) {
            controller.abort();
          }
        },
        onComplete: () => {
          completedCount += 1;
        },
        onCancel: () => {
          cancelledCount += 1;
        },
      },
      controller.signal
    );

    expect(finished).toBe(false);
    expect(completedCount).toBe(0);
    expect(cancelledCount).toBe(1);
    expect(executedStepIndices).toEqual([0, 1, 2, 3]);
    expect(appliedStates.length).toBeGreaterThan(0);

    const stoppedState = appliedStates[appliedStates.length - 1];
    // Remaining edges & training never ran, so grade must NOT pass
    expect(stoppedState.edges.length).toBeLessThan(6);
    expect(gradeNeuralLevel('N03', stoppedState).passed).toBe(false);

    // Also verify mid-tween AbortSignal cancellation on N01 stops immediately
    const n01Abort = new AbortController();
    let n01Frames = 0;
    const n01Steps = buildNeuralAutoSolveSteps(
      'N01',
      {
        applyState: () => {
          n01Frames += 1;
          if (n01Frames === 3) {
            n01Abort.abort();
          }
        },
      },
      { durationScale: 0.1 }
    );
    const n01Finished = await runAutoSolveSequence(n01Steps, {}, n01Abort.signal);
    expect(n01Finished).toBe(false);
    expect(n01Frames).toBe(3);

    // Pre-aborted headless run executes zero frames and does not pass
    const preAborted = new AbortController();
    preAborted.abort();
    const headlessAborted = await runNeuralAutoSolveHeadless('N08', {
      signal: preAborted.signal,
      durationScale: 0.05,
    });
    expect(headlessAborted.completed).toBe(false);
    expect(headlessAborted.frameCount).toBe(0);
    expect(headlessAborted.grade.passed).toBe(false);
  });

  it('responds immediately to live Pause/Resume and 0.5x/2x runtime speed switching', async () => {
    let paused = false;
    const resumeWaiters: Array<() => void> = [];
    const waitWhilePaused = (signal: AbortSignal) =>
      new Promise<void>((resolve) => {
        if (!paused || signal.aborted) {
          resolve();
          return;
        }
        const finish = () => {
          signal.removeEventListener('abort', finish);
          resolve();
        };
        resumeWaiters.push(finish);
        signal.addEventListener('abort', finish, { once: true });
      });

    let frames = 0;
    let latestState: N02State = createN02InitialState();
    const steps = buildNeuralAutoSolveSteps(
      'N02',
      {
        applyState: (next) => {
          latestState = next;
          frames += 1;
          if (frames === 3) {
            paused = true;
          }
        },
      },
      { durationScale: 0.02 }
    );

    const runPromise = runAutoSolveSequence(
      steps,
      {},
      new AbortController().signal,
      {
        getSpeed: () => 2,
        isPaused: () => paused,
        waitWhilePaused,
      }
    );

    // Wait briefly and confirm execution stays frozen while paused
    await new Promise((r) => setTimeout(r, 80));
    expect(paused).toBe(true);
    const frozenFrames = frames;
    await new Promise((r) => setTimeout(r, 60));
    expect(frames).toBe(frozenFrames);

    // Resume and verify N02 completes cleanly and passes real grader
    paused = false;
    while (resumeWaiters.length > 0) {
      resumeWaiters.pop()?.();
    }
    const completed = await runPromise;
    expect(completed).toBe(true);
    expect(gradeNeuralLevel('N02', latestState).passed).toBe(true);

    // Verify 2x speed completes meaningfully faster than 0.5x on the same neural plan
    const startFast = performance.now();
    const fastReport = await runNeuralAutoSolveHeadless('N05', {
      durationScale: 0.025,
      runtime: { getSpeed: () => 2 },
    });
    const fastElapsed = performance.now() - startFast;

    const startSlow = performance.now();
    const slowReport = await runNeuralAutoSolveHeadless('N05', {
      durationScale: 0.025,
      runtime: { getSpeed: () => 0.5 },
    });
    const slowElapsed = performance.now() - startSlow;

    expect(fastReport.completed && fastReport.grade.passed).toBe(true);
    expect(slowReport.completed && slowReport.grade.passed).toBe(true);
    expect(slowElapsed).toBeGreaterThan(fastElapsed * 1.8);
  });
});
