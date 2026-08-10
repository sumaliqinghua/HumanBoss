import { describe, expect, it } from "vitest";
import { getCreateTaskBlockMessage, getCreateTaskBlockReason } from "./create-task-state";

describe("HumanBoss create task state", () => {
  it("explains why a new goal cannot be created", () => {
    expect(getCreateTaskBlockReason({ projectId: null, title: "Build table" })).toBe(
      "missing_project",
    );
    expect(getCreateTaskBlockMessage("missing_project")).toBe(
      "请先在 Paseo 创建或选择一个 Project",
    );

    expect(getCreateTaskBlockReason({ projectId: "project-1", title: " " })).toBe("missing_title");
    expect(getCreateTaskBlockMessage("missing_title")).toBe("请输入目标标题");
  });
});
