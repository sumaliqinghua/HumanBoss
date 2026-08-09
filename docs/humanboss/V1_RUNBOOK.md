# HumanBoss V1 运行手册

HumanBoss V1 是 Paseo 的本地 Task 控制层，不需要 Plane 地址、Plane Token 或外部账号。

## 启动 sidecar

先确保 Paseo daemon 已启动，再在仓库根目录执行：

```bash
export HUMANBOSS_PASEO_URL="ws://127.0.0.1:6767"
export HUMANBOSS_LISTEN="127.0.0.1:6771"
npm run dev:humanboss
```

如果 Paseo 使用其他端口，只修改 `HUMANBOSS_PASEO_URL`。HumanBoss 状态默认写入 `~/.paseo/humanboss/state.v2.json`；临时验收可以设置 `PASEO_HOME=/tmp/humanboss-smoke`。

## Task/Plan CLI

```bash
npm run humanboss -- task list
npm run humanboss -- task context TASK_ID --json
npm run humanboss -- task next TASK_ID --json
npm run humanboss -- session list --task TASK_ID --json
npm run humanboss -- workspace list --task TASK_ID --json
npm run humanboss -- plan init TASK_ID --file /path/to/plan.json
npm run humanboss -- plan item set TASK_ID ITEM_ID --status done --expected-revision 4
```

CLI 默认连接 `http://127.0.0.1:6771`，可用 `HUMANBOSS_URL` 覆盖。

## 页面验收

在 Paseo App 打开对应 Host 的 Tasks 页面：

1. 顶部 Project tabs 应来自 Paseo Project；
2. 表格显示 Task 阶段、Plan 完成数、验收、Workspace、会话和依赖；
3. 展开 Task 查看 `plan.json`、验收命令和关联会话；
4. 点击 Workspace 后进入 Paseo 原有 Workspace/Agent 页面；
5. 切换“甘特”查看 Task 计划进度条。

Tasks 页面不重复实现聊天、终端、文件、浏览器和 Git 面板。

## 依赖和集成

- `afterTaskMerged` Task 会先保存在 state 中，不创建执行 Workspace；
- 前置 Task 的 source commit 被 Git 验证进入目标主线后，sidecar 才创建后置 Task Worktree 和 Agent；
- 默认 `autoMerge=false`；显式调用 `POST /api/v1/tasks/:id/integrate` 且 Task 开启 `autoMerge` 后，按 Project 串行启动 Integration Agent；
- HumanBoss 不 push、不部署；冲突、dirty 主线和验证失败会写入 Task 的 `lastError`。

## 目前未替代的 Paseo 能力

停止/恢复某个会话、继续对话、查看终端和验收成品仍使用 Paseo 原有 Workspace/Agent 页面。HumanBoss 不区分主会话/子会话，也不维护 Task 级 writer 锁。
