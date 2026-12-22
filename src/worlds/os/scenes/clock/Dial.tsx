import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Painting, codeFont } from '../../../../platform/three/kit/Painting.tsx';
import { rng } from '../../../../platform/three/textures.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { TUNE } from '../../levels/O03.runtime.ts';
import { BAD_LIGHT, taskLight } from '../parts.tsx';
import { angleOf, type DialView, type Sector } from './clockMath.ts';
import { DIAL_AT, QUANTUM_ARC, R_FIGURES, R_IN, R_OUT, R_QUANTUM } from './layout.ts';

const TAU = Math.PI * 2;

/** Where the hand is. Written by the room, read by everything that follows the clock. */
export interface Now {
  /** Index into the sectors. */
  at: number;
  /** 0…1 inside that sector. */
  f: number;
}

let glass: THREE.Material | undefined;
/** Hand-blown glass: bubbles and streaks, brighter in the middle where the pane is thinnest. */
function stainedGlass(): THREE.Material {
  if (glass) return glass;
  const el = document.createElement('canvas');
  el.width = el.height = 512;
  const c = el.getContext('2d')!;
  const r = rng(8);
  const g = c.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#8f8f8f');
  g.addColorStop(0.5, '#ffffff');
  g.addColorStop(1, '#a2a2a2');
  c.fillStyle = g;
  c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i += 1) {
    const x = r() * 512, y = r() * 512, s = 14 + r() * 70;
    const b = c.createRadialGradient(x, y, 0, x, y, s);
    const v = r() < 0.55 ? '255,255,255' : '40,40,40';
    b.addColorStop(0, `rgba(${v},${0.05 + r() * 0.1})`);
    b.addColorStop(1, `rgba(${v},0)`);
    c.fillStyle = b;
    c.fillRect(x - s, y - s, s * 2, s * 2);
  }
  for (let i = 0; i < 90; i += 1) {
    c.fillStyle = `rgba(255,255,255,${0.12 + r() * 0.2})`;
    c.beginPath();
    c.arc(r() * 512, r() * 512, 1 + r() * 2.2, 0, TAU);
    c.fill();
  }
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (glass = new THREE.MeshBasicMaterial({ map: t, vertexColors: true, toneMapped: false, side: THREE.DoubleSide }));
}

/** The whole timeline as one ring of coloured glass: hundreds of panes, one draw call. */
function pane(sectors: readonly Sector[], hue: (pid: string | null) => number) {
  const pos: number[] = [], col: number[] = [], uv: number[] = [];
  const at: { from: number; to: number }[] = [];
  const c = new THREE.Color();
  for (const { seg, a0, a1 } of sectors) {
    c.set(seg.kind === 'switch' ? '#ff4a36' : seg.kind === 'idle' ? '#39424d' : taskLight(hue(seg.pid)));
    // a dark lead line in front of each run keeps two runs of one colour apart
    const lead = seg.kind === 'run' && a1 - a0 > 0.03 ? 0.009 : 0;
    const from = pos.length;
    const n = Math.max(1, Math.ceil((a1 - a0) / 0.05));
    for (let j = 0; j < n; j += 1) {
      const t0 = a0 + lead + ((a1 - a0 - lead) * j) / n, t1 = a0 + lead + ((a1 - a0 - lead) * (j + 1)) / n;
      for (const [r, t] of [[R_IN, t0], [R_OUT, t0], [R_OUT, t1], [R_IN, t0], [R_OUT, t1], [R_IN, t1]]) {
        pos.push(r * Math.sin(t), r * Math.cos(t), 0);
        col.push(c.r, c.g, c.b);
        uv.push(t * 0.8, r === R_IN ? 0 : 1);
      }
    }
    at.push({ from, to: pos.length });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col.slice(), 3));
  return { geometry: g, base: new Float32Array(col), at };
}

const ring = (inner: number, outer: number, from: number, to: number) => new THREE.RingGeometry(inner, outer, 96, 1, Math.PI / 2 - to, to - from);
const railGeometry = ring(R_QUANTUM - 0.1, R_QUANTUM + 0.1, -QUANTUM_ARC, QUANTUM_ARC);
const bolts = Array.from({ length: 24 }, (_, i) => (i / 24) * TAU + TAU / 48);

