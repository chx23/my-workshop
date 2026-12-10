import { useMemo, type ReactNode } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, InstancedCells, Label, Packet, lerpColor, glowColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { decodeFloat8, encodeFloat8, formatDyadic, listFloat8Values, splitFloat8 } from '../engine/float8.ts';
import { D03_ROUNDS, orderSum, type D03Action, type D03State } from '../levels/D03.runtime.ts';

/*
 * Two rails. The main rail spans −7.5 … 7.5 with a tick at every one of the 129 values the
 * byte can hold: around 0 they blur into a solid band, near ±7.5 they are half a unit apart.
 * The rail behind magnifies 0 … 1 eight times so the dense part can be read.
 */

const MAIN_SCALE = 0.82;
const ZOOM_SCALE = 7.6;
const ZOOM_X0 = -3.8;
const ZOOM_Z = -3.2;
const VALUES = listFloat8Values();

export function mainX(v: number): number {
  return v * MAIN_SCALE;
}

function zoomX(v: number): number {
  return ZOOM_X0 + v * ZOOM_SCALE;
}

function tickColor(pattern: number): string {
  // Alternate two tints per exponent so the bands where the spacing doubles are visible.
  if (pattern === 0) return COLORS.ink;
  return splitFloat8(pattern).exponentField % 2 === 0 ? COLORS.gold : lerpColor(COLORS.cyan, COLORS.ink, 0.1);
}

function Rails({ picked, onPick }: { picked: number | null; onPick?: (pattern: number) => void }) {
  const main = useMemo<CellSpec[]>(
    () =>
      VALUES.map((v) => ({
        position: [mainX(v.value), v.pattern === picked ? 0.42 : 0.3, 0] as V3,
        scale: [0.22, v.pattern === picked ? 7 : 4.6, 0.22] as V3,
        color: v.pattern === picked ? COLORS.gold : tickColor(v.pattern),
      })),
    [picked],
  );
  const zoomList = useMemo(() => VALUES.filter((v) => v.value >= 0 && v.value <= 1), []);
  const zoom = useMemo<CellSpec[]>(
    () =>
      zoomList.map((v) => ({
        position: [zoomX(v.value), v.pattern === picked ? 0.42 : 0.3, ZOOM_Z] as V3,
        scale: [0.3, v.pattern === picked ? 7 : 4.6, 0.3] as V3,
        color: v.pattern === picked ? COLORS.gold : tickColor(v.pattern),
      })),
    [picked, zoomList],
  );
  return (
    <group>
      <ChipBlock position={[0, 0.04, 0]} size={[15.2 * MAIN_SCALE + 0.4, 0.08, 0.7]} color={COLORS.oxide2} />
      <InstancedCells cells={main} size={0.1} emissive={0.9} onPick={onPick ? (i) => onPick(VALUES[i].pattern) : undefined} />
      <ChipBlock position={[zoomX(0.5), 0.04, ZOOM_Z]} size={[ZOOM_SCALE + 0.6, 0.08, 0.7]} color={COLORS.oxide2} />
      <InstancedCells cells={zoom} size={0.1} emissive={0.9} onPick={onPick ? (i) => onPick(zoomList[i].pattern) : undefined} />
      <GlowLine points={[[mainX(0), 0.06, -0.4], [zoomX(0), 0.06, ZOOM_Z + 0.4]]} color={COLORS.ink3} width={1} dashed />
      <GlowLine points={[[mainX(1), 0.06, -0.4], [zoomX(1), 0.06, ZOOM_Z + 0.4]]} color={COLORS.ink3} width={1} dashed />
      {[-6, -4, -2, 0, 2, 4, 6].map((v) => (
        <Label key={v} position={[mainX(v), 0.05, 0.75]} tone="dim" size="sm">
          {v}
        </Label>
      ))}
      <Label position={[mainX(7.5), 0.05, 0.75]} tone="dim" size="sm">
        7.5
      </Label>
      <Label position={[mainX(-7.5), 0.05, 0.75]} tone="dim" size="sm">
        −7.5
      </Label>
      {[0, 0.25, 0.5, 0.75, 1].map((v) => (
        <Label key={`z${v}`} position={[zoomX(v), 0.05, ZOOM_Z - 0.7]} tone="dim" size="sm">
          {formatDyadic(v)}
        </Label>
      ))}
      <Label position={[zoomX(0.5), 1.25, ZOOM_Z]} tone="dim" size="sm">
        放大 0 到 1
      </Label>
    </group>
  );
}

/** Downward pointer hovering over a value on both rails. */
function Pin({ value, color, label, height = 1.1, tone }: { value: number; color: string; label?: string; height?: number; tone: 'gold' | 'cyan' | 'coral' }) {
  const inZoom = value >= 0 && value <= 1;
  const spots: V3[] = [[mainX(value), height, 0]];
  if (inZoom) spots.push([zoomX(value), height, ZOOM_Z]);
  return (
    <group>
      {spots.map((p, i) => (
        <group key={i} position={[...p]}>
          <mesh rotation={[Math.PI, 0, 0]}>
            <coneGeometry args={[0.16, 0.36, 16]} />
            <meshBasicMaterial color={glowColor(color, 2)} toneMapped={false} />
          </mesh>
          {label && (i === 1 || !inZoom) ? (
            <Label position={[0, 0.5, 0]} tone={tone} size="sm">
              {label}
            </Label>
          ) : null}
        </group>
      ))}
    </group>
  );
}

