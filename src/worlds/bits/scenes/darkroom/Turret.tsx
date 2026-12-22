import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { drawWithFonts } from '../../../../platform/three/canvasText.ts';
import { PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Slider } from '../../../../platform/three/kit/handling.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { uiFont } from '../../../../platform/three/kit/Painting.tsx';
import { Label } from '../../../../platform/three/primitives.tsx';
import { asciiChar, formatCodePoint, hex2, rgbToHex, utf8EncodeCodePoint } from '../../engine/text.ts';
import { D04_SIZE_QUESTION, D04_TARGET_HEX, D04_UTF8_CHARS, parseSize, type D04Action, type D04State } from '../../levels/D04.runtime.ts';
import { rgbColor } from './Easel.tsx';
import { DRUM, LAMP, SLOT, WHEEL, bayX, keyX, lampY, slotX, wheelX } from './geometry.ts';
import { LIT, LitPlate, Screws, corners } from './parts.tsx';
import { printable } from './TypeCase.tsx';

/**
 * The console of the printing machine: a four-sided drum. Each side carries the controls for one
 * question, and the drum rolls over to bring them to the front.
 */
const { width: W, side: SIDE, lean: LEAN } = DRUM;
const INK = '#1c140b';
const IVORY = '#bdb298';

interface FaceProps {
  readonly state: D04State;
  readonly live: boolean;
  readonly send: (a: D04Action) => void;
}

