/**
 * Pure 3-Phase Smooth Auto-Solve Plan Builder for Mini-C Compiler Workbench (C01..C06).
 *
 * Strictly real-engine driven (ZERO fake states or AST interpreter shortcuts):
 * - Phase 1 (~1.5s): Smooth `streamLines` typing of `level.referenceSource` into Stage 1 editor.
 * - Phase 2 (~1.1s): Compile via real `compileMiniC()` and spotlight up to 3 pedagogically rich
 *   AST nodes (~360ms each) demonstrating 4-panel synchronized highlighting
 *   (Source <-> Tokens <-> AST <-> Generated CS-RISC-16 Assembly).
 * - Phase 3 (~1.1s): Load compiled CS-RISC-16 machine code and step animated instruction bursts
 *   so Live Call Stack Frames (C04 ref pointers, C05 recursion depth) and C06 16x16 MMIO Pixel
 *   Screen animate live.
 */

import { streamLines, type AutoSolveStep } from '../../platform/autoSolve.ts';
import {
  cloneMachineState,
  createMachine,
  runMachine,
  stepInstruction,
  type MachineState,
} from '../risc/machine.ts';
import { getCompilerLevel, type CompilerLevelId } from './levels.ts';
import type { AstNode, BinaryExprNode, CallExprNode, FnDeclNode, ParamNode, UnaryExprNode } from './parser.ts';
import {
  compileMiniC,
  findSourceMapForAstNode,
  walkAst,
  type CompileResult,
} from './pipeline.ts';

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

const PHASE1_STREAM_MS = 1500;
const SPOTLIGHT_DURATION_MS = 360;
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

interface DryRunTelemetry {
  readonly totalInstructions: number;
  readonly peakCallDepth: number;
  readonly swapInspectStep: number | null;
  readonly addToInspectStep: number | null;
  readonly midRecursionStep: number | null;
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
      swapInspectStep: null,
      addToInspectStep: null,
      midRecursionStep: null,
      peakRecursionStep: null,
    };
  }

  const machine = createMachine(compiled.assembled, { inputs });
  let swapEnterStep: number | null = null;
  let swapInspectStep: number | null = null;
  let addToEnterStep: number | null = null;
  let addToInspectStep: number | null = null;
  let midRecursionStep: number | null = null;
  let peakDepth = 0;
  let peakRecursionStep: number | null = null;

  for (let i = 0; i < MAX_DRY_RUN_STEPS && !machine.halted; i += 1) {
    stepInstruction(machine);
    const stepNum = machine.instructionCount;
    const topFrame = machine.callFrames[0];

    if (machine.callFrames.length > peakDepth) {
      peakDepth = machine.callFrames.length;
      peakRecursionStep = stepNum;
    }

    if (midRecursionStep === null && machine.callFrames.length >= 3) {
      midRecursionStep = stepNum;
    }

    if (topFrame?.functionName === 'swap' && topFrame.hasFramePointer) {
      if (swapEnterStep === null) {
        swapEnterStep = stepNum;
      }
      if (swapInspectStep === null && stepNum >= swapEnterStep + 2) {
        swapInspectStep = stepNum;
      }
    }

    if (topFrame?.functionName === 'addTo' && topFrame.hasFramePointer) {
      if (addToEnterStep === null) {
        addToEnterStep = stepNum;
      }
      if (addToInspectStep === null && stepNum >= addToEnterStep + 1) {
        addToInspectStep = stepNum;
      }
    }
  }

  return {
    totalInstructions: machine.instructionCount,
    peakCallDepth: Math.max(peakDepth, machine.stats.maxCallDepth),
    swapInspectStep: swapInspectStep ?? swapEnterStep,
    addToInspectStep: addToInspectStep ?? addToEnterStep,
    midRecursionStep,
    peakRecursionStep,
  };
}

