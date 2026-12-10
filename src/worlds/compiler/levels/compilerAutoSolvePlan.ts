/**
 * Pure 3-Phase Human-Paced Auto-Solve Plan Builder for Mini-C Compiler Workbench (C01..C06).
 *
 * Strictly real-engine driven (ZERO fake states or AST interpreter shortcuts):
 * - Phase 1 (~3.8s–4.8s at 1x, ~170–210ms/line): Smooth `runtime.streamLines` typing of
 *   `level.referenceSource` into Stage 1 editor (with live 0.5x/1x/2x & Pause/Resume).
 * - Phase 2 (~4.05s at 1x, 1350ms × 3 AST nodes): Compile via real `compileMiniC()` and
 *   spotlight up to 3 pedagogically rich AST nodes demonstrating 4-panel synchronized
 *   highlighting across the 2×2 cockpit (Source ↔ Tokens ↔ AST ↔ CS-RISC-16 Assembly).
 * - Phase 3 (~3.0s–3.4s at 1x, ~10–14 visible bursts @ ~270–290ms): Load compiled CS-RISC-16
 *   machine code and step animated instruction bursts so Live Call Stack Frames (C04 ref
 *   pointers, C05 6-deep recursion push/unwind) and C06 16×16 MMIO Pixel Screen animate clearly.
 */

import {
  sleepAbortable,
  streamLines,
  type AutoSolveStep,
} from '../../../platform/autoSolve.ts';
import {
  cloneMachineState,
  createMachine,
  runMachine,
  stepInstruction,
  type MachineState,
} from '../../cpu/engine/machine.ts';
import { getCompilerLevel, type CompilerLevelId } from './compilerLevels.ts';
import type {
  AstNode,
  BinaryExprNode,
  CallExprNode,
  FnDeclNode,
  ParamNode,
  UnaryExprNode,
} from '../engine/parser.ts';
import {
  compileMiniC,
  findSourceMapForAstNode,
  walkAst,
  type CompileResult,
} from '../engine/pipeline.ts';

export interface CompilerAstSpotlight {
  readonly nodeId: string;
  readonly kind: AstNode['kind'];
  readonly label: string;
  readonly narration: string;
  readonly durationMs: number;
}

export interface CompilerExecutionBurst {
  readonly label: string;
  readonly stepCount: number;
  readonly runToHalt: boolean;
  readonly durationMs: number;
}

export interface CompilerAutoSolvePlan {
  readonly levelId: CompilerLevelId;
  readonly source: string;
  readonly lines: readonly string[];
  readonly defaultInputs: readonly number[];
  readonly compiled: CompileResult;
  readonly streamDurationMs: number;
  readonly spotlights: readonly CompilerAstSpotlight[];
  readonly executionBursts: readonly CompilerExecutionBurst[];
  readonly totalInstructions: number;
  readonly peakCallDepth: number;
  readonly totalDurationMs: number;
}

export interface CompilerAutoSolveHandlers {
  readonly onStreamUpdate: (text: string, activeLine: number) => void;
  readonly onStreamComplete: (finalSource: string) => void;
  readonly onSpotlightAstNode: (spotlight: CompilerAstSpotlight) => void;
  readonly onClearSpotlight: () => void;
  readonly onMachineUpdate: (machine: MachineState) => void;
}

const PHASE1_MS_PER_LINE = 190;
const PHASE1_MIN_MS = 3800;
const PHASE1_MAX_MS = 4800;
const SPOTLIGHT_DURATION_MS = 1350;
const MAX_SPOTLIGHTS = 3;
const MAX_DRY_RUN_STEPS = 50000;

interface SpotlightCandidateSpec {
  readonly match: (node: AstNode) => boolean;
  readonly pickLast?: boolean;
  readonly label: (node: AstNode) => string;
  readonly narration: string;
}

