# 操作系统（os）引擎规格

> 纯 TS 引擎，位于 `src/worlds/os/engine/`，单测在 `tests/unit/os-engine.test.ts`，关卡判题与演示在 `tests/unit/os-levels.test.ts`。所有约定以课件 `Chap03-OS-2026.pdf`（Ch3 p39–76）与 Brookshear《计算机科学概论》第 3 章为准；课本未规定之处在下文“约定”中写明。引擎不依赖 React / three / 平台代码；开机引导借用 cpu 世界的汇编器与机器（`src/worlds/cpu/engine`）。

## 1. 调度器 `scheduler.ts`

离散事件模拟单 CPU、单磁盘。

- 进程 `ProcSpec { id, arrival, bursts }`，`bursts` 为 CPU 与 I/O 交替的时长，以 CPU 开头和结尾：`[cpu, io, cpu, …]`。
- 策略：`fcfs` 先来先服务、`rr` 时间片轮转（`quantum`）、`sjf` 短作业优先（不抢占，按当前 CPU 段长度）、`srtf` 最短剩余时间优先（抢占）。剩余时间相同时按就绪队列的先后（先进队的先上）。
- `simulate(procs, policy, { switchCost, maxTime })` 返回 `segments`（`run` / `switch` / `idle`）、`io` 段、每个进程的完成、周转、等待、响应时间，以及 `makespan`、`busy`、`switchTime`、`idle`、`utilisation`、`avgWaiting`、`avgTurnaround`、`dispatches`。

约定：

1. **切换开销**：每次把 CPU 交给一个与当前已装入上下文**不同**的进程都要付 `switchCost`，包括第一次派发；同一进程继续运行（时间片到了但队列里没有别人，或读盘回来时 CPU 一直空着、上下文还是它的）不付。
2. **轮转的入队次序**：同一时刻新到达（或读盘完成）的进程排在刚被抢占的进程前面。
3. **等待时间** = 周转时间 − CPU 时间 − I/O 时间，即在就绪队列里干等的时间；利用率 = 有效运行时间 ÷ makespan，切换和空闲都不算有效运行。
4. `sliceUtilisation(slice, switch, runBeforeIo?)` 给出闭式分数，`slotsPerPeriod(slice, switch, period)` 给出一个周期能排下的时间片数。

课本对照（单测逐项验证，模拟与闭式结果完全一致）：

| 题目 | 结果 |
|---|---|
| §3.3 Q4：50 ms 时间片、切换 1 µs，1 秒能给多少个进程各一片 | 1 000 000 ÷ 50 001 ≈ 19.9996，“将近 20 个” |
| §3.3 Q5a：每个进程都用满时间片 | 50 000 / 50 001；课本答案印作 5000 / 5001，按 50 ms = 50 000 µs 精确计算应为前者，O03 面板注明了这一点 |
| §3.3 Q5b：每个进程运行 1 µs 就读盘 | 1 / 2（3 个进程轮流读盘，CPU 从不空闲） |

## 2. 进程状态机 `process.ts`

五状态模型（课件 p58）：创建、就绪、运行、等待、退出。合法转换只有 `admit`（创建→就绪）、`dispatch`（就绪→运行）、`timeout`（运行→就绪）、`block`（运行→等待）、`wake`（等待→就绪）、`exit`（运行→退出）。`explainIllegal` 为非法转换给出中文原因。

调度演练（O02）：事件 `arrive`、`cpuIdle`、`ioRequest`、`ioDone`、`timer`、`finish` 依次到来，每个事件对应一种转换；`applyMove` 检查转换合法、只有一颗 CPU、转换与事件匹配、被移动的进程正是该事件的主体（`ioDone` 唤醒等待最久的进程）。

## 3. 交错枚举 `interleave.ts`

把每个进程写成一串**原子步骤**，枚举所有执行顺序。

