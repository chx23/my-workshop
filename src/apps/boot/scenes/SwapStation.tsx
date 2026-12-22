import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Forged, type Forge } from '../../../platform/exhibits/forge.tsx';
import { PushButton } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Carry } from '../../../platform/three/kit/handling.tsx';
import { codeFont, Painting, uiFont } from '../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { listing } from '../engine/listing.ts';
import { hex } from '../engine/load.ts';
import { answers, BY_SYSTEM, JOBS, SWAP_REGS, SWAP_SOURCE, takeTurns, type SwapRun } from '../engine/swap.ts';
import { PC, type Saved } from '../engine/system.ts';
import { culprit, HARM_NAME, HARMS, listOf, outcome, regName, SECONDS, swapOf, thousands, type BootState } from '../model.ts';
import { HUE, Plate, portion, Signs, Target, type StationProps } from './parts.tsx';

const OWN = ['#ffb35c', '#7fd0f5'] as const;
const STEP = 1.62;
const xOf = (r: Saved) => (SWAP_REGS.indexOf(r) - (SWAP_REGS.length - 1) / 2) * STEP;
/** Rows of the bench: the first program's slots, the processor, the second program's slots. */
const ROW = { a: -2.75, cpu: 0, b: 3.1 } as const;
const LEAN = 0.3;
const TOP = 0.42;

/** What each program had in its registers when the player's change begins, and what it finds again. */
const values = (() => {
  let v: readonly (readonly number[])[] | null = null;
  return () => {
    if (v) return v;
    const { run } = takeTurns(SWAP_REGS), c = run.changes[BY_SYSTEM];
    return (v = [run.frames.filter((f) => f.t < c.t && f.doing === 0).at(-1)!.regs, run.frames.find((f) => f.t >= c.end && f.doing === 1)!.regs]);
  };
})();
/** The program counter as the listing beside it writes addresses. */
const shown = (r: Saved, n: number) => (r === PC ? hex(n).slice(2) : thousands(n));

function forgeBench(f: Forge) {
  const w = SWAP_REGS.length * STEP;
  // the open processor: green carrier, gold contacts, steel frame
  f.block('plastic', [w + 1.7, 0.3, 2.7], [0, 0, ROW.cpu], { tint: '#1c4a39', r: 0.05 });
  f.block('steel', [w + 0.7, 0.24, 2.0], [0, 0.18, ROW.cpu], { tint: '#aeb6bf', r: 0.06 });
  for (let i = 0; i < 40; i += 1) for (const s of [-1, 1]) f.block('brass', [0.14, 0.04, 0.24], [(i - 19.5) * 0.28, 0.17, ROW.cpu + s * 1.17], { r: 0.01, tint: '#d8ad55' });
  for (const z of [ROW.a, ROW.b]) {
    // a memory module lying on its back, with one slot for every register
    f.block('plastic', [w + 1.7, 0.2, 2.2], [0, -0.02, z], { tint: '#0e2a22', r: 0.04 });
    const edge = z < 0 ? -1.02 : 1.02;
    for (let i = 0; i < 44; i += 1) if (i !== 18) f.block('brass', [0.16, 0.23, 0.36], [(i - 21.5) * 0.25, -0.02, z + edge], { r: 0.01, tint: '#d8ad55' });
  }
  for (const r of SWAP_REGS) for (const z of [ROW.a, ROW.cpu, ROW.b]) {
    const y = z === 0 ? 0.31 : 0.1;
    for (const s of [-1, 1]) {
      f.block('plastic', [1.46, 0.2, 0.1], [xOf(r), y + 0.06, z + s * 0.68 + (z === 0 ? 0.05 : 0)], { tint: '#15181e', r: 0.02 });
      f.block('plastic', [0.1, 0.2, 1.4], [xOf(r) + s * 0.68, y + 0.06, z + (z === 0 ? 0.05 : 0)], { tint: '#15181e', r: 0.02 });
    }
    f.block('blackSteel', [1.3, 0.04, 1.3], [xOf(r), y, z + (z === 0 ? 0.05 : 0)], { tint: '#0c0f13', r: 0.01 });
    for (let i = 0; i < 4; i += 1) for (const s of [-1, 1]) f.block('brass', [0.12, 0.05, 0.4], [xOf(r) + (i - 1.5) * 0.26, y + 0.03, z + s * 0.34], { r: 0.01 });
  }
  for (const x of [-w / 2 - 0.6, w / 2 + 0.6]) for (const z of [-3.6, -1.9, -1.1, 1.1, 1.9, 3.6]) f.turned('steel', [[0, 0.16], [0.16, 0.14], [0.22, 0.04], [0.22, 0]], [x, 0.12, z]);
  for (const x of [-w / 2 - 0.3, w / 2 + 0.3]) f.block('blackSteel', [0.4, 0.5, 9.0], [x, -0.36, 0.1], { tint: '#232932', r: 0.06 });
}

