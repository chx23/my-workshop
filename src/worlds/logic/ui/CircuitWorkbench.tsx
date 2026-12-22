import { ReactFlowProvider } from '@xyflow/react';
import { useEffect, useMemo, useState } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel, Tabs } from '../../../platform/ui/kit.tsx';
import { layeredLayout } from '../engine/arrange.ts';
import { findUnconnectedInputPorts } from '../engine/diagnostics.ts';
import { createId } from '../engine/id.ts';
import { createCircuit } from '../engine/model.ts';
import { getLogicLevel } from '../levels/catalog.ts';
import { visibleChips, type ChipEntry } from '../levels/chips.ts';
import {
  feedingCone,
  focusSnapshot,
  formatInputs,
  fullLibrary,
  isClocked,
  liveSnapshot,
  probeOf,
  type CircuitAction,
  type CircuitState,
  type LogicFocus,
} from '../levels/circuitRuntime.ts';
import { CircuitEditor } from './CircuitEditor.tsx';
import { nodeTitle } from './GateNode.tsx';
import { circuitCard } from '../scenes/lab/words.ts';
import { GuessStrip } from './GuessStrip.tsx';
import { KeyboardPatch } from './KeyboardPatch.tsx';
import { Palette } from './Palette.tsx';
import { TruthTable, Waveform } from './SignalViews.tsx';
import { prefetchJudge } from '../levels/prefetchJudge.ts';
import './logic.css';

type BottomTab = 'table' | 'wave' | 'check';
const AUTO_CLOCK_MS = 650;

function Inspector({ state, dispatch, disabled }: { state: CircuitState; dispatch: (a: CircuitAction) => void; disabled: boolean }) {
  const fixed = useMemo(() => createCircuit(state.levelId).nodes.map((n) => n.id), [state.levelId]);
  const picked = state.circuit.nodes.filter((n) => state.selection.includes(n.id));
  const movable = picked.filter((n) => !fixed.includes(n.id) && n.type !== 'INPUT' && n.type !== 'OUTPUT');
  const [name, setName] = useState('');
  if (picked.length === 0) return null;
  const one = picked.length === 1 ? picked[0] : null;
  return (
    <div className="lg-inspector" data-testid="logic-inspector">
      {one ? (
        <>
          <strong className="lg-inspector__title">{nodeTitle(one)}</strong>
          {one.type === 'CONST' ? (
            <label className="lg-field">
              <span className="faint">值</span>
              <input
                className="mono"
                type="number"
                min={0}
                max={2 ** (one.bits ?? 1) - 1}
                value={one.value ?? 0}
                disabled={disabled}
                data-testid="inspector-const"
                onChange={(e) => dispatch({ type: 'setConst', id: one.id, value: Math.max(0, Math.min(2 ** (one.bits ?? 1) - 1, Math.trunc(Number(e.target.value) || 0))) })}
              />
            </label>
          ) : null}
          {!fixed.includes(one.id) ? (
            <label className="lg-field">
              <span className="faint">备注</span>
              <input key={one.id} defaultValue={one.alias ?? ''} placeholder="给它起个名" disabled={disabled} onBlur={(e) => dispatch({ type: 'setAlias', id: one.id, alias: e.target.value })} />
            </label>
          ) : null}
        </>
      ) : (
        <strong className="lg-inspector__title">选中了 {picked.length} 个元件</strong>
      )}
      {movable.length > 0 ? (
        <>
          <label className="lg-field">
            <span className="faint">封装成</span>
            <input value={name} placeholder="芯片名，如 全加器" onChange={(e) => setName(e.target.value)} disabled={disabled} data-testid="inspector-pack-name" />
          </label>
          <Button
            size="sm"
            disabled={disabled || !name.trim()}
            data-testid="inspector-pack"
            onClick={() => {
              dispatch({ type: 'package', nodeIds: movable.map((n) => n.id), name: name.trim(), key: `${createId('mine')}@1`, instanceId: createId('chip') });
              setName('');
            }}
          >
            封装
          </Button>
          <Button size="sm" variant="quiet" disabled={disabled} data-testid="inspector-delete" onClick={() => dispatch({ type: 'remove', nodeIds: movable.map((n) => n.id), wireIds: [] })}>
            删除
          </Button>
        </>
      ) : null}
    </div>
  );
}

