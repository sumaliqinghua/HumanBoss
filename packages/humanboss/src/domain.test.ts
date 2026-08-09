import { describe, expect, it } from "vitest";
import {
  HumanBossStateSchema,
  PlanDocumentSchema,
  StartPolicySchema,
  TaskRecordSchema,
  createEmptyState,
} from "./domain.js";

describe("HumanBoss Paseo-native domain", () => {
  it("accepts a task with multiple workspaces and no copied session bindings", () => {
    const task = TaskRecordSchema.parse({
      id: "task_1",
      title: "重做登录模块",
      description: null,
      projectId: "project_1",
      workspaceIds: ["workspace_a", "workspace_b"],
      planPath: "/tmp/plan.json",
      artifactDirectory: "/tmp/task_1",
      launchConfig: {
        provider: "codex",
        model: null,
        modeId: null,
        thinkingOptionId: null,
        featureValues: {},
      },
      startPolicy: { kind: "immediate" },
      autoMerge: false,
      integrationJobId: null,
      priority: "medium",
      labels: [],
      plannedStart: null,
      plannedEnd: null,
      lastError: null,
      createdAt: "2026-08-09T00:00:00.000Z",
      updatedAt: "2026-08-09T00:00:00.000Z",
    });

    expect(task.workspaceIds).toEqual(["workspace_a", "workspace_b"]);
  });

  it("uses afterTaskMerged as the dependency policy", () => {
    expect(
      StartPolicySchema.parse({ kind: "afterTaskMerged", predecessorTaskId: "task_a" }),
    ).toEqual({ kind: "afterTaskMerged", predecessorTaskId: "task_a" });
  });

  it("validates plan items and counts only done items as complete", () => {
    const plan = PlanDocumentSchema.parse({
      version: 1,
      revision: 3,
      title: "登录模块",
      milestones: [
        {
          id: "m1",
          title: "实现",
          items: [
            { id: "m1-i1", title: "调查", kind: "execution", status: "done", dependsOn: [] },
            {
              id: "m1-acceptance",
              title: "老板验收",
              kind: "boss_acceptance",
              status: "waiting_boss",
              dependsOn: ["m1-i1"],
              description: "检查登录",
              commands: ["npm run dev"],
              urls: [],
              checks: ["成功登录"],
              knownLimitations: [],
            },
          ],
        },
      ],
    });

    expect(plan.milestones[0].items.filter((item) => item.status === "done")).toHaveLength(1);
  });

  it("rejects dependency cycles instead of exposing a false next item", () => {
    expect(() =>
      PlanDocumentSchema.parse({
        version: 1,
        revision: 0,
        title: "循环",
        milestones: [
          {
            id: "m1",
            title: "循环",
            items: [
              { id: "a", title: "A", kind: "execution", status: "todo", dependsOn: ["b"] },
              { id: "b", title: "B", kind: "execution", status: "todo", dependsOn: ["a"] },
            ],
          },
        ],
      }),
    ).toThrow(/dependency cycle/);
  });

  it("creates a versioned state without Plane cache or session bindings", () => {
    expect(HumanBossStateSchema.parse(createEmptyState())).toEqual({
      version: 2,
      revision: 0,
      projects: {},
      tasks: {},
      integrationJobs: {},
    });
  });
});
