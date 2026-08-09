# HumanBoss 产品需求文档

> 版本：1.1（local-first 方向校正版）<br>
> 状态：草案，等待老板复核<br>
> 更新日期：2026-08-09<br>
> 原型基线：`c4252c19e`，仅作为 Plane 集成技术原型保留，不作为 V1 产品基线

## 1. 产品定位

HumanBoss 是 Paseo 之上的本地“老板工作台”。老板按 Project 和 Task 管理目标，外部 Agent 继续通过 Paseo 完成讨论、规划、编码、验证和集成。

HumanBoss 解决多项目、多任务和多会话带来的认知切换问题：老板不需要一直盯着 Agent，也不需要回来后重读全部聊天；打开 Project 后即可看到 Task、`plan.md` 进度、当前会话、Worktree、等待原因和下一步操作。

HumanBoss 保持薄层：

- 不重新实现 Paseo 的 Agent runtime、聊天、终端、文件、浏览器和 Worktree；
- 不把复杂任务强制塞进固定审批状态机；
- 不把 `plan.md` checklist 复制成独立 Subtask 数据库；
- 不要求老板预填 PRD、验收标准、测试计划或运行命令；
- 不要求 Plane、账号、API Token 或其他工单系统才能完成核心流程。

## 2. 已确认产品决策

| 决策                                                 | 来源     | 状态       | 影响                                                      |
| ---------------------------------------------------- | -------- | ---------- | --------------------------------------------------------- |
| Paseo 是代码底座，HumanBoss 尽量以隔离模块扩展       | 老板确认 | 已确认     | 不重写 Agent/runtime，不大改 Paseo core                   |
| Plane 只作为界面和工单交互参考                       | 老板确认 | 已确认     | V1 不部署 Plane、不要求 Plane API；以后可做可选 Connector |
| HumanBoss 本地存储是 Project 和 Task 的事实来源      | 方向校正 | 待老板复核 | 首次启动可离线创建 Project 和 Task                        |
| V1 只启动 Codex Agent                                | 老板确认 | 已确认     | Provider 选择不进入 V1 UI                                 |
| 工作流深度由 Agent 的 skill/rules 判断               | 老板确认 | 已确认     | HumanBoss 不实现复杂度审批引擎                            |
| 同一 Task 任一时刻只有一个写入 Agent                 | 老板确认 | 已确认     | 问询 Agent 默认只读，需要接管才能修改                     |
| 不同 Task 默认创建不同 Worktree                      | 老板确认 | 已确认     | 并行任务文件和分支隔离                                    |
| 默认不自动合入主线                                   | 老板确认 | 已确认     | Task 完成后停在 `reviewable`                              |
| `afterTaskMerged` 的完成含义是前置 Task 成功合入主线 | 老板确认 | 已确认     | 后置 Task 此时才创建 Worktree 并执行                      |
| Project 使用顶部 Tab；任务使用表格展示               | 老板确认 | 已确认     | 沿用方案 A 的单页工作台                                   |
| Agent 和老板收件箱不设置固定数量上限                 | 老板确认 | 已确认     | UI 通过筛选和状态组织并行工作                             |

## 3. 要解决的问题

### 3.1 复杂任务执行偏差

复杂任务通常经过讨论、PRD 和 Plan 后执行，但很多产品细节只能在看到真实结果时判断。HumanBoss 必须让 Agent 在关键节点提供可运行结果，而不是等全部完成后才暴露偏差。

### 3.2 多任务切换成本

人在等待 Agent 时会启动其他任务。HumanBoss 必须持久展示目标、进度、当前执行权、等待原因和验收入口，降低恢复上下文的成本。

### 3.3 会话上下文与代码状态不同

同一 Agent 保留自己的会话上下文。不同 Agent 不共享完整聊天，但可以读取同一 Worktree 的代码、Git 状态和任务文档。HumanBoss 必须支持停止 A 后把写入权交给已经理解问题的 B。

### 3.4 并行和依赖需要明确语义

无依赖 Task 使用独立 Worktree 并行。有依赖 Task 必须等待前置 Task 成功进入主线，再从最新主线创建 Worktree。

### 3.5 进度必须来自真实计划

HumanBoss 展示 `plan.md` 中哪些步骤已勾选、哪些尚未完成、当前 Agent 在做什么和是否需要老板判断，不使用控制器推测的完成百分比。

## 4. 外部依赖与首次运行结论

