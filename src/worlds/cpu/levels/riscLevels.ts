/**
 * CS-RISC-16 Progressive Levels (R01..R06) + Free Sandbox (S-RISC) and Independent Grader.
 * All levels align 1:1 with src/platform/catalog.ts and run strictly through
 * assemble() + createMachine() + runMachine() with independent mathematical oracles.
 */

import type { CompletionOrigin } from '../../../platform/contracts.ts';
import { assemble, type AssembleDiagnostic } from '../engine/assembler.ts';
import { formatHex16, MEM_MAP, toI16, toU16 } from '../engine/isa.ts';
import { createMachine, runMachine, type MachineState } from '../engine/machine.ts';

export type RiscLevelId = 'R01' | 'R02' | 'R03' | 'R04' | 'R05' | 'R06' | 'S-RISC';

export interface RiscTestCase {
  readonly id: string;
  readonly label: string;
  readonly hidden: boolean;
  readonly inputs?: readonly number[];
  readonly initialMemory?: Readonly<Record<number, number>>;
  readonly maxSteps?: number;
  readonly verify: (machine: MachineState) => { readonly ok: boolean; readonly detail: string };
}

export interface RiscContrastSpec {
  readonly title: string;
  readonly courseRef: string;
  readonly leftTitle: string;
  readonly leftBody: string;
  readonly rightTitle: string;
  readonly rightBody: string;
  readonly takeaway: string;
}

export interface RiscLevelSpec {
  readonly id: RiscLevelId;
  readonly isSandbox: boolean;
  readonly goalSummary: string;
  readonly ioContract: readonly string[];
  readonly hints: readonly string[];
  readonly contrast: RiscContrastSpec;
  readonly defaultInputs: readonly number[];
  readonly defaultMemory?: Readonly<Record<number, number>>;
  readonly starterSource: string;
  readonly referenceSource: string;
  readonly testCases: readonly RiscTestCase[];
}

export interface RiscCaseResult {
  readonly id: string;
  readonly label: string;
  readonly hidden: boolean;
  readonly passed: boolean;
  readonly detail: string;
  readonly cycles: number;
  readonly instructions: number;
}

export interface RiscGradeResult {
  readonly levelId: string;
  readonly passed: boolean;
  readonly passedCount: number;
  readonly totalCount: number;
  readonly diagnostics: readonly AssembleDiagnostic[];
  readonly cases: readonly RiscCaseResult[];
  readonly summary: string;
}

function expectedR01Outputs(x: number): readonly [number, number, number] {
  const u = toU16(x);
  const low4 = u & 0x000f;
  const sar2 = toU16(toI16(u) >> 2);
  const ror4 = toU16((u >>> 4) | (u << 12));
  return [low4, sar2, ror4];
}

function makeR01Case(id: string, x: number, hidden: boolean): RiscTestCase {
  const expected = expectedR01Outputs(x);
  return {
    id,
    label: `输入 x = ${formatHex16(x)} (${toI16(x)})`,
    hidden,
    inputs: [toU16(x)],
    verify: (m) => {
      if (m.outNum.length !== 3) {
        return {
          ok: false,
          detail: `应输出 3 个数：低 4 位、算术右移、循环右移。实际输出 ${m.outNum.length} 个`,
        };
      }
      const mismatches: string[] = [];
      const names = ['低 4 位', '算术右移 2 位', '循环右移 4 位'];
      for (let i = 0; i < 3; i += 1) {
        if (m.outNum[i] !== expected[i]) {
          mismatches.push(
            `${names[i]} 期望 ${formatHex16(expected[i])}，实际 ${formatHex16(m.outNum[i])}`
          );
        }
      }
      if (mismatches.length > 0) {
        return { ok: false, detail: mismatches.join('；') };
      }
      return {
        ok: true,
        detail: `输出 [${expected.map(formatHex16).join(', ')}] 完全匹配`,
      };
    },
  };
}

function makeR02Case(id: string, signedValues: readonly number[], hidden: boolean): RiscTestCase {
  const expectedMax = Math.max(...signedValues);
  const expectedU16 = toU16(expectedMax);
  return {
    id,
    label: hidden ? `隐藏数组 (N=${signedValues.length})` : `数组 [${signedValues.join(', ')}]`,
    hidden,
    inputs: [signedValues.length, ...signedValues.map(toU16)],
    verify: (m) => {
      if (m.outNum.length !== 1) {
        return {
          ok: false,
          detail: `期望输出 1 个有符号最大值，实际输出 ${m.outNum.length} 个`,
        };
      }
      const actual = m.outNum[0];
      if (actual !== expectedU16) {
        return {
          ok: false,
          detail: `期望有符号最大值 ${expectedMax} (${formatHex16(expectedU16)})，实际 ${toI16(actual)} (${formatHex16(actual)})`,
        };
      }
      return {
        ok: true,
        detail: `正确求得有符号最大值 ${expectedMax} (${formatHex16(expectedU16)})`,
      };
    },
  };
}