function summarizeNode(node: AstNode): string {
  switch (node.kind) {
    case 'FnDecl':
      return `FnDecl ${node.name}()`;
    case 'Param':
      return node.byRef ? `RefParam ref int ${node.name}` : `Param int ${node.name}`;
    case 'IfStmt':
      return node.elseBranch ? 'IfStmt if/else' : 'IfStmt if';
    case 'WhileStmt':
      return 'WhileStmt while';
    case 'BinaryExpr':
      return `BinaryExpr (${node.op})`;
    case 'UnaryExpr':
      return `UnaryExpr (${node.op})`;
    case 'CallExpr':
      return `${node.isBuiltin ? 'BuiltinCall' : 'CallExpr'} ${node.callee}()`;
    case 'IndexExpr':
      return `IndexExpr ${node.arrayName}[...]`;
    default:
      return node.kind;
  }
}

function computePhase1StreamDurationMs(lineCount: number): number {
  const scaled = Math.round(Math.max(1, lineCount) * PHASE1_MS_PER_LINE);
  return Math.min(PHASE1_MAX_MS, Math.max(PHASE1_MIN_MS, scaled));
}

function getLevelSpotlightSpecs(levelId: CompilerLevelId): readonly SpotlightCandidateSpec[] {
  switch (levelId) {
    case 'C01':
      return [
        {
          match: (n): n is BinaryExprNode => n.kind === 'BinaryExpr' && n.op === '*',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · 乘号 * 优先级高于 +，AST 建在更深子树并优先生成 MUL 指令',
        },
        {
          match: (n): n is BinaryExprNode => n.kind === 'BinaryExpr' && n.op === '%',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · 取模 % 编译为 CS-RISC-16 的 DIV → MUL → SUB 截断余数序列',
        },
        {
          match: (n): n is CallExprNode => n.kind === 'CallExpr' && n.callee === 'out',
          pickLast: true,
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · 内置函数 out() 编译为写入 MMIO 数值输出端口 0xE00',
        },
      ];
    case 'C02':
      return [
        {
          match: (n) => n.kind === 'IfStmt',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · if/else 分支编译为 CMP + JZ 与自动生成的 else/endif 标签',
        },
        {
          match: (n) => n.kind === 'WhileStmt',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · while 循环编译为循环头标签、条件跳出 JZ 与末尾 JMP 回跳',
        },
        {
          match: (n): n is BinaryExprNode => n.kind === 'BinaryExpr' && n.op === '%',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · 辗转相除核心取模 a % b 映射至对应除法与减法汇编段',
        },
      ];
    case 'C03':
      return [
        {
          match: (n): n is BinaryExprNode => n.kind === 'BinaryExpr' && n.op === '&&',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · 短路逻辑与 && 生成 JZ 短路分支，防止 j=-1 越界读数组',
        },
        {
          match: (n) => n.kind === 'IndexExpr',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · 数组下标 arr[i] 编译为栈帧基址 (FP - base) + i 间接寻址',
        },
        {
          match: (n) => n.kind === 'WhileStmt',
          pickLast: true,
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · 排序/遍历循环自动绑定条件跳转与局部数组读写指令',
        },
      ];
    case 'C04':
      return [
        {
          match: (n): n is ParamNode => n.kind === 'Param' && n.byRef,
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · ref int 引用形参在 [FP+2] 接收调用方变量地址而非值副本',
        },
        {
          match: (n): n is UnaryExprNode => n.kind === 'UnaryExpr' && n.op === '&',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · 取地址 &a 计算 main 栈槽地址并作为指针实参压栈传递',
        },
        {
          match: (n): n is CallExprNode =>
            n.kind === 'CallExpr' && !n.isBuiltin && n.callee === 'swap',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · swap(&a, &b) 按 ABI 从右向左压入地址实参并执行 CALL',
        },
      ];
    case 'C05':
      return [
        {
          match: (n): n is FnDeclNode => n.kind === 'FnDecl' && n.name === 'fact',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · fact(n) 序言 PUSH FP / MOV FP, SP 为每层递归建立独立栈帧',
        },
        {
          match: (n) => n.kind === 'IfStmt',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · 基准条件 if (n <= 1) 终止递归展开并开始逐层返回归约',
        },
        {
          match: (n): n is CallExprNode =>
            n.kind === 'CallExpr' && !n.isBuiltin && n.callee === 'fact',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · 自递归调用 fact(n - 1) 压入新参数与返回地址 RA',
        },
      ];
    case 'C06':
      return [
        {
          match: (n) => n.kind === 'WhileStmt',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · while (i < 16) 单循环同步绘制四条外边框与两条内部对角线',
        },
        {
          match: (n) => n.kind === 'IfStmt',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · if (i > 0 && i < 15) 短路守护防止对角线覆盖翡翠外框',
        },
        {
          match: (n): n is CallExprNode => n.kind === 'CallExpr' && n.callee === 'pixel',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · pixel(x, y, c) 编译为 0xF00 + (y&15)*16 + (x&15) 与 STR 显存写',
        },
      ];
    default:
      return [
        {
          match: (n): n is ParamNode => n.kind === 'Param' && n.byRef,
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · ref int 引用形参在栈帧中接收调用方变量地址',
        },
        {
          match: (n) => n.kind === 'FnDecl',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · 函数声明自动生成序言、局部变量栈槽分配与 RET 尾声',
        },
        {
          match: (n) => n.kind === 'WhileStmt' || n.kind === 'IfStmt',
          label: (n) => summarizeNode(n),
          narration: '四面板联动 · 控制流语句映射至 CS-RISC-16 条件跳转标签区间',
        },
      ];
  }
}

