import { describe, expect, it } from 'vitest';
import sound from '../../src/apps/sound/index.tsx';
import { BASE_RATE, BELL_HZ, BITS, judge, LIMIT_BYTES, masterSound, RATES, record, WANT_DB, type Choice } from '../../src/apps/sound/engine/master.ts';
import { addSamples, BYTE, LEVELS, mix, MODES, tracksOf } from '../../src/apps/sound/engine/mix.ts';
import { bytesOf, codeOf, comb, formulaDb, heightOf, noiseAt, snrDb } from '../../src/apps/sound/engine/pcm.ts';
import { digitalClip, LOUDEST, masterClip, measuredToneClip, mixClip, noiseClip, originalClip, OUT_RATE, sourceClip, toneClip } from '../../src/apps/sound/engine/render.ts';
import { ALIAS_RATES, ASKED_RATE, BAR_HZ, foldedHz, FORK_HZ, sine, smooth, strongestHz } from '../../src/apps/sound/engine/tone.ts';
import { curveOf, CYCLE_HZ, excerpt, FINE, heightAt, KNOTS, pull, SLIDE_FULL, SLIDE_HEIGHTS, tone, TONE_IDS } from '../../src/apps/sound/engine/wave.ts';
import { clipOf, enter, findings, leftAfter, NOISE_BITS, PLAY_BITS, PLAY_RATES, reduce, restore, sampleOf, serialize, SLIDE_SETTING, slideNote, take, verdict, type SoundAction, type SoundState } from '../../src/apps/sound/model.ts';
import { CARDS, figuresFor, hitTime, LEAD, TAIL } from '../../src/apps/sound/scenes/Rig.tsx';
import { trigger } from '../../src/apps/sound/scenes/Scope.tsx';
import { needleAt } from '../../src/apps/sound/scenes/NoiseStation.tsx';
import { stackHeight } from '../../src/apps/sound/scenes/BuildStation.tsx';
import { trace } from '../../src/apps/sound/trace.ts';
import { addInts, encodeInt } from '../../src/worlds/bits/engine/integers.ts';
import { loadAdder } from '../../src/worlds/registry.ts';

const run = (s: SoundState, ...actions: SoundAction[]) => actions.reduce(reduce, s);
const pattern = (v: number, bits = 8) => {
  const e = encodeInt({ encoding: 'twosComplement', bits }, v);
  if (!e.ok) throw new Error(`${v} does not fit`);
  return e.pattern;
};

describe('measuring a curve', () => {
  it('samples the curve of the lecture at its nine instants', () => {
    // Chap01, page 38
    const values = [0, 1.5, 2.0, 1.5, 2.0, 3.0, 4.0, 3.0, 0];
    // sixteen steps with a full scale of 8 make one step worth 1; halves go to the next step up
    expect(Array.from(comb(values.map((v) => v / 8), 9, 4))).toEqual([0, 2, 2, 2, 2, 3, 4, 3, 0]);
    // twice as many steps keep every value of the slide
    expect(Array.from(comb(values.map((v) => v / 8), 9, 5), (c) => heightOf(c, 5) * 8)).toEqual(values);
  });
  it('never leaves the range of the format and never misses by more than half a step', () => {
    for (const bits of [2, 3, 4, 8, 12, 16]) for (let i = -100; i <= 100; i += 1) {
      const v = i / 100, code = codeOf(v, bits), half = 2 ** (bits - 1);
      expect(code).toBeGreaterThanOrEqual(-half);
      expect(code).toBeLessThanOrEqual(half - 1);
      if (v <= (half - 1) / half) expect(Math.abs(heightOf(code, bits) - v)).toBeLessThanOrEqual(0.5 / half + 1e-12);
    }
  });
  it('counts bytes by rate, bits, channels and seconds', () => {
    // one second of an audio CD: a public figure, the lecture has no example of its own
    expect(bytesOf(44_100, 16, 2, 1)).toBe(176_400);
    expect(bytesOf(8000, 8, 1, 1)).toBe(8000);
    expect(bytesOf(48_000, 16, 2, 2)).toBe(384_000);
  });
  it('lets every comb of the first act stand on whole points of the curve', () => {
    for (const rate of PLAY_RATES) {
      expect(FINE % (rate / CYCLE_HZ)).toBe(0);
      expect(OUT_RATE % rate).toBe(0);
    }
  });
});

