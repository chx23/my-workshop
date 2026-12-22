import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { ThrowLever, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';

/** Small instruments all three floors use. */

/** Printed width of a label, so that keys and plates can be cut to fit. */
export function textWidth(text: string, height: number): number {
  let units = 0;
  for (const ch of text) units += /[\u2e80-\uffff]/.test(ch) ? 1 : 0.58;
  return units * height * 0.74 + height * 0.2;
}

export interface KeyOption<T> {
  readonly value: T;
  readonly label: string;
  readonly tone?: 'good' | 'bad';
}

/** A row of enamel keys lying on a panel (local XZ, faces up). The chosen one is down and lit. */
export function KeyRow<T extends string | number>({ position, options, value, disabled = false, height = 0.27, gap = 0.1, align = 'left', onPick }: {
  position: V3;
  options: readonly KeyOption<T>[];
  value: T | null;
  disabled?: boolean;
  height?: number;
  gap?: number;
  align?: 'left' | 'center';
  onPick: (value: T) => void;
}) {
  const widths = options.map((o) => Math.max(0.62, textWidth(o.label, height) + 0.24));
  const total = widths.reduce((s, w) => s + w, 0) + gap * (options.length - 1);
  let at = align === 'left' ? 0 : -total / 2;
  return (
    <group position={[...position]}>
      <Block mat="blackSteel" size={[total + 0.18, 0.06, height + 0.42]} position={[align === 'left' ? total / 2 : 0, 0.03, 0]} bevel={0.03} />
      {options.map((o, i) => {
        const x = at + widths[i] / 2;
        at += widths[i] + gap;
        return <Key key={String(o.value)} x={x} w={widths[i]} h={height} option={o} on={o.value === value} disabled={disabled} onPick={() => onPick(o.value)} />;
      })}
    </group>
  );
}

function Key<T>({ x, w, h, option, on, disabled, onPick }: { x: number; w: number; h: number; option: KeyOption<T>; on: boolean; disabled: boolean; onPick: () => void }) {
  const cap = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(!disabled && !on);
  const y = useSpring(on ? 0.06 : hot ? 0.15 : 0.12, 700, 40);
  useFrame(() => {
    cap.current!.position.y = y.current;
  });
  const tint = on ? (option.tone === 'bad' ? '#e58272' : option.tone === 'good' ? '#a9cf8a' : '#efc264') : hot ? '#efe5cb' : '#c9bea4';
  return (
    <group
      ref={cap}
      position={[x, 0.12, 0]}
      {...handlers}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (disabled || on || e.delta > 6) return;
        sfx('press');
        onPick();
      }}
    >
      {/* matte: a glazed cap throws the lamp back and washes out its letters */}
      <Block mat="paper" tint={tint} size={[w, 0.14, h + 0.22]} bevel={0.045} />
      <Engraving text={option.label} height={h} color="#140b05" weight={750} position={[0, 0.075, 0.01]} rotation={[-Math.PI / 2, 0, 0]} />
    </group>
  );
}

/** A question to answer before looking. Once the engine has shown the answer, the line above the keys says how the guess did. */
export function GuessRow<T extends string>({ position, question, options, value, right, height = 0.31, align = 'left', disabled, onPick }: {
  position: V3;
  question: string;
  options: readonly { readonly value: T; readonly label: string }[];
  value: T | null;
  /** Null until the answer has been seen. */
  right: T | null;
  height?: number;
  align?: 'left' | 'center';
  disabled: boolean;
  onPick: (value: T) => void;
}) {
  const held = right !== null && value !== null ? right === value : null;
  return (
    <group position={[...position]}>
      <Engraving text={held === null ? question : held ? '你猜对了' : '和你猜的不一样'} height={height} color={held === null ? '#f2dcaa' : held ? '#b9e39a' : '#ffab90'} align={align} position={[0, 0.02, -0.36 - height / 2]} rotation={[-Math.PI / 2, 0, 0]} />
      <KeyRow align={align} position={[0, 0, 0.2]} height={height} gap={0.06} options={options.map((o) => ({ ...o, tone: held !== null && value === o.value ? (held ? 'good' : 'bad') : undefined }))} value={value} disabled={disabled} onPick={onPick} />
    </group>
  );
}

