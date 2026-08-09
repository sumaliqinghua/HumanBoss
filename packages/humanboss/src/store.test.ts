import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { TaskBinding } from "./domain.js";
import { HumanBossStore } from "./store.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true })),
  );
});

describe("HumanBossStore", () => {
  it("returns an empty state when the file does not exist", async () => {
    const store = await createStore();

    await expect(store.read()).resolves.toMatchObject({ version: 1, revision: 0, tasks: {} });
  });

  it("serializes concurrent mutations without losing either update", async () => {
    const store = await createStore();

    await store.mutate((state) => {
      state.tasks.task_1 = createTaskBinding();
    });
    await Promise.all([
      store.mutate((state) => {
        state.tasks.task_1.activeWriterAgentId = "agent_a";
      }),
      store.mutate((state) => {
        state.tasks.task_1.autoMerge = true;
      }),
    ]);

    const saved = await store.read();
    expect(saved.revision).toBe(3);
    expect(saved.tasks.task_1.activeWriterAgentId).toBe("agent_a");
    expect(saved.tasks.task_1.autoMerge).toBe(true);
  });

  it("persists valid JSON and rejects corrupt state instead of resetting it", async () => {
    const { store, path } = await createStoreWithPath();
    await store.mutate((state) => {
      state.tasks.task_1 = createTaskBinding();
    });

    expect(JSON.parse(await readFile(path, "utf8"))).toMatchObject({ revision: 1 });

    await writeFile(path, "{broken", "utf8");
    await expect(store.read()).rejects.toThrow();
  });
});

async function createStore(): Promise<HumanBossStore> {
  return (await createStoreWithPath()).store;
}

async function createStoreWithPath(): Promise<{ store: HumanBossStore; path: string }> {
  const directory = await mkdtemp(join(tmpdir(), "humanboss-store-"));
  temporaryDirectories.push(directory);
  const path = join(directory, "nested", "state.json");
  return { store: new HumanBossStore(path), path };
}

function createTaskBinding(): TaskBinding {
  return {
    id: "task_1",
    planeProjectId: "project_1",
    planeWorkItemId: "work_item_1",
    startPolicy: { kind: "manual" },
    manualPaused: false,
    planningWorkspaceId: null,
    taskWorkspaceId: null,
    agentIds: [],
    activeWriterAgentId: null,
    autoMerge: false,
    artifactDirectory: "/tmp/humanboss/task_1",
    integrationJobId: null,
    lastError: null,
    createdAt: "2026-08-09T00:00:00.000Z",
    updatedAt: "2026-08-09T00:00:00.000Z",
  };
}
