import type { Segment } from '../player/types.ts';
import { cover } from './01-cover.tsx';
import { question } from './02-question.tsx';
import { pixelDemo } from './03-pixel-demo.tsx';
import { worlds } from './04-worlds.tsx';
import { c01Demo } from './05-c01-demo.tsx';
import { architecture } from './06-architecture.tsx';
import { quality } from './07-quality.tsx';
import { history } from './08-history.tsx';
import { team } from './09-team.tsx';
import { lessons } from './10-lessons.tsx';
import { end } from './11-end.tsx';

export const SEGMENTS: readonly Segment[] = [cover, question, pixelDemo, worlds, c01Demo, architecture, quality, history, team, lessons, end];