/** One register with a value in it. Its colour says whose value it is. */
function Value({ r, job, at, dock, disabled, wrong, onMove }: { r: Saved; job: 0 | 1; at: V3; dock: V3 | null; disabled: boolean; wrong: boolean; onMove: () => void }) {
  return (
    <Carry at={at} docks={dock ? [{ id: 'home', at: dock, radius: 1.2 }] : []} disabled={disabled} onDrop={(d) => (d ? onMove() : sfx('error', { gain: 0.5 }))} onTap={() => (dock ? (sfx('relay'), onMove()) : sfx('error', { gain: 0.5 }))}>
      {({ hot, held }) => (
        <group>
          <Block mat="ceramic" tint={wrong ? '#e07a62' : hot || held ? '#f7e6c4' : job ? '#8fbdd4' : '#dba860'} size={[1.2, 0.5, 1.2]} bevel={0.09} />
          <mesh position={[0, 0.0, 0]} raycast={() => undefined}>
            <boxGeometry args={[1.225, 0.14, 1.225]} />
            <meshBasicMaterial color={wrong ? HUE.bad : OWN[job]} toneMapped={false} />
          </mesh>
          <Engraving glow text={shown(r, values()[job][r])} height={0.62} weight={700} color="#140e08" position={[0, 0.256, 0]} rotation={[-Math.PI / 2, 0, 0]} />
        </group>
      )}
    </Carry>
  );
}

const CODE = JOBS.map((j, i) => {
  const all = listing(SWAP_SOURCE), from = all.findIndex((l) => l.mark === j.start), to = i + 1 < JOBS.length ? all.findIndex((l) => l.mark === JOBS[i + 1].start) : all.length;
  return all.slice(from, to);
});
const SHEET = { w: 5.6, h: 5.9, px: 112, top: 0.86, row: 0.4 } as const;

