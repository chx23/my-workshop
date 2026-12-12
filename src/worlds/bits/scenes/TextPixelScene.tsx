import { Plane, Vector3 } from 'three';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { sfx } from '../../../platform/audio/sfx.ts';
import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, InstancedCells, Label, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { bitmapBytes, rgbToHex, type Rgb } from '../engine/text.ts';
import { CHANNEL_LEVELS, D04_ASCII_CHAR, D04_SIZE_QUESTION, D04_UTF8_CHARS, MISSING_INDEX, SPRITE_SIZE, parseSize, spritePalette, spritePixels, type D04Action, type D04State } from '../levels/D04.runtime.ts';

/*
 * Left: a shelf of characters, each carrying the stack of bytes it needs.
 * Right: an 8×8 picture in which every pixel is three bars (red, green, blue bytes) under a
 * tile of the colour they mix to. One pixel is missing; the player's three bytes fill it.
 */

const SHELF_X0 = -6.6;
const SHELF_DX = 1.45;
const PIX = 0.46;
/** The picture stands upright like a little screen; bars stick out toward the viewer. */
const WALL_X0 = 1.2;
const WALL_Y0 = 0.45;
const WALL_Z = -1.6;
const BAR_D = 0.8;
const CHANNEL_TINT = [COLORS.coral, COLORS.green, COLORS.world.algo];

function hexOf(p: Rgb): string {
  return rgbToHex(p).toLowerCase();
}

function pixelCenter(i: number): V3 {
  return [WALL_X0 + (i % SPRITE_SIZE) * PIX, WALL_Y0 + (SPRITE_SIZE - 1 - Math.floor(i / SPRITE_SIZE)) * PIX, WALL_Z];
}

function Sprite({ fill, highlight }: { fill: Rgb; highlight: boolean }) {
  const pixels = useMemo(() => spritePixels(fill), [fill]);
  const cells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    pixels.forEach((p, i) => {
      if (!p) return;
      const [x, y, z] = pixelCenter(i);
      out.push({ position: [x, y, z], scale: [0.96, 0.96, 0.12], color: hexOf(p) });
      [p.r, p.g, p.b].forEach((v, c) => {
        const d = 0.04 + (v / 255) * BAR_D;
        out.push({ position: [x + PIX * 0.32, y + (1 - c) * PIX * 0.26, z + d / 2], scale: [0.18, 0.2, d / (PIX * 0.9)], color: lerpColor(COLORS.bit0, CHANNEL_TINT[c], 0.3 + (v / 255) * 0.7) });
      });
    });
    return out;
  }, [pixels]);
  const [mx, my, mz] = pixelCenter(MISSING_INDEX);
  return (
    <group>
      <ChipBlock position={[WALL_X0 + 3.5 * PIX, WALL_Y0 + 3.5 * PIX, WALL_Z - 0.12]} size={[8 * PIX + 0.3, 8 * PIX + 0.3, 0.1]} color={COLORS.oxide} />
      <InstancedCells cells={cells} size={PIX * 0.9} emissive={0.75} />
      <ChipBlock position={[mx, my, mz - 0.02]} size={[PIX * 1.04, PIX * 1.04, 0.06]} color={COLORS.ink} glow={highlight ? 1 : 0.35} opacity={0.5} />
    </group>
  );
}

function ByteSlab({ position, pattern, tint, showBits }: { position: V3; pattern?: number; tint: string; showBits?: boolean }) {
  return (
    <group position={[...position]}>
      <ChipBlock position={[0, 0, 0]} size={[1.15, 0.22, 0.6]} color={tint} glow={0.45} />
      {showBits && pattern !== undefined
        ? Array.from({ length: 8 }, (_, k) => {
            const on = ((pattern >> (7 - k)) & 1) === 1;
            return (
              <mesh key={k} position={[(k - 3.5) * 0.13, 0.15, 0]}>
                <boxGeometry args={[0.1, 0.1, 0.1]} />
                <meshStandardMaterial color={on ? COLORS.gold : COLORS.bit0} emissive={on ? COLORS.gold : COLORS.bit0} emissiveIntensity={on ? 1 : 0.1} />
              </mesh>
            );
          })
        : null}
    </group>
  );
}

