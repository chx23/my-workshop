import type { ThreeEvent } from '@react-three/fiber';
import type { ReactNode } from 'react';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { WORD_HEIGHT, trolleyWidth, type Seat } from './layout.ts';

export type WordTone = 'plain' | 'new' | 'lit' | 'mark';
const TINT: Record<WordTone, string> = { plain: '#e4dac4', new: '#f2bd58', lit: '#fff3d2', mark: '#8d949c' };
export const PLATE_TOP = 1.02;

/** One ivory word on its brass foot. */
export function WordPlate({ position, text, width, tone = 'plain', hot = false }: { position: V3; text: string; width: number; tone?: WordTone; hot?: boolean }) {
  return (
    <group position={[...position]}>
      <Block mat="brass" tint={tone === 'lit' ? '#ffd98c' : undefined} size={[width * 0.8, 0.14, 0.42]} position={[0, 0.17, 0]} bevel={0.03} />
      <group position={[0, 0.6, 0]} rotation={[-0.3, 0, 0]}>
        <Block mat="ceramic" tint={hot ? '#fff8e6' : TINT[tone]} size={[width, 0.72, 0.13]} bevel={0.05} />
        <Engraving text={text} height={WORD_HEIGHT} weight={700} color="#1d1208" position={[0, 0, 0.07]} />
      </group>
    </group>
  );
}

/** The trolley with the whole sentence. It is the one thing that visits every station. */
export function Sentence({ words, seats, live = false, onTap, children }: { words: readonly { readonly text: string; readonly tone?: WordTone }[]; seats: readonly Seat[]; live?: boolean; onTap?: (i: number) => void; children?: ReactNode }) {
  return (
    <group>
      <Trolley width={trolleyWidth(seats)} />
      {words.map((w, i) => (
        <Tappable key={i} live={live && onTap !== undefined} onTap={() => onTap?.(i)}>
          {(hot) => <WordPlate position={[seats[i].x, 0.1, 0]} text={w.text} width={seats[i].w} tone={w.tone} hot={hot} />}
        </Tappable>
      ))}
      {children}
    </group>
  );
}

export function Trolley({ width }: { width: number }) {
  return (
    <group>
      <Block mat="walnut" tint="#8d6d51" size={[width + 0.5, 0.14, 0.8]} position={[0, 0.15, 0]} bevel={0.05} />
      {[-0.38, 0.38].map((z) => (
        <Block key={z} mat="brass" size={[width + 0.54, 0.05, 0.05]} position={[0, 0.23, z]} bevel={0.01} cast={false} />
      ))}
      {[1, -1].flatMap((s) => [1, -1].map((t) => (
        <mesh key={`${s}${t}`} position={[s * (width / 2 + 0.02), 0.09, t * 0.42]} rotation={[Math.PI / 2, 0, 0]} material={material('brass')} castShadow>
          <cylinderGeometry args={[0.1, 0.1, 0.08, 20]} />
        </mesh>
      )))}
    </group>
  );
}

export function Tappable({ live, onTap, children }: { live: boolean; onTap: () => void; children: (hot: boolean) => ReactNode }) {
  const { hot, handlers } = useHot(live);
  return (
    <group {...handlers} onClick={live ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && (sfx('press', { gain: 0.6 }), onTap())) : undefined}>
      {children(hot)}
    </group>
  );
}