function selectAstSpotlights(
  levelId: CompilerLevelId,
  compiled: CompileResult
): readonly CompilerAstSpotlight[] {
  if (!compiled.ast) return [];

  const mappedNodes: AstNode[] = [];
  walkAst(compiled.ast, (node) => {
    if (node.kind === 'Program' || node.kind === 'BlockStmt') return;
    const entry = findSourceMapForAstNode(compiled.sourceMap, node.nodeId);
    if (entry && entry.asmEndLine >= entry.asmStartLine) {
      mappedNodes.push(node);
    }
  });

  const picked: CompilerAstSpotlight[] = [];
  const usedIds = new Set<string>();

  const specs = getLevelSpotlightSpecs(levelId);
  for (const spec of specs) {
    if (picked.length >= MAX_SPOTLIGHTS) break;
    const matches = mappedNodes.filter((n) => !usedIds.has(n.nodeId) && spec.match(n));
    const chosen = spec.pickLast ? matches[matches.length - 1] : matches[0];
    if (chosen) {
      usedIds.add(chosen.nodeId);
      picked.push({
        nodeId: chosen.nodeId,
        kind: chosen.kind,
        label: spec.label(chosen),
        narration: spec.narration,
        durationMs: SPOTLIGHT_DURATION_MS,
      });
    }
  }

  // Fallback fill up to MAX_SPOTLIGHTS from rich syntactic constructs if needed
  const fallbackPriority: readonly AstNode['kind'][] = [
    'FnDecl',
    'Param',
    'WhileStmt',
    'IfStmt',
    'CallExpr',
    'BinaryExpr',
    'UnaryExpr',
  ];
  for (const kind of fallbackPriority) {
    if (picked.length >= MAX_SPOTLIGHTS) break;
    const chosen = mappedNodes.find((n) => n.kind === kind && !usedIds.has(n.nodeId));
    if (chosen) {
      usedIds.add(chosen.nodeId);
      picked.push({
        nodeId: chosen.nodeId,
        kind: chosen.kind,
        label: summarizeNode(chosen),
        narration: `四面板联动 · 检视 ${summarizeNode(chosen)} 对应的源码、Token 与 CS-RISC 汇编`,
        durationMs: SPOTLIGHT_DURATION_MS,
      });
    }
  }

  return picked;
}

interface DepthMilestone {
  readonly step: number;
  readonly depth: number;
  readonly topFn: string;
}

