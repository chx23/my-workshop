import { createCircuitLevel } from './circuitModule.tsx';

export default createCircuitLevel({
  id: 'L01',
  brief: {
    goal: '只用与非门（NAND）搭出一个非门：A 是 0 时 Y 亮，A 是 1 时 Y 灭。',
    steps: [
      '从元件栏放一个与非门',
      '把 A 同时接到它的两个输入，输出接到 Y',
      '拨动 A，看 Y 是不是总和它相反',
      '选中它封装起来，这是你的第一块芯片（可选）',
    ],
    hints: [
      '看一下与非门的真值表：两个输入一样时，输出是什么？',
      'NAND(0,0)=1，NAND(1,1)=0。只要让两个输入永远相同就行。',
      '放一个 NAND，A 既接 a 也接 b，输出接 Y。',
    ],
    contrast: {
      course: '课本第 1 章把 AND、OR、NOT 当作三种基本门分别给出。',
      here: '这里只给你与非门。你会发现别的门都能用它拼出来，所以真实芯片常常整片都是同一种门。',
    },
    takeaway: '与非门是“万能”的：两个输入接在一起，它就是非门。',
  },
});