function makeR03Case(id: string, signedValues: readonly number[], hidden: boolean): RiscTestCase {
  const mem: Record<number, number> = { 0x600: signedValues.length };
  signedValues.forEach((v, idx) => {
    mem[0x601 + idx] = toU16(v);
  });
  const expectedSum = toU16(signedValues.reduce((acc, v) => acc + v, 0));
  return {
    id,
    label: hidden
      ? `隐藏数组 (N=${signedValues.length})`
      : `Mem[0x600]=${signedValues.length}: [${signedValues.join(', ')}]`,
    hidden,
    initialMemory: mem,
    verify: (m) => {
      const memResult = m.memory[0x620] & 0xffff;
      if (memResult !== expectedSum) {
        return {
          ok: false,
          detail: `Mem[0x620] 期望 ${toI16(expectedSum)} (${formatHex16(expectedSum)})，实际 ${toI16(memResult)} (${formatHex16(memResult)})`,
        };
      }
      if (m.outNum.length !== 1 || m.outNum[0] !== expectedSum) {
        const got = m.outNum.length > 0 ? `${toI16(m.outNum[0])} (${formatHex16(m.outNum[0])})` : '无输出';
        return {
          ok: false,
          detail: `OUT 输出期望 ${toI16(expectedSum)} (${formatHex16(expectedSum)})，实际 ${got}`,
        };
      }
      return {
        ok: true,
        detail: `Mem[0x620] 与 OUT 均为 ${toI16(expectedSum)} (${formatHex16(expectedSum)})`,
      };
    },
  };
}

function makeR04Case(id: string, triple: readonly [number, number, number], hidden: boolean): RiscTestCase {
  const [a, b, c] = triple;
  const expected = toU16(a * a + b * b + c * c);
  return {
    id,
    label: hidden ? '隐藏三元组' : `输入 (a=${a}, b=${b}, c=${c})`,
    hidden,
    inputs: triple.map(toU16),
    verify: (m) => {
      if (m.stats.callCount < 1 || m.stats.retCount < 1) {
        return {
          ok: false,
          detail: `要用 CALL 调用、用 RET 返回。这次 CALL 了 ${m.stats.callCount} 次，RET 了 ${m.stats.retCount} 次`,
        };
      }
      if (m.sp !== MEM_MAP.STACK_INIT_SP) {
        return {
          ok: false,
          detail: `停机时硬件栈未平衡：期望 SP=0xDFF，实际 SP=0x${m.sp.toString(16).toUpperCase().padStart(3, '0')}`,
        };
      }
      if (m.outNum.length !== 1 || m.outNum[0] !== expected) {
        const got = m.outNum.length > 0 ? String(toI16(m.outNum[0])) : '无输出';
        return {
          ok: false,
          detail: `期望平方和 ${toI16(expected)}，实际输出 ${got}`,
        };
      }
      return {
        ok: true,
        detail: `输出 ${toI16(expected)}，子程序调用 ${m.stats.callCount} 次且 SP 平衡`,
      };
    },
  };
}

function factorial(n: number): number {
  let acc = 1;
  for (let i = 2; i <= n; i += 1) acc *= i;
  return acc;
}

function makeR05Case(id: string, n: number, hidden: boolean): RiscTestCase {
  const expected = toU16(factorial(n));
  return {
    id,
    label: `递归计算 fact(${n})`,
    hidden,
    inputs: [n],
    verify: (m) => {
      if (n >= 3 && m.stats.maxCallDepth < n) {
        return {
          ok: false,
          detail: `fact(${n}) 须通过递归调用展开至少 ${n} 层栈帧，实际最大调用深度仅 ${m.stats.maxCallDepth}`,
        };
      }
      if (m.sp !== MEM_MAP.STACK_INIT_SP || m.fp !== MEM_MAP.STACK_INIT_FP) {
        return {
          ok: false,
          detail: `停机时栈帧未完全恢复：SP=0x${m.sp.toString(16).toUpperCase()}, FP=0x${m.fp.toString(16).toUpperCase()}`,
        };
      }
      if (m.outNum.length !== 1 || m.outNum[0] !== expected) {
        const got = m.outNum.length > 0 ? String(m.outNum[0]) : '无输出';
        return {
          ok: false,
          detail: `fact(${n}) 期望 ${expected}，实际输出 ${got}`,
        };
      }
      return {
        ok: true,
        detail: `fact(${n}) = ${expected}，最大递归深度 ${m.stats.maxCallDepth}，栈帧完全回收`,
      };
    },
  };
}

function makeR06Case(id: string, color: number, hidden: boolean): RiscTestCase {
  const c = color & 0xf;
  return {
    id,
    label: `颜色索引 c = ${c} 绘制双对角线 X`,
    hidden,
    inputs: [c],
    verify: (m) => {
      let wrongCount = 0;
      let firstMismatch = '';
      for (let y = 0; y < MEM_MAP.FB_HEIGHT; y += 1) {
        for (let x = 0; x < MEM_MAP.FB_WIDTH; x += 1) {
          const expectedPixel = x === y || x + y === 15 ? c : 0;
          const actualPixel = m.framebuffer[y * 16 + x] & 0xf;
          if (actualPixel !== expectedPixel) {
            wrongCount += 1;
            if (!firstMismatch) {
              firstMismatch = `(${x},${y}) 期望色号 ${expectedPixel}，实际 ${actualPixel}`;
            }
          }
        }
      }
      if (wrongCount > 0) {
        return {
          ok: false,
          detail: `显存有 ${wrongCount} 个像素不匹配（首个差异：${firstMismatch}）`,
        };
      }
      return {
        ok: true,
        detail: `16×16 显存全部 256 个像素精确匹配色号 ${c} 的双对角线图案`,
      };
    },
  };
}

