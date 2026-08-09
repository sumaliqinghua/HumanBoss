# HumanBoss V1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在当前 Paseo fork 中增加一个本地 HumanBoss 工作台，用 Plane 管理 Project/Work Item，用 Paseo 管理 Workspace/Agent/Worktree，并可视化 `plan.md`、支持会话接管、依赖启动和可选 AI 集成。

**Architecture:** 新增 `packages/humanboss/` sidecar，通过 Plane REST API 和现有 `@getpaseo/client` 驱动外部系统；新增 App route 和 `packages/app/src/humanboss/` 页面复用 `WorkspaceScreen`。HumanBoss 只保存 ID 映射和执行策略，V1 不修改 Paseo protocol、Provider、AgentManager 或 Workspace store。

**Tech Stack:** Node.js、TypeScript、Zod、Vitest、内置 HTTP/SSE、Plane REST API、`@getpaseo/client`、Expo Router、React Native Web、Git CLI。

---

## 0. 实施边界

### 0.1 V1 可交付纵向流程

V1 完成后必须能演示一条完整路径：

1. 从 Plane 拉取 Project 和 Work Item；
2. 创建新目标和 Codex 讨论 Agent；
3. 显示 Agent 生成的 PRD、Plan 和 checklist；
4. 手动开始或等待前置 Task 合入；
5. 在独立 Paseo Worktree 执行；
6. 创建问询 Agent；
7. 停止原 Agent 并由问询 Agent 接管；
8. 任务停在 `reviewable`，或由独立 Integration Agent 合入；
9. 合入成功后自动启动等待它的 Task。

### 0.2 不允许的改动

V1 不修改：

- `packages/protocol/`；
- `packages/server/src/server/agent/`；
- Paseo Provider 实现；
- AgentManager；
- Workspace record schema；
- Paseo 的取消语义；
- 移动端或 relay 数据协议。

### 0.3 上游文件改动预算

HumanBoss 功能代码必须新增在：

- `packages/humanboss/`；
- `packages/app/src/humanboss/`；
- `packages/app/src/app/h/[serverId]/humanboss.tsx`。

允许修改的 Paseo 上游文件只有：

- `package.json`：登记 workspace 和开发命令；
- `packages/app/src/app/h/[serverId]/_layout.tsx`：登记 route；
- `packages/app/src/utils/host-routes.ts`：增加 route builder；
- `packages/app/src/components/left-sidebar.tsx`：增加一个入口；
- 对应的直接测试文件。

如果实现需要修改其他 Paseo 核心文件，停止该 Task，先证明现有 client/App seam 无法满足，再更新本计划。

### 0.4 Git 准备

当前 fork 只有 `origin`。开始实现前人工确认是否添加 Paseo 上游 remote：

```bash
git remote add upstream https://github.com/getpaseo/paseo.git
git fetch upstream
```

这一步不属于应用代码，不在 Agent 未经确认时自动执行。

## 1. 文件结构

```text
packages/humanboss/
├── package.json
├── tsconfig.json
└── src/
    ├── index.ts
    ├── config.ts
    ├── config.test.ts
    ├── domain.ts
    ├── domain.test.ts
    ├── store.ts
    ├── store.test.ts
    ├── plane/
    │   ├── gateway.ts
    │   ├── client.ts
    │   ├── client.test.ts
    │   └── sync-service.ts
    ├── projects/
    │   ├── project-binding-service.ts
    │   └── project-binding-service.test.ts
    ├── paseo/
    │   ├── gateway.ts
    │   ├── daemon-adapter.ts
    │   └── daemon-adapter.test.ts
    ├── artifacts/
    │   ├── artifact-service.ts
    │   ├── artifact-service.test.ts
    │   ├── plan-parser.ts
    │   ├── plan-parser.test.ts
    │   ├── response-artifacts.ts
    │   ├── response-artifacts.test.ts
    │   ├── artifact-watch-service.ts
    │   └── artifact-watch-service.test.ts
    ├── tasks/
    │   ├── phase.ts
    │   ├── phase.test.ts
    │   ├── agent-rules.ts
    │   ├── goal-service.ts
    │   ├── goal-service.test.ts
    │   ├── scheduler.ts
    │   ├── scheduler.test.ts
    │   ├── session-service.ts
    │   └── session-service.test.ts
    ├── integration/
    │   ├── git-gateway.ts
    │   ├── git-gateway.test.ts
    │   ├── integration-service.ts
    │   └── integration-service.test.ts
    └── http/
        ├── server.ts
        ├── server.test.ts
        ├── routes.ts
        └── sse-hub.ts

packages/app/src/humanboss/
├── api.ts
├── model.ts
├── store.ts
├── humanboss-screen.tsx
├── humanboss-screen.test.tsx
└── components/
    ├── project-tabs.tsx
    ├── project-binding-panel.tsx
    ├── task-table.tsx
    ├── task-detail.tsx
    ├── plan-checklist.tsx
    └── task-actions.tsx
```

每个测试使用 fake gateway 或临时目录。只有最终纵向测试连接真实本地 Git；单元测试不启动真实 Plane、Paseo daemon 或 Codex。

## 2. 领域契约

Task 2 必须建立以下公共类型，后续 Task 不重新命名：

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

export type SessionPurpose = "discussion" | "inquiry" | "execution" | "integration";

