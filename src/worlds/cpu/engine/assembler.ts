/**
 * Two-pass CS-RISC-16 Assembler and Disassembler.
 * Strictly conforms to docs/specs/cs-risc-isa.md (31 mnemonics, 24 opcodes, directives .org/.data/.text/.word).
 */

import {
  encodeInstruction,
  formatHex12,
  formatHex16,
  formatInstruction,
  JCC_MODES,
  MEM_MAP,
  OPCODES,
  parseRegister,
  SHIFT_MODES,
  toU16,
  type Opcode,
  type RegId,
} from './isa.ts';

export interface AssembledInstruction {
  readonly addr: number;
  readonly word: number;
  readonly line: number;
  readonly source: string;
  readonly formatted: string;
}

export interface DataWrite {
  readonly addr: number;
  readonly value: number;
  readonly line: number;
}

export interface AssembleDiagnostic {
  readonly line: number;
  readonly column?: number;
  readonly severity: 'error' | 'warning';
  readonly message: string;
}

export interface ListingEntry {
  readonly addr: number;
  readonly kind: 'instruction' | 'data';
  readonly word: number;
  readonly line: number;
  readonly source: string;
  readonly text: string;
}

export interface AssembleResult {
  readonly ok: boolean;
  readonly instructions: readonly AssembledInstruction[];
  readonly dataWrites: readonly DataWrite[];
  readonly labels: Readonly<Record<string, number>>;
  readonly lineToAddr: Readonly<Record<number, number>>;
  readonly addrToLine: Readonly<Record<number, number>>;
  readonly listing: readonly ListingEntry[];
  readonly diagnostics: readonly AssembleDiagnostic[];
}

type Section = 'text' | 'data';

interface PendingInstruction {
  readonly kind: 'instruction';
  readonly addr: number;
  readonly line: number;
  readonly rawLine: string;
  readonly mnemonic: string;
  readonly operands: readonly string[];
}

interface PendingDataWord {
  readonly kind: 'data';
  readonly addr: number;
  readonly line: number;
  readonly rawLine: string;
  readonly expr: string;
}

type PendingItem = PendingInstruction | PendingDataWord;

const LABEL_IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

const ALU3_OPCODES: Readonly<Record<string, Opcode>> = {
  ADD: OPCODES.ADD,
  SUB: OPCODES.SUB,
  MUL: OPCODES.MUL,
  DIV: OPCODES.DIV,
  AND: OPCODES.AND,
  OR: OPCODES.OR,
  XOR: OPCODES.XOR,
};

const SHIFT_MNEMONIC_TO_MODE: Readonly<Record<string, number>> = {
  SHL: SHIFT_MODES.SHL,
  SHR: SHIFT_MODES.SHR,
  SAR: SHIFT_MODES.SAR,
  ROR: SHIFT_MODES.ROR,
};

const JCC_MNEMONIC_TO_MODE: Readonly<Record<string, number>> = {
  JZ: JCC_MODES.JZ,
  JNZ: JCC_MODES.JNZ,
  JL: JCC_MODES.JL,
  JGE: JCC_MODES.JGE,
};

const ALL_MNEMONICS = new Set<string>([
  'NOP',
  'HLT',
  'MOVI',
  'MOV',
  'LD',
  'ST',
  'LDR',
  'STR',
  'ADD',
  'SUB',
  'MUL',
  'DIV',
  'AND',
  'OR',
  'XOR',
  'NOT',
  'SHL',
  'SHR',
  'SAR',
  'ROR',
  'CMP',
  'JMP',
  'JZ',
  'JNZ',
  'JL',
  'JGE',
  'PUSH',
  'POP',
  'CALL',
  'RET',
  'OUT',
]);

function stripComments(line: string): string {
  let inSingleQuote = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inSingleQuote) {
      if (ch === '\\' && i + 1 < line.length) {
        i += 1;
        continue;
      }
      if (ch === "'") {
        inSingleQuote = false;
      }
      continue;
    }
    if (ch === "'") {
      inSingleQuote = true;
      continue;
    }
    if (ch === ';') {
      return line.slice(0, i);
    }
    if (ch === '/' && line[i + 1] === '/') {
      return line.slice(0, i);
    }
  }
  return line;
}