| 依赖        | 分类                      | 用途                                       | 核心必需 | 首次配置                    | 不可用时                                   |
| ----------- | ------------------------- | ------------------------------------------ | -------- | --------------------------- | ------------------------------------------ |
| Paseo       | 代码底座                  | Workspace、Worktree、Agent、会话和实时输出 | 是       | 开发模式启动本地 daemon     | HumanBoss 显示 daemon 不可用，不丢本地数据 |
| Codex CLI   | 必要依赖                  | V1 唯一执行 Agent                          | 是       | 本机已安装并完成 Codex 登录 | 创建会话失败并给出恢复说明                 |
| Git         | 必要依赖                  | Project、分支、Worktree 和集成验证         | 是       | 选择本地 Git repo           | 拒绝创建 Project 并显示具体原因            |
| Node.js/npm | 开发依赖                  | 从源码启动 Paseo 和 HumanBoss              | 开发时是 | 安装仓库依赖                | 无法从源码运行                             |
| Plane       | 可选 Connector，V1 不实现 | 未来同步外部 Project/Work Item             | 否       | 无                          | 核心流程不受影响                           |

开发版默认启动不要求任何 `PLANE_*` 环境变量，也不要求老板部署额外工单服务。

## 5. 首次使用路径

### 5.1 从全新本地状态启动

开发者在仓库根目录分别启动：

```bash
npm run dev:server
npm run dev:humanboss
npm run dev:app
```

`dev:humanboss` 默认连接 `ws://127.0.0.1:6768`，监听 `127.0.0.1:6771`，数据写入当前开发 `PASEO_HOME`。不需要额外环境变量。

### 5.2 页面首次打开

1. HumanBoss 显示空状态和“添加本地项目”；
2. 老板选择或输入本地 Git repo 路径；
3. HumanBoss 自动识别项目名和主线分支，并允许老板修正；
4. HumanBoss 通过 Paseo 打开或复用 Project Workspace；
5. Project 成为顶部 Tab；
6. 老板点击“新目标”，只输入自然语言目标和可选启动策略；
7. HumanBoss 本地创建 Task；
8. 普通 Task 创建独立 Worktree，随后创建 Codex 讨论 Agent；
9. 右侧立即打开 Paseo 会话，显示真实输出。

老板不输入运行、测试、预览或验收命令。这些内容由 Agent 在实现后写入 `review.md` 并在会话中说明。

### 5.3 首次运行失败和恢复

| 失败                 | 页面反馈                                 | 恢复方式                   |
| -------------------- | ---------------------------------------- | -------------------------- |
| Paseo daemon 不可用  | 保留本地 Project/Task，显示连接错误      | 启动 daemon 后重试         |
| 路径不是 Git repo    | 不创建 Project，显示被检查的路径         | 选择正确 repo              |
| 无法识别主线         | 显示候选分支并要求选择                   | 老板选择已有分支           |
| Codex 未安装或未登录 | Task 保留为失败状态，显示 Agent 创建错误 | 完成 Codex 安装/登录后重试 |
| Worktree 创建失败    | Task 保留且不授予写入权                  | 处理 Git 错误后重试        |

## 6. V1 目标与非目标

### 6.1 Walking Skeleton 目标

第一验收门只证明以下真实链路：

```text
创建本地 Project
→ 创建本地 Task
→ Paseo 创建真实 Worktree
→ Paseo 启动真实 Codex 讨论会话
→ HumanBoss 打开会话并显示实时输出
```

老板亲自跑通前，不继续迁移依赖调度、接管和自动集成。

### 6.2 V1 目标

- 多个本地 Project 使用顶部 Tab 切换；
- Project 下使用表格查看 Task、阶段、Plan、依赖、Agent、分支和更新时间；
- `plan.md` checklist 直接投影为 Task 进度；
- 新目标从 Agent 对话开始，由 Agent 决定讨论、PRD、Plan 和执行深度；
- PRD 和 Plan 生成后可以保持规划状态，不要求立即执行；
- 支持开始、暂停、恢复、问询和 A→B 接管；
- 不同 Task 默认使用不同 Worktree；
- 默认不自动合入；可选自动合入使用独立 Integration Agent；
- 支持 `afterTaskMerged` 依赖调度；
- Agent 在需要老板检查时提供命令、URL、步骤和已知限制；
- sidecar 和 App 重启后恢复本地 Project、Task、策略和会话映射。

### 6.3 非目标

V1 不实现：

