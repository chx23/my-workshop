/**
 * CS-RISC-16 Human-Paced Auto-Solve Plan Builder & Step Sequencer (`R01`..`R06`).
 *
 * Splits each level's canonical `referenceSource` into pedagogically narrated sections
 * for deliberate, readable `streamLines` playback (~170–220ms/line + 450ms reading dwell
 * between sections, ~4.5s–6.0s total at `1x`), followed by real assembly + CPU reset
 * (~900ms dwell) and animated micro-phase / instruction execution bursts (~3.6s–4.4s,
 * 13–16 visible beats at ~260–280ms each) so learners genuinely read the code and watch
 * Datapath SVG buses pulse, Registers & Z/C/N/V flags update, Call Stack frames push/pop
 * (`R04`/`R05`), and the 16×16 MMIO pixel framebuffer draw live (`R06`).
 *
 * Uses `runtime?.streamLines` / `runtime?.sleep` / `runtime?.waitWhilePaused` inside every
 * step so live `0.5x / 1x / 2x` speed switching and Pause/Resume take effect immediately
 * mid-step. Never bypasses `assemble()`, `createMachine()`, or `gradeRiscLevel()`.
 */

import {
  prefersReducedMotion,
  sleepAbortable,
  streamLines,
  type AutoSolveStep,
  type AutoSolveStepRuntime,
} from '../../../platform/autoSolve.ts';
import { assemble } from '../engine/assembler.ts';
import { getRiscLevel, type RiscLevelId } from './riscLevels.ts';
import {
  cloneMachineState,
  createMachine,
  runMachine,
  stepInstruction,
  stepPhase,
  type MachineState,
} from '../engine/machine.ts';

export type RiscGradedLevelId = Exclude<RiscLevelId, 'S-RISC'>;

export const RISC_GRADED_LEVEL_IDS: readonly RiscGradedLevelId[] = [
  'R01',
  'R02',
  'R03',
  'R04',
  'R05',
  'R06',
] as const;

export type RiscInspectorTabId = 'mmio' | 'stack' | 'memory';

export interface RiscCodeSection {
  readonly id: string;
  readonly label: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly lines: readonly string[];
  readonly streamDurationMs: number;
  readonly dwellMs: number;
  readonly durationMs: number;
}

export interface RiscPreviewConfig {
  readonly label: string;
  readonly mode: 'phase' | 'instruction';
  readonly stepsPerTick: number;
  readonly tickIntervalMs: number;
  readonly maxTicks: number;
  readonly totalBudgetMs: number;
  readonly preferredTab: RiscInspectorTabId;
  readonly finishWithRunAll: boolean;
}

export interface RiscAutoSolvePlan {
  readonly levelId: RiscLevelId;
  readonly referenceSource: string;
  readonly referenceLines: readonly string[];
  readonly sections: readonly RiscCodeSection[];
  readonly assembleLabel: string;
  readonly assembleDurationMs: number;
  readonly preview: RiscPreviewConfig;
  readonly estimatedStreamMs: number;
  readonly estimatedTotalMs: number;
}

interface SectionSplitBlueprint {
  readonly id: string;
  readonly label: string;
  readonly startAnchor?: string;
  readonly streamDurationMs: number;
  readonly dwellMs: number;
}

interface LevelBlueprint {
  readonly sections: readonly SectionSplitBlueprint[];
  readonly assembleLabel: string;
  readonly preview: RiscPreviewConfig;
}

const ASSEMBLE_DWELL_MS = 900;

