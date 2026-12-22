import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { averageLooks } from '../engine/hashing.ts';
import { HASH_QUESTIONS, KEYS, LOAD_MAX, LOAD_STEP, PROBE_MAX, PROBE_MIN, freePlay, hashEvents, hashOpen, hashTable, type BucketCount, type HashAction, type HashState } from '../levels/hashRuntime.ts';
import { QuizBar } from './QuizBar.tsx';
import { Replay } from './Replay.tsx';
import './algo.css';

export function HashPanel({ state, dispatch, autoPlaying }: LevelViewProps<HashState, HashAction>) {
  const open = hashOpen(state);
  const events = hashEvents(state.size);
  const ev = state.cursor > 0 ? events[state.cursor - 1] : null;
  const free = freePlay(state) && !autoPlaying;
  const table = hashTable(state);
  const size = (n: number) => !autoPlaying && dispatch({ type: 'size', size: n as BucketCount });
  return (
    <ChipPanel className="ad" aria-label="哈希：精确控制" data-testid="algo-panel">
      <div className="ad__row">
        <Segmented
          aria-label="桶数"
          value={state.probe === null ? String(state.size) : ''}
          onChange={(v) => size(Number(v))}
          options={[
            { value: '40', label: '40 个桶', testId: 'hash-size-40' },
            { value: '41', label: '41 个桶', testId: 'hash-size-41' },
          ]}
        />
        <Replay
          cursor={open ? state.cursor : 0}
          length={events.length}
          onSet={(cursor) => dispatch({ type: 'cursor', cursor })}
          caption={ev ? ev.note : '一个个投进桶里。'}
          disabled={autoPlaying}
          locked={!open ? `先猜 ${state.size} 个桶会撞几次，盖章后才能投。` : state.probe !== null || state.load ? `${table.buckets.reduce((n, b) => n + b.length, 0)} 条全在 ${state.probe ?? state.size} 个桶里。点「40 个桶」或「41 个桶」回到一条条投。` : undefined}
          intervalMs={600}
          testId="hash-replay"
        />
        <label className="ad__field">
          桶数
          <input type="number" min={PROBE_MIN} max={PROBE_MAX} value={state.probe ?? state.size} disabled={!free} data-testid="hash-probe" onChange={(e) => dispatch({ type: 'probe', n: Number(e.target.value) })} />
        </label>
        <label className="ad__field">
          再放
          <input type="range" min={0} max={LOAD_MAX} step={LOAD_STEP} value={state.load} disabled={!free} data-testid="hash-load" onChange={(e) => dispatch({ type: 'load', count: Number(e.target.value) })} />
          {state.load} 条
        </label>
        <label className="ad__field">
          找
          <select value={state.find ?? ''} disabled={autoPlaying || !table.used} data-testid="hash-find" onChange={(e) => dispatch({ type: 'find', key: e.target.value ? Number(e.target.value) : null })}>
            <option value="">不找</option>
            {KEYS.filter((k) => table.buckets.some((b) => b.includes(k))).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <span className="mono" data-testid="hash-cost">
          撞 {table.collisions} 次，最挤 {table.longest} 条，平均翻 {averageLooks(table.buckets).toFixed(2)} 条
        </span>
      </div>
      <QuizBar questions={HASH_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} onOpen={(id) => (id === 'c40' || id === 'c41' || id === 'b54') && size(id === 'c40' ? 40 : 41)} />
    </ChipPanel>
  );
}
