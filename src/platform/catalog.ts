import {
  isLessonUnlocked,
  type CompletionRecord,
  type LessonMeta,
  type TrackId,
  type UnlockMode,
  type WorkbenchKind,
} from './contracts.ts';

export const LOGIC_LESSONS: readonly LessonMeta[] = [
  {
    id: 'L01',
    track: 'computing',
    stage: 'logic',
    order: 1,
    kind: 'lesson',
    title: '万能与非门（NAND → NOT）',
    subtitle: '用与非门构造非门，建立封装与复用抽象',
    courseRef: 'Ch1 p10–15',
    prerequisiteIds: [],
  },
  {
    id: 'L02',
    track: 'computing',
    stage: 'logic',
    order: 2,
    kind: 'lesson',
    title: '布尔完备（AND / OR / XOR）',
    subtitle: '德摩根律与多输出组合逻辑构造',
    courseRef: 'Ch1 p10–15',
    prerequisiteIds: ['L01'],
  },
  {
    id: 'L03',
    track: 'computing',
    stage: 'logic',
    order: 3,
    kind: 'lesson',
    title: '多路选择器（1 位与 4 位 MUX）',
    subtitle: '引入位宽总线 SPLIT/JOIN 与通道选择',
    courseRef: 'Ch1 / Ch2',
    prerequisiteIds: ['L02'],
  },
  {
    id: 'L04',
    track: 'computing',
    stage: 'logic',
    order: 4,
    kind: 'lesson',
    title: '全加器与 4 位串行加法',
    subtitle: '从半加器、全加器逐级封装多位二进制加法器',
    courseRef: 'Ch1 p10–14',
    prerequisiteIds: ['L03'],
  },
  {
    id: 'L05',
    track: 'computing',
    stage: 'logic',
    order: 5,
    kind: 'lesson',
    title: '补码减法与 Carry vs 有符号溢出 V',
    subtitle: '实现 A + ¬B + 1 并同步辨析无符号进位与补码溢出',
    courseRef: 'Ch1 p42–44',
    prerequisiteIds: ['L04'],
  },
  {
    id: 'L06',
    track: 'computing',
    stage: 'logic',
    order: 6,
    kind: 'lesson',
    title: '触发器、同步复位与使能寄存器',
    subtitle: 'DFF 上升沿采样与课件 p17 反馈锁存对照',
    courseRef: 'Ch1 p16–17',
    prerequisiteIds: ['L05'],
  },
  {
    id: 'L07',
    track: 'computing',
    stage: 'logic',
    order: 7,
    kind: 'lesson',
    title: '8 位寄存器与 4 位可逆计数器',
    subtitle: '并行状态位复用与模 16 反馈回绕',
    courseRef: 'Ch1 / Ch2',
    prerequisiteIds: ['L06'],
  },
  {
    id: 'L08',
    track: 'computing',
    stage: 'logic',
    order: 8,
    kind: 'lesson',
    title: '两级流水与同沿旧值规则',
    subtitle: '直观验证先采样旧值再同时更新的时序波形',
    courseRef: 'Ch2',
    prerequisiteIds: ['L07'],
  },
  {
    id: 'L09',
    track: 'computing',
    stage: 'logic',
    order: 9,
    kind: 'lesson',
    title: '4 格可寻址存储器（RAM 原理）',
    subtitle: '地址译码、独立写使能与组合读取及位宽诊断',
    courseRef: 'Ch1 p19–22',
    prerequisiteIds: ['L08'],
  },
  {
    id: 'L10',
    track: 'computing',
    stage: 'logic',
    order: 10,
    kind: 'lesson',
    title: '8 位全能 ALU（含 Z / C / N / V）',
    subtitle: '支持 ADD/SUB/AND/XOR 与完整四标志位输出',
    courseRef: 'Ch2 p34',
    prerequisiteIds: ['L09'],
  },
  {
    id: 'L11',
    track: 'computing',
    stage: 'logic',
    order: 11,
    kind: 'lesson',
    title: '程序计数器与取指电路（PC + ROM + IR）',
    subtitle: '同沿 IR 捕获指令并与 Appendix C 字节寻址对照',
    courseRef: 'Ch2 p50,56',
    prerequisiteIds: ['L10'],
  },
  {
    id: 'L12',
    track: 'computing',
    stage: 'logic',
    order: 12,
    kind: 'lesson',
    title: '三阶段时序与指令控制器（CU）',
    subtitle: 'Fetch → Decode → Execute 状态机与控制译码',
    courseRef: 'Ch2 p56',
    prerequisiteIds: ['L11'],
  },
  {
    id: 'L13',
    track: 'computing',
    stage: 'logic',
    order: 13,
    kind: 'lesson',
    title: '门级 8 位基础 CPU',
    subtitle: '组装完整可运行真门级 CPU 并观测寄存器与内存',
    courseRef: 'Ch2 全章',
    prerequisiteIds: ['L12'],
  },
  {
    id: 'L14',
    track: 'computing',
    stage: 'logic',
    order: 14,
    kind: 'lesson',
    title: '门级 CPU 汇编初体验',
    subtitle: '在真门级 CPU 上运行循环程序并引出 CS-RISC-16',
    courseRef: 'Ch2 / Ch5',
    prerequisiteIds: ['L13'],
  },
];

