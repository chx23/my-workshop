import type { LogicLevelId } from '../engine/contracts.ts';
import { Script, type Pin } from './script.ts';

/**
 * One scripted solution per circuit lesson, written the way a person would build it:
 * place a part, wire it, say why. `Script.build()` turns it into reducer actions.
 * The question on the tray is asked after this, so no board may come to rest on what it asks about.
 */

const T = (id: string) => `teaching-${id}@1`;

function L01(s: Script) {
  const A = s.pin('A');
  s.say('NAND 的两个输入接同一个信号时，它只剩“取反”这一件事。');
  const g = s.gate('NAND', A, A, { id: 'nand' });
  s.say('把它的输出接到 Y。').output(g, 'Y');
  s.say('拨一下 A，再拨回来，看 Y 怎么跟着变。').setInputs({ A: 1 }).setInputs({ A: 0 });
  s.say('把这个非门封装起来，它就是你的第一块芯片。');
  s.pack(['nand'], '我的非门', 'mine-not@1', 'myNot', ['A'], ['Y']);
}

function L02(s: Script) {
  const A = s.pin('A');
  const B = s.pin('B');
  s.say('先算 t = NAND(A, B)，AND 和 XOR 都要用到它。');
  const t = s.gate('NAND', A, B, { id: 'nandAB' });
  s.say('AND 就是 NAND 再取一次反。');
  s.output(s.not(t), 'AND');
  s.say('OR：两个输入各取反，再 NAND 一下（德摩根律）。');
  s.output(s.gate('NAND', s.not(A), s.not(B)), 'OR');
  s.say('XOR：A 和 t、B 和 t 各 NAND 一次，再 NAND 合起来。');
  const l = s.gate('NAND', A, t);
  const r = s.gate('NAND', B, t);
  s.output(s.gate('NAND', l, r), 'XOR');
  s.say('试一组 A=1、B=0：AND 灭，OR 和 XOR 亮。').setInputs({ A: 1, B: 0 });
}

function L03(s: Script) {
  const S = s.pin('S');
  s.say('1 位选择器：S=0 时让 A1 过，S=1 时让 B1 过。');
  const nS = s.not(S);
  const a = s.gate('AND', s.pin('A1'), nS);
  const b = s.gate('AND', s.pin('B1'), S);
  s.output(s.gate('OR', a, b), 'Y1');
  s.say('4 位版本：先把 S 复制成 4 位的“掩码”。');
  const S4 = s.join([S, S, S, S], 'S×4');
  s.say('用 4 位宽的门，一次选 4 根线。');
  const a4 = s.gate('AND', s.pin('A4'), s.not(S4, 4), { bits: 4 });
  const b4 = s.gate('AND', s.pin('B4'), S4, { bits: 4 });
  s.output(s.gate('OR', a4, b4, { bits: 4 }), 'Y4');
  s.say('把 S 拨到 1：两路输出都换成了 B 那一路。').setInputs({ S: 1, B1: 1, A4: 3, B4: 12 });
}

function L04(s: Script) {
  s.say('先把 A、B 两个 4 位数拆成一根根单独的位。');
  const a = s.split(s.pin('A'), 4, 'A 拆位');
  const b = s.split(s.pin('B'), 4, 'B 拆位');
  s.say('半加器：XOR 给出这一位的和，AND 给出进位。');
  const x1 = s.gate('XOR', a[0], b[0], { id: 'haX' });
  const c1 = s.gate('AND', a[0], b[0], { id: 'haC' });
  s.say('再加一个半加器把低位进位 Cin 也加进来，就是全加器。');
  s.gate('XOR', x1, s.pin('Cin'), { id: 'faX' });
  const c2 = s.gate('AND', x1, s.pin('Cin'), { id: 'faC' });
  s.gate('OR', c1, c2, { id: 'faO' });
  s.say('这 5 个门合起来就是一个全加器。把它封装成芯片。');
  const fa0 = s.pack(['haX', 'haC', 'faX', 'faC', 'faO'], '全加器', 'mine-fulladder@1', 'FA0', ['A', 'B', 'Cin'], ['Sum', 'Cout']);
  s.say('再放 3 块全加器，每一块的进位接到下一块的 Cin：进位像接力一样往高位传。');
  let carry: Pin = fa0('Cout');
  const sums: Pin[] = [fa0('Sum')];
  for (let i = 1; i < 4; i += 1) {
    const fa = s.chip('mine-fulladder@1', { A: a[i], B: b[i], Cin: carry }, { id: `FA${i}`, alias: `第 ${i} 位` });
    sums.push(fa('Sum'));
    carry = fa('Cout');
  }
  s.say('4 个和位拼回 4 位的 Sum，最高位的进位就是 Cout。');
  s.output(s.join(sums, 'Sum 拼位'), 'Sum');
  s.output(carry, 'Cout');
  s.say('试 7 + 1：最低位满了就往上进，进位连过三块，Sum 变成 8。').setInputs({ A: 7, B: 1, Cin: 0 });
}

