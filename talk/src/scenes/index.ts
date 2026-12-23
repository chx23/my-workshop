import type { Segment } from '../player/types.ts';
import { open } from './1-open.tsx';
import { why } from './2-why.tsx';
import { what } from './3-what.tsx';
import { together } from './4-together.tsx';
import { trace } from './5-trace.tsx';
import { how } from './6-how.tsx';
import { learned } from './7-learned.tsx';
import { end } from './8-end.tsx';

export const SEGMENTS: readonly Segment[] = [open, why, what, together, trace, how, learned, end];