export const RISC_LESSONS: readonly LessonMeta[] = [
  {
    id: 'R01',
    track: 'computing',
    stage: 'risc',
    order: 1,
    kind: 'lesson',
    title: '位运算掩码与移位循环',
    subtitle: '掩码提取、算术右移 SAR 与循环右移 ROR 实测',
    courseRef: 'Ch2 习题',
    prerequisiteIds: [],
  },
  {
    id: 'R02',
    track: 'computing',
    stage: 'risc',
    order: 2,
    kind: 'lesson',
    title: '有符号比较与溢出陷阱',
    subtitle: '辨析 CMP 后的 C 与 V，用 JL/JGE 求有符号最大值',
    courseRef: 'Ch1 / Ch2',
    prerequisiteIds: ['R01'],
  },
  {
    id: 'R03',
    track: 'computing',
    stage: 'risc',
    order: 3,
    kind: 'lesson',
    title: '间接寻址与数组遍历',
    subtitle: '使用 LDR/STR 基址偏移寻址计算动态数组之和',
    courseRef: 'Ch2 / Ch4',
    prerequisiteIds: ['R02'],
  },
  {
    id: 'R04',
    track: 'computing',
    stage: 'risc',
    order: 4,
    kind: 'lesson',
    title: '硬件栈与子程序调用',
    subtitle: '用 CALL/RET/PUSH/POP 封装可复用子程序并观测 SP',
    courseRef: 'Ch2 / Ch5',
    prerequisiteIds: ['R03'],
  },
  {
    id: 'R05',
    track: 'computing',
    stage: 'risc',
    order: 5,
    kind: 'lesson',
    title: '递归函数与栈帧初探',
    subtitle: '汇编实现递归阶乘/斐波那契，实时追踪 FP 栈帧压弹',
    courseRef: 'Ch4 / Ch5',
    prerequisiteIds: ['R04'],
  },
  {
    id: 'R06',
    track: 'computing',
    stage: 'risc',
    order: 6,
    kind: 'lesson',
    title: '内存映射 I/O（MMIO 像素绘图）',
    subtitle: '向 0xF00–0xFFF 显存写入图案，理解统一地址外设映射',
    courseRef: 'Ch2 习题 20',
    prerequisiteIds: ['R05'],
  },
];

