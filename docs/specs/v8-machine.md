# V8 课本机器规格（Brookshear 附录 C）

> 实现：`src/worlds/cpu/engine/v8.ts`。测试：`tests/unit/cpu-engines.test.ts`。
> 使用者：cpu 世界 V01–V04。CS-RISC-16 的规格另见 [cs-risc-isa.md](./cs-risc-isa.md)，两台机器互不依赖。

## 1. 机器

| 项 | 规格 |
|---|---|
| 寄存器 | 16 个 8 位寄存器 `R0`–`RF`，复位为 `00` |
| 内存 | 256 个字节单元，地址 `00`–`FF`，复位为 `00` |
| 指令 | 2 字节定长，大端：高字节在地址 `a`，低字节在 `a+1` |
| PC | 8 位；取指后 `PC ← PC + 2`（按 256 回绕） |
| IR | 16 位，保存刚取出的指令 |
| 状态 | 不可变：`stepV8Phase` / `stepV8` / `runV8` 每次返回新对象 |

## 2. 机器周期

`FETCH → DECODE → EXECUTE`，`stepV8Phase` 每次走一个阶段，`stepV8` 走完一条指令。

- **FETCH**：`IR ← mem[PC]·mem[PC+1]`，`PC ← PC + 2`。
- **DECODE**：拆出操作码和操作数。无效指令在这一步停机，`fault.code = 'INVALID_INSTRUCTION'`。
- **EXECUTE**：执行指令。跳转只改 PC；`HALT` 把 `halted` 置为真。

`runV8(state, limit = 1000)` 最多执行 `limit` 条指令。超出时停机，`fault.code = 'STEP_LIMIT'`。

每个阶段都写 `trace`，界面靠它画动画。字段有 `readRegs`、`writeReg`、`memAddrs`、`memKind` 和中文 `summary`。

## 3. 指令表

记法：`R`、`S`、`T` 各是一个十六进制位（寄存器号），`XY` 是一个字节。

| 操作码 | 格式 | 助记符（本项目） | 含义 |
|---|---|---|---|
| 1 | `1RXY` | `LOAD R, [XY]` | `R ← mem[XY]` |
| 2 | `2RXY` | `LOAD R, XY` | `R ← XY`（立即数） |
| 3 | `3RXY` | `STORE R, [XY]` | `mem[XY] ← R` |
| 4 | `40RS` | `MOVE R, S` | `S ← R`（复制）；第二位必须是 0 |
| 5 | `5RST` | `ADD R, S, T` | `R ← S + T`，8 位补码加法，溢出时回绕 |
| 6 | `6RST` | `ADDF R, S, T` | `R ← S + T`，按 §4 的 8 位浮点数相加 |
| 7 | `7RST` | `OR R, S, T` | `R ← S OR T` |
| 8 | `8RST` | `AND R, S, T` | `R ← S AND T` |
| 9 | `9RST` | `XOR R, S, T` | `R ← S XOR T` |
| A | `AR0X` | `ROT R, X` | `R` 循环右移 `X` 位；第三位必须是 0 |
| B | `BRXY` | `JUMP R, XY` | 若 `R = R0`，则 `PC ← XY`。`R` 写 0 时总是成立，记作 `JUMP XY` |
| C | `C000` | `HALT` | 停机；后三位必须是 0 |

操作码 0、D、E、F 无效。`40RS`、`AR0X`、`C000` 的保留位不为 0 时也算无效（`decodeV8(w).valid === false`）。

`encodeV8({ op, r, s, t, xy })` 是 `decodeV8` 的逆运算。`MOVE` 的 `r` 是源寄存器、`s` 是目标寄存器，分别编码到第 3、4 位。`ROT` 的位数放在 `t`。

## 4. 8 位浮点数（`ADDF`）

格式：`符号 1 位 | 指数 3 位（余 4 码）| 尾数 4 位`，值 = `±0.mmmm₂ × 2^(eee−4)`。

- `decodeV8Float(0x6A)` = `+0.1010₂ × 2²` = `2.5`。
- `encodeV8Float(x)` 先规格化成 `0.1xxx` 的形式，再截断多出来的尾数位，即课本所说的截断误差。
- 结果超过 7.5 时取最大值 `0x7F`；下溢时得 `0`。

## 5. 程序文本格式（`assembleV8`）

每行最多写一条，下面几种写法可以混用：

```
80: 11A0          ; 地址前缀 + 4 位十六进制
    12 A1         ; 两个字节，用空格分开
84: LOAD R3, FF   ; 助记符（§3）
    05            ; 单个字节：数据
```

- `XY:` 设置写入地址。没写地址的行接在上一行之后；第一行默认从 `defaultStart` 开始。
- `;` 和 `//` 之后是注释。
- 一行里出现 `?` 时，报“这里还有 ?? 没有填写”，V04 的空格题就靠这一条。
- 同一个地址被写两次，每行只报一次“地址 XY 被写了两次”。
- 返回 `V8Program { ok, bytes, start, lineToAddr, addrToLine, diagnostics }`。`bootV8(program, { pc, memory, regs })` 用它生成初始机器。

## 6. 课程用例（都有测试）

| 用例 | 程序 | 结果 |
|---|---|---|
| 作业 2 | `00: 20A6 4001 5201 30A0 C000` | `R0 = A6`，`R1 = A6`，`R2 = 4C`，`[A0] = A6`，5 条指令后 `PC = 0A` |
| 课本 A0 程序 | `A0: 156C 166D 5056 306E C000` | `[6E] = [6C] + [6D]` |
| PickMax（2024 小测） | `80: 11A0 12A1 23FF 9423 2301 5443 5514 2080 8605 B698 31A2 C000 32A2 C000` | `[A2]` = 较大值。`x = C5`、`y = 72` 时 `x − y` 溢出，程序选了 `C5`，是题目要指出的缺陷 |
| 循环右移 | `ROT` 3 位 | `1011 0000 → 0001 0110` |
