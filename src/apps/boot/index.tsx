import type { AppAct, AppModule } from '../../platform/apps.ts';
import type { TimedAction } from '../../platform/contracts.ts';
import { hex, RIGHT } from './engine/load.ts';
import { DAYS, KEY_NAMES, LIMIT_BEATS, runPlan } from './engine/plan.ts';
import { laneOf } from './engine/race.ts';
import { SWAP_REGS } from './engine/swap.ts';
import { EVERY_REGISTER, PC, type Saved } from './engine/system.ts';
import { enter, reduce, restore, SECONDS, serialize, thousands, verdict, type BootAction, type BootState } from './model.ts';
import { BootScene } from './scenes/BootScene.tsx';
import { view } from './scenes/layout.ts';
import { trace } from './trace.ts';
import { BootPanel } from './ui/BootPanel.tsx';

const ACTS: readonly AppAct[] = [
  {
    id: 'play',
    title: '开机',
    goal: '按下电源。内存是空的，你来当引导程序：到硬盘里找内核，一块块搬进内存，再让 CPU 跳过去运行。',
    hints: ['盘片第 0 块是引导记录，真的电脑用它帮忙找到系统（拓展）。这里直接找内核：它分成 4 块，连着放，先把盘片转到「内核 1/4」。', `内核是按 ${hex(RIGHT.to)} 这个地址写的，放到别处就认不得自己的路。`, '每搬一块，盘片会自己转到下一块。4 块都到了，再按「跳过去运行」。'],
    takeaway: '刚开机，内存是空的。只读存储器里的引导程序先把操作系统从硬盘搬进内存，再跳过去。地址不对，或者少搬一块，机器就起不来。',
    behind: [
      { lessonId: 'O01', idea: '引导程序一步步做了什么' },
      { lessonId: 'V01', idea: '内存里的字怎样变成指令' },
      { lessonId: 'R06', idea: '往一个地址写字，屏幕就亮' },
    ],
    ends: 'watch',
  },
  {
    id: 'inspect',
    title: '拆开看',
    goal: '先猜，再看同一块数据由谁来搬更省。然后亲手给两个程序换一次寄存器，再故意漏存一个。',
    hints: ['取指、译码、执行各算一拍。总线一拍只给一个人用，撞上了控制器先走。CPU 自己搬一个字要 8 条指令，也就是 24 拍。（拍数是拓展）', '换程序时先存后取：甲的方块抽出来放进甲的格子，乙的才插得进去。', '漏存之前先猜。R5 两个程序都没有用，可以拿它比一比。'],
    takeaway: 'DMA 让控制器自己往内存里写，CPU 只下命令，偶尔等一等总线。两个程序共用一颗 CPU，切换时漏存一个寄存器，就会用上别人的值。',
    behind: [
      { lessonId: 'V02', idea: '一条指令的三拍各做什么' },
      { lessonId: 'O02', idea: '进程被打断，又怎样接着跑' },
      { lessonId: 'R03', idea: '一个字一个字搬的循环' },
    ],
    ends: 'watch',
  },
  {
    id: 'build',
    title: '自己安排',
    goal: `读硬盘、算总数、显示打字，同时来。定好谁走 DMA、谁走中断、时间片多长、存哪些寄存器，${thousands(LIMIT_BEATS)} 拍内做完。（拓展）`,
    hints: [`硬盘一次来 48 个字，键盘隔几百拍才来 1 个。哪一个值得交给 DMA？`, '中断：键一来，控制器就打断 CPU。轮询：程序轮到自己时，去问一句来了没有。键盘接口只放得下 1 个键，用轮询，就要在下一个键来之前轮到它。用中断，时间片可以放长。', '漏存一个用到的，就会算错。全部都存最稳妥，只是每次切换更贵，时间片得挑得更准。'],
    takeaway: '成块的数据交给 DMA。零星的按键用中断，时间片就不用掐得那么准；轮询也行，但要赶在下一个键之前轮到它。时间片太短，全花在切换上；太长，键盘等不及。真的操作系统不知道程序用了谁，宁可多花几拍，每个都存。',
    behind: [
      { lessonId: 'O03', idea: '时间片取多长才划算' },
      { lessonId: 'O04', idea: '下一个轮到谁' },
      { lessonId: 'O02', idea: '保存和恢复发生在哪一步' },
    ],
    ends: 'submit',
  },
];