- Plane、OpenProject 或其他外部工单系统的运行时集成；
- 另一套完整传统项目管理平台；
- 固定的“需求确认 → 方案审批 → Plan 审批”工作流引擎；
- Review Packet、提交预览、决策请求或执行台等独立对象；
- 把每个 checklist 项强制映射为 Agent、工单或 Worktree；
- Agent 自动共享或合并聊天上下文；
- 自动合并所有 Task；
- 复杂甘特排期、工时估算和资源上限；
- 多用户、云托管和权限系统；
- 修改 Paseo Provider、AgentManager、Workspace protocol 或 relay；
- 自动迁移 Plane 原型期间产生的 HumanBoss state。

## 7. 系统角色与事实来源

### 7.1 角色分工

| 角色         | 负责                                                      |
| ------------ | --------------------------------------------------------- |
| 老板         | 提目标、讨论、体验成品、调整 Plan、决定暂停、接管和合入   |
| HumanBoss    | 本地 Project/Task、状态投影、调度策略、写入权和集成队列   |
| Paseo        | Workspace、Worktree、Agent、对话、终端、文件和运行状态    |
| Agent        | 判断复杂度、追问、维护 PRD/Plan、实现、验证和提供验收方式 |
| Git/任务文件 | 代码、分支、HEAD、PRD、Plan、Assumptions 和 Review        |

### 7.2 数据归属

| 数据                                           | 唯一事实来源         | HumanBoss 的处理                     |
| ---------------------------------------------- | -------------------- | ------------------------------------ |
| Project、Task、标题和目标描述                  | HumanBoss 本地 Store | 创建、更新和展示                     |
| 启动策略、依赖、人工暂停、写入 Agent、自动集成 | HumanBoss 本地 Store | 原子持久化并在重启后对账             |
| Workspace、Worktree、Agent、对话和运行状态     | Paseo                | 保存不透明 ID 并订阅状态，不复制聊天 |
| 代码、分支、HEAD 和 dirty 状态                 | Git/Workspace        | 读取并用于接管和集成保护             |
| PRD、Plan、Assumptions、Review                 | Task 文件            | 解析并投影，不维护平行字段           |

Plane Connector 未来只能保存可选外部映射，不得重新成为本地核心流程的事实来源。

## 8. 核心对象

### 8.1 Project

本地 Project 至少保存：

- 不透明 `id`；
- 显示名称；
- 短标识 `identifier`；
- 本地 Git repo 路径；
- 主线分支；
- Paseo server ID；
- Project planning Workspace ID；
- Integration lock；
- 创建和更新时间。

Project 由 HumanBoss 创建，不需要先存在于外部系统。

### 8.2 Task

本地 Task 至少保存：

- 不透明 `id`；
- `projectId`；
- 标题和可选目标描述；
- `startPolicy`；
- `manualPaused`；
- planning Workspace ID；
- task Worktree Workspace ID、目录和分支；
- Agent ID 列表；
- `activeWriterAgentId`；
- artifact 路径；
- `autoMerge`；
- Integration Job ID；
- 最近错误和更新时间。

### 8.3 SessionBinding

SessionBinding 关联 Task 和 Paseo Agent：

- Agent ID；
- Workspace ID；
- 用途：`discussion`、`inquiry`、`execution` 或 `integration`；
- 创建时间和最近活动时间。

不同 Session 不共享完整会话上下文。

### 8.4 ArtifactSet

HumanBoss 读取：

- `PRD.md`；
- `plan.md`；
- `assumptions.md`；
- `review.md`。

文件优先从 Task Worktree 读取；等待依赖、Worktree 尚未创建时从 HumanBoss task artifact 目录读取。

### 8.5 IntegrationJob

IntegrationJob 保存 Task、Project、源分支、源 commit、基线 commit、Integration Agent、状态、merge commit、错误和时间戳。

## 9. Task 阶段

HumanBoss 根据本地策略、Paseo、Git、Artifact 和 Integration Job 投影阶段：

| 阶段                 | 含义                                   |
| -------------------- | -------------------------------------- |
| `discussing`         | Agent 正在讨论或尚未形成可执行 Plan    |
| `planned`            | 已有 Plan，等待老板或启动策略          |
| `waiting_dependency` | 等待前置 Task 成功合入主线             |
| `paused`             | 老板手动暂停，优先级高于自动触发       |
| `executing`          | 当前写入 Agent 正在执行                |
| `needs_boss`         | Agent 明确需要产品判断、权限或冲突处理 |
| `reviewable`         | 有可检查结果，等待老板验收或合入       |
| `integrating`        | Integration Job 等待或正在合入         |
| `merged`             | Task commit 已确认进入主线             |
| `failed`             | 执行或集成失败且无法自动继续           |

