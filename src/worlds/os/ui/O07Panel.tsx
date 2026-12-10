import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { canStep, isBlocked, isDeadlocked, isDone } from '../engine/interleave.ts';
import { focusRound } from '../levels/common.ts';
import { activeRun, cycleOf, FIX_STRATEGIES, N, O07_ROUNDS, strategyIdea, strategyName, strategyVerdict, systemOf, type O07Action, type O07State } from '../levels/O07.runtime.ts';
import { Trail } from './CodeTrack.tsx';
import { ChoiceCards, Note, OsDock, PROC_CSS, RoundPicker } from './OsKit.tsx';

const NAMES = Array.from({ length: N }, (_, i) => `P${i}`);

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
  return (
    <OsDock title="哲学家就餐" testId="os-panel" actions={<span className="faint">也可以直接点舞台上的哲学家</span>}>
      <RoundPicker testId="o07-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={O07_ROUNDS.map((r, i) => ({ label: r.label, state: roundState(i) }))} />
      {state.round === 0 ? (
        <p className="os-q">每人先拿左手的叉子、再拿右手的。安排他们的先后，让所有人都卡住。</p>
      ) : (
        <>
          <p className="os-q">换一种拿叉子的规矩。引擎会穷举五个人所有可能的交错，找有没有死锁；你也可以自己试着把他们卡住。</p>
          <ChoiceCards testId="o07-strategy" value={state.strategy} disabled={autoPlaying} onChange={(strategy) => dispatch({ type: 'chooseStrategy', strategy })} options={FIX_STRATEGIES.map((id) => ({ value: id, label: strategyName(id), note: strategyIdea(id) }))} />
        </>
      )}
      {stepping ? (
        <div className="os-row">
          {sys.programs.map((p, i) => {
            const done = isDone(sys, s, i);
            const ins = done ? '吃饱了' : p.code[s.pcs[i]].text;
            return (
              <Button key={i} size="sm" disabled={autoPlaying || !canStep(sys, s, i)} data-testid={`o07-step-${i}`} title={ins} onClick={() => dispatch({ type: 'step', proc: i })}>
                <span className="os-swatch" style={{ background: PROC_CSS[i] }} />
                P{i}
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
        </div>
      ) : null}
      {stepping ? <Trail schedule={schedule} names={NAMES} colors={PROC_CSS} /> : null}
      {state.round === 0 ? (
        <Note tone={stuck ? 'coral' : undefined} testId="o07-status">
          {stuck ? '所有人都在等别人手里的叉子：资源分配图首尾相接，这就是死锁。' : '提示：被挡住的人会朝他等的叉子拉一条红色虚线。'}
        </Note>
      ) : v && state.strategy ? (
        <Note tone={v.ok ? 'green' : 'coral'} testId="o07-verdict">
          {v.ok ? `检查了 ${v.states} 个状态，没有一个死锁。` : `会死锁：引擎找到一条 ${v.deadlock?.length} 步的交错（每人都先拿右手的那把，环换了个方向而已）。`}
          {stuck ? ' 你这次排出的顺序卡住了。' : ''}
        </Note>
      ) : (
        <Note>先选一种规矩。</Note>
      )}
    </OsDock>
  );
}