describe('noise against the formula', () => {
  it.each(NOISE_BITS)('%i bits', (bits) => {
    const r = noiseAt(bits);
    // coarse scales have an error that still follows the tone, so the formula is a little too kind to them
    expect(Math.abs(r.db - formulaDb(bits))).toBeLessThan(bits === 3 ? 2 : bits < 6 ? 1.2 : 0.5);
    expect(snrDb(r.clean, r.got)).toBeCloseTo(r.db, 9);
  });
  it('gains about six decibels and loses half the error with each bit', () => {
    for (const bits of NOISE_BITS.slice(1)) {
      expect(noiseAt(bits).db - noiseAt(bits - 1).db).toBeGreaterThan(5.5);
      expect(noiseAt(bits).db - noiseAt(bits - 1).db).toBeLessThan(8);
      expect(leftAfter(bits - 1)).toBeGreaterThan(0.45);
      expect(leftAfter(bits - 1)).toBeLessThan(0.51);
    }
    expect(formulaDb(8) - formulaDb(7)).toBeCloseTo(6.02, 2);
  });
});

describe('looking too rarely', () => {
  it.each(ALIAS_RATES)('%i looks a second fold the fork where theory says', (rate) => {
    const { data } = measuredToneClip(FORK_HZ, rate);
    // counted in the very samples the loudspeaker gets
    expect(Math.abs(strongestHz(data[0].subarray(4000), OUT_RATE) - foldedHz(FORK_HZ, rate))).toBeLessThan(0.5);
    expect(BAR_HZ).toContain(foldedHz(FORK_HZ, rate));
  });
  it('keeps the pitch as soon as there are two looks for each swing', () => {
    for (const rate of ALIAS_RATES) expect(foldedHz(FORK_HZ, rate) === FORK_HZ).toBe(rate >= 2 * FORK_HZ);
    expect(foldedHz(FORK_HZ, ASKED_RATE)).toBe(1000);
  });
  it('draws a curve that goes through every sample', () => {
    const s = sine(700, 6000, 600), out = smooth(s, 6000, OUT_RATE);
    for (let i = 0; i < s.length; i += 1) expect(out[i * 8]).toBeCloseTo(s[i], 6);
    // and lies on the tone itself in between
    for (let i = 800; i < 4000; i += 1) expect(Math.abs(out[i] - Math.sin((2 * Math.PI * 700 * i) / OUT_RATE))).toBeLessThan(2e-3);
  });
});

describe('adding two tracks', () => {
  it('is the workshop’s own two’s complement addition, sample by sample', () => {
    const { a, b } = tracksOf();
    for (const la of LEVELS) for (const lb of LEVELS) {
      const m = mix(la, lb, 'wrap');
      let over = 0;
      for (let i = 0; i < a.length; i += 1) {
        const r = addInts(BYTE, pattern(a[i] * la), pattern(b[i] * lb));
        if (m.out[i] !== r.value) throw new Error(`sample ${i}: ${m.out[i]} is not ${r.value}`);
        if (r.overflow) over += 1;
      }
      expect(m.over).toBe(over);
    }
    expect(mix(1, 1, 'wrap').over).toBe(0);
    expect(mix(3, 3, 'wrap').over).toBeGreaterThan(1000);
  });
  it('flips past the end, stops at the end, or never gets there', () => {
    expect(addSamples(100, 60, 'wrap')).toEqual({ value: -96, over: true });
    expect(addSamples(127, 1, 'wrap')).toEqual({ value: -128, over: true });
    expect(addSamples(-128, -1, 'wrap')).toEqual({ value: 127, over: true });
    expect(addSamples(100, 60, 'clip')).toEqual({ value: 127, over: true });
    expect(addSamples(-100, -60, 'clip')).toEqual({ value: -128, over: true });
    expect(addSamples(100, 60, 'half')).toEqual({ value: 80, over: false });
    for (const [a, b] of [[127, 127], [-128, -128], [127, -128]]) expect(addSamples(a, b, 'half').over).toBe(false);
  });
});