function L05(s: Script) {
  s.say('减法变加法：A − B = A + (B 取反) + 1。先把 B 的 4 位全部取反。');
  const nB = s.not(s.pin('B'), 4);
  s.say('“+1”从加法器的 Cin 进去，接一个常量 1。');
  const one = s.constant(1, 1, '+1');
  const add = s.chip(T('adder4'), { A: s.pin('A'), B: nB, Cin: one }, { alias: '加法器' });
  s.output(add('Sum'), 'Diff');
  s.say('加法器的最高进位就是 Carry：它是 1 说明没有借位（A ≥ B）。');
  s.output(add('Cout'), 'Carry');
  s.say('溢出 V 看符号位：两个加数同号，结果却变了号。');
  const a = s.split(s.pin('A'), 4, 'A 拆位');
  const nb = s.split(nB, 4, '¬B 拆位');
  const d = s.split(add('Sum'), 4, '差拆位');
  const same = s.gate('XNOR', a[3], nb[3]);
  const flip = s.gate('XOR', a[3], d[3]);
  s.output(s.gate('AND', same, flip), 'V');
  s.say('试 −8 − 1：答案 −9 超出了 4 位补码的范围，V 亮起。').setInputs({ A: 8, B: 1 }).pause(900);
  s.say('换成 5 − 3：得 2，放得下，V 灭。Carry 是 1，说明没有借位。').setInputs({ A: 5, B: 3 });
}

function L06(s: Script) {
  s.say('DFF 只在时钟上升沿那一瞬间把 d 抄到 q。复位线 R 接到它的 rst。');
  const reg = s.dff(1, s.pin('R'), { id: 'bit' });
  s.say('用选择器决定沿上抄谁：E=0 抄自己的旧值，E=1 抄新的 D。');
  const m = s.chip(T('mux1'), { A: reg.q, B: s.pin('D'), S: s.pin('E') }, { alias: '保持或写入' });
  s.wire(m('Y'), reg.id, 'd');
  s.output(reg.q, 'Q');
  s.say('D=1、E=1，打一个时钟：Q 记住了 1。').setInputs({ D: 1, E: 1 }).clock();
  s.say('关掉 E 再把 D 拨回 0，打时钟：Q 纹丝不动。').setInputs({ D: 0, E: 0 }).clock();
  s.say('R 拨到 1 再打一拍：Q 清零。').setInputs({ R: 1 }).clock().setInputs({ R: 0 });
}

function L07(s: Script) {
  s.say('8 位寄存器：8 位 DFF 加一个 8 位选择器，RegE 决定写不写。');
  const reg = s.dff(8, s.pin('R'), { id: 'reg8' });
  const m = s.chip(T('mux8'), { A: reg.q, B: s.pin('D'), S: s.pin('RegE') }, { alias: '写入选择' });
  s.wire(m('Y'), reg.id, 'd');
  s.output(reg.q, 'RegQ');
  s.say('计数器的状态放在 4 位 DFF 里。');
  const cnt = s.dff(4, s.pin('R'), { id: 'cnt4' });
  s.say('模 16 下减 1 等于加 15：Down 在常量 1 和 15 之间选一个步长。');
  const step = s.chip(T('mux4'), { A: s.constant(1, 4, '+1'), B: s.constant(15, 4, '−1'), S: s.pin('Down') }, { alias: '步长' });
  const sum = s.chip(T('adder4'), { A: cnt.q, B: step('Y'), Cin: s.constant(0, 1, '0') }, { alias: '加步长' });
  s.say('CntE=1 时写回“加过步长”的值，否则保持。');
  const hold = s.chip(T('mux4'), { A: cnt.q, B: sum('Sum'), S: s.pin('CntE') }, { alias: '计数使能' });
  s.wire(hold('Y'), cnt.id, 'd');
  s.output(cnt.q, 'CntQ');
  s.say('打开 CntE 连打 3 个时钟：CntQ 数到 3。').setInputs({ CntE: 1 }).clock(3);
  s.say('拨 Down=1 再打一个：倒数回 2。').setInputs({ Down: 1 }).clock();
}

