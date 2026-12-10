import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider } from '../../../platform/ui/kit.tsx';
import { MINI_GPT_PROMPTS } from '../engine/datasets.ts';
import { MINI_GPT_CONFIG, MINI_GPT_VOCAB } from '../engine/miniTransformer.ts';
import { focusRound } from '../levels/common.ts';
import { getN08AttributionOracle } from '../levels/neuralLevels.ts';
import { N08_ROUNDS, TEMP_RANGE, TOPK_OPTIONS, TOPP_OPTIONS, promptIds, type N08Action, type N08LevelState } from '../levels/N08.runtime.ts';
import { AiDock, Choice, RoundPicker } from './AiKit.tsx';

export function GenerateRound({ state, dispatch, autoPlaying, sandbox = false }: Pick<LevelViewProps<N08LevelState, N08Action>, 'state' | 'dispatch' | 'autoPlaying'> & { sandbox?: boolean }) {
  const nPrompt = promptIds(state).length;
  const full = state.generatedIds.length >= MINI_GPT_CONFIG.maxSeqLen;
  return (
    <>
      <div className="ak-row ak-row--top">
        <div className="ak-group" style={{ flex: 1 }}>
          <div className="ak-chips" role="group" aria-label="提示词">
            {MINI_GPT_PROMPTS.map((p) => (
              <button key={p.id} type="button" className="ak-chip" aria-pressed={state.promptId === p.id} disabled={autoPlaying} data-testid={`n08-prompt-${p.id}`} onClick={() => dispatch({ type: 'setPrompt', id: p.id })}>
                {p.prompt}
              </button>
            ))}
          </div>
          <div className="ak-seq" data-testid="n08-seq">
            {state.generatedIds.map((id, i) => (
              <span key={i} className="ak-tok" data-new={i >= nPrompt}>
                {MINI_GPT_VOCAB[id]}
              </span>
            ))}
          </div>
          <div className="ak-row">
            <div style={{ width: 220 }}>
              <Slider label="温度" value={state.temperature} min={TEMP_RANGE[0]} max={TEMP_RANGE[1]} step={0.05} disabled={autoPlaying} onChange={(value) => dispatch({ type: 'setTemperature', value })} format={(v) => v.toFixed(2)} testId="n08-temp" />
            </div>
            <div className="ak-group">
              <span className="ak-group__label">Top-K</span>
              <Choice label="Top-K" testId="n08-topk" value={state.topK} disabled={autoPlaying} onChange={(value) => dispatch({ type: 'setTopK', value })} options={TOPK_OPTIONS.map((v) => ({ value: v, label: String(v) }))} />
            </div>
            <div className="ak-group">
              <span className="ak-group__label">Top-P</span>
              <Choice label="Top-P" testId="n08-topp" value={state.topP} disabled={autoPlaying} onChange={(value) => dispatch({ type: 'setTopP', value })} options={TOPP_OPTIONS.map((v) => ({ value: v, label: String(v) }))} />
            </div>
          </div>
          <div className="ak-row">
            <Button size="sm" variant="primary" disabled={autoPlaying || full} onClick={() => dispatch({ type: 'generate' })} data-testid="n08-generate">
              生成下一个词
            </Button>
            <Button size="sm" variant="quiet" disabled={autoPlaying || state.generatedIds.length === nPrompt} onClick={() => dispatch({ type: 'resetGeneration' })} data-testid="n08-reset">
              清掉生成的词
            </Button>
            {sandbox ? null : <span className="ak-note">
              {state.greedyRecord ? '贪心 ✓' : '还没用温度 0 生成'}　{state.highTempRecord ? '抽样 ✓' : '还没用高温生成'}
            </span>}
          </div>
        </div>
      </div>
    </>
  );
}

function InspectRound({ state, dispatch, autoPlaying }: LevelViewProps<N08LevelState, N08Action>) {
  const o = getN08AttributionOracle(promptIds(state), state.inspectLayer, state.inspectHead);
  return (
    <>
      <p className="ak-q">
        选一层、一个头，看提示词最后一个词「{o.queryToken}」的光束。它最关注的是哪个词？
      </p>
      <div className="ak-row">
        <Choice
          label="层和头"
          testId="n08-inspect"
          value={`${state.inspectLayer}${state.inspectHead}`}
          disabled={autoPlaying}
          onChange={(v) => dispatch({ type: 'inspect', layer: Number(v[0]) as 0 | 1, head: Number(v[1]) as 0 | 1 })}
          options={['00', '01', '10', '11'].map((v) => ({ value: v, label: `第 ${Number(v[0]) + 1} 层第 ${Number(v[1]) + 1} 个头` }))}
        />
      </div>
      <div className="ak-row">
        <span className="ak-note">「{o.queryToken}」最关注</span>
        <Choice label="最关注的词" testId="n08-attr" value={state.attributionChoice || null} disabled={autoPlaying} onChange={(token) => dispatch({ type: 'attribute', token })} options={[...new Set(o.tokens)].map((t) => ({ value: t, label: t }))} />
      </div>
    </>
  );
}

export function N08Panel(props: LevelViewProps<N08LevelState, N08Action>) {
  const { state, dispatch, autoPlaying, grade } = props;
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const done = [Boolean(state.greedyRecord && state.highTempRecord), state.attributionChoice !== ''];
  return (
    <AiDock title="迷你 GPT" testId="ai-panel" actions={<span className="faint">2 层、每层 2 个头、64 个词的真实 Transformer</span>}>
      <RoundPicker testId="n08-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={N08_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : done[i] ? 'done' : 'todo' }))} />
      {state.round === 0 ? <GenerateRound {...props} /> : <InspectRound {...props} />}
    </AiDock>
  );
}
