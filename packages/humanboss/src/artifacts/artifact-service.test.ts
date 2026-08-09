import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ArtifactConflictError, ArtifactService } from "./artifact-service.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true })),
  );
});

describe("ArtifactService", () => {
  it("writes response artifacts and returns a checklist snapshot", async () => {
    const service = await createService();

    await service.writeResponse(
      "task_1",
      '<humanboss-artifact path="PRD.md"># Goal</humanboss-artifact>\n' +
        '<humanboss-artifact path="plan.md">- [x] Model\n- [ ] UI</humanboss-artifact>',
    );

    const snapshot = await service.read("task_1");
    expect(snapshot.prd?.content).toBe("# Goal");
    expect(snapshot.checklist).toMatchObject({ completed: 1, total: 2 });
  });

  it("rejects unknown paths and symbolic-link escapes", async () => {
    const service = await createService();
    await expect(service.write("task_1", "../outside.md", "bad")).rejects.toThrow(
      "Unsupported artifact path",
    );

    const taskDirectory = service.getTaskDirectory("task_1");
    const outside = await mkdtemp(join(tmpdir(), "humanboss-artifact-outside-"));
    temporaryDirectories.push(outside);
    await mkdir(taskDirectory, { recursive: true });
    await symlink(join(outside, "escaped.md"), join(taskDirectory, "plan.md"));

    await expect(service.write("task_1", "plan.md", "bad")).rejects.toThrow("symbolic link");
  });

  it("materializes missing files but stops instead of overwriting a conflict", async () => {
    const service = await createService();
    const workspace = await mkdtemp(join(tmpdir(), "humanboss-artifact-workspace-"));
    temporaryDirectories.push(workspace);
    await service.write("task_1", "PRD.md", "# Goal");
    await service.write("task_1", "plan.md", "- [ ] Build");

    await service.materializeToWorkspace("task_1", workspace);
    expect(await readFile(join(workspace, "PRD.md"), "utf8")).toBe("# Goal");

    await writeFile(join(workspace, "plan.md"), "- [ ] Different", "utf8");
    await expect(service.materializeToWorkspace("task_1", workspace)).rejects.toBeInstanceOf(
      ArtifactConflictError,
    );
    expect(await readFile(join(workspace, "plan.md"), "utf8")).toBe("- [ ] Different");
  });
});

async function createService(): Promise<ArtifactService> {
  const directory = await mkdtemp(join(tmpdir(), "humanboss-artifacts-"));
  temporaryDirectories.push(directory);
  return new ArtifactService({ artifactsRoot: directory });
}
