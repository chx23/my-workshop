/**
 * Mini-C Compiler Progressive Levels (C01..C06) + Free Sandbox (S-COMPILER) and Independent Grader.
 * All levels align 1:1 with src/platform/catalog.ts and run strictly through:
 *   compileMiniC() -> assemble() -> createMachine() -> runMachine()
 * ZERO direct AST interpretation or hardcoded pass shortcuts.
 */

import { formatHex12, MEM_MAP, toI16, toU16 } from '../../cpu/engine/isa.ts';
import { createMachine, runMachine, type MachineState } from '../../cpu/engine/machine.ts';
import type { CompilerDiagnostic } from '../engine/lexer.ts';
import { compileMiniC, walkAst, type CompileResult } from '../engine/pipeline.ts';

export type CompilerLevelId = 'C01' | 'C02' | 'C03' | 'C04' | 'C05' | 'C06' | 'S-COMPILER';

export interface CompilerContrastSpec {
  readonly title: string;
  readonly courseRef: string;
  readonly leftTitle: string;
  readonly leftBody: string;
  readonly rightTitle: string;
  readonly rightBody: string;
  readonly takeaway: string;
}

export interface CompilerTestCase {
  readonly id: string;
  readonly label: string;
  readonly hidden: boolean;
  readonly inputs?: readonly number[];
  readonly maxSteps?: number;
  readonly verify: (machine: MachineState) => { readonly ok: boolean; readonly detail: string };
}

export interface CompilerLevelSpec {
  readonly id: CompilerLevelId;
  readonly isSandbox: boolean;
  readonly goalSummary: string;
  readonly ioContract: readonly string[];
  readonly hints: readonly string[];
  readonly contrast: CompilerContrastSpec;
  readonly defaultInputs: readonly number[];
  readonly starterSource: string;
  readonly referenceSource: string;
  readonly targetFramebuffer?: readonly number[];
  readonly structuralCheck?: (compiled: CompileResult) => {
    readonly ok: boolean;
    readonly detail: string;
  };
  readonly testCases: readonly CompilerTestCase[];
}

export interface CompilerCaseResult {
  readonly id: string;
  readonly label: string;
  readonly hidden: boolean;
  readonly passed: boolean;
  readonly detail: string;
  readonly cycles: number;
  readonly instructions: number;
  readonly maxCallDepth: number;
}

export interface CompilerGradeResult {
  readonly levelId: string;
  readonly passed: boolean;
  readonly passedCount: number;
  readonly totalCount: number;
  readonly diagnostics: readonly CompilerDiagnostic[];
  readonly cases: readonly CompilerCaseResult[];
  readonly summary: string;
}

export type CompilerDraftOrigin = 'user' | 'auto' | 'demo';

export interface CompilerDraftPayload {
  readonly source: string;
  readonly loadedFromDemo: boolean;
  readonly solvedBy?: CompilerDraftOrigin;
}

export function resolveCompilerDraftOrigin(draft: CompilerDraftPayload): CompilerDraftOrigin {
  if (draft.solvedBy === 'auto' || draft.solvedBy === 'demo' || draft.solvedBy === 'user') {
    return draft.solvedBy;
  }
  return draft.loadedFromDemo ? 'demo' : 'user';
}

export function parseCompilerDraft(raw: unknown): CompilerDraftPayload | null {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return { source: raw, loadedFromDemo: false };
  }
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    if (typeof rec.source === 'string' && rec.source.trim().length > 0) {
      const solvedBy: CompilerDraftOrigin | undefined =
        rec.solvedBy === 'user' || rec.solvedBy === 'auto' || rec.solvedBy === 'demo'
          ? rec.solvedBy
          : undefined;
      const loadedFromDemo = solvedBy !== undefined ? solvedBy === 'demo' : rec.loadedFromDemo === true;
      return solvedBy !== undefined
        ? { source: rec.source, loadedFromDemo, solvedBy }
        : { source: rec.source, loadedFromDemo };
    }
  }
  return null;
}

// ============================================================================
// Independent Mathematical Oracles
// ============================================================================

function i16TruncMod(a: number, b: number): number {
  const sa = toI16(a);
  const sb = toI16(b);
  const q = Math.trunc(sa / sb);
  return toI16(sa - q * sb);
}

function makeC01Case(id: string, a: number, b: number, c: number, hidden: boolean): CompilerTestCase {
  const expr1 = toI16(a + b * c);
  const expr2 = toI16((a + b) * c - i16TruncMod(a, 3));
  return {
    id,
    label: hidden ? `隐藏输入 (${a}, ${b}, ${c})` : `输入 a=${a}, b=${b}, c=${c}`,
    hidden,
    inputs: [toU16(a), toU16(b), toU16(c)],
    verify: (m) => {
      if (m.outNum.length !== 2) {
        return {
          ok: false,
          detail: `期望输出 2 个结果 [a + b * c, (a + b) * c - a % 3]，实际输出 ${m.outNum.length} 个`,
        };
      }
      const actual1 = toI16(m.outNum[0]);
      const actual2 = toI16(m.outNum[1]);
      if (actual1 !== expr1 || actual2 !== expr2) {
        return {
          ok: false,
          detail: `期望 [${expr1}, ${expr2}]，实际 [${actual1}, ${actual2}]`,
        };
      }
      return {
        ok: true,
        detail: `正确输出 [${actual1}, ${actual2}]（乘法/取模优先级与括号均准确）`,
      };
    },
  };
}

