# HumanBoss Agent Skill

HumanBoss 是 Paseo 的 Task 观察层。开始工作前不要依赖聊天记忆，先查询当前 Task：

```bash
npm run humanboss -- task context TASK_ID --json
npm run humanboss -- task next TASK_ID --json
```

执行规则：

1. `plan.json` 是计划唯一事实源；不要再创建或更新 `plan.md` checklist。
2. 复杂目标由 Agent 自行决定是否先讨论、生成 PRD/assumptions/plan，再执行；简单目标可以直接执行。
3. 每完成一个可验证步骤，用 `plan item set` 更新对应 item，并带上刚刚读取的 `revision`：

   ```bash
   npm run humanboss -- plan item set TASK_ID ITEM_ID --status done --expected-revision REVISION
   ```

4. 需要老板看成品时，使用 `boss_acceptance` item，填写 `description`、`commands`、`urls`、`checks`、`knownLimitations`，状态改为 `waiting_boss`，然后停止当前回合等待老板。
5. 老板要求修改时，在当前 Paseo 会话继续执行；若老板指定另一个会话，先由老板手动停止原会话。HumanBoss 不维护主会话/子会话或 writer 锁。
6. 需要了解同一 Task 的其他会话时：

   ```bash
   npm run humanboss -- session list --task TASK_ID --json
   npm run humanboss -- workspace list --task TASK_ID --json
   ```

7. `plan item set` 返回 revision conflict 时，重新查询 `task plan`，合并最新内容后重试，不要覆盖其他会话的更新。
