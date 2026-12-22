import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider, Tabs } from '../../../platform/ui/kit.tsx';
import type { N08Action } from '../levels/N08.runtime.ts';
import { ACT_OPTIONS, CHUNKS, DATASET_IDS, DATASET_ZH, HIDDEN_OPTIONS, LR_RANGE, MAX_STEPS, evalNet, type SandboxAction, type SandboxState } from '../levels/S-NEURAL.runtime.ts';
import { AiDock, Choice, Readout } from './AiKit.tsx';
import { GenerateRound } from './N08Panel.tsx';

const ACT_ZH = { tanh: 'tanh', sigmoid: 'Sigmoid', relu: 'ReLU' } as const;

function TrainControls({ state, dispatch }: { state: SandboxState; dispatch: (a: SandboxAction) => void }) {
  const ev = evalNet(state);
  return (
    <>
      <div className="ak-row">
        <div className="ak-group">
          <span className="ak-group__label">数据</span>
          <Choice label="数据" testId="sn-dataset" value={state.dataset} onChange={(id) => dispatch({ type: 'dataset', id })} options={DATASET_IDS.map((id) => ({ value: id, label: DATASET_ZH[id] }))} />
        </div>
        <div className="ak-group">
          <span className="ak-group__label">隐藏层神经元</span>
          <Choice label="隐藏层神经元" testId="sn-hidden" value={state.hidden} onChange={(n) => dispatch({ type: 'hidden', n })} options={HIDDEN_OPTIONS.map((n) => ({ value: n, label: String(n) }))} />
        </div>
        <div className="ak-group">
          <span className="ak-group__label">激活函数</span>
          <Choice label="激活函数" testId="sn-act" value={state.activation} onChange={(name) => dispatch({ type: 'activation', name })} options={ACT_OPTIONS.map((a) => ({ value: a, label: ACT_ZH[a] }))} />
        </div>
      </div>
      <div className="ak-row">
        <div style={{ width: 240 }}>
          <Slider label="学习率" value={state.lr} min={LR_RANGE[0]} max={LR_RANGE[1]} step={0.05} onChange={(value) => dispatch({ type: 'lr', value })} format={(v) => v.toFixed(2)} testId="sn-lr" />
        </div>
        {CHUNKS.map((n) => (
          <Button key={n} size="sm" variant={n === CHUNKS[0] ? 'primary' : 'quiet'} disabled={state.steps + n > MAX_STEPS} onClick={() => dispatch({ type: 'train', steps: n })} data-testid={`sn-train-${n}`}>
            训练 {n} 步
          </Button>
        ))}
        <Button size="sm" variant="quiet" onClick={() => dispatch({ type: 'reinit' })} data-testid="sn-reinit">
          换一组初始权重
        </Button>
        <span className="ak-spacer" />
        <Readout label="步数" testId="sn-steps">
          {state.steps}
        </Readout>
        <Readout label="损失" tone="pink" testId="sn-loss">
          {ev.loss.toFixed(3)}
        </Readout>
        <Readout label="分对" tone={ev.correctCount === ev.totalCount ? 'green' : 'dim'} testId="sn-acc">
          {ev.correctCount}/{ev.totalCount}
        </Readout>
      </div>
      <p className="ak-note" role="status">
        {state.steps + CHUNKS[0] > MAX_STEPS
          ? `已经练满 ${MAX_STEPS} 步。换一组初始权重再来。`
          : '曲面要在金色点那里升到顶（输出 1），在青色点那里降到底（输出 0）。红色点是还没分对的。换数据、神经元个数或激活函数会从头练起。'}
      </p>
    </>
  );
}

export function SandboxNeuralPanel({ state, dispatch, autoPlaying }: LevelViewProps<SandboxState, SandboxAction>) {
  return (
    <AiDock title="神经网络沙盒" testId="ai-panel" actions={<span className="faint">没有标准答案，随便试</span>}>
      <Tabs
        value={String(state.tab)}
        onChange={(v) => dispatch({ type: 'tab', tab: v === '1' ? 1 : 0 })}
        aria-label="沙盒内容"
        tabs={[
          { value: '0', label: '训练小网络', testId: 'sn-tab-0' },
          { value: '1', label: '迷你 GPT 采样', testId: 'sn-tab-1' },
        ]}
      />
      {state.tab === 0 ? <TrainControls state={state} dispatch={dispatch} /> : <div className="ak-row"><GenerateRound state={state.gen} dispatch={(action: N08Action) => dispatch({ type: 'gen', action })} autoPlaying={autoPlaying} /></div>}
    </AiDock>
  );
}
