import { useEffect } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { CodeEditor } from '../../../platform/ui/CodeEditor.tsx';
import { Button, ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { instructionLabel } from '../engine/architectureSpec.ts';
import { CASES, currentLine, type ProgramAction, type ProgramFocus, type ProgramState } from '../levels/programRuntime.ts';
import { prefetchJudge } from '../levels/prefetchJudge.ts';
import './logic.css';

const PLAY_MS = 260;

/** Assembly editor + run controls for the gate-level CPU (L14). */
export function ProgramWorkbench({ state, dispatch, autoPlaying, grade }: LevelViewProps<ProgramState, ProgramAction>) {
  useEffect(prefetchJudge, []);
  const m = state.machine;
  const pins = m?.pins;
  const focus = grade && !grade.passed ? (grade.focus as ProgramFocus | undefined) : undefined;

  useEffect(() => {
    if (!state.playing || autoPlaying) return undefined;
    const t = window.setInterval(() => dispatch({ type: 'step', unit: 'cycle' }), PLAY_MS);
    return () => window.clearInterval(t);
  }, [state.playing, autoPlaying, dispatch]);

  const num = (k: string) => (pins && typeof pins[k] === 'number' ? (pins[k] as number) : 0);
  const status = !state.assembled.ok
    ? state.assembled.error
    : !m
      ? `已汇编 ${state.assembled.words.length} 条指令，按「走一条」开始`
      : m.stop === 'halt'
        ? `已停机：执行了 ${m.instructions} 条指令，共 ${m.runtime.cycle} 拍`
        : m.stop === 'fault'
          ? '故障：CPU 读到了非法指令'
          : m.stop === 'budget'
            ? '跑了太久还没停机，检查一下循环有没有出口'
            : `第 ${m.runtime.cycle} 拍，${['取指', '译码', '执行'][num('Phase')] ?? ''}：${instructionLabel(num('IR'))}`;
  const tone = !state.assembled.ok || m?.stop === 'fault' || m?.stop === 'budget' ? 'bad' : m?.stop === 'halt' ? 'done' : 'info';
  const expected = CASES[state.caseIndex].expectedOutput;

  return (
    <div className="lg-prog" data-testid="logic-panel">
      <ChipPanel className="lg-prog__editor" title="汇编程序" bodyClassName="lg-prog__editor-body" actions={<span className="faint mono">{state.assembled.ok ? `${state.assembled.words.length} 条` : '有错误'}</span>}>
        <CodeEditor
          value={state.source}
          onChange={(source) => dispatch({ type: 'edit', source })}
          language="asm"
          readOnly={autoPlaying}
          marks={{ exec: currentLine(state), errors: state.assembled.ok ? [] : [state.assembled.line] }}
          ariaLabel="8 位 CPU 汇编编辑器"
          testId="logic-asm-editor"
        />
        {!state.assembled.ok ? <p className="lg-prog__err">{state.assembled.error}</p> : null}
        {focus?.kind === 'program' ? <p className="lg-prog__err">没通过的那组：{CASES[focus.caseIndex].label}。{focus.reason}</p> : null}
      </ChipPanel>
      <ChipPanel className="lg-prog__run" title="在你的 CPU 上运行">
        <div className="lg-prog__row">
          <span className="faint">RAM[240] 里的 n</span>
          <Segmented
            aria-label="选择测试输入 n"
            value={state.caseIndex}
            onChange={(index) => dispatch({ type: 'selectCase', index })}
            options={CASES.map((c, i) => ({ value: i, label: String(c.memory[240]), testId: `logic-case-${i}` }))}
          />
          {focus?.kind === 'program' && focus.caseIndex !== state.caseIndex ? (
            <Button size="sm" variant="quiet" onClick={() => dispatch({ type: 'selectCase', index: focus.caseIndex })}>
              换成没通过的那组
            </Button>
          ) : null}
        </div>
        <div className="lg-prog__row">
          <Button size="sm" disabled={!state.assembled.ok || autoPlaying} data-testid="logic-step-cycle" onClick={() => dispatch({ type: 'step', unit: 'cycle' })}>
            走一拍
          </Button>
          <Button size="sm" disabled={!state.assembled.ok || autoPlaying} data-testid="logic-step-instr" onClick={() => dispatch({ type: 'step', unit: 'instruction' })}>
            走一条
          </Button>
          <Button size="sm" disabled={!state.assembled.ok || autoPlaying} data-testid="logic-play" onClick={() => dispatch({ type: 'play', on: !state.playing })}>
            {state.playing ? '暂停' : '慢放'}
          </Button>
          <Button size="sm" disabled={!state.assembled.ok || autoPlaying} data-testid="logic-run" onClick={() => dispatch({ type: 'run' })}>
            一口气跑完
          </Button>
          <Button size="sm" variant="quiet" disabled={!m || autoPlaying} data-testid="logic-machine-reset" onClick={() => dispatch({ type: 'resetMachine' })}>
            复位
          </Button>
        </div>
        <p className="lg-prog__status" data-tone={tone} data-testid="logic-prog-status">
          {status}
        </p>
        <dl className="lg-prog__regs mono">
          <div>
            <dt>PC</dt>
            <dd>{num('PC')}</dd>
          </div>
          <div>
            <dt>A</dt>
            <dd>{num('A')}</dd>
          </div>
          <div>
            <dt>B</dt>
            <dd>{num('B')}</dd>
          </div>
          <div>
            <dt>Z</dt>
            <dd>{num('Z')}</dd>
          </div>
          <div style={{ gridColumn: 'span 2' }}>
            <dt>OUT（应为 {expected.join(' ')}）</dt>
            <dd data-testid="logic-out">{m && m.outputs.length ? m.outputs.join(' ') : '—'}</dd>
          </div>
          <div style={{ gridColumn: 'span 2' }}>
            <dt>RAM[242] 备份</dt>
            <dd>{m ? String(m.runtime.memories?.memory?.[242] ?? 0) : '—'}</dd>
          </div>
        </dl>
      </ChipPanel>
    </div>
  );
}