const wedges = new Map<string, THREE.BufferGeometry>();
function wedge(width: number, depth: number, rise: number) {
  const key = `${width} ${depth} ${rise}`;
  let g = wedges.get(key);
  if (!g) {
    const s = new THREE.Shape();
    s.moveTo(-depth / 2, 0);
    s.lineTo(depth / 2, 0);
    s.lineTo(-depth / 2, rise);
    s.closePath();
    g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false }).translate(0, 0, -width / 2).rotateY(-Math.PI / 2);
    wedges.set(key, g);
  }
  return g;
}

/** A leaning walnut desk that carries keys and buttons. Its children lie on the sloped top. */
export function Console({ position, rotation, width, depth, lean = 0.46, children }: { position: V3; rotation?: V3; width: number; depth: number; lean?: number; children: ReactNode }) {
  const rise = Math.sin(lean) * depth;
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <mesh geometry={wedge(width - 0.1, depth * Math.cos(lean), rise)} material={material('walnut', '#8d6d51')} castShadow receiveShadow />
      <group position={[0, rise / 2 + 0.17, 0]} rotation={[lean, 0, 0]}>
        <Block mat="walnut" tint="#a98460" size={[width, 0.16, depth]} position={[0, -0.08, 0]} bevel={0.05} />
        <Block mat="brass" size={[width - 0.2, 0.02, depth - 0.2]} position={[0, 0, 0]} bevel={0.01} cast={false} />
        <Block mat="blackSteel" tint="#1f262c" size={[width - 0.3, 0.03, depth - 0.3]} position={[0, 0.004, 0]} bevel={0.01} cast={false} />
        {children}
      </group>
    </group>
  );
}

