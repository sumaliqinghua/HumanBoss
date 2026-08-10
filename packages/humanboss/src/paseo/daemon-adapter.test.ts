import { describe, expect, it } from "vitest";
import { mapRuntimeEvent, PaseoDaemonAdapter, type PaseoDaemonDriver } from "./daemon-adapter.js";

describe("PaseoDaemonAdapter startup", () => {
  it("fails with an actionable error when the daemon never completes the handshake", async () => {
    let closeCalls = 0;
    const driver = createDriver({
      connect: () => new Promise<void>(() => undefined),
      close: async () => {
        closeCalls += 1;
      },
    });
    const adapter = new PaseoDaemonAdapter(driver, { connectTimeoutMs: 5 });

    await expect(adapter.connect()).rejects.toThrow(/Paseo daemon did not respond within 5ms/);
    expect(closeCalls).toBe(1);
  });
});

describe("Paseo daemon runtime events", () => {
  it("preserves project updates so HumanBoss can resync projects", () => {
    expect(
      mapRuntimeEvent({
        type: "project.update",
        payload: { kind: "remove", projectId: "project-1" },
      }),
    ).toEqual({ type: "project_update" });
  });
});

function createDriver(overrides: Partial<PaseoDaemonDriver> = {}): PaseoDaemonDriver {
  return {
    connect: async () => undefined,
    close: async () => undefined,
    openProject: async () => ({ workspace: null, error: null }),
    createWorkspace: async () => ({ workspace: null, error: null }),
    createAgent: async () => ({ id: "agent", status: "idle", requiresAttention: false }),
    sendAgentMessage: async () => undefined,
    cancelAgent: async () => undefined,
    fetchAgent: async () => null,
    fetchWorkspaces: async () => [],
    fetchAgents: async () => [],
    fetchProjects: async () => [],
    subscribeAgentUpdates: () => () => undefined,
    subscribe: () => () => undefined,
    ...overrides,
  };
}
