# HumanBoss

HumanBoss 是 Paseo 之上的本地任务控制层。它把 Plane Work Item、Paseo Workspace、Agent、Worktree 和仓库内的 `PRD.md`、`plan.md` 关联起来，让老板在多个项目之间查看进度、继续对话、暂停、接管和安排自动集成。

HumanBoss 不复制 Paseo 的 Agent/runtime 能力，也不自建另一套完整工单系统。

## 文档

| 文档                           | 内容                                             |
| ------------------------------ | ------------------------------------------------ |
| [PRD.md](PRD.md)               | 产品边界、核心流程、状态投影、数据归属和验收标准 |
| [V1_PLAN.md](V1_PLAN.md)       | V1 的文件边界、实现顺序、测试、验证和提交计划    |
| [V1_RUNBOOK.md](V1_RUNBOOK.md) | 本地启动、验收证据、限制和上游改动审计           |

## 固定架构决策

- Plane 是 Project 和 Work Item 的事实来源。
- Paseo 是 Workspace、Agent、Worktree、对话时间线和运行状态的事实来源。
- Git 和任务文件是代码、`PRD.md`、`plan.md`、`assumptions.md` 与审阅说明的事实来源。
- HumanBoss 只持久化外部 ID 映射、启动策略、当前写入 Agent、人工暂停和集成任务。
- V1 新增 `packages/humanboss/` 本地 sidecar，并把 App 代码隔离到 `packages/app/src/humanboss/`。
- V1 不修改 Provider、AgentManager、Workspace 数据模型或 Paseo protocol。
- V1 只支持本机 Web 和 Electron；移动端与 relay 等到需要 protocol capability 时再实现。

## 本地启动

HumanBoss V1 需要一个可用的 Plane Workspace/API token、开发端口 6768 上的 Paseo daemon、本机 Codex CLI，以及已关联到本地 Git repo 的 Plane Project。

环境变量：

| 变量                        | 示例                    | 用途                                 |
| --------------------------- | ----------------------- | ------------------------------------ |
| `PLANE_API_URL`             | `http://127.0.0.1:8000` | Plane API 根地址                     |
| `PLANE_API_TOKEN`           | `plane_api_...`         | Plane API Key，只从环境读取          |
| `PLANE_WORKSPACE_SLUG`      | `acme`                  | Plane Workspace slug                 |
| `HUMANBOSS_PASEO_URL`       | `ws://127.0.0.1:6768`   | Paseo daemon WebSocket               |
| `HUMANBOSS_LISTEN`          | `127.0.0.1:6771`        | sidecar loopback 地址，可省略        |
| `HUMANBOSS_ALLOWED_ORIGINS` | `http://localhost:8081` | 允许访问 sidecar 的浏览器 Origin     |
| `PASEO_HOME`                | `~/.paseo`              | state 和 task artifacts 的本地根目录 |

分别在三个终端运行：

```bash
npm run dev:server
npm run dev:humanboss
npm run dev:app
```

页面入口为 Paseo 桌面侧栏的 `HumanBoss`，或 `/h/{serverId}/humanboss`。

页面显示“HumanBoss sidecar 未运行”表示 6771 不可访问、Origin 未允许或 sidecar 启动失败。该错误只影响 HumanBoss 区域，不会让 Paseo Workspace 白屏。

V1 是 local-only：不暴露公网监听、不支持移动端/relay、不 push、不部署。自动合入只操作本地主线，并在 Git ancestry 验证成功后才标记 `merged`。

上游改动范围可用以下命令审计：

```bash
git diff --name-only 7761d122d88d11510cd0deaf7821d1d7b7bec39b...HEAD
git diff --stat 7761d122d88d11510cd0deaf7821d1d7b7bec39b...HEAD
```
