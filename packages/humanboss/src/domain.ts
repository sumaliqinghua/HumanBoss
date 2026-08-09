import { z } from "zod";

const IdentifierSchema = z.string().trim().min(1);
const TimestampSchema = z.string().datetime();

export const TaskPhaseSchema = z.enum([
  "planning",
  "executing",
  "paused_or_waiting",
  "reviewable",
  "completed",
  "needs_attention",
  "waiting_dependency",
]);
export type TaskPhase = z.infer<typeof TaskPhaseSchema>;

export const StartPolicySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("immediate") }).strict(),
  z.object({ kind: z.literal("manual") }).strict(),
  z.object({ kind: z.literal("afterTaskMerged"), predecessorTaskId: IdentifierSchema }).strict(),
]);
export type StartPolicy = z.infer<typeof StartPolicySchema>;

export const AgentLaunchConfigSnapshotSchema = z
  .object({
    provider: IdentifierSchema,
    model: IdentifierSchema.nullable(),
    modeId: IdentifierSchema.nullable(),
    thinkingOptionId: IdentifierSchema.nullable(),
    featureValues: z.record(z.string(), z.unknown()),
  })
  .strict();
export type AgentLaunchConfigSnapshot = z.infer<typeof AgentLaunchConfigSnapshotSchema>;

export const ProjectRecordSchema = z
  .object({
    id: IdentifierSchema,
    name: IdentifierSchema,
    repoPath: IdentifierSchema,
    mainBranch: IdentifierSchema,
    paseoServerId: IdentifierSchema,
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .strict();
export type ProjectRecord = z.infer<typeof ProjectRecordSchema>;

export const TaskRecordSchema = z
  .object({
    id: IdentifierSchema,
    title: IdentifierSchema,
    description: z.string().nullable(),
    projectId: IdentifierSchema,
    workspaceIds: z.array(IdentifierSchema),
    planPath: IdentifierSchema,
    artifactDirectory: IdentifierSchema,
    launchConfig: AgentLaunchConfigSnapshotSchema,
    startPolicy: StartPolicySchema,
    autoMerge: z.boolean(),
    integrationJobId: IdentifierSchema.nullable(),
    priority: z.enum(["none", "low", "medium", "high", "urgent"]),
    labels: z.array(IdentifierSchema),
    plannedStart: TimestampSchema.nullable(),
    plannedEnd: TimestampSchema.nullable(),
    lastError: z.string().nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .strict();
export type TaskRecord = z.infer<typeof TaskRecordSchema>;

export const PlanItemKindSchema = z.enum(["execution", "boss_acceptance", "decision"]);
export type PlanItemKind = z.infer<typeof PlanItemKindSchema>;

export const PlanItemStatusSchema = z.enum([
  "todo",
  "in_progress",
  "done",
  "blocked",
  "waiting_boss",
  "rejected",
]);
export type PlanItemStatus = z.infer<typeof PlanItemStatusSchema>;

export const PlanItemSchema = z
  .object({
    id: IdentifierSchema,
    title: IdentifierSchema,
    kind: PlanItemKindSchema,
    status: PlanItemStatusSchema,
    dependsOn: z.array(IdentifierSchema),
    description: z.string().optional(),
    commands: z.array(IdentifierSchema).optional(),
    urls: z.array(z.url()).optional(),
    checks: z.array(IdentifierSchema).optional(),
    knownLimitations: z.array(IdentifierSchema).optional(),
  })
  .strict();
export type PlanItem = z.infer<typeof PlanItemSchema>;

export const PlanMilestoneSchema = z
  .object({ id: IdentifierSchema, title: IdentifierSchema, items: z.array(PlanItemSchema).min(1) })
  .strict();
export type PlanMilestone = z.infer<typeof PlanMilestoneSchema>;

export const PlanDocumentSchema = z
  .object({
    version: z.literal(1),
    revision: z.number().int().nonnegative(),
    title: IdentifierSchema,
    milestones: z.array(PlanMilestoneSchema),
  })
  .strict()
  .superRefine((plan, context) => {
    const items = plan.milestones.flatMap((milestone) => milestone.items);
    const ids = new Set<string>();
    for (const item of items) {
      if (ids.has(item.id))
        context.addIssue({
          code: "custom",
          path: ["milestones", item.id],
          message: `duplicate plan item id: ${item.id}`,
        });
      ids.add(item.id);
    }
    const graph = new Map(items.map((item) => [item.id, item.dependsOn]));
    for (const item of items) {
      for (const dependency of item.dependsOn) {
        if (!graph.has(dependency))
          context.addIssue({
            code: "custom",
            path: ["milestones", item.id],
            message: `unknown dependency: ${dependency}`,
          });
      }
    }
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const visit = (id: string): void => {
      if (visiting.has(id)) {
        context.addIssue({
          code: "custom",
          path: ["milestones"],
          message: `dependency cycle includes ${id}`,
        });
        return;
      }
      if (visited.has(id)) return;
      visiting.add(id);
      for (const dependency of graph.get(id) ?? []) visit(dependency);
      visiting.delete(id);
      visited.add(id);
    };
    for (const item of items) visit(item.id);
  });
export type PlanDocument = z.infer<typeof PlanDocumentSchema>;

export const IntegrationJobSchema = z
  .object({
    id: IdentifierSchema,
    taskId: IdentifierSchema,
    projectId: IdentifierSchema,
    sourceBranch: IdentifierSchema,
    sourceCommit: IdentifierSchema,
    baseCommit: IdentifierSchema,
    agentId: IdentifierSchema.nullable(),
    status: z.enum(["queued", "running", "merged", "failed"]),
    mergeCommit: IdentifierSchema.nullable(),
    error: z.string().nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .strict();
export type IntegrationJob = z.infer<typeof IntegrationJobSchema>;

export const HumanBossStateSchema = z
  .object({
    version: z.literal(2),
    revision: z.number().int().nonnegative(),
    projects: z.record(z.string(), ProjectRecordSchema),
    tasks: z.record(z.string(), TaskRecordSchema),
    integrationJobs: z.record(z.string(), IntegrationJobSchema),
  })
  .strict();
export type HumanBossState = z.infer<typeof HumanBossStateSchema>;

export function createEmptyState(): HumanBossState {
  return { version: 2, revision: 0, projects: {}, tasks: {}, integrationJobs: {} };
}

export function flattenPlanItems(plan: PlanDocument): PlanItem[] {
  return plan.milestones.flatMap((milestone) => milestone.items);
}

export function planProgress(plan: PlanDocument): { completed: number; total: number } {
  const items = flattenPlanItems(plan);
  return { completed: items.filter((item) => item.status === "done").length, total: items.length };
}
