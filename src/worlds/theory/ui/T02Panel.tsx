import { useCallback, useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { CodeEditor } from '../../../platform/ui/CodeEditor.tsx';
import { ChipPanel, Tabs } from '../../../platform/ui/kit.tsx';
import { T02_TASKS, checkCase, lastStep, parseCached, viewRun, type T02Action, type T02State } from '../levels/T02.runtime.ts';
import { RunControls, usePlayback } from './TmKit.tsx';

export function T02Panel({ state, dispatch, autoPlaying }: LevelViewProps<T02State, T02Action>) {
  const task = T02_TASKS[state.task];
  const source = state.sources[state.task];
  const parsed = parseCached(source);
  const run = viewRun(state);
  const frame = run?.frames ? run.frames[Math.min(state.step, run.frames.length - 1)] : null;
  const last = lastStep(state);
  const step = useCallback(() => dispatch({ type: 'step' }), [dispatch]);
  usePlayback(state.playing, step, 380);
  const results = useMemo(() => task.publicCases.map((c) => checkCase(task, source, c)), [task, source]);
  const rank = (k: string) => (task.shown.includes(k) ? task.shown.indexOf(k) : 10);
  const shownVars = (frame ? Object.entries(frame.vars) : Object.entries(task.publicCases[state.caseIndex].init).map(([k, v]) => [k, BigInt(v)] as const)).sort((a, b) => rank(a[0]) - rank(b[0]));

  return (
    <div className="th-ws" data-testid="theory-panel">
      <ChipPanel
        className="th-bb__editor"
        title={
          <Tabs
            aria-label="题目"
            value={String(state.task)}
            onChange={(v) => dispatch({ type: 'task', index: Number(v) })}
            tabs={T02_TASKS.map((t, i) => ({ value: String(i), label: `${i + 1}. ${t.title}`, testId: `t02-tab-${t.id}` }))}
          />
        }
      >
        <p className="th-task">{task.goal}。只能用 clear、incr、decr 和 while … end。</p>
        <CodeEditor
          value={source}
          language="barebones"
          readOnly={autoPlaying}
          onChange={(text) => dispatch({ type: 'edit', task: state.task, source: text })}
          marks={{ exec: frame?.line ?? null, errors: parsed.ok ? [] : parsed.errors.map((e) => e.line) }}
          ariaLabel={`Bare Bones 程序：${task.title}`}
          testId="t02-editor"
        />
        {parsed.ok ? null : (
          <ul className="th-errors" data-testid="t02-errors">
            {parsed.errors.slice(0, 3).map((e, i) => (
              <li key={i}>
                第 {e.line} 行：{e.message}
              </li>
            ))}
          </ul>
        )}
      </ChipPanel>
      <ChipPanel className="th-ws__foot">
        <div className="th-cases" role="group" aria-label="试跑数据">
          {task.publicCases.map((c, i) => (
            <button
              key={i}
              type="button"
              className="th-case mono"
              aria-pressed={state.caseIndex === i}
              data-state={results[i].passed ? 'pass' : 'fail'}
              title={results[i].detail}
              disabled={autoPlaying}
              data-testid={`t02-case-${i}`}
              onClick={() => dispatch({ type: 'case', index: i })}
            >
              <span className="th-case__dot" aria-hidden />
              {Object.entries(c.init)
                .map(([k, v]) => `${k}=${v}`)
                .join(' ')}
            </button>
          ))}
        </div>
        <p className="th-note" data-tone={results[state.caseIndex].passed ? 'green' : undefined} data-testid="t02-status">
          {results[state.caseIndex].detail}
        </p>
        <div className="th-vars" data-testid="t02-vars">
          {shownVars.map(([k, v]) => (
            <span key={k} className="th-var">
              <span className="th-var__name mono">{k}</span>
              <span className="th-var__val mono">{String(v)}</span>
            </span>
          ))}
        </div>
        <RunControls step={state.step} last={last} playing={state.playing} disabled={autoPlaying || !parsed.ok} onAction={(type) => dispatch({ type })} testId="t02-run" unit="条" />
      </ChipPanel>
    </div>
  );
}
