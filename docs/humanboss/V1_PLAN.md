# HumanBoss Paseo-native V1 执行计划

> 版本：1.3<br>
> 状态：设计已确认，等待老板复核本执行计划<br>
> 更新日期：2026-08-09<br>
> 对应需求：`docs/humanboss/PRD.md`

## 1. 老板先看：V1 最终是什么

V1 不再做另一套项目管理或聊天系统。它只给 Paseo 增加一个全宽 Tasks 控制中心和一个 Agent 可查询的 CLI Skill。

```text
Paseo 原有能力
├── Project / Workspace / Worktree
├── Agent session / 对话
├── Git / Terminal / Files / Browser
└── Provider / Model / Mode

HumanBoss 新增能力
├── Task 汇总和依赖
├── plan.json 进度及老板验收项
├── 多维表格 / Gantt / 保存视图
├── Task → Paseo Workspace 跳转
└── 查询 Task、Workspace、会话的 CLI Skill
```

老板日常操作是：发起自然语言目标、查看进度、点击 Task 跳转 Paseo、运行 AI 给出的验收命令、提出修改意见。老板不需要给每个 Plan item 分配 Agent，也不需要管理主会话/子会话。

## 2. 本轮明确删除什么

旧原型和旧计划中以下设计不再保留：

- Plane 作为 Project / Work Item 事实源；
- `ProjectBinding`；
- `activeWriterAgentId`；
- `planningAgentId` 和手工维护的 `agentIds`；
- 一个 Task 只有一个 `executionWorkspaceId`；
- Task 级暂停/恢复和 A→B takeover；
- “设为就绪”“请求决策”“提交预览”等固定审批按钮；
- `plan.md` checklist 解析；
- 旧 state、旧 API、旧 UI 的兼容迁移。

不需要的旧实现可以直接删除，但每次删除前必须确认没有被 Paseo 原生功能复用。

## 3. 固定领域契约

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
  workspaceIds: string[];
  planPath: string;
  artifactDirectory: string;
  launchConfig: AgentLaunchConfigSnapshot;
  startPolicy: StartPolicy;
  autoMerge: boolean;
  integrationJobId: string | null;
  priority: "none" | "low" | "medium" | "high" | "urgent";
  labels: string[];
  plannedStart: string | null;
  plannedEnd: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}
