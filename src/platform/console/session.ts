import type { Direction, MazeFrame } from '../../worlds/registry.ts';
import type { Machine, Strategy } from './search.ts';

const key = 'cs-workshop:maze:v1';
type Input = Direction | number;
type Log = { start: number; color: number; inputs: Input[]; focus: number; steps: number };
export type Session = Log & { frame: MazeFrame };
export const indexOfPlayer = (frame: MazeFrame) => frame.y * 16 + frame.x;
const digit = (n: unknown, max = 15) => Number.isInteger(n) && Number(n) >= 0 && Number(n) <= max;
const valid = (n: Input) => digit(n) || (['left', 'right', 'up', 'down'].includes(String(n)) && typeof n === 'string');
const step = (machine: Machine, f: MazeFrame, d: Input) => (typeof d === 'number' ? machine.move(f, 'paint', d) : machine.move(f, d));
export function start(machine: Machine): Session {
  const frame = machine.start();
  return { frame, start: frame.cell, color: frame.color, inputs: [], focus: indexOfPlayer(frame), steps: 0 };
}
export function restore(machine: Machine, raw: string | null): Session {
  if (!raw) return start(machine);
  const s: Log = JSON.parse(raw);
  if (
    !s ||
    !digit(s.start) ||
    !digit(s.color) ||
    !digit(s.steps, Number.MAX_SAFE_INTEGER) ||
    !digit(s.focus, 255) ||
    !Array.isArray(s.inputs) ||
    s.inputs.length > 128 ||
    !s.inputs.every(valid)
  )
    throw Error('迷宫存档中的坐标、颜色或操作记录无效');
  const frame = s.inputs.reduce((f, d) => step(machine, f, d), machine.start(s.color, s.start));
  return { ...s, frame };
}
export function advance(machine: Machine, session: Session, input: Input): Session {
  const prev = session.frame;
  const frame = step(machine, prev, input);
  const rebase = session.inputs.length >= 128;
  return {
    start: rebase ? prev.cell : session.start,
    color: rebase ? prev.color : session.color,
    inputs: rebase ? [input] : [...session.inputs, input],
    focus: indexOfPlayer(frame),
    frame,
    steps: session.steps + Number(frame.cell !== prev.cell),
  };
}
export function loadSession(machine: Machine) {
  return restore(machine, localStorage.getItem(key));
}
export function persist({ frame: _, ...log }: Session) {
  localStorage.setItem(key, JSON.stringify(log));
}

export const depths = ['maze', 'pixel', 'memory', 'cpu', 'source', 'gates'] as const;
export const titles = ['游戏机', '像素', '显存', '处理器', '源码', '电路'];
export const routes = ['I01', 'D04', 'R06', 'R04', 'C06', 'L04'];
export function depthOf(hash: string) {
  return depths.findIndex((name) => hash === '#/play/' + name);
}
export function goDepth(depth: number) {
  window.location.hash = depth < 0 ? '#/' : '#/play/' + depths[Math.min(5, depth)];
}
export type Replay = { strategy: Strategy; origin: number; cursor: number; running: boolean; walked: number };
