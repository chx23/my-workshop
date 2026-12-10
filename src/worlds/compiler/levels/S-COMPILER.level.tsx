import { createCompilerLevel } from './compilerModule.tsx';

export default createCompilerLevel({
  id: 'S-COMPILER',
  brief: {
    goal: '随意写一段 Mini-C 程序，看它经过每个编译阶段，再在 CPU 上跑起来。',
    steps: ['改代码，点「编译」看语法树和汇编', '点树上的节点或汇编行，找到它们在源码里的出处', '运行，看输出、调用栈和屏幕'],
    hints: [
      'Mini-C 支持 int 变量和数组、if / while、函数与递归、ref 引用传参，以及 in、out、outc、pixel。',
      '把光标放在某一行，三维舞台就会显示这一行的单词、语法树和生成的指令。',
      '想看栈怎样长高，就写一个递归函数并单步运行；想画画，就用两层循环调用 pixel。',
    ],
    takeaway: '你写下的每一行代码，都会经过同样的四个阶段，变成 CPU 一条条执行的指令。',
  },
  autoSolve: () => [],
  scene: { focusPattern: 'return fib', frames: true, screen: true },
});
