import { hz } from './voices.ts';

/** Four notes, "Under the pixel". MIDI D4 A4 E5 F5 over an eight-bar arc in D minor. */
const THEME = [62, 69, 76, 77];
const ANSWER = [74, 72, 69, 64];
const HARMONY = [
  [38, 50, 57, 64, 65], // Dm add9
  [34, 53, 57, 62, 65], // Bb maj7
  [41, 53, 60, 65, 69], // F
  [36, 55, 60, 62, 67], // Csus2
  [31, 50, 58, 62, 65], // Gm7
  [34, 53, 57, 62, 69],
  [33, 52, 57, 62, 67], // A7sus4
  [33, 52, 57, 61, 67], // A7
];
const BEAT = 60 / 72;
const STEP = BEAT / 2;
const PAN = [-0.25, 0.42, -0.62, 0.58];
const voices: Record<string, number> = { map: 0, bits: 1, logic: 2, cpu: 3, compiler: 4, os: 5, algo: 6, ai: 7, theory: 8 };
const connect = (ctx: AudioContext, dest: AudioNode) => {
  const gain = ctx.createGain();
  gain.connect(dest);
  return gain;
};

/** Schedule using AudioContext time only. A timer fills an eighth note of lookahead,
 * and is stopped whenever the context sleeps. No visual navigation resets the bar. */
export function score(ctx: AudioContext, out: GainNode) {
  const strings = connect(ctx, out);
  const pulse = connect(ctx, out);
  const lead = connect(ctx, out);
  const space = connect(ctx, out);
  // Wide, low-passed dotted delays. Each channel has its own incommensurate tap length.
  for (const side of [-1, 1]) {
    const tap = ctx.createDelay(1);
    tap.delayTime.value = BEAT * (side < 0 ? 0.375 : 0.75);
    const pan = ctx.createStereoPanner();
    pan.pan.value = side * 0.82;
    const damping = ctx.createBiquadFilter();
    damping.frequency.value = side < 0 ? 1600 : 2200;
    const feedback = connect(ctx, tap);
    feedback.gain.value = 0.31;
    const wet = connect(ctx, space);
    wet.gain.value = 0.22;
    lead.connect(tap).connect(damping).connect(pan).connect(wet);
    damping.connect(feedback);
  }

  // Two adjacent choir desks with slightly different bowing speeds and tuning.
  const wave = ctx.createPeriodicWave(new Float32Array(11), new Float32Array([0, 1, .44, .32, .19, .15, .07, .08, .037, .02, .012]));
  function bow(midi: number, part: number, start: number, intensity: number) {
    const attack = start + 0.72 + part * 0.05;
    const release = start + BEAT * 4;
    const end = release + 1.35;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(intensity, attack);
    env.gain.linearRampToValueAtTime(intensity * 0.66, start + 2.11);
    env.gain.linearRampToValueAtTime(intensity * 0.82, release);
    env.gain.linearRampToValueAtTime(0, end);
    const filter = ctx.createBiquadFilter();
    filter.frequency.setValueAtTime(480, start);
    filter.frequency.linearRampToValueAtTime(1350 + part * 150, attack + 0.9);
    filter.frequency.linearRampToValueAtTime(610, end);
    env.connect(filter).connect(strings);
    for (const side of [-1, 1]) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = PAN[part] + side * 0.29;
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(wave);
      osc.frequency.value = hz(midi);
      osc.detune.value = side * (3.2 + part * 0.8);
      const vibrato = ctx.createOscillator();
      vibrato.frequency.value = 4.36 + side * 0.17 + part * 0.19;
      const amount = ctx.createGain();
      amount.gain.setValueAtTime(0, start);
      amount.gain.linearRampToValueAtTime(4.1, attack + 0.4);
      vibrato.connect(amount).connect(osc.detune);
      osc.connect(pan).connect(env);
      vibrato.start(start);
      osc.start(start);
      vibrato.stop(end);
      osc.stop(end);
    }
  }
  function tone(dest: GainNode, type: OscillatorType, midi: number, t: number, peak: number, length: number, pan: number, attack: number) {
    const voice = ctx.createOscillator();
    voice.type = type;
    voice.frequency.value = hz(midi);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak, t + attack);
    env.gain.exponentialRampToValueAtTime(0.00001, t + length);
    const seat = ctx.createStereoPanner();
    seat.pan.value = pan;
    voice.connect(env).connect(seat).connect(dest);
    voice.start(t);
    voice.stop(t + length);
  }

  let instrument = 0;
  function schedule(index: number, time: number) {
    const eighth = index % 8;
    const bar = Math.floor(index / 8) % 16;
    const chord = HARMONY[bar % HARMONY.length];
    if (!eighth) {
      const dynamics = bar === 15 ? 0.012 : bar < 4 ? 0.019 : bar < 12 ? 0.023 : 0.018;
      chord.slice(1).forEach((m, part) => bow(m, part, time + 0.015 * part, dynamics));
      tone(strings, 'triangle', chord[0], time, 0.096, 5.8, 0, 0.24);
    }
    // Space deliberately left in alternate bars. A transposed reply enters in the second half.
    let note: number | undefined;
    if (bar === 0 || bar === 8) note = THEME[[0, 3, 4, 7].indexOf(eighth)];
    if (bar === 2 || bar === 10) note = ANSWER[[0, 2, 5, 6].indexOf(eighth)];
    if (bar === 4 || bar === 12) note = [62, 69, 74, 70][[0, 2, 4, 7].indexOf(eighth)];
    if (bar === 6 || bar === 14) note = [67, 64, 62][[0, 3, 6].indexOf(eighth)];
    if (bar === 7 || bar === 15) note = [61, 57][[0, 5].indexOf(eighth)];
    if (note) {
      const m = note - (bar >= 8 ? 12 : 0);
      const pan = Math.sin(index * 0.267) * 0.33;
      tone(lead, 'sine', m, time, 0.073, 3.21, pan, 0.036);
      tone(lead, 'sine', m + 12, time, 0.018, 1.77, -pan, 0.008);
      tone(lead, 'triangle', m + 19, time, 0.009, 0.81, pan, 0.005);
    }
    if (eighth % 4 === 0) tone(pulse, 'sine', chord[0], time, 0.105, 1.1, 0, 0.036);
    if (eighth % 2 === 0 || (bar >= 8 && eighth !== 7)) {
      const m = chord[1 + ((eighth + instrument) % 4)];
      tone(pulse, instrument % 2 === 0 ? 'triangle' : 'sine', m + 12, time + 0.01, 0.026, 0.61, eighth / 6 - 0.55, 0.011);
    }
  }

  let timer: number | undefined;
  let index = 0;
  let next = ctx.currentTime + 0.034;
  const tick = () => {
    const now = ctx.currentTime;
    // If the UI thread stalls, never replay a burst of missed notes.
    while (next < now - 0.035) { next += STEP; index++; }
    while (next < now + STEP) {
      schedule(index++, Math.max(now, next));
      next += STEP;
    }
    timer = window.setTimeout(tick, 100);
  };
  return {
    mix(place: string, depth: number) {
      instrument = voices[place] ?? 0;
      const d = place === 'map' ? Math.min(1, Math.max(0, depth / 5)) : instrument % 3 * 0.15 + 0.22;
      [strings, pulse, lead, space].forEach((bus, i) => {
        bus.gain.setTargetAtTime([1.05 - 0.92 * d, 0.27 + d, 0.97 - 0.54 * d, 1 - d * 0.6][i], ctx.currentTime, 0.31);
      });
    },
    running(on: boolean) {
      if (on && timer === undefined) tick();
      if (!on && timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    },
  };
}
