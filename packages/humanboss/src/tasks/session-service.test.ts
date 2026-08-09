import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GitGateway } from "../integration/git-gateway.js";
import type { PaseoGateway } from "../paseo/gateway.js";
import { HumanBossStore } from "../store.js";
import { SessionService } from "./session-service.js";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true })));
});

describe("SessionService", () => {
  it("creates an inquiry without interrupting or replacing the writer", async () => {
    const harness = await createHarness();
    const result = await harness.service.createInquiry("task_1", "解释当前布局");

    expect(result.agentId).toBe("agent_b");
    expect(harness.paseo.cancelAndWait).not.toHaveBeenCalled();
    expect(harness.paseo.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: "inquiry", cwd: "/worktrees/task-1" }),
    );
    expect((await harness.store.read()).tasks.task_1.activeWriterAgentId).toBe("agent_a");
  });

  it("pauses first and keeps the writer when cancellation fails", async () => {
    const harness = await createHarness({ cancelError: new Error("provider refused") });

    await expect(harness.service.pause("task_1")).rejects.toThrow("provider refused");

    expect((await harness.store.read()).tasks.task_1).toMatchObject({
      manualPaused: true,
      activeWriterAgentId: "agent_a",
      lastError: "provider refused",
    });
  });

  it("restores pause when resume messaging fails", async () => {
    const harness = await createHarness({ manualPaused: true });
    harness.paseo.send.mockRejectedValue(new Error("send failed"));

    await expect(harness.service.resume("task_1")).rejects.toThrow("send failed");

    expect((await harness.store.read()).tasks.task_1.manualPaused).toBe(true);
  });

  it("moves the writer lease only after A is stopped and sends B a Git snapshot", async () => {
    const harness = await createHarness({ withInquiry: true });

    await harness.service.takeOver({
      taskId: "task_1",
      fromAgentId: "agent_a",
      toAgentId: "agent_b",
      prompt: "移动按钮",
    });

    expect(harness.paseo.cancelAndWait).toHaveBeenCalledWith("agent_a");
    expect((await harness.store.read()).tasks.task_1.activeWriterAgentId).toBe("agent_b");
    expect(harness.paseo.send).toHaveBeenCalledWith(
      "agent_b",
      expect.stringContaining("HEAD: abc123"),
    );
    expect(harness.paseo.send).toHaveBeenCalledWith("agent_b", expect.stringContaining("移动按钮"));
  });

  it("keeps A as writer when Paseo cannot confirm cancellation", async () => {
    const harness = await createHarness({
      withInquiry: true,
      cancelError: new Error("provider did not acknowledge cancellation"),
    });

    await expect(
      harness.service.takeOver({
        taskId: "task_1",
        fromAgentId: "agent_a",
        toAgentId: "agent_b",
        prompt: "移动按钮",
      }),
    ).rejects.toThrow("provider did not acknowledge");

    expect((await harness.store.read()).tasks.task_1.activeWriterAgentId).toBe("agent_a");
    expect(harness.paseo.send).not.toHaveBeenCalled();
  });
});

async function createHarness(
  options: {
    withInquiry?: boolean;
    cancelError?: Error;
    manualPaused?: boolean;
  } = {},
) {
  const directory = await mkdtemp(join(tmpdir(), "humanboss-session-"));
  directories.push(directory);
  const store = new HumanBossStore(join(directory, "state.json"));
  await store.mutate((state) => {
    state.tasks.task_1 = {
      id: "task_1",
      planeProjectId: "project_1",
      planeWorkItemId: "wi_1",
      startPolicy: { kind: "manual" },
      manualPaused: options.manualPaused ?? false,
      planningWorkspaceId: "workspace_main",
      taskWorkspaceId: "workspace_task",
      taskWorkspaceCwd: "/worktrees/task-1",
      taskBranch: "humanboss/app-1",
      agentIds: options.withInquiry ? ["agent_a", "agent_b"] : ["agent_a"],
      activeWriterAgentId: "agent_a",
      autoMerge: false,
      artifactDirectory: "/artifacts/task_1",
      integrationJobId: null,
      lastError: null,
      createdAt: "2026-08-09T02:00:00.000Z",
      updatedAt: "2026-08-09T02:00:00.000Z",
    };
    state.sessions.agent_a = session("agent_a", "execution");
    if (options.withInquiry) state.sessions.agent_b = session("agent_b", "inquiry");
  });
  const paseo = createPaseo(options.cancelError);
  const git = {
    getHead: vi.fn(async () => "abc123"),
    getBranch: vi.fn(async () => "humanboss/app-1"),
    getStatusPorcelain: vi.fn(async () => " M button.tsx\n"),
    getDiffSummary: vi.fn(async () => " button.tsx | 2 +-\n"),
    isAncestor: vi.fn(),
  } satisfies GitGateway;
  return {
    store,
    paseo,
    service: new SessionService({
      store,
      paseo,
      git,
      now: () => new Date("2026-08-09T06:00:00.000Z"),
    }),
  };
}

function session(agentId: string, purpose: "execution" | "inquiry") {
  return {
    agentId,
    taskId: "task_1",
    workspaceId: "workspace_task",
    purpose,
    createdAt: "2026-08-09T02:00:00.000Z",
    lastActivityAt: "2026-08-09T02:00:00.000Z",
  };
}

function createPaseo(cancelError?: Error): PaseoGateway & {
  createAgent: ReturnType<typeof vi.fn<PaseoGateway["createAgent"]>>;
  cancelAndWait: ReturnType<typeof vi.fn<PaseoGateway["cancelAndWait"]>>;
  send: ReturnType<typeof vi.fn<PaseoGateway["send"]>>;
} {
  return {
    connect: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    ensureProjectWorkspace: vi.fn(),
    createWorktreeWorkspace: vi.fn(),
    createAgent: vi.fn(async () => "agent_b"),
    send: vi.fn(async () => undefined),
    cancelAndWait: vi.fn(async () => {
      if (cancelError) throw cancelError;
    }),
    getAgent: vi.fn(async () => ({
      id: "agent_a",
      status: "running",
      requiresAttention: false,
    })),
    subscribe: vi.fn(() => () => undefined),
  };
}
