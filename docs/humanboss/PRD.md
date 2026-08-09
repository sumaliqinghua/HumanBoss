# HumanBoss 产品需求文档

> 版本：1.2（Paseo 原生层级 / 方案 B）<br>
> 状态：架构方向已确认，等待老板复核书面规格<br>
> 更新日期：2026-08-09<br>
> 原型基线：`c4252c19e`，仅作为 Plane 集成技术原型保留，不作为 V1 产品基线

## 1. 一句话定义

HumanBoss 是 Paseo 的任务控制层。它不重新管理 Project、Workspace、Agent 或对话，只增加 Paseo 当前缺少的 Task、依赖、Plan 进度、老板待办、自动调度以及表格/Gantt 组合视图。

## 2. 已确认方向

| 决策                                                    | 状态   | 产品影响                                                         |
| ------------------------------------------------------- | ------ | ---------------------------------------------------------------- |
| 采用方案 B：Task 是薄调度记录，Workspace 是实际执行环境 | 已确认 | Task 可以在 Workspace 创建前存在，但执行时复用 Paseo Workspace   |
| Project 直接使用 Paseo Project Registry                 | 已确认 | HumanBoss 不再创建、复制或绑定第二套 Project                     |
| Workspace、Worktree、Agent session 和对话直接使用 Paseo | 已确认 | HumanBoss 只保存 ID 关联和 Paseo 没有的任务策略                  |
| Tasks 是独立全宽控制中心                                | 已确认 | 不在 Tasks 页面右侧重复嵌入 `WorkspaceScreen`                    |
| 点击 Task 跳转到现有 Paseo Workspace/Agent 页面         | 已确认 | 对话、终端、文件和浏览器继续使用 Paseo 原页面                    |
| 不限制 Provider                                         | 已确认 | 复用 Paseo 的 Provider、Model、Mode 和 Feature 控件              |
| 优先使用 Paseo 现有能力并保持少量改动                   | 已确认 | 不修改 Provider、AgentManager、Workspace persistence 和 protocol |
| Plane 只作为界面参考和未来可选 Connector                | 已确认 | V1 不部署 Plane，也不要求 Plane Token                            |
| 普通 Task 默认使用独立 Worktree                         | 已确认 | 不同 Task 默认隔离代码环境                                       |
| 默认不自动合入主线                                      | 已确认 | Task 完成后先由老板验收                                          |
| 前置任务完成表示已经成功合入目标主线                    | 已确认 | 后置 Task 此时才创建 Worktree 并执行                             |
| 同一 Task 任一时刻只有一个写入 Agent                    | 已确认 | 问询 Agent 默认只读，接管后才能修改                              |
| 工作流深度由 Agent 的 skill/rules 判断                  | 已确认 | HumanBoss 不增加固定 PRD/Plan 审批引擎                           |

## 3. 为什么 Workspace 看起来像 Task，但不能完全等同

Paseo 当前层级为：

```text
Project：一个长期项目根
└── Workspace：一个具体 cwd / checkout / Worktree
    ├── Agent session A：一段独立对话
    ├── Agent session B：另一段独立对话
    ├── Terminal
    └── Files / Browser
```

在普通编码任务中，一个 Workspace 往往对应一个 Task，所以两者看起来相同。但仍有四个差异：

1. Paseo 的本地主分支 Workspace、临时终端 Workspace 不一定是 HumanBoss Task；
2. `afterTaskMerged` Task 在等待依赖时必须可见，但此时按已确认规则不能创建 Worktree Workspace；
3. 同一 Task 可以在一个 Workspace 中拥有多个 Agent session；
4. Task 可以先讨论和规划，之后才获得正式执行 Workspace。

因此 V1 使用以下关系：

```text
Paseo Project
├── HumanBoss Task A
│   ├── executionWorkspaceId → Paseo Worktree Workspace
│   ├── activeWriterAgentId → 当前执行会话
│   └── agentIds → 执行、问询和历史会话
└── HumanBoss Task B
    ├── executionWorkspaceId = null（等待依赖）
    └── planningAgentId → 可选的规划会话
```

Workspace 是 Task 的执行载体，不是 Task 本身的唯一身份。

## 4. 产品要解决的问题

### 4.1 多项目、多任务切换

老板在 Paseo 中已经能打开 Project、Workspace 和 Agent，但缺少跨 Project 的任务总览：哪些正在执行、哪些等待依赖、哪些需要老板、哪些已经有成品可验收。

