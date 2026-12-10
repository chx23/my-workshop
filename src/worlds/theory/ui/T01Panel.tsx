import { useCallback, useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Tabs } from '../../../platform/ui/kit.tsx';
import { ADD_ONE_MACHINE, tapeToString } from '../engine/turing.ts';
import { describeRule } from '../levels/tmTable.ts';
import { DESIGN_PUBLIC, TRACE_TAPES, activeRun, checkDesign, traceRun, type T01Action, type T01State } from '../levels/T01.runtime.ts';
import { RunControls, TmRuleList, TmTableEditor, usePlayback } from './TmKit.tsx';

export function T01Panel({ state, dispatch, autoPlaying }: LevelViewProps<T01State, T01Action>) {
  const { run, viewer, machine } = activeRun(state);
  const last = run.frames.length - 1;
  const frame = run.frames[viewer.step];
  const firedFrom = viewer.step > 0 ? run.frames[viewer.step - 1] : null;
  const firedIndex = firedFrom?.rule ?? null;
  const step = useCallback(() => dispatch({ type: 'step' }), [dispatch]);
  usePlayback(state.playing, step);
  const designChecks = useMemo(() => DESIGN_PUBLIC.map((t) => checkDesign(state.table, t)), [state.table]);

  const traceIdx = state.trace.caseIndex;
  const prediction = state.predictions[traceIdx];
  const truth = tapeToString(traceRun(traceIdx).final.tape);
  const reachedEnd = state.tab === 'trace' && viewer.step === last;
  const firedRule = firedIndex !== null ? machine.rules[firedIndex] : null;

  return (
    <div className="th-ws" data-testid="theory-panel">
      <ChipPanel
        className="th-ws__main"
        title={
          <Tabs
            aria-label="两部分"
            value={state.tab}
            onChange={(tab) => dispatch({ type: 'tab', tab })}
            tabs={[
              { value: 'trace', label: '一、课本加一机', testId: 't01-tab-trace' },
              { value: 'design', label: '二、设计取反机', testId: 't01-tab-design' },
            ]}
          />
        }
      >
        {state.tab === 'trace' ? (
          <>
            <p className="th-task">
              纸带上 <strong>*</strong> 和 <strong>*</strong> 之间是一个二进制数，读写头从右端的 * 出发。先写下你的预测，再单步运行核对。
            </p>
            <div className="th-cases" role="group" aria-label="纸带">
              {TRACE_TAPES.map((t, i) => (
                <button
                  key={t}
                  type="button"
                  className="th-case mono"
                  aria-pressed={traceIdx === i}
                  data-state={state.predictions[i] === '' ? undefined : state.predictions[i] === tapeToString(traceRun(i).final.tape) ? 'pass' : undefined}
                  disabled={autoPlaying}
                  data-testid={`t01-trace-case-${i}`}
                  onClick={() => dispatch({ type: 'case', index: i })}
                >
                  <span className="th-case__dot" aria-hidden />
                  {t}
                </button>
              ))}
            </div>
            <label className="th-row">
              <span className="th-label">停机后纸带会是</span>
              <input
                className="th-input mono"
                style={{ width: 150 }}
                value={prediction}
                placeholder="只填 0、1、*"
                disabled={autoPlaying}
                data-tone={reachedEnd && prediction ? (prediction === truth ? 'green' : 'coral') : undefined}
                data-testid={`t01-predict-${traceIdx}`}
                onChange={(e) => dispatch({ type: 'predict', index: traceIdx, text: e.target.value })}
              />
              <span className="th-note" data-tone={reachedEnd && prediction ? (prediction === truth ? 'green' : 'coral') : undefined} data-testid="t01-predict-verdict">
                {!prediction ? '先写预测，再运行' : !reachedEnd ? '运行到停机就能核对' : prediction === truth ? '预测正确' : `机器停在 ${truth}，和预测不一样`}
              </span>
            </label>
            <TmRuleList rules={ADD_ONE_MACHINE.rules} active={firedIndex} testId="t01-rules" />
          </>
        ) : (
          <>
            <p className="th-task">
              设计一台机器：把两个 * 之间的每一位<strong>取反</strong>（0 变 1，1 变 0），停机时读写头<strong>回到右端的 *</strong>。
            </p>
            <TmTableEditor
              table={state.table}
              dispatch={dispatch}
              disabled={autoPlaying}
              active={firedRule ? { state: firedRule.state, read: firedRule.read } : null}
              currentState={frame.state}
              suggestions={['FLIP', 'BACK']}
              testId="t01-table"
            />
            <div className="th-cases" role="group" aria-label="试跑纸带">
              {DESIGN_PUBLIC.map((t, i) => (
                <button
                  key={t}
                  type="button"
                  className="th-case mono"
                  aria-pressed={state.design.caseIndex === i}
                  data-state={designChecks[i].passed ? 'pass' : 'fail'}
                  title={designChecks[i].detail}
                  disabled={autoPlaying}
                  data-testid={`t01-design-case-${i}`}
                  onClick={() => dispatch({ type: 'case', index: i })}
                >
                  <span className="th-case__dot" aria-hidden />
                  {t}
                </button>
              ))}
            </div>
            <p className="th-note" data-tone={designChecks[state.design.caseIndex].passed ? 'green' : undefined} data-testid="t01-design-status">
              {designChecks[state.design.caseIndex].detail}
            </p>
          </>
        )}
      </ChipPanel>
      <ChipPanel className="th-ws__foot">
        <RunControls
          step={viewer.step}
          last={last}
          playing={state.playing}
          disabled={autoPlaying}
          onAction={(type) => dispatch({ type })}
          testId="t01-run"
        />
        <p className="th-note" data-testid="t01-run-status">
          {firedRule ? `上一步：${describeRule(firedRule)}` : '还没开始：读写头在右端的 *，状态 START'}
        </p>
      </ChipPanel>
    </div>
  );
}
