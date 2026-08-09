# HumanBoss Plane Prototype Runbook（已被 local-first 方向取代）

> 本文只保存 `feature/humanboss-v1` / `c4252c19e` 的历史验证证据。它依赖 Plane，未通过真实 Plane + Codex 人工闭环，因此不再代表 HumanBoss V1 验收结果。新的产品基线见 [PRD.md](PRD.md)，执行顺序见 [V1_PLAN.md](V1_PLAN.md)。local-first Walking Skeleton 完成后将重写本文。

验收日期：2026-08-09

## 自动验证命令

```bash
npm run test --workspace=@getpaseo/humanboss -- src/humanboss-flow.e2e.test.ts
npm run test:e2e --workspace=@getpaseo/app -- e2e/browser/humanboss.spec.ts
npm run test --workspace=@getpaseo/humanboss
npm run test --workspace=@getpaseo/app -- src/utils/host-routes.test.ts src/humanboss/humanboss-screen.test.tsx
```

浏览器 E2E 使用独立 Paseo daemon、真实 Paseo Workspace、mock HumanBoss HTTP/SSE；sidecar 纵向测试使用真实临时 Git repo、真实 `PlaneClient` 和 fake Plane HTTP server。

## PRD 第 18 节验收记录

| #   | 场景                                      | 证据                                                    | 结果                                            |
| --- | ----------------------------------------- | ------------------------------------------------------- | ----------------------------------------------- |
| 1   | Project tabs、未绑定关联、切换保留选择    | `humanboss-screen.test.tsx`                             | 通过                                            |
| 2   | 新目标创建 Plane Work Item 与 Codex 会话  | `goal-service.test.ts`、纵向测试                        | 通过                                            |
| 3   | 复杂目标生成 PRD/Plan 后停在 planned      | artifact、phase、agent rules 测试                       | 通过                                            |
| 4   | 简单目标无需“设为就绪”                    | `GoalService` immediate 流程；UI 无该动作               | 通过                                            |
| 5   | Plan checkbox 经 SSE 刷新                 | watcher 单测、浏览器 E2E `2/4 → 3/4`                    | 通过                                            |
| 6   | 无依赖任务使用不同 Worktree               | GoalService 与 Git-backed Paseo 测试                    | 自动证据覆盖创建隔离；真实 Codex 并行待人工复核 |
| 7   | B 问询不停止 A                            | `session-service.test.ts`                               | 通过                                            |
| 8   | 确认取消后接管；失败不转移 lease          | `session-service.test.ts`、浏览器 takeover body         | 通过                                            |
| 9   | 人工暂停优先于依赖事件                    | scheduler 单测、纵向 paused C                           | 通过                                            |
| 10  | A 合入后才创建 B Worktree                 | Git-backed 纵向测试                                     | 通过                                            |
| 11  | 默认 reviewable；autoMerge 使用独立 Agent | phase 与 IntegrationService 测试                        | 通过                                            |
| 12  | 同 Project Integration FIFO 串行          | `integration-service.test.ts`                           | 通过                                            |
| 13  | review.md 在任务详情展示                  | artifact 与 TaskDetail 实现；真实 review 命令待人工复核 | 部分通过                                        |
| 14  | 重启恢复映射、暂停、writer 和 merge lock  | JSON store、scheduler、Integration restart tests        | 通过                                            |
| 15  | 未修改 Paseo core/runtime protocol        | base commit diff 审计                                   | 通过                                            |

## 浏览器验收结果

Playwright 已验证：

- HumanBoss Project tab、Task table 和 checklist 可见；
- SSE 进度更新不会卸载右侧 Paseo Workspace；
- “停止 A 并在此继续”发送正确的 from/to Agent ID 和老板指令；
- sidecar 后续断线时显示局部错误，已有任务和 Workspace 保持可见。

真实 Plane + 真实 Codex CLI 的端到端人工操作尚未执行，因为当前环境未提供 `PLANE_API_TOKEN`、Plane 实例和可安全写入的验收 Project。启动命令和所需环境变量见 `README.md`。

## 上游改动审计

比较基准：`7761d122d88d11510cd0deaf7821d1d7b7bec39b`

审计结果：

- 核心功能集中在 `packages/humanboss/` 和 `packages/app/src/humanboss/`；
- App 上游 patch 仅包含 route、host route builder 和桌面 sidebar 入口；
- 根目录只修改 workspace/命令、lockfile 和文档索引；
- 未修改 `packages/protocol/`、Provider、AgentManager、Workspace store 或移动端 relay protocol。

## 已知限制

- App 全量 typecheck 当前被未修改文件 `packages/app/src/components/draggable-list.native.tsx:122` 的既有 `dragGestureHostPresented` 类型错误阻塞；HumanBoss 目标测试与定向 lint 均通过。
- planning-only 依赖 Codex mode 与 prompt 约束，不是强文件系统沙箱。
- Plane API 版本差异仍集中在 `plane/client.ts`，上线真实实例前应再次验证 Work Item/Comment endpoint。
- Integration Agent 只操作本地主线，不 push、不部署；主线 dirty 或 Git 验证失败会进入需老板处理状态。
