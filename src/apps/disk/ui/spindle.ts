import { usePrefs } from '../../../platform/audio/prefs.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';

/**
 * The hum of a turning disk, heard while it works. 120 turns a second is a real pitch, so it is
 * played as it is, however slow the picture runs. The site's mute switch and effects volume apply,
 * and with reduced motion, where nothing turns, nothing hums.
 */
let ctx: AudioContext | null = null;
let level: GainNode | null = null;
let turning = false;
let dismantle: (() => void) | null = null;
const TURNS = 120, LOUD = 0.05;

const target = () => {
  const { sound, effects } = usePrefs.getState();
  return turning && sound && !document.hidden && !stageBridge.motionReduced() ? (effects / 100) * LOUD : 0;
};
const settle = () => level?.gain.setTargetAtTime(target(), ctx!.currentTime, 0.12);

function build(): void {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  level = ctx.createGain();
  level.gain.value = 0;
  level.connect(ctx.destination);
  for (const [k, gain] of [[1, 1], [2, 0.5], [6, 0.12], [8, 0.07]] as const) {
    const tone = ctx.createOscillator(), part = ctx.createGain();
    tone.frequency.value = TURNS * k;
    part.gain.value = gain;
    tone.connect(part).connect(level);
    tone.start();
  }
  const unsubscribe = usePrefs.subscribe(settle);
  document.addEventListener('visibilitychange', settle);
  dismantle = () => {
    unsubscribe();
    document.removeEventListener('visibilitychange', settle);
  };
}

/** The player has left the room: the motor and everything that listens for it goes. */
export function leaveSpindle(): void {
  turning = false;
  dismantle?.();
  dismantle = null;
  void ctx?.close();
  ctx = null;
  level = null;
}

export function spin(on: boolean): void {
  turning = on;
  if (on && !ctx && target() > 0) build();
  if (on && ctx?.state === 'suspended') void ctx.resume();
  settle();
}
