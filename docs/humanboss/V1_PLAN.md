# HumanBoss Local-first V1 Implementation Plan

> **暂停执行：** 本计划基于“HumanBoss 自建 Project、Codex-only、Tasks 页面嵌入 WorkspaceScreen”的旧模型，已被 2026-08-09 确认的方案 B 取代。当前只保留为历史草案，不得继续执行。新执行计划将在 [PRD.md](PRD.md) 1.2 书面规格经老板复核后重写。
>
> 阅读方式：老板只需要阅读“老板决策版”。分隔线后的内容是 Agent 执行清单，用于写代码、测试和提交，不要求老板理解其中的 Schema、API 或测试细节。

## 老板决策版

### 这次到底要做成什么

第一次打开 HumanBoss 时，不再要求 Plane 地址、Token 或其他工单系统。老板添加一个本地 Git 项目，输入一句自然语言目标，HumanBoss 就创建独立 Worktree、启动真实 Codex，并在右侧打开会话。

完成第一条真实路径后，再逐步补回计划进度、问询接管、任务依赖和自动合入。每一步都先给老板一个能操作的成品，再决定是否继续。

### 当前处境

| 事实                                              | 意味着什么                                                        |
| ------------------------------------------------- | ----------------------------------------------------------------- |
| Plane 原型已经实现了很多后台能力                  | Paseo 连接、Plan 解析、暂停接管和集成代码可以复用，不需要全部重写 |
| 原型把 Plane 当作 Project/Task 来源               | 不部署 Plane 就无法正常启动和创建目标，产品方向不成立             |
| 自动测试通过过，但真实首次使用没有跑通            | 不能继续把它称为 V1，也不能直接合入                               |
| 当前 `feature/humanboss-local-first` 只有规格校正 | 还没有开始改运行代码，方向调整成本仍可控                          |

### 已经确定、不再重复询问的事项

- HumanBoss 自己保存本地 Project 和 Task；
- Plane 只留作未来可选连接器；
- V1 只调用 Codex；
- 普通 Task 默认创建独立 Worktree；
- 同一 Task 同时只有一个 Agent 可以修改；
- 默认不自动合入主线；
- 后置 Task 要等前置 Task 真正合入主线后再创建 Worktree；
- 工作流深度由 Codex 的 skill/rules 判断，不新增复杂审批引擎。

老板不需要决定 TypeScript 类型、JSON Schema、API 路径、测试工具或文件如何拆分。只有实现需要改变上述产品行为或引入新的外部依赖时，Agent 才暂停请求决定。

## 老板里程碑 1：不用 Plane，发起第一个真实任务

### 为什么先做这个

它验证最根本的问题：HumanBoss 能否在没有隐藏服务和 Token 的情况下完成第一条真实链路。如果这一步的使用方式不自然，后面的计划进度、接管和调度做得再完整也没有价值。

### AI 在后台会做什么

- 删除 Plane 作为必需启动条件；
- 把 Project 和 Task 改为 HumanBoss 本地数据；
- 增加本地 Git 项目的识别和保存；
- 把创建目标改为直接创建本地 Task；
- 调用 Paseo 创建真实 Worktree 和 Codex；
- 把首次进入页面改为空状态、添加项目和新目标；
- 用自动测试证明数据保存、页面状态和接口行为。

这些属于一次完整改造，不能只把 `PLANE_API_TOKEN` 改成可选，否则页面虽然能启动，仍然没有 Project，也无法创建 Task。

### 老板最终会看到什么

```text
打开 HumanBoss
→ 页面显示“添加本地项目”
→ 输入一个 Git 仓库路径
→ 项目出现在顶部 Tab
→ 点击“新目标”并输入一句话
→ Task 出现在表格
→ Paseo 创建独立 Worktree
→ 右侧打开真实 Codex 会话并开始回复
```

Agent 会直接提供工作目录、三个启动命令和访问地址。老板不填写测试命令、运行命令或验收标准。

### 到时请老板只判断这些

1. 第一次添加项目的过程是否自然；
2. Web V1 先输入 repo 路径是否可以接受，还是必须第一版就做系统目录选择器；
3. 创建目标后，是否能立即看懂 Task 在哪里、Codex 是否已经启动；
4. 方案 A 的左侧任务、右侧 Paseo 会话布局是否值得继续。

### 不同判断会发生什么

| 老板判断                        | 后续动作                                              |
| ------------------------------- | ----------------------------------------------------- |
| 流程和布局基本正确              | 进入里程碑 2，不再反复修改底层事实源                  |
| 只是文字、按钮或局部布局不自然  | 原地微调本里程碑，不推翻后台                          |
| 必须使用系统目录选择器          | Web 保留路径输入，Electron 增加目录选择入口后重新验收 |
| Project/Task 的组织方式仍然不对 | 停止后续开发，修改 PRD 和首次使用流程                 |

## 老板里程碑 2：回来时能看懂进度，AI 带着成品验收

### 为什么第二步做这个

HumanBoss 的核心价值不是启动 Codex，而是老板切到其他任务后再回来，仍能迅速知道做到了哪里、接下来该看什么。

