import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L01',
  brief: {
    goal: '只用与非门（NAND）搭出一个非门（NOT）。',
    steps: [
      '从零件盒拿一个与非门放到板上',
      '把 A 同时接到它的两个输入，输出接到 Y',
      '拨动 A，看 Y 怎么跟着变',
      '选中它封装起来，这是你的第一块芯片（可选）',
    ],
    hints: [
      '看一下与非门的真值表：两个输入一样时，输出是什么？',
      'NAND(0,0)=1，NAND(1,1)=0。只要让两个输入永远相同就行。',
      '放一个 NAND，A 既接 a 也接 b，输出接 Y。',
    ],
    contrast: {
      course: '课件第 1 章第 13 页分别给出与、或、异或、非四种门，第 15 页说与非门是与门后面接一个非门。',
      here: '这里只给你与非门。你会发现别的门都能用它拼出来，所以只要有它一种，别的门都不缺。',
    },
    takeaway: '与非门是“万能”的：两个输入接在一起，它就是非门。',
  },
});
