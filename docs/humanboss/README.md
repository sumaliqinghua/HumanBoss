# HumanBoss

HumanBoss 是 Paseo 之上的本地老板工作台。它在多个本地 Project 和 Task 之间组织 Paseo Workspace、Agent、Worktree 以及仓库中的 `PRD.md`、`plan.md`、`assumptions.md` 和 `review.md`。

## 当前状态

`feature/humanboss-local-first` 正在将 Plane-first 技术原型校正为 local-first V1：

- HumanBoss 本地 Store 是 Project 和 Task 的事实来源；
- Paseo 是 Workspace、Worktree、Agent、对话和运行状态的事实来源；
- Git 和任务文件是代码、计划和验收信息的事实来源；
- Plane 只作为界面参考和未来可选 Connector，V1 不要求部署 Plane 或配置 API Token；
- Walking Skeleton 未经老板亲自验收前，当前代码不能视为 V1 完成。

Plane 技术原型保留在 `feature/humanboss-v1` 的 `c4252c19e`，用于复用已验证的 Paseo adapter、artifact、会话接管、调度、Integration 和 UI 代码，不作为产品事实源。

## 文档

| 文档                           | 内容                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------ |
| [PRD.md](PRD.md)               | local-first 产品边界、首次使用路径、事实来源和验收门                           |
| [V1_PLAN.md](V1_PLAN.md)       | Walking Skeleton 优先的测试先行实施计划                                        |
| [V1_RUNBOOK.md](V1_RUNBOOK.md) | Plane 原型的历史验证记录；local-first Runbook 将在 Walking Skeleton 完成后重写 |

## 固定架构边界

- HumanBoss 不复制 Paseo 的 Agent/runtime、聊天、终端、文件、浏览器或 Worktree；
- HumanBoss 业务代码限制在 `packages/humanboss/` 和 `packages/app/src/humanboss/`；
- V1 不修改 Provider、AgentManager、Workspace store 或 `packages/protocol`；
- V1 只支持本机 Web 和 Electron，只创建 Codex Agent；
- 默认一个 Task 一个 Worktree、一个当前写入 Agent，不自动合入主线；
- `afterTaskMerged` 只在前置 Task 已通过验证并成功进入主线后解除依赖。

## 计划中的 local-first 开发启动

Walking Skeleton 完成后，仓库根目录应能在不设置任何 `PLANE_*` 环境变量的情况下运行：

```bash
npm run dev:server
npm run dev:humanboss
npm run dev:app
```

当前 commit 仍处于规格校正阶段，以上无 Plane 启动条件尚未实现。实际运行方式以 Walking Skeleton 阶段更新后的 [V1_RUNBOOK.md](V1_RUNBOOK.md) 为准。
