import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FastForward,
  FileCode2,
  Pause,
  Play,
  RotateCcw,
  StepForward,
} from 'lucide-react';
import { useAutoSolveRunner } from '../../../platform/autoSolve.ts';
import { CourseContrastCard } from '../../../platform/components/CourseContrastCard.tsx';
import {
  LessonActionHeader,
  type SubmissionBannerState,
} from '../../../platform/components/LessonActionHeader.tsx';
import { LessonRail } from '../../../platform/components/LessonRail.tsx';
import { WorkbenchLayout } from '../../../platform/components/WorkbenchLayout.tsx';
import type { CompletionOrigin, TrackWorkbenchProps } from '../../../platform/contracts.ts';
import { assemble } from '../../../worlds/cpu/engine/assembler.ts';
import {
  buildRiscAutoSolvePlan,
  createRiscAutoSolveSteps,
  type RiscInspectorTabId,
} from '../../../worlds/cpu/levels/riscAutoSolvePlan.ts';
import {
  formatHex12,
  formatHex16,
  formatInstruction,
  MEM_MAP,
  PALETTE_16,
  PALETTE_16_NAMES,
  REG,
  REG_NAMES,
  toI16,
  toU16,
  type RegId,
} from '../../../worlds/cpu/engine/isa.ts';
import {
  getRiscLevel,
  gradeRiscLevel,
  parseRiscDraft,
  resolveRiscDraftOrigin,
  type RiscDraftPayload,
  type RiscGradeResult,
} from '../../../worlds/cpu/levels/riscLevels.ts';
import {
  cloneMachineState,
  createMachine,
  readMemoryWord,
  runMachine,
  stepInstruction,
  stepPhase,
  type MachineState,
} from '../../../worlds/cpu/engine/machine.ts';
import { DatapathDiagram } from './DatapathDiagram.tsx';
import './risc.css';

type MemoryTab = 'code' | 'data' | 'stack';
type DetailTabId = 'mission' | 'contrast' | 'hints';

function draftKey(lessonId: string): string {
  return `risc:${lessonId}`;
}

