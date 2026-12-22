import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Slider } from '../../../../platform/three/kit/handling.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { GROWTH, GROWTH_BY_ID, compactCount, maxNWithin, steps, type GrowthId } from '../../engine/growth.ts';
import { GROWTH_QUESTIONS, N_MAX, N_MIN, STEPS_PER_SECOND, asked, type GrowthAction, type GrowthState } from '../../levels/growthRuntime.ts';
import type { Counted } from '../../levels/relics.ts';
import { isRevealed, slotOf } from '../../levels/quiz.ts';
import { Glide, HitBox, Plate, useChime } from '../archive/parts.tsx';
import { CEILING, LANE, LANES, LEVELS, PER_STEP, breaksAt, laneZ, nX, ridge, sliceGeometry } from './terrainMath.ts';

const BASE = 0.5;
const PLATE_W = (N_MAX + 1) * 0.262;
const PAINT: Readonly<Record<GrowthId, string>> = { logn: '#4f8f86', n: '#6a9a55', nlogn: '#c99a34', n2: '#c8612f', exp: '#a8352f' };

let sheets: THREE.CanvasTexture | null = null;
/** Left half: tops of the sheets, tinted by height. Right half: their sawn edges. */
function sheetMap() {
  if (sheets) return sheets;
  const levels = LEVELS;
  const px = 16;
  const el = document.createElement('canvas');
  el.width = 32;
  el.height = levels * px;
  const c = el.getContext('2d')!;
  const stops = ['#a9b98a', '#c7c596', '#dcc48e', '#d6a873', '#c98a5e', '#d8b79a', '#f1e8d6'].map((x) => new THREE.Color(x));
  const col = new THREE.Color();
  for (let l = 0; l < levels; l += 1) {
    const f = (l / (levels - 1)) ** 0.62 * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(f));
    col.copy(stops[i]).lerp(stops[i + 1], f - i);
    const y = (levels - 1 - l) * px;
    c.fillStyle = `#${col.getHexString()}`;
    c.fillRect(0, y, 16, px);
    c.fillStyle = `#${col.multiplyScalar(0.8).getHexString()}`;
    c.fillRect(16, y, 16, px);
    c.fillStyle = 'rgba(60,34,14,0.35)';
    c.fillRect(16, y, 16, 3);
  }
  sheets = new THREE.CanvasTexture(el);
  sheets.colorSpace = THREE.SRGBColorSpace;
  sheets.magFilter = THREE.LinearFilter;
  sheets.anisotropy = 4;
  return sheets;
}
let ply: THREE.MeshStandardMaterial | null = null;
const plyMaterial = () => (ply ??= new THREE.MeshStandardMaterial({ map: sheetMap(), roughness: 0.82, metalness: 0, side: THREE.DoubleSide }));
/** Sawn once, on the first visit. */
const slices = new Map<number, THREE.BufferGeometry>();
const sliceOf = (n: number) => {
  let g = slices.get(n);
  if (!g) slices.set(n, (g = sliceGeometry(n)));
  return g;
};

/** Forty slices on lifters: those up to n stand, the rest wait inside the table. */
function Relief({ n }: { n: number }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const y = useRef<Float32Array>(null!);
  y.current ??= Float32Array.from({ length: N_MAX }, (_, i) => (i < n ? 0 : -1));
  const v = useRef(new Float32Array(N_MAX));
  useFrame((_, raw) => {
    const dt = Math.min(raw, 1 / 30);
    const still = stageBridge.motionReduced();
    for (let i = 0; i < N_MAX; i += 1) {
      const goal = i < n ? 0 : -1;
      const s = y.current;
      if (still) (s[i] = goal), (v.current[i] = 0);
      if (s[i] !== goal || v.current[i] !== 0) {
        v.current[i] += ((goal - s[i]) * 150 - v.current[i] * 17) * dt;
        s[i] += v.current[i] * dt;
        if (Math.abs(goal - s[i]) < 1e-3 && Math.abs(v.current[i]) < 1e-2) {
          s[i] = goal;
          v.current[i] = 0;
        }
      }
      const m = refs.current[i]!;
      m.visible = s[i] > -0.985;
      m.position.y = BASE + s[i] * (CEILING + 0.1);
    }
  });
  return (
    <group>
      {Array.from({ length: N_MAX }, (_, i) => (
        <mesh key={i} ref={(m) => void (refs.current[i] = m)} geometry={sliceOf(i + 1)} material={plyMaterial()} castShadow receiveShadow />
      ))}
    </group>
  );
}

