import { stageBridge } from '../three/stageBridge.ts';
import { COUNT } from './arc.ts';
import { lampOn, opening } from './opening.ts';
import { useStand } from './stand.ts';

/**
 * How far the shutter over each exhibit is open, 0…1. There is one lamp; the plate in front of it
 * has eight holes. In the whole hall all are open, at an exhibit only its own.
 */
export const open = new Float32Array(COUNT);

/** Called once a frame. True while a shutter moves, which is when the shadows have to be drawn again. */
export function stepLamps(dt: number, onSwitch: (i: number) => void): boolean {
  const still = stageBridge.motionReduced();
  const { front, entering } = useStand.getState();
  let moving = false;
  for (let i = 0; i < COUNT; i += 1) {
    const goal = Number(front === 0 ? lampOn(i) : i === front || i === entering);
    if (open[i] === goal) continue;
    if (open[i] === 0 && goal === 1 && opening.mode === 'full') onSwitch(i);
    // a lamp comes on quickly and goes out slowly
    const next = still ? goal : open[i] + (goal - open[i]) * (1 - Math.exp(-(goal ? 9 : 5) * Math.min(dt, 0.05)));
    open[i] = Math.abs(next - goal) < 0.004 ? goal : next;
    moving = true;
  }
  return moving;
}
