# HumanBoss

HumanBoss 是 Paseo 之上的本地任务控制层。它把 Plane Work Item、Paseo Workspace、Agent、Worktree 和仓库内的 `PRD.md`、`plan.md` 关联起来，让老板在多个项目之间查看进度、继续对话、暂停、接管和安排自动集成。

HumanBoss 不复制 Paseo 的 Agent/runtime 能力，也不自建另一套完整工单系统。

## 文档

| 文档                     | 内容                                             |
| ------------------------ | ------------------------------------------------ |
| [PRD.md](PRD.md)         | 产品边界、核心流程、状态投影、数据归属和验收标准 |
| [V1_PLAN.md](V1_PLAN.md) | V1 的文件边界、实现顺序、测试、验证和提交计划    |

## 固定架构决策

- Plane 是 Project 和 Work Item 的事实来源。
- Paseo 是 Workspace、Agent、Worktree、对话时间线和运行状态的事实来源。
- Git 和任务文件是代码、`PRD.md`、`plan.md`、`assumptions.md` 与审阅说明的事实来源。
- HumanBoss 只持久化外部 ID 映射、启动策略、当前写入 Agent、人工暂停和集成任务。
- V1 新增 `packages/humanboss/` 本地 sidecar，并把 App 代码隔离到 `packages/app/src/humanboss/`。
- V1 不修改 Provider、AgentManager、Workspace 数据模型或 Paseo protocol。
- V1 只支持本机 Web 和 Electron；移动端与 relay 等到需要 protocol capability 时再实现。