/** The program on paper, with a bookmark that shows where it is. Below: what it came to. */
function Sheet({ job, r, state, clock }: { job: 0 | 1; r: SwapRun | null; state: BootState; clock: StationProps['clock'] }) {
  const mark = useRef<THREE.Group>(null);
  const turning = state.busy === 'turning';
  const run = (turning ? takeTurns(listOf(state.leave)) : r)?.run ?? null;
  const show = !turning && r ? r : null, bad = show ? culprit(show) : null;
  const guilty = bad && bad.job === job ? run!.foreign!.pc : -1;
  const still = values()[job][PC];
  useFrame(() => {
    let pc = still;
    if (turning && run) {
      const b = portion(clock, SECONDS.turning) * run.beats;
      // the last line this program was at
      for (const f of run.frames) {
        if (f.t > b) break;
        if (f.doing === job) pc = f.pc;
      }
    } else if (show) pc = guilty >= 0 ? guilty : CODE[job].at(-1)!.address;
    const i = CODE[job].findIndex((l) => l.address === pc);
    mark.current!.visible = i >= 0;
    if (i >= 0) mark.current!.position.y += (SHEET.h / 2 - SHEET.top - (i + 0.5) * SHEET.row - mark.current!.position.y) * 0.4;
  });
  const value = show?.results[job] ?? null, right = show?.right[job];
  return (
    <group position={[job ? 9.5 : -8.5, 2.6, 3.1]} rotation={[-0.42, job ? -0.28 : 0.28, 0]} scale={0.88}>
      <Block mat="aluminium" tint="#5b6673" size={[SHEET.w + 0.3, SHEET.h + 0.3, 0.16]} position={[0, 0, -0.1]} bevel={0.06} />
      <Painting
        lit
        width={SHEET.w}
        height={SHEET.h}
        px={SHEET.px}
        text="甲乙从加到算的次方得到该是没有结果还跑0123456789"
        deps={[job, guilty, value, right, show]}
        draw={(c, w, h) => {
          const u = SHEET.px;
          c.fillStyle = '#0c131b';
          c.fillRect(0, 0, w, h);
          c.fillStyle = OWN[job];
          c.fillRect(0, 0, w, 0.1 * u);
          c.textBaseline = 'middle';
          c.font = uiFont(0.42 * u, 700);
          c.fillText(`${JOBS[job].name}：${JOBS[job].task}`, 0.3 * u, 0.5 * u);
          CODE[job].forEach((l, i) => {
            const y = (SHEET.top + (i + 0.5) * SHEET.row) * u;
            if (l.address === guilty) {
              c.fillStyle = '#7a1f12';
              c.fillRect(0, y - (SHEET.row * u) / 2, w, SHEET.row * u);
            }
            c.font = codeFont(0.31 * u, 600);
            c.fillStyle = '#7d93a3';
            c.fillText(hex(l.address).slice(2), 0.3 * u, y);
            c.fillStyle = l.address === guilty ? '#ffe2d8' : '#e4eef2';
            c.fillText(l.text, 1.35 * u, y);
          });
          c.fillStyle = show ? (right ? '#12392b' : '#4a170e') : '#141d27';
          c.fillRect(0, h - 0.96 * u, w, 0.96 * u);
          c.textAlign = 'center';
          c.font = uiFont(0.42 * u, 700);
          c.fillStyle = show ? (right ? HUE.good : '#ff9b84') : '#9fb2be';
          c.fillText(show ? (right ? `得到 ${thousands(value!)} ✓` : `得到 ${value === null ? '不出' : thousands(value)}，该是 ${thousands(answers()[job])}`) : '还没有结果', w / 2, h - 0.48 * u);
        }}
      />
      <group ref={mark} position={[-SHEET.w / 2 - 0.12, 0, 0.04]}>
        <mesh rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.17, 0.34, 3]} />
          <meshBasicMaterial color={OWN[job]} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

