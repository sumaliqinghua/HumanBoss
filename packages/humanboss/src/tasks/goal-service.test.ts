import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArtifactService } from "../artifacts/artifact-service.js";
import type { PlaneGateway } from "../plane/gateway.js";
import type { PaseoGateway } from "../paseo/gateway.js";
import { HumanBossStore } from "../store.js";
import { GoalService } from "./goal-service.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true })),
  );
});

describe("GoalService", () => {
  it("creates a worktree before the discussion agent for an immediate task", async () => {
    const harness = await createGoalHarness();

    const result = await harness.service.createGoal({
      projectId: "project_1",
      title: "新增搜索",
      startPolicy: { kind: "immediate" },
    });

    const worktreeCall = harness.paseo.createWorktreeWorkspace.mock.invocationCallOrder[0]!;
    const agentCall = harness.paseo.createAgent.mock.invocationCallOrder[0]!;
    expect(worktreeCall).toBeLessThan(agentCall);
    expect(harness.paseo.createWorktreeWorkspace).toHaveBeenCalledWith(
      expect.objectContaining({
        branchName: "humanboss/app-1-task",
        worktreeSlug: "app-1-task",
      }),
    );
    expect(result).toEqual({ taskId: "work_item_1", agentId: "agent_1" });
    expect((await harness.store.read()).tasks.work_item_1).toMatchObject({
      taskWorkspaceId: "workspace_task",
      taskWorkspaceCwd: "/worktrees/work-item-1",
      activeWriterAgentId: "agent_1",
    });
  });

  it("uses the planning workspace and does not create a task worktree while blocked", async () => {
    const harness = await createGoalHarness({ withPredecessor: true });

    await harness.service.createGoal({
      projectId: "project_1",
      title: "依赖新数据模型",
      startPolicy: { kind: "afterTaskMerged", predecessorTaskId: "task_a" },
    });

    expect(harness.paseo.createWorktreeWorkspace).not.toHaveBeenCalled();
    expect(harness.paseo.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        purpose: "discussion",
        workspaceId: "workspace_main",
        cwd: "/repos/app",
      }),
    );
    expect((await harness.store.read()).tasks.work_item_1.activeWriterAgentId).toBeNull();
  });

  it("starts a manual task through its existing writer", async () => {
    const harness = await createGoalHarness();
    const { taskId, agentId } = await harness.service.createGoal({
      projectId: "project_1",
      title: "Manual search",
      startPolicy: { kind: "manual" },
    });

    await expect(harness.service.startExecution(taskId)).resolves.toEqual({ agentId });

    expect(harness.paseo.send).toHaveBeenCalledWith(
      agentId,
      expect.stringContaining("按已确认的 plan.md"),
    );
  });

  it("keeps the Plane mapping and records a safe retryable error after Paseo fails", async () => {
    const harness = await createGoalHarness();
    harness.paseo.createWorktreeWorkspace.mockRejectedValue(new Error("worktree failed"));

    await expect(
      harness.service.createGoal({
        projectId: "project_1",
        title: "Broken task",
        startPolicy: { kind: "manual" },
      }),
    ).rejects.toThrow("worktree failed");

    expect((await harness.store.read()).tasks.work_item_1).toMatchObject({
      planeWorkItemId: "work_item_1",
      lastError: "worktree failed",
    });
  });
});

async function createGoalHarness(options: { withPredecessor?: boolean } = {}) {
  const directory = await mkdtemp(join(tmpdir(), "humanboss-goal-"));
  temporaryDirectories.push(directory);
  const store = new HumanBossStore(join(directory, "state.json"));
  await store.mutate((state) => {
    state.planeCache.projects.project_1 = {
      id: "project_1",
      name: "App",
      identifier: "APP",
    };
    state.planeCache.workItemsByProject.project_1 = {};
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
    if (options.withPredecessor) {
      state.tasks.task_a = {
        id: "task_a",
        planeProjectId: "project_1",
        planeWorkItemId: "work_item_a",
        startPolicy: { kind: "manual" },
        manualPaused: false,
        planningWorkspaceId: "workspace_main",
        taskWorkspaceId: "workspace_a",
        agentIds: [],
        activeWriterAgentId: null,
        autoMerge: false,
        artifactDirectory: join(directory, "artifacts", "task_a"),
        integrationJobId: null,
        lastError: null,
        createdAt: "2026-08-09T02:00:00.000Z",
        updatedAt: "2026-08-09T02:00:00.000Z",
      };
    }
  });
  const plane = createPlaneGateway();
  const paseo = createPaseoGateway();
  const artifacts = new ArtifactService({ artifactsRoot: join(directory, "artifacts") });
  return {
    store,
    plane,
    paseo,
    service: new GoalService({
      store,
      plane,
      paseo,
      artifacts,
      now: () => new Date("2026-08-09T04:00:00.000Z"),
    }),
  };
}

function createPlaneGateway(): PlaneGateway & {
  createWorkItem: ReturnType<typeof vi.fn<PlaneGateway["createWorkItem"]>>;
} {
  return {
    listProjects: vi.fn(),
    listWorkItems: vi.fn(),
    getWorkItem: vi.fn(),
    createWorkItem: vi.fn(async (_projectId, input) => ({
      id: "work_item_1",
      sequenceId: 1,
      name: input.name,
      stateId: null,
    })),
    updateWorkItem: vi.fn(),
    addComment: vi.fn(async () => undefined),
  };
}

function createPaseoGateway(): PaseoGateway & {
  createWorktreeWorkspace: ReturnType<typeof vi.fn<PaseoGateway["createWorktreeWorkspace"]>>;
  createAgent: ReturnType<typeof vi.fn<PaseoGateway["createAgent"]>>;
  send: ReturnType<typeof vi.fn<PaseoGateway["send"]>>;
} {
  return {
    connect: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    ensureProjectWorkspace: vi.fn(),
    createWorktreeWorkspace: vi.fn(async () => ({
      workspaceId: "workspace_task",
      cwd: "/worktrees/work-item-1",
    })),
    createAgent: vi.fn(async () => "agent_1"),
    send: vi.fn(async () => undefined),
    cancelAndWait: vi.fn(async () => undefined),
    getAgent: vi.fn(),
    subscribe: vi.fn(() => () => undefined),
  };
}