interface DryRunTelemetry {
  readonly totalInstructions: number;
  readonly peakCallDepth: number;
  readonly swapSteps: readonly number[];
  readonly addToSteps: readonly number[];
  readonly descendMilestones: readonly DepthMilestone[];
  readonly unwindMilestones: readonly DepthMilestone[];
  readonly peakRecursionStep: number | null;
}

function analyzeRealExecution(
  compiled: CompileResult,
  inputs: readonly number[]
): DryRunTelemetry {
  if (!compiled.assembled) {
    return {
      totalInstructions: 0,
      peakCallDepth: 0,
      swapSteps: [],
      addToSteps: [],
      descendMilestones: [],
      unwindMilestones: [],
      peakRecursionStep: null,
    };
  }

  const machine = createMachine(compiled.assembled, { inputs });
  const swapSteps: number[] = [];
  const addToSteps: number[] = [];
  const descendByDepth = new Map<number, DepthMilestone>();
  const postPeakUnwindByDepth = new Map<number, DepthMilestone>();
  let peakDepth = 0;
  let peakRecursionStep: number | null = null;
  const frameDepthTimeline: Array<{ step: number; depth: number; topFn: string; hasFp: boolean }> =
    [];

  for (let i = 0; i < MAX_DRY_RUN_STEPS && !machine.halted; i += 1) {
    stepInstruction(machine);
    const stepNum = machine.instructionCount;
    const depth = machine.callFrames.length;
    const topFrame = machine.callFrames[0];
    const hasFp = Boolean(topFrame?.hasFramePointer);

    if (depth > 0 && topFrame) {
      frameDepthTimeline.push({
        step: stepNum,
        depth,
        topFn: topFrame.functionName,
        hasFp,
      });
      if (hasFp && !descendByDepth.has(depth)) {
        descendByDepth.set(depth, {
          step: stepNum,
          depth,
          topFn: topFrame.functionName,
        });
      }
      if (depth > peakDepth) {
        peakDepth = depth;
        peakRecursionStep = stepNum;
      } else if (depth === peakDepth && hasFp && peakRecursionStep !== null) {
        // Prefer the first step at peak depth once FP is established so params/locals are visible
        const existing = descendByDepth.get(peakDepth);
        if (existing) {
          peakRecursionStep = existing.step;
        }
      }
    }

    if (topFrame?.functionName === 'swap' && hasFp) {
      swapSteps.push(stepNum);
    }

    if (topFrame?.functionName === 'addTo' && hasFp) {
      addToSteps.push(stepNum);
    }
  }

  // Record first unwind step for each depth < peakDepth after peakRecursionStep
  if (peakRecursionStep !== null) {
    for (const point of frameDepthTimeline) {
      if (
        point.step > peakRecursionStep &&
        point.depth < peakDepth &&
        point.hasFp &&
        !postPeakUnwindByDepth.has(point.depth)
      ) {
        postPeakUnwindByDepth.set(point.depth, {
          step: point.step,
          depth: point.depth,
          topFn: point.topFn,
        });
      }
    }
  }

  const descendMilestones = Array.from(descendByDepth.values()).sort((a, b) => a.step - b.step);
  const unwindMilestones = Array.from(postPeakUnwindByDepth.values()).sort(
    (a, b) => a.step - b.step
  );

  return {
    totalInstructions: machine.instructionCount,
    peakCallDepth: Math.max(peakDepth, machine.stats.maxCallDepth),
    swapSteps,
    addToSteps,
    descendMilestones,
    unwindMilestones,
    peakRecursionStep,
  };
}

interface BurstCheckpoint {
  readonly targetStep: number;
  readonly label: string;
  readonly durationMs: number;
}

