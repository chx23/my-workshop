import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { INK, Printed, WRONG } from './parts.tsx';

const REACH = 1.12;

/** Pull the cylinder across the bed: the program runs, and the sheet shows everything it put out. */
export function ProofPress({ x, name, out, ready, done, fault, guess, picked, live, onGuess, onRun }: {
  x: number;
  /** The variable the question is about. */
  name: string | null;
  out: readonly number[];
  ready: boolean;
  done: boolean;
  fault: string | null;
  guess: { readonly truth: number; readonly hasty: number } | null;
  picked: number | null;
  live: boolean;
  onGuess: (value: number) => void;
  onRun: () => void;
}) {
  const root = useRef<THREE.Group>(null);
  const cylinder = useRef<THREE.Group>(null);
  const roller = useRef<THREE.Group>(null);
  const sheet = useRef<THREE.Group>(null);
  const [held, setHeld] = useState<number | null>(null);
  const can = live && ready;
  const { hot, handlers } = useHot(can, 'ew-resize');
  const start = useBenchDrag(can);
  const roll = useSpring(held ?? (done ? 1 : 0), held === null ? 46 : 500, held === null ? 13 : 40);
  useFrame(() => {
    const at = (roll.current - 0.5) * 2 * REACH;
    cylinder.current!.position.x = at;
    roller.current!.rotation.z = -at / 0.3;
    sheet.current!.visible = roll.current > 0.55;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld), e.point);
    const from = g.worldToLocal(e.point.clone()).x;
    const home = done ? 1 : 0;
    let k = home;
    let far = false;
    start(e, {
      plane,
      move(p) {
        const next = THREE.MathUtils.clamp(home + (g.worldToLocal(p.clone()).x - from) / (2 * REACH), 0, 1);
        if (Math.abs(next - home) > 0.05) far = true;
        if (far) setHeld((k = next));
      },
      finish(commit) {
        setHeld(null);
        if (commit && (!far || Math.abs(k - home) > 0.5)) {
          sfx(done ? 'relay' : 'whoosh');
          onRun();
        }
      },
    });
  };
  // the values are the only two the question can be about; the order does not give the answer away
  const choices = guess ? [guess.truth, guess.hasty].sort((a, b) => a - b) : [];
  const said = out.slice(-6).map((v) => String(v).replace('-', '−'));
  return (
    <group ref={root} position={[x, 0, 1.0]}>
      <Block mat="iron" tint="#2c3432" size={[3.0, 0.16, 1.62]} position={[0, 0.02, 0]} bevel={0.05} />
      <Block mat="steel" size={[2.7, 0.06, 1.06]} position={[0, 0.11, -0.1]} bevel={0.02} />
      {[-0.68, 0.48].map((z) => (
        <Block key={z} mat="brass" size={[2.9, 0.09, 0.07]} position={[0, 0.16, z]} />
      ))}
      <Block mat="paper" tint="#cfc4a9" size={[2.36, 0.015, 0.92]} position={[0, 0.15, -0.1]} bevel={0.004} />
      <group ref={sheet} position={[0, 0.165, -0.1]} rotation={[-Math.PI / 2, 0, 0]}>
        {fault ? (
          <Printed text="程序出错停下了" height={0.3} color="#8c2a20" />
        ) : done ? (
          <>
            <Printed mono text={said.join('  ') || '没有输出'} height={said.length > 3 ? 0.36 : 0.52} weight={700} color={INK} position={[-0.22, guess && picked !== null ? 0.12 : 0, 0]} />
            {guess && picked !== null ? <Printed text={picked === guess.truth ? `${name} 是 ${guess.truth}，猜中了` : `${name} 是 ${guess.truth}，你猜的是 ${picked}`} height={0.26} color={picked === guess.truth ? '#2d5d3f' : '#8c2a20'} position={[-0.22, -0.28, 0]} /> : null}
          </>
        ) : null}
      </group>
      {!done && held === null ? (
        <group position={[0.36, 0.165, -0.1]} rotation={[-Math.PI / 2, 0, 0]}>
          <Printed text={!ready ? '还印不了' : guess ? `先猜：${name} 会印出几？` : '推滚筒，运行程序'} height={0.27} color={INK} position={[-0.02, choices.length ? 0.24 : 0, 0]} />
          {choices.map((v, i) => (
            <Choice key={v} value={v} x={(i - 0.5) * 0.92} on={picked === v} live={can} onPick={() => onGuess(v)} />
          ))}
        </group>
      ) : null}
      <group ref={cylinder} position={[-REACH, 0.47, -0.1]} {...handlers} onPointerDown={can ? down : undefined}>
        <mesh visible={false}>
          <boxGeometry args={[0.8, 0.8, 1.7]} />
        </mesh>
        <group ref={roller}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={material('steel', '#8b949c')} castShadow>
            <cylinderGeometry args={[0.29, 0.29, 1.06, 40]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, s * 0.58]} material={material('brass')} castShadow>
              <cylinderGeometry args={[0.33, 0.33, 0.09, 32]} />
            </mesh>
          ))}
          <Block mat="brass" size={[0.5, 0.07, 0.07]} position={[0, 0, 0.67]} />
        </group>
        <mesh position={[0, 0, 0.8]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.12, 0.14, 0.26, 24]} />
          <meshPhysicalMaterial color="#b8432f" emissive={ready ? '#b8432f' : '#000000'} emissiveIntensity={hot ? 0.7 : 0.18} roughness={0.35} clearcoat={1} />
        </mesh>
      </group>
      {fault ? <Printed text={fault.slice(0, 20)} height={0.22} color={WRONG} position={[0, 0.2, 0.72]} rotation={[-Math.PI / 2, 0, 0]} /> : null}
    </group>
  );
}

function Choice({ value, x, on, live, onPick }: { value: number; x: number; on: boolean; live: boolean; onPick: () => void }) {
  const { hot, handlers } = useHot(live);
  return (
    <group position={[x, -0.16, 0.02]} {...handlers} onClick={live ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPick())) : undefined}>
      <Block mat="enamel" tint={on ? '#c2412d' : hot ? '#4d5c58' : '#26312e'} size={[0.8, 0.4, 0.06]} bevel={0.04} />
      <Printed mono text={String(value).replace('-', '−')} height={0.38} weight={700} color="#fbf0d8" position={[0, 0, 0.035]} />
    </group>
  );
}
