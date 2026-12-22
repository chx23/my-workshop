import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import { PushButton } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { MLP_BUDGET, MLP_CHUNK, MLP_LRS, type N04Action, type N04LevelState } from '../../levels/N04.runtime.ts';
import { N04_TARGET_LOSS } from '../../levels/neuralLevels.ts';
import { Console, KeyRow, Tag } from '../observatory/parts.tsx';
import { Cable, cableCurve } from '../observatory/Cable.tsx';
import { backward } from './backward.ts';
import { netOf } from './surfaces.ts';

/** Fourth act, second half: the same exclusive-or, but the seventeen numbers set themselves. */
const IN: readonly V3[] = [[-7.6, 0.5, -2.1], [-7.6, 0.5, 1.4]];
const HID: readonly V3[] = [-3.5, -1.4, 0.7, 2.8].map((z) => [-4.3, 0.5, z]);
const OUT: V3 = [-0.9, 0.5, -0.3];
const nodeAt = (id: string): V3 => (id === 'y0' ? OUT : (id[0] === 'x' ? IN : HID)[Number(id.slice(1))]);
const bead = new THREE.MeshBasicMaterial({ color: '#ffe3a0', toneMapped: false });
const RUN = 1.5;

export function Net({ state, live, dispatch }: { state: N04LevelState; live: boolean; dispatch: (a: N04Action) => void }) {
  const net = netOf(state);
  const back = useMemo(() => backward(net.params, net.step), [net]);
  const [picked, setPicked] = useState<string | null>(null);
  const edges = useMemo(
    () => back.edges.map((e) => {
      const a = nodeAt(e.from);
      const b = nodeAt(e.to);
      return { ...e, a: [a[0] + 0.5, a[1], a[2]] as V3, b: [b[0] - 0.62, b[1], b[2]] as V3 };
    }),
    [back]
  );
  const wires = useMemo(() => edges.map((e) => cableCurve(e.a, e.b, 0.3)), [edges]);
  // the pulse runs from the output back to the inputs, once for every chunk that was trained
  const clock = useRef(1);
  const seen = useRef(state.segments.length);
  const send = () => {
    clock.current = 0;
    sfx('signal', { gain: 0.6 });
  };
  useEffect(() => {
    if (state.segments.length > seen.current && !stageBridge.motionReduced()) send();
    seen.current = state.segments.length;
  }, [state.segments.length]);
  const pulses = useRef<THREE.InstancedMesh>(null);
  const [m, p] = useMemo(() => [new THREE.Matrix4(), new THREE.Vector3()], []);
  useFrame((_, raw) => {
    const mesh = pulses.current!;
    if (clock.current >= 1) {
      mesh.visible = false;
      return;
    }
    clock.current = Math.min(1, clock.current + Math.min(raw, 0.05) / RUN);
    mesh.visible = true;
    edges.forEach((e, i) => {
      const t = clock.current * 2 - (e.layer === 'hidden-output' ? 0 : 1);
      if (t < 0 || t > 1) m.makeScale(0, 0, 0);
      else {
        wires[i].getPoint(1 - t * t * (3 - 2 * t), p);
        const s = 0.09 + 0.2 * Math.sqrt(e.share);
        m.makeScale(s, s, s).setPosition(p);
      }
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  const chosen = edges.find((e) => e.id === picked);
  return (
    <group>
      {IN.map((at, i) => (
        <Post key={i} at={at} text={i ? 'x₂' : 'x₁'} r={0.5} />
      ))}
      {HID.map((at, i) => (
        <Post key={i} at={at} text={`${Math.round(back.blame[i] * 100)}%`} r={0.5} />
      ))}
      <Post at={OUT} text="输出" r={0.62} />
      {edges.map((e) => (
        <Cable key={e.id} from={e.a} to={e.b} sag={0.3} radius={0.022 + 0.13 * Math.sqrt(e.share)} tone={e.weight >= 0 ? 'plus' : 'minus'} onPress={live ? () => (sfx('tick'), setPicked(picked === e.id ? null : e.id)) : undefined} />
      ))}
      <instancedMesh ref={pulses} args={[undefined, undefined, 12]} material={bead} frustumCulled={false}>
        <sphereGeometry args={[1, 16, 12]} />
      </instancedMesh>
      <Tape history={net.lossHistory} />
      <GlassDisplay
        position={[3.5, 0.78, 5.35]}
        rotation={[-0.62, -0.04, 0]}
        width={2.7}
        height={1.4}
        lines={
          chosen
            ? [
                { text: `${chosen.from[0] === 'x' ? `x${chosen.from === 'x0' ? '₁' : '₂'} 到第 ${Number(chosen.to.slice(1)) + 1} 个` : `第 ${Number(chosen.from.slice(1)) + 1} 个到输出`}`, size: 0.33, color: '#cdb98c' },
                { text: `分到 ${Math.round(chosen.share * 100)}%`, size: 0.46, color: '#ffc766' },
                { text: `权重 ${chosen.weight.toFixed(2)}`, size: 0.33, color: '#cdb98c' },
              ]
            : [
                { text: `练了 ${net.step} / ${MLP_BUDGET} 步`, size: 0.33, color: '#cdb98c' },
                { text: `误差 ${back.loss.toFixed(3)}`, size: 0.46, color: back.loss < N04_TARGET_LOSS ? '#a9e08a' : '#ffc766' },
                { text: `分对 ${back.right} / 4`, size: 0.33, color: back.right === 4 ? '#a9e08a' : '#cdb98c' },
              ]
        }
      />
      <Console position={[-2.2, 0, 5.9]} width={7.6} depth={1.9} lean={0.5}>
        <Engraving text="学习率" height={0.3} color="#f2dcaa" align="left" position={[-3.4, 0.02, -0.66]} rotation={[-Math.PI / 2, 0, 0]} />
        <KeyRow position={[-3.4, 0, 0.05]} options={MLP_LRS.map((v) => ({ value: v, label: String(v) }))} value={state.mlpLr} disabled={!live} height={0.32} onPick={(lr) => dispatch({ type: 'setMlpLr', lr })} />
        {[
          { x: 0.2, text: `练 ${MLP_CHUNK} 步`, color: '#5fae5a', off: net.step >= MLP_BUDGET, go: () => dispatch({ type: 'train' }) },
          { x: 1.65, text: '往回分', color: '#e0a23c', off: false, go: send },
          { x: 3.05, text: '重新来', color: '#d9662b', off: state.segments.length === 0, go: () => dispatch({ type: 'resetNet' }) },
        ].map((b) => (
          <group key={b.text} position={[b.x, 0.02, 0]}>
            <PushButton position={[0, 0, -0.2]} radius={0.3} color={b.color} disabled={!live || b.off} onPress={b.go} />
            <Engraving text={b.text} height={0.3} color="#f2dcaa" position={[0, 0.02, 0.54]} rotation={[-Math.PI / 2, 0, 0]} />
          </group>
        ))}
      </Console>
    </group>
  );
}

function Post({ at, text, r }: { at: V3; text: string; r: number }) {
  return (
    <group position={[at[0], 0, at[2]]}>
      <mesh material={material('walnut', '#8d6d51')} position={[0, 0.2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r, r * 1.08, 0.4, 44]} />
      </mesh>
      <mesh material={material('brass')} position={[0, 0.5, 0]} castShadow>
        <cylinderGeometry args={[r * 0.98, r * 0.98, 0.22, 44]} />
      </mesh>
      <mesh material={material('enamel', '#17212b')} position={[0, 0.62, 0]}>
        <cylinderGeometry args={[r * 0.94, r * 0.94, 0.05, 44]} />
      </mesh>
      <Tag position={[0, 0.74, r * 0.55]} text={text} />
    </group>
  );
}

/** The recorder behind the net: one stroke per step, straight from the training history. */
function Tape({ history }: { history: readonly { readonly step: number; readonly loss: number }[] }) {
  const W = 5.4;
  const H = 1.75;
  return (
    <group position={[-5.3, 1.55, -4.75]} rotation={[-0.16, 0.04, 0]}>
      <Block mat="walnut" tint="#7d5f46" size={[W + 0.5, H + 0.4, 0.24]} position={[0, 0, -0.14]} bevel={0.05} />
      <Block mat="paper" tint="#eadfc4" size={[W, H, 0.03]} bevel={0.01} cast={false} />
      {[1, -1].map((s) => (
        <mesh key={s} position={[s * (W / 2 + 0.05), 0, 0.08]} material={material('brass')} castShadow>
          <cylinderGeometry args={[0.13, 0.13, H + 0.3, 24]} />
        </mesh>
      ))}
      <Painting
        width={W - 0.3}
        height={H - 0.1}
        px={170}
        transparent
        text="误差练了步目标低于0123456789."
        position={[0, 0, 0.022]}
        deps={[history]}
        draw={(c, w, h) => {
          const top = 0.3;
          const x = (s: number) => 118 + (s / MLP_BUDGET) * (w - 160);
          const y = (v: number) => h - 46 - (Math.min(v, top) / top) * (h - 78);
          c.strokeStyle = 'rgba(70,50,28,0.25)';
          c.lineWidth = 2;
          c.beginPath();
          for (let s = 0; s <= MLP_BUDGET; s += 25) {
            c.moveTo(x(s), y(0));
            c.lineTo(x(s), y(top));
          }
          c.stroke();
          c.setLineDash([12, 9]);
          c.strokeStyle = '#3f7a46';
          c.lineWidth = 4;
          c.beginPath();
          c.moveTo(x(0), y(N04_TARGET_LOSS));
          c.lineTo(x(MLP_BUDGET), y(N04_TARGET_LOSS));
          c.stroke();
          c.setLineDash([]);
          c.fillStyle = '#2d1d0f';
          c.font = uiFont(44, 700);
          c.textBaseline = 'middle';
          c.textAlign = 'left';
          c.fillText('误差', 14, 34);
          c.fillStyle = '#2f6236';
          c.fillText(String(N04_TARGET_LOSS), 14, y(N04_TARGET_LOSS));
          c.strokeStyle = '#b3402c';
          c.lineWidth = 7;
          c.lineJoin = 'round';
          c.beginPath();
          history.forEach((q, i) => (i ? c.lineTo(x(q.step), y(q.loss)) : c.moveTo(x(q.step), y(q.loss))));
          c.stroke();
          const e = history[history.length - 1];
          c.fillStyle = '#b3402c';
          c.beginPath();
          c.arc(x(e.step), y(e.loss), 11, 0, 7);
          c.fill();
        }}
      />
    </group>
  );
}
