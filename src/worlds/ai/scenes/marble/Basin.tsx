import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Knob, PushButton } from '../../../../platform/three/kit/controls.tsx';
import { GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { BOWL_START, lineGradient, lineLoss, stabilityLimit, type WB } from '../../engine/descent.ts';
import { fmt } from '../../levels/common.ts';
import { BOWL_BUDGET, BOWL_TARGET, LR_RANGE, LR_STEP, MAX_TRAIL, bowlTrail, type N04Action, type N04LevelState } from '../../levels/N04.runtime.ts';
import { marble } from '../observatory/marble.ts';
import { Console } from '../observatory/parts.tsx';
import { RIM_LOSS, basinGeometry, heightAt, levelPoint, plan, rollAt } from './basin.ts';

const R = 0.27;
const BEAT = 0.34;
const inlay = new THREE.MeshStandardMaterial({ color: '#b98f4c', metalness: 0.9, roughness: 0.4 });

/** Fourth act, first half: a ball in a stone basin whose height is the error. */
export function Basin({ state, live, dispatch }: { state: N04LevelState; live: boolean; dispatch: (a: N04Action) => void }) {
  const stone = useMemo(basinGeometry, []);
  const rings = useMemo(
    () =>
      [BOWL_TARGET, 2, 6, 12].map((loss) => {
        const pts = Array.from({ length: 72 }, (_, i) => {
          const p = levelPoint((i / 72) * Math.PI * 2, loss);
          const [x, z] = plan(p);
          return new THREE.Vector3(x, heightAt(p) + 0.012, z);
        });
        return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 96, loss === BOWL_TARGET ? 0.03 : 0.018, 5, true);
      }),
    []
  );
  useLayoutEffect(() => () => (stone.dispose(), rings.forEach((r) => r.dispose())), [stone, rings]);
  const trail = useMemo(() => bowlTrail(state), [state]);
  const loss = lineLoss(trail[trail.length - 1]);
  const out = !Number.isFinite(loss) || loss > lineLoss(BOWL_START);
  const steps = state.bowlLrs.length;
  const lr = (state.lr - LR_RANGE[0]) / (LR_RANGE[1] - LR_RANGE[0]);
  return (
    <group>
      <group position={[-4.7, 0, 0]}>
        <mesh geometry={stone} material={marble('#f2ede2', THREE.DoubleSide)} castShadow receiveShadow />
        {rings.map((g, i) => (
          <mesh key={i} geometry={g} material={i === 0 ? material('brass', '#ffd98c') : inlay} />
        ))}
        <Roller trail={trail} />
      </group>
      <GlassDisplay
        position={[3.5, 0.78, 5.35]}
        rotation={[-0.62, -0.04, 0]}
        width={2.7}
        height={1.4}
        lines={[
          { text: `走了 ${steps} / ${BOWL_BUDGET} 步`, size: 0.33, color: steps > BOWL_BUDGET ? '#ff8f77' : '#cdb98c' },
          { text: out ? '飞出去了' : `误差 ${fmt(loss, loss < 1 ? 3 : 1)}`, size: 0.46, color: out ? '#ff8f77' : loss < BOWL_TARGET ? '#a9e08a' : '#ffc766' },
          { text: out ? `步子超过 ${stabilityLimit().toFixed(2)}` : loss < BOWL_TARGET ? '到谷底了' : `要低于 ${BOWL_TARGET}`, size: 0.33, color: '#cdb98c' },
        ]}
      />
      <Console position={[-2.2, 0, 5.9]} width={8} depth={1.9} lean={0.5}>
        <Knob position={[-2.75, 0.02, 0.16]} radius={0.42} reach={0.8} steps={Math.round((LR_RANGE[1] - LR_RANGE[0]) / LR_STEP) + 1} value={lr} disabled={!live} onChange={(v) => dispatch({ type: 'setLr', lr: LR_RANGE[0] + v * (LR_RANGE[1] - LR_RANGE[0]) })} />
        <Engraving text="每步迈多大（学习率）" height={0.29} color="#f2dcaa" align="left" position={[-3.75, 0.02, -0.63]} rotation={[-Math.PI / 2, 0, 0]} />
        <Engraving text={state.lr.toFixed(2)} height={0.42} weight={750} color="#ffd98f" glow position={[-1.6, 0.02, 0.16]} rotation={[-Math.PI / 2, 0, 0]} />
        {[
          { x: -0.35, text: '走一步', color: '#5fae5a', off: steps >= MAX_TRAIL, go: () => dispatch({ type: 'step', count: 1 }) },
          { x: 1.25, text: '走五步', color: '#5fae5a', off: steps >= MAX_TRAIL, go: () => dispatch({ type: 'step', count: 5 }) },
          { x: 2.95, text: '放回起点', color: '#d9662b', off: steps === 0, go: () => dispatch({ type: 'resetBall' }) },
        ].map((b) => (
          <group key={b.text} position={[b.x, 0.02, 0]}>
            <PushButton position={[0, 0, -0.15]} radius={0.32} color={b.color} disabled={!live || b.off} onPress={b.go} />
            <Engraving text={b.text} height={0.3} color="#f2dcaa" position={[0, 0.02, 0.62]} rotation={[-Math.PI / 2, 0, 0]} />
          </group>
        ))}
      </Console>
    </group>
  );
}