const pawnGeometry = new THREE.LatheGeometry([[0, 0], [0.17, 0], [0.18, 0.04], [0.12, 0.09], [0.075, 0.24], [0.105, 0.28], [0.06, 0.31], [0.1, 0.38], [0.105, 0.44], [0.07, 0.51], [0, 0.54]].map(([x, y]) => new THREE.Vector2(x, y)), 28);

/** A climber on every ridge. They all walk to the same n; how high they get is the lesson. */
function Climber({ id, n, hidden }: { id: GrowthId; n: number; hidden: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const x = useSpring(nX(n) + 0.08, 150, 20);
  const y = useSpring(ridge(id, n), 110, 15);
  useFrame(() => {
    ref.current!.position.set(x.current, BASE + Math.max(0, y.current), laneZ(id));
  });
  const v = steps(id, n);
  const broken = v * PER_STEP > CEILING;
  return (
    <group ref={ref}>
      <mesh geometry={pawnGeometry} material={material('enamel', PAINT[id])} castShadow />
      <group position={[0.32, id === 'exp' ? 0.62 : 0.24, 0.1]} rotation={[-0.22, 0, 0]}>
        <Tag head={GROWTH_BY_ID[id].label} text={hidden ? '？' : compactCount(v)} tint={PAINT[id]} loud={broken} />
      </group>
    </group>
  );
}

function Tag({ head, text, tint, loud = false }: { head: string; text: string; tint: string; loud?: boolean }) {
  const w = 2.05;
  return (
    <group position={[w / 2, 0, 0]}>
      <Block mat="brass" size={[w + 0.06, 0.42, 0.04]} bevel={0.02} cast={false} />
      <Painting
        width={w}
        height={0.36}
        px={150}
        position={[0, 0, 0.024]}
        text={head + text}
        deps={[head, text, tint, loud]}
        draw={(c, cw, h) => {
          c.fillStyle = loud ? '#f6d3bd' : '#efe5c9';
          c.fillRect(0, 0, cw, h);
          c.fillStyle = tint;
          c.fillRect(0, 0, 0.92 * 150, h);
          c.textBaseline = 'middle';
          c.fillStyle = '#fff6e0';
          c.font = uiFont(38, 700);
          c.textAlign = 'center';
          c.fillText(head, 69, h * 0.54);
          c.fillStyle = '#1b1108';
          c.font = codeFont(38, 700);
          c.fillText(text, 138 + (cw - 138) / 2, h * 0.54);
        }}
      />
    </group>
  );
}

const rodGeometry = new THREE.CylinderGeometry(0.028, 0.028, 1, 12).translate(0, 0.5, 0);
/** A pole driven in at n = 16: the answer, to the scale of the model. Drag its flag, or roll the wheels. */
function Pole({ id, qid, state, live, dispatch }: { id: GrowthId; qid: string; state: GrowthState; live: boolean; dispatch: (a: GrowthAction) => void }) {
  const slot = slotOf(state.quiz, qid);
  const value = Number(slot.value) || 0;
  const free = live && !slot.locked;
  const right = slot.locked && value === steps(id, 16);
  const ref = useRef<THREE.Group>(null);
  const rod = useRef<THREE.Mesh>(null);
  const h = useSpring(Math.min(CEILING, value * PER_STEP), 320, 28);
  const { hot, handlers } = useHot(free, 'ns-resize');
  const start = useBenchDrag(free);
  useFrame(() => {
    ref.current!.position.y = h.current;
    rod.current!.scale.y = h.current + (id === 'n2' ? 1.2 : 0.55);
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const root = ref.current!.parent!;
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -e.point.z);
    let from: number | null = null;
    let sent = value;
    start(e, {
      plane,
      move(p) {
        const y = root.worldToLocal(p.clone()).y;
        from ??= y - value * PER_STEP;
        const next = Math.max(0, Math.min(1600, Math.round((y - from) / PER_STEP / 4) * 4));
        if (next === sent) return;
        sent = next;
        sfx('tick', { gain: 0.4, pitch: 0.8 + next / 900 });
        dispatch({ type: 'answer', id: qid, value: String(next) });
      },
      finish: () => undefined,
    });
  };
  const tint = right ? '#5f9e5a' : slot.locked ? '#c9452f' : '#f2c65c';
  return (
    <group position={[nX(16), BASE, laneZ(id)]}>
      <mesh ref={rod} geometry={rodGeometry} material={material('steel')} castShadow />
      <group ref={ref} {...handlers} onPointerDown={free ? down : undefined}>
        <mesh position={[0, 0, 0]} material={material('enamel', tint)} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.1, 0.035, 10, 24]} />
        </mesh>
        <group position={[-0.72, id === 'n2' ? 1.05 : 0.42, 0.04]} rotation={[-0.2, 0, 0]} scale={hot ? 1.06 : 1}>
          <Block mat="enamel" tint={tint} size={[1.5, 0.44, 0.05]} bevel={0.04} />
          <Engraving text={value ? `${GROWTH_BY_ID[id].label.replace('n log₂n', 'nlogn')} ${value}` : '拖我量高'} height={0.33} weight={700} color="#1b1108" position={[0, 0, 0.03]} />
        </group>
        <HitBox size={[1.7, 0.7, 0.5]} position={[-0.6, id === 'n2' ? 0.95 : 0.3, 0.1]} />
      </group>
    </group>
  );
}