function parseInputQueue(raw: string): number[] {
  const tokens = raw
    .split(/[\s,，]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const out: number[] = [];
  for (const tok of tokens) {
    let val: number;
    if (/^[+-]?0x[0-9a-f]+$/i.test(tok)) {
      val = Number.parseInt(tok, 16);
    } else if (/^[+-]?0b[01]+$/i.test(tok)) {
      val = Number.parseInt(tok.replace(/^([+-]?)0b/i, '$1'), 2);
    } else {
      val = Number.parseInt(tok, 10);
    }
    if (Number.isFinite(val)) {
      out.push(toU16(val));
    }
  }
  return out;
}

function formatRegValue(val: number, reg: RegId, signedView: boolean): string {
  if (reg === REG.SP || reg === REG.FP || reg === REG.PC) {
    return formatHex12(val);
  }
  if (signedView) {
    return `${toI16(val)} (${formatHex16(val)})`;
  }
  return `${formatHex16(val)} (${val & 0xffff})`;
}

export function RiscWorkbench({
  lessons,
  activeLessonId,
  onSelectLesson,
  unlockMode,
  theme,
  completions,
  onCompleteLesson,
  getDraft,
  onSaveDraft,
  onNavigateStage,
}: TrackWorkbenchProps) {
  const activeLesson = lessons.find((item) => item.id === activeLessonId) ?? lessons[0];
  const level = useMemo(() => getRiscLevel(activeLesson?.id ?? 'R01'), [activeLesson?.id]);

  const autoSolve = useAutoSolveRunner([level.id]);

  const loadInitialDraft = useCallback(
    (lessonId: string): RiscDraftPayload => {
      const parsed = parseRiscDraft(getDraft(draftKey(lessonId)));
      if (parsed) {
        return parsed;
      }
      return {
        source: getRiscLevel(lessonId).starterSource,
        loadedFromDemo: false,
        solvedBy: 'user',
      };
    },
    [getDraft]
  );

  const initialDraft = useMemo(() => loadInitialDraft(level.id), [loadInitialDraft, level.id]);

  const [source, setSource] = useState<string>(() => initialDraft.source);
  const [inputText, setInputText] = useState<string>(() => level.defaultInputs.join(', '));
  const [solvedBy, setSolvedBy] = useState<CompletionOrigin>(() =>
    resolveRiscDraftOrigin(initialDraft)
  );
  const [streamingLine, setStreamingLine] = useState<number | null>(null);
  const [revealedHints, setRevealedHints] = useState<number>(0);
  const [signedView, setSignedView] = useState<boolean>(false);
  const [detailTab, setDetailTab] = useState<DetailTabId>('mission');
  const [inspectorTab, setInspectorTab] = useState<RiscInspectorTabId>(
    level.id === 'R05' || level.id === 'R04' ? 'stack' : 'mmio'
  );
  const [memoryTab, setMemoryTab] = useState<MemoryTab>('code');
  const [breakpoints, setBreakpoints] = useState<ReadonlySet<number>>(() => new Set());
  const [gradeResult, setGradeResult] = useState<RiscGradeResult | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [hoveredPixel, setHoveredPixel] = useState<{ x: number; y: number; color: number } | null>(
    null
  );

  const assembled = useMemo(() => assemble(source), [source]);

  const buildFreshMachine = useCallback(
    (src: string, rawInputs: string): MachineState => {
      const res = assemble(src);
      const inputs = parseInputQueue(rawInputs);
      if (!res.ok) {
        return createMachine([], { inputs });
      }
      return createMachine(res, { inputs, initialMemory: level.defaultMemory });
    },
    [level.defaultMemory]
  );

  const [machine, setMachine] = useState<MachineState>(() =>
    buildFreshMachine(initialDraft.source, level.defaultInputs.join(', '))
  );
  const [machineDirty, setMachineDirty] = useState<boolean>(false);
  const fbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const editorBodyRef = useRef<HTMLDivElement | null>(null);

  // Sync state when activeLessonId changes (useAutoSolveRunner auto-aborts via [level.id])
  const prevLessonIdRef = useRef<string>(level.id);
  useEffect(() => {
    if (prevLessonIdRef.current === level.id) return;
    prevLessonIdRef.current = level.id;
    const nextDraft = loadInitialDraft(level.id);
    const nextInputs = level.defaultInputs.join(', ');
    setSource(nextDraft.source);
    setInputText(nextInputs);
    setSolvedBy(resolveRiscDraftOrigin(nextDraft));
    setStreamingLine(null);
    setRevealedHints(0);
    setDetailTab('mission');
    setGradeResult(null);
    setBreakpoints(new Set());
    setIsPlaying(false);
    setInspectorTab(level.id === 'R05' || level.id === 'R04' ? 'stack' : 'mmio');
    setMachineDirty(false);
    setMachine(buildFreshMachine(nextDraft.source, nextInputs));
  }, [level, loadInitialDraft, buildFreshMachine]);

  // Clear streaming indicator if auto-solve is no longer running
  useEffect(() => {
    if (autoSolve.status !== 'running' && streamingLine !== null) {
      setStreamingLine(null);
    }
  }, [autoSolve.status, streamingLine]);

  // Keep streaming active line scrolled comfortably in view
  useEffect(() => {
    if (streamingLine === null) return;
    const container = editorBodyRef.current;
    if (!container) return;
    const lineBottom = 10 + streamingLine * 22;
    const visibleBottom = container.scrollTop + container.clientHeight - 36;
    if (lineBottom > visibleBottom) {
      container.scrollTop = Math.max(0, lineBottom - container.clientHeight + 56);
    } else if (streamingLine <= 2 && container.scrollTop > 0) {
      container.scrollTop = 0;
    }
  }, [streamingLine]);

  // Draw 16x16 MMIO Framebuffer onto canvas (internal 224x224 = 16*14 px buffer, crisp 176x176 CSS display)
  useEffect(() => {
    const canvas = fbCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const scale = 14; // 16 * 14 = 224px backing store
    for (let y = 0; y < MEM_MAP.FB_HEIGHT; y += 1) {
      for (let x = 0; x < MEM_MAP.FB_WIDTH; x += 1) {
        const colorIdx = machine.framebuffer[y * 16 + x] & 0xf;
        ctx.fillStyle = PALETTE_16[colorIdx];
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
    // Subtle pixel grid overlay driven by DESIGN.md --grid-dot token
    const gridToken = getComputedStyle(canvas).getPropertyValue('--grid-dot').trim();
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = gridToken || 'currentColor';
    ctx.lineWidth = 1;
    for (let i = 1; i < 16; i += 1) {
      ctx.beginPath();
      ctx.moveTo(i * scale + 0.5, 0);
      ctx.lineTo(i * scale + 0.5, 16 * scale);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * scale + 0.5);
      ctx.lineTo(16 * scale, i * scale + 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }, [machine, inspectorTab, theme]);

  // Stop playback cleanly if machine halts or pauses at a breakpoint
  useEffect(() => {
    if (isPlaying && (machine.halted || machine.pausedAtBreakpoint)) {
      setIsPlaying(false);
    }
  }, [isPlaying, machine.halted, machine.pausedAtBreakpoint]);

  // Auto-playback timer (phase-by-phase animation)
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setMachine((prev) => {
        if (prev.halted || prev.pausedAtBreakpoint) {
          return prev;
        }
        const next = cloneMachineState(prev);
        stepPhase(next);
        if (!next.halted && next.phase === 'FETCH' && breakpoints.has(next.pc)) {
          next.pausedAtBreakpoint = true;
        }
        return next;
      });
    }, 140);
    return () => window.clearInterval(timer);
  }, [isPlaying, breakpoints]);

  const cancelRunningAutoSolve = useCallback(() => {
    if (autoSolve.status === 'running') {
      autoSolve.cancel();
      setStreamingLine(null);
      if (source.trim().length > 0) {
        onSaveDraft(draftKey(level.id), {
          source,
          loadedFromDemo: false,
          solvedBy: 'auto',
        } satisfies RiscDraftPayload);
      }
    }
  }, [autoSolve, level.id, onSaveDraft, source]);

  const handleSourceChange = (next: string) => {
    autoSolve.markManualEdit();
    setStreamingLine(null);
    setSource(next);
    setSolvedBy('user');
    setGradeResult(null);
    setIsPlaying(false);
    setMachineDirty(true);
    onSaveDraft(draftKey(level.id), {
      source: next,
      loadedFromDemo: false,
      solvedBy: 'user',
    } satisfies RiscDraftPayload);
  };

  const ensureReadyMachine = useCallback(
    (current: MachineState): MachineState | null => {
      if (!assembled.ok) return null;
      if (machineDirty) {
        setMachineDirty(false);
        return buildFreshMachine(source, inputText);
      }
      return cloneMachineState(current);
    },
    [assembled.ok, machineDirty, buildFreshMachine, source, inputText]
  );

  // Header Reset: restores the lesson's clean starter state and cancels any Auto-Solve
  const handleResetLesson = () => {
    autoSolve.reset();
    setStreamingLine(null);
    setIsPlaying(false);
    const defaultInputs = level.defaultInputs.join(', ');
    setSource(level.starterSource);
    setInputText(defaultInputs);
    setSolvedBy('user');
    setGradeResult(null);
    setBreakpoints(new Set());
    setMachineDirty(false);
    setMachine(buildFreshMachine(level.starterSource, defaultInputs));
    onSaveDraft(draftKey(level.id), {
      source: level.starterSource,
      loadedFromDemo: false,
      solvedBy: 'user',
    } satisfies RiscDraftPayload);
  };

  // Execution Toolbar CPU Reset: re-assembles current code & resets PC/SP/registers without erasing edits
  const handleResetCpu = () => {
    cancelRunningAutoSolve();
    setIsPlaying(false);
    setMachineDirty(false);
    setMachine(buildFreshMachine(source, inputText));
  };

  const handleStepPhase = () => {
    cancelRunningAutoSolve();
    setIsPlaying(false);
    const next = ensureReadyMachine(machine);
    if (!next) return;
    stepPhase(next);
    setMachine(next);
  };

  const handleStepInstruction = () => {
    cancelRunningAutoSolve();
    setIsPlaying(false);
    const next = ensureReadyMachine(machine);
    if (!next) return;
    stepInstruction(next);
    setMachine(next);
  };

  const handleRunAll = () => {
    cancelRunningAutoSolve();
    setIsPlaying(false);
    const next = ensureReadyMachine(machine);
    if (!next) return;
    runMachine(next, 50000, { breakpoints });
    setMachine(next);
  };

  const handleTogglePlay = () => {
    cancelRunningAutoSolve();
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (!assembled.ok) return;
    if (machineDirty || machine.halted) {
      setMachineDirty(false);
      setMachine(buildFreshMachine(source, inputText));
    }
    setIsPlaying(true);
  };

  const handleStartAutoSolve = () => {
    if (level.isSandbox) return;
    setIsPlaying(false);
    setGradeResult(null);
    setSolvedBy('auto');
    setStreamingLine(1);

    const plan = buildRiscAutoSolvePlan(level.id);
    const targetLessonId = level.id;

    const steps = createRiscAutoSolveSteps(plan, {
      onStreamCode: (streamedText, activeLine) => {
        setSource(streamedText);
        setSolvedBy('auto');
        setStreamingLine(activeLine);
        setMachineDirty(true);
      },
      onAssembleReady: (fullSource, freshMachine, preferredTab, defaultInputsText) => {
        setSource(fullSource);
        setSolvedBy('auto');
        setStreamingLine(null);
        setInputText(defaultInputsText);
        setInspectorTab(preferredTab);
        setMachineDirty(false);
        setMachine(freshMachine);
        onSaveDraft(draftKey(targetLessonId), {
          source: fullSource,
          loadedFromDemo: false,
          solvedBy: 'auto',
        } satisfies RiscDraftPayload);
      },
      onMachineFrame: (frameMachine) => {
        setMachine(frameMachine);
      },
      onReadyToSubmit: (fullSource, finalMachine) => {
        setSource(fullSource);
        setStreamingLine(null);
        setSolvedBy('auto');
        setMachineDirty(false);
        setMachine(finalMachine);
        onSaveDraft(draftKey(targetLessonId), {
          source: fullSource,
          loadedFromDemo: false,
          solvedBy: 'auto',
        } satisfies RiscDraftPayload);
      },
    });

    autoSolve.start(steps);
  };

  const handleStopAutoSolve = () => {
    autoSolve.cancel();
    setStreamingLine(null);
    if (source.trim().length > 0) {
      onSaveDraft(draftKey(level.id), {
        source,
        loadedFromDemo: false,
        solvedBy: 'auto',
      } satisfies RiscDraftPayload);
    }
  };

  const handleGrade = () => {
    cancelRunningAutoSolve();
    setIsPlaying(false);
    setStreamingLine(null);
    setDetailTab('mission');

    const result = gradeRiscLevel(level.id, source);
    setGradeResult(result);

    if (assembled.ok) {
      setMachineDirty(false);
      const preview = buildFreshMachine(source, inputText);
      runMachine(preview, 50000);
      setMachine(preview);
    }

    if (result.passed) {
      if (autoSolve.status === 'ready_to_submit' || autoSolve.status === 'cancelled') {
        autoSolve.reset();
      }
      if (!level.isSandbox) {
        const origin: CompletionOrigin =
          solvedBy === 'auto' ? 'auto' : solvedBy === 'demo' ? 'demo' : 'user';
        onCompleteLesson({
          lessonId: level.id,
          completedAt: new Date().toISOString(),
          origin,
          hintsUsed: revealedHints,
          summary: result.summary,
        });
      }
    }
  };

  const isAutoRunning = autoSolve.status === 'running';
  const stepDisabled = isAutoRunning || !assembled.ok || (machine.halted && !machineDirty);

  const toggleBreakpoint = (addr: number) => {
    setBreakpoints((prev) => {
      const next = new Set(prev);
      if (next.has(addr)) next.delete(addr);
      else next.add(addr);
      return next;
    });
  };

  const lines = useMemo(() => source.replace(/\r\n/g, '\n').split('\n'), [source]);
  const errorLines = useMemo(
    () => new Set(assembled.diagnostics.map((d) => d.line)),
    [assembled.diagnostics]
  );

  // Active PC line highlight (during DECODE/EXECUTE show fetchedPc; during FETCH show pc)
  const activePcAddr =
    machine.phase === 'FETCH' ? machine.pc : (machine.fetchedPc ?? machine.pc);
  const activePcLine = assembled.ok ? (assembled.addrToLine[activePcAddr] ?? null) : null;
  const highlightedLine = streamingLine ?? activePcLine;
  const highlightMode: 'streaming' | 'pc' = streamingLine !== null ? 'streaming' : 'pc';

  const submissionBanner = useMemo<SubmissionBannerState | null>(() => {
    if (!gradeResult) return null;
    if (gradeResult.passed) {
      const firstCase = gradeResult.cases[0];
      const totalInstructions = gradeResult.cases.reduce((acc, c) => acc + c.instructions, 0);
      const totalCycles = gradeResult.cases.reduce((acc, c) => acc + c.cycles, 0);
      const metrics: string[] = [
        `${gradeResult.passedCount}/${gradeResult.totalCount} 用例通过`,
      ];
      if (firstCase) {
        metrics.push(
          gradeResult.cases.length === 1
            ? `${firstCase.instructions}i/${firstCase.cycles}c`
            : `合计 ${totalInstructions}i/${totalCycles}c`
        );
      }
      return {
        kind: 'pass',
        title: level.isSandbox ? '沙盒校验通过' : '判题通过',
        detail: gradeResult.summary,
        metrics,
      };
    }

    return {
      kind: 'fail',
      title: gradeResult.diagnostics.length > 0 ? '汇编存在语法错误' : '判题未通过',
      detail: gradeResult.summary,
      metrics:
        gradeResult.diagnostics.length > 0
          ? [`${gradeResult.diagnostics.length} 处汇编错误`]
          : [`${gradeResult.passedCount}/${gradeResult.totalCount} 用例通过`],
    };
  }, [gradeResult, level.isSandbox]);

  const headerStatusBadge = useMemo(() => {
    if (isAutoRunning) {
      return autoSolve.isPaused ? (
        <span className="cw-badge cw-badge-compact cw-badge-warning cw-mono">演示已暂停</span>
      ) : (
        <span className="cw-badge cw-badge-compact cw-badge-autosolve cw-mono">自动演示中</span>
      );
    }
    if (!assembled.ok) {
      return (
        <span className="cw-badge cw-badge-compact cw-badge-warning cw-mono">
          汇编错误 · {assembled.diagnostics.length}
        </span>
      );
    }
    if (machine.fault) {
      return (
        <span className="cw-badge cw-badge-compact cw-badge-warning cw-mono">
          FAULT · {machine.fault.code}
        </span>
      );
    }
    if (machine.halted) {
      return (
        <span className="cw-badge cw-badge-compact cw-badge-success cw-mono">
          HLT · {machine.instructionCount}i/{machine.cycle}c
        </span>
      );
    }
    return (
      <span className="cw-badge cw-badge-compact cw-badge-computing-secondary cw-mono">
        {assembled.instructions.length} 条指令
      </span>
    );
  }, [
    isAutoRunning,
    autoSolve.isPaused,
    assembled.ok,
    assembled.diagnostics.length,
    assembled.instructions.length,
    machine.fault,
    machine.halted,
    machine.instructionCount,
    machine.cycle,
  ]);

  // Memory rows for active sub-tab
  const memoryRows = useMemo(() => {
    if (memoryTab === 'code') {
      const maxAddr = Math.max(
        15,
        assembled.instructions.reduce((acc, i) => Math.max(acc, i.addr), 0)
      );
      const rows: Array<{ addr: number; word: number; text: string; highlight: 'pc' | '' }> = [];
      for (let a = 0; a <= Math.min(maxAddr, MEM_MAP.CODE_END); a += 1) {
        const w = machine.memory[a] >>> 0;
        rows.push({
          addr: a,
          word: w,
          text: formatInstruction(w),
          highlight: a === activePcAddr ? 'pc' : '',
        });
      }
      return rows;
    }

    if (memoryTab === 'data') {
      const rows: Array<{ addr: number; word: number; text: string; highlight: '' }> = [];
      for (let a = MEM_MAP.DATA_START; a <= MEM_MAP.DATA_START + 47; a += 1) {
        const val = readMemoryWord(machine, a);
        rows.push({
          addr: a,
          word: val,
          text: signedView ? `${toI16(val)} (i16)` : `${val} (u16)`,
          highlight: '',
        });
      }
      return rows;
    }

    // Stack tab: show top active window from 0xDFF down to min(SP - 4, 0xDF0)
    const floor = Math.max(MEM_MAP.STACK_START, Math.min(machine.sp - 4, MEM_MAP.STACK_INIT_SP - 19));
    const rows: Array<{ addr: number; word: number; text: string; highlight: 'sp' | 'fp' | '' }> = [];
    for (let a = MEM_MAP.STACK_INIT_SP; a >= floor; a -= 1) {
      const val = readMemoryWord(machine, a);
      const tags: string[] = [];
      if (a === machine.sp) tags.push('SP');
      if (a === machine.fp) tags.push('FP');
      rows.push({
        addr: a,
        word: val,
        text: `${signedView ? toI16(val) : val}${tags.length > 0 ? ` ← ${tags.join('/')}` : ''}`,
        highlight: a === machine.sp ? 'sp' : a === machine.fp ? 'fp' : '',
      });
    }
    return rows;
  }, [memoryTab, machine, assembled.instructions, activePcAddr, signedView]);

  const handleFbMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * 16);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * 16);
    if (x >= 0 && x < 16 && y >= 0 && y < 16) {
      const color = machine.framebuffer[y * 16 + x] & 0xf;
      setHoveredPixel({ x, y, color });
    }
  };

  const sandboxExtraActions = level.isSandbox ? (
    <>
      <button
        type="button"
        className="cw-btn cw-btn-sm"
        onClick={handleResetLesson}
        title="载入沙盒综合示例（OutChar + 斐波那契 + 16×16 像素外框）"
      >
        <FileCode2 size={13} aria-hidden="true" />
        <span>载入示例</span>
      </button>
      <button
        type="button"
        className="cw-btn cw-btn-computing cw-btn-sm"
        data-testid="risc-sandbox-check-btn"
        onClick={handleGrade}
      >
        <CheckCircle2 size={13} aria-hidden="true" />
        <span>校验运行</span>
      </button>
    </>
  ) : null;

  const leftRail = (
    <LessonRail
      stage="risc"
      lessons={lessons}
      activeLessonId={activeLesson?.id ?? level.id}
      completions={completions}
      unlockMode={unlockMode}
      onSelectLesson={onSelectLesson}
    />
  );

  const centerWorkspace = (
    <div className="cw-cockpit-body risc-cockpit-body" aria-label="CS-RISC-16 核心实验驾驶舱">
      {activeLesson ? (
        <LessonActionHeader
          lesson={activeLesson}
          completions={completions}
          unlockMode={unlockMode}
          autoSolve={level.isSandbox ? undefined : autoSolve}
          onAutoSolve={level.isSandbox ? undefined : handleStartAutoSolve}
          onStopAutoSolve={level.isSandbox ? undefined : handleStopAutoSolve}
          onReset={handleResetLesson}
          onSubmit={level.isSandbox ? undefined : handleGrade}
          onNextLesson={(target) => onNavigateStage(target.stage, target.lesson.id)}
          statusBadge={headerStatusBadge}
          submission={submissionBanner}
          extraActions={sandboxExtraActions}
        />
      ) : null}

      {/* Slim Single-Row Execution Control Bar */}
      <div className="risc-exec-bar" role="toolbar" aria-label="CPU 执行与调试控制">
        <div className="risc-toolbar-group">
          <button
            type="button"
            className="cw-btn cw-btn-xs risc-exec-btn"
            onClick={handleStepPhase}
            disabled={stepDisabled}
            title="推进一个微架构阶段：FETCH → DECODE → EXECUTE"
          >
            <StepForward size={13} aria-hidden="true" />
            <span>微拍</span>
          </button>
          <button
            type="button"
            className="cw-btn cw-btn-xs risc-exec-btn"
            onClick={handleStepInstruction}
            disabled={stepDisabled}
            title="完整执行 1 条指令（3 个微拍）"
          >
            <FastForward size={13} aria-hidden="true" />
            <span>单步</span>
          </button>
          <button
            type="button"
            className="cw-btn cw-btn-xs risc-exec-btn"
            onClick={handleTogglePlay}
            disabled={isAutoRunning || !assembled.ok}
            title="按微拍动画连续播放"
          >
            {isPlaying ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
            <span>{isPlaying ? '暂停' : '动画'}</span>
          </button>
          <button
            type="button"
            className="cw-btn cw-btn-xs cw-btn-computing risc-exec-btn"
            onClick={handleRunAll}
            disabled={stepDisabled}
            title="全速执行至 HLT、故障或命中断点"
          >
            <Play size={13} aria-hidden="true" />
            <span>运行</span>
          </button>
          <button
            type="button"
            className="cw-btn cw-btn-xs risc-exec-btn"
            onClick={handleResetCpu}
            disabled={isAutoRunning}
            title="保留当前代码，重新汇编并复位处理器寄存器与内存"
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>复位</span>
          </button>
        </div>

        <div className="risc-exec-telemetry cw-mono" aria-label="处理器运行状态摘要">
          <span>
            PC <strong>{formatHex12(machine.pc)}</strong>
          </span>
          <span className="risc-exec-divider" aria-hidden="true">
            |
          </span>
          <span>
            <strong>{machine.halted ? (machine.fault ? 'FAULT' : 'HLT') : machine.phase}</strong>
          </span>
          <span className="risc-exec-divider" aria-hidden="true">
            |
          </span>
          <span>
            {machine.cycle}c · {machine.instructionCount}i
          </span>
        </div>
      </div>

      {/* Side-by-Side Split Cockpit: Assembly Editor (Left) | Datapath + Mission/Contrast/Hints (Right) */}
      <div className="cw-cockpit-split risc-cockpit-split">
        {/* LEFT HALF: Full-Height Assembly Code Editor */}
        <section className="risc-editor-card" aria-label="CS-RISC-16 汇编编辑器">
          <div className="risc-editor-header">
            <div className="risc-editor-header-left">
              <strong>汇编代码（{level.id}）</strong>
              {solvedBy === 'auto' ? (
                <span className="cw-badge cw-badge-compact cw-badge-autosolve">✦ 自动演示</span>
              ) : solvedBy === 'demo' ? (
                <span className="cw-badge cw-badge-compact cw-badge-warning">◈ 官方参考</span>
              ) : null}
              <span className="cw-badge cw-badge-compact cw-mono">
                {assembled.ok
                  ? `${assembled.instructions.length} 指令 · ${assembled.dataWrites.length} 数据`
                  : `${assembled.diagnostics.length} 处错误`}
              </span>
            </div>
            <span className="risc-editor-tip" title="点击左侧行号/地址可切换断点（红点），当前执行行自动高亮">
              行号设断点
            </span>
          </div>

          <div className="risc-editor-body" ref={editorBodyRef}>
            <div className="risc-gutter" aria-label="行号与断点槽">
              {lines.map((_, idx) => {
                const lineNum = idx + 1;
                const mappedAddr = assembled.ok ? assembled.lineToAddr[lineNum] : undefined;
                const hasAddr = mappedAddr !== undefined;
                const isBp = hasAddr && breakpoints.has(mappedAddr);
                const isStreaming = streamingLine === lineNum;
                const isPc = !isStreaming && activePcLine === lineNum;
                const isErr = !isAutoRunning && errorLines.has(lineNum);
                return (
                  <button
                    key={lineNum}
                    type="button"
                    className="risc-gutter-row"
                    data-clickable={hasAddr}
                    data-streaming={isStreaming}
                    data-pc={isPc}
                    data-error={isErr}
                    onClick={() => {
                      if (hasAddr) toggleBreakpoint(mappedAddr);
                    }}
                    title={
                      hasAddr
                        ? `第 ${lineNum} 行 (${formatHex12(mappedAddr)})：点击切换断点`
                        : `第 ${lineNum} 行`
                    }
                    aria-label={`第 ${lineNum} 行${isBp ? '（已设断点）' : ''}`}
                  >
                    <span className="risc-bp-dot" data-active={isBp} />
                    <span>{lineNum}</span>
                    <span style={{ opacity: hasAddr ? 0.9 : 0.25 }}>
                      {hasAddr ? formatHex12(mappedAddr).slice(2) : '···'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="risc-textarea-wrap">
              {highlightedLine !== null ? (
                <div
                  className="risc-pc-highlight-bar"
                  data-mode={highlightMode}
                  style={{ top: `${10 + (highlightedLine - 1) * 22}px` }}
                  aria-hidden="true"
                />
              ) : null}
              <textarea
                className="risc-textarea"
                aria-label="CS-RISC-16 汇编源码编辑器"
                spellCheck={false}
                value={source}
                rows={Math.max(16, lines.length + 1)}
                onChange={(e) => handleSourceChange(e.target.value)}
              />
            </div>
          </div>

          {!assembled.ok && !isAutoRunning ? (
            <div className="risc-diag-list" role="alert">
              {assembled.diagnostics.map((diag, idx) => (
                <div key={idx} className="risc-diag-item">
                  第 {diag.line} 行：{diag.message}
                </div>
              ))}
            </div>
          ) : null}
        </section>

        {/* RIGHT HALF: Live Datapath SVG (Top) + Compact Tabbed Mission/Contrast/Hints (Bottom) */}
        <div className="risc-right-half">
          <DatapathDiagram machine={machine} />

          <section className="risc-detail-card" aria-label="任务契约、课程对照与思路提示">
            <div className="risc-detail-tabs" role="tablist" aria-label="辅助信息面板切换">
              <button
                type="button"
                role="tab"
                className="risc-tab-btn"
                aria-selected={detailTab === 'mission'}
                data-active={detailTab === 'mission'}
                onClick={() => setDetailTab('mission')}
              >
                <span>任务与判题</span>
                {gradeResult ? (
                  <span
                    className={`risc-tab-pill cw-mono ${
                      gradeResult.passed ? 'is-pass' : 'is-fail'
                    }`}
                  >
                    {gradeResult.passedCount}/{gradeResult.totalCount}
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                role="tab"
                className="risc-tab-btn"
                aria-selected={detailTab === 'contrast'}
                data-active={detailTab === 'contrast'}
                onClick={() => setDetailTab('contrast')}
              >
                课程对照
              </button>
              <button
                type="button"
                role="tab"
                className="risc-tab-btn"
                aria-selected={detailTab === 'hints'}
                data-active={detailTab === 'hints'}
                onClick={() => setDetailTab('hints')}
              >
                <span>思路提示</span>
                <span className="risc-tab-pill cw-mono">
                  {revealedHints}/{level.hints.length}
                </span>
              </button>
            </div>

            <div className="cw-pane-scroll risc-detail-body">
              {detailTab === 'mission' ? (
                <div className="risc-mission-stack">
                  {gradeResult ? (
                    <section
                      className="risc-grade-card"
                      data-passed={gradeResult.passed}
                      role="status"
                      aria-label="判题结果"
                    >
                      <div className="risc-section-title">
                        <span>{gradeResult.summary}</span>
                        <span
                          className={`cw-badge cw-badge-compact cw-mono ${
                            gradeResult.passed ? 'cw-badge-success' : 'cw-badge-warning'
                          }`}
                        >
                          {gradeResult.passedCount}/{gradeResult.totalCount} 通过
                        </span>
                      </div>
                      <div className="risc-case-list">
                        {gradeResult.cases.map((c) => (
                          <div key={c.id} className="risc-case-row">
                            <div className="risc-case-copy">
                              <strong className="cw-mono">{c.label}</strong>
                              {c.hidden ? (
                                <span className="cw-badge cw-badge-compact" style={{ marginLeft: '5px' }}>
                                  隐藏
                                </span>
                              ) : null}
                              <div className="risc-case-detail">{c.detail}</div>
                            </div>
                            <span
                              className={`cw-badge cw-badge-compact cw-mono ${
                                c.passed ? 'cw-badge-success' : 'cw-badge-warning'
                              }`}
                            >
                              {c.passed ? `PASS (${c.instructions}i)` : 'FAIL'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null}

                  <p className="risc-mission-goal">{level.goalSummary}</p>
                  <ul className="risc-contract-list">
                    {level.ioContract.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {detailTab === 'contrast' ? (
                <div className="risc-contrast-embed">
                  <CourseContrastCard
                    title={level.contrast.title}
                    courseRef={level.contrast.courseRef}
                    accent="computing"
                    leftTitle={level.contrast.leftTitle}
                    leftBody={<p>{level.contrast.leftBody}</p>}
                    rightTitle={level.contrast.rightTitle}
                    rightBody={<p>{level.contrast.rightBody}</p>}
                    takeaway={level.contrast.takeaway}
                  />
                </div>
              ) : null}

              {detailTab === 'hints' ? (
                <div className="risc-hints-panel">
                  <div className="risc-section-title" style={{ fontSize: 'var(--text-xs)' }}>
                    <span>渐进提示 ({revealedHints}/{level.hints.length})</span>
                    {revealedHints < level.hints.length ? (
                      <button
                        type="button"
                        className="cw-btn cw-btn-xs"
                        onClick={() => setRevealedHints((h) => Math.min(level.hints.length, h + 1))}
                      >
                        查看提示
                      </button>
                    ) : null}
                  </div>
                  {revealedHints === 0 ? (
                    <p className="risc-muted-copy">
                      遇到困难时可逐条展开提示，或点击顶部「自动通关」观看分步汇编与微架构实时演示（支持 0.5x / 1x / 2x 调速与随时暂停）。
                    </p>
                  ) : (
                    <ul className="risc-contract-list">
                      {level.hints.slice(0, revealedHints).map((hint, idx) => (
                        <li key={idx}>{hint}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </div>
  );

  const rightInspector = (
    <div className="risc-inspector-shell">
      {/* 1. Compact Registers & FLAGS Panel (~195px total height) */}
      <section className="risc-panel risc-regs-panel" aria-label="寄存器组与标志位">
        <div className="risc-section-title risc-regs-title">
          <span>寄存器与 FLAGS</span>
          <button
            type="button"
            className="cw-btn cw-btn-xs risc-signed-btn"
            onClick={() => setSignedView((v) => !v)}
          >
            {signedView ? '有符号 I16' : '无符号 U16'}
          </button>
        </div>

        <div className="risc-reg-grid">
          {([
            REG.R0,
            REG.R1,
            REG.R2,
            REG.R3,
            REG.R4,
            REG.R5,
            REG.R6,
            REG.R7,
          ] as const).map((regId) => (
            <div
              key={regId}
              className="risc-reg-cell"
              data-written={machine.trace.lastWrittenReg === regId}
              data-read={machine.trace.lastReadRegs.includes(regId)}
            >
              <strong>{REG_NAMES[regId]}</strong>
              <span>{formatRegValue(machine.regs[regId], regId, signedView)}</span>
            </div>
          ))}
        </div>

        <div className="risc-ptr-grid" aria-label="栈指针与程序计数器">
          {([REG.SP, REG.FP, REG.PC] as const).map((regId) => (
            <div
              key={regId}
              className="risc-reg-cell risc-ptr-cell"
              data-written={machine.trace.lastWrittenReg === regId}
              data-read={machine.trace.lastReadRegs.includes(regId)}
            >
              <strong>{REG_NAMES[regId]}</strong>
              <span>{formatRegValue(machine.regs[regId], regId, signedView)}</span>
            </div>
          ))}
        </div>

        <div className="risc-flags-row" aria-label="标志寄存器 FLAGS">
          {(
            [
              ['Z', 'Zero (结果=0)', machine.flags.Z],
              ['C', 'Carry/Borrow', machine.flags.C],
              ['N', 'Negative (bit15)', machine.flags.N],
              ['V', 'Signed Overflow', machine.flags.V],
            ] as const
          ).map(([name, tip, val]) => (
            <div
              key={name}
              className="risc-flag-pill"
              data-flag={name}
              data-on={val}
              title={tip}
            >
              <span>{name}</span>
              <strong>{val ? '1' : '0'}</strong>
            </div>
          ))}
        </div>

        <div className="risc-signed-hint cw-mono">
          JL (N≠V={machine.flags.N !== machine.flags.V ? '1' : '0'}) · JGE (N=V=
          {machine.flags.N === machine.flags.V ? '1' : '0'})
        </div>
      </section>

      {/* 2. Bottom Telemetry Tabs: MMIO & Framebuffer | Call Stack | Unified Memory */}
      <div className="risc-telemetry-shell">
        <div className="risc-tabs" role="tablist" aria-label="观测面板切换">
          <button
            type="button"
            role="tab"
            className="risc-tab-btn"
            aria-selected={inspectorTab === 'mmio'}
            data-active={inspectorTab === 'mmio'}
            onClick={() => setInspectorTab('mmio')}
          >
            MMIO 与显存
          </button>
          <button
            type="button"
            role="tab"
            className="risc-tab-btn"
            aria-selected={inspectorTab === 'stack'}
            data-active={inspectorTab === 'stack'}
            onClick={() => setInspectorTab('stack')}
          >
            调用栈帧 ({machine.callFrames.length})
          </button>
          <button
            type="button"
            role="tab"
            className="risc-tab-btn"
            aria-selected={inspectorTab === 'memory'}
            data-active={inspectorTab === 'memory'}
            onClick={() => setInspectorTab('memory')}
          >
            统一内存
          </button>
        </div>

        {inspectorTab === 'mmio' ? (
          <section className="risc-panel risc-telemetry-panel risc-mmio-panel" aria-label="MMIO 外设与像素显存">
            <label className="risc-field-label">
              <span className="risc-field-label-row">
                <span>输入队列 [0xE02]</span>
                <span className="risc-field-hint">Dec / 0x / 负数</span>
              </span>
              <input
                type="text"
                className="risc-input-field"
                value={inputText}
                onChange={(e) => {
                  cancelRunningAutoSolve();
                  setInputText(e.target.value);
                  setMachineDirty(true);
                }}
              />
            </label>

            <div className="risc-stream-block">
              <div className="risc-section-title risc-mini-title">
                <span>OutNum [0xE00]</span>
                <span className="cw-mono risc-mini-meta">{machine.outNum.length} 项</span>
              </div>
              <div className="risc-console-box">
                {machine.outNum.length === 0
                  ? '（尚无输出）'
                  : machine.outNum
                      .map((v) =>
                        signedView ? `${toI16(v)} (${formatHex16(v)})` : `${v} (${formatHex16(v)})`
                      )
                      .join(', ')}
              </div>
            </div>

            <div className="risc-stream-block">
              <div className="risc-section-title risc-mini-title">
                <span>OutChar [0xE01]</span>
              </div>
              <div className="risc-console-box risc-console-char">
                {machine.outChar.length === 0 ? '（尚无字符输出）' : machine.outChar}
              </div>
            </div>

            <div className="risc-fb-wrap">
              <div className="risc-section-title risc-mini-title" style={{ width: '100%' }}>
                <span>16×16 显存 [0xF00–FFF]</span>
                <span className="cw-mono risc-mini-meta">
                  {hoveredPixel
                    ? `(${hoveredPixel.x},${hoveredPixel.y}) ${formatHex12(
                        MEM_MAP.FB_START + hoveredPixel.y * 16 + hoveredPixel.x
                      )}=${hoveredPixel.color}`
                    : '悬停看地址'}
                </span>
              </div>
              <div className="risc-fb-bezel">
                <canvas
                  ref={fbCanvasRef}
                  width={224}
                  height={224}
                  className="risc-fb-canvas"
                  aria-label="16×16 MMIO 像素显存画布"
                  onMouseMove={handleFbMouseMove}
                  onMouseLeave={() => setHoveredPixel(null)}
                />
              </div>
              <div className="risc-palette-strip" aria-label="16 色调色板索引">
                {PALETTE_16.map((hex, idx) => (
                  <span
                    key={idx}
                    className="risc-swatch"
                    title={`色号 ${idx}: ${PALETTE_16_NAMES[idx]} (${hex})`}
                  >
                    <span
                      className="risc-swatch-chip"
                      style={{ backgroundColor: hex }}
                      aria-hidden="true"
                    />
                    <span>{idx.toString(16).toUpperCase()}</span>
                  </span>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {inspectorTab === 'stack' ? (
          <section className="risc-panel risc-telemetry-panel" aria-label="实时调用栈帧观测">
            <div className="risc-section-title risc-mini-title">
              <span>调用栈帧（FP / SP 链）</span>
              <span className="cw-mono risc-mini-meta">
                深度 {machine.callFrames.length} · 峰值 {machine.stats.maxCallDepth}
              </span>
            </div>
            {machine.callFrames.length === 0 ? (
              <p className="risc-muted-copy">
                当前位于顶层入口，尚无活跃函数栈帧。执行 CALL 与 PUSH FP / MOV FP, SP 后，每层递归栈帧会实时在此展开。
              </p>
            ) : (
              <div className="cw-pane-scroll risc-frame-list">
                {machine.callFrames.map((frame) => (
                  <div
                    key={`${frame.index}-${frame.fp}`}
                    className="risc-frame-card"
                    data-top={frame.index === 0}
                  >
                    <div className="risc-section-title risc-mini-title">
                      <span className="cw-mono">
                        #{frame.index} {frame.functionName}()
                      </span>
                      <span className="cw-badge cw-badge-compact cw-mono">
                        {frame.hasFramePointer ? `FP=${formatHex12(frame.fp)}` : 'Leaf CALL'}
                      </span>
                    </div>
                    <div className="risc-frame-meta cw-mono">
                      RA={frame.returnAddr !== null ? formatHex12(frame.returnAddr) : '—'} · SavedFP=
                      {frame.savedFp !== null ? formatHex12(frame.savedFp) : '—'} · SP=
                      {formatHex12(frame.sp)}
                    </div>
                    {frame.args.length > 0 ? (
                      <div className="risc-frame-slots cw-mono">
                        实参：
                        {frame.args
                          .map((s) => `[FP+${s.offsetFromFp}]=${signedView ? toI16(s.value) : s.value}`)
                          .join(', ')}
                      </div>
                    ) : null}
                    {frame.locals.length > 0 ? (
                      <div className="risc-frame-slots cw-mono">
                        局部：
                        {frame.locals
                          .map((s) => `[FP${s.offsetFromFp}]=${signedView ? toI16(s.value) : s.value}`)
                          .join(', ')}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {inspectorTab === 'memory' ? (
          <section className="risc-panel risc-telemetry-panel" aria-label="统一 4096 字内存浏览">
            <div className="risc-tabs risc-sub-tabs" role="tablist" aria-label="内存分段切换">
              {(
                [
                  ['code', 'Code 0x000'],
                  ['data', 'Data 0x600'],
                  ['stack', 'Stack ↓'],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  role="tab"
                  className="risc-tab-btn cw-mono"
                  aria-selected={memoryTab === tabKey}
                  data-active={memoryTab === tabKey}
                  onClick={() => setMemoryTab(tabKey)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="cw-pane-scroll risc-mem-list">
              {memoryRows.map((row) => (
                <div key={row.addr} className="risc-mem-row" data-highlight={row.highlight}>
                  <strong>{formatHex12(row.addr)}</strong>
                  <span>
                    {memoryTab === 'code'
                      ? `0x${(row.word >>> 0).toString(16).toUpperCase().padStart(8, '0')}`
                      : formatHex16(row.word)}
                  </span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {row.text}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );

  return (
    <WorkbenchLayout
      dataWorkbench="risc"
      track="computing"
      left={leftRail}
      center={centerWorkspace}
      right={rightInspector}
    />
  );
}