export interface TaskBinding {
  id: string;
  planeProjectId: string;
  planeWorkItemId: string;
  startPolicy: StartPolicy;
  manualPaused: boolean;
  planningWorkspaceId: string | null;
  taskWorkspaceId: string | null;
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

`TaskPhase` 是纯投影函数的返回值，不写入 Plane，也不作为可随意修改的持久化字段。

---

### Task 1: 新增独立 HumanBoss workspace 和配置

**Files:**

- Modify: `package.json`
- Create: `packages/humanboss/package.json`
- Create: `packages/humanboss/tsconfig.json`
- Create: `packages/humanboss/src/config.ts`
- Create: `packages/humanboss/src/config.test.ts`
- Create: `packages/humanboss/src/index.ts`

- [ ] **Step 1: 写配置失败测试**

```ts
import { describe, expect, it } from "vitest";
import { loadHumanBossConfig } from "./config.js";

describe("loadHumanBossConfig", () => {
  it("requires Plane credentials and keeps all listeners on loopback", () => {
    expect(() => loadHumanBossConfig({})).toThrow("PLANE_API_TOKEN");

    const config = loadHumanBossConfig({
      PLANE_API_URL: "http://127.0.0.1:8000",
      PLANE_API_TOKEN: "secret",
      PLANE_WORKSPACE_SLUG: "acme",
      HUMANBOSS_PASEO_URL: "ws://127.0.0.1:6768",
      PASEO_HOME: "/tmp/paseo-home",
    });

    expect(config.listen).toEqual({ hostname: "127.0.0.1", port: 6771 });
    expect(config.statePath).toBe("/tmp/paseo-home/humanboss/state.json");
    expect(config.artifactsRoot).toBe("/tmp/paseo-home/humanboss/tasks");
  });
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test --workspace=@getpaseo/humanboss -- src/config.test.ts`

Expected: FAIL，因为 workspace 和 `loadHumanBossConfig` 尚不存在。

- [ ] **Step 3: 创建 package 和配置实现**

`packages/humanboss/package.json` 使用：

```json
{
  "name": "@getpaseo/humanboss",
  "version": "0.3.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc -p tsconfig.json --incremental false",
    "typecheck": "tsgo --noEmit",
    "test": "vitest run"
  },
  "dependencies": {
    "@getpaseo/client": "0.3.0",
    "ws": "^8.20.0",
    "zod": "^4.4.3"
  },
  "devDependencies": {
    "@types/node": "^20.9.0",
    "@types/ws": "^8.5.8",
    "tsx": "^4.6.0",
    "typescript": "^5.2.2",
    "vitest": "^4.1.6"
  }
}
```

配置只接受 `127.0.0.1` 或 `localhost`；Plane token 只保存在内存。`index.ts` 此时只加载配置并输出一条不含凭据的启动日志。

- [ ] **Step 4: 登记 workspace 和开发命令**

在根 `package.json`：

- 向 `workspaces` 增加 `packages/humanboss`；
- 向 `scripts` 增加 `dev:humanboss`，值为 `npm run dev --workspace=@getpaseo/humanboss`。

不要改动其他脚本的顺序或内容。

- [ ] **Step 5: 验证并提交**

Run:

```bash
npm install --workspaces --include-workspace-root
npm run test --workspace=@getpaseo/humanboss -- src/config.test.ts
npm run typecheck --workspace=@getpaseo/humanboss
```

Expected: 配置测试 PASS，typecheck 退出码为 0。

Commit:

```bash
git add package.json package-lock.json packages/humanboss
git commit -m "feat(humanboss): scaffold local sidecar"
```

---

### Task 2: 建立最小领域模型和原子 JSON store

**Files:**

- Create: `packages/humanboss/src/domain.ts`
- Create: `packages/humanboss/src/domain.test.ts`
- Create: `packages/humanboss/src/store.ts`
- Create: `packages/humanboss/src/store.test.ts`

- [ ] **Step 1: 写 schema 和并发更新测试**

```ts
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createEmptyState, HumanBossStore } from "./store.js";

it("persists writer ownership without losing a concurrent policy update", async () => {
  const directory = await mkdtemp(join(tmpdir(), "humanboss-store-"));
  const store = new HumanBossStore(join(directory, "state.json"));

  await store.mutate((state) => {
    state.tasks.task_1 = {
      id: "task_1",
      planeProjectId: "project_1",
      planeWorkItemId: "work_item_1",
      startPolicy: { kind: "manual" },
      manualPaused: false,
      planningWorkspaceId: null,
      taskWorkspaceId: null,
      agentIds: [],
      activeWriterAgentId: null,
      autoMerge: false,
      artifactDirectory: join(directory, "tasks", "task_1"),
      integrationJobId: null,
      lastError: null,
      createdAt: "2026-08-09T00:00:00.000Z",
      updatedAt: "2026-08-09T00:00:00.000Z",
    };
  });
  await Promise.all([
    store.mutate((state) => {
      state.tasks.task_1.activeWriterAgentId = "agent_a";
    }),
    store.mutate((state) => {
      state.tasks.task_1.autoMerge = true;
    }),
  ]);

  const saved = await store.read();
  expect(saved.tasks.task_1.activeWriterAgentId).toBe("agent_a");
  expect(saved.tasks.task_1.autoMerge).toBe(true);
});
```

测试 helper 放在同一个测试文件，不新增共享测试框架。

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test --workspace=@getpaseo/humanboss -- src/domain.test.ts src/store.test.ts`

Expected: FAIL，因为 schema、factory 和 store 尚不存在。

- [ ] **Step 3: 实现固定领域类型**

在 `domain.ts` 定义第 2 节的类型，并增加：

```ts
export interface ProjectBinding {
  id: string;
  planeWorkspaceSlug: string;
  planeProjectId: string;
  paseoServerId: string;
  repoPath: string;
  mainBranch: string;
  planningWorkspaceId: string | null;
  integrationLockJobId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionBinding {
  agentId: string;
  taskId: string;
  workspaceId: string;
  purpose: SessionPurpose;
  createdAt: string;
  lastActivityAt: string;
}

export interface IntegrationJob {
  id: string;
  taskId: string;
  projectId: string;
  sourceBranch: string;
  sourceCommit: string;
  baseCommit: string;
  agentId: string | null;
  status: "queued" | "running" | "merged" | "failed";
  mergeCommit: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}
```

用 Zod 建立持久化 schema。根对象为 `{ version: 1, revision, planeCache, projects, tasks, sessions, integrationJobs }`。`planeCache` 只保存 Project/Work Item 摘要和 `fetchedAt`，不保存 token、HTTP headers 或完整 response。

- [ ] **Step 4: 实现原子 store**

`HumanBossStore.mutate()` 在进程内串行化更新，写入同目录临时文件后 `rename()`。读取不存在的文件时返回 `createEmptyState()`；schema 不合法时抛错，不静默清空。

公开接口固定为：

```ts
export class HumanBossStore {
  constructor(readonly path: string);
  read(): Promise<HumanBossState>;
  mutate(mutator: (draft: HumanBossState) => void | Promise<void>): Promise<HumanBossState>;
}
```

- [ ] **Step 5: 验证并提交**

Run:

```bash
npm run test --workspace=@getpaseo/humanboss -- src/domain.test.ts src/store.test.ts
npm run typecheck --workspace=@getpaseo/humanboss
```

Expected: 所有测试 PASS；并发 mutate 最终保留两个更新。

Commit:

```bash
git add packages/humanboss/src/domain.ts packages/humanboss/src/domain.test.ts packages/humanboss/src/store.ts packages/humanboss/src/store.test.ts
git commit -m "feat(humanboss): add task binding store"
```

---

### Task 3: 接入 Plane Project 和 Work Item

**Files:**

- Create: `packages/humanboss/src/plane/gateway.ts`
- Create: `packages/humanboss/src/plane/client.ts`
- Create: `packages/humanboss/src/plane/client.test.ts`
- Create: `packages/humanboss/src/plane/sync-service.ts`
- Create: `packages/humanboss/src/plane/sync-service.test.ts`

- [ ] **Step 1: 写 URL、认证和字段映射测试**

```ts
import { describe, expect, it, vi } from "vitest";
import { PlaneClient } from "./client.js";

it("creates a work item without leaking the token into the returned model", async () => {
  const fetchImpl = vi.fn(async () =>
    Response.json({ id: "wi_1", sequence_id: 14, name: "修复登录", state: { id: "state_1" } }),
  );
  const client = new PlaneClient({
    baseUrl: "http://plane.local",
    apiKey: "secret",
    workspaceSlug: "acme",
    fetchImpl,
  });

  const item = await client.createWorkItem("project_1", { name: "修复登录" });

  expect(fetchImpl).toHaveBeenCalledWith(
    "http://plane.local/api/v1/workspaces/acme/projects/project_1/work-items/",
    expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ "X-API-Key": "secret" }),
    }),
  );
  expect(item).toEqual({ id: "wi_1", sequenceId: 14, name: "修复登录", stateId: "state_1" });
  expect(JSON.stringify(item)).not.toContain("secret");
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test --workspace=@getpaseo/humanboss -- src/plane/client.test.ts`

Expected: FAIL，因为 `PlaneClient` 尚不存在。

- [ ] **Step 3: 定义 gateway，不把 Plane response 泄露到业务层**

```ts
export interface PlaneProjectSummary {
  id: string;
  name: string;
  identifier: string;
}

export interface PlaneWorkItemSummary {
  id: string;
  sequenceId: number;
  name: string;
  stateId: string | null;
  priority?: string;
  labelIds?: string[];
  updatedAt?: string;
}

