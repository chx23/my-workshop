import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import { Label } from '../../../../platform/three/primitives.tsx';
import type { Signal } from '../../engine/contracts.ts';
import { showValue } from '../../ui/GateNode.tsx';
import { lineUp, textWidth, type BoardPlan, type PartSpot } from './boardPlan.ts';
import { LED_OFF, LED_ON } from './Switches.tsx';
import type { Travel } from './timing.ts';
import { useShown } from './useWave.ts';

/** The tilt that turns a standing panel to the player's eyes. */
export const FACE_TILT = -0.62;

const dome = new THREE.SphereGeometry(0.36, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2);
const bezel = new THREE.TorusGeometry(0.4, 0.07, 12, 36);
const glowSheet = (() => {
  if (typeof document === 'undefined') return null;
  const el = document.createElement('canvas');
  el.width = el.height = 128;
  const c = el.getContext('2d')!;
  const g = c.createRadialGradient(64, 64, 6, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,190,90,0.9)');
  g.addColorStop(0.4, 'rgba(255,170,60,0.28)');
  g.addColorStop(1, 'rgba(255,160,40,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(el);
})();

/** A pilot lamp behind glass. It takes a moment to warm up and to die down. */
function Lamp({ on, dead }: { on: boolean; dead: boolean }) {
  const glass = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#7a4a1e', emissive: '#ffa726', emissiveIntensity: 0, roughness: 0.22, clearcoat: 1 }), []);
  const halo = useMemo(() => new THREE.MeshBasicMaterial({ map: glowSheet, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 }), []);
  useEffect(() => () => (glass.dispose(), halo.dispose()), [glass, halo]);
  const heat = useSpring(on ? 1 : 0, 180, 22);
  useFrame(() => {
    const k = Math.max(0, heat.current);
    glass.emissiveIntensity = 0.05 + k * 2.6;
    glass.color.set(dead ? '#4d4a55' : '#7a4a1e');
    halo.opacity = k * 0.85;
  });
  return (
    <group>
      <mesh geometry={bezel} material={material('brass')} position={[0, 0, 0.05]} castShadow />
      <mesh geometry={dome} material={glass} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.04]} />
      <mesh material={halo} position={[0, 0, 0.3]} renderOrder={3}>
        <planeGeometry args={[2.1, 2.1]} />
      </mesh>
    </group>
  );
}

function Unit({ spot, value, delay, wrong, expected, wired, tags, tight }: { spot: PartSpot; value: Signal | undefined; delay: number; wrong: boolean; expected?: number; wired: boolean; tags: boolean; tight: boolean }) {
  const v = useShown(value, delay);
  const bits = spot.node.bits ?? 1;
  const text = !wired ? `${spot.name} ${tight ? '没接' : '还没接线'}` : `${spot.name} = ${showValue(v, bits)}${wrong && expected !== undefined ? `，应为 ${expected}` : ''}`;
  const pitch = Math.min(0.36, (spot.w - 0.3) / bits);
  return (
    <group position={[spot.x, 0, 0]}>
      {bits === 1 ? (
        <group position={[0, 0.3, 0]}>
          <Lamp on={v === 1} dead={typeof v !== 'number'} />
        </group>
      ) : (
        <group position={[0, 0.3, 0]}>
          <Block mat="blackSteel" size={[pitch * bits + 0.24, 0.5, 0.12]} position={[0, 0, 0.02]} />
          {Array.from({ length: bits }, (_, i) => (
            <mesh key={i} geometry={bar} scale={[pitch * 0.7, 0.32, 0.08]} position={[(i - (bits - 1) / 2) * pitch, 0, 0.09]} material={typeof v === 'number' && (v >> (bits - 1 - i)) & 1 ? LED_ON : LED_OFF} />
          ))}
        </group>
      )}
      {tags ? (
        <Label position={[0, -0.52, 0.14]} size="sm" tone={wrong ? 'coral' : !wired ? 'dim' : typeof v === 'number' && v ? 'gold' : 'default'}>
          {text}
        </Label>
      ) : null}
    </group>
  );
}
const bar = new THREE.BoxGeometry(1, 1, 1);

export interface ReadoutProps {
  readonly plan: BoardPlan;
  /** Values arriving at the OUTPUT pins. */
  readonly ports: Readonly<Record<string, Signal>> | null;
  readonly travel: Travel;
  readonly z: number;
  readonly wrong: readonly string[];
  readonly expected?: Readonly<Record<string, number>>;
  readonly tags: boolean;
  readonly aside?: boolean;
}

const ASIDE = 8.5;
/** Room a tag saying a lamp has no lead takes at the back of the bench. */
const tagWidth = (name: string) => textWidth(`${name} 还没接线`) * 0.44 + 0.3;

