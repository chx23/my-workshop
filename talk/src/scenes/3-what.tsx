import { ride } from '../pilot/game.ts';
import type { Segment } from '../player/types.ts';
import { LOW, Say, SIDE } from './ui.tsx';

const WORDS = [
  ['二十五关，\n排成一条铁路', '从一个比特发车，一直开到计算理论'],
  ['每一站都能\n下车去玩', '做完一关，会得到一样东西，带去下一站'],
  ['CPU 怎样同时照顾几个程序？', '去转一转这台大钟，看它把一秒钟分给谁'],
  ['机器怎样接着往下写一句话？', '先把每个词变成一颗珠子，意思相近的站在一起'],
  ['学完了，还能拿去用', '在一块硬盘里找一个人。像这样的应用有七个，下面请大家一起玩一个'],
];
const PLACE = ['#/atlas', '#/atlas', '#/w/os/O03', '#/w/ai/N05', '#/app/disk'];

export const what: Segment = {
  id: 'what',
  title: '游戏是什么',
  seconds: 70,
  beats: WORDS.length,
  // on the map the words stand in the dark beside the table
  game: (b) => (b < 2 ? 'full' : 'raised'),
  pixel: (b) => (b < 2 ? SIDE : LOW),
  driver: {
    async restore(b, p, s) {
      await p.go(PLACE[b], s);
      if (b === 1) await ride(p, s, 7);
    },
    async run(b, p, s) {
      if (b === 1) return ride(p, s, 7);
      await p.go(PLACE[b], s);
    },
  },
  View: ({ beat }) => (
    <>
      {beat < 2 && <div className="aside" aria-hidden />}
      <Say beat={beat} at={beat < 2 ? 'side' : 'low'} title={WORDS[beat][0]} note={WORDS[beat][1]} />
    </>
  ),
};
