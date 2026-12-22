import { useCallback, useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Tabs } from '../../../platform/ui/kit.tsx';
import { ADD_ONE_MACHINE, tapeToString } from '../engine/turing.ts';
import { describeRule } from '../levels/tmTable.ts';
import { DESIGN_PUBLIC, TRACE_TAPES, activeRun, checkDesign, confirmed, traceRun, type T01Action, type T01State } from '../levels/T01.runtime.ts';
import { CasePicker, RunControls, Strip, TmRuleList, TmTableEditor, usePlayback } from './TmKit.tsx';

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
  const tone = reachedEnd && prediction ? (prediction === truth ? 'green' : 'coral') : undefined;

  return (
    <Strip label="图灵机：精确控制">
      <div className="th-row">
        <Tabs
          aria-label="两部分"
          value={state.tab}
          onChange={(tab) => dispatch({ type: 'tab', tab })}
          tabs={[
            { value: 'trace', label: '教材的加一机', testId: 't01-tab-trace' },
            { value: 'design', label: '设计取反机', testId: 't01-tab-design' },
          ]}
        />
        {state.tab === 'trace' ? (
          <CasePicker
            label="纸带"
            testId="t01-trace-case"
            value={traceIdx}
            disabled={autoPlaying}
            onPick={(index) => dispatch({ type: 'case', index })}
            cases={TRACE_TAPES.map((t, i) => ({ text: t, state: confirmed(state, i) ? 'pass' : undefined }))}
          />
        ) : (
          <CasePicker
            label="试跑纸带"
            testId="t01-design-case"
            value={state.design.caseIndex}
            disabled={autoPlaying}
            onPick={(index) => dispatch({ type: 'case', index })}
            cases={DESIGN_PUBLIC.map((t, i) => ({ text: t, state: designChecks[i].passed ? 'pass' : 'fail', title: designChecks[i].detail }))}
          />
        )}
        <span className="th-spacer" />
        <RunControls step={viewer.step} last={last} playing={state.playing} disabled={autoPlaying} onAction={(type) => dispatch({ type })} testId="t01-run" />
      </div>
      {state.tab === 'trace' ? (
        <div className="th-row">
          <label className="th-row">
            <span className="th-label">停机后纸带会是</span>
            <input
              className="th-input mono"
              style={{ width: 130 }}
              value={prediction}
              placeholder="只填 0、1、*"
              disabled={autoPlaying}
              data-tone={tone}
              data-testid={`t01-predict-${traceIdx}`}
              onChange={(e) => dispatch({ type: 'predict', index: traceIdx, text: e.target.value })}
            />
          </label>
          <span className="th-note" data-tone={tone} data-testid="t01-predict-verdict">
            {!prediction ? '先写预测，再运行' : !reachedEnd ? '运行到停机就能核对' : prediction === truth ? '预测正确' : `机器停在 ${truth}，和预测不一样`}
          </span>
          <span className="th-spacer" />
          <span className="th-note" data-testid="t01-run-status">
            {firedRule ? `上一步：${describeRule(firedRule)}` : '还没开始：读写头在右端的 *，状态 START'}
          </span>
          <TmRuleList rules={ADD_ONE_MACHINE.rules} active={firedIndex} testId="t01-rules" />
        </div>
      ) : (
        <TmTableEditor
          table={state.table}
          dispatch={dispatch}
          disabled={autoPlaying}
          active={firedRule ? { state: firedRule.state, read: firedRule.read } : null}
          currentState={frame.state}
          suggestions={['FLIP', 'BACK']}
          testId="t01-table"
          flow
          idle={
            <div className="th-row">
              <span className="th-note" data-tone={designChecks[state.design.caseIndex].passed ? 'green' : undefined} data-testid="t01-design-status">
                {designChecks[state.design.caseIndex].detail}
              </span>
              <span className="th-spacer" />
              <span className="th-note" data-testid="t01-run-status">
                {firedRule ? `上一步：${describeRule(firedRule)}` : '点一格写规则；没有规则的格子，机器走到那里就卡住'}
              </span>
            </div>
          }
        />
      )}
    </Strip>
  );
}
