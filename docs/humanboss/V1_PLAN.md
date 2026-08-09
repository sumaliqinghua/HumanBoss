# HumanBoss Paseo-native V1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不重做 Paseo Project、Workspace、Agent 和对话系统的前提下，增加一个全宽 Tasks 控制中心，让老板能跨项目查看进度、跳转现有会话、随时暂停接管，并按“前置任务已合入主线”调度后续任务。

**Architecture:** Paseo 继续作为 Project、Workspace、Agent、Provider 和实时运行状态的唯一事实源。HumanBoss 保留隔离的 `packages/humanboss` sidecar，只保存 TaskRecord、项目级调度策略、会话关联和 Integration Job；App 在 Tasks 页面把这些记录与 Paseo 已有 store 中的实时事实投影在一起，不复制聊天、Workspace 或 Project 数据。

**Tech Stack:** TypeScript、Zod、Vitest、Node.js HTTP/SSE、`@getpaseo/client`、Expo Router、React Native Web、`react-native-svg`、Playwright、Git CLI。

---

## 老板决策版

老板只需要阅读本节。后面的“Agent 执行清单”用于 AI 写代码、测试和提交。

### 这次要做成什么

HumanBoss 不再表现为 Paseo 旁边的另一套项目管理和聊天系统。它只增加一个 Tasks 入口：

```text
Tasks 控制中心
├── 读取 Paseo 已有 Project
├── 展示 Task、Plan、依赖、时间和当前 Agent
├── 新任务复用 Paseo 现有 Workspace / Provider / Model / Mode 选择
├── 点击 Task 跳转 Paseo 现有 Workspace / Agent 页面
└── 调度暂停、接管、依赖解锁和可选自动合入
```

老板日常不需要打开 HumanBoss 的“任务详情聊天”。对话、终端、文件、浏览器和运行脚本全部继续在 Paseo Workspace 页面完成。

### 当前代码处境

| 当前事实                                                                      | 对 V1 的影响                                                    |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 现有原型把 Plane 当成 Project 和 Work Item 来源                               | 必须删除 Plane 启动依赖和 ProjectBinding，不能继续修补          |
| 原型已经有本地 Store、Plan 解析、暂停接管和 Integration 代码                  | 可以保留行为，但必须改为引用 Paseo ID                           |
| HumanBoss 页面已经存在表格雏形                                                | 可以复用样式和测试结构，但要删除右侧 WorkspaceScreen 和绑定面板 |
| Paseo 已经有 Project Registry、Workspace Registry、Provider 控件和 Agent 页面 | HumanBoss 不再实现对应功能                                      |
| 旧 `state.json` 包含 Plane schema                                             | V1 使用新的 `state-v2.json`，不迁移、不兼容、不自动删除旧文件   |

### 不会修改的 Paseo 核心

- `packages/protocol`；
- Project Registry；
- Workspace persistence；
- AgentManager；
- Provider 实现；
- 现有聊天、终端、文件和浏览器；
- `packages/server/src/tasks` 下 Paseo 自己的任务文件能力。

如果实现过程中必须修改上述模块，Agent 必须暂停并说明原因，不能把范围扩大隐藏在普通提交里。

## 老板里程碑 1：Tasks 像 Paseo 原生入口一样工作

### 为什么先做这个

这一阶段验证最重要的产品方向：Tasks 是否只是 Paseo 的任务控制层，而不是另一套系统。没有通过这一步，不继续做 Gantt、接管和自动合入。

### 老板最终会看到什么

```text
打开 Paseo
→ 左侧点击 Tasks
→ 全宽页面显示 Paseo 已有 Project 和 HumanBoss Task
→ 点击“新任务”
→ 进入 Paseo 现有 New Workspace 表单的 Task 模式
→ 选择 Project、Worktree/Base、Provider、Model、Mode
→ 输入自然语言目标并启动
→ HumanBoss 保存 TaskRecord
→ Paseo 创建真实 Worktree 和 Agent
→ 自动跳转到现有 Workspace / Agent 页面
→ 返回 Tasks 后能看到真实运行状态
```

页面不要求 Plane 地址、Token 或账号，也不会在 Tasks 右侧重复出现聊天窗口。

### 老板只需要检查

1. Tasks 入口和全宽页面是否像 Paseo 自带功能；
2. 新任务是否复用了熟悉的 Paseo 创建体验；
3. 返回 Tasks 后是否能看懂 Task、Project、Workspace、Agent 的关系；
4. 点击 Task 跳转现有 Agent tab 是否自然；
5. 默认 Worktree 和目标主线是否符合使用习惯。

### 通过条件

- 老板亲自创建一个真实 Task；
- 至少使用一个本机当前可用 Provider；
- Task 行显示真实 Workspace 和 Agent，而不是 mock 数据；
- 刷新 App 和重启 sidecar 后关联仍存在；
- 老板确认整体方向后才进入里程碑 2。

## 老板里程碑 2：不看聊天也能恢复上下文

### 为什么第二步做这个

HumanBoss 的价值不是多一个启动 Agent 的按钮，而是老板处理其他项目后回来，能在一分钟内恢复当前任务进度。

### 老板最终会看到什么

- 多维表格支持排序、筛选、分组、列显示和保存视图；
- 内置“全部”“待我处理”“运行中”“等待依赖”视图；
- `plan.md` checklist 显示完成数和当前未完成项；
- `review.md` 直接显示运行命令、URL、检查步骤和限制；
- Gantt 按 Project 展示计划日期、依赖线、阶段和延期；
- 点击表格行或 Gantt 时间条跳转同一个 Paseo Workspace / Agent。

