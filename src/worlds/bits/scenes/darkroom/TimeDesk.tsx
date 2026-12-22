import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import { RUN_LENGTH, STORAGE_BY_ID, formatLatency, runAccesses, type AccessRun, type StorageId } from '../../engine/storage.ts';
import { D06_CACHE, avgAt, fmtNs, type D06State } from '../../levels/D06.runtime.ts';
import { DESK } from './FilmDesk.tsx';
import { CONTROL, RULER, rulerX } from './geometry.ts';
import { LitPlate } from './parts.tsx';
import type { Playing } from './Requests.tsx';

const WORST = RUN_LENGTH * D06_CACHE.missNs;
const TAPE = 11.7;
/** The graph stands right above the hit-rate slider, so the handle points at its own place on it. */
const GRAPH = { x: CONTROL.rate.x, width: CONTROL.rate.length, top: -0.02, height: 0.98 } as const;
const segmentHit = new THREE.MeshBasicMaterial({ color: '#c98a1c', toneMapped: false });
const segmentMiss = new THREE.MeshBasicMaterial({ color: '#b3301c', toneMapped: false });
const unit = new THREE.BoxGeometry(1, 1, 1);

/** Every access as a piece of tape as long as it took: many thin slivers, a few long pieces. */
export function TimeTape({ run, playing }: { run: AccessRun | null; playing: RefObject<Playing | null> }) {
  const hits = useRef<THREE.InstancedMesh>(null);
  const misses = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const at = new THREE.Vector3();
    const size = new THREE.Vector3();
    let h = 0;
    let k = 0;
    for (const a of run?.accesses ?? []) {
      const w = (a.ns / WORST) * TAPE;
      m.compose(at.set(-TAPE / 2 + (a.startNs / WORST) * TAPE + w / 2, 0, 0), q, size.set(a.hit ? w : w * 0.94, 0.34, 0.05));
      if (a.hit) hits.current!.setMatrixAt(h++, m);
      else misses.current!.setMatrixAt(k++, m);
    }
    hits.current!.instanceMatrix.needsUpdate = misses.current!.instanceMatrix.needsUpdate = true;
  }, [run]);
  useFrame(() => {
    const p = playing.current;
    const done = !run ? 0 : p ? p.done : RUN_LENGTH;
    let h = 0;
    for (let i = 0; i < done; i += 1) if (run!.accesses[i].hit) h += 1;
    hits.current!.count = h;
    misses.current!.count = done - h;
  });
  return (
    <group position={[0, 0.5, 0.03]}>
      <instancedMesh ref={hits} args={[unit, segmentHit, RUN_LENGTH]} frustumCulled={false} />
      <instancedMesh ref={misses} args={[unit, segmentMiss, RUN_LENGTH]} frustumCulled={false} />
    </group>
  );
}

