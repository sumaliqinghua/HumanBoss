import { describe, expect, it } from "vitest";
import type { TaskBinding } from "../domain.js";
import { projectTaskPhase } from "./phase.js";

describe("projectTaskPhase", () => {
  it("gives manual pause precedence over running agents and integration", () => {
    expect(
      projectTaskPhase({
        task: createTask({ manualPaused: true }),
        writerAgent: { status: "running", requiresAttention: false },
        integrationStatus: "running",
        dependencySatisfied: true,
        hasPlan: true,
        hasReview: true,
        hasCodeChanges: true,
        gitVerifiedMerged: false,
      }),
    ).toBe("paused");
  });

  it("waits for a merged dependency before considering the writer", () => {
    expect(
      projectTaskPhase({
        task: createTask({
          startPolicy: { kind: "afterTaskMerged", predecessorTaskId: "task_a" },
        }),
        writerAgent: { status: "running", requiresAttention: false },
        integrationStatus: null,
        dependencySatisfied: false,
        hasPlan: true,
        hasReview: false,
        hasCodeChanges: false,
        gitVerifiedMerged: false,
      }),
    ).toBe("waiting_dependency");
  });

  it("projects execution, boss attention, review, planning, and discussion in order", () => {
    const base = {
      task: createTask(),
      integrationStatus: null,
      dependencySatisfied: true,
      hasCodeChanges: false,
      gitVerifiedMerged: false,
    } as const;

    expect(
      projectTaskPhase({
        ...base,
        writerAgent: { status: "running", requiresAttention: false },
        hasPlan: true,
        hasReview: true,
      }),
    ).toBe("executing");
    expect(
      projectTaskPhase({
        ...base,
        writerAgent: { status: "idle", requiresAttention: true },
        hasPlan: true,
        hasReview: true,
      }),
    ).toBe("needs_boss");
    expect(
      projectTaskPhase({
        ...base,
        writerAgent: { status: "idle", requiresAttention: false },
        hasPlan: true,
        hasReview: true,
      }),
    ).toBe("reviewable");
    expect(
      projectTaskPhase({
        ...base,
        writerAgent: null,
        hasPlan: true,
        hasReview: false,
      }),
    ).toBe("planned");
    expect(
      projectTaskPhase({
        ...base,
        writerAgent: null,
        hasPlan: false,
        hasReview: false,
      }),
    ).toBe("discussing");
  });

  it("requires verified Git ancestry before reporting merged", () => {
    const base = {
      task: createTask(),
      writerAgent: null,
      integrationStatus: "merged" as const,
      dependencySatisfied: true,
      hasPlan: true,
      hasReview: true,
      hasCodeChanges: true,
    };
    expect(projectTaskPhase({ ...base, gitVerifiedMerged: false })).toBe("needs_boss");
    expect(projectTaskPhase({ ...base, gitVerifiedMerged: true })).toBe("merged");
  });
});

function createTask(overrides: Partial<TaskBinding> = {}): TaskBinding {
  return {
    id: "task_1",
    planeProjectId: "project_1",
    planeWorkItemId: "work_item_1",
    startPolicy: { kind: "manual" },
    manualPaused: false,
    planningWorkspaceId: null,
    taskWorkspaceId: null,
    agentIds: [],
    activeWriterAgentId: null,
    autoMerge: false,
    artifactDirectory: "/tmp/task_1",
    integrationJobId: null,
    lastError: null,
    createdAt: "2026-08-09T00:00:00.000Z",
    updatedAt: "2026-08-09T00:00:00.000Z",
    ...overrides,
  };
}