### 老板只需要检查

1. 默认列是否足够但不过密；
2. “待我处理”是否能替代重新翻聊天；
3. Plan 完成数是否能代表真实进度；
4. Gantt 是否有助于安排多个任务，而不是增加维护负担；
5. `review.md` 给出的命令是否能直接验收成品。

### 实现约束

V1 不新增表格或 Gantt 依赖。表格使用 Paseo 现有组件和 ScrollView；依赖线使用仓库已有 `react-native-svg`。真实任务数量证明性能不足后，再单独提出依赖选择。

## 老板里程碑 3：问询后可以把执行权交给更懂问题的会话

### 老板最终会操作什么

```text
执行 Agent A 正在运行
→ 从 Task 发起问询 Agent B
→ B 在现有 Paseo Agent tab 中读取代码和任务文档并回答
→ 如果只问问题，A 不受影响
→ 如果需要修改，点击“停止 A 并让 B 接管”
→ HumanBoss 等 A 停止
→ activeWriterAgentId 原子切换到 B
→ B 收到修改要求、Git 状态和恢复提示
→ 后续工作继续留在 B 会话
```

### 老板只需要检查

1. 问询是否真的不会停止 A；
2. A 停止失败时是否阻止 B 获得写入权；
3. B 接管后是否无需重新解释整个任务；
4. 暂停和恢复是否符合真人使用 Paseo 的习惯；
5. Workspace 页面上的 Task 状态提示是否足够轻量。

## 老板里程碑 4：依赖和自动合入按真实 Git 主线工作

### 等待依赖

```text
创建 Task B，并设置依赖 Task A
→ B 先保存 TaskRecord
→ 可选启动 planning Agent
→ B 没有执行 Worktree，也没有写入 Agent
→ A 成功进入目标主线
→ HumanBoss 从最新主线创建 B 的 Worktree
→ 使用 B 创建时保存的 Provider / Model / Mode 启动执行 Agent
```

“前置完成”的唯一含义是：前置 Task 的 source commit 已被 Git 验证进入目标主线。

### 自动合入

```text
Task 到达 reviewable
→ 默认停下等待老板
→ 只有 autoMerge 已开启才排队
→ 每个 Project 同时只有一个 Integration Agent
→ Integration Agent 在主线 Workspace 验证并合入
→ Git 验证 source commit 已进入目标主线
→ Task 标记 merged，并解锁后置 Task
```

HumanBoss 不 push、不部署。主线 dirty、测试失败、产品冲突或停止异常时进入 `needs_boss`。

### 老板只需要检查

1. 等待原因是否一眼可见；
2. B 是否确实在 A 合入前没有执行 Worktree；
3. planning Agent 修改代码时是否被拦截；
4. 自动合入失败时的信息是否足以处理；
5. 默认不自动合入是否始终成立。

## 老板里程碑 5：真实多项目验收

Agent 准备一个真实验收场景：

- 两个不同 Project；
- 至少两个并行执行 Task；
- 一个问询并接管的 Task；
- 一个 `afterTaskMerged` Task；
- 一个默认停在 `reviewable` 的 Task；
- 一个显式开启 `autoMerge` 的 Task。

老板最终只决定：

1. 当前版本是否已能用于日常工作；
2. 哪些限制可以留到 V1 之后；
3. 是否把当前分支合入主线；
4. 下一阶段优先改善 UI、远程访问还是外部工单 Connector。

## 每个里程碑的验收包格式

Agent 每次请求老板判断时必须提供：

```markdown
## 本阶段成品

- 现在可以完成什么真实操作

## 立即体验

- 工作目录
- 启动命令
- 页面地址
- 正常情况下会看到什么

## 请只检查

1. 产品判断项
2. 产品判断项

## 推荐决定

- 推荐选择
- 另一个选择的影响

## 自动验证

- 实际执行的命令和结果

## 已知限制

- 本阶段明确没有实现的内容
```

---

## Agent 执行清单

## 0. 执行规则

### 0.1 分支和提交

- 当前执行分支：`feature/humanboss-local-first`；
- 方案 B 文档基线：`926ccdcc0`；
- 每个 Task 完成并通过直接测试后提交一次；
- 每个老板里程碑结束前保留一个可回退 commit；
- 不修改或删除用户的无关改动；
- 不合入主线，直到老板完成最终验收。

### 0.2 TDD 和验证

每个行为变化按以下顺序：

1. 写一个只覆盖公开行为的失败测试；
2. 运行该测试并确认失败原因正确；
3. 写最小实现；
4. 重跑该测试；
5. 运行受影响包的 typecheck 和 lint；
6. 提交。

禁止运行整个仓库测试套件。只运行本计划列出的测试文件。

### 0.3 新 state，不做兼容

V1 写入 `$PASEO_HOME/humanboss/state-v2.json`。旧 Plane 原型继续留在 `$PASEO_HOME/humanboss/state.json`。

V1 不读取、不迁移、不覆盖、不删除旧文件。检测到旧文件时只在 Tasks 页面显示一次说明。

## 1. 目标文件结构

### `packages/humanboss` 保留和重写

