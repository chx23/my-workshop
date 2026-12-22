import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../audio/sfx.ts';
import { useStageCamera } from '../three/Stage.tsx';
import { stageBridge } from '../three/stageBridge.ts';
import { arrival, syncFront, table, useStand } from './stand.ts';
import { advance, COUNT, offset, placeOf, release } from './turntable.ts';
import { LEAN, LIFT, pose, VIEWS } from './view.ts';

export const DIVE_SECONDS = 0.62;
/** How far the visitor has raised or lowered their head, and whether the view is being dragged. */
export const gaze = { lift: 0, goal: 0 };

/** Turns the table, flies the camera, and hands both over the moment the visitor touches them. */
export function Rig({ active, onArrive }: { active: boolean; onArrive: (i: number) => void }) {
  const controls = useStageCamera((s) => s.controls);
  const entering = useStand((s) => s.entering);
  const done = useRef(onArrive);
  done.current = onArrive;
  const [s] = useState(() => {
    const v = () => new THREE.Vector3();
    return { eye: v(), target: v(), eyeA: v(), targetA: v(), eyeB: v(), targetB: v(), near: v(), live: false, t: 0, dive: 0, out: arrival.from >= 0 ? 1 : 0, fired: false, last: table.pos };
  });
  useEffect(() => {
    arrival.from = -1;
  }, []);
  useEffect(() => {
    s.fired = false;
  }, [entering, s]);
  useEffect(() => {
    if (!active) s.live = false;
  }, [active, s]);
  useFrame(({ gl }, dt) => {
    const still = stageBridge.motionReduced();
    if (advance(table, dt, still)) gl.shadowMap.needsUpdate = true;
    if (Math.round(s.last - 0.5) !== Math.round(table.pos - 0.5)) sfx('tick', { gain: 0.8, pitch: 0.7 });
    s.last = table.pos;
    syncFront();
  }, -2);
  useFrame(({ pointer, size }, raw) => {
    if (!controls || !active || stageBridge.transfer().phase === 'out') {
      s.live = false;
      return;
    }
    const still = stageBridge.motionReduced();
    const dt = Math.min(raw, 0.05);
    const aspect = size.width / size.height;
    s.t += still ? 0 : dt;
    gaze.lift += (gaze.goal - gaze.lift) * (still ? 1 : 1 - Math.exp(-9 * dt));
    const a = Math.floor(table.pos), k = THREE.MathUtils.smoothstep(table.pos - a, 0, 1);
    pose(((a % COUNT) + COUNT) % COUNT, aspect, gaze.lift, s.eyeA, s.targetA);
    pose((((a + 1) % COUNT) + COUNT) % COUNT, aspect, gaze.lift, s.eyeB, s.targetB);
    s.eyeA.lerp(s.eyeB, k);
    s.targetA.lerp(s.targetB, k);
    // between two exhibits the camera leans back to take in the turning table
    s.near.copy(s.eyeA).sub(s.targetA);
    s.eyeA.addScaledVector(s.near, 0.11 * Math.sin(Math.PI * k));
    if (!still) {
      s.eyeA.x += pointer.x * 0.5 + Math.sin(s.t * 0.23) * 0.42;
      s.eyeA.y += pointer.y * 0.32 + Math.sin(s.t * 0.31) * 0.2;
    }
    if (!s.live) {
      controls.getPosition(s.eye, false);
      controls.getTarget(s.target, false);
      s.live = true;
      if (s.out) s.eye.copy(s.eyeA), s.target.copy(s.targetA);
    }
    const w = still ? 1 : 1 - Math.exp(-6.5 * dt);
    s.eye.lerp(s.eyeA, w);
    s.target.lerp(s.targetA, w);
    // into a machine, or back out of the one just left
    const id = entering ?? (s.out > 0 ? useStand.getState().front : null);
    s.dive = entering === null ? 0 : Math.min(1, s.dive + (still ? 1 : raw / DIVE_SECONDS));
    if (s.out > 0) s.out = still ? 0 : Math.max(0, s.out - raw / 1.25);
    const z = entering !== null ? s.dive ** 2.4 : s.out ** 2.2;
    s.eyeA.copy(s.eye);
    s.targetA.copy(s.target);
    if (id !== null && z > 0) {
      const { heart, dir } = VIEWS[id];
      s.near.copy(heart).addScaledVector(dir, 3.6);
      s.eyeA.lerp(s.near, z);
      s.targetA.lerp(heart, Math.min(1, z * 1.4));
    }
    void controls.setLookAt(s.eyeA.x, s.eyeA.y, s.eyeA.z, s.targetA.x, s.targetA.y, s.targetA.z, false);
    if (entering !== null && s.dive >= 1 && !s.fired) {
      s.fired = true;
      done.current(entering);
    }
  });
  return null;
}

