import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel } from '../../../platform/ui/kit.tsx';
import { binaryProbes, PICK_TEXT, SEARCH_QUESTIONS, SHELF, TARGET, searchFinished, type Pick, type SearchAction, type SearchState } from '../levels/searchRuntime.ts';
import { isRevealed } from '../levels/quiz.ts';
import { QuizList } from './QuizList.tsx';
import './algo.css';

const ORDER: readonly Pick[] = ['left', 'hit', 'right'];

/** A02 dock: play the binary search one probe at a time, then predict the counts. */
export function SearchPanel({ state, dispatch, autoPlaying }: LevelViewProps<SearchState, SearchAction>) {
  const probes = binaryProbes();
  const done = searchFinished(state);
  const next = probes[state.picks.length];
  const last = probes[probes.length - 1];
  return (
    <div className="ad" data-testid="algo-panel">
      <ChipPanel className="ad__main" title="二分查找" actions={<span className="faint mono">比较 {state.picks.length} 次</span>}>
        <div className="ad__col">
          {done ? (
            <p className="ad__status" data-tone="ok" data-testid="search-status">
              找到了：学号 <span className="mono">{TARGET}</span> 在第 {last.index + 1} 本，只比较了 {probes.length} 次。
            </p>
          ) : (
            <p className="ad__status" data-testid="search-status">
              还剩第 {next.lo + 1} 到第 {next.hi + 1} 本，共 {(next.hi - next.lo + 1).toLocaleString('en-US')} 本。中间是第 {next.index + 1} 本，学号{' '}
              <span className="mono" style={{ color: 'var(--gold)' }}>
                {SHELF[next.index]}
              </span>
              ；要找的是 <span className="mono">{TARGET}</span>。
            </p>
          )}
          <div className="ad__row">
            {ORDER.map((p) => (
              <Button key={p} size="sm" variant={p === 'hit' ? 'default' : 'default'} disabled={autoPlaying || done} data-testid={`search-pick-${p}`} onClick={() => dispatch({ type: 'pick', pick: p })}>
                {PICK_TEXT[p]}
              </Button>
            ))}
            {isRevealed(state.quiz, 'seq') ? (
              <Button size="sm" variant="quiet" disabled={autoPlaying} data-testid="search-race" onClick={() => dispatch({ type: 'race' })}>
                再看一遍顺序查找
              </Button>
            ) : null}
          </div>
          {state.wrong ? (
            <p className="ad__status" data-tone="bad" data-testid="search-wrong">
              「{PICK_TEXT[state.wrong]}」不对：比一比目标和中间那本的学号谁大。
            </p>
          ) : (
            <p className="ad__hint">目标比中间小就在前半段，比中间大就在后半段。每判断一次，剩下的书少一半。</p>
          )}
          <div className="atape" role="group" aria-label="每次比较的中间记录">
            {probes.slice(0, state.picks.length).map((p, k) => (
              <span key={k} className="atape__cell" style={{ fontFamily: 'var(--font-ui)' }} data-tone={p.outcome === 'eq' ? 'green' : 'cyan'} title={p.note}>
                {k + 1} {p.outcome === 'eq' ? '就是它' : p.outcome === 'lt' ? '在前' : '在后'}
              </span>
            ))}
          </div>
        </div>
      </ChipPanel>
      <ChipPanel className="ad__quiz" title="先预测，再验证">
        <QuizList questions={SEARCH_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
      </ChipPanel>
    </div>
  );
}