### 老板最终会看到什么

- Task 表格显示 `plan.md` 已完成数和当前未完成项；
- Agent 勾选 Plan 后，页面实时更新；
- 任务详情显示 PRD、Plan、Assumptions 和 Review；
- Agent 做到可检查阶段后，页面显示工作目录、运行命令、URL、检查步骤和已知限制；
- 老板点击或复制命令就能看成品，不需要翻聊天日志寻找信息。

### 到时请老板只判断这些

1. 不看完整聊天，能否在一分钟内恢复这个 Task 的上下文；
2. Plan 表格的信息是否太多或太少；
3. Review 中的命令和检查步骤是否足以判断方向；
4. “待我处理”是否只做筛选就够，还是确实需要独立收件箱。

### 不同判断会发生什么

进度信息不足时调整 Task 表格和详情，不重新设计 Agent runtime；如果发现 Task 文件无法承担长期事实源，再回到 PRD 讨论数据模型，不能偷偷增加第二套 Subtask 数据库。

## 老板里程碑 3：执行中可以询问，发现不对就让新会话接管

### 为什么第三步做这个

这一步解决真实操作中的上下文问题：A 正在执行，老板通过 B 问清楚后发现方向不对，应该停止 A 并直接在更了解问题的 B 中继续。

### 老板最终会操作什么

```text
A 正在执行
→ 新建问询会话 B
→ B 只读检查代码、PRD、Plan 和 Git 状态并回答
→ 如果只是问问题，A 继续运行
→ 如果需要修改，点击“停止 A 并在 B 继续”
→ HumanBoss 等 A 真正停止写入
→ B 获得写入权并收到老板的新要求
→ 后续修改和 Plan 继续留在 B 会话
```

### 到时请老板只判断这些

1. 问询是否真的不会打断 A；
2. 接管前的停止确认是否清楚，还是过于繁琐；
3. B 接管后是否拥有足够上下文继续，而不是重新解释全部背景；
4. A 留作历史会话的表现是否容易理解。

取消 A 失败时不会把写入权交给 B，避免两个不了解彼此上下文的 Agent 同时修改。

## 老板里程碑 4：任务依赖和自动合入真正按照主线状态工作

### 为什么放到后面

依赖调度和自动合入会真实改变 Git 主线。只有前面的创建、进度和接管都被接受后，才值得让系统自动处理这些高影响动作。

### 老板最终会看到什么

#### 场景 A：有依赖的任务

```text
Task B 设置为等待 Task A
→ B 可以先讨论和形成 Plan
→ B 暂时没有 Worktree，也不开始编码
→ A 通过验证并成功合入主线
→ HumanBoss 从最新主线为 B 创建 Worktree
→ B 自动开始后续执行
```

#### 场景 B：可选自动合入

```text
Task 完成并可验收
→ 默认停在 reviewable，不碰主线
→ 只有提前开启 autoMerge，才启动独立 Integration Agent
→ Integration Agent 重新检查文档、diff、测试和最新主线
→ 成功后标记 merged；失败或冲突时交给老板
```

### 到时请老板只判断这些

1. “前置完成等于成功合入主线”的等待反馈是否清楚；
2. B 在等待时允许讨论但不创建 Worktree，是否符合预期；
3. 自动合入是否需要更多人工确认；
4. 冲突或主线不干净时提供的信息是否足以决策。

## 老板里程碑 5：用真实多任务场景判断能否日常使用

### 这一阶段不是继续加功能

Agent 会运行自动验证并准备一个真实验收场景：至少两个并行 Task、一个问询接管和一个依赖 Task。目标是确认 HumanBoss 是否真的降低了脑力切换，而不是继续扩大功能范围。

### 老板最终得到什么

- 已启动的本地地址或完整启动命令；
- 每个 Task 的当前状态和可操作入口；
- 自动测试、类型检查、Lint 和构建结果；
- 已知限制和未验证项；
- 从启动到故障恢复的 Runbook；
- 是否达到 MVP/V1 的逐项验收记录。

### 最终只需要决定

1. 当前版本是否已经能用于自己的真实工作；
2. 哪些限制可以接受到 V1 之后；
3. 是否合入当前分支；
4. 下一阶段优先做 Plane Connector、其他 Agent、远程能力，还是继续改善本地工作台。

## 里程碑与技术任务的对应关系

老板不用逐项审查右栏，它只用于知道 AI 正在做的工作属于哪个可见结果。

| 老板里程碑                 | 对应技术任务 | 何时暂停找老板                  |
| -------------------------- | ------------ | ------------------------------- |
| 1. 不用 Plane 发起真实任务 | Task 1–7     | 必须暂停，老板亲自跑通首次路径  |
| 2. 看懂进度并验收成品      | Task 8       | 提供真实 Plan/Review 演示后询问 |
| 3. 问询和接管              | Task 9       | 提供 A/B 真实会话场景后询问     |
| 4. 依赖和自动合入          | Task 10–11   | Git 主线真实演示前后都明确说明  |
| 5. 日常使用验收            | Task 12      | 必须最终验收，未经确认不合入    |

