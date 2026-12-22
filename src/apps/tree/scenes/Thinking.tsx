import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { sfx } from '../../../platform/audio/sfx.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { bestPath, type Tree } from '../engine/search.ts';
import { plant, type Plot } from './chart.ts';
import { growSeconds, LINE_SECONDS, STATIONS, type Station } from './layout.ts';
import { SkyTree, usePicking } from './SkyTree.tsx';

const NONE: readonly number[] = [];

export interface ThinkingProps {
  readonly tree: Tree | null;
  /** The best line, as rods. */
  readonly line: readonly number[];
  readonly station: Station;
  readonly plot: Plot;
  readonly picked?: number | null;
  readonly live?: boolean;
  readonly dim?: boolean;
  /** Everything grows first; what was struck off falls afterwards, this many seconds later. */
  readonly fallAfter?: number;
  /** Where the beam comes from; null: the tree hangs free. */
  readonly root: readonly [number, number, number] | null;
  /** How many times less sky than usual this tree has to itself. */
  readonly crowd?: number;
  readonly onPick?: (id: number) => void;
}

/** One search on the dome with a clock of its own: it starts to grow when a new tree arrives. */
export function useThinking({ tree, line, station, plot, picked, live = false, dim, fallAfter, root, crowd, onPick }: ThinkingProps) {
  const seconds = tree ? growSeconds(tree.parent.length) : 1;
  const planted = useMemo(() => (tree ? plant(tree, plot, seconds, fallAfter) : null), [tree, plot, seconds, fallAfter]);
  const path = useMemo(() => (tree ? bestPath(tree, line) : NONE), [tree, line]);
  const clock = useRef(0);
  const last = useRef(tree);
  if (last.current !== tree) {
    last.current = tree;
    clock.current = 0;
  }
  const beat = useRef(0);
  useEffect(() => {
    beat.current = 0;
    if (tree && clock.current < 1) sfx('swell', { gain: 0.5 });
  }, [tree]);
  useFrame((_, raw) => {
    if (!tree) return;
    const dt = Math.min(raw, 0.05), before = clock.current;
    clock.current = stageBridge.motionReduced() ? 1e3 : before + dt;
    const t = clock.current;
    // a soft patter while the light runs through the branches, and a note when the line stands
    if (t < seconds && t > 0.6 && Math.floor(t * 9) !== beat.current) {
      beat.current = Math.floor(t * 9);
      sfx('pixel', { gain: 0.16, pitch: 0.8 + (0.9 * t) / seconds });
    }
    if (before < seconds + LINE_SECONDS && t >= seconds + LINE_SECONDS && t < 900) sfx('arrive', { gain: 0.5 });
    if (fallAfter !== undefined && before < seconds + fallAfter && t >= seconds + fallAfter && t < 900) sfx('whoosh', { gain: 0.7 });
  });
  const { handlers, mark } = usePicking({ tree, planted, live, onPick: onPick ?? (() => undefined) });
  const drawing = (
    <group rotation={[0, STATIONS[station], 0]}>
      <SkyTree tree={tree} planted={planted} line={path} picked={picked} clock={clock} seconds={seconds} dim={dim} root={root} crowd={crowd} />
      {mark}
    </group>
  );
  return { drawing, handlers, planted, seconds, clock };
}
