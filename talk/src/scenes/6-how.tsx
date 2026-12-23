import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { carryOver, finishChapter, hall } from '../pilot/game.ts';
import { Dissolve } from '../player/Dissolve.tsx';
import type { Segment } from '../player/types.ts';
import { BIG, EASE, LOW, Say, Typed } from './ui.tsx';

/** Small levels in each of the 25 big ones, in the order of the railway. */
const GROUPS = [3, 3, 3, 2, 4, 5, 4, 3, 2, 3, 2, 2, 3, 2, 2, 3, 4, 2, 3, 2, 3, 4, 4, 3, 2];

/** 73 loose cells draw together into 25. */
function Merge() {
  const [joined, join] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => join(true), 5200);
    return () => window.clearTimeout(t);
  }, []);
  let n = 0;
  return (
    <div className="merge">
      {GROUPS.map((size, g) => {
        const [gx, gy] = [(g % 9) * 184 + 30, Math.floor(g / 9) * 118];
        return Array.from({ length: size }, (_, k) => {
          const i = n++;
          const loose = { x: (i % 19) * 90, y: Math.floor(i / 19) * 90, width: 44, height: 44 };
          const w = 140 / size;
          return <motion.i key={i} initial={{ ...loose, opacity: 0 }} animate={joined ? { x: gx + k * w, y: gy, width: w + 0.5, height: 64, opacity: 1 } : { ...loose, opacity: 1 }} transition={{ duration: joined ? 0.9 : 0.4, ease: EASE, delay: joined ? g * 0.03 : 0.3 + i * 0.012 }} />;
        });
      })}
      <p>
        <motion.b key={String(joined)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: joined ? 0.7 : 0.6 }}>
          {joined ? '25 个大关，每关留下一样东西' : '73 个小关'}
        </motion.b>
      </p>
    </div>
  );
}

function Quote({ when, lines, note, beat, low }: { when: string; lines: string[]; note: string; beat: number; low?: boolean }) {
  let wait = 0.5;
  return (
    <div className="quote" data-low={low} key={beat}>
      <p className="quote__when">{when}，我对 AI 说</p>
      {lines.map((l) => {
        const at = wait;
        wait += l.length * 0.055 + 0.5;
        return (
          <blockquote key={l}>
            <Typed text={`「${l}」`} wait={at} />
          </blockquote>
        );
      })}
      <motion.p className="quote__note" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.7, delay: wait + 0.1 }}>
        {note}
      </motion.p>
    </div>
  );
}

const VERSIONS = ['v3', 'v4', 'v6'];
function Flip() {
  const [n, set] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => set((v) => Math.min(v + 1, VERSIONS.length)), 2300);
    set(1);
    return () => window.clearInterval(t);
  }, []);
  return VERSIONS.map((v, i) => <Dissolve key={v} src={`/img/hist-${v}.jpg`} show={n > i} />);
}

function How({ beat }: { beat: number }) {
  return (
    <>
      <Dissolve src="/img/hist-v2.jpg" show={beat >= 1 && beat <= 3} delay={beat === 1 ? 4.6 : 0} />
      {beat === 3 && <Flip />}
      <div className="veil" data-on={beat === 1 || beat === 2} />
      {/* the page complained about, over the new one that is already running behind it */}
      <Dissolve src="/img/hist-v6.jpg" show={beat === 6} seconds={beat === 7 ? 2.4 : 0.7} />
      <div className="veil veil--light" data-on={beat === 6} />

      {beat === 0 && <Say beat={0} at="big" title="我不会写代码" note="代码全部由 AI 编写；模型、画面、声音都由程序生成，没有下载素材" />}
      {beat === 1 && <Quote beat={1} when="12 月 9 日傍晚" lines={['让复杂难懂的基础知识与其应用能有一个形象化、交互感强的展示。', '你先给出计划，我批准后……进行开发。']} note="先把想要什么说清楚，看过计划再让它动手。当天就有了第一版" />}
      {beat === 2 && <Quote beat={2} when="同一天晚上" lines={['其他同步变化的区块却看不到。', '自动通关播放速度太快，人肉眼看不清过程。']} note="我说不出是哪行代码的问题，只说我看到了什么。它听得懂" />}
      {beat === 3 && <Say beat={3} title="三天，从平面的网页长成立体的机器" note="12 月 10 日到 12 日，每一关我都自己玩过" />}
      {beat === 4 && (
        <>
          <Quote beat={4} when="12 月 22 日" lines={['此外，还可以考虑把部分关卡合并，让单个关卡更丰富连贯，关卡与关卡间的连续性也值得优化。']} note="" />
          <Merge />
        </>
      )}
      {beat === 5 && <Say beat={5} title="这一关做出来的东西，真的带去下一关" note="它被拿起来，穿过换场，放到下一张桌上" />}
      {beat === 6 && <Quote low beat={6} when="12 月 23 日凌晨" lines={['首页（现在的仍然不够惊艳、精妙绝伦、震撼）。']} note="" />}
      {beat === 7 && <Say beat={7} title="于是，有了你们刚才看到的开场" wait={1.8} />}
    </>
  );
}

export const how: Segment = {
  id: 'how',
  title: '小白怎么做',
  seconds: 120,
  beats: 8,
  game: (b) => (b >= 6 ? 'full' : b === 5 ? 'raised' : 'hidden'),
  pixel: (b) => (b === 0 ? BIG : [3, 5, 7].includes(b) ? LOW : { x: 112, y: b === 6 ? 806 : 176, size: 30 }),
  driver: {
    // the keepsake of beat 5 is earned unseen while the story before it is told
    async restore(b, p, s) {
      if (b >= 6) return hall(p, s);
      await finishChapter(p, s);
      if (b === 5) {
        await p.sleep(2600, s);
        await carryOver(p, s);
      }
    },
  },
  View: How,
};
