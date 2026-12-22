import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { canStep, isBlocked, isDeadlocked, isDone } from '../engine/interleave.ts';
import { focusRound } from '../levels/common.ts';
import { activeRun, cycleOf, FIX_STRATEGIES, N, O07_ROUNDS, strategyName, strategyVerdict, systemOf, type O07Action, type O07State } from '../levels/O07.runtime.ts';
import { Trail } from './CodeTrack.tsx';
import { ChoiceCards, Note, OsStrip, RoundPicker } from './OsKit.tsx';
import { DINERS } from '../scenes/flat/Doll.tsx';

const NAMES = Array.from({ length: N }, (_, i) => String(i));
const COATS = DINERS.map((d) => d.coat);

export function O07Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<O07State, O07Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const { strategy, schedule, run } = activeRun(state);
  const sys = systemOf(strategy);
  const s = run.final;
  const stuck = isDeadlocked(sys, s);
  const v = state.strategy ? strategyVerdict(state.strategy) : null;
  const round0Done = cycleOf('naive', state.schedule) !== null;
  const roundState = (i: number) => (failed === i ? 'fail' : (i === 0 ? round0Done : v?.ok) ? 'done' : 'todo');
  const stepping = state.round === 0 || state.strategy !== null;
  const fixing = state.round === 1;
  return (
    <OsStrip label="哲学家就餐：精确控制" testId="os-panel">
      <div className="os-row">
        <RoundPicker testId="o07-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={O07_ROUNDS.map((r, i) => ({ label: r.label, state: roundState(i) }))} />
        {fixing ? (
          <ChoiceCards testId="o07-strategy" value={state.strategy} disabled={autoPlaying} onChange={(strategy) => dispatch({ type: 'chooseStrategy', strategy })} options={FIX_STRATEGIES.map((id) => ({ value: id, label: strategyName(id) }))} />
        ) : null}
        {fixing ? (
          v && state.strategy ? (
            <Note tone={v.ok ? 'green' : 'coral'} testId="o07-verdict">
              {v.ok ? `检查了 ${v.states} 个状态，没有一个死锁。` : `会死锁：引擎找到一条 ${v.deadlock?.length} 步的交错。环只是换了个方向。`}
              {stuck ? '你这次也把他们卡住了。' : ''}
            </Note>
          ) : (
            <Note>先选一种规矩，再试着把他们卡住。</Note>
          )
        ) : (
          <Note tone={stuck ? 'coral' : undefined} testId="o07-status">
            {stuck ? '每个人都在等别人手里的叉子，等待首尾相接：这就是死锁。' : '每人先拿左手的叉子，再拿右手的。排一种先后，让所有人都卡住。'}
          </Note>
        )}
      </div>
      <div className="os-row">
        {sys.programs.map((p, i) => {
          const done = isDone(sys, s, i);
          const ins = done ? '吃饱了' : p.code[s.pcs[i]].text;
          return (
            <Button key={i} size="sm" disabled={autoPlaying || !stepping || !canStep(sys, s, i)} data-testid={`o07-step-${i}`} title={ins} onClick={() => dispatch({ type: 'step', proc: i })}>
              <span className="os-swatch" style={{ background: COATS[i] }} />
              {i} 号
              <span className="faint" style={{ marginLeft: 4 }}>
                {isBlocked(sys, s, i) ? '等' : ''}
                {ins.replace('拿起叉子 ', '拿叉 ').replace('放下叉子 ', '放叉 ').replace('请服务员给个座位', '要座位')}
              </span>
            </Button>
          );
        })}
        <Button size="sm" variant="quiet" disabled={autoPlaying || schedule.length === 0} data-testid="o07-undo" onClick={() => dispatch({ type: 'undo' })}>
          撤销
        </Button>
        <Button size="sm" variant="quiet" disabled={autoPlaying || schedule.length === 0} data-testid="o07-clear" onClick={() => dispatch({ type: 'clear' })}>
          清空
        </Button>
        <Trail schedule={schedule.slice(-16)} names={NAMES} colors={COATS} />
      </div>
    </OsStrip>
  );
}
