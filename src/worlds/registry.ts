import type { WorldModule } from '../platform/contracts.ts';
import { AI_LESSONS, AI_WORLD } from './ai/meta.ts';
import { levels as aiLevels } from './ai/index.ts';
import { ALGO_LESSONS, ALGO_WORLD } from './algo/meta.ts';
import { levels as algoLevels } from './algo/index.ts';
import { BITS_LESSONS, BITS_WORLD } from './bits/meta.ts';
import { levels as bitsLevels } from './bits/index.ts';
import { COMPILER_LESSONS, COMPILER_WORLD } from './compiler/meta.ts';
import { levels as compilerLevels } from './compiler/index.ts';
import { CPU_LESSONS, CPU_WORLD } from './cpu/meta.ts';
import { levels as cpuLevels } from './cpu/index.ts';
import { LOGIC_LESSONS, LOGIC_WORLD } from './logic/meta.ts';
import { levels as logicLevels } from './logic/index.ts';
import { OS_LESSONS, OS_WORLD } from './os/meta.ts';
import { levels as osLevels } from './os/index.ts';
import { THEORY_LESSONS, THEORY_WORLD } from './theory/meta.ts';
import { levels as theoryLevels } from './theory/index.ts';

/** The only entry point through which the platform reaches world code. */
export const WORLD_MODULES: readonly WorldModule[] = [
  { meta: BITS_WORLD, lessons: BITS_LESSONS, levels: bitsLevels },
  { meta: LOGIC_WORLD, lessons: LOGIC_LESSONS, levels: logicLevels },
  { meta: CPU_WORLD, lessons: CPU_LESSONS, levels: cpuLevels },
  { meta: COMPILER_WORLD, lessons: COMPILER_LESSONS, levels: compilerLevels },
  { meta: OS_WORLD, lessons: OS_LESSONS, levels: osLevels },
  { meta: ALGO_WORLD, lessons: ALGO_LESSONS, levels: algoLevels },
  { meta: AI_WORLD, lessons: AI_LESSONS, levels: aiLevels },
  { meta: THEORY_WORLD, lessons: THEORY_LESSONS, levels: theoryLevels },
];

export { loadMaze, type Direction, type MazeFrame, type PixelWrite } from './compiler/index.ts';
export { loadAdder } from './logic/index.ts';