export interface PlaneGateway {
  listProjects(): Promise<PlaneProjectSummary[]>;
  listWorkItems(projectId: string): Promise<PlaneWorkItemSummary[]>;
  getWorkItem(projectId: string, workItemId: string): Promise<PlaneWorkItemSummary>;
  createWorkItem(
    projectId: string,
    input: { name: string; descriptionHtml?: string },
  ): Promise<PlaneWorkItemSummary>;
  updateWorkItem(
    projectId: string,
    workItemId: string,
    input: { stateId?: string; name?: string },
  ): Promise<PlaneWorkItemSummary>;
  addComment(projectId: string, workItemId: string, bodyHtml: string): Promise<void>;
}
```

V1 不把 Plane Work Item relation 作为调度依赖。`afterTaskMerged.predecessorTaskId` 是 HumanBoss 执行策略，保存在 HumanBoss store。

- [ ] **Step 4: 实现 REST client 和缓存同步**

`PlaneClient`：

- 统一规范化 base URL；
- 每个请求设置 `X-API-Key` 和 `Content-Type: application/json`；
- 非 2xx 抛出 `PlaneRequestError`，只包含 status、method、path 和 Plane 返回的安全 message；
- 不把 request headers 或 token 写进 error；
- 支持 Plane 列表 response 为数组或 `{ results }` 的两种官方分页形状；
- `sync-service.ts` 只缓存 Project/Work Item 摘要供断线只读显示，不覆盖 TaskBinding。

- [ ] **Step 5: 增加不可用和分页测试**

覆盖：

- 401 不显示 token；
- `{ results, next_cursor }` 正确读取全部页；
- Plane 断线返回上次缓存并标记 `stale=true`；
- 创建和更新操作在断线时失败，不假装成功。

Run: `npm run test --workspace=@getpaseo/humanboss -- src/plane/client.test.ts src/plane/sync-service.test.ts`

Expected: 所有 Plane 测试 PASS。

- [ ] **Step 6: 提交**

```bash
git add packages/humanboss/src/plane
git commit -m "feat(humanboss): connect Plane work items"
```

---

### Task 4: 用现有 DaemonClient 适配 Paseo runtime

**Files:**

- Create: `packages/humanboss/src/paseo/gateway.ts`
- Create: `packages/humanboss/src/paseo/daemon-adapter.ts`
- Create: `packages/humanboss/src/paseo/daemon-adapter.test.ts`
- Create: `packages/humanboss/src/projects/project-binding-service.ts`
- Create: `packages/humanboss/src/projects/project-binding-service.test.ts`

- [ ] **Step 1: 写 Worktree 创建和取消确认测试**

```ts
import { expect, it, vi } from "vitest";
import { PaseoDaemonAdapter } from "./daemon-adapter.js";

