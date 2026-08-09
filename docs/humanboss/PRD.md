# HumanBoss 产品需求文档

> 版本：1.0（V1 需求基线）<br>
> 状态：已确认，等待实现<br>
> 更新日期：2026-08-09

## 1. 产品定位

HumanBoss 是 Paseo 之上的“老板工作台”。老板以 Project 和 Work Item 管理目标，外部 Agent 继续通过 Paseo 完成讨论、规划、编码、验证和集成。

HumanBoss 解决的是多项目、多任务和多会话的认知切换问题：老板不需要一直盯着 Agent，也不需要在回来时重新阅读整段聊天；打开项目后即可看到任务进度、当前会话、Worktree、等待原因和可以继续操作的位置。

HumanBoss 保持薄层：

- 不重新实现 Agent runtime；
- 不重新实现聊天、终端、文件浏览器和 Worktree；
- 不把复杂任务强制塞进一套固定审批流程；
- 不把 `plan.md` checklist 复制成另一套独立子任务数据库；
- 不要求老板预先填写 Agent 应该生成的 PRD、执行计划、验收标准或运行命令。

## 2. 要解决的问题

### 2.1 复杂任务执行偏差

复杂任务通常经过讨论、PRD、方案和计划后才执行，但很多产品细节只能在看到运行结果时判断。如果等 Agent 完全完成才检查，偏差已经积累；如果一直等待，又浪费人的并行处理能力。

### 2.2 多任务切换成本

人在等待 Agent 时会启动其他任务。回来后需要恢复“目标是什么、做到哪一步、为什么这样实现、下一步该检查什么”，反复切换后只能退化为串行工作。

### 2.3 会话和代码状态不是一回事

同一 Paseo Agent 保留自己的会话上下文。不同 Agent 不共享聊天上下文，但可以在同一 Workspace 中看到相同文件和 Git 状态。老板需要在保留这个边界的同时，从一个会话停止执行并让另一个已经理解问题的会话接管。

### 2.4 并行和依赖需要明确语义

不同任务默认使用不同 Worktree 并行执行；有依赖的任务必须等待前置任务成功合入主线后，再从最新主线创建 Worktree。仅“Agent 声称完成”不能解除依赖。

### 2.5 进度需要来自真实计划

老板关心的是 `plan.md` 中哪些步骤已经勾选、哪些尚未完成、当前 Agent 在做什么以及是否需要判断，而不是控制器自己推测的百分比。

## 3. 产品目标

### 3.1 V1 目标

- 在同一个页面切换多个 Plane Project，并查看每个项目的 Work Item。
- 将每个 Work Item 关联到 Paseo Workspace、多个 Agent 会话和一个当前 Worktree。
- 把 `plan.md` checklist 直接投影为任务进度，不创建重复的 Subtask 事实来源。
- 新目标从 Paseo Agent 对话开始，由 Agent 根据 skill/rules 自行决定讨论深度、是否生成 PRD/Plan 以及何时执行。
- V1 只自动创建 Codex Agent；其他 Paseo Provider 等到相同流程稳定后再开放。
- PRD 和 Plan 生成后可以保持规划状态，不要求立即执行。
- 支持手动开始、暂停、恢复、停止和继续当前会话。
- 支持在执行 Agent A 运行时新建独立问询 Agent B；B 可以在不打断 A 的情况下解释当前实现。
- 支持停止 A 后把当前 Worktree 写入权交给 B，并在 B 的会话中继续修改。
- 不同任务默认创建不同 Worktree，不自动合并。
- 支持可选的自动集成：另起一个 Integration Agent，串行处理主线合入。
- 支持 `afterTaskMerged`：前置任务成功合入主线后，后续任务才创建 Worktree 并自动执行。
- Agent 在需要老板检查时提供运行命令、预览地址或审阅说明，老板不负责事先填写这些内容。

### 3.2 非目标

V1 不实现：

- 另一套完整 Project/Work Item CRUD 系统；
- 固定的“需求确认 → 方案审批 → 计划审批”工作流引擎；
- Review Packet、提交预览、决策请求、执行台等独立产品对象；
- 把每个 checklist 项强制映射为一个 Agent 或 Worktree；
- Agent 之间自动共享或合并聊天上下文；
- 自动合并所有任务；
- 复杂甘特排期、工时估算和资源上限；
- 多用户、云端托管和权限系统；
- 修改 Paseo Provider、AgentManager、Workspace protocol 或移动端远程控制能力；
- 直接控制 Cursor 等未接入 Paseo 的客户端。

