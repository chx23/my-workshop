import type { AppTrace } from '../../platform/apps.ts';
import { assemble } from '../../worlds/cpu/engine/assembler.ts';
import { toI16 } from '../../worlds/cpu/engine/isa.ts';
import { createMachine, stepInstruction } from '../../worlds/cpu/engine/machine.ts';
import { packClip, planOf, references, type Clip } from './engine/clip.ts';
import { stepOf, tileOf } from './engine/codec.ts';
import { FRAMES, FULL_HD_SECOND, PIXELS, rawBytes, W, type Picture } from './engine/movie.ts';
import { deskOf, jobOf, thousands, type VideoState } from './model.ts';

/** The strip in front of the player: the two pictures that were laid over each other, or the packed ones. */
function strip(s: VideoState): { readonly clip: Clip; readonly shown: readonly Picture[]; readonly lost: readonly number[]; readonly from: number; readonly at: number } {
  if (s.act === 'play') {
    const clip = packClip(planOf(s.at ? 'IP' : 'I'), 0, Math.max(0, s.at - 1));
    return { clip, shown: clip.frames.map((f) => f.picture), lost: [], from: Math.max(0, s.at - 1), at: s.at ? 1 : 0 };
  }
  if (s.act === 'inspect') {
    const { clip, showing } = deskOf(s);
    return { clip, shown: showing.pictures, lost: s.probe === 'cut' ? s.lost : [], from: 0, at: s.at };
  }
  const { clip } = jobOf(s);
  return { clip, shown: clip.frames.map((f) => f.picture), lost: [], from: 0, at: s.at };
}

/**
 * One pixel put together again: what the reference shows plus the difference that was stored. It is
 * a pixel of the picture on the screen now, also when that one was spoiled by a cut. The one with
 * the largest drop is taken, because a negative difference shows best that taking away is adding too.
 */
export function trace(s: VideoState): AppTrace | null {
  const { clip, shown, lost, from, at } = strip(s), { plan, frames, slack } = clip, step = stepOf(slack), name = (i: number) => `第 ${from + i + 1} 张`;
  /** The last reference before `i` that did arrive: it stands in for what was cut out. */
  const standIn = (i: number) => {
    let k = i - 1;
    while (k >= 0 && (plan[k] === 'B' || lost.includes(k))) k -= 1;
    return k;
  };
  /** The pixel a picture can be followed at, and what it was added to. */
  const follow = (i: number) => {
    if (i < 0 || lost.includes(i)) return null;
    const { levels, sources } = frames[i], picture = shown[i], kind = plan[i];
    const meant = references(plan, i), used = meant.map((r) => (lost.includes(r) ? standIn(i) : r));
    if (used.some((r) => r < 0)) return null;
    let best = -1, ref = 0;
    // a square of a B picture that copies from one picture is easier to follow than the middle of two
    for (const middle of kind === 'B' ? [false, true] : [false]) {
      for (let p = 0; p < PIXELS && (best < 0 || !middle); p += 1) {
        const source = sources[tileOf(p)];
        if (kind === 'B' && (source === 'm') !== middle) continue;
        if (kind === 'I' && !p) continue;
        const before = kind === 'I' ? (p % W ? picture[p - 1] : picture[p - W]) : kind === 'P' ? shown[used[0]][p] : middle ? (shown[used[0]][p] + shown[used[1]][p] + 1) >> 1 : shown[used[source === 'b' ? 0 : 1]][p];
        // a sum that had to be held at black or white would not be the pixel on the screen
        if (!levels[p] || before + levels[p] * step !== picture[p]) continue;
        if (best < 0 || levels[p] < levels[best]) [best, ref] = [p, before];
      }
      if (best >= 0) break;
    }
    if (best < 0) return null;
    const k = kind === 'P' || sources[tileOf(best)] === 'b' ? 0 : 1;
    const source =
      kind === 'I'
        ? '参考的是左边那个像素'
        : kind === 'B' && sources[tileOf(best)] === 'm'
          ? used[0] === used[1] ? `本该参考前后两张的中间值，现在只有${name(used[0])}能用` : `参考的是${name(used[0])}和${name(used[1])}的中间值`
          : used[k] === meant[k] ? `参考的是${name(used[k])}` : `本该参考${name(meant[k])}，它剪掉了，机器拿${name(used[k])}顶替`;
    return { place: i, best, ref, level: levels[best], value: picture[best], source };
  };
  const gate = lost.includes(at) ? standIn(at) : at;
  const found = [gate, ...plan.keys()].reduce<ReturnType<typeof follow>>((had, i) => had ?? follow(i), null);
  if (!found) return null;
  const { place, best, ref, level } = found;
  const program = `MOVI R1, ${ref}\nMOVI R2, 1\nMUL R3, R1, R2\nMOVI R4, ${level}\nMOVI R5, ${step}\nMUL R6, R4, R5\nADD R7, R3, R6\nOUT R7\nHLT`;
  const machine = createMachine(assemble(program));
  const steps: { text: string; regs: number[]; wrote: number | null }[] = [];
  for (const line of program.split('\n')) {
    const before = Array.from(machine.regs.slice(0, 8));
    stepInstruction(machine);
    const regs = Array.from(machine.regs.slice(0, 8));
    const wrote = regs.findIndex((v, i) => v !== before[i]);
    steps.push({ text: line, regs: regs.map(toI16), wrote: wrote < 0 ? null : wrote });
  }
  const row = Math.floor(best / W) + 1, column = (best % W) + 1;
  const what = s.act === 'play' ? (place ? `${name(place)}可以只存和${name(place - 1)}的差` : `${name(place)}前面没有画面，只能和自己比`) : `${name(place)}是 ${plan[place]} 帧`;
  const end = place !== gate ? `${name(place)}上，这一点就是这个亮度` : s.view === 'less' ? '换回「看画面」，银幕上这一点就是这个亮度' : '正是银幕上这一点的亮度';
  return {
    lead: `${gate === at ? '' : `${name(at)}剪掉了，银幕上${gate < 0 ? '只有一片灰' : `停着${name(gate)}`}。`}${what}，看它第 ${row} 行第 ${column} 列的像素。${found.source}，那里亮度是 ${ref}。${level < 0 ? '存下来的差是负数。相加时用补码表示它，所以变暗也是做加法。' : '存下来的差是正数。'}加完得到 ${found.value}，${end}。`,
    note: `放这一秒，每个像素都要这样加一次，共 ${thousands(rawBytes(FRAMES))} 次。换成全高清彩色，要 ${(FULL_HD_SECOND / 1e8).toFixed(2)} 亿次。`,
    terms: [
      { name: '参考画面里的亮度', value: ref },
      { name: '取几份', value: 1 },
      { name: slack ? '存下来的差，几档' : '存下来的差', value: level },
      { name: '一档是几级', value: step },
    ],
    program,
    steps,
    add: { a: machine.regs[3], b: machine.regs[6], sum: machine.regs[7] },
  };
}
