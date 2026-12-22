import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { CANVAS_CODE, drawWithFonts } from '../../../../platform/three/canvasText.ts';
import { PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { TASK_TINTS } from '../parts.tsx';

const TAU = Math.PI * 2;
const DRUM = 0.42;
/** The reading line is tipped up towards the viewer. */
const TILT = 0.46;

let digits: THREE.Material | undefined;
/** Ivory drum with ten figures, one every 36 degrees. */
function drumFace(): THREE.Material {
  if (digits) return digits;
  const el = document.createElement('canvas');
  el.width = 128;
  el.height = 1280;
  const c = el.getContext('2d')!;
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const font = `700 104px ${CANVAS_CODE}`;
  drawWithFonts([font], '0123456789', () => {
    c.fillStyle = '#efe5cd';
    c.fillRect(0, 0, 128, 1280);
    c.fillStyle = '#1b1206';
    c.font = font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 0; i < 10; i += 1) c.fillText(String(i), 64, i * 128 + 70);
    c.fillStyle = 'rgba(60,40,20,0.35)';
    for (let i = 0; i < 10; i += 1) c.fillRect(0, i * 128, 128, 3);
  }, t);
  return (digits = new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0 }));
}
/** The cylinder lies along x; its texture runs round the rim, figures upright at the front. */
const drumGeometry = (() => {
  const g = new THREE.CylinderGeometry(DRUM, DRUM, 0.5, 60, 1, true);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getY(i), 1 - uv.getX(i));
  g.rotateZ(-Math.PI / 2);
  return g;
})();

function Drum({ x, digit, live, onDigit }: { x: number; digit: number; live: boolean; onDigit: (d: number) => void }) {
  const ref = useRef<THREE.Mesh>(null);
  const { hot, handlers } = useHot(live, 'ns-resize');
  const start = useBenchDrag(live);
  // the short way round from 9 to 0
  const turn = useRef(digit);
  const goal = useMemo(() => {
    let d = (digit - turn.current) % 10;
    if (d > 5) d -= 10;
    if (d < -5) d += 10;
    return (turn.current += d);
  }, [digit]);
  const a = useSpring(goal, 260, 22);
  useFrame(() => {
    ref.current!.rotation.x = DRUM_ZERO - (a.current / 10) * TAU;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = ref.current!.parent!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), e.point);
    const from = g.worldToLocal(e.point.clone()).y;
    let sent = 0;
    start(e, {
      plane,
      move(p) {
        const n = Math.round((g.worldToLocal(p.clone()).y - from) / 0.24);
        if (n === sent) return;
        sent = n;
        sfx('tick', { gain: 0.6 });
        onDigit((((digit + n) % 10) + 10) % 10);
      },
      finish(commit) {
        // a plain click rolls one figure: the upper half up, the lower half down
        if (commit && sent === 0) {
          sfx('tick', { gain: 0.6 });
          onDigit((digit + (from >= 0 ? 1 : 9)) % 10);
        } else if (!commit) onDigit(digit);
      },
    });
  };
  return (
    <group position={[x, 0, 0]}>
      <mesh ref={ref} geometry={drumGeometry} material={drumFace()} castShadow {...handlers} onPointerDown={live ? down : undefined} />
      {[-1, 1].map((s) => (
        <mesh key={s} material={material('brass', hot ? '#f0c983' : undefined)} position={[s * 0.27, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[DRUM + 0.04, DRUM + 0.04, 0.03, 40]} />
        </mesh>
      ))}
    </group>
  );
}
const DRUM_ZERO = -TAU / 20 - TILT;

/** A counter with rolling figures. `value` is null while nothing sensible has been set. */
export function Counter({ position, places, value, live, onValue }: { position: V3; places: number; value: number | null; live: boolean; onValue: (v: number) => void }) {
  const v = Math.min(10 ** places - 1, Math.max(0, Math.round(value ?? 0)));
  return (
    <group position={[...position]}>
      <Block mat="walnut" tint="#8a6b50" size={[places * 0.6 + 0.5, 0.36, 1.1]} position={[0, -0.36, 0]} bevel={0.06} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[0.1, 0.82, 0.9]} position={[s * (places * 0.3 + 0.1), 0, 0]} bevel={0.04} />
      ))}
      <mesh material={material('steel')} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.07, 0.07, places * 0.6 + 0.4, 20]} />
      </mesh>
      {Array.from({ length: places }, (_, i) => {
        const unit = 10 ** (places - 1 - i);
        const d = Math.floor(v / unit) % 10;
        return <Drum key={i} x={(i - (places - 1) / 2) * 0.6} digit={d} live={live} onDigit={(n) => onValue(v + (n - d) * unit)} />;
      })}
      {/* two shutters leave only the current figure in view */}
      {[TILT + 0.68, TILT - 0.68].map((a) => (
        <Block key={a} mat="walnut" tint="#a07d5e" size={[places * 0.6 + 0.12, 0.3, 0.05]} position={[0, Math.sin(a) * (DRUM + 0.05), Math.cos(a) * (DRUM + 0.05)]} rotation={[-a, 0, 0]} bevel={0.02} />
      ))}
    </group>
  );
}