## 4. 系统角色和事实来源

### 4.1 角色分工

| 角色      | 负责                                                                   |
| --------- | ---------------------------------------------------------------------- |
| 老板      | 提出目标、继续讨论、检查成品、调整计划、决定是否暂停或接管             |
| Plane     | Project、Work Item、标题、描述、优先级、标签和工作流状态               |
| Paseo     | Workspace、Worktree、Agent、对话时间线、终端、文件、运行状态和取消确认 |
| Agent     | 判断任务复杂度，追问，生成或更新 PRD/Plan，执行，验证，给出审阅方式    |
| HumanBoss | 关联 ID，展示进度，执行启动策略，维护写入权，触发 Integration Agent    |
| Git/文件  | 代码、分支、HEAD、未提交修改和任务产物                                 |

### 4.2 数据归属

| 数据                                                | 唯一事实来源             | HumanBoss 的处理                                |
| --------------------------------------------------- | ------------------------ | ----------------------------------------------- |
| Project、Work Item                                  | Plane                    | 拉取、显示，通过 Plane API 创建或更新           |
| Plane 中的产品关系                                  | Plane Work Item relation | API 可用时展示，不作为 V1 调度前提              |
| Agent、对话、运行状态                               | Paseo                    | 保存 ID 映射并订阅状态，不复制聊天              |
| Workspace、Worktree                                 | Paseo                    | 请求创建、归档和打开，不自行执行 `git worktree` |
| 代码、Git 状态                                      | Git/Workspace            | 读取 HEAD、分支和 dirty 状态用于接管与集成保护  |
| PRD、Plan、Assumptions、审阅说明                    | 任务文件                 | 解析并投影，不维护平行字段集合                  |
| 启动策略、前置 Task、人工暂停、写入 Agent、自动集成 | HumanBoss 本地存储       | 原子持久化并在重启后与 Plane/Paseo/Git 对账     |

Plane 与 HumanBoss 不共同编辑同一字段。HumanBoss 的 `phase` 是运行投影，不替代 Plane workflow state。

## 5. 核心对象

### 5.1 ProjectBinding

关联一个 Plane Project 和一个本地 Git 项目：

- Plane workspace/project ID；
- Paseo server ID；
- 本地项目根目录；
- 主线分支；
- Plane 同步游标；
- 项目级 Integration lock 状态。

### 5.2 TaskBinding

关联一个 Plane Work Item 和它的执行资源：

- Plane Work Item ID；
- `startPolicy`；
- `manualPaused`；
- planning Workspace ID；
- task Worktree Workspace ID；
- Paseo Agent ID 列表；
- `activeWriterAgentId`；
- artifact 路径；
- `autoMerge`；
- Integration Job ID；
- 最近错误和更新时间。

`activeWriterAgentId` 是动态所有权，不是 Agent 创建时永久固定的角色。

### 5.3 SessionBinding

关联 Task 和一个 Paseo Agent：

- Agent ID；
- Workspace ID；
- 创建用途：`discussion`、`inquiry`、`execution` 或 `integration`；
- 是否当前持有写入权；
- 创建和最后活动时间。

创建用途只用于展示和初始提示，不阻止后续接管。问询 Agent 可以被提升为当前写入 Agent。

### 5.4 ArtifactSet

V1 识别以下文件：

- `PRD.md`：复杂目标的产品需求；
- `plan.md`：执行计划和 checklist；
- `assumptions.md`：Agent 做出的、需要老板可见的关键假设；
- `review.md`：运行命令、访问地址、检查步骤、已知限制和需要老板回答的问题。

文件名可以在 ProjectBinding 中配置。HumanBoss 只读取和展示；内容由 Agent 和老板通过当前会话调整。

### 5.5 IntegrationJob

记录一次可选的主线合入：

- 来源 Task、Workspace、分支和 commit；
- Integration Agent ID；
- 主线基准 commit；
- `queued`、`running`、`merged` 或 `failed`；
- 验证摘要和错误。

## 6. 运行阶段

HumanBoss 根据 Plane、Paseo、本地策略和 Integration Job 计算阶段：

