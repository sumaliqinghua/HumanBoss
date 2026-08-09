import { mkdtemp, rm } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArtifactService } from "../artifacts/artifact-service.js";
import { HumanBossStore } from "../store.js";
import { createHumanBossHttpServer } from "./server.js";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

describe("HumanBoss HTTP server", () => {
  it("rejects hostile Host and browser Origin headers", async () => {
    const server = await createHarness();
    expect(await requestStatus(`${server.url}/api/v1/snapshot`, { Host: "attacker.example" })).toBe(
      403,
    );
    expect(
      (
        await fetch(`${server.url}/api/v1/snapshot`, {
          headers: { Origin: "https://attacker.example" },
        })
      ).status,
    ).toBe(403);
  });

  it("returns health and one denormalized snapshot", async () => {
    const server = await createHarness({ withTask: true });
    expect(await (await fetch(`${server.url}/api/health`)).json()).toEqual({ ok: true });

    const snapshot = await (await fetch(`${server.url}/api/v1/snapshot`)).json();
    expect(snapshot).toMatchObject({
      projects: [{ id: "project_1", bound: true }],
      tasks: [
        {
          id: "task_1",
          title: "Search",
          phase: "planned",
          workspaceId: "workspace_main",
          checklist: { completed: 0, total: 1 },
        },
      ],
    });
  });

  it("validates JSON actions and returns the fixed safe error shape", async () => {
    const server = await createHarness();
    const response = await fetch(`${server.url}/api/v1/goals`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "" }),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "invalid_request", message: "Invalid request body" },
    });
  });

  it("sends an immediate SSE snapshot and removes disconnected clients", async () => {
    const server = await createHarness();
    const response = await fetch(`${server.url}/api/v1/events`);
    const reader = response.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);

    expect(first).toContain("event: snapshot");
    expect(first).toContain('"revision"');
    expect(server.server.sseClientCount).toBe(1);
    await reader.cancel();
    await waitFor(() => server.server.sseClientCount === 0);
  });
});

async function createHarness(options: { withTask?: boolean } = {}) {
  const directory = await mkdtemp(join(tmpdir(), "humanboss-http-"));
  const store = new HumanBossStore(join(directory, "state.json"));
  const artifacts = new ArtifactService({ artifactsRoot: join(directory, "artifacts") });
  if (options.withTask) {
    await artifacts.write("task_1", "plan.md", "- [ ] Build");
    await store.mutate((state) => {
      state.planeCache.projects.project_1 = {
        id: "project_1",
        name: "App",
        identifier: "APP",
      };
      state.planeCache.workItemsByProject.project_1 = {
        wi_1: { id: "wi_1", sequenceId: 1, name: "Search", stateId: null },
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
        createdAt: "2026-08-09T00:00:00.000Z",
        updatedAt: "2026-08-09T00:00:00.000Z",
      };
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
        artifactDirectory: artifacts.getTaskDirectory("task_1"),
        integrationJobId: null,
        lastError: null,
        createdAt: "2026-08-09T00:00:00.000Z",
        updatedAt: "2026-08-09T00:00:00.000Z",
      };
    });
  }
  const server = createHumanBossHttpServer({
    hostname: "127.0.0.1",
    port: 0,
    allowedOrigins: ["http://localhost:8081"],
    store,
    artifacts,
    actions: {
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
    },
  });
  await server.listen();
  cleanups.push(async () => {
    await server.close();
    await rm(directory, { recursive: true });
  });
  return { server, url: server.url };
}

async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 1_000;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting for SSE cleanup");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function requestStatus(url: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const outgoing = request(url, { headers }, (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    outgoing.on("error", reject);
    outgoing.end();
  });
}
