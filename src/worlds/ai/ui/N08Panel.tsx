import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider } from '../../../platform/ui/kit.tsx';
import { MINI_GPT_PROMPTS } from '../engine/datasets.ts';
import { MINI_GPT_CONFIG, MINI_GPT_VOCAB } from '../engine/miniTransformer.ts';
import { focusRound } from '../levels/common.ts';
import { getN08AttributionOracle, howToDraw } from '../levels/neuralLevels.ts';
import { N08_ROUNDS, ODD_PROMPTS, TEMP_RANGE, TOPK_OPTIONS, TOPP_OPTIONS, promptIds, stuckAt, type N08Action, type N08LevelState } from '../levels/N08.runtime.ts';
import { pipesOf } from '../scenes/tower/organ.ts';
import { plain } from '../scenes/tower/stars.ts';
import { AiStrip, Choice, RoundPicker } from './AiKit.tsx';

type Props = Pick<LevelViewProps<N08LevelState, N08Action>, 'state' | 'dispatch' | 'autoPlaying'>;

/** Everything the organ does, for the keyboard. The sandbox shows the same controls. */
export function GenerateRound({ state, dispatch, autoPlaying }: Props) {
  const nPrompt = promptIds(state).length;
  const full = state.generatedIds.length >= MINI_GPT_CONFIG.maxSeqLen;
  const stuck = stuckAt(state) !== undefined;
  return (
    <>
      <select className="ak-select" aria-label="句子的开头" data-testid="n08-prompt" disabled={autoPlaying} value={state.promptId} onChange={(e) => dispatch({ type: 'setPrompt', id: e.target.value })}>
        <optgroup label="它读过类似的">
          {MINI_GPT_PROMPTS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.prompt}
            </option>
          ))}
        </optgroup>
        <optgroup label="它没读过的">
          {ODD_PROMPTS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.prompt}
            </option>
          ))}
        </optgroup>
      </select>
      <Slider label="温度" value={state.temperature} min={TEMP_RANGE[0]} max={TEMP_RANGE[1]} step={0.05} disabled={autoPlaying} onChange={(value) => dispatch({ type: 'setTemperature', value })} format={(v) => v.toFixed(2)} testId="n08-temp" />
      <span className="ak-line">
        <span className="ak-note">Top-K</span>
        <Choice label="Top-K" testId="n08-topk" value={state.topK} disabled={autoPlaying} onChange={(value) => dispatch({ type: 'setTopK', value })} options={TOPK_OPTIONS.map((v) => ({ value: v, label: String(v) }))} />
      </span>
      <span className="ak-line">
        <span className="ak-note">Top-P</span>
        <Choice label="Top-P" testId="n08-topp" value={state.topP} disabled={autoPlaying} onChange={(value) => dispatch({ type: 'setTopP', value })} options={TOPP_OPTIONS.map((v) => ({ value: v, label: String(v) }))} />
      </span>
      <Button size="sm" variant="primary" disabled={autoPlaying || full} onClick={() => dispatch({ type: 'generate' })} data-testid="n08-generate">
        让它抽
      </Button>
      <Button size="sm" variant="quiet" disabled={autoPlaying || state.generatedIds.length === nPrompt} onClick={() => dispatch({ type: 'resetGeneration' })} data-testid="n08-reset">
        拿掉重来
      </Button>
      <span className="ak-line">
        <span className="ak-note">自己取</span>
        <span className="ak-chips" role="group" aria-label="自己取下一个词">
          {pipesOf(state)
            .filter((p) => p.kept)
            .map((p) => (
              <button key={p.id} type="button" className="ak-chip" disabled={autoPlaying || full} data-testid={`n08-take-${p.id}`} onClick={() => dispatch({ type: 'take', token: p.id })}>
                {plain(p.token)} {Math.round(p.prob * 100)}%
              </button>
            ))}
        </span>
      </span>
      {stuck ? (
        <span className="ak-note" data-tone="coral" role="status" data-testid="n08-stuck">
          只剩一个词可抽。{howToDraw(promptIds(state), state)}
        </span>
      ) : null}
      <span className="ak-note" data-testid="n08-seq">
        {state.generatedIds.map((id) => plain(MINI_GPT_VOCAB[id])).join(' ')}
      </span>
    </>
  );
}

function InspectRound({ state, dispatch, autoPlaying }: Props) {
  const o = getN08AttributionOracle(promptIds(state), state.inspectLayer, state.inspectHead);
  return (
    <>
      <Choice
        label="层和头"
        testId="n08-inspect"
        value={`${state.inspectLayer}${state.inspectHead}`}
        disabled={autoPlaying}
        onChange={(v) => dispatch({ type: 'inspect', layer: Number(v[0]) as 0 | 1, head: Number(v[1]) as 0 | 1 })}
        options={['00', '01', '10', '11'].map((v) => ({ value: v, label: `第 ${Number(v[0]) + 1} 层第 ${Number(v[1]) + 1} 个头` }))}
      />
      <span className="ak-line">
        <span className="ak-note">「{o.queryToken}」最关注</span>
        <Choice label="最关注的词" testId="n08-attr" value={state.attributionChoice || null} disabled={autoPlaying} onChange={(token) => dispatch({ type: 'attribute', token })} options={[...new Set(o.tokens)].map((t) => ({ value: t, label: plain(t) }))} />
      </span>
    </>
  );
}

export function N08Panel(props: LevelViewProps<N08LevelState, N08Action>) {
  const { state, dispatch, autoPlaying, grade } = props;
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const done = [Boolean(state.greedyRecord && state.highTempRecord), state.attributionChoice !== ''];
  return (
    <AiStrip label="续写：精确控制">
      <div className="ak-row">
        <RoundPicker testId="n08-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={N08_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : done[i] ? 'done' : 'todo' }))} />
        {state.round === 0 ? <GenerateRound state={state} dispatch={dispatch} autoPlaying={autoPlaying} /> : <InspectRound state={state} dispatch={dispatch} autoPlaying={autoPlaying} />}
      </div>
    </AiStrip>
  );
}