## Agent 每次找老板时必须使用的格式

```markdown
## 本阶段给你的成品

- 一句话说明现在能做什么

## 立即体验

- 工作目录
- 已启动地址或完整命令
- 正常情况下会看到什么

## 你只需要检查

1. ...
2. ...
3. ...

## 需要你决定

- 推荐选择及原因
- 另一个选择会增加或放弃什么

## 已自动验证

- 实际执行的测试和结果

## 已知限制

- 本阶段明确没做什么
```

老板不需要从技术 Task 推断决策点；Agent 必须把技术结果翻译成上述验收包。

---

> 以下为 Agent 执行清单。REQUIRED SUB-SKILL：每个行为变更使用 `superpowers:test-driven-development`，整体按 `superpowers:executing-plans` 逐项执行。Checklist 用于 Agent 恢复进度，不是老板审批表。

**Goal:** 将现有 Plane-first 技术原型校正为无需 Plane、可以从本地 Project 创建真实 Codex 任务的 HumanBoss V1。

**Architecture:** HumanBoss 本地 JSON Store 持有 Project、Task 和调度策略；Paseo 继续持有 Workspace、Worktree、Agent 和会话；Git 与任务文件持有代码和 PRD/Plan/Review。保留独立 sidecar 和隔离 App 模块，不修改 Paseo protocol、Provider、AgentManager 或 Workspace store。

**Tech Stack:** Node.js、TypeScript、Zod、Vitest、内置 HTTP/SSE、`@getpaseo/client`、Expo Router、React Native Web、Playwright、Git CLI。

---

## 0. 执行规则

### 0.1 基线与分支

- Plane 技术原型保留在 `feature/humanboss-v1`，基线 commit 为 `c4252c19e`；
- local-first 工作在 `feature/humanboss-local-first`；
- 不删除或自动迁移原型 state；
- 每个独立里程碑通过定向验证后提交；
- Walking Skeleton 未经老板亲自验收，不进入完整 V1 迁移。

### 0.2 上游改动预算

HumanBoss 业务代码只放在：

- `packages/humanboss/`；
- `packages/app/src/humanboss/`；
- `packages/app/app/h/[serverId]/humanboss.tsx`；
- 既有导航入口和 route builder 的小型机械修改；
- `docs/humanboss/` 和根 workspace/scripts。

禁止修改：

- `packages/protocol/`；
- `packages/server/src/server/agent/`；
- Provider、AgentManager、Workspace persistence；
- relay 和移动端远程协议。

### 0.3 TDD 与验证

每个行为变更必须执行：

```text
写一个失败测试
→ 运行并确认因目标行为缺失而失败
→ 写最小实现
→ 运行定向测试并确认通过
→ 重构且保持测试通过
```

仓库测试较重，只运行本任务直接相关的测试文件。每个提交前运行：

```bash
npm run typecheck --workspace=@getpaseo/humanboss
npm run lint -- <本次修改文件>
npm run format:files -- <本次修改文件>
```

App 改动同时运行对应 App 测试和定向 typecheck。已知的未修改文件类型错误必须单独报告，不能用宽泛类型修改掩盖。

### 0.4 原型与 Walking Skeleton 的阶段合并

现有 Plane 原型已经提供接近成品的方案 A 页面，因此不再制作一套独立、最终会丢弃的高保真 Mock。Task 6 直接在真实页面实现空状态、添加 Project 和创建目标三个首次使用状态；Task 7 随即接通真实 sidecar、Paseo Worktree 和 Codex。这里合并的是 UI 原型和 Walking Skeleton，不跳过老板人工验收，也不把自动测试当作交互确认。

## 1. 目标文件结构

```text
packages/humanboss/src/
├── index.ts
├── config.ts
├── config.test.ts
├── domain.ts
├── domain.test.ts
├── store.ts
├── store.test.ts
├── projects/
│   ├── project-service.ts
│   └── project-service.test.ts
├── paseo/
│   ├── gateway.ts
│   ├── daemon-adapter.ts
│   └── daemon-adapter.test.ts
├── artifacts/
│   └── ...                         # 保留既有 parser/watcher
├── tasks/
│   ├── goal-service.ts
│   ├── goal-service.test.ts
│   ├── phase.ts
│   ├── scheduler.ts
│   └── session-service.ts
├── integration/
│   ├── git-gateway.ts
│   ├── git-gateway.test.ts
│   └── integration-service.ts
└── http/
    ├── routes.ts
    ├── server.ts
    └── server.test.ts

packages/app/src/humanboss/
├── api.ts
├── model.ts
├── store.ts
├── humanboss-screen.tsx
├── humanboss-screen.test.tsx
└── components/
    ├── empty-project-state.tsx
    ├── project-form.tsx
    ├── project-tabs.tsx
    ├── task-table.tsx
    ├── task-detail.tsx
    ├── plan-checklist.tsx
    └── task-actions.tsx
```

删除：

```text
packages/humanboss/src/plane/
packages/humanboss/src/projects/project-binding-service.ts
packages/humanboss/src/projects/project-binding-service.test.ts
packages/app/src/humanboss/components/project-binding-panel.tsx
```

