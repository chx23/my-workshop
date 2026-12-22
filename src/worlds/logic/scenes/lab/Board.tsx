import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { printed } from '../../../../platform/exhibits/forge.tsx';
import { CANVAS_CODE } from '../../../../platform/three/canvasText.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Label } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import type { Circuit, ComponentLibrary, Signal, Wire } from '../../engine/contracts.ts';
import { createId } from '../../engine/id.ts';
import type { CircuitAction } from '../../levels/circuitRuntime.ts';
import type { BoardPlan, PinSpot } from './boardPlan.ts';
import { Chip, PAD, Pins, type Casing, type PadTone } from './Chip.tsx';
import { BOARD_TOP } from './layout.ts';
import { LEVEL, Leads, type WaveClock } from './Leads.tsx';
import type { Travel } from './timing.ts';
import { keepsState } from './useWave.ts';

/* ---------------- the plate ---------------- */

const HOLE = 0.44;
function sheet(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void) {
  const el = document.createElement('canvas');
  el.width = el.height = size;
  draw(el.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(el);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
let perf: THREE.Material | null = null;
let masked: THREE.Material | null = null;
const perfMaterial = () =>
  (perf ??= new THREE.MeshStandardMaterial({
    roughness: 0.58,
    envMapIntensity: 0.7,
    map: sheet(128, (c, s) => {
      c.fillStyle = '#2a5a4b';
      c.fillRect(0, 0, s, s);
      c.fillStyle = '#7d6b45';
      c.beginPath();
      c.arc(s / 2, s / 2, s * 0.17, 0, 7);
      c.fill();
      c.fillStyle = '#0c1512';
      c.beginPath();
      c.arc(s / 2, s / 2, s * 0.085, 0, 7);
      c.fill();
    }),
  }));
const maskMaterial = () =>
  (masked ??= new THREE.MeshPhysicalMaterial({
    roughness: 0.46,
    clearcoat: 0.4,
    clearcoatRoughness: 0.3,
    envMapIntensity: 0.8,
    map: sheet(256, (c, s) => {
      c.fillStyle = '#123f46';
      c.fillRect(0, 0, s, s);
      c.strokeStyle = 'rgba(120,190,190,0.07)';
      c.lineWidth = 2;
      for (let i = 0; i < 8; i += 1) {
        c.beginPath();
        c.moveTo((i * s) / 8, 0);
        c.lineTo((i * s) / 8, s);
        c.stroke();
      }
    }),
  }));

/**
 * What is printed on the plate, and what years of use left on it: a bare border with the numbers of
 * the holes, a tinned rail, a mark at pin one, dark edges and fine scratches. Kept per size.
 */
const prints = new Map<string, THREE.Material>();
function printMaterial(w: number, d: number, flat: boolean) {
  const key = `${w.toFixed(2)}:${d.toFixed(2)}:${flat}`;
  let m = prints.get(key);
  if (m) return m;
  const px = Math.min(84, 1200 / Math.max(w, d));
  const map = printed(Math.round(w * px), Math.round(d * px), (c) => {
    let seed = Math.round(w * 977 + d * 131);
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    c.scale(px, px);
    const ink = 'rgba(214,226,214,0.72)';
    // handled edges are darker
    const shade = c.createRadialGradient(w / 2, d / 2, Math.min(w, d) * 0.25, w / 2, d / 2, Math.hypot(w, d) * 0.56);
    shade.addColorStop(0, 'rgba(6,24,20,0)');
    shade.addColorStop(1, 'rgba(3,14,14,0.5)');
    c.fillStyle = shade;
    c.fillRect(0, 0, w, d);
    c.lineCap = 'round';
    for (let i = 0; i < 26; i += 1) {
      const [x, y, a, l] = [r() * w, r() * d, r() * 6.3, 0.2 + r() * 0.9];
      c.strokeStyle = `rgba(215,235,220,${0.04 + r() * 0.06})`;
      c.lineWidth = 0.012 + r() * 0.014;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      c.stroke();
    }
    const rim = 0.4;
    c.fillStyle = flat ? '#0d3138' : '#1b4437';
    c.beginPath();
    c.rect(0, 0, w, d);
    c.rect(rim, rim, w - rim * 2, d - rim * 2);
    c.fill('evenodd');
    // a tinned rail all the way round, as on a real prototyping board
    c.strokeStyle = 'rgba(176,150,96,0.85)';
    c.lineWidth = 0.05;
    c.strokeRect(rim, rim, w - rim * 2, d - rim * 2);
    c.fillStyle = ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `600 0.25px ${CANVAS_CODE}`;
    for (let k = 4; (k + 0.5) * HOLE < w - 1.1; k += 5) for (const y of [rim / 2, d - rim / 2]) if ((k + 0.5) * HOLE > 1) c.fillText(String(k + 1), (k + 0.5) * HOLE, y);
    for (let k = 4; (k + 0.5) * HOLE < d - 1.1; k += 5) for (const x of [rim / 2, w - rim / 2]) if ((k + 0.5) * HOLE > 1) c.fillText(String.fromCharCode(65 + (k % 26)), x, d - (k + 0.5) * HOLE);
    // pin one is here
    c.beginPath();
    c.moveTo(0.62, d - rim * 0.78);
    c.lineTo(0.84, d - rim / 2);
    c.lineTo(0.62, d - rim * 0.22);
    c.fill();
  });
  prints.set(key, (m = new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.7, envMapIntensity: 0.6, polygonOffset: true, polygonOffsetFactor: -1 })));
  return m;
}

