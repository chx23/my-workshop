import { ArrowRight, CircleDot, Cpu, Play, Pause, RotateCcw, Sparkles, StepForward, Wrench } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { instructionLabel, instructionSet } from '../../../worlds/logic/engine/architectureSpec.ts';
import { assemble } from '../../../worlds/logic/engine/assembler.ts';
import type { Signal, Simulation, TestResult } from '../../../worlds/logic/engine/contracts.ts';
import { programmingCases } from '../../../worlds/logic/levels/catalog.ts';

export interface ProgrammingEditorPanelProps {
  readonly source: string;
  readonly onChangeSource: (next: string) => void;
  readonly onAssembleAndLoad: () => void;
  readonly assembleError: string;
  readonly romWords: number[];
  readonly simulation: Simulation;
  readonly breakpoints: number[];
  readonly onToggleBreakpoint: (addr: number) => void;
  readonly playing: boolean;
  readonly onTogglePlay: () => void;
  readonly onStepCycle: () => void;
  readonly onStepInstruction: () => void;
  readonly onResetRun: () => void;
  readonly onSelectCase: (caseId: string) => void;
  readonly judgeResult: TestResult | null;
  readonly onNavigateRisc: () => void;
  readonly streamingLine?: number;
  readonly formula?: string;
}

const TELEMETRY_KEYS = ['PC', 'IR', 'Phase', 'A', 'B', 'Z', 'Out', 'Halt', 'Fault'] as const;