export function Dial({ view, sectors, hue, now, open, tuning, live, quantum, counted, onQuantum }: {
  view: DialView;
  sectors: readonly Sector[];
  hue: (pid: string | null) => number;
  now: MutableRefObject<Now>;
  /** Whether the part ahead of the hand may already be seen. */
  open: boolean;
  tuning: boolean;
  live: boolean;
  quantum: number;
  /** Number the slices once the player has said how many there are. */
  counted: boolean;
  onQuantum: (q: number) => void;
}) {
  const art = useMemo(() => pane(sectors, hue), [sectors, hue]);
  useEffect(() => () => art.geometry.dispose(), [art]);
  const hand = useRef<THREE.Group>(null);
  const tip = useRef<THREE.MeshBasicMaterial>(null);
  const seen = useRef({ art: null as object | null, at: -1, open: false });
  const tints = useMemo(() => sectors.map(({ seg }) => new THREE.Color(seg.kind === 'switch' ? BAD_LIGHT : seg.kind === 'idle' ? '#39424d' : taskLight(hue(seg.pid)))), [sectors, hue]);

  useFrame(() => {
    const { at, f } = now.current;
    const s = sectors[at];
    if (!s) return;
    hand.current!.rotation.z = -(s.a0 + f * (s.a1 - s.a0));
    const old = seen.current;
    if (old.art === art && old.at === at && old.open === open) return;
    const attr = art.geometry.getAttribute('color') as THREE.BufferAttribute;
    const a = attr.array as Float32Array;
    const paint = (i: number) => {
      const k = i === at ? 1.25 : i < at ? 0.72 : open ? 0.5 : 0.1;
      for (let v = art.at[i].from; v < art.at[i].to; v += 1) a[v] = art.base[v] * k;
    };
    if (old.art === art && old.open === open && at > old.at) for (let i = Math.max(0, old.at); i <= at; i += 1) paint(i);
    else for (let i = 0; i < sectors.length; i += 1) paint(i);
    attr.needsUpdate = true;
    seen.current = { art, at, open };
    tip.current!.color.copy(tints[at]).multiplyScalar(1.5);
  });

  const runs = useMemo(() => sectors.filter((s) => s.seg.kind === 'run'), [sectors]);
  return (
    <group position={[...DIAL_AT]}>
      {/* the wall opening, an iron frame, and daylight on the milk glass inside the ring */}
      <mesh material={material('iron', '#343a43')} position={[0, 0, -0.3]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[4.02, 4.14, 0.46, 96]} />
      </mesh>
      <mesh material={material('brass', '#9a7a40')} position={[0, 0, -0.07]}>
        <torusGeometry args={[4.03, 0.05, 12, 120]} />
      </mesh>
      <Painting
        lit
        width={R_IN * 2}
        height={R_IN * 2}
        px={200}
        transparent
        position={[0, 0, 0.0]}
        deps={[view.lap]}
        text={view.lap}
        draw={(c, w) => {
          const m = w / 2;
          const g = c.createRadialGradient(m, m * 0.8, 0, m, m, m);
          g.addColorStop(0, '#fff3d6');
          g.addColorStop(0.55, '#f0d9a8');
          g.addColorStop(1, '#a9895a');
          c.fillStyle = g;
          c.beginPath();
          c.arc(m, m, m - 1, 0, TAU);
          c.fill();
          // wrought tracery: twelve petals between two hoops
          c.strokeStyle = '#2b2117';
          c.lineWidth = w * 0.012;
          for (let i = 0; i < 12; i += 1) {
            const a = (i / 12) * TAU;
            c.beginPath();
            c.moveTo(m + Math.sin(a) * m * 0.4, m - Math.cos(a) * m * 0.4);
            c.lineTo(m + Math.sin(a) * m * 0.8, m - Math.cos(a) * m * 0.8);
            c.stroke();
            c.beginPath();
            c.arc(m + Math.sin(a + TAU / 24) * m * 0.8, m - Math.cos(a + TAU / 24) * m * 0.8, m * 0.207, a + TAU / 24 - Math.PI, a + TAU / 24);
            c.stroke();
          }
          c.beginPath();
          c.arc(m, m, m * 0.4, 0, TAU);
          c.stroke();
        }}
      />
      <Engraving text={view.lap} height={0.42} weight={700} color="#2a1c0c" position={[0, -0.98, 0.02]} />
      <mesh geometry={art.geometry} material={stainedGlass()} position={[0, 0, 0.01]} />
      {counted ? runs.map((s, i) => {
        const a = (s.a0 + s.a1) / 2;
        return <Engraving key={i} text={String(i + 1)} mono weight={700} height={0.4} color="#1d1206" position={[Math.sin(a) * 2.2, Math.cos(a) * 2.2, 0.03]} />;
      }) : null}
      <Figures view={view} sectors={sectors} />
      {[R_IN, R_OUT + 0.02].map((r) => (
        <mesh key={r} material={material('blackSteel')} position={[0, 0, 0.04]} castShadow>
          <torusGeometry args={[r, 0.055, 12, 120]} />
        </mesh>
      ))}
      <mesh material={material('brass')} position={[0, 0, 0.02]} castShadow>
        <torusGeometry args={[R_FIGURES + 0.03, 0.08, 14, 120]} />
      </mesh>
      {bolts.map((a) => (
        <mesh key={a} material={material('steel')} position={[Math.sin(a) * (R_FIGURES + 0.03), Math.cos(a) * (R_FIGURES + 0.03), 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 0.04, 6]} />
        </mesh>
      ))}
      <QuantumRing quantum={quantum} shown={tuning} live={live && tuning} onChange={onQuantum} />
      <group ref={hand} position={[0, 0, 0.16]}>
        <mesh material={material('blackSteel')} position={[0, 1.02, 0]} castShadow>
          <boxGeometry args={[0.07, 3.05, 0.05]} />
        </mesh>
        <mesh position={[0, R_OUT - 0.02, 0.03]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[0.17, 0.17, 0.06]} />
          <meshBasicMaterial ref={tip} toneMapped={false} />
        </mesh>
        <mesh material={material('brass')} position={[0, -0.6, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.17, 0.17, 0.07, 28]} />
        </mesh>
        <mesh material={material('brass')} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.2, 0.24, 0.16, 32]} />
        </mesh>
      </group>
    </group>
  );
}

