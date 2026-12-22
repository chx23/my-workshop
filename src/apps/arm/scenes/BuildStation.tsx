import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Painting, uiFont } from '../../../platform/three/kit/Painting.tsx';
import { Knob, PushButton, useHot } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { push, totalOps, type Round } from '../engine/controller.ts';
import { BUDGET, EXAM } from '../engine/exam.ts';
import { READER_IDS, READER_NAME, READER_OPS, REPORT, SIZE } from '../engine/readers.ts';
import { BRAIN_IDS, BRAIN_NAME } from '../engine/solver.ts';
import { counted, ENDING_TEXT, formatOps, STOPS, type ArmAction, type ArmState } from '../model.ts';
import { examAt } from './layout.ts';
import { Tag } from './LensStation.tsx';

type Go = (a: ArmAction) => void;
type Slot = 'eye' | 'rule' | 'brain';
const SOCKET: Readonly<Record<Slot, readonly [number, number, number]>> = { eye: [-4.0, 0.3, 4.55], rule: [-0.9, 0.3, 4.55], brain: [2.2, 0.3, 4.55] };
const SLOT_NAME: Readonly<Record<Slot, string>> = { eye: '眼', rule: '规则', brain: '脑' };
const TINT: Readonly<Record<Slot, string>> = { eye: '#2f7fb0', rule: '#c98f1f', brain: '#a8492a' };
const LAMP = { done: '#58d391', asked: '#ffce4d', repeat: '#ff6f61', stuck: '#ff6f61', wrong: '#ff6f61' } as const;

interface Part {
  readonly slot: Slot;
  readonly id: string;
  readonly name: string;
  readonly note: string;
  /** What one board costs, on the front of the block. */
  readonly cost?: string;
  readonly rack: readonly [number, number, number];
}
const RACK_Z = 3.12;
const PARTS: readonly Part[] = [
  ...READER_IDS.map((id, i) => ({ slot: 'eye' as const, id, name: READER_NAME[id], note: `认对 ${Math.round(REPORT.digits1to8[id] * 100)}%`, cost: `${Math.round((READER_OPS[id] * 8) / 1e4)} 万次`, rack: [-5.35 + i * 1.35, 0.3, RACK_Z] as const })),
  { slot: 'rule', id: 'on', name: '各一次', note: '只看道理', rack: [-0.9, 0.3, RACK_Z] },
  ...BRAIN_IDS.map((id, i) => ({ slot: 'brain' as const, id, name: BRAIN_NAME[id], note: id === 'blind' ? '一圈一圈' : id === 'misplaced' ? '几块不对' : '还差几步', rack: [0.85 + i * 1.35, 0.3, RACK_Z] as const })),
];

/** A plug-in part. Click it, or carry it to its socket. */
function Cartridge({ part, inside, live, onSet }: { part: Part; inside: boolean; live: boolean; onSet: (on: boolean) => void }) {
  const ref = useRef<THREE.Group>(null);
  const held = useRef<THREE.Vector3 | null>(null);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live);
  const home = inside ? SOCKET[part.slot] : part.rack;
  const goal = useMemo(() => new THREE.Vector3(), []);
  const first = useRef(true);
  useFrame((_, raw) => {
    const g = ref.current!;
    goal.set(home[0], home[1] + (hot && !inside ? 0.1 : 0), home[2]);
    if (held.current) goal.copy(held.current);
    // over the edge of the rack, not through it
    const flat = Math.hypot(goal.x - g.position.x, goal.z - g.position.z);
    if (!held.current && flat > 0.15) goal.y += Math.min(0.9, flat * 0.8);
    const k = first.current || stageBridge.motionReduced() ? 1 : 1 - Math.exp(-13 * Math.min(raw, 0.05));
    first.current = false;
    g.position.lerp(goal, k);
  });
  const grab = (e: ThreeEvent<PointerEvent>) => {
    const frame = ref.current!.parent!;
    let far = false;
    const from = new THREE.Vector3(...home);
    start(e, {
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6),
      move(p) {
        const q = frame.worldToLocal(p.clone());
        if (!far && Math.hypot(q.x - from.x, q.z - from.z) < 0.55) return;
        far = true;
        held.current = q.setY(0.95);
      },
      finish(commit) {
        const at = held.current;
        held.current = null;
        if (!commit) return;
        const s = SOCKET[part.slot];
        const on = at ? Math.hypot(at.x - s[0], at.z - s[2]) < 1.15 : !inside;
        if (on !== inside) {
          sfx('relay');
          onSet(on);
        }
      },
    });
  };
  return (
    <group ref={ref} {...handlers} onPointerDown={grab}>
      <Block mat="plastic" tint={TINT[part.slot]} size={[1.24, 0.5, 0.96]} position={[0, 0.2, 0]} bevel={0.09} />
      <Block mat="steel" size={[0.9, 0.08, 0.5]} position={[0, -0.06, 0]} cast={false} />
      <Block mat="paper" tint={hot ? '#efe6d2' : '#d3cab6'} size={[1.14, 0.03, 0.86]} position={[0, 0.455, 0]} bevel={0.01} cast={false} />
      <Engraving text={part.name} height={0.38} weight={700} color="#12100c" position={[0, 0.474, -0.18]} rotation={[-Math.PI / 2, 0, 0]} />
      <Engraving text={part.note} height={0.33} weight={600} color="#3a3428" position={[0, 0.474, 0.19]} rotation={[-Math.PI / 2, 0, 0]} />
      {part.cost ? <Engraving text={part.cost} height={0.34} weight={700} color="#f2f7fa" position={[0, 0.19, 0.486]} /> : null}
    </group>
  );
}