/** Kit controls stand on a table; here the table is the drum's side. x right, z towards the player's feet. */
function Deck({ children }: { children: ReactNode }) {
  return (
    <group position={[0, 0, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
      {children}
    </group>
  );
}

const Title = ({ children }: { children: string }) => <Engraving text={children} height={0.38} weight={700} color={INK} position={[-W / 2 + 0.35, 1.13, 0.07]} align="left" />;

/* ---------------- side one: eight keys ---------------- */

function KeysFace({ state, live, send, carried }: FaceProps & { carried: number | null }) {
  const p = state.asciiPattern;
  const lines = useMemo(
    () => [
      { text: p > 127 ? '没有' : printable(p) ? asciiChar(p) : p === 32 ? '空格' : '控制符', size: p > 32 && p < 127 ? 0.92 : 0.5, color: p > 127 ? '#ff7d6b' : '#ffd08a' },
      { text: `${p} 号`, size: 0.44, color: '#e6d9bf' },
    ],
    [p]
  );
  return (
    <group>
      <Title>用八个键拨出字符 K 的编号。A 是 65 号，后面按字母表往下数</Title>
      {([[7, 7], [6, 4], [3, 0]] as const).map(([a, b], i) => (
        <group key={i}>
          <Block mat="brass" size={[Math.abs(keyX(b) - keyX(a)) + 0.86, 0.04, 0.03]} position={[(keyX(a) + keyX(b)) / 2, -0.96, 0.07]} bevel={0.01} cast={false} />
          <Engraving text={['总是 0', '这三位选行', '这四位选列'][i]} height={0.33} color={INK} position={[(keyX(a) + keyX(b)) / 2, -1.17, 0.07]} />
        </group>
      ))}
      {Array.from({ length: 8 }, (_, i) => {
        const bit = 7 - i;
        const on = ((p >> bit) & 1) === 1;
        return (
          <group key={bit}>
            <Engraving text={String(2 ** bit)} height={0.36} color={INK} position={[keyX(bit), 0.74, 0.07]} />
            <Engraving text={on ? '1' : '0'} mono height={0.52} weight={700} color={on ? '#8a3a10' : '#6d6350'} position={[keyX(bit), -0.62, 0.07]} />
            <Deck>
              <PushButton position={[keyX(bit), 0, -0.13]} radius={0.31} color={on ? '#ffb84a' : '#8a8272'} lit={on} disabled={!live} onPress={() => send({ type: 'toggle', bit })} />
            </Deck>
          </group>
        );
      })}
      <LitPlate position={[4.55, -0.2, 0.1]} width={1.36} height={1.6} lines={lines} />
      {carried === null ? null : (
        <group position={[-4.72, 0, 0]}>
          <Deck>
            <PushButton position={[0, 0, -0.13]} radius={0.36} color="#c8391e" lit={p === carried} disabled={!live} onPress={() => send({ type: 'loadByte', pattern: carried })} />
          </Deck>
          <Engraving text={'试印\n带来的字节'} height={0.33} color={INK} position={[0, -0.85, 0.07]} />
        </group>
      )}
    </group>
  );
}

/* ---------------- side two: four characters and their bytes ---------------- */

const slug = blockGeometry(0.46, 0.5, 0.2, 0.04);

function Bay({ index, state, live, send }: FaceProps & { index: number }) {
  const ch = D04_UTF8_CHARS[index];
  const cp = ch.codePointAt(0)!;
  const real = useMemo(() => utf8EncodeCodePoint(cp), [cp]);
  const guess = state.utf8[index];
  const stamp = useSpring(state.pressed ? 1 : 0, 300, 15);
  const sort = useRef<THREE.Group>(null);
  useFrame(() => {
    sort.current!.position.z = 0.32 - 0.2 * stamp.current;
  });
  return (
    <group position={[bayX(index), 0, 0]}>
      <group ref={sort} position={[-0.52, 0.38, 0.3]}>
        <Block mat="ceramic" tint="#ddd6c6" size={[0.96, 0.96, 0.42]} bevel={0.05} />
        <Engraving text={ch} height={0.86} weight={700} color={cp > 0xffff ? '#ffffff' : '#101114'} position={[0, 0, 0.215]} />
      </group>
      <Engraving text={formatCodePoint(cp)} mono height={0.3} color={INK} position={[0.52, 0.56, 0.07]} />
      <Engraving text={state.pressed ? `${real.length} 字节` : guess === null ? '几个？' : `猜 ${guess} 个`} height={0.34} weight={700} color={state.pressed && guess !== real.length ? '#a3261a' : INK} position={[0.52, 0.2, 0.07]} />
      {[1, 2, 3, 4].map((n) => {
        const picked = guess !== null && n <= guess;
        const needed = state.pressed && n <= real.length;
        return <Slot key={n} n={n} x={slotX(n)} picked={picked} text={needed ? hex2(real[n - 1]) : state.pressed && picked ? '空' : String(n)} wrong={state.pressed && picked !== needed} live={live} onPick={() => send({ type: 'setUtf8', index, bytes: n })} />;
      })}
    </group>
  );
}

function Slot({ n, x, picked, text, wrong, live, onPick }: { n: number; x: number; picked: boolean; text: string; wrong: boolean; live: boolean; onPick: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live);
  const up = useSpring(picked ? 1 : wrong ? 0.7 : hot ? 0.3 : 0, 260, 18 + n);
  useFrame(() => {
    ref.current!.position.z = 0.02 + 0.13 * up.current;
  });
  const lit = picked || wrong;
  return (
    <group position={[x, SLOT.y, 0]}>
      <Block mat="blackSteel" size={[0.52, 0.56, 0.05]} position={[0, 0, 0.05]} bevel={0.02} cast={false} />
      <group ref={ref} {...handlers} onClick={live ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && (sfx('tick'), onPick())) : undefined}>
        <mesh geometry={slug} material={lit ? material(wrong ? 'enamel' : 'brass', wrong ? '#d9512f' : '#ffe0a3') : material('steel', hot ? '#7d858e' : '#4a5058')} castShadow />
        <Engraving text={text} mono={text !== '空'} height={text === '空' ? 0.32 : 0.36} weight={700} color={lit ? '#1b1005' : '#e4dccb'} position={[0, 0, 0.105]} />
      </group>
    </group>
  );
}

function BytesFace(p: FaceProps) {
  const ready = p.state.utf8.every((v) => v !== null);
  return (
    <group>
      <Title>UTF-8 里，编号越大的字符用的字节越多。先猜，再压下去核对</Title>
      {D04_UTF8_CHARS.map((ch, i) => (
        <Bay key={ch} index={i} {...p} />
      ))}
      <Engraving text="点一格，选要几个字节" height={0.3} color="#4d4130" position={[bayX(1.5), -1.17, 0.07]} />
      <group position={[4.72, 0, 0]}>
        <Deck>
          <PushButton position={[0, 0, -0.05]} radius={0.52} color="#c8391e" lit={ready && !p.state.pressed} disabled={!p.live || !ready} onPress={() => p.send({ type: 'press' })} />
        </Deck>
        <Engraving text={ready ? '压下去' : '四个都猜'} height={0.34} weight={700} color={INK} position={[0, -0.92, 0.07]} />
      </group>
    </group>
  );
}

/* ---------------- side three: three lamps on one pixel ---------------- */

const LAMPS = [
  { name: '红', letter: 'R', tint: '#ff4a38', at: Math.PI * (5 / 6) },
  { name: '绿', letter: 'G', tint: '#4fd07a', at: Math.PI / 6 },
  { name: '蓝', letter: 'B', tint: '#4b8cff', at: -Math.PI / 2 },
] as const;
const pool = new THREE.CircleGeometry(0.72, 56);
const beams = LAMPS.map(() => new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
const shade = new THREE.CylinderGeometry(0.17, 0.26, 0.5, 28);

/** Three pools of coloured light on a white tile; where all three meet is the pixel. */
function Mixer({ rgb }: { rgb: readonly [number, number, number] }) {
  useEffect(() => {
    beams.forEach((m, i) => rgbColor(m.color, { r: i === 0 ? rgb[0] : 0, g: i === 1 ? rgb[1] : 0, b: i === 2 ? rgb[2] : 0 }));
  }, [rgb]);
  return (
    <group>
      <mesh material={material('brass')} position={[0, 0, 0.05]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[1.28, 1.34, 0.12, 64]} />
      </mesh>
      <mesh material={LIT.ink} position={[0, 0, 0.115]}>
        <circleGeometry args={[1.18, 64]} />
      </mesh>
      {LAMPS.map((l, i) => (
        <group key={l.letter}>
          <mesh geometry={pool} material={beams[i]} position={[Math.cos(l.at) * 0.42, Math.sin(l.at) * 0.42, 0.12 + i * 0.002]} renderOrder={3} />
          <group position={[Math.cos(l.at) * 1.34, Math.sin(l.at) * 1.34, 0.34]} rotation={[0, 0, l.at - Math.PI / 2]}>
            <mesh geometry={shade} material={material('blackSteel')} rotation={[-0.75, 0, 0]} castShadow />
            <mesh material={material('enamel', l.tint)} position={[0, 0.1, 0.16]} castShadow>
              <sphereGeometry args={[0.13, 20, 16]} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
}

function LampsFace({ state, live, send, front }: FaceProps & { front: boolean }) {
  return (
    <group>
      <Title>{`三盏灯，各用一个字节。把小怪兽缺的像素调成 ${D04_TARGET_HEX}`}</Title>
      <group position={[-4.1, -0.16, 0]} scale={0.88}>
        <Mixer rgb={state.rgb} />
        {front ? (
          <Label position={[0, 0, 0.5]} tone="gold">
            {rgbToHex({ r: state.rgb[0], g: state.rgb[1], b: state.rgb[2] })}
          </Label>
        ) : null}
      </group>
      {LAMPS.map((l, i) => {
        return (
          <group key={l.letter} position={[LAMP.x, lampY(i), 0]}>
            <Engraving text={l.name} height={0.42} weight={700} color={INK} position={[-2.86, 0, 0.07]} />
            <Engraving text={hex2(state.rgb[i])} mono height={0.46} weight={700} color={INK} position={[4.2, 0, 0.07]} />
            <Deck>
              <Slider position={[0, 0, 0]} length={LAMP.length} value={state.rgb[i] / 255} disabled={!live} onChange={(v) => send({ type: 'setChannel', channel: i as 0 | 1 | 2, value: Math.round(v * 255) })}>
                <mesh material={material('enamel', l.tint)} position={[0, 0.42, 0]} castShadow>
                  <sphereGeometry args={[0.17, 24, 18]} />
                </mesh>
              </Slider>
            </Deck>
            {front ? <Label position={[3.16, 0, 0.12]}>{`${l.letter} ${state.rgb[i]}`}</Label> : null}
          </group>
        );
      })}
      {front ? (
        <Label position={[0.9, -1.3, 0.1]} tone="dim">
          拖动滑块调色
        </Label>
      ) : null}
    </group>
  );
}

/* ---------------- side four: digit wheels and the developer ---------------- */

const DIGITS = WHEEL.count;
const RADIUS = 0.58;
const drum = new THREE.CylinderGeometry(RADIUS, RADIUS, 0.6, 60, 1, true).rotateZ(-Math.PI / 2);
let band: THREE.MeshStandardMaterial | null = null;
/** One printed band shared by all wheels; a digit is chosen by turning the wheel. */
function digitBand() {
  if (band) return band;
  const el = document.createElement('canvas');
  el.width = 1600;
  el.height = 264;
  const c = el.getContext('2d')!;
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  const font = uiFont(150, 700);
  drawWithFonts([font], '0123456789', () => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#cfc4ab';
    c.fillRect(0, 0, 1600, 264);
    c.fillStyle = '#17110a';
    c.font = font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let d = 0; d < 10; d += 1) {
      c.setTransform(0, -1, 1, 0, d * 160 + 80, 132);
      c.fillText(String(d), 0, 6);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = 'rgba(60,45,25,0.5)';
    for (let d = 0; d < 10; d += 1) c.fillRect(d * 160 - 1, 0, 2, 264);
  }, t);
  band = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, envMapIntensity: 0.35 });
  return band;
}

function Wheel({ x, digit, live, onTurn }: { x: number; digit: number; live: boolean; onTurn: (by: 1 | -1) => void }) {
  const ref = useRef<THREE.Mesh>(null);
  // the shorter way round: from 9 to 0 is one click, not nine
  const turns = useRef(digit);
  turns.current += ((((digit - turns.current) % 10) + 15) % 10) - 5;
  const a = useSpring(turns.current, 240, 20);
  useFrame(() => {
    ref.current!.rotation.x = (-(a.current + 0.5) * Math.PI) / 5;
  });
  return (
    <group position={[x, 0, 0]}>
      <mesh ref={ref} geometry={drum} material={digitBand()} position={[0, 0, -0.1]} castShadow />
      {([1, -1] as const).map((s) => (
        <Tab key={s} up={s === 1} live={live} onPress={() => onTurn(s)} />
      ))}
    </group>
  );
}

const arrow = new THREE.CircleGeometry(0.13, 3).rotateZ(Math.PI / 2);
function Tab({ up, live, onPress }: { up: boolean; live: boolean; onPress: () => void }) {
  const { hot, handlers } = useHot(live);
  const s = up ? 1 : -1;
  return (
    <group position={[0, s * WHEEL.tab, 0.06]} {...handlers} onClick={live ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && (sfx('tick'), onPress())) : undefined}>
      {/* half of the wheel belongs to the button above it, half to the one below */}
      <mesh visible={false} position={[0, -s * 0.28, 0.3]}>
        <boxGeometry args={[0.66, 0.84, 0.4]} />
      </mesh>
      <Block mat="brass" tint={hot ? '#f0c983' : undefined} size={[0.6, 0.27, 0.14]} position={[0, 0, 0.03]} bevel={0.04} />
      <mesh geometry={arrow} material={LIT.ink} position={[0, -s * 0.02, 0.102]} rotation={[0, 0, up ? 0 : Math.PI]} />
    </group>
  );
}

function SizeFace({ state, live, send }: FaceProps) {
  const value = Math.min(10 ** DIGITS - 1, parseSize(state.size) ?? 0);
  const digits = String(value).padStart(DIGITS, '0');
  const turn = (i: number, by: number) => {
    const next = digits.split('').map(Number);
    next[i] = (next[i] + by + 10) % 10;
    const n = Number(next.join(''));
    send({ type: 'setSize', text: n ? String(n) : '' });
  };
  const q = D04_SIZE_QUESTION;
  return (
    <group>
      <Title>{`一张 ${q.width} × ${q.height} 的图，每个像素 ${q.bitsPerPixel} 位。不压缩，要备多少字节？`}</Title>
      <Block mat="blackSteel" size={[DIGITS * WHEEL.step + 0.3, 1.24, 0.1]} position={[WHEEL.x, WHEEL.y, 0.05]} bevel={0.03} cast={false} />
      {/* the reading line */}
      {[-1, 1].map((s) => (
        <mesh key={s} geometry={arrow} material={material('enamel', '#c8391e')} position={[WHEEL.x + s * (DIGITS * WHEEL.step * 0.5 + 0.2), WHEEL.y, 0.3]} rotation={[0, 0, (s * Math.PI) / 2]} />
      ))}
      {digits.split('').map((d, i) => (
        <group key={i} position={[wheelX(i), WHEEL.y, 0]}>
          <Wheel x={0} digit={Number(d)} live={live} onTurn={(by) => turn(i, by)} />
        </group>
      ))}
      <Engraving text="字节" height={0.5} weight={700} color={INK} position={[0.62, -0.3, 0.07]} />
      <group position={[3.9, -0.14, 0]}>
        <Deck>
          <PushButton position={[0, 0, 0]} radius={0.6} color="#c8391e" lit={value > 0} disabled={!live || value === 0} onPress={() => send({ type: 'develop' })} />
        </Deck>
        <Engraving text={value > 0 ? '拿这么多字节去显影' : '先拨一个数'} height={0.36} weight={700} color={INK} position={[0, -1.12, 0.07]} />
      </group>
    </group>
  );
}

/* ---------------- the drum ---------------- */

const cheek = new THREE.CylinderGeometry(SIDE * 0.78, SIDE * 0.78, 0.34, 72).rotateZ(Math.PI / 2);
const hub = new THREE.CylinderGeometry(0.42, 0.5, 0.5, 40).rotateZ(Math.PI / 2);

export function Turret({ state, round, live, carried, send }: { state: D04State; round: number; live: boolean; carried: number | null; send: (a: D04Action) => void }) {
  const roll = useRef<THREE.Group>(null);
  // roll the short way from any side to any other
  const turns = useRef(round);
  turns.current += ((((round - turns.current) % 4) + 5) % 4) - 1;
  const a = useSpring(turns.current, 46, 10.5);
  const [last, setLast] = useState(round);
  const seen = useRef(round);
  useEffect(() => {
    if (seen.current === round) return;
    const from = seen.current;
    seen.current = round;
    setLast(from);
    sfx('relay', { pitch: 0.55, gain: 0.8 });
    const t = window.setTimeout(() => setLast(round), 1100);
    return () => window.clearTimeout(t);
  }, [round]);
  useFrame(() => {
    roll.current!.rotation.x = -LEAN + (a.current * Math.PI) / 2;
  });
  const faces = [
    <KeysFace key={0} state={state} live={live && round === 0} send={send} carried={carried} />,
    <BytesFace key={1} state={state} live={live && round === 1} send={send} />,
    <LampsFace key={2} state={state} live={live && round === 2} send={send} front={round === 2} />,
    <SizeFace key={3} state={state} live={live && round === 3} send={send} />,
  ];
  return (
    <group position={[...DRUM.at]}>
      <group ref={roll}>
        <mesh material={material('blackSteel')} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[SIDE * 0.46, SIDE * 0.46, W - 0.1, 24]} />
        </mesh>
        {faces.map((face, i) => (
          <group key={i} rotation={[(-i * Math.PI) / 2, 0, 0]}>
            <group position={[0, 0, SIDE / 2]}>
              <Block mat="brass" size={[W, SIDE, 0.1]} position={[0, 0, -0.02]} bevel={0.05} />
              <Block mat="plastic" tint={IVORY} size={[W - 0.18, SIDE - 0.18, 0.1]} position={[0, 0, 0.012]} bevel={0.03} cast={false} />
              <Screws at={corners(W - 0.1, SIDE - 0.1, 0.06, 0.17)} />
              {i === round || i === last ? face : null}
            </group>
          </group>
        ))}
      </group>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * (W / 2 + 0.24), 0, 0]}>
          <mesh geometry={cheek} material={material('iron')} castShadow receiveShadow />
          <mesh geometry={hub} material={material('brass')} position={[s * 0.18, 0, 0]} castShadow />
        </group>
      ))}
      <Block mat="iron" size={[W + 0.9, 0.44, 2.7]} position={[0, -0.1, -0.5]} bevel={0.08} />
    </group>
  );
}