function L08(s: Script) {
  s.say('第一级寄存器在时钟沿采样 D。');
  const s1 = s.chip(T('register4'), { D: s.pin('D'), E: s.pin('E'), R: s.pin('R') }, { id: 'stage1', alias: '第一级' });
  s.say('第二级采样第一级的输出：同一个沿上，它拿到的是第一级的旧值。');
  const s2 = s.chip(T('register4'), { D: s1('Q'), E: s.pin('E'), R: s.pin('R') }, { id: 'stage2', alias: '第二级' });
  s.output(s1('Q'), 'Stage1');
  s.output(s2('Q'), 'Q');
  s.say('E=1，送入 5 打一拍，再送入 12 打一拍：Q 晚一拍才拿到 5。').setInputs({ E: 1, D: 5 }).clock().setInputs({ D: 12 }).clock();
}

function L09(s: Script) {
  s.say('地址译码：把 2 位地址变成 4 根选通线，任何时刻只有一根是 1。');
  const a = s.split(s.pin('Addr'), 2, '地址拆位');
  const na0 = s.not(a[0]);
  const na1 = s.not(a[1]);
  const sel = [s.gate('AND', na1, na0), s.gate('AND', na1, a[0]), s.gate('AND', a[1], na0), s.gate('AND', a[1], a[0])];
  s.say('每一格是一个 4 位寄存器，只有被选中且 W=1 的那一格才写入。');
  const cells = sel.map((line, i) => {
    const we = s.gate('AND', s.pin('W'), line);
    return s.chip(T('register4'), { D: s.pin('D'), E: we, R: s.pin('R') }, { id: `cell${i}`, alias: `第 ${i} 格` })('Q');
  });
  s.say('读出用两层选择器：a0 先两两挑一个，a1 再挑最终那个。');
  const lo = s.chip(T('mux4'), { A: cells[0], B: cells[1], S: a[0] })('Y');
  const hi = s.chip(T('mux4'), { A: cells[2], B: cells[3], S: a[0] })('Y');
  s.output(s.chip(T('mux4'), { A: lo, B: hi, S: a[1] })('Y'), 'Q');
  s.say('往 2 号格写入 6：W=1、Addr=2、D=6，打一个时钟。').setInputs({ W: 1, Addr: 2, D: 6 }).clock();
  s.say('关掉 W 换到 0 号格，Q 是 0；再换回 2 号格，6 还在。').setInputs({ W: 0, Addr: 0 }).setInputs({ Addr: 2 });
}

function L10(s: Script) {
  s.say('Op 拆成两位：op0 管加 / 减（或 AND / XOR），op1 管算术还是逻辑。');
  const op = s.split(s.pin('Op'), 2, 'Op 拆位');
  s.say('减法 = 加上 B 的反码再 +1：op0 决定送进加法器的是 B 还是 ¬B，同时当 Cin。');
  const nB = s.not(s.pin('B'), 8);
  const beff = s.chip(T('mux8'), { A: s.pin('B'), B: nB, S: op[0] }, { alias: '加还是减' })('Y');
  const sum = s.chip(T('adder8'), { A: s.pin('A'), B: beff, Cin: op[0] }, { id: 'adder', alias: '8 位加法器' });
  s.say('逻辑通路：AND 和 XOR 各算一份，op0 挑一个。');
  const andAB = s.gate('AND', s.pin('A'), s.pin('B'), { bits: 8 });
  const xorAB = s.gate('XOR', s.pin('A'), s.pin('B'), { bits: 8 });
  const logic = s.chip(T('mux8'), { A: andAB, B: xorAB, S: op[0] }, { alias: '逻辑选择' })('Y');
  s.say('op1 最后决定 Y 来自算术还是逻辑。');
  const y = s.chip(T('mux8'), { A: sum('Y'), B: logic, S: op[1] }, { id: 'ymux', alias: '结果选择' })('Y');
  s.output(y, 'Y');
  s.say('N 就是 Y 的最高位。');
  const yb = s.split(y, 8, 'Y 拆位');
  s.output(yb[7], 'N');
  s.say('Z：把 8 位两两“或”起来，只要有一位是 1 就不是零，最后取反。');
  const or01 = s.gate('OR', yb[0], yb[1]);
  const or23 = s.gate('OR', yb[2], yb[3]);
  const or45 = s.gate('OR', yb[4], yb[5]);
  const or67 = s.gate('OR', yb[6], yb[7]);
  const any = s.gate('OR', s.gate('OR', or01, or23), s.gate('OR', or45, or67));
  s.output(s.not(any), 'Z');
  s.say('C：加法时就是进位；减法时“没进位”才是借位，所以和 op0 异或。逻辑运算时清零。');
  const nop1 = s.not(op[1]);
  s.output(s.gate('AND', s.gate('XOR', sum('Cout'), op[0]), nop1), 'C');
  s.say('V：两个加数同号、结果却变号就是溢出。同样只在算术运算时有效。');
  const ab = s.split(s.pin('A'), 8, 'A 拆位');
  const bb = s.split(beff, 8, 'B′ 拆位');
  const ov = s.gate('AND', s.gate('XNOR', ab[7], bb[7]), s.gate('XOR', ab[7], yb[7]));
  s.output(s.gate('AND', ov, nop1), 'V');
  s.say('试 255 + 1：八位放不下 256，结果是 0，Z 和 C 一起亮。').setInputs({ A: 255, B: 1, Op: 0 }).pause(900);
  s.say('换成 3 − 5：不够减要借位，C 亮；结果是 −2，N 也亮。').setInputs({ A: 3, B: 5, Op: 1 });
}