describe('the string', () => {
  it('goes through its knots and through the finger', () => {
    for (const id of TONE_IDS) {
      const s = tone(id), c = curveOf(s);
      s.forEach((v, k) => expect(c[(k * FINE) / KNOTS]).toBeCloseTo(v, 5));
    }
    const bent = pull(tone('voice'), 0.3, 0.8);
    expect(heightAt(bent, 0.3)).toBeCloseTo(0.8, 1);
    // far away nothing moves, and the ends stay tied
    expect(bent[80]).toBeCloseTo(tone('voice')[80], 3);
    expect(Math.abs(bent[0])).toBeLessThan(1e-9);
  });
  it('carries the curve of the slide, which reads back as the numbers printed there', () => {
    expect(SLIDE_HEIGHTS).toEqual([0, 1.5, 2, 1.5, 2, 3, 4, 3]);
    const curve = curveOf(tone('slide'));
    // eight looks a cycle; the ninth number of the slide is the first of the next cycle
    expect(Array.from(comb(curve, 8, 5), (c) => heightOf(c, 5) * SLIDE_FULL)).toEqual(SLIDE_HEIGHTS);
    expect(Array.from(comb(curve, 8, 4))).toEqual([0, 2, 2, 2, 2, 3, 4, 3]);
    // as on the slide: over the axis all the way, highest at the seventh look
    expect(Math.min(...curve)).toBeGreaterThan(-0.001);
    expect(Math.max(...curve) * SLIDE_FULL).toBeCloseTo(4, 1);
  });
  it('sets the recorder the way the slide did, and says how the numbers compare', () => {
    let s = run(restore(), { type: 'rate', value: 8000 }, { type: 'tone', id: 'slide' });
    expect(s).toMatchObject({ source: 'slide', ...SLIDE_SETTING, taped: false });
    expect(slideNote(s)![0]).toContain('课件第 38 页');
    s = run(s, { type: 'record' }, { type: 'tick' });
    expect(Array.from(take(s).codes)).toEqual([0, 3, 4, 3, 4, 6, 8, 6]);
    expect(slideNote(s)!.join('')).toContain('2 倍');
    s = run(s, { type: 'bits', value: 4 });
    expect(Array.from(take(s).codes)).toEqual([0, 2, 2, 2, 2, 3, 4, 3]);
    expect(slideNote(s)!.join('')).toContain('1.5 记成了 2');
    // two bits: one step is worth 4, and 1.5 goes down
    expect(slideNote(run(s, { type: 'bits', value: 2 }))![0]).toContain('1.5 记成了 0');
    expect(slideNote(run(s, { type: 'rate', value: 3000 }))![0]).toContain('12 次');
    // the other tones leave the faders where they are, and the note is the slide's own
    const other = run(s, { type: 'tone', id: 'violin' });
    expect(other).toMatchObject({ rate: SLIDE_SETTING.rate, bits: 4 });
    expect(slideNote(other)).toBeNull();
    // it comes back from a draft
    expect(restore(JSON.parse(JSON.stringify(serialize(s))))).toMatchObject({ source: 'slide', bits: 4, rate: 2000 });
  });
  it('cuts a closed cycle out of a recording', () => {
    const rec = Float32Array.from({ length: 96_000 }, (_, i) => Math.sin((2 * Math.PI * 250 * i) / 48_000) * (i > 50_000 && i < 60_000 ? 0.7 : 0.05));
    const s = excerpt(rec, 48_000);
    expect(s).toHaveLength(KNOTS);
    expect(Math.max(...s)).toBeCloseTo(0.9, 2);
    expect(Math.abs(s[0])).toBeLessThan(0.02);
  });
});

describe('what the loudspeaker gets', () => {
  const s0 = restore();
  it('is the staircase of the numbers on the tape', () => {
    const s = run(s0, { type: 'record' }, { type: 'tick' }, { type: 'listen', what: 'digital' });
    const { codes } = take(s), { data, gain } = clipOf(s)!, hold = OUT_RATE / s.rate;
    // between the fades every sample is one of the numbers, held until the next
    for (let i = 600; i < 6000; i += 1) expect(data[0][i]).toBeCloseTo(heightOf(codes[Math.floor(i / hold) % codes.length], s.bits) * gain, 6);
  });
  it('is loud enough to hear, never louder than the limit, and starts and ends in silence', () => {
    const worst: Choice = { rate: 48_000, bits: 16, channels: 1, mode: 'wrap' };
    const clips = [originalClip(s0.shape), digitalClip(s0.shape, 2000, 2), toneClip(3000), measuredToneClip(3000, 3250), noiseClip(3), noiseClip(12), mixClip(3, 3, 'wrap'), mixClip(3, 3, 'clip'), mixClip(3, 3, 'half'), mixClip(0, 0, 'wrap'), sourceClip(), masterClip(record(worst))];
    for (const c of clips) for (const d of c.data) {
      expect(d[0]).toBe(0);
      expect(Math.abs(d[d.length - 1])).toBeLessThan(1e-9);
      expect(d.every((v) => Math.abs(v) <= LOUDEST + 1e-6)).toBe(true);
    }
  });
  it('plays the crack much more quietly than the clean mix', () => {
    const level = (d: Float32Array) => Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length);
    expect(level(mixClip(3, 3, 'wrap').data[0])).toBeLessThan(level(mixClip(3, 3, 'half').data[0]) * 0.5);
  });
});

