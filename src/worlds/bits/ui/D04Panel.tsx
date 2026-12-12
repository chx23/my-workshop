import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Segmented, Slider } from '../../../platform/ui/kit.tsx';
import { toBits } from '../engine/integers.ts';
import { formatCodePoint, rgbToHex } from '../engine/text.ts';
import { focusRound } from '../levels/common.ts';
import { CHANNEL_LEVELS, D04_ASCII_CHAR, D04_ROUNDS, D04_SIZE_QUESTION, D04_TARGET_HEX, D04_UTF8_CHARS, d04RoundState, type D04Action, type D04State } from '../levels/D04.runtime.ts';
import { BitToggles, BitsDock, Readout, RoundPicker } from './BitsKit.tsx';

const CHANNELS = ['红 R', '绿 G', '蓝 B'];

export function D04Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<D04State, D04Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const q = D04_SIZE_QUESTION;
  return (
    <BitsDock title="文字与像素" testId="bits-panel" actions={<span className="faint">字符和颜色在机器里都是几个字节</span>}>
      <RoundPicker
        testId="d04-rounds"
        value={state.round}
        disabled={autoPlaying}
        onChange={(index) => dispatch({ type: 'selectRound', index })}
        rounds={D04_ROUNDS.map((r, i) => ({ label: r.label, state: d04RoundState(state, i, failed) }))}
      />
      {state.round === 0 ? (
        <>
          <p className="bk-q">
            拨出字符 <strong>{D04_ASCII_CHAR}</strong> 的 ASCII 字节（大写字母从 A = 65 开始顺着排）。
          </p>
          <div className="bk-row">
            <BitToggles testId="d04-bits" pattern={state.asciiPattern} bits={8} disabled={autoPlaying} onToggle={(bit) => dispatch({ type: 'toggle', bit })} />
            <Readout label="十进制" tone="gold" testId="d04-ascii">
              {state.asciiPattern}
            </Readout>
            <Readout label="对应字符" tone="dim">
              {state.asciiPattern >= 32 && state.asciiPattern < 127 ? String.fromCharCode(state.asciiPattern) : '—'}
            </Readout>
          </div>
        </>
      ) : null}
      {state.round === 1 ? (
        <>
          <p className="bk-q">UTF-8 中每个字符要几个字节？码点 ≤ U+007F 用 1 个，≤ U+07FF 用 2 个，≤ U+FFFF 用 3 个，再大用 4 个。</p>
          <div className="bk-row">
            {D04_UTF8_CHARS.map((ch, i) => (
              <div className="bk-readout" key={ch}>
                <span className="bk-readout__label">
                  {ch} {formatCodePoint(ch.codePointAt(0) as number)}
                </span>
                <Segmented
                  aria-label={`${ch} 的字节数`}
                  value={state.utf8[i] ?? 0}
                  onChange={(bytes) => !autoPlaying && bytes > 0 && dispatch({ type: 'setUtf8', index: i, bytes })}
                  options={[1, 2, 3, 4].map((n) => ({ value: n, label: String(n), testId: `d04-utf8-${i}-${n}` }))}
                />
              </div>
            ))}
          </div>
        </>
      ) : null}
      {state.round === 2 ? (
        <>
          <p className="bk-q">
            拖动滑块，把缺的像素调成 <strong>{D04_TARGET_HEX}</strong>。这里用 2 位索引查 4 色，游戏机用 4 位查 16 色。
          </p>
          <div className="bk-row">
            {CHANNELS.map((name, c) => (
              <div className="bk-readout" key={name}>
                <Slider label={name} min={0} max={255} value={state.rgb[c]} format={value => toBits(value, 8)} disabled={autoPlaying}
                  testId={`d04-slide-${c}`} onChange={value => dispatch({ type: 'setChannel', channel: c as 0 | 1 | 2, value })} />
                <Segmented
                  aria-label={name}
                  value={state.rgb[c]}
                  onChange={(value) => !autoPlaying && dispatch({ type: 'setChannel', channel: c as 0 | 1 | 2, value })}
                  options={CHANNEL_LEVELS.map((v) => ({ value: v, label: v.toString(16).toUpperCase().padStart(2, '0'), testId: `d04-ch-${c}-${v}` }))}
                />
              </div>
            ))}
            <span className="bk-swatch" style={{ background: rgbToHex({ r: state.rgb[0], g: state.rgb[1], b: state.rgb[2] }) }} aria-hidden />
            <Readout label="三个字节" tone="gold" testId="d04-rgb">
              {state.rgb.join(', ')}
            </Readout>
          </div>
        </>
      ) : null}
      {state.round === 3 ? (
        <>
          <p className="bk-q">
            一张 <strong>{q.width} × {q.height}</strong> 的 {q.bitsPerPixel} 位真彩色图片，不压缩要占多少<strong>字节</strong>？
          </p>
          <div className="bk-row">
            <input
              className="bk-input"
              inputMode="numeric"
              aria-label="字节数"
              placeholder="字节数"
              value={state.size}
              disabled={autoPlaying}
              data-testid="d04-size"
              onChange={(e) => dispatch({ type: 'setSize', text: e.target.value })}
            />
            <span className="faint">像素个数 × 每像素字节数</span>
          </div>
        </>
      ) : null}
    </BitsDock>
  );
}
