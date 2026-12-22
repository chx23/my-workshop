import type { Judge, Method } from './search.ts';

/** Positions one search may look at: the same for every method and every puzzle. */
export const BUDGET = 20_000;

export type MethodId = 'full' | 'cut' | 'value' | 'policy';
export const METHOD_IDS: readonly MethodId[] = ['full', 'cut', 'value', 'policy'];
/** Moves the policy network keeps in the comparison. */
export const KEEP = 8;
export const METHODS: Readonly<Record<MethodId, Method>> = {
  full: { cut: false, judge: 'none', guide: false, width: 16 },
  cut: { cut: true, judge: 'none', guide: false, width: 16 },
  value: { cut: true, judge: 'net', guide: false, width: 16 },
  policy: { cut: true, judge: 'net', guide: true, width: KEEP },
};
export const METHOD_NAME: Readonly<Record<MethodId, string>> = { full: '穷举', cut: 'α-β 剪枝', value: '再加价值网络', policy: '再加策略网络' };

/** What the player sets in the last act. */
export interface Setup {
  readonly depth: number;
  readonly cut: boolean;
  readonly judge: Judge;
  /** 16: every move, no policy network. */
  readonly width: number;
}
export const DEPTHS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export const JUDGES: readonly Judge[] = ['none', 'dice', 'net'];
export const WIDTHS = [16, 12, 8, 6, 4, 2] as const;
export const methodOf = ({ cut, judge, width }: Setup): Method => ({ cut, judge, guide: width < 16, width });