| 文件                                                        | 责任                                                                    |
| ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| `packages/humanboss/src/domain.ts`                          | TaskRecord、ProjectTaskPolicy、SessionBinding、IntegrationJob、state v2 |
| `packages/humanboss/src/store.ts`                           | `state-v2.json` 原子读写和串行 mutation                                 |
| `packages/humanboss/src/config.ts`                          | 无 Plane 的 loopback 配置和 legacy state 路径                           |
| `packages/humanboss/src/paseo/gateway.ts`                   | Project、Workspace、Agent 的事实和控制接口                              |
| `packages/humanboss/src/paseo/daemon-adapter.ts`            | `@getpaseo/client` 适配                                                 |
| `packages/humanboss/src/tasks/task-service.ts`              | 创建 Task、Workspace 和第一个 Agent                                     |
| `packages/humanboss/src/tasks/phase.ts`                     | Task 阶段投影                                                           |
| `packages/humanboss/src/tasks/session-service.ts`           | 问询、暂停、恢复和接管                                                  |
| `packages/humanboss/src/tasks/scheduler.ts`                 | `afterTaskMerged` 解锁                                                  |
| `packages/humanboss/src/integration/integration-service.ts` | 项目级串行 Integration Agent                                            |
| `packages/humanboss/src/artifacts/*`                        | PRD、Plan、Assumptions、Review 解析和监听                               |
| `packages/humanboss/src/http/routes.ts`                     | Task API 和 snapshot                                                    |
| `packages/humanboss/src/index.ts`                           | sidecar 组装和恢复                                                      |

删除旧 Plane 路径：

- `packages/humanboss/src/plane/*`；
- `packages/humanboss/src/projects/project-binding-service.ts`；
- `packages/humanboss/src/projects/project-binding-service.test.ts`；
- `packages/app/src/humanboss/components/project-binding-panel.tsx`。

### App 新增和修改

| 文件                                                              | 责任                           |
| ----------------------------------------------------------------- | ------------------------------ |
| `packages/app/src/app/h/[serverId]/tasks.tsx`                     | Tasks 路由                     |
| `packages/app/src/humanboss/tasks-screen.tsx`                     | 全宽控制中心                   |
| `packages/app/src/humanboss/runtime-projection.ts`                | TaskRecord 与 Paseo store 投影 |
| `packages/app/src/humanboss/task-navigation.ts`                   | Task 跳转 Workspace / Agent    |
| `packages/app/src/humanboss/table/view-model.ts`                  | 排序、筛选、分组和列           |
| `packages/app/src/humanboss/table/view-preferences.ts`            | 保存视图                       |
| `packages/app/src/humanboss/components/task-table.tsx`            | 多维表格                       |
| `packages/app/src/humanboss/components/task-inspector-sheet.tsx`  | 无 Workspace Task 的轻量详情   |
| `packages/app/src/humanboss/components/task-gantt.tsx`            | Gantt 时间条                   |
| `packages/app/src/humanboss/components/workspace-task-status.tsx` | Workspace 页面轻量 Task 入口   |
| `packages/app/src/screens/new-workspace-screen.tsx`               | 复用现有表单的 Task mode       |
| `packages/app/src/screens/workspace/workspace-screen.tsx`         | 插入轻量 Task 状态，不改变聊天 |

删除：

- `packages/app/src/app/h/[serverId]/humanboss.tsx`；
- `packages/app/src/humanboss/humanboss-screen.tsx`；
- `packages/app/src/humanboss/components/task-detail.tsx`。

## 2. 固定领域契约

```ts
export interface AgentLaunchConfigSnapshot {
  provider: string;
  model: string | null;
  modeId: string | null;
  thinkingOptionId: string | null;
  featureValues: Record<string, unknown>;
}

export type StartPolicy =
  | { kind: "immediate" }
  | { kind: "manual" }
  | { kind: "afterTaskMerged"; predecessorTaskId: string };

export interface TaskRecord {
  id: string;
  title: string;
  description: string | null;
  projectId: string;
  executionWorkspaceId: string | null;
  planningAgentId: string | null;
  agentIds: string[];
  activeWriterAgentId: string | null;
  launchConfig: AgentLaunchConfigSnapshot;
  startPolicy: StartPolicy;
  manualPaused: boolean;
  autoMerge: boolean;
  integrationJobId: string | null;
  priority: "none" | "low" | "medium" | "high" | "urgent";
  labels: string[];
  plannedStart: string | null;
  plannedEnd: string | null;
  artifactDirectory: string;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectTaskPolicy {
  projectId: string;
  targetBranch: string;
  integrationLockJobId: string | null;
}
```

TaskRecord 不允许出现 `repoPath`、Project 名称、Workspace cwd、branch、Provider 状态或 Agent timeline。

## 3. Task 1：删除 Plane 事实源并建立 state v2

**Files:**

- Modify: `packages/humanboss/src/domain.ts`
- Modify: `packages/humanboss/src/domain.test.ts`
- Modify: `packages/humanboss/src/store.ts`
- Modify: `packages/humanboss/src/store.test.ts`
- Modify: `packages/humanboss/src/config.ts`
- Modify: `packages/humanboss/src/config.test.ts`
- Delete: `packages/humanboss/src/plane/*`
- Delete: `packages/humanboss/src/projects/project-binding-service.ts`
- Delete: `packages/humanboss/src/projects/project-binding-service.test.ts`

- [ ] **Step 1: 写 state v2 的失败测试**

```ts
it("stores only HumanBoss task and scheduling facts", () => {
  expect(createEmptyState()).toEqual({
    version: 2,
    revision: 0,
    tasks: {},
    projectPolicies: {},
    sessions: {},
    integrationJobs: {},
  });
});
```

- [ ] **Step 2: 确认测试因旧 schema 失败**

```bash
npx vitest run packages/humanboss/src/domain.test.ts --bail=1
```

Expected: FAIL，因为当前仍返回 version 1、Plane cache 和 ProjectBinding。

- [ ] **Step 3: 实现 state v2 schema**

按“固定领域契约”实现 Zod schema。`featureValues` 使用 `z.record(z.string(), z.unknown())`，不解释 Provider-specific value。

