# CS Workshop (`my-workshop`)

清华大学《计算机科学基础》（10240022-90）双主线交互式实验工坊：

- **计算系统主线（Computing Track）**：14 关真门级里程碑（`L01`–`L14`）→ 6 关 CS-RISC-16 周期精确微架构与汇编（`R01`–`R06`）→ 6 关 Mini-C 四段可视化编译器（`C01`–`C06`）+ 3 个自由沙盒。
- **智能计算主线（Neural Track）**：8 关纯前端张量 / 自动微分 / 自注意力 / Mini-GPT 实验（`N01`–`N08`）+ 1 个自由沙盒。

全站共 **34 关 + 4 沙盒**，全部计算在浏览器本地真实执行，支持「学术白昼纸墨风 / 工程深色暗室风」双主题与「闯关学习 / 演示复习全解锁」双模式。

## 快速开始

```bash
npm install
npm run dev
```

## 质量门禁命令

```bash
npm run check:hygiene   # 文档行数、死链、架构导入边界检查
npm test                # Vitest 单元测试
npm run build           # TypeScript 严格检查 + Vite 生产构建
npm run test:e2e        # Playwright 端到端验收
```

## 文档导航

- 唯一跨工具规则书：[AGENTS.md](./AGENTS.md)
- 视觉与组件规范：[DESIGN.md](./DESIGN.md)
- 独立对抗审查清单：[REVIEW.md](./REVIEW.md)
- 最新会话交接：[docs/HANDOFF.md](./docs/HANDOFF.md)
- 协作看板：[docs/BOARD.md](./docs/BOARD.md)
- 架构与冻结契约：[docs/specs/platform-contracts.md](./docs/specs/platform-contracts.md)、[docs/specs/cs-risc-isa.md](./docs/specs/cs-risc-isa.md)、[docs/specs/mini-c-spec.md](./docs/specs/mini-c-spec.md)、[docs/specs/neural-llm-spec.md](./docs/specs/neural-llm-spec.md)
- 实施计划归档：[docs/antigravity/implementation_plan.md](./docs/antigravity/implementation_plan.md)