| Phase                | 含义                                                         |
| -------------------- | ------------------------------------------------------------ |
| `discussing`         | 至少有一个讨论 Agent，PRD/Plan 尚未形成稳定版本              |
| `planned`            | PRD/Plan 已形成；未执行、等待手动开始或保持规划              |
| `waiting_dependency` | `afterTaskMerged` 的前置任务尚未成功合入主线                 |
| `paused`             | 老板手动暂停；自动调度不得覆盖                               |
| `executing`          | 当前写入 Agent 正在运行                                      |
| `needs_boss`         | Agent 提问、取消失败、主线不干净、冲突或其他情况需要老板处理 |
| `reviewable`         | 当前执行回合结束，并提供了可检查结果或审阅说明               |
| `integrating`        | Integration Job 正在等待项目锁或执行合入                     |
| `merged`             | 任务提交已经成功进入主线                                     |
| `failed`             | 执行或集成失败，且没有可自动继续的动作                       |

阶段不是需要老板逐个点击的门禁。V1 没有“设为就绪”。`planned` 行可以直接开始；Agent 也可以按规则在简单任务中直接进入执行。

## 7. Project 绑定和新目标流程

### 7.1 绑定 Plane Project 和本地项目

Plane Project 第一次出现在 HumanBoss 时可以是未绑定状态。老板选择一个本地项目根目录和主线分支，HumanBoss 通过 Paseo 打开或复用对应 Project Workspace，并建立 ProjectBinding。

绑定是每个 Project 一次性的本地配置，不写回 Plane。未绑定 Project 可以浏览 Work Item，但不能启动 Agent、创建 Worktree 或自动集成。

### 7.2 创建入口

老板在当前 Project 顶部点击“新目标”，输入自然语言目标。HumanBoss：

1. 在 Plane 创建 Work Item；
2. 建立 TaskBinding；
3. 根据 `startPolicy` 准备 Workspace；
4. 通过 Paseo 创建 Codex Agent；
5. 把目标、Project 规则和 HumanBoss 执行规则作为初始上下文发送给 Agent；
6. 在右侧直接打开 Paseo 会话。

老板不需要预填验收标准、技术方案、`npm run dev` 或测试命令。

### 7.3 Agent 自主决定流程深度

HumanBoss 不用任务字数、表单字段或固定状态机判断复杂度。初始规则要求 Agent：

- 对高影响歧义先提问；
- 对复杂任务先讨论，形成 PRD 和 Plan；
- 对简单且可逆的任务给出简短方案后继续，或直接执行；
- 维护 `plan.md` checklist；
- 需要老板看效果时更新 `review.md` 并在会话中说明；
- 老板要求暂停时停止当前回合，不自行恢复。

这些行为优先通过 Codex skill/rules 和初始提示实现。HumanBoss 只观察结果并投影到界面。

### 7.4 启动策略

| Policy            | 行为                                                                        |
| ----------------- | --------------------------------------------------------------------------- |
| `immediate`       | 默认值。Agent 按 skill/rules 自行判断：简单任务可继续，复杂任务先向老板确认 |
| `manual`          | 允许讨论和更新 PRD/Plan，但在老板点击“开始”前不进入代码执行                 |
| `afterTaskMerged` | 允许 planning-only 讨论；前置 Task 合入主线后才创建 task Worktree 并执行    |

Agent 生成 PRD 和 Plan 后，老板可以改变启动策略。人工暂停独立于启动策略，并拥有最高优先级。

### 7.5 规划后不立即执行

Agent 生成 PRD 和 Plan 后，老板可以：

- 继续讨论并让同一 Agent 调整；
- 保持 `planned`，稍后手动开始；
- 设置 `autoMerge`；
- 设置 `afterTaskMerged`，等前置任务进入 `merged` 后自动开始；
- 手动暂停，阻止任何自动开始。

## 8. Workspace 和 Worktree 规则

### 8.1 默认隔离

没有依赖等待的任务默认在创建时请求 Paseo 创建独立 Worktree Workspace。一个 Task 对应一个当前 task Workspace；Task 内的多个 Agent 共享这个 Workspace 的文件和 Git 状态，但不共享聊天上下文。

Agent 是否创建自己的 subagent 由 Agent 决定。HumanBoss 不把 `plan.md` 项目强制转换为 Paseo subagent。

### 8.2 等待依赖时的规划