/** Counts for these eight cards, pinned where n = 8. They are only called the player's if the player made them. */
function Pins({ counted, shown }: { counted: Counted; shown: boolean }) {
  const who = `找 ${counted.goal} 号`;
  const rows: readonly [GrowthId, string, number][] = [
    ['logn', counted.searched ? `你二分${who}` : `二分${who}`, counted.half],
    ['n', counted.searched ? `你逐张翻${who}` : `逐张翻${who}`, counted.scan],
    ['n2', counted.sorted ? '你插入排序' : '插入排序', counted.sort],
  ];
  return (
    <group visible={shown}>
      {rows.map(([id, name, v]) => (
        <group key={id} position={[nX(8), BASE + v * PER_STEP, laneZ(id)]}>
          <mesh material={material('steel')} position={[0, 0.24, 0]} castShadow>
            <cylinderGeometry args={[0.016, 0.01, 0.5, 8]} />
          </mesh>
          <mesh material={material('enamel', '#f0c14b')} position={[0, 0.5, 0]} castShadow>
            <sphereGeometry args={[0.085, 20, 14]} />
          </mesh>
          <Plate text={`${name} ${v} 次`} height={0.42} position={[-1.3, 0.5, 0.05]} rotation={[-0.2, 0, 0]} tint="#e9cf8e" />
        </group>
      ))}
    </group>
  );
}

