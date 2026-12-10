# 算法世界引擎：统一步骤流（algo-engine）

> 适用范围：`src/worlds/algo/engine/**`（纯 TypeScript，不依赖 React / three）与使用它的关卡 `src/worlds/algo/levels/**`。
> 测试：`tests/unit/algo-engine.test.ts`（对照课件与 Brookshear 的例题）、`tests/unit/algo-levels.test.ts`（每关的评分、自动演示与草稿）。

## 1. 统一事件流

每个算法写成生成器：`function*(...) : Generator<StepEvent, Result, void>`。它边执行边 `yield` 一个 `StepEvent`，最后 `return` 带类型的结果。

- `steps.ts` 定义 `StepEvent` 联合类型。每个事件都带 `kind` 和一条中文 `note`（回放字幕直接用它）。
- `collect(gen, limit)` 把生成器跑完，返回 `{ events, result }`；`limit` 防止失控（默认 100000 步）。
- `eventsOf(events, kind)` 按种类筛选并收窄类型；`clampCursor(c, n)` 把回放游标夹在 `0..n`。

三处使用同一条事件流：3D 场景按游标回放，关卡评分（“预测下一步”或比较最终结果）读它，单元测试也断言它。所以舞台上看到的、评分认的、测试测的永远是同一件事。

| kind | 产生者 | 关键字段 |
|---|---|---|
| `probe` / `found` / `missing` | `search.ts` 顺序、二分查找 | `index`、`lo..hi`、`outcome`（目标与该项比较）、`comparisons` |
| `compare` / `swap` / `pass` | `sort.ts` 插入排序 | `j`、`swap`；`array` 为交换或一趟后的数组 |
| `call` / `test` / `print` / `return` / `overflow` | `recursion.ts` 递归迷你语言 | `frame`（调用顺序编号）、`depth`、`output` |
| `node` | `loops.ts` while / repeat 流程图 | `init` / `test` / `body` / `end`，`count` |
| `place` | `arrays.ts` 二维数组展开 | `i, j`（从 1 开始）、`address`、`offset` |
| `visit` / `broken` | `linkedList.ts` 遍历 | `address`、`next`；`broken` 给出 `cycle` 或 `bad-pointer` |
| `push` / `pop` / `enqueue` / `dequeue` | `stackQueue.ts` | `value`、`slot`、`ok`（满或空时为 false） |
| `tvisit` | `tree.ts` 数组存树的遍历 | `index`、`label`、`order`（到此为止的访问序列） |
| `take` | `files.ts` 两个顺序文件合并 | `from`（0 或 1）、`key`、`compared` |
| `hash` | `hashing.ts` 除余法分桶 | `bucket`、`collision`、`depth`、`collisions` |

## 2. 与课件对齐的约定

- 二分查找的“中间项”取当前部分的第 ⌊L/2⌋ 项（0 起），即 `middleOf(lo, hi) = lo + ⌊(hi − lo + 1)/2⌋`；最坏比较次数 `⌊log₂ n⌋ + 1`，30000 条为 15 次。
- 课件的顺序查找假设表有序：遇到比目标大的项就停。
- 插入排序按课件伪代码逐次比较、交换：最好 n − 1 次比较，最坏 n(n − 1)/2 次。
- 递归：课件 / Brookshear 的 Test1、Test2、MysteryPrint、Factorial（基例 n = 0）、Fib（f(0)=0，f(1)=1）；栈深超过 40 记为溢出。
- 二维数组下标从 1 开始：行优先 `x + c(i − 1) + (j − 1)`，列优先 `x + r(j − 1) + (i − 1)`。
- 链表：名字在地址 a，指针在 a + 1，NIL 为 `null`；内存地址按十六进制显示。
- 队列：头指针指第一个元素，尾指针指下一个空格；课件循环队列 12 格 F…O，头 4、尾 2。
- 数组存树：根在第 1 格，孩子 2i、2i + 1，父 ⌊i/2⌋。
- 合并：比较一次输出一条，键相等时先取文件 1；最坏 m + n − 1 次比较。
- 哈希：桶号 = 关键字 mod 桶数；均匀哈希下前 k 条不冲突的概率为 ∏(b − i)/b，41 桶 8 条约 0.482。

## 3. 关卡层的约定

- 预测题统一走 `levels/quiz.ts`：`answer` → `commit` 锁定；答错可 `retry`（计一次重试）。星级：零重试 3 星，一次 2 星，更多 1 星。
- “先预测，再验证”：相关回放或操作在对应题目确认之前不响应（reducer 直接返回原状态），自动演示也遵守同一规则。
- 评分只调用引擎重新计算，不写死答案；题目的 `expected()` 也来自引擎。
- 自动演示派发与玩家相同的动作，字幕用平实语言，1× 速度下 15–40 秒，结束时停在可提交的状态。
- 草稿只保存玩家输入（答案、操作序列），恢复时逐项校验，垃圾输入回到初始状态。
- 沙盒 `S-ALGO` 没有标准答案：把一次回放播到底即算完成。