export const RISC_LEVELS: readonly RiscLevelSpec[] = [
  {
    id: 'R01',
    isSandbox: false,
    goalSummary:
      '从 MMIO 输入端口 [0xE02] 读取一个 16 位测试数 x，依次通过 OUT 输出：① 低 4 位掩码（x & 0x000F）；② 算术右移 2 位（SAR x, 2，保留符号位）；③ 16 位循环右移 4 位（ROR x, 4）。',
    ioContract: [
      '输入：LD Rd, [0xE02] 读取 1 个 16 位字 x',
      '输出 1：OUT 输出 x & 0x000F',
      '输出 2：OUT 输出 SAR(x, 2)（注意负数高位补 1）',
      '输出 3：OUT 输出 ROR(x, 4)（低 4 位循环转入最高 4 位）',
      '结束：执行 HLT 正常停机',
    ],
    hints: [
      '使用 MOVI R2, 0x000F 搭配 AND R0, R1, R2 即可提取低 4 位。',
      '区别 SHR（逻辑右移补 0）与 SAR（算术右移复制 bit 15 符号位）：对负数 0x803A 执行 SAR 2 应得 0xE00E。',
      'OUT R0 是内置汇编别名，硬件上直接编码为 ST R0, [0xE00]。',
    ],
    contrast: {
      title: 'CS-RISC-16 vs Brookshear Appendix C（移位与循环）',
      courseRef: 'Ch2 / Appendix C',
      leftTitle: 'CS-RISC-16 移位家族',
      leftBody:
        '同一操作码 0x10 通过 2 位 mode 区分 SHL / SHR / SAR / ROR，16 位宽且将最后移出的位写入进位标志 C。',
      rightTitle: 'Brookshear Appendix C 指令 A',
      rightBody:
        'Appendix C 仅提供 8 位循环右移（opcode A: ROR R, X），不含独立算术右移指令与标志寄存器。',
      takeaway:
        '课程习题常考掩码清零/提取、算术右移保号以及循环移位；在微拍单步中可实时观察 ALU 输出与 C/N 标志变化。',
    },
    defaultInputs: [0x803a],
    starterSource: `; R01: 位运算掩码与移位循环
; 从输入端口读取 x，依次输出 (x & 0x000F)、SAR(x, 2)、ROR(x, 4)
LD R1, [0xE02]      ; R1 = x

; TODO 1: 使用掩码 0x000F 提取低 4 位并 OUT
; TODO 2: 对 R1 执行算术右移 2 位 (SAR) 并 OUT
; TODO 3: 对 R1 执行循环右移 4 位 (ROR) 并 OUT

HLT`,
    referenceSource: `; R01 参考解: 位运算掩码、算术右移 SAR 与循环右移 ROR
LD R1, [0xE02]      ; 从 MMIO 输入端口读取 16 位测试数 x
MOVI R2, 0x000F     ; 掩码 0b0000_0000_0000_1111
AND R0, R1, R2      ; 提取低 4 位
OUT R0              ; 输出 1: x & 0x000F
SAR R0, R1, 2       ; 算术右移 2 位（保留 bit 15 符号位）
OUT R0              ; 输出 2: SAR(x, 2)
ROR R0, R1, 4       ; 16 位循环右移 4 位
OUT R0              ; 输出 3: ROR(x, 4)
HLT`,
    testCases: [
      makeR01Case('R01-1', 0x803a, false),
      makeR01Case('R01-2', 0x1234, false),
      makeR01Case('R01-3', 0xfff5, true),
      makeR01Case('R01-4', 0xa5c3, true),
    ],
  },
  {
    id: 'R02',
    isSandbox: false,
    goalSummary:
      '从 [0xE02] 先读入元素个数 N（N ≥ 1），再依次读入 N 个 16 位补码有符号整数。利用 CMP 与有符号条件跳转（JL / JGE）求出最大值并经 OUT 输出。',
    ioContract: [
      '输入：[0xE02] 首个字为 N，随后为 N 个补码有符号整数（含 -32768 与 +32767 极值）',
      '输出：OUT 输出唯一的有符号最大值',
      '关键判据：有符号小于为 JL (N ≠ V)，有符号大于等于为 JGE (N = V)',
    ],
    hints: [
      '先读入 N 与第 0 个元素作为当前最大值 max，然后循环处理剩余 N - 1 个元素。',
      '对极端值 -32768 (0x8000) 与 +32767 (0x7FFF) 执行 CMP 时，减法会发生补码溢出（V = 1），导致结果符号位 N 翻转！',
      '只有 JL (N ≠ V) 与 JGE (N = V) 能在溢出发生时依然给出正确的有符号大小关系。',
    ],
    contrast: {
      title: '有符号溢出陷阱：为何不能只看 N 或无符号借位 C？',
      courseRef: 'Ch1 p42–44 / Ch2',
      leftTitle: 'CMP -32768, 32767 实测',
      leftBody:
        '0x8000 - 0x7FFF = 0x0001：结果为正 (N=0)，无借位 (C=0)，但发生补码溢出 (V=1) → N ≠ V 成立，JL 正确判为小于！',
      rightTitle: 'CMP 32767, -32768 实测',
      rightBody:
        '0x7FFF - 0x8000 = 0xFFFF：结果为负 (N=1)，产生借位 (C=1)，且溢出 (V=1) → N = V 成立，JGE 正确判为大于等于！',
      takeaway:
        '无符号比较看 C，有符号比较必须联合 N 与 V（N ⊕ V）。这也是 L05 与 L10 单独构造溢出标志 V 的根本原因。',
    },
    defaultInputs: [3, toU16(-32768), 32767, toU16(-1)],
    starterSource: `; R02: 有符号比较与溢出陷阱 —— 求 N 个有符号整数的最大值
LD R1, [0xE02]      ; R1 = N
LD R0, [0xE02]      ; R0 = 当前最大值 max = arr[0]
MOVI R3, 1
SUB R1, R1, R3      ; 剩余个数 = N - 1

loop:
  MOVI R4, 0
  CMP R1, R4
  JZ done
  LD R2, [0xE02]    ; 读入下一个元素 x
  ; TODO: 比较 R0 (max) 与 R2 (x)，使用 JGE/JL 更新 R0
  SUB R1, R1, R3
  JMP loop

done:
  OUT R0
  HLT`,
    referenceSource: `; R02 参考解: 有符号最大值（利用 CMP + JGE 正确跨越补码溢出）
LD R1, [0xE02]      ; R1 = N (元素个数)
LD R0, [0xE02]      ; R0 = 当前有符号最大值 max = arr[0]
MOVI R3, 1
SUB R1, R1, R3      ; 剩余待比较个数 N - 1

loop:
  MOVI R4, 0
  CMP R1, R4
  JZ done           ; 剩余 0 个元素时结束
  LD R2, [0xE02]    ; 读取下一个 16 位补码有符号数 x
  CMP R0, R2        ; 计算 max - x，同步更新 Z, C, N, V
  JGE skip          ; 若 max >= x (N === V)，保持当前 max
  MOV R0, R2        ; 否则 max < x (N !== V)，更新 max = x
skip:
  SUB R1, R1, R3    ; count -= 1
  JMP loop

done:
  OUT R0
  HLT`,
    testCases: [
      makeR02Case('R02-1', [-10, 120, -30000, 5], false),
      makeR02Case('R02-2', [-32768, 32767, -1], false),
      makeR02Case('R02-3', [-100, -5, -32768, -200], true),
      makeR02Case('R02-4', [30000, -30000, 32760, -25000], true),
      // the largest number comes last: a loop that stops one short misses it
      makeR02Case('R02-5', [-10, 5, -30000, 120], true),
    ],
  },
  {
    id: 'R03',
    isSandbox: false,
    goalSummary:
      '判题器会在数据区 0x600 预置长度 N，并在 0x601..0x600+N 连续存放 N 个 16 位整数。请使用基址偏移间接寻址（LDR / STR）遍历数组求和，将结果写入 Mem[0x620] 并经 OUT 输出。',
    ioContract: [
      '输入内存：Mem[0x600] = 数组长度 N，Mem[0x601..0x600+N] = 元素',
      '输出内存：将 16 位总和写入 Mem[0x620]',
      '输出端口：同时使用 OUT 输出该总和并 HLT',
    ],
    hints: [
      '直接寻址 LD Rd, [addr] 的地址写死在指令字里，无法遍历变长数组；必须把指针放入寄存器（如 R1），配合 LDR R5, [R1 + 0] 与指针自增。',
      '记得在循环前处理 N = 0 的边界检查：先 CMP R2, 0; JZ sum_done。',
      '代码末尾的 .data 0x600 示例数组便于交互式试跑；正式判题时引擎会按各用例独立覆写 0x600 区域。',
    ],
    contrast: {
      title: '直接寻址 vs 间接寻址（数组与指针的硬件基石）',
      courseRef: 'Ch2 / Appendix C',
      leftTitle: 'CS-RISC-16 LDR/STR',
      leftBody:
        'LDR Rd, [Rb + off] 与 STR Rs, [Rb + off] 以寄存器 Rb 为基址加上 12 位有符号偏移，天然支持数组遍历与栈帧局部变量访问。',
      rightTitle: 'Brookshear Appendix C 局限',
      rightBody:
        'Appendix C 没有寄存器间接寻址，遍历数组只能靠"自修改代码"去改写指令中的地址字节——既危险又破坏代码只读性。',
      takeaway:
        '间接寻址是现代 CPU 支持动态数组、结构体与栈帧偏移（[FP - k]）的核心能力。',
    },
    defaultInputs: [],
    starterSource: `; R03: 间接寻址 LDR/STR 遍历动态数组求和
; Mem[0x600] = N, Mem[0x601..0x600+N] = 元素；结果存 Mem[0x620] 并 OUT
.text 0x000
  MOVI R1, 0x600      ; 基址寄存器指向 0x600
  LDR R2, [R1 + 0]    ; R2 = 数组长度 N
  MOVI R0, 0          ; R0 = 累加和 sum
  MOVI R3, 1          ; 步长 1
  ADD R1, R1, R3      ; R1 指向首元素 0x601

sum_loop:
  ; TODO: 若 R2 == 0 跳至 sum_done，否则用 LDR 读取 [R1]，累加到 R0，更新指针与计数
  JMP sum_done

sum_done:
  MOVI R6, 0x620
  STR R0, [R6 + 0]
  OUT R0
  HLT

.data 0x600
sample_arr:
  .word 5, 10, 20, 30, 40, 50`,
    referenceSource: `; R03 参考解: 间接寻址 LDR/STR 遍历动态数组求和
.text 0x000
  MOVI R1, 0x600      ; 基址指针指向数组头
  LDR R2, [R1 + 0]    ; R2 = 数组长度 N
  MOVI R0, 0          ; R0 = 累加和 sum
  MOVI R3, 1          ; 常量 1
  ADD R1, R1, R3      ; R1 指向首元素 0x601

sum_loop:
  MOVI R4, 0
  CMP R2, R4
  JZ sum_done
  LDR R5, [R1 + 0]    ; 间接读取 arr[i]
  ADD R0, R0, R5      ; sum += arr[i]
  ADD R1, R1, R3      ; ptr += 1
  SUB R2, R2, R3      ; remaining -= 1
  JMP sum_loop

sum_done:
  MOVI R6, 0x620
  STR R0, [R6 + 0]    ; 间接写回 Mem[0x620]
  OUT R0
  HLT

.data 0x600
sample_arr:
  .word 5, 10, 20, 30, 40, 50`,
    testCases: [
      makeR03Case('R03-1', [10, 20, 30, 40, 50], false),
      makeR03Case('R03-2', [-10, 25, -5, 100], false),
      makeR03Case('R03-3', [100, -200, 50, -30, 10, -5], true),
      makeR03Case('R03-4', [42], true),
    ],
  },
  {
    id: 'R04',
    isSandbox: false,
    goalSummary:
      '从 [0xE02] 读入 3 个有符号整数 a、b、c，封装并调用子程序计算平方和 a² + b² + c²，通过 OUT 输出结果，且确保停机时硬件栈指针 SP 平衡恢复至 0xDFF。',
    ioContract: [
      '输入：[0xE02] 依次给出 a、b、c',
      '要求：必须使用 CALL/RET 调用子程序，并保持停机时 SP = 0xDFF',
      '输出：OUT 输出 a² + b² + c² 并 HLT',
    ],
    hints: [
      '遵循 CS-RISC-16 调用约定：调用方 PUSH 参数 → CALL square → ADD SP, SP, 1 清栈；结果由 R0 返回。',
      '被调用方 square 序言：PUSH FP; MOV FP, SP，用 LDR R1, [FP + 2] 取参数，算完后 MOV SP, FP; POP FP; RET。',
      '将循环累计变量放在 Callee-saved 寄存器（R4..R7）中，或在调用前后 PUSH/POP 保存。',
    ],
    contrast: {
      title: '硬件满递减栈与子程序抽象（CALL / RET）',
      courseRef: 'Ch2 / Ch5 过程调用',
      leftTitle: 'CS-RISC-16 硬件栈',
      leftBody:
        'SP 从 0xDFF 向低地址 0xA00 增长。CALL 自动把下条指令地址 RA 压栈，RET 弹栈回到原调用点，同一子程序可被任意位置反复调用。',
      rightTitle: '无栈机器（如 Appendix C）',
      rightBody:
        '没有硬件 SP 与 CALL/RET 时，子程序无法知道该返回哪个调用点，更无法实现嵌套调用或递归。',
      takeaway:
        '在右侧「调用栈帧」与「内存 → Stack」标签页中，可逐步观察 SP/FP 压弹和返回地址 RA 的精确位置。',
    },
    defaultInputs: [3, 4, 5],
    starterSource: `; R04: 硬件栈与子程序调用 —— 计算 a^2 + b^2 + c^2
main:
  MOVI R4, 0          ; R4 = 平方和累计值
  MOVI R5, 3          ; 读取 3 个数
  MOVI R6, 1
read_loop:
  MOVI R7, 0
  CMP R5, R7
  JZ finish
  LD R1, [0xE02]
  PUSH R1             ; 将实参压栈
  CALL square         ; 调用子程序，返回值在 R0
  ADD SP, SP, R6      ; 调用方回收 1 个参数槽
  ADD R4, R4, R0
  SUB R5, R5, R6
  JMP read_loop
finish:
  OUT R4
  HLT

; TODO: 完成 square(x) 子程序，从 [FP + 2] 读取 x，计算 R0 = x * x，返回值放进 R0
square:
  PUSH FP
  MOV FP, SP
  MOVI R0, 0
  MOV SP, FP
  POP FP
  RET`,
    referenceSource: `; R04 参考解: 硬件栈与子程序调用 —— 计算 a^2 + b^2 + c^2
main:
  MOVI R4, 0          ; R4 = 累计总和 (Callee-saved)
  MOVI R5, 3          ; 循环读取 3 个输入
  MOVI R6, 1
read_loop:
  MOVI R7, 0
  CMP R5, R7
  JZ finish
  LD R1, [0xE02]      ; 读取输入 x
  PUSH R1             ; 参数压栈
  CALL square         ; 调用子程序，返回值放入 R0
  ADD SP, SP, R6      ; 调用方清理 1 个参数槽
  ADD R4, R4, R0      ; sum += x^2
  SUB R5, R5, R6
  JMP read_loop
finish:
  OUT R4
  HLT

; square(x): 遵循 CS-RISC-16 ABI，[FP + 2] 为实参 x，R0 返回 x * x
square:
  PUSH FP
  MOV FP, SP
  LDR R1, [FP + 2]
  MUL R0, R1, R1
  MOV SP, FP
  POP FP
  RET`,
    testCases: [
      makeR04Case('R04-1', [3, 4, 5], false),
      makeR04Case('R04-2', [-2, 6, -3], false),
      makeR04Case('R04-3', [0, -10, 7], true),
      makeR04Case('R04-4', [-12, 5, 13], true),
    ],
  },
  {
    id: 'R05',
    isSandbox: false,
    goalSummary:
      '从 [0xE02] 读入非负整数 n（0 ≤ n ≤ 7），使用标准 FP 栈帧 ABI 编写递归函数 fact(n) 计算阶乘 n!，经 OUT 输出结果。单步运行时可在右侧实时追踪多层递归栈帧压弹！',
    ioContract: [
      '输入：[0xE02] 读入 1 个整数 n（0 ≤ n ≤ 7）',
      '要求：使用递归 CALL 展开栈帧（n ≥ 3 时深度 ≥ n），停机时 SP = FP = 0xDFF',
      '输出：OUT 输出 n!（其中 0! = 1, 5! = 120, 7! = 5040）并 HLT',
    ],
    hints: [
      '递归调用 fact(n - 1) 会覆写 R1/R2 等 Caller-saved 寄存器，返回后必须重新执行 LDR R1, [FP + 2] 从本层栈帧取回本层的 n！',
      '标准序言：PUSH FP; MOV FP, SP；标准尾声：MOV SP, FP; POP FP; RET。',
      '在 fact_ret 处打断点并按「运行」，即可在调用栈帧面板看到 0, 1, 2, ..., n 层层嵌套的真实栈帧！',
    ],
    contrast: {
      title: '递归为何能在同一份代码上保存多层局部变量？',
      courseRef: 'Ch4 递归 / Ch5 活跃记录',
      leftTitle: '栈帧链（Activation Record）',
      leftBody:
        '每次 CALL 都在栈上开辟独立帧：[FP+2] 存本层实参 n，[FP+1] 存返回地址 RA，[FP+0] 链向调用方旧 FP。',
      rightTitle: '动态展开与自动回收',
      rightBody:
        '压栈阶段不断创建新帧直至基例 n ≤ 0 返回 1；回溯阶段逐层 POP FP + RET，精确恢复上层语境并做乘法汇总。',
      takeaway:
        'Wave 2 的 Mini-C 编译器生成的就是这套一模一样的 FP 栈帧 ABI，在此打通后看编译器汇编将一目了然。',
    },
    defaultInputs: [5],
    starterSource: `; R05: 递归阶乘 fact(n) —— 实时观测 FP 栈帧链
main:
  LD R1, [0xE02]      ; 读取 n (0..7)
  PUSH R1             ; 压入实参 n
  CALL fact           ; R0 = fact(n)
  MOVI R1, 1
  ADD SP, SP, R1      ; 调用方清栈
  OUT R0
  HLT

; fact(n): 参数位于 [FP + 2]，返回值写入 R0
fact:
  PUSH FP
  MOV FP, SP
  LDR R1, [FP + 2]    ; R1 = n
  ; TODO: 若 n <= 0 返回 1；否则递归调用 fact(n - 1)，返回后重读 [FP + 2] 并相乘
  MOVI R0, 1
  MOV SP, FP
  POP FP
  RET`,
    referenceSource: `; R05 参考解: 递归阶乘 fact(n) —— 标准 FP 栈帧 ABI
main:
  LD R1, [0xE02]      ; 读取输入 n (0..7)
  PUSH R1             ; 压入实参 n
  CALL fact           ; 调用 fact(n)，返回值在 R0
  MOVI R1, 1
  ADD SP, SP, R1      ; 调用方清栈
  OUT R0
  HLT

; fact(n): 参数在 [FP + 2]，返回值在 R0
fact:
  PUSH FP
  MOV FP, SP
  LDR R1, [FP + 2]    ; R1 = 本层 n
  MOVI R2, 1
  CMP R1, R2          ; 比较 n 与 1
  JGE fact_rec        ; 若 n >= 1 则进入递归
  MOVI R0, 1          ; 基例: n <= 0 返回 1
  JMP fact_ret
fact_rec:
  SUB R3, R1, R2      ; R3 = n - 1
  PUSH R3             ; 压入实参 n - 1
  CALL fact           ; 递归计算 R0 = fact(n - 1)
  MOVI R2, 1
  ADD SP, SP, R2      ; 清理实参槽
  LDR R1, [FP + 2]    ; 从本层栈帧恢复 n
  MUL R0, R1, R0      ; R0 = n * fact(n - 1)
fact_ret:
  MOV SP, FP
  POP FP
  RET`,
    testCases: [
      makeR05Case('R05-1', 5, false),
      makeR05Case('R05-2', 0, false),
      makeR05Case('R05-3', 1, true),
      makeR05Case('R05-4', 6, true),
      makeR05Case('R05-5', 7, true),
    ],
  },
  {
    id: 'R06',
    isSandbox: false,
    goalSummary:
      '从 [0xE02] 读入 4 位颜色索引 c（1..15），向 MMIO 像素显存（0xF00..0xFFF，对应 16×16 网格，地址 = 0xF00 + y×16 + x）写入两条完整对角线（主对角线 x = y 与副对角线 x + y = 15）组成 X 图案，其余像素保持底色 0。',
    ioContract: [
      '输入：[0xE02] 读入颜色号 c（取低 4 位 c & 0x000F）',
      '显存映射：像素 (x, y) 位于地址 0xF00 + y * 16 + x（x, y ∈ 0..15）',
      '目标图案：所有满足 x == y 或 x + y == 15 的像素写入 c，其余像素为 0，然后 HLT',
    ],
    hints: [
      '用 SHL R6, R2, 4 即可高速算出 y * 16，再加上基址 0xF00 得到第 y 行的行首地址。',
      '每行只需写两个点：主对角线 addr1 = rowBase + y，副对角线 addr2 = rowBase + (15 - y)，用 STR R1, [R0 + 0] 写入显存！',
      '写入 0xF00..0xFFF 时，数据通路图中的 MMIO 总线会点亮，右侧 16×16 像素屏实时显像。',
    ],
    contrast: {
      title: '统一地址空间的内存映射 I/O（MMIO）',
      courseRef: 'Ch2 p65 · 内存映射 I/O',
      leftTitle: 'CS-RISC-16 MMIO 外设',
      leftBody:
        '无需专用绘图/打印指令！普通 LD/ST/STR 访问 0xE00..0xFFF 即直接驱动数字端口、字符终端、输入队列与 16×16 像素显存。',
      rightTitle: '独立 I/O 端口对比',
      rightBody:
        '课程 Ch2 对比了隔离式 I/O 与内存映射 I/O；MMIO 让所有寻址方式（如基址偏移 STR）都能直接操作显存，极大精简指令集。',
      takeaway:
        '显卡 Framebuffer 本质上就是一段映射到地址空间的内存；修改内存数值即改变屏幕像素！',
    },
    defaultInputs: [3],
    starterSource: `; R06: 往 16×16 显存写数，画出两条对角线组成的 X
; 从 [0xE02] 读取颜色号 c，向 0xF00 + y*16 + x 写入像素
main:
  LD R1, [0xE02]      ; R1 = 颜色号 c
  MOVI R2, 0x000F
  AND R1, R1, R2      ; 仅保留低 4 位颜色索引
  MOVI R2, 0          ; y = 0
  MOVI R3, 16         ; 结束条件 y == 16
  MOVI R4, 0xF00      ; 显存基址
  MOVI R5, 15         ; 用于计算 15 - y
  MOVI R7, 1          ; 步长 1

row_loop:
  CMP R2, R3
  JGE draw_done
  ; TODO: 计算行首 0xF00 + (y << 4)，写入 (y, y) 与 (15 - y, y) 两处像素
  ADD R2, R2, R7
  JMP row_loop

draw_done:
  HLT`,
    referenceSource: `; R06 参考解: MMIO 16x16 显存绘图 —— 双对角线 X 图案
main:
  LD R1, [0xE02]      ; 读取颜色号 c
  MOVI R2, 0x000F
  AND R1, R1, R2      ; 低 4 位色号 (0..15)
  MOVI R2, 0          ; y = 0
  MOVI R3, 16         ; 边界 16
  MOVI R4, 0xF00      ; 显存基址 0xF00
  MOVI R5, 15         ; 常量 15
  MOVI R7, 1          ; 步长 1

row_loop:
  CMP R2, R3
  JGE draw_done       ; y >= 16 时结束
  SHL R6, R2, 4       ; R6 = y * 16
  ADD R6, R6, R4      ; R6 = 0xF00 + y * 16 (行首地址)
  ; 主对角线 (x = y)
  ADD R0, R6, R2
  STR R1, [R0 + 0]
  ; 副对角线 (x = 15 - y)
  SUB R0, R5, R2      ; x2 = 15 - y
  ADD R0, R6, R0
  STR R1, [R0 + 0]
  ADD R2, R2, R7      ; y += 1
  JMP row_loop

draw_done:
  HLT`,
    testCases: [
      makeR06Case('R06-1', 3, false),
      makeR06Case('R06-2', 5, false),
      makeR06Case('R06-3', 11, true),
    ],
  },
  {
    id: 'S-RISC',
    isSandbox: true,
    goalSummary:
      '自由编写任意 CS-RISC-16 汇编程序，实时观测 FETCH→DECODE→EXECUTE 微拍数据通路、统一 4096 字内存、调用栈帧、OutNum/OutChar 终端以及 16×16 彩色像素显存。',
    ioContract: [
      '代码区 0x000..0x5FF，数据区 0x600..0x9FF，硬件栈 0xA00..0xDFF (SP=0xDFF)',
      'MMIO：0xE00 OutNum · 0xE01 OutChar · 0xE02 In · 0xF00..0xFFF 16×16 显存',
      '沙盒模式不限制解题目标，可自由调试、设断点并观察每条指令的微架构脉冲',
    ],
    hints: [
      '尝试修改颜色索引或坐标循环，在 16×16 显存中画出自己的像素画！',
      '可以用 OutChar (ST Rs, [0xE01]) 打印 ASCII 字符串，用 OUT Rs 输出十进制/十六进制数。',
    ],
    contrast: {
      title: 'CS-RISC-16 vs Brookshear Appendix C 完整对照',
      courseRef: 'Ch2 / Appendix C',
      leftTitle: 'CS-RISC-16（现代精简教学 ISA）',
      leftBody:
        '16 位数据 / 32 位定长指令，字寻址 PC+1，4096 字统一内存，24 条正交操作码，硬件栈 SP/FP，Z/C/N/V 四标志与 MMIO 显存。',
      rightTitle: 'Brookshear Appendix C（经典 8 位机）',
      rightBody:
        '8 位数据 / 16 位双字节指令，字节寻址 PC+2，256 字节内存，12 条指令，无栈指针、无标志位、无间接寻址与外设显存。',
      takeaway:
        '两者共享相同的冯·诺依曼三阶段周期（Fetch → Decode → Execute），CS-RISC-16 补齐了支撑高级语言编译所需的全部硬件拼图。',
    },
    defaultInputs: [8],
    starterSource: `; S-RISC 自由沙盒：同时演示 OutChar、OutNum 与 16×16 像素显存
.text 0x000
  ; 1. 打印 "CS16!" 到字符终端 (0xE01)
  MOVI R1, msg
print_loop:
  LDR R2, [R1 + 0]
  MOVI R3, 0
  CMP R2, R3
  JZ print_done
  ST R2, [0xE01]
  MOVI R4, 1
  ADD R1, R1, R4
  JMP print_loop
print_done:

  ; 2. 输出前 6 项斐波那契数到 OutNum (0xE00)
  MOVI R1, 1
  MOVI R2, 1
  MOVI R3, 6
  MOVI R4, 1
fib_loop:
  MOVI R5, 0
  CMP R3, R5
  JZ draw_frame
  OUT R1
  ADD R6, R1, R2
  MOV R1, R2
  MOV R2, R6
  SUB R3, R3, R4
  JMP fib_loop

  ; 3. 在 16×16 显存画一圈彩框
draw_frame:
  MOVI R1, 0          ; i = 0..15
  MOVI R2, 16
  MOVI R3, 0xF00
  MOVI R4, 0xFF0
  MOVI R7, 1
border_loop:
  CMP R1, R2
  JGE done
  OR R5, R1, R7       ; 颜色 1、1、3、3……15、15，不会是 0（黑）
  MOVI R6, 0x000F
  AND R5, R5, R6
  ; 顶边 (i, 0) 与底边 (i, 15)
  ADD R0, R3, R1
  STR R5, [R0 + 0]
  ADD R0, R4, R1
  STR R5, [R0 + 0]
  ; 左边 (0, i) 与右边 (15, i)
  SHL R0, R1, 4
  ADD R0, R0, R3
  STR R5, [R0 + 0]
  MOVI R6, 15
  ADD R0, R0, R6
  STR R5, [R0 + 0]
  ADD R1, R1, R7
  JMP border_loop

done:
  HLT

.data 0x600
msg:
  .word 'C', 'S', '1', '6', '!', 0`,
    referenceSource: `; S-RISC 自由沙盒默认演示程序
.text 0x000
  MOVI R0, 42
  OUT R0
  HLT`,
    testCases: [],
  },
];

