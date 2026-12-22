import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Painting, uiFont } from '../../../platform/three/kit/Painting.tsx';
import { Knob, PushButton, ThrowLever, useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { READER_IDS, READER_NAME, REPORT, type ReaderId } from '../engine/readers.ts';
import { ANGLES, inkFor, lensReadings, smudged, templateAt, TILT_AT, type ArmAction, type ArmState } from '../model.ts';
import { TILE_H } from './layout.ts';
import { TileBody, useInk, usePen } from './tiles.tsx';

type Go = (a: ArmAction) => void;
const TONE: Readonly<Record<ReaderId, string>> = { template: '#ff9d6b', small: '#67dcf2', conv: '#ffce4d' };
const TABLE = [-2.55, 1.15, 2.1] as const;
const PITCHED = 0.62;
const SCALE = 2.7;

/** The tile under test, on a turntable that leans towards the player. */
function Turntable({ state, live, dispatch }: { state: ArmState; live: boolean; dispatch: Go }) {
  const tile = useRef<THREE.Group>(null);
  const strokes = inkFor(state, state.look);
  const smudging = state.probe === 'smudge';
  const sheet = useInk(strokes, state.smudge);
  const angle = useSpring((-state.angle * Math.PI) / 180, 150, 15);
  const { handlers } = useHot(live && smudging, 'crosshair');
  const pen = usePen(tile, live && smudging, sheet, (points) => dispatch({ type: 'scribble', points }), '#7a1f1c');
  useFrame(() => {
    tile.current!.rotation.y = angle.current;
  });
  return (
    <group position={[...TABLE]} rotation={[PITCHED, 0.12, 0]}>
      <mesh material={material('blackSteel')} position={[0, -0.36, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[2.55, 2.7, 0.3, 72]} />
      </mesh>
      <mesh material={material('enamel', '#1d262f')} position={[0, -0.19, 0]} receiveShadow>
        <cylinderGeometry args={[2.46, 2.46, 0.08, 72]} />
      </mesh>
      {ANGLES.map((a) => {
        const r = (a * Math.PI) / 180;
        return (
          <mesh key={a} position={[Math.sin(r) * 2.28, -0.145, -Math.cos(r) * 2.28]} rotation={[-Math.PI / 2, 0, -r]}>
            <planeGeometry args={[a % 15 ? 0.03 : 0.06, a % 15 ? 0.2 : 0.3]} />
            <meshBasicMaterial color={a === state.angle ? '#ffb02e' : '#aebccb'} toneMapped={false} />
          </mesh>
        );
      })}
      <group ref={tile} scale={SCALE} position={[0, TILE_H * SCALE - 0.13, 0]} {...handlers} onPointerDown={smudging ? pen : undefined}>
        <TileBody sheet={sheet} />
      </group>
    </group>
  );
}

/** One reader: a post with a lit window saying which digit it sees, and how sure it is. */
function Reader({ x, id, digit, share, right, dim }: { x: number; id: ReaderId; digit: number; share: number; right: boolean; dim: boolean }) {
  const bar = useSpring(dim ? 0 : share, 120, 16);
  const ref = useRef<THREE.Mesh>(null);
  const tone = right ? '#7ff0b2' : '#ff7d6e';
  useFrame(() => {
    ref.current!.scale.x = Math.max(0.001, bar.current);
    ref.current!.position.x = -0.62 * (1 - bar.current);
  });
  return (
    <group position={[x, 0, 1.5]} rotation={[-0.16, 0, 0]}>
      <Block mat="aluminium" size={[1.62, 2.7, 0.7]} position={[0, 1.32, -0.2]} bevel={0.09} />
      <Block mat="blackSteel" size={[1.42, 1.62, 0.1]} position={[0, 1.74, 0.13]} bevel={0.05} cast={false} />
      <Engraving glow text={dim ? '?' : String(digit)} height={1.2} weight={700} color={dim ? '#5a6672' : tone} position={[0, 1.9, 0.19]} />
      <mesh position={[0, 1.13, 0.186]}>
        <planeGeometry args={[1.24, 0.1]} />
        <meshBasicMaterial color="#1c242d" toneMapped={false} />
      </mesh>
      <mesh ref={ref} position={[0, 1.13, 0.19]}>
        <planeGeometry args={[1.24, 0.1]} />
        <meshBasicMaterial color={dim ? '#1c242d' : tone} toneMapped={false} />
      </mesh>
      <Block mat="rubber" tint="#0d1218" size={[1.42, 0.46, 0.06]} position={[0, 0.54, 0.17]} bevel={0.04} cast={false} />
      <Engraving text={READER_NAME[id]} height={0.33} color="#eef3f7" position={[0, 0.54, 0.205]} />
    </group>
  );
}

const CHART = { w: 8.4, h: 4.1, px: 150, l: 0.13, r: 0.8, t: 0.15, b: 0.83 } as const;
const chartX = (deg: number) => CHART.l + ((CHART.r - CHART.l) * deg) / 45;
const chartY = (p: number) => CHART.b - (CHART.b - CHART.t) * p;

/** Measured on ten thousand test pictures. The curves appear only after the player has guessed. */
function TiltChart({ state, live, dispatch }: { state: ArmState; live: boolean; dispatch: Go }) {
  const { shown, guess, angle } = state;
  const open = shown.tilt;
  const flag = useRef<THREE.Group>(null);
  const board = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live && !open, 'ns-resize');
  const start = useBenchDrag(live && !open);
  const y = useSpring((0.5 - chartY(guess.tilt / 100)) * CHART.h, 260, 24);
  useFrame(() => {
    flag.current!.position.y = y.current;
  });
  const grab = (e: ThreeEvent<PointerEvent>) => {
    const g = board.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld), g.getWorldPosition(new THREE.Vector3()));
    let last = guess.tilt;
    start(e, {
      plane,
      move(p) {
        const q = g.worldToLocal(p.clone());
        const v = THREE.MathUtils.clamp(Math.round((((CHART.b - 0.5 + q.y / CHART.h) / (CHART.b - CHART.t)) * 100) / 5) * 5, 0, 100);
        if (v !== last) {
          sfx('tick', { gain: 0.5 });
          dispatch({ type: 'guess', what: 'tilt', value: (last = v) });
        }
      },
      finish: () => undefined,
    });
  };
  return (
    <group ref={board} position={[2.7, 5.15, -4.9]} rotation={[-0.06, -0.05, 0]}>
      <Block mat="aluminium" size={[CHART.w + 0.24, CHART.h + 0.24, 0.16]} position={[0, 0, -0.1]} bevel={0.06} />
      <Painting
        width={CHART.w}
        height={CHART.h}
        px={CHART.px}
        lit
        text="字转了多少度，还能认对几成模板小网络卷积你猜实测%°0123456789 张没见过的图上实测"
        deps={[open, guess.tilt, angle]}
        draw={(c, w, h) => {
          c.fillStyle = '#0e141b';
          c.fillRect(0, 0, w, h);
          const X = (d: number) => chartX(d) * w, Y = (p: number) => chartY(p) * h;
          c.font = uiFont(30);
          c.fillStyle = '#e6edf3';
          c.textBaseline = 'middle';
          c.fillText('字转了多少度，还能认对几成', w * 0.035, h * 0.068);
          c.font = uiFont(31, 500);
          c.lineWidth = 1.5;
          for (const p of [0, 0.25, 0.5, 0.75, 1]) {
            c.strokeStyle = 'rgba(180,200,220,0.16)';
            c.beginPath(); c.moveTo(X(0), Y(p)); c.lineTo(X(45), Y(p)); c.stroke();
            c.fillStyle = '#9fb0bf';
            c.textAlign = 'right';
            c.fillText(`${p * 100}%`, X(0) - 14, Y(p));
          }
          c.textAlign = 'center';
          for (const d of [0, 15, 30, 45]) c.fillText(`${d}°`, X(d), Y(0) + 34);
          c.setLineDash([7, 7]);
          c.strokeStyle = 'rgba(255,206,77,0.5)';
          c.beginPath(); c.moveTo(X(TILT_AT), Y(0)); c.lineTo(X(TILT_AT), Y(1)); c.stroke();
          c.setLineDash([]);
          if (!open) return;
          c.strokeStyle = 'rgba(255,255,255,0.35)';
          c.lineWidth = 3;
          c.beginPath(); c.moveTo(X(angle), Y(0)); c.lineTo(X(angle), Y(1)); c.stroke();
          for (const id of READER_IDS) {
            const line = REPORT.tilt[id];
            c.strokeStyle = c.fillStyle = TONE[id];
            c.lineWidth = 6;
            c.lineJoin = 'round';
            c.beginPath();
            line.forEach((v, i) => (i ? c.lineTo(X(REPORT.tilt.degrees[i]), Y(v)) : c.moveTo(X(0), Y(v))));
            c.stroke();
            const at = ANGLES.indexOf(angle as 0);
            c.beginPath(); c.arc(X(angle), Y(line[at]), 9, 0, 7); c.fill();
            c.textAlign = 'left';
            c.fillText(`${READER_NAME[id]} ${Math.round(line[at] * 100)}%`, X(45) + 18, Y(line[line.length - 1]) + (id === 'conv' ? -8 : id === 'small' ? 6 : 0));
          }
        }}
      />
      <group ref={flag} position={[(chartX(TILT_AT) - 0.5) * CHART.w, 0, 0.04]} {...handlers} onPointerDown={grab}>
        <Block mat="enamel" tint={hot ? '#ffd76a' : '#e8ac2e'} size={[0.34, 0.12, 0.12]} bevel={0.04} />
        <group position={[-0.98, 0, 0.02]}>
          <Block mat="enamel" tint={hot ? '#ffd76a' : '#e8ac2e'} size={[1.55, 0.42, 0.08]} bevel={0.05} />
          <Engraving text={`${open ? '你猜' : '拖我猜'} ${guess.tilt}%`} height={0.3} weight={700} color="#1d1405" position={[0, 0, 0.05]} />
        </group>
      </group>
      {open ? (
        <group position={[(chartX(TILT_AT) - 0.5) * CHART.w - 0.98, (0.5 - chartY(templateAt(TILT_AT))) * CHART.h - (Math.abs(guess.tilt / 100 - templateAt(TILT_AT)) < 0.16 ? (guess.tilt / 100 > templateAt(TILT_AT) ? 0.45 : -0.45) : 0), 0.06]}>
          <Block mat="rubber" tint="#0d1218" size={[1.55, 0.42, 0.06]} bevel={0.05} />
          <Engraving glow text={`实测 ${Math.round(templateAt(TILT_AT) * 100)}%`} height={0.3} weight={700} color={TONE.template} position={[0, 0, 0.04]} />
        </group>
      ) : null}
    </group>
  );
}