/** Ivory enamel ring with the times. It follows the drawn sectors, so a figure sits where that moment is. */
function Figures({ view, sectors }: { view: DialView; sectors: readonly Sector[] }) {
  const [step, per, unit] = view.mark;
  const n = Math.ceil(view.window / step);
  const size = R_FIGURES * 2;
  return (
    <Painting
      width={size}
      height={size}
      px={220}
      transparent
      position={[0, 0, 0.005]}
      text={`0123456789${unit}`}
      deps={[view.window, step, unit]}
      draw={(c, w) => {
        const m = w / 2, k = w / size;
        c.fillStyle = '#e9dcbd';
        c.beginPath();
        c.arc(m, m, m, 0, TAU);
        c.arc(m, m, R_OUT * k, 0, TAU, true);
        c.fill();
        c.fillStyle = '#23180c';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        for (let i = 0; i < n * 5; i += 1) {
          const a = angleOf(sectors, Math.min(view.window - 1e-6, (i * step) / 5));
          if ((i * step) / 5 >= view.window) break;
          const big = i % 5 === 0;
          c.save();
          c.translate(m, m);
          c.rotate(a);
          c.fillRect(-k * (big ? 0.018 : 0.008), -(R_OUT + (big ? 0.12 : 0.09)) * k, k * (big ? 0.036 : 0.016), k * 0.12);
          c.restore();
          if (!big) continue;
          c.font = codeFont(k * 0.27, 700);
          // figures follow the ring; those in the lower half are turned to stay upright
          const low = Math.cos(a) < -0.05;
          c.save();
          c.translate(m + Math.sin(a) * (R_OUT + 0.28) * k, m - Math.cos(a) * (R_OUT + 0.28) * k);
          c.rotate(low ? a + Math.PI : a);
          c.fillText(String((i / 5) * (step / per)), 0, k * 0.01);
          c.restore();
        }
      }}
    />
  );
}

