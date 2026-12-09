import {
  formatHex12,
  formatHex16,
  formatHex32,
  formatInstruction,
  MEM_MAP,
  REG,
  REG_NAMES,
} from '../isa.ts';
import type { BusName, MachineState } from '../machine.ts';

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
          <span className="risc-datapath-sub cw-mono">FETCH → DECODE → EXECUTE</span>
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
          viewBox="0 0 760 264"
          role="img"
          aria-label={`当前阶段 ${currentPhaseDisplay}，PC=${formatHex12(pc)}，SP=${formatHex12(sp)}`}
        >
          {/* Address Bus: PC/ALU -> Unified Memory */}
          <path
            d="M 186 58 L 240 58 L 240 24 L 542 24 L 542 36"
            className={busClass(buses, 'address')}
          />
          <rect
            x="284"
            y="6"
            width="208"
            height="18"
            rx="4"
            fill="var(--bg-well)"
            stroke={buses.includes('address') ? 'var(--computing-secondary)' : 'none'}
            strokeWidth="0.8"
          />
          <text
            x="388"
            y="18.5"
            textAnchor="middle"
            fontSize="10"
            fontWeight={buses.includes('address') ? '700' : '500'}
            className="risc-svg-mono"
            fill={buses.includes('address') ? 'var(--computing-secondary)' : 'var(--ink-secondary)'}
          >
            Address (12-bit)
            {trace.lastAccessAddr !== null ? ` · ${formatHex12(trace.lastAccessAddr)}` : ''}
          </text>

          {/* Data Bus: Unified Memory <-> RegFile & IR */}
          <path
            d="M 520 112 L 484 112 L 484 82 L 454 82"
            className={busClass(buses, 'data')}
          />
          <path
            d="M 484 112 L 484 234 L 194 234 L 194 214"
            className={busClass(buses, 'data')}
          />
          <rect
            x="252"
            y="226"
            width="206"
            height="18"
            rx="4"
            fill="var(--bg-well)"
            stroke={buses.includes('data') ? 'var(--computing-primary)' : 'none'}
            strokeWidth="0.8"
          />
          <text
            x="355"
            y="238.5"
            textAnchor="middle"
            fontSize="10"
            fontWeight={buses.includes('data') ? '700' : '500'}
            className="risc-svg-mono"
            fill={buses.includes('data') ? 'var(--computing-primary)' : 'var(--ink-secondary)'}
          >
            Data Bus (16-bit / 32-bit IR)
          </text>

          {/* Control Bus: Control Unit -> PC, RegFile, ALU */}
          <path d="M 106 128 L 106 104" className={busClass(buses, 'control')} />
          <path d="M 218 172 L 266 172" className={busClass(buses, 'control')} />
          <path d="M 244 172 L 244 86 L 266 86" className={busClass(buses, 'control')} />

          {/* ALU Path: RegFile <-> ALU */}
          <path d="M 326 124 L 326 150" className={busClass(buses, 'alu')} />
          <path d="M 392 150 L 392 124" className={busClass(buses, 'alu')} />

          {/* Stack Bus: RegFile (SP/FP) <-> Stack Segment */}
          <path
            d="M 454 102 L 498 102 L 498 166 L 520 166"
            className={busClass(buses, 'stack')}
          />

          {/* MMIO Bus: ALU/Data -> MMIO Segment */}
          <path
            d="M 454 196 L 508 196 L 508 212 L 520 212"
            className={busClass(buses, 'mmio')}
          />

          {/* Active Bus Junction Nodes */}
          {buses.includes('address') ? (
            <circle cx="542" cy="36" r="3.5" fill="var(--computing-secondary)" />
          ) : null}
          {buses.includes('data') ? (
            <circle cx="484" cy="112" r="3.5" fill="var(--computing-primary)" />
          ) : null}
          {buses.includes('control') ? (
            <circle cx="244" cy="172" r="3.5" fill="var(--neural-secondary)" />
          ) : null}
          {buses.includes('stack') ? (
            <circle cx="520" cy="166" r="3.5" fill="var(--status-warning)" />
          ) : null}
          {buses.includes('mmio') ? (
            <circle cx="520" cy="212" r="3.5" fill="var(--status-warning)" />
          ) : null}

          {/* Block 1: PC Unit */}
          <g transform="translate(18, 36)">
            <rect
              width="168"
              height="68"
              rx="8"
              fill="var(--bg-surface)"
              stroke={pcActive ? 'var(--computing-primary)' : 'var(--border-strong)'}
              strokeWidth={pcActive ? '2' : '1.2'}
            />
            <line x1="10" y1="25" x2="158" y2="25" stroke="var(--border-subtle)" strokeWidth="1" />
            <text x="12" y="18" fontSize="10.5" fontWeight="700" fill="var(--ink-primary)">
              PC 取指单元
            </text>
            <text
              x="12"
              y="43"
              fontSize="13"
              fontWeight="700"
              className="risc-svg-mono"
              fill="var(--computing-primary)"
            >
              PC = {formatHex12(pc)}
            </text>
            <text x="12" y="59" fontSize="10" className="risc-svg-mono" fill="var(--ink-secondary)">
              取指: {machine.fetchedPc !== null ? formatHex12(machine.fetchedPc) : '—'}
            </text>
          </g>

          {/* Block 2: Control Unit & IR */}
          <g transform="translate(18, 128)">
            <rect
              width="200"
              height="86"
              rx="8"
              fill="var(--bg-surface)"
              stroke={cuActive ? 'var(--neural-secondary)' : 'var(--border-strong)'}
              strokeWidth={cuActive ? '2' : '1.2'}
            />
            <line x1="10" y1="25" x2="190" y2="25" stroke="var(--border-subtle)" strokeWidth="1" />
            <text x="12" y="18" fontSize="10.5" fontWeight="700" fill="var(--ink-primary)">
              控制单元 CU · 指令寄存器 IR
            </text>
            <text x="12" y="42" fontSize="11" className="risc-svg-mono" fill="var(--ink-secondary)">
              IR = {formatHex32(ir)}
            </text>
            <text
              x="12"
              y="60"
              fontSize="11"
              fontWeight="700"
              className="risc-svg-mono"
              fill="var(--computing-secondary)"
            >
              {decodedText.length > 24 ? `${decodedText.slice(0, 23)}…` : decodedText}
            </text>
            <text x="12" y="77" fontSize="10" className="risc-svg-mono" fill="var(--ink-muted)">
              下拍: {machine.halted ? (machine.fault ? 'FAULT' : 'HALTED') : phase}
            </text>
          </g>

          {/* Block 3: Register File */}
          <g transform="translate(266, 38)">
            <rect
              width="188"
              height="86"
              rx="8"
              fill="var(--bg-surface)"
              stroke={regActive ? 'var(--computing-primary)' : 'var(--border-strong)'}
              strokeWidth={regActive ? '2' : '1.2'}
            />
            <line x1="10" y1="25" x2="178" y2="25" stroke="var(--border-subtle)" strokeWidth="1" />
            <text x="12" y="18" fontSize="10.5" fontWeight="700" fill="var(--ink-primary)">
              寄存器堆 (R0–R7 · SP · FP)
            </text>
            <text x="12" y="42" fontSize="10.5" className="risc-svg-mono" fill="var(--ink-secondary)">
              R0={formatHex16(machine.regs[REG.R0])} R1={formatHex16(machine.regs[REG.R1])}
            </text>
            <text x="12" y="59" fontSize="10.5" className="risc-svg-mono" fill="var(--ink-secondary)">
              SP={formatHex12(sp)}   FP={formatHex12(fp)}
            </text>
            <text
              x="12"
              y="76"
              fontSize="10"
              fontWeight="600"
              className="risc-svg-mono"
              fill="var(--computing-primary)"
            >
              {trace.lastWrittenReg !== null
                ? `写入: ${REG_NAMES[trace.lastWrittenReg]}`
                : trace.lastReadRegs.length > 0
                  ? `读取: ${trace.lastReadRegs.map((r) => REG_NAMES[r]).join(', ')}`
                  : '空闲'}
            </text>
          </g>

          {/* Block 4: 16-bit ALU & FLAGS */}
          <g transform="translate(266, 150)">
            <rect
              width="188"
              height="70"
              rx="8"
              fill="var(--bg-surface)"
              stroke={aluActive ? 'var(--computing-primary)' : 'var(--border-strong)'}
              strokeWidth={aluActive ? '2' : '1.2'}
            />
            <line x1="10" y1="24" x2="178" y2="24" stroke="var(--border-subtle)" strokeWidth="1" />
            <text x="12" y="17.5" fontSize="10.5" fontWeight="700" fill="var(--ink-primary)">
              16 位 ALU · 标志位
            </text>
            <text
              x="12"
              y="39"
              fontSize="10.5"
              fontWeight="600"
              className="risc-svg-mono"
              fill="var(--computing-secondary)"
            >
              OP: {trace.aluOperation ?? '—'}
            </text>
            {(['Z', 'C', 'N', 'V'] as const).map((flagName, idx) => {
              const on = flags[flagName];
              const isOverflow = flagName === 'V' && on;
              return (
                <g key={flagName} transform={`translate(${12 + idx * 42}, 46)`}>
                  <rect
                    width="36"
                    height="18"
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
                    x="18"
                    y="12.5"
                    textAnchor="middle"
                    fontSize="10"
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
          <g transform="translate(520, 36)">
            <rect
              width="222"
              height="202"
              rx="8"
              fill="var(--bg-surface)"
              stroke={memActive ? 'var(--computing-secondary)' : 'var(--border-strong)'}
              strokeWidth={memActive ? '2' : '1.2'}
            />
            <line x1="10" y1="25" x2="212" y2="25" stroke="var(--border-subtle)" strokeWidth="1" />
            <text x="12" y="18" fontSize="10.5" fontWeight="700" fill="var(--ink-primary)">
              统一冯·诺依曼内存 (4096 字)
            </text>

            {/* Code Segment */}
            <g transform="translate(10, 32)">
              <rect
                width="202"
                height="36"
                rx="5"
                fill={activeRegion === 'code' ? 'var(--computing-primary-soft)' : 'var(--bg-well)'}
                stroke={activeRegion === 'code' ? 'var(--computing-primary)' : 'var(--border-subtle)'}
              />
              <text x="8" y="15" fontSize="10" fontWeight="700" className="risc-svg-mono" fill="var(--ink-primary)">
                Code  0x000–0x5FF
              </text>
              <text x="8" y="29" fontSize="9.5" fill="var(--ink-secondary)">
                32 位定长指令区 · PC+1
              </text>
            </g>

            {/* Data Segment */}
            <g transform="translate(10, 73)">
              <rect
                width="202"
                height="36"
                rx="5"
                fill={activeRegion === 'data' ? 'var(--computing-secondary-soft)' : 'var(--bg-well)'}
                stroke={activeRegion === 'data' ? 'var(--computing-secondary)' : 'var(--border-subtle)'}
              />
              <text x="8" y="15" fontSize="10" fontWeight="700" className="risc-svg-mono" fill="var(--ink-primary)">
                Data  0x600–0x9FF
              </text>
              <text x="8" y="29" fontSize="9.5" fill="var(--ink-secondary)">
                16 位全局/数组数据 (.data)
              </text>
            </g>

            {/* Stack Segment */}
            <g transform="translate(10, 114)">
              <rect
                width="202"
                height="36"
                rx="5"
                fill={activeRegion === 'stack' ? 'var(--status-warning-soft)' : 'var(--bg-well)'}
                stroke={activeRegion === 'stack' ? 'var(--status-warning)' : 'var(--border-subtle)'}
              />
              <text x="8" y="15" fontSize="10" fontWeight="700" className="risc-svg-mono" fill="var(--ink-primary)">
                Stack 0xA00–0xDFF
              </text>
              <text x="8" y="29" fontSize="9.5" className="risc-svg-mono" fill="var(--ink-secondary)">
                满递减栈 · SP={formatHex12(sp)}
              </text>
            </g>

            {/* MMIO Segment */}
            <g transform="translate(10, 155)">
              <rect
                width="202"
                height="36"
                rx="5"
                fill={activeRegion === 'mmio' ? 'var(--status-warning-soft)' : 'var(--bg-well)'}
                stroke={activeRegion === 'mmio' ? 'var(--status-warning)' : 'var(--border-subtle)'}
              />
              <text x="8" y="15" fontSize="10" fontWeight="700" className="risc-svg-mono" fill="var(--ink-primary)">
                MMIO  0xE00–0xFFF
              </text>
              <text x="8" y="29" fontSize="9.5" fill="var(--ink-secondary)">
                OutNum/Char/In · 16×16 显存
              </text>
            </g>
          </g>
        </svg>
      </div>

      <div className="risc-trace-bar cw-mono">
        <span className="risc-trace-summary">
          <span className="risc-status-dot" data-tone={statusTone} aria-hidden="true" />
          <span>{trace.summary}</span>
        </span>
        <span className="risc-trace-counters">
          周期 {machine.cycle} · 指令 {machine.instructionCount}
          {machine.halted && !machine.fault ? ' · 已停机 (HLT)' : ''}
          {machine.pausedAtBreakpoint ? ' · 命中断点' : ''}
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
