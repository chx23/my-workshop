import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FastForward,
  Hammer,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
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
import type { TrackWorkbenchProps } from '../../../platform/contracts.ts';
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
} from '../../../worlds/cpu/engine/isa.ts';
import {
  cloneMachineState,
  createMachine,
  readMemoryWord,
  runMachine,
  stepInstruction,
  stepPhase,
  type MachineState,
} from '../../../worlds/cpu/engine/machine.ts';
import {
  buildCompilerAutoSolvePlan,
  createCompilerAutoSolveSteps,
} from '../../../worlds/compiler/levels/compilerAutoSolvePlan.ts';
import type { Span, Token } from '../../../worlds/compiler/engine/lexer.ts';
import {
  getCompilerLevel,
  gradeCompilerLevel,
  parseCompilerDraft,
  resolveCompilerDraftOrigin,
  type CompilerDraftOrigin,
  type CompilerDraftPayload,
  type CompilerGradeResult,
} from '../../../worlds/compiler/levels/compilerLevels.ts';
import type { AstNode } from '../../../worlds/compiler/engine/parser.ts';
import {
  compileMiniC,
  findAstNodeById,
  findDeepestAstNodeAtOffset,
  findMostSpecificSourceMapForAddr,
  findMostSpecificSourceMapForAsmLine,
  findSourceMapForAstNode,
  findTokensInSpan,
  walkAst,
} from '../../../worlds/compiler/engine/pipeline.ts';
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

function lineSpanRange(
  source: string,
  span: Span | null
): { startLine: number; endLine: number } | null {
  if (!span) return null;
  const startLine = span.line;
  const slice = source.slice(span.start, Math.max(span.start, span.end));
  const extraLines = (slice.match(/\n/g) ?? []).length;
  return { startLine, endLine: startLine + extraLines };
}

