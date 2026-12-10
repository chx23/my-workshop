import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, InstancedCells, Label, PulseRing, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { decodeFloat8, encodeFloat8, formatDyadic, listFloat8Values } from '../engine/float8.ts';
import { ENCODING_NAMES, decodeInt, rangeOf } from '../engine/integers.ts';
import { hex2, utf8EncodeString } from '../engine/text.ts';
import { intFormat, parseNumber, type SBitsAction, type SBitsState } from '../levels/SBITS.runtime.ts';
import { SwitchBank } from './SwitchBank.tsx';

/*
 * One bench, three tools. Integers: the switch bank in front of a ring with one column per bit
 * pattern, column height = the value in the chosen encoding. Float: the same switches over the
 * ruler of all 129 values. Text: each character carries a stack of its UTF-8 bytes.
 */

const BANK_Z = 2.4;
const RING_H = 1.9;

function fmtInt(v: number): string {
  return Object.is(v, -0) ? '−0' : v < 0 ? `−${-v}` : String(v);
}

function IntRing({ state, onPick }: { state: SBitsState; onPick?: (pattern: number) => void }) {
  const fmt = intFormat(state);
  const n = 2 ** state.intBits;
  const radius = state.intBits === 4 ? 2.6 : 3.6;
  const { min, max } = rangeOf(fmt);
  const cells = useMemo<CellSpec[]>(() => {
    const colW = (2 * Math.PI * radius) / n;
    return Array.from({ length: n }, (_, p) => {
      const v = decodeInt(fmt, p);
      const t = max === min ? 0 : (v - min) / (max - min);
      const h = 0.15 + t * RING_H;
      const a = (p / n) * Math.PI * 2;
      const on = p === state.intPattern;
      return {
        position: [Math.sin(a) * radius, h / 2, -Math.cos(a) * radius - 1.2] as V3,
        scale: [Math.max(0.12, colW * 0.8) / 0.3, h / 0.3, 0.6] as V3,
        color: on ? COLORS.gold : v < 0 || Object.is(v, -0) ? lerpColor(COLORS.coral, COLORS.bit0, 0.45) : lerpColor(COLORS.cyan, COLORS.bit0, 0.45),
      };
    });
  }, [fmt.encoding, fmt.bits, state.intPattern, n, radius, min, max]);
  const v = decodeInt(fmt, state.intPattern);
  const a = (state.intPattern / n) * Math.PI * 2;
  const t = max === min ? 0 : (v - min) / (max - min);
  return (
    <group>
      <InstancedCells cells={cells} size={0.3} emissive={0.6} onPick={onPick} />
      <Label position={[Math.sin(a) * radius, 0.55 + t * RING_H, -Math.cos(a) * radius - 1.2]} tone="gold" size="lg">
        {fmtInt(v)}
      </Label>
      <Label position={[0, 0.05, -1.2]} tone="dim" size="sm">
        {ENCODING_NAMES[fmt.encoding]}：{fmtInt(min)} … {fmtInt(max)}
      </Label>
    </group>
  );
}

const FLOAT_VALUES = listFloat8Values();
const RULER_SCALE = 0.62;