describe('the commission', () => {
  const all: Choice[] = RATES.flatMap((rate) => BITS.flatMap((bits) => [{ rate, bits, channels: 2 as const, mode: 'wrap' as const }, ...MODES.map((mode) => ({ rate, bits, channels: 1 as const, mode }))]));
  it('is solved by one idea only, and neither by greed nor by the wrong saving', { timeout: 60_000 }, () => {
    const good = all.filter((c) => judge(record(c)).every((k) => k.passed));
    expect(good).toEqual([
      { rate: 12_000, bits: 10, channels: 1, mode: 'half' },
      { rate: 12_000, bits: 12, channels: 1, mode: 'half' },
    ]);
    const failed = (c: Choice) => judge(record(c)).filter((k) => !k.passed).map((k) => k.id);
    expect(failed({ rate: 48_000, bits: 16, channels: 2, mode: 'wrap' })).toEqual(['size']);
    expect(failed({ rate: 8000, bits: 12, channels: 1, mode: 'half' })).toEqual(['bell']);
    expect(failed({ rate: 12_000, bits: 8, channels: 1, mode: 'half' })).toEqual(['noise']);
    expect(failed({ rate: 12_000, bits: 12, channels: 1, mode: 'wrap' })).toContain('over');
    expect(failed({ rate: 12_000, bits: 12, channels: 1, mode: 'clip' })).toContain('noise');
  });
  it('finds the bell where theory puts it, in the recording itself', () => {
    for (const rate of RATES) {
      const m = record({ rate, bits: 16, channels: 2, mode: 'wrap' });
      expect(Math.abs(m.bellHz - foldedHz(BELL_HZ, rate))).toBeLessThan(5);
      const heard = strongestHz(masterSound(m)[1], BASE_RATE);
      expect(Math.abs(heard - m.bellHz)).toBeLessThan(5);
    }
  });
  it('says what is wrong in words that name the number', async () => {
    const grade = async (patch: Partial<Choice>) => (await verdict(run(restore(), { type: 'choose', patch }), 'build'))!;
    expect((await grade({})).summary).toContain('384,000');
    expect((await grade({ rate: 6000 })).passed).toBe(false);
    expect((await grade({ rate: 8000, channels: 1, mode: 'half', bits: 12 })).summary).toContain('4,000 赫兹');
    expect((await grade({ rate: 12_000, channels: 1, mode: 'half', bits: 8 })).summary).toContain('8 位的台阶太粗');
    expect((await grade({ rate: 12_000, channels: 1, mode: 'wrap', bits: 12 })).summary).toContain('翻到了另一头');
    const done = await grade({ rate: 12_000, channels: 1, mode: 'half', bits: 12 });
    expect(done.passed).toBe(true);
    expect(done.checks.map((c) => c.detail).join()).toContain('36,000');
    expect(LIMIT_BYTES).toBe(36_000);
    expect(WANT_DB).toBe(40);
    expect(findings(record({ rate: 12_000, channels: 1, mode: 'half', bits: 12 })).every((f) => f.passed)).toBe(true);
  });
});

