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
  const decodedText = decodedIr ? formatInstruction(decodedIr) : ir === 0 ? 'NOP / IDLE' : formatInstruction(ir);

  return (
    <section className="risc-datapath-card" aria-label="CS-RISC-16 周期精确微架构数据通路">
      <div className="risc-section-title">
        <span>微架构数据通路（FETCH → DECODE → EXECUTE）</span>
        <div className="risc-toolbar-group">
          {(['FETCH', 'DECODE', 'EXECUTE'] as const).map((p) => {
            const isActive = lastPhase === p;
            const isNext = !machine.halted && phase === p;
            return (
              <span
                key={p}
                className={`cw-badge cw-mono ${isActive ? 'cw-badge-computing' : ''}`}
                style={{
                  border: isNext ? '1px solid var(--computing-secondary)' : '1px solid transparent',
                }}
              >
                {p}
              </span>
            );
          })}
        </div>
      </div>

      <svg
        className="risc-datapath-svg"
        viewBox="0 0 760 258"
        role="img"
        aria-label={`当前阶段 ${currentPhaseDisplay}，PC=${formatHex12(pc)}，SP=${formatHex12(sp)}`}
      >
        <defs>
          <marker id="risc-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 7 4 L 0 7 z" fill="currentColor" />
          </marker>
        </defs>

        {/* Address Bus: PC/ALU -> Unified Memory */}
        <path
          d="M 186 58 L 240 58 L 240 24 L 542 24 L 542 54"
          className={busClass(buses, 'address')}
        />
        <text x="388" y="17" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill="var(--ink-secondary)">
          地址总线 Address (12-bit)
          {trace.lastAccessAddr !== null ? ` · ${formatHex12(trace.lastAccessAddr)}` : ''}
        </text>

        {/* Data Bus: Unified Memory <-> RegFile & IR */}
        <path
          d="M 520 112 L 484 112 L 484 82 L 454 82"
          className={busClass(buses, 'data')}
        />
        <path
          d="M 484 112 L 484 222 L 194 222 L 194 196"
          className={busClass(buses, 'data')}
        />
        <text x="360" y="238" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill="var(--ink-secondary)">
          数据总线 Data (16-bit / 32-bit IR)
        </text>

        {/* Control Bus: Control Unit -> PC, RegFile, ALU, Memory */}
        <path
          d="M 106 142 L 106 102"
          className={busClass(buses, 'control')}
        />
        <path
          d="M 218 168 L 266 168"
          className={busClass(buses, 'control')}
        />
        <path
          d="M 244 168 L 244 84 L 266 84"
          className={busClass(buses, 'control')}
        />

        {/* ALU Path: RegFile <-> ALU */}
        <path
          d="M 326 122 L 326 148"
          className={busClass(buses, 'alu')}
        />
        <path
          d="M 392 148 L 392 122"
          className={busClass(buses, 'alu')}
        />

        {/* Stack Bus: RegFile (SP/FP) <-> Stack Segment */}
        <path
          d="M 454 102 L 498 102 L 498 164 L 520 164"
          className={busClass(buses, 'stack')}
        />

        {/* MMIO Bus: Data/ALU -> MMIO Segment */}
        <path
          d="M 454 194 L 508 194 L 508 210 L 520 210"
          className={busClass(buses, 'mmio')}
        />

        {/* Block 1: PC Unit */}
        <g transform="translate(18, 34)">
          <rect
            width="168"
            height="68"
            rx="8"
            fill="var(--bg-surface)"
            stroke={trace.lastWrittenReg === REG.PC ? 'var(--computing-primary)' : 'var(--border-strong)'}
            strokeWidth={trace.lastWrittenReg === REG.PC ? '2.2' : '1.2'}
          />
          <text x="12" y="20" fontSize="11" fontWeight="700" fill="var(--ink-primary)">
            PC 取指单元
          </text>
          <text x="12" y="40" fontSize="13" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--computing-primary)">
            PC = {formatHex12(pc)}
          </text>
          <text x="12" y="57" fontSize="10" fontFamily="var(--font-mono)" fill="var(--ink-secondary)">
            取指地址: {machine.fetchedPc !== null ? formatHex12(machine.fetchedPc) : '—'}
          </text>
        </g>

        {/* Block 2: Control Unit & IR */}
        <g transform="translate(18, 126)">
          <rect
            width="200"
            height="86"
            rx="8"
            fill="var(--bg-surface)"
            stroke={buses.includes('control') ? 'var(--neural-secondary)' : 'var(--border-strong)'}
            strokeWidth={buses.includes('control') ? '2' : '1.2'}
          />
          <text x="12" y="20" fontSize="11" fontWeight="700" fill="var(--ink-primary)">
            控制单元 CU · 指令寄存器 IR
          </text>
          <text x="12" y="40" fontSize="11" fontFamily="var(--font-mono)" fill="var(--ink-secondary)">
            IR = {formatHex32(ir)}
          </text>
          <text x="12" y="59" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--computing-secondary)">
            {decodedText.length > 24 ? `${decodedText.slice(0, 23)}…` : decodedText}
          </text>
          <text x="12" y="76" fontSize="10" fontFamily="var(--font-mono)" fill="var(--ink-muted)">
            下拍: {machine.halted ? (machine.fault ? 'FAULT' : 'HALTED') : phase}
          </text>
        </g>

        {/* Block 3: Register File */}
        <g transform="translate(266, 36)">
          <rect
            width="188"
            height="86"
            rx="8"
            fill="var(--bg-surface)"
            stroke={trace.lastWrittenReg !== null && trace.lastWrittenReg !== REG.PC ? 'var(--computing-primary)' : 'var(--border-strong)'}
            strokeWidth={trace.lastWrittenReg !== null && trace.lastWrittenReg !== REG.PC ? '2.2' : '1.2'}
          />
          <text x="12" y="20" fontSize="11" fontWeight="700" fill="var(--ink-primary)">
            寄存器堆 (R0–R7 · SP · FP)
          </text>
          <text x="12" y="39" fontSize="11" fontFamily="var(--font-mono)" fill="var(--ink-secondary)">
            R0={formatHex16(machine.regs[REG.R0])}  R1={formatHex16(machine.regs[REG.R1])}
          </text>
          <text x="12" y="57" fontSize="11" fontFamily="var(--font-mono)" fill="var(--ink-secondary)">
            SP={formatHex12(sp)}   FP={formatHex12(fp)}
          </text>
          <text x="12" y="75" fontSize="10" fontFamily="var(--font-mono)" fill="var(--computing-primary)">
            {trace.lastWrittenReg !== null
              ? `写入: ${REG_NAMES[trace.lastWrittenReg]}`
              : trace.lastReadRegs.length > 0
                ? `读取: ${trace.lastReadRegs.map((r) => REG_NAMES[r]).join(', ')}`
                : '空闲'}
          </text>
        </g>

        {/* Block 4: 16-bit ALU & FLAGS */}
        <g transform="translate(266, 148)">
          <rect
            width="188"
            height="72"
            rx="8"
            fill="var(--bg-surface)"
            stroke={buses.includes('alu') ? 'var(--computing-primary)' : 'var(--border-strong)'}
            strokeWidth={buses.includes('alu') ? '2.2' : '1.2'}
          />
          <text x="12" y="20" fontSize="11" fontWeight="700" fill="var(--ink-primary)">
            16 位 ALU · 标志位
          </text>
          <text x="12" y="38" fontSize="11" fontFamily="var(--font-mono)" fill="var(--computing-secondary)">
            OP: {trace.aluOperation ?? '—'}
          </text>
          {(['Z', 'C', 'N', 'V'] as const).map((flagName, idx) => {
            const on = flags[flagName];
            return (
              <g key={flagName} transform={`translate(${12 + idx * 42}, 46)`}>
                <rect
                  width="36"
                  height="18"
                  rx="4"
                  fill={on ? 'var(--computing-primary-soft)' : 'var(--bg-surface-subtle)'}
                  stroke={on ? 'var(--computing-primary)' : 'var(--border-subtle)'}
                />
                <text
                  x="18"
                  y="13"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                  fill={on ? 'var(--computing-primary)' : 'var(--ink-muted)'}
                >
                  {flagName}={on ? 1 : 0}
                </text>
              </g>
            );
          })}
        </g>

        {/* Block 5: Unified 4096-Word Von Neumann Memory + MMIO */}
        <g transform="translate(520, 34)">
          <rect
            width="222"
            height="202"
            rx="8"
            fill="var(--bg-surface)"
            stroke={activeRegion ? 'var(--computing-secondary)' : 'var(--border-strong)'}
            strokeWidth={activeRegion ? '2' : '1.2'}
          />
          <text x="12" y="20" fontSize="11" fontWeight="700" fill="var(--ink-primary)">
            统一冯·诺依曼内存 (4096 字)
          </text>

          {/* Code Segment */}
          <g transform="translate(10, 30)">
            <rect
              width="202"
              height="36"
              rx="5"
              fill={activeRegion === 'code' ? 'var(--computing-primary-soft)' : 'var(--bg-surface-subtle)'}
              stroke={activeRegion === 'code' ? 'var(--computing-primary)' : 'var(--border-subtle)'}
            />
            <text x="8" y="15" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--ink-primary)">
              Code  0x000–0x5FF
            </text>
            <text x="8" y="29" fontSize="9.5" fill="var(--ink-secondary)">
              32 位定长指令区 · PC+1
            </text>
          </g>

          {/* Data Segment */}
          <g transform="translate(10, 72)">
            <rect
              width="202"
              height="36"
              rx="5"
              fill={activeRegion === 'data' ? 'var(--computing-secondary-soft)' : 'var(--bg-surface-subtle)'}
              stroke={activeRegion === 'data' ? 'var(--computing-secondary)' : 'var(--border-subtle)'}
            />
            <text x="8" y="15" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--ink-primary)">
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
              fill={activeRegion === 'stack' ? 'var(--status-warning-soft)' : 'var(--bg-surface-subtle)'}
              stroke={activeRegion === 'stack' ? 'var(--status-warning)' : 'var(--border-subtle)'}
            />
            <text x="8" y="15" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--ink-primary)">
              Stack 0xA00–0xDFF
            </text>
            <text x="8" y="29" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--ink-secondary)">
              满递减栈 · SP={formatHex12(sp)}
            </text>
          </g>

          {/* MMIO Segment */}
          <g transform="translate(10, 156)">
            <rect
              width="202"
              height="36"
              rx="5"
              fill={activeRegion === 'mmio' ? 'var(--status-warning-soft)' : 'var(--bg-surface-subtle)'}
              stroke={activeRegion === 'mmio' ? 'var(--status-warning)' : 'var(--border-subtle)'}
            />
            <text x="8" y="15" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--ink-primary)">
              MMIO  0xE00–0xFFF
            </text>
            <text x="8" y="29" fontSize="9.5" fill="var(--ink-secondary)">
              OutNum/Char/In · 16×16 显存
            </text>
          </g>
        </g>
      </svg>

      <div className="risc-trace-bar cw-mono">
        <span>{trace.summary}</span>
        <span>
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