/** All eight tiles read by the small network: tile by tile, and with the rule. */
function RuleBoard({ state }: { state: ArmState }) {
  const r = useMemo(() => smudged(state), [state]);
  const { rule, look } = state;
  return (
    <group position={[2.7, 5.15, -4.9]} rotation={[-0.06, -0.05, 0]}>
      <Block mat="aluminium" size={[CHART.w + 0.24, CHART.h + 0.24, 0.16]} position={[0, 0, -0.1]} bevel={0.06} />
      <Painting
        width={CHART.w}
        height={CHART.h}
        px={CHART.px}
        lit
        text="小网络怎样读这八块棋块真正的字一块一块单独看八块放在一起看规则：每个数字只出现一次（还没打开）0123456789"
        deps={[r, rule, look]}
        draw={(c, w, h) => {
          c.fillStyle = '#0e141b';
          c.fillRect(0, 0, w, h);
          c.textBaseline = 'middle';
          c.fillStyle = '#e6edf3';
          c.font = uiFont(30);
          c.fillText('小网络怎样读这八块棋块', w * 0.035, h * 0.085);
          const rows: [string, readonly number[] | null][] = [['真正的字', [1, 2, 3, 4, 5, 6, 7, 8]], ['一块一块单独看', r.each], ['八块放在一起看', rule ? r.together : null]];
          rows.forEach(([name, digits], k) => {
            const y = h * (0.28 + k * 0.255);
            c.textAlign = 'left';
            c.font = uiFont(27, 500);
            c.fillStyle = k === 2 && !rule ? '#64727f' : '#b5c3cf';
            c.fillText(name, w * 0.035, y);
            for (let i = 0; i < 8; i += 1) {
              const x = w * (0.335 + i * 0.083);
              const d = digits?.[i];
              const ok = d === i + 1;
              const twin = k === 1 && d !== undefined && digits!.indexOf(d) !== digits!.lastIndexOf(d);
              c.fillStyle = k === 0 ? '#1a232d' : d === undefined ? '#121a22' : ok && !twin ? '#17332c' : '#4a201d';
              c.beginPath(); c.roundRect(x - 40, y - 40, 80, 80, 12); c.fill();
              if (i + 1 === look) {
                c.strokeStyle = '#ffce4d';
                c.lineWidth = 4;
                c.stroke();
              }
              if (d === undefined) continue;
              c.textAlign = 'center';
              c.font = uiFont(50, 700);
              c.fillStyle = k === 0 ? '#e9e2d2' : ok && !twin ? '#7ff0b2' : '#ff8b7c';
              c.fillText(String(d), x, y + 3);
            }
          });
          c.textAlign = 'left';
          c.font = uiFont(25, 500);
          c.fillStyle = rule ? '#ffce4d' : '#64727f';
          c.fillText(`规则：每个数字只出现一次${rule ? '' : '（还没打开）'}`, w * 0.035, h * 0.94);
        }}
      />
    </group>
  );
}