describe('the three acts', () => {
  it('ends the first act only after both sounds and a second setting were heard to the end', () => {
    let s = run(restore(), { type: 'record' });
    expect(run(s, { type: 'listen', what: 'digital' }).listen).toBeNull();
    s = run(s, { type: 'tick' }, { type: 'listen', what: 'original' }, { type: 'heard' }, { type: 'listen', what: 'digital' }, { type: 'heard' });
    expect(verdict(s, 'play')).toBeNull();
    s = run(s, { type: 'rate', value: 12_000 });
    expect(s.listen?.what).toBe('digital');
    expect(verdict(s, 'play')).toBeNull();
    expect(verdict(run(s, { type: 'hush' }), 'play')).toBeNull();
    expect((verdict(run(s, { type: 'heard' }), 'play') as { passed: boolean }).passed).toBe(true);
    // a new string is a new recording
    expect(run(s, { type: 'tone', id: 'fork' }).taped).toBe(false);
  });
  it('locks the guesses once the answer is out', () => {
    // no answer without a guess
    expect(run(restore(), { type: 'reveal' }).sweeping).toBeNull();
    let s = run(restore(), { type: 'bar', hz: 1500 });
    expect(s.guess.hz).toBe(1500);
    s = run(s, { type: 'aliasRate', value: 8000 });
    expect(s.aliasRate).toBe(ASKED_RATE);
    s = run(s, { type: 'reveal' }, { type: 'tick' });
    expect(s.shown.alias).toBe(true);
    expect(run(s, { type: 'bar', hz: 250 }).guess.hz).toBe(1500);
    s = run(s, { type: 'probe', probe: 'noise' }, { type: 'guessLeft', value: 25 }, { type: 'reveal' }, { type: 'guessLeft', value: 50 });
    expect(s.guess.left).toBe(25);
    expect(s.noiseBits).toBe(5);
  });
  it('asks to hear the crack before the cure counts', () => {
    const start = run(restore(), { type: 'probe', probe: 'mix' }, { type: 'level', track: 'a', value: 3 }, { type: 'level', track: 'b', value: 3 });
    expect(run(start, { type: 'mode', mode: 'half' }, { type: 'heard' }).shown.mix).toBe(false);
    const broke = run(start, { type: 'heard' });
    expect(broke.broke).toBe(true);
    // quiet faders cure nothing
    expect(run(broke, { type: 'level', track: 'a', value: 0 }, { type: 'mode', mode: 'half' }, { type: 'heard' }).shown.mix).toBe(false);
    expect(run(broke, { type: 'mode', mode: 'clip' }, { type: 'heard' }).shown.mix).toBe(true);
  });
  it.each(['play', 'inspect', 'build'])('%s is finished by its own demonstration', async (act) => {
    const from = enter(restore(), act);
    const steps = sound.autoSolve(from, act);
    let s = from;
    for (const [i, { action }] of steps.entries()) {
      s = reduce(s, action as SoundAction);
      // nothing is settled before the last step
      if (act !== 'build' && i < steps.length - 1) expect(verdict(s, act), `step ${i}`).toBeNull();
    }
    expect((await verdict(s, act))!.passed).toBe(true);
    expect(s.listen).toBeNull();
  });
  it('waits in a demonstration at least as long as each sound lasts', () => {
    for (const act of ['play', 'inspect', 'build']) {
      let s = enter(restore(), act);
      for (const { action, delayMs } of sound.autoSolve(s, act)) {
        if ((action as SoundAction).type === 'heard') expect(delayMs).toBeGreaterThan(clipOf(s)!.seconds * 1000);
        s = reduce(s, action as SoundAction);
      }
    }
  });
});

describe('drafts', () => {
  it('come back as they were', () => {
    const s = run(restore(), { type: 'bend', shape: pull(tone('fork'), 0.4, -0.5), root: restore().root }, { type: 'rate', value: 6000 }, { type: 'bits', value: 5 }, { type: 'level', track: 'b', value: 3 }, { type: 'choose', patch: { bits: 10, channels: 1 } });
    const back = restore(JSON.parse(JSON.stringify(serialize(s))));
    for (const k of ['source', 'rate', 'bits', 'levels', 'choice', 'guess', 'shown'] as const) expect(back[k]).toEqual(s[k]);
    back.shape.forEach((v, i) => expect(v).toBeCloseTo(s.shape[i], 9));
  });
  it('never contain the player’s voice', () => {
    const samples = Float32Array.from({ length: 96_000 }, (_, i) => 0.9 * Math.sin(i / 17));
    const s = run(restore(), { type: 'mic', to: 'ask' }, { type: 'mic', to: 'on' }, { type: 'spoken', samples });
    expect(s.source).toBe('mic');
    expect(s.spoken).toBe(samples);
    const kept = serialize(s);
    expect(kept).not.toHaveProperty('spoken');
    expect(kept.shape).toEqual(tone('voice'));
    expect(JSON.stringify(kept).length).toBeLessThan(4000);
    expect(restore(JSON.parse(JSON.stringify(kept))).spoken).toBeNull();
    // bent or pinched it is still the player's voice; a new string is not
    for (const bent of [run(s, { type: 'pinch' }), run(s, { type: 'bend', shape: pull(s.shape, 0.4, -0.5), root: s.root }), run(s, { type: 'pinch' }, { type: 'record' }, { type: 'tick' }, { type: 'pinch' })]) {
      expect(bent).toMatchObject({ source: 'own', spoken: null });
      expect(bent.shape).not.toEqual(tone('voice'));
      expect(serialize(bent).shape).toEqual(tone('voice'));
    }
    const other = run(s, { type: 'pinch' }, { type: 'tone', id: 'fork' }, { type: 'pinch' });
    expect(serialize(other).shape).toEqual(other.shape);
    // a drag that began on the voice and goes on after another string was put on bends nothing
    const next = run(s, { type: 'tone', id: 'fork' });
    expect(run(next, { type: 'bend', shape: pull(s.shape, 0.4, -0.5), root: s.root })).toBe(next);
    // nothing arrives from a microphone that was not asked for
    expect(run(restore(), { type: 'spoken', samples }).spoken).toBeNull();
  });
  it('survive damage', () => {
    for (const bad of [null, 7, 'x', [], {}, { v: 1 }, { v: 2, rate: 6000 }, { v: 1, source: 'own', shape: [1, 2] }, { v: 1, source: 'own', shape: Array(96).fill(9) }, { v: 1, rate: 5, bits: 'a', heard: 3, choice: { rate: -1, mode: 'zap' }, levels: { a: 9 } }]) {
      const s = restore(bad);
      expect(PLAY_RATES).toContain(s.rate);
      expect(PLAY_BITS).toContain(s.bits);
      expect(RATES).toContain(s.choice.rate);
      expect(s.shape).toHaveLength(KNOTS);
      expect(take(s).codes).toHaveLength(s.rate / CYCLE_HZ);
    }
  });
});

