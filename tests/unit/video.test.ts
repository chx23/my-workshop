import { describe, expect, it } from 'vitest';
import video from '../../src/apps/video/index.tsx';
import { allowed, farthest, leaning, longestWait, needed, packClip, planOf, references, showClip, travelOrder, type Plan } from '../../src/apps/video/engine/clip.ts';
import { blank, headOf, KINDS, pack, SLACKS, unpack } from '../../src/apps/video/engine/codec.ts';
import { byteLimit, deliver, judge, MOST_OFF, ONE_WAY } from '../../src/apps/video/engine/job.ts';
import { changed, CUT, FRAMES, H, movie, PIXELS, rawBytes, W } from '../../src/apps/video/engine/movie.ts';
import { ASKED, askedSizes, claimNote, deskOf, enter, firstSpoiled, gradeBuild, MOST_SPOILED, mostElsewhere, nextDecoded, percent, reduce, restore, serialize, SHORT, SLIDE, spoiled, thousands, verdict, type VideoAction, type VideoState } from '../../src/apps/video/model.ts';
import { alongAt, LONG, pictureAt, placeOn, poseAt, runSeconds, WIDE } from '../../src/apps/video/scenes/layout.ts';
import { trace } from '../../src/apps/video/trace.ts';
import { loadAdder } from '../../src/worlds/registry.ts';

const run = (s: VideoState, ...actions: VideoAction[]) => actions.reduce(reduce, s);
const begin = (act: string) => enter(restore(), act);
const of = (kind: string, n = FRAMES) => planOf(kind.repeat(n));
const PLANS: Readonly<Record<string, Plan>> = {
  'all complete': of('I'),
  'one complete, then differences': planOf('I' + 'P'.repeat(24)),
  'the pattern of the slide': planOf('IBBPBBIBBPBBIBBPBBIBBPBBP'),
  'the known way': ONE_WAY,
  'long rows of B': planOf('IBBBBPBBBBBPBBPIBBBBBBBBP'),
};

describe('the film', () => {
  it('is the same every time, and always one second of 25 pictures', () => {
    expect(movie()).toHaveLength(FRAMES);
    expect(movie().every((p) => p.length === W * H)).toBe(true);
    // the formula for a grey picture: width × height × depth ÷ 8
    expect(rawBytes(1)).toBe(6912);
    expect(rawBytes(FRAMES)).toBe(172_800);
    expect(rawBytes(FRAMES)).toBe(movie().reduce((n, p) => n + p.byteLength, 0));
  });
  it('changes little from one picture to the next, and altogether at the cut', () => {
    expect(changed(0)).toBe(0);
    // in both shots, up to the very last picture
    for (let i = 1; i < FRAMES; i += 1) if (i !== CUT) expect(changed(i) / PIXELS, `picture ${i + 1}`).toBeLessThan(0.2);
    for (let i = 1; i < FRAMES; i += 1) expect(changed(i), `picture ${i + 1}`).toBeGreaterThan(0);
    expect(mostElsewhere()).toBe(Math.max(...Array.from({ length: FRAMES }, (_, i) => (i === CUT ? 0 : changed(i)))));
    expect(changed(CUT) / PIXELS).toBeGreaterThan(0.95);
  });
});