export const RISC_LEVEL_BY_ID: Readonly<Record<string, RiscLevelSpec>> = Object.fromEntries(
  RISC_LEVELS.map((lvl) => [lvl.id, lvl])
);

export interface RiscDraftPayload {
  readonly source: string;
  readonly loadedFromDemo: boolean;
  readonly solvedBy?: CompletionOrigin;
}

export function resolveRiscDraftOrigin(draft: RiscDraftPayload): CompletionOrigin {
  if (draft.solvedBy === 'user' || draft.solvedBy === 'auto' || draft.solvedBy === 'demo') {
    return draft.solvedBy;
  }
  return draft.loadedFromDemo ? 'demo' : 'user';
}

export function parseRiscDraft(raw: unknown): RiscDraftPayload | null {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return { source: raw, loadedFromDemo: false };
  }
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    if (typeof rec.source === 'string' && rec.source.trim().length > 0) {
      const rawSolvedBy = rec.solvedBy;
      const solvedBy: CompletionOrigin | undefined =
        rawSolvedBy === 'user' || rawSolvedBy === 'auto' || rawSolvedBy === 'demo'
          ? rawSolvedBy
          : undefined;
      const loadedFromDemo = rec.loadedFromDemo === true || solvedBy === 'demo';
      if (solvedBy !== undefined) {
        return {
          source: rec.source,
          loadedFromDemo,
          solvedBy,
        };
      }
      return {
        source: rec.source,
        loadedFromDemo,
      };
    }
  }
  return null;
}

