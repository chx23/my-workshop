import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { CLASS_PREFIX, studentOf } from '../../engine/students.ts';

export const CARD_W = 0.98;
export const CARD_H = 1.34;

/**
 * One student's index card: the thing that is looked for, sorted and counted in every act of this
 * hall. Stands in the XY plane; `open` turns its written side to +z.
 */
export function RecordCard({ id, open = true, tone, back }: { id: number; open?: boolean; /** Edge colour while something is being said about it. */ tone?: string; /** Number on the back, where the card stands. */ back?: string }) {
  const s = studentOf(id);
  const ref = useRef<THREE.Group>(null);
  const turn = useSpring(open ? 0 : Math.PI, 90, 15);
  useFrame(() => {
    ref.current!.rotation.y = turn.current;
    ref.current!.position.z = 0.32 * Math.sin(Math.min(Math.PI, Math.max(0, turn.current)));
  });
  return (
    <group ref={ref}>
      <Block mat="paper" tint={tone ?? '#e9dcba'} size={[CARD_W, CARD_H, 0.05]} bevel={0.02} />
      <Painting
        width={CARD_W - 0.06}
        height={CARD_H - 0.06}
        px={190}
        position={[0, 0, 0.027]}
        text={`${s.name}学号成绩0123456789`}
        deps={[id]}
        draw={(c, w, h) => {
          c.fillStyle = '#f1e7cd';
          c.fillRect(0, 0, w, h);
          c.fillStyle = '#b5493a';
          c.fillRect(0, h * 0.185, w, 3);
          c.fillStyle = 'rgba(60,90,130,0.28)';
          for (let y = 0.62; y < 0.95; y += 0.13) c.fillRect(w * 0.06, h * y, w * 0.88, 2);
          c.textBaseline = 'middle';
          c.fillStyle = '#6c5a40';
          c.font = codeFont(45, 600);
          c.fillText(String(CLASS_PREFIX), w * 0.06, h * 0.1, w * 0.88);
          c.fillStyle = '#1b1108';
          c.font = codeFont(88, 700);
          c.textAlign = 'center';
          c.fillText(String(id).padStart(2, '0'), w * 0.5, h * 0.385);
          c.font = uiFont(47, 700);
          c.fillText(s.name, w * 0.5, h * 0.66);
          c.font = uiFont(44, 600);
          c.fillStyle = '#5a4a34';
          c.fillText(`成绩 ${s.mark}`, w * 0.5, h * 0.875);
        }}
      />
      <Painting
        width={CARD_W - 0.06}
        height={CARD_H - 0.06}
        px={150}
        position={[0, 0, -0.027]}
        rotation={[0, Math.PI, 0]}
        text={back ?? ''}
        deps={[back]}
        draw={(c, w, h) => {
          c.fillStyle = '#2f5a4a';
          c.fillRect(0, 0, w, h);
          c.strokeStyle = '#d8c48c';
          c.lineWidth = 4;
          c.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14);
          c.save();
          c.beginPath();
          c.rect(w * 0.12, w * 0.12, w * 0.76, h - w * 0.24);
          c.clip();
          c.lineWidth = 1.5;
          c.globalAlpha = 0.45;
          for (let k = -10; k < 16; k += 1) {
            c.beginPath();
            c.moveTo(k * 20, 0);
            c.lineTo(k * 20 + h * 0.6, h);
            c.moveTo(k * 20 + h * 0.6, 0);
            c.lineTo(k * 20, h);
            c.stroke();
          }
          c.restore();
          if (!back) return;
          c.fillStyle = '#2f5a4a';
          c.beginPath();
          c.arc(w / 2, h / 2, w * 0.3, 0, 7);
          c.fill();
          c.fillStyle = '#ecdcae';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.font = codeFont(62, 700);
          c.fillText(back, w / 2, h * 0.52);
        }}
      />
    </group>
  );
}
