import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArtifactService } from "./artifacts/artifact-service.js";
import { createHumanBossHttpServer } from "./http/server.js";
import { IntegrationService } from "./integration/integration-service.js";
import { LocalGitGateway } from "./integration/git-gateway.js";
import type { PaseoGateway } from "./paseo/gateway.js";
import { PlaneClient } from "./plane/client.js";
import { PlaneSyncService } from "./plane/sync-service.js";
import { ProjectBindingService } from "./projects/project-binding-service.js";
import { HumanBossStore } from "./store.js";
import { GoalService } from "./tasks/goal-service.js";
import { TaskScheduler } from "./tasks/scheduler.js";

const execFileAsync = promisify(execFile);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

describe("HumanBoss V1 control loop", () => {
  it("merges A into main, starts dependent B, and leaves manually paused C blocked", async () => {
    const root = await mkdtemp(join(tmpdir(), "humanboss-flow-"));
    cleanups.push(() => rm(root, { recursive: true }));
    const repo = await createRepository(root);
    const planeServer = await createFakePlane();
    cleanups.push(planeServer.close);
    const store = new HumanBossStore(join(root, "state.json"));
    const plane = new PlaneClient({
      baseUrl: planeServer.url,
      apiKey: "test-token",
      workspaceSlug: "acme",
    });
    await new PlaneSyncService({ gateway: plane, store }).refreshOrCached();
    const paseo = new GitBackedPaseo(repo, join(root, "worktrees"));
    await new ProjectBindingService({
      store,
      paseo,
      planeWorkspaceSlug: "acme",
    }).bind({
      planeProjectId: "project_1",
      paseoServerId: "server_1",
      repoPath: repo,
      mainBranch: "main",
    });
    const artifacts = new ArtifactService({ artifactsRoot: join(root, "artifacts") });
    const goals = new GoalService({ store, plane, paseo, artifacts });
    const git = new LocalGitGateway();
    const scheduler = new TaskScheduler({ store, artifacts, paseo, git, plane });
    const integration = new IntegrationService({
      store,
      paseo,
      git,
      plane,
      onTaskMerged: async () => scheduler.reconcileAll(),
    });

    const taskA = await goals.createGoal({
      projectId: "project_1",
      title: "Foundation",
      startPolicy: { kind: "immediate" },
      autoMerge: true,
    });
    const taskB = await goals.createGoal({
      projectId: "project_1",
      title: "Dependent",
      startPolicy: { kind: "afterTaskMerged", predecessorTaskId: taskA.taskId },
    });
    const taskC = await goals.createGoal({
      projectId: "project_1",
      title: "Paused dependent",
      startPolicy: { kind: "afterTaskMerged", predecessorTaskId: taskA.taskId },
    });
    await store.mutate((state) => {
      state.tasks[taskC.taskId]!.manualPaused = true;
    });
    expect((await store.read()).tasks[taskB.taskId]?.taskWorkspaceId).toBeNull();

    const taskAState = (await store.read()).tasks[taskA.taskId]!;
    await writeFile(join(taskAState.taskWorkspaceCwd!, "feature.txt"), "foundation\n", "utf8");
    await gitCommand(taskAState.taskWorkspaceCwd!, ["add", "feature.txt"]);
    await gitCommand(taskAState.taskWorkspaceCwd!, ["commit", "-m", "foundation"]);

    await integration.enqueue(taskA.taskId);
    await integration.reconcileProject("project_1");
    await integration.reconcileProject("project_1");

    const state = await store.read();
    expect(state.integrationJobs[state.tasks[taskA.taskId]!.integrationJobId!]).toMatchObject({
      status: "merged",
    });
    expect(state.tasks[taskB.taskId]).toMatchObject({
      taskWorkspaceId: expect.any(String),
      activeWriterAgentId: expect.any(String),
    });
    expect(state.tasks[taskC.taskId]?.taskWorkspaceId).toBeNull();
    expect(await readFile(join(repo, "feature.txt"), "utf8")).toBe("foundation\n");

    const http = createHumanBossHttpServer({
      hostname: "127.0.0.1",
      port: 0,
      allowedOrigins: [],
      store,
      artifacts,
      actions: emptyActions(paseo, git),
    });
    await http.listen();
    cleanups.push(() => http.close());
    const snapshot = await (await fetch(`${http.url}/api/v1/snapshot`)).json();
    expect(snapshot.tasks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: taskA.taskId, phase: "merged" }),
        expect.objectContaining({ id: taskB.taskId, phase: "executing" }),
        expect.objectContaining({ id: taskC.taskId, phase: "paused" }),
      ]),
    );
  });
});

