import { motion } from 'motion/react';
import { demoAt, demoSays, ride, startDemo } from '../pilot/game.ts';
import { useGame } from '../player/story.ts';
import type { Segment } from '../player/types.ts';
import { EASE, LOW, Say, SIDE } from './ui.tsx';

const CLOCK = '#/w/os/O03';
/** Beats: the railway, riding it, the clock; why it is all in three dimensions (a question, then three answers); the clock's own demonstration; an application. */
const [RIDE, ROOM, ASK, DEMO, USE] = [1, 2, 3, 7, 8];
const PLACE = (b: number) => (b <= RIDE ? '#/atlas' : b < USE ? CLOCK : '#/app/disk');

const WORDS: Readonly<Record<number, readonly [string, string]>> = {
  0: ['二十五关，\n排成一条铁路', '从一个比特发车，一直开到计算理论'],
  1: ['每一站都能\n下车去玩', '做完一关，会得到一样东西，带去下一站'],
  2: ['CPU 怎样同时照顾几个程序？', '去转一转这台大钟，看它把一秒钟分给谁'],
  3: ['为什么要\n做成三维？', '平面的图，只能看着'],
  4: ['看得见', '比特、内存、进程，平时谁也没见过。在这里，它们有了位置、大小和动作'],
  5: ['动得了手', '拨开关、插导线、拉杠杆。手一动，后果马上出现在眼前'],
  6: ['走得进去', '计算机本来就是一层套一层。有了深度，就能一层一层走进去'],
  8: ['学完了，还能拿去用', '在一块硬盘里找一个人。像这样的应用有七个，下面请大家一起玩一个'],
};

/** What is on the sides of the cube: a byte as eight switches, a bench of gates, the clock. */
const SIDES = ['D01', 'L04', 'O03', 'R07'];
const EDGE = 640;

/** A flat picture, until it turns: then it was one side of a solid thing all along. The last answer goes in through it. */
function Cube({ beat }: { beat: number }) {
  const n = Math.max(0, Math.min(2, beat - ASK - 1));
  const [flat, into] = [beat === ASK, beat >= DEMO];
  return (
    <motion.div className="cube" initial={{ opacity: 0 }} animate={{ opacity: into ? 0 : 1 }} transition={{ duration: 0.5, delay: into ? 0.55 : 0.2 }} data-testid="cube">
      <motion.div
        className="cube__body"
        initial={false}
        animate={{ rotateX: flat || into ? 0 : -14, rotateY: -90 * n - (flat || into ? 0 : 33), scale: into ? 3.8 : flat ? 1.06 : 0.98, x: into ? -370 : 0, y: into ? 70 : 0, z: -EDGE / 2 }}
        transition={{ duration: into ? 1.05 : 1.25, ease: into ? [0.6, 0, 0.8, 0.4] : EASE }}
      >
        {SIDES.map((id, i) => (
          <div key={id} className="cube__side" data-on={i === n} style={{ transform: `rotateY(${i * 90}deg) translateZ(${EDGE / 2}px)` }}>
            <img src={`/room/${id}.jpg`} alt="" />
          </div>
        ))}
        <div className="cube__side cube__lid" style={{ transform: `rotateX(90deg) translateZ(${EDGE / 2}px)` }} />
      </motion.div>
    </motion.div>
  );
}

/** The game shows itself how it is played: its own words as subtitles, its own progress as the bar of a film. */
function Demo() {
  const says = useGame(demoSays, '');
  const at = useGame(demoAt, 0);
  return (
    <>
      <Say beat={DEMO} title="每一关都能自动演示，像看科普视频" note={<span data-testid="demo-says">{says || '先看懂，再自己动手'}</span>} wait={0.7} />
      <motion.div className="reel" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }} aria-hidden>
        <i style={{ transform: `scaleX(${at / 100})` }} />
      </motion.div>
    </>
  );
}

export const what: Segment = {
  id: 'what',
  title: '游戏是什么',
  seconds: 100,
  beats: USE + 1,
  // on the map the words stand in the dark beside the table
  game: (b) => (b <= RIDE ? 'full' : b >= ASK && b < DEMO ? 'hidden' : 'raised'),
  pixel: (b) => (b <= RIDE || (b >= ASK && b < DEMO) ? SIDE : LOW),
  driver: {
    async restore(b, p, s) {
      await p.go(PLACE(b), s);
      if (b === RIDE) await ride(p, s, 7);
      if (b === DEMO) await startDemo(p, s);
    },
    async run(b, p, s) {
      if (b === RIDE) return ride(p, s, 7);
      if (b === DEMO) return startDemo(p, s);
      if (b === ROOM || b === USE) await p.go(PLACE(b), s);
    },
  },
  View: ({ beat }) => (
    <>
      {beat <= RIDE && <div className="aside" aria-hidden />}
      {beat >= ASK && beat <= DEMO && <Cube beat={beat} />}
      {beat === DEMO ? <Demo /> : <Say beat={beat} at={beat <= RIDE || (beat >= ASK && beat < DEMO) ? 'side' : 'low'} title={WORDS[beat][0]} note={WORDS[beat][1]} />}
    </>
  ),
};
