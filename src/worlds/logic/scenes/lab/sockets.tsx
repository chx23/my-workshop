import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import * as THREE from 'three';
import type { CircuitNode } from '../../engine/contracts.ts';
import { textWidth, type BoardPlan, type PlanOptions } from './boardPlan.ts';

/*
 * Where things go on the main board, front to back: small gates, then the parts that keep time and
 * place, then the program with the controller, then the data path with its memory.
 */
interface Place {
  readonly name: string;
  readonly row: number;
  readonly x: number;
  readonly w: number;
  readonly d: number;
}
const PLACES: Readonly<Record<string, Place>> = {
  'teaching-pc@1': { name: '程序计数器', row: 0, x: -4.3, w: 3, d: 1.7 },
  'teaching-register16@1': { name: '指令寄存器', row: 0, x: 0.1, w: 3.9, d: 1.7 },
  'teaching-phase@1': { name: '拍计数器', row: 0, x: 4.5, w: 2.9, d: 1.7 },
  ROM: { name: 'ROM', row: 1, x: -3.7, w: 4.7, d: 3.2 },
  'teaching-controller@1': { name: '控制器', row: 1, x: 2.5, w: 5.4, d: 2.2 },
  'teaching-datapath@1': { name: '数据通路', row: 2, x: -2.65, w: 6.2, d: 2.2 },
  RAM: { name: 'RAM', row: 2, x: 3.7, w: 4.7, d: 3.2 },
};
const keyOf = (n: CircuitNode) => (n.type === 'COMPONENT' ? (n.componentKey ?? '') : n.type);

export const MAIN_BOARD: Pick<PlanOptions, 'socket' | 'sockets'> = {
  socket: (n) => PLACES[keyOf(n)] ?? null,
  sockets: [1.7, 3.2, 3.2],
};

const ink = new THREE.MeshBasicMaterial({ color: '#7fb0b0' });
const line = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** White print on the bare board: which part belongs where. It disappears under the part. */
export function SocketPrints({ plan }: { plan: BoardPlan }) {
  const taken = new Set(plan.parts.map((p) => keyOf(p.node)));
  const front = plan.rowZ.length - MAIN_BOARD.sockets!.length;
  return Object.entries(PLACES)
    .filter(([key]) => !taken.has(key))
    .map(([key, p]) => (
      <group key={key} position={[p.x, 0.012, plan.rowZ[front + p.row]]}>
        {[-1, 1].map((s) => (
          <group key={s}>
            <mesh geometry={line} material={ink} position={[0, 0, (s * p.d) / 2.4]} scale={[p.w, 1, 0.04]} />
            <mesh geometry={line} material={ink} position={[(s * p.w) / 2, 0, 0]} scale={[0.04, 1, p.d / 1.2]} />
          </group>
        ))}
        <Engraving text={p.name} height={Math.min(0.8, (p.w - 0.4) / textWidth(p.name))} color="#9cc7c5" weight={600} position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      </group>
    ));
}
