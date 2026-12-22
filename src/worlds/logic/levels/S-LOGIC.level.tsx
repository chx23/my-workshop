import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'S-LOGIC',
  brief: {
    goal: '随意搭电路做实验：门、触发器、存储器，还有各关的芯片（在左边的列表里）都可以用。',
    hints: [
      '从零件盒点一下或拖一个零件到板上；从输出脚拖一根线到输入脚就连上了。',
      '在左边的电路板上，按住 Shift 拖一个框，就能选中几个元件；在电路板下方给它起个名字，就能封装成芯片。',
      '打开「波形」，拨输入、打时钟，看每个信号怎么变。',
    ],
    takeaway: '再复杂的电路，也是小电路一层层封装起来的。',
  },
});