- [ ] **Step 4: 改为新 state 路径**

`config.ts` 返回：

```ts
return {
  listen,
  allowedOrigins: parseAllowedOrigins(parsed.HUMANBOSS_ALLOWED_ORIGINS),
  paseo: { url: paseoUrl },
  statePath: join(paseoHome, "humanboss", "state-v2.json"),
  legacyStatePath: join(paseoHome, "humanboss", "state.json"),
  artifactsRoot: join(paseoHome, "humanboss", "tasks"),
};
```

删除全部 `PLANE_*` 配置。`HUMANBOSS_PASEO_URL` 开发默认值为 `ws://127.0.0.1:6768`。

- [ ] **Step 5: 删除 Plane 和 ProjectBinding 文件及引用**

```bash
rg -n "Plane|planeCache|ProjectBinding|PLANE_" packages/humanboss/src packages/app/src/humanboss
```

Expected: 除 legacy 提示文案外无结果。

- [ ] **Step 6: 验证并提交**

```bash
npx vitest run packages/humanboss/src/domain.test.ts packages/humanboss/src/store.test.ts packages/humanboss/src/config.test.ts --bail=1
npm run typecheck --workspace=@getpaseo/humanboss
npm run lint -- packages/humanboss/src
git add packages/humanboss packages/app/src/humanboss
git commit -m "refactor(humanboss): replace Plane state with task records"
```

## 4. Task 2：让 Paseo Gateway 使用原生 Project、Workspace 和 Agent

**Files:**

- Modify: `packages/humanboss/src/paseo/gateway.ts`
- Modify: `packages/humanboss/src/paseo/daemon-adapter.ts`
- Modify: `packages/humanboss/src/paseo/daemon-adapter.test.ts`

- [ ] **Step 1: 写 Provider 不受限制的失败测试**

```ts
await adapter.createAgent({
  workspaceId: "wks_task",
  cwd: "/repo/task",
  title: "执行任务",
  purpose: "execution",
  initialPrompt: "开始",
  launchConfig: {
    provider: "claude",
    model: "opus",
    modeId: "plan",
    thinkingOptionId: null,
    featureValues: { fast_mode: false },
  },
  labels: { "humanboss.task-id": "task_1" },
});
```

断言 driver 收到相同 Provider、Model、Mode 和 featureValues。

- [ ] **Step 2: 扩展 gateway**

```ts
listProjects(): Promise<PaseoProjectSnapshot[]>;
listWorkspaces(): Promise<PaseoWorkspaceSnapshot[]>;
getWorkspace(workspaceId: string): Promise<PaseoWorkspaceSnapshot>;
getAgent(agentId: string): Promise<PaseoAgentSnapshot>;
createWorktreeWorkspace(input: {
  projectId: string;
  rootPath: string;
  title: string;
  branchName: string;
  baseBranch: string;
  worktreeSlug: string;
}): Promise<PaseoWorkspaceSnapshot>;
```

`createAgent` 接收 `launchConfig`，不再使用 `provider: "codex"`。

- [ ] **Step 3: 用 DaemonClient 原生方法实现**

- Project：`client.listProjects()`；
- Workspace：`client.fetchWorkspaces()` 和 `client.createWorkspace()`；
- Agent：`client.fetchAgent()` 和 `client.createAgent()`；
- 保留 `projectId`、`workspaceId`、`cwd`、branch、provider、model 和 status。

- [ ] **Step 4: 验证并提交**

```bash
npx vitest run packages/humanboss/src/paseo/daemon-adapter.test.ts --bail=1
npm run typecheck --workspace=@getpaseo/humanboss
npm run lint -- packages/humanboss/src/paseo
git add packages/humanboss/src/paseo
git commit -m "refactor(humanboss): reuse Paseo project and agent facts"
```

## 5. Task 3：建立薄 Task API 和 TaskService

**Files:**

- Create: `packages/humanboss/src/tasks/task-service.ts`
- Create: `packages/humanboss/src/tasks/task-service.test.ts`
- Modify: `packages/humanboss/src/tasks/agent-rules.ts`
- Modify: `packages/humanboss/src/http/routes.ts`
- Modify: `packages/humanboss/src/http/server.test.ts`
- Modify: `packages/humanboss/src/index.ts`
- Delete: `packages/humanboss/src/tasks/goal-service.ts`
- Delete: `packages/humanboss/src/tasks/goal-service.test.ts`

- [ ] **Step 1: 写“先保存 Task，再启动 Paseo”的失败测试**

Workspace 创建失败后断言 Task 仍存在，`executionWorkspaceId=null`、`activeWriterAgentId=null`，并记录 `lastError`。

- [ ] **Step 2: 实现创建输入**

```ts
export interface CreateTaskInput {
  title: string;
  description?: string;
  projectId: string;
  targetBranch: string;
  startPolicy: StartPolicy;
  launchConfig: AgentLaunchConfigSnapshot;
  autoMerge?: boolean;
  priority?: TaskPriority;
  labels?: string[];
  plannedStart?: string | null;
  plannedEnd?: string | null;
}
```

- [ ] **Step 3: 实现 immediate 创建链路**

固定顺序：验证 Paseo Project → 保存 TaskRecord/ProjectTaskPolicy → 创建 Worktree → 保存 Workspace ID → 创建 Agent → 保存 Agent ID 和 writer。失败只记录错误，不删除已成功实体。

同一 Project 的第一个 Task 保存 `targetBranch`。后续 Task 默认使用这个项目级目标主线；如果老板在 New Workspace 表单选择了不同 Base，必须明确确认这是修改整个 Project 的调度主线，不能静默覆盖。