```

会话不复制进 TaskRecord。HumanBoss 按 `workspaceIds` 查询 Paseo Agent runtime，得到 Task 当前有哪些会话以及是否运行。

`plan.json` 是唯一计划事实源。HumanBoss 只验证和投影，Agent Skill 负责更新内容。

## 4. 里程碑 1：把旧原型清理成 Paseo-native Task 数据层

### 老板为什么需要这一阶段

先消除 Plane、旧兼容和会话写入权模型。否则后续 UI 看起来再像目标产品，底层仍会产生错误字段和错误操作。

### 老板最终会得到什么

- 不需要 Plane 地址、Token 或账号；
- Task 只引用 Paseo Project 和一个或多个 Workspace；
- 同一 Task 的会话由 Paseo 实时查询，不区分主/子；
- 旧 state 不迁移、不兼容，新版直接使用新的本地 state；
- Task 在 Workspace 创建失败时仍然保留，可以看到错误并重试。

### Agent 执行清单

- [ ] 删除 `packages/humanboss/src/plane/*` 和 ProjectBinding 相关实现；
- [ ] 重写 `TaskRecord` 和 state schema，使用 `workspaceIds`、`planPath`；
- [ ] 删除 writer、takeover、Task pause/resume 和 session binding 状态；
- [ ] 新 state 文件使用新的版本号和独立路径，不读取旧 state；
- [ ] 保留 Task、Project 调度策略和 Integration Job 的必要字段；
- [ ] 为 state 原子写入、损坏恢复和 Workspace 创建失败补测试；
- [ ] 提交一个独立可回退 commit。

### 通过条件

- `rg` 搜索不到 Plane 配置、`activeWriterAgentId`、takeover API 和旧兼容逻辑；
- Task 可在没有 Workspace 时存在；
- 一个 Task 可保存多个 Workspace ID；
- HumanBoss 重启后 TaskRecord 能恢复。

## 5. 里程碑 2：建立 `plan.json`、状态投影和验收规则

### 老板为什么需要这一阶段

Tasks 页面不能只显示“Agent 在不在运行”。老板切换回来时必须能直接看到完成多少、卡在哪里、现在是否需要验收。

### 老板最终会看到什么

```text
重做登录模块
阶段：待老板验收
Plan：3 / 4 完成
会话：0 个运行中

[✓] 调查现有流程
[✓] 实现后端
[✓] 实现前端
[ ] 老板验收登录功能
    请运行 npm run dev，并检查成功登录、错误密码和退出登录。
```

### Agent 执行清单

- [ ] 定义 `plan.json` Zod schema 和版本字段；
- [ ] 增加 `revision`，Plan item 更新通过 sidecar 串行 mutation 完成；
- [ ] 支持 `execution`、`boss_acceptance`、`decision` 三种 item；
- [ ] 支持 `todo`、`in_progress`、`done`、`blocked`、`waiting_boss`、`rejected` 状态；
- [ ] 建立单一 `planPath`，不再维护 `plan.md`；
- [ ] 监听 `plan.json` 修改并生成 progress、next item、blocked item、waiting acceptance 投影；
- [ ] 解析失败时显示具体文件路径和错误，不伪造进度；
- [ ] 编写 Agent Skill/规则：到达 `boss_acceptance` 时填写验收描述并停止当前回合；
- [ ] 为缺失文件、非法 JSON、依赖循环和验收状态补测试；
- [ ] 提交独立 commit。

### 状态计算

| Plan                 | Paseo 会话 | Task 阶段           |
| -------------------- | ---------- | ------------------- |
| 不存在或尚未稳定     | 任意       | `planning`          |
| 有未完成执行项       | 有运行会话 | `executing`         |
| 有未完成执行项       | 无运行会话 | `paused_or_waiting` |
| 有 `waiting_boss` 项 | 任意       | `reviewable`        |
| 全部执行和验收完成   | 无运行会话 | `completed`         |
| 文件或引用错误       | 任意       | `needs_attention`   |

### 通过条件

- 修改 mock `plan.json` 后，完成数和状态能自动刷新；
- AI 到达里程碑或最终验收项时停下，并提供老板可执行的验收说明；
- 全部执行项完成但验收项未通过时，不显示 `completed`。

## 6. 里程碑 3：提供 HumanBoss CLI Skill

### 老板为什么需要这一阶段

外部 Codex、Claude Code 或其他 Agent 需要先知道当前有哪些 Task、对应哪些 Workspace、哪些会话正在运行，而不是依赖聊天记忆。

### 老板最终会得到什么

```bash
humanboss task list
humanboss task show TASK-14
humanboss task plan TASK-14
humanboss task context TASK-14
humanboss plan init TASK-14 --file /tmp/plan.json
humanboss plan item set TASK-14 m1-i2 --status done --expected-revision 4
humanboss session list --task TASK-14
humanboss workspace list --task TASK-14
humanboss workspace attach --task TASK-14 <workspaceId>
humanboss task next TASK-14
```

CLI 返回结构化 JSON 和适合终端阅读的文本。Skill 告诉 Agent 在执行前查询 Task 上下文，更新 `plan.json`，到达验收项后停止。

### Agent 执行清单

- [ ] 在 HumanBoss sidecar 增加 Task/Plan/Workspace/session 查询 API，以及窄范围的 Plan item mutation 和 Workspace attach API；
- [ ] CLI 调用同一 API，不直接读取内部 state 文件；
- [ ] `session list` 按 Task 的 `workspaceIds` 查询 Paseo，不区分主会话/子会话；
- [ ] `workspace attach` 验证 Workspace 属于同一 Paseo Project 后加入 Task；
- [ ] `task context` 返回 Task、artifact 路径、Plan 摘要和 Workspace 列表；
- [ ] `task next` 返回第一个可执行或待老板 Plan item；
- [ ] 并发修改使用 Plan `revision` 检测冲突，冲突时返回最新 Plan 让 Agent 重试；
- [ ] 创建 HumanBoss Agent Skill，提供查询和 Plan 更新工作流；
- [ ] 为文本/JSON 输出、无 Workspace、Paseo 断线和归档会话补测试；
- [ ] 提交独立 commit。

### 通过条件

- 新 Agent 只依靠 CLI 即可找到 Task、Plan 和 Workspace；
- 一个 Task 内多个会话都会被列出；
- CLI 不保存或发明 Paseo 会话状态。

## 7. 老板验收门 A：先验收底层关系

Agent 必须提供一个真实或完整 mock 场景：

- 一个 Task、两个 Workspace；
- 至少三个 Paseo Agent session；
- `plan.json` 包含执行项和 `boss_acceptance`；
- CLI 能查询完整关系；
- 停止其中一个会话后，Task 状态能刷新。

老板只检查：Task、Workspace、会话和 Plan 的关系是否符合真实使用习惯。未通过前不继续正式 Tasks UI。

## 8. 里程碑 4：实现全宽 Tasks 控制中心

### 老板为什么需要这一阶段

这一阶段把底层事实变成日常可用的“老板视图”。Tasks 页面只做汇总和跳转，不重复 Paseo 对话页面。

### 页面原型

参考：`.superpowers/brainstorm/14236-1786295309/content/task-multi-agent-v1.html?variant=plan`

推荐结构：

```text
顶部：Project tabs
左侧：Paseo 原有 Workspace / Agent 导航
主区域：Task 多维表格

展开 Task：
├── plan.json checklist
├── boss_acceptance 描述
├── Paseo Workspace 列表
└── Paseo 会话列表和运行状态
```

### Agent 执行清单

- [ ] 新增 `/h/[serverId]/tasks` 全宽路由和左侧 Tasks 入口；
- [ ] 页面直接读取 Paseo Project/Workspace/Agent store 和 HumanBoss Task snapshot；
- [ ] 默认列为 Task、Project、阶段、Plan、验收、Workspace、会话、依赖、优先级、计划日期、更新时间；
- [ ] 删除“writer”“最近更新会话”“Plan item 负责人”等字段；
- [ ] 展开 Task 时渲染 `plan.json`、验收说明和关联 Workspace/session；
- [ ] 点击 Task：一个 Workspace 时直接跳转；多个 Workspace 时显示选择列表；
- [ ] 跳转后继续使用 Paseo 原有 Agent tabs、Terminal、Files、Browser 和 Git 面板；
- [ ] 不 import 或嵌入第二个 `WorkspaceScreen`；
- [ ] 增加排序、筛选、分组、列显示/隐藏和保存视图；
- [ ] 为 mock 数据、真实 Paseo snapshot 和导航补组件测试及浏览器测试；
- [ ] 提交独立 commit。

### 通过条件

- 同一 Project 的全部 Task 有汇总记录；
- Task 进行中、等待、待验收和已完成状态一眼可见；
- 一个 Task 内多个 Workspace/session 能被看见，但没有错误层级；
- 点击 Workspace 能进入 Paseo 原页面；
- 页面不重复显示 Paseo 已有 Git、终端和聊天细节。

## 9. 里程碑 5：复用 Paseo 创建流程发起新目标

### 老板最终操作

```text
Tasks → 新目标
→ 选择 Paseo Project
→ 输入自然语言目标
→ 默认 New worktree
→ 复用 Provider / Model / Mode / Feature 控件
→ 创建 TaskRecord
→ 创建 Paseo Workspace 和 Agent session
→ 跳转 Paseo 对话
```

复杂任务是否先 PRD/Plan、简单任务是否直接执行，由 Agent Skill 判断。HumanBoss 不实现独立的复杂度表单和审批状态机。

### Agent 执行清单

- [ ] 在 Paseo 现有 New Workspace 表单增加轻量 Task mode；
- [ ] 复用 Project、Isolation、Branch 和 Agent controls，不复制 UI；
- [ ] 默认 Isolation 为 New worktree，但允许老板修改；
- [ ] Task 先保存，Workspace/Agent 创建失败时保留错误和重试入口；
- [ ] 创建成功后把 Workspace ID 加入 `workspaceIds`；
- [ ] 初始 prompt 注入 Task ID、CLI Skill 和 artifact/plan 路径；
- [ ] 不限制 Paseo 当前支持的 Provider；
- [ ] 增加真实创建和重启恢复测试；
- [ ] 提交独立 commit。

### 通过条件

- 老板不用输入运行命令或验收标准；
- 至少一个当前可用 Provider 能创建真实 Task/Workspace/Agent；
- Agent 能通过 Skill 创建和维护 `plan.json`；
- 返回 Tasks 后能看到真实进度和会话状态。

## 10. 老板验收门 B：可日常使用的 Tasks 页面

Agent 提供至少五个 mock/真实 Task：

- 规划中；
- 多会话执行中；
- 没有会话但 Plan 未完成；
- 等待老板验收；
- 已完成。

老板检查默认列、展开结构、验收描述和 Workspace 跳转。确认后再实现 Gantt、依赖和自动集成。

## 11. 里程碑 6：Gantt、依赖和等待执行

### 老板最终会看到什么

- 表格与 Gantt 可切换；
- Gantt 按 Project 展示 Task 时间条；
- 依赖线表示 `afterTaskMerged`；
- 前置 Task 没合入主线时，后置 Task 显示等待原因且没有执行 Workspace；
- 前置 Task 合入后，从最新目标主线创建后置 Task Worktree 并启动 Agent。

### Agent 执行清单

- [ ] 使用 Task 的 `plannedStart`、`plannedEnd` 和依赖渲染 Gantt；
- [ ] 调整日期只修改 TaskRecord，不修改 Paseo Workspace；
- [ ] Git 验证前置 source commit 是否进入目标主线；
- [ ] 未合入时不得创建后置执行 Workspace；
- [ ] 合入后使用保存的 Paseo launchConfig 创建 Workspace 和 Agent；
- [ ] 依赖错误、目标主线不干净和启动失败进入 `needs_attention`；
- [ ] 增加依赖线、未排期、日期校验和真实 Git 测试；
- [ ] 提交独立 commit。

## 12. 里程碑 7：可选自动集成和最终恢复

### 产品规则

- 默认 `autoMerge=false`；
- 只有老板显式开启才创建 Integration Agent；
- 每个 Project 同时只有一个 Integration Job；
- Integration Agent 可以使用 Paseo 支持的 Provider，不硬编码 Codex；
- HumanBoss 不 push、不部署；
- 只有 Git 验证 source commit 已进入目标主线后才标记合入并解锁后置 Task。

### Agent 执行清单

- [ ] 删除 Integration Service 对 Plane、writer 和 takeover 的依赖；
- [ ] 实现每个 Project 一个 Integration lock；
- [ ] Integration Agent 读取 Task、`plan.json`、验收结果和 Git 状态；
- [ ] 主线 dirty、验证失败、合并冲突时停止并写入明确错误；
- [ ] sidecar 重启后恢复 Task、等待依赖和 Integration Job；
- [ ] 对已归档 Project/Workspace、Paseo 断线和损坏 `plan.json` 提供恢复动作；
- [ ] 完成定向测试、类型检查、lint、构建和真实冒烟；
- [ ] 更新 V1 runbook；
- [ ] 提交最终独立 commit。

## 13. 最终人工验收

Agent 必须交付以下真实场景：

1. 两个不同 Project 同时存在 Task；
2. 一个 Task 关联多个 Workspace 和多个会话；
3. Agent 自主并行后，Tasks 页面只汇总状态，不要求老板分派；
4. `plan.json` checklist 更新能刷新表格；
5. `boss_acceptance` 让 Agent 停下并展示可执行验收描述；
6. 老板从 Task 跳转 Paseo Workspace，修改后继续会话；
7. 前置 Task 未合入时后置 Task 没有执行 Workspace；
8. 前置 Task 合入后后置 Task 自动创建 Worktree 并执行；
9. 默认不自动合入，显式开启时串行集成；
10. App/sidecar 重启后状态恢复。

## 14. 每个里程碑的老板验收包

Agent 每次停下等待老板时必须提供：

```markdown
## 本阶段成品

- 现在可以完成什么真实操作

## 立即体验

- 工作目录
- 启动命令
- 页面地址
- 正常情况下会看到什么

## 请只检查

1. 需要老板判断的问题
2. 需要老板判断的问题

## AI 建议

- 推荐结论及原因

## 自动验证

- 实际运行的命令和结果

## 已知限制

- 本阶段明确未实现的内容
```

## 15. 实施纪律

- 正式实现前必须由老板确认本计划；
- 功能开发遵循失败测试 → 最小实现 → 相关测试 → typecheck/lint → commit；
- 每个里程碑形成独立、可回退 commit；
- 不顺手修改 Paseo Provider、AgentManager、Workspace persistence、protocol 或聊天 UI；
- 如果实现必须修改 Paseo 核心模块，Agent 必须先停下说明原因和最小改法；
- 不合入主线，直到老板完成最终验收。
