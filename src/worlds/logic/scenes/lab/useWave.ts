import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import type { Circuit, ComponentLibrary, Signal } from '../../engine/contracts.ts';
import { hasSequential } from '../../engine/netlist.ts';
import type { BoardPlan } from './boardPlan.ts';
import type { WaveClock } from './Leads.tsx';
import { STILL, changedSources, travelFrom, type Travel } from './timing.ts';

type Ports = Readonly<Record<string, Signal>> | null;

const keepsCache = new WeakMap<object, boolean>();
/** Whether a part holds a value between clock ticks. */
export function keepsState(circuit: Circuit, library: ComponentLibrary): (id: string) => boolean {
  const kind = new Map(circuit.nodes.map((n) => [n.id, n]));
  return (id) => {
    const n = kind.get(id);
    if (!n) return false;
    if (n.type === 'DFF' || n.type === 'RAM') return true;
    const def = n.type === 'COMPONENT' ? library[n.componentKey ?? ''] : undefined;
    if (!def) return false;
    let v = keepsCache.get(def);
    if (v === undefined) keepsCache.set(def, (v = hasSequential(def.graph, library)));
    return v;
  };
}

/**
 * Times the last change on a board: who starts it, and when it reaches every part. A new `replay`
 * sends the present values through once more from the switches.
 */
export function useWave(plan: BoardPlan, circuit: Circuit, library: ComponentLibrary, ports: Ports, budget: number, replay = 0) {
  const before = useRef<{ circuit: Circuit; ports: Ports }>({ circuit, ports });
  const played = useRef(replay);
  const wave = useRef<WaveClock>({ t: 99 });
  const travel = useMemo<Travel>(() => {
    const was = before.current;
    if (replay !== played.current && !stageBridge.motionReduced()) {
      const roots = circuit.nodes.filter((n) => n.type === 'INPUT' || n.type === 'CONST').map((n) => n.id);
      return travelFrom(plan, roots, 1.3, () => false);
    }
    if ((was.ports === ports && was.circuit === circuit) || stageBridge.motionReduced()) return STILL;
    const keeps = keepsState(circuit, library);
    return travelFrom(plan, changedSources(was, { circuit, ports }, keeps), budget, keeps);
  }, [plan, circuit, library, ports, budget, replay]);
  const anew = replay !== played.current;
  useLayoutEffect(() => {
    if (replay !== played.current) {
      played.current = replay;
      wave.current.t = 0;
    }
    if (before.current.ports === ports && before.current.circuit === circuit) return;
    before.current = { circuit, ports };
    wave.current.t = 0;
  }, [circuit, ports, replay]);
  useFrame((_, dt) => {
    if (wave.current.t < 90) wave.current.t += Math.min(dt, 0.05);
  });
  return { travel, wave, anew };
}

/** `value`, but only once the wave has reached the part that shows it. */
export function useShown<T>(value: T, delay: number): T {
  const [shown, setShown] = useState(value);
  const now = delay < 0.02;
  useEffect(() => {
    if (now) {
      setShown(value);
      return;
    }
    const id = window.setTimeout(() => setShown(value), delay * 1000);
    return () => window.clearTimeout(id);
  }, [value, delay, now]);
  return now ? value : shown;
}
