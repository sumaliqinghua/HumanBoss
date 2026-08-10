# HumanBoss V1 运行手册

HumanBoss V1 是 Paseo 的本地 Task 控制层，不需要 Plane 地址、Plane Token 或外部账号。

## 启动方式

### 验收当前源码界面

已安装的原版 Paseo App 不会自动加载这个 fork 里的 Tasks 页面。验收 HumanBoss 时，需要同时运行源码版 Paseo Desktop 和 sidecar。

首次运行先在仓库根目录生成 Paseo server 构建产物：

```bash
npm run build:server
```

如果启动 Desktop 明确报错 `Electron failed to install correctly`，再执行一次：

```bash
npm rebuild electron
```

终端 1 启动源码版 Paseo Desktop。它使用隔离的开发 daemon `127.0.0.1:6768`，不会替换已安装 Paseo 的 `6767` daemon：

```bash
npm run dev:desktop
```

终端 2 启动 HumanBoss sidecar，并与同一个开发 daemon、同一份开发数据目录连接：

```bash
cd "/Volumes/Macintosh HD/Users/popgo/proj/React/HumanBoss/HumanBoss"

export PASEO_HOME="$PWD/.dev/paseo-home"
export HUMANBOSS_PASEO_URL="ws://127.0.0.1:6768"
npm run dev:humanboss
```

成功时终端会显示：

```text
HumanBoss: Paseo connected
HumanBoss: Paseo projects synced
HumanBoss listening at http://127.0.0.1:6771
```

随后在源码版 Paseo 左侧点击 `HumanBoss`。开发数据默认与已安装版隔离；若页面显示“还没有 projects”，先用左下角“添加 project”加入要验收的仓库。

### 只启动 sidecar，连接已安装版 Paseo

先确保 Paseo daemon 已启动，再在仓库根目录执行：

```bash
export HUMANBOSS_PASEO_URL="ws://127.0.0.1:6767"
export HUMANBOSS_LISTEN="127.0.0.1:6771"
npm run dev:humanboss
```

这会读取已安装版 Paseo daemon 的项目和会话数据，但已安装的原版界面仍不会出现本 fork 新增的 HumanBoss 页面。`HUMANBOSS_PASEO_URL` 可以写 daemon 主机地址，sidecar 会自动补全 `/ws`。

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
