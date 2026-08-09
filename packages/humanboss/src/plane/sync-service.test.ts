import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HumanBossStore } from "../store.js";
import type { PlaneGateway } from "./gateway.js";
import { PlaneSyncService } from "./sync-service.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true })),
  );
});

describe("PlaneSyncService", () => {
  it("persists one cache snapshot for projects and their work items", async () => {
    const store = await createStore();
    const gateway = createGateway();
    const service = new PlaneSyncService({
      gateway,
      store,
      now: () => new Date("2026-08-09T01:02:03.000Z"),
    });

    const result = await service.refreshOrCached();

    expect(result.stale).toBe(false);
    expect(result.cache.projects.project_1).toMatchObject({ name: "App" });
    expect(result.cache.workItemsByProject.project_1.wi_1).toMatchObject({ name: "Build UI" });
    expect((await store.read()).planeCache.fetchedAt).toBe("2026-08-09T01:02:03.000Z");
  });

  it("returns the persisted cache as stale when Plane is temporarily unavailable", async () => {
    const store = await createStore();
    const healthy = new PlaneSyncService({ gateway: createGateway(), store });
    await healthy.refreshOrCached();

    const unavailableGateway = createGateway();
    unavailableGateway.listProjects = vi.fn(async () => {
      throw new Error("offline");
    });
    const unavailable = new PlaneSyncService({ gateway: unavailableGateway, store });

    const result = await unavailable.refreshOrCached();

    expect(result.stale).toBe(true);
    expect(result.cache.projects.project_1.name).toBe("App");
  });

  it("rethrows the Plane error when no cache has ever been saved", async () => {
    const store = await createStore();
    const gateway = createGateway();
    gateway.listProjects = vi.fn(async () => {
      throw new Error("offline");
    });
    const service = new PlaneSyncService({ gateway, store });

    await expect(service.refreshOrCached()).rejects.toThrow("offline");
  });
});

async function createStore(): Promise<HumanBossStore> {
  const directory = await mkdtemp(join(tmpdir(), "humanboss-plane-sync-"));
  temporaryDirectories.push(directory);
  return new HumanBossStore(join(directory, "state.json"));
}

function createGateway(): PlaneGateway {
  return {
    listProjects: vi.fn(async () => [{ id: "project_1", name: "App", identifier: "APP" }]),
    listWorkItems: vi.fn(async () => [
      {
        id: "wi_1",
        sequenceId: 1,
        name: "Build UI",
        stateId: "state_1",
        labelIds: [],
      },
    ]),
    getWorkItem: vi.fn(),
    createWorkItem: vi.fn(),
    updateWorkItem: vi.fn(),
    addComment: vi.fn(),
  };
}
