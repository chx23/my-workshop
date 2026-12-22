import { useState } from 'react';
import type { MazeFrame, Direction } from '../../worlds/registry.ts';
import { PixelCoordinates } from '../ui/PixelCoordinates.tsx';
import { Button } from '../ui/kit.tsx';
import { arrows, coordinate, methods, distance, type Strategy, type Machine, type Snapshot } from './search.ts';
import { hex, type Probe } from './Interior.tsx';
import { routes, titles, type Replay, type Session } from './session.ts';
import { chapterByStep } from '../chapters.ts';
import { warmLesson } from '../catalog.ts';
import { lessonRoute, navigate } from '../router.ts';

const headings = ['发光迷宫', '颜色从哪来？', '一格像素的地址', '写入的三个节拍', '这一行点亮了它', '再算一次地址'];
const topics = [
  '第 8 次作业　迷宫搜索',
  '第 1 章　像素与颜色',
  '第 2 章　内存映射 I/O',
  '第 2 章　机器周期',
  '第 5 章　编译与语法树',
  '第 1 章　门电路与进位',
];
function Mini({ frame, colors, back, focus }: { frame: MazeFrame; colors: readonly string[]; back: () => void; focus: number }) {
  return (
    <button className="mini" onClick={back}>
      <svg viewBox="0 0 16 16" aria-hidden>
        {Array.from(frame.pixels, (v, i) => (
          <rect
            key={i}
            x={i % 16}
            y={i >> 4}
            width=".95"
            height=".95"
            stroke={i === focus ? 'white' : 'none'}
            strokeWidth=".15"
            fill={colors[v]}
          />
        ))}
      </svg>
      返回游戏
    </button>
  );
}
function Algorithm({
  snapshot,
  replay,
  onSearch,
  onStep,
  onRun,
  cancel,
}: Pick<Props, 'snapshot' | 'replay' | 'onSearch' | 'onStep' | 'onRun' | 'cancel'>) {
  const [method, change] = useState<Strategy>('bfs');
  const selected = replay?.strategy ?? method;
  return (
    <div className="search-lab">
      <label>
        搜索方式{' '}
        <select
          aria-label="搜索方式"
          value={selected}
          onChange={(e) => {
            cancel();
            change(e.target.value as Strategy);
          }}
        >
          {Object.entries(methods).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <p>
        {selected === 'bfs'
          ? '按左、下、右、上发现新格，先进先出。'
          : selected === 'greedy'
            ? '仅比较到出口的距离 h，同分时后进先出。'
            : '按已走步数 g 与剩余估计 h 之和排序。'}
      </p>
      <div className="row">
        <Button size="sm" onClick={() => (replay ? onStep() : onSearch(method, false))} disabled={!!replay?.running}>
          逐步搜索
        </Button>
        <Button size="sm" onClick={() => (replay ? onRun() : onSearch(method, true))}>
          {replay?.running ? '暂停' : '自动寻路'}
        </Button>
        {replay && (
          <Button size="sm" onClick={cancel}>
            结束搜索
          </Button>
        )}
      </div>
      {snapshot && replay && (
        <div className="frontier" aria-live="polite">
          <div>
            已发现 {snapshot.discovered.length} 格　展开 {snapshot.expanded.length} 格
            {!snapshot.found && <small>　金色数字表示当前队列顺序</small>}
          </div>
          <div className="queue">
            {snapshot.found ? '路径' : '候选'}　{snapshot.active.path.map((d) => arrows[d]).join(' ') || '起点'}
          </div>
          <div className="queue">
            {selected === 'bfs' ? '队列' : '候选队列'}　
            {snapshot.queue
              .map((n) => coordinate(n.cell) + (selected === 'bfs' ? '' : ' ' + (distance(n.cell) + (selected === 'astar' ? n.path.length : 0))))
              .join('  ') || '空'}
          </div>
          <details>
            <summary>查看发现顺序</summary>
            {snapshot.discovered.map(coordinate).join('　')}
          </details>
        </div>
      )}
    </div>
  );
}
type Props = {
  machine: Machine;
  session: Session;
  depth: number;
  phase: number;
  probe?: Probe;
  carry: number;
  example: boolean;
  snapshot?: Snapshot;
  replay: Replay | null;
  move: (d: Direction) => void;
  choose: (i: number) => void;
  pick: (i: number) => void;
  step: () => void;
  go: (d: number) => void;
  reset: () => void;
  onSearch: (m: Strategy, run: boolean) => void;
  onStep: () => void;
  onRun: () => void;
  cancel: () => void;
  toggle: () => void;
  swap: () => void;
  restore?: () => void;
};
export function Readout(props: Props) {
  const { machine, session, depth, phase, carry, example, probe, move, choose, pick, step, go, reset, toggle, swap, restore } = props;
  const { focus, frame } = session;
  const write = frame.last[focus],
    current = write?.phases[phase],
    id = routes[depth];
  const index = frame.pixels[focus];
  const rgb = machine.palette[index]
    .slice(1)
    .match(/../g)!
    .map((p) => parseInt(p, 16));
  const trace = write?.add;
  return (
    <section key={depth} className="readout" aria-labelledby="depth-title">
      {depth > 0 && <Mini frame={frame} colors={machine.palette} focus={focus} back={() => go(0)} />}
      <p className="course-tag">{topics[depth]}</p>
      <h1 id="depth-title">{headings[depth]}</h1>
      {depth === 0 && (
        <>
          <p>推动摇杆，或用方向键、WASD 走到右上方的绿环。点一下屏幕，就能追踪像素的来历。</p>
          <div className="status-line" role="status" data-testid="maze-position">
            {frame.cell === 15 ? '抵达出口' : frame.blocked ? '撞墙了，换个方向' : '当前位置'}　{coordinate(frame.cell)}　{session.steps} 步
          </div>
          <div className="row controls-pad">
            {(['left', 'up', 'down', 'right'] as const).map((d) => (
              <button
                key={d}
                data-silent
                aria-label={'向' + { left: '左', right: '右', down: '下', up: '上' }[d] + '移动'}
                onClick={() => move(d)}
              >
                {arrows[d]}
              </button>
            ))}
            <button onClick={reset}>新一局</button>
          </div>
          <Algorithm {...props} />
        </>
      )}
      {depth > 0 && <PixelCoordinates index={focus} onPick={pick} />}
      {depth === 1 && (
        <>
          <p>这个像素保存了 4 位颜色编号。查表后，屏幕才能得到红、绿、蓝三种光的强度。</p>
          <div className="trace-number mono" data-testid="pixel-index">
            {index.toString(2).padStart(4, '0')}　{machine.palette[index]}{' '}
          </div>
          <div className="rgb-bars">
            {rgb.map((v, i) => (
              <div key={i}>
                {'RGB'[i]}
                <meter min={0} max={255} value={v} aria-label={'RGB'[i]} />
                {v}
              </div>
            ))}
          </div>
          <p>给玩家光点换色，观察一次新的写入。</p>
          <div className="palette">
            {machine.palette.map((c, i) => (
              <button
                key={i}
                title={i + ' · ' + c}
                aria-label={'颜色 ' + i}
                aria-pressed={frame.color === i}
                style={{ backgroundColor: c }}
                onClick={() => choose(i)}
              />
            ))}
          </div>
          <button className="trace-link" disabled={!restore} onClick={restore}>
            恢复进入实验前的颜色
          </button>
        </>
      )}
      {depth === 2 && (
        <>
          <p>每行有 16 格。屏幕从左上角开始编号，右移一格地址加 1，下移一行加 16。</p>
          <div className="formula mono">
            0xF00 + {focus >> 4} × 16 + {focus % 16} = {hex(0xf00 + focus)}
          </div>
          <p>显存映射到 I/O 区，CPU 通过存储指令改变画面。这里每个地址对应一个字，颜色取低 4 位。</p>
          {write && (
            <p data-testid="write-log">
              第 {write.cycle} 拍　颜色 {write.before} → {write.after}
              <br />
              最近写入　
              <code>
                {hex(write.pc)}　{write.asm}
              </code>
            </p>
          )}
        </>
      )}
      {depth === 3 && write && current && (
        <>
          <p>重放这次写入，观察 PC 向下一条指令移动，以及数据什么时候真正送到显存。</p>
          <div className="formula mono">
            {hex(write.pc)}　{write.asm}
          </div>
          <p data-testid="phase-state">
            <strong>{['取指', '译码', '执行'][phase]}</strong>　PC {hex(current.pc)}
            <br />
            {current.summary.replace(/^(FETCH|DECODE|EXECUTE): /, '')}
          </p>
          <p>
            该地址的颜色编号　<strong>{phase === 2 ? write.after : write.before}</strong>
          </p>
          <Button onClick={step}>{phase === 2 ? '从取指重放' : '下一拍'}</Button>
        </>
      )}
      {depth === 4 && write && (
        <>
          <p>改变上方坐标，查看写入该像素的函数调用。右侧三条支路分别传入横坐标、纵坐标与颜色。</p>
          <div className="formula mono" data-testid="source-call">
            L{write.line}　{write.code}
          </div>
          <pre tabIndex={0} role="region" aria-label="本次写入的源码" className="code-slice">
            {machine.source
              .split('\n')
              .slice(Math.max(0, write.line - 4), write.line + 2)
              .map((s, i) => (
                <span key={i} data-active={i === 3}>
                  {s.replace(/^    /, '')}
                  {'\n'}
                </span>
              ))}
          </pre>
          <p>
            编译器把这一行翻译成几条指令：前面几条用 x、y 算地址，最后一条 <code>{write.asm}</code> 写进显存。运行时由 CPU 一条条执行。
          </p>
        </>
      )}
      {depth === 5 && trace && (
        <>
          <p>用四组 L04 的 4 位加法器，从低位到高位复算这条 16 位 ADD。它是等价电路实验，与 L13 的 8 位教学机分开运行。</p>
          <div className="formula mono">
            PC {hex(trace.pc)}
            <br />
            {hex(trace.a)} + {hex(trace.b)} = {hex(trace.result)}
          </div>
          {probe ? (
            <>
              <p data-testid="gate-proof">
                {example ? '边界实验' : carry ? '额外进位实验' : '原指令复算'}　{example ? '15 + 1' : trace.a + ' + ' + trace.b} + {carry} ={' '}
                {probe.sum}
                {!example && !carry && <strong>{probe.sum === trace.result ? '　结果一致' : '　结果不一致'}</strong>}
              </p>
              <div className="row">
                <Button size="sm" onClick={toggle}>
                  Cin = {carry}
                </Button>
                <Button size="sm" onClick={swap}>
                  {example ? '恢复原指令' : '试试 15 + 1'}
                </Button>
              </div>
            </>
          ) : (
            <p role="status">正在装配门电路…</p>
          )}
        </>
      )}
      {!write && depth > 0 && (
        <p>
          这一格还没有写入记录。
          <button className="trace-link" onClick={() => pick(frame.y * 16 + frame.x)}>
            定位玩家光点
          </button>
        </p>
      )}
      <div className="next-depth">
        {depth < 5 ? (
          <Button variant="primary" data-testid="dive" disabled={!write && depth >= 2} onClick={() => go(depth + 1)}>
            {depth === 0 ? '追踪这颗像素' : '深入' + titles[depth + 1]}
          </Button>
        ) : (
          <Button variant="primary" onClick={() => go(0)}>
            返回这局游戏
          </Button>
        )}
        <button
          className="trace-link"
          onPointerEnter={() => warmLesson(id)}
          onFocus={() => warmLesson(id)}
          onClick={() => {
            navigate(lessonRoute(id));
          }}
        >
          {id}　{chapterByStep[id].title}
        </button>
      </div>
    </section>
  );
}