describe('packing and unpacking', () => {
  it.each(Object.entries(PLANS))('gives back every pixel: %s', (_, plan) => {
    const clip = packClip(plan, 0), { pictures, wrong } = showClip(clip, []);
    pictures.forEach((p, i) => expect(farthest(p, movie()[i]), `picture ${i + 1}`).toBe(0));
    expect(wrong.every((w) => w === 0)).toBe(true);
    // nothing is estimated: the number shown for a picture is the length of its own piece of the stream
    expect(clip.sizes.reduce((a, b) => a + b, 0)).toBe(clip.stream.length);
    expect(clip.stream.length).toBeLessThan(rawBytes(FRAMES));
  });
  it.each(SLACKS)('misses no pixel by more than %i levels, and never adds up errors', (slack) => {
    for (const plan of [PLANS['one complete, then differences'], ONE_WAY]) {
      const { pictures } = showClip(packClip(plan, slack), []);
      pictures.forEach((p, i) => expect(farthest(p, movie()[i])).toBeLessThanOrEqual(slack));
    }
  });
  it('unpacks from the bytes alone', () => {
    const [a, b] = movie();
    for (const slack of SLACKS) {
      const one = pack('P', 1, b, a, a, slack), head = headOf(one.bytes);
      expect(head).toMatchObject({ number: 1, kind: 'P', slack });
      expect(farthest(unpack(Uint8Array.from(one.bytes), a, a), one.picture)).toBe(0);
    }
    // a flat picture shrinks to next to nothing, noise does not
    const flat = pack('I', 0, blank(), blank(), blank(), 0).bytes.length;
    let seed = 7;
    const noise = Uint8Array.from({ length: PIXELS }, () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16);
    const loud = pack('I', 0, noise, noise, noise, 0);
    expect(flat).toBeLessThan(20);
    expect(loud.bytes.length).toBeGreaterThan(PIXELS * 0.95);
    expect(farthest(unpack(loud.bytes, blank(), blank()), noise)).toBe(0);
  });
  it('makes differences small where little moves, and useless where the shot changes', () => {
    const sizes = packClip(planOf('I' + 'P'.repeat(24)), 0).sizes, whole = packClip(of('I'), 0).sizes;
    for (let i = 1; i < CUT; i += 1) expect(sizes[i] / whole[i]).toBeLessThan(0.4);
    expect(sizes[CUT]).toBeGreaterThan(whole[CUT] * 1.5);
    const both = packClip(SLIDE, 0).sizes;
    // B copies from both sides and beats the P next to it
    expect(both[1]).toBeLessThan(both[ASKED]);
  });
});

describe('who needs whom', () => {
  it('sends references first, as on the slide', () => {
    // Chap01, page 60: I B B P B B I
    const plan = planOf('IBBPBBI');
    expect(references(plan, 3)).toEqual([0]);
    expect(references(plan, 1)).toEqual([0, 3]);
    expect(references(plan, 5)).toEqual([3, 6]);
    expect(travelOrder(plan)).toEqual([0, 3, 1, 2, 6, 4, 5]);
    expect(needed(plan, 1)).toEqual([0, 3, 1]);
  });
  it('never asks for a picture that has not come yet', () => {
    for (const plan of Object.values(PLANS)) {
      const order = travelOrder(plan);
      expect([...order].sort((a, b) => a - b)).toEqual(plan.map((_, i) => i));
      plan.forEach((_, i) => references(plan, i).forEach((r) => expect(order.indexOf(r)).toBeLessThan(order.indexOf(i))));
      expect(longestWait(plan)).toBe(Math.max(...plan.map((_, i) => needed(plan, i).length)));
    }
  });
  it('starts with a complete picture and never ends on one that looks ahead', () => {
    expect(KINDS.map((k) => allowed(0, 5, k))).toEqual([true, false, false]);
    expect(KINDS.map((k) => allowed(4, 5, k))).toEqual([true, true, false]);
  });
});

describe('a picture is lost', () => {
  it('spoils exactly the pictures that lean on it, up to the next complete one', () => {
    for (const plan of [SLIDE, ONE_WAY, planOf('IPPPPPIPPPPP')]) for (let lost = 0; lost < plan.length; lost += 1) {
      const { wrong } = showClip(packClip(plan, 0), [lost]);
      const bad = wrong.flatMap((w, i) => (w > 0 && i !== lost ? [i] : []));
      expect(bad, `${plan.join('')} without ${lost + 1}`).toEqual(leaning(plan, lost));
      const next = plan.findIndex((k, i) => i > lost && k === 'I');
      if (next > 0) expect(wrong.slice(next).every((w) => w === 0)).toBe(true);
    }
  });
  it('harms nobody else when it is a B', () => {
    const { wrong } = showClip(packClip(SLIDE, 0), [1]);
    expect(wrong.filter((w) => w > 0)).toHaveLength(1);
  });
  it('is healed by putting it back', () => {
    const clip = packClip(SLIDE, 0);
    expect(showClip(clip, [ASKED]).wrong.some((w) => w > 0)).toBe(true);
    expect(showClip(clip, []).wrong.every((w) => w === 0)).toBe(true);
  });
});

