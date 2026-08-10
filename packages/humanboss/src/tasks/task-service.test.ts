import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ArtifactService } from "../artifacts/artifact-service.js";
import type { TaskRecord } from "../domain.js";
import type {
  PaseoAgentSnapshot,
  PaseoGateway,
  PaseoProjectSnapshot,
  PaseoRuntimeEvent,
  PaseoWorkspaceSnapshot,
} from "../paseo/gateway.js";
import { HumanBossStore } from "../store.js";
import { TaskService } from "./task-service.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true })),
  );
});

describe("TaskService", () => {
  it("creates a default plan.json before starting execution", async () => {
    const { service, store } = await createService();
    await service.createProject({
      id: "project_1",
      name: "Fragment Article",
      repoPath: "/repo",
      mainBranch: "main",
      paseoServerId: "local",
    });

    const created = await service.createTask({
      projectId: "project_1",
      title: "看看当前还需要实现什么",
      startPolicy: { kind: "manual" },
    });

    const task = (await store.read()).tasks[created.taskId];
    expect(task).toBeDefined();
    const plan = JSON.parse(await readFile(task!.planPath, "utf8"));
    expect(plan).toMatchObject({
      version: 1,
      revision: 0,
      title: "看看当前还需要实现什么",
      milestones: [
        {
          id: "m1-planning",
          items: [
            { id: "m1-define-plan", status: "in_progress" },
            { id: "m1-boss-acceptance", kind: "boss_acceptance", status: "todo" },
          ],
        },
      ],
    });
  });

  it("clears pre-release tasks whose plan.json is missing instead of repairing them", async () => {
    const { service, store, artifactsRoot } = await createService();
    const artifactDirectory = join(artifactsRoot, "task_broken");
    await store.mutate((state) => {
      state.tasks.task_broken = createTaskRecord({
        id: "task_broken",
        planPath: join(artifactDirectory, "plan.json"),
        artifactDirectory,
      });
      state.tasks.task_ok = createTaskRecord({
        id: "task_ok",
        planPath: join(artifactsRoot, "task_ok", "plan.json"),
        artifactDirectory: join(artifactsRoot, "task_ok"),
      });
    });
    await mkdir(join(artifactsRoot, "task_ok"), { recursive: true });
    await writeFile(join(artifactsRoot, "task_ok", "plan.json"), defaultPlanContent(), "utf8");

    const removed = await service.clearTasksMissingPlan();

    expect(removed).toEqual(["task_broken"]);
    const state = await store.read();
    expect(state.tasks.task_broken).toBeUndefined();
    expect(state.tasks.task_ok).toBeDefined();
    await expect(access(join(artifactsRoot, "task_broken"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});

async function createService(): Promise<{
  service: TaskService;
  store: HumanBossStore;
  artifactsRoot: string;
}> {
  const directory = await mkdtemp(join(tmpdir(), "humanboss-task-service-"));
  temporaryDirectories.push(directory);
  const store = new HumanBossStore(join(directory, "state.json"));
  const artifactsRoot = join(directory, "artifacts");
  const service = new TaskService(
    store,
    createPaseoGateway(),
    new ArtifactService({ artifactsRoot }),
  );
  return { service, store, artifactsRoot };
}

function createTaskRecord(overrides: Partial<TaskRecord>): TaskRecord {
  return {
    id: "task",
    title: "旧任务",
    description: null,
    projectId: "project_1",
    workspaceIds: [],
    planPath: "/tmp/plan.json",
    artifactDirectory: "/tmp/task",
    launchConfig: {
      provider: "codex",
      model: null,
      modeId: null,
      thinkingOptionId: null,
      featureValues: {},
    },
    startPolicy: { kind: "manual" },
    autoMerge: false,
    integrationJobId: null,
    priority: "none",
    labels: [],
    plannedStart: null,
    plannedEnd: null,
    lastError: null,
    createdAt: "2026-08-10T00:00:00.000Z",
    updatedAt: "2026-08-10T00:00:00.000Z",
    ...overrides,
  };
}

function defaultPlanContent(): string {
  return JSON.stringify({
    version: 1,
    revision: 0,
    title: "旧任务",
    milestones: [
      {
        id: "m1-planning",
        title: "讨论与规划",
        items: [
          {
            id: "m1-define-plan",
            title: "确认目标并更新执行计划",
            kind: "execution",
            status: "in_progress",
            dependsOn: [],
          },
          {
            id: "m1-boss-acceptance",
            title: "老板验收",
            kind: "boss_acceptance",
            status: "todo",
            dependsOn: ["m1-define-plan"],
          },
        ],
      },
    ],
  });
}

function createPaseoGateway(): PaseoGateway {
  return {
    connect: async () => undefined,
    close: async () => undefined,
    ensureProjectWorkspace: async () => "workspace_1",
    createWorktreeWorkspace: async () => ({ workspaceId: "workspace_1", cwd: "/repo" }),
    createAgent: async () => "agent_1",
    send: async () => undefined,
    cancelAndWait: async () => undefined,
    getAgent: async () => ({
      id: "agent_1",
      workspaceId: "workspace_1",
      status: "idle",
      requiresAttention: false,
    }),
    listProjects: async (): Promise<PaseoProjectSnapshot[]> => [],
    listWorkspaces: async (): Promise<PaseoWorkspaceSnapshot[]> => [],
    listAgents: async (): Promise<PaseoAgentSnapshot[]> => [],
    subscribe: (_listener: (event: PaseoRuntimeEvent) => void) => () => undefined,
  };
}
