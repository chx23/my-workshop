import { smooth } from '../engine/tone.ts';
import { audioContext } from './player.ts';
import tapUrl from './tap.worklet.js?url&no-inline';

export const MIC_SECONDS = 2;
const RATE = 48_000;

export class MicError extends Error {}

/**
 * Two seconds from the microphone as plain numbers, in this page's memory only. The browser asks for
 * permission here, never earlier, and the microphone is closed as soon as the two seconds are over.
 */
export async function listen(signal: AbortSignal): Promise<Float32Array> {
  const ctx = audioContext();
  if (!ctx || !navigator.mediaDevices?.getUserMedia || !ctx.audioWorklet) throw new MicError('这个浏览器打不开话筒。用现成的音色也能玩。');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) {
    const name = e instanceof DOMException ? e.name : '';
    throw new MicError(name === 'NotFoundError' ? '没有找到话筒。用现成的音色也能玩。' : '没有得到话筒的许可。用现成的音色也能玩。');
  }
  const close = () => stream.getTracks().forEach((t) => t.stop());
  const left = () => {
    if (signal.aborted) throw new MicError('录音停下了。');
  };
  // from here on the microphone is closed the moment the player leaves, whatever is still loading
  signal.addEventListener('abort', close, { once: true });
  let source: MediaStreamAudioSourceNode | null = null;
  let tap: AudioWorkletNode | null = null;
  try {
    // the player left while the browser was still asking
    left();
    await ctx.audioWorklet.addModule(tapUrl);
    left();
    source = ctx.createMediaStreamSource(stream);
    tap = new AudioWorkletNode(ctx, 'sound-tap', { numberOfOutputs: 0 });
    const want = Math.round(MIC_SECONDS * ctx.sampleRate);
    const raw = new Float32Array(want);
    await new Promise<void>((done, fail) => {
      let filled = 0;
      const late = window.setTimeout(() => fail(new MicError('话筒没有送来声音。换一个话筒，或者用现成的音色。')), 6000);
      tap!.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        const part = data.subarray(0, want - filled);
        raw.set(part, filled);
        filled += part.length;
        if (filled < want) return;
        window.clearTimeout(late);
        done();
      };
      signal.addEventListener('abort', () => (window.clearTimeout(late), fail(new MicError('录音停下了。'))), { once: true });
      source!.connect(tap!);
    });
    const top = raw.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    if (top < 0.004) throw new MicError('几乎没有声音。靠近一点再说一遍。');
    const samples = ctx.sampleRate === RATE ? raw : smooth(raw, ctx.sampleRate, RATE);
    return samples.map((v) => Math.max(-1, Math.min(1, (v / top) * 0.92)));
  } finally {
    if (tap) tap.port.onmessage = null;
    source?.disconnect();
    signal.removeEventListener('abort', close);
    close();
  }
}