设置 `afterTaskMerged` 后，HumanBoss 不提前创建 task Worktree。老板仍可在项目的 planning Workspace 中启动只读讨论 Agent，形成 PRD/Plan；批准的文档先保存在 HumanBoss task artifact 目录。

前置任务进入 `merged` 后，HumanBoss：

1. 重新读取前置 TaskBinding，并确认其 merge commit 仍可从主线到达；
2. 确认没有人工暂停；
3. 从最新主线 commit 创建 task Worktree；
4. 将已批准的 PRD/Plan materialize 到 task Worktree；
5. 在新 Workspace 创建执行 Agent；
6. 发送目标、计划、当前主线 commit 和开始指令。

planning Workspace 的 Agent 不持有 Task 写入权。V1 使用 Codex 的非写入模式和规则约束规划会话；对任意外部 Agent 的强文件系统只读沙箱不在 V1 范围内。

### 8.3 写入权

一个 Task Workspace 同时只有一个 `activeWriterAgentId`：

- 写入权由 HumanBoss 本地原子更新；
- Agent 创建用途不等于永久权限；
- sidecar 重启后必须根据 Paseo Agent 状态和 Git 状态对账；
- 取消没有得到 Paseo/Provider 确认时，不得释放写入权；
- 不使用超时猜测 Agent 已经停止。

## 9. 同一任务的多会话与接管

### 9.1 问询不打断执行

执行 Agent A 运行时，老板可以创建 Agent B 并询问：

- 当前实现为什么这样做；
- 某个组件如何工作；
- 当前 diff 是否符合目标；
- 如果改动某项，可能影响哪里。

B 有独立会话上下文，但读取同一个 Workspace。B 默认不持有写入权，A 继续运行。

### 9.2 从 B 接管

如果老板在 B 中确认当前实现不符合预期，操作流程是：

1. 在 B 会话点击“停止 A 并在此继续”；
2. HumanBoss 请求 Paseo 取消 A 当前回合；
3. 等待 Provider 确认取消或权威终止事件；
4. 读取当前 branch、HEAD、dirty 状态和 diff 摘要；
5. 释放 A 的 writer lease；
6. 将 writer lease 原子转给 B；
7. 把最新任务文件和 Git 快照补充给 B；
8. 将老板当前修改指令发送给 B；
9. B 在自己的会话上下文中继续修改和后续 Plan。

A 保留为历史 Agent，不自动恢复。取消失败时任务进入 `needs_boss`，B 不得写入。

### 9.3 暂停和恢复

“暂停”由两个动作组成：

- Paseo 取消当前 Agent 回合并等待确认；
- HumanBoss 设置 `manualPaused=true`。

“恢复”清除人工暂停，并向老板选择的 Agent 发送继续指令。空闲 Agent 不需要额外的 Provider pause API。

## 10. Plan 进度投影

HumanBoss 解析 `plan.md` 的 GitHub-flavored checklist：

```markdown
- [x] 建立数据模型
- [ ] 接入 Plane
  - [x] 拉取 Project
  - [ ] 同步 Work Item
```

界面展示：

- checklist 原有层级和顺序；
- 已完成数/总数；
- 当前未完成项；
- 文件最近更新时间；
- 解析错误或文件缺失。

checkbox 文本和状态仍由文件决定。HumanBoss 不为它们分配独立生命周期、负责人或 Agent ID。Agent 修改 `plan.md` 后，界面通过文件监听和 SSE 刷新。

## 11. 审阅和修改

Agent 到达可检查阶段时，在 `review.md` 和会话中提供：

- 工作目录；
- 运行或测试命令；
- 可访问 URL；
- 检查步骤；
- 已知限制；
- 希望老板回答的问题。

老板可以在 Paseo Workspace 的终端执行命令，或复制到自己的终端。HumanBoss 不要求老板在任务创建时输入尚不存在的工程命令。

老板的修改仍通过 Agent 会话完成。调整 Plan、插入小改动或改变布局时，当前写入 Agent 更新文件并继续剩余 checklist；HumanBoss 不创建额外审批对象。

## 12. 自动集成和依赖解锁

### 12.1 默认行为

任务完成后停在 `reviewable`，Worktree 和分支保留，不自动合入主线。

### 12.2 自动集成

