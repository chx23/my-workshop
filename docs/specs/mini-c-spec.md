# Mini-C 语言、编译管线与四段映射规格（`src/computing/compiler/`）

> **状态**：Stage 0 冻结契约。本规格衔接 [docs/specs/cs-risc-isa.md](./cs-risc-isa.md)，供 Wave 2 `author-compiler` 实现无黑箱的四段可视化编译器。

---

## 1. 设计目标

Mini-C 是服务于《计算机科学基础》Ch4（算法）与 Ch5（编程语言、解析树、值传递/引用传递、递归）的精炼教学 C 子集。所有程序**必须**完整经过：

`Source Code → Lexer (Tokens) → Parser (AST) → CodeGen (CS-RISC-16 Assembly) → CS-RISC Assembler → CS-RISC Machine`

严禁编写绕过汇编与 CS-RISC-16 虚拟机的直接 AST 解释器。

---

## 2. 词法规格（`lexer.ts`）

- **关键字**：`int`、`ref`、`if`、`else`、`while`、`return`
- **内置函数标识符**：`out`、`outc`、`in`、`pixel`
- **运算符**：`+`、`-`、`*`、`/`、`%`、`==`、`!=`、`<`、`<=`、`>`、`>=`、`&&`、`||`、`!`、`=`、`&`
- **分隔符**：`(`、`)`、`{`、`}`、`[`、`]`、`,`、`;`
- **字面量**：十进制与十六进制整数字面量（`0..65535`）
- **注释**：单行 `// ...` 与块注释 `/* ... */`
- 每个 `Token` 必须携带精确源码位置 `Span { start, end, line, col }`，供 UI 悬停双向高亮。

---

## 3. 语法与类型规格（`parser.ts`）

### 3.1 核心 BNF 摘要
```ebnf
Program    := (GlobalVarDecl | FnDecl)*
GlobalVar  := 'int' IDENT ('[' INT_LIT ']' | ('=' Expr)?) ';'
FnDecl     := 'int' IDENT '(' ParamList? ')' Block
Param      := ('ref')? 'int' IDENT
Block      := '{' Stmt* '}'
Stmt       := VarDecl | IfStmt | WhileStmt | ReturnStmt | ExprStmt | Block
VarDecl    := 'int' IDENT ('[' INT_LIT ']' | ('=' Expr)?) ';'
IfStmt     := 'if' '(' Expr ')' Stmt ('else' Stmt)?
WhileStmt  := 'while' '(' Expr ')' Stmt
ReturnStmt := 'return' Expr? ';'
```

### 3.2 运算符优先级（由低到高）
1. 赋值：`=`（右结合，左值支持普通变量、`ref` 形参、数组元素 `arr[i]`）
2. 逻辑或：`||`（短路求值，产生 `0` 或 `1`）
3. 逻辑与：`&&`（短路求值，产生 `0` 或 `1`）
4. 相等性：`==`、`!=`
5. 关系：`<`、`<=`、`>`、`>=`（有符号 16 位比较）
6. 加减：`+`、`-`
7. 乘除模：`*`、`/`、`%`
8. 一元前缀：`-`、`!`、`&`（取变量或数组元素地址，用于向 `ref int` 形参传参）
9. 后缀：函数调用 `f(args...)`、数组下标 `arr[expr]`
10. 基本项：整数字面量、标识符、`( Expr )`

---

## 4. CS-RISC-16 代码生成与 ABI 对齐（`codegen.ts`）

严格遵循 [docs/specs/cs-risc-isa.md](./cs-risc-isa.md) 第 7 节 ABI：
1. **程序入口**：在 `0x000` 生成全局变量初始化代码（如有）、`CALL main`、`HLT`。
2. **全局变量与全局数组**：自 `0x600` 起顺序分配静态地址。
3. **局部标量与局部数组**：
   - 在函数序言中通过 `SUB SP, SP, Rtmp` 一次性分配总槽位数 `N`。
   - 局部标量位于 `[FP - offset]`；局部数组 `int a[K]` 占连续 `K` 个槽位，基址为 `FP - baseOffset`，元素 `a[i]` 地址为 `(FP - baseOffset) + i`。
4. **值传递 vs 引用传递（Ch5 核心考点）**：
   - 值形参 `int x`：调用方将实参值压栈；函数内直接读写 `[FP + 2 + idx]`。
   - 引用形参 `ref int x`：调用方传入 `&var`（即变量在内存中的 12 位地址，或另一个 `ref` 参数持有的地址）；函数内读取 `x` 时先 `LDR R1, [FP + 2 + idx]` 取地址再 `LDR R0, [R1 + 0]`；写入 `x` 时 `LDR R1, [FP + 2 + idx]` 再 `STR R0, [R1 + 0]`。
5. **取模 `%` 与关系比较**：
   - `a % b` 生成 `DIV` → `MUL` → `SUB`（与 C 向零截断语义一致）。
   - `a < b` 使用 `CMP Ra, Rb; JL`；`a >= b` 使用 `CMP Ra, Rb; JGE`；`a > b` 与 `a <= b` 交换操作数后复用 `JL` / `JGE`。
6. **内置函数映射**：
   - `out(e)` → 计算 `e` 到 `R0`，生成 `OUT R0`（等价 `ST R0, [0xE00]`）。
   - `outc(e)` → 计算 `e` 到 `R0`，生成 `ST R0, [0xE01]`。
   - `in()` → `LD R0, [0xE02]`。
   - `pixel(x, y, c)` → 计算地址 `0xF00 + (y & 15) * 16 + (x & 15)` 并将 `c & 15` 经 `STR` 写入显存。

---

## 5. 四段联动映射契约（`pipeline.ts`）

`compileMiniC(source: string)` 返回结构化结果，支持 UI 四面板联动高亮：
- `tokens`: `Token[]`（含 `span`）
- `ast`: `ProgramNode | null`（每个节点含唯一 `nodeId` 与 `span`）
- `assembly`: `string`（带可读源码注释与函数/语句标注）
- `sourceMap`: `{ astNodeId: string; sourceSpan: Span; asmStartLine: number; asmEndLine: number; addrStart: number; addrEnd: number }[]`
- `assembled`: 来自 `src/computing/risc/assembler.ts` 的真实汇编产物
- `diagnostics`: `{ stage: 'lexer' | 'parser' | 'semantic' | 'assembler'; message: string; span?: Span }[]`

---

## 6. 编译器 6 关课程清单

| 关卡 | 主题 | 验收目标 |
|---|---|---|
| `C01` | 表达式、优先级与解析树 | 含括号与乘加混合表达式输出准确数值，并可观察 AST 求值顺序 |
| `C02` | 结构化分支与循环（GCD） | 用 `if/else` 与 `while` 在多组输入上输出正确最大公约数 |
| `C03` | 数组与插入排序 | 对数组执行插入排序并按升序输出全部元素 |
| `C04` | 值传递 vs 引用传递 | 使用 `ref int` 与 `&` 实现原地交换/累加，修改调用方变量 |
| `C05` | 递归与调用栈帧 | 递归函数在多组测试输入上输出正确结果并展开真实栈帧 |
| `C06` | 像素图形算法挑战 | 用循环与 `pixel(x, y, c)` 在 `16×16` MMIO 显存绘制目标几何图案 |