删除发生在替代实现和测试通过后，不先删再补。

## 2. 固定领域契约

实现阶段不得重新引入 Plane 命名。核心类型使用：

```ts
export type TaskPhase =
  | "discussing"
  | "planned"
  | "waiting_dependency"
  | "paused"
  | "executing"
  | "needs_boss"
  | "reviewable"
  | "integrating"
  | "merged"
  | "failed";

export type StartPolicy =
  | { kind: "immediate" }
  | { kind: "manual" }
  | { kind: "afterTaskMerged"; predecessorTaskId: string };

export interface Project {
  id: string;
  name: string;
  identifier: string;
  paseoServerId: string;
  repoPath: string;
  mainBranch: string;
  planningWorkspaceId: string;
  integrationLockJobId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  startPolicy: StartPolicy;
  manualPaused: boolean;
  planningWorkspaceId: string | null;
  taskWorkspaceId: string | null;
  taskWorkspaceCwd: string | null;
  taskBranch: string | null;
  agentIds: string[];
  activeWriterAgentId: string | null;
  autoMerge: boolean;
  artifactDirectory: string;
  integrationJobId: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}
```

`Project.id` 和 `Task.id` 是 HumanBoss 生成的不透明 ID。文件路径和 Git 命令只能使用 `repoPath` 或 `taskWorkspaceCwd`，不能解析 ID。

---

## 3. Walking Skeleton 实施

### Task 1: 使 sidecar 无 Plane 配置启动

**Files:**

- Modify: `packages/humanboss/src/config.test.ts`
- Modify: `packages/humanboss/src/config.ts`
- Modify: `packages/humanboss/src/index.ts`
- Modify: `docs/humanboss/README.md`

- [ ] **Step 1: 写无 Plane 环境变量的失败测试**

测试输入只包含临时 `PASEO_HOME`：

```ts
const config = loadHumanBossConfig({ PASEO_HOME: "/tmp/paseo-home" });

expect(config.paseo.url).toBe("ws://127.0.0.1:6768");
expect(config.listen).toEqual({ hostname: "127.0.0.1", port: 6771 });
expect(config.statePath).toBe("/tmp/paseo-home/humanboss/state.json");
expect("plane" in config).toBe(false);
```

- [ ] **Step 2: 运行测试并确认 RED**

```bash
npm run test --workspace=@getpaseo/humanboss -- src/config.test.ts --bail=1
```

预期：因 `PLANE_API_URL`、`PLANE_API_TOKEN`、`PLANE_WORKSPACE_SLUG` 和 `HUMANBOSS_PASEO_URL` 仍为必填而失败。

- [ ] **Step 3: 最小化配置契约**

`EnvironmentSchema` 只保留：

```ts
const EnvironmentSchema = z.object({
  HUMANBOSS_PASEO_URL: z.url().optional(),
  PASEO_HOME: z.string().trim().min(1).optional(),
  HUMANBOSS_LISTEN: z.string().trim().min(1).optional(),
  HUMANBOSS_ALLOWED_ORIGINS: z.string().optional(),
});
```

默认 Paseo URL 为 `ws://127.0.0.1:6768`。删除 `HumanBossConfig.plane`。

- [ ] **Step 4: 移除启动时 Plane sync**

`index.ts` 不再创建 `PlaneClient` 或执行 `PlaneSyncService.refreshOrCached()`。启动顺序改为：

```text
加载配置 → 读取本地 Store → 连接 Paseo → 对账 → HTTP listen → scheduler start
```

依赖 Plane 的 service wiring 暂时编译失败是本 Task 的允许中间状态，但提交前必须通过 Task 2–4 的替换。

- [ ] **Step 5: 验证配置测试**

```bash
npm run test --workspace=@getpaseo/humanboss -- src/config.test.ts --bail=1
```

预期：PASS。

### Task 2: 将 Store 改为本地 Project/Task 事实源

**Files:**

- Modify: `packages/humanboss/src/domain.test.ts`
- Modify: `packages/humanboss/src/store.test.ts`
- Modify: `packages/humanboss/src/domain.ts`
- Modify: `packages/humanboss/src/store.ts`

- [ ] **Step 1: 写新 state schema 的失败测试**

测试必须证明：

```ts
const state = createEmptyState();
expect(state).toEqual({
  version: 1,
  revision: 0,
  projects: {},
  tasks: {},
  sessions: {},
  integrationJobs: {},
});
expect("planeCache" in state).toBe(false);
```

再创建一个不含任何 Plane 字段的 Project 和 Task，通过 `HumanBossStateSchema.parse()`。

- [ ] **Step 2: 运行测试并确认 RED**

```bash
npm run test --workspace=@getpaseo/humanboss -- src/domain.test.ts src/store.test.ts --bail=1
```

预期：因现有 schema 必须包含 `planeCache`、`planeProjectId` 和 `planeWorkItemId` 而失败。

- [ ] **Step 3: 替换领域 schema**

删除：

- `PlaneProjectCacheEntrySchema`；
- `PlaneWorkItemCacheEntrySchema`；
- `PlaneCacheSchema`；
- `ProjectBindingSchema`；
- `TaskBindingSchema` 中所有 `plane*` 字段。