function L11(s: Script) {
  s.say('PC 是一个 8 位寄存器，E 决定这一拍走不走。');
  const pc = s.chip(T('register8'), { E: s.pin('E'), R: s.pin('R') }, { id: 'pcReg', alias: 'PC' });
  s.say('下一条地址：平时是 PC + 1，Jump=1 时换成 Target。');
  const inc = s.chip(T('increment8'), { A: pc('Q') }, { alias: '+1' });
  const next = s.chip(T('mux8'), { A: inc('Y'), B: s.pin('Target'), S: s.pin('Jump') }, { alias: '顺序还是跳转' });
  s.wire(next('Y'), 'pcReg', 'D');
  s.say('PC 送到 ROM 的地址口，ROM 立刻读出那一格的指令。');
  s.wire(pc('Q'), 'program', 'addr');
  s.say('IR 是 16 位寄存器，E=1 时在时钟沿抄下 ROM 送出的指令。');
  const ir = s.dff(16, s.pin('R'), { id: 'irReg', alias: 'IR' });
  const irm = s.chip(T('mux16'), { A: ir.q, B: s.pin('program', 'q'), S: s.pin('E') }, { alias: '取指使能' });
  s.wire(irm('Y'), ir.id, 'd');
  s.output(pc('Q'), 'PC');
  s.output(ir.q, 'IR');
  s.say('E=1 连打 3 拍：PC 一格一格往前数，IR 每拍换一条指令。').setInputs({ E: 1 }).clock(3);
}

function L12(s: Script) {
  s.say('三拍时序：一个 2 位寄存器在 0 → 1 → 2 → 0 之间转。E=1 且没有 Stop 才前进。');
  const en = s.gate('AND', s.pin('E'), s.not(s.pin('Stop')));
  const ph = s.chip(T('register2'), { E: en, R: s.pin('R') }, { id: 'phaseReg', alias: '拍计数' });
  const q = s.split(ph('Q'), 2, '拍拆位');
  s.say('下一拍：q 是 00 时变 01，01 时变 10，10 时回到 00。');
  const n0 = s.not(s.gate('OR', q[0], q[1]));
  const n1 = s.gate('AND', q[0], s.not(q[1]));
  s.wire(s.join([n0, n1], '下一拍'), 'phaseReg', 'D');
  s.output(ph('Q'), 'Phase');
  s.say('第 2 拍（10）就是执行拍。');
  const exec = s.gate('AND', q[1], s.not(q[0]));
  s.output(exec, 'Execute');
  s.say('译码器把 16 位指令拆开，告诉你是哪条指令、写法合不合法。');
  const d = s.chip(T('predecode'), { Instruction: s.pin('Instruction') }, { id: 'pre', alias: '译码器' });
  s.say('所有控制信号都要满足：执行拍、指令合法。');
  const active = s.gate('AND', exec, d('Valid'));
  const gate = (sig: Pin, port: string) => s.output(s.gate('AND', active, sig), port);
  s.say('WA：MOVI A、ADD、SUB、LOAD 都要写 A 寄存器。');
  const movA = s.gate('AND', d('Op1'), s.not(d('SelectB')));
  gate(s.gate('OR', s.gate('OR', movA, d('Op2')), s.gate('OR', d('Op3'), d('Op4'))), 'WA');
  s.say('WB：只有 MOVI B 写 B。');
  gate(s.gate('AND', d('Op1'), d('SelectB')), 'WB');
  s.say('访存、输出、停机各对应一条指令。');
  gate(d('Op5'), 'MemWrite');
  gate(d('Op4'), 'MemRead');
  gate(d('Op8'), 'OutWrite');
  gate(d('Op9'), 'Halt');
  s.say('跳转：JMP 一定跳，JZ 要 Z=1 才跳。');
  gate(s.gate('OR', d('Op6'), s.gate('AND', d('Op7'), s.pin('Z'))), 'Jump');
  s.say('ALUOp 只有 SUB 时是 01；非法指令不看拍数直接报出来。');
  s.output(s.join([s.gate('AND', active, d('Op3')), s.constant(0, 1, '0')], 'ALUOp'), 'ALUOp');
  s.output(s.not(d('Valid')), 'Invalid');
  s.say('送进一条 SUB（0x3000），E=1 打两拍：到了执行拍，ALUOp 和 WA 亮起。').setInputs({ Instruction: 0x3000, E: 1 }).clock(2);
}