const LEVEL_BLUEPRINTS: Readonly<Record<RiscLevelId, LevelBlueprint>> = {
  R01: {
    sections: [
      {
        id: 'r01-mask',
        label: '编写输入读取与低 4 位掩码提取（AND 0x000F）',
        streamDurationMs: 1500,
        dwellMs: 450,
      },
      {
        id: 'r01-sar',
        label: '编写算术右移 SAR（保留 bit 15 符号位）',
        startAnchor: 'SAR R0, R1, 2',
        streamDurationMs: 750,
        dwellMs: 450,
      },
      {
        id: 'r01-ror',
        label: '编写 16 位循环右移 ROR 与停机（HLT）',
        startAnchor: 'ROR R0, R1, 4',
        streamDurationMs: 1100,
        dwellMs: 250,
      },
    ],
    assembleLabel: '汇编机器码并加载默认输入 0x803A，复位处理器',
    preview: {
      label: '逐微拍执行掩码与 SAR/ROR 移位：观察数据通路脉动与 OutNum 输出',
      mode: 'phase',
      stepsPerTick: 2,
      tickIntervalMs: 280,
      maxTicks: 14,
      totalBudgetMs: 3920,
      preferredTab: 'mmio',
      finishWithRunAll: true,
    },
  },
  R02: {
    sections: [
      {
        id: 'r02-init',
        label: '读取元素个数 N 与初始最大值 max = arr[0]',
        streamDurationMs: 1140,
        dwellMs: 450,
      },
      {
        id: 'r02-loop',
        label: '编写核心循环：CMP 标志更新与有符号 JGE 跨越补码溢出',
        startAnchor: 'loop:',
        streamDurationMs: 2280,
        dwellMs: 450,
      },
      {
        id: 'r02-done',
        label: '输出有符号最大值并执行 HLT 停机',
        startAnchor: 'done:',
        streamDurationMs: 630,
        dwellMs: 250,
      },
    ],
    assembleLabel: '汇编机器码并加载极值测试序列 [-32768, 32767, -1]',
    preview: {
      label: '微拍执行有符号比较：观察 CMP 点亮溢出标志 V 与 JGE 正确分支',
      mode: 'phase',
      stepsPerTick: 5,
      tickIntervalMs: 280,
      maxTicks: 15,
      totalBudgetMs: 4200,
      preferredTab: 'mmio',
      finishWithRunAll: true,
    },
  },
  R03: {
    sections: [
      {
        id: 'r03-init',
        label: '初始化代码段：基址指针 R1 指向 0x600、长度 R2 与累加和 R0',
        streamDurationMs: 1360,
        dwellMs: 450,
      },
      {
        id: 'r03-loop',
        label: '编写核心循环：LDR 间接寻址遍历变长数组并递增指针',
        startAnchor: 'sum_loop:',
        streamDurationMs: 1700,
        dwellMs: 450,
      },
      {
        id: 'r03-done',
        label: 'STR 间接写回 Mem[0x620]、OUT 输出并声明 .data 示例数组',
        startAnchor: 'sum_done:',
        streamDurationMs: 1440,
        dwellMs: 250,
      },
    ],
    assembleLabel: '汇编 .text/.data 分段并加载 0x600 示例数组',
    preview: {
      label: '步进遍历数组：观察 Data 内存区高亮、R1 指针推进与累加和 R0',
      mode: 'instruction',
      stepsPerTick: 4,
      tickIntervalMs: 280,
      maxTicks: 13,
      totalBudgetMs: 3640,
      preferredTab: 'mmio',
      finishWithRunAll: true,
    },
  },
  R04: {
    sections: [
      {
        id: 'r04-init',
        label: '初始化主程序 Callee-saved 累加器 R4 与输入计数 R5',
        streamDurationMs: 850,
        dwellMs: 450,
      },
      {
        id: 'r04-call-loop',
        label: '编写调用循环：实参 PUSH 压栈、CALL square、清栈与输出停机',
        startAnchor: 'read_loop:',
        streamDurationMs: 2400,
        dwellMs: 450,
      },
      {
        id: 'r04-subroutine',
        label: '编写遵循 ABI 的 square(x) 子程序与 FP 栈帧序言/尾声',
        startAnchor: '; square(x):',
        streamDurationMs: 1450,
        dwellMs: 250,
      },
    ],
    assembleLabel: '汇编主程序与 square(x) 子程序，复位硬件栈 SP=0xDFF',
    preview: {
      label: '步进调用子程序：观察右侧调用栈帧实时压栈弹出与 SP 平衡回收',
      mode: 'instruction',
      stepsPerTick: 4,
      tickIntervalMs: 280,
      maxTicks: 14,
      totalBudgetMs: 3920,
      preferredTab: 'stack',
      finishWithRunAll: true,
    },
  },
  R05: {
    sections: [
      {
        id: 'r05-main',
        label: '编写主程序：读取 n、压栈调用 fact(n)、清栈输出并停机',
        streamDurationMs: 1500,
        dwellMs: 450,
      },
      {
        id: 'r05-base',
        label: '编写递归入口：建立 FP 栈帧链并处理基例 n ≤ 0 返回 1',
        startAnchor: '; fact(n):',
        streamDurationMs: 1500,
        dwellMs: 450,
      },
      {
        id: 'r05-recurse',
        label: '编写递归展开 fact(n-1)、从 [FP+2] 恢复本层 n 并回溯相乘',
        startAnchor: 'fact_rec:',
        streamDurationMs: 1800,
        dwellMs: 250,
      },
    ],
    assembleLabel: '汇编递归阶乘程序并加载 n = 5，准备观测多层栈帧',
    preview: {
      label: '步进执行递归 fact(5)：观察 6 层 FP 栈帧逐层嵌套压栈与回溯计算',
      mode: 'instruction',
      stepsPerTick: 6,
      tickIntervalMs: 270,
      maxTicks: 16,
      totalBudgetMs: 4320,
      preferredTab: 'stack',
      finishWithRunAll: true,
    },
  },
  R06: {
    sections: [
      {
        id: 'r06-init',
        label: '读取颜色号 c 并初始化 0xF00 显存基址与行循环边界',
        streamDurationMs: 1750,
        dwellMs: 450,
      },
      {
        id: 'r06-loop',
        label: '编写逐行显存绘制循环：SHL 算行首地址并 STR 写入双对角线像素',
        startAnchor: 'row_loop:',
        streamDurationMs: 2400,
        dwellMs: 450,
      },
      {
        id: 'r06-done',
        label: '绘制 16×16 双对角线 X 完毕并停机',
        startAnchor: 'draw_done:',
        streamDurationMs: 400,
        dwellMs: 250,
      },
    ],
    assembleLabel: '汇编 MMIO 显存绘图程序并加载翡翠色号 c = 3',
    preview: {
      label: '步进写入 MMIO 显存：观察总线脉冲与右侧 16×16 像素屏逐格绘出 X 图案',
      mode: 'instruction',
      stepsPerTick: 12,
      tickIntervalMs: 260,
      maxTicks: 15,
      totalBudgetMs: 3900,
      preferredTab: 'mmio',
      finishWithRunAll: true,
    },
  },
  'S-RISC': {
    sections: [
      {
        id: 's-risc-demo',
        label: '载入 CS-RISC-16 沙盒示例程序',
        streamDurationMs: 2400,
        dwellMs: 300,
      },
    ],
    assembleLabel: '汇编沙盒示例并复位处理器',
    preview: {
      label: '运行沙盒示例程序预览',
      mode: 'instruction',
      stepsPerTick: 8,
      tickIntervalMs: 260,
      maxTicks: 12,
      totalBudgetMs: 3120,
      preferredTab: 'mmio',
      finishWithRunAll: true,
    },
  },
};

