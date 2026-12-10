import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Toggle } from '../../../platform/ui/kit.tsx';
import { MINI_GPT_VOCAB } from '../engine/miniTransformer.ts';
import { focusRound } from '../levels/common.ts';
import { N05_QUESTIONS, N05_ROUNDS, PE_TOKEN, type N05Action, type N05LevelState } from '../levels/N05.runtime.ts';
import { AiDock, Choice, RoundPicker } from './AiKit.tsx';

const CAT_LEGEND = '青色硬件、金色软件、粉色神经网络、绿色虚词';

export function N05Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<N05LevelState, N05Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const done = [Boolean(state.matchCpu && state.matchAttn), state.peVerified];
  return (
    <AiDock title="词向量与位置" testId="ai-panel" actions={<span className="faint">{CAT_LEGEND}</span>}>
      <RoundPicker testId="n05-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={N05_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : done[i] ? 'done' : 'todo' }))} />
      {state.round === 0 ? (
        <>
          <p className="ak-q">
            点一颗星，金线连向和它<strong>余弦相似度</strong>最高的三个词。在候选里选出和问题词最近的那个。
            {state.selected !== null ? <span className="faint">　当前选中「{MINI_GPT_VOCAB[state.selected]}」</span> : null}
          </p>
          {N05_QUESTIONS.map((q) => (
            <div className="ak-row" key={q.key}>
              <span className="ak-note" style={{ minWidth: 150 }}>
                离「{q.query}」最近的是
              </span>
              <Choice
                label={`离 ${q.query} 最近的词`}
                testId={`n05-${q.key}`}
                value={(q.key === 'cpu' ? state.matchCpu : state.matchAttn) || null}
                disabled={autoPlaying}
                onChange={(token) => dispatch({ type: 'answer', question: q.key, token })}
                options={q.candidates.map((c) => ({ value: c, label: c }))}
              />
            </div>
          ))}
        </>
      ) : (
        <>
          <p className="ak-q">
            「{PE_TOKEN}」出现在第 0 位和第 4 位。只看词向量，模型分不出它们；加上<strong>正弦位置编码</strong>，每个位置多了一组不同频率的波。
          </p>
          <div className="ak-row">
            <Toggle checked={state.pe} onChange={() => !autoPlaying && dispatch({ type: 'togglePe' })} label="叠加位置编码" testId="n05-pe" />
            <Button size="sm" variant="primary" disabled={autoPlaying || !state.pe} onClick={() => dispatch({ type: 'comparePositions' })} data-testid="n05-compare">
              比较两个位置
            </Button>
          </div>
        </>
      )}
    </AiDock>
  );
}
