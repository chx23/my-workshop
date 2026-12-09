import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FastForward,
  FileCode2,
  Hammer,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  StepForward,
} from 'lucide-react';
import { CourseContrastCard } from '../../../platform/components/CourseContrastCard.tsx';
import { isLessonUnlocked, type TrackWorkbenchProps } from '../../../platform/contracts.ts';
import {
  formatHex12,
  formatHex16,
  MEM_MAP,
  PALETTE_16,
  PALETTE_16_NAMES,
  REG,
  REG_NAMES,
  toI16,
  toU16,
  type RegId,
} from '../../risc/isa.ts';
import {
  cloneMachineState,
  createMachine,
  readMemoryWord,
  runMachine,
  stepInstruction,
  stepPhase,
  type MachineState,
} from '../../risc/machine.ts';
import type { Span, Token } from '../lexer.ts';
import {
  getCompilerLevel,
  gradeCompilerLevel,
  parseCompilerDraft,
  type CompilerDraftPayload,
  type CompilerGradeResult,
} from '../levels.ts';
import type { AstNode } from '../parser.ts';
import {
  compileMiniC,
  findAstNodeById,
  findDeepestAstNodeAtOffset,
  findMostSpecificSourceMapForAddr,
  findMostSpecificSourceMapForAsmLine,
  findSourceMapForAstNode,
  findTokensInSpan,
  walkAst,
} from '../pipeline.ts';
import { AstTreeView, formatAstNodeLabel } from './AstTreeView.tsx';
import './compiler.css';

function draftKey(lessonId: string): string {
  return `compiler:${lessonId}`;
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
  return `${val & 0xffff} (${formatHex16(val)})`;
}

function stageLabelZh(stage: 'lexer' | 'parser' | 'semantic' | 'assembler'): string {
  switch (stage) {
    case 'lexer':
      return '词法';
    case 'parser':
      return '语法';
    case 'semantic':
      return '语义';
    case 'assembler':
      return '汇编';
  }
}

function lineSpanRange(source: string, span: Span | null): { startLine: number; endLine: number } | null {
  if (!span) return null;
  const startLine = span.line;
  const slice = source.slice(span.start, Math.max(span.start, span.end));
  const extraLines = (slice.match(/\n/g) ?? []).length;
  return { startLine, endLine: startLine + extraLines };
}

function drawFramebufferCanvas(
  canvas: HTMLCanvasElement | null,
  pixels: ArrayLike<number>,
  cellScale: number,
  drawGrid: boolean
): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  for (let y = 0; y < MEM_MAP.FB_HEIGHT; y += 1) {
    for (let x = 0; x < MEM_MAP.FB_WIDTH; x += 1) {
      const colorIdx = (pixels[y * 16 + x] ?? 0) & 0xf;
      ctx.fillStyle = PALETTE_16[colorIdx];
      ctx.fillRect(x * cellScale, y * cellScale, cellScale, cellScale);
    }
  }
  if (drawGrid) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 16; i += 1) {
      ctx.beginPath();
      ctx.moveTo(i * cellScale + 0.5, 0);
      ctx.lineTo(i * cellScale + 0.5, 16 * cellScale);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * cellScale + 0.5);
      ctx.lineTo(16 * cellScale, i * cellScale + 0.5);
      ctx.stroke();
    }
  }
}

