# CS-RISC-16 指令集架构、内存映射与调用约定（冻结规格）

> **状态**：Stage 0 冻结契约。Wave 1（`src/computing/risc/`）与 Wave 2（`src/computing/compiler/`）必须 **100% 严格对齐** 本规格的每一个地址、寄存器编号、指令编码、标志位定义与栈帧 ABI。

---

## 1. 体系结构概览

- **字长**：16 位数据字（寄存器与数据内存均存无符号 `0x0000..0xFFFF`，有符号操作按 16 位二进制补码 `-32768..+32767` 解释）。
- **地址空间**：统一冯·诺依曼 **4096 字（12 位地址 `0x000–0xFFF`）**。
- **指令宽度**：定长 **32 位指令字**（每条指令占代码区 1 个地址槽，`PC` 每次顺序取指加 `+1`）。
- **微架构周期**：3 阶段周期精确状态机：`FETCH → DECODE → EXECUTE`（每条指令 3 微拍，也可按指令单步或带预算连续执行）。

---

## 2. 统一内存映射表（`0x000–0xFFF`）

| 地址范围 | 大小（字） | 区域名称 | 用途与硬件行为 |
|---|---|---|---|
| `0x000 – 0x5FF` | 1536 | **Code**（代码区） | 存放 32 位编码指令字；`PC` 从 `0x000` 启动；顺序取指 `PC = (PC + 1) & 0xFFF` |
| `0x600 – 0x9FF` | 1024 | **Data**（静态/数组数据区） | 全局变量、静态数组、`.data`/`.word` 常量（16 位字） |
| `0xA00 – 0xDFF` | 1024 | **Stack**（硬件栈区） | **满递减栈**（Full-Descending），`SP` 初始值 `0xDFF`，向低地址 `0xA00` 增长 |
| `0xE00` | 1 | **MMIO `OutNum`** | 写入 16 位值立即追加到数值输出流（支持有符号/无符号展示）；读取返回最近写入值 |
| `0xE01` | 1 | **MMIO `OutChar`** | 写入低 8 位作为 ASCII 字符追加到终端文本流；读取返回最近写入值 |
| `0xE02` | 1 | **MMIO `In`** | 读取从输入缓冲队列队首弹出 1 个 16 位字（队空返回 `0`）；写入忽略 |
| `0xE03 – 0xEFF` | 253 | 保留 MMIO | 读返回 `0`，写忽略 |
| `0xF00 – 0xFFF` | 256 | **MMIO `16×16` Framebuffer** | 地址 `0xF00 + y * 16 + x`（`x, y ∈ 0..15`）；低 4 位（`0..15`）映射 16 色调色板，`0` 为底色 |

---

## 3. 寄存器组与 4 位寄存器编码

| 4 位编码 | 名称 | 位宽 | 复位初值 | 角色与约定 |
|---|---|---|---|---|
| `0` (`0x0`) | `R0` | 16 位 | `0x0000` | 通用寄存器 / **函数返回值** / Caller-saved |
| `1` (`0x1`) | `R1` | 16 位 | `0x0000` | 通用寄存器 / Caller-saved |
| `2` (`0x2`) | `R2` | 16 位 | `0x0000` | 通用寄存器 / Caller-saved |
| `3` (`0x3`) | `R3` | 16 位 | `0x0000` | 通用寄存器 / Caller-saved |
| `4` (`0x4`) | `R4` | 16 位 | `0x0000` | 通用寄存器 / Callee-saved |
| `5` (`0x5`) | `R5` | 16 位 | `0x0000` | 通用寄存器 / Callee-saved |
| `6` (`0x6`) | `R6` | 16 位 | `0x0000` | 通用寄存器 / Callee-saved |
| `7` (`0x7`) | `R7` | 16 位 | `0x0000` | 通用寄存器 / Callee-saved |
| `8` (`0x8`) | `SP` | 12 位 | `0x0DFF` | 硬件栈指针（允许用于 `MOV`/`ADD`/`SUB`/`LDR`/`STR`） |
| `9` (`0x9`) | `FP` | 12 位 | `0x0DFF` | 栈帧基址指针（允许用于 `PUSH`/`POP`/`MOV`/`ADD`/`LDR`/`STR`） |
| `10` (`0xA`) | `PC` | 12 位 | `0x0000` | 程序计数器（由控制流指令更新） |

**其他内部状态寄存器**：
- `IR`：32 位当前指令字
- `FLAGS`：
  - `Z`（Zero）：结果低 16 位等于 `0`
  - `C`（Carry / Borrow）：`ADD` 时为无符号进位（`ua + ub > 0xFFFF`）；`SUB`/`CMP` 时为无符号借位（`ua < ub`）；移位时为最后移出的位
  - `N`（Negative）：结果 bit 15 为 `1`（补码负数）
  - `V`（Signed Overflow）：有符号补码溢出
    - `ADD`：`(((~(ua ^ ub) & (ua ^ res)) & 0x8000) !== 0)`
    - `SUB`/`CMP`：`((((ua ^ ub) & (ua ^ res)) & 0x8000) !== 0)`

---

