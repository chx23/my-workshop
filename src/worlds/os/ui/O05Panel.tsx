import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { allDone, canStep } from '../engine/interleave.ts';
import { BREAD_PLANS } from '../engine/programs.ts';
import { focusRound } from '../levels/common.ts';
import { activeBread, FIX_PLANS, O05_ROUNDS, planVerdict, ROOMMATES, ROUND_ORDER, runOf, WARM_UP, WHO, type O05Action, type O05State } from '../levels/O05.runtime.ts';
import { CodeTrack, Trail } from './CodeTrack.tsx';
import { ChoiceCards, Note, OsStrip, Readout, RoundPicker } from './OsKit.tsx';

const COLORS = ['var(--gold)', 'var(--cyan)'];

export function O05Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<O05State, O05Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const { sys, run, schedule } = activeBread(state);
  const s = run.final;
  const v = state.plan === null ? null : planVerdict(state.plan);
  const warm = activeBread({ ...state, round: WARM_UP }).run.final.vars.bread > 1;
  const solved = [runOf(state.schedule).final.vars.bread === 2, v?.ok ?? false, warm];
  const fixing = state.round === 1;
  const idle = fixing && state.plan === null;
  const note = s.vars.note || s.vars.note1 || s.vars.note2;
  return (
    <OsStrip label="买面包：精确控制" testId="os-panel">
      <div className="os-row">
        <RoundPicker testId="o05-rounds" order={ROUND_ORDER} value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={O05_ROUNDS.map((r, i) => ({ label: r.label, state: failed === i ? 'fail' : solved[i] ? 'done' : 'todo' }))} />
        {WHO.map((id, p) => (
          <Button key={id} size="sm" disabled={autoPlaying || idle || !canStep(sys, s, p)} data-testid={`o05-step-${id}`} onClick={() => dispatch({ type: 'step', proc: p })}>
            {ROOMMATES[p]}走一步
          </Button>
        ))}
        <Button size="sm" variant="quiet" disabled={autoPlaying || schedule.length === 0} data-testid="o05-undo" onClick={() => dispatch({ type: 'undo' })}>
          撤销
        </Button>
        <Button size="sm" variant="quiet" disabled={autoPlaying || schedule.length === 0} data-testid="o05-clear" onClick={() => dispatch({ type: 'clear' })}>
          清空
        </Button>
        {fixing && v && !v.ok ? (
          <Button size="sm" variant="quiet" disabled={autoPlaying} data-testid="o05-counter" onClick={() => dispatch({ type: 'counterexample' })}>
            演一遍反例
          </Button>
        ) : null}
        <Trail schedule={schedule} names={ROOMMATES} colors={COLORS} />
        <span className="os-spacer" />
        <Readout label="面包" tone={s.vars.bread > 1 ? 'coral' : 'gold'} testId="o05-bread">
          {s.vars.bread}
        </Readout>
        {state.plan === 5 && fixing ? (
          <Readout label="钥匙" tone="dim">
            {s.vars.lock ? `${ROOMMATES[s.vars.lock - 1]}拿着` : '挂着'}
          </Readout>
        ) : (
          <Readout label="便签" tone="dim">
            {note ? '贴着' : '没有'}
          </Readout>
        )}
      </div>
      {fixing ? (
        <div className="os-row">
          <ChoiceCards testId="o05-plan" value={state.plan} disabled={autoPlaying} onChange={(plan) => dispatch({ type: 'choosePlan', plan })} options={FIX_PLANS.map((p) => ({ value: p, label: BREAD_PLANS[p - 1].name.split('：')[0], note: BREAD_PLANS[p - 1].name.split('：')[1] }))} />
          {state.plan !== null && v ? (
            <Note tone={v.ok ? 'green' : 'coral'} testId="o05-verdict">
              可能剩下 {v.breads.map((b) => `${b} 份`).join('或 ')}。{v.interleavings === null ? '一直等下去的走法数不完，' : `一共 ${v.interleavings} 种次序，`}
              {v.ok ? '每一种都正好一份。' : '不是每一种都正好一份。'}
            </Note>
          ) : (
            <Note>哪个方案不管怎么走都只买一份？挑一个。</Note>
          )}
        </div>
      ) : (
        <div className="os-row os-codes">
          <CodeTrack sys={sys} state={s} proc={0} name={ROOMMATES[0]} testId="o05-code-a" />
          <CodeTrack sys={sys} state={s} proc={1} name={ROOMMATES[1]} testId="o05-code-b" />
          {allDone(sys, s) ? state.round === 0 && s.vars.bread > 1 ? <Note>次序的种数不是概率。真实运行时“看”和“贴”只隔一瞬，很少正好被打断，所以这种错偶尔才冒出来。</Note> : null : <Note>{state.round === WARM_UP ? '下一步轮到谁，由你定。' : '找一种买重的次序。'}</Note>}
        </div>
      )}
    </OsStrip>
  );
}