function finalizeBursts(
  checkpoints: readonly BurstCheckpoint[],
  total: number,
  finalLabel: string,
  finalDurationMs: number
): readonly CompilerExecutionBurst[] {
  const sorted = [...checkpoints]
    .filter((cp) => cp.targetStep >= 1 && cp.targetStep < total)
    .sort((a, b) => a.targetStep - b.targetStep);

  const bursts: CompilerExecutionBurst[] = [];
  let cursor = 0;

  for (const cp of sorted) {
    if (cp.targetStep <= cursor) continue;
    bursts.push({
      label: cp.label,
      stepCount: cp.targetStep - cursor,
      runToHalt: false,
      durationMs: cp.durationMs,
    });
    cursor = cp.targetStep;
  }

  bursts.push({
    label: finalLabel,
    stepCount: Math.max(1, total - cursor),
    runToHalt: true,
    durationMs: finalDurationMs,
  });

  return bursts;
}

function pickFromSorted(steps: readonly number[], fractions: readonly number[]): number[] {
  if (steps.length === 0) return [];
  const chosen: number[] = [];
  for (const frac of fractions) {
    const idx = Math.min(steps.length - 1, Math.max(0, Math.floor((steps.length - 1) * frac)));
    const val = steps[idx];
    if (!chosen.includes(val)) {
      chosen.push(val);
    }
  }
  return chosen;
}

