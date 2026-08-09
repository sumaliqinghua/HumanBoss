import { describe, expect, it } from "vitest";
import { parsePlanChecklist, parsePlanDocument } from "./plan-parser.js";

const plan = JSON.stringify({
  version: 1,
  revision: 2,
  title: "登录模块",
  milestones: [
    {
      id: "m1",
      title: "实现",
      items: [
        { id: "m1-i1", title: "调查", kind: "execution", status: "done", dependsOn: [] },
        { id: "m1-i2", title: "编码", kind: "execution", status: "todo", dependsOn: ["m1-i1"] },
        {
          id: "m1-acceptance",
          title: "老板验收",
          kind: "boss_acceptance",
          status: "waiting_boss",
          dependsOn: ["m1-i2"],
          description: "检查登录",
          commands: ["npm run dev"],
          urls: [],
          checks: ["成功登录"],
          knownLimitations: [],
        },
      ],
    },
  ],
});

describe("parsePlanDocument", () => {
  it("parses plan.json and projects progress", () => {
    const result = parsePlanDocument(plan);
    expect(result.document.revision).toBe(2);
    expect(result.progress).toEqual({ completed: 1, total: 3 });
    expect(result.waitingBoss?.id).toBe("m1-acceptance");
  });

  it("returns an actionable error for invalid JSON", () => {
    expect(() => parsePlanDocument("{broken")).toThrow(/plan\.json/);
  });
});

describe("parsePlanChecklist", () => {
  it("projects JSON plan items in milestone order", () => {
    expect(parsePlanChecklist(plan)).toMatchObject({ completed: 1, total: 3 });
  });

  it("returns an empty checklist when the plan is missing", () => {
    expect(parsePlanChecklist(null)).toEqual({ items: [], completed: 0, total: 0 });
  });
});