class GitBackedPaseo implements PaseoGateway {
  private counter = 0;
  private readonly statuses = new Map<string, string>();
  constructor(
    private readonly repo: string,
    private readonly worktreesRoot: string,
  ) {}
  async connect() {}
  async close() {}
  async ensureProjectWorkspace() {
    return "workspace_main";
  }
  async createWorktreeWorkspace(input: Parameters<PaseoGateway["createWorktreeWorkspace"]>[0]) {
    const cwd = join(this.worktreesRoot, input.worktreeSlug);
    await gitCommand(this.repo, ["worktree", "add", "-b", input.branchName, cwd, input.baseBranch]);
    return { workspaceId: `workspace_${++this.counter}`, cwd };
  }
  async createAgent(input: Parameters<PaseoGateway["createAgent"]>[0]) {
    const agentId = `agent_${++this.counter}`;
    if (input.purpose === "integration") {
      const branch = /Source branch: (.+)/.exec(input.initialPrompt)?.[1];
      if (!branch) throw new Error("Integration prompt omitted source branch");
      await gitCommand(this.repo, ["merge", "--no-ff", branch, "-m", `merge ${branch}`]);
    }
    this.statuses.set(agentId, input.purpose === "execution" ? "running" : "idle");
    return agentId;
  }
  async send() {}
  async cancelAndWait(agentId: string) {
    this.statuses.set(agentId, "idle");
  }
  async getAgent(agentId: string) {
    return { id: agentId, status: this.statuses.get(agentId) ?? "idle", requiresAttention: false };
  }
  subscribe() {
    return () => undefined;
  }
}

async function createRepository(root: string): Promise<string> {
  const repo = join(root, "repo");
  await gitCommand(root, ["init", "-b", "main", repo]);
  await gitCommand(repo, ["config", "user.email", "humanboss@example.test"]);
  await gitCommand(repo, ["config", "user.name", "HumanBoss Test"]);
  await writeFile(join(repo, "README.md"), "base\n", "utf8");
  await gitCommand(repo, ["add", "README.md"]);
  await gitCommand(repo, ["commit", "-m", "base"]);
  return repo;
}

async function gitCommand(cwd: string, args: string[]): Promise<void> {
  await execFileAsync("git", args, { cwd });
}

async function createFakePlane() {
  let sequence = 0;
  const server = createServer((request, response) => {
    response.setHeader("Content-Type", "application/json");
    if (request.method === "GET" && request.url?.endsWith("/projects/?per_page=100")) {
      response.end(JSON.stringify([{ id: "project_1", name: "App", identifier: "APP" }]));
      return;
    }
    if (request.method === "GET" && request.url?.includes("/work-items/?per_page=100")) {
      response.end("[]");
      return;
    }
    if (request.method === "POST" && request.url?.endsWith("/work-items/")) {
      sequence += 1;
      response.end(
        JSON.stringify({
          id: `wi_${sequence}`,
          sequence_id: sequence,
          name: ["Foundation", "Dependent", "Paused dependent"][sequence - 1]!,
          state: null,
        }),
      );
      return;
    }
    response.statusCode = 201;
    response.end("{}");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Plane test server failed");
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      }),
  };
}

function emptyActions(paseo: PaseoGateway, git: LocalGitGateway) {
  return {
    bindProject: vi.fn(),
    unbindProject: vi.fn(),
    createGoal: vi.fn(),
    updatePolicy: vi.fn(),
    startTask: vi.fn(),
    pauseTask: vi.fn(),
    resumeTask: vi.fn(),
    createInquiry: vi.fn(),
    takeOver: vi.fn(),
    integrateTask: vi.fn(),
    getAgent: (agentId: string) => paseo.getAgent(agentId),
    getHead: (cwd: string) => git.getHead(cwd),
  };
}