function buildExecutionBursts(
  levelId: CompilerLevelId,
  telemetry: DryRunTelemetry
): readonly CompilerExecutionBurst[] {
  const total = Math.max(1, telemetry.totalInstructions);

  if (levelId === 'C04' && telemetry.swapSteps.length > 0) {
    const checkpoints: BurstCheckpoint[] = [];
    const firstSwap = telemetry.swapSteps[0];
    const lastSwap = telemetry.swapSteps[telemetry.swapSteps.length - 1];
    const firstAddTo = telemetry.addToSteps[0] ?? null;
    const lastAddTo =
      telemetry.addToSteps.length > 0
        ? telemetry.addToSteps[telemetry.addToSteps.length - 1]
        : null;

    // 2 entry checkpoints in main() before swap()
    const mainSetup1 = Math.max(1, Math.floor(firstSwap * 0.4));
    const mainSetup2 = Math.max(mainSetup1 + 1, Math.floor(firstSwap * 0.78));
    checkpoints.push(
      {
        targetStep: mainSetup1,
        label: '阶段 3/3 · 进入 main() 栈帧，经 in() [0xE02] 读入 a、b、delta',
        durationMs: 260,
      },
      {
        targetStep: mainSetup2,
        label: '阶段 3/3 · 计算 &a、&b 栈槽地址并按 ABI 从右向左压入实参',
        durationMs: 270,
      }
    );

    // 4 vivid checkpoints inside swap(&a, &b) showing live ref pointers mutating main()'s slots
    const swapPicks = pickFromSorted(telemetry.swapSteps, [0.05, 0.38, 0.7, 0.96]);
    const swapLabels = [
      '阶段 3/3 · 进入 swap(&a, &b) — 观测右栏调用栈帧 ref x→0x... / ref y→0x...',
      '阶段 3/3 · swap() 读取 *x 存入局部临时槽 t，指针仍指向 main() 栈槽',
      '阶段 3/3 · swap() 执行 x = y — 经由引用地址直接改写 main() 中的 a',
      '阶段 3/3 · swap() 执行 y = t — 完成原地交换，准备恢复 FP 并 RET',
    ];
    swapPicks.forEach((step, idx) => {
      checkpoints.push({
        targetStep: step,
        label: swapLabels[Math.min(idx, swapLabels.length - 1)],
        durationMs: 300,
      });
    });

    // Mid checkpoint between swap() and addTo()
    if (firstAddTo !== null && firstAddTo > lastSwap + 2) {
      checkpoints.push({
        targetStep: Math.floor((lastSwap + firstAddTo) / 2),
        label: '阶段 3/3 · 返回 main() — a 与 b 已完成交换，准备调用 addTo(&a, delta)',
        durationMs: 270,
      });
    }

    // 3 checkpoints inside addTo(&a, delta)
    if (telemetry.addToSteps.length > 0) {
      const addPicks = pickFromSorted(telemetry.addToSteps, [0.05, 0.5, 0.95]);
      const addLabels = [
        '阶段 3/3 · 进入 addTo(&a, delta) — ref x 指向 main() 的 a 槽位',
        '阶段 3/3 · addTo() 解引用读取 *x 并加上 delta 偏移量',
        '阶段 3/3 · addTo() 经引用地址写回 main() 栈槽，a 更新为 30',
      ];
      addPicks.forEach((step, idx) => {
        checkpoints.push({
          targetStep: step,
          label: addLabels[Math.min(idx, addLabels.length - 1)],
          durationMs: 290,
        });
      });
    }

    // Pre-halt output step
    if (lastAddTo !== null && total > lastAddTo + 3) {
      checkpoints.push({
        targetStep: Math.floor((lastAddTo + total) / 2),
        label: '阶段 3/3 · 返回 main() 并向 MMIO 0xE00 输出原地修改后的 a、b',
        durationMs: 270,
      });
    }

    return finalizeBursts(
      checkpoints,
      total,
      '阶段 3/3 · 执行 HLT 停机 — MMIO 输出 [30, 10]，引用传递验证完毕',
      290
    );
  }

  if (levelId === 'C05' && telemetry.descendMilestones.length >= 2) {
    const checkpoints: BurstCheckpoint[] = [];
    const peak = telemetry.peakCallDepth;

    for (const m of telemetry.descendMilestones) {
      const isPeak = m.depth === peak;
      checkpoints.push({
        targetStep: m.step,
        label: isPeak
          ? `阶段 3/3 · 触达递归峰值深度 ${peak} 层（${m.topFn}()）— 命中基准条件 n <= 1`
          : m.depth === 1
            ? `阶段 3/3 · 进入 ${m.topFn}() 栈帧（深度 1）读取输入 n 并发起首次递归 CALL`
            : `阶段 3/3 · 递归压栈至深度 ${m.depth}/${peak}（${m.topFn}()）— 保留独立参数 n 与 RA`,
        durationMs: isPeak ? 320 : 275,
      });
    }

    for (const m of telemetry.unwindMilestones) {
      checkpoints.push({
        targetStep: m.step,
        label:
          m.depth === 1
            ? `阶段 3/3 · 递归归约完毕返回 ${m.topFn}()（深度 1），R0 携带最终阶乘结果`
            : `阶段 3/3 · 栈帧逐层弹栈归约至深度 ${m.depth}/${peak}（${m.topFn}()）— 执行 n * ret`,
        durationMs: 275,
      });
    }

    return finalizeBursts(
      checkpoints,
      total,
      '阶段 3/3 · 经 MMIO 0xE00 输出阶乘结果并 HLT 停机 — 硬件栈帧全部安全释放',
      290
    );
  }

  if (levelId === 'C06') {
    const specs: ReadonlyArray<{ frac: number; label: string }> = [
      { frac: 0.08, label: '阶段 3/3 · 载入机器码，开始写入 MMIO 0xF00 翡翠外框与对角线 (8%)' },
      { frac: 0.16, label: '阶段 3/3 · pixel(x, y, c) 逐格点亮 16×16 显存外框 (16%)' },
      { frac: 0.25, label: '阶段 3/3 · 四条翡翠外边框与琥珀双对角线同步推进 (25%)' },
      { frac: 0.34, label: '阶段 3/3 · 实时执行 STR 写显存 0xF00+(y&15)*16+(x&15) (34%)' },
      { frac: 0.43, label: '阶段 3/3 · 持续绘制外框与双对角线对称交叉像素 (43%)' },
      { frac: 0.52, label: '阶段 3/3 · 半程完成 — 观察右侧 16×16 显存画面实时成形 (52%)' },
      { frac: 0.61, label: '阶段 3/3 · 推进后半程边框与对角线像素写入 (61%)' },
      { frac: 0.7, label: '阶段 3/3 · 翡翠四边与琥珀交叉线接近闭合 (70%)' },
      { frac: 0.79, label: '阶段 3/3 · 完成主循环大部分扫描，短路保护外框不被覆盖 (79%)' },
      { frac: 0.87, label: '阶段 3/3 · 翡翠外框与琥珀双对角线绘制收尾 (87%)' },
      { frac: 0.94, label: '阶段 3/3 · 跳出循环，准备点亮钢蓝中心 2×2 核心像素 (94%)' },
    ];
    const checkpoints: BurstCheckpoint[] = specs.map((s) => ({
      targetStep: Math.max(1, Math.floor(total * s.frac)),
      label: s.label,
      durationMs: 270,
    }));
    return finalizeBursts(
      checkpoints,
      total,
      '阶段 3/3 · 点亮钢蓝中心 2×2 核心并停机 HLT — 全栈像素绘图完成 (100%)',
      280
    );
  }

  // Default C01 / C02 / C03 / S-COMPILER: 11 crisp progressive bursts (~3.0s–3.1s total at 1x)
  const fracs = [0.08, 0.17, 0.26, 0.35, 0.45, 0.55, 0.65, 0.74, 0.83, 0.92];
  const levelVerb =
    levelId === 'C01'
      ? '表达式求值与乘除取模运算'
      : levelId === 'C02'
        ? 'if/else 分支与 while 辗转相除迭代'
        : levelId === 'C03'
          ? '局部数组栈槽读写与短路逻辑排序'
          : 'Mini-C 编译目标代码执行';

  const checkpoints: BurstCheckpoint[] = fracs.map((frac, idx) => {
    const pct = Math.round(frac * 100);
    const label =
      idx === 0
        ? `阶段 3/3 · 载入 CS-RISC-16 虚拟机，建立 main() 栈帧并读取输入 (${pct}%)`
        : idx < 5
          ? `阶段 3/3 · 推进${levelVerb} — 观测寄存器、FLAGS 与栈帧变化 (${pct}%)`
          : idx < 9
            ? `阶段 3/3 · 持续执行${levelVerb}，指令 PC 实时联动源码与汇编 (${pct}%)`
            : `阶段 3/3 · 收尾计算并写入 MMIO 0xE00 输出队列 (${pct}%)`;
    return {
      targetStep: Math.max(1, Math.floor(total * frac)),
      label,
      durationMs: levelId === 'C03' ? 280 : 275,
    };
  });

  return finalizeBursts(
    checkpoints,
    total,
    '阶段 3/3 · 执行至 HLT 停机并输出完整结果至 MMIO 控制台 (100%)',
    levelId === 'C03' ? 280 : 275
  );
}

