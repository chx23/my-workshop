import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Toggle } from '../../../platform/ui/kit.tsx';
import { ATTENTION_SCENARIOS } from '../engine/datasets.ts';
import type { N06State } from '../levels/neuralLevels.ts';
import { SCENARIO_IDS, futureLeak, type N06Action } from '../levels/N06.runtime.ts';
import { AiDock, Choice, Readout } from './AiKit.tsx';

export function N06Panel({ state, dispatch, autoPlaying }: LevelViewProps<N06State, N06Action>) {
  const sc = ATTENTION_SCENARIOS[state.scenarioId];
  const leak = futureLeak(state);
  const p = sc.pronounIndex;
  return (
    <AiDock title="自注意力" testId="ai-panel" actions={<span className="faint">每个词用 Q 去和所有词的 K 比，按权重取 V</span>}>
      <div className="ak-row">
        <Choice label="句子" testId="n06-scenario" value={state.scenarioId} disabled={autoPlaying} onChange={(id) => dispatch({ type: 'setScenario', id })} options={SCENARIO_IDS.map((id) => ({ value: id, label: ATTENTION_SCENARIOS[id].tokens.join(' ') }))} />
      </div>
      <div className="ak-row">
        <Toggle checked={state.causalMask} onChange={() => !autoPlaying && dispatch({ type: 'toggleMask' })} label="因果遮罩" testId="n06-mask" />
        <Choice label="注意力头" testId="n06-head" value={state.selectedHead} disabled={autoPlaying} onChange={(head) => dispatch({ type: 'setHead', head })} options={[0, 1].map((h) => ({ value: h as 0 | 1, label: `第 ${h + 1} 个头` }))} />
        <div className="ak-group">
          <span className="ak-group__label">查询词（舞台上的球也能点）</span>
          <Choice label="查询词" testId="n06-query" value={state.selectedQueryIdx} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'setQuery', index })} options={sc.tokens.map((t, i) => ({ value: i, label: t }))} />
        </div>
        <span className="ak-spacer" />
        <Readout label="看向后面的权重" tone={leak < 1e-9 ? 'green' : 'coral'} testId="n06-leak">
          {leak.toFixed(3)}
        </Readout>
      </div>
      <div className="ak-row">
        <span className="ak-note">把「{sc.tokens[p]}」连到它所指的词的是</span>
        <Choice label="指代头" testId="n06-answer-head" value={state.identifiedCorefHead} disabled={autoPlaying} onChange={(head) => dispatch({ type: 'answerHead', head })} options={[0, 1].map((h) => ({ value: h as 0 | 1, label: `第 ${h + 1} 个头` }))} />
        <span className="ak-note">「{sc.tokens[p]}」指的是</span>
        <Choice label="所指的词" testId="n06-answer-target" value={state.identifiedAntecedentIdx} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'answerTarget', index })} options={sc.tokens.slice(0, p).map((t, i) => ({ value: i, label: t }))} />
      </div>
    </AiDock>
  );
}