/** The byte as eight small tiles: sign (coral), exponent (cyan), mantissa (gold). */
function ByteTiles({ pattern, position }: { pattern: number; position: V3 }) {
  return (
    <group position={[...position]}>
      {Array.from({ length: 8 }, (_, pos) => {
        const bit = 7 - pos;
        const on = ((pattern >> bit) & 1) === 1;
        const tint = pos === 0 ? COLORS.coral : pos < 4 ? COLORS.cyan : COLORS.gold;
        const x = (pos - 3.5) * 0.62 + (pos >= 1 ? 0.18 : 0) + (pos >= 4 ? 0.18 : 0);
        return <ChipBlock key={bit} position={[x, 0, 0]} size={[0.52, 0.52, 0.18]} color={on ? tint : COLORS.bit0} glow={on ? 0.9 : 0.05} />;
      })}
      <Label position={[-2.95, 0, 0]} tone="dim" size="sm">
        符号
      </Label>
      <Label position={[-0.6, 0.5, 0]} tone="cyan" size="sm">
        阶码 excess-4
      </Label>
      <Label position={[1.55, 0.5, 0]} tone="gold" size="sm">
        尾数 .mmmm
      </Label>
    </group>
  );
}

export function FloatRulerScene({ state, dispatch, autoPlaying }: LevelViewProps<D03State, D03Action>) {
  const round = D03_ROUNDS[state.round];
  const bytePos: V3 = [0, 1.4, ZOOM_Z - 2.2];
  let content: ReactNode = null;
  let picked: number | null = null;

  if (round.kind === 'encode') {
    const p = state.patterns[state.round];
    const stored = decodeFloat8(p);
    const best = encodeFloat8(round.target);
    content = (
      <group>
        <ByteTiles pattern={p} position={bytePos} />
        <Pin value={round.target} color={COLORS.gold} tone="gold" label={`目标 ${formatDyadic(round.target)}`} height={1.5} />
        <Pin value={stored} color={COLORS.cyan} tone="cyan" label={`字节里 ${formatDyadic(stored)}`} height={0.95} />
        {stored !== round.target ? (
          <GlowLine points={[[mainX(stored), 0.12, 0.45], [mainX(round.target), 0.12, 0.45]]} color={COLORS.coral} width={4} />
        ) : null}
        {p === best.pattern && best.status === 'truncated' ? (
          <Label position={[mainX(round.target), 2.3, 0]} tone="coral" size="sm">
            丢掉的 {best.lostBits}：误差 {formatDyadic(best.error)}
          </Label>
        ) : null}
      </group>
    );
  } else if (round.kind === 'decode') {
    picked = state.picks[state.round];
    content = (
      <group>
        <ByteTiles pattern={round.pattern} position={bytePos} />
        {picked !== null ? <Pin value={decodeFloat8(picked)} color={COLORS.gold} tone="gold" label={`你选 ${formatDyadic(decodeFloat8(picked))}`} height={1.5} /> : null}
        <Label position={[0, 0.5, ZOOM_Z - 2.2]} tone="dim" size="sm">
          点标尺上的刻度选出它的值
        </Label>
      </group>
    );
  } else {
    const sum = orderSum(state);
    const values = state.order.map((i) => round.values[i]);
    let acc = values[0];
    content = (
      <group>
        {values.map((v, k) => (
          <group key={k}>
            <ChipBlock position={[-5 + k * 1.7, 1.4, ZOOM_Z - 2.2]} size={[1.4, 0.6, 0.3]} color={v > 1 ? COLORS.world.cpu : COLORS.cyan} glow={0.5} />
            <Label position={[-5 + k * 1.7, 1.4, ZOOM_Z - 1.9]} tone="default" size="sm">
              {k === 0 ? '' : '+ '}
              {formatDyadic(v)}
            </Label>
          </group>
        ))}
        <Pin value={acc} color={COLORS.ink2} tone="cyan" height={0.9} />
        {sum.steps.map((st, k) => {
          const from = acc;
          acc = st.result.stored;
          const lost = st.result.stored !== st.exact;
          const showLabel = k === sum.steps.length - 1 || sum.steps[k + 1].result.stored !== st.result.stored;
          return (
            <group key={k}>
              <Packet from={[mainX(from), 1.2, 0]} to={[mainX(st.result.stored), 1.2, 0]} trigger={`${state.tick}-${k}`} color={lost ? COLORS.coral : COLORS.cyan} duration={0.9} arc={1.2} />
              <Pin value={st.result.stored} color={lost ? COLORS.coral : COLORS.cyan} tone={lost ? 'coral' : 'cyan'} height={1.1 + k * 0.55} label={!showLabel ? undefined : lost ? `${formatDyadic(st.exact)} 存成 ${formatDyadic(st.result.stored)}` : `存下 ${formatDyadic(st.result.stored)}`} />
            </group>
          );
        })}
        <Label position={[4.2, 1.4, ZOOM_Z - 2.2]} tone={sum.stored === sum.exact ? 'green' : 'coral'} size="lg">
          结果 {formatDyadic(sum.stored)}（准确值 {formatDyadic(sum.exact)}）
        </Label>
      </group>
    );
  }

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.bits} />
      <Rails picked={picked} onPick={round.kind === 'decode' && !autoPlaying ? (pattern) => dispatch({ type: 'pickValue', pattern }) : undefined} />
      {content}
    </group>
  );
}