export function LensStation({ state, dispatch, live }: { state: ArmState; dispatch: Go; live: boolean }) {
  const smudging = state.probe === 'smudge';
  const hidden = !smudging && !state.shown.tilt;
  const heard = useMemo(() => lensReadings(state), [state]);
  return (
    <group>
      <Turntable state={state} live={live} dispatch={dispatch} />
      {heard.map((r, i) => (
        <Reader key={r.id} x={1.75 + i * 1.86} id={r.id} digit={r.digit} share={r.share} right={r.right} dim={hidden} />
      ))}
      {smudging ? <RuleBoard state={state} /> : <TiltChart state={state} live={live} dispatch={dispatch} />}
      {smudging ? (
        <>
          <ThrowLever position={[7.35, 0, 1.55]} on={state.rule} length={1.25} color="#e8ac2e" disabled={!live} onThrow={(on) => dispatch({ type: 'rule', on })}>
            <Tag text={state.rule ? '规则打开' : '规则关着'} z={0.62} w={1.4} />
          </ThrowLever>
          <PushButton position={[7.45, 0, 3.5]} radius={0.4} color="#d8e2ea" disabled={!live || !state.smudge.length} onPress={() => dispatch({ type: 'clean' })}>
            <Tag text="擦干净" z={0.8} w={1.15} />
          </PushButton>
        </>
      ) : state.shown.tilt ? (
        <Knob position={[7.25, 0, 2.4]} radius={0.52} value={state.angle / 45} steps={ANGLES.length} disabled={!live} onChange={(v) => dispatch({ type: 'angle', value: Math.round(v * 9) * 5 })}>
          <Tag text={`转 ${state.angle}°`} z={0.98} w={1.15} />
        </Knob>
      ) : (
        <PushButton position={[7.2, 0, 2.4]} radius={0.55} color="#f5a63b" lit disabled={!live} onPress={() => dispatch({ type: 'reveal' })}>
          <Tag text="揭晓" z={0.95} w={1.05} />
        </PushButton>
      )}
    </group>
  );
}

export function Tag({ text, z, w }: { text: string; z: number; w: number }) {
  return (
    <group position={[0, 0.07, z]} rotation={[-1.02, 0, 0]}>
      <Block mat="rubber" tint="#0d1218" size={[w, 0.38, 0.05]} bevel={0.04} />
      <Engraving text={text} height={0.31} color="#eef3f7" position={[0, 0, 0.03]} />
    </group>
  );
}
