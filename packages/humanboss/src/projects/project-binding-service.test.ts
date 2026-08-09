import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PaseoGateway } from "../paseo/gateway.js";
import { HumanBossStore } from "../store.js";
import { ProjectBindingService } from "./project-binding-service.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true })),
  );
});

describe("ProjectBindingService", () => {
  it("binds one cached Plane Project to a Paseo project Workspace", async () => {
    const store = await createStoreWithPlaneProject();
    const paseo = createPaseoGateway();
    const service = new ProjectBindingService({
      store,
      paseo,
      planeWorkspaceSlug: "acme",
      now: () => new Date("2026-08-09T02:00:00.000Z"),
    });

    const binding = await service.bind({
      planeProjectId: "project_1",
      paseoServerId: "server_1",
      repoPath: "/repos/app",
      mainBranch: "main",
    });

    expect(paseo.ensureProjectWorkspace).toHaveBeenCalledWith({
      repoPath: "/repos/app",
      title: "App",
    });
    expect(binding).toMatchObject({
      id: "project_1",
      planeWorkspaceSlug: "acme",
      planeProjectId: "project_1",
      planningWorkspaceId: "workspace_main",
    });
    expect((await store.read()).projects.project_1).toEqual(binding);
  });

  it("rejects a Plane Project that is not in the synchronized cache", async () => {
    const store = await createStoreWithPlaneProject();
    const service = new ProjectBindingService({
      store,
      paseo: createPaseoGateway(),
      planeWorkspaceSlug: "acme",
    });

    await expect(
      service.bind({
        planeProjectId: "missing",
        paseoServerId: "server_1",
        repoPath: "/repos/app",
        mainBranch: "main",
      }),
    ).rejects.toThrow("Plane Project missing");
  });

  it.each([
    ["repoPath", { repoPath: "   ", mainBranch: "main" }],
    ["mainBranch", { repoPath: "/repos/app", mainBranch: "   " }],
  ])("rejects an empty %s", async (_field, values) => {
    const store = await createStoreWithPlaneProject();
    const service = new ProjectBindingService({
      store,
      paseo: createPaseoGateway(),
      planeWorkspaceSlug: "acme",
    });

    await expect(
      service.bind({
        planeProjectId: "project_1",
        paseoServerId: "server_1",
        ...values,
      }),
    ).rejects.toThrow("must not be empty");
  });

  it("updates an existing binding without replacing its creation time", async () => {
    const store = await createStoreWithPlaneProject();
    const paseo = createPaseoGateway();
    let now = new Date("2026-08-09T02:00:00.000Z");
    const service = new ProjectBindingService({
      store,
      paseo,
      planeWorkspaceSlug: "acme",
      now: () => now,
    });
    await service.bind({
      planeProjectId: "project_1",
      paseoServerId: "server_1",
      repoPath: "/repos/app",
      mainBranch: "main",
    });
    now = new Date("2026-08-09T03:00:00.000Z");

    const binding = await service.bind({
      planeProjectId: "project_1",
      paseoServerId: "server_2",
      repoPath: "/repos/app-v2",
      mainBranch: "trunk",
    });

    expect(binding).toMatchObject({
      paseoServerId: "server_2",
      repoPath: "/repos/app-v2",
      mainBranch: "trunk",
      createdAt: "2026-08-09T02:00:00.000Z",
      updatedAt: "2026-08-09T03:00:00.000Z",
    });
  });

  it("refuses to unbind a Project that still has tasks", async () => {
    const store = await createStoreWithPlaneProject();
    const paseo = createPaseoGateway();
    const service = new ProjectBindingService({
      store,
      paseo,
      planeWorkspaceSlug: "acme",
    });
    await service.bind({
      planeProjectId: "project_1",
      paseoServerId: "server_1",
      repoPath: "/repos/app",
      mainBranch: "main",
    });
    await store.mutate((state) => {
      state.tasks.task_1 = {
        id: "task_1",
        planeProjectId: "project_1",
        planeWorkItemId: "wi_1",
        startPolicy: { kind: "manual" },
        manualPaused: false,
        planningWorkspaceId: "workspace_main",
        taskWorkspaceId: null,
        agentIds: [],
        activeWriterAgentId: null,
        autoMerge: false,
        artifactDirectory: "/tmp/task_1",
        integrationJobId: null,
        lastError: null,
        createdAt: "2026-08-09T02:00:00.000Z",
        updatedAt: "2026-08-09T02:00:00.000Z",
      };
    });

    await expect(service.unbind("project_1")).rejects.toThrow("still has tasks");
    expect((await store.read()).projects.project_1).toBeDefined();
  });

  it("removes an unused Project binding", async () => {
    const store = await createStoreWithPlaneProject();
    const service = new ProjectBindingService({
      store,
      paseo: createPaseoGateway(),
      planeWorkspaceSlug: "acme",
    });
    await service.bind({
      planeProjectId: "project_1",
      paseoServerId: "server_1",
      repoPath: "/repos/app",
      mainBranch: "main",
    });

    await service.unbind("project_1");

    expect((await store.read()).projects.project_1).toBeUndefined();
  });
});

async function createStoreWithPlaneProject(): Promise<HumanBossStore> {
  const directory = await mkdtemp(join(tmpdir(), "humanboss-project-binding-"));
  temporaryDirectories.push(directory);
  const store = new HumanBossStore(join(directory, "state.json"));
  await store.mutate((state) => {
    state.planeCache.projects.project_1 = {
      id: "project_1",
      name: "App",
      identifier: "APP",
    };
    state.planeCache.workItemsByProject.project_1 = {};
    state.planeCache.fetchedAt = "2026-08-09T01:00:00.000Z";
  });
  return store;
}

function createPaseoGateway(): PaseoGateway & {
  ensureProjectWorkspace: ReturnType<typeof vi.fn<PaseoGateway["ensureProjectWorkspace"]>>;
} {
  return {
    connect: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    ensureProjectWorkspace: vi.fn(async () => "workspace_main"),
    createWorktreeWorkspace: vi.fn(),
    createAgent: vi.fn(),
    send: vi.fn(async () => undefined),
    cancelAndWait: vi.fn(async () => undefined),
    getAgent: vi.fn(),
    subscribe: vi.fn(() => () => undefined),
  };
}