/**
 * Pure builder producing a 3-phase human-paced real-engine Auto-Solve plan for C01..C06.
 */
export function buildCompilerAutoSolvePlan(levelId: CompilerLevelId): CompilerAutoSolvePlan {
  const level = getCompilerLevel(levelId);
  const source = level.referenceSource;
  const normalized = source.replace(/\r\n/g, '\n');
  const trimmedTrailingNewline = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
  const lines = trimmedTrailingNewline.split('\n');

  const compiled = compileMiniC(source);
  if (!compiled.ok || !compiled.ast || !compiled.assembled) {
    throw new Error(
      `Failed to build compiler auto-solve plan for ${levelId}: ${compiled.diagnostics
        .map((d) => d.message)
        .join('; ')}`
    );
  }

  const streamDurationMs = computePhase1StreamDurationMs(lines.length);
  const spotlights = selectAstSpotlights(levelId, compiled);
  const telemetry = analyzeRealExecution(compiled, level.defaultInputs);
  const executionBursts = buildExecutionBursts(levelId, telemetry);

  const spotlightMs = spotlights.reduce((acc, s) => acc + s.durationMs, 0);
  const executionMs = executionBursts.reduce((acc, b) => acc + b.durationMs, 0);

  return {
    levelId,
    source,
    lines,
    defaultInputs: level.defaultInputs,
    compiled,
    streamDurationMs,
    spotlights,
    executionBursts,
    totalInstructions: telemetry.totalInstructions,
    peakCallDepth: telemetry.peakCallDepth,
    totalDurationMs: streamDurationMs + spotlightMs + executionMs,
  };
}