function FloatRuler({ state }: { state: SBitsState }) {
  const cells = useMemo<CellSpec[]>(
    () => FLOAT_VALUES.map((fv) => ({ position: [fv.value * RULER_SCALE, 0.6, -1.2] as V3, scale: [0.1, 4, 0.5] as V3, color: fv.value < 0 ? COLORS.coral : COLORS.cyan })),
    [],
  );
  const stored = decodeFloat8(state.floatPattern);
  const typed = parseNumber(state.floatInput);
  const enc = typed === null ? null : encodeFloat8(typed);
  return (
    <group>
      <ChipBlock position={[0, 0.05, -1.2]} size={[7.5 * 2 * RULER_SCALE + 0.6, 0.1, 0.8]} color={COLORS.oxide2} />
      <InstancedCells cells={cells} size={0.3} emissive={0.5} />
      <ChipBlock position={[stored * RULER_SCALE, 1.6, -1.2]} size={[0.16, 2.2, 0.16]} color={COLORS.gold} glow={1} />
      <Label position={[stored * RULER_SCALE, 3.05, -1.2]} tone="gold" size="lg">
        {formatDyadic(stored)}
      </Label>
      {enc && typed !== null && enc.stored !== typed ? (
        <>
          <ChipBlock position={[Math.max(-8, Math.min(8, typed)) * RULER_SCALE, 1.2, -1.2]} size={[0.1, 1.6, 0.1]} color={COLORS.coral} glow={0.8} />
          <Label position={[Math.max(-8, Math.min(8, typed)) * RULER_SCALE, 2.2, -0.6]} tone="coral" size="sm">
            想存 {typed}
          </Label>
        </>
      ) : null}
      {[-7.5, -1, 0, 1, 7.5].map((x) => (
        <Label key={x} position={[x * RULER_SCALE, 0.05, -0.4]} tone="dim" size="sm">
          {x}
        </Label>
      ))}
    </group>
  );
}

function TextBytes({ state }: { state: SBitsState }) {
  const chars = utf8EncodeString(state.text);
  const dx = 1.1;
  const x0 = -((chars.length - 1) * dx) / 2;
  return (
    <group>
      {chars.map((c, i) => {
        const x = x0 + i * dx;
        return (
          <group key={i}>
            {c.bytes.map((b, k) => (
              <ChipBlock key={k} position={[x, 0.2 + k * 0.32, 0.2]} size={[0.9, 0.24, 0.9]} color={[COLORS.gold, COLORS.cyan, COLORS.green, COLORS.coral][c.bytes.length - 1]} glow={0.4} />
            ))}
            <Label position={[x, 0.55 + c.bytes.length * 0.32, 0.2]} tone="default" size="md">
              {c.char === ' ' ? '␠' : c.char}
            </Label>
            <Label position={[x, 0.05, 1.1 + (i % 2) * 0.35]} tone="dim" size="sm">
              <span className="mono">{c.bytes.map(hex2).join(' ')}</span>
            </Label>
          </group>
        );
      })}
      <Label position={[0, 0.05, 2.3]} tone="accent" size="sm">
        {chars.length} 个字符，{chars.reduce((n, c) => n + c.bytes.length, 0)} 个字节
      </Label>
    </group>
  );
}

const FLOAT_TINTS = [COLORS.coral, COLORS.cyan, COLORS.cyan, COLORS.cyan, COLORS.gold, COLORS.gold, COLORS.gold, COLORS.gold];

export function SandboxScene({ state, dispatch }: LevelViewProps<SBitsState, SBitsAction>) {
  const reduced = prefersReducedMotion();
  return (
    <group>
      <DieFloor size={36} color={COLORS.world.bits} />
      {state.tab === 'int' ? (
        <group position={[0, 0, -2]}>
          <IntRing state={state} onPick={(pattern) => dispatch({ type: 'setIntPattern', pattern })} />
          <SwitchBank
            pattern={state.intPattern}
            bits={state.intBits}
            position={[0, 0, BANK_Z + 0.4]}
            scale={state.intBits === 8 ? 0.7 : 0.85}
            reducedMotion={reduced}
            onToggle={(bit) => dispatch({ type: 'toggleInt', bit })}
          />
        </group>
      ) : null}
      {state.tab === 'float' ? (
        <>
          <FloatRuler state={state} />
          <SwitchBank
            pattern={state.floatPattern}
            bits={8}
            position={[0, 0, BANK_Z]}
            scale={0.75}
            tints={FLOAT_TINTS}
            captions={['S', 'E', 'E', 'E', 'M', 'M', 'M', 'M']}
            reducedMotion={reduced}
            onToggle={(bit) => dispatch({ type: 'toggleFloat', bit })}
          />
        </>
      ) : null}
      {state.tab === 'text' ? (
        <group position={[0, 0, -1.6]}>
          <TextBytes state={state} />
        </group>
      ) : null}
      <PulseRing position={[0, 0.04, BANK_Z]} color={COLORS.gold} radius={1.2} trigger={state.tick} />
    </group>
  );
}
