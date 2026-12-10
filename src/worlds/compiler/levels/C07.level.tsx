import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { ParseTreeScene } from '../scenes/ParseTreeScene.tsx';
import { GrammarWorkbench } from '../ui/GrammarWorkbench.tsx';
import { createGrammarState, gradeGrammar, grammarDemo, reduceGrammar, serializeGrammarDraft, type GrammarAction, type GrammarState } from './grammarRuntime.ts';

const INTRO: readonly IntroShot[] = [
  { position: [0, 1.6, 5.2], target: [0, 0.4, 0.9], durationMs: 2400, caption: '底下这条带子是一个句子，每一格是一个单词。' },
  { position: [0, 7.5, 7], target: [0, 6, 0], durationMs: 2400, caption: '顶上是开始符号 Statement。文法规则决定它能长成哪些句子。' },
];

const module: LevelModule<GrammarState, GrammarAction> = {
  id: 'C07',
  brief: {
    goal: '补全表达式文法，让应接受的句子都恰好推出一棵解析树，其余句子都被拒绝。',
    steps: ['先点课件例题 z = x + y，看它卡在哪里', '给 Expression 和 Term 加上合适的产生式', '检查每个句子：绿色表示符合要求，两棵树说明文法有二义性'],
    hints: [
      '课件把表达式分成三层：Expression 管加减，Term 管乘除，Factor 是单个变量。',
      '“一项，加号，再接一个表达式”写成 Expression ::= Term + Expression；乘除照着在 Term 这一层写。',
      '打开 Term + Expression、Term − Expression、Factor × Term、Factor ÷ Term 这四条，其余候选都别开。',
    ],
    contrast: {
      course: '课件第 5 章用 BNF 和语法图定义 Statement、Expression、Term、Factor，并强调一个句子只能生成一棵语法分析树。',
      here: '你可以亲手增删规则，立刻看到哪些句子能推出来、在哪个单词卡住，以及什么样的规则会让同一个句子长出两棵树。',
    },
    takeaway: '文法就是语言的定义：规则写得分层、无二义，编译器才能为每个句子找到唯一的结构。',
  },
  layout: 'workspace',
  createInitialState: createGrammarState,
  reduce: reduceGrammar,
  grade: gradeGrammar,
  autoSolve: grammarDemo,
  serializeDraft: serializeGrammarDraft,
  Scene: ParseTreeScene,
  Panel: GrammarWorkbench,
  intro: INTRO,
  camera: { position: [0, 4.4, 13.2], target: [0, 3.0, 0] },
};

export default module;