export interface Tile {
  readonly id: string;
  readonly text: string;
  readonly tone: 'plain' | 'right' | 'wrong';
}

function AnswerTile({ x, width, tile, chosen, live, onPick }: { x: number; width: number; tile: Tile; chosen: boolean; live: boolean; onPick: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live);
  const up = useSpring(chosen ? 1 : hot ? 0.4 : 0, 260, 18);
  useFrame(() => {
    ref.current!.position.set(x, 0.12 * up.current, 0.1 * up.current);
  });
  const face = tile.tone === 'right' ? '#8fc79a' : tile.tone === 'wrong' ? '#d88a74' : chosen ? '#efcf8c' : '#e6dbc0';
  return (
    <group ref={ref} {...handlers} onClick={live ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPick())) : undefined}>
      <Block mat="brass" size={[width, 0.92, 0.12]} bevel={0.05} />
      <Block mat="ceramic" tint={face} size={[width - 0.12, 0.8, 0.12]} position={[0, 0, 0.02]} bevel={0.04} cast={false} />
      <Engraving text={tile.text} mono weight={700} height={0.5} color="#1b1206" position={[0, 0, 0.085]} />
    </group>
  );
}

/** The table edge where the player answers. What stands on it depends on the question. */
export function Console({ position, width, children }: { position: V3; width: number; children: React.ReactNode }) {
  return (
    <group position={[...position]}>
      <Block mat="walnut" tint="#a5866a" size={[width, 0.24, 1.3]} position={[0, -0.12, 0]} bevel={0.05} />
      <Block mat="brass" size={[width, 0.05, 0.06]} position={[0, 0.02, 0.62]} cast={false} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="iron" size={[0.26, 0.6, 0.9]} position={[s * (width / 2 - 0.6), -0.4, 0]} />
      ))}
      {children}
    </group>
  );
}

export function Tiles({ tiles, value, live, onPick, width = 1.86 }: { tiles: readonly Tile[]; value: string | null; live: boolean; onPick: (id: string) => void; width?: number }) {
  return (
    <group position={[0, 0.52, 0]} rotation={[-0.34, 0, 0]}>
      <Block mat="blackSteel" size={[tiles.length * (width + 0.1) + 0.2, 0.1, 0.34]} position={[0, -0.5, 0.05]} />
      {tiles.map((t, i) => (
        <AnswerTile key={t.id} x={(i - (tiles.length - 1) / 2) * (width + 0.1)} width={width} tile={t} chosen={t.id === value} live={live} onPick={() => onPick(t.id)} />
      ))}
    </group>
  );
}

/** Step the time slice without dragging. */
export function SliceKeys({ quantum, min, max, step, live, ok, line, onChange }: { quantum: number; min: number; max: number; step: number; live: boolean; ok: boolean; line: string; onChange: (q: number) => void }) {
  return (
    <group>
      <GlassDisplay position={[0, 0.52, 0]} rotation={[-0.34, 0, 0]} width={4.3} height={0.86} lines={[{ text: `时间片 ${quantum} 毫秒`, size: 0.46, color: ok ? '#86e2a6' : '#ffc46a' }, { text: line, size: 0.36, color: '#cbb892' }]} />
      {[-1, 1].map((s) => {
        const next = quantum + s * step;
        const can = next >= min && next <= max;
        return (
          <PushButton key={s} position={[s * 2.85, 0, 0.05]} radius={0.36} color={TASK_TINTS[0]} disabled={!live || !can} onPress={() => onChange(next)}>
            <Engraving text={s < 0 ? '−' : '+'} mono weight={700} height={0.62} color="#1b1206" position={[0, 0.3, 0]} rotation={[-Math.PI / 2, 0, 0]} />
          </PushButton>
        );
      })}
    </group>
  );
}