/** A number wheel in a brass housing. Drag it up or down, or press its upper or lower half. Faces +z. */
export function Thumbwheel({ position, rotation, value, min = 0, max = 40, tone, disabled = false, onChange }: {
  position: V3;
  rotation?: V3;
  /** null shows a question mark. */
  value: number | null;
  min?: number;
  max?: number;
  tone?: 'good' | 'bad';
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const root = useRef<THREE.Group>(null);
  const drum = useRef<THREE.Group>(null);
  const roll = useRef(0);
  const { hot, handlers } = useHot(!disabled, 'ns-resize');
  const start = useBenchDrag(!disabled);
  const spin = useSpring((value ?? 0) * 0.52, 420, 30);
  useFrame(() => {
    drum.current!.rotation.x = -spin.current - roll.current;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld), g.getWorldPosition(new THREE.Vector3()));
    const y0 = g.worldToLocal(e.point.clone()).y;
    const from = value ?? min;
    let sent = from;
    let moved = false;
    start(e, {
      plane,
      move(p) {
        const dy = g.worldToLocal(p.clone()).y - y0;
        if (Math.abs(dy) > 0.12) moved = true;
        const next = THREE.MathUtils.clamp(from + Math.round(dy / 0.17), min, max);
        if (moved && next !== sent) {
          sent = next;
          sfx('tick', { gain: 0.6 });
          onChange(next);
        }
      },
      finish(commit) {
        if (!commit || moved) return;
        sfx('tick', { gain: 0.7 });
        onChange(THREE.MathUtils.clamp(from + (y0 >= 0 ? 1 : -1), min, max));
      },
    });
  };
  const ink = tone === 'good' ? '#2f6b2a' : tone === 'bad' ? '#a3301f' : '#20140a';
  return (
    <group ref={root} position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="brass" size={[1.0, 1.1, 0.3]} position={[0, 0, -0.16]} bevel={0.06} />
      <group ref={drum} position={[0, 0, -0.12]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={material('ceramic', '#f1e9d8')}>
          <cylinderGeometry args={[0.36, 0.36, 0.64, 24]} />
        </mesh>
        {Array.from({ length: 12 }, (_, i) => (
          <mesh key={i} position={[0.36, Math.sin((i / 12) * Math.PI * 2) * 0.34, Math.cos((i / 12) * Math.PI * 2) * 0.34]} material={material('steel')}>
            <boxGeometry args={[0.07, 0.06, 0.06]} />
          </mesh>
        ))}
      </group>
      <Block mat="paper" tint={hot ? '#fff4d6' : '#f1e6cc'} size={[0.58, 0.5, 0.03]} position={[0, 0, 0.25]} bevel={0.02} cast={false} />
      <Engraving text={value === null ? '?' : String(value)} height={0.46} weight={750} color={ink} position={[0, 0, 0.27]} />
      {[1, -1].map((s) => (
        <mesh key={s} position={[0, s * 0.41, 0.01]} rotation={[0, 0, s > 0 ? 0 : Math.PI]}>
          <circleGeometry args={[0.12, 3, Math.PI / 6]} />
          <meshBasicMaterial color={hot ? '#fff0c8' : '#4a3414'} toneMapped={false} />
        </mesh>
      ))}
      <mesh visible={false} position={[0, 0, 0.2]} {...handlers} onPointerDown={disabled ? undefined : down}>
        <boxGeometry args={[1.05, 1.2, 0.5]} />
      </mesh>
    </group>
  );
}

/** A brass name plate with two screws, standing on its edge or lying flat. */
export function Plate({ position, rotation, text, height = 0.28, tint, ink = '#241606', pad = 0.34 }: { position: V3; rotation?: V3; text: string; height?: number; tint?: string; ink?: string; pad?: number }) {
  const rows = text.split('\n');
  const w = Math.max(...rows.map((r) => textWidth(r, height))) + pad;
  const h = height * rows.length + 0.16;
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="brass" tint={tint} size={[w, h, 0.05]} bevel={0.02} />
      <Engraving text={text} height={height} color={ink} weight={650} position={[0, 0, 0.028]} />
    </group>
  );
}

/** A dark enamel tag with an amber reading. For numbers that have to be read against pale stone. */
export function Tag({ position, rotation = [-0.62, 0, 0], text, height = 0.35, bad = false }: { position: V3; rotation?: V3; text: string; height?: number; bad?: boolean }) {
  return (
    <group position={[...position]} rotation={[...rotation]}>
      <Block mat="rubber" tint={bad ? '#7c2a20' : '#17212b'} size={[textWidth(text, height) + 0.16, height + 0.08, 0.05]} bevel={0.03} cast={false} />
      <Engraving text={text} height={height} weight={700} color="#ffe2a8" glow position={[0, 0, 0.03]} />
    </group>
  );
}

/** A lever for a leaning console. Seen from this steep, a click on its ball reads as a small drag and gets lost, so the ball answers for itself. */
export function Lever({ position, on, length = 1, disabled = false, onThrow }: { position: V3; on: boolean; length?: number; disabled?: boolean; onThrow: () => void }) {
  const { handlers } = useHot(!disabled, 'grab');
  return (
    <ThrowLever position={position} on={on} length={length} disabled={disabled} onThrow={onThrow}>
      <mesh visible={false} position={[Math.sin(on ? 0.72 : -0.72) * length * 0.9, 0.22 + Math.cos(0.72) * length * 0.9, 0]} {...handlers} onPointerDown={disabled ? undefined : (e) => (e.stopPropagation(), sfx('relay'), onThrow())}>
        {/* wide enough to lie in front of the lever's own grab box */}
        <sphereGeometry args={[length * 0.36, 12, 8]} />
      </mesh>
    </ThrowLever>
  );
}