## 4. 32 位定长指令编码格式

### 格式 A（标准三地址 / 访存 / 移位 / 分支格式）
```text
 31      26 25   22 21    18 17    14 13   12 11              0
+----------+-------+--------+--------+-------+-----------------+
|  op (6)  | rd(4) | rs1(4) | rs2(4) | md(2) |    imm12 (12)   |
+----------+-------+--------+--------+-------+-----------------+
```
- `imm12`：直接寻址/跳转目标为无符号 12 位地址 `0x000..0xFFF`；`LDR`/`STR` 偏移为 **12 位有符号补码** `-2048..+2047`；`SHIFT` 为无符号移位量 `0..15`。

### 格式 B（仅 `MOVI` 使用，16 位全宽度立即数）
```text
 31      26 25   22 21     16 15                              0
+----------+-------+---------+---------------------------------+
|  op (6)  | rd(4) |  0 (6)  |           imm16 (16)            |
+----------+-------+---------+---------------------------------+
```

---

## 5. 完整 24 操作码指令表（覆盖全部 31 助记符）

| Opcode | 助记符（Mode） | 汇编语法 | 编码字段 | 语义 | 影响 FLAGS |
|---|---|---|---|---|---|
| `0x00` | `NOP` | `NOP` | 全 0 | 空操作 | 无 |
| `0x01` | `HLT` | `HLT` | 全 0 | 正常停机（`halted = true`） | 无 |
| `0x02` | `MOVI` | `MOVI Rd, imm` | Format B: `rd, imm16` | `Reg[rd] = imm16 & 0xFFFF` | 无 |
| `0x03` | `MOV` | `MOV Rd, Rs` | `rd, rs1` | `Reg[rd] = Reg[rs1]` | 无 |
| `0x04` | `LD` | `LD Rd, [addr]` | `rd, imm12` | `Reg[rd] = readMem(imm12)` | 无 |
| `0x05` | `ST` | `ST Rs, [addr]` | `rs1, imm12` | `writeMem(imm12, Reg[rs1])` | 无 |
| `0x06` | `LDR` | `LDR Rd, [Rb + off]` | `rd, rs1=Rb, imm12=s12(off)` | `Reg[rd] = readMem((Reg[rs1] + s12) & 0xFFF)` | 无 |
| `0x07` | `STR` | `STR Rs, [Rb + off]` | `rs1=Rb, rs2=Rs, imm12=s12(off)` | `writeMem((Reg[rs1] + s12) & 0xFFF, Reg[rs2])` | 无 |
| `0x08` | `ADD` | `ADD Rd, Ra, Rb` | `rd, rs1=Ra, rs2=Rb` | `Reg[rd] = (Ra + Rb) & 0xFFFF` | `Z,C,N,V` |
| `0x09` | `SUB` | `SUB Rd, Ra, Rb` | `rd, rs1=Ra, rs2=Rb` | `Reg[rd] = (Ra - Rb) & 0xFFFF` | `Z,C,N,V` |
| `0x0A` | `MUL` | `MUL Rd, Ra, Rb` | `rd, rs1=Ra, rs2=Rb` | `Reg[rd] = (i16(Ra) * i16(Rb)) & 0xFFFF` | `Z,C,N,V` |
| `0x0B` | `DIV` | `DIV Rd, Ra, Rb` | `rd, rs1=Ra, rs2=Rb` | 若 `Rb==0` 触发 `DIV_BY_ZERO` 故障；否则向零截断有符号除法 | `Z,C=0,N,V` |
| `0x0C` | `AND` | `AND Rd, Ra, Rb` | `rd, rs1=Ra, rs2=Rb` | `Reg[rd] = Ra & Rb` | `Z,N,C=0,V=0` |
| `0x0D` | `OR` | `OR Rd, Ra, Rb` | `rd, rs1=Ra, rs2=Rb` | `Reg[rd] = Ra \| Rb` | `Z,N,C=0,V=0` |
| `0x0E` | `XOR` | `XOR Rd, Ra, Rb` | `rd, rs1=Ra, rs2=Rb` | `Reg[rd] = Ra ^ Rb` | `Z,N,C=0,V=0` |
| `0x0F` | `NOT` | `NOT Rd, Ra` | `rd, rs1=Ra` | `Reg[rd] = (~Ra) & 0xFFFF` | `Z,N,C=0,V=0` |
| `0x10` | `SHIFT` (`md=0:SHL`, `1:SHR`, `2:SAR`, `3:ROR`) | `SHL/SHR/SAR/ROR Rd, Ra, n` | `rd, rs1=Ra, md, imm12=n&15` | 逻辑左/右移、算术右移、16 位循环右移 | `Z,C,N,V=0` |
| `0x11` | `CMP` | `CMP Ra, Rb` | `rs1=Ra, rs2=Rb` | 计算 `Ra - Rb` 仅更新标志，不改寄存器 | `Z,C,N,V` |
| `0x12` | `JMP` | `JMP target` | `imm12` | `PC = imm12` | 无 |
| `0x13` | `JCC` (`md=0:JZ`, `1:JNZ`, `2:JL`, `3:JGE`) | `JZ/JNZ/JL/JGE target` | `md, imm12` | `JZ: Z`; `JNZ: !Z`; `JL: N !== V`; `JGE: N === V` | 无 |
| `0x14` | `PUSH` | `PUSH Rs` | `rs1=Rs` | 若 `SP <= 0xA00` 故障 `STACK_OVERFLOW`；否则 `SP -= 1; Mem[SP] = Reg[rs1]` | 无 |
| `0x15` | `POP` | `POP Rd` | `rd=Rd` | 若 `SP >= 0xDFF` 故障 `STACK_UNDERFLOW`；否则 `Reg[rd] = Mem[SP]; SP += 1` | 无 |
| `0x16` | `CALL` | `CALL target` | `imm12` | 若 `SP <= 0xA00` 故障 `STACK_OVERFLOW`；否则压入当前 `PC`（下条指令地址）并 `PC = imm12` | 无 |
| `0x17` | `RET` | `RET` | 全 0 | 若 `SP >= 0xDFF` 故障 `STACK_UNDERFLOW`；否则弹栈至 `PC` | 无 |