export const COMPILER_LESSONS: readonly LessonMeta[] = [
  {
    id: 'C01',
    track: 'computing',
    stage: 'compiler',
    order: 1,
    kind: 'lesson',
    title: '表达式、优先级与解析树',
    subtitle: '观察括号与乘加混合表达式如何生成 AST 与求值指令',
    courseRef: 'Ch5 p65–72',
    prerequisiteIds: [],
  },
  {
    id: 'C02',
    track: 'computing',
    stage: 'compiler',
    order: 2,
    kind: 'lesson',
    title: '结构化分支与循环（GCD）',
    subtitle: '用 if/else 与 while 实现最大公约数并对照跳转标签',
    courseRef: 'Ch4 / Ch5',
    prerequisiteIds: ['C01'],
  },
  {
    id: 'C03',
    track: 'computing',
    stage: 'compiler',
    order: 3,
    kind: 'lesson',
    title: '数组与插入排序',
    subtitle: '编译执行 Ch4 经典插入排序，观察间接访存与比较过程',
    courseRef: 'Ch4 算法',
    prerequisiteIds: ['C02'],
  },
  {
    id: 'C04',
    track: 'computing',
    stage: 'compiler',
    order: 4,
    kind: 'lesson',
    title: '值传递 vs 引用传递',
    subtitle: '修复按值传递失效函数，透视栈帧值拷贝与地址指针差异',
    courseRef: 'Ch5 p51–60',
    prerequisiteIds: ['C03'],
  },
  {
    id: 'C05',
    track: 'computing',
    stage: 'compiler',
    order: 5,
    kind: 'lesson',
    title: '递归与调用栈帧',
    subtitle: '编写递归算法并实时观察每层栈帧分配、返回与释放',
    courseRef: 'Ch4 / Ch5',
    prerequisiteIds: ['C04'],
  },
  {
    id: 'C06',
    track: 'computing',
    stage: 'compiler',
    order: 6,
    kind: 'lesson',
    title: '像素图形算法挑战',
    subtitle: '从 Mini-C 到编译、汇编、CPU 与 MMIO 显存全栈打通',
    courseRef: 'Ch2 / Ch4 / Ch5',
    prerequisiteIds: ['C05'],
  },
];

export const NEURAL_LESSONS: readonly LessonMeta[] = [
  {
    id: 'N01',
    track: 'neural',
    stage: 'neural',
    order: 1,
    kind: 'lesson',
    title: 'M-P 神经元与逻辑门',
    subtitle: '调节权重与偏置实现 AND/OR/NAND，并实证 XOR 线性不可分',
    courseRef: 'Ch10 感知机',
    prerequisiteIds: [],
  },
  {
    id: 'N02',
    track: 'neural',
    stage: 'neural',
    order: 2,
    kind: 'lesson',
    title: '激活函数实验室',
    subtitle: '同屏对比 Step / Sigmoid / Tanh / ReLU 的值与导数特性',
    courseRef: 'Ch10 激活函数',
    prerequisiteIds: ['N01'],
  },
  {
    id: 'N03',
    track: 'neural',
    stage: 'neural',
    order: 3,
    kind: 'lesson',
    title: '多层感知机（MLP）攻克 XOR',
    subtitle: '在节点画布中搭建隐藏层，观察二维决策边界弯曲',
    courseRef: 'Ch10 MLP',
    prerequisiteIds: ['N02'],
  },
  {
    id: 'N04',
    track: 'neural',
    stage: 'neural',
    order: 4,
    kind: 'lesson',
    title: '损失函数、反向传播与梯度下降',
    subtitle: '实时追踪计算图 ∂L/∂w 梯度回传脉冲并调参收敛',
    courseRef: 'Ch10 反向传播',
    prerequisiteIds: ['N03'],
  },
  {
    id: 'N05',
    track: 'neural',
    stage: 'neural',
    order: 5,
    kind: 'lesson',
    title: 'Token、Embedding 与位置编码',
    subtitle: '分词胶囊、向量热力图、余弦相似度与正弦位置编码',
    courseRef: 'Ch10 表示学习',
    prerequisiteIds: ['N04'],
  },
  {
    id: 'N06',
    track: 'neural',
    stage: 'neural',
    order: 6,
    kind: 'lesson',
    title: 'Self-Attention 自注意力工坊（Q / K / V）',
    subtitle: '可视化 Q·K^T/√d_k、Causal Mask 与双头注意力连线弧',
    courseRef: 'Ch10 Transformer',
    prerequisiteIds: ['N05'],
  },
  {
    id: 'N07',
    track: 'neural',
    stage: 'neural',
    order: 7,
    kind: 'lesson',
    title: 'Transformer Block 拼装',
    subtitle: '装配 LayerNorm、Multi-Head Attn、FFN 与 ResNet 残差旁路',
    courseRef: 'Ch10 p117 ResNet',
    prerequisiteIds: ['N06'],
  },
  {
    id: 'N08',
    track: 'neural',
    stage: 'neural',
    order: 8,
    kind: 'lesson',
    title: 'Mini-GPT 自回归大模型推理实验室',
    subtitle: '真实运行 2 层 2 头因果 Transformer，调控 Temperature/Top-K/Top-P',
    courseRef: 'Ch10 大语言模型',
    prerequisiteIds: ['N07'],
  },
];

