import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { codeFont, Painting, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import type { RackRow } from '../../levels/riscPlay.ts';
import { Rows } from '../hall/parts.tsx';

/**
 * The program as plates in a rack, fifteen at a time. What the player added is orange, the
 * lesson's open places are dark, and the brass carriage stands at the instruction being done.
 */
export const RACK_ROWS = 15;
export const RACK_W = 3.36;
const ROW_H = 0.335;
const H = ROW_H * RACK_ROWS;
/** Middle of a row, from the middle of the rack. */
export const rackRowY = (i: number) => H / 2 - (i + 0.5) * ROW_H;

export interface Plate extends RackRow {
  /** A line from an earlier act, shown above the program for reference only. */
  readonly past?: boolean;
}

const FILL = { code: '#d8ccb0', label: '#a9bdb4', todo: '#15191a', gone: '#2a1512', own: '#f3b566', past: '#77878c' } as const;

/** The first clause of a TODO, cut to what fits on a plate. */
function short(text: string) {
  const first = text.split(/[，；:：]/)[0];
  let width = 0;
  for (let i = 0; i < first.length; i += 1) {
    width += first.charCodeAt(i) > 255 ? 1 : 0.6;
    if (width > 12) return `${first.slice(0, i).trim()}…`;
  }
  return first;
}

export function ProgramRack({ position, plates, exec, cursor, live, onPoint, rowAt }: {
  position: V3;
  plates: readonly Plate[];
  exec: number | null;
  /** Source line the next card goes under. */
  cursor: number;
  live: boolean;
  onPoint: (line: number) => void;
  /** Lets the card tray ask which line lies under a dropped card. */
  rowAt?: { current: ((world: THREE.Ray) => number | null) | null };
}) {
  const execRow = exec === null ? -1 : plates.findIndex((p) => !p.past && p.line === exec);
  const cursorRow = plates.reduce((best, p, i) => (!p.past && p.line <= cursor ? i : best), -1);
  const focus = execRow >= 0 ? execRow : cursorRow;
  const last = Math.max(0, plates.length - RACK_ROWS);
  const [top, setTop] = useState(() => Math.min(last, Math.max(0, focus - 9)));
  const follow = useRef(focus);
  // the rack follows the running line or the insert mark, and stays put while the player scrolls
  useEffect(() => {
    if (follow.current === focus) return;
    follow.current = focus;
    setTop((t) => (focus < t + 1 ? Math.max(0, focus - 2) : focus > t + RACK_ROWS - 3 ? Math.min(last, focus - RACK_ROWS + 5) : Math.min(t, last)));
  }, [focus, last]);
  const shownTop = Math.min(top, last);
  const rows = plates.slice(shownTop, shownTop + RACK_ROWS);

  const root = useRef<THREE.Group>(null);
  const carriage = useRef<THREE.Group>(null);
  const mark = useRef<THREE.Group>(null);
  const execY = useSpring(execRow >= 0 ? rackRowY(execRow - shownTop) : 0, 320, 26);
  const markY = useSpring(rackRowY(cursorRow - shownTop) - ROW_H / 2, 320, 24);
  useFrame(() => {
    carriage.current!.position.y = execY.current;
    mark.current!.position.y = markY.current;
  });
  const { handlers } = useHot(live);
  const [hover, setHover] = useState(-1);
  const rowOf = (world: THREE.Vector3) => {
    const p = root.current!.worldToLocal(world.clone());
    const i = Math.floor((H / 2 - p.y) / ROW_H);
    return Math.abs(p.x) < RACK_W / 2 + 0.3 && i >= 0 && i < RACK_ROWS ? i : -1;
  };
  if (rowAt)
    rowAt.current = (ray) => {
      const g = root.current;
      if (!g) return null;
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), g.getWorldPosition(new THREE.Vector3()));
      const hit = ray.intersectPlane(plane, new THREE.Vector3());
      const i = hit ? rowOf(hit) : -1;
      if (i < 0) return null;
      const p = rows[Math.min(i, rows.length - 1)];
      return p && !p.past ? p.line : null;
    };
  const at = useMemo(() => Array.from({ length: rows.length }, (_, i): V3 => [0, rackRowY(i), 0.02]), [rows.length]);
  const inWindow = (i: number) => i >= shownTop && i < shownTop + RACK_ROWS;
  const scroll = (d: number) => (sfx('tick'), setTop(Math.max(0, Math.min(last, shownTop + d))));
  return (
    <group ref={root} position={[...position]}>
      <Block mat="blackSteel" size={[RACK_W + 0.34, H + 0.3, 0.12]} position={[0, 0, -0.06]} bevel={0.05} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="steel" size={[0.09, H + 0.16, 0.16]} position={[s * (RACK_W / 2 + 0.08), 0, 0.02]} bevel={0.03} />
      ))}
      <Rows at={at} size={[RACK_W, ROW_H - 0.04, 0.08]} mat="enamel" tint="#6f6a5c" bevel={0.02} />
      <Painting
        width={RACK_W}
        height={H}
        px={170}
        position={[0, 0, 0.064]}
        transparent
        lit
        text={rows.map((r) => r.text).join('') + '空位取下了'}
        deps={[plates, shownTop, execRow]}
        draw={(c, w, h) => {
          const row = h / RACK_ROWS;
          c.textBaseline = 'middle';
          c.textAlign = 'left';
          c.strokeStyle = 'rgba(190,200,190,0.16)';
          c.lineWidth = 2;
          for (let i = rows.length; i < RACK_ROWS; i += 1) c.strokeRect(w * 0.02, (i + 0.16) * row, w * 0.96, row * 0.68);
          rows.forEach((r, i) => {
            const y = i * row;
            const on = shownTop + i === execRow;
            c.fillStyle = on ? '#ffd27a' : r.past ? FILL.past : r.own ? FILL.own : FILL[r.kind];
            c.beginPath();
            c.roundRect(w * 0.006, y + row * 0.07, w * 0.988, row * 0.86, row * 0.12);
            c.fill();
            const ink = r.kind === 'todo' ? '#ffb84a' : r.kind === 'gone' ? '#ff9a86' : '#1b1409';
            c.fillStyle = ink;
            const mid = y + row * 0.53;
            if (r.addr !== null) {
              c.globalAlpha = 0.72;
              c.font = codeFont(row * 0.6, 600);
              c.fillText(r.addr.toString(16).toUpperCase().padStart(3, '0'), w * 0.025, mid);
              c.globalAlpha = 1;
            }
            const plain = r.kind === 'todo' || r.past;
            c.font = plain && r.kind === 'todo' ? uiFont(row * 0.62, 600) : codeFont(row * 0.68, 700);
            const text = r.kind === 'todo' ? `空位　${short(r.text)}` : r.kind === 'gone' ? `取下了 ${r.text}` : r.text;
            c.fillText(text, r.addr !== null ? w * 0.18 : w * 0.035, mid, r.addr !== null ? w * 0.8 : w * 0.94);
          });
        }}
      />
      {hover >= 0 && hover < rows.length && live ? (
        <mesh position={[0, rackRowY(hover), 0.08]}>
          <planeGeometry args={[RACK_W, ROW_H - 0.05]} />
          <meshBasicMaterial color="#fff4d0" transparent opacity={0.18} depthWrite={false} toneMapped={false} />
        </mesh>
      ) : null}
      <mesh
        visible={false}
        position={[0, 0, 0.1]}
        {...handlers}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          const i = rowOf(e.point);
          if (i !== hover) setHover(i);
        }}
        onPointerLeave={() => setHover(-1)}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          const r = rows[rowOf(e.point)];
          if (!live || e.delta > 6 || !r || r.past) return;
          sfx('tick');
          onPoint(r.line);
        }}
      >
        <planeGeometry args={[RACK_W, H]} />
      </mesh>
      <group ref={carriage} visible={execRow >= 0 && inWindow(execRow)}>
        {[-1, 1].map((s) => (
          <Block key={s} mat="brass" size={[0.16, ROW_H + 0.1, 0.24]} position={[s * (RACK_W / 2 + 0.08), 0, 0.1]} bevel={0.04} />
        ))}
      </group>
      <group ref={mark} visible={exec === null && inWindow(cursorRow)}>
        <Block mat="copper" tint="#ff9a4d" size={[RACK_W + 0.2, 0.045, 0.07]} position={[0, 0, 0.1]} bevel={0.02} cast={false} />
        <mesh position={[-RACK_W / 2 - 0.2, 0, 0.12]} rotation={[0, 0, 0]}>
          <circleGeometry args={[0.13, 3]} />
          <meshBasicMaterial color="#ff9a4d" toneMapped={false} />
        </mesh>
      </group>
      {last > 0
        ? ([-1, 1] as const).map((s) => (
            <Scroll key={s} up={s < 0} at={[RACK_W / 2 + 0.32, s < 0 ? H / 2 - 0.25 : -H / 2 + 0.25, 0.06]} off={s < 0 ? shownTop === 0 : shownTop >= last} onPress={() => scroll(s * 5)} />
          ))
        : null}
    </group>
  );
}

function Scroll({ up, at, off, onPress }: { up: boolean; at: V3; off: boolean; onPress: () => void }) {
  const { hot, handlers } = useHot(!off);
  return (
    <group position={[...at]} {...handlers} onClick={(e) => (e.stopPropagation(), !off && e.delta < 6 && onPress())}>
      <Block mat="brass" tint={off ? '#6b6250' : hot ? '#f3cf8c' : '#b08c50'} size={[0.3, 0.44, 0.12]} bevel={0.05} />
      <mesh position={[0, 0, 0.065]} rotation={[0, 0, up ? Math.PI / 2 : -Math.PI / 2]}>
        <circleGeometry args={[0.1, 3]} />
        <meshBasicMaterial color="#231706" />
      </mesh>
    </group>
  );
}