describe('the job', () => {
  const passes = (text: string, slack: number) => judge(deliver(planOf(text), slack)).every((c) => c.passed);
  const fails = (text: string, slack: number) => judge(deliver(planOf(text), slack)).filter((c) => !c.passed).map((c) => c.id);
  it('sets its limit a little above a way the engine knows', () => {
    const known = deliver(ONE_WAY, MOST_OFF).bytes;
    expect(byteLimit()).toBeGreaterThan(known);
    expect(byteLimit()).toBeLessThan(known * 1.06);
  });
  it('can be done in clearly different ways', () => {
    expect(passes(ONE_WAY.join(''), 4)).toBe(true);
    expect(passes('IBBBPBBBIBBBPBBIBBBPBBBPP', 4)).toBe(true);
    expect(passes('IBPBPBPIBPBPBPBIBPBPBPBPP', 4)).toBe(true);
  });
  it('is reached by what the hints say: three at a time, a complete picture at the cut, one more on the way there', () => {
    const three = [...('I' + 'BBP'.repeat(8))], put = (...at: number[]) => three.map((k, i) => (at.includes(i) ? 'I' : k)).join('');
    expect(fails(put(), 4)).toEqual(['size', 'wait']);
    expect(fails(put(CUT), 4)).toEqual(['wait']);
    // it need not be a certain picture: any in the middle of the long chain will do
    for (let i = 3; i <= 13; i += 1) expect(passes(put(CUT, i), 4), `a complete picture ${i + 1}`).toBe(true);
    // but not in the second shot, where nothing takes too long, and not one more to be safe
    for (let i = CUT + 1; i < FRAMES; i += 1) expect(fails(put(CUT, i), 4)).toEqual(['wait']);
    expect(fails(put(CUT, 6, 21), 4)).toEqual(['size']);
  });
  it('refuses the obvious wrong ways, each for its own reason', () => {
    expect(fails('I'.repeat(25), 4)).toEqual(['size']);
    expect(fails('I' + 'P'.repeat(24), 4)).toEqual(['size', 'wait']);
    // the cut taken as a difference
    expect(fails('IBBPBBIBBPBBPBBPBBIBBPBBP', 4)).toContain('size');
    expect(fails(ONE_WAY.join(''), 8)).toEqual(['off']);
    expect(fails(ONE_WAY.join(''), 2)).toEqual(['size']);
    expect(fails('IBBPBBPBBPBBPBBIBBPBBPBBP', 4)).toEqual(['wait']);
  });
  it('says what is wrong in words that name the number', async () => {
    const say = async (text: string, slack: number) => (await gradeBuild({ ...begin('build'), plan: planOf(text), slack })).summary;
    expect(await say('I'.repeat(25), 0)).toContain(`${thousands(deliver(planOf('I'.repeat(25)), 0).bytes)} 字节`);
    expect(await say('I' + 'P'.repeat(24), 4)).toContain(`第 ${CUT + 1} 张换了镜头`);
    expect(await say(ONE_WAY.join(''), 8)).toMatch(/第 \d+ 张有像素差了 8 级/);
    expect(await say('IBBPBBPBBPBBPBBIBBPBBPBBP', 4)).toContain('要解 7 张才能看到');
    expect(await say(ONE_WAY.join(''), 2)).toContain('最多 4 级');
    expect(await gradeBuild({ ...begin('build'), plan: ONE_WAY, slack: 4 })).toMatchObject({ passed: true });
  });
});

