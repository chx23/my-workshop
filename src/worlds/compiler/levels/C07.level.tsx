import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { ComposingScene } from '../scenes/printshop/ComposingScene.tsx';
import { COMPOSING_CAMERAS, COMPOSING_CLOSING, COMPOSING_KEEPSAKES, COMPOSING_SETS, stationX } from '../scenes/printshop/layout.ts';
import { GrammarWorkbench } from '../ui/GrammarWorkbench.tsx';
import type { CompilerState } from './compilerRuntime.ts';
import { syntaxTreeRelic } from './relics.ts';
import { createGrammarState, gradeGrammar, grammarDemo, reduceGrammar, serializeGrammarDraft, type GrammarAction, type GrammarState } from './grammarRuntime.ts';

const X = stationX(1);
const INTRO: readonly IntroShot[] = [
  { position: [X, 5.6, 9.6], target: [X, 4.9, 0], durationMs: 2400, caption: '木架上长着一棵树：顶上是「语句」，底下是一个个单词。' },
  { position: [X, 5.2, 8.6], target: [X, 0.9, 3.2], durationMs: 2600, caption: '桌上每一块积木是一条规则。插到同样颜色的插座下面，树就接着往下长。' },
];

const module: LevelModule<GrammarState, GrammarAction> = {
  id: 'C07',
  brief: {
    goal: '补全表达式的规则，让该接受的句子都恰好长出一棵语法树（课件叫语法分析树），其余句子都被拒绝。',
    steps: ['看课件例题 z = x + y 卡在哪个词', '桌上每块积木是一条规则，编译原理的书里叫产生式。插到同色的插座下面，看树接着长', '再插一块多余的，看同一句话怎样长出两棵树、算出两个数', '只剩一棵树时，把 y = x - y + z 拿去和 C01 的编译器对一对，先猜两边算得一不一样（不计入判题）', '七个句子的灯全绿就可以提交'],
    hints: [
      '课件把表达式分成三层：Expression 管加减，Term 管乘除，Factor 是单个变量。',
      '“一项，加号，再接一个表达式”写成 Expression ::= Term + Expression；乘除照着在 Term 这一层写。',
      '打开 Term + Expression、Term − Expression、Factor × Term、Factor ÷ Term 这四条，其余候选都别开。',
    ],
    contrast: {
      course: '课件第 5 章用 BNF 和语法图定义 Statement、Expression、Term、Factor，并强调一个句子只能生成一棵语法分析树（p66）。减法的规则写成 Term - Expression，右边是一整段，所以右边先结合：12 - 3 + 2 得 7。',
      here: '你可以亲手增删规则，立刻看到哪些句子能推出来、在哪个单词卡住，以及什么样的规则会让同一个句子长出两棵树。同一句话还能交给 C01 的编译器：它每读到一项就先和左边合起来，得 11，和平时从左往右算一样。判题只看课件这组规则。',
    },
    takeaway: '文法就是语言的定义。规则没有二义，每个句子才只有一种结构；这种结构先算哪一边，也由规则的写法决定。',
  },
  layout: 'workspace',
  editor: '规则表',
  createInitialState: createGrammarState,
  reduce: reduceGrammar,
  grade: gradeGrammar,
  autoSolve: grammarDemo,
  serializeDraft: serializeGrammarDraft,
  stageKey: 'composing-room',
  set: COMPOSING_SETS[1],
  keepsakes: COMPOSING_KEEPSAKES,
  closing: COMPOSING_CLOSING,
  relic: (acts) => syntaxTreeRelic(acts[0] as CompilerState | undefined),
  Scene: ComposingScene,
  Panel: GrammarWorkbench,
  intro: INTRO,
  camera: COMPOSING_CAMERAS[1],
};

export default module;
