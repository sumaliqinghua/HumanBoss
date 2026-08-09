import { describe, expect, it } from "vitest";
import { extractResponseArtifacts } from "./response-artifacts.js";

describe("extractResponseArtifacts", () => {
  it("extracts complete HumanBoss artifact blocks and ignores partial blocks", () => {
    const response = `
<humanboss-artifact path="PRD.md"># PRD
目标</humanboss-artifact>
<humanboss-artifact path="plan.md">- [ ] 实现</humanboss-artifact>
<humanboss-artifact path="review.md">unfinished
`;

    expect(extractResponseArtifacts(response)).toEqual([
      { path: "PRD.md", content: "# PRD\n目标" },
      { path: "plan.md", content: "- [ ] 实现" },
    ]);
  });
});
