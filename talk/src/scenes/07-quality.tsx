import { motion } from 'motion/react';
import type { Segment } from '../player/types.ts';
import { Appear, Count, EASE, Heading, Kicker } from './ui.tsx';

const NUMBERS = [
  { n: 750, suffix: '', label: '单元测试', note: '引擎对照课本例题；每关的参考解和演示都要通过判题' },
  { n: 147, suffix: '', label: '浏览器测试', note: '每一关真实启动：三维画面出现、零报错、页面不溢出' },
  { n: 90, suffix: '', label: '页无障碍检查', note: '所有关卡和沙盒做自动无障碍扫描，零违规' },
  { n: 456, suffix: ' KB', label: '首屏脚本', note: '压缩后的首屏 JS；八个世界按需加载' },
];
const GATES = ['文档与依赖检查', '单元测试', '构建', '浏览器测试'];

function Quality({ beat }: { beat: number }) {
  return (
    <div className="quality">
      <Kicker>07 · 质量</Kicker>
      <Heading text="没测过的，不算做完" size={72} />
      <div className="quality__nums">
        {NUMBERS.map((x, i) => (
          <Appear key={x.label} show from="up" delay={0.5 + i * 0.12} className="quality__num">
            <b>
              <Count to={x.n} show delay={0.6 + i * 0.12} />
              {x.suffix && <small>{x.suffix}</small>}
            </b>
            <h3>{x.label}</h3>
            <p>{x.note}</p>
          </Appear>
        ))}
      </div>
      <Appear show={beat >= 1} className="gates">
        <span className="gates__head">四道门禁</span>
        <div className="gates__track">
          {GATES.map((g, i) => (
            <motion.div
              key={g}
              className="gates__gate"
              initial={false}
              animate={
                beat >= 1 ? { borderColor: 'rgba(110,240,166,0.85)', color: 'var(--ink)' } : { borderColor: 'rgba(181,196,213,0.15)', color: 'var(--ink-3)' }
              }
              transition={{ duration: 0.4, delay: beat >= 1 ? 0.5 + i * 0.55 : 0 }}
            >
              <motion.i
                initial={false}
                animate={{ scale: beat >= 1 ? [0, 1.4, 1] : 0 }}
                transition={{ duration: 0.45, delay: beat >= 1 ? 0.55 + i * 0.55 : 0 }}
              />
              {g}
            </motion.div>
          ))}
          <motion.span
            className="gates__flow"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: beat >= 1 ? 1 : 0 }}
            transition={{ duration: 2.2, ease: 'linear', delay: 0.4 }}
          />
        </div>
        <span className="gates__rule">任何一道不过，就不合入主分支</span>
      </Appear>
      <div className="quality__rows">
        <Appear show={beat >= 2} from="left">
          <b>公网部署</b>
          <span>每次发布进新目录，保留上一版；坏版本回滚在首次部署时实测过</span>
        </Appear>
        <Appear show={beat >= 2} from="left" delay={0.2}>
          <b>发布后复验</b>
          <span>在公网上走完新手引导、迷宫、D01 通关、刷新恢复进度</span>
        </Appear>
      </div>
    </div>
  );
}

export const quality: Segment = { id: 'quality', title: '质量保证', seconds: 40, beats: 3, game: 'hidden', View: Quality };