/** Whose turn it was, beat by beat, and what came of it. */
function Turns({ state, clock }: StationProps) {
  const cover = useRef<THREE.Mesh>(null);
  const turning = state.busy === 'turning';
  const r = turning ? takeTurns(listOf(state.leave)) : swapOf(state);
  const o = turning ? null : outcome(state);
  const bad = !turning && r ? culprit(r) : null;
  const w = 12.6, h = 3.0;
  useFrame(() => {
    const k = turning ? portion(clock, SECONDS.turning) : 1;
    cover.current!.visible = k < 1;
    cover.current!.scale.x = Math.max(0.001, 1 - k);
    cover.current!.position.x = ((w - 0.6) * k) / 2;
  });
  const first = r ? (o?.ok ? (state.ran === 'none' ? ['两个答案，都和单独跑一样', state.guess.harm === null ? '猜一猜：漏存一个会怎样？' : state.leave === null ? '点 CPU 上的一格，漏存它' : `封住 ${regName(state.leave)}，它不会被存走`] : [`漏存 ${regName(state.ran as Saved)}，没有出错`, state.shown.swap ? '两个程序恰好都没有用到它' : '两个程序都没用到它。再漏存一个用到的']) : bad ? [`漏存 ${regName(state.ran as Saved)}，算错了，也没有报错`, ...clip(bad.text)] : []) : ['时间片到，轮到乙了', '先存甲的值，再取乙的值'];
  return (
    <group position={[0.8, 4.35, -5.7]} rotation={[-0.34, 0, 0]}>
      <Block mat="aluminium" tint="#5b6673" size={[w + 0.3, h + 0.3, 0.2]} position={[0, 0, -0.12]} bevel={0.06} />
      <Painting
        lit
        width={w}
        height={h}
        px={100}
        text={first.join('')}
        deps={[r, first.join(), turning]}
        draw={(c, W, H) => {
          c.fillStyle = '#0a1016';
          c.fillRect(0, 0, W, H);
          if (r) {
            const { doing, beats } = r.run, col = (W - 60) / beats;
            for (let t = 1; t <= beats; t += 1) {
              c.fillStyle = doing[t] < 2 ? OWN[doing[t]] : '#4a5560';
              c.fillRect(30 + (t - 1) * col, 22, col + 0.6, 46);
            }
            const f = turning ? null : r.run.foreign;
            if (f) {
              c.fillStyle = '#ff4a30';
              c.fillRect(30 + f.t * col - 3, 10, 7, 70);
            }
          }
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          const y0 = r ? 88 : 30, row = (H - y0 - 14) / Math.max(1, turning ? 1 : first.length);
          (turning ? ['轮流在跑，灰色是在换寄存器'] : first).forEach((t, i) => {
            c.font = uiFont(Math.min(48, row * 0.78), i ? 600 : 700);
            c.fillStyle = i ? '#dfe9ee' : o && !o.ok ? '#ff9b84' : o ? HUE.good : HUE.amber;
            c.fillText(t, W / 2, y0 + row * (i + 0.5), W - 50);
          });
        }}
      />
      <mesh ref={cover} position={[0, 1.05, 0.015]} raycast={() => undefined}>
        <planeGeometry args={[w - 0.6, 0.62]} />
        <meshBasicMaterial color="#0a1016" toneMapped={false} />
      </mesh>
    </group>
  );
}
/** Breaks a sentence in two at the comma nearest to its middle. */
function clip(text: string): string[] {
  const cuts = [...text].flatMap((ch, i) => (ch === '，' ? [i + 1] : []));
  const at = cuts.sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2))[0];
  return at && text.length > 26 ? [text.slice(0, at), text.slice(at)] : [text];
}