启用 `autoMerge` 后，HumanBoss 创建独立 Integration Agent。它不继承执行 Agent 的聊天上下文，必须重新读取：

- PRD、Plan、Assumptions 和 review 说明；
- task branch diff 和验证结果；
- 最新主线状态；
- Project 合入规则。

同一 Project 的 Integration Job 使用单一 merge lock 串行执行。Integration Agent 在主线 Workspace 中合并、解决可处理冲突并运行验证。主线 checkout 不干净、验证失败或存在产品冲突时停止并进入 `needs_boss`。

只有确认 task commit 已进入 Project 主线后，Task 才进入 `merged`。

### 12.3 前置任务完成的定义

`afterTaskMerged` 中“前置任务完成”的唯一含义是：前置 Task 已经成功进入 `merged`，对应 commit 可从主线到达。

以下情况都不能解除依赖：

- 执行 Agent 自报完成；
- `plan.md` 全部勾选；
- Task 进入 `reviewable`；
- 创建了 Pull Request 但尚未合入；
- Integration Agent 尚在运行。

人工暂停优先于依赖触发。依赖解除时任务仍为 paused，则只显示“依赖已满足”，不创建 Worktree、不启动 Agent。

## 13. Plane 集成

### 13.1 V1 同步范围

HumanBoss 通过 Plane API：

- 列出 Workspace 和 Project；
- 列出、创建和更新 Work Item；
- 读取优先级、标签和 workflow state；
- 在关键阶段写入简短活动评论；
- 成功合入后写入包含 branch 和 merge commit 的活动评论。

HumanBoss 不复制 Plane 的完整表单、Cycle、Module、View、Analytics 或权限模型。

V1 的 `afterTaskMerged.predecessorTaskId` 是 HumanBoss 执行策略，因此由 HumanBoss 本地存储负责。Plane relation 可以用于产品侧展示和一致性检查，但不能改变“前置 Task 成功进入主线才启动”的语义。

### 13.2 失败策略

- Plane 不可用时保留已缓存的只读列表，但禁止创建目标和修改 Plane 字段。
- 已存在 Task 的本地执行可以继续；`afterTaskMerged` 必须用 Integration record 和 `git merge-base --is-ancestor` 验证前置 commit 已进入主线。
- 同步冲突时以 Plane 为准，并在 Task 行显示差异。
- Plane token 只从环境或本机密钥配置读取，不写入 HumanBoss state、日志或 Agent prompt。

## 14. V1 界面

V1 使用方案 A 的单页工作台。

