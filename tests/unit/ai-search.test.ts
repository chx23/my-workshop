import { describe, expect, it } from 'vitest';
import {
  COURSE_HEURISTIC_EXAMPLE,
  COURSE_START,
  GOAL,
  formatBoard,
  isBoard,
  isSolvable,
  manhattan,
  misplaced,
  neighbors,
  parseBoard,
  slideTile,
  tileDistances,
} from '../../src/worlds/ai/engine/search/puzzle.ts';
import { firstDeviation, optimalSolutionLength, replayExpansions, runSearch } from '../../src/worlds/ai/engine/search/treeSearch.ts';
import { bestMoves, legalMoves, minimaxValue, parseTtt, play, result, toMove } from '../../src/worlds/ai/engine/search/tictactoe.ts';
import {
  bestUcbChild,
  createMcts,
  mctsBackprop,
  mctsExpand,
  mctsFinishIteration,
  mctsSelect,
  mctsSimulate,
  nextRandom,
  recommendedMove,
  runMcts,
  seedRng,
  ucb1,
} from '../../src/worlds/ai/engine/search/mcts.ts';

describe('eight-puzzle state space', () => {
  it('parses and formats the course boards', () => {
    expect(parseBoard('135/42_/786')).toEqual(COURSE_START);
    expect(formatBoard(COURSE_START)).toBe('135/42_/786');
    expect(parseBoard('123 456 780')).toEqual(GOAL);
    expect(() => parseBoard('112/345/678')).toThrow();
    expect(() => parseBoard('12345678')).toThrow();
    expect(isBoard([1, 2, 3])).toBe(false);
  });

  it('generates children in the slide-63 order: 6 up, 2 right, 5 down', () => {
    const kids = neighbors(COURSE_START);
    expect(kids.map((k) => `${k.move.tile}${k.move.dir}`)).toEqual(['6up', '2right', '5down']);
    expect(kids.map((k) => formatBoard(k.board))).toEqual(['135/426/78_', '135/4_2/786', '13_/425/786']);
    expect(neighbors(parseBoard('_23/145/786'))).toHaveLength(2);
    expect(neighbors(parseBoard('123/4_5/786'))).toHaveLength(4);
    expect(slideTile(COURSE_START, 7)).toBeNull();
  });

  it('Manhattan distance matches the course: 152/48_/763 costs 1+1+1+2+2 = 7', () => {
    expect(manhattan(COURSE_HEURISTIC_EXAMPLE)).toBe(7);
    expect(tileDistances(COURSE_HEURISTIC_EXAMPLE)).toEqual([0, 1, 1, 0, 1, 0, 0, 2, 2]);
    expect(manhattan(GOAL)).toBe(0);
    expect(misplaced(COURSE_HEURISTIC_EXAMPLE)).toBe(5);
    // the three children of the course start carry h = 4, 6, 4 (slide 74)
    expect(neighbors(COURSE_START).map((k) => manhattan(k.board))).toEqual([4, 6, 4]);
  });

  it('solvability follows inversion parity', () => {
    expect(isSolvable(GOAL)).toBe(true);
    expect(isSolvable(COURSE_START)).toBe(true);
    expect(isSolvable(parseBoard('213/456/78_'))).toBe(false);
    expect(optimalSolutionLength(parseBoard('213/456/78_'), 3000)).toBeNull();
  });
});

