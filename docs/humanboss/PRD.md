# HumanBoss 产品需求文档

> 版本：1.3（Paseo-native / Task 观察与控制中心）<br>
> 状态：设计已确认，等待书面规格复核<br>
> 更新日期：2026-08-09<br>
> 原型：`.superpowers/brainstorm/14236-1786295309/content/task-multi-agent-v1.html`

## 1. 一句话定义

HumanBoss 是 Paseo 的 Task 控制层：它把多个 Project、Task、`plan.json` 和 Paseo 当前会话状态汇总成可查询的控制中心，同时让老板可以跳转到 Paseo 原有 Workspace 继续对话、验收和微操。

HumanBoss 不重新实现 Project、Workspace、Worktree、Agent、聊天、终端、文件、浏览器或 Git 状态。

## 2. 已确认的产品原则

| 决策               | V1 规则                                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------------------------------- |
| 以 Paseo 为底座    | 尽可能少改 Paseo 原有 Project / Workspace / Agent 模块，方便同步上游更新                                        |
| Task 是管理对象    | Task 表示老板想完成的目标，不等于 Workspace，也不等于会话                                                       |
| Task 支持多个会话  | 一个 Task 可以关联多个 Workspace 和多个 Agent session；HumanBoss 不区分主会话/子会话                            |
| Agent 自主拆分     | 老板不预先指定会话数量，也不为 Plan item 指定 Agent；Agent 可按自己的 skill/rules 开启并行会话                  |
| 默认隔离           | Task 首次执行默认创建独立 Worktree；需要并行写代码时由 Agent 或老板再创建其他 Worktree                          |
| 不自动合并         | Worktree 结果默认停下等待老板；只有明确开启自动集成才创建 Integration Agent                                     |
| Plan 是进度来源    | `plan.json` 是机器解析的计划和验收事实源，Tasks 页面只做投影，不另建 Subtask 数据库                             |
| 验收是 Plan 项     | 老板验收表示为 `boss_acceptance` 类型的 Plan item，AI 到达该项后自行停止并给出验收描述                          |
| Paseo 负责会话控制 | 停止、继续、打开对话、查看 Workspace/Git/终端使用 Paseo 原有能力；HumanBoss 不实现 Task 级写入锁或 A→B 接管协议 |
| CLI 可查询         | 为 Agent 和本地脚本提供 HumanBoss CLI Skill，用于查询 Task、Plan、Workspace 和会话                              |
| 不兼容旧实现       | 删除不需要的 Plane、旧 state、ProjectBinding 和 takeover 设计，不做迁移兼容                                     |

## 3. 领域关系

```text
Paseo Project：长期项目根和项目分组
└── HumanBoss Task：老板想完成的目标
    ├── plan.json：执行步骤、依赖、里程碑和老板验收项
    ├── Workspace 0..N：具体 cwd / branch / Worktree
    │   └── Agent session 0..N：独立对话和执行实例
    └── Task artifact：PRD、Assumptions、Review 等任务文档
```

四个概念分别回答不同问题：

| 概念          | 含义                                 | V1 事实来源              |
| ------------- | ------------------------------------ | ------------------------ |
| Project       | 这批代码属于哪个长期项目             | Paseo Project Registry   |
| Task          | 老板最终要得到什么结果               | HumanBoss TaskRecord     |
| Workspace     | Agent 在哪一份代码、哪个分支工作     | Paseo Workspace Registry |
| Agent session | 哪一次独立对话正在读写某个 Workspace | Paseo Agent runtime      |

一个 Task 通常只有一个主 Worktree，但可以有多个并行 Worktree。一个 Workspace 可以有多个独立会话；这些会话共享文件和 Git 状态，但不共享聊天上下文。

Task 与会话的归属优先通过 Workspace 关联推导：Task 关联的 Workspace 中后来新开的 Paseo 会话也自动计入该 Task。由 Tasks 页面创建的 Workspace 自动归属新 Task；只有尚未关联任何 Task 的普通 Paseo Workspace，其会话在未来 Task Assistant 加入前不会被自动猜测归属。

## 4. 典型流程

### 4.1 发起目标

老板在某个 Project 的 Tasks 页面点击“新目标”，输入自然语言目标。创建流程复用 Paseo 现有的 Project、Isolation、Branch、Provider、Model、Mode 和 Feature 控件。

HumanBoss 创建 TaskRecord 后，按启动策略创建 Paseo Workspace 和 Agent session。老板不需要输入 `npm run dev`；Agent 负责判断项目命令，并把命令和验收说明写入任务文档或 `plan.json` 的验收项。

### 4.2 讨论、规划和执行

执行深度由 Agent 的 skill/rules 决定：

