import { useEffect, useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { PixelCoordinates } from '../../../platform/ui/PixelCoordinates.tsx';
import { CodeEditor } from '../../../platform/ui/CodeEditor.tsx';
import { Button, ChipPanel, Segmented, Toggle } from '../../../platform/ui/kit.tsx';
import { formatHex12, toI16 } from '../engine/isa.ts';
import { RISC_LEVEL_BY_ID } from '../levels/riscLevels.ts';
import { ASK_WAIT, RISC_PLAY } from '../levels/riscPlay.ts';
import { askAnswer, currentLine, publicCases, runCorrect, type RiscAction, type RiscState } from '../levels/riscRuntime.ts';
import { useFollowCamera } from './followCamera.ts';
import './cpu.css';

const PLAY_INTERVAL_MS = 380;

/**
 * Code editor + run controls shared by every CS-RISC-16 level. `follow` adds the switch for the
 * datapath's follow-the-packet camera (levels that enable it in their scene options).
 */
export function AsmWorkbench({ state, dispatch, autoPlaying, grade, follow = false }: LevelViewProps<RiscState, RiscAction> & { follow?: boolean }) {
  const followOn = useFollowCamera((s) => s.on);
  const setFollowOn = useFollowCamera((s) => s.setOn);
  const spec = RISC_LEVEL_BY_ID[state.levelId];
  const m = state.machine;
  const cases = publicCases(spec);
  const store = state.pixel !== undefined ? m?.pixelStores[state.pixel] : undefined;
  const line = store && state.assembled.addrToLine[store.pc];
  const ask = RISC_PLAY[state.levelId]?.ask;
  const truth = useMemo(() => (ask ? askAnswer(state) : -1), [ask, state]);
  const errorLines = state.assembled.diagnostics.filter((d) => d.severity === 'error').map((d) => d.line);
  const failFocus = grade && !grade.passed ? (grade.focus as { kind?: string; publicIndex?: number } | undefined) : undefined;

  useEffect(() => {
    if (!state.playing) return undefined;
    const id = window.setInterval(() => dispatch({ type: 'step', unit: 'instruction' }), PLAY_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [state.playing, dispatch]);

  const marks = { exec: currentLine(state), errors: errorLines, linked: line ? [line] : [], reveal: line };
  const status = !state.assembled.ok
    ? `汇编失败：${state.assembled.diagnostics.length} 处错误`
    : !m
      ? '程序已汇编，按「走一条」或「一口气跑完」开始'
      : m.fault
        ? `故障：${m.fault.message}`
        : m.halted
          ? `已停机，共执行 ${m.instructionCount} 条指令`
          : m.pausedAtBreakpoint
            ? `停在断点 ${formatHex12(m.pc)}`
            : m.trace.summary;

  return (
    <div className="asm" data-testid="asm-workbench">
      <ChipPanel
        className="asm__editor"
        title="汇编程序"
        actions={<span className="faint mono">{state.assembled.instructions.length} 条指令</span>}
        bodyClassName="asm__editor-body"
      >
        <CodeEditor
          value={state.source}
          onChange={(source) => dispatch({ type: 'edit', source })}
          language="asm"
          readOnly={autoPlaying}
          marks={marks}
          breakpoints={state.breakpoints}
          onToggleBreakpoint={(line) => dispatch({ type: 'toggleBreakpoint', line })}
          ariaLabel="汇编代码编辑器"
          testId="asm-editor"
        />
        {state.assembled.diagnostics.length > 0 ? (
          <ul className="asm__diag" data-testid="asm-diagnostics">
            {state.assembled.diagnostics.slice(0, 4).map((d) => (
              <li key={`${d.line}-${d.message}`} data-severity={d.severity}>
                <span className="mono">第 {d.line} 行</span> {d.message}
              </li>
            ))}
          </ul>
        ) : null}
      </ChipPanel>

      <ChipPanel className="asm__run" title="运行">
        <div className="asm__inputs">
          <span className="faint">输入</span>
          {cases.length > 0 ? (
            <Segmented
              aria-label="选择测试输入"
              value={state.inputCase}
              onChange={(index) => dispatch({ type: 'selectInputs', index })}
              options={cases.map((tc, i) => ({
                value: i,
                label: (tc.inputs ?? spec.defaultInputs).map((v) => toI16(v)).join(', ') || tc.label,
                testId: `asm-input-${i}`,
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
        <div className="asm__controls">
          <Button size="sm" onClick={() => dispatch({ type: 'step', unit: 'phase' })} disabled={!state.assembled.ok || autoPlaying} data-testid="asm-step-phase">
            走一拍
          </Button>
          <Button size="sm" onClick={() => dispatch({ type: 'step', unit: 'instruction' })} disabled={!state.assembled.ok || autoPlaying} data-testid="asm-step-instr">
            走一条
          </Button>
          <Button
            size="sm"
            onClick={() => dispatch({ type: 'play', on: !state.playing })}
            disabled={!state.assembled.ok || autoPlaying}
            data-testid="asm-play"
          >
            {state.playing ? '暂停' : '慢放'}
          </Button>
          <Button size="sm" onClick={() => dispatch({ type: 'run' })} disabled={!state.assembled.ok || autoPlaying} data-testid="asm-run">
            一口气跑完
          </Button>
          <Button size="sm" variant="quiet" onClick={() => dispatch({ type: 'resetMachine' })} disabled={!m || autoPlaying} data-testid="asm-reset">
            复位
          </Button>
          {follow ? <Toggle checked={followOn} onChange={setFollowOn} label="镜头跟随数据" testId="asm-follow-camera" /> : null}
        </div>
        {ask ? (
          <div className="asm__inputs">
            <span className="faint">先猜：{ask.question}</span>
            <Segmented
              aria-label={ask.question}
              value={state.guess ?? -1}
              onChange={(option) => dispatch({ type: 'guess', option })}
              options={ask.options.map((label, value) => ({ value, label, testId: `asm-ask-${value}` }))}
            />
            {state.guess !== undefined && truth >= 0 ? (
              <span className={truth === state.guess ? 'v8p__ok' : 'v8p__bad'} data-testid="asm-ask-told" aria-live="polite">
                {truth === state.guess ? '猜对了' : `答案是「${ask.options[truth]}」`}
              </span>
            ) : state.guess !== undefined && runCorrect(state) === false ? (
              <span className="faint" data-testid="asm-ask-wait" aria-live="polite">
                {ASK_WAIT}
              </span>
            ) : null}
          </div>
        ) : null}
        <p className="asm__status" data-testid="asm-status" data-tone={m?.fault || !state.assembled.ok ? 'error' : m?.halted ? 'done' : 'info'}>
          {status}
        </p>
        {state.levelId === 'R06' && (
          <PixelCoordinates index={state.pixel ?? null} disabled={autoPlaying} onPick={index => dispatch({ type: 'pixel', index })}>
            <span data-testid="asm-pixel-write" aria-live="polite">
              {state.pixel === undefined ? '点选屏幕上的灯或输入坐标，反查写入指令' : store
                ? `第 ${store.cycle} 拍，PC ${formatHex12(store.pc)}，汇编第 ${line} 行。色号 ${store.before} → ${store.after}`
                : '本次运行尚未写入这个像素'}
            </span>
          </PixelCoordinates>
        )}
        <dl className="asm__regs mono">
          <div>
            <dt>PC</dt>
            <dd>{formatHex12(m?.pc ?? 0)}</dd>
          </div>
          <div>
            <dt>SP</dt>
            <dd>{formatHex12(m?.sp ?? 0xdff)}</dd>
          </div>
          <div>
            <dt>FP</dt>
            <dd>{formatHex12(m?.fp ?? 0xdff)}</dd>
          </div>
          <div>
            <dt>标志</dt>
            <dd>{m ? (['Z', 'N', 'C', 'V'] as const).filter((f) => m.flags[f]).join('') || '—' : '—'}</dd>
          </div>
          <div className="asm__wide">
            <dt>OUT</dt>
            <dd data-testid="asm-out">{m && m.outNum.length > 0 ? m.outNum.map((v) => toI16(v)).join(' ') : '—'}</dd>
          </div>
          {m?.outChar ? (
            <div className="asm__wide">
              <dt>字符</dt>
              <dd data-testid="asm-char">{m.outChar}</dd>
            </div>
          ) : null}
        </dl>
      </ChipPanel>
    </div>
  );
}
