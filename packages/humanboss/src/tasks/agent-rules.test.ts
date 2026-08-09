import { describe, expect, it } from "vitest";
import { buildTaskAgentPrompt } from "./agent-rules.js";

describe("buildTaskAgentPrompt", () => {
  it("lets Codex judge complexity and requires artifact blocks in planning-only mode", () => {
    const prompt = buildTaskAgentPrompt({
      goal: "Add search",
      planningOnly: true,
      artifactDirectory: "/tmp/task_1",
    });

    expect(prompt).toContain("自行判断任务复杂度");
    expect(prompt).toContain("高影响且不明确");
    expect(prompt).toContain("不得修改项目文件");
    expect(prompt).toContain('<humanboss-artifact path="PRD.md">');
    expect(prompt).not.toContain("字数");
  });
});
