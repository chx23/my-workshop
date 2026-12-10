import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'S-LOGIC',
  brief: {
    goal: '随意搭电路做实验：门、触发器、存储器和你做过的芯片都可以用。',
    hints: [
      '从元件栏点一下或拖一个元件到电路板上；从输出口拖一根线到输入口就连上了。',
      '选中几个元件，在电路板下方给它起个名字，就能封装成芯片。',
      '打开「波形」，拨输入、打时钟，看每个信号怎么变。',
    ],
    takeaway: '再复杂的电路，也是小电路一层层封装起来的。',
  },
});