- 简单任务可以简短说明后直接执行；
- 复杂任务先讨论目标、生成 PRD 和 `plan.json`，再继续执行；
- 老板可以选择让会话停在规划阶段，之后从 Paseo 继续；
- 老板不需要在 HumanBoss 中点击一串固定审批按钮。

主 Agent 可以自行创建并行会话或子进程。HumanBoss 只轮询和汇总 Paseo 事实，不分派 Plan item，不区分主会话/子会话，也不要求老板提前决定会话数量。

### 4.3 中途问询和修改

老板可以在同一 Task 的另一个 Paseo Agent tab 中问询，不影响正在运行的会话。新会话不继承原聊天上下文，但可以读取：

- 当前 Workspace 文件和 Git diff；
- `prd.md`、`plan.json`、`assumptions.md`；
- HumanBoss CLI Skill 提供的 Task 摘要。

如果老板确认要修改，直接在该会话中发送修改要求；老板可以手动停止原会话，之后继续当前会话。HumanBoss 不做 A→B 原子接管，不维护唯一 writer 锁。

### 4.4 到达验收点

Agent 将可验收步骤写成 `boss_acceptance` Plan item，并填写 `description`、`commands`、`urls`、`checks` 和 `knownLimitations`。前置执行项完成后：

1. Agent 将验收项状态写为 `waiting_boss`；
2. Agent 停止当前回合或进入等待；
3. Tasks 页面显示验收描述；
4. 老板跳转 Paseo Workspace 执行命令、打开 URL 或查看成品；
5. 老板在当前会话中发送“通过”或修改意见；
6. 通过后 Agent 继续后续 Plan；修改时 Plan 返回 `in_progress`。

“全部 checklist 已勾选”只表示 AI 认为执行步骤完成；老板验收项通过后，Task 才能显示 `completed`。

### 4.5 依赖和合入

`afterTaskMerged` 的默认含义是前置 Task 的 source commit 已经被 Git 验证进入目标主线。前置 Task 未合入时，后置 Task 可以存在和显示，但不创建执行 Worktree。

Task 默认不自动合入。显式开启 `autoMerge` 后，HumanBoss 才为该 Project 创建串行 Integration Agent；合入成功由 Git 验证，成功后解锁后置 Task。

## 5. `plan.json` 规范

### 5.1 文件位置

每个 Task 有一个唯一 `planPath`。在没有执行 Workspace 的规划阶段，文件位于 HumanBoss 的 Task artifact 目录；执行 Workspace 创建后，Agent Skill 通过 `humanboss task context` 获得该路径。V1 不维护 `plan.md` 和 `plan.json` 两套事实源。

### 5.2 最小结构

```json
{
  "version": 1,
  "revision": 4,
  "title": "重做登录模块",
  "milestones": [
    {
      "id": "m1",
      "title": "登录功能实现",
      "items": [
        {
          "id": "m1-i1",
          "title": "调查现有登录流程",
          "kind": "execution",
          "status": "done",
          "dependsOn": []
        },
        {
          "id": "m1-acceptance",
          "title": "老板验收登录功能",
          "kind": "boss_acceptance",
          "status": "waiting_boss",
          "description": "请打开登录页，验证成功登录、错误密码和退出登录。",
          "commands": ["npm run dev"],
          "urls": ["http://localhost:3000"],
          "checks": ["成功登录", "错误密码提示", "退出登录"]
        }
      ]
    }
  ]
}
```

允许的 `kind`：`execution`、`boss_acceptance`、`decision`。允许的 `status`：`todo`、`in_progress`、`done`、`blocked`、`waiting_boss`、`rejected`。

HumanBoss 负责校验 JSON、计算完成数、识别当前待验收项和展示解析错误；Agent Skill 负责按规则更新状态。HumanBoss 不替 Agent 猜测 checklist 是否完成。

多个会话可能同时推进一个 Task，因此 Agent 不应各自重写完整 JSON 文件。Skill 默认使用 HumanBoss CLI 的 item 级更新命令；sidecar 串行执行更新并递增 `revision`。版本冲突时 CLI 要求 Agent 重新读取最新 Plan，避免并行会话覆盖彼此的勾选结果。直接手工修改文件仍允许，但必须通过 schema 校验。

## 6. Task 状态投影

Task 状态由 `plan.json` 和 Paseo 运行事实计算，不要求老板手动维护一套状态：

| 条件                     | 投影状态             |
| ------------------------ | -------------------- |
| 没有有效 `plan.json`     | `planning`           |
| 有未完成项且有会话运行   | `executing`          |
| 有未完成项但没有会话运行 | `paused_or_waiting`  |
| 下一项为 `waiting_boss`  | `reviewable`         |
| 所有执行项和验收项通过   | `completed`          |
| JSON 解析失败或引用失效  | `needs_attention`    |
| 等待前置 Task 合入主线   | `waiting_dependency` |

