import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Toggle } from '../../../platform/ui/kit.tsx';
import { ATTENTION_SCENARIOS } from '../engine/datasets.ts';
import { SCENARIO_IDS, THREAD, futureLeak, meddled, type N06Action, type N06LevelState } from '../levels/N06.runtime.ts';
import { plain } from '../scenes/tower/stars.ts';
import { AiStrip, Choice, Readout } from './AiKit.tsx';

const HEADS = ([0, 1] as const).map((h) => ({ value: h, label: `第 ${h + 1} 个头` }));

export function N06Panel({ state, dispatch, autoPlaying }: LevelViewProps<N06LevelState, N06Action>) {
  const sc = ATTENTION_SCENARIOS[state.scenarioId];
  const leak = futureLeak(state);
  const p = sc.pronounIndex;
  const { effect, now, was } = meddled(state);
  const said = (w: typeof now) => `「${plain(w.token)}」${Math.round(w.prob * 100)}%`;
  return (
    <AiStrip label="注意力：精确控制">
      <div className="ak-row">
        <select className="ak-select" aria-label="句子" data-testid="n06-scenario" disabled={autoPlaying} value={state.scenarioId} onChange={(e) => dispatch({ type: 'setScenario', id: e.target.value as (typeof SCENARIO_IDS)[number] })}>
          {SCENARIO_IDS.map((id) => (
            <option key={id} value={id}>
              {ATTENTION_SCENARIOS[id].tokens.join(' ')}
            </option>
          ))}
        </select>
        <span className="ak-line">
          <span className="ak-note">谁在看</span>
          <Choice label="谁在看" testId="n06-query" value={state.selectedQueryIdx} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'setQuery', index })} options={sc.tokens.map((t, i) => ({ value: i, label: t }))} />
        </span>
        <Choice label="注意力头" testId="n06-head" value={state.selectedHead} disabled={autoPlaying} onChange={(head) => dispatch({ type: 'setHead', head })} options={HEADS} />
        <Toggle checked={state.causalMask} onChange={() => !autoPlaying && dispatch({ type: 'toggleMask' })} label="合上挡板" testId="n06-mask" />
        <Readout label="整句偷看的总量" tone={leak < 1e-9 ? 'green' : 'coral'} testId="n06-leak">
          {leak.toFixed(3)}
        </Readout>
      </div>
      <div className="ak-row">
        <span className="ak-line">
          <span className="ak-note">找「{sc.tokens[p]}」是谁的头</span>
          <Choice label="指代头" testId="n06-answer-head" value={state.identifiedCorefHead} disabled={autoPlaying} onChange={(head) => dispatch({ type: 'answerHead', head })} options={HEADS} />
        </span>
        <span className="ak-line">
          <span className="ak-note">「{sc.tokens[p]}」就是</span>
          <Choice label="所指的词" testId="n06-answer-target" value={state.identifiedAntecedentIdx} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'answerTarget', index })} options={sc.tokens.slice(0, p).map((t, i) => ({ value: i, label: t }))} />
        </span>
        <span className="ak-line">
          <span className="ak-note">捣乱：盖住</span>
          <Choice label="盖住哪个词" testId="n06-cover" value={state.covered} disabled={autoPlaying} onChange={(seat) => dispatch({ type: 'coverWord', seat })} options={state.order.map((w, i) => ({ value: i, label: THREAD[w] }))} />
          <Button size="sm" variant="quiet" disabled={autoPlaying} onClick={() => dispatch({ type: 'swapWords', a: 0, b: 2 })} data-testid="n06-swap">
            一三对调
          </Button>
          <Button size="sm" variant="quiet" disabled={autoPlaying} onClick={() => dispatch({ type: 'tidyWords' })} data-testid="n06-tidy">
            摆回
          </Button>
          <span className="ak-note" role="status" data-tone={effect === 'none' ? undefined : effect === 'same' ? 'green' : 'coral'} data-testid="n06-next">
            {effect === 'none' ? `它接着会说${said(now)}` : effect === 'same' ? `还是这个词，把握变了：${said(now)}，原来 ${Math.round(was.prob * 100)}%` : `接的词变了：${said(now)}，原来是${said(was)}`}
          </span>
        </span>
      </div>
    </AiStrip>
  );
}
