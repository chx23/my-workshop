# REVIEW.md — 五维独立对抗审查与防假通过清单

> 本清单供独立只读核验者（`verifier-core` / `verifier-e2e`）及任何代码审查者在合入 `main` 前执行。所有检查均坚持 **Evidence before Assertions**，发现任何 Blocker 级问题必须退回作者修复，禁止带病合入。

---

## 一、五维对抗审查清单

### 维度 1：业务与教学闭环完整性（Real Execution & Pedagogical Closure）
- [ ] 所有关卡判题均基于**真实引擎运行结果**与**独立数学/规范 Oracle**，而非写死关卡 ID 放行或静态播放假结果。
- [ ] 门级关卡（L01–L14）在参考解下真实通过组合/时序求值，且与 DigitalJS 网表语义等价；L05 同时验证 `Carry` 与有符号溢出 `V`。
- [ ] CS-RISC-16（R01–R06）真实执行 `FETCH → DECODE → EXECUTE` 微拍、4096 字统一内存、硬件栈与 MMIO 像素显存。
- [ ] Mini-C（C01–C06）经过完整 `Lexer → Parser(AST) → CodeGen → CS-RISC Assembler → CS-RISC Machine` 端到端真实执行，无绕过汇编直接解释执行 Mini-C 的作弊捷径。
- [ ] Neural（N01–N08）全部使用纯 TypeScript 真实张量计算与自动微分，Mini-GPT 真实完成嵌入、2 层 2 头因果注意力、残差/LayerNorm/FFN、LM Head 与 Temperature/Top-K/Top-P 采样。
- [ ] 演示模式下的「载入参考解」明确标注为演示参考，**不伪造**用户个人独立通关证明（`passedByUser` / `demoReference` 清晰区分）。

### 维度 2：零静默兜底与 Fail-Closed 纪律（No Silent Fallbacks）
- [ ] 门级 Worker 加载失败、执行超时或抛错时，明确展示 `error` 状态与可读原因并提供重试按钮，严禁静默卡死或返回伪造成功。
- [ ] 汇编器与编译器遇到非法语法、未定义标签/标识符、越界地址或类型错误时，返回带精确行列号的结构化诊断，严禁吞异常或生成残缺机器码继续跑。
- [ ] 存档 JSON 导入严格校验版本号、字段类型与范围，畸形 JSON 或非法枚举值必须拒绝并保留原本地存档完好无损。
- [ ] 运行时除零（`DIV`）、栈溢出（`SP <= 0xA00`）、栈下溢（`SP >= 0xDFF`）、非法操作码与指令步数超限均触发显式可诊断 `FAULT` 状态。

### 维度 3：反 Reward Hacking 与测试真实性（Anti-Reward-Hacking）
- [ ] 严禁通过删除测试用例、缩小测试范围、放宽合理容差或注释失败断言来换取测试通过。
- [ ] 核心算法必须有交叉验证：
  - 门级引擎：编译型求值器 vs DigitalJS 双路径等价单测；
  - CS-RISC：汇编 → 编码 → 解码/反汇编往返测试 + 有符号/无符号溢出边界（`0x7FFF+1`, `0x8000-1`）；
  - Autograd：所有核心算子须通过**有限差分数值梯度检验**（`|analytic - numeric| < 1e-4`）；
  - Self-Attention：严格验证 Causal Mask 上三角注意力权重为 `0`、每行 Softmax 和为 `1`。
- [ ] 单元测试不得 Mock 被测核心仿真引擎来伪造通过。

### 维度 4：基础设施复用与架构边界（Reuse & Boundary Hygiene）
- [ ] `npm run check:hygiene` 零错误通过，零跨主线非法导入、零死链、`AGENTS.md` ≤150 行、`docs/HANDOFF.md` ≤35 行。
- [ ] 所有 Workbench 组件实现 [src/platform/contracts.ts](./src/platform/contracts.ts) 中的 `TrackWorkbenchProps`，未破坏平台冻结接口。
- [ ] UI 全面复用 [DESIGN.md](./DESIGN.md) 与 [src/platform/theme.css](./src/platform/theme.css) 的 CSS 变量，在 Light 与 Dark 双主题下均具备清晰对比度与无溢出布局。

### 维度 5：运行期安全与边界防护（Runtime Safety & Determinism）
- [ ] 所有循环执行（CPU `run`、训练循环、自回归生成）均设明确上限/步数预算，死循环或极端输入不会冻结浏览器主线程。
- [ ] 无 `eval` / `new Function` 执行用户输入代码，无未转义 `dangerouslySetInnerHTML` 注入风险。
- [ ] 所有随机采样或权重初始化支持确定性 Seed，保证单测与课堂演示 100% 可复现。

---

## 二、Swarm 五类「假通过」红线（发现即一票否决）

1. **红线 1 — 跳过或缩水门禁**：只跑单个测试文件却宣称 `npm test` 通过，或在 `check:hygiene` / `tsc -b` 存在错误时跳过直接汇报完成。
2. **红线 2 — 结果打表/硬编码冒充仿真**：按关卡名或输入字符串查表返回预设输出、预设 AST、预设汇编或预设 GPT 续写文本，绕过真实计算引擎。
3. **红线 3 — 弱化或删改验收断言**：为让脆弱实现变绿而把严格误差阈值放宽数个量级、删掉边界条件用例或捕获断言错误返回 `true`。
4. **红线 4 — 无实测证据的口头完工**：汇报结果缺少本次实跑的精确命令、通过/失败用例数与最新 `git rev-parse HEAD` SHA，或复用改代码之前的旧日志。
5. **红线 5 — 越权改文件或偷改冻结契约**：作者修改白名单之外的目录（如擅改 `../logic-workshop/`、他轨目录、或未经协调改动 `src/platform/contracts.ts` / `docs/HANDOFF.md`）。
