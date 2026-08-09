# HumanBoss Task 观察与控制模型

## 设计问题

HumanBoss 如何在不重做 Paseo Workspace 和 Agent session 的前提下，让老板理解一个 Task 内多个 Workspace、多个会话和 AI 自主并行的进度？

## 已确认答案

```text
Project 1 ── N Task
Task 1 ── N Workspace
Workspace 1 ── N Agent session
Task 1 ── 1 plan.json
```

Task 是目标和进度记录；Workspace 是 Paseo 的代码环境；Agent session 是 Paseo 的独立对话。HumanBoss 不区分主会话/子会话，不把 Plan item 分派给 Agent，也不管理唯一写入会话。

## 执行方式

- Task 首次执行默认创建独立 Worktree；
- Agent 可按自己的 skill/rules 启动并行会话或其他 Worktree；
- 老板也可以手动新开、停止和继续 Paseo 会话；
- 同一 Workspace 内的会话共享文件和 Git 状态，不共享聊天上下文；
- HumanBoss 按 Task 的 Workspace 查询会话并汇总状态；
- 点击 Task 或 Workspace 后跳转 Paseo 原页面。

## 进度和验收

`plan.json` 是唯一计划事实源，包含执行项、依赖、里程碑和 `boss_acceptance`。HumanBoss 读取并投影 checklist，Agent Skill 通过 item 级 CLI mutation 更新；sidecar 串行写入并检查 `revision`，避免多个并行会话覆盖彼此的状态。

AI 到达 `boss_acceptance` 后填写验收描述、命令、URL 和检查项，将状态写为 `waiting_boss`，然后停止当前回合。老板验收通过后才允许 Task 进入 `completed`。

Task 阶段由 `plan.json` 与 Paseo 会话状态组合计算：规划中、执行中、等待继续、待老板验收、已完成、等待依赖或需要检查。

## CLI Skill

V1 提供 `humanboss task list/show/plan/context/next`、`humanboss workspace list/attach --task` 和 `humanboss session list --task`。CLI 只调用 HumanBoss Task API 与 Paseo 事实，不产生第二份状态；额外 Worktree 创建后必须 attach 到 Task，随后其中的会话自动被汇总。

## UI 决策

Tasks 是全宽控制中心。表格显示 Task、Project、阶段、Plan、验收、Workspace、会话、依赖和计划日期。展开 Task 显示 `plan.json`、验收说明、Workspace 和会话列表，不嵌入聊天，不显示 writer、主/子会话或 Plan item 负责人。

低保真原型：`.superpowers/brainstorm/14236-1786295309/content/task-multi-agent-v1.html?variant=plan`。

## 明确排除

- Plane 和旧 state 兼容；
- `activeWriterAgentId`；
- Task 级暂停/恢复和 A→B takeover；
- HumanBoss 自己的聊天、终端、Git 或运行预览；
- 自动识别普通 Paseo 会话属于哪个 Task；
- 每个 Plan item 一个独立 Task 或一个固定 Agent。