### 4.2 Agent 执行时间长，方向需要中途校正

HumanBoss 必须把 `plan.md`、当前阶段和验收方式投影到 Task，而不是只显示 Agent 是否运行。老板可以先去处理其他任务，回来后快速恢复上下文。

### 4.3 Workspace 解决代码隔离，不解决任务调度

Paseo 可以创建 Worktree，但不知道 Task B 应等待 Task A 合入，也不知道哪个 Agent 当前拥有修改权。HumanBoss 只补这一层调度语义。

### 4.4 多会话需要明确执行权

同一 Workspace 中可以存在多个 Agent session。老板可以在 B 中问询而不停止 A；如果决定让 B 修改，则先停止 A，再把写入权转移给 B。

## 5. 复用 Paseo 与 HumanBoss 新增能力

### 5.1 完全复用 Paseo

| 能力                           | Paseo 事实来源            | HumanBoss 行为               |
| ------------------------------ | ------------------------- | ---------------------------- |
| Project                        | Project Registry          | 读取并筛选，不复制           |
| Project 路径和名称             | Project Registry          | 直接显示                     |
| Workspace / Worktree           | Workspace Registry        | 请求创建并保存 `workspaceId` |
| 分支、cwd、Git 状态            | Workspace / Git runtime   | 读取并用于状态和集成保护     |
| Provider、Model、Mode、Feature | Paseo Provider UI/runtime | 复用现有控件和启动配置       |
| Agent session                  | Paseo Agent runtime       | 保存关联 ID，不复制对话      |
| 对话、权限、文件、终端、浏览器 | Paseo Workspace 页面      | 点击 Task 后跳转使用         |
| Workspace scripts 和服务       | Paseo Workspace           | Task 验收时直接使用          |

### 5.2 HumanBoss 只新增

- Task 薄记录；
- Task 与 Paseo Project、Workspace、Agent 的关联；
- `plan.md` checklist 进度；
- Task 依赖和启动策略；
- 当前写入 Agent；
- 人工暂停和恢复；
- 待老板原因；
- 可选自动集成；
- 多维表格、Gantt 和待我处理视图；
- Workspace 页面上的轻量 Task 状态入口。

## 6. 数据归属

| 数据                                     | 唯一事实来源    | HumanBoss 是否保存                              |
| ---------------------------------------- | --------------- | ----------------------------------------------- |
| Project ID、名称、路径、类型             | Paseo           | 否，只保存引用                                  |
| Workspace ID、cwd、Worktree、分支        | Paseo           | 只保存关联 ID                                   |
| Provider、Model、Mode                    | Paseo Agent     | Task 可保存自动启动所需配置快照，不重新定义选项 |
| Agent 对话和运行状态                     | Paseo           | 只保存 Agent ID 关联                            |
| Task 标题、描述、优先级、标签            | HumanBoss       | 是                                              |
| Task 起止日期和依赖                      | HumanBoss       | 是                                              |
| 启动策略、人工暂停、写入 Agent、自动集成 | HumanBoss       | 是                                              |
| PRD、Plan、Assumptions、Review           | Task 文件       | 只解析和投影                                    |
| 代码、HEAD、dirty 状态                   | Git / Workspace | 否                                              |

HumanBoss 不复制 Paseo snapshot，也不尝试在本地重建 Project、Workspace 或 Agent 状态。

## 7. 核心对象

### 7.1 TaskRecord

V1 的 TaskRecord 是独立于 Workspace 的薄记录：

```ts
interface TaskRecord {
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
```

TaskRecord 不保存 repoPath、Project 名称、Workspace cwd、分支或 Agent 对话。

`AgentLaunchConfigSnapshot` 是从 Paseo 创建界面取得的 Provider、Model、Mode、thinking 和 feature 配置快照。HumanBoss 只保存并原样交回 Paseo，用于失败重试或依赖解除后的自动启动，不解释 Provider-specific 字段。

### 7.2 StartPolicy

```ts
type StartPolicy =
  | { kind: "immediate" }
  | { kind: "manual" }
  | { kind: "afterTaskMerged"; predecessorTaskId: string };
```

### 7.3 ProjectTaskPolicy

只有 Paseo Project 缺失且 HumanBoss 调度真正需要的字段才进入 ProjectTaskPolicy：

