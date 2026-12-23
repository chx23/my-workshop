# 教师离线 Docker 包 · 2026-12-23

- 本交接只适用于分支 `codex/teacher-docker`，打包源码 HEAD 为 `effa6cc`。未合入游戏开发分支，维持公网原状。[前序交接](archive/HANDOFF_HISTORY.md)。
- 成品位于课程目录下的 `Pixel-Workshop-Docker.zip`。最新试玩为 `79b6411` 加旅程图工作区快照。演示为 `0a67b71` 公开版。详见[复测与打包记录](teacher-docker.md)。
- 两套 `npm run build` 和 `npm run talk:check` 通过。原生 ARM64 及模拟 AMD64 各 875 个资源一致。Chrome 汇报 11 段无报错，试玩验证迷宫、独立存档与搜索。
- 未实测 Windows 批处理和全部关卡。

## Needs Decision

- 无。

## Next Steps

- 若后续修改汇报，先复测演示脚本与其内嵌游戏版本是否匹配。
