import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CANVAS_CODE } from '../../../../platform/three/canvasText.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import type { Signal } from '../../engine/contracts.ts';
import type { WaveClock } from './Leads.tsx';

export interface Channel {
  readonly name: string;
  readonly bits: number;
  readonly value: Signal | undefined;
  /** Seconds after the last change when this value shows. */
  readonly delay: number;
}

const W = 384;
const H = 264;
const SPAN = 7; // seconds across the screen
const COLOURS = ['#7df0b2', '#ffd36b', '#7fd4ff'];

const knob = new THREE.CylinderGeometry(0.12, 0.13, 0.12, 18);

/**
 * A cathode-ray scope on the bench. It records what the lamps and switches really show, so the
 * output edge can be seen to come a moment after the input edge.
 */
export function Scope({ position, rotation, scale = 1, channels, wave, tick, on }: { position: V3; rotation?: V3; scale?: number; channels: readonly Channel[]; wave: { readonly current: WaveClock }; tick: number; on: boolean }) {
  const { canvas, texture } = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = W;
    el.height = H;
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    return { canvas: el, texture: t };
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  const glass = useMemo(() => new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }), [texture]);
  useEffect(() => () => glass.dispose(), [glass]);

  // edges seen so far: per channel a list of [time, value]
  const log = useRef<{ t: number; v: Signal | undefined }[][]>([]);
  const clock = useRef(0);
  const since = useRef(1);
  const ticks = useRef<number[]>([]);
  const lastTick = useRef(tick);
  const names = channels.map((c) => c.name).join();
  useEffect(() => {
    log.current = channels.map((c) => [{ t: -99, v: c.value }]);
    ticks.current = [];
    since.current = 1;
    // a new set of channels starts a new recording
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names]);
  useEffect(() => {
    if (tick !== lastTick.current) ticks.current.push(clock.current);
    lastTick.current = tick;
  }, [tick]);

  useFrame((_, dt) => {
    if (!on) return;
    const still = stageBridge.motionReduced();
    clock.current += Math.min(dt, 0.1);
    const now = clock.current;
    let changed = false;
    channels.forEach((c, i) => {
      const line = (log.current[i] ??= [{ t: -99, v: c.value }]);
      if (line[line.length - 1].v !== c.value && (still || wave.current.t >= c.delay)) {
        line.push({ t: now, v: c.value });
        changed = true;
      }
      while (line.length > 2 && line[1].t < now - SPAN - 0.2) line.shift();
    });
    while (ticks.current.length && ticks.current[0] < now - SPAN) ticks.current.shift();
    since.current += dt;
    if (since.current < 1 / 20 && !changed) return;
    since.current = 0;

    const c = canvas.getContext('2d')!;
    c.fillStyle = '#06231c';
    c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(120,220,180,0.16)';
    c.lineWidth = 1;
    c.beginPath();
    for (let i = 1; i < 8; i += 1) {
      const x = (i * W) / 8 - (still ? 0 : ((now * W) / SPAN) % (W / 8));
      c.moveTo(x, 0);
      c.lineTo(x, H);
    }
    for (let i = 1; i < 6; i += 1) {
      c.moveTo(0, (i * H) / 6);
      c.lineTo(W, (i * H) / 6);
    }
    c.stroke();
    const x = (t: number) => W - 14 - ((now - t) / SPAN) * (W - 14);
    for (const t of ticks.current) {
      c.strokeStyle = 'rgba(255,255,255,0.35)';
      c.setLineDash([5, 6]);
      c.beginPath();
      c.moveTo(x(t), 0);
      c.lineTo(x(t), H);
      c.stroke();
      c.setLineDash([]);
    }
    const lane = H / channels.length;
    channels.forEach((ch, i) => {
      const line = log.current[i] ?? [];
      const top = i * lane + lane * 0.22;
      const bottom = i * lane + lane * 0.84;
      c.strokeStyle = COLOURS[i % COLOURS.length];
      c.shadowColor = COLOURS[i % COLOURS.length];
      c.shadowBlur = 9;
      c.lineWidth = 4;
      c.lineJoin = 'round';
      c.beginPath();
      const level = (v: Signal | undefined) => (typeof v === 'number' ? (v ? top : bottom) : (top + bottom) / 2);
      line.forEach((p, k) => {
        const x0 = Math.max(-6, x(p.t));
        const x1 = k + 1 < line.length ? x(line[k + 1].t) : W - 14;
        if (k === 0) c.moveTo(x0, level(p.v));
        else c.lineTo(x0, level(p.v));
        if (typeof p.v === 'number') c.lineTo(x1, level(p.v));
        else for (let q = x0; q < x1; q += 6) c.lineTo(q, level(p.v) + (((q / 6) | 0) % 2 ? 7 : -7));
      });
      c.stroke();
      c.shadowBlur = 0;
      const last = line[line.length - 1]?.v;
      c.beginPath();
      c.arc(W - 14, level(last), 6, 0, 7);
      c.fillStyle = '#ffffff';
      c.fill();
      // the name stands on the tube itself, in front of the oldest part of the trace
      const name = `${ch.name}${ch.bits > 1 && typeof last === 'number' ? ` ${last}` : ''}`;
      c.font = `700 56px ${CANVAS_CODE}`;
      c.textBaseline = 'middle';
      c.fillStyle = 'rgba(6,35,28,0.86)';
      c.fillRect(0, i * lane + lane / 2 - 34, c.measureText(name).width + 26, 68);
      c.fillStyle = COLOURS[i % COLOURS.length];
      c.fillText(name, 12, i * lane + lane / 2 + 3);
    });
    texture.needsUpdate = true;
  });

  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined} scale={scale}>
      <Block mat="enamel" tint="#7f8d8b" size={[3.3, 2.5, 1.7]} position={[0, 1.36, -0.85]} bevel={0.1} />
      <Block mat="aluminium" tint="#c3cbce" size={[3.16, 2.36, 0.08]} position={[0, 1.36, 0.03]} bevel={0.05} />
      <Block mat="blackSteel" size={[2.96, 1.94, 0.12]} position={[0, 1.52, 0.06]} bevel={0.09} />
      <mesh material={glass} position={[0, 1.52, 0.125]}>
        <planeGeometry args={[2.72, 1.7]} />
      </mesh>
      {[-1.15, -0.7, 0.5, 0.95].map((k, i) => (
        <mesh key={k} geometry={knob} material={material(i % 2 ? 'blackSteel' : 'brass')} position={[k, 0.36, 0.12]} rotation={[Math.PI / 2, 0, 0]} castShadow />
      ))}
      {[-1.2, 1.2].map((k) => (
        <Block key={k} mat="rubber" size={[0.4, 0.14, 1.2]} position={[k, 0.07, -0.8]} />
      ))}
    </group>
  );
}