Tasks 表格显示：Task、Project、阶段、Plan 完成数、待老板验收、关联 Workspace 数量、运行中会话数量、依赖和计划日期。不会显示“当前 writer”“最近由哪个会话更新”等容易制造错误心智模型的字段。

## 7. CLI Skill

HumanBoss 提供本地 Agent 可调用的 CLI Skill，CLI 复用同一套 Task API 和 Paseo 查询，不建立第二份状态：

```bash
humanboss task list [--project <projectId>] [--status <status>]
humanboss task show <taskId>
humanboss task plan <taskId>
humanboss task context <taskId>
humanboss plan init <taskId> --file <draft.json>
humanboss plan item set <taskId> <itemId> --status <status> [--expected-revision <n>]
humanboss session list --task <taskId>
humanboss workspace list --task <taskId>
humanboss workspace attach --task <taskId> <workspaceId>
humanboss task next <taskId>
```

查询结果至少包含 Task 摘要、Plan 完成数、验收描述、关联 Workspace、会话标题/状态和下一步。CLI 不要求 Agent 区分主会话/子会话。`plan init/item set` 是为并行会话提供的窄写入接口，不允许 CLI 任意覆盖 Task state。初始 Workspace 在创建 Task 时自动关联；Agent 或老板额外创建 Worktree 后，通过 `workspace attach` 把它加入 Task，之后其中的会话会自动出现在查询结果中。

## 8. Tasks 控制中心

Tasks 是独立全宽页面，不嵌入 Paseo `WorkspaceScreen`。左侧 Paseo Project / Workspace 导航保留不变。

### 表格视图

默认列：Task、Project、阶段、Plan、验收、Workspace、会话、依赖、优先级、计划日期、更新时间。

支持：按 Project/阶段/优先级分组，排序、筛选、列显示/隐藏和保存视图。Workspace 和会话字段来自 Paseo，只读；点击 Task 或 Workspace 跳转 Paseo 原页面。

### Plan 展开

展开 Task 后显示：

- `plan.json` 的里程碑和 checklist；
- 完成数、阻塞项和验收项；
- 验收项的命令、URL、检查描述和已知限制；
- 关联 Workspace 列表；
- 关联会话列表及运行状态；
- 打开 Paseo Workspace 的入口。

不显示聊天内容，不显示每个 Plan item 的固定 Agent 负责人。

### Gantt

Gantt 只管理 Task 的计划日期和依赖，不管理 Agent 资源、不计算工时、不修改 Workspace。点击时间条跳转 Task 关联的 Paseo Workspace。

## 9. 同步和错误处理

- Paseo Project、Workspace、Agent 状态通过 Paseo client 读取；
- Task 和 `plan.json` 通过 HumanBoss sidecar 读取；
- sidecar 监听文件变化并提供快照；App 可按短间隔刷新快照，不能直接读取任意 Workspace 文件；
- `plan.json` 缺失、格式错误或引用的 Workspace 已归档时，显示 `needs_attention`，不伪造进度；
- Paseo 断线时保留最后快照，禁用打开/停止等运行时动作；
- 不重新实现 Paseo 的 Git、分支、终端和服务状态。

## 10. 非目标

V1 不实现：

- Plane、外部工单系统或第二套 Project 数据；
- 主会话/子会话权限模型；
- `activeWriterAgentId`、Task 级写入锁和 A→B takeover；
- HumanBoss 自己的聊天窗口、终端和预览运行台；
- 每个 Plan item 一个独立 Task；
- 自动推断普通 Paseo 会话属于哪个 Task（后续由 Task Assistant 负责）；
- 复杂审批状态机、资源容量、工时和关键路径计算；
- 旧 Plane state、旧 API 和旧 UI 兼容层。

## 11. V1 验收标准

1. 可在一个 Project 下创建多个 Task，并在 Tasks 表格汇总查看；
2. 一个 Task 可以关联多个 Workspace 和多个 Paseo Agent session；
3. 主 Agent 可自行开启并行会话，HumanBoss 只汇总数量和状态；
4. `plan.json` checklist 实时投影，`boss_acceptance` 到达时显示验收说明；
5. 老板可从 Task 跳转 Paseo Workspace，不需要在 Tasks 页面重复聊天；
6. CLI Skill 能查询 Task、Plan、Workspace 和会话；
7. 前置 Task 未成功合入主线前，后置 Task 不创建执行 Workspace；
8. 默认不自动合入，显式开启后才创建串行 Integration Agent；
9. Paseo 重启或 HumanBoss sidecar 重启后，Task 关联和进度仍可恢复；
10. 不需要 Plane 地址、Plane Token 或旧实现兼容配置。
