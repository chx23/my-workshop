import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { PushButton } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import type { ProgramAction } from '../../levels/programRuntime.ts';
import { KeyCap } from './Desk.tsx';
import { PANEL_D, PANEL_TILT, panelAt } from './layout.ts';

const FLAT: V3 = [-Math.PI / 2, 0, 0];

/** Everything the machine has put out so far, large, over what it should put out. */
function OutDisplay({ x, outputs, expected, tick }: { x: number; outputs: readonly number[]; expected: readonly number[]; tick: number }) {
  const [w, h] = [4.5, 1.7];
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const flash = useRef(0);
  const count = useRef(outputs.length);
  if (count.current !== outputs.length) {
    flash.current = outputs.length > count.current ? 1 : 0;
    count.current = outputs.length;
  }
  useFrame((_, dt) => {
    flash.current = Math.max(0, flash.current - dt * 1.8);
    glow.current!.opacity = flash.current * 0.5;
  });
  const wrong = useMemo(() => outputs.findIndex((v, i) => v !== expected[i]), [outputs, expected]);
  return (
    <group position={[x, 0.24, 0]} rotation={FLAT}>
      <Block mat="blackSteel" size={[w + 0.24, h + 0.24, 0.16]} position={[0, 0, 0.02]} bevel={0.05} />
      <group position={[0, 0, 0.108]}>
        <Painting
          width={w}
          height={h}
          px={110}
          lit
          text="输出应为"
          deps={[outputs, expected, tick]}
          draw={(c, cw, ch) => {
            const s = cw / w;
            c.fillStyle = '#130c06';
            c.fillRect(0, 0, cw, ch);
            c.textBaseline = 'middle';
            c.textAlign = 'left';
            c.font = uiFont(0.36 * s, 600);
            c.fillStyle = '#a98a5c';
            c.fillText('输出', 0.16 * s, 0.56 * s);
            c.fillText('应为', 0.16 * s, 1.34 * s);
            // the newest eight; a long run scrolls off to the left
            const from = Math.max(0, Math.max(outputs.length, 1) - 7);
            const step = (cw - 1.05 * s) / 7;
            for (let i = 0; i < 7; i += 1) {
              const k = from + i;
              const px = 1.12 * s + i * step;
              if (k < outputs.length) {
                c.font = codeFont((String(outputs[k]).length > 2 ? 0.34 : 0.62) * s, 700);
                c.fillStyle = k === wrong ? '#ff6b78' : '#ffb63c';
                c.shadowColor = c.fillStyle;
                c.shadowBlur = 16;
                c.fillText(String(outputs[k]), px, 0.56 * s);
                c.shadowBlur = 0;
              }
              if (k < expected.length) {
                c.font = codeFont((String(expected[k]).length > 2 ? 0.28 : 0.38) * s, 600);
                c.fillStyle = k < outputs.length && outputs[k] === expected[k] ? '#8fd6a6' : '#8d7a5b';
                c.fillText(String(expected[k]), px, 1.34 * s);
              }
            }
          }}
        />
        <mesh position={[0, 0, 0.01]}>
          <planeGeometry args={[w, h]} />
          <meshBasicMaterial ref={glow} color="#ffb84a" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      </group>
    </group>
  );
}

export interface RunPanelProps {
  readonly z: number;
  readonly width: number;
  readonly n: number;
  readonly playing: boolean;
  readonly outputs: readonly number[];
  readonly expected: readonly number[];
  readonly tick: number;
  readonly disabled: boolean;
  /** The program does not assemble: nothing to run. */
  readonly stuck: boolean;
  readonly send: (a: ProgramAction) => void;
  readonly nextCase: () => void;
}

/** The front panel of the finished computer: clock by hand, let it run, read what comes out. */
export function RunPanel({ z, width, n, playing, outputs, expected, tick, disabled, stuck, send, nextCase }: RunPanelProps) {
  const w = width + 0.7;
  const keys: { name: string; color: string; press: () => void; lit?: boolean }[] = [
    { name: '走一拍', color: '#e8a22e', press: () => send({ type: 'step', unit: 'cycle' }) },
    { name: '走一条', color: '#e8a22e', press: () => send({ type: 'step', unit: 'instruction' }) },
    { name: playing ? '暂停' : '连续', color: '#4fa77f', press: () => send({ type: 'play', on: !playing }), lit: playing },
    { name: '跑完', color: '#4fa77f', press: () => send({ type: 'run' }) },
    { name: '复位', color: '#b8452f', press: () => send({ type: 'resetMachine' }) },
  ];
  return (
    <group position={panelAt(z)}>
      <group rotation={[PANEL_TILT, 0, 0]}>
        <Block mat="aluminium" tint="#b6bec4" size={[w, 0.3, PANEL_D]} position={[0, 0.05, 0]} bevel={0.05} />
        {keys.map((k, i) => (
          <group key={i} position={[-w / 2 + 0.78 + i * 1.18, 0.2, 0]} userData={{ run: i }}>
            <PushButton position={[0, 0, -0.26]} radius={0.36} color={k.color} lit={k.lit} disabled={disabled || (stuck && i < 4)} onPress={k.press} />
            <Engraving text={k.name} height={0.46} weight={700} color="#14181b" position={[0, 0.012, 0.6]} rotation={FLAT} />
          </group>
        ))}
        <KeyCap position={[0.62, 0.2, -0.26]} width={1.42} text={`n = ${n}`} disabled={disabled} onPress={nextCase} />
        <Engraving text="换一个 n" height={0.44} weight={700} color="#14181b" position={[0.62, 0.212, 0.6]} rotation={FLAT} />
        <OutDisplay x={w / 2 - 2.55} outputs={outputs} expected={expected} tick={tick} />
      </group>
      <Block mat="blackSteel" size={[w - 0.2, 0.3, PANEL_D - 0.7]} position={[0, -0.14, -0.2]} />
    </group>
  );
}