function sliceSectionsFromSource(
  lines: readonly string[],
  blueprints: readonly SectionSplitBlueprint[]
): readonly RiscCodeSection[] {
  if (lines.length === 0) {
    return [];
  }

  const startIndices: number[] = [0];
  for (let i = 1; i < blueprints.length; i += 1) {
    const anchor = blueprints[i].startAnchor;
    const prevStart = startIndices[i - 1];
    let found = -1;
    if (anchor) {
      for (let lineIdx = prevStart + 1; lineIdx < lines.length; lineIdx += 1) {
        if (lines[lineIdx].trimStart().startsWith(anchor)) {
          found = lineIdx;
          break;
        }
      }
    }
    if (found === -1) {
      const remainingSections = blueprints.length - i;
      const remainingLines = Math.max(1, lines.length - prevStart - 1);
      found = Math.min(
        lines.length - 1,
        prevStart + Math.max(1, Math.floor(remainingLines / (remainingSections + 1)))
      );
    }
    startIndices.push(found);
  }

  const sections: RiscCodeSection[] = [];
  for (let i = 0; i < blueprints.length; i += 1) {
    const startIdx = startIndices[i];
    const endExclusive = i + 1 < blueprints.length ? startIndices[i + 1] : lines.length;
    if (endExclusive <= startIdx) {
      continue;
    }
    const sectionLines = lines.slice(startIdx, endExclusive);
    const streamDurationMs = blueprints[i].streamDurationMs;
    const dwellMs = blueprints[i].dwellMs;
    sections.push({
      id: blueprints[i].id,
      label: blueprints[i].label,
      startLine: startIdx + 1,
      endLine: endExclusive,
      lines: sectionLines,
      streamDurationMs,
      dwellMs,
      durationMs: streamDurationMs + dwellMs,
    });
  }
  return sections;
}