新增 `ProjectSchema` 和 local-first `TaskSchema`，并让 state 只包含 `projects`、`tasks`、`sessions` 和 `integrationJobs`。

- [ ] **Step 4: 明确原型 state 策略**

Store 不兼容读取含 `planeCache` 的 prototype state，不增加 migration 或 fallback。解析错误必须包含 state 文件路径，但不得自动删除文件。

- [ ] **Step 5: 验证 Store 领域行为**

```bash
npm run test --workspace=@getpaseo/humanboss -- src/domain.test.ts src/store.test.ts --bail=1
npm run typecheck --workspace=@getpaseo/humanboss
```

完成 Task 1–4 前，旧 service 会因领域字段被移除而暂时无法 typecheck。本步骤只要求领域测试通过，不提交无法整体编译的中间状态；统一提交点在 Task 5。

### Task 3: 用 LocalProjectService 替换 Plane ProjectBinding

**Files:**

- Modify: `packages/humanboss/src/integration/git-gateway.ts`
- Modify: `packages/humanboss/src/integration/git-gateway.test.ts`
- Create: `packages/humanboss/src/projects/project-service.ts`
- Create: `packages/humanboss/src/projects/project-service.test.ts`
- Delete after replacement: `packages/humanboss/src/projects/project-binding-service.ts`
- Delete after replacement: `packages/humanboss/src/projects/project-binding-service.test.ts`

- [ ] **Step 1: 写 Git Project discovery 失败测试**

目标接口：

```ts
export interface GitProjectInfo {
  repoPath: string;
  name: string;
  suggestedIdentifier: string;
  branchNames: string[];
  suggestedMainBranch: string | null;
}

discoverProject(repoPath: string): Promise<GitProjectInfo>;
```

用真实临时 Git repo 验证：

- 路径解析为 repo 根目录；
- repo basename 成为默认名称；
- 存在 `main` 时优先建议 `main`；
- 非 Git 目录抛出包含路径的安全错误。

- [ ] **Step 2: 运行 Git 测试并确认 RED**

```bash
npm run test --workspace=@getpaseo/humanboss -- src/integration/git-gateway.test.ts --bail=1
```

- [ ] **Step 3: 实现 discovery 最小能力**

只增加当前需求所需 Git 命令：repo root、branch list 和主线候选。主线选择顺序固定为：

```text
显式输入 → origin/HEAD → main → master → 当前分支 → 无候选
```

- [ ] **Step 4: 写 LocalProjectService 失败测试**

测试目标：

```ts
const project = await service.create({
  paseoServerId: "server_1",
  repoPath,
});

expect(project.name).toBe("demo");
expect(project.mainBranch).toBe("main");
expect(project.planningWorkspaceId).toBe("workspace_1");
expect(project).not.toHaveProperty("planeProjectId");
```

还必须覆盖：

- 显式名称、identifier、mainBranch 覆盖 discovery；
- identifier 只允许大写字母、数字和连字符；
- 重复 repo 返回已有 Project；
- Paseo Workspace 创建失败时不写入 Project；
- 有 Task 或活动 Integration Job 时拒绝删除 Project。

- [ ] **Step 5: 实现 Project 创建**

`ProjectService.create()` 的固定顺序：

```text
Git discover
→ 校验/归一化输入
→ 检查 repo 是否已登记
→ paseo.ensureProjectWorkspace
→ 原子写入 Project
```

Project ID 使用 `project_${randomUUID()}`，不从路径或 Workspace ID 派生。

- [ ] **Step 6: 验证并删除旧 BindingService**

```bash
npm run test --workspace=@getpaseo/humanboss -- \
  src/integration/git-gateway.test.ts \
  src/projects/project-service.test.ts --bail=1
```

通过后删除旧 `ProjectBindingService` 文件和测试。

### Task 4: 新目标完全在本地创建并启动 Codex

**Files:**

- Modify: `packages/humanboss/src/tasks/goal-service.test.ts`
- Modify: `packages/humanboss/src/tasks/goal-service.ts`
- Modify: `packages/humanboss/src/tasks/agent-rules.test.ts`
- Modify: `packages/humanboss/src/tasks/agent-rules.ts`
- Modify: `packages/humanboss/src/tasks/scheduler.ts`
- Modify: `packages/humanboss/src/tasks/session-service.ts`
- Modify: `packages/humanboss/src/integration/integration-service.ts`

- [ ] **Step 1: 写 local-first createGoal 失败测试**

目标构造函数不再接收 Plane gateway：

```ts
const service = new GoalService({
  store,
  paseo,
  artifacts,
  createId: () => "task_1",
  now: () => new Date("2026-08-09T00:00:00.000Z"),
});
```

创建普通目标后断言：

```ts
expect(saved.tasks.task_1).toMatchObject({
  id: "task_1",
  projectId: "project_1",
  title: "增加搜索",
  description: null,
  taskWorkspaceId: "workspace_task_1",
  activeWriterAgentId: "agent_1",
});
expect(paseo.createWorktreeWorkspace).toHaveBeenCalledWith(
  expect.objectContaining({ repoPath, baseBranch: "main" }),
);
expect(paseo.createAgent).toHaveBeenCalledWith(
  expect.objectContaining({ provider: "codex", purpose: "discussion" }),
);
```

