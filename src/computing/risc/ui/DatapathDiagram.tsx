import {
  formatHex12,
  formatHex32,
  formatInstruction,
  MEM_MAP,
  REG,
  REG_NAMES,
} from '../../../worlds/cpu/engine/isa.ts';
import type { BusName, MachineState } from '../../../worlds/cpu/engine/machine.ts';

export interface DatapathDiagramProps {
  readonly machine: MachineState;
}

function busClass(activeBuses: readonly BusName[], name: BusName): string {
  return activeBuses.includes(name) ? `risc-bus-active risc-bus-${name}` : 'risc-bus-idle';
}

function memRegionOf(addr: number | null): 'code' | 'data' | 'stack' | 'mmio' | null {
  if (addr === null) return null;
  const a = addr & 0xfff;
  if (a <= MEM_MAP.CODE_END) return 'code';
  if (a <= MEM_MAP.DATA_END) return 'data';
  if (a <= MEM_MAP.STACK_END) return 'stack';
  return 'mmio';
}

function hex4(val: number): string {
  return (val & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

export function DatapathDiagram({ machine }: DatapathDiagramProps) {
  const { trace, flags, pc, sp, fp, ir, decodedIr, lastPhase, phase } = machine;
  const buses = trace.activeBuses;
  const activeRegion = memRegionOf(trace.lastAccessAddr);
  const currentPhaseDisplay = lastPhase ?? 'FETCH';
  const decodedText = decodedIr
    ? formatInstruction(decodedIr)
    : ir === 0
      ? 'NOP / IDLE'
      : formatInstruction(ir);
  const compactDecoded = decodedText.length > 18 ? `${decodedText.slice(0, 17)}…` : decodedText;

  const pcActive = trace.lastWrittenReg === REG.PC || lastPhase === 'FETCH';
  const cuActive = buses.includes('control') || lastPhase === 'DECODE';
  const regActive = trace.lastWrittenReg !== null && trace.lastWrittenReg !== REG.PC;
  const aluActive = buses.includes('alu');
  const memActive = activeRegion !== null;

  const statusTone = machine.fault
    ? 'fault'
    : machine.pausedAtBreakpoint
      ? 'breakpoint'
      : machine.halted
        ? 'halted'
        : machine.cycle > 0
          ? 'active'
          : 'idle';

  return (
    <section className="risc-datapath-card" aria-label="CS-RISC-16 周期精确微架构数据通路">
      <div className="risc-datapath-header">
        <div className="risc-datapath-heading">
          <span className="risc-panel-title">微架构数据通路</span>
        </div>

        <div className="risc-phase-strip" aria-label="微架构三拍状态">
          {(['FETCH', 'DECODE', 'EXECUTE'] as const).map((p, idx) => {
            const isActive = lastPhase === p;
            const isNext = !machine.halted && phase === p;
            return (
              <span key={p} className="risc-phase-step">
                {idx > 0 ? (
                  <span className="risc-phase-arrow" aria-hidden="true">
                    →
                  </span>
                ) : null}
                <span
                  className="risc-phase-pill cw-mono"
                  data-active={isActive}
                  data-next={isNext}
                >
                  {p}
                </span>
              </span>
            );
          })}
        </div>
      </div>

      <div className="risc-datapath-well">
        <svg
          className="risc-datapath-svg"
          viewBox="0 0 480 272"
          role="img"
          aria-label={`当前阶段 ${currentPhaseDisplay}，PC=${formatHex12(pc)}，SP=${formatHex12(sp)}`}
        >
          {/* Address Bus: PC -> Unified Memory */}
          <path
            d="M 158 54 L 166 54 L 166 15 L 402 15 L 402 30"
            className={busClass(buses, 'address')}
          />
          <rect
            x="194"
            y="5"
            width="180"
            height="18"
            rx="4"
            fill="var(--bg-well)"
            stroke={buses.includes('address') ? 'var(--computing-secondary)' : 'none'}
            strokeWidth="0.9"
          />
          <text
            x="284"
            y="17.2"
            textAnchor="middle"
            fontSize="10.2"
            fontWeight={buses.includes('address') ? '700' : '600'}
            className="risc-svg-mono"
            fill={buses.includes('address') ? 'var(--computing-secondary)' : 'var(--ink-secondary)'}
          >
            Address 12b
            {trace.lastAccessAddr !== null ? ` · ${formatHex12(trace.lastAccessAddr)}` : ''}
          </text>

          {/* Data Bus: Unified Memory <-> RegFile & CU/IR */}
          <path
            d="M 334 118 L 322 118 L 322 68 L 316 68"
            className={busClass(buses, 'data')}
          />
          <path
            d="M 322 118 L 322 256 L 84 256 L 84 236"
            className={busClass(buses, 'data')}
          />
          <rect
            x="112"
            y="247"
            width="192"
            height="18"
            rx="4"
            fill="var(--bg-well)"
            stroke={buses.includes('data') ? 'var(--computing-primary)' : 'none'}
            strokeWidth="0.9"
          />
          <text
            x="208"
            y="259.2"
            textAnchor="middle"
            fontSize="10.2"
            fontWeight={buses.includes('data') ? '700' : '600'}
            className="risc-svg-mono"
            fill={buses.includes('data') ? 'var(--computing-primary)' : 'var(--ink-secondary)'}
          >
            Data Bus (16b / 32b IR)
          </text>

          {/* Control Bus: Control Unit -> PC, RegFile, ALU */}
          <path d="M 84 128 L 84 106" className={busClass(buses, 'control')} />
          <path d="M 158 184 L 176 184" className={busClass(buses, 'control')} />
          <path d="M 167 184 L 167 84 L 176 84" className={busClass(buses, 'control')} />

          {/* ALU Path: RegFile <-> ALU */}
          <path d="M 220 120 L 220 146" className={busClass(buses, 'alu')} />
          <path d="M 272 146 L 272 120" className={busClass(buses, 'alu')} />

          {/* Stack Bus: RegFile (SP/FP) <-> Stack Segment */}
          <path
            d="M 316 100 L 328 100 L 328 163 L 334 163"
            className={busClass(buses, 'stack')}
          />

          {/* MMIO Bus: ALU <-> MMIO Segment */}
          <path d="M 316 206 L 334 206" className={busClass(buses, 'mmio')} />

          {/* Active Bus Junction Nodes */}
          {buses.includes('address') ? (
            <circle cx="402" cy="30" r="3.6" fill="var(--computing-secondary)" />
          ) : null}
          {buses.includes('data') ? (
            <circle cx="322" cy="118" r="3.6" fill="var(--computing-primary)" />
          ) : null}
          {buses.includes('control') ? (
            <circle cx="167" cy="184" r="3.6" fill="var(--neural-secondary)" />
          ) : null}
          {buses.includes('stack') ? (
            <circle cx="334" cy="163" r="3.6" fill="var(--status-warning)" />
          ) : null}
          {buses.includes('mmio') ? (
            <circle cx="334" cy="206" r="3.6" fill="var(--status-warning)" />
          ) : null}

          {/* Block 1: PC Unit */}
          <g transform="translate(10, 30)">
            <rect
              width="148"
              height="76"
              rx="7"
              fill="var(--bg-surface)"
              stroke={pcActive ? 'var(--computing-primary)' : 'var(--border-strong)'}
              strokeWidth={pcActive ? '2' : '1.2'}
            />
            <line x1="8" y1="22" x2="140" y2="22" stroke="var(--border-subtle)" strokeWidth="1" />
            <text x="9" y="16" fontSize="11.2" fontWeight="700" fill="var(--ink-primary)">
              PC 取指单元
            </text>
            <text
              x="9"
              y="44"
              fontSize="13.5"
              fontWeight="700"
              className="risc-svg-mono"
              fill="var(--computing-primary)"
            >
              PC = {formatHex12(pc)}
            </text>
            <text x="9" y="64" fontSize="10.4" className="risc-svg-mono" fill="var(--ink-secondary)">
              取指: {machine.fetchedPc !== null ? formatHex12(machine.fetchedPc) : '—'}
            </text>
          </g>

          {/* Block 2: Control Unit & IR */}
          <g transform="translate(10, 128)">
            <rect
              width="148"
              height="108"
              rx="7"
              fill="var(--bg-surface)"
              stroke={cuActive ? 'var(--neural-secondary)' : 'var(--border-strong)'}
              strokeWidth={cuActive ? '2' : '1.2'}
            />
            <line x1="8" y1="22" x2="140" y2="22" stroke="var(--border-subtle)" strokeWidth="1" />
            <text x="9" y="16" fontSize="11.2" fontWeight="700" fill="var(--ink-primary)">
              控制单元 CU · IR
            </text>
            <text x="9" y="42" fontSize="10.2" className="risc-svg-mono" fill="var(--ink-secondary)">
              IR {formatHex32(ir)}
            </text>
            <text
              x="9"
              y="66"
              fontSize="11"
              fontWeight="700"
              className="risc-svg-mono"
              fill="var(--computing-secondary)"
            >
              {compactDecoded}
            </text>
            <text x="9" y="92" fontSize="10.4" className="risc-svg-mono" fill="var(--ink-muted)">
              下拍: {machine.halted ? (machine.fault ? 'FAULT' : 'HALTED') : phase}
            </text>
          </g>

          {/* Block 3: Register File */}
          <g transform="translate(176, 30)">
            <rect
              width="140"
              height="90"
              rx="7"
              fill="var(--bg-surface)"
              stroke={regActive ? 'var(--computing-primary)' : 'var(--border-strong)'}
              strokeWidth={regActive ? '2' : '1.2'}
            />
            <line x1="8" y1="22" x2="132" y2="22" stroke="var(--border-subtle)" strokeWidth="1" />
            <text x="9" y="16" fontSize="11.2" fontWeight="700" fill="var(--ink-primary)">
              寄存器堆 (R0–R7)
            </text>
            <text x="9" y="40" fontSize="10.2" className="risc-svg-mono" fill="var(--ink-secondary)">
              R0:{hex4(machine.regs[REG.R0])} R1:{hex4(machine.regs[REG.R1])}
            </text>
            <text x="9" y="58" fontSize="9.8" className="risc-svg-mono" fill="var(--ink-secondary)">
              SP:{formatHex12(sp)} FP:{formatHex12(fp)}
            </text>
            <text
              x="9"
              y="78"
              fontSize="10.4"
              fontWeight="700"
              className="risc-svg-mono"
              fill="var(--computing-primary)"
            >
              {trace.lastWrittenReg !== null
                ? `写入: ${REG_NAMES[trace.lastWrittenReg]}`
                : trace.lastReadRegs.length > 0
                  ? `读取: ${trace.lastReadRegs.map((r) => REG_NAMES[r]).join(',')}`
                  : '空闲'}
            </text>
          </g>

          {/* Block 4: 16-bit ALU & FLAGS */}
          <g transform="translate(176, 146)">
            <rect
              width="140"
              height="90"
              rx="7"
              fill="var(--bg-surface)"
              stroke={aluActive ? 'var(--computing-primary)' : 'var(--border-strong)'}
              strokeWidth={aluActive ? '2' : '1.2'}
            />
            <line x1="8" y1="22" x2="132" y2="22" stroke="var(--border-subtle)" strokeWidth="1" />
            <text x="9" y="16" fontSize="11.2" fontWeight="700" fill="var(--ink-primary)">
              16位 ALU · FLAGS
            </text>
            <text
              x="9"
              y="42"
              fontSize="11"
              fontWeight="700"
              className="risc-svg-mono"
              fill="var(--computing-secondary)"
            >
              OP: {trace.aluOperation ?? '—'}
            </text>
            {(['Z', 'C', 'N', 'V'] as const).map((flagName, idx) => {
              const on = flags[flagName];
              const isOverflow = flagName === 'V' && on;
              return (
                <g key={flagName} transform={`translate(${8 + idx * 32}, 54)`}>
                  <rect
                    width="28"
                    height="22"
                    rx="4"
                    fill={
                      isOverflow
                        ? 'var(--status-warning-soft)'
                        : on
                          ? 'var(--computing-primary-soft)'
                          : 'var(--bg-well)'
                    }
                    stroke={
                      isOverflow
                        ? 'var(--status-warning)'
                        : on
                          ? 'var(--computing-primary)'
                          : 'var(--border-subtle)'
                    }
                  />
                  <text
                    x="14"
                    y="14.6"
                    textAnchor="middle"
                    fontSize="9.8"
                    fontWeight="700"
                    className="risc-svg-mono"
                    fill={
                      isOverflow
                        ? 'var(--status-warning)'
                        : on
                          ? 'var(--computing-primary)'
                          : 'var(--ink-muted)'
                    }
                  >
                    {flagName}={on ? 1 : 0}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Block 5: Unified 4096-Word Von Neumann Memory + MMIO */}
          <g transform="translate(334, 30)">
            <rect
              width="136"
              height="206"
              rx="7"
              fill="var(--bg-surface)"
              stroke={memActive ? 'var(--computing-secondary)' : 'var(--border-strong)'}
              strokeWidth={memActive ? '2' : '1.2'}
            />
            <line x1="8" y1="22" x2="128" y2="22" stroke="var(--border-subtle)" strokeWidth="1" />
            <text x="8" y="16" fontSize="11.2" fontWeight="700" fill="var(--ink-primary)">
              统一内存 (4K 字)
            </text>

            {/* Code Segment */}
            <g transform="translate(8, 28)">
              <rect
                width="120"
                height="38"
                rx="5"
                fill={activeRegion === 'code' ? 'var(--computing-primary-soft)' : 'var(--bg-well)'}
                stroke={activeRegion === 'code' ? 'var(--computing-primary)' : 'var(--border-subtle)'}
              />
              <text x="6" y="15.5" fontSize="9.8" fontWeight="700" className="risc-svg-mono" fill="var(--ink-primary)">
                Code 0x000–5FF
              </text>
              <text x="6" y="30" fontSize="9.2" fill="var(--ink-secondary)">
                32位指令 · PC+1
              </text>
            </g>

            {/* Data Segment */}
            <g transform="translate(8, 71)">
              <rect
                width="120"
                height="38"
                rx="5"
                fill={activeRegion === 'data' ? 'var(--computing-secondary-soft)' : 'var(--bg-well)'}
                stroke={activeRegion === 'data' ? 'var(--computing-secondary)' : 'var(--border-subtle)'}
              />
              <text x="6" y="15.5" fontSize="9.8" fontWeight="700" className="risc-svg-mono" fill="var(--ink-primary)">
                Data 0x600–9FF
              </text>
              <text x="6" y="30" fontSize="9.2" fill="var(--ink-secondary)">
                16位数据 (.data)
              </text>
            </g>

            {/* Stack Segment */}
            <g transform="translate(8, 114)">
              <rect
                width="120"
                height="38"
                rx="5"
                fill={activeRegion === 'stack' ? 'var(--status-warning-soft)' : 'var(--bg-well)'}
                stroke={activeRegion === 'stack' ? 'var(--status-warning)' : 'var(--border-subtle)'}
              />
              <text x="6" y="15.5" fontSize="9.8" fontWeight="700" className="risc-svg-mono" fill="var(--ink-primary)">
                Stack 0xA00–DFF
              </text>
              <text x="6" y="30" fontSize="9.2" className="risc-svg-mono" fill="var(--ink-secondary)">
                满递减 · SP={formatHex12(sp)}
              </text>
            </g>

            {/* MMIO Segment */}
            <g transform="translate(8, 157)">
              <rect
                width="120"
                height="38"
                rx="5"
                fill={activeRegion === 'mmio' ? 'var(--status-warning-soft)' : 'var(--bg-well)'}
                stroke={activeRegion === 'mmio' ? 'var(--status-warning)' : 'var(--border-subtle)'}
              />
              <text x="6" y="15.5" fontSize="9.8" fontWeight="700" className="risc-svg-mono" fill="var(--ink-primary)">
                MMIO 0xE00–FFF
              </text>
              <text x="6" y="30" fontSize="9.2" fill="var(--ink-secondary)">
                I/O · 16×16 显存
              </text>
            </g>
          </g>
        </svg>
      </div>

      <div className="risc-trace-bar cw-mono">
        <span className="risc-trace-summary" title={trace.summary}>
          <span className="risc-status-dot" data-tone={statusTone} aria-hidden="true" />
          <span className="risc-trace-text">{trace.summary}</span>
        </span>
        <span className="risc-trace-counters">
          {machine.cycle}c · {machine.instructionCount}i
          {machine.halted && !machine.fault ? ' · HLT' : ''}
          {machine.pausedAtBreakpoint ? ' · BP' : ''}
        </span>
      </div>

      {machine.fault ? (
        <div className="risc-fault-banner" role="alert">
          <span className="cw-mono">
            FAULT [{machine.fault.code}] @ {formatHex12(machine.fault.pc)}: {machine.fault.message}
          </span>
        </div>
      ) : null}
    </section>
  );
}