describe('the three acts', () => {
  it('ends the first only when the second was pulled out, watched, and the cut pointed at', () => {
    const look: VideoAction[] = [4, 7, CUT].map((at) => ({ type: 'look', at })), claim: VideoAction = { type: 'claim' };
    const all: VideoAction[] = [{ type: 'pull', to: 25 }, { type: 'run' }, { type: 'ran' }, { type: 'view', view: 'less' }];
    expect(verdict(run(begin('play'), ...all, ...look, claim), 'play')).toMatchObject({ passed: true });
    // walking past it is no answer
    expect(verdict(run(begin('play'), ...all, ...look), 'play')).toBeNull();
    expect(verdict(run(begin('play'), ...all, look[0], look[1]), 'play')).toBeNull();
    expect(verdict(run(begin('play'), all[0], all[3], ...look, claim), 'play')).toBeNull();
    // a run that was stopped, or a shorter one, was not watched
    expect(run(begin('play'), all[0], all[1], { type: 'halt' }).watched).toBe(false);
    expect(run(begin('play'), { type: 'pull', to: 12 }, all[1], all[2]).watched).toBe(false);
    // pushing the film back keeps the gate on the strip
    expect(run(begin('play'), all[0], { type: 'look', at: 20 }, { type: 'pull', to: 6 }).at).toBe(5);
  });
  it('answers a wrong claim with the share the engine counts, and says what is missing after the right one', () => {
    const all: VideoAction[] = [{ type: 'pull', to: 25 }, { type: 'view', view: 'less' }], on = (s: VideoState, at: number) => run(s, { type: 'look', at }, { type: 'claim' });
    const s = run(begin('play'), ...all);
    expect(claimNote(s)).toBeNull();
    for (const at of [1, 9, CUT - 1, CUT + 1, FRAMES - 1]) {
      const wrong = on(s, at);
      expect(claimNote(wrong), `picture ${at + 1}`).toEqual({ right: false, text: `这一张只变了 ${percent(changed(at), PIXELS)}，再找找` });
      // it is about that picture, and gone with it
      expect(claimNote(run(wrong, { type: 'look', at: at === 9 ? 10 : 9 }))).toBeNull();
    }
    const right = on(s, CUT);
    expect(claimNote(right)).toMatchObject({ right: true, text: expect.stringContaining('放映一遍') });
    expect(verdict(right, 'play')).toBeNull();
    // the film may also be watched afterwards
    const seen = run(right, { type: 'run' }, { type: 'ran' });
    expect(verdict(seen, 'play')).toMatchObject({ passed: true });
    expect(claimNote(run(right, { type: 'pull', to: 20 }))!.text).toContain('25 张');
    // nothing can be pointed at while the pictures are only looked at
    expect(run(begin('play'), all[0], { type: 'look', at: CUT }, { type: 'claim' }).claim).toBeNull();
    // a later wrong claim takes the right one back
    expect(verdict(on(run(seen, all[1]), 4), 'play')).toBeNull();
  });
  it('shows no answer before a guess, and changes nothing before the answer', () => {
    for (const probe of ['kinds', 'order', 'cut'] as const) {
      const s = run(begin('inspect'), { type: 'probe', probe });
      expect(run(s, { type: 'reveal' }).told[probe]).toBe(false);
      expect(run(s, { type: 'clip', at: 5, tool: 'P' }).desks).toBe(s.desks);
      expect(run(s, { type: 'snip', at: 5 }).lost).toEqual([]);
    }
  });
  it('accepts any guess, but only a real repair', () => {
    const { whole, less } = askedSizes();
    expect(less / whole).toBeLessThan(0.35);
    expect(nextDecoded()).toBe(3);
    expect(firstSpoiled()).toBe(1);
    let s = run(begin('inspect'), { type: 'guess', value: 90 }, { type: 'reveal' });
    expect(s.desks.kinds[ASKED]).toBe('P');
    expect(s.shown.kinds).toBe(false);
    s = run(s, { type: 'clip', at: 6, tool: 'B' });
    expect(s.shown.kinds).toBe(true);
    s = run(s, { type: 'probe', probe: 'order' }, { type: 'guess', value: 1 }, { type: 'reveal' });
    expect(s.shown.order).toBe(false);
    s = run(s, { type: 'ran' }, { type: 'probe', probe: 'cut' }, { type: 'guess', value: 4 }, { type: 'reveal' }, { type: 'ran' });
    expect(spoiled(s)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(s.at).toBe(1);
    // too late to help, then taken back instead of repaired
    expect(run(s, { type: 'clip', at: 8, tool: 'I' }).shown.cut).toBe(false);
    expect(run(s, { type: 'snip', at: ASKED }).shown.cut).toBe(false);
    // the asked picture put back and a harmless one cut instead: one spoiled picture, but no repair
    const dodge = run(s, { type: 'snip', at: ASKED }, { type: 'snip', at: 1 });
    expect(spoiled(dodge)).toEqual([1]);
    expect(dodge.shown.cut).toBe(false);
    expect(run(dodge, { type: 'snip', at: ASKED }, { type: 'clip', at: 4, tool: 'I' }).shown.cut).toBe(true);
    const done = run(s, { type: 'clip', at: 4, tool: 'I' });
    expect(spoiled(done).length).toBeLessThanOrEqual(MOST_SPOILED);
    expect(verdict(done, 'inspect')).toMatchObject({ passed: true });
  });
  it('clips three at once and leaves out what cannot be', () => {
    const s = run(begin('build'), { type: 'clip', at: 1, tool: 'BBP' });
    expect(s.plan.slice(0, 5).join('')).toBe('IBBPI');
    expect(s.at).toBe(3);
    // at the end there is nothing left to look ahead to
    expect(run(begin('build'), { type: 'clip', at: 23, tool: 'BBP' }).plan.slice(22).join('')).toBe('IBI');
    expect(run(begin('build'), { type: 'clip', at: 0, tool: 'P' }).plan[0]).toBe('I');
  });
  it.each(video.acts.map((a) => a.id))('is walked through by its demonstration: %s', async (act) => {
    let s = begin(act);
    const steps = video.autoSolve(s, act);
    for (const [i, { action, delayMs }] of steps.entries()) {
      // the film is given the time it takes
      if (action.type === 'ran') expect(delayMs).toBeGreaterThanOrEqual(runSeconds(s) * 1000);
      if (act !== 'build') expect(verdict(s, act), `before step ${i + 1}`).toBeNull();
      s = reduce(s, action);
    }
    expect(await verdict(s, act)).toMatchObject({ passed: true });
    // it also works from the end of the player's own work
    let again = enter(s, act);
    for (const { action } of video.autoSolve(again, act)) again = reduce(again, action);
    expect(await verdict(again, act)).toMatchObject({ passed: true });
  });
});

describe('drafts', () => {
  const s = run(begin('play'), { type: 'pull', to: 25 }, { type: 'view', view: 'less' }, { type: 'look', at: 9 });
  it('come back as they were', () => {
    const own = run(enter(s, 'build'), { type: 'clip', at: 4, tool: 'BBP' }, { type: 'slack', value: 2 });
    const back = restore(JSON.parse(JSON.stringify(serialize(own))));
    expect(serialize(back)).toEqual(serialize(own));
  });
  it('from before the answer had a button: looking at the cut among others was one', () => {
    const { claim: _, ...old } = serialize({ ...s, watched: true, compared: [4, 9, CUT] });
    expect(restore(old).claim).toBe(CUT);
    expect(verdict(enter(restore(old), 'play'), 'play')).toMatchObject({ passed: true });
    expect(restore({ ...old, compared: [9, CUT] }).claim).toBeNull();
    // a new draft without an answer stays without one
    expect(restore(serialize({ ...s, compared: [4, 9, CUT] })).claim).toBeNull();
    for (const claim of [0, -1, FRAMES, 2.5, 'x', {}]) expect(restore({ ...old, claim }).claim).toBeNull();
  });
  it('survive damage', () => {
    for (const bad of [null, 7, 'x', [], { v: 2 }, { v: 1 }, { v: 1, out: -3, plan: 'PIIB', desks: { kinds: 'B'.repeat(SHORT), cut: 4 }, lost: [99, 'a', 2, 2], slack: 3, guess: { kinds: 33, order: 99 }, shown: { cut: true }, compared: [0, 5, 1e9] }]) {
      const r = restore(bad);
      expect(r.plan).toHaveLength(FRAMES);
      expect(r.plan[0]).toBe('I');
      expect(r.desks.kinds.join('')).toBe('I'.repeat(SHORT));
      expect(SLACKS).toContain(r.slack);
      expect(r.shown).toEqual({ kinds: false, order: false, cut: false });
      expect(r.out).toBeGreaterThanOrEqual(1);
      expect(r.lost.every((i) => i < SHORT)).toBe(true);
      expect(() => verdict(enter(r, 'inspect'), 'inspect')).not.toThrow();
    }
  });
});

describe('the scene', () => {
  it('finds the picture under the hand anywhere on the bent strip', () => {
    for (const t of [LONG, WIDE]) for (let i = 0; i < t.length; i += 1) {
      const p = poseAt(placeOn(t, i));
      expect(pictureAt(t, alongAt(p.x))).toBe(i);
    }
  });
  it('gives each place one lasting view', () => {
    const s = begin('play');
    for (const { id } of video.acts) expect(video.view(s, id)).toBe(video.view(run(s, { type: 'pull', to: 9 }), id));
  });
});

describe('down to the gates', () => {
  /** Picture, row and column the lead speaks of. */
  const placeIn = (lead: string) => lead.match(/第 (\d+) 张(?:是 . 帧|可以只存和第 \d+ 张的差|前面没有画面，只能和自己比)，看它第 (\d+) 行第 (\d+) 列/)!.slice(1).map(Number);
  it('follows one pixel of the picture in the gate, and lands on its real brightness', async () => {
    const adder = await loadAdder();
    const lossy = { ...begin('build'), plan: ONE_WAY, slack: 4 };
    const states: VideoState[] = [
      run(begin('play'), { type: 'pull', to: 25 }, { type: 'look', at: 6 }),
      run(begin('inspect'), { type: 'guess', value: 50 }, { type: 'reveal' }),
      run(lossy, { type: 'look', at: 9 }),
      run(lossy, { type: 'look', at: 11 }),
      begin('build'),
      run(begin('play'), { type: 'pull', to: 25 }, { type: 'view', view: 'less' }, { type: 'look', at: CUT }),
    ];
    for (const s of states) {
      const t = trace(s)!;
      expect(t.terms).toHaveLength(4);
      const [x1, w1, x2, w2] = t.terms.map((v) => v.value);
      const sum = x1 * w1 + x2 * w2;
      expect((t.add.sum << 16) >> 16).toBe(sum);
      expect(x2).toBeLessThan(0);
      expect(adder.probe(t.add.a, t.add.b).sum).toBe(t.add.sum);
      const [picture, row, column] = placeIn(t.lead);
      // it is the picture in the gate, not just any
      expect(picture).toBe(s.at + 1);
      const clip = s.act === 'build' ? packClip(s.plan, s.slack) : null, shown = clip ? showClip(clip, []).pictures : movie();
      expect(sum).toBe(shown[picture - 1][(row - 1) * W + column - 1]);
    }
    expect(trace(states[2])!.terms[3].value).toBe(9);
  });
  it('after a cut it is still the number on the screen: spoiled, standing in, or repaired', async () => {
    const adder = await loadAdder();
    const cut = run(begin('inspect'), { type: 'probe', probe: 'cut' }, { type: 'guess', value: 4 }, { type: 'reveal' }, { type: 'ran' });
    const check = (s: VideoState, picture: number) => {
      const t = trace(s)!, [x1, w1, x2, w2] = t.terms.map((v) => v.value), [at, row, column] = placeIn(t.lead);
      expect(at).toBe(picture);
      expect(x1 * w1 + x2 * w2).toBe(deskOf(s).showing.pictures[s.at][(row - 1) * W + column - 1]);
      expect((adder.probe(t.add.a, t.add.b).sum << 16) >> 16).toBe(x1 * w1 + x2 * w2);
      return t.lead;
    };
    for (let i = 0; i < SHORT; i += 1) check(run(cut, { type: 'look', at: i }), i === ASKED ? 1 : i + 1);
    expect(check(run(cut, { type: 'look', at: ASKED }), 1)).toContain('第 4 张剪掉了，银幕上停着第 1 张');
    // a spoiled picture was added to a stand-in
    expect(check(run(cut, { type: 'look', at: 6 }), 7)).toContain('本该参考第 4 张，它剪掉了，机器拿第 1 张顶替');
    // where the demonstration of the act ends
    let end = begin('inspect');
    for (const { action } of video.autoSolve(end, 'inspect')) end = reduce(end, action);
    expect(end.lost).toEqual([ASKED]);
    expect(check(end, end.at + 1)).toContain('正是银幕上这一点的亮度');
    // the first picture gone too: nothing to follow at the gate, so another one, and it says so
    const both = trace(run(end, { type: 'snip', at: 0 }, { type: 'look', at: 0 }))!;
    expect(both.lead).toContain('只有一片灰');
    expect(both.lead).not.toContain('正是银幕上');
  });
});
