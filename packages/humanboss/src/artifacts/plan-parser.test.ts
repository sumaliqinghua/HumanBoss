import { describe, expect, it } from "vitest";
import { parsePlanChecklist } from "./plan-parser.js";

describe("parsePlanChecklist", () => {
  it("preserves plan order and nesting without inventing task records", () => {
    const result = parsePlanChecklist(`
- [x] 建立模型
- [ ] 接入 Plane
  - [x] 拉取项目
  - [ ] 同步任务
`);

    expect(result.completed).toBe(2);
    expect(result.total).toBe(4);
    expect(result.items[1]?.children[1]).toMatchObject({
      text: "同步任务",
      checked: false,
    });
  });

  it("returns an empty checklist when the plan is missing", () => {
    expect(parsePlanChecklist(null)).toEqual({ items: [], completed: 0, total: 0 });
  });
});