export const ALL_SANDBOXES: readonly LessonMeta[] = [
  {
    id: 'S-LOGIC',
    track: 'computing',
    stage: 'logic',
    order: 99,
    kind: 'sandbox',
    title: '门级数字电路自由沙盒',
    subtitle: '自由摆放逻辑门、触发器、RAM 与自定义封装组件',
    courseRef: '自由实验',
    prerequisiteIds: [],
  },
  {
    id: 'S-RISC',
    track: 'computing',
    stage: 'risc',
    order: 99,
    kind: 'sandbox',
    title: 'CS-RISC-16 汇编与像素显存沙盒',
    subtitle: '自由编写 CS-RISC-16 汇编，探索寄存器、栈帧与 16×16 显存',
    courseRef: '自由实验',
    prerequisiteIds: [],
  },
  {
    id: 'S-COMPILER',
    track: 'computing',
    stage: 'compiler',
    order: 99,
    kind: 'sandbox',
    title: 'Mini-C 编译与全栈运行沙盒',
    subtitle: '编写任意 Mini-C 程序，观察词法、AST、汇编与实时调用栈',
    courseRef: '自由实验',
    prerequisiteIds: [],
  },
  {
    id: 'S-NEURAL',
    track: 'neural',
    stage: 'neural',
    order: 99,
    kind: 'sandbox',
    title: 'Mini-GPT 与神经网络自由实验室',
    subtitle: '自由调节网络拓扑、学习率、提示语与自回归采样参数',
    courseRef: '自由实验',
    prerequisiteIds: [],
  },
];

export const ALL_LESSONS: readonly LessonMeta[] = [
  ...LOGIC_LESSONS,
  ...RISC_LESSONS,
  ...COMPILER_LESSONS,
  ...NEURAL_LESSONS,
];

export const CATALOG: readonly LessonMeta[] = [...ALL_LESSONS, ...ALL_SANDBOXES];

export const LESSON_BY_ID: Readonly<Record<string, LessonMeta>> = Object.fromEntries(
  CATALOG.map((item) => [item.id, item])
);

export const DEFAULT_ACTIVE_LESSONS: Readonly<Record<WorkbenchKind, string>> = {
  logic: 'L01',
  risc: 'R01',
  compiler: 'C01',
  neural: 'N01',
};

export interface StageMeta {
  readonly id: WorkbenchKind;
  readonly track: TrackId;
  readonly title: string;
  readonly shortTitle: string;
  readonly description: string;
  readonly lessonRange: string;
}

export const STAGE_META: readonly StageMeta[] = [
  {
    id: 'logic',
    track: 'computing',
    title: '真门级里程碑',
    shortTitle: '逻辑门电路',
    description: '从 NAND 与非门出发，经补码溢出、触发器、RAM、ALU 与 CU 直抵门级 8 位 CPU。',
    lessonRange: 'L01–L14 + 沙盒',
  },
  {
    id: 'risc',
    track: 'computing',
    title: 'CS-RISC-16 微架构与汇编',
    shortTitle: 'CS-RISC-16',
    description: '16 位字长、4096 字统一内存、24 条正交操作码、硬件栈与 16×16 MMIO 像素显存。',
    lessonRange: 'R01–R06 + 沙盒',
  },
  {
    id: 'compiler',
    track: 'computing',
    title: 'Mini-C 四段可视化编译器',
    shortTitle: 'Mini-C 编译器',
    description: '词法 → 解析树 AST → CS-RISC 汇编 → 实时调用栈，打通值/引用传递与递归全栈。',
    lessonRange: 'C01–C06 + 沙盒',
  },
  {
    id: 'neural',
    track: 'neural',
    title: '从神经元到 Mini-GPT',
    shortTitle: '智能计算',
    description: '纯前端真实张量、自动微分、QKV 因果自注意力、残差 Block 与 2 层 Mini-GPT 推理。',
    lessonRange: 'N01–N08 + 沙盒',
  },
];