- [ ] **Step 4: 实现 manual 和 afterTaskMerged 初始行为**

- manual：保存 TaskRecord，不创建执行 Workspace；
- afterTaskMerged：验证前置 Task 同 Project，保存 TaskRecord，不创建执行 Workspace；
- 可选 planning Agent 不获得 `activeWriterAgentId`。

- [ ] **Step 5: 新增 API**

```text
GET    /api/v1/snapshot
POST   /api/v1/tasks
PATCH  /api/v1/tasks/:taskId
POST   /api/v1/tasks/:taskId/start
POST   /api/v1/tasks/:taskId/retry
POST   /api/v1/tasks/:taskId/pause
POST   /api/v1/tasks/:taskId/resume
POST   /api/v1/tasks/:taskId/inquiries
POST   /api/v1/tasks/:taskId/takeover
POST   /api/v1/tasks/:taskId/integrate
```

snapshot 只返回 Task、ProjectTaskPolicy 和 artifact 投影，不返回 Project、Workspace 或 Agent 副本。

- [ ] **Step 6: 验证并提交**

```bash
npx vitest run packages/humanboss/src/tasks/task-service.test.ts packages/humanboss/src/http/server.test.ts --bail=1
npm run typecheck --workspace=@getpaseo/humanboss
npm run lint -- packages/humanboss/src
git add packages/humanboss/src
git commit -m "feat(humanboss): add Paseo-native task service"
```

## 6. Task 4：改为全宽 Tasks，并直接读取 Paseo Project

**Files:**

- Create: `packages/app/src/app/h/[serverId]/tasks.tsx`
- Create: `packages/app/src/humanboss/tasks-screen.tsx`
- Create: `packages/app/src/humanboss/runtime-projection.ts`
- Create: `packages/app/src/humanboss/runtime-projection.test.ts`
- Create: `packages/app/src/humanboss/task-navigation.ts`
- Create: `packages/app/src/humanboss/tasks-screen.test.tsx`
- Modify: `packages/app/src/humanboss/model.ts`
- Modify: `packages/app/src/humanboss/api.ts`
- Modify: `packages/app/src/components/left-sidebar.tsx`
- Modify: `packages/app/src/utils/host-routes.ts`
- Modify: `packages/app/src/utils/host-routes.test.ts`
- Modify: `packages/app/src/app/h/[serverId]/_layout.tsx`
- Delete: `packages/app/src/app/h/[serverId]/humanboss.tsx`
- Delete: `packages/app/src/humanboss/humanboss-screen.tsx`
- Delete: `packages/app/src/humanboss/components/task-detail.tsx`

- [ ] **Step 1: 写 Task 与 Paseo facts 投影测试**

输入 TaskRecord、Project、Workspace 和 writer，断言行模型得到 Project 名称、branch、Provider 和运行状态，但 TaskRecord 本身没有这些字段。

- [ ] **Step 2: 新增 `/h/[serverId]/tasks` 和侧栏 Tasks 入口**

native 不显示入口；V1 只支持本地 web/Electron sidecar。

- [ ] **Step 3: 实现全宽页面骨架**

使用 `useHostProjects([serverId])` 读取 Paseo Project，使用 `useHumanBossSnapshot` 读取 Task。页面只有 Project 筛选、新任务、视图切换、全宽 TaskTable、连接错误和 legacy state 提示。

不得 import `WorkspaceScreen`。

- [ ] **Step 4: 实现 Task 跳转**

优先打开 writer Agent；其次 Workspace；再次 planning Agent；均不存在时打开轻量 Inspector Sheet。

- [ ] **Step 5: 验证并提交**

```bash
npx vitest run packages/app/src/humanboss/runtime-projection.test.ts packages/app/src/utils/host-routes.test.ts packages/app/src/humanboss/tasks-screen.test.tsx --bail=1
npm run typecheck --workspace=@getpaseo/app
npm run lint -- packages/app/src/humanboss packages/app/src/app/h packages/app/src/utils/host-routes.ts packages/app/src/components/left-sidebar.tsx
git add packages/app/src
git commit -m "feat(humanboss): add full-width Tasks control center"
```

## 7. Task 5：复用 Paseo New Workspace 表单创建真实 Task

**Files:**

- Modify: `packages/app/src/app/new.tsx`
- Modify: `packages/app/src/screens/new-workspace-screen.tsx`
- Create: `packages/app/src/humanboss/new-task-mode.ts`
- Create: `packages/app/src/humanboss/new-task-mode.test.ts`
- Modify: `packages/app/src/utils/host-routes.ts`
- Modify: `packages/app/e2e/browser/humanboss.spec.ts`

- [ ] **Step 1: 写 Task mode 输入转换测试**

从现有 New Workspace form state 生成 `CreateTaskInput`，Provider、Model、Mode、thinking 和 featureValues 必须原样保留。

- [ ] **Step 2: 增加 `task=humanboss` 模式**

Task mode 继续使用现有 Host、Project、Isolation、Base、Branch、Composer 和 Agent controls。Isolation 默认选择 Worktree，但仍由现有 Paseo 控件显示和校验。只隐藏 Terminal launch，因为 Task 必须启动 Agent session。

- [ ] **Step 3: 只为提交动作增加分支**

普通 New Workspace 行为不变。Task mode 调用 HumanBoss `POST /api/v1/tasks`，sidecar 创建 Worktree 和 Agent，返回 ID 后使用现有 `navigateToAgent` 跳转。

不得复制 Project、Provider 或 Branch 控件。