/**
 * Pure builder producing a deterministic, narrated Auto-Solve plan for any CS-RISC-16 level.
 */
export function buildRiscAutoSolvePlan(levelId: RiscLevelId): RiscAutoSolvePlan {
  const level = getRiscLevel(levelId);
  const blueprint = LEVEL_BLUEPRINTS[level.id] ?? LEVEL_BLUEPRINTS.R01;
  const normalizedSource = level.referenceSource.replace(/\r\n/g, '\n');
  const referenceLines = normalizedSource.split('\n');
  const sections = sliceSectionsFromSource(referenceLines, blueprint.sections);
  const estimatedStreamMs = sections.reduce((acc, s) => acc + s.durationMs, 0);
  const assembleDurationMs = ASSEMBLE_DWELL_MS;
  const estimatedTotalMs = estimatedStreamMs + assembleDurationMs + blueprint.preview.totalBudgetMs;

  return {
    levelId: level.id,
    referenceSource: normalizedSource,
    referenceLines,
    sections,
    assembleLabel: blueprint.assembleLabel,
    assembleDurationMs,
    preview: blueprint.preview,
    estimatedStreamMs,
    estimatedTotalMs,
  };
}

export interface RiscAutoSolveCallbacks {
  readonly onStreamCode: (source: string, activeLine: number) => void;
  readonly onAssembleReady: (
    source: string,
    machine: MachineState,
    preferredTab: RiscInspectorTabId,
    defaultInputsText: string
  ) => void;
  readonly onMachineFrame: (machine: MachineState) => void;
  readonly onReadyToSubmit: (source: string, finalMachine: MachineState) => void;
}

export interface RiscAutoSolveStepOptions {
  /** Optional timing scale (default 1; useful in unit tests for rapid deterministic runs). */
  readonly timeScale?: number;
}

async function sleepWithRuntime(
  ms: number,
  signal: AbortSignal,
  runtime?: AutoSolveStepRuntime
): Promise<void> {
  if (signal.aborted) return;
  if (runtime) {
    await runtime.waitWhilePaused();
    if (signal.aborted) return;
    if (ms > 0) {
      await runtime.sleep(ms);
    }
    return;
  }
  if (ms > 0) {
    await sleepAbortable(ms, signal);
  }
}

async function streamWithRuntime(
  lines: readonly string[],
  durationMs: number,
  onUpdate: (text: string, activeLine: number) => void,
  signal: AbortSignal,
  runtime?: AutoSolveStepRuntime
): Promise<void> {
  if (signal.aborted) return;
  if (runtime) {
    await runtime.waitWhilePaused();
    if (signal.aborted) return;
    await runtime.streamLines(lines, durationMs, onUpdate);
    return;
  }
  await streamLines(lines, durationMs, onUpdate, signal);
}

/**
 * Converts a `RiscAutoSolvePlan` into cancellable, speed-aware, pause-aware `AutoSolveStep[]`
 * compatible with `runAutoSolveSequence` and `useAutoSolveRunner`.
 */