export function CompilerWorkbench({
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
  const level = useMemo(() => getCompilerLevel(activeLesson?.id ?? 'C01'), [activeLesson?.id]);

  // Next sequential non-sandbox lesson for "下一关" button (strictly gated on isLessonUnlocked)
  const nextLesson = useMemo(() => {
    const orderedLessons = lessons.filter((l) => l.kind === 'lesson');
    const idx = orderedLessons.findIndex((l) => l.id === level.id);
    if (idx < 0 || idx + 1 >= orderedLessons.length) return null;
    return orderedLessons[idx + 1];
  }, [lessons, level.id]);

  const canAdvanceNext = nextLesson
    ? isLessonUnlocked(nextLesson, completions, unlockMode)
    : false;

  const loadInitialDraft = useCallback(
    (lessonId: string): CompilerDraftPayload => {
      const parsed = parseCompilerDraft(getDraft(draftKey(lessonId)));
      if (parsed) {
        return parsed;
      }
      return {
        source: getCompilerLevel(lessonId).starterSource,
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
  const [signedView, setSignedView] = useState<boolean>(true);
  const [gradeResult, setGradeResult] = useState<CompilerGradeResult | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [machineDirty, setMachineDirty] = useState<boolean>(false);

  // 4-Stage Linked Selection State
  const [selectedAstNodeId, setSelectedAstNodeId] = useState<string | null>(null);
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [hoveredTokenId, setHoveredTokenId] = useState<string | null>(null);
  const [collapsedAstIds, setCollapsedAstIds] = useState<ReadonlySet<string>>(() => new Set());
  const [hoveredPixel, setHoveredPixel] = useState<{ x: number; y: number; color: number } | null>(
    null
  );

  const compiled = useMemo(() => compileMiniC(source), [source]);

  const buildFreshMachine = useCallback(
    (src: string, rawInputs: string): MachineState => {
      const res = compileMiniC(src);
      const inputs = parseInputQueue(rawInputs);
      if (!res.ok || !res.assembled) {
        return createMachine([], { inputs });
      }
      return createMachine(res.assembled, { inputs });
    },
    []
  );

  const [machine, setMachine] = useState<MachineState>(() =>
    buildFreshMachine(initialDraft.source, level.defaultInputs.join(', '))
  );

  const fbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetFbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const backdropRef = useRef<HTMLPreElement | null>(null);

  // Reset local workbench state when switching lessons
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
    setIsPlaying(false);
    setMachineDirty(false);
    setSelectedAstNodeId(null);
    setSelectedTokenId(null);
    setHoveredTokenId(null);
    setCollapsedAstIds(new Set());
    setMachine(buildFreshMachine(nextDraft.source, nextInputs));
  }, [level, loadInitialDraft, buildFreshMachine]);

  // Render live 16x16 MMIO framebuffer
  useEffect(() => {
    drawFramebufferCanvas(fbCanvasRef.current, machine.framebuffer, 12, true);
  }, [machine]);

  // Render target thumbnail for C06
  useEffect(() => {
    if (level.targetFramebuffer) {
      drawFramebufferCanvas(targetFbCanvasRef.current, level.targetFramebuffer, 6, false);
    }
  }, [level.targetFramebuffer]);

  // Stop auto-play when machine halts
  useEffect(() => {
    if (isPlaying && machine.halted) {
      setIsPlaying(false);
    }
  }, [isPlaying, machine.halted]);

  // Phase-by-phase animation timer
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setMachine((prev) => {
        if (prev.halted) return prev;
        const next = cloneMachineState(prev);
        stepInstruction(next);
        return next;
      });
    }, 110);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  // Sync textarea horizontal scroll with backdrop highlight layer
  const handleTextareaScroll = () => {
    if (textareaRef.current && backdropRef.current) {
      backdropRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  const handleSourceChange = (next: string) => {
    setSource(next);
    setLoadedFromDemo(false);
    setGradeResult(null);
    setIsPlaying(false);
    setMachineDirty(true);
    setSelectedAstNodeId(null);
    setSelectedTokenId(null);
    onSaveDraft(draftKey(level.id), {
      source: next,
      loadedFromDemo: false,
    } satisfies CompilerDraftPayload);
  };

  const ensureReadyMachine = useCallback(
    (current: MachineState): MachineState | null => {
      if (!compiled.ok || !compiled.assembled) return null;
      if (machineDirty) {
        setMachineDirty(false);
        return buildFreshMachine(source, inputText);
      }
      return cloneMachineState(current);
    },
    [compiled.ok, compiled.assembled, machineDirty, buildFreshMachine, source, inputText]
  );

  const handleCompileAndLoad = () => {
    setIsPlaying(false);
    setMachineDirty(false);
    setMachine(buildFreshMachine(source, inputText));
  };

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
    runMachine(next, 50000);
    setMachine(next);
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (!compiled.ok) return;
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
    setSelectedAstNodeId(null);
    setSelectedTokenId(null);
    onSaveDraft(draftKey(level.id), {
      source: level.referenceSource,
      loadedFromDemo: true,
    } satisfies CompilerDraftPayload);
    setMachine(buildFreshMachine(level.referenceSource, inputText));
  };

  const handleGrade = () => {
    setIsPlaying(false);
    const result = gradeCompilerLevel(level.id, source);
    setGradeResult(result);
    if (compiled.ok && compiled.assembled) {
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

  // Compute live PC address & currently executing sourceMap entry
  const activePcAddr =
    machine.phase === 'FETCH' ? machine.pc : (machine.fetchedPc ?? machine.pc);
  const executingSourceMap = useMemo(() => {
    if (!compiled.ok || machine.cycle === 0) return null;
    return findMostSpecificSourceMapForAddr(compiled.sourceMap, activePcAddr);
  }, [compiled.ok, compiled.sourceMap, activePcAddr, machine.cycle]);

  // Linked selection calculations across Source <-> Tokens <-> AST <-> Assembly
  const hoveredToken = useMemo(
    () => (hoveredTokenId ? compiled.tokens.find((t) => t.id === hoveredTokenId) ?? null : null),
    [compiled.tokens, hoveredTokenId]
  );

  const selectedToken = useMemo(
    () => (selectedTokenId ? compiled.tokens.find((t) => t.id === selectedTokenId) ?? null : null),
    [compiled.tokens, selectedTokenId]
  );

  const selectedAstNode = useMemo(
    () => (selectedAstNodeId ? findAstNodeById(compiled.ast, selectedAstNodeId) : null),
    [compiled.ast, selectedAstNodeId]
  );

  const selectedSourceMap = useMemo(() => {
    if (selectedAstNodeId) {
      return findSourceMapForAstNode(compiled.sourceMap, selectedAstNodeId);
    }
    if (hoveredToken && compiled.ast) {
      const node = findDeepestAstNodeAtOffset(compiled.ast, hoveredToken.span.start);
      return node ? findSourceMapForAstNode(compiled.sourceMap, node.nodeId) : null;
    }
    return null;
  }, [selectedAstNodeId, hoveredToken, compiled.ast, compiled.sourceMap]);

  const activeSourceSpan: Span | null = useMemo(() => {
    if (hoveredToken) return hoveredToken.span;
    if (selectedAstNode) return selectedAstNode.span;
    if (selectedToken) return selectedToken.span;
    if (executingSourceMap) return executingSourceMap.sourceSpan;
    return null;
  }, [hoveredToken, selectedAstNode, selectedToken, executingSourceMap]);

  const highlightedTokenIds = useMemo(() => {
    if (!activeSourceSpan) return new Set<string>();
    return new Set(findTokensInSpan(compiled.tokens, activeSourceSpan).map((t) => t.id));
  }, [compiled.tokens, activeSourceSpan]);

  const activeLinesRange = useMemo(
    () => lineSpanRange(source, activeSourceSpan),
    [source, activeSourceSpan]
  );

  const sourceLines = useMemo(() => source.replace(/\r\n/g, '\n').split('\n'), [source]);
  const errorLines = useMemo(() => {
    const s = new Set<number>();
    for (const d of compiled.diagnostics) {
      if (d.span) s.add(d.span.line);
    }
    return s;
  }, [compiled.diagnostics]);

  const asmLines = useMemo(
    () => (compiled.assembly ? compiled.assembly.split('\n') : []),
    [compiled.assembly]
  );

  const handleSelectToken = (tok: Token) => {
    setSelectedTokenId(tok.id);
    if (compiled.ast) {
      const deepest = findDeepestAstNodeAtOffset(compiled.ast, tok.span.start);
      setSelectedAstNodeId(deepest?.nodeId ?? null);
    }
  };

  const handleSelectAstNode = (node: AstNode) => {
    setSelectedAstNodeId(node.nodeId);
    setSelectedTokenId(null);
  };

  const handleSelectAsmLine = (lineNum: number) => {
    const entry = findMostSpecificSourceMapForAsmLine(compiled.sourceMap, lineNum);
    if (entry) {
      setSelectedAstNodeId(entry.astNodeId);
      setSelectedTokenId(null);
    }
  };

  const handleToggleCollapseAst = (nodeId: string) => {
    setCollapsedAstIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  const handleExpandAllAst = () => {
    setCollapsedAstIds(new Set());
  };

  const handleCollapseBodiesAst = () => {
    if (!compiled.ast) return;
    const ids = new Set<string>();
    walkAst(compiled.ast, (node) => {
      if (node.kind === 'BlockStmt') {
        ids.add(node.nodeId);
      }
    });
    setCollapsedAstIds(ids);
  };

  const handleFbMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * 16);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * 16);
    if (x >= 0 && x < 16 && y >= 0 && y < 16) {
      const color = machine.framebuffer[y * 16 + x] & 0xf;
      setHoveredPixel({ x, y, color });
    }
  };

  const stepDisabled = !compiled.ok || (machine.halted && !machineDirty);

  // Format linked status summary
  const linkSummary = useMemo(() => {
    const parts: string[] = [];
    if (selectedAstNode) {
      const lbl = formatAstNodeLabel(selectedAstNode);
      parts.push(`AST: ${lbl.kind}${lbl.detail ? ` ${lbl.detail}` : ''}`);
    } else if (hoveredToken) {
      parts.push(`Token: ${hoveredToken.kind} "${hoveredToken.value}"`);
    }
    if (activeSourceSpan) {
      parts.push(`源码 L${activeSourceSpan.line}:C${activeSourceSpan.col}`);
    }
    if (selectedSourceMap) {
      parts.push(`汇编 L${selectedSourceMap.asmStartLine}–L${selectedSourceMap.asmEndLine}`);
      if (selectedSourceMap.addrStart >= 0) {
        parts.push(
          `地址 ${formatHex12(selectedSourceMap.addrStart)}–${formatHex12(selectedSourceMap.addrEnd)}`
        );
      }
    }
    return parts.join(' · ');
  }, [selectedAstNode, hoveredToken, activeSourceSpan, selectedSourceMap]);

  return (
    <div className="cw-workbench" data-workbench="compiler">
      {/* Left Pane: Lesson Navigation, Mission, Hints & Next Lesson */}
      <aside className="cw-pane" aria-label="Mini-C 编译器关卡导航与任务">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
          <span className="cw-badge cw-badge-computing">Computing · Stage 3</span>
          <button
            type="button"
            className="cw-btn"
            style={{ padding: '3px 8px', fontSize: 'var(--text-xs)' }}
            onClick={() => onNavigateStage('risc')}
          >
            ← CS-RISC
          </button>
        </div>

        <h2 className="cw-card-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <FileCode2 size={18} />
          Mini-C 四段编译器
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

        <div className="mc-subtle-box">
          <div className="mc-section-title">
            <span>关卡目标</span>
            <span className="cw-badge">{activeLesson?.courseRef}</span>
          </div>
          <p className="cw-card-desc" style={{ color: 'var(--ink-primary)' }}>
            {level.goalSummary}
          </p>
          <ul className="mc-contract-list">
            {level.ioContract.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        <div className="mc-subtle-box">
          <div className="mc-section-title">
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
              点击 AST 树节点即可联动定位源码与汇编；遇到卡壳可逐条展开提示。
            </p>
          ) : (
            <ul className="mc-contract-list">
              {level.hints.slice(0, revealedHints).map((hint, idx) => (
                <li key={idx}>{hint}</li>
              ))}
            </ul>
          )}
        </div>

        {nextLesson ? (
          <button
            type="button"
            className="cw-btn cw-btn-computing"
            data-testid="compiler-next-lesson-btn"
            disabled={!canAdvanceNext}
            onClick={() => {
              if (canAdvanceNext) {
                onSelectLesson(nextLesson.id);
              }
            }}
            title={
              canAdvanceNext
                ? `进入下一关：${nextLesson.id} ${nextLesson.title}`
                : `需先通过当前关（${level.id}）或切换至演示全解锁模式`
            }
          >
            <span>下一关：{nextLesson.id}</span>
            <ArrowRight size={15} />
          </button>
        ) : (
          <button
            type="button"
            className="cw-btn"
            onClick={() => onNavigateStage('neural')}
          >
            <span>探索智能计算主线</span>
            <ArrowRight size={15} />
          </button>
        )}
      </aside>

      {/* Center Pane: Execution Toolbar + 4 Linked Interactive Compiler Views + Grade Output */}
      <section className="cw-canvas-pane cw-dot-grid" aria-label="Mini-C 四段编译联动实验区">
        {/* Top Control Toolbar */}
        <div className="mc-toolbar">
          <div className="mc-toolbar-group">
            <button
              type="button"
              className="cw-btn"
              onClick={handleCompileAndLoad}
              disabled={!compiled.ok}
              title="完整执行 词法 → AST → CS-RISC 汇编 → 机器码 并载入虚拟机"
            >
              <Hammer size={15} />
              编译并载入
            </button>
            <button
              type="button"
              className="cw-btn"
              onClick={handleStepPhase}
              disabled={stepDisabled}
              title="推进一个微架构阶段：FETCH → DECODE → EXECUTE"
            >
              <StepForward size={15} />
              微拍
            </button>
            <button
              type="button"
              className="cw-btn"
              onClick={handleStepInstruction}
              disabled={stepDisabled}
              title="单步执行 1 条 CS-RISC-16 指令"
            >
              <FastForward size={15} />
              单步
            </button>
            <button
              type="button"
              className="cw-btn"
              onClick={handleTogglePlay}
              disabled={!compiled.ok}
              title="逐条指令动画连续执行"
            >
              {isPlaying ? <Pause size={15} /> : <Play size={15} />}
              {isPlaying ? '暂停' : '动画'}
            </button>
            <button
              type="button"
              className="cw-btn cw-btn-computing"
              onClick={handleRunAll}
              disabled={stepDisabled}
              data-testid="compiler-run-btn"
              title="在 CS-RISC-16 虚拟机中全速执行至 HLT"
            >
              <Play size={15} />
              运行
            </button>
            <button type="button" className="cw-btn" onClick={handleReset} title="复位虚拟机状态">
              <RotateCcw size={15} />
              重置
            </button>
          </div>

          <div className="mc-toolbar-group">
            {unlockMode === 'demo' && !level.isSandbox ? (
              <button
                type="button"
                className="cw-btn cw-btn-demo"
                onClick={handleLoadReference}
                data-testid="compiler-load-demo-btn"
                title="演示模式：载入官方参考程序（判题通过后记为演示参考，不覆盖用户独立通关证明）"
              >
                <Sparkles size={15} />
                载入官方参考程序
              </button>
            ) : null}
            <button
              type="button"
              className="cw-btn cw-btn-computing"
              onClick={handleGrade}
              data-testid="compiler-grade-btn"
            >
              <CheckCircle2 size={15} />
              {level.isSandbox ? '编译校验' : '提交判题'}
            </button>
          </div>
        </div>

        {/* Stage 1: Mini-C Source Code Editor */}
        <section
          className="mc-stage-card"
          aria-label="阶段 1：Mini-C 源码编辑器"
          data-testid="compiler-source-panel"
          data-active-span={activeSourceSpan ? `${activeSourceSpan.start}:${activeSourceSpan.end}` : ''}
        >
          <div className="mc-stage-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="mc-stage-step-pill">Stage 1 · 源码</span>
              <strong>Mini-C 源码（{level.id}）</strong>
              {loadedFromDemo ? (
                <span className="cw-badge cw-badge-warning">官方参考演示</span>
              ) : null}
              <span className="cw-badge cw-mono">
                {compiled.ok && compiled.assembled
                  ? `${compiled.tokens.length} Tokens · ${compiled.assembled.instructions.length} 条指令`
                  : `${compiled.diagnostics.length} 处编译诊断`}
              </span>
            </div>
            <span style={{ color: 'var(--ink-muted)' }}>
              全真实编译执行 · 零 AST 解释器
            </span>
          </div>

          {linkSummary ? (
            <div className="mc-link-status" data-testid="compiler-link-status">
              <span>联动高亮：</span>
              <span>{linkSummary}</span>
            </div>
          ) : null}

          <div className="mc-editor-body">
            <div className="mc-gutter" aria-hidden="true">
              {sourceLines.map((_, idx) => {
                const lineNum = idx + 1;
                const isErr = errorLines.has(lineNum);
                const isActive =
                  activeLinesRange !== null &&
                  lineNum >= activeLinesRange.startLine &&
                  lineNum <= activeLinesRange.endLine;
                return (
                  <div
                    key={lineNum}
                    className="mc-gutter-line"
                    data-active={isActive}
                    data-error={isErr}
                  >
                    {lineNum}
                  </div>
                );
              })}
            </div>

            <div className="mc-editor-layer-wrap">
              <pre ref={backdropRef} className="mc-editor-backdrop" aria-hidden="true">
                {activeSourceSpan ? (
                  <>
                    {source.slice(0, activeSourceSpan.start)}
                    <mark className="mc-source-mark">
                      {source.slice(activeSourceSpan.start, activeSourceSpan.end) || ' '}
                    </mark>
                    {source.slice(activeSourceSpan.end)}
                  </>
                ) : (
                  source
                )}
                {'\n'}
              </pre>
              <textarea
                ref={textareaRef}
                className="mc-textarea"
                aria-label="Mini-C 源码编辑器"
                spellCheck={false}
                value={source}
                rows={Math.max(10, sourceLines.length + 1)}
                onScroll={handleTextareaScroll}
                onChange={(e) => handleSourceChange(e.target.value)}
              />
            </div>
          </div>

          {compiled.diagnostics.length > 0 ? (
            <div className="mc-diag-list" role="alert" data-testid="compiler-diagnostics">
              {compiled.diagnostics.map((diag, idx) => (
                <div key={idx} className="mc-diag-item">
                  <span className="cw-badge cw-badge-warning">{stageLabelZh(diag.stage)}</span>
                  <span>{diag.message}</span>
                </div>
              ))}
            </div>
          ) : null}
        </section>

        {/* Stage 2: Token Stream Capsule View */}
        <section
          className="mc-stage-card"
          aria-label="阶段 2：词法 Token 流"
          data-testid="compiler-token-view"
        >
          <div className="mc-stage-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="mc-stage-step-pill">Stage 2 · Lexer</span>
              <strong>Token 胶囊流</strong>
              <span className="cw-badge cw-mono">{compiled.tokens.length} 项</span>
            </div>
            <span style={{ color: 'var(--ink-muted)' }}>悬停或点击 Token 联动定位源码</span>
          </div>
          <div className="mc-token-stream">
            {compiled.tokens.length === 0 ? (
              <span className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
                （暂无 Token）
              </span>
            ) : (
              compiled.tokens.map((tok) => (
                <button
                  key={tok.id}
                  type="button"
                  className="mc-token-chip"
                  data-token-id={tok.id}
                  data-kind={tok.kind}
                  data-selected={selectedTokenId === tok.id}
                  data-in-span={highlightedTokenIds.has(tok.id)}
                  title={`${tok.kind} "${tok.value}" · L${tok.span.line}:C${tok.span.col}`}
                  onMouseEnter={() => setHoveredTokenId(tok.id)}
                  onMouseLeave={() => setHoveredTokenId((prev) => (prev === tok.id ? null : prev))}
                  onClick={() => handleSelectToken(tok)}
                >
                  <span>{tok.value}</span>
                </button>
              ))
            )}
          </div>
        </section>

        {/* Stage 3 (Interactive AST) + Stage 4 (Generated CS-RISC-16 Assembly) */}
        <div className="mc-split-grid">
          <section
            className="mc-stage-card"
            aria-label="阶段 3：交互式解析树 AST"
            data-testid="compiler-ast-view"
          >
            <div className="mc-stage-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="mc-stage-step-pill">Stage 3 · Parser</span>
                <strong>交互式 AST 解析树</strong>
              </div>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  type="button"
                  className="cw-btn"
                  style={{ padding: '2px 6px', fontSize: '11px' }}
                  onClick={handleExpandAllAst}
                >
                  展开
                </button>
                <button
                  type="button"
                  className="cw-btn"
                  style={{ padding: '2px 6px', fontSize: '11px' }}
                  onClick={handleCollapseBodiesAst}
                >
                  折叠块
                </button>
              </div>
            </div>
            <AstTreeView
              ast={compiled.ast}
              selectedNodeId={selectedAstNodeId}
              executingNodeId={executingSourceMap?.astNodeId ?? null}
              collapsedIds={collapsedAstIds}
              onToggleCollapse={handleToggleCollapseAst}
              onSelectNode={handleSelectAstNode}
            />
          </section>

          <section
            className="mc-stage-card"
            aria-label="阶段 4：生成的 CS-RISC-16 汇编"
            data-testid="compiler-asm-view"
          >
            <div className="mc-stage-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="mc-stage-step-pill">Stage 4 · CodeGen</span>
                <strong>CS-RISC-16 目标汇编</strong>
              </div>
              <span className="cw-mono" style={{ color: 'var(--ink-muted)' }}>
                PC={formatHex12(activePcAddr)} · {machine.phase}
              </span>
            </div>

            <div className="mc-asm-scroll">
              {asmLines.length === 0 ? (
                <p className="cw-card-desc" style={{ padding: '10px', fontSize: 'var(--text-xs)' }}>
                  编译通过后将在此展示生成的 CS-RISC-16 汇编与机器地址映射。
                </p>
              ) : (
                asmLines.map((lineText, idx) => {
                  const lineNum = idx + 1;
                  const mappedAddr = compiled.assembled?.lineToAddr[lineNum];
                  const isPc = mappedAddr !== undefined && mappedAddr === activePcAddr;
                  const isLinked =
                    selectedSourceMap !== null &&
                    lineNum >= selectedSourceMap.asmStartLine &&
                    lineNum <= selectedSourceMap.asmEndLine;
                  const trimmed = lineText.trim();
                  const isComment = trimmed.startsWith(';') || trimmed.length === 0;
                  return (
                    <button
                      key={lineNum}
                      type="button"
                      className="mc-asm-row"
                      data-asm-line={lineNum}
                      data-linked={isLinked}
                      data-pc={isPc}
                      onClick={() => handleSelectAsmLine(lineNum)}
                    >
                      <span className="mc-asm-ln">{lineNum}</span>
                      <span className="mc-asm-addr">
                        {mappedAddr !== undefined ? formatHex12(mappedAddr) : ''}
                      </span>
                      <span className="mc-asm-code" data-comment={isComment}>
                        {lineText || ' '}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* Grading Result Panel */}
        {gradeResult ? (
          <section
            className="mc-grade-card"
            data-passed={gradeResult.passed}
            data-testid="compiler-grade-result"
            role="status"
            aria-label="判题结果"
          >
            <div className="mc-section-title">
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
              <div key={c.id} className="mc-case-row">
                <div>
                  <strong className="cw-mono">{c.label}</strong>
                  {c.hidden ? (
                    <span className="cw-badge" style={{ marginLeft: '6px' }}>
                      隐藏
                    </span>
                  ) : null}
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

      {/* Right Pane: Live Registers/FLAGS, Live Call Stack Frames, MMIO/Framebuffer & Course Contrast */}
      <aside className="cw-pane cw-pane-right" aria-label="实时寄存器、调用栈帧与 MMIO 观测面板">
        {/* Runtime Fault Banner */}
        {machine.fault ? (
          <div className="mc-fault-banner" role="alert">
            硬件故障 [{machine.fault.code}]：{machine.fault.message}
          </div>
        ) : null}

        {/* Registers & FLAGS */}
        <div className="mc-subtle-box">
          <div className="mc-section-title">
            <span>CS-RISC-16 寄存器与 FLAGS</span>
            <button
              type="button"
              className="cw-btn"
              style={{ padding: '2px 7px', fontSize: '11px' }}
              onClick={() => setSignedView((v) => !v)}
            >
              {signedView ? 'I16 有符号' : 'U16 无符号'}
            </button>
          </div>
          <div className="cw-mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
            状态：{machine.halted ? '已停机 HLT' : `运行中 (${machine.phase})`} · {machine.instructionCount}{' '}
            指令 / {machine.cycle} 微拍
          </div>
          <div className="mc-reg-grid">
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
                className="mc-reg-cell"
                data-written={machine.trace.lastWrittenReg === regId}
              >
                <strong>{REG_NAMES[regId]}</strong>
                <span>{formatRegValue(machine.regs[regId], regId, signedView)}</span>
              </div>
            ))}
          </div>
          <div className="mc-flags-row" aria-label="标志位 FLAGS">
            {(
              [
                ['Z', machine.flags.Z],
                ['C', machine.flags.C],
                ['N', machine.flags.N],
                ['V', machine.flags.V],
              ] as const
            ).map(([name, val]) => (
              <div key={name} className="mc-flag-pill" data-on={val}>
                <span>{name}</span>
                <strong>{val ? '1' : '0'}</strong>
              </div>
            ))}
          </div>
        </div>

        {/* Live Call Stack Frames Panel */}
        <div className="mc-subtle-box" data-testid="compiler-stack-panel">
          <div className="mc-section-title">
            <span>实时调用栈帧（RA / FP / ref）</span>
            <span className="cw-mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
              深度 {machine.callFrames.length} · 峰值 {machine.stats.maxCallDepth}
            </span>
          </div>

          {machine.callFrames.length === 0 ? (
            <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
              {machine.halted
                ? `程序已返回顶层停机（历史最大调用深度 ${machine.stats.maxCallDepth} 层，累计 CALL ${machine.stats.callCount} 次）。点击「重置」+「单步」可逐层透视栈帧压弹与 ref 引用指针。`
                : '位于 0x000 引导入口。点击「单步」进入 main() 或递归/引用函数，此处将实时展开每层栈帧。'}
            </p>
          ) : (
            <div className="mc-frame-list">
              {machine.callFrames.map((frame) => {
                const fnMeta = compiled.functions[frame.functionName];
                return (
                  <div
                    key={`${frame.index}-${frame.fp}`}
                    className="mc-frame-card"
                    data-top={frame.index === 0}
                  >
                    <div className="mc-section-title" style={{ fontSize: 'var(--text-xs)' }}>
                      <span className="cw-mono">
                        #{frame.index} {frame.functionName}()
                      </span>
                      <span className="cw-badge cw-mono">FP={formatHex12(frame.fp)}</span>
                    </div>
                    <div className="cw-mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
                      RA={frame.returnAddr !== null ? formatHex12(frame.returnAddr) : '—'} · SavedFP=
                      {frame.savedFp !== null ? formatHex12(frame.savedFp) : '—'} · SP=
                      {formatHex12(frame.sp)}
                    </div>

                    {/* Named Parameters (with ref address dereference indicator) */}
                    {fnMeta && fnMeta.params.length > 0 ? (
                      <div className="mc-slot-list">
                        {fnMeta.params.map((p) => {
                          const slotAddr = (frame.fp + p.offsetFromFp) & 0xfff;
                          const rawVal = readMemoryWord(machine, slotAddr);
                          const isRef = p.kind === 'ref-param';
                          const derefVal = isRef ? readMemoryWord(machine, rawVal & 0xfff) : null;
                          return (
                            <span key={p.name} className="mc-slot-pill" data-ref={isRef}>
                              {isRef
                                ? `ref ${p.name}→${formatHex12(rawVal)} (=${signedView ? toI16(derefVal!) : derefVal})`
                                : `${p.name}=${signedView ? toI16(rawVal) : rawVal}`}
                            </span>
                          );
                        })}
                      </div>
                    ) : frame.args.length > 0 ? (
                      <div className="mc-slot-list">
                        {frame.args.map((s) => (
                          <span key={s.addr} className="mc-slot-pill">
                            [FP+{s.offsetFromFp}]={signedView ? toI16(s.value) : s.value}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    {/* Named Locals */}
                    {fnMeta && fnMeta.locals.length > 0 ? (
                      <div className="mc-slot-list">
                        {fnMeta.locals.map((loc) => {
                          if (loc.kind === 'local-array') {
                            const baseAddr = (frame.fp + loc.offsetFromFp) & 0xfff;
                            return (
                              <span key={`${loc.name}-${loc.offsetFromFp}`} className="mc-slot-pill">
                                {loc.name}[{loc.arraySize}]@{formatHex12(baseAddr)}
                              </span>
                            );
                          }
                          const slotAddr = (frame.fp + loc.offsetFromFp) & 0xfff;
                          const rawVal = readMemoryWord(machine, slotAddr);
                          return (
                            <span key={`${loc.name}-${loc.offsetFromFp}`} className="mc-slot-pill">
                              {loc.name}@{formatHex12(slotAddr)}=
                              {signedView ? toI16(rawVal) : rawVal}
                            </span>
                          );
                        })}
                      </div>
                    ) : frame.locals.length > 0 ? (
                      <div className="mc-slot-list">
                        {frame.locals.map((s) => (
                          <span key={s.addr} className="mc-slot-pill">
                            [FP{s.offsetFromFp}]={signedView ? toI16(s.value) : s.value}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* MMIO Console & 16x16 Pixel Framebuffer */}
        <div className="mc-subtle-box" data-testid="compiler-mmio-panel">
          <div className="mc-section-title">
            <span>MMIO 控制台与 16×16 显存</span>
            <span className="cw-mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
              0xE00–0xFFF
            </span>
          </div>

          <label style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>
            输入队列 in() [0xE02]
            <input
              type="text"
              className="mc-input-field"
              style={{ marginTop: '4px' }}
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                setMachineDirty(true);
              }}
            />
          </label>

          <div>
            <div className="mc-section-title" style={{ fontSize: '11px' }}>
              <span>数值输出 out() [0xE00]</span>
              <span className="cw-mono" style={{ color: 'var(--ink-muted)' }}>
                {machine.outNum.length} 项
              </span>
            </div>
            <div className="mc-console-box" data-testid="compiler-out-num">
              {machine.outNum.length === 0
                ? '（尚无输出）'
                : machine.outNum.map((v) => (signedView ? toI16(v) : v)).join(', ')}
            </div>
          </div>

          {machine.outChar.length > 0 ? (
            <div>
              <div className="mc-section-title" style={{ fontSize: '11px' }}>
                <span>字符终端 outc() [0xE01]</span>
              </div>
              <div className="mc-console-box">{machine.outChar}</div>
            </div>
          ) : null}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div className="mc-section-title" style={{ fontSize: '11px' }}>
              <span>pixel(x, y, c) 显存 [0xF00–0xFFF]</span>
              <span className="cw-mono" style={{ color: 'var(--ink-muted)' }}>
                {hoveredPixel
                  ? `(${hoveredPixel.x},${hoveredPixel.y}) ${formatHex12(
                      MEM_MAP.FB_START + hoveredPixel.y * 16 + hoveredPixel.x
                    )}=${hoveredPixel.color} ${PALETTE_16_NAMES[hoveredPixel.color]}`
                  : '悬停查看地址'}
              </span>
            </div>

            <div className="mc-fb-row">
              <canvas
                ref={fbCanvasRef}
                width={192}
                height={192}
                className="mc-fb-canvas"
                data-testid="compiler-fb-canvas"
                aria-label="Mini-C 16×16 MMIO 像素显存画布"
                onMouseMove={handleFbMouseMove}
                onMouseLeave={() => setHoveredPixel(null)}
              />
              {level.targetFramebuffer ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                  <span className="cw-badge" style={{ fontSize: '10px' }}>
                    目标图案
                  </span>
                  <canvas
                    ref={targetFbCanvasRef}
                    width={96}
                    height={96}
                    className="mc-fb-target-canvas"
                    aria-label="C06 目标像素图案预览"
                  />
                </div>
              ) : null}
            </div>

            <div className="mc-palette-strip" aria-label="16 色调色板索引">
              {PALETTE_16.map((hex, idx) => (
                <span
                  key={idx}
                  className="mc-swatch"
                  style={{
                    backgroundColor: hex,
                    color:
                      idx === 1 || idx === 5 || idx === 9 || idx === 10 || idx === 14
                        ? '#111827'
                        : '#F8FAFC',
                  }}
                  title={`色号 ${idx}: ${PALETTE_16_NAMES[idx]} (${hex})`}
                >
                  {idx}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Course Contrast Card (Ch5 Parse Tree & Value vs Reference Passing per level) */}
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