- 指令：`set`、`add`、`load`（读入私有寄存器）、`store`（寄存器 + by 写回）、`jumpIf`、`jump`、`acquire` / `release`（原子锁，变量值为持有者编号 + 1）、`P` / `V`（信号量，值 ≤ 0 时 `P` 阻塞）、`noop`。`add`、`store` 可带断言，失败即记为违例。
- `explore(sys, maxStates)` 以广度优先搜索全部可达状态，返回去重后的结局、死锁、违例，每项附最短的见证调度；`complete` 为假表示状态数超限。
- `countInterleavings` 统计完整执行顺序的个数；程序含循环（忙等）时返回 `null`。

约定：“读–改–写”被拆成 `load` 和 `store` 两步，这样丢失更新可以被枚举出来；锁和信号量操作本身是原子的。

## 4. 课件程序 `programs.ts`

- **买面包**（p63–71）方案一至五：`breadSystem(plan)`。穷举结果：方案一可能买 1 或 2 份；方案二、三可能 0 或 1 份（没人买）；方案四、五永远正好 1 份，方案四含忙等。
- **生产者–消费者**（p72–75）：`pcSystem({ size, items, empty, full, mutex, producerOrder })`，缓冲区计数的读写分两步，带溢出、取空断言和“结束时计数为 0”的终态检查。正确配置为 `empty = size, full = 0, mutex = 1`，生产者先 `P(empty)` 再 `P(mutex)`。
- **哲学家就餐**（p76）：`diningSystem(n, strategy)`，叉子 k 位于哲学家 k−1 与 k 之间。策略 `naive`（先左后右）、`rightFirst`（先右后左）、`ordered`（先拿编号小的）、`waiter`（座位信号量 n − 1）。前两种会死锁，后两种在 n = 3、4、5 时穷举无死锁。

## 5. 资源分配图 `rag.ts`

`ragFromState` 由交错状态构造单实例资源的分配图：持有边“资源 → 进程”、请求边“进程 → 资源”（只记录被阻塞的 `acquire`）。`findCycle` 返回一个进程、资源交替的环；单实例资源下，有环即死锁。

## 6. 开机引导 `boot.ts`

内存布局：ROM `0x000–0x03F`，RAM 到 `0x5FF`；磁盘 8 个扇区、每扇区 4 个字。内核源程序用 cpu 世界的 CS-RISC 汇编写成（`.org 0x100`，经 `putc` 逐字输出 `OS OK` 后停机），汇编后占 4 个扇区，放在扇区 2–5，其余扇区是填满 `0xFFFFFFFF` 的“照片、作业、音乐”。

- `powerOn()`：PC = 0，首条指令从 ROM 取。
- `runBoot({ startSector, sectorCount, loadAddr, entry })`：按配置把扇区复制进 RAM，再让 CS-RISC 机器从 `entry` 运行（最多 400 条指令）。结果 `stage` 为 `copy` / `jump` / `kernel` / `done`，失败时给出中文原因（如“那里不是指令”“跑进了空内存”）。只有真正打印出 `OS OK` 才算成功。

## 7. 关卡判题依据

| 关卡 | 判题 |
|---|---|
| O01 开机引导 | 选择的首个取指区域等于 `powerOn().firstFetchFrom`；`runBoot(cfg).ok` |
| O02 进程的一生 | `replayDrill` 重放全部移动：每步合法、14 个事件全部处理、三个进程都退出 |
| O03 时间片与利用率 | 每秒片数与 `slotsPerPeriod` 相差小于 1；两道选择题与模拟出的利用率比较；挑时间片由调度器算利用率和最长等待 |
| O04 调度算法 | 每题三种策略现场模拟，`bestPolicies` 决定赢家；计算题与模拟的平均等待比较 |
| O05 买面包问题 | 重放玩家的交错，方案一是否买回 2 份；所选方案由 `explore` 穷举 |
| O06 信号量 | 重放交错，生产者是否在满缓冲区前被 `P(empty)` 挡住；配置由 `explore` 穷举，并检查缓冲区能放满 |
| O07 哲学家就餐 | 重放交错，是否死锁且分配图成环；所选策略由 `explore` 穷举（N = 5） |
| S-OS 调度沙盒 | 无标准答案，判题恒为通过，无自动演示 |
