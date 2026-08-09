import { z } from "zod";

const IdentifierSchema = z.string().trim().min(1);
const TimestampSchema = z.string().datetime();

export const TaskPhaseSchema = z.enum([
  "discussing",
  "planned",
  "waiting_dependency",
  "paused",
  "executing",
  "needs_boss",
  "reviewable",
  "integrating",
  "merged",
  "failed",
]);

export type TaskPhase = z.infer<typeof TaskPhaseSchema>;

export const StartPolicySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("immediate") }).strict(),
  z.object({ kind: z.literal("manual") }).strict(),
  z
    .object({
      kind: z.literal("afterTaskMerged"),
      predecessorTaskId: IdentifierSchema,
    })
    .strict(),
]);

export type StartPolicy = z.infer<typeof StartPolicySchema>;

export const SessionPurposeSchema = z.enum(["discussion", "inquiry", "execution", "integration"]);

export type SessionPurpose = z.infer<typeof SessionPurposeSchema>;

export const PlaneProjectCacheEntrySchema = z
  .object({
    id: IdentifierSchema,
    name: IdentifierSchema,
    identifier: IdentifierSchema,
  })
  .strict();

export type PlaneProjectCacheEntry = z.infer<typeof PlaneProjectCacheEntrySchema>;

export const PlaneWorkItemCacheEntrySchema = z
  .object({
    id: IdentifierSchema,
    sequenceId: z.number().int().nonnegative(),
    name: IdentifierSchema,
    stateId: IdentifierSchema.nullable(),
    priority: z.string().optional(),
    labelIds: z.array(IdentifierSchema).optional(),
    updatedAt: TimestampSchema.optional(),
  })
  .strict();

export type PlaneWorkItemCacheEntry = z.infer<typeof PlaneWorkItemCacheEntrySchema>;

export const PlaneCacheSchema = z
  .object({
    projects: z.record(z.string(), PlaneProjectCacheEntrySchema),
    workItemsByProject: z.record(z.string(), z.record(z.string(), PlaneWorkItemCacheEntrySchema)),
    fetchedAt: TimestampSchema.nullable(),
  })
  .strict();

export type PlaneCache = z.infer<typeof PlaneCacheSchema>;

export const ProjectBindingSchema = z
  .object({
    id: IdentifierSchema,
    planeWorkspaceSlug: IdentifierSchema,
    planeProjectId: IdentifierSchema,
    paseoServerId: IdentifierSchema,
    repoPath: IdentifierSchema,
    mainBranch: IdentifierSchema,
    planningWorkspaceId: IdentifierSchema.nullable(),
    integrationLockJobId: IdentifierSchema.nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .strict();

export type ProjectBinding = z.infer<typeof ProjectBindingSchema>;

export const TaskBindingSchema = z
  .object({
    id: IdentifierSchema,
    planeProjectId: IdentifierSchema,
    planeWorkItemId: IdentifierSchema,
    startPolicy: StartPolicySchema,
    manualPaused: z.boolean(),
    planningWorkspaceId: IdentifierSchema.nullable(),
    taskWorkspaceId: IdentifierSchema.nullable(),
    taskWorkspaceCwd: IdentifierSchema.nullable().optional(),
    taskBranch: IdentifierSchema.nullable().optional(),
    agentIds: z.array(IdentifierSchema),
    activeWriterAgentId: IdentifierSchema.nullable(),
    autoMerge: z.boolean(),
    artifactDirectory: IdentifierSchema,
    integrationJobId: IdentifierSchema.nullable(),
    lastError: z.string().nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .strict();

export type TaskBinding = z.infer<typeof TaskBindingSchema>;

export const SessionBindingSchema = z
  .object({
    agentId: IdentifierSchema,
    taskId: IdentifierSchema,
    workspaceId: IdentifierSchema,
    purpose: SessionPurposeSchema,
    createdAt: TimestampSchema,
    lastActivityAt: TimestampSchema,
  })
  .strict();

export type SessionBinding = z.infer<typeof SessionBindingSchema>;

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
    version: z.literal(1),
    revision: z.number().int().nonnegative(),
    planeCache: PlaneCacheSchema,
    projects: z.record(z.string(), ProjectBindingSchema),
    tasks: z.record(z.string(), TaskBindingSchema),
    sessions: z.record(z.string(), SessionBindingSchema),
    integrationJobs: z.record(z.string(), IntegrationJobSchema),
  })
  .strict();

export type HumanBossState = z.infer<typeof HumanBossStateSchema>;

export function createEmptyState(): HumanBossState {
  return {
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
  };
}
