import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArtifactService } from "./artifact-service.js";
import { ArtifactWatchService } from "./artifact-watch-service.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true })),
  );
});

describe("ArtifactWatchService", () => {
  it("publishes one debounced snapshot per content change and handles deletion", async () => {
    const directory = await mkdtemp(join(tmpdir(), "humanboss-watch-"));
    temporaryDirectories.push(directory);
    const artifacts = new ArtifactService({ artifactsRoot: directory });
    const onTaskChanged = vi.fn();
    const watcher = new ArtifactWatchService({
      artifacts,
      onTaskChanged,
      debounceMs: 20,
    });
    await watcher.watch({ taskId: "task_1" });

    await artifacts.write("task_1", "plan.md", "- [ ] Build");
    await waitFor(() => onTaskChanged.mock.calls.length === 1);
    expect(onTaskChanged.mock.calls[0]?.[1].checklist.total).toBe(1);

    await artifacts.remove("task_1", "plan.md");
    await waitFor(() => onTaskChanged.mock.calls.length === 2);
    expect(onTaskChanged.mock.calls[1]?.[1].checklist.total).toBe(0);

    watcher.stop();
  });
});

async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 1_000;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error("Timed out waiting for artifact watcher");
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