function computeLineOffsets(source: string, lineNumber: number): { start: number; end: number } | null {
  if (lineNumber < 1) return null;
  let currentLine = 1;
  let start = 0;
  for (let i = 0; i <= source.length; i += 1) {
    const ch = i < source.length ? source[i] : '\n';
    if (ch === '\n') {
      if (currentLine === lineNumber) {
        return { start, end: i };
      }
      currentLine += 1;
      start = i + 1;
    }
  }
  return null;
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
  const level = useMemo(() => getCompilerLevel(activeLesson.id), [activeLesson.id]);

  const loadInitialDraft = useCallback(
    (lessonId: string): CompilerDraftPayload => {
      const parsed = parseCompilerDraft(getDraft(draftKey(lessonId)));
      if (parsed) {
        return parsed;
      }
      return {
        source: getCompilerLevel(lessonId).starterSource,
        loadedFromDemo: false,
        solvedBy: 'user',
      };
    },
    [getDraft]
  );

  const initialDraft = useMemo(() => loadInitialDraft(level.id), [loadInitialDraft, level.id]);

  const [source, setSource] = useState<string>(() => initialDraft.source);
  const [inputText, setInputText] = useState<string>(() => level.defaultInputs.join(', '));
  const [solvedBy, setSolvedBy] = useState<CompilerDraftOrigin>(() =>
    resolveCompilerDraftOrigin(initialDraft)
  );
  const [revealedHints, setRevealedHints] = useState<number>(0);
  const [signedView, setSignedView] = useState<boolean>(true);
  const [gradeResult, setGradeResult] = useState<CompilerGradeResult | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [machineDirty, setMachineDirty] = useState<boolean>(false);
  const [streamingLine, setStreamingLine] = useState<number | null>(null);
  const [spotlightLabel, setSpotlightLabel] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'mmio' | 'contrast'>('mmio');
  const [railContractOpen, setRailContractOpen] = useState<boolean>(true);
  const [railHintsOpen, setRailHintsOpen] = useState<boolean>(false);
  const [gradeCasesOpen, setGradeCasesOpen] = useState<boolean>(true);

  // 4-Stage Linked Selection State
  const [selectedAstNodeId, setSelectedAstNodeId] = useState<string | null>(null);
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [hoveredTokenId, setHoveredTokenId] = useState<string | null>(null);
  const [collapsedAstIds, setCollapsedAstIds] = useState<ReadonlySet<string>>(() => new Set());
  const [hoveredPixel, setHoveredPixel] = useState<{ x: number; y: number; color: number } | null>(
    null
  );

  const autoSolve = useAutoSolveRunner([level.id]);
  const isAutoRunning = autoSolve.status === 'running';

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
  const editorBodyRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const backdropRef = useRef<HTMLPreElement | null>(null);
  const tokenScrollRef = useRef<HTMLDivElement | null>(null);
  const asmScrollRef = useRef<HTMLDivElement | null>(null);

  // Reset local workbench state when switching lessons
  const prevLessonIdRef = useRef<string>(level.id);
  useEffect(() => {
    if (prevLessonIdRef.current === level.id) return;
    prevLessonIdRef.current = level.id;
    const nextDraft = loadInitialDraft(level.id);
    const nextInputs = level.defaultInputs.join(', ');
    setSource(nextDraft.source);
    setInputText(nextInputs);
    setSolvedBy(resolveCompilerDraftOrigin(nextDraft));
    setRevealedHints(0);
    setGradeResult(null);
    setIsPlaying(false);
    setMachineDirty(false);
    setStreamingLine(null);
    setSpotlightLabel(null);
    setInspectorTab('mmio');
    setRailHintsOpen(false);
    setGradeCasesOpen(true);
    setSelectedAstNodeId(null);
    setSelectedTokenId(null);
    setHoveredTokenId(null);
    setCollapsedAstIds(new Set());
    setMachine(buildFreshMachine(nextDraft.source, nextInputs));
  }, [level, loadInitialDraft, buildFreshMachine]);

  // Clear transient streaming/spotlight visuals if autoSolve exits running state
  useEffect(() => {
    if (autoSolve.status !== 'running') {
      setStreamingLine(null);
      setSpotlightLabel(null);
    }
  }, [autoSolve.status]);

  // Keep streaming line smoothly visible inside Stage 1 well without scrolling the outer window
  useEffect(() => {
    if (streamingLine === null || !editorBodyRef.current) return;
    editorBodyRef.current.scrollTop = editorBodyRef.current.scrollHeight;
  }, [streamingLine]);

  // Render live 16x16 MMIO framebuffer (also redraws when returning to MMIO tab)
  useEffect(() => {
    if (inspectorTab !== 'mmio') return;
    drawFramebufferCanvas(fbCanvasRef.current, machine.framebuffer, 12, true);
  }, [machine, inspectorTab]);

  // Render target thumbnail for C06
  useEffect(() => {
    if (inspectorTab !== 'mmio') return;
    if (level.targetFramebuffer) {
      drawFramebufferCanvas(targetFbCanvasRef.current, level.targetFramebuffer, 6, false);
    }
  }, [level.targetFramebuffer, inspectorTab]);

  // Stop auto-play when machine halts
  useEffect(() => {
    if (isPlaying && machine.halted) {
      setIsPlaying(false);
    }
  }, [isPlaying, machine.halted]);

  // Instruction animation timer (manual "动画" play button)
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
    autoSolve.markManualEdit();
    setStreamingLine(null);
    setSpotlightLabel(null);
    setSource(next);
    setSolvedBy('user');
    setGradeResult(null);
    setIsPlaying(false);
    setMachineDirty(true);
    setSelectedAstNodeId(null);
    setSelectedTokenId(null);
    onSaveDraft(draftKey(level.id), {
      source: next,
      loadedFromDemo: false,
      solvedBy: 'user',
    } satisfies CompilerDraftPayload);
  };

  const abortAutoIfRunning = useCallback(() => {
    if (autoSolve.status === 'running') {
      autoSolve.cancel();
      setStreamingLine(null);
      setSpotlightLabel(null);
    }
  }, [autoSolve]);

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
    abortAutoIfRunning();
    setIsPlaying(false);
    setMachineDirty(false);
    setMachine(buildFreshMachine(source, inputText));
  };

  const handleResetVm = () => {
    abortAutoIfRunning();
    setIsPlaying(false);
    setMachineDirty(false);
    setMachine(buildFreshMachine(source, inputText));
  };

  const handleResetLesson = useCallback(() => {
    autoSolve.reset();
    setIsPlaying(false);
    setStreamingLine(null);
    setSpotlightLabel(null);
    const starter = level.starterSource;
    const nextInputs = level.defaultInputs.join(', ');
    setSource(starter);
    setInputText(nextInputs);
    setSolvedBy('user');
    setGradeResult(null);
    setMachineDirty(false);
    setSelectedAstNodeId(null);
    setSelectedTokenId(null);
    setHoveredTokenId(null);
    setCollapsedAstIds(new Set());
    onSaveDraft(draftKey(level.id), {
      source: starter,
      loadedFromDemo: false,
      solvedBy: 'user',
    } satisfies CompilerDraftPayload);
    setMachine(buildFreshMachine(starter, nextInputs));
  }, [autoSolve, buildFreshMachine, level, onSaveDraft]);

  const handleStepPhase = () => {
    abortAutoIfRunning();
    setIsPlaying(false);
    const next = ensureReadyMachine(machine);
    if (!next) return;
    stepPhase(next);
    setMachine(next);
  };

  const handleStepInstruction = () => {
    abortAutoIfRunning();
    setIsPlaying(false);
    const next = ensureReadyMachine(machine);
    if (!next) return;
    stepInstruction(next);
    setMachine(next);
  };

  const handleRunAll = () => {
    abortAutoIfRunning();
    setIsPlaying(false);
    const next = ensureReadyMachine(machine);
    if (!next) return;
    runMachine(next, 50000);
    setMachine(next);
  };

  const handleTogglePlay = () => {
    abortAutoIfRunning();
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

  const handleStartAutoSolve = useCallback(() => {
    if (level.isSandbox) return;
    const targetLevelId = level.id;
    const plan = buildCompilerAutoSolvePlan(targetLevelId);
    const canonicalInputs = plan.defaultInputs.join(', ');

    setIsPlaying(false);
    setGradeResult(null);
    setGradeCasesOpen(true);
    setInspectorTab('mmio');
    setSelectedAstNodeId(null);
    setSelectedTokenId(null);
    setHoveredTokenId(null);
    setCollapsedAstIds(new Set());
    setSpotlightLabel(null);
    setStreamingLine(1);
    setInputText(canonicalInputs);
    setSolvedBy('auto');
    setMachineDirty(true);
    setSource('');

    const steps = createCompilerAutoSolveSteps(plan, {
      onStreamUpdate: (text, activeLine) => {
        setSource(text);
        setStreamingLine(activeLine);
        setSolvedBy('auto');
        setMachineDirty(true);
      },
      onStreamComplete: (finalSource) => {
        setSource(finalSource);
        setStreamingLine(null);
        setSolvedBy('auto');
        setMachineDirty(false);
        onSaveDraft(draftKey(targetLevelId), {
          source: finalSource,
          loadedFromDemo: false,
          solvedBy: 'auto',
        } satisfies CompilerDraftPayload);
        if (plan.compiled.assembled) {
          setMachine(createMachine(plan.compiled.assembled, { inputs: plan.defaultInputs }));
        }
      },
      onSpotlightAstNode: (spotlight) => {
        setStreamingLine(null);
        setCollapsedAstIds(new Set());
        setSelectedTokenId(null);
        setSelectedAstNodeId(spotlight.nodeId);
        setSpotlightLabel(spotlight.label);
      },
      onClearSpotlight: () => {
        setSelectedAstNodeId(null);
        setSpotlightLabel(null);
      },
      onMachineUpdate: (snapshot) => {
        setMachineDirty(false);
        setMachine(snapshot);
      },
    });

    autoSolve.start(steps);
  }, [autoSolve, level.id, level.isSandbox, onSaveDraft]);

  const handleStopAutoSolve = useCallback(() => {
    autoSolve.cancel();
    setStreamingLine(null);
    setSpotlightLabel(null);
  }, [autoSolve]);

  const handleLoadSandboxExample = () => {
    autoSolve.reset();
    setIsPlaying(false);
    const nextInputs = level.defaultInputs.join(', ');
    setSource(level.referenceSource);
    setInputText(nextInputs);
    setSolvedBy('user');
    setGradeResult(null);
    setMachineDirty(false);
    setSelectedAstNodeId(null);
    setSelectedTokenId(null);
    onSaveDraft(draftKey(level.id), {
      source: level.referenceSource,
      loadedFromDemo: false,
      solvedBy: 'user',
    } satisfies CompilerDraftPayload);
    setMachine(buildFreshMachine(level.referenceSource, nextInputs));
  };

  const handleSubmit = () => {
    if (autoSolve.status === 'running') {
      autoSolve.cancel();
    }
    setStreamingLine(null);
    setSpotlightLabel(null);
    setIsPlaying(false);

    const result = gradeCompilerLevel(level.id, source);
    setGradeResult(result);
    setGradeCasesOpen(true);
    setInspectorTab('mmio');

    if (compiled.ok && compiled.assembled) {
      setMachineDirty(false);
      const preview = buildFreshMachine(source, inputText);
      runMachine(preview, 50000);
      setMachine(preview);
    }

    if (result.passed && !level.isSandbox) {
      autoSolve.reset();
      const origin: CompilerDraftOrigin =
        solvedBy === 'auto' ? 'auto' : solvedBy === 'demo' ? 'demo' : 'user';
      onCompleteLesson({
        lessonId: level.id,
        completedAt: new Date().toISOString(),
        origin,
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
    if (streamingLine !== null) return null;
    if (hoveredToken) return hoveredToken.span;
    if (selectedAstNode) return selectedAstNode.span;
    if (selectedToken) return selectedToken.span;
    if (executingSourceMap) return executingSourceMap.sourceSpan;
    return null;
  }, [streamingLine, hoveredToken, selectedAstNode, selectedToken, executingSourceMap]);

  const streamingOffsets = useMemo(
    () => (streamingLine !== null ? computeLineOffsets(source, streamingLine) : null),
    [source, streamingLine]
  );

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
    if (isAutoRunning) return new Set<number>();
    const s = new Set<number>();
    for (const d of compiled.diagnostics) {
      if (d.span) s.add(d.span.line);
    }
    return s;
  }, [compiled.diagnostics, isAutoRunning]);

  const asmLines = useMemo(
    () => (compiled.assembly ? compiled.assembly.split('\n') : []),
    [compiled.assembly]
  );

  // Keep active source line visible inside Stage 1 bounded well without scrolling outer window
  useEffect(() => {
    if (streamingLine !== null || !activeLinesRange || !editorBodyRef.current) return;
    const container = editorBodyRef.current;
    const lineHeight = 20;
    const topPadding = 8;
    const targetTop = topPadding + (activeLinesRange.startLine - 1) * lineHeight;
    const targetBottom = targetTop + lineHeight;
    if (
      targetTop < container.scrollTop + 8 ||
      targetBottom > container.scrollTop + container.clientHeight - 8
    ) {
      container.scrollTop = Math.max(0, targetTop - container.clientHeight / 2 + lineHeight / 2);
    }
  }, [activeLinesRange, streamingLine]);

  // Keep linked Token capsule visible inside Stage 2 bounded well without scrolling outer window
  useEffect(() => {
    if (!tokenScrollRef.current || (!selectedTokenId && !selectedAstNodeId)) return;
    const container = tokenScrollRef.current;
    const target =
      container.querySelector<HTMLElement>('[data-selected="true"]') ??
      container.querySelector<HTMLElement>('[data-in-span="true"]');
    if (!target) return;
    const cRect = container.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    if (tRect.top < cRect.top + 6 || tRect.bottom > cRect.bottom - 6) {
      const offsetTop = tRect.top - cRect.top + container.scrollTop;
      container.scrollTop = Math.max(0, offsetTop - container.clientHeight / 2 + tRect.height / 2);
    }
  }, [selectedTokenId, selectedAstNodeId, highlightedTokenIds]);

  // Smoothly scroll Stage 4 assembly well to keep linked spotlight block visible without jumping window
  useEffect(() => {
    if (!asmScrollRef.current) return;
    const container = asmScrollRef.current;
    let targetLine: number | null = null;
    if (selectedSourceMap) {
      targetLine = selectedSourceMap.asmStartLine;
    } else if (machine.cycle > 0 && compiled.assembled) {
      const entry = Object.entries(compiled.assembled.lineToAddr).find(
        ([, addr]) => addr === activePcAddr
      );
      if (entry) {
        targetLine = Number(entry[0]);
      }
    }
    if (targetLine === null) return;
    const row = container.querySelector<HTMLElement>(`[data-asm-line="${targetLine}"]`);
    if (!row) return;
    const cRect = container.getBoundingClientRect();
    const rRect = row.getBoundingClientRect();
    if (rRect.top < cRect.top + 8 || rRect.bottom > cRect.bottom - 8) {
      const offsetTop = rRect.top - cRect.top + container.scrollTop;
      container.scrollTop = Math.max(0, offsetTop - container.clientHeight / 3);
    }
  }, [selectedSourceMap, activePcAddr, machine.cycle, compiled.assembled]);

  const handleSelectToken = (tok: Token) => {
    setSpotlightLabel(null);
    setSelectedTokenId(tok.id);
    if (compiled.ast) {
      const deepest = findDeepestAstNodeAtOffset(compiled.ast, tok.span.start);
      setSelectedAstNodeId(deepest?.nodeId ?? null);
    }
  };

  const handleSelectAstNode = (node: AstNode) => {
    setSpotlightLabel(null);
    setSelectedAstNodeId(node.nodeId);
    setSelectedTokenId(null);
  };

  const handleSelectAsmLine = (lineNum: number) => {
    setSpotlightLabel(null);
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

  const stepDisabled = isAutoRunning || !compiled.ok || (machine.halted && !machineDirty);
  const vmStateKind = machine.fault
    ? 'fault'
    : machine.halted
      ? 'halted'
      : compiled.ok
        ? 'ready'
        : 'idle';

  // Format linked status summary across all 4 compiler stages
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

  const submissionBanner: SubmissionBannerState | null = useMemo(() => {
    if (!gradeResult) return null;
    const totalExecInstructions = gradeResult.cases.reduce((acc, c) => acc + c.instructions, 0);
    const peakDepth = gradeResult.cases.reduce((acc, c) => Math.max(acc, c.maxCallDepth), 0);
    const compiledInsns = compiled.assembled?.instructions.length ?? 0;

    if (gradeResult.passed) {
      const metrics: string[] = [
        `${gradeResult.passedCount}/${gradeResult.totalCount} 用例通过`,
        compiledInsns > 0
          ? `编译 ${compiledInsns} 指令 · 执行 ${totalExecInstructions} 步`
          : `执行 ${totalExecInstructions} 指令`,
        `峰值栈深 ${peakDepth}`,
      ];
      return {
        kind: 'pass',
        title: level.isSandbox ? '沙盒编译与运行校验通过' : `${level.id} 判题通过`,
        detail: gradeResult.summary,
        metrics,
      };
    }

    return {
      kind: 'fail',
      title:
        gradeResult.diagnostics.length > 0 ? '编译或结构校验未通过' : '测试用例未全部通过',
      detail: gradeResult.summary,
      metrics:
        gradeResult.totalCount > 0
          ? [`${gradeResult.passedCount}/${gradeResult.totalCount} 用例通过`]
          : undefined,
    };
  }, [gradeResult, compiled.assembled, level.id, level.isSandbox]);

  const headerStatusBadge = useMemo(() => {
    if (isAutoRunning) {
      return (
        <span className="cw-badge cw-badge-compact cw-badge-autosolve">
          {spotlightLabel ? `聚光灯 · ${spotlightLabel}` : '自动演示'}
        </span>
      );
    }
    if (!compiled.ok) {
      return (
        <span className="cw-badge cw-badge-compact cw-badge-warning">
          {compiled.diagnostics.length} 处诊断
        </span>
      );
    }
    return null;
  }, [isAutoRunning, spotlightLabel, compiled.ok, compiled.diagnostics.length]);

  const leftPane = (
    <LessonRail
      stage="compiler"
      lessons={lessons}
      activeLessonId={activeLesson.id}
      completions={completions}
      unlockMode={unlockMode}
      onSelectLesson={onSelectLesson}
      extraContent={
        <div className="mc-rail-brief">
          <div className="mc-rail-section">
            <div className="mc-rail-section-head">
              <button
                type="button"
                className="mc-rail-collapse-btn"
                aria-expanded={railContractOpen}
                onClick={() => setRailContractOpen((open) => !open)}
              >
                {railContractOpen ? (
                  <ChevronDown size={12} aria-hidden="true" />
                ) : (
                  <ChevronRight size={12} aria-hidden="true" />
                )}
                <span>任务契约</span>
              </button>
              <button
                type="button"
                className="cw-btn mc-rail-stage-link"
                onClick={() => onNavigateStage('risc')}
              >
                ← CS-RISC
              </button>
            </div>
            {railContractOpen ? (
              <ul className="mc-contract-list">
                {level.ioContract.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="mc-rail-section">
            <div className="mc-rail-section-head">
              <button
                type="button"
                className="mc-rail-collapse-btn"
                aria-expanded={railHintsOpen}
                onClick={() => setRailHintsOpen((open) => !open)}
              >
                {railHintsOpen ? (
                  <ChevronDown size={12} aria-hidden="true" />
                ) : (
                  <ChevronRight size={12} aria-hidden="true" />
                )}
                <span>
                  提示 ({revealedHints}/{level.hints.length})
                </span>
              </button>
              {revealedHints < level.hints.length ? (
                <button
                  type="button"
                  className="cw-btn mc-rail-stage-link"
                  onClick={() => {
                    setRailHintsOpen(true);
                    setRevealedHints((h) => Math.min(level.hints.length, h + 1));
                  }}
                >
                  +提示
                </button>
              ) : null}
            </div>
            {railHintsOpen ? (
              revealedHints === 0 ? (
                <p className="mc-empty-hint mc-empty-hint-tight">
                  点击 Token / AST / 汇编行触发四段联动；点击「+提示」逐条展开思路。
                </p>
              ) : (
                <ul className="mc-contract-list">
                  {level.hints.slice(0, revealedHints).map((hint, idx) => (
                    <li key={idx}>{hint}</li>
                  ))}
                </ul>
              )
            ) : null}
          </div>
        </div>
      }
    />
  );

  const centerPane = (
    <>
      <LessonActionHeader
        lesson={activeLesson}
        completions={completions}
        unlockMode={unlockMode}
        autoSolve={autoSolve}
        onAutoSolve={!level.isSandbox ? handleStartAutoSolve : undefined}
        onStopAutoSolve={handleStopAutoSolve}
        onReset={handleResetLesson}
        onSubmit={!level.isSandbox ? handleSubmit : undefined}
        onNextLesson={(target) => onNavigateStage(target.stage, target.lesson.id)}
        submitLabel="提交判题"
        statusBadge={headerStatusBadge}
        submission={submissionBanner}
        extraActions={
          level.isSandbox ? (
            <>
              <button
                type="button"
                className="cw-btn cw-btn-sm"
                data-testid="compiler-sandbox-example-btn"
                onClick={handleLoadSandboxExample}
                title="载入沙盒综合示例（ref 引用传递 + 递归 + 像素绘图）"
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>载入示例</span>
              </button>
              <button
                type="button"
                className="cw-btn cw-btn-sm cw-btn-computing"
                data-testid="submit-grade-btn"
                onClick={handleSubmit}
              >
                <CheckCircle2 size={13} aria-hidden="true" />
                <span>编译校验</span>
              </button>
            </>
          ) : undefined
        }
      />

      <div
        className="cw-cockpit-body mc-center-body cw-dot-grid"
        aria-label="Mini-C 四段编译联动实验区"
      >
        {/* Slim Single-Row Execution & 4-Panel Link Status Bar */}
        <div className="mc-toolbar">
          <div className="mc-toolbar-group">
            <button
              type="button"
              className="cw-btn cw-btn-xs mc-exec-btn"
              onClick={handleCompileAndLoad}
              disabled={isAutoRunning || !compiled.ok}
              title="完整执行 词法 → AST → CS-RISC 汇编 → 机器码 并载入虚拟机"
            >
              <Hammer size={12} aria-hidden="true" />
              <span>编译载入</span>
            </button>
            <button
              type="button"
              className="cw-btn cw-btn-xs mc-exec-btn"
              onClick={handleStepPhase}
              disabled={stepDisabled}
              title="推进一个微架构阶段：FETCH → DECODE → EXECUTE"
            >
              <StepForward size={12} aria-hidden="true" />
              <span>微拍</span>
            </button>
            <button
              type="button"
              className="cw-btn cw-btn-xs mc-exec-btn"
              onClick={handleStepInstruction}
              disabled={stepDisabled}
              title="单步执行 1 条 CS-RISC-16 指令"
            >
              <FastForward size={12} aria-hidden="true" />
              <span>单步</span>
            </button>
            <button
              type="button"
              className="cw-btn cw-btn-xs mc-exec-btn"
              onClick={handleTogglePlay}
              disabled={isAutoRunning || !compiled.ok}
              title="逐条指令动画连续执行"
            >
              {isPlaying ? (
                <Pause size={12} aria-hidden="true" />
              ) : (
                <Play size={12} aria-hidden="true" />
              )}
              <span>{isPlaying ? '暂停' : '动画'}</span>
            </button>
            <button
              type="button"
              className="cw-btn cw-btn-xs cw-btn-computing mc-exec-btn"
              onClick={handleRunAll}
              disabled={stepDisabled}
              data-testid="compiler-run-btn"
              title="在 CS-RISC-16 虚拟机中全速执行至 HLT"
            >
              <Play size={12} aria-hidden="true" />
              <span>运行</span>
            </button>
            <button
              type="button"
              className="cw-btn cw-btn-xs mc-exec-btn"
              onClick={handleResetVm}
              disabled={isAutoRunning}
              title="复位 CS-RISC-16 虚拟机 PC 与寄存器（保留当前源码）"
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>复位 VM</span>
            </button>
          </div>

          <div
            className="mc-link-pill"
            data-testid="compiler-link-status"
            data-active={linkSummary ? 'true' : 'false'}
            data-spotlight={spotlightLabel ? 'true' : undefined}
            title={linkSummary || '点击任意 Token、AST 节点或汇编行查看四段同步映射'}
          >
            <span className="mc-link-pill-tag">
              {spotlightLabel ? '✦ 聚光灯' : '四段联动'}
            </span>
            <span className="mc-link-pill-text cw-mono">
              {linkSummary || '点击 Token / AST / 汇编行实时联动高亮'}
            </span>
          </div>

          <div className="mc-toolbar-telemetry cw-mono">
            <span className="mc-toolbar-state-dot" data-state={vmStateKind} aria-hidden="true" />
            <span>
              PC={formatHex12(activePcAddr)} · {machine.phase} · {machine.instructionCount}i
            </span>
          </div>
        </div>

        {/* 2×2 Synchronized 4-Stage Matrix (All 4 stages simultaneously visible without page scroll) */}
        <div
          className="cw-cockpit-split mc-stage-matrix"
          data-testid="compiler-stage-matrix"
        >
          {/* Top-Left: Stage 1 · Mini-C Source Editor */}
          <section
            className="mc-stage-card mc-stage-source"
            aria-label="阶段 1：Mini-C 源码编辑器"
            data-testid="compiler-source-panel"
            data-spotlight={spotlightLabel ? 'true' : undefined}
            data-active-span={
              activeSourceSpan ? `${activeSourceSpan.start}:${activeSourceSpan.end}` : ''
            }
          >
            <div className="mc-stage-header">
              <div className="mc-stage-header-main">
                <span className="mc-stage-step-pill">Stage 1</span>
                <strong className="mc-stage-title">Mini-C 源码（{level.id}）</strong>
                {solvedBy === 'auto' ? (
                  <span className="cw-badge cw-badge-compact cw-badge-autosolve">
                    ✦ 自动通关源码
                  </span>
                ) : solvedBy === 'demo' ? (
                  <span className="cw-badge cw-badge-compact cw-badge-warning">
                    ◈ 官方参考演示
                  </span>
                ) : null}
                {streamingLine !== null ? (
                  <span className="cw-badge cw-badge-compact cw-badge-autosolve cw-mono">
                    L{streamingLine}
                  </span>
                ) : null}
              </div>
              <span
                className="mc-stage-header-note cw-mono"
                title="全真实四段编译 · 零 AST 解释器"
              >
                {sourceLines.length} 行
              </span>
            </div>

            <div ref={editorBodyRef} className="mc-editor-body cw-pane-scroll">
              <div className="mc-gutter" aria-hidden="true">
                {sourceLines.map((_, idx) => {
                  const lineNum = idx + 1;
                  const isErr = errorLines.has(lineNum);
                  const isStreaming = streamingLine === lineNum;
                  const isActive =
                    !isStreaming &&
                    activeLinesRange !== null &&
                    lineNum >= activeLinesRange.startLine &&
                    lineNum <= activeLinesRange.endLine;
                  return (
                    <div
                      key={lineNum}
                      className="mc-gutter-line"
                      data-active={isActive}
                      data-streaming={isStreaming || undefined}
                      data-error={isErr}
                    >
                      {lineNum}
                    </div>
                  );
                })}
              </div>

              <div className="mc-editor-layer-wrap">
                <pre ref={backdropRef} className="mc-editor-backdrop" aria-hidden="true">
                  {streamingOffsets ? (
                    <>
                      {source.slice(0, streamingOffsets.start)}
                      <mark className="mc-source-mark" data-streaming="true">
                        {source.slice(streamingOffsets.start, streamingOffsets.end) || ' '}
                      </mark>
                      {source.slice(streamingOffsets.end)}
                    </>
                  ) : activeSourceSpan ? (
                    <>
                      {source.slice(0, activeSourceSpan.start)}
                      <mark
                        className="mc-source-mark"
                        data-spotlight={spotlightLabel ? 'true' : undefined}
                      >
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

            {!isAutoRunning && compiled.diagnostics.length > 0 ? (
              <div className="mc-diag-list" role="alert" data-testid="compiler-diagnostics">
                {compiled.diagnostics.map((diag, idx) => (
                  <div key={idx} className="mc-diag-item">
                    <span className="cw-badge cw-badge-compact cw-badge-warning">
                      {stageLabelZh(diag.stage)}
                    </span>
                    <span>{diag.message}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </section>

          {/* Top-Right: Stage 4 · Generated CS-RISC-16 Target Assembly (Side-by-Side with Source) */}
          <section
            className="mc-stage-card mc-stage-asm"
            aria-label="阶段 4：生成的 CS-RISC-16 汇编"
            data-testid="compiler-asm-view"
            data-spotlight={spotlightLabel ? 'true' : undefined}
          >
            <div className="mc-stage-header">
              <div className="mc-stage-header-main">
                <span className="mc-stage-step-pill">Stage 4</span>
                <strong className="mc-stage-title">CS-RISC-16 目标汇编</strong>
                {compiled.assembled ? (
                  <span className="cw-badge cw-badge-compact cw-mono">
                    {compiled.assembled.instructions.length} 指令
                  </span>
                ) : null}
              </div>
              <span className="cw-mono mc-stage-header-note">
                PC={formatHex12(activePcAddr)}
              </span>
            </div>

            <div ref={asmScrollRef} className="mc-asm-scroll cw-pane-scroll">
              {asmLines.length === 0 ? (
                <p className="mc-empty-hint">
                  {streamingLine !== null
                    ? '源码流式输入完成后将自动编译生成 CS-RISC-16 目标汇编与机器地址映射...'
                    : '编译通过后将在此展示生成的 CS-RISC-16 汇编与机器地址映射。'}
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

          {/* Bottom-Left: Stage 2 · Lexer Token Capsules */}
          <section
            className="mc-stage-card mc-stage-tokens"
            aria-label="阶段 2：词法 Token 流"
            data-testid="compiler-token-view"
            data-spotlight={spotlightLabel ? 'true' : undefined}
          >
            <div className="mc-stage-header">
              <div className="mc-stage-header-main">
                <span className="mc-stage-step-pill">Stage 2</span>
                <strong className="mc-stage-title">词法 Token 胶囊流</strong>
                <span className="cw-badge cw-badge-compact cw-mono">
                  {compiled.tokens.length} 项
                </span>
              </div>
              <span className="mc-stage-header-note">悬停/点击联动</span>
            </div>
            <div ref={tokenScrollRef} className="mc-token-stream cw-pane-scroll">
              {compiled.tokens.length === 0 ? (
                <span className="mc-empty-hint">（暂无 Token）</span>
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
                    onMouseLeave={() =>
                      setHoveredTokenId((prev) => (prev === tok.id ? null : prev))
                    }
                    onClick={() => handleSelectToken(tok)}
                  >
                    <span>{tok.value}</span>
                  </button>
                ))
              )}
            </div>
          </section>

          {/* Bottom-Right: Stage 3 · Interactive AST Parse Tree */}
          <section
            className="mc-stage-card mc-stage-ast"
            aria-label="阶段 3：交互式解析树 AST"
            data-testid="compiler-ast-view"
            data-spotlight={spotlightLabel ? 'true' : undefined}
          >
            <div className="mc-stage-header">
              <div className="mc-stage-header-main">
                <span className="mc-stage-step-pill">Stage 3</span>
                <strong className="mc-stage-title">交互式 AST 解析树</strong>
              </div>
              <div className="mc-toolbar-group">
                <button
                  type="button"
                  className="cw-btn cw-btn-xs mc-stage-mini-btn"
                  onClick={handleExpandAllAst}
                >
                  展开
                </button>
                <button
                  type="button"
                  className="cw-btn cw-btn-xs mc-stage-mini-btn"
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
              isAutoSpotlight={spotlightLabel !== null}
              isStreaming={streamingLine !== null}
              collapsedIds={collapsedAstIds}
              onToggleCollapse={handleToggleCollapseAst}
              onSelectNode={handleSelectAstNode}
            />
          </section>
        </div>

        {/* Compact Bounded Per-Case Grading Strip (shown after Submit without causing page overflow) */}
        {gradeResult ? (
          <section
            className="mc-grade-card"
            data-passed={gradeResult.passed}
            data-testid="compiler-grade-result"
            role="status"
            aria-label="判题用例明细"
          >
            <div className="mc-grade-head">
              <span className="mc-grade-summary" title={gradeResult.summary}>
                {gradeResult.summary}
              </span>
              <div className="mc-toolbar-group">
                <span
                  className={`cw-badge cw-badge-compact cw-mono ${
                    gradeResult.passed ? 'cw-badge-success' : 'cw-badge-warning'
                  }`}
                >
                  {gradeResult.passedCount}/{gradeResult.totalCount} 通过
                </span>
                {gradeResult.cases.length > 0 ? (
                  <button
                    type="button"
                    className="cw-btn cw-btn-xs mc-stage-mini-btn"
                    onClick={() => setGradeCasesOpen((open) => !open)}
                  >
                    {gradeCasesOpen ? '收起' : '明细'}
                  </button>
                ) : null}
              </div>
            </div>
            {gradeCasesOpen && gradeResult.cases.length > 0 ? (
              <div className="mc-grade-cases">
                {gradeResult.cases.map((c) => (
                  <div key={c.id} className="mc-case-row">
                    <div className="mc-case-copy">
                      <strong className="cw-mono">{c.label}</strong>
                      {c.hidden ? (
                        <span className="cw-badge cw-badge-compact">隐藏</span>
                      ) : null}
                      <span className="mc-case-detail" title={c.detail}>
                        {c.detail}
                      </span>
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
            ) : null}
          </section>
        ) : null}
      </div>
    </>
  );

  const rightPane = (
    <>
      {/* Runtime Fault Banner */}
      {machine.fault ? (
        <div className="mc-fault-banner" role="alert">
          硬件故障 [{machine.fault.code}]：{machine.fault.message}
        </div>
      ) : null}

      {/* Top (flex-shrink: 0, ~165px): Compact CS-RISC-16 Registers & FLAGS */}
      <div className="mc-inspector-well mc-inspector-regs">
        <div className="mc-section-title mc-inspector-head">
          <span>CS-RISC-16 寄存器与 FLAGS</span>
          <div className="mc-toolbar-group">
            <span className="cw-mono mc-stage-header-note">
              {machine.halted ? 'HLT' : machine.phase} · {machine.instructionCount}i
            </span>
            <button
              type="button"
              className="cw-btn cw-btn-xs mc-stage-mini-btn"
              onClick={() => setSignedView((v) => !v)}
            >
              {signedView ? 'I16' : 'U16'}
            </button>
          </div>
        </div>
        <div className="mc-reg-grid">
          {(
            [
              REG.R0,
              REG.R1,
              REG.R2,
              REG.R3,
              REG.R4,
              REG.R5,
              REG.R6,
              REG.R7,
            ] as const
          ).map((regId) => (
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
        <div className="mc-reg-special-grid">
          {([REG.SP, REG.FP, REG.PC] as const).map((regId) => (
            <div
              key={regId}
              className="mc-reg-cell mc-reg-cell-special"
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

      {/* Middle (flex: 1; min-height: 130px; overflow: hidden): Live Call Stack Frames */}
      <div
        className="mc-inspector-well mc-inspector-stack"
        data-testid="compiler-stack-panel"
      >
        <div className="mc-section-title mc-inspector-head">
          <span>实时调用栈帧（RA / FP / ref）</span>
          <span className="cw-mono mc-stage-header-note">
            深度 {machine.callFrames.length} · 峰值 {machine.stats.maxCallDepth}
          </span>
        </div>

        <div className="mc-frame-list cw-pane-scroll">
          {machine.callFrames.length === 0 ? (
            <p className="mc-empty-hint mc-empty-hint-tight">
              {machine.halted
                ? `程序已停机（历史峰值深度 ${machine.stats.maxCallDepth} 层，CALL ${machine.stats.callCount} 次）。点击「复位 VM」+「单步」可逐层透视栈帧与 ref 引用指针。`
                : '位于 0x000 引导入口。点击「单步」进入 main() 或递归/引用函数，此处将实时展开每层栈帧。'}
            </p>
          ) : (
            machine.callFrames.map((frame) => {
              const fnMeta = compiled.functions[frame.functionName];
              return (
                <div
                  key={`${frame.index}-${frame.fp}`}
                  className="mc-frame-card"
                  data-top={frame.index === 0}
                >
                  <div className="mc-frame-head">
                    <span className="cw-mono mc-frame-name">
                      #{frame.index} {frame.functionName}()
                    </span>
                    <span className="cw-badge cw-badge-compact cw-mono">
                      FP={formatHex12(frame.fp)}
                    </span>
                  </div>
                  <div className="cw-mono mc-meta-line">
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
                            <span
                              key={`${loc.name}-${loc.offsetFromFp}`}
                              className="mc-slot-pill"
                            >
                              {loc.name}[{loc.arraySize}]@{formatHex12(baseAddr)}
                            </span>
                          );
                        }
                        const slotAddr = (frame.fp + loc.offsetFromFp) & 0xfff;
                        const rawVal = readMemoryWord(machine, slotAddr);
                        return (
                          <span
                            key={`${loc.name}-${loc.offsetFromFp}`}
                            className="mc-slot-pill"
                          >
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
            })
          )}
        </div>
      </div>

      {/* Bottom (flex: 1.25; min-height: 170px; overflow: hidden): Tabbed Panel (MMIO 与显存 | 任务与对照) */}
      <div className="mc-inspector-well mc-inspector-bottom">
        <div className="mc-inspector-tabbar" role="tablist" aria-label="外设显存与课程对照切换">
          <button
            type="button"
            role="tab"
            className="mc-inspector-tab"
            data-testid="compiler-inspector-tab-mmio"
            aria-selected={inspectorTab === 'mmio'}
            data-active={inspectorTab === 'mmio'}
            onClick={() => setInspectorTab('mmio')}
          >
            MMIO 与显存
          </button>
          <button
            type="button"
            role="tab"
            className="mc-inspector-tab"
            data-testid="compiler-inspector-tab-contrast"
            aria-selected={inspectorTab === 'contrast'}
            data-active={inspectorTab === 'contrast'}
            onClick={() => setInspectorTab('contrast')}
          >
            任务与对照
          </button>
        </div>

        {inspectorTab === 'mmio' ? (
          <div
            className="mc-inspector-tab-body cw-pane-scroll"
            role="tabpanel"
            data-testid="compiler-mmio-panel"
          >
            <div className="mc-io-pair">
              <label className="mc-input-label">
                <span>in() [0xE02]</span>
                <input
                  type="text"
                  className="mc-input-field"
                  value={inputText}
                  onChange={(e) => {
                    abortAutoIfRunning();
                    setInputText(e.target.value);
                    setMachineDirty(true);
                  }}
                />
              </label>

              <div className="mc-io-out-col">
                <div className="mc-io-label-row">
                  <span>out() [0xE00]</span>
                  <span className="cw-mono mc-stage-header-note">{machine.outNum.length} 项</span>
                </div>
                <div className="mc-console-box" data-testid="compiler-out-num">
                  {machine.outNum.length === 0
                    ? '（尚无输出）'
                    : machine.outNum.map((v) => (signedView ? toI16(v) : v)).join(', ')}
                </div>
              </div>
            </div>

            {machine.outChar.length > 0 ? (
              <div className="mc-outchar-strip">
                <span className="mc-stage-header-note cw-mono">outc() [0xE01]</span>
                <span className="cw-mono">{machine.outChar}</span>
              </div>
            ) : null}

            <div className="mc-fb-section">
              <div className="mc-io-label-row">
                <span>16×16 显存 [0xF00–0xFFF]</span>
                <span className="cw-mono mc-stage-header-note">
                  {hoveredPixel
                    ? `(${hoveredPixel.x},${hoveredPixel.y}) ${formatHex12(
                        MEM_MAP.FB_START + hoveredPixel.y * 16 + hoveredPixel.x
                      )}=${hoveredPixel.color}`
                    : 'pixel(x,y,c)'}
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

                <div className="mc-fb-side">
                  {level.targetFramebuffer ? (
                    <div className="mc-fb-target-wrap">
                      <span className="mc-fb-side-label">目标图案</span>
                      <canvas
                        ref={targetFbCanvasRef}
                        width={96}
                        height={96}
                        className="mc-fb-target-canvas"
                        aria-label="C06 目标像素图案预览"
                      />
                    </div>
                  ) : (
                    <span className="mc-fb-side-label">
                      {hoveredPixel ? PALETTE_16_NAMES[hoveredPixel.color] : '16 色调色板'}
                    </span>
                  )}

                  <div className="mc-palette-strip" aria-label="16 色调色板索引">
                    {PALETTE_16.map((hex, idx) => {
                      const lightBg =
                        idx === 1 || idx === 5 || idx === 9 || idx === 10 || idx === 14;
                      return (
                        <span
                          key={idx}
                          className="mc-swatch"
                          style={{
                            backgroundColor: hex,
                            color: lightBg ? PALETTE_16[0] : PALETTE_16[1],
                          }}
                          title={`色号 ${idx}: ${PALETTE_16_NAMES[idx]} (${hex})`}
                        >
                          {idx}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            className="mc-inspector-tab-body mc-inspector-contrast-wrap cw-pane-scroll"
            role="tabpanel"
            data-testid="compiler-contrast-panel"
          >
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
            <div className="mc-contrast-contract">
              <div className="mc-io-label-row">
                <span>本关契约与要点</span>
                <span className="cw-mono mc-stage-header-note">{level.id}</span>
              </div>
              <ul className="mc-contract-list">
                {level.ioContract.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </>
  );

  return (
    <WorkbenchLayout
      dataWorkbench="compiler"
      track="computing"
      left={leftPane}
      center={centerPane}
      right={rightPane}
    />
  );
}
