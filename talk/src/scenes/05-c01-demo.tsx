import { freshC01, playTo, restoreTo, submit } from '../pilot/game.ts';
import type { Focus, Segment } from '../player/types.ts';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useStory } from '../player/story.ts';
import { NEXT_CARD } from './04-worlds.tsx';
import { Caption, EASE, type CaptionText } from './ui.tsx';

const CAPTIONS: CaptionText[] = [
  { kicker: '演示二　C01 表达式与语法树', title: '任务：第二个表达式要输出 (a + b) × c − a % 3', note: '每一关都是这样：读任务，动手改，交给判题' },
  { kicker: '编译', tag: 'Ch5 程序设计语言', title: '源码切成单词，长成语法树，再变成汇编', note: '加号在树顶、乘号在下面，所以先算 b × c 再加 a' },
  { kicker: '改一行', title: '加上括号以后，树根变成了减号', note: '左边是 (a + b) × c，右边是 a % 3' },
  { kicker: '点树上的节点', title: '对应的源码、单词和指令一起亮起', note: 'CPU 没有取余指令，编译器用 DIV、MUL、SUB 三条拼出 %' },
  { kicker: '运行', title: '在项目自己写的 CPU 模拟器上运行', note: '输入 7、3、4：第一个输出 19，第二个输出 39' },
  { kicker: '提交判题', title: '4 组测试全部通过', note: '看演示过关只记作检查点，自己写出来才算独立挑战' },
];

/** Shown on the last beat until the game reports a pass. */
const GRADING: CaptionText = { kicker: '提交判题', title: '交给判题，用 4 组输入核对', note: '把 4 组输入各跑一遍，再比对输出' };

const PILLARS = [
  ['动手', '三维场景和面板都能直接操作'],
  ['判题', '用多组输入跑一遍再比对结果'],
  ['提示', '分三级，从方向一直到接近答案'],
  ['计分', '独立完成和看演示分开记录'],
  ['出处', '73 个检查点都标了课件页码'],
];

const BAND = { left: 160, top: 904, width: 1600 };

/** Arriving from the worlds page: the compiler card's picture grows into the live game, then gives way to it. */
function Handover() {
  return (
    <motion.img
      className="handover-card"
      src="/img/C01.jpg"
      alt=""
      initial={{ left: NEXT_CARD.x, top: NEXT_CARD.y, width: NEXT_CARD.w, height: NEXT_CARD.h, opacity: 1 }}
      animate={{ left: 160, top: 0, width: 1600, height: 900, opacity: [1, 1, 0] }}
      transition={{ duration: 0.6, ease: [0.65, 0, 0.35, 1], opacity: { duration: 1.9, times: [0, 0.75, 1] } }}
    />
  );
}

function C01Demo({ beat }: { beat: number }) {
  const { from, ready } = useStory();
  // The last beat plays two moments from one click: the pass (once the game has really graded it), then how every lesson works.
  const [passed, setPassed] = useState(false);
  const [lesson, setLesson] = useState(false);
  // A pass belongs to one drive: stepping away, taking over or handing back (which re-grades) clears it.
  if ((beat !== 5 || !ready) && (passed || lesson)) {
    setPassed(false);
    setLesson(false);
  }
  if (beat === 5 && ready && !passed) setPassed(true);
  useEffect(() => {
    if (!passed) return;
    const t = window.setTimeout(() => setLesson(true), 3200);
    return () => window.clearTimeout(t);
  }, [passed]);
  const text = beat === 5 && !passed ? GRADING : CAPTIONS[beat];
  return (
    <>
    {from === 'worlds' && beat === 0 && <Handover />}
    <AnimatePresence mode="wait">
      {lesson ? (
        <motion.div
          key="pillars"
          className="pillars"
          style={BAND}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: EASE }}
        >
          {PILLARS.map(([k, v], i) => (
            <motion.div
              key={k}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE, delay: 0.15 + i * 0.12 }}
            >
              <b>{k}</b>
              <span>{v}</span>
            </motion.div>
          ))}
        </motion.div>
      ) : (
        <motion.div key="caption" exit={{ opacity: 0, transition: { duration: 0.25 } }}>
          <Caption band beat={beat} text={text} style={BAND} />
        </motion.div>
      )}
    </AnimatePresence>
    </>
  );
}

export const c01Demo: Segment = {
  id: 'c01',
  title: '演示：改代码看语法树',
  seconds: 100,
  beats: CAPTIONS.length,
  game: 'stage',
  driver: {
    async restore(b, p, s) {
      if (b === 0) return freshC01(p, s);
      await restoreTo(p, s, Math.min(b, 4) - 1);
      if (b === 5) await submit(p, s, false);
    },
    async run(b, p, s) {
      if (b === 5) return submit(p, s, true);
      await playTo(p, s, b - 1);
    },
  },
  // Game pixels: task text, the tree, the edited line, the run result, the pass card. The node-click beat stays wide.
  focus: (b) =>
    [
      { rect: [1268, 200, 320, 380], max: 1.8 },
      { rect: [610, 230, 620, 500], max: 1.6 },
      { sel: '[data-testid=compiler-editor]', pad: 18, max: 2 },
      null,
      { rect: [13, 712, 580, 178], max: 2 },
      { rect: [1150, 120, 450, 560], max: 1.6 },
    ][b] as Focus | null,
  View: C01Demo,
};
