export interface BuildTaskAgentPromptInput {
  goal: string;
  planningOnly: boolean;
  artifactDirectory: string;
  additionalContext?: string;
}

export function buildTaskAgentPrompt(input: BuildTaskAgentPromptInput): string {
  const rules = [
    `目标：${input.goal}`,
    "",
    "你负责自行判断任务复杂度，不使用机械阈值。",
    "遇到高影响且不明确的产品、数据或架构选择时，先向老板提问确认。",
    "简单任务可以说明简短方案后直接执行；复杂任务维护完整 PRD.md 和 plan.md。",
    "plan.md 的 checklist 是 HumanBoss 展示进度的唯一来源，执行中及时勾选。",
    "老板暂停任务后不得自行恢复，只有收到明确继续指令才可继续。",
    "达到可检查状态时维护 review.md，写明运行命令、URL、检查步骤和限制。",
    `任务 artifact 目录：${input.artifactDirectory}`,
  ];
  if (input.planningOnly) {
    rules.push(
      "",
      "当前是 planning-only 会话：不得修改项目文件或创建 Worktree。",
      "请在回复中返回完整闭合的 artifact blocks；HumanBoss 只接受以下格式：",
      '<humanboss-artifact path="PRD.md">完整 PRD 内容</humanboss-artifact>',
      '<humanboss-artifact path="plan.md">完整 Plan 内容</humanboss-artifact>',
      '<humanboss-artifact path="assumptions.md">完整假设记录</humanboss-artifact>',
    );
  }
  if (input.additionalContext) {
    rules.push("", "补充上下文：", input.additionalContext);
  }
  return rules.join("\n");
}
