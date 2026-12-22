import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Segmented, Tabs } from '../../../platform/ui/kit.tsx';
import { decodeFloat8, encodeFloat8, float8Groups, formatDyadic, isNormalized } from '../engine/float8.ts';
import { ENCODING_NAMES, INT_ENCODINGS, decodeInt, encodeInt, toBits, type IntEncoding } from '../engine/integers.ts';
import { formatCodePoint, hex2, utf8EncodeString } from '../engine/text.ts';
import { INT_WIDTHS, TEXT_MAX, intFormat, parseNumber, type SBitsAction, type SBitsState, type SandboxTab } from '../levels/SBITS.runtime.ts';
import { BitToggles, BitsDock, Readout } from './BitsKit.tsx';

const TAB_LABELS: Record<SandboxTab, string> = { int: '整数', float: '8 位浮点', text: '文字' };
const STATUS: Record<string, string> = { zero: '零', exact: '精确', truncated: '截断了', overflow: '太大，溢出（这里约定存成最大的数）', underflow: '太小，变成 0' };

function fmtInt(v: number): string {
  return Object.is(v, -0) ? '−0' : v < 0 ? `−${-v}` : String(v);
}

export function SBitsPanel({ state, dispatch }: LevelViewProps<SBitsState, SBitsAction>) {
  return (
    <BitsDock
      title="编码实验台"
      testId="bits-panel"
      actions={
        <Tabs
          aria-label="实验台工具"
          value={state.tab}
          onChange={(tab) => dispatch({ type: 'setTab', tab })}
          tabs={(Object.keys(TAB_LABELS) as SandboxTab[]).map((t) => ({ value: t, label: TAB_LABELS[t], testId: `sbits-tab-${t}` }))}
        />
      }
    >
      {state.tab === 'int' ? <IntTab state={state} dispatch={dispatch} /> : null}
      {state.tab === 'float' ? <FloatTab state={state} dispatch={dispatch} /> : null}
      {state.tab === 'text' ? <TextTab state={state} dispatch={dispatch} /> : null}
    </BitsDock>
  );
}

type TabProps = { state: SBitsState; dispatch: (a: SBitsAction) => void };

function IntTab({ state, dispatch }: TabProps) {
  return (
    <>
      <div className="bk-row">
        <Segmented
          aria-label="位数"
          value={state.intBits}
          onChange={(bits) => dispatch({ type: 'setIntBits', bits })}
          options={INT_WIDTHS.map((b) => ({ value: b, label: `${b} 位`, testId: `sbits-width-${b}` }))}
        />
        <BitToggles testId="sbits-int" pattern={state.intPattern} bits={state.intBits} onToggle={(bit) => dispatch({ type: 'toggleInt', bit })} />
      </div>
      <table className="bk-table">
        <thead>
          <tr>
            <th>编码</th>
            <th>这串位表示</th>
            <th>圆环</th>
            <th>同一个数 {fmtInt(decodeInt(intFormat(state), state.intPattern))} 在这里写成</th>
          </tr>
        </thead>
        <tbody>
          {INT_ENCODINGS.map((enc: IntEncoding) => {
            const fmt = intFormat(state, enc);
            const same = encodeInt(fmt, decodeInt(intFormat(state), state.intPattern));
            return (
              <tr key={enc}>
                <td>{ENCODING_NAMES[enc]}</td>
                <td className="mono">{fmtInt(decodeInt(fmt, state.intPattern))}</td>
                <td>
                  <input type="radio" name="sbits-view" aria-label={`圆环按${ENCODING_NAMES[enc]}画`} checked={state.view === enc} data-testid={`sbits-view-${enc}`} onChange={() => dispatch({ type: 'setView', encoding: enc })} />
                </td>
                <td className="mono">{same.ok ? toBits(same.pattern, state.intBits) : '放不下'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

function FloatTab({ state, dispatch }: TabProps) {
  const typed = parseNumber(state.floatInput);
  const enc = typed === null ? null : encodeFloat8(typed);
  const v = decodeFloat8(state.floatPattern);
  return (
    <>
      <div className="bk-row">
        <BitToggles testId="sbits-float" pattern={state.floatPattern} bits={8} groups={[1, 3, 4]} tones={['sign', 'exp', 'man']} captions={['S', 'E', 'E', 'E', 'M', 'M', 'M', 'M']} onToggle={(bit) => dispatch({ type: 'toggleFloat', bit })} />
        <Readout label="位" tone="dim">
          <span className="mono">{float8Groups(state.floatPattern)}</span>
        </Readout>
        <Readout label="值" tone="gold" testId="sbits-float-value">
          {formatDyadic(v)}
        </Readout>
        {!isNormalized(state.floatPattern) && state.floatPattern !== 0 ? <span className="bk-note" data-tone="coral">尾数首位是 0，没有规格化</span> : null}
      </div>
      <div className="bk-row">
        <input className="bk-input" aria-label="输入一个数" placeholder="如 2.625" value={state.floatInput} data-testid="sbits-float-input" onChange={(e) => dispatch({ type: 'setFloatInput', text: e.target.value })} />
        {enc ? (
          <span className="bk-note" data-tone={enc.status === 'exact' || enc.status === 'zero' ? 'green' : 'coral'}>
            {STATUS[enc.status]}：存成 {formatDyadic(enc.stored)}
            {enc.error ? `，误差约 ${Number(Math.abs(enc.error).toPrecision(3))}` : ''}
          </span>
        ) : state.floatInput ? (
          <span className="bk-note" data-tone="coral">
            看不懂这个数
          </span>
        ) : null}
      </div>
    </>
  );
}

function TextTab({ state, dispatch }: TabProps) {
  const chars = utf8EncodeString(state.text);
  return (
    <>
      <div className="bk-row">
        <input className="bk-input" aria-label="输入文字" value={state.text} maxLength={TEXT_MAX * 2} data-testid="sbits-text" onChange={(e) => dispatch({ type: 'setText', text: e.target.value })} />
        <span className="faint">最多 {TEXT_MAX} 个字符</span>
      </div>
      <table className="bk-table">
        <tbody>
          {chars.map((c, i) => (
            <tr key={i}>
              <td>{c.char}</td>
              <td className="mono">{formatCodePoint(c.codePoint)}</td>
              <td className="mono">{c.bytes.map(hex2).join(' ')}</td>
              <td className="mono">{c.bytes.map((b) => toBits(b, 8)).join(' ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
