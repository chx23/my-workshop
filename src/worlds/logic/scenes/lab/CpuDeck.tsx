import { ThrowLever } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { wrap } from './Desk.tsx';

const FLAT: V3 = [-Math.PI / 2, 0, 0];

export interface CpuNote {
  readonly text: string;
  readonly tone: 'plain' | 'good' | 'bad';
}
const INK = { plain: '#d3dcdd', good: '#8fe0ab', bad: '#ff9298' } as const;

/** The changeover lever: the reference machine alone, or the player's own CPU clocked along with it. */
export function CpuDeck({ position, own, note, disabled, onThrow }: { position: V3; own: boolean; note: CpuNote; disabled: boolean; onThrow: (own: boolean) => void }) {
  return (
    <group position={[...position]} userData={{ deck: 'cpu' }}>
      <Block mat="aluminium" tint="#aab3ba" size={[2.86, 0.16, 2.9]} position={[0, 0.08, 0]} bevel={0.05} />
      <group userData={{ lever: 'cpu' }}>
        <ThrowLever position={[0, 0.16, -0.82]} rotation={[-0.5, 0, 0]} length={0.86} color="#d9662b" on={own} disabled={disabled} onThrow={onThrow} />
      </group>
      <Engraving text="参考机" height={0.42} weight={700} color="#15191b" position={[-0.82, 0.17, -0.1]} rotation={FLAT} />
      <Engraving text="我搭的" height={0.42} weight={700} color="#15191b" position={[0.82, 0.17, -0.1]} rotation={FLAT} />
      <Block mat="blackSteel" size={[2.66, 0.06, 1.3]} position={[0, 0.17, 0.72]} />
      <Painting
        width={2.56}
        height={1.2}
        px={120}
        lit
        position={[0, 0.205, 0.72]}
        rotation={FLAT}
        text={note.text}
        deps={[note.text, note.tone]}
        draw={(c, w, h) => {
          c.fillStyle = '#101719';
          c.fillRect(0, 0, w, h);
          let size = 40;
          let lines: string[] = [];
          for (; size >= 34; size -= 2) {
            c.font = uiFont(size, 600);
            lines = wrap(c, note.text, w - 24);
            if (lines.length * size * 1.22 < h - 8) break;
          }
          c.fillStyle = INK[note.tone];
          c.textBaseline = 'middle';
          c.textAlign = 'center';
          lines.forEach((l, i) => c.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.22));
        }}
      />
    </group>
  );
}
