import { motion } from 'motion/react';
import type { Segment } from '../player/types.ts';
import { Appear, EASE, Heading, Kicker, Odometer } from './ui.tsx';

/* Numbers: docs/HANDOFF.md (750 unit, 147 browser), docs/archive/HANDOFF_HISTORY.md (90-page axe), README (456 KB). */
const NUMS = [
  { n: '750', unit: '', label: '单元测试', note: '引擎对照课本例题，每关的参考解和演示都要过判题' },
  { n: '147', unit: '', label: '浏览器测试', note: '每一关真实打开：三维画面出现，没有报错，页面不溢出' },
  { n: '90', unit: '', label: '个页面无障碍扫描', note: '所有关卡和沙盒，违规数为 0' },
  { n: '456', unit: 'KB', label: '首屏脚本', note: '压缩后的大小，八个世界打开时才加载' },
];

const GATES = ['文档与依赖检查', '单元测试', '构建', '浏览器测试'];
const STEP = 0.7; // seconds the commit spends at each gate

function Quality({ beat }: { beat: number }) {
  return (
    <div className="quality">
      <Kicker>07　质量</Kicker>
      <Heading text="每次合入主分支前，都要过四道检查" size={72} />
      <div className="quality__nums">
        {NUMS.map((x, i) => (
          <Appear key={x.label} show from="up" delay={0.5 + i * 0.12} className="quality__num">
            <b>
              <Odometer value={x.n} show delay={0.6 + i * 0.12} />
              {x.unit && <small>{x.unit}</small>}
            </b>
            <h3>{x.label}</h3>
            <p>{x.note}</p>
          </Appear>
        ))}
      </div>
      <Appear show={beat >= 1} className="gates">
        <span className="gates__in">一次提交</span>
        <div className="gates__track">
          <motion.span className="gates__flow" initial={{ scaleX: 0 }} animate={{ scaleX: beat >= 1 ? 1 : 0 }} transition={{ duration: GATES.length * STEP, ease: 'linear', delay: 0.4 }} />
          {GATES.map((g, i) => (
            <motion.span
              key={g}
              className="gates__gate"
              initial={false}
              animate={beat >= 1 ? { borderColor: 'rgba(110,240,166,0.9)', color: '#e9eef5', backgroundColor: 'rgba(110,240,166,0.1)' } : {}}
              transition={{ duration: 0.3, delay: beat >= 1 ? 0.4 + (i + 0.8) * STEP : 0 }}
            >
              <motion.i initial={{ scale: 0 }} animate={{ scale: beat >= 1 ? [0, 1.5, 1] : 0 }} transition={{ duration: 0.4, delay: beat >= 1 ? 0.4 + (i + 0.8) * STEP : 0 }} />
              {g}
            </motion.span>
          ))}
          {beat >= 1 && (
            <motion.b
              className="gates__token"
              initial={{ left: '0%', opacity: 0 }}
              animate={{ left: ['0%', '100%'], opacity: [0, 1, 1, 1] }}
              transition={{ duration: GATES.length * STEP, ease: 'linear', delay: 0.4 }}
            />
          )}
        </div>
        <span className="gates__out">合入 main</span>
      </Appear>
      <Appear show={beat >= 1} delay={0.4 + GATES.length * STEP} from="none" className="gates__rule">
        任何一道没通过，这次提交就不能合入
      </Appear>
      <div className="quality__cards">
        <Appear show={beat >= 2} from="left" className="qcard qcard--catch">
          <span className="qcard__label">一次真实的拦截　v6.1</span>
          <p>
            上线前的独立审查发现：关卡里一条很长的指令提示不会换行，在 <b className="mono">312</b> 像素宽的面板里横向撑出去。
          </p>
          <p className="qcard__fix">
            改成自动断行并补了测试，修好之后才合入
            <span className="mono">095ad6c</span>
          </p>
        </Appear>
        <Appear show={beat >= 2} from="right" delay={0.2} className="qcard">
          <span className="qcard__label">发布</span>
          <p>每次发布到一个新目录，上一版原样保留；回滚在第一次部署时试过一次。</p>
          <p>发布后在公网上走一遍：新手引导、迷宫、D01 通关、刷新后恢复进度。</p>
        </Appear>
      </div>
    </div>
  );
}

export const quality: Segment = { id: 'quality', title: '质量', seconds: 40, beats: 3, game: 'hidden', View: Quality };
