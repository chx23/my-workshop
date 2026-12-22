import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Forged, type Forge } from '../../../platform/exhibits/forge.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Block, type DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { Slider } from '../../../platform/three/kit/handling.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { Painting, uiFont } from '../../../platform/three/kit/Painting.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { bitsOf, show, sum, weigh } from '../engine/knapsack.ts';
import { MARK_NAME, perSecond, sayGuess, SLOWED, tryAll, waysOf } from '../engine/search.ts';
import { ASKED, canReveal, OVERHEARD, spans, unguessed, type LockState, type Small } from '../model.ts';
import { Counter, Keys, Signpost } from './fittings.tsx';
import type { StationProps } from './HallStation.tsx';
import { SECONDS, WALL } from './layout.ts';
import { BankKey, DigitWheel, girth, Readout, TOP, Weight } from './parts.tsx';
import { CopperLamp } from './Rooms.tsx';

const SOFT = '#e3cfae', GOOD = '#7ff0b2';
/** Every message there is, tried once by the engine; the machine only plays it back. */
const FOUND = { 4: tryAll(OVERHEARD[4].weights, OVERHEARD[4].goal), 10: tryAll(OVERHEARD[10].weights, OVERHEARD[10].goal) } as const;

function guessLines(s: LockState): DisplayLine[] {
  const { goal, weights } = OVERHEARD[s.bag], n = weights.length;
  if (s.pace) return [{ text: '每多一个砝码，放法多一倍', size: 0.42 }, { text: `${ASKED[0]} 个是实测，每秒 ${Math.round(perSecond(s.pace) / 1e4).toLocaleString('en-US')} 万种`, size: 0.32, color: SOFT }, { text: `${ASKED[1]} 个和 ${ASKED[2]} 个照这个速度外推`, size: 0.32, color: SOFT }];
  if (s.timing) return [{ text: `真的在试 ${ASKED[0]} 个砝码`, size: 0.42 }, { text: `${waysOf(ASKED[0]).toLocaleString('en-US')} 种`, size: 0.32, color: SOFT }];
  if (s.spinning) return [{ text: `哪几个加起来是 ${goal}？`, size: 0.42 }, { text: '一种一种地试', size: 0.32, color: SOFT }];
  if (!s.ran[s.bag]) return [{ text: `只听到总重 ${goal}`, size: 0.42 }, { text: `是哪几个砝码？按“试 ${n} 个”`, size: 0.32, color: SOFT }];
  const { tries, hits } = FOUND[s.bag], left = unguessed(s);
  return [
    { text: `${tries.toLocaleString('en-US')} 种试完，${hits.length} 种重 ${goal}`, size: 0.42, color: GOOD },
    { text: hits.map((v) => show(bitsOf(v, n))).join(' 和 '), size: 0.32, color: SOFT },
    // how fast a real machine is, then what is still missing before the answer may be seen
    { text: left.length === ASKED.length ? SLOWED : left.length ? `${left.join('、')} 个还没猜要多久` : '三个都猜了，按“揭晓”', size: 0.32, color: SOFT },
  ];
}

const FRAME = { x: -0.7, half: 6.75, beam: 6.2, rest: 3.42, gauge: 2.62 } as const;
const LIFT = 0.82;