```ts
interface ProjectTaskPolicy {
  projectId: string;
  targetBranch: string;
  integrationLockJobId: string | null;
}
```

不保存 Project 名称、路径或图标。

### 7.4 Session 关系

Agent session 就是用户理解的独立会话。Task 可以关联多个 Agent：

- `planningAgentId`：Worktree 创建前的可选讨论/规划会话；
- `activeWriterAgentId`：当前唯一允许继续修改的会话；
- 其他 `agentIds`：问询或历史会话。

Agent 的 Provider、Model、Workspace 和 timeline 仍以 Paseo 为准。

## 8. Task 阶段

HumanBoss 根据 Task 策略、Paseo Agent/Workspace、Git 和 Task 文件投影阶段：

| 阶段                 | 老板看到的含义                         |
| -------------------- | -------------------------------------- |
| `discussing`         | 正在讨论目标，还没有稳定 Plan          |
| `planned`            | 已有 Plan，等待老板或启动条件          |
| `waiting_dependency` | 前置 Task 尚未合入目标主线             |
| `paused`             | 老板手动暂停，自动事件不能覆盖         |
| `executing`          | 当前写入 Agent 正在执行                |
| `needs_boss`         | 需要产品判断、权限、冲突处理或恢复操作 |
| `reviewable`         | 已有可运行或可审阅结果                 |
| `integrating`        | Integration Agent 等待或正在合入       |
| `merged`             | Task 对应 commit 已确认进入目标主线    |
| `failed`             | 执行或集成失败且无法自动继续           |

这些阶段是投影，不是要求老板逐个点击的审批门。

## 9. Tasks 全宽控制中心

### 9.1 入口和导航

- Paseo 左侧现有 Project/Workspace 结构保持不变；
- 新增顶层 `Tasks` 入口；
- Tasks 页面全宽显示任务视图，不嵌入 `WorkspaceScreen`；
- 点击已有执行 Workspace 的 Task，跳转到 Paseo 现有 Workspace 页面；
- 如果 Task 有当前执行 Agent，则同时打开对应 Agent tab；
- 等待依赖、尚无 Workspace 的 Task 打开轻量 Task 详情和规划会话入口。

### 9.2 表格视图

默认列：

- Task；
- Project；
- 阶段；
- Plan 完成数；
- 依赖；
- 当前写入 Agent；
- Workspace / 分支；
- Provider；
- 优先级；
- 计划起止时间；
- 最近更新时间；
- 待老板标识。

V1 支持：

- 排序；
- 多条件筛选；
- 按 Project、阶段、优先级分组；
- 列显示/隐藏；
- `全部`、`待我处理`、`运行中`、`等待依赖` 保存视图；
- 行内修改 HumanBoss 自有字段；
- Paseo 和 Git 字段只读，点击后跳转到事实来源。

### 9.3 Gantt 视图

Gantt 使用 `plannedStart`、`plannedEnd` 和 Task 依赖生成：

- Project 分组；
- Task 时间条；
- 前置依赖线；
- 当前阶段和延期标识；
- 点击任务打开 Paseo Workspace 或 Task 详情；
- 调整日期只修改 HumanBoss 的计划字段，不修改 Workspace 或 Agent。

V1 的 Gantt 用于直观查看和调整任务计划，不做工时、资源容量和关键路径计算。

### 9.4 UI 实现边界

优先复用 Paseo 的主题、按钮、筛选、弹层、导航和状态组件。表格/Gantt 如果现有组件不足，可以在 Web/Electron 路由内引入隔离的开源 UI 组件，但不得部署另一套后端或建立第二个事实源。

具体组件在首次交互原型阶段确认；引入新依赖前单独说明用途、版本、替代方案和影响。

## 10. 创建 Task

### 10.1 普通 Task

```text
Tasks → 新任务
→ 选择现有 Paseo Project
→ 输入自然语言目标
→ 复用 Paseo 的 Isolation / Branch / Provider / Model / Mode 控件
→ HumanBoss 创建 TaskRecord
→ Paseo 创建 Workspace / Worktree
→ Paseo 创建第一个 Agent session
→ HumanBoss 保存关联
→ 跳转到现有 Workspace / Agent 页面
```

HumanBoss 不实现新的 Project 添加页面、Provider 选择器或聊天输入框。

### 10.2 工作流深度

Agent 的初始规则要求：