export function getStageItems(stage: WorkbenchKind): readonly LessonMeta[] {
  return CATALOG.filter((item) => item.stage === stage);
}

export function getStageLessons(stage: WorkbenchKind): readonly LessonMeta[] {
  return ALL_LESSONS.filter((item) => item.stage === stage);
}

export function getStageSandbox(stage: WorkbenchKind): LessonMeta {
  const found = ALL_SANDBOXES.find((item) => item.stage === stage);
  if (!found) {
    throw new Error(`Missing sandbox definition for stage: ${stage}`);
  }
  return found;
}

export function getTrackItems(track: TrackId): readonly LessonMeta[] {
  return CATALOG.filter((item) => item.track === track);
}

export function getMissingPrerequisites(
  lesson: LessonMeta,
  completions: Readonly<Record<string, CompletionRecord>>
): readonly LessonMeta[] {
  const missing: LessonMeta[] = [];
  for (const reqId of lesson.prerequisiteIds) {
    if (!Object.prototype.hasOwnProperty.call(completions, reqId) || !completions[reqId]) {
      const reqMeta = LESSON_BY_ID[reqId];
      if (reqMeta) {
        missing.push(reqMeta);
      }
    }
  }
  return missing;
}

export interface NextLessonTarget {
  readonly stage: WorkbenchKind;
  readonly lesson: LessonMeta;
  readonly isCrossStage: boolean;
}

/**
 * Resolves the next seamless learning target across all 34 lessons and cross-stage bridges:
 * L01..L14 -> R01..R06 -> C01..C06 -> N01..N08 -> S-NEURAL -> null.
 * Sandboxes and unknown IDs return null.
 */
export function getNextLessonTarget(currentLessonId: string): NextLessonTarget | null {
  if (!Object.prototype.hasOwnProperty.call(LESSON_BY_ID, currentLessonId)) {
    return null;
  }
  const current = LESSON_BY_ID[currentLessonId];
  if (!current || current.kind === 'sandbox') {
    return null;
  }
  const index = ALL_LESSONS.findIndex((item) => item.id === currentLessonId);
  if (index === -1) {
    return null;
  }
  if (index < ALL_LESSONS.length - 1) {
    const nextLesson = ALL_LESSONS[index + 1];
    return {
      stage: nextLesson.stage,
      lesson: nextLesson,
      isCrossStage: nextLesson.stage !== current.stage,
    };
  }
  const finalSandbox = getStageSandbox('neural');
  return {
    stage: finalSandbox.stage,
    lesson: finalSandbox,
    isCrossStage: finalSandbox.stage !== current.stage,
  };
}

export function resolveUnlockedLessonId(
  stage: WorkbenchKind,
  preferredLessonId: string,
  completions: Readonly<Record<string, CompletionRecord>>,
  unlockMode: UnlockMode
): string {
  const preferred = Object.prototype.hasOwnProperty.call(LESSON_BY_ID, preferredLessonId)
    ? LESSON_BY_ID[preferredLessonId]
    : undefined;
  if (preferred && preferred.stage === stage && isLessonUnlocked(preferred, completions, unlockMode)) {
    return preferred.id;
  }

  if (unlockMode === 'demo') {
    return DEFAULT_ACTIVE_LESSONS[stage];
  }

  const stageLessons = getStageLessons(stage);
  let latestUnlocked = DEFAULT_ACTIVE_LESSONS[stage];
  for (const lesson of stageLessons) {
    if (isLessonUnlocked(lesson, completions, unlockMode)) {
      latestUnlocked = lesson.id;
    }
  }
  return latestUnlocked;
}
