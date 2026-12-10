import type { LevelModule } from '../../../platform/contracts.ts';
import { T05Scene } from '../scenes/T05Scene.tsx';
import { T05Panel } from '../ui/T05Panel.tsx';
import { autoSolveT05, createT05State, gradeT05, reduceT05, serializeT05, type T05Action, type T05State } from './T05.runtime.ts';

const T05: LevelModule<T05State, T05Action> = {
  id: 'T05',
  layout: 'stage',
  brief: {
    goal: '用课本的 p = 7、q = 13 生成一对 RSA 密钥，在 91 格的表盘上把 HI 加密，再解开朋友用你的公钥发来的回信。',
    steps: ['算出 n 和 φ，选一个和 φ 互素的 e，求出私钥 d', '加密 H（72）和 I（73）：在表盘上转到 e 次方，记下密文', '解密回信的两个数：转到 d 次方，看看还原出哪两个字母'],
    hints: [
      'n = 7 × 13，φ = 6 × 12。e 不能和 φ 有公因数：72 = 2³ × 3²，所以偶数和 3 的倍数都不行。',
      'd 满足 e × d 除以 72 余 1。可以展开扩展欧几里得的表格，也可以从 e × d = 73、145、217… 里找能被 e 整除的。',
      'e = 5 时 d = 29。转到 5 次方：×底数、平方、平方、×底数（指数 1、2、4、5）。29 次方：×、平方、×、平方、×、平方、平方、×（1、2、3、6、7、14、28、29）。',
    ],
    contrast: {
      course: '课件用 p = 7、q = 13 得到 n = 91、e = 5、d = 29，并演示 23 加密成 4、4 再解密回 23。',
      here: '同样的数，但运算放在一个 91 格的表盘上：每次相乘超过 91 就绕回来。用“乘一次、平方”把很大的指数拆成几步，这就是快速幂。',
    },
    takeaway: '公钥 (n, e) 谁都能用来加密，只有知道 φ 才能算出 d 解密；而从 n 反推 p、q 在数很大时极其困难，RSA 的安全就建立在这里。',
  },
  createInitialState: createT05State,
  reduce: reduceT05,
  grade: gradeT05,
  autoSolve: autoSolveT05,
  serializeDraft: serializeT05,
  Scene: T05Scene,
  Panel: T05Panel,
  camera: { position: [2.0, 13.5, 6.0], target: [2.0, 0, 1.4] },
  intro: [
    { position: [-0.6, 6, 6], target: [-0.6, 0, 0], durationMs: 2400, caption: '这是一个有 91 格的表盘：数到 91 就回到 0，这就是“mod 91”。' },
    { position: [3, 4, 4], target: [-0.6, 0, -2], durationMs: 2200, caption: '每乘一次，指针就跳到乘积除以 91 的余数上。' },
  ],
};

export default T05;