- 高影响歧义先询问；
- 复杂任务先讨论，维护 PRD 和 Plan；
- 简单且可逆的任务简短说明后继续或直接执行；
- 维护 `plan.md` checklist；
- 到达可检查阶段时更新 `review.md`；
- 老板暂停后不自行恢复。

HumanBoss 不根据标题长度或表单字段自行判断复杂度。

### 10.3 等待依赖的 Task

`afterTaskMerged` Task 创建时：

1. 先保存 TaskRecord，`executionWorkspaceId=null`；
2. 可以在老板选择的现有 Project Workspace 中启动 plan-mode 规划 Agent；
3. 不创建执行 Worktree，也不设置 `activeWriterAgentId`；规划 Agent 使用 Paseo plan mode 和任务规则，要求不修改代码；
4. 前置 Task 成功进入目标主线后，从最新主线创建 Worktree Workspace；
5. 使用创建 Task 时选择并保存的 Paseo 启动配置创建执行 Agent；
6. 更新 `executionWorkspaceId` 和 `activeWriterAgentId`。

如果老板手动暂停，依赖满足也不能自动启动。

Paseo plan mode 不是文件系统硬沙箱。HumanBoss 必须明确显示这一限制，并监测规划 Workspace 的 Git 变化；如果规划 Agent 产生代码修改，Task 进入 `needs_boss`，不能自动把这些修改带入后续执行 Worktree。

## 11. 多会话、问询和接管

### 11.1 只问问题

Task 的执行 Agent A 运行时，老板可以在同一 Workspace 新建 Agent session B。B 读取代码、Git、PRD 和 Plan 后回答，不停止 A，也不获得写入权。

### 11.2 让 B 修改

```text
老板在 B 中确认需要调整
→ 请求 Paseo 停止 A 当前回合
→ 等待 A 确认不再写入
→ 原子转移 activeWriterAgentId
→ 把老板修改要求和恢复提示发送给 B
→ B 在自己的 Agent tab 中继续
→ A 保留为历史会话
```

停止失败时不得转移写入权。

### 11.3 暂停和恢复

暂停设置 `manualPaused=true` 并停止当前 Agent 回合。恢复时清除人工暂停，并要求选中的 Agent 重新读取 PRD、Plan、Assumptions 和实际 Git 状态。

## 12. Plan、Review 和老板判断

HumanBoss 读取 Task Worktree 或 artifact 目录中的：

- `PRD.md`；
- `plan.md`；
- `assumptions.md`；
- `review.md`。

`plan.md` checkbox 仍由文件决定，HumanBoss 不创建平行 Subtask 数据库。

Agent 到达可验收阶段时必须在 `review.md` 和会话中提供：

- Workspace 工作目录；
- 运行或测试命令；
- 可访问 URL；
- 建议检查的问题；
- 已知限制；
- 希望老板决定的事项。

## 13. 自动集成与依赖解锁

- Task 默认停在 `reviewable`；
- 只有显式开启 `autoMerge` 才创建独立 Integration Agent；
- Integration Agent 复用 Paseo 支持的 Provider，不硬编码 Codex；
- 同一 Project 的 Integration Job 使用单一 lock 串行执行；
- 主线不干净、验证失败或有产品冲突时进入 `needs_boss`；
- 只有 Git 验证 commit 已进入目标主线后才标记 `merged`；
- HumanBoss 不 push、不部署。

## 14. 本地架构和上游同步边界

V1 继续使用隔离的 `packages/humanboss/` 本地控制层，保存 TaskRecord、策略和调度状态，并通过 Paseo client 读取/控制现有实体。

App 只新增：

- Tasks route；
- Tasks 全宽控制中心；
- 现有 Workspace 页面上的轻量 Task 状态入口；
- 从 Task 跳转 Workspace/Agent 的路由连接。

禁止为了 HumanBoss 修改：

- Paseo Project Registry；
- Workspace persistence；
- Agent Provider；
- AgentManager；
- `packages/protocol`；
- 现有聊天、终端、文件和浏览器实现。

以后需要移动端或 relay 访问 Task 时，再单独设计 capability-gated protocol；V1 不提前修改核心协议。

## 15. 失败和恢复