describe('tree search', () => {
  it('every strategy reaches the goal from the course start; BFS and A* in 5 moves', () => {
    expect(optimalSolutionLength(COURSE_START)).toBe(5);
    const bfs = runSearch(COURSE_START, 'bfs');
    expect(bfs.path).toHaveLength(6);
    expect(bfs.order).toHaveLength(58);
    const astar = runSearch(COURSE_START, 'astar', { heuristic: 'manhattan' });
    expect(astar.path).toHaveLength(6);
    expect(astar.order.length).toBeLessThan(bfs.order.length);
  });

  it('greedy best-first reproduces the slide-74 tree: 7 expansions, the left (4) is a dead end', () => {
    const g = runSearch(COURSE_START, 'greedy', { heuristic: 'manhattan' });
    expect(g.order).toHaveLength(7);
    expect(g.order.map((id) => g.nodes[id].h)).toEqual([5, 4, 4, 3, 2, 1, 0]);
    expect(formatBoard(g.nodes[g.order[1]].board)).toBe('135/426/78_');
    expect(g.path.map((id) => formatBoard(g.nodes[id].board))).toEqual(['135/42_/786', '13_/425/786', '1_3/425/786', '123/4_5/786', '123/45_/786', '123/456/78_']);
  });

  it('BFS expands level by level, DFS dives along the first child', () => {
    const bfs = runSearch(COURSE_START, 'bfs', { maxExpansions: 8 });
    expect(bfs.order.map((id) => bfs.nodes[id].depth)).toEqual([0, 1, 1, 1, 2, 2, 2, 2]);
    const dfs = runSearch(COURSE_START, 'dfs', { depthLimit: 5, maxExpansions: 6 });
    expect(dfs.order.map((id) => dfs.nodes[id].depth)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('DFS depth limit decides everything: too shallow fails, exact depth wins, too deep wanders', () => {
    expect(runSearch(COURSE_START, 'dfs', { depthLimit: 4 }).goalId).toBeNull();
    expect(runSearch(COURSE_START, 'dfs', { depthLimit: 4 }).exhausted).toBe(true);
    const exact = runSearch(COURSE_START, 'dfs', { depthLimit: 5 });
    expect(exact.path).toHaveLength(6);
    expect(exact.order.length).toBeLessThanOrEqual(60);
    expect(runSearch(COURSE_START, 'dfs', { depthLimit: 6 }).order.length).toBeGreaterThan(60);
    const deep = runSearch(COURSE_START, 'dfs', { depthLimit: 9 });
    expect(deep.path.length - 1).toBe(9);
  });

  it('A* with Manhattan stays optimal and beats misplaced tiles; greedy is fast but not shortest', () => {
    const p = parseBoard('136/_72/548');
    expect(optimalSolutionLength(p)).toBe(11);
    const bfs = runSearch(p, 'bfs');
    const am = runSearch(p, 'astar', { heuristic: 'manhattan' });
    const ami = runSearch(p, 'astar', { heuristic: 'misplaced' });
    const g = runSearch(p, 'greedy', { heuristic: 'manhattan' });
    expect(bfs.path.length - 1).toBe(11);
    expect(am.path.length - 1).toBe(11);
    expect(ami.path.length - 1).toBe(11);
    expect(am.order.length).toBeLessThan(ami.order.length);
    expect(ami.order.length).toBeLessThan(bfs.order.length);
    expect(g.path.length - 1).toBeGreaterThan(11);
  });

  it('maxExpansions is a hard budget', () => {
    const r = runSearch(COURSE_START, 'bfs', { maxExpansions: 10 });
    expect(r.order).toHaveLength(10);
    expect(r.goalId).toBeNull();
    expect(r.exhausted).toBe(false);
  });

  it('hand expansions replay under the same ids and are compared with the engine order', () => {
    const bfs = runSearch(COURSE_START, 'bfs', { maxExpansions: 7 });
    const tree = replayExpansions(COURSE_START, bfs.order);
    expect(tree?.nodes.length).toBe(bfs.nodes.length);
    expect(firstDeviation(bfs.order.slice(0, 4), bfs.order)).toBe(-1);
    expect(firstDeviation([0, 1, 3], bfs.order)).toBe(2);
    expect(replayExpansions(COURSE_START, [0, 0])).toBeNull();
    expect(replayExpansions(COURSE_START, [5])).toBeNull();
    const dfs = runSearch(COURSE_START, 'dfs', { depthLimit: 5, maxExpansions: 6 });
    expect(replayExpansions(COURSE_START, dfs.order, { depthLimit: 5 })?.nodes.length).toBe(dfs.nodes.length);
  });
});

describe('tic-tac-toe', () => {
  it('rules and the minimax solver', () => {
    const b = parseTtt('OX./.X./...');
    expect(toMove(b)).toBe(2);
    expect(legalMoves(b)).toEqual([2, 3, 5, 6, 7, 8]);
    expect(bestMoves(b)).toEqual([7]);
    expect(result(parseTtt('XXX/OO./...'))).toBe(1);
    expect(result(parseTtt('XOX/XOO/OXX'))).toBe('draw');
    expect(minimaxValue(parseTtt('.../.../...'))).toBe(0);
    expect(() => play(b, 0)).toThrow();
    expect(() => parseTtt('XX./.../...')).toThrow();
  });
});

describe('MCTS', () => {
  const pos = parseTtt('OX./.X./...');

  it('the Park–Miller generator is reproducible', () => {
    const [s1, u1] = nextRandom(seedRng(8));
    expect(nextRandom(seedRng(8))).toEqual([s1, u1]);
    expect(u1).toBeGreaterThanOrEqual(0);
    expect(u1).toBeLessThan(1);
  });

  it('walks the four phases in order and refuses phases out of turn', () => {
    let s = createMcts(pos, 8);
    expect(s.phase).toBe('expand');
    expect(mctsSimulate(s)).toBeNull();
    s = mctsExpand(s)!;
    expect(s.phase).toBe('simulate');
    expect(s.nodes).toHaveLength(2);
    s = mctsSimulate(s)!;
    expect(s.phase).toBe('backprop');
    expect(s.rollout && s.rollout.moves.length).toBeGreaterThan(0);
    const leaf = s.cursor;
    s = mctsBackprop(s)!;
    expect(s.iteration).toBe(1);
    expect(s.nodes[0].visits).toBe(1);
    expect(s.nodes[leaf].visits).toBe(1);
  });

  it('selection kicks in once the root is fully expanded and follows UCB1', () => {
    let s = runMcts(pos, 8, 12);
    expect(s.nodes[0].children).toHaveLength(6);
    expect(s.phase).toBe('select');
    const best = bestUcbChild(s)!;
    const root = s.nodes[0];
    for (const id of root.children) expect(ucb1(root.visits, s.nodes[best])).toBeGreaterThanOrEqual(ucb1(root.visits, s.nodes[id]));
    expect(mctsSelect(s, 999)).toBeNull();
    s = mctsSelect(s, best)!;
    expect(s.path).toEqual([0, best]);
  });

  it('visit counts add up: every iteration adds one visit to the root', () => {
    const s = runMcts(pos, 3, 50);
    expect(s.nodes[0].visits).toBe(50);
    const childVisits = s.nodes[0].children.reduce((n, id) => n + s.nodes[id].visits, 0);
    expect(childVisits).toBe(50);
    expect(mctsFinishIteration(s).iteration).toBe(51);
  });

  it('same seed, same tree; more iterations find the forced block', () => {
    expect(runMcts(pos, 8, 40)).toEqual(runMcts(pos, 8, 40));
    expect(recommendedMove(runMcts(pos, 8, 10))).not.toBe(7);
    expect(recommendedMove(runMcts(pos, 8, 100))).not.toBe(7);
    expect(recommendedMove(runMcts(pos, 8, 300))).toBe(7);
    expect(recommendedMove(runMcts(pos, 8, 1000))).toBe(7);
  });
});