- [ ] **Step 4: 浏览器 Walking Skeleton**

测试 Tasks 入口、全宽页面、新任务 Task mode、任意 Provider、真实 Agent 跳转，以及 Tasks 页面没有 WorkspaceScreen。

```bash
npx vitest run packages/app/src/humanboss/new-task-mode.test.ts packages/app/src/screens/new-workspace/project-selection.test.ts --bail=1
npm run test:e2e --workspace=@getpaseo/app -- e2e/browser/humanboss.spec.ts
git add packages/app/src packages/app/e2e/browser/humanboss.spec.ts
git commit -m "feat(humanboss): launch tasks through Paseo workspace controls"
```

## 老板验收门 A：Walking Skeleton

执行 Agent 必须停止继续开发，提供里程碑 1 验收包。老板确认 Tasks 结构、创建流程和跳转正确后，才能执行 Task 6。

## 8. Task 6：恢复 Artifact、Plan 和阶段投影

**Files:**

- Modify: `packages/humanboss/src/artifacts/artifact-service.ts`
- Modify: `packages/humanboss/src/artifacts/artifact-service.test.ts`
- Modify: `packages/humanboss/src/artifacts/artifact-watch-service.ts`
- Modify: `packages/humanboss/src/artifacts/artifact-watch-service.test.ts`
- Modify: `packages/humanboss/src/tasks/phase.ts`
- Modify: `packages/humanboss/src/tasks/phase.test.ts`
- Create: `packages/app/src/humanboss/components/task-inspector-sheet.tsx`

- [ ] **Step 1: 写“不保存 cwd 也能读取 Workspace Artifact”的测试**

snapshot builder 根据 `executionWorkspaceId` 调用 `paseo.getWorkspace` 取得 cwd，再读取 PRD、Plan、Assumptions 和 Review。

- [ ] **Step 2: 完成阶段优先级**

```text
manualPaused
→ unrecoverable failure
→ needs_boss error
→ integrating
→ merged with Git verification
→ waiting_dependency
→ executing writer
→ writer requires attention
→ reviewable
→ planned
→ discussing
```

- [ ] **Step 3: Inspector Sheet 展示恢复上下文**

显示描述、等待原因、Artifact 状态、Plan checklist、planning Agent 跳转和当前有效动作；不渲染 Agent timeline。

- [ ] **Step 4: 验证并提交**

```bash
npx vitest run packages/humanboss/src/artifacts/artifact-service.test.ts packages/humanboss/src/artifacts/artifact-watch-service.test.ts packages/humanboss/src/tasks/phase.test.ts --bail=1
npx vitest run packages/app/src/humanboss/tasks-screen.test.tsx --bail=1
npm run typecheck --workspace=@getpaseo/humanboss
npm run typecheck --workspace=@getpaseo/app
git add packages/humanboss/src packages/app/src/humanboss
git commit -m "feat(humanboss): project task plans and review artifacts"
```

## 9. Task 7：实现多维表格和保存视图

**Files:**

- Create: `packages/app/src/humanboss/table/view-model.ts`
- Create: `packages/app/src/humanboss/table/view-model.test.ts`
- Create: `packages/app/src/humanboss/table/view-preferences.ts`
- Create: `packages/app/src/humanboss/table/view-preferences.test.ts`
- Modify: `packages/app/src/humanboss/components/task-table.tsx`
- Modify: `packages/app/src/humanboss/tasks-screen.tsx`

- [ ] **Step 1: 写排序、筛选和分组测试**

覆盖 Project、phase、priority、needsBoss、更新时间排序和按 Project/phase 分组。

- [ ] **Step 2: 定义默认列**

Task、Project、阶段、Plan、依赖、writer、Workspace/branch、Provider、优先级、计划起止、更新时间和待老板标识。

- [ ] **Step 3: 实现内置和自定义视图**

内置“全部”“待我处理”“运行中”“等待依赖”。自定义视图只保存在 App 本地偏好，key 包含 `serverId`。

- [ ] **Step 4: 限制行内编辑**

只编辑 priority、labels、plannedStart、plannedEnd、autoMerge 和 startPolicy。Paseo/Git 字段只读并跳转事实来源。

- [ ] **Step 5: 验证并提交**

```bash
npx vitest run packages/app/src/humanboss/table/view-model.test.ts packages/app/src/humanboss/table/view-preferences.test.ts packages/app/src/humanboss/tasks-screen.test.tsx --bail=1
npm run typecheck --workspace=@getpaseo/app
npm run lint -- packages/app/src/humanboss
git add packages/app/src/humanboss
git commit -m "feat(humanboss): add multidimensional task views"
```

## 10. Task 8：实现 Gantt

**Files:**

- Create: `packages/app/src/humanboss/gantt/model.ts`
- Create: `packages/app/src/humanboss/gantt/model.test.ts`
- Create: `packages/app/src/humanboss/components/task-gantt.tsx`
- Modify: `packages/app/src/humanboss/tasks-screen.tsx`

- [ ] **Step 1: 写时间条、未排期和依赖线测试**

`afterTaskMerged` 生成依赖线；缺日期进入未排期；结束早于开始时拒绝保存。

- [ ] **Step 2: 实现 UI**

左侧固定 Task/Project，右侧水平时间轴；View 绘制时间条，`react-native-svg` 绘制依赖线；点击复用 `task-navigation`。

- [ ] **Step 3: 日期调整只修改 TaskRecord**

拖动或编辑日期调用 PATCH Task API，不修改 Workspace 或 Agent。

- [ ] **Step 4: 验证并提交**

