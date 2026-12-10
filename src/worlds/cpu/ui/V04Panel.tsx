import type { LevelViewProps } from '../../../platform/contracts.ts';
import { CodeEditor } from '../../../platform/ui/CodeEditor.tsx';
import { Button, ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { hex2 } from '../engine/v8.ts';
import { publicV04Cases, type V04Action, type V04State } from '../levels/v04Runtime.ts';
import './cpu.css';

export function V04Panel({ state, dispatch, autoPlaying }: LevelViewProps<V04State, V04Action>) {
  const m = state.machine;
  const p = state.program;
  const execLine = m ? (p.addrToLine[m.halted ? (m.irAddr ?? m.pc) : m.pc] ?? null) : null;
  const cases = publicV04Cases();
  const blanks = p.diagnostics.filter((d) => d.message.includes('??')).length;
  const status = !p.ok
    ? blanks > 0
      ? `还有 ${blanks} 处 ???? 没填`
      : `第 ${p.diagnostics[0].line} 行：${p.diagnostics[0].message}`
    : !m
      ? '程序完整了，按「走一条」或「运行」试试'
      : m.fault
        ? `出错：${m.fault.message}`
        : m.halted
          ? `已停机，共 ${m.steps} 条指令，[A2] = ${hex2(m.mem[0xa2])}`
          : m.trace.summary;
  const mem = m ? m.mem : null;
  const cur = cases[state.inputCase];
  return (
    <div className="asm" data-testid="cpu-panel">
      <ChipPanel className="asm__editor" title="PickMax 程序" bodyClassName="asm__editor-body">
        <CodeEditor
          value={state.source}
          onChange={(source) => dispatch({ type: 'edit', source })}
          language="v8"
          readOnly={autoPlaying}
          marks={{ exec: execLine, errors: p.diagnostics.map((d) => d.line) }}
          ariaLabel="V8 机器码编辑器"
          testId="v04-editor"
        />
      </ChipPanel>
      <ChipPanel className="asm__run" title="运行">
        <div className="asm__inputs">
          <span className="faint">输入</span>
          <Segmented
            aria-label="选择输入"
            value={state.inputCase}
            onChange={(index) => dispatch({ type: 'selectInputs', index })}
            options={cases.map((c, i) => ({ value: i, label: `x=${hex2(c.x)} y=${hex2(c.y)}`, testId: `v04-input-${i}` }))}
          />
        </div>
        <div className="asm__controls">
          <Button size="sm" onClick={() => dispatch({ type: 'step' })} disabled={!p.ok || autoPlaying} data-testid="v04-step">
            走一条
          </Button>
          <Button size="sm" onClick={() => dispatch({ type: 'run' })} disabled={!p.ok || autoPlaying} data-testid="v04-run">
            运行到停机
          </Button>
          <Button size="sm" variant="quiet" onClick={() => dispatch({ type: 'reset' })} disabled={!m || autoPlaying} data-testid="v04-reset">
            复位
          </Button>
        </div>
        <p className="asm__status" data-testid="v04-status" data-tone={!p.ok || m?.fault ? 'error' : m?.halted ? 'done' : 'info'}>
          {status}
        </p>
        <dl className="asm__regs mono">
          {[0xa0, 0xa1, 0xa2].map((a) => (
            <div key={a}>
              <dt>[{hex2(a)}]</dt>
              <dd data-testid={`v04-mem-${hex2(a)}`}>{mem ? hex2(mem[a]) : a === 0xa0 ? hex2(cur.x) : a === 0xa1 ? hex2(cur.y) : '—'}</dd>
            </div>
          ))}
          <div>
            <dt>R4（−y）</dt>
            <dd>{m ? hex2(m.regs[4]) : '—'}</dd>
          </div>
          <div>
            <dt>R5（x−y）</dt>
            <dd>{m ? hex2(m.regs[5]) : '—'}</dd>
          </div>
        </dl>
      </ChipPanel>
    </div>
  );
}
