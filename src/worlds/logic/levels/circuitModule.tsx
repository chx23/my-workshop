import type { ComponentType } from 'react';
import type { IntroShot, LevelBrief, LevelModule, LevelViewProps, TimedAction } from '../../../platform/contracts.ts';
import type { LogicLevelId } from '../engine/contracts.ts';
import { AdderLab } from '../scenes/lab/AdderLab.tsx';
import { ComputerLab } from '../scenes/lab/ComputerLab.tsx';
import { FreeLab } from '../scenes/lab/FreeLab.tsx';
import { GatesLab } from '../scenes/lab/GatesLab.tsx';
import { MemoryLab } from '../scenes/lab/MemoryLab.tsx';
import { DEEP, MAIN, PLAIN, SMALL, benchCamera, closingView, daylight, keepsakePlaces, type BoardSize } from '../scenes/lab/layout.ts';
import { CircuitWorkbench } from '../ui/CircuitWorkbench.tsx';
import { createCircuitState, gradeCircuit, inheritL01, reduceCircuit, registerReferenceSize, serializeCircuitDraft, type CircuitAction, type CircuitState } from './circuitRuntime.ts';
import { adderRelic, gatesRelic, memoryRelic } from './keepsakes.ts';
import { solutionScript } from './solutions.ts';

type Module = LevelModule<CircuitState, CircuitAction>;

interface Bench {
  readonly key: string;
  readonly acts: readonly string[];
  readonly sizes: readonly BoardSize[];
  readonly Scene: ComponentType<LevelViewProps<CircuitState, CircuitAction>>;
  readonly relic?: Module['relic'];
}

const states = (acts: readonly unknown[]) => acts as readonly CircuitState[];
const signed = (n: number) => (n > 7 ? n - 16 : n);

/** The chapters of this world that are nothing but wired boards. */
const BENCHES: readonly Bench[] = [
  {
    key: 'logic-gates',
    acts: ['L01', 'L02', 'L03'],
    sizes: [SMALL, PLAIN, PLAIN],
    Scene: GatesLab,
    relic: (acts) => {
      const data = gatesRelic(states(acts));
      const last = data.gates[data.gates.length - 1];
      return { kind: 'gates', data, caption: `你封装的 ${data.gates.length} 种门，全部由与非门搭成。${last.name}用了 ${last.nands} 个` };
    },
  },
  {
    key: 'logic-adder',
    acts: ['L04', 'L05'],
    sizes: [PLAIN, PLAIN],
    Scene: AdderLab,
    relic: (acts) => {
      const data = adderRelic(states(acts)[1]);
      const bits = data.out.toString(2).padStart(4, '0');
      return { kind: 'adder', data, caption: data.out < 8 ? `你的减法器最后算出 ${bits}，也就是 ${data.out}` : `你的减法器最后算出 ${bits}。当无符号数读是 ${data.out}，当补码读是 ${signed(data.out)}` };
    },
  },
  {
    key: 'logic-memory',
    acts: ['L06', 'L07', 'L08', 'L09'],
    sizes: [PLAIN, PLAIN, PLAIN, PLAIN],
    Scene: MemoryLab,
    relic: (acts) => {
      const data = memoryRelic(states(acts)[3]);
      return { kind: 'memory', data, caption: `你的存储器里留下的四个数：${data.cells.join('、')}` };
    },
  },
];

const INTRO: readonly IntroShot[] = [
  { position: [7.5, 5.6, 9.5], target: [0, 0.4, -0.6], durationMs: 2600, caption: '实验台上只有一块空板。开关在你手边，灯在对面。' },
  { position: [-4.6, 5.4, 8.6], target: [-1, 0.2, 4], durationMs: 2600, caption: '零件盒里的每一颗芯片都能拿到板上。金色的脚送出信号，青色的脚等着接线。' },
];

