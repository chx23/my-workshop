import { motion } from 'motion/react';
import type { Segment } from '../player/types.ts';
import { Appear, EASE, Heading, Kicker } from './ui.tsx';

const PARTS = [
  ['引擎', '纯 TypeScript，可单测', 'var(--gold)'],
  ['关卡', '判题与演示脚本', 'var(--cyan)'],
  ['界面', '二维操作面板', 'var(--violet)'],
  ['场景', '三维舞台', 'var(--green)'],
];
const WORLD_COLORS = ['bits', 'logic', 'cpu', 'compiler', 'os', 'algo', 'ai', 'theory'];
const ENGINES = [
  'CS-RISC-16 指令集、汇编器、周期级 CPU、五级流水线与缓存',
  'Mini-C 编译器：词法 → 语法树 → 汇编',
  '门级电路仿真：从门到全加器、ALU、8 位 CPU',
  '进程调度、死锁与哲学家就餐',
  '搜索、排序、递归调用栈、链表、哈希与树',
  '神经网络，一直到能生成文字的迷你 GPT',
  '图灵机',
];

function Architecture({ beat }: { beat: number }) {
  return (
    <div className="arch">
      <Kicker>06 · 技术架构</Kicker>
      <Heading text="全部在浏览器里运行" size={72} />
      <div className="arch__tower">
        <Appear show={beat >= 2} from="down" delay={0.1} className="arch__worlds">
          <p className="arch__label">每个世界（共 8 个）由四块组成</p>
          <div className="arch__chips">
            {WORLD_COLORS.map((w, i) => (
              <motion.div
                key={w}
                className="arch__chip"
                style={{ ['--c' as string]: `var(--w-${w})` }}
                initial={{ opacity: 0, y: -40 }}
                animate={beat >= 2 ? { opacity: 1, y: 0 } : { opacity: 0, y: -40 }}
                transition={{ duration: 0.6, ease: EASE, delay: beat >= 2 ? 0.25 + i * 0.07 : 0 }}
              >
                {PARTS.map(([, , c]) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </motion.div>
            ))}
          </div>
          <div className="arch__legend">
            {PARTS.map(([k, v, c]) => (
              <span key={k} style={{ ['--c' as string]: c }}>
                <b>{k}</b>
                {v}
              </span>
            ))}
          </div>
        </Appear>
        <Appear show={beat >= 1} from="down" delay={0.1} className="arch__layer">
          <b>平台层</b>
          <span>路由 · 存档 · 界面套件 · 三维舞台 · 演示驱动 · 新手引导</span>
        </Appear>
        <Appear show from="down" delay={0.9} className="arch__layer arch__layer--base">
          <b>浏览器</b>
          <span>没有后端：编译、运行、判题都在本地完成</span>
        </Appear>
      </div>
      <div className="arch__side">
        <Appear show={beat >= 3} from="right">
          <h3>自己写的引擎</h3>
        </Appear>
        <ul>
          {ENGINES.map((e, i) => (
            <Appear key={e} show={beat >= 3} from="right" delay={0.15 + i * 0.1}>
              <li>{e}</li>
            </Appear>
          ))}
        </ul>
        <Appear show={beat >= 3} delay={1.1} className="arch__note">
          <p>引擎不依赖界面，世界之间互不引用，合入前由检查脚本把关。</p>
          <p className="mono">≈ 7.1 万行 TypeScript · 465 个文件</p>
          <p className="faint">React 19 · TypeScript · three.js · Vite · Playwright</p>
        </Appear>
      </div>
    </div>
  );
}

export const architecture: Segment = { id: 'arch', title: '技术架构', seconds: 40, beats: 4, game: 'hidden', View: Architecture };