function mathGcd(a: number, b: number): number {
  let x = Math.abs(toI16(a));
  let y = Math.abs(toI16(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function makeC02Case(id: string, a: number, b: number, hidden: boolean): CompilerTestCase {
  const expected = mathGcd(a, b);
  return {
    id,
    label: hidden ? `隐藏测试 gcd(${a}, ${b})` : `gcd(${a}, ${b})`,
    hidden,
    inputs: [toU16(a), toU16(b)],
    verify: (m) => {
      if (m.outNum.length !== 1) {
        return {
          ok: false,
          detail: `期望输出 1 个最大公约数，实际输出 ${m.outNum.length} 个`,
        };
      }
      const actual = toI16(m.outNum[0]);
      if (actual !== expected) {
        return {
          ok: false,
          detail: `期望 gcd(${a}, ${b}) = ${expected}，实际输出 ${actual}`,
        };
      }
      return {
        ok: true,
        detail: `正确求得 gcd(${a}, ${b}) = ${actual}`,
      };
    },
  };
}

function makeC03Case(id: string, values: readonly number[], hidden: boolean): CompilerTestCase {
  const sorted = [...values].sort((x, y) => x - y);
  return {
    id,
    label: hidden ? `隐藏数组 (N=${values.length})` : `排序 [${values.join(', ')}]`,
    hidden,
    inputs: [values.length, ...values.map(toU16)],
    verify: (m) => {
      if (m.outNum.length !== sorted.length) {
        return {
          ok: false,
          detail: `期望输出 ${sorted.length} 个升序元素，实际输出 ${m.outNum.length} 个`,
        };
      }
      const actual = m.outNum.map(toI16);
      for (let i = 0; i < sorted.length; i += 1) {
        if (actual[i] !== sorted[i]) {
          return {
            ok: false,
            detail: `第 ${i} 项不匹配：期望 [${sorted.join(', ')}]，实际 [${actual.join(', ')}]`,
          };
        }
      }
      return {
        ok: true,
        detail: `插入排序升序输出 [${actual.join(', ')}] 完全匹配`,
      };
    },
  };
}

function makeC04Case(
  id: string,
  a: number,
  b: number,
  delta: number,
  hidden: boolean
): CompilerTestCase {
  const expectedA = toI16(b + delta);
  const expectedB = toI16(a);
  return {
    id,
    label: hidden
      ? `隐藏输入 (a=${a}, b=${b}, d=${delta})`
      : `swap(&a, &b) 后 addTo(&a, ${delta})：初值 (${a}, ${b})`,
    hidden,
    inputs: [toU16(a), toU16(b), toU16(delta)],
    verify: (m) => {
      if (m.stats.callCount < 3) {
        return {
          ok: false,
          detail: `须通过函数调用完成交换与累加（当前仅发生 ${m.stats.callCount} 次 CALL，期望 >= 3 次含 main/swap/addTo）`,
        };
      }
      if (m.outNum.length !== 2) {
        return {
          ok: false,
          detail: `期望输出 2 个数值 [a, b]，实际输出 ${m.outNum.length} 个`,
        };
      }
      const actualA = toI16(m.outNum[0]);
      const actualB = toI16(m.outNum[1]);
      if (actualA !== expectedA || actualB !== expectedB) {
        return {
          ok: false,
          detail: `期望 [a=${expectedA}, b=${expectedB}]，实际 [a=${actualA}, b=${actualB}]（提示：检查是否误用按值传递）`,
        };
      }
      return {
        ok: true,
        detail: `原地引用修改成功：输出 [${actualA}, ${actualB}]（CALL 次数 ${m.stats.callCount}）`,
      };
    },
  };
}

function mathFact(n: number): number {
  let acc = 1;
  for (let i = 2; i <= n; i += 1) {
    acc *= i;
  }
  return acc;
}

function makeC05Case(id: string, n: number, hidden: boolean): CompilerTestCase {
  const expected = mathFact(n);
  const minDepth = n >= 2 ? n + 1 : 2; // main + recursive fact frames
  return {
    id,
    label: hidden ? `隐藏输入 fact(${n})` : `fact(${n})`,
    hidden,
    inputs: [toU16(n)],
    verify: (m) => {
      if (m.outNum.length !== 1) {
        return {
          ok: false,
          detail: `期望输出 1 个阶乘结果，实际输出 ${m.outNum.length} 个`,
        };
      }
      const actual = toI16(m.outNum[0]);
      if (actual !== expected) {
        return {
          ok: false,
          detail: `期望 fact(${n}) = ${expected}，实际输出 ${actual}`,
        };
      }
      if (m.stats.maxCallDepth < minDepth) {
        return {
          ok: false,
          detail: `未检测到真实递归栈帧展开：fact(${n}) 峰值调用深度仅 ${m.stats.maxCallDepth}（期望 >= ${minDepth}）`,
        };
      }
      return {
        ok: true,
        detail: `fact(${n}) = ${actual}，真实调用栈峰值深度 ${m.stats.maxCallDepth} 层`,
      };
    },
  };
}

/**
 * Independent geometric pixel oracle for C06 (16x16 MMIO framebuffer 0xF00..0xFFF):
 * - Outer 1px border (x==0 || x==15 || y==0 || y==15): color 3 (Emerald)
 * - Center 2x2 core ((x==7 || x==8) && (y==7 || y==8)): color 4 (Steel Blue)
 * - Interior main & anti diagonals (x==y || x+y==15): color 5 (Amber Gold)
 * - Background elsewhere: color 0
 */
export function expectedC06Pixel(x: number, y: number): number {
  if (x === 0 || x === 15 || y === 0 || y === 15) return 3;
  if ((x === 7 || x === 8) && (y === 7 || y === 8)) return 4;
  if (x === y || x + y === 15) return 5;
  return 0;
}

export function buildC06TargetFramebuffer(): readonly number[] {
  const buf: number[] = [];
  for (let y = 0; y < MEM_MAP.FB_HEIGHT; y += 1) {
    for (let x = 0; x < MEM_MAP.FB_WIDTH; x += 1) {
      buf.push(expectedC06Pixel(x, y));
    }
  }
  return buf;
}

const C06_TARGET_FB = buildC06TargetFramebuffer();

function makeC06Case(): CompilerTestCase {
  return {
    id: 'C06-geom',
    label: '16×16 显存全像素校验（翡翠边框 + 琥珀双对角线 + 钢蓝中心核）',
    hidden: false,
    maxSteps: 50000,
    verify: (m) => {
      const mismatches: string[] = [];
      let nonZeroExpected = 0;
      for (let y = 0; y < MEM_MAP.FB_HEIGHT; y += 1) {
        for (let x = 0; x < MEM_MAP.FB_WIDTH; x += 1) {
          const exp = expectedC06Pixel(x, y);
          if (exp !== 0) nonZeroExpected += 1;
          const got = m.framebuffer[y * 16 + x] & 0xf;
          if (got !== exp) {
            if (mismatches.length < 4) {
              const addr = formatHex12(MEM_MAP.FB_START + y * 16 + x);
              mismatches.push(`(${x},${y})[${addr}] 期望色号 ${exp}，实际 ${got}`);
            } else {
              mismatches.push('...');
              break;
            }
          }
        }
        if (mismatches.length >= 5) break;
      }
      if (mismatches.length > 0) {
        return {
          ok: false,
          detail: `显存像素不匹配：${mismatches.join('；')}`,
        };
      }
      return {
        ok: true,
        detail: `全部 256 像素（含 ${nonZeroExpected} 个着色像素）完全匹配目标图案（MMIO 写 ${m.stats.mmioWrites} 次）`,
      };
    },
  };
}

// ============================================================================
// Level Definitions (C01..C06 + S-COMPILER)
// ============================================================================

export const COMPILER_LEVELS: readonly CompilerLevelSpec[] = [
  {
    id: 'C01',
    isSandbox: false,
    goalSummary:
      '读入三个整数 a、b、c，按准确运算符优先级分别输出 a + b * c 与 (a + b) * c - a % 3，并点击 AST 节点对照语法树与生成的 CS-RISC-16 汇编。',
    ioContract: [
      '依次调用 3 次 in() 读入有符号 16 位整数 a、b、c',
      '第 1 次 out(...) 输出 a + b * c',
      '第 2 次 out(...) 输出 (a + b) * c - a % 3',
      '尝试点击 AST 树中的 BinaryExpr (* / + / %)，观察源码与汇编的双向联动高亮',
    ],
    hints: [
      '在 Mini-C 10 级优先级中，乘除模 (* / %) 优先级高于加减 (+ -)，括号 (...) 可强制提升子表达式优先级。',
      '参考表达式：int r1 = a + b * c; int r2 = (a + b) * c - a % 3; 然后依次 out(r1); out(r2);',
      '取模 % 会被编译器翻译为 CS-RISC-16 的 DIV → MUL → SUB 三条指令（向零截断，与 C 语义一致）。',
    ],
    contrast: {
      title: '语法树与运算符优先级',
      courseRef: 'Ch5 p65–72',
      leftTitle: '无括号：a + b * c',
      leftBody:
        '乘号 * 优先级高于加号 +，语法分析器将 b * c 构建为深层子树，代码生成时先执行 MUL 再执行 ADD。',
      rightTitle: '加括号：(a + b) * c',
      rightBody:
        '括号显式改变语法树结构，使 a + b 成为左子树并优先求值，生成先 ADD、后 MUL 的不同指令序列。',
      takeaway:
        '同一串运算符的求值顺序由文法层次与语法树形状唯一决定——这正是 Ch5 语法分析消除二义性的核心机制。',
    },
    defaultInputs: [7, 3, 4],
    starterSource: `// C01: 表达式、优先级与语法树
// TODO: 修复第 2 个表达式：需要输出 (a + b) * c - a % 3
int main() {
  int a = in();
  int b = in();
  int c = in();
  int r1 = a + b * c;
  int r2 = a + b * c; // 请修改为 (a + b) * c - a % 3
  out(r1);
  out(r2);
  return 0;
}
`,
    referenceSource: `// C01 官方参考解：表达式优先级与语法树
int main() {
  int a = in();
  int b = in();
  int c = in();
  int r1 = a + b * c;
  int r2 = (a + b) * c - a % 3;
  out(r1);
  out(r2);
  return 0;
}
`,
    testCases: [
      makeC01Case('C01-1', 7, 3, 4, false),
      makeC01Case('C01-2', 10, 5, 2, false),
      makeC01Case('C01-3', 0, 8, 6, true),
      makeC01Case('C01-4', -5, 4, 3, true),
    ],
  },
  {
    id: 'C02',
    isSandbox: false,
    goalSummary:
      '使用 if/else 处理负数符号并用 while 实现欧几里得辗转相除法，对任意一对有符号整数输出非负最大公约数 gcd(|a|, |b|)。',
    ioContract: [
      '依次调用 2 次 in() 读入整数 a、b（可能为 0 或负数）',
      '使用 if/else 将负数转为非负绝对值',
      '使用 while (b != 0) 辗转取模计算最大公约数并调用 out(a) 输出',
    ],
    hints: [
      '先规范化符号：if (a < 0) { a = -a; } if (b < 0) { b = -b; }',
      '欧几里得算法循环：while (b != 0) { int t = a % b; a = b; b = t; }',
      '观察生成的汇编：if 对应 CMP + JZ，while 对应顶部循环标签 + CMP/JZ 跳出 + 底部 JMP 回跳。',
    ],
    contrast: {
      title: '结构化控制流 vs 底层条件跳转',
      courseRef: 'Ch4 / Ch5',
      leftTitle: '高级语言 if/else 与 while',
      leftBody:
        '程序员只描述逻辑条件与块边界，无需手动维护跳转标签或担心漏写无条件回跳。',
      rightTitle: 'CS-RISC-16 跳转指令',
      rightBody:
        '编译器自动生成唯一标签（__mc_while_start / __mc_else），将关系比较翻译为 CMP + JL/JGE/JZ/JMP。',
      takeaway:
        '结构化编程并非硬件新增的指令，而是编译器把“块与循环”稳定编译为条件跳转图的抽象成果。',
    },
    defaultInputs: [48, 18],
    starterSource: `// C02: 结构化分支与循环 (欧几里得 GCD)
// TODO: 处理负数并用 while (b != 0) 计算最大公约数
int main() {
  int a = in();
  int b = in();
  if (a < 0) {
    a = -a;
  }
  if (b < 0) {
    b = -b;
  }
  // 在此处补充 while (b != 0) 辗转相除循环
  out(a);
  return 0;
}
`,
    referenceSource: `// C02 官方参考解：欧几里得最大公约数 (GCD)
int main() {
  int a = in();
  int b = in();
  if (a < 0) {
    a = -a;
  } else {
    a = a;
  }
  if (b < 0) {
    b = -b;
  }
  while (b != 0) {
    int t = a % b;
    a = b;
    b = t;
  }
  out(a);
  return 0;
}
`,
    testCases: [
      makeC02Case('C02-1', 48, 18, false),
      makeC02Case('C02-2', 1071, 462, false),
      makeC02Case('C02-3', 17, 31, false),
      makeC02Case('C02-4', 0, 42, true),
      makeC02Case('C02-5', -84, 36, true),
    ],
  },
  {
    id: 'C03',
    isSandbox: false,
    goalSummary:
      '读入长度 n (1..16) 与 n 个有符号整数到局部数组 arr[16]，使用《计算机科学基础》Ch4 经典插入排序按升序排列并依次输出全部元素。',
    ioContract: [
      '先调用 in() 读入元素个数 n，再循环读入 n 个整数存入数组 arr',
      '使用插入排序将 arr[0..n-1] 按有符号升序排列',
      '依次调用 out(arr[0]) .. out(arr[n-1]) 输出排序结果',
    ],
    hints: [
      '插入排序外层循环 i 从 1 到 n - 1：记 key = arr[i]，j = i - 1。',
      '内层循环使用短路逻辑与：while (j >= 0 && arr[j] > key) { arr[j + 1] = arr[j]; j = j - 1; }，最后 arr[j + 1] = key;。',
      '短路求值 && 保证当 j == -1 时不会去读 arr[-1]，观察汇编中的 JZ short-circuit 分支！',
    ],
    contrast: {
      title: '数组下标抽象 vs 基址加偏移间接寻址',
      courseRef: 'Ch4 算法 / Ch2 寻址',
      leftTitle: 'Mini-C 数组访问 arr[j + 1]',
      leftBody:
        '声明 int arr[16] 后即可用任意下标表达式读写元素，编译器自动在当前栈帧预留连续 16 个槽位。',
      rightTitle: 'CS-RISC-16 栈基址计算',
      rightBody:
        '数组基址为 FP - baseOffset，访问 arr[i] 被编译为计算 (FP - baseOffset) + i 后经 LDR/STR 访存。',
      takeaway:
        '无论局部数组还是全局静态数组，硬件视角下都是一段连续地址空间 + 基址偏移算术。',
    },
    defaultInputs: [5, 9, 2, 7, 1, 5],
    starterSource: `// C03: 数组与 Ch4 经典插入排序
// TODO: 在输出前补充插入排序算法，使 arr[0..n-1] 按升序排列
int main() {
  int n = in();
  int arr[16];
  int i = 0;
  while (i < n) {
    arr[i] = in();
    i = i + 1;
  }

  // 在此处实现插入排序 (i = 1..n-1)

  i = 0;
  while (i < n) {
    out(arr[i]);
    i = i + 1;
  }
  return 0;
}
`,
    referenceSource: `// C03 官方参考解：Ch4 插入排序（含短路 && 与局部数组）
int main() {
  int n = in();
  int arr[16];
  int i = 0;
  while (i < n) {
    arr[i] = in();
    i = i + 1;
  }

  i = 1;
  while (i < n) {
    int key = arr[i];
    int j = i - 1;
    while (j >= 0 && arr[j] > key) {
      arr[j + 1] = arr[j];
      j = j - 1;
    }
    arr[j + 1] = key;
    i = i + 1;
  }

  i = 0;
  while (i < n) {
    out(arr[i]);
    i = i + 1;
  }
  return 0;
}
`,
    testCases: [
      makeC03Case('C03-1', [9, 2, 7, 1, 5], false),
      makeC03Case('C03-2', [10, -3, 0, -8], false),
      makeC03Case('C03-3', [42], true),
      makeC03Case('C03-4', [6, 5, 4, 3, 2, 1], true),
    ],
  },
  {
    id: 'C04',
    isSandbox: false,
    goalSummary:
      '修复初始代码中失效的按值传递 swap 与 addTo 函数：改为引用形参 ref int 并使用 &a、&b 传入地址，实现原地交换 a、b 并将新 a 加上 delta 后输出 [a, b]。',
    ioContract: [
      '读入三个整数 a、b、delta',
      '将 swap(ref int x, ref int y) 与 addTo(ref int target, int d) 改为引用传递',
      '在 main 中调用 swap(&a, &b) 和 addTo(&a, delta)，最终输出 out(a); out(b);',
      '单步执行时在右侧「实时调用栈帧」中观察 ref 参数如何保存 main 栈槽地址',
    ],
    hints: [
      '初始代码使用按值传递 (int x, int y)，swap 仅交换了自身栈帧中的副本，返回后 main 的 a、b 纹丝不动。',
      '修改函数签名：int swap(ref int x, ref int y) 与 int addTo(ref int target, int d)。',
      '修改调用处：swap(&a, &b); 与 addTo(&a, delta);，实参必须加 & 传递内存地址。',
    ],
    contrast: {
      title: '值传递 vs 引用传递',
      courseRef: 'Ch5 p51–60',
      leftTitle: '按值传递（int x）',
      leftBody:
        '调用方复制实参数值压入 [FP+2+i]，被调函数修改 x 只改动自己的参数槽，调用方原变量不受影响。',
      rightTitle: '按引用传递（ref int x + &var）',
      rightBody:
        '调用方压入变量地址 &a（如 0xDFC）；函数内通过 LDR R1,[FP+2] 取指针再经 LDR/STR [R1] 直接改写调用方栈槽。',
      takeaway:
        '在单步调试中对比 swap 栈帧里的 ref 地址与 main 栈帧中 a/b 的槽位地址，就能一眼看透 Ch5 引用传递的硬件本质。',
    },
    defaultInputs: [10, 25, 5],
    starterSource: `// C04: 值传递 vs 引用传递 (Ch5 p51-60)
// 下面代码误用了按值传递，运行后 a 和 b 不会被真正修改！
// TODO: 将 swap 与 addTo 改为 ref int 引用传递，并在调用处使用 &a、&b
int swap(int x, int y) {
  int t = x;
  x = y;
  y = t;
  return 0;
}

int addTo(int target, int d) {
  target = target + d;
  return 0;
}

int main() {
  int a = in();
  int b = in();
  int delta = in();
  swap(a, b);
  addTo(a, delta);
  out(a);
  out(b);
  return 0;
}
`,
    referenceSource: `// C04 官方参考解：使用 ref int 与 & 实现原地引用修改
int swap(ref int x, ref int y) {
  int t = x;
  x = y;
  y = t;
  return 0;
}

int addTo(ref int target, int d) {
  target = target + d;
  return 0;
}

int main() {
  int a = in();
  int b = in();
  int delta = in();
  swap(&a, &b);
  addTo(&a, delta);
  out(a);
  out(b);
  return 0;
}
`,
    structuralCheck: (compiled) => {
      if (!compiled.ast) {
        return { ok: false, detail: '缺少有效 AST' };
      }
      let refParamCount = 0;
      let addrOfCount = 0;
      walkAst(compiled.ast, (node) => {
        if (node.kind === 'Param' && node.byRef) refParamCount += 1;
        if (node.kind === 'UnaryExpr' && node.op === '&') addrOfCount += 1;
      });
      if (refParamCount < 2 || addrOfCount < 2) {
        return {
          ok: false,
          detail: '本关要求使用引用传递（至少声明 2 个 ref int 形参并通过 &var 传入地址）',
        };
      }
      return { ok: true, detail: `已检测到 ${refParamCount} 个 ref int 引用形参` };
    },
    testCases: [
      makeC04Case('C04-1', 10, 25, 5, false),
      makeC04Case('C04-2', 7, -4, 10, false),
      makeC04Case('C04-3', 0, 100, -25, true),
      makeC04Case('C04-4', -12, -30, 12, true),
    ],
  },
  {
    id: 'C05',
    isSandbox: false,
    goalSummary:
      '编写递归函数 fact(int n) 计算阶乘 n!（0 <= n <= 7）并输出结果，通过单步调试观察多层调用栈帧如何沿 FP 链逐层压栈与返回释放。',
    ioContract: [
      '调用 in() 读入非负整数 n（0 <= n <= 7）',
      '编写递归函数 fact(int n)（必须真实自我递归调用，不能用 while 循环冒充）',
      '调用 out(fact(n)) 输出 n!，验证真实调用栈峰值深度 >= n + 1（当 n >= 2）',
    ],
    hints: [
      '基本情况（Base Case）：if (n <= 1) { return 1; }，防止无限递归导致 STACK_OVERFLOW。',
      '递归关系：return n * fact(n - 1);。',
      '在右侧「实时调用栈帧」观察：每进入一层 fact，硬件栈依次压入参数 n、返回地址 RA、旧 FP，返回时再逐层 POP FP 与 RET。',
    ],
    contrast: {
      title: '递归调用栈帧 vs 迭代循环',
      courseRef: 'Ch4 / Ch5 递归',
      leftTitle: '递归函数 fact(n)',
      leftBody:
        '每次调用在硬件栈分配独立帧（保存独立 n、RA 与旧 FP），按后进先出 (LIFO) 顺序展开与回溯归约。',
      rightTitle: '单帧迭代循环',
      rightBody:
        '只在 main 的单个栈帧内原地覆写局部变量，空间复杂度 O(1)，但树形分治问题不如递归自然。',
      takeaway:
        '递归不是魔法：它完全依赖硬件栈指针 SP、帧指针 FP 与 CALL/RET 指令把未完成的计算上下文暂存在内存中。',
    },
    defaultInputs: [5],
    starterSource: `// C05: 递归与调用栈帧
// TODO: 补全递归函数 fact(n)，计算 n! (基本情况 n <= 1 已经写好)
int fact(int n) {
  if (n <= 1) {
    return 1;
  }
  // 请改为递归表达式：return n * fact(n - 1);
  return n;
}

int main() {
  int n = in();
  out(fact(n));
  return 0;
}
`,
    referenceSource: `// C05 官方参考解：递归阶乘与多层调用栈帧
int fact(int n) {
  if (n <= 1) {
    return 1;
  }
  return n * fact(n - 1);
}

int main() {
  int n = in();
  out(fact(n));
  return 0;
}
`,
    structuralCheck: (compiled) => {
      if (!compiled.ast) {
        return { ok: false, detail: '缺少有效 AST' };
      }
      let hasSelfRecursion = false;
      for (const decl of compiled.ast.declarations) {
        if (decl.kind !== 'FnDecl') continue;
        walkAst(decl.body, (node) => {
          if (node.kind === 'CallExpr' && !node.isBuiltin && node.callee === decl.name) {
            hasSelfRecursion = true;
          }
        });
      }
      if (!hasSelfRecursion) {
        return {
          ok: false,
          detail: '未检测到递归调用：请在函数内部递归调用自身（例如 fact(n - 1)）',
        };
      }
      return { ok: true, detail: '已检测到真实自递归函数结构' };
    },
    testCases: [
      makeC05Case('C05-1', 0, false),
      makeC05Case('C05-2', 1, false),
      makeC05Case('C05-3', 5, false),
      makeC05Case('C05-4', 6, true),
      makeC05Case('C05-5', 7, true),
    ],
  },
  {
    id: 'C06',
    isSandbox: false,
    goalSummary:
      '全栈图形挑战：使用循环与 pixel(x, y, c) 在 16×16 MMIO 显存 (0xF00..0xFFF) 绘制目标几何徽章——翡翠外框 (色号 3) + 琥珀双对角线 (色号 5) + 钢蓝中心 2×2 核 (色号 4)。',
    ioContract: [
      '外圈 1px 边框（x==0 || x==15 || y==0 || y==15）填充色号 3（翡翠绿）',
      '内部主/副对角线（x==y || x+y==15，不含边框与中心 2×2）填充色号 5（琥珀金）',
      '中心 2×2 核心（x∈{7,8} 且 y∈{7,8}）填充色号 4（钢蓝）',
      '其余背景像素保持色号 0；所有像素经由真实编译后的 STR 写入 0xF00..0xFFF',
    ],
    hints: [
      'pixel(x, y, c) 会被编译为地址计算 0xF00 + (y & 15) * 16 + (x & 15) 与 STR 显存写入指令。',
      '可以用一个 i = 0..15 的循环一次画完 4 条边框与 2 条对角线，最后再画 4 个中心核心像素覆盖交叉点。',
      '也可使用双重循环 y=0..15, x=0..15 按优先级顺序判断边框 → 中心 2×2 → 对角线。',
    ],
    contrast: {
      title: '高级图形接口 vs MMIO 显存映射',
      courseRef: 'Ch2 习题 20 / Ch5',
      leftTitle: 'Mini-C 图形调用 pixel(x, y, c)',
      leftBody:
        '只需关心二维坐标 (x, y) 与调色板色号 c，完全隐藏了一维线性显存偏移与位掩码计算。',
      rightTitle: 'CS-RISC-16 统一地址 MMIO',
      rightBody:
        '编译器将其展开为 SHL 4（×16）、ADD 与基址 0xF00 相加，最终用普通 STR 指令直接点亮屏幕像素。',
      takeaway:
        '从 Mini-C 源码 → 词法 → AST → CS-RISC 汇编 → 32 位机器字 → 冯·诺依曼 CPU → 显存像素，整个计算系统彻底贯通！',
    },
    defaultInputs: [],
    targetFramebuffer: C06_TARGET_FB,
    starterSource: `// C06: 像素图形算法挑战 (16x16 MMIO 显存 0xF00..0xFFF)
// 目标：翡翠边框(3) + 内部琥珀双对角线(5) + 钢蓝中心 2x2 核(4)
int main() {
  int i = 0;
  while (i < 16) {
    pixel(i, 0, 3); // 目前只画了顶边，请补全其余三条边、双对角线与中心核
    i = i + 1;
  }
  return 0;
}
`,
    referenceSource: `// C06 官方参考解：Mini-C -> CS-RISC-16 -> MMIO 16x16 显存全栈绘图
int main() {
  int i = 0;
  while (i < 16) {
    // 翡翠绿外框 (色号 3)
    pixel(i, 0, 3);
    pixel(i, 15, 3);
    pixel(0, i, 3);
    pixel(15, i, 3);
    // 琥珀金双对角线 (色号 5，避开外框)
    if (i > 0 && i < 15) {
      pixel(i, i, 5);
      pixel(15 - i, i, 5);
    }
    i = i + 1;
  }
  // 钢蓝中心 2x2 核 (色号 4)
  pixel(7, 7, 4);
  pixel(8, 7, 4);
  pixel(7, 8, 4);
  pixel(8, 8, 4);
  return 0;
}
`,
    testCases: [makeC06Case()],
  },
  {
    id: 'S-COMPILER',
    isSandbox: true,
    goalSummary:
      '自由编写任意 Mini-C 程序（支持全局/局部数组、ref int 引用传递、递归、out/outc/in 与 16×16 pixel 绘图），实时透视四段编译映射与调用栈帧。',
    ioContract: [
      '支持全部 Mini-C 语法与内置函数 out(e) / outc(e) / in() / pixel(x, y, c)',
      '点击任意 Token、AST 节点或汇编行体验双向联动高亮',
      '沙盒校验仅检查是否无编译错误并在步数预算内正常执行至 HLT 停机',
    ],
    hints: [
      '试试编写带 ref int 参数的排序辅助函数，或在循环中结合 in() 与 pixel(x, y, c) 创作动画图案。',
      '用单步 (Step) 或微拍 (Phase) 执行，可看到右侧调用栈帧与寄存器随 PC 实时变化。',
    ],
    contrast: {
      title: '四段透明编译管线',
      courseRef: 'Ch4 / Ch5 全景',
      leftTitle: '前端（词法 + 语法 AST）',
      leftBody:
        '把字符流切分为带行列位置的 Token 胶囊，再按 10 级优先级规约为结构化抽象语法树。',
      rightTitle: '后端（代码生成 + 汇编 + CPU）',
      rightBody:
        '严格按 Section 7 ABI 生成 CS-RISC-16 汇编并组装为 32 位机器字，在真 3 阶段 CPU 上运行。',
      takeaway:
        '没有任何隐藏的 AST 解释器——你在左侧敲下的每一行 C 代码，最终都变成了 0x000 起的真实机器指令。',
    },
    defaultInputs: [6, 10],
    starterSource: `// S-COMPILER 自由沙盒：同时演示 ref 引用传递、递归与 MMIO 像素绘图
int addBonus(ref int acc, int delta) {
  acc = acc + delta;
  return acc;
}

int fib(int n) {
  if (n <= 1) {
    return n;
  }
  return fib(n - 1) + fib(n - 2);
}

int main() {
  int n = in();
  int bonus = in();
  int ans = fib(n);
  addBonus(&ans, bonus);
  out(ans);

  int y = 0;
  while (y < 16) {
    int x = 0;
    while (x < 16) {
      if ((x + y) % 2 == 0) {
        pixel(x, y, 12);
      } else {
        pixel(x, y, 4);
      }
      x = x + 1;
    }
    y = y + 1;
  }
  return 0;
}
`,
    referenceSource: `// S-COMPILER 示例程序
int addBonus(ref int acc, int delta) {
  acc = acc + delta;
  return acc;
}

int fib(int n) {
  if (n <= 1) {
    return n;
  }
  return fib(n - 1) + fib(n - 2);
}

int main() {
  int n = in();
  int bonus = in();
  int ans = fib(n);
  addBonus(&ans, bonus);
  out(ans);

  int i = 0;
  while (i < 16) {
    pixel(i, i, 3);
    pixel(15 - i, i, 5);
    i = i + 1;
  }
  return 0;
}
`,
    testCases: [],
  },
];

export const COMPILER_LEVEL_BY_ID: Readonly<Record<string, CompilerLevelSpec>> = Object.fromEntries(
  COMPILER_LEVELS.map((lvl) => [lvl.id, lvl])
);

export function getCompilerLevel(levelId: string): CompilerLevelSpec {
  return COMPILER_LEVEL_BY_ID[levelId] ?? COMPILER_LEVELS[0];
}

/**
 * Grades a Mini-C program for a given level strictly by:
 *   1. Full 4-stage compilation via compileMiniC() (Lexer -> Parser -> CodeGen -> CS-RISC Assembler)
 *   2. Optional structural pedagogy checks (e.g. C04 uses ref int, C05 uses real recursion)
 *   3. Executing the real assembled 32-bit machine code on CS-RISC-16 across all public & hidden cases
 */
export function gradeCompilerLevel(levelId: string, source: string): CompilerGradeResult {
  const level = COMPILER_LEVEL_BY_ID[levelId];
  if (!level) {
    return {
      levelId,
      passed: false,
      passedCount: 0,
      totalCount: 0,
      diagnostics: [
        { stage: 'semantic', message: `未知 Mini-C 关卡编号 "${levelId}"` },
      ],
      cases: [],
      summary: `未知关卡 ${levelId}`,
    };
  }

  const compiled = compileMiniC(source);
  if (!compiled.ok || !compiled.assembled) {
    return {
      levelId,
      passed: false,
      passedCount: 0,
      totalCount: level.isSandbox ? 1 : level.testCases.length,
      diagnostics: compiled.diagnostics,
      cases: [],
      summary: `编译失败（${compiled.diagnostics.length} 处诊断），请修正语法或类型错误后重试`,
    };
  }

  if (level.isSandbox) {
    const machine = createMachine(compiled.assembled, { inputs: level.defaultInputs });
    runMachine(machine, 50000);
    const ok = machine.fault === null && machine.halted;
    return {
      levelId,
      passed: ok,
      passedCount: ok ? 1 : 0,
      totalCount: 1,
      diagnostics: [],
      cases: [
        {
          id: 'S-COMPILER-run',
          label: '沙盒 Mini-C 编译并完整执行至 HLT',
          hidden: false,
          passed: ok,
          detail: ok
            ? `编译为 ${compiled.assembled.instructions.length} 条指令，执行 ${machine.instructionCount} 步 / ${machine.cycle} 微拍后正常停机`
            : `运行时异常：${machine.fault ? `${machine.fault.code}: ${machine.fault.message}` : '未遇到 HLT'}`,
          cycles: machine.cycle,
          instructions: machine.instructionCount,
          maxCallDepth: machine.stats.maxCallDepth,
        },
      ],
      summary: ok ? '沙盒程序编译并运行正常！' : '沙盒程序运行触发硬件故障',
    };
  }

  // Structural pedagogy verification (e.g., C04 ref int / C05 self-recursion)
  if (level.structuralCheck) {
    const check = level.structuralCheck(compiled);
    if (!check.ok) {
      return {
        levelId,
        passed: false,
        passedCount: 0,
        totalCount: level.testCases.length,
        diagnostics: [{ stage: 'semantic', message: check.detail }],
        cases: [],
        summary: check.detail,
      };
    }
  }

  const results: CompilerCaseResult[] = [];
  let passedCount = 0;

  for (const tc of level.testCases) {
    const machine = createMachine(compiled.assembled, {
      inputs: tc.inputs,
    });
    runMachine(machine, tc.maxSteps ?? 50000);

    if (machine.fault) {
      results.push({
        id: tc.id,
        label: tc.label,
        hidden: tc.hidden,
        passed: false,
        detail: `运行时故障 [${machine.fault.code}]：${machine.fault.message}`,
        cycles: machine.cycle,
        instructions: machine.instructionCount,
        maxCallDepth: machine.stats.maxCallDepth,
      });
      continue;
    }

    if (!machine.halted) {
      results.push({
        id: tc.id,
        label: tc.label,
        hidden: tc.hidden,
        passed: false,
        detail: '程序未执行 HLT 正常停机',
        cycles: machine.cycle,
        instructions: machine.instructionCount,
        maxCallDepth: machine.stats.maxCallDepth,
      });
      continue;
    }

    const check = tc.verify(machine);
    if (check.ok) {
      passedCount += 1;
    }
    results.push({
      id: tc.id,
      label: tc.label,
      hidden: tc.hidden,
      passed: check.ok,
      detail: check.detail,
      cycles: machine.cycle,
      instructions: machine.instructionCount,
      maxCallDepth: machine.stats.maxCallDepth,
    });
  }

  const totalCount = level.testCases.length;
  const passed = totalCount > 0 && passedCount === totalCount;
  return {
    levelId,
    passed,
    passedCount,
    totalCount,
    diagnostics: [],
    cases: results,
    summary: passed
      ? `全部 ${passedCount}/${totalCount} 组真实 CS-RISC-16 编译执行测试通过！`
      : `通过 ${passedCount}/${totalCount} 组测试，请检查失败用例并借助 AST 与调用栈帧排查`,
  };
}