/** A chapter opens on what the last one handed over: the camera looks at it first, then at the board. */
const { arrive } = keepsakePlaces(PLAIN, 0, PLAIN);
const HANDED_OVER = (first: string, then: string): readonly IntroShot[] => [
  { position: [arrive.position[0] + 2.8, 6, arrive.position[2] + 9.6], target: [arrive.position[0] + 0.6, 1.7, arrive.position[2]], durationMs: 2800, caption: first },
  { position: [-1.6, 11, 14], target: [0, 0.2, 0], durationMs: 2600, caption: then },
];
const OPENINGS: Partial<Record<LogicLevelId, readonly IntroShot[]>> = {
  L04: HANDED_OVER('桌上这盒门，每个都只会判断 0 和 1。', '这一关用异或门、与门和或门算出一位加法，再一位接一位，算四位数。'),
  L06: HANDED_OVER('桌上的加减法器还在算，可输入一松手，结果就没了。', '这一关给电路一个地方，把算出来的那一位存下来。'),
};

/** One bench for the sandbox: every part, no judge. */
const FREE: Bench = { key: 'logic-free', acts: ['S-LOGIC'], sizes: [PLAIN], Scene: FreeLab };
const COMPUTER: Bench = {
  key: 'logic-computer',
  acts: ['L10', 'L11', 'L12', 'L13'],
  sizes: [DEEP, DEEP, DEEP, MAIN],
  // its fifth act is a program, so the scene takes both kinds of state
  Scene: ComputerLab as unknown as Bench['Scene'],
};

/** Light, camera and keepsakes for the acts of the last chapter; L14 shares its place with L13. */
export function computerStage(stop: number, size: BoardSize) {
  return { stageKey: COMPUTER.key, set: daylight(stop, 3), camera: benchCamera(stop, size), keepsakes: keepsakePlaces(DEEP, 3, MAIN) } as const;
}

export interface CircuitLevelConfig {
  readonly id: LogicLevelId;
  readonly brief: LevelBrief;
}

/** Everything a lesson takes from its place at the bench. */
function staging(id: string): Pick<Module, 'stageKey' | 'set' | 'camera' | 'Scene' | 'keepsakes' | 'relic' | 'closing'> {
  const all = [...BENCHES, COMPUTER, FREE];
  const chapter = all.findIndex((b) => b.acts.includes(id));
  const bench = all[chapter];
  const i = bench.acts.indexOf(id);
  const last = bench.acts.length - 1;
  if (bench === COMPUTER) return { Scene: bench.Scene, ...computerStage(i, bench.sizes[i]) };
  return {
    stageKey: bench.key,
    Scene: bench.Scene,
    set: daylight(i, chapter),
    camera: benchCamera(i, bench.sizes[i]),
    ...(bench.relic
      ? {
          keepsakes: keepsakePlaces(bench.sizes[0], last, bench.sizes[last]),
          ...(i === last ? { relic: bench.relic, closing: closingView(last, bench.sizes[last]) } : {}),
        }
      : {}),
  };
}

/** Builds a circuit lesson: real gate-level judge, React Flow board, the bench in 3D, scripted demo. */
export function createCircuitLevel(config: CircuitLevelConfig): Module {
  const sandbox = config.id === 'S-LOGIC';
  let demo: TimedAction<CircuitAction>[] | null = null;
  const script = () => {
    if (!demo) {
      const built = solutionScript(config.id).build();
      registerReferenceSize(config.id, built.parts);
      demo = built.actions;
    }
    return demo;
  };
  if (!sandbox) script();
  return {
    id: config.id,
    ...(config.id === 'L02' ? { inheritDraft: inheritL01 } : {}),
    brief: config.brief,
    layout: 'workspace',
    ...(sandbox ? {} : { editor: '电路图' }),
    createInitialState: (draft) => createCircuitState(config.id, draft),
    reduce: reduceCircuit,
    grade: gradeCircuit,
    autoSolve: () => (sandbox ? [] : script()),
    serializeDraft: serializeCircuitDraft,
    Panel: CircuitWorkbench,
    intro: OPENINGS[config.id] ?? INTRO,
    ...staging(config.id),
  };
}
