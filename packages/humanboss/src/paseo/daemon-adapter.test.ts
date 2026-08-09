import { describe, expect, it, vi } from "vitest";
import { PaseoDaemonAdapter, type PaseoDaemonDriver } from "./daemon-adapter.js";

describe("PaseoDaemonAdapter", () => {
  it("opens the repository as the reusable project Workspace", async () => {
    const driver = createDriver();
    driver.openProject.mockResolvedValue({
      workspace: { id: "workspace_main", cwd: "/repos/app" },
      error: null,
    });
    const adapter = new PaseoDaemonAdapter(driver);

    await expect(
      adapter.ensureProjectWorkspace({ repoPath: "/repos/app", title: "App" }),
    ).resolves.toBe("workspace_main");
    expect(driver.openProject).toHaveBeenCalledWith("/repos/app");
  });

  it("creates a branch-off Worktree Workspace through the existing Paseo request", async () => {
    const driver = createDriver();
    driver.createWorkspace.mockResolvedValue({
      workspace: {
        id: "workspace_1",
        projectId: "paseo_project_1",
        cwd: "/worktrees/task-1",
      },
      error: null,
    });
    const adapter = new PaseoDaemonAdapter(driver);

    await expect(
      adapter.createWorktreeWorkspace({
        repoPath: "/repos/app",
        paseoProjectId: "paseo_project_1",
        title: "APP-1 Search",
        branchName: "humanboss/app-1-search",
        baseBranch: "main",
        worktreeSlug: "app-1-search",
        firstPrompt: "Build search",
      }),
    ).resolves.toEqual({ workspaceId: "workspace_1", cwd: "/worktrees/task-1" });

    expect(driver.createWorkspace).toHaveBeenCalledWith({
      title: "APP-1 Search",
      firstAgentContext: { prompt: "Build search", attachments: [] },
      source: {
        kind: "worktree",
        cwd: "/repos/app",
        projectId: "paseo_project_1",
        action: "branch-off",
        refName: "main",
        baseBranch: "main",
        branchName: "humanboss/app-1-search",
        worktreeSlug: "app-1-search",
      },
    });
  });

  it("creates only Codex agents with HumanBoss labels", async () => {
    const driver = createDriver();
    driver.createAgent.mockResolvedValue({
      id: "agent_1",
      status: "idle",
      requiresAttention: false,
    });
    const adapter = new PaseoDaemonAdapter(driver);

    await expect(
      adapter.createAgent({
        provider: "codex",
        workspaceId: "workspace_1",
        cwd: "/worktrees/task-1",
        title: "Discuss search",
        purpose: "discussion",
        initialPrompt: "Discuss the goal",
        modeId: "plan",
        labels: { "humanboss.task-id": "task_1" },
      }),
    ).resolves.toBe("agent_1");

    expect(driver.createAgent).toHaveBeenCalledWith({
      provider: "codex",
      cwd: "/worktrees/task-1",
      workspaceId: "workspace_1",
      title: "Discuss search",
      modeId: "plan",
      initialPrompt: "Discuss the goal",
      labels: {
        "humanboss.task-id": "task_1",
        "humanboss.purpose": "discussion",
      },
    });
  });

  it("waits until Paseo reports the canceled agent is no longer running", async () => {
    const driver = createDriver();
    driver.fetchAgent
      .mockResolvedValueOnce({ id: "agent_a", status: "running", requiresAttention: false })
      .mockResolvedValueOnce({ id: "agent_a", status: "running", requiresAttention: false })
      .mockResolvedValueOnce({ id: "agent_a", status: "idle", requiresAttention: false });
    const adapter = new PaseoDaemonAdapter(driver, {
      cancellationPollIntervalMs: 0,
      cancellationTimeoutMs: 500,
    });

    await adapter.cancelAndWait("agent_a");

    expect(driver.cancelAgent).toHaveBeenCalledWith("agent_a");
    expect(driver.fetchAgent).toHaveBeenCalledTimes(3);
  });

  it("does not synthesize cancellation when Paseo rejects it", async () => {
    const driver = createDriver();
    driver.cancelAgent.mockRejectedValue(new Error("provider refused cancellation"));
    const adapter = new PaseoDaemonAdapter(driver);

    await expect(adapter.cancelAndWait("agent_a")).rejects.toThrow("provider refused");
    expect(driver.fetchAgent).not.toHaveBeenCalled();
  });

  it("rejects cancellation when Paseo never reports an authoritative stopped state", async () => {
    const driver = createDriver();
    driver.fetchAgent.mockResolvedValue({
      id: "agent_a",
      status: "running",
      requiresAttention: false,
    });
    const adapter = new PaseoDaemonAdapter(driver, {
      cancellationPollIntervalMs: 1,
      cancellationTimeoutMs: 5,
    });

    await expect(adapter.cancelAndWait("agent_a")).rejects.toThrow("Timed out");
  });

  it("delegates connection, messaging, lookup, and runtime subscriptions", async () => {
    const driver = createDriver();
    driver.fetchAgent.mockResolvedValue({
      id: "agent_a",
      status: "idle",
      requiresAttention: true,
    });
    const unsubscribe = vi.fn();
    driver.subscribe.mockReturnValue(unsubscribe);
    const adapter = new PaseoDaemonAdapter(driver);
    const listener = vi.fn();

    await adapter.connect();
    await adapter.send("agent_a", "Continue");
    await expect(adapter.getAgent("agent_a")).resolves.toEqual({
      id: "agent_a",
      status: "idle",
      requiresAttention: true,
    });
    expect(adapter.subscribe(listener)).toBe(unsubscribe);
    await adapter.close();

    expect(driver.connect).toHaveBeenCalledOnce();
    expect(driver.sendAgentMessage).toHaveBeenCalledWith("agent_a", "Continue");
    expect(driver.subscribe).toHaveBeenCalledWith(listener);
    expect(driver.close).toHaveBeenCalledOnce();
  });
});

function createDriver(): PaseoDaemonDriver & {
  openProject: ReturnType<typeof vi.fn<PaseoDaemonDriver["openProject"]>>;
  createWorkspace: ReturnType<typeof vi.fn<PaseoDaemonDriver["createWorkspace"]>>;
  createAgent: ReturnType<typeof vi.fn<PaseoDaemonDriver["createAgent"]>>;
  cancelAgent: ReturnType<typeof vi.fn<PaseoDaemonDriver["cancelAgent"]>>;
  fetchAgent: ReturnType<typeof vi.fn<PaseoDaemonDriver["fetchAgent"]>>;
  sendAgentMessage: ReturnType<typeof vi.fn<PaseoDaemonDriver["sendAgentMessage"]>>;
  subscribe: ReturnType<typeof vi.fn<PaseoDaemonDriver["subscribe"]>>;
} {
  return {
    connect: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    openProject: vi.fn(),
    createWorkspace: vi.fn(),
    createAgent: vi.fn(),
    sendAgentMessage: vi.fn(async () => undefined),
    cancelAgent: vi.fn(async () => undefined),
    fetchAgent: vi.fn(),
    subscribeAgentUpdates: vi.fn(() => () => undefined),
    subscribe: vi.fn(() => () => undefined),
  };
}