export function GuessStation({ state: s, dispatch, live }: StationProps) {
  const lines = useMemo(() => guessLines(s), [s]);
  const busy = !live || s.spinning !== null || s.timing;
  const answers = s.pace ? spans(s.pace) : null;
  return (
    <group>
      <CopperLamp position={[FRAME.x, 9.6, 1.4]} drop={9} spread={3.8} />
      <Machine key={s.bag} bag={s.bag} spinning={s.spinning === s.bag} ran={s.ran[s.bag]} />
      <Readout position={[1.3, 2.24, 2.4]} lines={lines} width={7.4} height={1.26} />
      <Horn />
      <Signpost state={s} live={live} onGo={(probe) => dispatch({ type: 'probe', probe })} />
      <Counter warm={false}>
        <group position={[-1.2, 0.62, -0.32]} rotation={[0.5, 0, 0]}>
          <Block mat="brass" size={[10.0, 0.1, 1.96]} position={[0, -0.12, 0]} bevel={0.04} />
          <Block mat="enamel" tint="#173431" size={[9.86, 0.12, 1.84]} position={[0, -0.07, 0]} bevel={0.04} />
          {ASKED.map((n, i) => {
            const z = (i - 1) * 0.58, a = answers?.[i], mark = s.guess[n], guess = mark === null ? '' : sayGuess(mark);
            return (
              <group key={n} position={[0, 0, z]}>
                <Engraving text={`${n} 个`} height={0.36} weight={700} color="#f2e2bf" position={[-4.42, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} />
                {/* flatter than usual: three rails share one board, and each must answer for itself */}
                <group scale={[1, 0.6, 0.68]}><Slider position={[-0.75, 0, 0]} length={LONG} steps={MARK_NAME.length} value={mark === null ? PARKED : mark / LAST} disabled={busy || s.pace !== null} onChange={(v) => dispatch({ type: 'guess', n, mark: Math.round(v * LAST) })} /></group>
                {a ? <Bar at={a.at / LAST} late={i * 0.5} /> : null}
                <Engraving text={guess || '猜一猜'} height={a ? 0.27 : 0.34} weight={600} color={guess ? '#ffd691' : '#b9a67f'} position={[a ? 2.8 : 3.42, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} />
                {a ? <Engraving text={a.text} height={0.34} weight={600} color="#8df5bb" position={[4.27, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} /> : null}
              </group>
            );
          })}
        </group>
        <Keys>
          {/* both rows stay clear of the strip at the lower edge of the page */}
          <group position={[0.1, 0, -0.64]}>
            {([4, 10] as const).map((bag, i) => (
              <BankKey key={bag} position={[(i - 0.5) * 1.82, 0, 0]} width={1.64} depth={0.72} text={`试 ${bag} 个`} disabled={busy} onPress={() => dispatch({ type: 'spin', bag })} />
            ))}
          </group>
          <BankKey position={[0.1, 0, 0.2]} width={3.46} depth={0.68} main text="揭晓" disabled={!live || !canReveal(s)} onPress={() => dispatch({ type: 'reveal' })} />
        </Keys>
      </Counter>
    </group>
  );
}
const LONG = 5.0, LAST = MARK_NAME.length - 1;
/** Before the guess the slide waits off the left end of the rail, so that the first mark can be chosen like any other. */
const PARKED = -0.076;
const glow = new THREE.MeshBasicMaterial({ color: '#46e08f', toneMapped: false });
/** The answer, drawn along the player's own rail. */
function Bar({ at, late }: { at: number; late: number }) {
  const ref = useRef<THREE.Mesh>(null), t = useRef(-late);
  useFrame((_, dt) => {
    t.current += dt;
    const k = stageBridge.motionReduced() ? 1 : 1 - Math.exp(-2.6 * Math.max(0, t.current)), w = Math.max(0.05, at * LONG * k);
    ref.current!.scale.x = w;
    ref.current!.position.x = -0.75 - LONG / 2 + w / 2;
  });
  return (
    <mesh ref={ref} position={[0, 0.06, 0.2]} material={glow}>
      <boxGeometry args={[1, 0.05, 0.08]} />
    </mesh>
  );
}

function forgeHorn(f: Forge) {
  // held against the wall, wide end first
  const horn: [number, number][] = [];
  for (let i = 0; i <= 16; i += 1) horn.push([0.09 + 0.95 * Math.exp(-i * 0.26), i * 0.16]);
  f.turned('brass', horn, [0, 0, 0], { rot: [Math.PI / 2, 0, 0], sides: 64 });
  f.turned('brass', horn.map(([r, y]): [number, number] => [r - 0.03, y + 0.012]).reverse(), [0, 0, 0], { rot: [Math.PI / 2, 0, 0], sides: 64 });
  f.ring('brass', 1.04, 0.045, [0, 0, 0.02], { rot: [Math.PI / 2, 0, 0], sides: 64 });
  f.tube('brass', [[0, 0, 2.5], [0, 0.02, 2.9], [0, 0.3, 3.05], [0, 0.55, 2.95]], 0.09, { steps: 20 });
  f.turned('blackSteel', [[0, 0.16], [0.26, 0.14], [0.2, 0], [0.1, -0.1], [0, -0.1]], [0, 0.66, 2.93]);
  f.rod('blackSteel', 0.05, 2.5, [0, -1.4, 1.5]);
  f.ring('blackSteel', 0.2, 0.04, [0, 0, 1.5], { rot: [Math.PI / 2, 0, 0] });
  for (let k = 0; k < 3; k += 1) f.rod('blackSteel', 0.045, 1.0, [0.34 * Math.cos(k * 2.094 + 0.5), -2.4, 1.5 + 0.34 * Math.sin(k * 2.094 + 0.5)], { rot: [0.7 * Math.sin(k * 2.094 + 0.5), 0, -0.7 * Math.cos(k * 2.094 + 0.5)].map((v, i) => (i === 0 ? -v : -v)) as [number, number, number] });
}
/** An ear against the wall: all it hears is how heavy the load was. */
function Horn() {
  return (
    <group position={[8.2, 2.85, WALL + 0.15]}>
      <group rotation={[0, 0.55, 0]}><Forged name="lock:horn" make={forgeHorn} /></group>
      <group position={[3.0, -1.72, 0.12]}>
        <Block mat="enamel" tint="#efe4ca" size={[2.5, 1.12, 0.1]} bevel={0.03} />
        <Engraving text="隔着墙" height={0.38} weight={700} color="#2a1a06" position={[0, 0.25, 0.06]} />
        <Engraving text="只听得到总重" height={0.36} weight={700} color="#2a1a06" position={[0, -0.24, 0.06]} />
      </group>
    </group>
  );
}

/** Each weight hangs on a rod of its own. Rod down: it counts. The rods go through all patterns as a binary counter does. */
function Machine({ bag, spinning, ran }: { bag: Small; spinning: boolean; ran: boolean }) {
  const { weights, goal } = OVERHEARD[bag], n = weights.length, all = 2 ** n, full = sum(weights);
  const pitch = n > 6 ? 1.27 : 2.3;
  const rods = useRef<(THREE.Group | null)[]>([]);
  const pointer = useRef<THREE.Group>(null), lamp = useRef<THREE.MeshBasicMaterial>(null);
  const run = useRef({ t: 0, on: false, v: ran ? FOUND[bag].hits[0] : 0, count: ran ? all : 0, flash: 0 });
  const xOf = (load: number) => (load / full - 0.5) * (FRAME.half * 2 - 1.3);
  useFrame((_, raw) => {
    const r = run.current, dt = Math.min(raw, 0.05);
    if (spinning && !r.on) Object.assign(r, { t: 0, on: true, v: 0, count: 0 });
    if (spinning) {
      r.t += dt / (SECONDS.spin[bag] - 0.25);
      const v = Math.min(all - 1, Math.floor(r.t * all));
      if (v !== r.v || !r.count) {
        for (const hit of FOUND[bag].hits) if (hit > r.v && hit <= v) {
          r.flash = 1;
          sfx('success', { gain: 0.35 });
        }
        if (v % (all / 16) === 0 || n < 6) sfx('tick', { gain: 0.35, pitch: 0.8 + (0.6 * v) / all });
        r.v = v;
        r.count = v + 1;
      }
    } else if (r.on || ran) {
      r.on = false;
      r.v = FOUND[bag].hits[0];
      r.count = all;
      r.flash = 1;
    }
    r.flash = Math.max(0, r.flash - dt * 1.6);
    const still = stageBridge.motionReduced(), k = still ? 1 : 1 - Math.exp(-(n > 6 ? 30 : 20) * dt);
    let load = 0;
    for (let i = 0; i < n; i += 1) {
      const on = (r.v >> (n - 1 - i)) & 1;
      if (on) load += weights[i];
      const g = rods.current[i]!;
      g.position.y += ((on ? 0 : LIFT) - g.position.y) * k;
    }
    pointer.current!.position.x += (xOf(load) - pointer.current!.position.x) * k;
    lamp.current!.color.setRGB(0.05 + 0.35 * r.flash + (load === goal ? 0.12 : 0), 0.14 + 1.0 * r.flash + (load === goal ? 0.75 : 0), 0.08 + 0.5 * r.flash + (load === goal ? 0.4 : 0));
  });
  const wide = FRAME.half * 2;
  return (
    <group position={[FRAME.x, 0, WALL + 0.62]}>
      {[-1, 1].map((k) => (
        <group key={k} position={[k * FRAME.half, 0, 0]}>
          <Block mat="blackSteel" size={[0.42, 6.5, 0.5]} position={[0, 3.25, 0]} bevel={0.06} />
          <Block mat="brass" size={[0.6, 0.16, 0.66]} position={[0, 5.86, 0]} bevel={0.04} />
          <Block mat="brass" size={[0.7, 0.3, 0.76]} position={[0, 0.15, 0]} bevel={0.05} />
        </group>
      ))}
      <Block mat="blackSteel" size={[wide + 0.7, 0.5, 0.62]} position={[0, FRAME.beam, 0]} bevel={0.06} />
      <Block mat="brass" size={[wide + 0.3, 0.07, 0.68]} position={[0, FRAME.beam - 0.28, 0]} bevel={0.02} />
      <Block mat="brass" size={[wide - 0.4, 0.14, 0.9]} position={[0, FRAME.rest - 0.08, 0.05]} bevel={0.04} />
      {weights.map((w, i) => {
        const r = n > 6 ? 0.47 : girth(w);
        return (
          <group key={i} position={[(i - (n - 1) / 2) * pitch, FRAME.rest, 0.05]}>
            <group ref={(g) => void (rods.current[i] = g)} position={[0, LIFT, 0]}>
              <Weight value={w} radius={r} />
              <mesh position={[0, TOP * r + 0.86, 0]} material={material('steel')} castShadow>
                <cylinderGeometry args={[0.045, 0.045, 1.8, 12]} />
              </mesh>
            </group>
          </group>
        );
      })}
      {/* how much what is down weighs, against what was overheard */}
      <group position={[0, FRAME.gauge, 0.1]}>
        <Block mat="walnut" tint="#7a5f49" size={[wide - 0.5, 0.74, 0.14]} position={[0, -0.12, 0]} bevel={0.04} />
        <Painting
          width={wide - 0.8}
          height={0.52}
          px={150}
          position={[0, -0.12, 0.08]}
          deps={[bag]}
          text={`0123456789听到${goal}`}
          draw={(c, w, h) => {
            c.fillStyle = '#d9cdb0';
            c.fillRect(0, 0, w, h);
            const x = (v: number) => w / 2 + (xOf(v) / (wide - 0.8)) * w;
            const step = n > 6 ? 100 : 1, long = n > 6 ? 1000 : 10;
            c.textAlign = 'center';
            c.textBaseline = 'alphabetic';
            c.font = uiFont(h * 0.52, 700);
            c.fillStyle = '#c23a22';
            c.fillRect(x(goal) - w * 0.004, 0, w * 0.008, h);
            c.fillStyle = '#23180c';
            for (let v = 0; v <= full; v += step) {
              const major = v % long === 0;
              c.fillRect(x(v) - (major ? 2.5 : 1), 0, major ? 5 : 2, h * (major ? 0.4 : 0.24));
              if (major && Math.abs(x(v) - x(goal)) > w * 0.09) c.fillText(String(v), x(v), h * 0.92);
            }
            c.fillStyle = '#a52a18';
            c.fillText(`听到 ${goal}`, x(goal) + w * 0.062, h * 0.92);
          }}
        />
        <group ref={pointer} position={[xOf(0), 0.24, 0.16]}>
          <mesh rotation={[0, 0, Math.PI]} material={material('enamel', '#d23c22')} castShadow>
            <coneGeometry args={[0.2, 0.42, 4]} />
          </mesh>
        </group>
        <mesh position={[wide / 2 - 0.02, 0.42, 0.3]}>
          <sphereGeometry args={[0.16, 24, 16]} />
          <meshBasicMaterial ref={lamp} color="#0c2415" toneMapped={false} />
        </mesh>
      </group>
      {/* the counter of tries */}
      <group position={[0.1, 1.44, 0.2]}>
        <Block mat="blackSteel" size={[2.62, 1.08, 0.5]} position={[0, 0, -0.26]} bevel={0.07} />
        {[0, 1, 2, 3].map((d) => (
          <DigitWheel key={d} position={[(d - 1.5) * 0.56, 0, -0.12]} radius={0.44} width={0.46} read={() => Math.floor(run.current.count / 10 ** (3 - d)) % 10} />
        ))}
        {[-1, 1].map((k) => (
          <Block key={k} mat="brass" size={[2.5, 0.26, 0.1]} position={[0, k * 0.4, 0.3]} bevel={0.03} />
        ))}
        <Engraving text="试了" height={0.42} weight={600} color="#1a130a" position={[-2.1, 0, 0]} />
        <Engraving text="种" height={0.42} weight={600} color="#1a130a" position={[1.85, 0, 0]} />
        <Block mat="enamel" tint="#efe4ca" size={[1.1, 0.62, 0.06]} position={[-2.1, 0, -0.05]} bevel={0.02} />
        <Block mat="enamel" tint="#efe4ca" size={[0.66, 0.62, 0.06]} position={[1.85, 0, -0.05]} bevel={0.02} />
      </group>
    </group>
  );
}