export function Plate({ width, depth, flat = false }: { width: number; depth: number; flat?: boolean }) {
  const [w, d] = [width + 0.7, depth + 0.7];
  const top = useMemo(() => {
    const g = new THREE.PlaneGeometry(w - 0.12, d - 0.12).rotateX(-Math.PI / 2);
    const uv = g.getAttribute('uv');
    const k = flat ? 2.4 : HOLE;
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, (uv.getX(i) * (w - 0.12)) / k, (uv.getY(i) * (d - 0.12)) / k);
    return g;
  }, [w, d, flat]);
  useEffect(() => () => top.dispose(), [top]);
  return (
    <group>
      <Block mat="enamel" tint={flat ? '#0e3036' : '#1d463a'} size={[w, 0.16, d]} position={[0, BOARD_TOP - 0.081, 0]} bevel={0.04} />
      <mesh geometry={top} material={flat ? maskMaterial() : perfMaterial()} position={[0, BOARD_TOP + 0.001, 0]} receiveShadow />
      <mesh material={printMaterial(w - 0.12, d - 0.12, flat)} position={[0, BOARD_TOP + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={unseen}>
        <planeGeometry args={[w - 0.12, d - 0.12]} />
      </mesh>
      {[-1, 1].flatMap((i) => [-1, 1].map((j) => (
        <group key={`${i}${j}`} position={[i * (w / 2 - 0.2), 0, j * (d / 2 - 0.2)]}>
          <Block mat="brass" size={[0.26, BOARD_TOP - 0.1, 0.26]} position={[0, (BOARD_TOP - 0.1) / 2, 0]} />
          <mesh position={[0, BOARD_TOP + 0.03, 0]} geometry={screwHead} material={screwMetal} />
          <mesh position={[0, BOARD_TOP + 0.064, 0]} rotation={[0, i * 0.7 + j, 0]} geometry={screwSlot} material={slotDark} />
        </group>
      )))}
    </group>
  );
}
const unseen = () => undefined;
const screwHead = new THREE.CylinderGeometry(0.13, 0.15, 0.06, 20);
const screwSlot = new THREE.BoxGeometry(0.2, 0.008, 0.03);
const screwMetal = new THREE.MeshStandardMaterial({ color: '#c8a566', metalness: 0.9, roughness: 0.35 });
const slotDark = new THREE.MeshBasicMaterial({ color: '#1a140a' });

/* ---------------- the lead in the player's hand ---------------- */

const SEG = 22;
const SIDES = 7;
const heldMaterial = new THREE.MeshStandardMaterial({ color: '#ffb547', roughness: 0.4, emissive: '#ff9d1f', emissiveIntensity: 0.25 });
const plugGeometry = new THREE.CylinderGeometry(0.075, 0.09, 0.42, 14);
const plugMaterial = new THREE.MeshStandardMaterial({ color: '#e9e2d2', roughness: 0.45 });

/** A slack cable between a pin and the hand. The tip follows with a little weight. */
function HeldLead({ from, tip }: { from: PinSpot; tip: { readonly current: THREE.Vector3 } }) {
  const mesh = useRef<THREE.Mesh>(null);
  const plug = useRef<THREE.Mesh>(null);
  const at = useRef(new THREE.Vector3(from.x, 0.3, from.z));
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * SIDES * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((SEG + 1) * SIDES * 3), 3));
    const index: number[] = [];
    for (let i = 0; i < SEG; i += 1) for (let s = 0; s < SIDES; s += 1) {
      const n = (s + 1) % SIDES;
      const [a, b, c, d] = [i * SIDES + s, i * SIDES + n, (i + 1) * SIDES + s, (i + 1) * SIDES + n];
      index.push(a, b, c, c, b, d);
    }
    g.setIndex(index);
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame((_, dt) => {
    const p = at.current;
    p.lerp(tip.current, stageBridge.motionReduced() ? 1 : 1 - Math.exp(-26 * Math.min(dt, 0.05)));
    const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
    const nor = geometry.getAttribute('normal') as THREE.BufferAttribute;
    const dx = p.x - from.x;
    const dz = p.z - from.z;
    const len = Math.hypot(dx, dz);
    const [ux, uz] = len > 1e-3 ? [dx / len, dz / len] : [0, 1];
    const rise = 0.75 + len * 0.16;
    const y1 = p.y + 0.2;
    for (let i = 0; i <= SEG; i += 1) {
      const t = i / SEG;
      const arc = 4 * t * (1 - t) * rise;
      const slope = (4 * (1 - 2 * t) * rise + y1 - 0.12) / Math.max(0.4, len);
      const n = Math.hypot(1, slope);
      for (let s = 0; s < SIDES; s += 1) {
        const a = (s / SIDES) * Math.PI * 2;
        const [c, k] = [Math.cos(a), Math.sin(a)];
        const nx = -uz * c + (-ux * slope * k) / n;
        const ny = k / n;
        const nz = ux * c + (-uz * slope * k) / n;
        const j = i * SIDES + s;
        nor.setXYZ(j, nx, ny, nz);
        pos.setXYZ(j, from.x + dx * t + nx * 0.055, 0.12 + (y1 - 0.12) * t + arc + ny * 0.055, from.z + dz * t + nz * 0.055);
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
    plug.current!.position.set(p.x, p.y + 0.12, p.z);
  });
  return (
    <group>
      <mesh ref={mesh} geometry={geometry} material={heldMaterial} castShadow frustumCulled={false} />
      <mesh ref={plug} geometry={plugGeometry} material={plugMaterial} castShadow />
    </group>
  );
}

/* ---------------- the board ---------------- */

const hitGeometry = new THREE.BoxGeometry(1, 1, 1);
const hitMaterial = new THREE.MeshBasicMaterial();
const HIT = new THREE.Matrix4();

export interface BoardProps {
  readonly plan: BoardPlan;
  readonly circuit: Circuit;
  readonly library: ComponentLibrary;
  readonly ports: Readonly<Record<string, Signal>> | null;
  readonly travel: Travel;
  readonly wave: { readonly current: WaveClock };
  readonly casingOf: (key: string | undefined) => Casing;
  readonly flat?: boolean;
  /** Height a name needs at this depth of the board. */
  readonly ink?: (z: number) => number;
  /** Leads into a wrong answer. */
  readonly cone?: ReadonlySet<string>;
  readonly wrong?: readonly string[];
  readonly selection?: readonly string[];
  readonly fresh?: readonly string[];
  readonly memory?: readonly Signal[] | null;
  /** Set when the player may rewire this board. */
  readonly edit?: (a: CircuitAction) => void;
  /** Close enough to read: far boards drop the lettering of small gates. */
  readonly near?: boolean;
  readonly error?: string | null;
  /** The current wave starts over from a dead board: every lead lights as it is reached. */
  readonly anew?: boolean;
  readonly children?: ReactNode;
}

const NONE: readonly string[] = [];
const pinKey = (p: PinSpot) => `${p.node}:${p.port}`;
const say = (plan: BoardPlan, p: PinSpot) => {
  const part = [...plan.parts, ...plan.inputs, ...plan.outputs].find((q) => q.node.id === p.node);
  const io = part?.node.type === 'INPUT' ? '开关 ' : part?.node.type === 'OUTPUT' ? '灯 ' : '';
  return io ? `${io}${part!.name}` : `${part?.name ?? p.node} 的 ${p.label.replace(' (LSB)', '')} 脚`;
};

export function Board({ plan, circuit, library, ports, travel, wave, casingOf, flat = false, ink, cone, wrong = NONE, selection = NONE, fresh = NONE, memory = null, edit, near = true, error, anew = false, children }: BoardProps) {
  const root = useRef<THREE.Group>(null);
  const hits = useRef<THREE.InstancedMesh>(null);
  const active = Boolean(edit);
  const start = useBenchDrag(active);
  const tip = useRef(new THREE.Vector3());
  const [held, setHeld] = useState<{ from: PinSpot; to: PinSpot | null; pulled: Wire | null } | null>(null);
  const [armed, setArmed] = useState<PinSpot | null>(null);
  const [hover, setHover] = useState<PinSpot | null>(null);
  const [loose, setLoose] = useState<Wire | null>(null);

  const leadAt = useMemo(() => new Map(plan.leads.map((l) => [`${l.target}:${l.targetHandle}`, l])), [plan]);
  const levels = useMemo(
    () => plan.leads.map((l) => {
      if (cone?.has(l.id)) return LEVEL.bad;
      const v = ports?.[l.net];
      return typeof v === 'number' ? (v ? LEVEL.hi : LEVEL.lo) : LEVEL.x;
    }),
    [plan, ports, cone]
  );
  const keeps = useMemo(() => keepsState(circuit, library), [circuit, library]);

  /* hands off: forget half-made connections */
  useEffect(() => {
    if (active) return;
    setHeld(null);
    setArmed(null);
    setHover(null);
  }, [active]);
  useEffect(() => {
    // the plan changed under us: drop references to pins that are gone
    const alive = new Map(plan.pins.map((p) => [`${p.out}${pinKey(p)}`, p]));
    setArmed((p) => (p ? (alive.get(`${p.out}${pinKey(p)}`) ?? null) : null));
    setHover(null);
    setLoose((w) => (w && !leadAt.has(`${w.target}:${w.targetHandle}`) && circuit.nodes.some((n) => n.id === w.source) && circuit.nodes.some((n) => n.id === w.target) ? w : null));
  }, [plan, leadAt, circuit.nodes]);
  useEffect(() => () => void (document.body.style.cursor = ''), []);

  const problem = (from: PinSpot, to: PinSpot | null) => {
    if (!to) return null;
    const input = from.out ? to : from;
    if (from.bits !== to.bits) return `${from.bits} 位的脚接不进 ${to.bits} 位的脚`;
    if (leadAt.has(pinKey(input)) && !(held?.pulled && held.pulled.target === input.node && held.pulled.targetHandle === input.port)) return '这个脚已经接了线';
    return null;
  };
  const connect = (a: PinSpot, b: PinSpot) => {
    const [o, i] = a.out ? [a, b] : [b, a];
    edit?.({ type: 'connect', id: createId('wire'), source: o.node, sourceHandle: o.port, target: i.node, targetHandle: i.port });
    sfx(o.bits === i.bits && !leadAt.has(pinKey(i)) ? 'relay' : 'error');
    setLoose(null);
  };
  const unplug = (id: string) => {
    const w = circuit.wires.find((x) => x.id === id);
    if (!w) return;
    edit?.({ type: 'remove', nodeIds: [], wireIds: [id] });
    sfx('pluck');
    setLoose(w);
  };

  const press = (e: ThreeEvent<PointerEvent>) => {
    const pin = e.instanceId === undefined ? undefined : plan.pins[e.instanceId];
    if (!pin || !edit) return;
    e.stopPropagation();
    const g = root.current!;
    const inverse = g.matrixWorld.clone().invert();
    const y = g.getWorldPosition(new THREE.Vector3()).y + 0.12;
    const own = pin.out ? undefined : leadAt.get(pinKey(pin));
    const wire = own ? (circuit.wires.find((w) => w.id === own.id) ?? null) : null;
    const from = own ? plan.pins.find((p) => p.out && p.node === own.source && p.port === own.sourceHandle)! : pin;
    const q = new THREE.Vector3();
    const first = new THREE.Vector3(NaN);
    let moved = false;
    let to: PinSpot | null = null;
    start(e, {
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -y),
      move(p) {
        q.copy(p).applyMatrix4(inverse);
        if (Number.isNaN(first.x)) first.copy(q);
        if (!moved && Math.hypot(q.x - first.x, q.z - first.z) < 0.16) return;
        let next: PinSpot | null = null;
        let best = 0.5;
        for (const t of plan.pins) {
          if (t.out === from.out) continue;
          const d = Math.hypot(t.x - q.x, t.z - q.z);
          if (d < best) {
            best = d;
            next = t;
          }
        }
        tip.current.set(next ? next.x : q.x, next ? 0.12 : 0.34, next ? next.z : q.z);
        if (!moved || next !== to) {
          if (next && next !== to) sfx('tick', { gain: 0.5 });
          if (!moved && wire) sfx('pluck', { gain: 0.5 });
          to = next;
          setHeld({ from, to: next, pulled: wire });
          setArmed(null);
        }
        moved = true;
      },
      finish(commit) {
        setHeld(null);
        if (!commit) return;
        if (!moved) {
          if (armed && armed.out !== pin.out) {
            connect(armed, pin);
            setArmed(null);
          } else if (wire) unplug(wire.id);
          else {
            sfx('press', { gain: 0.7 });
            setArmed(armed === pin ? null : pin);
          }
          return;
        }
        if (wire) {
          if (to && to.node === wire.target && to.port === wire.targetHandle) return;
          unplug(wire.id);
        }
        if (to) connect(from, to);
      },
    });
  };

  useLayoutEffect(() => {
    const mesh = hits.current!;
    plan.pins.forEach((p, i) => {
      // reach outwards from the package, where nothing else is in the way
      const out = p.out ? -1 : 1;
      mesh.setMatrixAt(i, HIT.makeScale(0.42, 0.5, 0.56).setPosition(p.x, 0.22, p.z + out * 0.08));
    });
    mesh.count = plan.pins.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    // lets tests and the label probe find a pin on screen
    mesh.userData.pins = plan.pins;
    mesh.userData.level = circuit.levelId;
  }, [plan, circuit.levelId]);

  const target = held?.to ?? null;
  const trouble = held ? problem(held.from, target) : null;
  const tones = useMemo(
    () => plan.pins.map((p): PadTone => {
      const l = p.out ? undefined : leadAt.get(pinKey(p));
      if (target === p) return trouble ? 'no' : 'aim';
      if (armed === p) return 'aim';
      if (active && hover === p) return 'aim';
      const v = p.out ? ports?.[pinKey(p)] : l ? ports?.[l.net] : undefined;
      if (!p.out && !l) return 'open';
      return typeof v === 'number' ? (v ? 'hi' : 'lo') : 'x';
    }),
    [plan, leadAt, ports, target, trouble, armed, hover, active]
  );
  const hitCap = Math.max(32, 2 ** Math.ceil(Math.log2(Math.max(1, plan.pins.length))));
  const pick = useCallback((id: string) => edit?.({ type: 'select', ids: selection.includes(id) ? selection.filter((x) => x !== id) : [...selection, id] }), [edit, selection]);
  const loosePin = loose ? plan.pins.find((p) => !p.out && p.node === loose.target && p.port === loose.targetHandle) : undefined;
  const loosePart = loosePin ? plan.pins.find((p) => p.out && p.node === loose!.source && p.port === loose!.sourceHandle) : undefined;
  const words = (id: string, type: string) => (type === 'ROM' ? (circuit.nodes.find((n) => n.id === id)?.words ?? NO_WORDS) : type === 'RAM' ? (memory ?? NO_WORDS) : null);
  const addressOf = (id: string) => {
    const l = leadAt.get(`${id}:addr`);
    const v = l ? ports?.[l.net] : undefined;
    return typeof v === 'number' ? v : null;
  };
  const one = selection.length === 1 ? plan.parts.find((p) => p.node.id === selection[0]) : undefined;

  return (
    <group>
      <Plate width={plan.width} depth={plan.depth} flat={flat} />
      <group ref={root} position={[0, BOARD_TOP, 0]}>
        <Leads leads={plan.leads} levels={levels} travel={travel} wave={wave} flat={flat} anew={anew} />
        <Pins parts={plan.parts} pads={plan.pins} tones={tones} />
        {plan.parts.map((s) => {
          const port = s.ports.outputs[0];
          return (
            <Chip
              key={s.node.id}
              spot={s}
              casing={s.node.type === 'COMPONENT' ? casingOf(s.node.componentKey) : 'gate'}
              value={port ? ports?.[`${s.node.id}:${port.id}`] : undefined}
              bits={port?.bits ?? 1}
              keeps={keeps(s.node.id)}
              delay={travel.node.get(s.node.id) ?? 0}
              fresh={fresh.includes(s.node.id)}
              selected={selection.includes(s.node.id)}
              wrong={wrong.includes(s.node.id)}
              plain={!near}
              ink={ink?.(s.z)}
              words={words(s.node.id, s.node.type)}
              address={s.node.type === 'ROM' || s.node.type === 'RAM' ? addressOf(s.node.id) : null}
              onPick={edit ? pick : undefined}
            />
          );
        })}
        <instancedMesh
          key={hitCap}
          ref={hits}
          name="board-pins"
          args={[hitGeometry, hitMaterial, hitCap]}
          visible={false}
          onPointerDown={active ? press : undefined}
          onPointerMove={
            active
              ? (e) => {
                  e.stopPropagation();
                  const p = e.instanceId === undefined ? null : (plan.pins[e.instanceId] ?? null);
                  if (p === hover) return;
                  setHover(p);
                  document.body.style.cursor = p ? 'crosshair' : '';
                  if (p) sfx('hover');
                }
              : undefined
          }
          onPointerOut={
            active
              ? () => {
                  setHover(null);
                  document.body.style.cursor = '';
                }
              : undefined
          }
        />
        {held ? <HeldLead key={`${held.from.node}:${held.from.port}`} from={held.from} tip={tip} /> : null}
        {held ? (
          <Label position={[(target ?? held.from).x, 1.15, (target ?? held.from).z]} size="sm" tone={trouble ? 'coral' : 'gold'}>
            {target ? `${say(plan, target)}，${trouble ?? '松手接上'}` : `${say(plan, held.from)}，拖到${held.from.out ? '青色的输入脚' : '一个输出脚'}`}
          </Label>
        ) : armed ? (
          <Label position={[armed.x, 1.1, armed.z]} size="sm" tone="gold">
            {`${say(plan, armed)}，再点一个${armed.out ? '青色的输入脚' : '输出脚'}`}
          </Label>
        ) : hover && active ? (
          <Label position={[hover.x, 1.05, hover.z]} size="sm" tone="default">
            {`${say(plan, hover)}${hover.bits > 1 ? `，${hover.bits} 位` : ''}${!hover.out && leadAt.has(pinKey(hover)) ? '，点一下拔掉' : ''}`}
          </Label>
        ) : null}
        {active && loosePin && loosePart && !held && !armed ? (
          <Label position={[loosePin.x, 0.72, loosePin.z + 0.5]} size="sm" tone="cyan" onClick={() => connect(loosePart, loosePin)}>
            插回去
          </Label>
        ) : null}
        {active && one && !held && !armed ? (
          <Label position={[one.x, 0.95, one.z - one.d / 2 - 0.1]} size="sm" tone="coral" onClick={() => edit!({ type: 'remove', nodeIds: [one.node.id], wireIds: [] })}>
            拿掉
          </Label>
        ) : null}
        {error && active ? (
          <Label position={[0, 0.8, plan.depth / 2 - 0.5]} size="sm" tone="coral">
            {error}
          </Label>
        ) : null}
        {children}
      </group>
    </group>
  );
}
const NO_WORDS: readonly Signal[] = [];
export { PAD };