阶段不是老板逐个点击的门禁。V1 没有“设为就绪”。

## 10. Project 和新目标流程

### 10.1 添加本地 Project

老板提供 repo 路径。HumanBoss 使用 Git 验证仓库，自动推断名称、标识和主线，调用 Paseo 打开或复用 Project Workspace，然后原子保存 Project。

重复添加同一 repo 应返回现有 Project，而不是创建重复记录。

### 10.2 创建目标

老板只输入自然语言目标、启动策略和是否自动合入。HumanBoss：

1. 本地生成 Task ID 并持久化 Task；
2. 对 `immediate` 或 `manual` 创建独立 Worktree；
3. 对 `afterTaskMerged` 只使用 Project planning Workspace，不提前创建 Worktree；
4. 通过 Paseo 创建 Codex 讨论 Agent；
5. 把目标、Project 规则和 HumanBoss 执行规则发送给 Agent；
6. 右侧打开该 Agent 会话。

### 10.3 Agent 自主决定流程深度

初始规则要求 Agent：

- 对高影响歧义先提问；
- 对复杂任务先讨论并形成 PRD 和 Plan；
- 对简单、明确、可逆的任务简短说明后继续或直接执行；
- 维护 `plan.md` checklist；
- 需要老板体验时更新 `review.md`；
- 老板暂停后不自行恢复。

这些行为由 Codex skill/rules 和初始提示实现。HumanBoss 只观察并投影结果。

### 10.4 启动策略

| Policy            | 行为                                                       |
| ----------------- | ---------------------------------------------------------- |
| `immediate`       | 默认。Agent 按 skill/rules 判断是否讨论、规划或直接执行    |
| `manual`          | Agent 可以讨论和维护文档，但老板点击“开始”前不进入编码执行 |
| `afterTaskMerged` | 先讨论和规划；前置 Task 合入主线后创建 Worktree 并自动执行 |

## 11. Workspace、Worktree 和写入权

- 普通 Task 创建时从 Project 主线建立独立 Paseo Worktree Workspace；
- `afterTaskMerged` 在依赖满足前不创建长期 Worktree；
- Worktree 由 Paseo 创建、显示和归档，HumanBoss 不直接运行 `git worktree`；
- 任一 Task 任一时刻只有一个 `activeWriterAgentId`；
- 问询 Agent 默认不获得写入权；
- 写入 Agent 停止并确认结束写入后，另一 Agent 才能接管；
- 默认保留 Worktree 和分支，不自动合入或清理。

## 12. 多会话、暂停和接管

### 12.1 问询不打断执行

执行 Agent A 工作时，老板可以新建问询 Agent B。B 读取 Task 文档、代码、Git 状态和 diff 后回答，不假装拥有 A 的完整聊天上下文，也不修改 Worktree。

### 12.2 A→B 接管

老板在 B 中决定修改时：

1. HumanBoss 请求 Paseo 停止 A 当前回合并等待确认；
2. 确认 A 不再写入；
3. HumanBoss 将 `activeWriterAgentId` 从 A 原子转移到 B；
4. 把老板修改要求和恢复提示发送给 B；
5. B 在自己的会话中继续；
6. A 保留为历史会话，不自动恢复。

取消失败时不得转移写入权。

### 12.3 暂停和恢复

暂停同时取消当前 Agent 回合并设置 `manualPaused=true`。恢复清除人工暂停，并向老板选择的 Agent 发送重新读取 PRD、Plan、Assumptions 和 Git 状态的继续指令。

## 13. Plan 投影与老板验收

HumanBoss 解析 `plan.md` 的 GitHub-flavored checklist，展示原有层级、顺序、完成数、总数、当前未完成项和文件更新时间。Agent 修改文件后，页面通过文件监听和 SSE 更新。

Agent 到达可检查阶段时，在 `review.md` 和会话中提供：

- 工作目录；
- 运行或测试命令；
- 可访问 URL；
- 检查步骤；
- 已知限制；
- 希望老板回答的问题。

老板的修改仍通过 Agent 会话完成。HumanBoss 不增加独立 Review Packet 或审批对象。

## 14. 自动集成和依赖解锁

Task 默认停在 `reviewable`。启用 `autoMerge` 后，HumanBoss 创建独立 Integration Agent，并让它重新读取任务文档、branch diff、验证结果和最新主线。

同一 Project 的 Integration Job 使用单一 merge lock 串行执行。主线不干净、验证失败或存在产品冲突时停止并进入 `needs_boss`。