function splitOperands(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  const parts: string[] = [];
  let current = '';
  let bracketDepth = 0;
  let inSingleQuote = false;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (inSingleQuote) {
      current += ch;
      if (ch === '\\' && i + 1 < trimmed.length) {
        i += 1;
        current += trimmed[i];
      } else if (ch === "'") {
        inSingleQuote = false;
      }
      continue;
    }
    if (ch === "'") {
      inSingleQuote = true;
      current += ch;
    } else if (ch === '[') {
      bracketDepth += 1;
      current += ch;
    } else if (ch === ']') {
      bracketDepth -= 1;
      current += ch;
    } else if (ch === ',' && bracketDepth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current.trim());
  return parts;
}

export function parseNumericLiteral(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;

  // Single ASCII character literal e.g. 'A' or '\n'
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 3) {
    const inner = s.slice(1, -1);
    if (inner.length === 1) {
      return inner.charCodeAt(0);
    }
    if (inner === '\\n') return 10;
    if (inner === '\\r') return 13;
    if (inner === '\\t') return 9;
    if (inner === '\\0') return 0;
    if (inner === '\\\\') return 92;
    if (inner === "\\'") return 39;
    return null;
  }

  let sign = 1;
  let body = s;
  if (body.startsWith('+')) {
    body = body.slice(1).trim();
  } else if (body.startsWith('-')) {
    sign = -1;
    body = body.slice(1).trim();
  }

  if (/^0[xX][0-9a-fA-F]+$/.test(body)) {
    return sign * Number.parseInt(body.slice(2), 16);
  }
  if (/^0[bB][01]+$/.test(body)) {
    return sign * Number.parseInt(body.slice(2), 2);
  }
  if (/^[0-9]+$/.test(body)) {
    return sign * Number.parseInt(body, 10);
  }
  return null;
}

function resolveValueExpr(
  raw: string,
  labels: Readonly<Record<string, number>>
): { ok: true; value: number } | { ok: false; error: string } {
  const expr = raw.trim();
  if (!expr) {
    return { ok: false, error: '缺少立即数或标签表达式' };
  }

  const num = parseNumericLiteral(expr);
  if (num !== null) {
    return { ok: true, value: num };
  }

  if (LABEL_IDENT_RE.test(expr)) {
    if (Object.prototype.hasOwnProperty.call(labels, expr)) {
      return { ok: true, value: labels[expr] };
    }
    return { ok: false, error: `未定义的标签 "${expr}"（注意标签区分大小写）` };
  }

  // Support label +/- offset (e.g. arr + 2 or arr - 1)
  const exprMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s*([+-])\s*(.+)$/.exec(expr);
  if (exprMatch) {
    const [, labelName, op, rhsRaw] = exprMatch;
    if (!Object.prototype.hasOwnProperty.call(labels, labelName)) {
      return { ok: false, error: `未定义的标签 "${labelName}"（注意标签区分大小写）` };
    }
    const rhs = parseNumericLiteral(rhsRaw);
    if (rhs === null) {
      return { ok: false, error: `无效的偏移量 "${rhsRaw.trim()}"` };
    }
    const delta = op === '+' ? rhs : -rhs;
    return { ok: true, value: labels[labelName] + delta };
  }

  return { ok: false, error: `无法解析的表达式 "${expr}"` };
}

