# 智能计算：搜索引擎与 I01–I03 关卡规格（`src/worlds/ai/engine/search/`）

> 状态：v3。引擎是纯 TypeScript（不引用 React、three 或平台代码），判题一律调用引擎重新计算，不比对写死的答案字符串。
> 测试：[`tests/unit/ai-search.test.ts`](../../tests/unit/ai-search.test.ts)（引擎）、[`tests/unit/ai-levels.test.ts`](../../tests/unit/ai-levels.test.ts)（关卡契约）。

## 1. 引擎模块

### 1.1 `puzzle.ts`：八数码
- `Board` 是长度 9 的数组，`0` 表示空格；`GOAL = 1 2 3 / 4 5 6 / 7 8 _`。
- `COURSE_START`（`13 5 / 4 2 _ / 7 8 6`）与 `COURSE_HEURISTIC_EXAMPLE` 取自课本第 78–84 页的例子。
- `neighbors(b)` 按固定顺序（空格上、下、左、右）生成后继，这个顺序决定了搜索树的形状。
- `manhattan`、`misplaced`、`tileDistances`、`isSolvable`（逆序数奇偶）、`slideTile`、`describeMove`。

### 1.2 `treeSearch.ts`：带完整搜索树的树搜索
- `runSearch(start, strategy, { heuristic, depthLimit, maxExpansions })` 返回 `SearchRun`：全部节点（父节点、深度、g、h、展开序号）、展开顺序 `order`、`goalId`、从根到目标的 `path`、`exhausted`。
- 共同规则（课本 p78–84）：已经在树里生成过的状态不再生成；目标测试在节点出队准备展开时做；后继按 `neighbors` 的顺序生成。
- 各策略只在“下一个展开谁”上不同：
  - `bfs`：最早生成的（队列）；
  - `dfs`：最新生成的（栈，第一个孩子在栈顶），不超过 `depthLimit`；
  - `greedy`：h 最小，平局取最早；
  - `astar`：g + h 最小，平局取 h 小再取最早；找到更便宜的路径时给仍在 open 里的状态换父节点，所以可采纳的启发函数下 A* 返回最短路径。
- `SearchTree` 支持一步一步展开（I01 手动模式用）；`replayExpansions(start, picks, rules)` 校验玩家给出的展开序列是否就是该策略的顺序；`firstDeviation` 找第一次偏离；`optimalSolutionLength` 用 A*+曼哈顿算出最短步数，作为判题基准。

### 1.3 `tictactoe.ts` 与 `mcts.ts`：井字棋与蒙特卡洛树搜索
- `tictactoe.ts`：`parseTtt`、`legalMoves`、`play`、`result`，以及 `minimaxValue` / `bestMoves`（穷举 minimax，给出“不输的走法”作为判题真值）。
- `mcts.ts`：状态里显式记录当前阶段 `phase ∈ {select, expand, simulate, backprop}` 和游标节点，每个阶段一个纯函数：`mctsSelect`、`mctsExpand`、`mctsSimulate`、`mctsBackprop`；`mctsFinishIteration` 把一轮走完；`runMcts(board, seed, n)` 连跑 n 轮。
- 选择用 UCB1（`c = √2`），`bestUcbChild` 给出当前应选的孩子；模拟用确定性 LCG 随机数（`seedRng` / `nextRandom`），相同种子结果可复现。
- `recommendedMove` 取访问次数最多的孩子；`winRate` 用于给树上的柱子着色。

## 2. 关卡

| 关卡 | 玩家做什么 | 舞台上的 3D 现象 | 判题依据 |
|---|---|---|---|
| `I01` 盲目搜索 | 第 1、2 题亲手点出 BFS 的前 7 次展开和 DFS（深度上限 5）的前 6 次展开；第 3 题选策略和深度上限，在 60 个节点的预算内找到最短解 | 八数码搜索树从根向下一层层“开花”，展开序号浮在节点上，目标路径点亮 | `replayExpansions` 校验手动顺序就是引擎顺序；第 3 题用 `runSearch` 实际运行，要求找到且步数等于 `optimalSolutionLength`、展开数不超过预算 |
| `I02` 启发式搜索 | 第 1 题给三个状态算曼哈顿距离；第 2 题先跑 BFS 作对照，再选启发函数与 greedy / A*，在 30 个节点内找到最短解 | 两棵树并排：左边 BFS 铺满（847 次展开），右边 A*+曼哈顿只长出一条细枝（16 次）；3D 棋盘上每块瓦片标出离家的距离 | 分数与 `manhattan` 逐一比较；最后一次运行由 `runSearch` 实测展开数和路径长度 |
| `I03` 蒙特卡洛树搜索 | 第 1 题亲手跑 3 轮“选择、扩展、模拟、回溯”（选择必须是 UCB1 最大的孩子）；第 2 题选模拟次数运行，看推荐落子何时稳定 | 3D 树上每个节点是一根柱子，高度是访问次数、颜色是胜率；模拟的随机对局沿虚线落下，回溯时沿路径往上亮 | 手动日志用引擎重放并检查阶段顺序与 UCB 选择；推荐落子必须属于 `bestMoves` 给出的唯一不输走法 |

所有关卡都有 3 条提示、对照课本段落，自动演示从任意当前状态出发走到可提交、判题通过的状态，1× 速度下 18–24 秒。