/** Rolls from landing to landing in the order the engine computed them, leaving a brass pin at each. */
function Roller({ trail }: { trail: readonly WB[] }) {
  const ball = useRef<THREE.Mesh>(null);
  const arrow = useRef<THREE.Group>(null);
  const pins = useRef<THREE.InstancedMesh>(null);
  const run = useRef({ i: trail.length - 1, t: 1, seen: trail });
  const m = useMemo(() => new THREE.Matrix4(), []);
  useLayoutEffect(() => {
    const r = run.current;
    const goesOn = trail.length >= r.seen.length && r.seen.every((p, k) => p.w === trail[k].w && p.b === trail[k].b);
    r.seen = trail;
    if (!goesOn || stageBridge.motionReduced()) {
      r.i = goesOn ? trail.length - 1 : 0;
      r.t = 1;
      if (!goesOn && stageBridge.motionReduced()) r.i = trail.length - 1;
    }
    const mesh = pins.current!;
    let n = 0;
    trail.forEach((p) => {
      if (lineLoss(p) > RIM_LOSS) return;
      const [x, z] = plan(p);
      mesh.setMatrixAt(n, m.makeTranslation(x, heightAt(p) + 0.02, z));
      n += 1;
    });
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [trail, m]);
  useFrame((_, raw) => {
    const r = run.current;
    if (r.t >= 1 && r.i < trail.length - 1) {
      r.i += 1;
      r.t = 0;
    }
    if (r.t < 1) {
      r.t = Math.min(1, r.t + Math.min(raw, 0.05) / BEAT);
      if (r.t >= 1) sfx(lineLoss(trail[r.i]) > RIM_LOSS ? 'wall' : 'tick', { gain: 0.7, pitch: 0.7 });
    }
    const to = trail[r.i];
    const from = trail[Math.max(0, r.i - 1)];
    const e = r.t * r.t * (3 - 2 * r.t);
    const [x, y, z] = rollAt(from, to, e);
    const b = ball.current!;
    b.position.set(x, y + R * 0.98, z);
    b.rotation.set(z * 3, 0, -x * 3);
    // the slope under the ball: the arrow points where it would roll
    const g = lineGradient(to);
    const [ox, oz] = plan(to);
    const [dx, dz] = plan({ w: to.w - g.w, b: to.b - g.b });
    const a = arrow.current!;
    a.visible = r.t >= 1 && lineLoss(to) < RIM_LOSS && lineLoss(to) > 0.02;
    a.position.set(ox, y + R, oz);
    a.rotation.y = Math.atan2(-(dz - oz), dx - ox);
    a.scale.x = Math.min(1.6, 0.35 + Math.hypot(g.w, g.b) * 0.14);
  });
  return (
    <group>
      <mesh ref={ball} castShadow material={material('ceramic', '#e8862e')}>
        <sphereGeometry args={[R, 36, 24]} />
      </mesh>
      <group ref={arrow}>
        <mesh position={[0.62, 0.02, 0]} rotation={[0, 0, -Math.PI / 2]} material={material('enamel', '#c8432f')} castShadow>
          <cylinderGeometry args={[0.035, 0.05, 0.62, 12]} />
        </mesh>
        <mesh position={[1.02, 0.02, 0]} rotation={[0, 0, -Math.PI / 2]} material={material('enamel', '#c8432f')} castShadow>
          <coneGeometry args={[0.12, 0.26, 20]} />
        </mesh>
      </group>
      <instancedMesh ref={pins} args={[undefined, undefined, MAX_TRAIL + 1]} material={material('brass', '#ffd27a')}>
        <cylinderGeometry args={[0.075, 0.075, 0.05, 14]} />
      </instancedMesh>
    </group>
  );
}
