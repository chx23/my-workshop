import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel } from '../../../platform/ui/kit.tsx';
import { studentOf } from '../engine/students.ts';
import { isRevealed } from '../levels/quiz.ts';
import { PICK_TEXT, SEARCH_QUESTIONS, SHELF, TARGET, binaryProbes, drillOver, drillProbes, drillTrace, searchFinished, searchWaits, type Pick, type SearchAction, type SearchState } from '../levels/searchRuntime.ts';
import { QuizBar } from './QuizBar.tsx';
import './algo.css';

const ORDER: readonly Pick[] = ['left', 'hit', 'right'];

export function SearchPanel({ state, dispatch, autoPlaying }: LevelViewProps<SearchState, SearchAction>) {
  const probes = binaryProbes();
  const done = searchFinished(state);
  const next = probes[Math.min(state.picks.length, probes.length - 1)];
  const d = state.drill;
  const over = drillOver(d);
  return (
    <ChipPanel className="ad" aria-label="查找：精确控制" data-testid="algo-panel">
      <div className="ad__row">
        <p className="ad__status" data-tone={done ? 'ok' : state.wrong ? 'bad' : undefined} data-testid={state.wrong ? 'search-wrong' : 'search-status'}>
          {done
            ? `找到了：学号 ${TARGET} 在第 ${next.index + 1} 张，只比较了 ${probes.length} 次。`
            : state.wrong
              ? `「${PICK_TEXT[state.wrong]}」不对：比一比 ${TARGET} 和中间那张 ${SHELF[next.index]} 谁大。`
              : `还剩 ${(next.hi - next.lo + 1).toLocaleString('en-US')} 张，中间是第 ${next.index + 1} 张，学号 ${SHELF[next.index]}；要找 ${TARGET}。`}
        </p>
        {ORDER.map((p) => (
          <Button key={p} size="sm" disabled={autoPlaying || done} data-testid={`search-pick-${p}`} onClick={() => dispatch({ type: 'pick', pick: p })}>
            {PICK_TEXT[p]}
          </Button>
        ))}
        {isRevealed(state.quiz, 'seq') ? (
          <Button size="sm" variant="quiet" disabled={autoPlaying} data-testid="search-race" onClick={() => dispatch({ type: 'race' })}>
            再看一遍一张张找
          </Button>
        ) : null}
        <span className="ad__field">
          八张卡片找{studentOf(d.goal).name}
          <Button size="sm" variant="quiet" aria-pressed={d.method === 'scan'} disabled={autoPlaying} data-testid="drill-scan" onClick={() => dispatch({ type: 'drill', set: { method: 'scan' } })}>
            一张张翻
          </Button>
          <Button size="sm" variant="quiet" aria-pressed={d.method === 'half'} disabled={autoPlaying} data-testid="drill-half" onClick={() => dispatch({ type: 'drill', set: { method: 'half' } })}>
            从中间翻
          </Button>
          <label>
            <input type="checkbox" checked={!d.sorted} disabled={autoPlaying} data-testid="drill-mixed" onChange={(e) => dispatch({ type: 'drill', set: { sorted: !e.target.checked } })} /> 打乱
          </label>
          <Button size="sm" disabled={autoPlaying || over} data-testid="drill-turn" onClick={() => dispatch({ type: 'turn' })}>
            翻下一张
          </Button>
          <span data-testid="drill-count">
            {d.turned} / {drillProbes(d).length}
            {over ? (drillTrace(d).result.found ? '，找到了' : '，漏掉了') : ''}
          </span>
        </span>
      </div>
      <QuizBar questions={SEARCH_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} waits={searchWaits(state)} />
    </ChipPanel>
  );
}
