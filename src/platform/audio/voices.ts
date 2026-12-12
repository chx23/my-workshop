/** A bank of small transient voices. The score and the instrument controls share a tonal centre. */
export type SoundName =
  | 'tick' | 'relay' | 'power' | 'press' | 'hover' | 'toggle' | 'pluck' | 'whoosh' | 'arrive'
  | 'error' | 'success' | 'swell' | 'joystick' | 'wall' | 'pixel' | 'signal' | 'compile';
export type VoiceOptions = { pitch?: number; gain?: number; pan?: number };
export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export function createVoices(ctx: AudioContext, bus: GainNode) {
  // Loop a short excitation rather than computing a multi-second reverb impulse in pointerdown.
  const grain = ctx.createBuffer(1, 4096, ctx.sampleRate);
  const values = grain.getChannelData(0);
  let seed = 117;
  for (let i = 0; i < values.length; i++) {
    seed = Math.imul(seed, 16807) >>> 0;
    values[i] = seed / 2147483648 - 1;
  }
  let step = 0;
  return (name: SoundName, { pitch = 1, gain = 1, pan = 0 }: VoiceOptions) => {
    const now = ctx.currentTime;
    const seat = ctx.createStereoPanner();
    seat.pan.value = Math.max(-1, Math.min(pan, 1));
    seat.connect(bus);

    function play(src: AudioScheduledSourceNode, output: AudioNode, t: number, peak: number, sustain: number, attack: number) {
      const volume = ctx.createGain();
      const g = volume.gain;
      g.setValueAtTime(0, t);
      g.linearRampToValueAtTime(peak * gain, t + attack);
      g.exponentialRampToValueAtTime(0.00001, t + sustain);
      output.connect(volume).connect(seat);
      src.start(t);
      src.stop(t + sustain + 0.006);
    }
    function ring(f: number, tail: number, level: number, delay = 0, end = f, wave: OscillatorType = 'sine', attack = 0.003) {
      const osc = ctx.createOscillator();
      osc.type = wave;
      const t = now + delay;
      osc.frequency.setValueAtTime(f * pitch, t);
      osc.frequency.exponentialRampToValueAtTime(end * pitch, t + tail * 0.68);
      play(osc, osc, t, level, tail, attack);
    }
    function hiss(f: number, to: number, tail: number, level: number, delay = 0, attack = 0.001) {
      const noise = ctx.createBufferSource();
      noise.buffer = grain;
      noise.loop = true;
      const bp = ctx.createBiquadFilter();
      const t = now + delay;
      bp.type = 'bandpass';
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(f * pitch, t);
      bp.frequency.exponentialRampToValueAtTime(to * pitch, t + tail);
      noise.connect(bp);
      play(noise, bp, t, level, tail, attack);
    }
    function key(midi: number, delay: number, level: number, tail = 0.95) {
      const f = hz(midi);
      ring(f, tail, level, delay);
      ring(f * 2.006, tail * 0.55, 0.33 * level, delay);
      ring(f * 4.13, tail * 0.22, 0.10 * level, delay);
    }

    switch (name) {
      case 'hover':
        ring(960, 0.062, 0.018, 0, 840);
        break;
      case 'tick':
        hiss(2200, 5500, 0.034, 0.19);
        ring(1240, 0.047, 0.047, 0, 756);
        break;
      case 'press':
      case 'joystick':
      case 'relay':
      case 'toggle': {
        // Spring preload, casing resonance and the return of the contact.
        const base = { press: 272, joystick: 219, relay: 361, toggle: 488 }[name];
        hiss(2500, 670, 0.042, 0.4);
        ring(base, 0.09, 0.14, 0, base * 0.46, 'triangle');
        const release = name === 'joystick' ? 0.065 : 0.031;
        hiss(4800, 1500, 0.035, 0.24, release);
        ring(base * 2.7, 0.065, 0.052, release);
        if (name === 'relay') ring(1732, 0.23, 0.032, release);
        break;
      }
      case 'wall':
        ring(154, 0.24, 0.24, 0, 47, 'triangle');
        hiss(700, 190, 0.17, 0.36);
        ring(390, 0.11, 0.051, 0.019, 209);
        break;
      case 'pixel':
      case 'pluck':
        key([74, 76, 81, 79][step++ % 4], 0, 0.087, name === 'pixel' ? 0.48 : 1.08);
        break;
      case 'signal':
        seat.pan.linearRampToValueAtTime(-seat.pan.value * 0.85, now + 0.19);
        ring(hz(62), 0.33, 0.07, 0, hz(81), 'sine', 0.04);
        key(81, 0.095, 0.046);
        break;
      case 'compile':
        [62, 69, 74, 76].forEach((n, i) => key(n, i * 0.032, 0.058, 0.45));
        break;
      case 'power':
        ring(70, 0.7, 0.11, 0, 147, 'triangle', 0.06);
        hiss(480, 1800, 0.48, 0.17, 0, 0.09);
        key(69, 0.12, 0.065);
        break;
      case 'whoosh':
        hiss(180, 3500, 0.42, 0.32, 0, 0.15);
        ring(114, 0.48, 0.11, 0, 52, 'sine', 0.075);
        break;
      case 'arrive':
        hiss(2100, 460, 0.55, 0.124, 0, 0.023);
        ring(60, 0.54, 0.085, 0, hz(38));
        key(74, 0.04, 0.032);
        break;
      case 'error':
        ring(hz(53), 0.28, 0.105, 0, hz(52), 'triangle');
        ring(hz(48), 0.44, 0.11, 0.11, hz(45), 'triangle');
        break;
      case 'success':
        [62, 69, 76, 77, 81, 86].forEach((n, i) => key(n, i * 0.094, i < 3 ? 0.13 : 0.077, 2.35));
        ring(hz(38), 1.85, 0.14, 0.25, hz(38), 'sine', 0.10);
        break;
      case 'swell':
        [50, 57, 64].forEach((n, i) => ring(hz(n), 2.5, 0.04, i * 0.08, hz(n), 'sine', 0.55));
    }
  };
}
