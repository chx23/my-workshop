import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { lamp } from '../../../platform/exhibits/forge.tsx';
import { useHot } from '../../../platform/three/kit/controls.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { codeFont, Painting, uiFont } from '../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { show } from '../engine/knapsack.ts';
import { textOfBits } from '../engine/message.ts';
import { PROBE_NAME, PROBES, queue, type LockState, type Probe } from '../model.ts';
import { STEP } from './Balance.tsx';
import { WALL } from './layout.ts';
import { BitPlate, girth, Mover, TOP, Weight, type Metal, type PanSpots } from './parts.tsx';

/** What stands at the same spot on both sides of the wall: a rack, a counter with the letter, loose numbers. */

export const SCALES = [-0.2, 0, 0.3] as const;
export const RACK = { x: -6.35, pitch: 1.36, rail: 6.2, z: WALL + 0.62 } as const;
export const hookAt = (i: number, n = 4) => RACK.x + (i - (n - 1) / 2) * RACK.pitch;
/** Four round weights on one round pan: two in front, two on the step behind them, so all four can be read. */
const SEATS = [[-0.56, STEP, -0.5], [0.56, STEP, -0.5], [-0.56, 0, 0.58], [0.56, 0, 0.58]] as const;
/** While a weight is only being tried, it stands in front of the others. */
export const seat = (pan: THREE.Vector3, i: number, out: THREE.Vector3) => out.set(pan.x + SEATS[i][0], pan.y + SEATS[i][1], pan.z + SEATS[i][2]);
export const overPan = (pan: THREE.Vector3) => (p: THREE.Vector3) => Math.abs(p.x - pan.x) < 1.9 && p.y > pan.y - 1.6 && p.y < pan.y + 2.8;

/** Hooks on the wall with a plate under each. The weights themselves are carried about by `RackWeight`. */
export function Rack({ sign, bits, next = null, live, onFlip }: { sign: string; bits: readonly (number | null)[]; next?: number | null; live: boolean; onFlip?: (i: number) => void }) {
  const wide = RACK.pitch * 4 + 0.3;
  return (
    <group>
      <Block mat="walnut" tint="#9b7a5e" size={[wide + 0.5, 0.56, 0.16]} position={[RACK.x, RACK.rail + 0.06, WALL + 0.16]} bevel={0.05} />
      <mesh rotation={[0, 0, Math.PI / 2]} position={[RACK.x, RACK.rail, RACK.z]} material={material('brass')} castShadow>
        <cylinderGeometry args={[0.065, 0.065, wide, 20]} />
      </mesh>
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[0.16, 0.24, 0.66]} position={[RACK.x + (s * wide) / 2, RACK.rail, WALL + 0.4]} bevel={0.04} />
      ))}
      {bits.map((b, i) => (
        <group key={i}>
          <mesh position={[hookAt(i), RACK.rail - 0.1, RACK.z]} rotation={[0, Math.PI / 2, 0]} material={material('steel')}>
            <torusGeometry args={[0.13, 0.03, 10, 24]} />
          </mesh>
          <BitPlate position={[hookAt(i), 3.72, WALL + 0.36]} bit={b} live={live && Boolean(onFlip) && (next === null || next === i)} onPress={() => onFlip?.(i)} />
          {next === i ? (
            <mesh position={[hookAt(i), 3.1, WALL + 0.4]} rotation={[0, 0, Math.PI]}>
              <coneGeometry args={[0.16, 0.24, 4]} />
              <meshBasicMaterial color="#ffce4d" toneMapped={false} />
            </mesh>
          ) : null}
        </group>
      ))}
      <group position={[RACK.x, 2.3, WALL + 0.2]}>
        <Block mat="brass" size={[5.3, 0.74, 0.1]} bevel={0.03} />
        <Block mat="enamel" tint="#152421" size={[5.14, 0.58, 0.1]} position={[0, 0, 0.02]} bevel={0.02} cast={false} />
        {sign ? <Engraving text={sign} height={0.42} weight={600} color="#f3e6c8" position={[0, 0, 0.08]} /> : null}
      </group>
    </group>
  );
}

/** One weight: at its hook, or where `where` says. */
export function RackWeight({ index, value, metal, where, live, pans, mute, onTap, onDrop }: {
  index: number;
  value: number;
  metal: Metal;
  /** `null`: on its hook. */
  where: () => 'left' | 'right' | null;
  live: boolean;
  pans: PanSpots;
  mute?: boolean;
  onTap?: () => void;
  onDrop?: (onPan: boolean) => void;
}) {
  const r = girth(value);
  return (
    <Mover
      live={live}
      size={[Math.max(r * 1.05, 0.44), TOP * r]}
      onTap={onTap}
      onDrop={onDrop}
      reach={(p) => overPan(pans.current.left)(p)}
      goal={(out) => {
        const at = where();
        if (at) seat(pans.current[at], index, out);
        else out.set(hookAt(index), RACK.rail - 0.06 - TOP * r, RACK.z);
      }}
    >
      {(hot) => <Weight value={value} metal={metal} hot={hot} mute={mute} />}
    </Mover>
  );
}