`afterTaskMerged` 的前置完成只表示对应 commit 已进入 Project 主线。Plan 全部勾选、Agent 自报完成、`reviewable` 或尚未合入的 PR 都不能解除依赖。

## 15. V1 界面

### 15.1 单页工作台

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ Project A │ Project B │ + 添加项目          筛选：全部 / 待我处理 / 运行中 │
├──────────────────────────────────────┬───────────────────────────────────┤
│ + 新目标                             │ Paseo Workspace                   │
│ 状态  Task  Plan  依赖  Agent  分支 │ Agent tabs                       │
│ ...                                  │ 对话、文件、终端、浏览器          │
├──────────────────────────────────────┤                                   │
│ Task：Plan / PRD / review / 策略     │                                   │
└──────────────────────────────────────┴───────────────────────────────────┘
```

### 15.2 必须覆盖的状态

- 全新空状态和添加本地 Project；
- Project 已存在但暂无 Task；
- 创建目标和 Agent 启动中；
- 讨论、规划、执行、等待依赖、暂停、待老板、可验收和失败；
- Paseo 或 HumanBoss sidecar 断线；
- Task 存在但 Workspace/Agent 创建失败后的重试入口。

### 15.3 UI 边界

右侧复用 Paseo `WorkspaceScreen` 和 Agent tabs。HumanBoss 不复制消息渲染、输入框、权限询问、文件、终端或浏览器。

## 16. 本地 sidecar 与上游边界

V1 继续使用独立 `packages/humanboss/` sidecar，负责本地 Store、Paseo adapter、生命周期投影、artifact watcher、scheduler、writer lease、Integration queue 和 loopback HTTP/SSE。

实现必须：

- 将业务代码限制在 `packages/humanboss/` 和 `packages/app/src/humanboss/`；
- App 上游只保留 host route、导航入口和必要 route builder；
- 不修改 Provider、AgentManager、Workspace store 和 `packages/protocol`；
- 不把 HumanBoss 字段加入 Paseo Agent 或 Workspace record；
- 保持 HumanBoss sidecar 可以独立删除；
- 不实现 Plane 原型 state 的兼容层或迁移器。

## 17. 安全和故障边界

- sidecar 只监听 loopback；
- repo 路径在服务端通过 Git 检查，不信任浏览器输入；
- 不在 state、日志、artifact 或 Agent prompt 中保存凭据；
- API body 使用 Zod 验证，错误返回可恢复操作需要的信息；
- sidecar 断线只影响 HumanBoss 区域，不卸载右侧已有 Paseo Workspace；
- 自动集成只操作本地主线，不 push、不部署；
- 不自动删除旧 Plane 原型 state。遇到不兼容 state 时显示文件路径，由老板决定清理。

## 18. 验收门

### 18.1 Walking Skeleton 验收

- [ ] 不设置任何 `PLANE_*` 环境变量可以启动三个开发进程；
- [ ] 空状态可以添加一个真实本地 Git Project；
- [ ] HumanBoss 自动发现项目名称和主线，老板可以修正；
- [ ] 创建目标后本地持久化 Task；
- [ ] Paseo 创建独立真实 Worktree；
- [ ] 启动真实 Codex 讨论 Agent；
- [ ] 页面打开会话并显示真实输出；
- [ ] sidecar 或 App 重启后 Project 和 Task 仍存在；
- [ ] 老板亲自完成一次最短路径并确认方向。

### 18.2 MVP 验收

- [ ] `plan.md` checklist 实时投影；
- [ ] Agent 能通过 `review.md` 给出运行和验收信息；
- [ ] 暂停、恢复、问询和接管在真实 Codex 会话中可用；
- [ ] 常见失败显示原因和重试入口；
- [ ] 老板能用它管理至少两个真实 Task。

### 18.3 V1 验收

- [ ] 不同 Task 使用不同 Worktree；
- [ ] `afterTaskMerged` 只在前置 Task 合入主线后创建 Worktree；
- [ ] 默认 `reviewable`，自动合入只在显式开启时运行；
- [ ] 同一 Project Integration Job 串行；
- [ ] 重启恢复策略、写入权和 Integration lock；
- [ ] 相关测试、类型检查、Lint、构建和核心冒烟通过；
- [ ] 启动、配置和故障处理说明完整；
- [ ] 不存在未披露的必要外部依赖；
- [ ] 老板完成最终验收并接受剩余限制。

## 19. V1 之后

- Plane 可选 Connector；
- 其他 Paseo Provider；
- 远程和移动端 capability；
- Forge Pull Request 集成；
- 更丰富的跨项目视图和分析。