```bash
npx vitest run packages/app/src/humanboss/gantt/model.test.ts packages/app/src/humanboss/tasks-screen.test.tsx --bail=1
npm run typecheck --workspace=@getpaseo/app
npm run lint -- packages/app/src/humanboss
git add packages/app/src/humanboss
git commit -m "feat(humanboss): add project task Gantt view"
```

## 老板验收门 B：表格、Plan、Review 和 Gantt

执行 Agent 提供至少五个 mock/真实 Task 的验收数据集。老板确认默认列、保存视图、Plan 投影和 Gantt 后再进入会话控制。

## 11. Task 9：Workspace 轻量 Task 状态和问询

**Files:**

- Create: `packages/app/src/humanboss/components/workspace-task-status.tsx`
- Create: `packages/app/src/humanboss/components/workspace-task-status.test.tsx`
- Modify: `packages/app/src/screens/workspace/workspace-screen.tsx`
- Modify: `packages/humanboss/src/tasks/session-service.ts`
- Modify: `packages/humanboss/src/tasks/session-service.test.ts`

- [ ] **Step 1: 写“问询不改变 writer”的测试**

创建 B 后，A 仍是 `activeWriterAgentId`，B 进入 `agentIds`。

- [ ] **Step 2: inquiry 使用 Task launchConfig**

Prompt 要求先读任务文档和 Git diff，只解释分析，接管前不修改文件。

- [ ] **Step 3: Workspace 只增加轻量入口**

显示所属 Task、阶段、Plan、writer、“打开 Tasks”和“新建问询”；不改变 panel、Agent tab 或 Composer。

- [ ] **Step 4: 验证并提交**

```bash
npx vitest run packages/humanboss/src/tasks/session-service.test.ts --bail=1
npx vitest run packages/app/src/humanboss/components/workspace-task-status.test.tsx --bail=1
npm run typecheck --workspace=@getpaseo/humanboss
npm run typecheck --workspace=@getpaseo/app
git add packages/humanboss/src/tasks packages/app/src/humanboss packages/app/src/screens/workspace/workspace-screen.tsx
git commit -m "feat(humanboss): link task status to Paseo workspaces"
```

## 12. Task 10：暂停、恢复和 A→B 接管

**Files:**

- Modify: `packages/humanboss/src/tasks/session-service.ts`
- Modify: `packages/humanboss/src/tasks/session-service.test.ts`
- Create: `packages/app/src/humanboss/components/task-session-actions.tsx`

- [ ] **Step 1: 写停止失败不转移 writer 的测试**

`cancelAndWait(A)` 失败后，A 仍是 writer，B 不获得执行权。

- [ ] **Step 2: 接管前验证 B 属于同一 Workspace**

通过 `paseo.getAgent(B)` 验证 Workspace；验证通过后才把 B 加入 Task。

- [ ] **Step 3: 原子切换**

验证 A → 停止 A → 读取 Git → mutation 再检查 A → 切换 B → 发送恢复提示。发送失败进入 `needs_boss`，不自动恢复 A。

- [ ] **Step 4: UI 只显示有效动作**

保留暂停、恢复、问询、接管和重试。不出现“设为就绪”“提交预览”“请求决策”等审批按钮。

- [ ] **Step 5: 验证并提交**

```bash
npx vitest run packages/humanboss/src/tasks/session-service.test.ts --bail=1
npx vitest run packages/app/src/humanboss/tasks-screen.test.tsx --bail=1
npm run typecheck --workspace=@getpaseo/humanboss
npm run typecheck --workspace=@getpaseo/app
git add packages/humanboss/src/tasks packages/app/src/humanboss
git commit -m "feat(humanboss): hand task writing between Paseo agents"
```

## 老板验收门 C：真实 A/B 会话

执行 Agent 创建真实 A 和 B，老板亲自问询、停止 A、让 B 修改并继续。老板确认后才允许实现自动调度和主线集成。

## 13. Task 11：`afterTaskMerged` 和 planning-only 保护

**Files:**

- Modify: `packages/humanboss/src/tasks/scheduler.ts`
- Modify: `packages/humanboss/src/tasks/scheduler.test.ts`
- Modify: `packages/humanboss/src/tasks/task-service.ts`
- Modify: `packages/humanboss/src/integration/git-gateway.ts`

- [ ] **Step 1: 写前置未合入时没有 Workspace 的测试**

`git.isAncestor` 为 false 时不得调用 `createWorktreeWorkspace`。

- [ ] **Step 2: 写合入后从最新主线创建 Workspace 的测试**

使用 ProjectTaskPolicy.targetBranch 和 Task 保存的 launchConfig。

- [ ] **Step 3: 固定解锁条件**

前置 IntegrationJob 为 merged、有 source/merge commit、Git 验证 source commit 在目标主线、B 未暂停且没有执行 Workspace。

- [ ] **Step 4: planning Agent 不获得 writer**

保存 `planningAgentId`，但 `activeWriterAgentId=null`。Mode 使用老板在 Paseo 表单选择的值，不硬编码 Provider-specific mode。

- [ ] **Step 5: 检测 planning Workspace Git 变化**

规划前后比较 Git；出现新增修改时进入 `needs_boss`，scheduler 不创建执行 Workspace。

- [ ] **Step 6: 验证并提交**

```bash
npx vitest run packages/humanboss/src/tasks/scheduler.test.ts packages/humanboss/src/tasks/task-service.test.ts packages/humanboss/src/integration/git-gateway.test.ts --bail=1
npm run typecheck --workspace=@getpaseo/humanboss
npm run lint -- packages/humanboss/src
git add packages/humanboss/src
git commit -m "feat(humanboss): schedule tasks after verified mainline merges"
```