/** The sloping counter between the player and the room. Its children lie on the slope. */
export const LEAN = 0.26;
/** Paper and plates on it stand up a little more, so they face the eye. */
export const UP = -Math.PI / 2 + 0.72;
export function Counter({ warm, children }: { warm: boolean; children: ReactNode }) {
  return (
    <group position={[1.5, 0.7, 4.75]} rotation={[LEAN, 0, 0]}>
      <Block mat={warm ? 'walnut' : 'granite'} tint={warm ? '#b08c6c' : undefined} size={[15.4, 0.3, 3.1]} position={[0, -0.16, 0]} bevel={0.08} />
      {warm ? <Block mat="felt" tint="#23392f" size={[14.6, 0.04, 2.5]} position={[0, 0.0, 0]} bevel={0.02} cast={false} /> : null}
      <Block mat={warm ? 'walnut' : 'ceramic'} tint={warm ? '#7a5f49' : '#1d3b3a'} size={[15.0, 2.4, 0.3]} position={[0, -1.4, -1.2]} rotation={[-LEAN, 0, 0]} />
      <Block mat="brass" size={[15.4, 0.1, 0.12]} position={[0, 0.02, -1.5]} bevel={0.03} />
      <group position={[-1.5, 0, 0]}>{children}</group>
    </group>
  );
}

const DONE = lamp('#58e39a', 1.2), WAIT = lamp('#3a2a14', 0.3);
/** Three plates on a post, one for each place of the second act. The lamp says which have been seen. */
export function Signpost({ state: s, live, onGo }: { state: LockState; live: boolean; onGo: (p: Probe) => void }) {
  return (
    <group position={[8.4, 0, 1.9]} rotation={[0, -0.12, 0]}>
      <mesh position={[0, 1.1, -0.12]} material={material('blackSteel')} castShadow><cylinderGeometry args={[0.07, 0.09, 2.5, 16]} /></mesh>
      <mesh position={[0, 0.05, -0.12]} material={material('brass')} castShadow><cylinderGeometry args={[0.4, 0.5, 0.12, 32]} /></mesh>
      {PROBES.map((p, i) => <Plate key={p} at={2.12 - i * 0.6} text={PROBE_NAME[p]} here={s.probe === p} done={s.shown[p]} live={live && s.probe !== p} onPress={() => onGo(p)} />)}
    </group>
  );
}
function Plate({ at, text, here, done, live, onPress }: { at: number; text: string; here: boolean; done: boolean; live: boolean; onPress: () => void }) {
  const { hot, handlers } = useHot(live);
  return (
    <group position={[0, at, 0]} {...handlers} onClick={live ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPress())) : undefined}>
      <Block mat="brass" size={[3.16, 0.54, 0.08]} bevel={0.03} />
      <Block mat="enamel" tint={here ? '#d99a2b' : hot ? '#34685c' : '#1f3f38'} size={[3.04, 0.43, 0.08]} position={[0, 0, 0.03]} bevel={0.02} cast={false} />
      <Engraving text={text} height={0.29} weight={700} color={here ? '#2a1703' : '#f4e8cb'} position={[0.16, 0, 0.08]} />
      <mesh position={[-1.32, 0, 0.08]} material={done ? DONE : WAIT}><sphereGeometry args={[0.095, 18, 12]} /></mesh>
    </group>
  );
}

/** The keys at the right end, turned towards whoever stands in the middle. */
export function Keys({ children }: { children: ReactNode }) {
  return <group position={[5.9, 0.5, 0.05]} rotation={[0.5, 0, 0]}>{children}</group>;
}

