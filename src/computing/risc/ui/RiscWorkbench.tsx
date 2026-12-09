import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  FastForward,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  StepForward,
} from 'lucide-react';
import { CourseContrastCard } from '../../../platform/components/CourseContrastCard.tsx';
import { isLessonUnlocked, type TrackWorkbenchProps } from '../../../platform/contracts.ts';
import { assemble } from '../assembler.ts';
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
} from '../isa.ts';
import {
  getRiscLevel,
  gradeRiscLevel,
  parseRiscDraft,
  type RiscDraftPayload,
  type RiscGradeResult,
} from '../levels.ts';
import {
  cloneMachineState,
  createMachine,
  readMemoryWord,
  runMachine,
  stepInstruction,
  stepPhase,
  type MachineState,
} from '../machine.ts';
import { DatapathDiagram } from './DatapathDiagram.tsx';
import './risc.css';

type InspectorTab = 'mmio' | 'stack' | 'memory';
type MemoryTab = 'code' | 'data' | 'stack';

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
  completions,
  onCompleteLesson,
  getDraft,
  onSaveDraft,
  onNavigateStage,
}: TrackWorkbenchProps) {
  const activeLesson = lessons.find((item) => item.id === activeLessonId) ?? lessons[0];
  const level = useMemo(() => getRiscLevel(activeLesson?.id ?? 'R01'), [activeLesson?.id]);

  const loadInitialDraft = useCallback(
    (lessonId: string): RiscDraftPayload => {
      const parsed = parseRiscDraft(getDraft(draftKey(lessonId)));
      if (parsed) {
        return parsed;
      }
      return {
        source: getRiscLevel(lessonId).starterSource,
        loadedFromDemo: false,
      };
    },
    [getDraft]
  );

  const initialDraft = useMemo(() => loadInitialDraft(level.id), [loadInitialDraft, level.id]);

  const [source, setSource] = useState<string>(() => initialDraft.source);
  const [inputText, setInputText] = useState<string>(() => level.defaultInputs.join(', '));
  const [loadedFromDemo, setLoadedFromDemo] = useState<boolean>(() => initialDraft.loadedFromDemo);
  const [revealedHints, setRevealedHints] = useState<number>(0);
  const [signedView, setSignedView] = useState<boolean>(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>(
    level.id === 'R05' ? 'stack' : 'mmio'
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

  // Sync state when activeLessonId changes
  const prevLessonIdRef = useRef<string>(level.id);
  useEffect(() => {
    if (prevLessonIdRef.current === level.id) return;
    prevLessonIdRef.current = level.id;
    const nextDraft = loadInitialDraft(level.id);
    const nextInputs = level.defaultInputs.join(', ');
    setSource(nextDraft.source);
    setInputText(nextInputs);
    setLoadedFromDemo(nextDraft.loadedFromDemo);
    setRevealedHints(0);
    setGradeResult(null);
    setBreakpoints(new Set());
    setIsPlaying(false);
    setInspectorTab(level.id === 'R05' || level.id === 'R04' ? 'stack' : 'mmio');
    setMachineDirty(false);
    setMachine(buildFreshMachine(nextDraft.source, nextInputs));
  }, [level, loadInitialDraft, buildFreshMachine]);

  // Draw 16x16 MMIO Framebuffer onto canvas whenever framebuffer changes
  useEffect(() => {
    const canvas = fbCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const scale = 14; // 16 * 14 = 224px
    for (let y = 0; y < MEM_MAP.FB_HEIGHT; y += 1) {
      for (let x = 0; x < MEM_MAP.FB_WIDTH; x += 1) {
        const colorIdx = machine.framebuffer[y * 16 + x] & 0xf;
        ctx.fillStyle = PALETTE_16[colorIdx];
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
    // Subtle pixel grid overlay
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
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
  }, [machine, inspectorTab]);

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

  const handleSourceChange = (next: string) => {
    setSource(next);
    setLoadedFromDemo(false);
    setGradeResult(null);
    setIsPlaying(false);
    setMachineDirty(true);
    onSaveDraft(draftKey(level.id), {
      source: next,
      loadedFromDemo: false,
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

  const handleReset = () => {
    setIsPlaying(false);
    setMachineDirty(false);
    setMachine(buildFreshMachine(source, inputText));
  };

  const handleStepPhase = () => {
    setIsPlaying(false);
    const next = ensureReadyMachine(machine);
    if (!next) return;
    stepPhase(next);
    setMachine(next);
  };

  const handleStepInstruction = () => {
    setIsPlaying(false);
    const next = ensureReadyMachine(machine);
    if (!next) return;
    stepInstruction(next);
    setMachine(next);
  };

  const handleRunAll = () => {
    setIsPlaying(false);
    const next = ensureReadyMachine(machine);
    if (!next) return;
    runMachine(next, 50000, { breakpoints });
    setMachine(next);
  };

  const handleTogglePlay = () => {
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

  const handleLoadReference = () => {
    setIsPlaying(false);
    setSource(level.referenceSource);
    setLoadedFromDemo(true);
    setGradeResult(null);
    setMachineDirty(false);
    onSaveDraft(draftKey(level.id), {
      source: level.referenceSource,
      loadedFromDemo: true,
    } satisfies RiscDraftPayload);
    setMachine(buildFreshMachine(level.referenceSource, inputText));
  };

  const handleGrade = () => {
    setIsPlaying(false);
    const result = gradeRiscLevel(level.id, source);
    setGradeResult(result);
    if (assembled.ok) {
      setMachineDirty(false);
      const preview = buildFreshMachine(source, inputText);
      runMachine(preview, 50000);
      setMachine(preview);
    }
    if (result.passed && !level.isSandbox) {
      onCompleteLesson({
        lessonId: level.id,
        completedAt: new Date().toISOString(),
        origin: loadedFromDemo ? 'demo' : 'user',
        hintsUsed: revealedHints,
        summary: result.summary,
      });
    }
  };

  const stepDisabled = !assembled.ok || (machine.halted && !machineDirty);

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
          text: signedView ? `${toI16(val)} (signed)` : `${val} (u16)`,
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

  return (
    <div className="cw-workbench" data-workbench="risc">
      {/* Left Pane: Lesson Navigation & Mission */}
      <aside className="cw-pane" aria-label="CS-RISC-16 关卡导航与任务">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="cw-badge cw-badge-computing">Computing · Stage 2</span>
          <button
            type="button"
            className="cw-btn"
            style={{ padding: '3px 8px', fontSize: 'var(--text-xs)' }}
            onClick={() => onNavigateStage('compiler')}
          >
            前往 Mini-C →
          </button>
        </div>

        <h2 className="cw-card-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Cpu size={18} />
          CS-RISC-16 微架构与汇编
        </h2>

        <div className="cw-lesson-list" role="list">
          {lessons.map((lesson) => {
            const unlocked = isLessonUnlocked(lesson, completions, unlockMode);
            const rec = completions[lesson.id];
            return (
              <button
                key={lesson.id}
                type="button"
                className="cw-lesson-item"
                disabled={!unlocked}
                data-active={lesson.id === activeLesson?.id}
                data-track="computing"
                onClick={() => onSelectLesson(lesson.id)}
              >
                <span>
                  <strong className="cw-mono">{lesson.id}</strong> {lesson.title}
                </span>
                {rec ? (
                  <span
                    className={`cw-badge ${
                      rec.origin === 'user' ? 'cw-badge-success' : 'cw-badge-warning'
                    }`}
                  >
                    {rec.origin === 'user' ? '已通' : '演示'}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="risc-subtle-box">
          <div className="risc-section-title">
            <span>关卡目标</span>
            <span className="cw-badge">{activeLesson?.courseRef}</span>
          </div>
          <p className="cw-card-desc" style={{ color: 'var(--ink-primary)' }}>
            {level.goalSummary}
          </p>
          <ul className="risc-contract-list">
            {level.ioContract.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        <div className="risc-subtle-box">
          <div className="risc-section-title">
            <span>渐进提示 ({revealedHints}/{level.hints.length})</span>
            {revealedHints < level.hints.length ? (
              <button
                type="button"
                className="cw-btn"
                style={{ padding: '2px 8px', fontSize: 'var(--text-xs)' }}
                onClick={() => setRevealedHints((h) => Math.min(level.hints.length, h + 1))}
              >
                查看提示
              </button>
            ) : null}
          </div>
          {revealedHints === 0 ? (
            <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
              遇到困难时可逐条展开提示；也可按微拍单步观察总线与标志位。
            </p>
          ) : (
            <ul className="risc-contract-list">
              {level.hints.slice(0, revealedHints).map((hint, idx) => (
                <li key={idx}>{hint}</li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      {/* Center Pane: Toolbar + Datapath SVG + Assembly Editor + Grade Output */}
      <section className="cw-canvas-pane cw-dot-grid" aria-label="CS-RISC-16 核心实验区">
        <div className="risc-toolbar">
          <div className="risc-toolbar-group">
            <button
              type="button"
              className="cw-btn"
              onClick={handleStepPhase}
              disabled={stepDisabled}
              title="推进一个微架构阶段：FETCH → DECODE → EXECUTE"
            >
              <StepForward size={15} />
              微拍 (Phase)
            </button>
            <button
              type="button"
              className="cw-btn"
              onClick={handleStepInstruction}
              disabled={stepDisabled}
              title="完整执行 1 条指令（3 个微拍）"
            >
              <FastForward size={15} />
              单步 (Step)
            </button>
            <button
              type="button"
              className="cw-btn"
              onClick={handleTogglePlay}
              disabled={!assembled.ok}
              title="按微拍动画连续播放"
            >
              {isPlaying ? <Pause size={15} /> : <Play size={15} />}
              {isPlaying ? '暂停' : '动画'}
            </button>
            <button
              type="button"
              className="cw-btn cw-btn-computing"
              onClick={handleRunAll}
              disabled={stepDisabled}
              title="全速执行至 HLT、故障或命中断点"
            >
              <Play size={15} />
              运行
            </button>
            <button type="button" className="cw-btn" onClick={handleReset} title="重新汇编并复位 CPU">
              <RotateCcw size={15} />
              重置
            </button>
          </div>

          <div className="risc-toolbar-group">
            {unlockMode === 'demo' && !level.isSandbox ? (
              <button
                type="button"
                className="cw-btn cw-btn-demo"
                onClick={handleLoadReference}
                title="演示模式：载入官方参考汇编（判题后记为演示参考，不覆盖个人独立通关证明）"
              >
                <Sparkles size={15} />
                载入官方参考汇编
              </button>
            ) : null}
            <button
              type="button"
              className="cw-btn cw-btn-computing"
              onClick={handleGrade}
              data-testid="risc-grade-btn"
            >
              <CheckCircle2 size={15} />
              {level.isSandbox ? '校验运行' : '提交判题'}
            </button>
          </div>
        </div>

        <DatapathDiagram machine={machine} />

        {/* Assembly Editor with PC Highlight & Breakpoints */}
        <section className="risc-editor-card" aria-label="CS-RISC-16 汇编编辑器">
          <div className="risc-editor-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <strong>汇编代码（{level.id}）</strong>
              {loadedFromDemo ? (
                <span className="cw-badge cw-badge-warning">官方参考演示</span>
              ) : null}
              <span className="cw-badge cw-mono">
                {assembled.ok
                  ? `${assembled.instructions.length} 条指令 · ${assembled.dataWrites.length} 字数据`
                  : `${assembled.diagnostics.length} 处汇编错误`}
              </span>
            </div>
            <span style={{ color: 'var(--ink-muted)' }}>
              点击行号/地址可设断点（红点） · 当前 PC 行高亮
            </span>
          </div>

          <div className="risc-editor-body">
            <div className="risc-gutter" aria-label="行号与断点槽">
              {lines.map((_, idx) => {
                const lineNum = idx + 1;
                const mappedAddr = assembled.ok ? assembled.lineToAddr[lineNum] : undefined;
                const hasAddr = mappedAddr !== undefined;
                const isBp = hasAddr && breakpoints.has(mappedAddr);
                const isPc = activePcLine === lineNum;
                const isErr = errorLines.has(lineNum);
                return (
                  <button
                    key={lineNum}
                    type="button"
                    className="risc-gutter-row"
                    data-clickable={hasAddr}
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
              {activePcLine !== null ? (
                <div
                  className="risc-pc-highlight-bar"
                  style={{ top: `${10 + (activePcLine - 1) * 22}px` }}
                  aria-hidden="true"
                />
              ) : null}
              <textarea
                className="risc-textarea"
                aria-label="CS-RISC-16 汇编源码编辑器"
                spellCheck={false}
                value={source}
                rows={Math.max(14, lines.length + 1)}
                onChange={(e) => handleSourceChange(e.target.value)}
              />
            </div>
          </div>

          {!assembled.ok ? (
            <div className="risc-diag-list" role="alert">
              {assembled.diagnostics.map((diag, idx) => (
                <div key={idx} className="risc-diag-item">
                  第 {diag.line} 行：{diag.message}
                </div>
              ))}
            </div>
          ) : null}
        </section>

        {/* Grading Result Panel */}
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
                className={`cw-badge ${
                  gradeResult.passed ? 'cw-badge-success' : 'cw-badge-warning'
                }`}
              >
                {gradeResult.passedCount}/{gradeResult.totalCount} 通过
              </span>
            </div>
            {gradeResult.cases.map((c) => (
              <div key={c.id} className="risc-case-row">
                <div>
                  <strong className="cw-mono">{c.label}</strong>
                  {c.hidden ? <span className="cw-badge" style={{ marginLeft: '6px' }}>隐藏</span> : null}
                  <div style={{ color: 'var(--ink-secondary)', marginTop: '2px' }}>{c.detail}</div>
                </div>
                <span
                  className={`cw-badge cw-mono ${
                    c.passed ? 'cw-badge-success' : 'cw-badge-warning'
                  }`}
                >
                  {c.passed ? `PASS (${c.instructions}i)` : 'FAIL'}
                </span>
              </div>
            ))}
          </section>
        ) : null}
      </section>

      {/* Right Pane: Registers/FLAGS, Inspector Tabs (MMIO/Framebuffer, Call Frames, Memory), Appendix C Contrast */}
      <aside className="cw-pane cw-pane-right" aria-label="寄存器、内存与外设观测面板">
        {/* Registers & Flags */}
        <div className="risc-subtle-box">
          <div className="risc-section-title">
            <span>寄存器组与标志位</span>
            <button
              type="button"
              className="cw-btn"
              style={{ padding: '2px 8px', fontSize: 'var(--text-xs)' }}
              onClick={() => setSignedView((v) => !v)}
            >
              {signedView ? '显示：有符号 (I16)' : '显示：无符号 (U16)'}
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
              REG.SP,
              REG.FP,
              REG.PC,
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

          <div className="risc-flags-row" aria-label="标志寄存器 FLAGS">
            {(
              [
                ['Z', 'Zero (结果=0)', machine.flags.Z],
                ['C', 'Carry/Borrow', machine.flags.C],
                ['N', 'Negative (bit15)', machine.flags.N],
                ['V', 'Signed Overflow', machine.flags.V],
              ] as const
            ).map(([name, tip, val]) => (
              <div key={name} className="risc-flag-pill" data-on={val} title={tip}>
                <span>{name}</span>
                <strong>{val ? '1' : '0'}</strong>
              </div>
            ))}
          </div>
          <div className="cw-mono" style={{ fontSize: '11px', color: 'var(--ink-muted)', textAlign: 'center' }}>
            有符号跳转判据：JL (N≠V = {String(machine.flags.N !== machine.flags.V)}) · JGE (N=V ={' '}
            {String(machine.flags.N === machine.flags.V)})
          </div>
        </div>

        {/* Inspector Tabs */}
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
          <div className="risc-subtle-box">
            <label style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>
              输入队列 [0xE02]（逗号或空格分隔，支持十进制/0x十六进制/负数）
              <input
                type="text"
                className="risc-input-field"
                style={{ marginTop: '4px' }}
                value={inputText}
                onChange={(e) => {
                  setInputText(e.target.value);
                  setMachineDirty(true);
                }}
              />
            </label>

            <div>
              <div className="risc-section-title" style={{ fontSize: 'var(--text-xs)' }}>
                <span>数值输出流 OutNum [0xE00]</span>
                <span className="cw-mono" style={{ color: 'var(--ink-muted)' }}>
                  {machine.outNum.length} 项
                </span>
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

            <div>
              <div className="risc-section-title" style={{ fontSize: 'var(--text-xs)' }}>
                <span>字符终端 OutChar [0xE01]</span>
              </div>
              <div className="risc-console-box">
                {machine.outChar.length === 0 ? '（尚无字符输出）' : machine.outChar}
              </div>
            </div>

            <div className="risc-fb-wrap">
              <div className="risc-section-title" style={{ width: '100%', fontSize: 'var(--text-xs)' }}>
                <span>16×16 像素显存 [0xF00–0xFFF]</span>
                <span className="cw-mono" style={{ color: 'var(--ink-muted)' }}>
                  {hoveredPixel
                    ? `(${hoveredPixel.x},${hoveredPixel.y}) ${formatHex12(
                        MEM_MAP.FB_START + hoveredPixel.y * 16 + hoveredPixel.x
                      )} = ${hoveredPixel.color} ${PALETTE_16_NAMES[hoveredPixel.color]}`
                    : '悬停查看像素地址'}
                </span>
              </div>
              <canvas
                ref={fbCanvasRef}
                width={224}
                height={224}
                className="risc-fb-canvas"
                aria-label="16×16 MMIO 像素显存画布"
                onMouseMove={handleFbMouseMove}
                onMouseLeave={() => setHoveredPixel(null)}
              />
              <div className="risc-palette-strip" aria-label="16 色调色板索引">
                {PALETTE_16.map((hex, idx) => (
                  <span
                    key={idx}
                    className="risc-swatch"
                    style={{
                      backgroundColor: hex,
                      color: idx === 1 || idx === 5 || idx === 9 || idx === 10 || idx === 14 ? '#111827' : '#F8FAFC',
                    }}
                    title={`色号 ${idx}: ${PALETTE_16_NAMES[idx]} (${hex})`}
                  >
                    {idx.toString(16).toUpperCase()}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {inspectorTab === 'stack' ? (
          <div className="risc-subtle-box">
            <div className="risc-section-title">
              <span>实时调用栈帧（FP / SP 链）</span>
              <span className="cw-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
                深度 {machine.callFrames.length} · 峰值 {machine.stats.maxCallDepth}
              </span>
            </div>
            {machine.callFrames.length === 0 ? (
              <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
                当前位于顶层入口，尚无活跃函数栈帧。执行 CALL 与 PUSH FP / MOV FP, SP 后，每层递归栈帧会实时在此展开。
              </p>
            ) : (
              <div className="risc-frame-list">
                {machine.callFrames.map((frame) => (
                  <div
                    key={`${frame.index}-${frame.fp}`}
                    className="risc-frame-card"
                    data-top={frame.index === 0}
                  >
                    <div className="risc-section-title" style={{ fontSize: 'var(--text-xs)' }}>
                      <span className="cw-mono">
                        #{frame.index} {frame.functionName}()
                      </span>
                      <span className="cw-badge cw-mono">
                        {frame.hasFramePointer ? `FP=${formatHex12(frame.fp)}` : 'Leaf CALL'}
                      </span>
                    </div>
                    <div className="cw-mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
                      RA={frame.returnAddr !== null ? formatHex12(frame.returnAddr) : '—'} · SavedFP=
                      {frame.savedFp !== null ? formatHex12(frame.savedFp) : '—'} · SP=
                      {formatHex12(frame.sp)}
                    </div>
                    {frame.args.length > 0 ? (
                      <div className="cw-mono" style={{ fontSize: '11px' }}>
                        实参：
                        {frame.args
                          .map((s) => `[FP+${s.offsetFromFp}]=${signedView ? toI16(s.value) : s.value}`)
                          .join(', ')}
                      </div>
                    ) : null}
                    {frame.locals.length > 0 ? (
                      <div className="cw-mono" style={{ fontSize: '11px' }}>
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
          </div>
        ) : null}

        {inspectorTab === 'memory' ? (
          <div className="risc-subtle-box">
            <div className="risc-tabs" role="tablist" aria-label="内存分段切换">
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

            <div className="risc-mem-list">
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
          </div>
        ) : null}

        {/* Brookshear Appendix C & Course Contrast Card */}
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
      </aside>
    </div>
  );
}
