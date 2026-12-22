import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import { Robot } from '../Robot.tsx';
import { BAD_LIGHT, OK_LIGHT, taskLight } from '../parts.tsx';
import type { Now } from './Dial.tsx';
import { statesDuring, type DialView, type Sector } from './clockMath.ts';
import { wheelGeometry } from './gears.tsx';
import { TABLE_AT, TABLE_R } from './layout.ts';

const TAU = Math.PI * 2;
const RIM = 46;
const amount = (v: number, unit: 'µs' | 'ms') => (unit === 'µs' && v >= 1000 ? `${v / 1000} ms` : `${v} ${unit}`);

/**
 * The processor as a turntable with one working place at the front. Changing over means turning the
 * table, and while it turns nobody works. Processes keep their robots from the previous room.
 */
export function Turntable({ view, sectors, now }: { view: DialView; sectors: readonly Sector[]; now: MutableRefObject<Now> }) {
  const [at, setAt] = useState(now.current.at);
  useFrame(() => {
    if (now.current.at !== at) setAt(now.current.at);
  });
  const ids = useMemo(() => view.sim.procs.map((p) => p.id), [view.sim]);
  const seg = (sectors[at] ?? sectors[0]).seg;
  const states = useMemo(() => statesDuring(view.sim, seg), [view.sim, seg]);
  const working = seg.kind === 'run';

  // always turn the same way, like a ratchet
  const turn = useRef(0);
  const front = Math.max(0, ids.indexOf(seg.pid ?? ''));
  const place = (front / ids.length) * TAU;
  const goal = useMemo(() => {
    const d = (((place - turn.current) % TAU) + TAU) % TAU;
    return (turn.current += d < 1e-6 || d > TAU - 1e-6 ? 0 : d);
  }, [place]);
  const angle = useSpring(goal, 430, 34);
  const plate = useRef<THREE.Group>(null);
  const riders = useRef<(THREE.Group | null)[]>([]);
  const lamp = useRef<THREE.MeshBasicMaterial>(null);
  const [green, red] = useMemo(() => [new THREE.Color(OK_LIGHT), new THREE.Color(BAD_LIGHT)], []);
  useFrame(() => {
    const a = angle.current;
    plate.current!.rotation.y = -a;
    riders.current.forEach((g, i) => {
      if (!g) return;
      const b = (i / ids.length) * TAU - a;
      g.position.set(Math.sin(b) * (TABLE_R - 0.52), 0.13, Math.cos(b) * (TABLE_R - 0.52));
    });
    lamp.current!.color.copy(working ? green : red).multiplyScalar(1.15);
  });

  const done = useMemo(() => {
    let run = 0, sw = 0;
    for (let i = 0; i <= at && i < sectors.length; i += 1) {
      const g = sectors[i].seg;
      if (g.kind === 'run') run += g.end - g.start;
      else if (g.kind === 'switch') sw += g.end - g.start;
    }
    return { run, sw };
  }, [at, sectors]);
  const who = working ? (seg.pid ?? '') : '';
  return (
    <group position={[...TABLE_AT]}>
      <mesh material={material('walnut', '#a98a6c')} position={[0, -0.46, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[TABLE_R + 0.22, TABLE_R + 0.34, 0.8, 72]} />
      </mesh>
      <mesh material={material('brass')} position={[0, -0.08, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[TABLE_R + 0.26, TABLE_R + 0.26, 0.08, 72]} />
      </mesh>
      <group ref={plate}>
        <mesh geometry={wheelGeometry(RIM, 0.12, 0)} material={material('brass', '#b08d4a')} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} scale={[(TABLE_R + 0.1) / 1.918, (TABLE_R + 0.1) / 1.918, 1]} castShadow receiveShadow />
        <mesh material={material('felt', '#2c4a52')} position={[0, 0.115, 0]} receiveShadow>
          <cylinderGeometry args={[TABLE_R - 0.1, TABLE_R - 0.1, 0.03, 64]} />
        </mesh>
        <mesh material={material('brass')} position={[0, 0.2, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.26, 0.24, 32]} />
        </mesh>
      </group>
      {/* the working place does not move: a lit ring at the front of the table */}
      <mesh position={[0, 0.142, TABLE_R - 0.52]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.6, 0.68, 56]} />
        <meshBasicMaterial ref={lamp} toneMapped={false} />
      </mesh>
      {ids.map((id, i) => (
        <group key={id} ref={(g) => void (riders.current[i] = g)}>
          <Robot index={i} name={id} state={states[id]} raised={false} />
        </group>
      ))}
      <Tally run={amount(done.run, view.unit)} sw={amount(done.sw, view.unit)} who={who} working={working} tint={taskLight(front)} />
    </group>
  );
}

/** A slate beside the table: who is on, and what the lap has been spent on so far. */
function Tally({ run, sw, who, working, tint }: { run: string; sw: string; who: string; working: boolean; tint: string }) {
  const [w, h] = [2.3, 1.42];
  return (
    <group position={[TABLE_R + 1.5, 0.5, -0.1]} rotation={[-0.16, -0.1, 0]}>
      <GlassDisplay position={[0, 0, 0]} width={w} height={h} lines={[]} />
      <Block mat="iron" size={[0.24, 1.1, 0.2]} position={[0, -h / 2 - 0.5, -0.16]} />
      <Block mat="iron" size={[1.1, 0.12, 0.7]} position={[0, -h / 2 - 0.62, -0.2]} rotation={[0.16, 0, 0]} />
      <Painting
        lit
        transparent
        width={w}
        height={h}
        px={170}
        position={[0, 0, 0.012]}
        text={`0123456789,µms正在换人运行干活 ${who}`}
        deps={[run, sw, who, working]}
        draw={(c, cw, ch) => {
          const line = ch / 3;
          c.textBaseline = 'middle';
          c.font = uiFont(line * 0.62, 700);
          c.fillStyle = working ? tint : BAD_LIGHT;
          c.fillText(working ? `${who} 在运行` : '正在换人', cw * 0.07, line * 0.56);
          c.font = uiFont(line * 0.56, 600);
          c.fillStyle = OK_LIGHT;
          c.fillText('干活', cw * 0.07, line * 1.54);
          c.fillStyle = BAD_LIGHT;
          c.fillText('换人', cw * 0.07, line * 2.46);
          c.textAlign = 'right';
          c.font = codeFont(line * 0.52, 700);
          c.fillText(sw, cw * 0.94, line * 2.46);
          c.fillStyle = OK_LIGHT;
          c.fillText(run, cw * 0.94, line * 1.54);
        }}
      />
    </group>
  );
}