it("does not report cancellation until the agent is no longer running", async () => {
  const driver = createFakeDaemonDriver({
    fetchAgentStates: ["running", "running", "idle"],
  });
  const adapter = new PaseoDaemonAdapter(driver);

  await adapter.cancelAndWait("agent_a");

  expect(driver.cancelAgent).toHaveBeenCalledWith("agent_a");
  expect(driver.fetchAgent).toHaveBeenCalledTimes(3);
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test --workspace=@getpaseo/humanboss -- src/paseo/daemon-adapter.test.ts`

Expected: FAIL，因为 adapter 尚不存在。

- [ ] **Step 3: 定义 HumanBoss 所需的窄 gateway**

```ts
export interface PaseoGateway {
  ensureProjectWorkspace(input: { repoPath: string; title: string }): Promise<string>;
  createWorktreeWorkspace(input: {
    repoPath: string;
    projectId?: string;
    title: string;
    branchName: string;
    baseBranch: string;
    worktreeSlug: string;
    firstPrompt?: string;
  }): Promise<{ workspaceId: string; cwd: string }>;
  createAgent(input: {
    provider: "codex";
    workspaceId: string;
    cwd: string;
    title: string;
    purpose: SessionPurpose;
    initialPrompt: string;
    modeId?: string;
    labels: Record<string, string>;
  }): Promise<string>;
  send(agentId: string, prompt: string): Promise<void>;
  cancelAndWait(agentId: string): Promise<void>;
  getAgent(agentId: string): Promise<{ id: string; status: string; requiresAttention: boolean }>;
  subscribe(listener: (event: PaseoRuntimeEvent) => void): () => void;
}
```

- [ ] **Step 4: 只在 adapter 内使用当前低层 API**

`@getpaseo/client` 的高层 `PaseoAgentHandle` 当前没有暴露 cancel，Worktree create 也需要低层 `workspace.create.request`。因此 `daemon-adapter.ts` 使用已导出的 `DaemonClient`，但这个依赖不能泄露到其他 HumanBoss 文件。

Worktree 请求固定为：

```ts
await driver.createWorkspace({
  title: input.title,
  firstAgentContext: input.firstPrompt ? { prompt: input.firstPrompt, attachments: [] } : undefined,
  source: {
    kind: "worktree",
    cwd: input.repoPath,
    projectId: input.projectId,
    action: "branch-off",
    refName: input.baseBranch,
    baseBranch: input.baseBranch,
    branchName: input.branchName,
    worktreeSlug: input.worktreeSlug,
  },
});
```

Agent labels使用：

```ts
{
  "humanboss.task-id": taskId,
  "humanboss.purpose": purpose
}
```

V1 每次 `createAgent` 都传 `provider: "codex"`。不要在 HumanBoss UI 暴露其他 Provider 选择器。

- [ ] **Step 5: 实现取消权威边界**

`cancelAndWait()`：

1. 调用 `DaemonClient.cancelAgent(agentId)`；
2. 订阅 `agent_update`；
3. 同时用有限次数 `fetchAgent` 对账，避免漏过事件；
4. 仅当 `lastStatus !== "running"` 时 resolve；
5. cancel RPC 失败或在 30 秒内没有权威终止状态时 reject；
6. reject 后不生成本地 canceled 状态。

- [ ] **Step 6: 写 Project 绑定测试**

```ts
it("binds one Plane project to a Paseo project workspace", async () => {
  const harness = createProjectBindingHarness();
  const binding = await harness.service.bind({
    planeProjectId: "project_1",
    paseoServerId: "server_1",
    repoPath: "/repos/app",
    mainBranch: "main",
  });

  expect(harness.paseo.ensureProjectWorkspace).toHaveBeenCalledWith({
    repoPath: "/repos/app",
    title: "App",
  });
  expect(binding).toMatchObject({
    planeProjectId: "project_1",
    repoPath: "/repos/app",
    mainBranch: "main",
  });
});
```

在测试文件中用 `vi.fn()` 实现 PlaneGateway、PaseoGateway 和内存 store harness。另测 Plane Project 不存在、repoPath 为空、mainBranch 为空、重复 bind 更新，以及有 active Task 时拒绝 unbind。

- [ ] **Step 7: 实现 ProjectBindingService**

```ts
export class ProjectBindingService {
  bind(input: {
    planeProjectId: string;
    paseoServerId: string;
    repoPath: string;
    mainBranch: string;
  }): Promise<ProjectBinding>;
  unbind(planeProjectId: string): Promise<void>;
}
```

`bind()` 先从 Plane cache 确认 Project，调用 `PaseoGateway.ensureProjectWorkspace()`，再原子保存 ProjectBinding。已有 active Task、Workspace 或 Integration Job 时拒绝 unbind。绑定只写 HumanBoss store，不修改 Plane。

- [ ] **Step 8: 验证并提交**

Run:

```bash
npm run build:client
npm run test --workspace=@getpaseo/humanboss -- src/paseo/daemon-adapter.test.ts
npm run test --workspace=@getpaseo/humanboss -- src/projects/project-binding-service.test.ts
npm run typecheck --workspace=@getpaseo/humanboss
```

Expected: adapter 和 Project binding 测试 PASS；HumanBoss 只从一个文件接触 `DaemonClient`。

Commit:

```bash
git add packages/humanboss/src/paseo packages/humanboss/src/projects
git commit -m "feat(humanboss): adapt Paseo runtime and bind projects"
```

---

### Task 5: 投影 PRD、Plan、Assumptions 和 review

**Files:**

- Create: `packages/humanboss/src/artifacts/plan-parser.ts`
- Create: `packages/humanboss/src/artifacts/plan-parser.test.ts`
- Create: `packages/humanboss/src/artifacts/response-artifacts.ts`
- Create: `packages/humanboss/src/artifacts/response-artifacts.test.ts`
- Create: `packages/humanboss/src/artifacts/artifact-service.ts`
- Create: `packages/humanboss/src/artifacts/artifact-service.test.ts`
- Create: `packages/humanboss/src/artifacts/artifact-watch-service.ts`
- Create: `packages/humanboss/src/artifacts/artifact-watch-service.test.ts`
- Create: `packages/humanboss/src/tasks/agent-rules.ts`
- Create: `packages/humanboss/src/tasks/phase.ts`
- Create: `packages/humanboss/src/tasks/phase.test.ts`

- [ ] **Step 1: 写嵌套 checklist 解析测试**

```ts
import { expect, it } from "vitest";
import { parsePlanChecklist } from "./plan-parser.js";

it("preserves plan order and nesting without inventing task records", () => {
  const result = parsePlanChecklist(`
- [x] 建立模型
- [ ] 接入 Plane
  - [x] 拉取项目
  - [ ] 同步任务
`);

  expect(result.completed).toBe(2);
  expect(result.total).toBe(4);
  expect(result.items[1].children[1]).toMatchObject({ text: "同步任务", checked: false });
});
```

- [ ] **Step 2: 写 planning response artifact 测试**

```ts
it("extracts complete HumanBoss artifact blocks and ignores partial blocks", () => {
  const response = `
<humanboss-artifact path="PRD.md"># PRD\n目标</humanboss-artifact>
<humanboss-artifact path="plan.md">- [ ] 实现</humanboss-artifact>
`;
  expect(extractResponseArtifacts(response)).toEqual([
    { path: "PRD.md", content: "# PRD\n目标" },
    { path: "plan.md", content: "- [ ] 实现" },
  ]);
});
```

- [ ] **Step 3: 运行测试并确认失败**

Run: `npm run test --workspace=@getpaseo/humanboss -- src/artifacts/plan-parser.test.ts src/artifacts/response-artifacts.test.ts src/tasks/phase.test.ts`

Expected: FAIL，因为 parser 和 phase projection 尚不存在。

- [ ] **Step 4: 实现 parser 和安全路径限制**

`artifact-service.ts` 只允许配置中的四个文件名，拒绝 `..`、绝对路径和符号链接逃逸。返回模型：

```ts
export interface ArtifactSnapshot {
  prd: TextArtifact | null;
  plan: TextArtifact | null;
  assumptions: TextArtifact | null;
  review: TextArtifact | null;
  checklist: PlanChecklist;
}
```

`plan-parser.ts` 只解析 `- [ ]`、`- [x]`、`* [ ]` 和对应缩进。缺少 Plan 时返回 `{ items: [], completed: 0, total: 0 }`，不抛异常。

- [ ] **Step 5: 实现 planning-only artifact 协议**

当 `afterTaskMerged` 尚无 task Worktree 时，Agent 规则要求完整文件使用以下块返回：

```text
<humanboss-artifact path="PRD.md">完整内容</humanboss-artifact>
<humanboss-artifact path="plan.md">完整内容</humanboss-artifact>
```

HumanBoss 从 Paseo timeline 中只接受完整闭合块，并写入 `$PASEO_HOME/humanboss/tasks/{taskId}/`。创建 task Worktree 后，`materializeToWorkspace()` 把这些文件写入 Worktree 根目录；如果目标文件已存在且内容不同，停止并返回冲突，不覆盖。

- [ ] **Step 6: 固定 Agent 行为规则**

`agent-rules.ts` 导出 `buildTaskAgentPrompt()`。提示必须包含：

- 复杂度由 Agent 判断；
- 高影响歧义先问；
- 简单任务可直接执行；
- 复杂任务维护 PRD 和 Plan；
- checklist 是进度来源；
- 老板暂停后不得自行恢复；
- 可检查时提供 `review.md`；
- planning-only 会话不改项目文件，只返回 artifact blocks。

不得在代码中判断“超过多少字就是复杂任务”。

- [ ] **Step 7: 实现 phase projection**

固定优先级：

1. `manualPaused` → `paused`；
2. 未解决的 cancellation/lock/error → `needs_boss` 或 `failed`；
3. Integration Job running/queued → `integrating`；
4. Integration Job merged 且 Git 验证通过 → `merged`；
5. `afterTaskMerged` 未满足 → `waiting_dependency`；
6. writer Agent running → `executing`；
7. Agent requires attention → `needs_boss`；
8. 有 review artifact 或执行 Agent 已结束且有代码变化 → `reviewable`；
9. 有 Plan → `planned`；
10. 其他 → `discussing`。

- [ ] **Step 8: 实现 artifact watcher**

`ArtifactWatchService` 为每个有 artifact directory 或 task Workspace 的 Task 监听目录：

- 使用 `fs.watch()` 和 100 ms debounce；
- 只对四个已配置文件名触发；
- rename 后重新读取并继续监听目录；
- 文件暂时不存在时返回缺失状态，不停止 watcher；
- stop 时关闭所有 watcher 和 timer；
- 每次内容快照变化只发布一个 `task_changed` 事件。

测试用临时目录写入 `plan.md`，确认一次修改只产生一次 snapshot 更新，删除后 checklist 归零。

- [ ] **Step 9: 验证并提交**

Run:

```bash
npm run test --workspace=@getpaseo/humanboss -- src/artifacts src/tasks/phase.test.ts
npm run typecheck --workspace=@getpaseo/humanboss
```

Expected: parser、artifact materialize、安全路径和 phase precedence 测试全部 PASS。

Commit:

```bash
git add packages/humanboss/src/artifacts packages/humanboss/src/tasks/agent-rules.ts packages/humanboss/src/tasks/phase.ts packages/humanboss/src/tasks/phase.test.ts
git commit -m "feat(humanboss): project task artifacts and phases"
```

---

### Task 6: 创建目标、讨论和开始执行

**Files:**

- Create: `packages/humanboss/src/tasks/goal-service.ts`
- Create: `packages/humanboss/src/tasks/goal-service.test.ts`

- [ ] **Step 1: 写 immediate 和 dependency 两条失败测试**

```ts
it("creates a worktree before the discussion agent for an immediate task", async () => {
  const harness = createGoalHarness();
  await harness.service.createGoal({
    projectId: "project_1",
    title: "新增搜索",
    startPolicy: { kind: "immediate" },
  });

  const worktreeCall = harness.paseo.createWorktreeWorkspace.mock.invocationCallOrder[0];
  const agentCall = harness.paseo.createAgent.mock.invocationCallOrder[0];
  expect(worktreeCall).toBeLessThan(agentCall);
});

it("uses the planning workspace and does not create a task worktree while blocked", async () => {
  const harness = createGoalHarness();
  await harness.service.createGoal({
    projectId: "project_1",
    title: "依赖新数据模型",
    startPolicy: { kind: "afterTaskMerged", predecessorTaskId: "task_a" },
  });

  expect(harness.paseo.createWorktreeWorkspace).not.toHaveBeenCalled();
  expect(harness.paseo.createAgent).toHaveBeenCalledWith(
    expect.objectContaining({ purpose: "discussion" }),
  );
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test --workspace=@getpaseo/humanboss -- src/tasks/goal-service.test.ts`

Expected: FAIL，因为 GoalService 尚不存在。

- [ ] **Step 3: 实现 createGoal**

公开接口：

```ts
export interface CreateGoalInput {
  projectId: string;
  title: string;
  description?: string;
  startPolicy: StartPolicy;
  autoMerge?: boolean;
}

export class GoalService {
  createGoal(input: CreateGoalInput): Promise<{ taskId: string; agentId: string }>;
  startExecution(taskId: string, agentId?: string): Promise<{ agentId: string }>;
}
```

`createGoal()` 顺序：

1. 验证 ProjectBinding 和 predecessorTaskId；未绑定 Project 直接拒绝；
2. 在 Plane 创建 Work Item；
3. 建立 TaskBinding；
4. immediate/manual 创建 task Worktree；
5. afterTaskMerged 复用 Project planning Workspace；
6. 创建 Codex Agent；
7. 写入 SessionBinding；
8. immediate/manual 的首个 Agent 取得 writer lease；planning-only Agent 不取得；
9. 任一步失败时记录安全错误，并保留可重试的 Plane Work Item 映射。

- [ ] **Step 4: 实现 startExecution**

- manual task：复用 task Workspace，向选中的 Agent 发送“按已确认 Plan 开始”；
- afterTaskMerged 未满足：拒绝并返回前置 Task ID；
- afterTaskMerged 已满足：由 Task 7 scheduler 创建 Worktree；
- `manualPaused=true`：拒绝；
- 已有 active writer：除非是同一个 Agent，否则拒绝；
- 没有可复用 Agent：创建 `purpose: "execution"` 的新 Agent。

- [ ] **Step 5: 验证并提交**

Run:

```bash
npm run test --workspace=@getpaseo/humanboss -- src/tasks/goal-service.test.ts
npm run typecheck --workspace=@getpaseo/humanboss
```

Expected: immediate、manual 和 blocked planning 三条路径 PASS。

Commit:

```bash
git add packages/humanboss/src/tasks/goal-service.ts packages/humanboss/src/tasks/goal-service.test.ts
git commit -m "feat(humanboss): start goals through Paseo"
```

---

### Task 7: 实现 `afterTaskMerged` scheduler

**Files:**

- Create: `packages/humanboss/src/integration/git-gateway.ts`
- Create: `packages/humanboss/src/integration/git-gateway.test.ts`
- Create: `packages/humanboss/src/tasks/scheduler.ts`
- Create: `packages/humanboss/src/tasks/scheduler.test.ts`

- [ ] **Step 1: 写依赖解锁测试**

```ts
it("creates the dependent worktree only after the predecessor merge commit is on main", async () => {
  const harness = createSchedulerHarness({
    predecessor: { phase: "merged", mergeCommit: "abc123" },
    isAncestor: true,
  });

  await harness.scheduler.reconcileTask("task_b");

  expect(harness.paseo.createWorktreeWorkspace).toHaveBeenCalledWith(
    expect.objectContaining({ baseBranch: "main" }),
  );
  expect(harness.paseo.createAgent).toHaveBeenCalledWith(
    expect.objectContaining({ purpose: "execution" }),
  );
});

it("does not unlock a manually paused task", async () => {
  const harness = createSchedulerHarness({ manualPaused: true, isAncestor: true });
  await harness.scheduler.reconcileTask("task_b");
  expect(harness.paseo.createWorktreeWorkspace).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test --workspace=@getpaseo/humanboss -- src/integration/git-gateway.test.ts src/tasks/scheduler.test.ts`

Expected: FAIL，因为 GitGateway 和 scheduler 尚不存在。

- [ ] **Step 3: 实现窄 Git gateway**

```ts
export interface GitGateway {
  getHead(repoPath: string, ref?: string): Promise<string>;
  getBranch(repoPath: string): Promise<string>;
  getStatusPorcelain(repoPath: string): Promise<string>;
  getDiffSummary(repoPath: string): Promise<string>;
  isAncestor(repoPath: string, ancestor: string, descendant: string): Promise<boolean>;
}
```

使用 `execFile("git", args, { cwd })`，不使用 shell string。错误保留 git exit code 和 stderr 的末尾 4 KB，不记录环境变量。

- [ ] **Step 4: 实现 reconcileTask**

固定检查顺序：

1. Task 存在且 policy 是 `afterTaskMerged`；
2. `manualPaused` 为 false；
3. task Workspace 尚不存在；
4. predecessor Integration Job 为 `merged` 且有 `mergeCommit`；
5. `git merge-base --is-ancestor <mergeCommit> <mainBranch>` 成功；
6. 从最新 main branch 创建 Worktree；
7. materialize planning artifacts；
8. 创建 execution Agent；
9. 原子写入 Workspace、Session 和 writer lease；
10. 给 Plane 写一条“dependency satisfied, execution started”评论，评论失败不回滚已启动 Agent。

重复调用必须幂等：已有 task Workspace 时不再创建第二个。

- [ ] **Step 5: 增加重启对账**

`scheduler.start()`：

- 启动时扫描全部 waiting Task；
- 收到 Integration Job merged 事件时重扫其 dependent Task；
- 每 60 秒低频对账，修复漏过的事件；
- 不限制一次可启动的 Task 数量；
- 同一 Task 使用 store mutate 防止重复启动。

- [ ] **Step 6: 验证并提交**

Run:

```bash
npm run test --workspace=@getpaseo/humanboss -- src/integration/git-gateway.test.ts src/tasks/scheduler.test.ts
npm run typecheck --workspace=@getpaseo/humanboss
```

Expected: 未合入、已合入、人工暂停、重复 reconcile 和 artifact 冲突测试全部 PASS。

Commit:

```bash
git add packages/humanboss/src/integration/git-gateway.ts packages/humanboss/src/integration/git-gateway.test.ts packages/humanboss/src/tasks/scheduler.ts packages/humanboss/src/tasks/scheduler.test.ts
git commit -m "feat(humanboss): schedule tasks after main merge"
```

---

### Task 8: 会话问询、暂停、恢复和 A→B 接管

**Files:**

- Create: `packages/humanboss/src/tasks/session-service.ts`
- Create: `packages/humanboss/src/tasks/session-service.test.ts`

- [ ] **Step 1: 写问询不打断 A 的测试**

```ts
it("creates an inquiry agent in the same workspace without changing the writer", async () => {
  const harness = createSessionHarness({ activeWriterAgentId: "agent_a" });
  const result = await harness.service.createInquiry("task_1", "解释当前布局");

  expect(result.agentId).toBe("agent_b");
  expect(harness.paseo.cancelAndWait).not.toHaveBeenCalled();
  expect((await harness.store.read()).tasks.task_1.activeWriterAgentId).toBe("agent_a");
});
```

- [ ] **Step 2: 写取消失败时不转移 lease 的测试**

```ts
it("keeps A as writer when Paseo cannot confirm cancellation", async () => {
  const harness = createSessionHarness({
    activeWriterAgentId: "agent_a",
    cancelError: new Error("provider did not acknowledge cancellation"),
  });

  await expect(
    harness.service.takeOver({
      taskId: "task_1",
      fromAgentId: "agent_a",
      toAgentId: "agent_b",
      prompt: "移动按钮",
    }),
  ).rejects.toThrow("provider did not acknowledge");

  expect((await harness.store.read()).tasks.task_1.activeWriterAgentId).toBe("agent_a");
  expect(harness.paseo.send).not.toHaveBeenCalledWith("agent_b", expect.anything());
});
```

- [ ] **Step 3: 运行测试并确认失败**

Run: `npm run test --workspace=@getpaseo/humanboss -- src/tasks/session-service.test.ts`

Expected: FAIL，因为 SessionService 尚不存在。

- [ ] **Step 4: 实现公开动作**

```ts
export class SessionService {
  createInquiry(taskId: string, prompt: string): Promise<{ agentId: string }>;
  pause(taskId: string): Promise<void>;
  resume(taskId: string, agentId?: string): Promise<void>;
  takeOver(input: {
    taskId: string;
    fromAgentId: string;
    toAgentId: string;
    prompt: string;
  }): Promise<void>;
}
```

### `createInquiry`

- 在 task Workspace 创建独立 Agent；
- initial prompt 包含任务文件路径和“只解释，不修改”；
- 不取消 writer；
- 不转移 lease；
- 保存 SessionBinding。

### `pause`

- 先设置 `manualPaused=true`，阻止 scheduler；
- 如果 writer 正在 running，调用 `cancelAndWait()`；
- 取消失败时保留 writer，并记录 `lastError`；
- 不归档 Agent。

### `resume`

- 选择显式 agentId，否则使用当前 writer；
- 清除 `manualPaused`；
- 向该 Agent 发送“重新读取 Plan 和 Git 状态后继续”；
- send 失败时恢复 `manualPaused=true`。

### `takeOver`

按 PRD 第 9.2 节顺序执行。Git 快照文本包含 branch、HEAD、porcelain status 和 diff summary，不嵌入完整 diff。writer lease 必须在 cancel 确认后用一次 store mutate 从 A 改为 B。

- [ ] **Step 5: 验证并提交**

Run:

```bash
npm run test --workspace=@getpaseo/humanboss -- src/tasks/session-service.test.ts
npm run typecheck --workspace=@getpaseo/humanboss
```

Expected: inquiry、pause、resume、成功接管、取消失败和并发接管冲突测试全部 PASS。

Commit:

```bash
git add packages/humanboss/src/tasks/session-service.ts packages/humanboss/src/tasks/session-service.test.ts
git commit -m "feat(humanboss): hand task writing between agents"
```

---

### Task 9: Integration Agent 和 Project merge queue

**Files:**

- Create: `packages/humanboss/src/integration/integration-service.ts`
- Create: `packages/humanboss/src/integration/integration-service.test.ts`

- [ ] **Step 1: 写 Project 串行锁测试**

```ts
it("starts one integration agent per project and keeps the second job queued", async () => {
  const harness = createIntegrationHarness();
  await harness.service.enqueue("task_a");
  await harness.service.enqueue("task_b");
  await harness.service.reconcileProject("project_1");

  expect(harness.paseo.createAgent).toHaveBeenCalledTimes(1);
  const state = await harness.store.read();
  expect(state.projects.project_1.integrationLockJobId).not.toBeNull();
  expect(
    Object.values(state.integrationJobs)
      .map((job) => job.status)
      .sort(),
  ).toEqual(["queued", "running"]);
});
```

- [ ] **Step 2: 写 dirty main 拒绝自动合入测试**

```ts
it("requires the boss when the main checkout is dirty", async () => {
  const harness = createIntegrationHarness({ mainStatus: " M package.json\n" });
  await harness.service.enqueue("task_a");
  await harness.service.reconcileProject("project_1");

  expect(harness.paseo.createAgent).not.toHaveBeenCalled();
  expect((await harness.store.read()).tasks.task_a.lastError).toContain("main checkout is dirty");
});
```

- [ ] **Step 3: 运行测试并确认失败**

Run: `npm run test --workspace=@getpaseo/humanboss -- src/integration/integration-service.test.ts`

Expected: FAIL，因为 IntegrationService 尚不存在。

- [ ] **Step 4: 实现 enqueue 和 merge lock**

`enqueue(taskId)` 只有在：

- Task `autoMerge=true`；
- task Workspace 和 source commit 存在；
- 没有未完成 Integration Job；
- writer Agent 已经停止；

时创建 queued job。

`reconcileProject(projectId)` 用 ProjectBinding 的 `integrationLockJobId` 串行选择最早 queued job。锁和 job running 状态在同一次 store mutate 中写入。

- [ ] **Step 5: 创建独立 Integration Agent**

Integration Agent 使用 Project 的 main directory Workspace，不使用执行 Agent 会话。提示包含：

- source branch 和 source commit；
- base commit 和 main branch；
- artifact 路径；
- 要求先确认 main clean；
- 合并 source branch；
- 处理代码级冲突；
- 运行 `review.md` 或项目可发现的直接验证；
- 不 push、不部署；
- 产品冲突或主线 dirty 时停止并解释。

Agent 结束后 HumanBoss 不相信文字声明，而是验证：

```bash
git -C <repo> status --porcelain
git -C <repo> merge-base --is-ancestor <sourceCommit> <mainBranch>
git -C <repo> rev-parse <mainBranch>
```

只有 status clean 且 ancestor 检查成功，job 才进入 `merged`，并记录 main HEAD 为 `mergeCommit`。

- [ ] **Step 6: 失败和下一队列处理**

- 验证成功：释放 Project lock，写 Plane comment，通知 scheduler；
- Agent failed 或 Git 验证失败：job `failed`、Task `lastError`、释放锁，不自动重试；
- 下一个 queued job 只能在锁释放后启动，并重新读取最新 main HEAD；
- sidecar 重启后 running job 先读取 Paseo Agent 状态再决定继续等待或失败。

- [ ] **Step 7: 验证并提交**

Run:

```bash
npm run test --workspace=@getpaseo/humanboss -- src/integration/integration-service.test.ts
npm run typecheck --workspace=@getpaseo/humanboss
```

Expected: FIFO、不同 Project 并行、同 Project 串行、dirty main、验证失败和重启对账测试全部 PASS。

Commit:

```bash
git add packages/humanboss/src/integration/integration-service.ts packages/humanboss/src/integration/integration-service.test.ts
git commit -m "feat(humanboss): integrate task branches with agents"
```

---

### Task 10: 提供 loopback HTTP + SSE API

**Files:**

- Create: `packages/humanboss/src/http/sse-hub.ts`
- Create: `packages/humanboss/src/http/routes.ts`
- Create: `packages/humanboss/src/http/server.ts`
- Create: `packages/humanboss/src/http/server.test.ts`
- Modify: `packages/humanboss/src/index.ts`

- [ ] **Step 1: 写 health、snapshot 和 hostile Host 测试**

```ts
it("rejects a non-loopback Host header", async () => {
  const server = await createHttpHarness();
  const response = await fetch(`${server.url}/api/v1/snapshot`, {
    headers: { Host: "attacker.example" },
  });
  expect(response.status).toBe(403);
});

it("rejects a browser origin outside the configured allowlist", async () => {
  const server = await createHttpHarness({ allowedOrigins: ["http://localhost:8081"] });
  const response = await fetch(`${server.url}/api/v1/snapshot`, {
    headers: { Origin: "https://attacker.example" },
  });
  expect(response.status).toBe(403);
});

it("returns one denormalized snapshot for the app", async () => {
  const server = await createHttpHarness({ taskId: "task_1" });
  const response = await fetch(`${server.url}/api/v1/snapshot`);
  expect(await response.json()).toMatchObject({
    projects: [{ id: "project_1" }],
    tasks: [{ id: "task_1", phase: "planned" }],
  });
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test --workspace=@getpaseo/humanboss -- src/http/server.test.ts`

Expected: FAIL，因为 HTTP server 尚不存在。

- [ ] **Step 3: 实现固定 API**

V1 路由：

```text
GET    /api/health
GET    /api/v1/snapshot
GET    /api/v1/events
POST   /api/v1/projects/:planeProjectId/bind
DELETE /api/v1/projects/:planeProjectId/binding
POST   /api/v1/goals
PATCH  /api/v1/tasks/:taskId/policy
POST   /api/v1/tasks/:taskId/start
POST   /api/v1/tasks/:taskId/pause
POST   /api/v1/tasks/:taskId/resume
POST   /api/v1/tasks/:taskId/inquiries
POST   /api/v1/tasks/:taskId/takeover
POST   /api/v1/tasks/:taskId/integrate
```

所有 JSON body 用 Zod 验证。只允许 `HUMANBOSS_ALLOWED_ORIGINS` 中的 browser Origin；本地 Web dev 默认允许 `http://localhost:8081` 和 `http://127.0.0.1:8081`，Electron 的 `null` Origin 必须显式配置。错误 response 固定为：

```ts
{
  error: {
    code: string;
    message: string;
  }
}
```

不返回 stack、token、Paseo password 或完整 Agent prompt。

`GET /api/v1/snapshot` 返回给 App 的 denormalized view 固定包含：

```ts
export interface HumanBossTaskView {
  id: string;
  planeProjectId: string;
  planeWorkItemId: string;
  title: string;
  phase: TaskPhase;
  startPolicy: StartPolicy;
  manualPaused: boolean;
  workspaceId: string | null;
  activeWriterAgentId: string | null;
  agentIds: string[];
  branch: string | null;
  head: string | null;
  checklist: PlanChecklist;
  artifacts: ArtifactSnapshot;
  autoMerge: boolean;
  needsBoss: boolean;
  updatedAt: string;
}
```

`workspaceId` 由 `taskWorkspaceId ?? planningWorkspaceId` 得到。App 不需要理解两种 Workspace 的持久化字段。

- [ ] **Step 4: 实现 SSE**

`/api/v1/events` 发送：

```text
event: snapshot
data: {"revision":12,...}

event: task_changed
data: {"taskId":"task_1","revision":13}
```

- 新客户端连接后立即收到 snapshot；
- 每 20 秒发送 comment heartbeat；
- store、Plane cache、Paseo event 和 artifact watcher 统一触发 revision；
- 断开的 response 从 hub 删除；
- 不保留无限 event history。

- [ ] **Step 5: 连接进程入口**

`index.ts` 顺序：加载 config → store read/schema validate → Plane sync → Paseo connect → startup reconciliation → HTTP listen → scheduler start。

任何启动错误打印安全摘要并以非 0 退出，不自动重启 Paseo daemon。

- [ ] **Step 6: 验证并提交**

Run:

```bash
npm run test --workspace=@getpaseo/humanboss -- src/http/server.test.ts
npm run typecheck --workspace=@getpaseo/humanboss
```

Expected: API action、SSE 首帧、断线清理、非法 body 和 Host 防护测试全部 PASS。

Commit:

```bash
git add packages/humanboss/src/http packages/humanboss/src/index.ts
git commit -m "feat(humanboss): expose local control API"
```

---

### Task 11: 增加方案 A 的 Paseo App 页面

**Files:**

- Create: `packages/app/src/app/h/[serverId]/humanboss.tsx`
- Create: `packages/app/src/humanboss/model.ts`
- Create: `packages/app/src/humanboss/api.ts`
- Create: `packages/app/src/humanboss/store.ts`
- Create: `packages/app/src/humanboss/humanboss-screen.tsx`
- Create: `packages/app/src/humanboss/humanboss-screen.test.tsx`
- Create: `packages/app/src/humanboss/components/project-tabs.tsx`
- Create: `packages/app/src/humanboss/components/project-binding-panel.tsx`
- Create: `packages/app/src/humanboss/components/task-table.tsx`
- Create: `packages/app/src/humanboss/components/task-detail.tsx`
- Create: `packages/app/src/humanboss/components/plan-checklist.tsx`
- Create: `packages/app/src/humanboss/components/task-actions.tsx`
- Modify: `packages/app/src/app/h/[serverId]/_layout.tsx`
- Modify: `packages/app/src/utils/host-routes.ts`
- Modify: `packages/app/src/utils/host-routes.test.ts`
- Modify: `packages/app/src/components/left-sidebar.tsx`

- [ ] **Step 1: 写 route builder 测试**

```ts
expect(buildHostHumanBossRoute("server one")).toBe("/h/server%20one/humanboss");
expect(buildHostHumanBossRoute("  ")).toBe("/");
```

- [ ] **Step 2: 写页面关键行为测试**

测试至少覆盖：

- Plane Project 渲染为顶部 tabs；
- 未绑定 Project 显示本地 repo path 和 main branch 绑定表单；
- 切换 Project 恢复该 Project 上次选中的 Task；
- Task 行显示 phase、Plan `2/4`、writer 和 branch；
- 点击 Task 后详情显示 checklist；
- 有 Workspace ID 时右侧渲染 `WorkspaceScreen`；
- 点击“新建问询”调用 inquiries API，不调用 pause；
- 点击“停止 A 并在此继续”发送 from/to Agent ID 和当前输入；
- native 环境不显示 sidebar 入口。

Run:

```bash
npm run test --workspace=@getpaseo/app -- src/utils/host-routes.test.ts src/humanboss/humanboss-screen.test.tsx
```

Expected: FAIL，因为 route 和页面尚不存在。

- [ ] **Step 3: 实现 App API store**

`api.ts` 只访问 `EXPO_PUBLIC_HUMANBOSS_URL`，默认 `http://127.0.0.1:6771`。`store.ts`：

- 首次 GET snapshot；
- Web/EventSource 连接 SSE；
- revision 增加时重新拉 snapshot；
- 连接失败显示“HumanBoss sidecar 未运行”，不影响 Paseo 其他页面；
- 不把 HumanBoss snapshot 写入 Paseo session store。

- [ ] **Step 4: 实现低保真方案 A 页面**

桌面/宽屏：左侧 58%，右侧 42%；左侧上半 Task table，下半 Task detail；右侧使用：

```tsx
<WorkspaceScreen serverId={serverId} workspaceId={selectedTask.workspaceId} isRouteFocused />
```

没有 Workspace 时，右侧显示当前 phase、原因和“开始讨论/等待前置任务”。不要复制 Paseo 消息列表或输入框。

未绑定 Project 时，左侧显示 `ProjectBindingPanel`：老板只输入本地 repo path 和 main branch，提交后调用 bind API；不要求填写运行、测试或预览命令。

页面只使用 Paseo 现有 design tokens、`StyleSheet.create` 和现有 button/table patterns。不要引入 UI 依赖。

- [ ] **Step 5: 实现最小 route 和 sidebar patch**

- `_layout.tsx` 增加 `<Stack.Screen name="humanboss" />`；
- `host-routes.ts` 增加 `buildHostHumanBossRoute(serverId)`；
- `left-sidebar.tsx` 在 Web/Electron header 区增加一个品牌名为 `HumanBoss` 的 row；
- mobile/native 不渲染该 row；
- 不改 workspace selection、startup restore 或 Host root redirect。

- [ ] **Step 6: 实现 Task actions**

动作只包含：

- 新目标；
- 开始；
- 暂停；
- 恢复；
- 新建问询；
- 停止当前 writer 并由选中的 Agent 接管；
- 设置 start policy；
- 切换 autoMerge；
- 打开 Plane；
- 复制 review command。

不增加“设为就绪”“提交预览”“请求决策”“执行台”等按钮。

- [ ] **Step 7: 验证并提交**

Run:

```bash
npm run test --workspace=@getpaseo/app -- src/utils/host-routes.test.ts src/humanboss/humanboss-screen.test.tsx
npm run typecheck --workspace=@getpaseo/app
npm run lint -- packages/app/src/app/h/'[serverId]'/humanboss.tsx packages/app/src/humanboss packages/app/src/app/h/'[serverId]'/_layout.tsx packages/app/src/utils/host-routes.ts packages/app/src/components/left-sidebar.tsx
```

Expected: 目标测试 PASS，App typecheck/lint 退出码为 0。

Commit:

```bash
git add packages/app/src/app/h/'[serverId]'/humanboss.tsx packages/app/src/app/h/'[serverId]'/_layout.tsx packages/app/src/humanboss packages/app/src/utils/host-routes.ts packages/app/src/utils/host-routes.test.ts packages/app/src/components/left-sidebar.tsx
git commit -m "feat(humanboss): add Paseo boss workspace"
```

---

### Task 12: 纵向验证、运行手册和上游改动审计

**Files:**

- Create: `packages/humanboss/src/humanboss-flow.e2e.test.ts`
- Create: `packages/app/e2e/browser/humanboss.spec.ts`
- Create: `docs/humanboss/V1_RUNBOOK.md`
- Modify: `docs/humanboss/README.md`

- [ ] **Step 1: 写 sidecar 纵向测试**

测试使用：

- fake Plane HTTP server；
- fake PaseoGateway；
- 临时 Git repo 和真实 `git` 命令；
- 真实 HumanBoss store、services、HTTP server 和 scheduler。

单个测试完成：创建 A → A worktree → reviewable → enqueue integration → merge commit 验证 → A merged → B worktree 创建 → B execution Agent 创建。

同时断言：B 在 A merged 前没有 Workspace；`manualPaused` 的 B 不自动启动。

- [ ] **Step 2: 写 App browser 测试**

Playwright route mock 提供 snapshot/SSE，验证：

- Project tabs 和 Task table 可见；
- 选中 Task 后 Plan checklist 可见；
- 右侧 Paseo panel 保持挂载；
- SSE 更新后 `2/4` 变为 `3/4`；
- takeover confirmation 发送正确 body；
- sidecar 断线显示局部错误，不导致页面闪空。

- [ ] **Step 3: 运行针对性测试**

Run:

```bash
npm run test --workspace=@getpaseo/humanboss -- src/humanboss-flow.e2e.test.ts
npm run test:e2e --workspace=@getpaseo/app -- e2e/browser/humanboss.spec.ts
```

Expected: 两个测试文件 PASS。不要运行仓库完整测试套件。

- [ ] **Step 4: 做一次人工本地验收**

使用 dev daemon 端口 6768，不重启主 Paseo daemon 6767：

```bash
npm run dev:server
npm run dev:humanboss
npm run dev:app
```

浏览器检查 PRD 第 18 节的 15 个场景，结果写入 `docs/humanboss/V1_RUNBOOK.md`，每项记录日期、命令、结果和仍未验证的限制。

- [ ] **Step 5: 审计上游改动范围**

Run:

```bash
git diff --name-only upstream/main...HEAD
git diff --stat upstream/main...HEAD
```

如果尚未配置 upstream，则用实现开始前记录的 Paseo base commit 替代 `upstream/main`。

审计要求：除第 0.3 节允许的上游文件和文档索引外，不得出现 Paseo 核心修改。

- [ ] **Step 6: 运行最终针对性验证**

Run:

```bash
npm run build:client
npm run typecheck --workspace=@getpaseo/humanboss
npm run typecheck --workspace=@getpaseo/app
npm run lint -- packages/humanboss packages/app/src/humanboss packages/app/src/app/h/'[serverId]'/humanboss.tsx packages/app/src/app/h/'[serverId]'/_layout.tsx packages/app/src/utils/host-routes.ts packages/app/src/components/left-sidebar.tsx
npm run format:files -- package.json package-lock.json packages/humanboss packages/app/src/humanboss packages/app/src/app/h/'[serverId]'/humanboss.tsx packages/app/src/app/h/'[serverId]'/_layout.tsx packages/app/src/utils/host-routes.ts packages/app/src/utils/host-routes.test.ts packages/app/src/components/left-sidebar.tsx docs/humanboss
npm run format:check:files -- package.json package-lock.json packages/humanboss packages/app/src/humanboss packages/app/src/app/h/'[serverId]'/humanboss.tsx packages/app/src/app/h/'[serverId]'/_layout.tsx packages/app/src/utils/host-routes.ts packages/app/src/utils/host-routes.test.ts packages/app/src/components/left-sidebar.tsx docs/humanboss
git diff --check
```

Expected: 所有命令退出码为 0；没有格式错误或 whitespace error。

- [ ] **Step 7: 更新 README 并提交**

README 增加：

- 环境变量；
- 三个 dev 命令；
- Plane 和 Paseo 的启动前提；
- V1 local-only 限制；
- 如何识别 sidecar 未运行；
- 如何查看允许的上游 patch 清单。

Commit:

```bash
git add packages/humanboss/src/humanboss-flow.e2e.test.ts packages/app/e2e/browser/humanboss.spec.ts docs/humanboss
git commit -m "test(humanboss): verify the v1 control loop"
```

---

## 3. V1 完成定义

以下条件必须同时满足：

- PRD 第 18 节的 15 个场景有自动或人工证据；
- HumanBoss sidecar 不需要 Paseo protocol 改动；
- Plane token 未出现在 state、日志、snapshot、测试快照或 Agent prompt；
- A→B 接管只有在 Paseo 确认 A 停止后发生；
- `afterTaskMerged` 使用 Git ancestor 验证，不使用 Agent 自报或 Plan 全勾选；
- Project merge lock 能在 sidecar 重启后对账；
- HumanBoss 页面断线不会让 Paseo App 白屏；
- 没有运行仓库完整测试套件；
- 每个实现 Task 有独立 commit；
- 最终 diff 没有未说明的 Paseo 核心修改。

## 4. 已知风险

### 4.1 `@getpaseo/client` 高层 API seam 不完整

V1 把 `DaemonClient` 使用限制在 `paseo/daemon-adapter.ts`。Paseo 后续把 cancel 和 Worktree create 加入高层 SDK 时，只替换这个文件。

### 4.2 planning Workspace 不是强文件系统沙箱

V1 依赖 Codex non-writing mode、HumanBoss rules 和 artifact block。若 Provider 不能保证只读，UI 必须标为限制，不能把该模式推广到不受控 Agent。

### 4.3 Plane API 版本差异

所有 URL 和 response 兼容集中在 `plane/client.ts`。Plane relation 不作为 V1 调度依赖；启动策略继续由 HumanBoss 本地存储负责。

### 4.4 Integration Agent 修改主线

V1 在本地主线 Workspace 执行 AI 集成，因此必须持有 Project lock、验证 main clean，并禁止 push/deploy。需要更强隔离时再改为 forge Pull Request 流程。

### 4.5 上游 App 冲突

`left-sidebar.tsx` 是最可能发生冲突的文件。HumanBoss 入口 patch 保持为一个独立 row；如果 Paseo 后续提供 extension/nav registry，应优先迁移并删除这个 patch。