function buildExecutionBursts(
  levelId: CompilerLevelId,
  telemetry: DryRunTelemetry
): readonly CompilerExecutionBurst[] {
  const total = Math.max(1, telemetry.totalInstructions);

  if (levelId === 'C04') {
    const bursts: CompilerExecutionBurst[] = [];
    let cursor = 0;

    if (telemetry.swapInspectStep !== null && telemetry.swapInspectStep > cursor) {
      bursts.push({
        label: '阶段 3/3 · 单步进入 swap(&a, &b) — 观察调用栈帧中 ref x→0x... 地址指针',
        stepCount: telemetry.swapInspectStep - cursor,
        runToHalt: false,
        durationMs: 400,
      });
      cursor = telemetry.swapInspectStep;
    }

    if (telemetry.addToInspectStep !== null && telemetry.addToInspectStep > cursor) {
      bursts.push({
        label: '阶段 3/3 · 进入 addTo(&a, delta) — 经由引用地址原地修改 main 栈槽',
        stepCount: telemetry.addToInspectStep - cursor,
        runToHalt: false,
        durationMs: 360,
      });
      cursor = telemetry.addToInspectStep;
    }

    bursts.push({
      label: '阶段 3/3 · 完成执行并经 MMIO 0xE00 输出修改后的 [a, b]',
      stepCount: Math.max(1, total - cursor),
      runToHalt: true,
      durationMs: 340,
    });
    return bursts;
  }

  if (levelId === 'C05') {
    const bursts: CompilerExecutionBurst[] = [];
    let cursor = 0;

    if (telemetry.midRecursionStep !== null && telemetry.midRecursionStep > cursor) {
      bursts.push({
        label: '阶段 3/3 · 递归调用展开 — 观察硬件栈沿 FP 链逐层压入 fact() 栈帧',
        stepCount: telemetry.midRecursionStep - cursor,
        runToHalt: false,
        durationMs: 360,
      });
      cursor = telemetry.midRecursionStep;
    }

    if (telemetry.peakRecursionStep !== null && telemetry.peakRecursionStep > cursor) {
      bursts.push({
        label: `阶段 3/3 · 触达递归峰值深度 ${telemetry.peakCallDepth} 层 — 每层保留独立参数 n 与返回地址 RA`,
        stepCount: telemetry.peakRecursionStep - cursor,
        runToHalt: false,
        durationMs: 400,
      });
      cursor = telemetry.peakRecursionStep;
    }

    bursts.push({
      label: '阶段 3/3 · 逐层返回归约并释放栈帧，输出最终阶乘结果',
      stepCount: Math.max(1, total - cursor),
      runToHalt: true,
      durationMs: 340,
    });
    return bursts;
  }

  if (levelId === 'C06') {
    const checkpoints = [0.2, 0.42, 0.65, 0.86];
    const labels = [
      '阶段 3/3 · 载入 CS-RISC 机器码，逐格写入 MMIO 0xF00 翡翠边框与对角线 (20%)',
      '阶段 3/3 · 持续执行 pixel(x, y, c) — 16×16 显存画面实时绘制中 (42%)',
      '阶段 3/3 · 继续扫描边框与琥珀双对角线像素 (65%)',
      '阶段 3/3 · 完成外框与对角线，准备写入钢蓝中心 2×2 核心 (86%)',
    ];
    const bursts: CompilerExecutionBurst[] = [];
    let cursor = 0;
    for (let idx = 0; idx < checkpoints.length; idx += 1) {
      const target = Math.max(cursor + 1, Math.floor(total * checkpoints[idx]));
      if (target < total) {
        bursts.push({
          label: labels[idx],
          stepCount: target - cursor,
          runToHalt: false,
          durationMs: 220,
        });
        cursor = target;
      }
    }
    bursts.push({
      label: '阶段 3/3 · 点亮钢蓝中心 2×2 核心并停机 HLT — 全栈像素绘图完成',
      stepCount: Math.max(1, total - cursor),
      runToHalt: true,
      durationMs: 240,
    });
    return bursts;
  }

  // Default C01 / C02 / C03 / S-COMPILER: 3 clean progressive bursts
  const t1 = Math.max(1, Math.floor(total * 0.35));
  const t2 = Math.max(t1 + 1, Math.floor(total * 0.72));
  const bursts: CompilerExecutionBurst[] = [];
  let cursor = 0;

  if (t1 < total) {
    bursts.push({
      label: '阶段 3/3 · 载入 CS-RISC-16 虚拟机并进入 main() 栈帧读取输入',
      stepCount: t1 - cursor,
      runToHalt: false,
      durationMs: 360,
    });
    cursor = t1;
  }
  if (t2 < total) {
    bursts.push({
      label: '阶段 3/3 · 推进核心指令执行，实时观测寄存器、标志位与局部变量更新',
      stepCount: t2 - cursor,
      runToHalt: false,
      durationMs: 360,
    });
    cursor = t2;
  }
  bursts.push({
    label: '阶段 3/3 · 执行至 HLT 停机并输出完整结果至 MMIO 控制台',
    stepCount: Math.max(1, total - cursor),
    runToHalt: true,
    durationMs: 360,
  });
  return bursts;
}

/**
 * Pure builder producing a 3-phase real-engine Auto-Solve plan for any Mini-C level (C01..C06).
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
    streamDurationMs: PHASE1_STREAM_MS,
    spotlights,
    executionBursts,
    totalInstructions: telemetry.totalInstructions,
    peakCallDepth: telemetry.peakCallDepth,
    totalDurationMs: PHASE1_STREAM_MS + spotlightMs + executionMs,
  };
}

/**
 * Converts a `CompilerAutoSolvePlan` into cancellable `AutoSolveStep[]` for `useAutoSolveRunner`.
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
    run: async (signal) => {
      await streamLines(
        plan.lines,
        plan.streamDurationMs,
        (text, activeLine) => {
          if (signal.aborted) return;
          handlers.onStreamUpdate(text, activeLine);
        },
        signal
      );
      if (signal.aborted) return;
      handlers.onStreamComplete(plan.source);
    },
  });

  // Phase 2: Sequential AST spotlight tour demonstrating 4-panel synchronized highlighting
  for (const spotlight of plan.spotlights) {
    steps.push({
      label: `阶段 2/3 · ${spotlight.narration}`,
      durationMs: spotlight.durationMs,
      run: (signal) => {
        if (signal.aborted) return;
        handlers.onSpotlightAstNode(spotlight);
      },
    });
  }

  // Phase 3: Real CS-RISC-16 execution bursts animating call stack frames & MMIO framebuffer
  let liveMachine: MachineState | null = null;
  plan.executionBursts.forEach((burst, idx) => {
    steps.push({
      label: burst.label,
      durationMs: burst.durationMs,
      run: (signal) => {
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
      },
    });
  });

  return steps;
}
