import type { LevelModule } from '../../../platform/contracts.ts';
import { VaultScene } from '../scenes/vault/VaultScene.tsx';
import { STATIONS, VAULT_CAMERAS, VAULT_CLOSING, VAULT_KEEPSAKES, VAULT_SETS } from '../scenes/vault/layout.ts';
import { T05Panel } from '../ui/T05Panel.tsx';
import { lockRelic } from './relics.ts';
import { autoSolveT05, createT05State, gradeT05, outgrownT05, reduceT05, serializeT05, type T05Action, type T05State } from './T05.runtime.ts';

const T05: LevelModule<T05State, T05Action> = {
  id: 'T05',
  layout: 'stage',
  brief: {
    goal: '用两个小素数 5 和 19 配一对 RSA 钥匙，在 95 格的表盘上把 HI 锁上，再打开朋友用你的公钥锁好的回信。',
    steps: ['配钥匙：拨出 n 和 φ，挑一把和 φ 没有公因数的 e，再找到私钥 d', '上锁：把锁环推过 e 这把钥匙，记下 H（72）和 I（73）锁成了什么', '开锁：换上你的 d，把回信的两个数走回原来的字母', '撬锁：没有钥匙的人要试几把？先猜再试，然后把钥匙加长（不计入判题）'],
    hints: [
      'n = 5 × 19，φ = 4 × 18。e 不能和 φ 有公因数：72 = 2³ × 3²，所以偶数和 3 的倍数都不行。',
      'd 满足 e × d 除以 72 余 1。可以展开扩展欧几里得的表格，也可以从 e × d = 73、145、217… 里找能被 e 整除的。',
      'e = 5 时 d = 29。转到 5 次方：×底数、平方、平方、×底数（指数 1、2、4、5）。29 次方：×、平方、×、平方、×、平方、平方、×（1、2、3、6、7、14、28、29）。',
    ],
    contrast: {
      course: '课件第 11 章第 53–55 页用背包问题说明公钥与私钥各自的作用。教材第 11 版 12.6 节讲的就是 RSA，例子用素数 7 和 13：n = 91，e = 5，d = 29。',
      here: '教材那组数太小，公开的 5 自己也能把锁打开，所以本关换成 5 和 19，能选的公钥都代替不了私钥。95 格的表盘显示除以 95 的余数，连续平方和相乘可以减少求幂步骤。',
    },
    takeaway: '在这个教学例子里，发送者用公钥加密，接收者用私钥解密。小整数方便验算，不能用来保护真实消息。',
  },
  createInitialState: createT05State,
  reduce: reduceT05,
  grade: gradeT05,
  autoSolve: autoSolveT05,
  serializeDraft: serializeT05,
  outgrown: outgrownT05,
  stageKey: 'vault',
  set: VAULT_SETS[1],
  keepsakes: VAULT_KEEPSAKES,
  relic: lockRelic,
  closing: VAULT_CLOSING,
  Scene: VaultScene,
  Panel: T05Panel,
  camera: VAULT_CAMERAS[1],
  intro: [
    { position: [STATIONS[1] + 3.2, 4.0, 4.6], target: [STATIONS[1] + 3.5, 3.4, -6], durationMs: 2400, caption: '这扇门上的表盘有 95 格。乘出来的数再大，指针也只会停在其中一格。' },
    { position: [STATIONS[1] - 2.8, 4.6, 9.4], target: [STATIONS[1] - 3.4, 2.8, 0.4], durationMs: 2200, caption: '你来配两把钥匙：一把告诉所有人，用来上锁；一把自己留着，用来开锁。' },
  ],
};

export default T05;
