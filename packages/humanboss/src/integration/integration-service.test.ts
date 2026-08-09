import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GitGateway } from "./git-gateway.js";
import type { PlaneGateway } from "../plane/gateway.js";
import type { PaseoGateway } from "../paseo/gateway.js";
import { HumanBossStore } from "../store.js";
import { IntegrationService } from "./integration-service.js";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true })));
});

describe("IntegrationService", () => {
  it("starts one integration agent per project and keeps the second job queued", async () => {
    const harness = await createHarness();
    await harness.service.enqueue("task_a");
    await harness.service.enqueue("task_b");

    await harness.service.reconcileProject("project_1");

    expect(harness.paseo.createAgent).toHaveBeenCalledTimes(1);
    const state = await harness.store.read();
    expect(state.projects.project_1?.integrationLockJobId).not.toBeNull();
    expect(
      Object.values(state.integrationJobs)
        .map((job) => job.status)
        .sort(),
    ).toEqual(["queued", "running"]);
  });

  it("requires the boss when the main checkout is dirty", async () => {
    const harness = await createHarness({ mainStatus: " M package.json\n" });
    await harness.service.enqueue("task_a");

    await harness.service.reconcileProject("project_1");

    expect(harness.paseo.createAgent).not.toHaveBeenCalled();
    expect((await harness.store.read()).tasks.task_a?.lastError).toContain(
      "main checkout is dirty",
    );
  });

  it("marks a stopped integration merged only after Git ancestry verification", async () => {
    const onTaskMerged = vi.fn(async () => undefined);
    const harness = await createHarness({ integrationAgentStatus: "idle", onTaskMerged });
    const job = await harness.service.enqueue("task_a");
    await harness.service.reconcileProject("project_1");

    await harness.service.reconcileProject("project_1");

    expect(harness.git.isAncestor).toHaveBeenCalledWith("/repos/app", "source-a", "main");
    expect((await harness.store.read()).integrationJobs[job.jobId]).toMatchObject({
      status: "merged",
      mergeCommit: "main-after",
    });
    expect(onTaskMerged).toHaveBeenCalledWith("task_a");
  });

  it("fails a stopped integration when the source commit is not on main", async () => {
    const harness = await createHarness({
      integrationAgentStatus: "idle",
      sourceIsAncestor: false,
    });
    const job = await harness.service.enqueue("task_a");
    await harness.service.reconcileProject("project_1");

    await harness.service.reconcileProject("project_1");

    const state = await harness.store.read();
    expect(state.integrationJobs[job.jobId]?.status).toBe("failed");
    expect(state.projects.project_1?.integrationLockJobId).toBeNull();
    expect(state.tasks.task_a?.lastError).toContain("not on main");
  });

  it("reconciles a persisted running job without creating another agent", async () => {
    const harness = await createHarness({ integrationAgentStatus: "running" });
    await harness.service.enqueue("task_a");
    await harness.service.reconcileProject("project_1");
    harness.paseo.createAgent.mockClear();

    await harness.service.reconcileProject("project_1");

    expect(harness.paseo.createAgent).not.toHaveBeenCalled();
    expect((await harness.store.read()).projects.project_1?.integrationLockJobId).not.toBeNull();
  });
});

async function createHarness(
  options: {
    mainStatus?: string;
    integrationAgentStatus?: string;
    sourceIsAncestor?: boolean;
    onTaskMerged?: (taskId: string) => Promise<void>;
  } = {},
) {
  const directory = await mkdtemp(join(tmpdir(), "humanboss-integration-"));
  directories.push(directory);
  const store = new HumanBossStore(join(directory, "state.json"));
  await store.mutate((state) => {
    state.projects.project_1 = {
      id: "project_1",
      planeWorkspaceSlug: "acme",
      planeProjectId: "project_1",
      paseoServerId: "server_1",
      repoPath: "/repos/app",
      mainBranch: "main",
      planningWorkspaceId: "workspace_main",
      integrationLockJobId: null,
      createdAt: "2026-08-09T02:00:00.000Z",
      updatedAt: "2026-08-09T02:00:00.000Z",
    };
    state.tasks.task_a = task("task_a", "/worktrees/a", "humanboss/app-1");
    state.tasks.task_b = task("task_b", "/worktrees/b", "humanboss/app-2");
  });
  const paseo = createPaseo(options.integrationAgentStatus ?? "running");
  const git = {
    getHead: vi.fn(async (repoPath: string, ref?: string) => {
      if (repoPath === "/worktrees/a") return "source-a";
      if (repoPath === "/worktrees/b") return "source-b";
      return ref === "main" ? "main-after" : "main-before";
    }),
    getBranch: vi.fn(async (repoPath: string) =>
      repoPath.endsWith("/a") ? "humanboss/app-1" : "humanboss/app-2",
    ),
    getStatusPorcelain: vi.fn(async () => options.mainStatus ?? ""),
    getDiffSummary: vi.fn(async () => ""),
    isAncestor: vi.fn(async () => options.sourceIsAncestor ?? true),
  } satisfies GitGateway;
  const plane = createPlane();
  return {
    store,
    paseo,
    git,
    plane,
    service: new IntegrationService({
      store,
      paseo,
      git,
      plane,
      onTaskMerged: options.onTaskMerged,
      now: () => new Date("2026-08-09T07:00:00.000Z"),
      idFactory: (() => {
        let index = 0;
        return () => `job_${++index}`;
      })(),
    }),
  };
}

function task(id: string, cwd: string, branch: string) {
  return {
    id,
    planeProjectId: "project_1",
    planeWorkItemId: `wi_${id}`,
    startPolicy: { kind: "manual" as const },
    manualPaused: false,
    planningWorkspaceId: "workspace_main",
    taskWorkspaceId: `workspace_${id}`,
    taskWorkspaceCwd: cwd,
    taskBranch: branch,
    agentIds: [],
    activeWriterAgentId: null,
    autoMerge: true,
    artifactDirectory: `/artifacts/${id}`,
    integrationJobId: null,
    lastError: null,
    createdAt: "2026-08-09T02:00:00.000Z",
    updatedAt: "2026-08-09T02:00:00.000Z",
  };
}

function createPaseo(status: string): PaseoGateway & {
  createAgent: ReturnType<typeof vi.fn<PaseoGateway["createAgent"]>>;
} {
  return {
    connect: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    ensureProjectWorkspace: vi.fn(),
    createWorktreeWorkspace: vi.fn(),
    createAgent: vi.fn(async () => "integration_agent"),
    send: vi.fn(async () => undefined),
    cancelAndWait: vi.fn(async () => undefined),
    getAgent: vi.fn(async (agentId) => ({
      id: agentId,
      status,
      requiresAttention: false,
    })),
    subscribe: vi.fn(() => () => undefined),
  };
}

function createPlane(): PlaneGateway {
  return {
    listProjects: vi.fn(),
    listWorkItems: vi.fn(),
    getWorkItem: vi.fn(),
    createWorkItem: vi.fn(),
    updateWorkItem: vi.fn(),
    addComment: vi.fn(async () => undefined),
  };
}