function parseDirectMemoryOperand(
  raw: string,
  labels: Readonly<Record<string, number>>
): { ok: true; addr: number } | { ok: false; error: string } {
  const s = raw.trim();
  if (!s.startsWith('[') || !s.endsWith(']')) {
    return { ok: false, error: `直接寻址操作数必须使用方括号，例如 [0x600]，实际为 "${s}"` };
  }
  const inner = s.slice(1, -1).trim();
  if (parseRegister(inner) !== null) {
    return {
      ok: false,
      error: `LD/ST 仅支持直接地址 [addr]，寄存器间接寻址请使用 LDR/STR [${inner}]`,
    };
  }
  const resolved = resolveValueExpr(inner, labels);
  if (!resolved.ok) return resolved;
  if (resolved.value < 0 || resolved.value > MEM_MAP.ADDR_MASK) {
    return {
      ok: false,
      error: `直接寻址地址 ${resolved.value} 越界（有效范围 0x000..0xFFF）`,
    };
  }
  return { ok: true, addr: resolved.value };
}

function parseIndirectMemoryOperand(
  raw: string
): { ok: true; base: RegId; offset: number } | { ok: false; error: string } {
  const s = raw.trim();
  if (!s.startsWith('[') || !s.endsWith(']')) {
    return { ok: false, error: `间接寻址操作数必须使用方括号，例如 [Rb + off]，实际为 "${s}"` };
  }
  const inner = s.slice(1, -1).trim();
  if (!inner) {
    return { ok: false, error: '空的间接寻址表达式 []' };
  }

  // Case 1: [Rb]
  const regOnly = parseRegister(inner);
  if (regOnly !== null) {
    return { ok: true, base: regOnly, offset: 0 };
  }

  // Case 2: [Rb + off] or [Rb - off]
  const m = /^([A-Za-z][A-Za-z0-9]*)\s*([+-])\s*(.+)$/.exec(inner);
  if (!m) {
    return { ok: false, error: `无效的间接寻址格式 "[${inner}]"，期望 [Rb] 或 [Rb +/- off]` };
  }

  const [, baseToken, signChar, offRaw] = m;
  const base = parseRegister(baseToken);
  if (base === null) {
    return { ok: false, error: `无效的基址寄存器 "${baseToken}"` };
  }

  const parsedOff = parseNumericLiteral(offRaw);
  if (parsedOff === null) {
    return { ok: false, error: `无效的间接寻址偏移量 "${offRaw.trim()}"` };
  }

  const offset = signChar === '+' ? parsedOff : -parsedOff;
  if (offset < -2048 || offset > 2047) {
    return {
      ok: false,
      error: `间接寻址偏移量 ${offset} 超出 12 位有符号范围 (-2048..+2047)`,
    };
  }

  return { ok: true, base, offset };
}

function requireReg(
  operand: string,
  role: string
): { ok: true; reg: RegId } | { ok: false; error: string } {
  const reg = parseRegister(operand);
  if (reg === null) {
    return { ok: false, error: `无效的${role}寄存器 "${operand}"` };
  }
  return { ok: true, reg };
}

function checkOperandCount(
  mnemonic: string,
  operands: readonly string[],
  expected: number
): string | null {
  if (operands.length !== expected) {
    return `指令 ${mnemonic} 需要 ${expected} 个操作数，实际收到 ${operands.length} 个`;
  }
  if (operands.some((op) => op.length === 0)) {
    return `指令 ${mnemonic} 包含空操作数（多余逗号）`;
  }
  return null;
}