describe('the scene', () => {
  it('lets the teeth fall one after another, inside the time of the sweep', () => {
    for (const n of [8, 16, 48, 192]) {
      for (let i = 1; i < n; i += 1) expect(hitTime(i, n, 4.4)).toBeGreaterThan(hitTime(i - 1, n, 4.4));
      expect(hitTime(0, n, 4.4)).toBeGreaterThan(LEAD);
      expect(hitTime(n - 1, n, 4.4)).toBeLessThan(4.4 - TAIL);
    }
  });
  it('prints numbers that do not touch', () => {
    for (const rate of PLAY_RATES) for (const bits of PLAY_BITS) {
      const n = rate / CYCLE_HZ, { every, height } = figuresFor(n, bits);
      const chars = String(-(2 ** (bits - 1))).length;
      // a digit is 0.6 of the letter size wide, the letter 46/64 of the card
      expect((chars + 0.5) * height * (46 / 64) * 0.6).toBeLessThan((every * 8.4) / n);
      expect(height).toBeGreaterThanOrEqual(0.27);
      expect(Math.ceil(n / every)).toBeLessThanOrEqual(CARDS);
    }
  });
  it('starts the beam at a rising zero', () => {
    const x = sine(440, OUT_RATE, 9000);
    for (const at of [1000, 3333, 7000]) {
      const i = trigger(x, at, 384);
      expect(x[i]).toBeGreaterThan(0);
      expect(x[i - 1]).toBeLessThanOrEqual(0);
      expect(at - i).toBeLessThan(120);
    }
    expect(trigger(new Float32Array(9000), 5000, 384)).toBe(5000);
  });
  it('keeps needle and pile in proportion', () => {
    expect(needleAt(0)).toBe(-needleAt(80));
    expect(needleAt(200)).toBe(needleAt(80));
    expect(stackHeight(LIMIT_BYTES * 2)).toBeCloseTo(stackHeight(LIMIT_BYTES) * 2, 12);
  });
});

describe('down to the gates', () => {
  it('follows the sample marked on the screen, and lands on the mixer’s own number', async () => {
    const adder = await loadAdder();
    for (const [a, b] of [[1, 1], [2, 2], [3, 3], [0, 3], [3, 0]]) {
      const s = run(restore(), { type: 'level', track: 'a', value: a }, { type: 'level', track: 'b', value: b });
      const t = trace(s)!;
      expect(t.terms).toHaveLength(4);
      const [x1, w1, x2, w2] = t.terms.map((v) => v.value);
      const sum = x1 * w1 + x2 * w2;
      expect((t.add.sum << 16) >> 16).toBe(sum);
      const loud = { ...s, levels: { a: a || 1, b: b || 1 } };
      const m = mix(loud.levels.a, loud.levels.b, 'wrap'), at = sampleOf(loud);
      expect(sum).toBe(m.a[at] + m.b[at]);
      // two shifts keep the low byte: the same value the two's complement mixer wrote
      expect(t.steps[8].regs[1]).toBe(m.out[at]);
      expect(adder.probe(t.add.a, t.add.b).sum).toBe(t.add.sum);
    }
  });
});
