import { describe, expect, it } from "vitest";
import {
  HumanBossStateSchema,
  StartPolicySchema,
  TaskBindingSchema,
  createEmptyState,
} from "./domain.js";

describe("HumanBoss domain schemas", () => {
  it("accepts an afterTaskMerged policy with an explicit predecessor", () => {
    expect(
      StartPolicySchema.parse({ kind: "afterTaskMerged", predecessorTaskId: "task_a" }),
    ).toEqual({ kind: "afterTaskMerged", predecessorTaskId: "task_a" });
  });

  it("rejects incomplete task bindings", () => {
    expect(() =>
      TaskBindingSchema.parse({
        id: "task_1",
        startPolicy: { kind: "manual" },
      }),
    ).toThrow();
  });

  it("creates a versioned empty state with a persisted Plane cache", () => {
    const state = HumanBossStateSchema.parse(createEmptyState());

    expect(state).toEqual({
      version: 1,
      revision: 0,
      planeCache: {
        projects: {},
        workItemsByProject: {},
        fetchedAt: null,
      },
      projects: {},
      tasks: {},
      sessions: {},
      integrationJobs: {},
    });
  });
});
