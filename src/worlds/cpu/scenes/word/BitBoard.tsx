import { useMemo } from 'react';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { codeFont, Painting, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { lanesOf, type BitOp } from '../../levels/bitMoves.ts';
import { Couriers, useReplay, type Trip } from '../hall/parts.tsx';

/** Sixteen lanes: the word that goes in, the mask if there is one, and where every bit ends up. */

const W = 5.0;
const PITCH = 0.292;
const LEFT = -W / 2 + 0.22;
const TILE = 0.27;
/** Row middles, from the middle of the board. */
const Y = { a: 1.16, b: 0.02, out: -1.16 } as const;
const laneX = (bit: number) => LEFT + (15 - bit) * PITCH + Math.floor((15 - bit) / 4) * 0.035 + PITCH / 2;
const NAME: Record<BitOp['name'], string> = { AND: '按位与', OR: '按位或', XOR: '按位异或', SHL: '左移', SHR: '逻辑右移', SAR: '算术右移', ROR: '循环右移' };
const COLOR = { move: '#ffc65a', wrap: '#ff8a4a', sign: '#ff6b5a', zero: '#6f7d86' } as const;

export function BitBoard({ position, x, op }: { position: V3; x: number; op: BitOp | null }) {
  const lanes = useMemo(() => (op ? lanesOf(op) : []), [op]);
  const { clock, passed } = useReplay(op ? op.at : 0, op ? [0.75] : [], () => sfx('arrive', { gain: 0.4 }));
  const done = passed >= 1 || !op;
  const trips = useMemo<Trip[]>(
    () =>
      lanes.flatMap((l): Trip[] => {
        if (l.from === null) return [];
        const from: V3 = [laneX(l.from), Y.a - 0.24, 0.1];
        const to: V3 = [laneX(l.to), Y.out + 0.24, 0.1];
        // a wrapped bit leaves on the right edge and comes back in on the left
        const path: V3[] = l.kind === 'wrap' ? [from, [W / 2 + 0.2, Y.a - 0.5, 0.1], [W / 2 + 0.2, Y.b - 0.62, 0.2], [-W / 2 - 0.2, Y.b - 0.62, 0.2], [-W / 2 - 0.2, Y.out + 0.5, 0.1], to] : [from, [from[0], 0.35, 0.1], [to[0], -0.45, 0.1], to];
        const wait = (15 - l.from) * 0.014;
        return [{ path, from: wait, to: 0.5 + wait + (l.kind === 'wrap' ? 0.1 : 0), color: COLOR[l.kind] }];
      }),
    [lanes]
  );
  return (
    <group position={[...position]}>
      <Block mat="brass" size={[W + 0.16, 3.62, 0.08]} position={[0, 0, -0.05]} bevel={0.04} />
      <Painting
        width={W}
        height={3.46}
        px={170}
        lit
        text={'输入掩码结果位补上绕回还没有改过' + Object.values(NAME).join('')}
        deps={[x, op, done]}
        draw={(c, w, h) => {
          const k = w / W;
          const [cx, cy] = [w / 2, h / 2];
          c.fillStyle = '#11181b';
          c.fillRect(0, 0, w, h);
          c.textBaseline = 'middle';
          const row = (y: number, label: string, value: number | null, tint: (bit: number) => string) => {
            const top = cy - (y + TILE / 2) * k;
            c.textAlign = 'left';
            c.font = uiFont(0.25 * k, 600);
            c.fillStyle = '#cfc6ad';
            c.fillText(label, 0.2 * k, top - 0.2 * k);
            c.textAlign = 'right';
            c.font = codeFont(0.28 * k, 700);
            c.fillStyle = '#ffc65a';
            if (value !== null) c.fillText(value.toString(16).toUpperCase().padStart(4, '0'), w - 0.2 * k, top - 0.2 * k);
            c.textAlign = 'center';
            for (let bit = 15; bit >= 0; bit -= 1) {
              const on = value !== null && ((value >> bit) & 1) === 1;
              const px = cx + laneX(bit) * k;
              c.fillStyle = value === null ? '#1a2226' : tint(bit);
              c.globalAlpha = value === null || on ? 1 : 0.34;
              c.beginPath();
              c.roundRect(px - (TILE / 2) * k, top, TILE * k, TILE * k, 0.05 * k);
              c.fill();
              c.globalAlpha = 1;
              if (value === null) continue;
              c.fillStyle = on ? '#1a1206' : '#e8e2cf';
              c.font = codeFont(0.23 * k, 700);
              c.fillText(on ? '1' : '0', px, top + (TILE / 2 + 0.01) * k);
            }
          };
          row(Y.a, '输入', op ? op.a : x, () => '#f2d48c');
          if (op?.b !== null && op) row(Y.b, `${NAME[op.name]}，掩码`, op.b, () => '#8fc3d8');
          else if (op) {
            c.textAlign = 'center';
            c.font = uiFont(0.36 * k, 700);
            c.fillStyle = '#ffc65a';
            c.fillText(`${NAME[op.name]} ${op.by} 位`, cx, cy - 0.12 * k);
            const kinds = new Set(lanes.map((l) => l.kind));
            c.font = uiFont(0.26 * k, 600);
            c.fillStyle = kinds.has('wrap') ? COLOR.wrap : kinds.has('sign') ? COLOR.sign : '#aeb9bd';
            c.fillText(kinds.has('wrap') ? `右边 ${op.by} 位绕回左边` : kinds.has('sign') ? `左边补的是符号位 ${op.a >> 15}` : `空出的 ${op.by} 位补 0`, cx, cy + 0.26 * k);
          } else {
            c.textAlign = 'center';
            c.font = uiFont(0.28 * k, 600);
            c.fillStyle = '#8f9a9c';
            c.fillText('还没有改过一位', cx, cy);
          }
          const kind = new Map(lanes.map((l) => [l.to, l.kind]));
          row(Y.out, '结果', op && done ? op.out : null, (bit) => (kind.get(bit) === 'move' ? '#f2d48c' : COLOR[kind.get(bit) ?? 'move']));
        }}
      />
      <Couriers trips={trips} clock={clock} size={0.62} />
    </group>
  );
}
