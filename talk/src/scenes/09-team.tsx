import { motion } from 'motion/react';
import type { Segment } from '../player/types.ts';
import { Appear, EASE, Heading, Kicker } from './ui.tsx';

const FLOW = [
  ['我', '提需求，定方案，最后验收', 'var(--gold)'],
  ['总指挥 Claude', '拆任务、写验收标准，我同意后才开工', 'var(--cyan)'],
  ['并行开发', '每个 AI 一个隔离的工作区，只改自己负责的目录', 'var(--violet)'],
  ['检查与审查', '测试全过以后，再请另一个 AI 只看代码挑错', 'var(--green)'],
  ['合入发布', '合入主分支，发布到公网的新目录', 'var(--w-cpu)'],
] as const;
const STEP = 0.32;

/* This talk page itself, first version, 2026-12-15 (branch talk/interactive, merged as 27784cd). */
const CASE = [
  ['需求', '用一个网页代替 PPT，演示直接嵌入真游戏'],
  ['方案', '11 段、两段真机演示、9 条验收标准，我确认后开工'],
  ['第一版', '两种屏幕尺寸各自动走一遍，26 项检查全部通过'],
  ['终审', 'Sol（GPT）两轮审查，找出 3 个会打断现场演示的问题'],
  ['合入', '逐个修好、复审通过，才合入 main'],
] as const;

/* The three problems the final review blocked (fixed in c1f7150 and d697151). */
const CAUGHT = ['我接管游戏以后，自动脚本还在继续点', '重放演示二时，上次手改的代码又回来了', '接管以后，游戏自带的演示还在继续播'];

const ROWS = [
  ['12/9', 'v2', 'Gemini 分波并行', 39],
  ['12/10–11', 'v3–v4', 'Claude 统筹，按世界并行', 140],
  ['12/12', 'v5–v6', 'GPT，3～5 个工作区', 28],
  ['12/12', 'v6.1–6.2', 'Claude 打磨，独立审查', 10],
] as const;

function Team({ beat }: { beat: number }) {
  return (
    <div className="team">
      <Kicker>09　分工</Kicker>
      <Heading text="这个项目是我和几个 AI 一起做的" size={72} />
      <div className="flow">
        <motion.span className="flow__line" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: FLOW.length * STEP, ease: 'linear', delay: 0.6 }} />
        {FLOW.map(([k, v, c], i) => (
          <motion.div
            key={k}
            className="flow__step"
            style={{ ['--c' as string]: c }}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: EASE, delay: 0.6 + i * STEP }}
          >
            <i />
            <b>{k}</b>
            <span>{v}</span>
          </motion.div>
        ))}
      </div>
      <div className="team__case">
        <Appear show from="none" delay={0.6 + FLOW.length * STEP}>
          <h3>
            例子：这个汇报页的第一版<span>12 月 15 日提出，当天合入</span>
          </h3>
        </Appear>
        <ol>
          {CASE.map(([k, v], i) => (
            <Appear key={k} show from="left" delay={0.9 + FLOW.length * STEP + i * 0.2}>
              <li data-hit={k === '终审' && beat >= 1}>
                <b>{k}</b>
                <span>{v}</span>
                {k === '终审' && (
                  <motion.ul
                    className="team__caught"
                    initial={false}
                    animate={beat >= 1 ? { height: 'auto', opacity: 1 } : { height: 0, opacity: 0 }}
                    transition={{ duration: 0.6, ease: EASE }}
                  >
                    {CAUGHT.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </motion.ul>
                )}
              </li>
            </Appear>
          ))}
        </ol>
      </div>
      <Appear show={beat >= 2} from="right" className="team__side">
        <h3>谁写了什么（按提交记录）</h3>
        <div className="table">
          {ROWS.map((r) => (
            <div key={r[1]} className="tr">
              <span>{r[0]}</span>
              <span>{r[1]}</span>
              <span>{r[2]}</span>
              <span className="mono gold">{r[3]}</span>
            </div>
          ))}
        </div>
        <p>AI 之间不共享记忆，交接全靠仓库里的文档和提交记录。文档里写的每个数字，都要能用日志或命令再核对一遍。</p>
      </Appear>
    </div>
  );
}

export const team: Segment = { id: 'team', title: '分工', seconds: 50, beats: 3, game: 'hidden', View: Team };