## 14. Task 12：项目级串行 Integration Agent

**Files:**

- Modify: `packages/humanboss/src/integration/integration-service.ts`
- Modify: `packages/humanboss/src/integration/integration-service.test.ts`
- Modify: `packages/humanboss/src/tasks/scheduler.ts`
- Modify: `packages/humanboss/src/index.ts`

- [ ] **Step 1: 写默认不自动合入测试**

`autoMerge=false` 时拒绝 enqueue，不创建 Agent。

- [ ] **Step 2: 删除 Plane 和 ProjectBinding 依赖**

只使用 TaskRecord.projectId、ProjectTaskPolicy.targetBranch、Paseo Project/Workspace 和 GitGateway。

- [ ] **Step 3: 使用 Task launchConfig 创建 Integration Agent**

Prompt 要求读 PRD/Plan/Review、确认主线干净、合入、运行验证，不 push、不部署。

- [ ] **Step 4: 保留项目级 lock 和重启恢复**

每个 Project 同时一个 job；不存在的 lock 自动释放；running Agent 继续等待；queued 按创建时间执行。

- [ ] **Step 5: merged 只由 Git 验证**

只有 source commit 已进入 targetBranch 才标记 merged、释放 lock 并解锁后置 Task。

- [ ] **Step 6: 验证并提交**

```bash
npx vitest run packages/humanboss/src/integration/integration-service.test.ts packages/humanboss/src/tasks/scheduler.test.ts --bail=1
npm run typecheck --workspace=@getpaseo/humanboss
npm run lint -- packages/humanboss/src/integration packages/humanboss/src/tasks packages/humanboss/src/index.ts
git add packages/humanboss/src
git commit -m "feat(humanboss): integrate task branches with generic Paseo agents"
```

## 15. Task 13：恢复、错误反馈和最终真实验收

**Files:**

- Modify: `packages/humanboss/src/humanboss-flow.e2e.test.ts`
- Modify: `packages/app/e2e/browser/humanboss.spec.ts`
- Modify: `docs/humanboss/V1_RUNBOOK.md`
- Modify: `docs/humanboss/README.md`

- [ ] **Step 1: 增加 sidecar 重启恢复测试**

覆盖 TaskRecord、ProjectTaskPolicy、writer、等待依赖、Integration lock、Artifact watcher 和 legacy state 提示。

- [ ] **Step 2: 增加失效引用测试**

覆盖 Project/Workspace/Agent 已归档、Paseo 断线、Plan 解析失败、planning Agent 修改代码和 Integration 失败。每个场景必须保留 TaskRecord 并给出恢复动作。

- [ ] **Step 3: 跑定向验证**

```bash
npx vitest run packages/humanboss/src/humanboss-flow.e2e.test.ts --bail=1
npx vitest run packages/app/src/humanboss --bail=1
npm run test:e2e --workspace=@getpaseo/app -- e2e/browser/humanboss.spec.ts
npm run build:client
npm run typecheck --workspace=@getpaseo/humanboss
npm run typecheck --workspace=@getpaseo/app
npm run lint -- packages/humanboss/src packages/app/src/humanboss packages/app/src/app/h packages/app/src/screens/new-workspace-screen.tsx packages/app/src/screens/workspace/workspace-screen.tsx
npm run build --workspace=@getpaseo/humanboss
npm run build:web --workspace=@getpaseo/app
```

- [ ] **Step 4: 更新 Runbook**

开发启动命令固定为：

```bash
npm run dev:server
npm run dev:humanboss
npm run dev:app
```

说明不需要 `PLANE_*`、state/artifact 位置、Tasks 地址、失败恢复和停止方式。

- [ ] **Step 5: 最终提交**

```bash
git add packages/humanboss packages/app docs/humanboss
git commit -m "test(humanboss): verify the Paseo-native V1 workflow"
```

## 16. 最终人工验收场景

1. **立即执行：** 新建 Task、创建真实 Worktree/Agent、跳转 Agent、重启恢复。
2. **多项目并行：** 两个 Project 同时运行，表格分组和 Gantt 正确。
3. **Plan/Review：** checklist 实时更新，老板按 review 命令验收成品。
4. **问询接管：** A 运行、B 问询、停止 A、B 接管继续。
5. **依赖解锁：** A 未合入时 B 无 Workspace，A 合入后 B 从最新主线启动。
6. **自动合入：** 默认 reviewable 停止；显式 autoMerge 后串行集成并解锁后置 Task。

## 17. 计划自审

| PRD 要求                           | 对应 Task     |
| ---------------------------------- | ------------- |
| Paseo Project 是事实源             | Task 2、4     |
| Workspace 是执行环境，不等于 Task  | Task 1、3     |
| Provider 不受 HumanBoss 限制       | Task 2、5、12 |
| Tasks 全宽且不嵌入聊天             | Task 4        |
| 点击 Task 跳转现有 Workspace/Agent | Task 4        |
| 复用 New Workspace 控件            | Task 5        |
| Plan 和 Review 投影                | Task 6        |
| 多维表格和保存视图                 | Task 7        |
| Gantt                              | Task 8        |
| 问询、暂停、恢复和接管             | Task 9、10    |
| `afterTaskMerged` 和 planning-only | Task 11       |
| 默认不自动合入和 Project lock      | Task 12       |
| 重启恢复和失败处理                 | Task 13       |

执行顺序固定：Task 1–5 → 老板验收门 A；Task 6–8 → 验收门 B；Task 9–10 → 验收门 C；Task 11–13 才允许触碰依赖调度和 Git 主线集成。