const X = -6.4;
const WIDTH = 5.5;
const TRACK_Z = -1.2;
function Mixer({ state, dispatch, autoPlaying, phase }: LevelViewProps<D04State, D04Action>) {
  const start = useBenchDrag(!autoPlaying && phase === 'play');
  const palette = spritePalette({ r: state.rgb[0], g: state.rgb[1], b: state.rgb[2] });
  return <>
    <Label position={[X + WIDTH / 2, 4.56, TRACK_Z]} tone="cyan">拖动滑块调色，亮点代表 1</Label>
    {([0, 1, 2] as const).map(channel => {
      const value = state.rgb[channel];
      const color = CHANNEL_TINT[channel];
      const y = 3.65 - channel * 1.12;
      const fill = WIDTH * value / 255;
      return <group key={channel} position={[X, y, TRACK_Z]} onPointerDown={e => {
        let last = value;
        const apply = (next: number) => {
          if (next !== last) dispatch({ type: 'setChannel', channel, value: next });
          last = next;
        };
        start(e, {
          plane: new Plane(new Vector3(0, 0, 1), -TRACK_Z - 0.15),
          move({ x }) {
            const v = Math.max(0, Math.min(255, Math.round((x - X) / WIDTH * 255)));
            const stop = CHANNEL_LEVELS.find(t => Math.abs(t - v) <= 3);
            if (stop !== undefined && stop !== last) sfx('tick');
            apply(stop ?? v);
          },
          finish(commit) { if (!commit) apply(value); },
        });
      }}>
        <ChipBlock position={[WIDTH / 2, 0, -0.08]} size={[WIDTH + 0.56, 0.69, 0.31]} color={COLORS.oxide2} />
        <mesh position={[Math.max(0.01, fill / 2), 0, 0.09]} scale={[Math.max(0.01, fill), 0.10, 0.06]}>
          <boxGeometry />
          <meshBasicMaterial color={color} />
        </mesh>
        <ChipBlock position={[fill, 0, 0.16]} size={[0.35, 0.57, 0.22]} color={color} glow={0.74} />
        {Array.from({length: 8}, (_, b) => <mesh key={b} position={[b * 0.21, 0.26, 0.29]}>
          <boxGeometry args={[0.14, 0.09, 0.035]} />
          <meshBasicMaterial color={(value >> (7-b)) & 1 ? COLORS.ink : COLORS.bit0} />
        </mesh>)}
        <Label position={[WIDTH + 0.86, 0, 0.2]} size="sm"><span className="mono">{'RGB'[channel]} {value}</span></Label>
      </group>;
    })}
    {palette.map((pixel,i) => <group key={i} position={[X + i * 1.54 + 0.42, 0.32, TRACK_Z]}>
      <ChipBlock position={[0,0,0]} size={[1.35,0.48,0.65]} color={hexOf(pixel!)} glow={0.35} />
      <Label position={[0, 0.48, 0]} size="sm" tone={i === 3 ? 'gold' : 'dim'}>{i.toString(2).padStart(2,'0')}</Label>
    </group>)}
  </>;
}

export function TextPixelScene(props: LevelViewProps<D04State, D04Action>) {
  const { state } = props;
  const fill: Rgb = { r: state.rgb[0], g: state.rgb[1], b: state.rgb[2] };
  const chars = [D04_ASCII_CHAR, ...D04_UTF8_CHARS];
  const q = D04_SIZE_QUESTION;
  const size = parseSize(state.size);
  const right = size === bitmapBytes(q.width, q.height, q.bitsPerPixel);
  return (
    <group>
      <DieFloor size={40} color={COLORS.world.bits} />
      {state.round === 2 ? <Mixer {...props} /> : chars.map((ch, i) => {
        const x = SHELF_X0 + i * SHELF_DX;
        const isAscii = i === 0;
        const n = isAscii ? 1 : (state.utf8[i - 1] ?? 0);
        const active = (isAscii && state.round === 0) || (!isAscii && state.round === 1);
        return (
          <group key={ch}>
            <ChipBlock position={[x, 0.1, 0.4]} size={[1.2, 0.2, 1.2]} color={active ? COLORS.gold : COLORS.oxide2} glow={active ? 0.6 : 0.15} />
            {Array.from({ length: n }, (_, k) => (
              <ByteSlab key={k} position={[x, 0.42 + k * 0.32, 0.4]} pattern={isAscii ? state.asciiPattern : undefined} showBits={isAscii} tint={isAscii ? COLORS.gold : COLORS.cyan} />
            ))}
            <Label position={[x, 0.75 + Math.max(1, n) * 0.32, 0.4]} tone={active ? 'gold' : 'default'} size="lg">
              {ch}
            </Label>
            <Label position={[x, 0.05, 1.3]} tone="dim" size="sm">
              {isAscii ? `${state.asciiPattern}` : n === 0 ? '? 字节' : `${n} 字节`}
            </Label>
          </group>
        );
      })}
      <Label position={[SHELF_X0 + 2 * SHELF_DX, 0.05, 2]} tone={state.round <= 1 ? 'accent' : 'dim'} size="sm">
        {state.round === 2 ? '2 位索引可以表示 4 种颜色' : '文字：每个字符变成若干字节'}
      </Label>

      <Sprite fill={fill} highlight={state.round === 2} />
      <Label position={[WALL_X0 + 3.5 * PIX, 0.05, WALL_Z + 1.2]} tone={state.round >= 2 ? 'accent' : 'dim'} size="sm">
        {state.round === 2 ? '索引 11 对应右图缺失的像素' : '8 × 8 像素，真彩色每个像素 3 字节'}
      </Label>
      {state.round === 2 ? (
        <Label position={[WALL_X0 + 3.5 * PIX, WALL_Y0 + 8 * PIX + 0.2, WALL_Z]} tone="gold" size="md">
          缺的像素现在是 {rgbToHex(fill)}
        </Label>
      ) : null}
      {state.round === 3 ? (
        <Label position={[WALL_X0 + 3.5 * PIX, WALL_Y0 + 8 * PIX + 0.2, WALL_Z]} tone={right ? 'green' : 'gold'} size="lg">
          {q.width} × {q.height} × 3 = {right ? `${size} 字节` : '?'}
        </Label>
      ) : null}
    </group>
  );
}