| 失败                       | HumanBoss 行为                                       |
| -------------------------- | ---------------------------------------------------- |
| Task 引用的 Project 已归档 | 显示失效 Project，不自动改绑                         |
| Workspace 创建失败         | 保留 TaskRecord 和错误，允许重试                     |
| Agent 创建失败             | 保留 Workspace/Task，允许从 Paseo 页面重新创建 Agent |
| Workspace 被归档           | Task 保留，显示 Workspace 已归档并提供重建入口       |
| Agent 被归档               | 历史关联保留，当前写入权清空                         |
| Paseo 断线                 | 保留 Task 表格缓存，禁用运行时动作                   |
| `plan.md` 缺失或解析失败   | 显示明确状态，不伪造进度                             |
| 旧 Plane 原型 state        | 不自动迁移或删除，显示路径并由老板决定清理           |

## 16. Walking Skeleton

第一阶段只证明：

```text
读取现有 Paseo Project
→ 在 Tasks 全宽页面创建 Task
→ 复用 Paseo 创建 Worktree Workspace 和任意已支持 Provider 的 Agent
→ Task 行显示真实 Workspace/Agent 状态
→ 点击 Task 跳转到现有 Workspace 和 Agent tab
```

Walking Skeleton 必须满足：

- [ ] 不部署 Plane，不设置 `PLANE_*`；
- [ ] 不创建第二套 Project；
- [ ] Tasks 页面读取 Paseo 现有 Project；
- [ ] 创建 Task 时复用 Paseo 的 Provider/Model/Mode/Isolation 选择；
- [ ] 使用至少一个当前可用 Provider 创建真实 Agent；
- [ ] Task 保存 Paseo Project、Workspace 和 Agent ID；
- [ ] Task 行显示真实阶段和运行状态；
- [ ] 点击 Task 跳转到现有 Workspace/Agent 页面；
- [ ] Tasks 页面不嵌入第二套聊天 UI；
- [ ] sidecar/App 重启后 Task 关联仍存在；
- [ ] 老板亲自完成一次最短路径并确认方向。

老板在这一阶段只判断：

1. Tasks 全宽控制中心是否容易理解；
2. 新建 Task 是否像 Paseo 原生功能，而不是第二套系统；
3. 表格中哪些字段最有用；
4. 点击跳转到 Workspace/Agent 是否自然；
5. 是否进入 Plan、问询接管和依赖调度的后续实现。

## 17. MVP 和 V1 验收

### 17.1 MVP

- [ ] 多维表格支持排序、筛选、分组和保存视图；
- [ ] Gantt 显示日期和 Task 依赖；
- [ ] `plan.md` checklist 实时投影；
- [ ] `review.md` 提供可直接体验的验收信息；
- [ ] 暂停、恢复、问询和 A→B 接管可用；
- [ ] 老板能管理至少两个真实 Task，并明显减少上下文恢复时间。

### 17.2 V1

- [ ] 普通 Task 默认使用独立 Worktree；
- [ ] `afterTaskMerged` 在前置 Task 合入前没有执行 Workspace；
- [ ] 默认不合入，显式 `autoMerge` 才启动 Integration Agent；
- [ ] Provider 不被 HumanBoss 限制；
- [ ] 同一 Project 的 Integration Job 串行；
- [ ] 重启恢复 Task、依赖、写入权和 Integration lock；
- [ ] 相关测试、类型检查、Lint、构建和真实冒烟通过；
- [ ] 不存在未披露的外部运行依赖；
- [ ] 老板完成最终验收并接受剩余限制。

## 18. 非目标

V1 不实现：

- 第二套 Project、Workspace 或 Agent 管理；
- 第二套聊天、终端、文件或浏览器；
- Plane、APITable、Teable 或 OpenProject 后端；
- 固定 PRD/Plan 审批状态机；
- 独立 Review Packet 对象；
- 把每个 checklist 项映射为 Task；
- 多用户和云端权限系统；
- 复杂资源容量、工时和关键路径计算；
- 自动合并所有任务；
- Provider-specific 业务逻辑；
- 旧 Plane 原型 state 兼容层。

## 19. 待交互原型验证

以下不影响方案 B 架构，但必须在正式实现前通过原型或 Walking Skeleton 判断：

- 多维表格的默认列密度；
- 表格与 Gantt 的切换位置；
- 行内编辑和详情弹层的边界；
- Workspace 页 Task 状态入口的位置；
- 等待依赖且没有 Workspace 时的 Task 详情；
- 是否引入隔离的 Web/Electron 表格或 Gantt 开源组件。
