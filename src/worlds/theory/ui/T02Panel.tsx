import { useCallback, useMemo, useState } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { CodeEditor } from '../../../platform/ui/CodeEditor.tsx';
import { Button, Tabs } from '../../../platform/ui/kit.tsx';
import { T02_TASKS, checkCase, lastStep, parseCached, viewRun, type T02Action, type T02State } from '../levels/T02.runtime.ts';
import { CasePicker, RunControls, Strip, usePlayback } from './TmKit.tsx';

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
  const [text, setText] = useState(false);

  return (
    <Strip label="Bare Bones：精确控制">
      <div className="th-row">
        <Tabs
          aria-label="题目"
          value={String(state.task)}
          onChange={(v) => dispatch({ type: 'task', index: Number(v) })}
          tabs={T02_TASKS.map((t, i) => ({ value: String(i), label: `${i + 1}. ${t.title}`, testId: `t02-tab-${t.id}` }))}
        />
        <CasePicker
          label="试跑数据"
          testId="t02-case"
          value={state.caseIndex}
          disabled={autoPlaying}
          onPick={(index) => dispatch({ type: 'case', index })}
          cases={task.publicCases.map((c, i) => ({
            text: Object.entries(c.init)
              .map(([k, v]) => `${k}=${v}`)
              .join(' '),
            state: results[i].passed ? 'pass' : 'fail',
            title: results[i].detail,
          }))}
        />
        <span className="th-spacer" />
        <RunControls step={state.step} last={last} playing={state.playing} disabled={autoPlaying || !parsed.ok} onAction={(type) => dispatch({ type })} testId="t02-run" unit="条" />
      </div>
      <div className="th-row">
        <Button size="sm" variant="quiet" aria-expanded={text} onClick={() => setText((v) => !v)} data-testid="t02-text">
          {text ? '收起文字版' : '用键盘写文字版'}
        </Button>
        <span className="th-note" data-tone={results[state.caseIndex].passed ? 'green' : undefined} data-testid="t02-status">
          {results[state.caseIndex].detail}
        </span>
        <span className="th-spacer" />
        <span className="th-vars" data-testid="t02-vars">
          {shownVars.map(([k, v]) => (
            <span key={k} className="th-var">
              <span className="th-var__name mono">{k}</span>
              <span className="th-var__val mono">{String(v)}</span>
            </span>
          ))}
        </span>
      </div>
      {text || !parsed.ok ? (
        <div className="th-bb">
          <CodeEditor
            value={source}
            language="barebones"
            readOnly={autoPlaying}
            onChange={(next) => dispatch({ type: 'edit', task: state.task, source: next })}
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
        </div>
      ) : null}
    </Strip>
  );
}