/** The visitor's hand on the table: sideways it turns, up and down it raises the view a little. */
export function Grip({ active, onTouch }: { active: boolean; onTouch: () => void }) {
  const gl = useThree((s) => s.gl);
  const controls = useStageCamera((s) => s.controls);
  const touch = useRef(onTouch);
  touch.current = onTouch;
  useEffect(() => {
    if (!active || !controls) return;
    // the camera library would orbit on the same drag
    const mouse = { ...controls.mouseButtons }, fingers = { ...controls.touches };
    Object.assign(controls.mouseButtons, { left: 0, right: 0, middle: 0 });
    Object.assign(controls.touches, { one: 0, two: 0, three: 0 });
    const el = gl.domElement;
    let from: { x: number; y: number; pos: number; lift: number; id: number } | null = null;
    let turning = false, last = 0, at = 0, speed = 0;
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary) return;
      touch.current();
      from = { x: e.clientX, y: e.clientY, pos: table.pos, lift: gaze.goal, id: e.pointerId };
      turning = false;
    };
    const move = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (!turning) {
        if (Math.hypot(dx, dy) < 7) return;
        // the joystick or another control has taken this pointer
        if (!controls.enabled) {
          from = null;
          return;
        }
        turning = true;
        table.held = true;
        table.v = 0;
        from.x = e.clientX;
        from.pos = table.pos;
        at = performance.now();
        last = table.pos;
        speed = 0;
        el.setPointerCapture(e.pointerId);
        document.body.style.cursor = 'grabbing';
        return;
      }
      table.pos = from.pos - (e.clientX - from.x) / Math.max(420, el.clientWidth * 0.4);
      gaze.goal = THREE.MathUtils.clamp(from.lift + dy * 0.0016, -0.2, 0.3);
      const now = performance.now();
      if (now - at > 8) {
        speed = THREE.MathUtils.lerp(speed, ((table.pos - last) * 1000) / (now - at), 0.5);
        last = table.pos;
        at = now;
      }
    };
    const up = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      from = null;
      if (!turning) return;
      document.body.style.cursor = '';
      release(table, performance.now() - at > 90 ? 0 : speed);
    };
    // a sideways swipe on a trackpad turns it too, one exhibit a gesture
    let swept = 0, sweptAt = 0, spent = false;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      const now = performance.now();
      if (now - sweptAt > 160) (swept = 0), (spent = false);
      sweptAt = now;
      swept += e.deltaX;
      if (spent || Math.abs(swept) < 40) return;
      spent = true;
      touch.current();
      table.goal += Math.sign(swept);
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      Object.assign(controls.mouseButtons, mouse);
      Object.assign(controls.touches, fingers);
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
      if (table.held) release(table, 0);
      if (turning) document.body.style.cursor = '';
    };
  }, [active, controls, gl]);
  return null;
}

/** Carries the console: on the leaning cradle in the hall, level under the lens inside. */
export function ConsoleMount({ home, children }: { home: boolean; children: ReactNode }) {
  const seat = useRef<THREE.Group>(null);
  const lean = useRef<THREE.Group>(null);
  const k = useRef(home ? 1 : 0);
  useFrame((_, raw) => {
    k.current += (Number(home) - k.current) * (stageBridge.motionReduced() ? 1 : 1 - Math.exp(-7 * Math.min(raw, 0.05)));
    if (Math.abs(Number(home) - k.current) < 1e-4) k.current = Number(home);
    lean.current!.rotation.x = LEAN * k.current;
    lean.current!.position.y = LIFT * k.current;
    const p = placeOf(0, home ? table.pos : 0);
    seat.current!.position.set(p.x, 0, p.z);
    seat.current!.rotation.y = p.yaw;
    seat.current!.visible = Math.abs(offset(0, table.pos)) < 2.6 || !home;
  });
  return (
    <group ref={seat}>
      <group ref={lean} rotation={[home ? LEAN : 0, 0, 0]} position={[0, home ? LIFT : 0, 0]}>
        {children}
      </group>
    </group>
  );
}