export function getRiscLevel(levelId: string): RiscLevelSpec {
  return RISC_LEVEL_BY_ID[levelId] ?? RISC_LEVELS[0];
}

/**
 * Grades a CS-RISC-16 assembly source against all public & hidden test cases of a level.
 * Strictly executes real assemble() + createMachine() + runMachine() per test case.
 */
export function gradeRiscLevel(levelId: string, source: string): RiscGradeResult {
  const level = RISC_LEVEL_BY_ID[levelId];
  if (!level) {
    return {
      levelId,
      passed: false,
      passedCount: 0,
      totalCount: 0,
      diagnostics: [
        { line: 1, severity: 'error', message: `未知 CS-RISC-16 关卡编号 "${levelId}"` },
      ],
      cases: [],
      summary: `未知关卡 ${levelId}`,
    };
  }

  const assembled = assemble(source);
  if (!assembled.ok) {
    return {
      levelId,
      passed: false,
      passedCount: 0,
      totalCount: level.testCases.length,
      diagnostics: assembled.diagnostics,
      cases: [],
      summary: `汇编失败（${assembled.diagnostics.length} 处错误），请根据行号修正后重试`,
    };
  }

  if (level.isSandbox) {
    const machine = createMachine(assembled, {
      inputs: level.defaultInputs,
      initialMemory: level.defaultMemory,
    });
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
          id: 'S-RISC-run',
          label: '沙盒程序完整运行检验',
          hidden: false,
          passed: ok,
          detail: ok
            ? `正常停机（执行 ${machine.instructionCount} 条指令，${machine.cycle} 拍）`
            : `运行异常：${machine.fault ? `${machine.fault.code}: ${machine.fault.message}` : '未遇到 HLT'}`,
          cycles: machine.cycle,
          instructions: machine.instructionCount,
        },
      ],
      summary: ok ? '沙盒程序运行正常并停机' : '沙盒程序运行触发故障',
    };
  }

  const results: RiscCaseResult[] = [];
  let passedCount = 0;

  for (const tc of level.testCases) {
    const machine = createMachine(assembled, {
      inputs: tc.inputs,
      initialMemory: tc.initialMemory,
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
      ? `全部 ${passedCount}/${totalCount} 组独立测试通过！`
      : `通过 ${passedCount}/${totalCount} 组测试，请检查失败用例并调试寄存器与标志位`,
  };
}
