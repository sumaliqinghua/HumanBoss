import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArtifactService } from "../artifacts/artifact-service.js";
import type { GitGateway } from "../integration/git-gateway.js";
import type { PlaneGateway } from "../plane/gateway.js";
import type { PaseoGateway } from "../paseo/gateway.js";
import { HumanBossStore } from "../store.js";
import { TaskScheduler } from "./scheduler.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true })),
  );
});

describe("TaskScheduler", () => {
  it("creates the dependent worktree only after the predecessor merge commit is on main", async () => {
    const harness = await createSchedulerHarness({ isAncestor: true });

    await harness.scheduler.reconcileTask("task_b");

    expect(harness.git.isAncestor).toHaveBeenCalledWith("/repos/app", "abc123", "main");
    expect(harness.paseo.createWorktreeWorkspace).toHaveBeenCalledWith(
      expect.objectContaining({ baseBranch: "main" }),
    );
    expect(harness.paseo.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: "execution" }),
    );
    expect((await harness.store.read()).tasks.task_b).toMatchObject({
      taskWorkspaceId: "workspace_b",
      activeWriterAgentId: "agent_b",
      lastError: null,
    });
  });

  it("does not unlock a manually paused task", async () => {
    const harness = await createSchedulerHarness({ manualPaused: true, isAncestor: true });

    await harness.scheduler.reconcileTask("task_b");

    expect(harness.paseo.createWorktreeWorkspace).not.toHaveBeenCalled();
  });

  it("does not unlock when the recorded merge commit is absent from main", async () => {
    const harness = await createSchedulerHarness({ isAncestor: false });

    await harness.scheduler.reconcileTask("task_b");

    expect(harness.paseo.createWorktreeWorkspace).not.toHaveBeenCalled();
  });

  it("coalesces concurrent reconciliation for the same task", async () => {
    const harness = await createSchedulerHarness({ isAncestor: true });

    await Promise.all([
      harness.scheduler.reconcileTask("task_b"),
      harness.scheduler.reconcileTask("task_b"),
    ]);

    expect(harness.paseo.createWorktreeWorkspace).toHaveBeenCalledOnce();
  });

  it("records an artifact conflict and does not start an execution agent", async () => {
    const harness = await createSchedulerHarness({ isAncestor: true });
    await harness.artifacts.write("task_b", "plan.md", "- [ ] Approved");
    await mkdir(harness.workspaceCwd, { recursive: true });
    await writeFile(join(harness.workspaceCwd, "plan.md"), "- [ ] Different", "utf8");

    await harness.scheduler.reconcileTask("task_b");

    expect(harness.paseo.createAgent).not.toHaveBeenCalled();
    expect((await harness.store.read()).tasks.task_b.lastError).toContain("differs");
  });
});

async function createSchedulerHarness(options: { manualPaused?: boolean; isAncestor: boolean }) {
  const directory = await mkdtemp(join(tmpdir(), "humanboss-scheduler-"));
  temporaryDirectories.push(directory);
  const store = new HumanBossStore(join(directory, "state.json"));
  const artifacts = new ArtifactService({ artifactsRoot: join(directory, "artifacts") });
  const workspaceCwd = join(directory, "worktree-b");
  await store.mutate((state) => {
    state.planeCache.projects.project_1 = {
      id: "project_1",
      name: "App",
      identifier: "APP",
    };
    state.planeCache.workItemsByProject.project_1 = {
      work_item_b: {
        id: "work_item_b",
        sequenceId: 2,
        name: "Dependent",
        stateId: null,
      },
    };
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
    state.tasks.task_a = task("task_a", "work_item_a", { integrationJobId: "job_a" });
    state.tasks.task_b = task("task_b", "work_item_b", {
      manualPaused: options.manualPaused ?? false,
      startPolicy: { kind: "afterTaskMerged", predecessorTaskId: "task_a" },
      artifactDirectory: artifacts.getTaskDirectory("task_b"),
    });
    state.integrationJobs.job_a = {
      id: "job_a",
      taskId: "task_a",
      projectId: "project_1",
      sourceBranch: "humanboss/app-1",
      sourceCommit: "source123",
      baseCommit: "base123",
      agentId: null,
      status: "merged",
      mergeCommit: "abc123",
      error: null,
      createdAt: "2026-08-09T02:00:00.000Z",
      updatedAt: "2026-08-09T02:00:00.000Z",
    };
  });
  const paseo = createPaseoGateway(workspaceCwd);
  const git = {
    getHead: vi.fn(),
    getBranch: vi.fn(),
    getStatusPorcelain: vi.fn(),
    getDiffSummary: vi.fn(),
    isAncestor: vi.fn(async () => options.isAncestor),
  } satisfies GitGateway;
  const plane = createPlaneGateway();
  return {
    store,
    artifacts,
    paseo,
    workspaceCwd,
    git,
    scheduler: new TaskScheduler({
      store,
      artifacts,
      paseo,
      git,
      plane,
      now: () => new Date("2026-08-09T05:00:00.000Z"),
    }),
  };
}

function task(id: string, workItemId: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    planeProjectId: "project_1",
    planeWorkItemId: workItemId,
    startPolicy: { kind: "manual" as const },
    manualPaused: false,
    planningWorkspaceId: "workspace_main",
    taskWorkspaceId: null,
    agentIds: [],
    activeWriterAgentId: null,
    autoMerge: false,
    artifactDirectory: `/tmp/${id}`,
    integrationJobId: null,
    lastError: null,
    createdAt: "2026-08-09T02:00:00.000Z",
    updatedAt: "2026-08-09T02:00:00.000Z",
    ...overrides,
  };
}

function createPaseoGateway(workspaceCwd: string): PaseoGateway & {
  createWorktreeWorkspace: ReturnType<typeof vi.fn<PaseoGateway["createWorktreeWorkspace"]>>;
  createAgent: ReturnType<typeof vi.fn<PaseoGateway["createAgent"]>>;
} {
  return {
    connect: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    ensureProjectWorkspace: vi.fn(),
    createWorktreeWorkspace: vi.fn(async () => ({
      workspaceId: "workspace_b",
      cwd: workspaceCwd,
    })),
    createAgent: vi.fn(async () => "agent_b"),
    send: vi.fn(async () => undefined),
    cancelAndWait: vi.fn(async () => undefined),
    getAgent: vi.fn(),
    subscribe: vi.fn(() => () => undefined),
  };
}

function createPlaneGateway(): PlaneGateway {
  return {
    listProjects: vi.fn(),
    listWorkItems: vi.fn(),
    getWorkItem: vi.fn(),
    createWorkItem: vi.fn(),
    updateWorkItem: vi.fn(),
    addComment: vi.fn(async () => undefined),
  };
}
