import { useEffect, useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { PixelCoordinates } from '../../../platform/ui/PixelCoordinates.tsx';
import { CodeEditor } from '../../../platform/ui/CodeEditor.tsx';
import { Button, ChipPanel, Segmented, Tabs } from '../../../platform/ui/kit.tsx';
import { PALETTE_16, formatHex12, toI16 } from '../../cpu/engine/isa.ts';
import { COMPILER_LEVEL_BY_ID } from '../levels/compilerLevels.ts';
import {
  diagnosticLines,
  execAsmLine,
  execNodeId,
  execSourceLine,
  linkedView,
  publicCases,
  selectionForAsmLine,
  type CompilerAction,
  type CompilerSelection,
  type CompilerState,
  type CompilerTab,
} from '../levels/compilerRuntime.ts';
import { AsmList, AstOutline, TokenList } from './StageViews.tsx';
import './compiler.css';

const PLAY_INTERVAL_MS = 260;

const STAGE_NAMES: Record<string, string> = { lexer: '词法', parser: '语法', semantic: '语义', assembler: '汇编' };

function TargetPreview({ target, actual, pixel, onPick }: { target: readonly number[]; actual: Uint8Array | null; pixel?: number; onPick?: (index: number) => void }) {
  return (
    <div className="mc-target" aria-label="目标图案与当前显存">
      {[
        { title: '目标', px: target },
        { title: '当前', px: actual ? Array.from(actual) : null },
      ].map(({ title, px }) => (
        <figure key={title} className="mc-target__fig">
          <div className="mc-target__grid" data-pick={Boolean(onPick)} onClick={e => {
            const i = (e.target as HTMLElement).dataset.index;
            if (i !== undefined) onPick?.(Number(i));
          }}>
            {Array.from({ length: 256 }, (_, i) => (
              <span key={i} data-index={i} data-selected={i === pixel} style={{ background: px && px[i] ? PALETTE_16[px[i]] : undefined }} />
            ))}
          </div>
          <figcaption>{title}</figcaption>
        </figure>
      ))}
    </div>
  );
}

/** Mini-C editor, the three compiler-stage views and run controls shared by every Mini-C level. */
export function CompilerWorkbench({ state, dispatch, autoPlaying, grade }: LevelViewProps<CompilerState, CompilerAction>) {
  const spec = COMPILER_LEVEL_BY_ID[state.levelId];
  const { compiled } = state;
  const m = state.machine;
  const view = useMemo(() => linkedView(state), [state.compiled, state.selection, state.source]);
  const pixel = state.selection?.kind === 'pixel' ? state.selection.index : undefined;
  const store = pixel !== undefined ? m?.pixelStores[pixel] : undefined;
  const line = store && view.sourceLines[0];
  const execLine = pixel === undefined ? execAsmLine(state) : null;
  const execSrc = execSourceLine(state);
  const execNode = execNodeId(state);
  const cases = publicCases(spec);
  const failFocus = grade && !grade.passed ? (grade.focus as { kind?: string; publicIndex?: number } | undefined) : undefined;
  const select = (selection: CompilerSelection) => dispatch({ type: 'select', selection });
  const pick = (index: number) => select({ kind: 'pixel', index });
  const canRun = compiled.ok && !autoPlaying;

  useEffect(() => {
    if (!state.playing) return undefined;
    const id = window.setInterval(() => dispatch({ type: 'step' }), PLAY_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [state.playing, dispatch]);

  const marks = { exec: execSrc, reveal: line, linked: view.sourceLines, errors: diagnosticLines(compiled) };
  const status = !compiled.ok
    ? `编译失败：${compiled.diagnostics.length} 处错误`
    : !m
      ? `编译成功：${compiled.tokens.length} 个单词，${compiled.assembled?.instructions.length ?? 0} 条指令`
      : m.fault
        ? `故障：${m.fault.message}`
        : m.halted
          ? `已停机，共执行 ${m.instructionCount} 条指令`
          : `正在执行第 ${execSrc ?? '?'} 行，已走 ${m.instructionCount} 条指令`;

  const tabs: { value: CompilerTab; label: string; testId: string }[] = [
    { value: 'tokens', label: `词法 ${compiled.tokens.length}`, testId: 'compiler-tab-tokens' },
    { value: 'ast', label: '语法树', testId: 'compiler-tab-ast' },
    { value: 'asm', label: `汇编 ${compiled.assembled?.instructions.length ?? 0}`, testId: 'compiler-tab-asm' },
  ];

  return (
    <div className="mc" data-testid="compiler-panel">
      <ChipPanel
        className="mc__editor"
        title="Mini-C 源码"
        bodyClassName="mc__editor-body"
        actions={
          <Button size="sm" variant="quiet" onClick={() => dispatch({ type: 'compile' })} disabled={autoPlaying} data-testid="compiler-compile">
            编译
          </Button>
        }
      >
        <CodeEditor
          value={state.source}
          onChange={(source) => dispatch({ type: 'edit', source })}
          onCursorLine={(line) => {
            if (state.selection?.kind !== 'line' || state.selection.line !== line) select({ kind: 'line', line });
          }}
          language="minic"
          readOnly={autoPlaying}
          marks={marks}
          ariaLabel="Mini-C 代码编辑器"
          testId="compiler-editor"
        />
        {compiled.diagnostics.length > 0 ? (
          <ul className="mc__diag" data-testid="compiler-diagnostics">
            {compiled.diagnostics.slice(0, 3).map((d, i) => (
              <li key={i}>
                <span className="mono">
                  {STAGE_NAMES[d.stage] ?? d.stage}
                  {d.span ? ` 第 ${d.span.line} 行` : ''}
                </span>{' '}
                {d.message}
              </li>
            ))}
          </ul>
        ) : null}
      </ChipPanel>

      <ChipPanel
        className="mc__stages"
        title={<Tabs aria-label="编译阶段" value={state.tab} tabs={tabs} onChange={(tab) => dispatch({ type: 'tab', tab })} />}
        bodyClassName="mc__stages-body"
      >
        {state.tab === 'tokens' ? <TokenList tokens={compiled.tokens} view={view} onSelect={select} /> : null}
        {state.tab === 'ast' ? <AstOutline ast={compiled.ast} view={view} execNodeId={execNode} onSelect={select} /> : null}
        {state.tab === 'asm' ? <AsmList assembly={compiled.assembly} view={view} execLine={execLine} onSelectLine={(line) => select(selectionForAsmLine(compiled, line))} /> : null}
      </ChipPanel>

      <ChipPanel className="mc__run" title="在 CS-RISC-16 上运行">
        <div className="mc__row">
          <span className="faint">输入</span>
          {cases.length > 0 ? (
            <Segmented
              aria-label="选择测试输入"
              value={state.inputCase}
              onChange={(index) => dispatch({ type: 'selectInputs', index })}
              options={cases.map((tc, i) => ({
                value: i,
                label: (tc.inputs ?? spec.defaultInputs).map((v) => toI16(v)).join(', ') || '无输入',
                testId: `compiler-input-${i}`,
              }))}
            />
          ) : (
            <span className="mono">{spec.defaultInputs.join(', ') || '无'}</span>
          )}
          {failFocus?.kind === 'case' && failFocus.publicIndex !== undefined && failFocus.publicIndex >= 0 && failFocus.publicIndex !== state.inputCase ? (
            <Button size="sm" variant="quiet" onClick={() => dispatch({ type: 'selectInputs', index: failFocus.publicIndex! })}>
              换成没通过的那组
            </Button>
          ) : null}
        </div>
        <div className="mc__row">
          <Button size="sm" onClick={() => dispatch({ type: 'step' })} disabled={!canRun} data-testid="compiler-step">
            走一条
          </Button>
          <Button size="sm" onClick={() => dispatch({ type: 'play', on: !state.playing })} disabled={!canRun} data-testid="compiler-play">
            {state.playing ? '暂停' : '慢放'}
          </Button>
          <Button size="sm" onClick={() => dispatch({ type: 'run' })} disabled={!canRun} data-testid="compiler-run">
            一口气跑完
          </Button>
          <Button size="sm" variant="quiet" onClick={() => dispatch({ type: 'resetMachine' })} disabled={!m || autoPlaying} data-testid="compiler-reset">
            复位
          </Button>
          <span className="mc__out mono" data-testid="compiler-out">
            OUT {m && m.outNum.length > 0 ? m.outNum.map((v) => toI16(v)).join(' ') : '—'}
            {m?.outChar ? <span data-testid="compiler-char">　字符 {m.outChar}</span> : null}
          </span>
        </div>
        <p className="mc__status" data-testid="compiler-status" data-tone={m?.fault || !compiled.ok ? 'error' : m?.halted ? 'done' : 'info'}>
          {status}
        </p>
        {spec.targetFramebuffer && (
          <div className="mc-targets">
            <TargetPreview target={spec.targetFramebuffer} actual={m?.framebuffer ?? null} pixel={pixel} onPick={autoPlaying ? undefined : pick} />
            <PixelCoordinates index={pixel ?? null} disabled={autoPlaying} onPick={pick}>
              <span data-testid="compiler-pixel-write" aria-live="polite">
                {pixel === undefined ? '点击像素，反查写入指令及源码' : store
                  ? <>PC {formatHex12(store.pc)} · 源码第 {line} 行<br />色号 {store.before} → {store.after}</>
                  : '本次运行尚未写入这个像素'}
              </span>
            </PixelCoordinates>
          </div>
        )}
      </ChipPanel>
    </div>
  );
}