export function assemble(source: string): AssembleResult {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const diagnostics: AssembleDiagnostic[] = [];
  const labels: Record<string, number> = {};
  const pending: PendingItem[] = [];

  let section: Section = 'text';
  let codeAddr: number = MEM_MAP.CODE_START;
  let dataAddr: number = MEM_MAP.DATA_START;

  const usedCodeAddrs = new Map<number, number>();
  const usedDataAddrs = new Map<number, number>();

  const currentCursor = (): number => (section === 'text' ? codeAddr : dataAddr);

  // Pass 1: Collect labels, handle directives, validate structural layout & assign addresses.
  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineNum = idx + 1;
    const rawLine = lines[idx];
    let rest = stripComments(rawLine).trim();
    if (!rest) continue;

    // Extract one or more leading labels: `label:`
    let labelError = false;
    while (rest.length > 0) {
      const labelMatch = /^([^\s:,]+)\s*:(.*)$/.exec(rest);
      if (!labelMatch) break;

      const labelName = labelMatch[1].trim();
      rest = labelMatch[2].trim();

      if (!LABEL_IDENT_RE.test(labelName)) {
        diagnostics.push({
          line: lineNum,
          severity: 'error',
          message: `非法标签名 "${labelName}"（须以字母或下划线开头，仅含字母/数字/下划线）`,
        });
        labelError = true;
        break;
      }
      if (parseRegister(labelName) !== null) {
        diagnostics.push({
          line: lineNum,
          severity: 'error',
          message: `标签名 "${labelName}" 与硬件寄存器重名`,
        });
        labelError = true;
        break;
      }
      if (Object.prototype.hasOwnProperty.call(labels, labelName)) {
        diagnostics.push({
          line: lineNum,
          severity: 'error',
          message: `重复定义的标签 "${labelName}"`,
        });
        labelError = true;
        break;
      }

      labels[labelName] = currentCursor();
    }

    if (labelError || !rest) continue;

    // Directives start with '.'
    if (rest.startsWith('.')) {
      const dirMatch = /^(\.[A-Za-z_][A-Za-z0-9_]*)(?:\s+(.*))?$/.exec(rest);
      if (!dirMatch) {
        diagnostics.push({
          line: lineNum,
          severity: 'error',
          message: `无效的伪指令语法 "${rest}"`,
        });
        continue;
      }

      const directive = dirMatch[1].toLowerCase();
      const argStr = (dirMatch[2] ?? '').trim();

      if (directive === '.text') {
        section = 'text';
        if (argStr.length > 0) {
          const addr = parseNumericLiteral(argStr);
          if (addr === null || addr < MEM_MAP.CODE_START || addr > MEM_MAP.CODE_END) {
            diagnostics.push({
              line: lineNum,
              severity: 'error',
              message: `.text 地址 "${argStr}" 无效（代码段有效范围 0x000..0x5FF）`,
            });
            continue;
          }
          codeAddr = addr;
        }
        continue;
      }

      if (directive === '.data') {
        section = 'data';
        if (argStr.length > 0) {
          const addr = parseNumericLiteral(argStr);
          if (addr === null || addr < MEM_MAP.DATA_START || addr > MEM_MAP.DATA_END) {
            diagnostics.push({
              line: lineNum,
              severity: 'error',
              message: `.data 地址 "${argStr}" 无效（数据段有效范围 0x600..0x9FF）`,
            });
            continue;
          }
          dataAddr = addr;
        }
        continue;
      }

      if (directive === '.org') {
        if (!argStr) {
          diagnostics.push({
            line: lineNum,
            severity: 'error',
            message: `.org 缺少目标地址参数`,
          });
          continue;
        }
        const addr = parseNumericLiteral(argStr);
        if (addr === null || addr < 0 || addr > MEM_MAP.ADDR_MASK) {
          diagnostics.push({
            line: lineNum,
            severity: 'error',
            message: `.org 地址 "${argStr}" 越界（有效范围 0x000..0x9FF）`,
          });
          continue;
        }
        if (addr >= MEM_MAP.CODE_START && addr <= MEM_MAP.CODE_END) {
          section = 'text';
          codeAddr = addr;
        } else if (addr >= MEM_MAP.DATA_START && addr <= MEM_MAP.DATA_END) {
          section = 'data';
          dataAddr = addr;
        } else {
          diagnostics.push({
            line: lineNum,
            severity: 'error',
            message: `.org 地址 ${formatHex12(addr)} 落入栈区或 MMIO 保留区，仅允许代码段 (0x000..0x5FF) 或数据段 (0x600..0x9FF)`,
          });
        }
        continue;
      }

      if (directive === '.word') {
        if (section !== 'data') {
          diagnostics.push({
            line: lineNum,
            severity: 'error',
            message: `.word 伪指令必须在 .data 段（或 .org 0x600..0x9FF 之后）中使用`,
          });
          continue;
        }
        const values = splitOperands(argStr);
        if (values.length === 0 || values.some((v) => v.length === 0)) {
          diagnostics.push({
            line: lineNum,
            severity: 'error',
            message: `.word 缺少有效的 16 位常量列表`,
          });
          continue;
        }
        for (const expr of values) {
          if (dataAddr < MEM_MAP.DATA_START || dataAddr > MEM_MAP.DATA_END) {
            diagnostics.push({
              line: lineNum,
              severity: 'error',
              message: `数据段地址 ${formatHex12(dataAddr)} 超出范围 (0x600..0x9FF)`,
            });
            break;
          }
          const prevLine = usedDataAddrs.get(dataAddr);
          if (prevLine !== undefined) {
            diagnostics.push({
              line: lineNum,
              severity: 'error',
              message: `数据地址 ${formatHex12(dataAddr)} 与第 ${prevLine} 行冲突`,
            });
          } else {
            usedDataAddrs.set(dataAddr, lineNum);
          }
          pending.push({
            kind: 'data',
            addr: dataAddr,
            line: lineNum,
            rawLine: rawLine.trim(),
            expr,
          });
          dataAddr += 1;
        }
        continue;
      }

      diagnostics.push({
        line: lineNum,
        severity: 'error',
        message: `不支持的伪指令 "${directive}"（支持 .org / .data / .text / .word）`,
      });
      continue;
    }

    // Instruction line
    if (section !== 'text') {
      diagnostics.push({
        line: lineNum,
        severity: 'error',
        message: `指令不能写在 .data 数据段中，请先使用 .text 切回代码段`,
      });
      continue;
    }

    const instrMatch = /^([A-Za-z][A-Za-z0-9]*)(?:\s+(.*))?$/.exec(rest);
    if (!instrMatch) {
      diagnostics.push({
        line: lineNum,
        severity: 'error',
        message: `无法识别的语句 "${rest}"`,
      });
      continue;
    }

    const mnemonic = instrMatch[1].toUpperCase();
    const operandStr = instrMatch[2] ?? '';
    if (!ALL_MNEMONICS.has(mnemonic)) {
      diagnostics.push({
        line: lineNum,
        severity: 'error',
        message: `未知指令助记符 "${instrMatch[1]}"`,
      });
      continue;
    }

    if (codeAddr < MEM_MAP.CODE_START || codeAddr > MEM_MAP.CODE_END) {
      diagnostics.push({
        line: lineNum,
        severity: 'error',
        message: `代码段地址 ${formatHex12(codeAddr)} 超出范围 (0x000..0x5FF)`,
      });
      continue;
    }

    const prevLine = usedCodeAddrs.get(codeAddr);
    if (prevLine !== undefined) {
      diagnostics.push({
        line: lineNum,
        severity: 'error',
        message: `代码地址 ${formatHex12(codeAddr)} 与第 ${prevLine} 行指令冲突`,
      });
    } else {
      usedCodeAddrs.set(codeAddr, lineNum);
    }

    const operands = splitOperands(operandStr);
    pending.push({
      kind: 'instruction',
      addr: codeAddr,
      line: lineNum,
      rawLine: rawLine.trim(),
      mnemonic,
      operands,
    });
    codeAddr += 1;
  }

  // Pass 2: Resolve symbols and encode instructions & data words.
  const instructions: AssembledInstruction[] = [];
  const dataWrites: DataWrite[] = [];
  const lineToAddr: Record<number, number> = {};
  const addrToLine: Record<number, number> = {};
  const listing: ListingEntry[] = [];

  for (const item of pending) {
    if (item.kind === 'data') {
      const resolved = resolveValueExpr(item.expr, labels);
      if (!resolved.ok) {
        diagnostics.push({
          line: item.line,
          severity: 'error',
          message: `.word 项错误：${resolved.error}`,
        });
        continue;
      }
      if (resolved.value < -32768 || resolved.value > 65535) {
        diagnostics.push({
          line: item.line,
          severity: 'error',
          message: `.word 数值 ${resolved.value} 超出 16 位范围 (-32768..65535)`,
        });
        continue;
      }
      const value = toU16(resolved.value);
      dataWrites.push({ addr: item.addr, value, line: item.line });
      listing.push({
        addr: item.addr,
        kind: 'data',
        word: value,
        line: item.line,
        source: item.rawLine,
        text: `.word ${formatHex16(value)}`,
      });
      continue;
    }

    const { mnemonic, operands, line, addr, rawLine } = item;
    const encoded = encodeMnemonic(mnemonic, operands, labels);
    if (!encoded.ok) {
      diagnostics.push({
        line,
        severity: 'error',
        message: encoded.error,
      });
      continue;
    }

    const formatted = formatInstruction(encoded.word);
    instructions.push({
      addr,
      word: encoded.word,
      line,
      source: rawLine,
      formatted,
    });
    lineToAddr[line] = addr;
    addrToLine[addr] = line;
    listing.push({
      addr,
      kind: 'instruction',
      word: encoded.word,
      line,
      source: rawLine,
      text: formatted,
    });
  }

  const hasError = diagnostics.some((d) => d.severity === 'error');
  return {
    ok: !hasError,
    instructions: hasError ? [] : instructions,
    dataWrites: hasError ? [] : dataWrites,
    labels,
    lineToAddr: hasError ? {} : lineToAddr,
    addrToLine: hasError ? {} : addrToLine,
    listing: hasError ? [] : listing,
    diagnostics,
  };
}

