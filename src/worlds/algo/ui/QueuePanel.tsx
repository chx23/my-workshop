import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel } from '../../../platform/ui/kit.tsx';
import { queueContents } from '../engine/stackQueue.ts';
import { playerQueue, playerStack, QUEUE_QUESTIONS, queueOpen, stackOpen, type QueueLevelAction, type QueueLevelState } from '../levels/queueRuntime.ts';
import { QuizList } from './QuizList.tsx';
import './algo.css';

/** DS03 dock: queue and stack buttons (open once the predictions are committed). */
export function QueuePanel({ state, dispatch, autoPlaying }: LevelViewProps<QueueLevelState, QueueLevelAction>) {
  const qt = playerQueue(state);
  const st = playerStack(state);
  const lastQ = qt.events[qt.events.length - 1];
  const lastS = st.events[st.events.length - 1];
  const qOn = queueOpen(state) && !autoPlaying;
  const sOn = stackOpen(state) && !autoPlaying;
  return (
    <div className="ad" data-testid="algo-panel">
      <ChipPanel className="ad__main" title="动手验证">
        <div className="ad__col">
          <div className="ad__row">
            <strong>循环队列</strong>
            <Button size="sm" disabled={!qOn} data-testid="queue-dequeue" onClick={() => dispatch({ type: 'dequeue' })}>
              出队
            </Button>
            <Button size="sm" disabled={!qOn} data-testid="queue-enqueue" onClick={() => dispatch({ type: 'enqueue' })}>
              入队下一个字母
            </Button>
            <Button size="sm" variant="quiet" disabled={!qOn} data-testid="queue-reset" onClick={() => dispatch({ type: 'resetQueue' })}>
              恢复
            </Button>
            <span className="faint mono">
              头 {qt.result.head} 尾 {qt.result.tail}：{queueContents(qt.result).join('')}
            </span>
          </div>
          <p className="ad__status" data-tone={lastQ && 'ok' in lastQ && !lastQ.ok ? 'bad' : undefined}>
            {queueOpen(state) ? (lastQ ? lastQ.note : '照题目的顺序点按钮，看头尾指针怎么走。') : '先预测头指针和尾指针的位置并确认。'}
          </p>
          <div className="ad__row">
            <strong>栈</strong>
            <Button size="sm" disabled={!sOn} data-testid="stack-push" onClick={() => dispatch({ type: 'push' })}>
              压入下一个字母
            </Button>
            <Button size="sm" disabled={!sOn} data-testid="stack-pop" onClick={() => dispatch({ type: 'pop' })}>
              弹出
            </Button>
            <Button size="sm" variant="quiet" disabled={!sOn} data-testid="stack-reset" onClick={() => dispatch({ type: 'resetStack' })}>
              清空
            </Button>
            <span className="faint mono">弹出：{st.result.popped.join(' ') || '无'}</span>
          </div>
          <p className="ad__status" data-tone={lastS && 'ok' in lastS && !lastS.ok ? 'bad' : undefined}>
            {stackOpen(state) ? (lastS ? lastS.note : '字母按 A、B、C… 的顺序压入。') : '先预测弹出顺序并确认。'}
          </p>
        </div>
      </ChipPanel>
      <ChipPanel className="ad__quiz" title="先预测，再动手">
        <QuizList questions={QUEUE_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
      </ChipPanel>
    </div>
  );
}