**内置汇编器别名（不新增硬件操作码）**：
- `OUT Rs`：直接汇编为 `ST Rs, [0xE00]`（向 MMIO 数值端口输出，教学上直观展示 `OUT` 即内存映射 I/O）。
- `[Rb]` 等价于 `[Rb + 0]`；`[Rb - k]` 等价于 `[Rb + (-k)]`。

---

## 6. 汇编语法与伪指令

- 注释：`;` 或 `//` 至行尾；大小写不敏感（助记符、寄存器与伪指令不区分大小写；标签区分大小写）。
- 标签定义：`label:`（可独立占行或位于指令之前）。
- 立即数：十进制（如 `42`、`-1`）、十六进制（如 `0xF00`）、二进制（如 `0b1010`）。
- 伪指令：
  - `.org addr`：设置当前代码或数据段的汇编地址。
  - `.data [addr]`：切换至数据段（省略地址时默认 `0x600`）。
  - `.text [addr]`：切回代码段（省略地址时默认当前代码指针）。
  - `.word v1, v2, ...`：在当前数据段按序写入 16 位常量，标签自动绑定首地址。

---

## 7. 函数调用约定与栈帧 ABI（Wave 1 与 Wave 2 共同遵守）

1. **参数压栈顺序**：调用方（Caller）按**从右到左**顺序压入实参（先压 `arg_{k-1}`，最后压 `arg_0`），随后执行 `CALL fn`。
2. **返回值**：被调用方（Callee）将结果写入 `R0`。
3. **函数序言（Prologue）与尾声（Epilogue）**：
   ```asm
   fn:
     PUSH FP
     MOV FP, SP
     ; 若需要 N 个局部字槽位（局部变量/局部数组）：
     MOVI R1, N
     SUB SP, SP, R1
     ...
   fn_ret:
     ; 返回值已在 R0
     MOV SP, FP
     POP FP
     RET
   ```
4. **调用方清栈**：`CALL fn` 返回后，若传入 `k > 0` 个实参，由 Caller 用 `MOVI R1, k; ADD SP, SP, R1` 回收参数槽（不破坏 `R0`）。
5. **栈帧相对 `FP` 布局（满递减）**：
   ```text
   高地址
   | ...            |
   | [FP + 2 + i]   | 第 i 个形参（i = 0 为首参数）
   | [FP + 1]       | 返回地址 RA（CALL 自动压入）
   | [FP + 0]       | 调用方旧 FP（PUSH FP 压入）  <-- 当前 FP
   | [FP - 1]       | 第 0 个局部变量槽
   | [FP - 2]       | 第 1 个局部变量槽
   | ...            |                              <-- 当前 SP
   低地址
   ```
6. **引导入口**：Mini-C 编译输出统一从 `0x000` 开始：`CALL main` 后紧跟 `HLT`。

---

## 8. 故障与运行预算

运行期明确报告以下结构化 `fault` 并立即停机（`halted = true`）：
- `DIV_BY_ZERO`、`STACK_OVERFLOW`、`STACK_UNDERFLOW`、`INVALID_OPCODE`、`INVALID_PC`、`STEP_LIMIT_EXCEEDED`。
- `runMachine(state, maxInstructions = 50000)` 必须强制步数预算上限，避免死循环卡死主线程。

---

## 9. `src/computing/risc/` 推荐导出接口（供 Wave 2 Compiler 导入）

- `isa.ts`：`MEM_MAP`、`REG`、`OPCODES`、`SHIFT_MODES`、`JCC_MODES`、`encodeInstruction`、`decodeInstruction`、`formatInstruction`、`toU16`、`toI16`
- `assembler.ts`：`assemble(source: string): AssembleResult`（含 `ok`, `instructions`, `dataWrites`, `labels`, `lineToAddr`, `addrToLine`, `diagnostics`）
- `machine.ts`：`createMachine(program, options?)`、`stepPhase(state)`、`stepInstruction(state)`、`runMachine(state, maxSteps?)`、`MachineState`、`CallFrameSnapshot`