/** Dock for every circuit lesson: palette, React Flow board, truth table / waveform, checks. */
export function CircuitWorkbench({ state, dispatch, autoPlaying, grade }: LevelViewProps<CircuitState, CircuitAction>) {
  useEffect(prefetchJudge, []);
  const spec = getLogicLevel(state.levelId);
  const clocked = isClocked(state.levelId);
  const lib = fullLibrary(state);
  const fixedIds = useMemo(() => createCircuit(state.levelId).nodes.map((n) => n.id), [state.levelId]);
  const [bits, setBits] = useState(1);
  const [tab, setTab] = useState<BottomTab>(clocked ? 'wave' : spec.mode === 'sandbox' ? 'check' : 'table');
  const [autoClock, setAutoClock] = useState(false);
  const focus = grade && !grade.passed ? ((grade.focus as LogicFocus | undefined) ?? null) : null;

  const snapshot = useMemo(() => (focus?.kind === 'row' ? focusSnapshot(state, focus) : null) ?? liveSnapshot(state), [state, focus]);
  const cone = useMemo(() => (focus?.kind === 'row' ? feedingCone(state.circuit, focus.mismatches) : new Set<string>()), [state.circuit, focus]);
  const question = useMemo(() => circuitCard(state), [state]);
  const { error: circuitError } = probeOf(state.circuit, lib);
  const dangling = useMemo(() => findUnconnectedInputPorts(state.circuit, lib), [state.circuit, lib]);

  const chips = useMemo<ChipEntry[]>(
    () => [
      ...Object.entries(state.custom).map(([key, def]) => ({ key, name: def.name, from: def.sourceLevel ?? state.levelId, given: false })),
      // the newest first: this board is most likely to need them
      ...[...visibleChips(state.levelId)].reverse(),
    ],
    [state.custom, state.levelId]
  );
  const gates = spec.allowed.filter((g) => !(g === 'ROM' && spec.fixedRomId));
  const showBits = [...spec.inputPorts, ...spec.outputPorts].some((p) => p.bits > 1) || spec.mode === 'sandbox';

  useEffect(() => {
    if (!autoClock || autoPlaying) return undefined;
    const t = window.setInterval(() => dispatch({ type: 'clock' }), AUTO_CLOCK_MS);
    return () => window.clearInterval(t);
  }, [autoClock, autoPlaying, dispatch]);

  const tabs = [
    ...(spec.mode === 'combinational' ? [{ value: 'table' as const, label: '真值表', testId: 'tab-table' }] : []),
    ...(clocked ? [{ value: 'wave' as const, label: '波形', testId: 'tab-wave' }] : []),
    { value: 'check' as const, label: dangling.length ? `检查 ${dangling.length}` : '检查', testId: 'tab-check' },
  ];

  return (
    <div className="lg" data-testid="logic-panel">
      <ReactFlowProvider>
        <ChipPanel className="lg-top" bodyClassName="lg-top__body">
          <Palette circuit={state.circuit} gates={gates} chips={chips} bits={bits} showBits={showBits} shared={state.levelId === 'S-LOGIC'} onBits={setBits} disabled={autoPlaying} dispatch={dispatch} />
          <KeyboardPatch state={state} dispatch={dispatch} disabled={autoPlaying} />
          <GuessStrip card={question} dispatch={dispatch} disabled={autoPlaying} />
        </ChipPanel>

        <ChipPanel
          className="lg-board"
          title="电路板"
          bodyClassName="lg-board__body"
          actions={
            <div className="lg-board__tools">
              <Button size="sm" variant="quiet" disabled={autoPlaying} data-testid="logic-arrange" onClick={() => dispatch({ type: 'arrange', positions: layeredLayout(state.circuit, lib) })}>
                整理布局
              </Button>
              <Button size="sm" variant="quiet" disabled={autoPlaying} data-testid="logic-reset" onClick={() => dispatch({ type: 'reset' })}>
                清空重来
              </Button>
            </div>
          }
        >
          <CircuitEditor
            circuit={state.circuit}
            library={lib}
            fixedIds={fixedIds}
            snapshot={snapshot}
            inputs={state.inputs}
            selection={state.selection}
            fresh={state.fresh}
            focus={focus}
            cone={cone}
            readOnly={autoPlaying}
            dispatch={dispatch}
          />
          {focus?.kind === 'row' ? (
            <div className="lg-banner" data-tone="bad" data-testid="logic-counterexample">
              <span>
                正在显示反例：{focus.scenarioId ? `时序第 ${(focus.stepIndex ?? 0) + 1} 步，` : ''}
                {formatInputs(focus.inputs)}。红色导线通向出错的 {focus.mismatches.join('、')}。
              </span>
              {!focus.scenarioId ? (
                <Button size="sm" variant="quiet" onClick={() => dispatch({ type: 'setInputs', inputs: focus.inputs })}>
                  送进电路
                </Button>
              ) : null}
            </div>
          ) : state.error ? (
            <div className="lg-banner" data-tone="bad" data-testid="logic-error">
              <span>{state.error}</span>
              <Button size="sm" variant="quiet" onClick={() => dispatch({ type: 'dismissError' })}>
                知道了
              </Button>
            </div>
          ) : null}
          <Inspector state={state} dispatch={dispatch} disabled={autoPlaying} />
        </ChipPanel>

        <ChipPanel
          className="lg-bottom"
          bodyClassName="lg-bottom__body"
          title={<Tabs aria-label="信号视图" value={tab} tabs={tabs} onChange={setTab} />}
          actions={
            clocked ? (
              <div className="lg-clock">
                <span className="mono faint" data-testid="logic-cycle">
                  第 {state.clock?.cycle ?? 0} 拍
                </span>
                <Button size="sm" disabled={autoPlaying || Boolean(circuitError)} data-testid="logic-clock" onClick={() => dispatch({ type: 'clock' })}>
                  打一拍
                </Button>
                <Button size="sm" variant="quiet" disabled={autoPlaying || Boolean(circuitError)} aria-pressed={autoClock} data-testid="logic-autoclock" onClick={() => setAutoClock((v) => !v)}>
                  {autoClock ? '停下' : '连续'}
                </Button>
                <Button size="sm" variant="quiet" disabled={autoPlaying} data-testid="logic-reset-clock" onClick={() => dispatch({ type: 'resetClock' })}>
                  清空状态
                </Button>
              </div>
            ) : null
          }
        >
          {tab === 'table' && spec.mode === 'combinational' ? <TruthTable state={state} spec={spec} focus={focus} dispatch={dispatch} disabled={autoPlaying} /> : null}
          {tab === 'wave' && clocked ? <Waveform state={state} spec={spec} /> : null}
          {tab === 'check' ? (
            <div className="lg-checks" data-testid="logic-checks">
              {circuitError ? <p data-tone="bad">{circuitError}</p> : <p data-tone="ok">电路结构合法，可以运行。</p>}
              {dangling.length === 0 ? (
                <p data-tone="ok">所有输入口都接上了线。</p>
              ) : (
                <>
                  <p data-tone="warn">还有 {dangling.length} 个输入口没接线（它们读出来是 X）：</p>
                  <ul>
                    {dangling.slice(0, 12).map((d) => (
                      <li key={`${d.nodeId}:${d.portId}`}>
                        <button type="button" className="lg-link" onClick={() => dispatch({ type: 'select', ids: [d.nodeId] })}>
                          {d.nodeType === 'OUTPUT' ? `输出 ${d.nodeId}` : `${d.nodeLabel} 的 ${d.portLabel}`}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ) : null}
        </ChipPanel>
      </ReactFlowProvider>
    </div>
  );
}