/** One second of machine time, spent on each kind of growth. Opens with the last answer. */
function OneSecond({ open }: { open: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const k = useSpring(open ? 1 : 0, 60, 14);
  useFrame(() => {
    ref.current!.position.y = 0.2 + 2.2 * k.current;
    ref.current!.visible = k.current > 0.02;
  });
  const rows = GROWTH.filter((g) => g.id !== 'logn').map((g) => [g, maxNWithin(g.id, STEPS_PER_SECOND)] as const);
  return (
    <group ref={ref} position={[7.4, 0.2, -1.6]} rotation={[-0.1, -0.22, 0]}>
      <Block mat="walnut" tint="#a08468" size={[3.86, 2.98, 0.12]} position={[0, 0, -0.07]} bevel={0.06} />
      <Painting
        width={3.6}
        height={2.72}
        px={136}
        text={`一秒钟能处理多少数据每秒万步0123456789${rows.map(([g]) => g.label).join('')}`}
        deps={[]}
        draw={(c, w, h) => {
          c.fillStyle = '#ece1c5';
          c.fillRect(0, 0, w, h);
          c.textBaseline = 'middle';
          c.fillStyle = '#23170b';
          c.font = uiFont(34, 700);
          c.fillText('一秒 100 万步，能处理的 n', 22, h * 0.12);
          rows.forEach(([g, m], i) => {
            const y = h * (0.32 + i * 0.19);
            c.fillStyle = PAINT[g.id];
            c.font = uiFont(34, 700);
            c.fillText(g.label, 22, y);
            c.fillRect(170, y - 15, Math.max(5, (Math.log10(m) / 6) * (w - 340)), 30);
            c.fillStyle = '#23170b';
            c.font = codeFont(34, 700);
            c.textAlign = 'right';
            c.fillText(compactCount(m), w - 16, y);
            c.textAlign = 'left';
          });
        }}
      />
    </group>
  );
}

/** Once the chapter is over the whole model grows again up to the cliff, and stays until it is moved. */
function useRegrow(n: number, closing: boolean) {
  const [grown, setGrown] = useState<number | null>(null);
  const was = useRef(n);
  useEffect(() => {
    if (!closing) return setGrown(null);
    if (stageBridge.motionReduced()) return setGrown(N_MAX);
    let k = 1;
    setGrown(1);
    const t = window.setInterval(() => {
      k += 1;
      setGrown((g) => (g === null ? null : k));
      if (k >= N_MAX) window.clearInterval(t);
    }, 85);
    return () => window.clearInterval(t);
  }, [closing]);
  useEffect(() => {
    if (was.current !== n) setGrown(null);
    was.current = n;
  }, [n]);
  return grown ?? n;
}

export function Terrain({ state, dispatch, live, focus, counted, closing }: { state: GrowthState; dispatch: (a: GrowthAction) => void; live: boolean; focus: boolean; counted: Counted; closing: boolean }) {
  const { quiz } = state;
  const n = useRegrow(state.n, closing);
  const cliff = useMemo(() => breaksAt('exp')!, []);
  useChime(n, () => focus && sfx(n === cliff ? 'swell' : 'tick', { gain: n === cliff ? 0.8 : 0.5, pitch: 0.7 + n / 60 }));
  const depth = LANES.length * LANE + 0.5;
  return (
    <group position={[-0.2, 0, -1.2]}>
      {/* the case: a deep frame, and a black slot for the slices to come out of */}
      <Block mat="walnut" tint="#a08468" size={[PLATE_W + 0.9, BASE - 0.02, 0.3]} position={[0, (BASE - 0.02) / 2, depth / 2 + 0.15]} bevel={0.06} />
      <Block mat="walnut" tint="#a08468" size={[PLATE_W + 0.9, BASE - 0.02, 0.3]} position={[0, (BASE - 0.02) / 2, -depth / 2 - 0.15]} bevel={0.06} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="walnut" tint="#a08468" size={[0.3, BASE - 0.02, depth + 0.6]} position={[s * (PLATE_W / 2 + 0.3), (BASE - 0.02) / 2, 0]} bevel={0.06} />
      ))}
      <Block mat="felt" tint="#6f7a55" size={[PLATE_W + 0.3, 0.05, depth]} position={[0, BASE - 0.06, 0]} bevel={0.01} cast={false} />
      {LANES.map((id) => (
        <group key={id}>
          <Block mat="brass" size={[PLATE_W, 0.014, 0.03]} position={[0, BASE - 0.03, laneZ(id) + LANE / 2]} bevel={0.005} cast={false} />
        </group>
      ))}
      <Relief n={n} />
      {LANES.map((id) => (
        <Climber key={id} id={id} n={n} hidden={asked(state, id)} />
      ))}
      <Glide at={[nX(cliff) - 0.2, n >= cliff ? BASE + CEILING + 0.36 : BASE - 0.4, laneZ('exp') - 0.1]} rate={7}>
        <group visible={n >= cliff}>
          <Plate text={`n = ${cliff}，2ⁿ 顶到头了`} height={0.42} tint="#e8a08a" rotation={[-0.2, 0, 0]} />
        </group>
      </Glide>
      <Pins counted={counted} shown={n >= 8} />
      {n >= 16 || slotOf(quiz, 'nlogn16').value || slotOf(quiz, 'n2-16').value ? (
        <>
          <Pole id="nlogn" qid="nlogn16" state={state} live={live} dispatch={dispatch} />
          <Pole id="n2" qid="n2-16" state={state} live={live} dispatch={dispatch} />
        </>
      ) : null}
      <OneSecond open={closing || isRevealed(quiz, 'max-n2')} />
      <group position={[0, 0, depth / 2 + 0.95]}>
        <Slider position={[0, 0.02, 0]} length={(N_MAX - N_MIN) * 0.262} value={(n - N_MIN) / (N_MAX - N_MIN)} steps={N_MAX - N_MIN + 1} disabled={!live} onChange={(v) => dispatch({ type: 'n', n: Math.round(N_MIN + v * (N_MAX - N_MIN)) })}>
          <mesh material={material('enamel', '#c8612f')} position={[0, 0.52, 0]} castShadow>
            <sphereGeometry args={[0.17, 28, 20]} />
          </mesh>
          <mesh material={material('steel')} position={[0, 0.36, 0]}>
            <cylinderGeometry args={[0.045, 0.045, 0.3, 12]} />
          </mesh>
          <Plate text={`n = ${n}`} height={0.42} width={1.3} position={[0, 0.94, 0.02]} rotation={[-0.3, 0, 0]} tint="#f2c65c" />
        </Slider>
        {[1, 8, 16, 32, 40].map((k) => (
          <Plate key={k} text={String(k)} width={0.6} height={0.35} mono position={[nX(k), 0.1, 0.52]} rotation={[-0.8, 0, 0]} />
        ))}
      </group>
    </group>
  );
}

export const TERRAIN_TOOLS = Object.fromEntries(GROWTH_QUESTIONS.map((q) => [q.id, { kind: 'wheels', groups: [{ digits: q.id === 'exp-ratio' ? 5 : q.id === 'max-n2' ? 5 : 4, after: q.id === 'max-n2' ? '个' : q.unit! }] }])) as Readonly<Record<string, { readonly kind: 'wheels'; readonly groups: readonly { readonly digits: number; readonly after: string }[] }>>;
