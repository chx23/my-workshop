import { usePrefs } from '../../../platform/audio/prefs.ts';
import { hushScore } from '../../../platform/audio/sfx.ts';
import type { Clip } from '../engine/render.ts';
import { OUT_RATE } from '../engine/render.ts';

/**
 * The studio's own loudspeaker. It plays finished samples and nothing else, behind the site's mute
 * switch and effects volume, with a limiter as the last word. The picture asks it for the time, so
 * the beam on the screen and the ear are always at the same sample.
 */
let ctx: AudioContext | null = null;
let volume: GainNode | null = null;
let node: AudioBufferSourceNode | null = null;
let current: { clip: Clip; from: number; clock: () => number } | null = null;
// the site mixes its effects with this factor; the same samples should not sound fainter here
const MIX_GAIN = 1.4;

const gainNow = () => {
  const { sound, effects } = usePrefs.getState();
  return sound ? (effects / 100) * MIX_GAIN : 0;
};
export const isAudible = () => gainNow() > 0;

export function audioContext(): AudioContext | null {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC({ latencyHint: 'interactive' });
    volume = ctx.createGain();
    volume.gain.value = gainNow();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    volume.connect(limiter).connect(ctx.destination);
    usePrefs.subscribe(() => volume!.gain.setTargetAtTime(gainNow(), ctx!.currentTime, 0.02));
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function stop(): void {
  hushScore(false);
  current = null;
  if (!node) return;
  const n = node;
  node = null;
  try {
    n.stop();
  } catch {
    // it had already run out
  }
}

export function start(clip: Clip): void {
  stop();
  const wall = () => performance.now() / 1000;
  const c = isAudible() ? audioContext() : null;
  if (!c || !volume) {
    // muted: the picture still runs
    current = { clip, from: wall(), clock: wall };
    return;
  }
  const buffer = c.createBuffer(clip.data.length, clip.data[0].length, OUT_RATE);
  clip.data.forEach((d, i) => buffer.copyToChannel(d as Float32Array<ArrayBuffer>, i));
  node = c.createBufferSource();
  node.buffer = buffer;
  node.connect(volume);
  node.start();
  const begun = wall(), at = c.currentTime;
  // a context that is still waking up has no time of its own yet
  current = { clip, from: 0, clock: () => (c.currentTime > at ? c.currentTime - at - (c.outputLatency || 0) : wall() - begun) };
  hushScore(true);
}

/** What is sounding, and how far it has come, in seconds. */
export function playing(): { readonly clip: Clip; readonly at: number } | null {
  if (!current) return null;
  const at = current.clock() - current.from;
  if (at > current.clip.seconds) return null;
  return { clip: current.clip, at: Math.max(0, at) };
}