export function ProgrammingEditorPanel({
  source,
  onChangeSource,
  onAssembleAndLoad,
  assembleError,
  romWords,
  simulation,
  breakpoints,
  onToggleBreakpoint,
  playing,
  onTogglePlay,
  onStepCycle,
  onStepInstruction,
  onResetRun,
  onSelectCase,
  judgeResult,
  onNavigateRisc,
  streamingLine = 0,
  formula,
}: ProgrammingEditorPanelProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [monitorSubTab, setMonitorSubTab] = useState<'rom' | 'judge'>('rom');
  const cases = useMemo(() => programmingCases('L14'), []);
  const activeCaseId = simulation.program?.caseId ?? cases[0]?.id ?? '';
  const activeCase = cases.find((c) => c.id === activeCaseId) ?? cases[0];
  const pc = typeof simulation.values.PC === 'number' ? simulation.values.PC : -1;

  useEffect(() => {
    if (streamingLine > 0 && textareaRef.current) {
      textareaRef.current.scrollTop = textareaRef.current.scrollHeight;
    }
  }, [streamingLine, source]);

  useEffect(() => {
    if (judgeResult && judgeResult.rows.length > 0) {
      setMonitorSubTab('judge');
    } else {
      setMonitorSubTab('rom');
    }
  }, [judgeResult]);

  const listingPreview = useMemo(() => {
    try {
      return assemble(source).listing;
    } catch {
      return romWords.map((word, address) => ({
        address,
        word,
        line: address + 1,
        text: instructionLabel(word),
      }));
    }
  }, [source, romWords]);

  const ramSlice = useMemo(() => {
    const mem: Signal[] = simulation.program?.memory ?? [];
    return [240, 241, 242, 243, 244, 245, 246, 247].map((addr) => ({
      addr,
      value: mem[addr] ?? 0,
    }));
  }, [simulation.program?.memory]);

  const hasJudgeRows = Boolean(judgeResult && judgeResult.rows.length > 0);

  return (
    <div className="cw-cockpit-split lw-prog-grid" data-testid="l14-programming-panel">
      {/* Left column: Assembly source + ISA cheat sheet */}
      <div className="cw-card lw-prog-pane">
        <div className="cw-card-header lw-prog-header">
          <h3 className="cw-card-title lw-prog-title">门级 8 位 CPU 汇编</h3>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
            {streamingLine > 0 ? (
              <span className="cw-badge cw-badge-compact cw-badge-autosolve cw-mono" data-testid="l14-streaming-badge">
                <Sparkles size={11} aria-hidden="true" />
                第 {streamingLine} 行
              </span>
            ) : null}
            <button type="button" className="cw-btn cw-btn-xs cw-btn-computing" onClick={onAssembleAndLoad}>
              <Wrench size={12} /> 汇编并写入 ROM
            </button>
          </div>
        </div>

        {formula ? (
          <div className="lw-formula lw-prog-formula" title={formula}>
            {formula}
          </div>
        ) : null}

        <textarea
          ref={textareaRef}
          className="lw-asm-textarea"
          data-streaming={streamingLine > 0 ? 'true' : undefined}
          aria-label="L14 门级 CPU 汇编源码"
          spellCheck={false}
          value={source}
          onChange={(e) => onChangeSource(e.target.value)}
          placeholder="; 在此输入 8 位门级 CPU 汇编，例如:\nLOAD 240\nSTORE 242\nOUT\nHLT"
        />

        {assembleError ? (
          <div className="lw-diag-item" data-kind="mismatch" role="alert">
            {assembleError}
          </div>
        ) : null}

        <div className="lw-prog-isa-box">
          <div className="lw-section-title">10 条门级 CPU 指令速查（地址 0–255）</div>
          <div className="lw-table-wrap lw-prog-table-scroll">
            <table className="lw-table lw-table-compact">
              <thead>
                <tr>
                  <th>助记符</th>
                  <th>参数</th>
                  <th>语义</th>
                </tr>
              </thead>
              <tbody>
                {instructionSet.map((inst) => (
                  <tr key={inst.opcode}>
                    <td>
                      <strong>{inst.name}</strong>
                    </td>
                    <td>{inst.param === '必须为 0' ? inst.immediate : inst.param}</td>
                    <td>{inst.effect}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Right column: Real gate-level execution monitor + ROM listing + RAM + CS-RISC CTA */}
      <div className="cw-card lw-prog-pane">
        <div className="cw-card-header lw-prog-header">
          <h3 className="cw-card-title lw-prog-title" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Cpu size={14} /> 门级 CPU 运行监控
          </h3>
          <select
            className="lw-inline-input lw-prog-case-select"
            aria-label="选择 L14 测试用例"
            value={activeCaseId}
            onChange={(e) => onSelectCase(e.target.value)}
          >
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div className="lw-tool-group" style={{ flexShrink: 0 }}>
          <button type="button" className="cw-btn cw-btn-xs cw-btn-computing" onClick={onTogglePlay}>
            {playing ? <Pause size={12} /> : <Play size={12} />}
            {playing ? '暂停' : '运行'}
          </button>
          <button type="button" className="cw-btn cw-btn-xs" onClick={onStepInstruction}>
            <StepForward size={12} /> 单条指令
          </button>
          <button type="button" className="cw-btn cw-btn-xs" onClick={onStepCycle}>
            单周期
          </button>
          <button type="button" className="cw-btn cw-btn-xs" onClick={onResetRun}>
            <RotateCcw size={12} /> 复位
          </button>
        </div>

        <dl className="lw-telemetry-grid lw-telemetry-compact" style={{ margin: 0, flexShrink: 0 }}>
          {TELEMETRY_KEYS.map((k) => {
            const val = simulation.values[k];
            const display =
              k === 'IR' && typeof val === 'number'
                ? `0x${val.toString(16).toUpperCase().padStart(4, '0')}`
                : k === 'Phase' && typeof val === 'number'
                  ? `${val}:${['取指', '译码', '执行'][val] ?? '?'}`
                  : String(val ?? '—');
            return (
              <div key={k} className="lw-telemetry-cell">
                <dt>{k}</dt>
                <dd data-testid={`l14-${k}`}>{display}</dd>
              </div>
            );
          })}
        </dl>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flexShrink: 0 }}>
          <div className="lw-section-title">
            <span>OUT 输出流</span>
            <span className="cw-mono">
              {simulation.program?.instructions ?? 0} 条 · C{simulation.state?.cycle ?? 0}
              {simulation.program?.stopReason ? ` · ${simulation.program.stopReason.toUpperCase()}` : ''}
            </span>
          </div>
          <div className="lw-inline-input cw-mono lw-prog-out-strip" data-testid="l14-outputs">
            实际：[{simulation.program?.outputs.join(', ') ?? ''}] ｜ 期望：[
            {activeCase?.expectedOutput.join(', ') ?? ''}]
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flexShrink: 0 }}>
          <div className="lw-section-title">关键 RAM 单元（240–247）</div>
          <div className="lw-ram-grid">
            {ramSlice.map(({ addr, value }) => (
              <div key={addr} className="lw-telemetry-cell">
                <dt>RAM[{addr}]</dt>
                <dd>{String(value)}</dd>
              </div>
            ))}
          </div>
        </div>

        <div className="lw-prog-lower-box">
          <div className="lw-section-title">
            <span>{monitorSubTab === 'judge' && hasJudgeRows ? '真门级判题明细' : 'ROM 机器字清单（点击设断点）'}</span>
            {hasJudgeRows ? (
              <div className="lw-tabs lw-tabs-mini">
                <button
                  type="button"
                  className="lw-tab"
                  data-active={monitorSubTab === 'rom'}
                  onClick={() => setMonitorSubTab('rom')}
                >
                  ROM
                </button>
                <button
                  type="button"
                  className="lw-tab"
                  data-active={monitorSubTab === 'judge'}
                  onClick={() => setMonitorSubTab('judge')}
                >
                  判题({judgeResult!.rows.filter((r) => r.passed).length}/{judgeResult!.rows.length})
                </button>
              </div>
            ) : null}
          </div>

          {monitorSubTab === 'judge' && hasJudgeRows ? (
            <div className="lw-table-wrap lw-prog-table-scroll">
              <table className="lw-table lw-table-compact">
                <thead>
                  <tr>
                    <th>用例</th>
                    <th>输出</th>
                    <th>结果</th>
                  </tr>
                </thead>
                <tbody>
                  {judgeResult!.rows.map((row, idx) => (
                    <tr key={idx} data-passed={row.passed}>
                      <td>{row.scenarioLabel}</td>
                      <td>[{row.program?.actualOutput.join(', ')}]</td>
                      <td>{row.passed ? '通过' : row.program?.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="lw-table-wrap lw-prog-table-scroll">
              <table className="lw-table lw-table-compact">
                <thead>
                  <tr>
                    <th>断点</th>
                    <th>地址</th>
                    <th>机器字</th>
                    <th>指令</th>
                  </tr>
                </thead>
                <tbody>
                  {listingPreview.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ color: 'var(--ink-muted)' }}>
                        ROM 为空：编写汇编并点击“汇编并写入 ROM”。
                      </td>
                    </tr>
                  ) : (
                    listingPreview.map((row) => {
                      const hasBp = breakpoints.includes(row.address);
                      return (
                        <tr key={row.address} data-selected={row.address === pc}>
                          <td>
                            <button
                              type="button"
                              className="lw-icon-btn"
                              aria-label={`切换地址 ${row.address} 断点`}
                              onClick={() => onToggleBreakpoint(row.address)}
                              style={{
                                padding: '1px 4px',
                                color: hasBp ? 'var(--status-danger)' : 'var(--ink-muted)',
                              }}
                            >
                              <CircleDot size={10} />
                            </button>
                          </td>
                          <td>{row.address.toString().padStart(3, '0')}</td>
                          <td>0x{row.word.toString(16).toUpperCase().padStart(4, '0')}</td>
                          <td>{row.text}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lw-prog-footer">
          <span className="lw-prog-footer-note">
            体会完 2 寄存器局限？进阶 16 位 8 寄存器 + 显存！
          </span>
          <button type="button" className="cw-btn cw-btn-xs cw-btn-computing" onClick={onNavigateRisc}>
            CS-RISC-16 <ArrowRight size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}