- [ ] **Step 2: 运行测试并确认 RED**

```bash
npm run test --workspace=@getpaseo/humanboss -- src/tasks/goal-service.test.ts --bail=1
```

预期：因现有实现调用 `plane.createWorkItem()` 并使用 Plane ID 而失败。

- [ ] **Step 3: 实现本地 Task 创建**

固定顺序：

```text
读取并校验 Project/依赖
→ 本地持久化最小 Task
→ 创建 Worktree 或选择 planning Workspace
→ 创建 Codex discussion Agent
→ 写入 Workspace/Agent 映射
```

任何 Paseo 失败都保留 Task，并写 `lastError`，让 UI 可以重试。

普通 Task 分支名：

```text
humanboss/<task-id-short>-<title-slug>
```

不得包含 Plane identifier。

- [ ] **Step 4: 固定启动策略**

- `immediate`：创建 Worktree，普通 Codex 模式；
- `manual`：创建 Worktree，Codex plan mode；
- `afterTaskMerged`：不创建 Worktree，使用 Project planning Workspace 和 Codex plan mode；
- 依赖满足后 scheduler 才创建 Worktree 和 execution Agent。

- [ ] **Step 5: 全局替换 Task 的 Project 引用**

将 scheduler、session 和 integration 中的 `planeProjectId` 替换为 `projectId`。删除所有 Plane comment 写入；调度和 Git 验证语义不变。

- [ ] **Step 6: 验证 Task service**

```bash
npm run test --workspace=@getpaseo/humanboss -- \
  src/tasks/goal-service.test.ts \
  src/tasks/scheduler.test.ts \
  src/tasks/session-service.test.ts \
  src/integration/integration-service.test.ts --bail=1
```

### Task 5: 将 HTTP snapshot 和 API 改为本地 Project

**Files:**

- Modify: `packages/humanboss/src/http/server.test.ts`
- Modify: `packages/humanboss/src/http/routes.ts`
- Modify: `packages/humanboss/src/http/server.ts`
- Modify: `packages/humanboss/src/index.ts`

- [ ] **Step 1: 写空状态和创建 Project API 失败测试**

新增契约：

```http
GET  /api/v1/snapshot
POST /api/v1/projects
POST /api/v1/goals
```

空 state 的 snapshot 必须返回：

```json
{ "revision": 0, "projects": [], "tasks": [] }
```

创建 Project body：

```json
{
  "paseoServerId": "server_1",
  "repoPath": "/absolute/repo",
  "name": "HumanBoss",
  "identifier": "HB",
  "mainBranch": "main"
}
```

后三个字段允许省略，由服务自动发现。

- [ ] **Step 2: 运行 HTTP 测试并确认 RED**

```bash
npm run test --workspace=@getpaseo/humanboss -- src/http/server.test.ts --bail=1
```

- [ ] **Step 3: 替换 HTTP actions 和 snapshot**

删除 `bindProject`/`unbindProject`，新增：

```ts
createProject(input: CreateProjectInput): Promise<Project>;
deleteProject(projectId: string): Promise<void>;
```

`buildSnapshot()` 直接遍历 `state.projects` 和 `state.tasks`，Task title 直接来自本地 Task。

- [ ] **Step 4: 重写 sidecar wiring**

`index.ts` 只创建 `ProjectService`、`GoalService`、Paseo、Artifact、Scheduler、Session、Integration 和 HTTP server。确认以下搜索无结果：

替代实现和测试通过后，删除 `packages/humanboss/src/plane/` 以及旧 `project-binding-service` 文件。

```bash
rg -n "Plane|plane|PLANE_" packages/humanboss/src
```

- [ ] **Step 5: 验证 sidecar**

```bash
npm run test --workspace=@getpaseo/humanboss -- src/http/server.test.ts --bail=1
npm run typecheck --workspace=@getpaseo/humanboss
```

- [ ] **Step 6: 提交 local-first sidecar**

```bash
git add packages/humanboss/src docs/humanboss/README.md
git commit -m "feat(humanboss): run from local projects"
```

### Task 6: 实现首次使用 UI

**Files:**

- Modify: `packages/app/src/humanboss/model.ts`
- Modify: `packages/app/src/humanboss/api.ts`
- Modify: `packages/app/src/humanboss/humanboss-screen.test.tsx`
- Modify: `packages/app/src/humanboss/humanboss-screen.tsx`
- Modify: `packages/app/src/humanboss/components/project-tabs.tsx`
- Create: `packages/app/src/humanboss/components/empty-project-state.tsx`
- Create: `packages/app/src/humanboss/components/project-form.tsx`
- Delete after replacement: `packages/app/src/humanboss/components/project-binding-panel.tsx`
- Modify: `packages/app/src/humanboss/components/task-table.tsx`
- Modify: `packages/app/src/humanboss/components/task-detail.tsx`
- Modify: `packages/app/src/humanboss/components/task-actions.tsx`