const TITLE = '第一二三四五六组关的字节示例消息0123456789';
/** The letter: the message in fours, and under each four what became of it. Outside bits come first, inside numbers. */
export function Letter({ state: s, inside }: { state: LockState; inside: boolean }) {
  const groups = queue(s), now = inside ? s.opened.length : s.sent.length;
  const text = s.text, kept = !text && show(s.bits) === show(Array.from({ length: 8 }, (_, i) => (s.byte.pattern >> (7 - i)) & 1));
  const title = text ? `消息 ${text}` : kept ? (s.byte.own ? '第一关的字节' : '示例字节') : '消息';
  const W = 6.8, H = 1.44;
  return (
    <group position={[-2.15, 0.52, 0.12]} rotation={[UP, 0, 0]}>
      <Block mat="walnut" tint="#7a5f49" size={[W + 0.2, H + 0.16, 0.08]} position={[0, 0, -0.05]} bevel={0.04} />
      <Painting
        width={W}
        height={H}
        px={190}
        text={`${TITLE}${title}${s.opened.map((g) => textOfBits(g)).join('')}`}
        deps={[s.bits, s.sent, s.opened, now, inside, title]}
        draw={(c, w, h) => {
          c.fillStyle = '#cdc1a4';
          c.fillRect(0, 0, w, h);
          c.strokeStyle = 'rgba(120,90,50,0.28)';
          c.lineWidth = 2;
          for (let y = h * 0.42; y < h; y += h * 0.29) {
            c.beginPath();
            c.moveTo(w * 0.02, y);
            c.lineTo(w * 0.98, y);
            c.stroke();
          }
          c.fillStyle = '#5b4526';
          c.textBaseline = 'middle';
          c.textAlign = 'left';
          c.font = uiFont(h * 0.17, 600);
          c.fillText(title, w * 0.025, h * 0.14);
          const x0 = w * 0.24, col = Math.min((w - x0) / groups.length, w * 0.26);
          c.textAlign = 'center';
          groups.forEach((g, i) => {
            const x = x0 + col * (i + 0.5), total = s.sent[i], bits = s.opened[i];
            if (i === now) {
              c.fillStyle = 'rgba(222,160,50,0.32)';
              c.fillRect(x - col * 0.47, h * 0.03, col * 0.94, h * 0.94);
            }
            const top = inside ? String(total ?? '') : show(g), low = inside ? bits && show(bits) : total === undefined ? null : String(total);
            c.fillStyle = '#23180c';
            c.font = codeFont(h * 0.29, 700);
            c.fillText(top, x, h * 0.3);
            if (low) {
              c.fillStyle = '#a52a18';
              c.font = codeFont(h * 0.34, 700);
              c.fillText(low, x, h * 0.74);
            }
          });
          c.textAlign = 'left';
          c.fillStyle = '#7a6340';
          c.font = uiFont(h * 0.14, 500);
          c.fillText(inside ? '投进来的数' : '每四位一组', w * 0.025, h * 0.4);
          c.fillText(inside ? '打开以后' : '称出的总重', w * 0.025, h * 0.76);
        }}
      />
    </group>
  );
}

/** A smaller sheet for figures and lists. */
export function Slip({ draw, deps, text, at = -4.05, width: W = 3.5 }: { draw: (c: CanvasRenderingContext2D, w: number, h: number) => void; deps: readonly unknown[]; text: string; at?: number; width?: number }) {
  const H = 1.62;
  return (
    <group position={[at, 0.6, 0.02]} rotation={[UP, 0, 0]}>
      <Block mat="walnut" tint="#7a5f49" size={[W + 0.18, H + 0.16, 0.08]} position={[0, 0, -0.05]} bevel={0.04} />
      <Painting width={W} height={H} px={220} text={text} deps={deps} draw={(c, w, h) => {
        c.fillStyle = '#cdc1a4';
        c.fillRect(0, 0, w, h);
        c.textBaseline = 'middle';
        c.textAlign = 'left';
        draw(c, w, h);
      }} />
    </group>
  );
}

/* ---------------- numbers on their way ---------------- */

const FACE = new THREE.CylinderGeometry(0.44, 0.44, 0.1, 48).rotateX(Math.PI / 2);
const RIM = new THREE.TorusGeometry(0.42, 0.045, 10, 48);
/** A number that can be handed over: struck in brass, as big as a palm. */
export function Token({ value }: { value: number | string }) {
  return (
    <group>
      <mesh geometry={FACE} material={material('brass', '#dcb170')} castShadow />
      <mesh geometry={RIM} position={[0, 0, 0.05]} material={material('brass')} />
      <Engraving text={String(value)} height={0.46} weight={700} color="#2a1a06" position={[0, 0, 0.056]} />
    </group>
  );
}

/** Carries the newest number from the counter through the slot. It exists only while it flies. */
export function Courier({ values, from, to, seconds }: { values: readonly number[]; from: V3; to: THREE.Vector3; seconds: number }) {
  const [flying, setFlying] = useState<number | null>(null);
  const known = useRef(values.length), t = useRef(0), ref = useRef<THREE.Group>(null);
  const path = useMemo(() => {
    const a = new THREE.Vector3(...from), up = a.clone().lerp(to, 0.45).setY(Math.max(a.y, to.y) + 1.5).setZ(a.z - 1.6);
    return new THREE.CatmullRomCurve3([a, a.clone().add(new THREE.Vector3(0, 0.7, -0.1)), up, to.clone().add(new THREE.Vector3(0, 0.25, 0.9)), to]);
  }, [from, to]);
  useEffect(() => {
    if (values.length === known.current + 1 && !stageBridge.motionReduced()) {
      t.current = 0;
      setFlying(values[values.length - 1]);
    }
    known.current = values.length;
  }, [values]);
  useFrame((_, dt) => {
    if (flying === null) return;
    const before = t.current;
    t.current += Math.min(dt, 0.05) / (seconds * 0.55);
    const u = Math.min(1, t.current), e = u * u * (3 - 2 * u);
    ref.current!.position.copy(path.getPoint(e));
    ref.current!.rotation.y = Math.sin(e * Math.PI) * 2.2;
    ref.current!.scale.setScalar(e > 0.93 ? Math.max(0.01, (1 - e) / 0.07) : 1);
    if (before < 0.9 && t.current >= 0.9) sfx('relay', { pitch: 1.3 });
    if (u >= 1) setFlying(null);
  });
  return flying === null ? null : (
    <group ref={ref} position={[...from]}>
      <Token value={flying} />
    </group>
  );
}