function L13(s: Script) {
  const E = s.pin('E');
  const R = s.pin('R');
  s.say('先摆大部件：你搭过的指令寄存器和三拍时序，还有发给你的数据通路。');
  const ir = s.chip(T('register16'), { R }, { id: 'ir', alias: 'IR' });
  const phase = s.chip(T('phase'), { E, R }, { id: 'phase', alias: '三拍时序' });
  const data = s.chip(T('datapath'), { Instruction: ir('Q'), R }, { id: 'datapath', alias: '数据通路' });
  s.say('数据通路只在执行拍干活。');
  const exec = s.gate('AND', E, phase('Execute'));
  s.wire(exec, 'datapath', 'Exec');
  s.say('控制器看着 IR、零标志和拍数，算出每个控制信号。');
  const ctrl = s.chip(T('controller'), { Instruction: ir('Q'), Z: data('Z'), Phase: phase('Phase') }, { id: 'cu', alias: '控制器' });
  s.say('遇到 HLT 或非法指令就让时序停下来。');
  const stop = s.gate('OR', s.gate('OR', data('Halt'), data('Fault')), s.gate('AND', phase('Execute'), s.gate('OR', ctrl('Halt'), ctrl('Invalid'))));
  s.wire(stop, 'phase', 'Stop');
  s.say('PC 在执行拍末尾前进一格，或者跳到数据通路给的目标地址。');
  const pc = s.chip(T('pc'), { E: s.gate('AND', exec, s.not(stop)), Jump: data('Jump'), Target: data('Target'), R }, { id: 'pc', alias: 'PC' });
  s.wire(pc('PC'), 'program', 'addr');
  s.say('取指拍（第 0 拍）把 ROM 读出的指令抄进 IR。');
  s.wire(s.pin('program', 'q'), 'ir', 'D');
  const p = s.split(phase('Phase'), 2, '拍拆位');
  const fetch = s.not(s.gate('OR', p[0], p[1]));
  s.wire(s.gate('AND', s.gate('AND', E, fetch), s.not(data('Halt'))), 'ir', 'E');
  s.say('最后接上 256 字节的 RAM：地址、写入数据、写使能来自数据通路，读出的数据送回去。');
  const ram = s.place('RAM', { id: 'memory' });
  s.wire(data('Addr'), ram, 'addr');
  s.wire(data('Store'), ram, 'd');
  s.wire(data('MemWrite'), ram, 'we');
  s.wire(R, ram, 'rst');
  s.wire(s.pin(ram, 'q'), 'datapath', 'Data');
  s.say('把内部状态接到输出端，方便观察。');
  s.output(pc('PC'), 'PC');
  s.output(ir('Q'), 'IR');
  s.output(phase('Phase'), 'Phase');
  for (const port of ['A', 'B', 'Z', 'Out', 'Halt', 'Fault']) s.output(data(port), port);
  s.output(s.pin(ram, 'q'), 'Memory');
  s.say('通电：先复位，再一拍一拍地跑 ROM 里的程序。').setInputs({ E: 1, R: 1 }).clock().setInputs({ R: 0 });
  s.say('每 3 拍执行一条指令：MOVI A, 7 → MOVI B, 5 → ADD，A 变成 12。').clock(9);
}

const SOLUTIONS: Partial<Record<LogicLevelId, (s: Script) => void>> = { L01, L02, L03, L04, L05, L06, L07, L08, L09, L10, L11, L12, L13 };

export function solutionScript(levelId: LogicLevelId): Script {
  const fn = SOLUTIONS[levelId];
  if (!fn) throw new Error(`没有 ${levelId} 的演示脚本`);
  const s = new Script(levelId);
  fn(s);
  return s;
}