export function createRiscAutoSolveSteps(
  plan: RiscAutoSolvePlan,
  callbacks: RiscAutoSolveCallbacks,
  options?: RiscAutoSolveStepOptions
): readonly AutoSolveStep[] {
  const level = getRiscLevel(plan.levelId);
  const rawScale = options?.timeScale ?? 1;
  const timeScale = Number.isFinite(rawScale) ? Math.max(0, rawScale) : 1;
  const scaleMs = (ms: number) => Math.round(ms * timeScale);

  const steps: AutoSolveStep[] = [];
  const accumulatedPrefix: string[] = [];

  // Phase 1: Narrated section-by-section smooth code streaming + reading dwell
  for (const section of plan.sections) {
    const prefixSnapshot = accumulatedPrefix.slice();
    const sectionLines = section.lines;
    const streamDurationMs = scaleMs(section.streamDurationMs);
    const dwellDurationMs = scaleMs(section.dwellMs);
    const stepDurationMs = streamDurationMs + dwellDurationMs;

    steps.push({
      label: section.label,
      durationMs: stepDurationMs,
      run: async (signal, runtime) => {
        if (signal.aborted) return;
        await streamWithRuntime(
          sectionLines,
          streamDurationMs,
          (partialText, localActiveLine) => {
            if (signal.aborted) return;
            const combined =
              prefixSnapshot.length > 0
                ? `${prefixSnapshot.join('\n')}\n${partialText}`
                : partialText;
            callbacks.onStreamCode(combined, prefixSnapshot.length + localActiveLine);
          },
          signal,
          runtime
        );
        if (signal.aborted) return;
        if (dwellDurationMs > 0) {
          await sleepWithRuntime(dwellDurationMs, signal, runtime);
        }
      },
    });

    accumulatedPrefix.push(...sectionLines);
  }

  // Mutable simulation machine shared between Assemble and Execution Preview steps
  let simMachine: MachineState | null = null;
  const defaultInputsText = level.defaultInputs.join(', ');
  const assembleDurationMs = scaleMs(plan.assembleDurationMs);

  // Phase 2: Real assembly & processor reset dwell
  steps.push({
    label: plan.assembleLabel,
    durationMs: assembleDurationMs,
    run: async (signal, runtime) => {
      if (signal.aborted) return;
      if (runtime) {
        await runtime.waitWhilePaused();
        if (signal.aborted) return;
      }
      const assembled = assemble(plan.referenceSource);
      simMachine = assembled.ok
        ? createMachine(assembled, {
            inputs: level.defaultInputs,
            initialMemory: level.defaultMemory,
          })
        : createMachine([], { inputs: level.defaultInputs });
      callbacks.onAssembleReady(
        plan.referenceSource,
        cloneMachineState(simMachine),
        plan.preview.preferredTab,
        defaultInputsText
      );
      if (assembleDurationMs > 0 && !signal.aborted) {
        await sleepWithRuntime(assembleDurationMs, signal, runtime);
      }
    },
  });

  // Phase 3: Real animated execution bursts (Datapath buses, Registers/FLAGS, Stack, MMIO Framebuffer)
  const previewBudgetMs = scaleMs(plan.preview.totalBudgetMs);
  steps.push({
    label: plan.preview.label,
    durationMs: previewBudgetMs,
    run: async (signal, runtime) => {
      if (signal.aborted) return;
      if (runtime) {
        await runtime.waitWhilePaused();
        if (signal.aborted) return;
      }
      if (!simMachine) {
        const assembled = assemble(plan.referenceSource);
        simMachine = assembled.ok
          ? createMachine(assembled, {
              inputs: level.defaultInputs,
              initialMemory: level.defaultMemory,
            })
          : createMachine([], { inputs: level.defaultInputs });
      }

      const reduced = prefersReducedMotion();
      const effectiveTicks = reduced ? Math.min(5, plan.preview.maxTicks) : plan.preview.maxTicks;
      const effectiveStepsPerTick = reduced
        ? Math.max(
            plan.preview.stepsPerTick,
            Math.ceil((plan.preview.maxTicks * plan.preview.stepsPerTick) / Math.max(1, effectiveTicks))
          )
        : plan.preview.stepsPerTick;
      const effectiveIntervalMs = reduced
        ? Math.min(20, scaleMs(plan.preview.tickIntervalMs))
        : scaleMs(plan.preview.tickIntervalMs);

      for (let tick = 0; tick < effectiveTicks; tick += 1) {
        if (runtime) {
          await runtime.waitWhilePaused();
        }
        if (signal.aborted || simMachine.halted) {
          break;
        }
        for (let s = 0; s < effectiveStepsPerTick; s += 1) {
          if (simMachine.halted) break;
          if (plan.preview.mode === 'phase') {
            stepPhase(simMachine);
          } else {
            stepInstruction(simMachine);
          }
        }
        if (signal.aborted) {
          return;
        }
        callbacks.onMachineFrame(cloneMachineState(simMachine));
        if (effectiveIntervalMs > 0) {
          await sleepWithRuntime(effectiveIntervalMs, signal, runtime);
        }
      }

      if (signal.aborted) {
        return;
      }

      if (!simMachine.halted && plan.preview.finishWithRunAll) {
        if (runtime) {
          await runtime.waitWhilePaused();
          if (signal.aborted) return;
        }
        runMachine(simMachine, 50000);
        if (signal.aborted) {
          return;
        }
        callbacks.onMachineFrame(cloneMachineState(simMachine));
      }

      if (!signal.aborted) {
        callbacks.onReadyToSubmit(plan.referenceSource, cloneMachineState(simMachine));
      }
    },
  });

  return steps;
}