/** Drag the brass weight round the dial, or click the rail, to set the time slice. */
function QuantumRing({ quantum, shown, live, onChange }: { quantum: number; shown: boolean; live: boolean; onChange: (q: number) => void }) {
  const root = useRef<THREE.Group>(null);
  const knob = useRef<THREE.Group>(null);
  const [held, setHeld] = useState(false);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live);
  const angle = useSpring((((quantum - TUNE.min) / (TUNE.max - TUNE.min)) * 2 - 1) * QUANTUM_ARC, held ? 700 : 170, held ? 46 : 19);
  const out = useSpring(shown ? 1 : 0, 90, 15);
  const fill = useMemo(() => new THREE.RingGeometry(R_QUANTUM - 0.05, R_QUANTUM + 0.05, 120, 1, 0, TAU), []);
  useEffect(() => () => fill.dispose(), [fill]);
  useLayoutEffect(() => {
    fill.setDrawRange(0, 0);
  }, [fill]);
  useFrame(() => {
    const a = angle.current;
    knob.current!.position.set(Math.sin(a) * R_QUANTUM, Math.cos(a) * R_QUANTUM, 0.1 + 0.1 * out.current);
    knob.current!.scale.setScalar(Math.max(0.001, out.current));
    // the lit part of the rail grows from the left end; ring quads run counter-clockwise from +x
    const n = Math.round(((a + QUANTUM_ARC) / TAU) * 120);
    fill.setDrawRange(0, Math.max(0, n) * 6 * (out.current > 0.5 ? 1 : 0));
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), g.getWorldPosition(new THREE.Vector3()));
    let last = quantum;
    setHeld(true);
    start(e, {
      plane,
      move(p) {
        const q = g.worldToLocal(p.clone());
        const f = THREE.MathUtils.clamp((Math.atan2(q.x, q.y) / QUANTUM_ARC + 1) / 2, 0, 1);
        const next = TUNE.min + Math.round((f * (TUNE.max - TUNE.min)) / TUNE.step) * TUNE.step;
        if (next === last) return;
        last = next;
        sfx('tick', { pitch: 0.8 + f * 0.6 });
        onChange(next);
      },
      finish(commit) {
        setHeld(false);
        if (!commit && last !== quantum) onChange(quantum);
      },
    });
  };
  return (
    <group ref={root} position={[0, 0, 0.12]}>
      <mesh geometry={railGeometry} material={material('blackSteel')} />
      <mesh geometry={fill} rotation={[0, Math.PI, Math.PI / 2 - QUANTUM_ARC]} position={[0, 0, 0.012]}>
        <meshBasicMaterial color="#e9b34e" toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={railGeometry} visible={false} position={[0, 0, 0.05]} scale={[1.04, 1.04, 1]} {...handlers} onPointerDown={live ? down : undefined} />
      {shown
        ? [5, 25, 50, 75, 100].map((q) => {
            const a = (((q - TUNE.min) / (TUNE.max - TUNE.min)) * 2 - 1) * QUANTUM_ARC;
            return <Engraving key={q} glow text={String(q)} mono weight={700} height={0.38} color={q === quantum ? '#ffd27a' : '#c9b996'} position={[Math.sin(a) * (R_QUANTUM + 0.42), Math.cos(a) * (R_QUANTUM + 0.34), 0]} />;
          })
        : null}
      <group ref={knob}>
        <mesh material={material('brass', hot || held ? '#f0c983' : undefined)} rotation={[Math.PI / 2, 0, 0]} castShadow {...handlers} onPointerDown={live ? down : undefined}>
          <cylinderGeometry args={[0.36, 0.4, 0.22, 40]} />
        </mesh>
        <mesh material={material('ceramic')} position={[0, 0, 0.115]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.29, 0.29, 0.02, 40]} />
        </mesh>
        {shown ? <Engraving text={String(quantum)} mono weight={700} height={0.42} color="#1d1206" position={[0, 0, 0.14]} /> : null}
      </group>
    </group>
  );
}