function encodeMnemonic(
  mnemonic: string,
  operands: readonly string[],
  labels: Readonly<Record<string, number>>
): { ok: true; word: number } | { ok: false; error: string } {
  if (mnemonic === 'NOP') {
    const err = checkOperandCount(mnemonic, operands, 0);
    if (err) return { ok: false, error: err };
    return { ok: true, word: encodeInstruction({ opcode: OPCODES.NOP }) };
  }

  if (mnemonic === 'HLT') {
    const err = checkOperandCount(mnemonic, operands, 0);
    if (err) return { ok: false, error: err };
    return { ok: true, word: encodeInstruction({ opcode: OPCODES.HLT }) };
  }

  if (mnemonic === 'RET') {
    const err = checkOperandCount(mnemonic, operands, 0);
    if (err) return { ok: false, error: err };
    return { ok: true, word: encodeInstruction({ opcode: OPCODES.RET }) };
  }

  if (mnemonic === 'MOVI') {
    const err = checkOperandCount(mnemonic, operands, 2);
    if (err) return { ok: false, error: err };
    const rd = requireReg(operands[0], '目标');
    if (!rd.ok) return rd;
    const imm = resolveValueExpr(operands[1], labels);
    if (!imm.ok) return imm;
    if (imm.value < -32768 || imm.value > 65535) {
      return { ok: false, error: `MOVI 立即数 ${imm.value} 超出 16 位范围 (-32768..65535)` };
    }
    return {
      ok: true,
      word: encodeInstruction({
        opcode: OPCODES.MOVI,
        rd: rd.reg,
        imm16: toU16(imm.value),
      }),
    };
  }

  if (mnemonic === 'MOV') {
    const err = checkOperandCount(mnemonic, operands, 2);
    if (err) return { ok: false, error: err };
    const rd = requireReg(operands[0], '目标');
    if (!rd.ok) return rd;
    const rs1 = requireReg(operands[1], '源');
    if (!rs1.ok) return rs1;
    return {
      ok: true,
      word: encodeInstruction({ opcode: OPCODES.MOV, rd: rd.reg, rs1: rs1.reg }),
    };
  }

  if (mnemonic === 'LD') {
    const err = checkOperandCount(mnemonic, operands, 2);
    if (err) return { ok: false, error: err };
    const rd = requireReg(operands[0], '目标');
    if (!rd.ok) return rd;
    const mem = parseDirectMemoryOperand(operands[1], labels);
    if (!mem.ok) return mem;
    return {
      ok: true,
      word: encodeInstruction({ opcode: OPCODES.LD, rd: rd.reg, imm12: mem.addr }),
    };
  }

  if (mnemonic === 'ST') {
    const err = checkOperandCount(mnemonic, operands, 2);
    if (err) return { ok: false, error: err };
    const rs1 = requireReg(operands[0], '源');
    if (!rs1.ok) return rs1;
    const mem = parseDirectMemoryOperand(operands[1], labels);
    if (!mem.ok) return mem;
    return {
      ok: true,
      word: encodeInstruction({ opcode: OPCODES.ST, rs1: rs1.reg, imm12: mem.addr }),
    };
  }

  // Built-in assembler alias: OUT Rs -> ST Rs, [0xE00]
  if (mnemonic === 'OUT') {
    const err = checkOperandCount(mnemonic, operands, 1);
    if (err) return { ok: false, error: err };
    const rs1 = requireReg(operands[0], '源');
    if (!rs1.ok) return rs1;
    return {
      ok: true,
      word: encodeInstruction({
        opcode: OPCODES.ST,
        rs1: rs1.reg,
        imm12: MEM_MAP.MMIO_OUT_NUM,
      }),
    };
  }

  if (mnemonic === 'LDR') {
    const err = checkOperandCount(mnemonic, operands, 2);
    if (err) return { ok: false, error: err };
    const rd = requireReg(operands[0], '目标');
    if (!rd.ok) return rd;
    const mem = parseIndirectMemoryOperand(operands[1]);
    if (!mem.ok) return mem;
    return {
      ok: true,
      word: encodeInstruction({
        opcode: OPCODES.LDR,
        rd: rd.reg,
        rs1: mem.base,
        imm12: mem.offset & 0xfff,
      }),
    };
  }

  if (mnemonic === 'STR') {
    const err = checkOperandCount(mnemonic, operands, 2);
    if (err) return { ok: false, error: err };
    const rs2 = requireReg(operands[0], '源');
    if (!rs2.ok) return rs2;
    const mem = parseIndirectMemoryOperand(operands[1]);
    if (!mem.ok) return mem;
    return {
      ok: true,
      word: encodeInstruction({
        opcode: OPCODES.STR,
        rs1: mem.base,
        rs2: rs2.reg,
        imm12: mem.offset & 0xfff,
      }),
    };
  }

  if (Object.prototype.hasOwnProperty.call(ALU3_OPCODES, mnemonic)) {
    const err = checkOperandCount(mnemonic, operands, 3);
    if (err) return { ok: false, error: err };
    const rd = requireReg(operands[0], '目标');
    if (!rd.ok) return rd;
    const rs1 = requireReg(operands[1], '第一源');
    if (!rs1.ok) return rs1;
    const rs2 = requireReg(operands[2], '第二源');
    if (!rs2.ok) return rs2;
    return {
      ok: true,
      word: encodeInstruction({
        opcode: ALU3_OPCODES[mnemonic],
        rd: rd.reg,
        rs1: rs1.reg,
        rs2: rs2.reg,
      }),
    };
  }

  if (mnemonic === 'NOT') {
    const err = checkOperandCount(mnemonic, operands, 2);
    if (err) return { ok: false, error: err };
    const rd = requireReg(operands[0], '目标');
    if (!rd.ok) return rd;
    const rs1 = requireReg(operands[1], '源');
    if (!rs1.ok) return rs1;
    return {
      ok: true,
      word: encodeInstruction({ opcode: OPCODES.NOT, rd: rd.reg, rs1: rs1.reg }),
    };
  }

  if (Object.prototype.hasOwnProperty.call(SHIFT_MNEMONIC_TO_MODE, mnemonic)) {
    const err = checkOperandCount(mnemonic, operands, 3);
    if (err) return { ok: false, error: err };
    const rd = requireReg(operands[0], '目标');
    if (!rd.ok) return rd;
    const rs1 = requireReg(operands[1], '源');
    if (!rs1.ok) return rs1;
    const shiftAmt = resolveValueExpr(operands[2], labels);
    if (!shiftAmt.ok) return shiftAmt;
    if (shiftAmt.value < 0 || shiftAmt.value > 15) {
      return { ok: false, error: `${mnemonic} 移位量 ${shiftAmt.value} 超出范围 (0..15)` };
    }
    return {
      ok: true,
      word: encodeInstruction({
        opcode: OPCODES.SHIFT,
        rd: rd.reg,
        rs1: rs1.reg,
        mode: SHIFT_MNEMONIC_TO_MODE[mnemonic],
        imm12: shiftAmt.value & 0xf,
      }),
    };
  }

  if (mnemonic === 'CMP') {
    const err = checkOperandCount(mnemonic, operands, 2);
    if (err) return { ok: false, error: err };
    const rs1 = requireReg(operands[0], '第一比较');
    if (!rs1.ok) return rs1;
    const rs2 = requireReg(operands[1], '第二比较');
    if (!rs2.ok) return rs2;
    return {
      ok: true,
      word: encodeInstruction({ opcode: OPCODES.CMP, rs1: rs1.reg, rs2: rs2.reg }),
    };
  }

  if (mnemonic === 'JMP' || mnemonic === 'CALL') {
    const err = checkOperandCount(mnemonic, operands, 1);
    if (err) return { ok: false, error: err };
    const target = resolveValueExpr(operands[0], labels);
    if (!target.ok) return target;
    if (target.value < 0 || target.value > MEM_MAP.ADDR_MASK) {
      return {
        ok: false,
        error: `${mnemonic} 目标地址 ${target.value} 越界（有效范围 0x000..0xFFF）`,
      };
    }
    return {
      ok: true,
      word: encodeInstruction({
        opcode: mnemonic === 'JMP' ? OPCODES.JMP : OPCODES.CALL,
        imm12: target.value & 0xfff,
      }),
    };
  }

  if (Object.prototype.hasOwnProperty.call(JCC_MNEMONIC_TO_MODE, mnemonic)) {
    const err = checkOperandCount(mnemonic, operands, 1);
    if (err) return { ok: false, error: err };
    const target = resolveValueExpr(operands[0], labels);
    if (!target.ok) return target;
    if (target.value < 0 || target.value > MEM_MAP.ADDR_MASK) {
      return {
        ok: false,
        error: `${mnemonic} 目标地址 ${target.value} 越界（有效范围 0x000..0xFFF）`,
      };
    }
    return {
      ok: true,
      word: encodeInstruction({
        opcode: OPCODES.JCC,
        mode: JCC_MNEMONIC_TO_MODE[mnemonic],
        imm12: target.value & 0xfff,
      }),
    };
  }

  if (mnemonic === 'PUSH') {
    const err = checkOperandCount(mnemonic, operands, 1);
    if (err) return { ok: false, error: err };
    const rs1 = requireReg(operands[0], '压栈源');
    if (!rs1.ok) return rs1;
    return {
      ok: true,
      word: encodeInstruction({ opcode: OPCODES.PUSH, rs1: rs1.reg }),
    };
  }

  if (mnemonic === 'POP') {
    const err = checkOperandCount(mnemonic, operands, 1);
    if (err) return { ok: false, error: err };
    const rd = requireReg(operands[0], '弹栈目标');
    if (!rd.ok) return rd;
    return {
      ok: true,
      word: encodeInstruction({ opcode: OPCODES.POP, rd: rd.reg }),
    };
  }

  return { ok: false, error: `未知指令助记符 "${mnemonic}"` };
}

/**
 * Disassembles an array/typed-array of 32-bit instruction words into assembly lines.
 */
export function disassemble(
  words: ArrayLike<number>,
  labels?: Readonly<Record<string, number>>
): string[] {
  let addrToLabel: Record<number, string> | undefined;
  if (labels) {
    addrToLabel = {};
    for (const [name, addr] of Object.entries(labels)) {
      if (addrToLabel[addr] === undefined) {
        addrToLabel[addr] = name;
      }
    }
  }

  const out: string[] = [];
  for (let i = 0; i < words.length; i += 1) {
    out.push(formatInstruction(words[i] >>> 0, addrToLabel));
  }
  return out;
}