let tiny: HTMLCanvasElement | null = null;
function stampDigit(c: CanvasRenderingContext2D, picture: Float32Array, x: number, y: number, size: number) {
  if (!tiny) {
    tiny = document.createElement('canvas');
    tiny.width = tiny.height = SIZE;
  }
  const t = tiny.getContext('2d')!;
  const img = t.createImageData(SIZE, SIZE);
  picture.forEach((v, i) => {
    img.data[i * 4] = 21;
    img.data[i * 4 + 1] = 32;
    img.data[i * 4 + 2] = 56;
    img.data[i * 4 + 3] = v * 255;
  });
  t.putImageData(img, 0, 0);
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.drawImage(tiny, x, y, size, size);
}

/** One test board. After its turn it shows how the tiles ended up and which ones were misread. */
function TestBoard({ i, round, chosen, live, onPick }: { i: number; round?: Round; chosen: boolean; live: boolean; onPick: () => void }) {
  const { board, pictures } = EXAM[i];
  const [x, y, z] = examAt(i);
  const { hot, handlers } = useHot(live && round !== undefined);
  const end = useMemo(() => (round?.plan && round.ending !== 'stuck' ? round.plan.cells.reduce<readonly number[]>(push, board) : board), [round, board]);
  // tile → what the machine took it for
  const taken = useMemo(() => new Map(round ? board.map((d, cell) => [d, round.seen[cell]] as const) : []), [round, board]);
  const lamp = round ? LAMP[round.ending] : '#2a323b';
  return (
    <group position={[x, y, z]} {...handlers} onClick={live && round ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPick())) : undefined}>
      <Block mat="blackSteel" size={[1.72, 0.2, 1.72]} position={[0, -0.09, 0]} bevel={0.05} />
      <Painting
        width={1.56}
        height={1.56}
        px={190}
        position={[0, 0.02, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        text="0123456789"
        deps={[round, end]}
        draw={(c, w) => {
          c.fillStyle = '#12171d';
          c.fillRect(0, 0, w, w);
          const s = w / 3;
          end.forEach((d, cell) => {
            if (!d) return;
            const px = (cell % 3) * s, py = Math.floor(cell / 3) * s;
            const said = taken.get(d);
            const bad = said !== undefined && said !== d;
            c.fillStyle = bad ? '#e8a89d' : '#d8d0bd';
            c.beginPath();
            c.roundRect(px + 3, py + 3, s - 6, s - 6, 9);
            c.fill();
            stampDigit(c, pictures[d - 1], px + 6, py + 6, s - 12);
            if (bad) {
              c.fillStyle = '#a2281c';
              c.beginPath();
              c.roundRect(px + s - 36, py + 5, 31, 35, 7);
              c.fill();
              c.fillStyle = '#ffffff';
              c.font = uiFont(28, 700);
              c.textAlign = 'center';
              c.textBaseline = 'middle';
              c.fillText(String(said), px + s - 20.5, py + 24);
            }
          });
        }}
      />
      {/* a lamp along the front edge */}
      <mesh position={[0, 0.0, 0.862]}>
        <boxGeometry args={[1.5, 0.09, 0.02]} />
        <meshBasicMaterial color={lamp} toneMapped={false} />
      </mesh>
      {chosen || hot ? (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.17, 1.22, 4, 1, Math.PI / 4]} />
          <meshBasicMaterial color="#ffce4d" toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}

function explain(i: number, r: Round): string {
  const { board } = EXAM[i];
  const slips = board.flatMap((d, cell) => (d && r.seen[cell] !== d ? [`${d} 看成 ${r.seen[cell]}`] : []));
  if (r.ending === 'done') return `第 ${i + 1} 盘：八个字都对，推了 ${r.plan!.cells.length} 步`;
  if (r.ending === 'asked') return `第 ${i + 1} 盘：只有 ${Math.round(r.sure * 100)}% 的把握，停手请人看`;
  if (r.ending === 'repeat') return `第 ${i + 1} 盘：${slips.join('，')}，出现两个 ${r.repeated[0]}`;
  if (r.ending === 'stuck') return `第 ${i + 1} 盘：${slips.join('，')}，翻遍 18 万个局面也拼不成`;
  return `第 ${i + 1} 盘：${slips.join('，')}，推完才发现不对`;
}

/** Results of the trial run: what happened, and how much work it took against what is allowed. */
function Report({ state, pick }: { state: ArmState; pick: number | null }) {
  const rounds = state.exam?.rounds ?? [];
  const spent = rounds.length ? rounds.reduce((s, r) => s + totalOps(r), 0) / rounds.length : 0;
  const shown = pick !== null && rounds[pick] ? pick : rounds.length - 1;
  const { eye, brain } = state.parts;
  return (
    <group position={[-4.5, 3.55, -5.0]} rotation={[-0.14, 0.12, 0]}>
      <Block mat="aluminium" size={[9.0, 2.7, 0.16]} position={[0, 0, -0.1]} bevel={0.06} />
      <Painting
        width={8.76}
        height={2.46}
        px={140}
        lit
        text="控制器还缺眼脑和，点一个零件插上去按试跑十二盘陌生人的字拼好了请来看读重搜遍无解错第盘：八个都对推步只有把握停手人成出现两翻局面也不完才发每平均万次运算上限0123456789%,/。"
        deps={[rounds, shown, eye, brain, state.exam?.running]}
        draw={(c, w, h) => {
          c.fillStyle = '#0e141b';
          c.fillRect(0, 0, w, h);
          c.textBaseline = 'middle';
          if (!rounds.length) {
            c.fillStyle = '#ffc466';
            c.font = uiFont(52);
            c.textAlign = 'center';
            const need = [eye ? '' : '眼', brain ? '' : '脑'].filter(Boolean).join('和');
            c.fillText(need ? `控制器还缺${need}` : '按「试跑」，看它拼 12 盘', w / 2, h * 0.4);
            c.font = uiFont(32, 500);
            c.fillStyle = '#b5c3cf';
            c.fillText(need ? '点一个零件，或者拖到插座上' : '每一盘都是陌生人写的字', w / 2, h * 0.7);
            return;
          }
          let x = w * 0.03;
          for (const e of ['done', 'asked', 'repeat', 'stuck', 'wrong'] as const) {
            const n = rounds.filter((r) => r.ending === e).length;
            if (!n) continue;
            c.textAlign = 'left';
            c.fillStyle = LAMP[e];
            c.font = uiFont(58, 700);
            c.fillText(String(n), x, h * 0.2);
            x += c.measureText(String(n)).width + 12;
            c.font = uiFont(31, 500);
            c.fillStyle = '#dbe4ec';
            c.fillText(ENDING_TEXT[e], x, h * 0.215);
            x += c.measureText(ENDING_TEXT[e]).width + 42;
          }
          // work done per board, on a scale that runs to four times the allowance
          const left = w * 0.03, right = w * 0.97, y = h * 0.56;
          const at = (v: number) => left + (right - left) * Math.min(1, v / (BUDGET * 4));
          c.fillStyle = '#1b2530';
          c.beginPath(); c.roundRect(left, y, right - left, 26, 13); c.fill();
          c.fillStyle = spent > BUDGET ? '#ff6f61' : '#58d391';
          c.beginPath(); c.roundRect(left, y, Math.max(26, at(spent) - left), 26, 13); c.fill();
          c.fillStyle = '#ffffff';
          c.fillRect(at(BUDGET) - 2, y - 12, 4, 50);
          c.font = uiFont(31, 500);
          c.fillStyle = '#dbe4ec';
          c.fillText(`上限 ${formatOps(BUDGET)}`, at(BUDGET) + 14, y - 20);
          c.textAlign = 'right';
          c.fillText(`平均每盘 ${counted(spent, '次')}运算`, right, y - 20);
          c.textAlign = 'left';
          c.fillStyle = '#b5c3cf';
          c.font = uiFont(31, 500);
          c.fillText(explain(shown, rounds[shown]), left, h * 0.87);
        }}
      />
    </group>
  );
}

export function BuildStation({ state, dispatch, live }: { state: ArmState; dispatch: Go; live: boolean }) {
  const { parts, exam } = state;
  const [pick, setPick] = useState<number | null>(null);
  const free = live && !exam?.running;
  const inside = (p: Part) => (p.slot === 'rule' ? parts.rule : parts[p.slot] === p.id);
  const set = (p: Part, on: boolean) => {
    setPick(null);
    if (p.slot === 'rule') dispatch({ type: 'partRule', on });
    else if (p.slot === 'eye') dispatch({ type: 'eye', eye: on ? (p.id as never) : null });
    else dispatch({ type: 'brain', brain: on ? (p.id as never) : null });
  };
  const stopAt = STOPS.indexOf(parts.stop as (typeof STOPS)[number]);
  const passed = exam && !exam.running && exam.rounds.length === EXAM.length;
  return (
    <group>
      {EXAM.map((_, i) => (
        <TestBoard key={i} i={i} round={exam?.rounds[i]} chosen={pick === i} live={live} onPick={() => setPick(i)} />
      ))}
      <Report state={state} pick={pick} />
      {/* the controller: a long case with three sockets */}
      <Block mat="blackSteel" size={[10.1, 0.22, 3.0]} position={[-0.95, 0.11, 3.85]} bevel={0.07} />
      {(Object.keys(SOCKET) as Slot[]).map((s) => {
        const [x, , z] = SOCKET[s];
        const full = s === 'rule' ? parts.rule : parts[s] !== null;
        return (
          <group key={s} position={[x, 0.225, z]}>
            <Block mat="aluminium" size={[1.6, 0.06, 1.3]} bevel={0.03} cast={false} />
            <Block mat="rubber" size={[1.36, 0.07, 1.06]} position={[0, 0.01, 0]} cast={false} />
            {full ? null : <Engraving glow text={SLOT_NAME[s]} height={0.5} color="#7c8b99" position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} />}
            <mesh position={[0, 0.05, 0.6]}>
              <boxGeometry args={[1.3, 0.03, 0.05]} />
              <meshBasicMaterial color={full ? '#58d391' : '#39434e'} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
      {PARTS.map((p) => (
        <Cartridge key={p.slot + p.id} part={p} inside={inside(p)} live={free} onSet={(on) => set(p, on)} />
      ))}
      <Knob position={[5.35, 0, 3.35]} radius={0.5} value={stopAt / (STOPS.length - 1)} steps={STOPS.length} disabled={!free} onChange={(v) => dispatch({ type: 'stop', value: STOPS[Math.round(v * (STOPS.length - 1))] })}>
        <Tag text={parts.stop ? `不到 ${Math.round(parts.stop * 100)}% 停手` : '从不停手'} z={0.98} w={1.9} />
      </Knob>
      <PushButton position={[7.35, 0, 3.35]} radius={0.52} color="#4fd18b" lit={Boolean(parts.eye && parts.brain && !exam)} disabled={!free || !parts.eye || !parts.brain} onPress={() => (setPick(null), dispatch({ type: 'exam' }))}>
        <Tag text={exam?.running ? `第 ${exam.rounds.length + 1} 盘` : passed ? '再试跑' : '试跑'} z={0.98} w={1.25} />
      </PushButton>
    </group>
  );
}