- [ ] **Step 1: 写首次使用 UI 失败测试**

用空 snapshot 渲染后断言：

```ts
expect(view.getByText("添加本地项目")).toBeVisible();
expect(view.getByPlaceholderText("/absolute/path/to/git/repo")).toBeVisible();
expect(view.queryByText("Plane")).toBeNull();
```

提交 repoPath 后断言 `api.createProject()` 收到 `serverId` 和路径；返回 Project 后显示顶部 Tab 和“新目标”。

- [ ] **Step 2: 运行组件测试并确认 RED**

```bash
npm run test --workspace=@getpaseo/app -- src/humanboss/humanboss-screen.test.tsx --bail=1
```

- [ ] **Step 3: 替换 App model/API**

`HumanBossTask` 使用 `projectId`，删除 `planeProjectId` 和 `planeWorkItemId`。`HumanBossProject` 删除 `bound` 和 `binding`。

API 新增：

```ts
createProject(input: {
  paseoServerId: string;
  repoPath: string;
  name?: string;
  identifier?: string;
  mainBranch?: string;
}): Promise<HumanBossProject>;
```

- [ ] **Step 4: 实现三个首次使用状态**

1. 空状态：添加本地 Project；
2. 已有 Project、无 Task：突出“新目标”；
3. 创建目标：显示启动中，成功后自动选择 Task 并打开右侧 Workspace。

按钮执行期间禁用重复提交。失败时保留输入并显示可重试错误。

- [ ] **Step 5: 删除 Plane 文案和旧 BindingPanel**

以下搜索在 HumanBoss App 目录必须无结果：

```bash
rg -n "Plane|plane|绑定项目|打开 Plane" packages/app/src/humanboss
```

- [ ] **Step 6: 验证 UI 并提交**

```bash
npm run test --workspace=@getpaseo/app -- src/humanboss/humanboss-screen.test.tsx --bail=1
npm run lint -- packages/app/src/humanboss
npm run format:files -- packages/app/src/humanboss
```

```bash
git add packages/app/src/humanboss
git commit -m "feat(humanboss): add local first-run flow"
```

### Task 7: 建立无 Plane 的 Walking Skeleton 验收

**Files:**

- Modify: `packages/humanboss/src/humanboss-flow.e2e.test.ts`
- Modify: `packages/app/e2e/browser/humanboss.spec.ts`
- Rewrite: `docs/humanboss/V1_RUNBOOK.md`
- Modify: `docs/humanboss/README.md`

- [ ] **Step 1: 写 sidecar 纵向测试的失败场景**

纵向测试使用真实临时 Git repo、真实 LocalGitGateway、真实 JSON Store 和 fake Paseo gateway，不启动 Plane server。覆盖：

```text
空 state
→ 创建 Project
→ 创建 Goal
→ 创建 Worktree request
→ 创建 Codex request
→ snapshot 出现本地 Task 和 Workspace
→ 重建 Store 后仍可读取
```

- [ ] **Step 2: 运行纵向测试并确认 RED**

```bash
npm run test --workspace=@getpaseo/humanboss -- src/humanboss-flow.e2e.test.ts --bail=1
```

- [ ] **Step 3: 更新浏览器 E2E**

浏览器测试使用 mock local-first HTTP/SSE，覆盖：

- 空状态添加 Project；
- 创建目标；
- 自动选择新 Task；
- 右侧 Workspace 不因 SSE 更新卸载；
- sidecar 断线保留已加载内容。

- [ ] **Step 4: 运行自动验证**

```bash
npm run test --workspace=@getpaseo/humanboss -- src/humanboss-flow.e2e.test.ts --bail=1
npm run test:e2e --workspace=@getpaseo/app -- e2e/browser/humanboss.spec.ts
npm run typecheck --workspace=@getpaseo/humanboss
npm run lint -- packages/humanboss packages/app/src/humanboss packages/app/e2e/browser/humanboss.spec.ts
npm run format:check
```

- [ ] **Step 5: 启动真实开发环境**

在三个终端执行：

```bash
cd "/Volumes/Macintosh HD/Users/popgo/proj/React/HumanBoss/HumanBoss"
npm run dev:server
```

```bash
cd "/Volumes/Macintosh HD/Users/popgo/proj/React/HumanBoss/HumanBoss"
npm run dev:humanboss
```

```bash
cd "/Volumes/Macintosh HD/Users/popgo/proj/React/HumanBoss/HumanBoss"
npm run dev:app
```

不得设置 `PLANE_*`。记录 URL、正常页面状态和所有错误。

- [ ] **Step 6: 真实 Codex 冒烟**

从页面：

1. 添加一个可安全写入的本地测试 repo；
2. 创建目标“在 README 增加一行 Walking Skeleton 验证文本”；
3. 确认 Paseo 创建真实 Worktree；
4. 确认真实 Codex 讨论会话出现输出；
5. 不要求 Agent 实际修改或合入代码；
6. 记录 Project、Task、Workspace、Agent ID 和页面观察结果。

- [ ] **Step 7: 生成阶段验收包并提交**

