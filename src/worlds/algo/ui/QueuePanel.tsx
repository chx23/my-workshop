import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel } from '../../../platform/ui/kit.tsx';
import { queueContents } from '../engine/stackQueue.ts';
import { OP_LIMIT, QUEUE_QUESTIONS, playerQueue, playerStack, queueOpen, stackOpen, type QueueLevelAction, type QueueLevelState } from '../levels/queueRuntime.ts';
import { QuizBar } from './QuizBar.tsx';
import './algo.css';

export function QueuePanel({ state, dispatch, autoPlaying }: LevelViewProps<QueueLevelState, QueueLevelAction>) {
  const q = playerQueue(state).result;
  const s = playerStack(state).result;
  const qOn = queueOpen(state) && !autoPlaying;
  const sOn = stackOpen(state) && !autoPlaying;
  const sFull = state.sOps.length >= OP_LIMIT;
  const qFull = state.qOps.length >= OP_LIMIT;
  return (
    <ChipPanel className="ad" aria-label="栈和队列：精确控制" data-testid="algo-panel">
      <div className="ad__row">
        <strong>栈</strong>
        <Button size="sm" disabled={!sOn || sFull} data-testid="stack-push" onClick={() => dispatch({ type: 'push' })}>
          压入
        </Button>
        <Button size="sm" disabled={!sOn || sFull} data-testid="stack-pop" onClick={() => dispatch({ type: 'pop' })}>
          弹出
        </Button>
        <Button size="sm" variant="quiet" disabled={!sOn} data-testid="stack-reset" onClick={() => dispatch({ type: 'resetStack' })}>
          清空
        </Button>
        <span className="mono" data-testid="stack-state">
          栈里 {s.state.cells.filter(Boolean).join('') || '空'}，弹出 {s.popped.join(' ') || '无'}
        </span>
        <strong>循环队列</strong>
        <Button size="sm" disabled={!qOn || qFull} data-testid="queue-dequeue" onClick={() => dispatch({ type: 'dequeue' })}>
          出队
        </Button>
        <Button size="sm" disabled={!qOn || qFull} data-testid="queue-enqueue" onClick={() => dispatch({ type: 'enqueue' })}>
          入队
        </Button>
        <Button size="sm" variant="quiet" disabled={!qOn} data-testid="queue-reset" onClick={() => dispatch({ type: 'resetQueue' })}>
          恢复
        </Button>
        <label className="ad__field">
          <input type="checkbox" checked={state.spare} disabled={autoPlaying} data-testid="queue-spare" onChange={(e) => dispatch({ type: 'spare', on: e.target.checked })} /> 留一格不用
        </label>
        <span className="mono" data-testid="queue-state">
          头 {q.head} 尾 {q.tail}：{queueContents(q).join('') || '空'}
          {state.refused ? '，不能再放了' : ''}
        </span>
        {sFull || qFull ? <span className="faint">已经搬了 {OP_LIMIT} 次，按「{sFull ? '清空' : '恢复'}」从头再来。</span> : null}
        {!qOn || !sOn ? <span className="faint">{autoPlaying ? '' : !queueOpen(state) ? '第 1、2 题盖章后能动队列，第 4 题盖章后能动栈。' : '第 4 题盖章后能动栈。'}</span> : null}
      </div>
      <QuizBar questions={QUEUE_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
    </ChipPanel>
  );
}
