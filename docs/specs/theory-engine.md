# 计算理论（theory）引擎规格

> 纯 TS 引擎，位于 `src/worlds/theory/engine/`，单测在 `tests/unit/theory-engine.test.ts`，关卡层测试在 `tests/unit/theory-levels.test.ts`。所有约定以课件第 11 章“计算理论”（Ch11 p8–55）与 Brookshear《计算机科学概论》第 12 章为准；与课本不同或课本未规定之处在下文“约定”中写明。引擎不依赖 React、three 或平台代码，关卡判题一律调用引擎重新计算，不写死答案。

## 1. 图灵机 `turing.ts`

- 符号是单个字符；`BLANK = '_'` 表示空白格，`ANY = '?'` 只能出现在规则的 `read` 一栏，表示“任意符号”。移动方向 `L` / `R` / `N`（不动）。
- 机器 `TmMachine = { start, halt[], alphabet, rules }`，规则 `{ state, read, write, move, next }`。
- 纸带 `Tape = { left, cells }`：`cells[0]` 位于位置 `left`。写到两端之外时纸带自动加长（`left` 可以变成负数）；读到范围外得到空白。
- `runTm(machine, tape, head, limit = 500)` 返回每一帧 `{ state, head, tape, rule }`（`rule` 是这一帧之后触发的规则下标，最后一帧为 `null`），以及 `stop`：
  - `halt`：进入 `halt` 中的某个状态；
  - `stuck`：当前状态读到的符号没有规则；
  - `limit`：走满 `limit` 步仍未停。
- 规则匹配：精确匹配 `read` 优先于 `ANY`。`write` 总是一个具体符号。
- `validateMachine` 检查：字母表含空白符；读、写的符号都在字母表里；停机状态不再有规则；同一（状态，读到的符号）不能有两条规则。
- 关卡的状态表编辑器没有“任意符号”一列，沙盒的加一机预设把 `OVERFLOW` 的 `ANY` 规则按字母表逐个符号展开。
- `ADD_ONE_MACHINE` 是课本图 12.3 的加一机，11 条规则逐条照抄；`OVERFLOW` 一行读 `ANY`（课本写作“任意”）。
- 约定：输入纸带写作 `*bits*`，从位置 0 开始；读写头起点是右端 `*`（`rightStar`）。`tapeToString` 去掉两端空白。

课本例题有单测：`*101*` 经 5 步变为 `*110*`，逐帧比对状态与读写头位置；0…63 每个数都加一正确；`*111*` 溢出得到 `*1000*`，`left = -1`；`**`（空数）停机；卡住与超步都能报告。

## 2. Bare Bones `barebones.ts`

- 语句：`clear X;`、`incr X;`、`decr X;`、`while X not 0 do;` … `end;`。变量名是字母开头的字母数字串，区分大小写。
- 语法：自由格式，以分号结束语句；`//` 与 `#` 到行尾是注释。若上一条语句还没写分号，而新的一行以语句关键字开头，报“「…」后面缺少分号”，行号指向上一行。`while` 与 `end` 必须配对，多余的 `end` 和没闭合的 `while` 都报错并给出行号。
- 解析结果 `ops` 是扁平数组：`while` 记录跳出位置 `exit`，`end` 记录回跳位置 `loop`。
- 变量值用 `bigint`，所以程序的编码（见下节）这样的大数也能放进变量。`decr` 在 0 上保持 0（课本约定）。
- `runBareBones(program, init, { limit = 20000, trace })`：未出现在 `init` 中的变量初值为 0；`status` 为 `halted` 或 `limit`；`trace` 打开时记录每一步的 `{ pc, line, vars }`，每执行一条语句（包括 `while` 判断与 `end` 回跳）算一步。
- `decideTermination(program, init, limit)` 只在证据确凿时下结论：
  - `halts`：在 `limit` 步内停机；
  - `loops`：执行到 `while V` 时 V ≠ 0，而这个循环体里没有任何语句写 V（`writtenIn`），V 就永远不会变成 0；
  - 其余情况老实回答 `unknown`。
- `BB_MULTIPLY` 为课本图 12.4（Z ← X × Y，X 被清零，Y 借 W 恢复）；`BB_COPY` 为借助 T 把 X 复制到 Y 而保留 X 的程序。

## 3. 停机问题演示 `halting.ts`