/**
 * Converts a `CompilerAutoSolvePlan` into cancellable `AutoSolveStep[]` for `useAutoSolveRunner`.
 * Uses `runtime.streamLines`, `runtime.sleep`, and `runtime.waitWhilePaused` in every phase
 * so live `0.5x / 1x / 2x` speed switching and `Pause / Resume` take effect immediately.
 */
export function createCompilerAutoSolveSteps(
  plan: CompilerAutoSolvePlan,
  handlers: CompilerAutoSolveHandlers
): readonly AutoSolveStep[] {
  const steps: AutoSolveStep[] = [];

  // Phase 1: Smooth line-by-line typing of reference Mini-C source
  steps.push({
    label: `阶段 1/3 · 平滑编写 ${plan.levelId} 参考 Mini-C 源码（实时生成词法 Token 流）`,
    durationMs: plan.streamDurationMs,
    run: async (signal, runtime) => {
      if (runtime) {
        await runtime.waitWhilePaused();
        if (signal.aborted) return;
        await runtime.streamLines(plan.lines, plan.streamDurationMs, (text, activeLine) => {
          if (signal.aborted) return;
          handlers.onStreamUpdate(text, activeLine);
        });
        await runtime.waitWhilePaused();
      } else {
        await streamLines(
          plan.lines,
          plan.streamDurationMs,
          (text, activeLine) => {
            if (signal.aborted) return;
            handlers.onStreamUpdate(text, activeLine);
          },
          signal
        );
      }
      if (signal.aborted) return;
      handlers.onStreamComplete(plan.source);
    },
  });

  // Phase 2: Sequential AST spotlight tour demonstrating 4-panel synchronized highlighting
  for (const spotlight of plan.spotlights) {
    steps.push({
      label: `阶段 2/3 · ${spotlight.narration}`,
      durationMs: spotlight.durationMs,
      run: async (signal, runtime) => {
        if (runtime) {
          await runtime.waitWhilePaused();
        }
        if (signal.aborted) return;
        handlers.onSpotlightAstNode(spotlight);
        if (spotlight.durationMs > 0) {
          if (runtime) {
            await runtime.sleep(spotlight.durationMs);
          } else {
            await sleepAbortable(spotlight.durationMs, signal);
          }
        }
      },
    });
  }

  // Phase 3: Real CS-RISC-16 execution bursts animating call stack frames & MMIO framebuffer
  let liveMachine: MachineState | null = null;
  plan.executionBursts.forEach((burst, idx) => {
    steps.push({
      label: burst.label,
      durationMs: burst.durationMs,
      run: async (signal, runtime) => {
        if (runtime) {
          await runtime.waitWhilePaused();
        }
        if (signal.aborted || !plan.compiled.assembled) return;
        if (idx === 0 || liveMachine === null) {
          handlers.onClearSpotlight();
          liveMachine = createMachine(plan.compiled.assembled, {
            inputs: plan.defaultInputs,
          });
        }
        if (burst.runToHalt) {
          runMachine(liveMachine, MAX_DRY_RUN_STEPS);
        } else {
          for (let step = 0; step < burst.stepCount && !liveMachine.halted; step += 1) {
            stepInstruction(liveMachine);
          }
        }
        if (signal.aborted) return;
        handlers.onMachineUpdate(cloneMachineState(liveMachine));
        if (burst.durationMs > 0) {
          if (runtime) {
            await runtime.sleep(burst.durationMs);
          } else {
            await sleepAbortable(burst.durationMs, signal);
          }
        }
      },
    });
  });

  return steps;
}