export function SwapStation(props: StationProps) {
  const { state, dispatch, live, clock } = props;
  const { busy, saved, loaded, whole, leave, guess, tried } = state;
  const free = live && !busy, r = swapOf(state);
  const lampMat = useRef<THREE.MeshBasicMaterial>(null);
  const colors = useMemo(() => OWN.map((c) => new THREE.Color(c).multiplyScalar(1.4)), []);
  const run = busy === 'turning' ? takeTurns(listOf(leave)).run : null;
  useFrame(() => {
    const d = run ? run.doing[Math.min(run.beats, Math.round(portion(clock, SECONDS.turning) * run.beats))] : loaded.length === SWAP_REGS.length ? 1 : saved.length ? 9 : 0;
    if (d < 2) lampMat.current!.color.copy(colors[d]);
    else lampMat.current!.color.set('#46515c');
  });
  const choosing = whole && guess.harm !== null;
  const pick = (reg: Saved) => dispatch({ type: 'leave', reg });
  const y = (z: number) => (z === ROW.cpu ? 0.61 : TOP);
  const place = (reg: Saved, z: number): V3 => [xOf(reg), y(z), z === ROW.cpu ? z + 0.05 : z];
  return (
    <group>
      <group position={[0.8, 1.55, 0.7]} rotation={[LEAN, 0, 0]}>
        <Forged name="boot-room-swap-bench" make={forgeBench} />
        <mesh position={[0, 0.32, ROW.cpu + 1.02]} raycast={() => undefined}>
          <boxGeometry args={[SWAP_REGS.length * STEP + 0.4, 0.06, 0.05]} />
          <meshBasicMaterial ref={lampMat} toneMapped={false} />
        </mesh>
        {SWAP_REGS.map((reg) => {
          const kept = whole && leave === reg, out = saved.includes(reg) && !kept, back = loaded.includes(reg) && !kept;
          return (
            <group key={reg}>
              {choosing ? (
                <Target position={[xOf(reg), 0.2, ROW.cpu]} size={[1.5, 1.0, 2.0]} active={free} onPress={() => (sfx('press'), pick(reg))}>
                  {(hot) => (
                    <mesh position={[0, 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => undefined}>
                      <ringGeometry args={[0.98, 1.04, 4, 1, Math.PI / 4]} />
                      <meshBasicMaterial color={hot ? '#ffe3a3' : '#51606c'} toneMapped={false} />
                    </mesh>
                  )}
                </Target>
              ) : null}
              <Value r={reg} job={0} at={place(reg, out ? ROW.a : ROW.cpu)} dock={place(reg, ROW.a)} disabled={!free || out || whole} wrong={kept && state.ran === reg && !busy && r !== null && !r.right.every(Boolean)} onMove={() => dispatch({ type: 'save', reg })} />
              <Value r={reg} job={1} at={place(reg, back ? ROW.cpu : ROW.b)} dock={out ? place(reg, ROW.cpu) : null} disabled={!free || back || whole} wrong={false} onMove={() => dispatch({ type: 'load', reg })} />
              <Engraving text={regName(reg)} height={0.5} weight={700} color="#eef4f0" position={[xOf(reg), 0.2, ROW.cpu + 1.66]} rotation={[-0.9, 0, 0]} glow />
              {kept ? <Tape at={[xOf(reg), 0.9, ROW.cpu + 0.56]} /> : null}
            </group>
          );
        })}
        <Plate text="甲的格子" position={[-SWAP_REGS.length * STEP * 0.5 - 1.3, 0.3, ROW.a]} rotation={[-0.75, 0, 0]} width={2.1} height={0.46} color={OWN[0]} />
        <Plate text="CPU" position={[-SWAP_REGS.length * STEP * 0.5 - 1.3, 0.3, ROW.cpu]} rotation={[-0.75, 0, 0]} width={1.4} height={0.46} />
        <Plate text="乙的格子" position={[-SWAP_REGS.length * STEP * 0.5 - 0.75, 0.3, ROW.b]} rotation={[-0.75, 0, 0]} width={2.1} height={0.46} color={OWN[1]} />
      </group>
      <Sheet job={0} r={r} state={state} clock={clock} />
      <Sheet job={1} r={r} state={state} clock={clock} />
      <Turns {...props} />
      <Signs {...props} />
      {whole && !tried.length ? HARMS.map((h, i) => <Plate key={h} text={HARM_NAME[h]} position={[[-8.4, -5.1, -0.7][i], 0.45, 7.3]} width={[2.2, 2.8, 4.8][i]} height={0.5} on={guess.harm === h} onPress={free ? () => (sfx('press'), dispatch({ type: 'guess', patch: { harm: h } })) : undefined} />) : null}
      {!whole ? (
        <>
          <PushButton position={[-1.5, 0, 7.3]} radius={0.52} color="#5fd8ff" disabled={!free || !loaded.length || loaded.length === SWAP_REGS.length} onPress={() => dispatch({ type: 'rest' })} />
          <Plate text="剩下的照做" position={[-3.9, 0.42, 7.3]} width={2.9} height={0.5} />
        </>
      ) : null}
      <PushButton position={[8.9, 0, 7.1]} radius={0.66} color={HUE.amber} lit={free && (whole ? leave !== null && state.ran !== leave : loaded.length === SWAP_REGS.length)} disabled={!free || (whole ? leave === null : loaded.length < SWAP_REGS.length)} onPress={() => dispatch({ type: 'run' })} />
      <Plate text={whole && leave !== null ? `漏存 ${regName(leave)}，再跑` : '继续运行'} position={[6.2, 0.42, 7.3]} width={3.3} height={0.5} />
    </group>
  );
}

/** Striped tape over a register nobody will put away. */
function Tape({ at }: { at: V3 }) {
  return (
    <group position={[...at]} rotation={[-Math.PI / 2, 0, 0.12]}>
      <Painting
        width={1.75}
        height={0.3}
        px={90}
        deps={[]}
        draw={(c, w, h) => {
          c.fillStyle = '#e8b52e';
          c.fillRect(0, 0, w, h);
          c.fillStyle = '#17150f';
          for (let x = -h; x < w; x += 34) {
            c.beginPath();
            c.moveTo(x, h);
            c.lineTo(x + h, 0);
            c.lineTo(x + h + 16, 0);
            c.lineTo(x + 16, h);
            c.fill();
          }
        }}
      />
    </group>
  );
}