- 程序即数据：`encodeProgram(text)` 把每个字符的 ASCII 码（十进制）依次拼接成一个 `bigint`，与课件“把程序编码成一个数”的说法一致。
- 四个样例程序 `SAMPLE_PROGRAMS`（两个会停、两个不停），各自在“以自己的编码为输入”时的结果由 `decideTermination` 实际运行得出。
- 五个候选判定器 `DECIDERS`，每个都是一条明确的规则，返回 1（会停）或 0（不停）以及理由：
  - 乐观派：一律 1；悲观派：一律 0；
  - 查循环派：代码里出现 `while` 就回答 0；
  - 试跑派：以程序自己的编码为输入试跑 `SIM_BUDGET = 1000` 步，停了回答 1，否则 0；
  - 分析派：用 `decideTermination` 能证明死循环就回答 0，否则回答 1。
  - 试跑派与分析派在四个样例上全部判断正确，用来说明“在样例上正确”不等于“对所有程序正确”。
- 对角构造 `buildNewHalting(D)`：程序第一行 `X = halting(Y)` 调用 D，后面是 `while X not 0 do; end;`。`runProgram` 运行它时，第一行真的去问 D，循环部分由 `decideTermination` 真正执行。
  - 约定：试跑派试跑 new_halting 时必须先试跑对自己的调用，预算在第一行就用完，所以回答 0；分析派在调用返回前不知道 X，证明不了死循环，所以回答 1。
- `diagonalize(D)` 给出 D 的回答、new_halting 实际行为与是否矛盾；单测断言五个判定器全部被拆穿。`diagonalTable(D)` 把样例程序与 new_halting 两两实际运行，得到对角线表格。

## 4. 旅行商 `tsp.ts`

- 地图 `TspMap = { names, dist }`，`dist` 为对称矩阵。`COURSE_MAP` 是课件 4 座城市 A、B、C、D 的图，最短环游 A→B→C→D→A，长 13。
- `mapFromPoints` 用欧氏距离并四舍五入到 0.1。
- 路线计数：从城市 0 出发，正反两个方向算同一条，`countTours(n) = (n − 1)! / 2`（n ≥ 3）。课件写作 (N − 1)!，这里在关卡中写明“倒着走算同一条”。
- `enumerateTours` 只枚举每对正反路线中的一条；`bruteForce` 返回最短路线、长度、检查过的路线数和全部长度。
- `log10Big` 对 `bigint` 取常用对数；`sciText` 写成 `4.35×10^10`，尾数取前三位有效数字（四舍五入，进到 10 时指数加一），小于 10^6 时直接写数字。
- `verifyWithinBudget(map, tour, budget)`：给一条路线，线性时间验证它是否合法且总长不超过预算，用来说明 NP“容易验证”。

## 5. RSA `rsa.ts`

- 全部运算使用 `bigint`。`mod` 总是返回非负余数。
- `egcdTable(a, b)`：扩展欧几里得的逐行表 `{ q, r, s, t }`，满足 `r = s·a + t·b`；`egcd` 取余数为 gcd 的那一行。`modInverse(a, m)` 在 gcd ≠ 1 时返回 `null`。
- `modPow` 为平方-乘算法；`powPlan(base, exp, m)` 从左到右给出“乘一次底数 / 平方”的步骤，每步记录当前指数 k 与值，供关卡的表盘一步步演示。
- `makeKeys(p, q, e)` 依次检查 p、q 为素数且不相等、`1 < e < φ`、`gcd(e, φ) = 1`，返回 `{ n, φ, e, d }` 或错误码。`encrypt` 在 `m ≥ n` 时抛 `RangeError`。
- `COURSE_KEYS`：p = 5、q = 19，n = 95，φ = 72，e = 5，d = 29。教材第 12 章用的是 p = 7、q = 13（n = 91）；在那里 e = 5 的公钥自己就能开锁，因为每个数在模 91 下的 25 次方都等于它自己，演示不出“没有私钥就打不开”，所以关卡换了素数。单测同时覆盖教材例子 23 → 4 → 23，以及两组密钥下每个明文都能还原。

## 6. 关卡如何使用引擎

| 关卡 | 判题依据 |
|---|---|
| T01 | 预测与 `runTm(ADD_ONE_MACHINE)` 的结果比对；玩家状态表在公开与隐藏纸带上实际运行，检查结果为取反且读写头停在右端 `*`。 |
| T02 | 解析玩家程序，在公开与隐藏输入上运行（上限 20000 步），检查复制或乘法结果。 |
| T03 | 每个尝试过的判定器：玩家对“D 怎么回答”“new_halting 实际怎样”的判断与 `diagonalize` 比对；至少拆穿 3 个，其中包括一个在样例上全对的；结论由引擎结果推出。 |
| T04 | 两张地图的路线用 `validTour` 与 `bruteForce` 检查；两道估算题由 `countTours`、`log10Big` 现算。 |
| T05 | n、φ 与 p、q 现算比对；e 由 `makeKeys` 检查；d 与 `modInverse` 比对；密文与明文由 `modPow` 现算，朋友的回信用玩家自己的公钥加密。 |
| S-THEORY | 沙盒，判题总是通过；自动演示为空。 |