export function TimeTable({ state, run, tenth }: { state: D06State; run: AccessRun | null; tenth: number }) {
  const over = run !== null && tenth >= 10;
  const { hitNs, missNs, budgetNs } = D06_CACHE;
  const share = run ? { hit: run.hits * hitNs, miss: (RUN_LENGTH - run.hits) * missNs } : null;
  return (
    <Painting
      lit
      width={DESK.width}
      height={DESK.height}
      px={150}
      position={[0, 0, 0.012]}
      text="0123456789. ns一次访问，接。每段多长就是它花了久共命中占没平均先选个率再送出去量这条线公式算的来点都在上"
      deps={[run, over, state.runs, state.hitRate]}
      draw={(c, w, h) => {
        const u = w / DESK.width;
        const X = (x: number) => (x + DESK.width / 2) * u;
        const Y = (y: number) => (DESK.height / 2 - y) * u;
        const glow = c.createLinearGradient(0, 0, 0, h);
        glow.addColorStop(0, '#c4d6ea');
        glow.addColorStop(1, '#9fb6cf');
        c.fillStyle = glow;
        c.fillRect(0, 0, w, h);
        c.textBaseline = 'middle';
        c.fillStyle = '#16222e';
        c.font = uiFont(0.27 * u, 700);
        c.textAlign = 'left';
        c.fillText(`${RUN_LENGTH} 次访问，一次接一次。每段多长，就是它花了多久`, X(-TAPE / 2), Y(0.98));
        c.textAlign = 'right';
        c.font = uiFont(0.32 * u, 700);
        if (over) c.fillText(`一共 ${fmtNs(run!.totalNs)}`, X(TAPE / 2), Y(0.98));
        c.fillStyle = '#7e95ae';
        c.fillRect(X(-TAPE / 2), Y(0.68), TAPE * u, 0.36 * u);
        // the budget on the tape: a hundred times the allowed average
        const limit = -TAPE / 2 + ((budgetNs * RUN_LENGTH) / WORST) * TAPE;
        c.fillStyle = '#0e5a36';
        c.fillRect(X(limit) - 2, Y(0.78), 4, 0.58 * u);

        // the formula as a line, the measured runs as points
        const gx = (p: number) => X(GRAPH.x + (p / 100 - 0.5) * GRAPH.width);
        const gy = (ns: number) => Y(GRAPH.top - GRAPH.height * (1 - ns / missNs));
        c.strokeStyle = 'rgba(22,34,46,0.35)';
        c.lineWidth = 2;
        c.strokeRect(gx(0), gy(missNs), gx(100) - gx(0), gy(0) - gy(missNs));
        c.strokeStyle = '#0e5a36';
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(gx(0), gy(budgetNs));
        c.lineTo(gx(100), gy(budgetNs));
        c.stroke();
        // the formula joins the points only once there are two of them to join
        const checked = new Set(state.runs).size - (over || !run ? 0 : 1) > 1;
        if (checked) {
          c.strokeStyle = '#23303d';
          c.lineWidth = 4;
          c.beginPath();
          c.moveTo(gx(0), gy(avgAt(0)));
          c.lineTo(gx(100), gy(avgAt(100)));
          c.stroke();
          c.fillStyle = '#23303d';
          c.textAlign = 'right';
          c.font = uiFont(0.24 * u, 600);
          c.fillText('这条线是公式算的，量出来的点都在线上', gx(100) - 0.12 * u, gy(missNs) + 0.2 * u);
        }
        c.setLineDash([6, 6]);
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(gx(state.hitRate), gy(missNs));
        c.lineTo(gx(state.hitRate), gy(0));
        c.stroke();
        c.setLineDash([]);
        for (const r of state.runs) {
          if (r === state.hitRate && !over) continue;
          const measured = runAccesses(r, hitNs, missNs).averageNs;
          c.fillStyle = measured <= budgetNs + 1e-9 ? '#0e5a36' : '#b3301c';
          c.beginPath();
          c.arc(gx(r), gy(measured), 0.1 * u, 0, 7);
          c.fill();
        }
        c.fillStyle = '#16222e';
        c.textAlign = 'right';
        c.font = codeFont(0.23 * u, 600);
        c.fillText(`${missNs}`, gx(0) - 0.08 * u, gy(missNs) + 0.1 * u);
        c.fillStyle = '#0e5a36';
        c.fillText(`${budgetNs}`, gx(0) - 0.08 * u, gy(budgetNs));

        const left = X(GRAPH.x + GRAPH.width / 2 + 0.35);
        c.textAlign = 'left';
        c.fillStyle = '#16222e';
        if (!share) {
          c.font = uiFont(0.3 * u, 600);
          c.fillText('先选一个命中率，', left, Y(-0.24));
          c.fillText('再送出去量一量', left, Y(-0.64));
        } else if (over) {
          const lines = [
            `命中 ${run!.hits} 次，占 ${share.hit} ns`,
            `没命中 ${RUN_LENGTH - run!.hits} 次，占 ${share.miss} ns`,
          ];
          c.font = uiFont(0.27 * u, 600);
          lines.forEach((t, i) => {
            c.fillStyle = i ? '#8f2413' : '#7a5208';
            c.fillText(t, left, Y(-0.1 - i * 0.34));
          });
          const good = run!.averageNs <= budgetNs + 1e-9;
          c.fillStyle = good ? '#0e5a36' : '#9c2414';
          c.font = uiFont(0.36 * u, 700);
          c.fillText(`平均 ${fmtNs(run!.averageNs)}`, left, Y(-0.86));
        }
      }}
    />
  );
}

/** Where each wait falls when every mark is ten times the one before. A flag goes up as a floor is timed. */
export function TimeRuler({ order, known }: { order: readonly StorageId[]; known: number }) {
  return (
    <group position={[0.2, 0, 4.5]}>
      <Block mat="beech" size={[RULER.length + 0.9, 0.84, 0.8]} position={[0, 0.4, 0]} bevel={0.06} />
      <group position={[0, 0.41, 0.405]}>
        <Painting
          width={RULER.length + 0.7}
          height={0.74}
          px={130}
          text="0123456789 nsµm时间尺：每往右一格就慢倍"
          draw={(c, w, h) => {
            const u = w / (RULER.length + 0.7);
            c.fillStyle = '#d9b98a';
            c.fillRect(0, 0, w, h);
            c.fillStyle = '#26170a';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.font = uiFont(0.27 * u, 700);
            for (let d = 0; d <= RULER.decades; d += 1) {
              const x = w / 2 + rulerX(RULER.from * 10 ** d) * u;
              c.fillRect(x - 1.5, 0, 3, 0.1 * u);
              c.fillText(formatLatency(RULER.from * 10 ** d), x, 0.25 * u);
            }
            c.fillStyle = '#6b4a26';
            c.fillText('时间尺：每往右一格，就慢 10 倍', w / 2, 0.56 * u);
          }}
          deps={[]}
        />
      </group>
      {order.map((id, i) => (
        <Flag key={id} id={id} up={i < known} />
      ))}
    </group>
  );
}

function Flag({ id, up }: { id: StorageId; up: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const k = useSpring(up ? 1 : 0, 190, 13);
  useFrame(() => {
    ref.current!.scale.y = Math.max(0.001, k.current);
    ref.current!.visible = k.current > 0.02;
  });
  const { name, latencyNs } = STORAGE_BY_ID[id];
  return (
    <group ref={ref} position={[rulerX(latencyNs), 0.8, 0.1]}>
      <Block mat="brass" size={[0.06, 0.4, 0.06]} position={[0, 0.2, 0]} bevel={0.01} />
      <LitPlate position={[0, 0.56, 0]} width={0.36 * name.length + 0.12} height={0.42} lines={[{ text: name, size: 0.36 }]} />
    </group>
  );
}
