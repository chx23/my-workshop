import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { bucketOf } from '../engine/hashing.ts';
import { HASH_QUESTIONS, hashEvents, hashOpen, KEYS, type BucketCount, type HashAction, type HashState } from '../levels/hashRuntime.ts';
import { QuizList } from './QuizList.tsx';
import { Replay } from './Replay.tsx';
import './algo.css';

/** FS02 dock: bucket count switch, the key list with remainders, and the insertion replay. */
export function HashPanel({ state, dispatch, autoPlaying }: LevelViewProps<HashState, HashAction>) {
  const open = hashOpen(state);
  const events = hashEvents(state.size);
  const ev = state.cursor > 0 ? events[state.cursor - 1] : null;
  return (
    <div className="ad" data-testid="algo-panel">
      <ChipPanel
        className="ad__main"
        title={
          <Segmented
            aria-label="桶数"
            value={String(state.size)}
            onChange={(v) => !autoPlaying && dispatch({ type: 'size', size: Number(v) as BucketCount })}
            options={[
              { value: '40', label: '40 个桶', testId: 'hash-size-40' },
              { value: '41', label: '41 个桶', testId: 'hash-size-41' },
            ]}
          />
        }
        actions={<span className="faint">桶号 = 关键字 ÷ 桶数的余数</span>}
      >
        <div className="ad__col">
          <div className="atape">
            {KEYS.map((k, i) => (
              <span key={k} className="atape__cell" data-tone={open && i < state.cursor ? 'cyan' : undefined} title={open ? `${k} → ${bucketOf(k, state.size)}` : undefined}>
                {k}
              </span>
            ))}
          </div>
          <Replay
            cursor={open ? state.cursor : 0}
            length={events.length}
            onSet={(cursor) => dispatch({ type: 'cursor', cursor })}
            caption={ev ? ev.note : '点「播放」把关键字一个个放进桶。'}
            disabled={autoPlaying}
            locked={open ? undefined : `先预测 ${state.size} 个桶时的冲突次数并确认。`}
            intervalMs={600}
            testId="hash-replay"
          />
          <p className="ad__status">{state.seen.length ? `已看完：${state.seen.map((n) => `${n} 个桶`).join('、')}` : '两种桶数都要预测并播放到底。'}</p>
        </div>
      </ChipPanel>
      <ChipPanel className="ad__quiz" title="先预测，再分桶">
        <QuizList questions={HASH_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
      </ChipPanel>
    </div>
  );
}