function autoSolve(s: BootState, act: string): readonly TimedAction<BootAction>[] {
  const out: TimedAction<BootAction>[] = [];
  let now = s;
  const say = (action: BootAction, delayMs: number, caption?: string) => {
    out.push({ action, delayMs, caption });
    now = reduce(now, action);
  };
  const wait = (caption?: string) => say({ type: 'tick' }, now.busy ? SECONDS[now.busy] * 1000 : 0, caption);
  if (act === 'play') {
    say({ type: 'power' }, 900, '按下电源，CPU 从只读存储器的 0x000 取第一条指令');
    wait('内存通电检查完了，每一格都是空的');
    for (let k = 1; k <= RIGHT.first; k += 1) say({ type: 'spin', sector: k }, 700, k === RIGHT.first ? '盘片转到内核的第一块' : '转动盘片，找内核');
    say({ type: 'aim', to: RIGHT.to }, 1000, `内核要放在 ${hex(RIGHT.to)}`);
    for (let k = 1; k <= RIGHT.count; k += 1) {
      say({ type: 'pull' }, k === 1 ? 1000 : 350, `搬第 ${k} 块`);
      wait();
    }
    say({ type: 'jump' }, 700, `CPU 跳到 ${hex(RIGHT.to)}，运行内核`);
    wait('屏幕上的字是内核自己打出来的');
  } else if (act === 'inspect') {
    say({ type: 'probe', probe: 'mover' }, 600);
    say({ type: 'guess', patch: { hand: 200 } }, 700, '猜 CPU 自己搬要花 200 拍');
    say({ type: 'guess', patch: { dma: 100 } }, 900, '猜交给 DMA 要花 100 拍');
    say({ type: 'reveal' }, 900, '同一块数据，两边一起开始');
    wait(`自己搬花了 ${laneOf('poll').spent} 拍，交给 DMA 只花 ${laneOf('dma').spent} 拍`);
    say({ type: 'beat', beat: 1 }, 1800);
    say({ type: 'clash' }, 300, '这一拍两边都要用总线，控制器先走，CPU 等着');
    say({ type: 'probe', probe: 'swap' }, 2400, '再看两个程序怎样轮流用一颗 CPU');
    say({ type: 'save', reg: PC }, 1500, '甲的 PC 先存进甲的格子');
    say({ type: 'load', reg: PC }, 900, '乙的 PC 才能取回来');
    for (const reg of SWAP_REGS.slice(1, 3)) {
      say({ type: 'save', reg }, 650, '一个存走');
      say({ type: 'load', reg }, 650, '一个取回');
    }
    say({ type: 'rest' }, 700, '剩下的照做');
    say({ type: 'run' }, 1300, '以后每次切换都这样做，两个程序轮流跑');
    wait('两个答案都对');
    say({ type: 'guess', patch: { harm: 'stop' } }, 1500, '猜漏存一个会报错停下');
    say({ type: 'leave', reg: 1 as Saved }, 1200, '用胶带封住 R1，不存它');
    say({ type: 'run' }, 1000, '再跑一遍');
    wait('照常跑完，也没有报错，可是答案错了');
  } else {
    say({ type: 'plan', patch: { disk: 'dma' } }, 1000, '硬盘一来就是一大块，交给 DMA');
    say({ type: 'plan', patch: { keys: 'irq' } }, 1200, '按键零零星星，来一个打断一次');
    let said = false;
    for (const r of EVERY_REGISTER) if (!now.plan.saves.includes(r)) say({ type: 'keep', reg: r }, said ? 380 : 900, said ? undefined : '系统不知道程序用了谁，每个都存'), (said = true);
    if (now.plan.slice !== 480) say({ type: 'plan', patch: { slice: 480 } }, 900, '时间片取 480 拍');
    say({ type: 'trial' }, 900, `试跑：${DAYS} 圈的总数、48 个字、${KEY_NAMES.length} 个键`);
    wait(`都做完了，用了 ${thousands(runPlan(now.plan).beats)} 拍，没有算错，也没有丢字`);
  }
  return out;
}

const boot: AppModule<BootState, BootAction> = { acts: ACTS, view, createInitialState: restore, reduce, enter, verdict, autoSolve, serializeDraft: serialize, trace, Scene: BootScene, Panel: BootPanel };
export default boot;