### 14.1 布局

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ Project A │ Project B │ Project C                         ＋ 新目标       │
├──────────────────────────────────────┬───────────────────────────────────┤
│ Work Item 表格                       │ Paseo Workspace / Agent 会话      │
│                                      │                                   │
│ 状态  任务  Plan  依赖  Agent  分支 │ 当前 Agent tabs                  │
│ ...                                  │ 对话、文件、终端、浏览器          │
├──────────────────────────────────────┤                                   │
│ 选中任务：Plan / PRD / review / 策略│                                   │
└──────────────────────────────────────┴───────────────────────────────────┘
```

### 14.2 Project tabs

- 顶部 tab 来自 Plane Project；
- 切换 Project 保留各自选中的 Task；
- tab 显示运行中、待老板和失败数量；
- 不限制 Project、Agent 或待处理项数量。

未绑定 Project 显示“关联本地项目”，不显示伪造的运行状态。

### 14.3 Task table

默认列：

- Plane Work Item 标题和标识；
- HumanBoss phase；
- `plan.md` 完成数/总数；
- `startPolicy` 或等待的前置任务；
- 当前写入 Agent；
- Worktree branch；
- 最近更新时间；
- 待老板标识。

“待我处理”是表格筛选，不单独建设一套老板收件箱页面。

### 14.4 任务详情

选中行后显示：

- PRD 和 Plan；
- checklist；
- assumptions；
- review 命令和说明；
- start policy、autoMerge、Worktree、branch、HEAD；
- 开始、暂停、恢复、新建问询、接管和打开 Plane。

### 14.5 Paseo 面板

右侧复用 Paseo `WorkspaceScreen` 和 Agent tabs。HumanBoss 不复制消息渲染、输入框、权限询问、文件、终端或浏览器。

## 15. 本地 sidecar 边界

V1 新增 `packages/humanboss/`：

- Plane connector；
- TaskBinding 本地 JSON store；
- Paseo client adapter；
- lifecycle projection；
- plan/artifact watcher；
- dependency scheduler；
- writer lease；
- Integration queue；
- 本地 HTTP + SSE API。

sidecar 只监听 loopback。App 通过本地 API 读取 HumanBoss 数据，通过现有 Paseo runtime 读取 Workspace 和 Agent 数据。

V1 不为了 HumanBoss 增加 Paseo RPC。移动端和 relay 无法访问本地 sidecar 时隐藏 HumanBoss 入口；后续若需要远程使用，再设计 capability-gated protocol。

## 16. 上游同步约束

实现必须遵守：

- HumanBoss 业务代码只放在 `packages/humanboss/` 和 `packages/app/src/humanboss/`；
- Paseo App 只增加一个 host route、一个导航入口和必要的 route builder；
- 不修改 `packages/server/src/server/agent/`、Provider、AgentManager 或 Workspace store；
- 不修改 `packages/protocol`；
- 不把 Plane 字段加入 Paseo 的 Agent 或 Workspace record；
- 上游文件改动保持小而机械，不在同一 patch 中重构 Paseo 原代码；
- 与上游发生冲突时，优先调整 HumanBoss adapter，不要求 Paseo 保持 fork 专用接口。

## 17. 安全和故障边界

- sidecar 只绑定 `127.0.0.1`，拒绝非 loopback Host 和未配置的 browser Origin；
- Plane token、Paseo password 和其他凭据不进入 state、日志、artifact 或 Agent prompt；
- HumanBoss 不绕过 Paseo 的权限和取消语义；
- 未确认 Agent 已停止前不转移写入权；
- 主线 dirty 时不自动集成；
- 删除 Worktree 继续使用 Paseo archive 语义，不直接递归删除目录；
- 自动触发不覆盖 `manualPaused`；
- sidecar 重启后先对账，不根据旧内存状态直接启动或合入；
- Plane 断线时只允许已绑定 Task 继续本地执行；需要写 Plane 的动作失败并等待重试。
- Paseo 断线时停止 Agent 生命周期动作；任何断线都不能被解释为任务已经完成。

## 18. V1 验收标准

V1 必须通过以下场景：

1. Plane 的三个 Project 显示为顶部 tabs；未绑定 Project 可以关联本地项目，切换后保留各自选中任务。
2. 已绑定 Project 创建新目标后自动创建 Plane Work Item，并在右侧打开 Paseo Codex 会话。
3. 复杂目标可以先生成 PRD/Plan 并停在 `planned`，不会自动执行。
4. 简单目标可以由 Agent 自行直接执行，不经过“设为就绪”。
5. `plan.md` checkbox 变化后，Task 行和详情在一次 SSE 更新内刷新。
6. 两个无依赖任务使用不同 Paseo Worktree 并行运行。
7. 同一 Task 的 Agent A 执行时，Agent B 可以独立问询且不停止 A。
8. 取消 A 得到确认后，B 可以取得写入权并从当前 Git 状态继续；取消失败时 B 不能写入。
9. 手动暂停后，任何依赖或完成事件都不能自动恢复任务。
10. A 未合入主线时，B 不创建 task Worktree；A 成功合入后，B 从最新主线创建 Worktree 并执行。
11. 默认任务停在 `reviewable` 且不合入；启用 `autoMerge` 时创建独立 Integration Agent。
12. 同一 Project 的两个 Integration Job 串行执行，后一个从更新后的主线开始。
13. Agent 提供的 `review.md` 命令和说明可在任务详情查看，老板无需预先输入运行命令。
14. sidecar 和 App 重启后，Plane/Paseo/Task 映射、人工暂停和当前写入 Agent 可以恢复并对账。
15. HumanBoss V1 没有修改 Paseo Provider、AgentManager、Workspace 数据模型或 protocol。

## 19. V1 之后

后续版本按实际需要增加：

- 移动端和 relay 的 capability-gated HumanBoss API；
- Plane webhook 替代轮询；
- 更多 Agent provider 的规则模板；
- 自动截图、录屏和视觉对比；
- 更完整的依赖图和甘特视图；
- Pull Request/forge 集成策略；
- 对 planning session 的强只读沙箱；
- HumanBoss extension API，进一步减少 App 上游文件改动。
