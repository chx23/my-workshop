import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { canStep } from '../engine/interleave.ts';
import { BREAD_PLANS, breadSystem } from '../engine/programs.ts';
import { focusRound } from '../levels/common.ts';
import { FIX_PLANS, O05_ROUNDS, planVerdict, runOf, WHO, type O05Action, type O05State } from '../levels/O05.runtime.ts';
import { CodeTrack, Trail } from './CodeTrack.tsx';
import { ChoiceCards, Note, OsDock, Readout, RoundPicker } from './OsKit.tsx';

const SYS1 = breadSystem(1);
const COLORS = ['var(--gold)', 'var(--cyan)'];

export function O05Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<O05State, O05Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const run = runOf(state.schedule);
  const v = state.plan === null ? null : planVerdict(state.plan);
  const roundState = (i: number) => (failed === i ? 'fail' : (i === 0 ? run.final.vars.bread === 2 : v?.ok) ? 'done' : 'todo');
  return (
    <OsDock title="买面包" testId="os-panel" actions={<span className="faint">每一行是一步不可分割的操作</span>}>
      <RoundPicker testId="o05-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={O05_ROUNDS.map((r, i) => ({ label: r.label, state: roundState(i) }))} />
      {state.round === 0 ? (
        <>
          <p className="os-q">
            两人都按<strong>方案一</strong>做。你来决定每一步轮到谁，找出一种让冰箱里出现<strong>两份面包</strong>的交错。
          </p>
          <div className="os-row os-row--top">
            <CodeTrack sys={SYS1} state={run.final} proc={0} testId="o05-code-a" />
            <CodeTrack sys={SYS1} state={run.final} proc={1} testId="o05-code-b" />
            <div className="os-dock__body" style={{ flex: 1, minWidth: 200 }}>
              <div className="os-row">
                {WHO.map((name, p) => (
                  <Button key={name} size="sm" disabled={autoPlaying || !canStep(SYS1, run.final, p)} data-testid={`o05-step-${name}`} onClick={() => dispatch({ type: 'step', proc: p })}>
                    {name} 走一步
                  </Button>
                ))}
                <Button size="sm" variant="quiet" disabled={autoPlaying || state.schedule.length === 0} data-testid="o05-undo" onClick={() => dispatch({ type: 'undo' })}>
                  撤销
                </Button>
                <Button size="sm" variant="quiet" disabled={autoPlaying || state.schedule.length === 0} data-testid="o05-clear" onClick={() => dispatch({ type: 'clear' })}>
                  清空
                </Button>
              </div>
              <Trail schedule={state.schedule} names={WHO} colors={COLORS} />
              <div className="os-row">
                <Readout label="面包" tone={run.final.vars.bread > 1 ? 'coral' : 'gold'} testId="o05-bread">
                  {run.final.vars.bread}
                </Readout>
                <Readout label="便签" tone="dim">
                  {run.final.vars.note ? '贴着' : '没有'}
                </Readout>
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          <p className="os-q">课件给了几种改法。挑一个，引擎会穷举两人所有可能的交错，看它是不是永远正好买一份。</p>
          <ChoiceCards testId="o05-plan" value={state.plan} disabled={autoPlaying} onChange={(plan) => dispatch({ type: 'choosePlan', plan })} options={FIX_PLANS.map((p) => ({ value: p, label: BREAD_PLANS[p - 1].name.split('：')[0], note: BREAD_PLANS[p - 1].name.split('：')[1] }))} />
          {state.plan !== null && v ? (
            <Note tone={v.ok ? 'green' : 'coral'} testId="o05-verdict">
              {BREAD_PLANS[state.plan - 1].idea} 可能的结果：{v.breads.map((b) => `${b} 份`).join('、')}；交错数 {v.interleavings === null ? '无穷多（忙等会一直转圈）' : v.interleavings}。
              {v.ok ? '永远正好一份。' : '舞台上正在重演引擎找到的反例。'}
            </Note>
          ) : (
            <Note>选一个方案。</Note>
          )}
        </>
      )}
    </OsDock>
  );
}