/** The lamp panel standing along the back edge, turned to face the player. */
export function Readout({ plan, ports, travel, z, wrong, expected, tags, aside = false }: ReadoutProps) {
  const fed = useMemo(() => new Map(plan.leads.map((l) => [l.target, l.net])), [plan]);
  const many = plan.outputs.length > 5;
  const read = (p: PartSpot) => {
    const net = fed.get(p.node.id);
    return net ? ports?.[net] : undefined;
  };
  // beside another instrument the lamps close up and leave their pins
  const spots = useMemo(() => {
    if (!aside || many) return plan.outputs;
    const xs = lineUp(plan.outputs.map((p) => p.w), ASIDE - 0.4, 1.2);
    return plan.outputs.map((p, i) => ({ ...p, x: xs[i] }));
  }, [plan, aside, many]);
  // the long tag only where two of them fit side by side
  const tight = spots.some((p, i) => i > 0 && p.x - spots[i - 1].x < (tagWidth(p.name) + tagWidth(spots[i - 1].name)) / 2 + 0.1);
  const decks = aside ? 3 : 2;
  const width = many ? (aside ? ASIDE : plan.width + 0.5) : aside ? ASIDE : Math.max(2.6, ...plan.outputs.map((p) => (Math.abs(p.x) + p.w / 2) * 2 + 0.5));
  const height = many ? decks * (aside ? 0.74 : 0.84) + 0.26 : 1.75;
  const values = plan.outputs.map(read);
  const late = Math.max(0, ...plan.outputs.map((p) => travel.node.get(p.node.id) ?? 0));
  const key = values.map((v) => String(v)).join('|') + wrong.join();
  const shownKey = useShown(key, many ? late : 0);
  return (
    <group position={[aside ? (ASIDE - plan.width) / 2 - 0.3 : 0, 0.3, z - 0.5]}>
      <Block mat="blackSteel" size={[width - 0.3, 0.5, 1.1]} position={[0, -0.05, -0.42]} />
      <group position={[0, height * 0.42, -0.35]} rotation={[FACE_TILT, 0, 0]}>
        <Block mat="aluminium" tint="#aab3ba" size={[width, height, 0.16]} position={[0, 0, -0.09]} bevel={0.05} />
        {many ? (
          <Painting
            width={width - 0.3}
            height={height - 0.26}
            px={100}
            lit
            text="0123456789ABCDEFXx?·还没接线"
            deps={[shownKey, plan, width, decks]}
            draw={(c, w, h) => {
              c.fillStyle = '#0c1114';
              c.fillRect(0, 0, w, h);
              const cols = Math.ceil(plan.outputs.length / decks);
              const cell = w / cols;
              plan.outputs.forEach((p, i) => {
                const [cx, cy] = [cell * (Math.floor(i / decks) + 0.5), (h * ((i % decks) + 0.5)) / decks];
                const bits = p.node.bits ?? 1;
                const v = values[i];
                const on = typeof v === 'number' && v !== 0;
                const bad = wrong.includes(p.node.id);
                c.textBaseline = 'middle';
                let size = 42;
                c.font = uiFont(size, 600);
                const label = p.name;
                // a pin nobody drives is neither on nor off; sixteen such bits would not fit their place
                const val = typeof v === 'string' ? 'X' : bits === 1 ? '' : showValue(v, bits);
                const measure = () => c.measureText(label).width + (val ? c.measureText(` ${val}`).width : 28);
                while (measure() > cell - 5 && size > 40) c.font = uiFont((size -= 2), 600);
                const wide = measure();
                let x = cx - wide / 2;
                if (!val) {
                  c.beginPath();
                  c.arc(x + 10, cy, 10, 0, 7);
                  c.fillStyle = bad ? '#ff6b78' : on ? '#ffb83d' : v === undefined || typeof v === 'string' ? '#4b4656' : '#3a2a18';
                  c.fill();
                  x += 27;
                }
                c.textAlign = 'left';
                c.fillStyle = bad ? '#ff8d97' : '#b9c6cb';
                c.fillText(label, x, cy + 2);
                if (val) {
                  const lw = c.measureText(`${label} `).width;
                  c.font = codeFont(size, 700);
                  c.fillStyle = bad ? '#ff8d97' : on ? '#ffc65a' : '#8a949a';
                  c.fillText(val, x + lw, cy + 2);
                }
              });
            }}
          />
        ) : (
          spots.map((p, i) => (
            <Unit key={p.node.id} spot={p} value={values[i]} delay={travel.node.get(p.node.id) ?? 0} wrong={wrong.includes(p.node.id)} expected={expected?.[p.node.id]} wired={fed.has(p.node.id)} tags={tags} tight={tight} />
          ))
        )}
      </group>
    </group>
  );
}
