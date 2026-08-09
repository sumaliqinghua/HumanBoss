import type { TaskBinding, TaskPhase } from "../domain.js";

export interface TaskPhaseProjectionInput {
  task: TaskBinding;
  writerAgent: { status: string; requiresAttention: boolean } | null;
  integrationStatus: "queued" | "running" | "merged" | "failed" | null;
  dependencySatisfied: boolean;
  hasPlan: boolean;
  hasReview: boolean;
  hasCodeChanges: boolean;
  gitVerifiedMerged: boolean;
  failureKind?: "needs_boss" | "failed" | null;
}

export function projectTaskPhase(input: TaskPhaseProjectionInput): TaskPhase {
  if (input.task.manualPaused) {
    return "paused";
  }
  if (isFailed(input)) {
    return "failed";
  }
  if (needsBossForRecordedError(input)) {
    return "needs_boss";
  }
  if (isIntegrationActive(input.integrationStatus)) {
    return "integrating";
  }
  if (input.integrationStatus === "merged") {
    return input.gitVerifiedMerged ? "merged" : "needs_boss";
  }
  if (input.task.startPolicy.kind === "afterTaskMerged" && !input.dependencySatisfied) {
    return "waiting_dependency";
  }
  if (input.writerAgent?.status === "running") {
    return "executing";
  }
  if (input.writerAgent?.requiresAttention) {
    return "needs_boss";
  }
  if (isReviewable(input)) {
    return "reviewable";
  }
  if (input.hasPlan) {
    return "planned";
  }
  return "discussing";
}

function isFailed(input: TaskPhaseProjectionInput): boolean {
  return input.failureKind === "failed" || input.integrationStatus === "failed";
}

function needsBossForRecordedError(input: TaskPhaseProjectionInput): boolean {
  return Boolean(input.task.lastError) || input.failureKind === "needs_boss";
}

function isIntegrationActive(status: TaskPhaseProjectionInput["integrationStatus"]): boolean {
  return status === "queued" || status === "running";
}

function isReviewable(input: TaskPhaseProjectionInput): boolean {
  if (input.hasReview) {
    return true;
  }
  return Boolean(
    input.writerAgent && input.writerAgent.status !== "running" && input.hasCodeChanges,
  );
}
