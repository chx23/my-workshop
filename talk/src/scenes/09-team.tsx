import { motion } from 'motion/react';
import type { Segment } from '../player/types.ts';
import { Appear, EASE, Heading, Kicker } from './ui.tsx';

const FLOW = [
  ['我', '提需求、拍板、验收结果', 'var(--gold)'],
  ['总指挥 AI', '理需求、拆模块、写方案和验收标准，等我批准再开工', 'var(--cyan)'],
  ['并行开发', '每条轨道一个隔离的工作区，只能改自己负责的目录', 'var(--violet)'],
  ['门禁与独立审查', '测试全过；再开一个干净上下文的审查代理，只看代码挑错', 'var(--green)'],
  ['合入与发布', '合入主分支，发布到公网新目录', 'var(--w-cpu)'],
];
const ROWS = [
  ['12/9', 'v2', 'Antigravity（Gemini），分波并行', 39],
  ['12/10–11', 'v3–v4', 'Claude 统筹，子代理按世界并行', 140],
  ['12/12', 'v5–v6', 'Codex（GPT），3～5 个工作区', 28],
  ['12/12', 'v6.1–6.2', 'Claude 打磨，独立审查把关', 10],
] as const;

function Team({ beat }: { beat: number }) {
  return (
    <div className="team">
      <Kicker>09 · AI 团队</Kicker>
      <Heading text="我拍板，AI 执行，测试把关" size={72} />
      <div className="flow">
        {FLOW.map(([k, v, c], i) => (
          <motion.div
            key={k}
            className="flow__step"
            style={{ ['--c' as string]: c }}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: EASE, delay: 0.7 + i * 0.35 }}
          >
            <i />
            <b>{k}</b>
            <span>{v}</span>
          </motion.div>
        ))}
        <motion.span className="flow__line" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1.9, ease: 'linear', delay: 0.7 }} />
      </div>
      <div className="team__bottom">
        <div className="team__table">
          <Appear show={beat >= 1} from="none">
            <h3>谁写了什么（按提交记录）</h3>
          </Appear>
          <div className="table">
            <>
              <Appear show={beat >= 1} from="none" delay={0.1} className="tr">
                <span>日期</span>
                <span>版本</span>
                <span>主要执行者</span>
                <span>提交</span>
              </Appear>
            </>
            <>
              {ROWS.map((r, i) => (
                <Appear key={r[1]} show={beat >= 1} from="left" delay={0.25 + i * 0.18} className="tr">
                  <span>{r[0]}</span>
                  <span>{r[1]}</span>
                  <span>{r[2]}</span>
                  <span className="mono gold">{r[3]}</span>
                </Appear>
              ))}
            </>
          </div>
        </div>
        <Appear show={beat >= 2} from="right" className="team__card">
          <h3>不同 AI 之间，靠文档和 git 交接</h3>
          <p>
            规则书 <code>AGENTS.md</code>、交接文档 <code>HANDOFF</code>（≤ 35 行）、看板 <code>BOARD</code>。
          </p>
          <p className="gold">每个数字都要有日志或能重跑的命令，否则视为未验证。</p>
        </Appear>
      </div>
    </div>
  );
}

export const team: Segment = { id: 'team', title: 'AI 团队协作', seconds: 50, beats: 3, game: 'hidden', View: Team };
