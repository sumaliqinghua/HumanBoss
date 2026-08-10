# HumanBoss

HumanBoss 是 Paseo 之上的本地老板工作台。它在多个 Project 和 Task 之间汇总 Paseo Workspace、Agent session、Worktree，以及任务的 `prd.md`、`plan.json`、`assumptions.md` 和验收说明。

## 当前状态

`feature/humanboss-local-first` 正在将 Plane-first 技术原型校正为 Paseo 原生层级上的 Task 控制层：

- Paseo 是 Project、Workspace、Worktree、Agent session 和对话的事实来源；
- HumanBoss 只保存 Task、Workspace 关联、依赖和调度策略；
- `plan.json` 是任务步骤、进度和老板验收项的事实来源；
- HumanBoss 按 Workspace 查询 Paseo 会话，不区分主会话/子会话，也不维护唯一 writer；
- Plane 只作为界面参考和未来可选 Connector，V1 不要求部署 Plane 或配置 API Token；
- Tasks 使用独立全宽控制中心，点击 Task 跳转到现有 Paseo Workspace/Agent 页面；
- Walking Skeleton 未经老板亲自验收前，当前代码不能视为 V1 完成。

Plane 技术原型保留在历史 commit `c4252c19e`，只作为技术验证记录。新版不兼容旧 state，不保留会话接管模型。

## 文档

| 文档                                                       | 内容                                                                           |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [PRD.md](PRD.md)                                           | Task、`plan.json`、Paseo Workspace/session 关系和产品边界                      |
| [V1_PLAN.md](V1_PLAN.md)                                   | 老板可读里程碑和对应 Agent 执行清单                                            |
| [V1_RUNBOOK.md](V1_RUNBOOK.md)                             | Plane 原型的历史验证记录；local-first Runbook 将在 Walking Skeleton 完成后重写 |
| [COMPLEX_AI_TASK_PROTOCOL.md](COMPLEX_AI_TASK_PROTOCOL.md) | 复杂 AI 任务从讨论、PRD、计划、执行、验收到恢复上下文的协作协议                |

## 固定架构边界

- HumanBoss 不复制 Paseo 的 Agent/runtime、聊天、终端、文件、浏览器或 Worktree；
- HumanBoss 业务代码限制在 `packages/humanboss/` 和 `packages/app/src/humanboss/`；
- V1 不修改 Provider、AgentManager、Workspace store 或 `packages/protocol`；
- V1 只支持本机 Web 和 Electron；Provider、Model 和 Mode 复用 Paseo 当前能力，不由 HumanBoss 限制；
- 默认一个 Task 一个 Worktree，但允许多个 Workspace 和多个会话；HumanBoss 不分派 Agent，不自动合入主线；
- `afterTaskMerged` 只在前置 Task 已通过验证并成功进入主线后解除依赖。

## 计划中的 local-first 开发启动

Walking Skeleton 完成后，仓库根目录应能在不设置任何 `PLANE_*` 环境变量的情况下运行：

```bash
npm run dev:server
npm run dev:humanboss
npm run dev:app
```

当前 commit 仍处于规格校正阶段，以上无 Plane 启动条件尚未实现。实际运行方式以 Walking Skeleton 阶段更新后的 [V1_RUNBOOK.md](V1_RUNBOOK.md) 为准。