Runbook 必须包含：

- 工作目录；
- 三个启动命令；
- 访问 URL；
- 无 Plane 配置证据；
- 自动测试结果；
- 真实 Codex 冒烟结果；
- 老板应检查的三个问题；
- 已知限制；
- 下一阶段明确暂停。

```bash
git add docs/humanboss packages/humanboss packages/app/src/humanboss \
  packages/app/e2e/browser/humanboss.spec.ts
git commit -m "test(humanboss): prove local walking skeleton"
```

## 4. Walking Skeleton 人工验收门

Task 7 完成后停止自动推进。老板必须亲自判断：

1. 第一次添加本地 Project 是否自然；
2. 创建目标后是否立即知道 Agent 在哪里、是否正在运行；
3. 单页工作台的信息密度和左右布局是否值得继续；
4. 是否接受 repoPath 作为 Web V1 的项目选择方式；
5. 是否允许进入完整 V1 迁移。

未通过时：

- 局部交互问题更新本 Plan；
- 产品行为变化同时更新 PRD 和 Plan；
- 数据来源或依赖变化退回架构决策门。

## 5. Walking Skeleton 通过后的 V1 迁移顺序

以下任务只在老板通过人工验收后执行。现有实现已具备技术原型，迁移时仍必须先写 local-first 失败测试，不能因已有代码而跳过 TDD。

### Task 8: 恢复 Artifact 和 Plan 实时投影

**Files:**

- `packages/humanboss/src/artifacts/*`
- `packages/humanboss/src/tasks/phase.ts`
- `packages/app/src/humanboss/components/plan-checklist.tsx`
- `packages/app/src/humanboss/components/task-detail.tsx`

验收：真实 Worktree 中 `plan.md` 从 `2/4` 改为 `3/4` 后，SSE 更新左侧 checklist，右侧 Workspace 不卸载。

验证：运行 artifact、phase、HTTP 和 `humanboss-screen` 定向测试。

### Task 9: 恢复问询、暂停、恢复和 A→B 接管

**Files:**

- `packages/humanboss/src/tasks/session-service.ts`
- `packages/humanboss/src/tasks/session-service.test.ts`
- `packages/app/src/humanboss/components/task-actions.tsx`

验收：B 问询不停止 A；取消 A 成功后写入权才转移到 B；取消失败时 B 保持只读；恢复指令要求重新读取持久化文档和 Git 状态。

### Task 10: 恢复 `afterTaskMerged` 调度

**Files:**

- `packages/humanboss/src/tasks/scheduler.ts`
- `packages/humanboss/src/tasks/scheduler.test.ts`

验收：依赖满足前 B 没有 Worktree；A commit 经 Git 验证进入主线后才为 B 创建 Worktree；人工暂停优先于依赖事件。

### Task 11: 恢复 Integration Agent 和项目级队列

**Files:**

- `packages/humanboss/src/integration/integration-service.ts`
- `packages/humanboss/src/integration/integration-service.test.ts`

验收：默认不合入；显式 `autoMerge` 才创建 Integration Agent；同 Project FIFO；主线 dirty、验证失败或冲突时进入 `needs_boss`；不 push、不部署。

### Task 12: V1 完整验收和 Runbook

**Files:**

- `packages/humanboss/src/humanboss-flow.e2e.test.ts`
- `packages/app/e2e/browser/humanboss.spec.ts`
- `docs/humanboss/V1_RUNBOOK.md`
- `docs/humanboss/README.md`

验收：逐条证明 PRD 第 18.2、18.3 节；真实执行至少包含两个并行 Task、一个问询接管和一个依赖 Task；未验证项必须明确列出。

## 6. 风险与缓解

### 6.1 原型 state 与新 schema 冲突

不实现迁移或兼容。启动错误显示文件路径；开发验收使用独立 `PASEO_HOME`。任何删除由老板明确执行。

### 6.2 Git 主线发现错误

自动发现只提供候选，Project 创建前允许修正。服务端确认分支真实存在。

### 6.3 Codex 创建失败导致 Task 消失

先持久化 Task，再调用 Paseo；失败写 `lastError` 并提供重试，不回滚用户目标。

### 6.4 现有高级能力被 local-first 改动破坏

Walking Skeleton 阶段保留高级模块但逐个修正编译；人工验收后按 Task 8–11 用原行为测试迁移，避免一次性重写。

### 6.5 上游 Paseo 更新冲突

不改变 protocol/runtime，业务目录保持隔离；每次里程碑用基线 diff 审计上游文件改动。

## 7. 计划自审

- PRD 的 local-first、Codex-only、独立 Worktree、单写入 Agent、默认不合入和 `afterTaskMerged` 都有对应任务；
- Walking Skeleton 先于完整能力迁移，并设置老板人工验收门；
- Plane 从必需依赖、领域模型、API、UI、测试和文档全部移除；
- 每个行为改动都有 RED、GREEN 和定向验证；
- 没有引入新 npm 依赖；
- 没有修改 Paseo protocol、Provider 或 AgentManager；
- 原型 state 不兼容策略明确，不会自动删除数据。
