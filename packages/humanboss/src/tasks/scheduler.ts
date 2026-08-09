import type { ArtifactService } from "../artifacts/artifact-service.js";
import type { IntegrationJob, PlaneProjectCacheEntry, PlaneWorkItemCacheEntry } from "../domain.js";
import type { GitGateway } from "../integration/git-gateway.js";
import type { PlaneGateway } from "../plane/gateway.js";
import type { PaseoGateway } from "../paseo/gateway.js";
import { HumanBossStore } from "../store.js";
import { buildTaskAgentPrompt } from "./agent-rules.js";

export interface TaskSchedulerOptions {
  store: HumanBossStore;
  artifacts: ArtifactService;
  paseo: PaseoGateway;
  git: GitGateway;
  plane: PlaneGateway;
  now?: () => Date;
  reconciliationIntervalMs?: number;
}

export class TaskScheduler {
  private readonly store: HumanBossStore;
  private readonly artifacts: ArtifactService;
  private readonly paseo: PaseoGateway;
  private readonly git: GitGateway;
  private readonly plane: PlaneGateway;
  private readonly now: () => Date;
  private readonly reconciliationIntervalMs: number;
  private readonly inFlight = new Map<string, Promise<void>>();
  private interval: ReturnType<typeof setInterval> | null = null;

  constructor(options: TaskSchedulerOptions) {
    this.store = options.store;
    this.artifacts = options.artifacts;
    this.paseo = options.paseo;
    this.git = options.git;
    this.plane = options.plane;
    this.now = options.now ?? (() => new Date());
    this.reconciliationIntervalMs = options.reconciliationIntervalMs ?? 60_000;
  }

  reconcileTask(taskId: string): Promise<void> {
    const existing = this.inFlight.get(taskId);
    if (existing) {
      return existing;
    }
    const operation = this.reconcileTaskOnce(taskId).finally(() => {
      this.inFlight.delete(taskId);
    });
    this.inFlight.set(taskId, operation);
    return operation;
  }

  async reconcileAll(): Promise<void> {
    const state = await this.store.read();
    await Promise.all(
      Object.values(state.tasks)
        .filter((task) => task.startPolicy.kind === "afterTaskMerged")
        .map((task) => this.reconcileTask(task.id)),
    );
  }

  start(): () => void {
    if (this.interval) {
      return () => this.stop();
    }
    void this.reconcileAll();
    this.interval = setInterval(() => void this.reconcileAll(), this.reconciliationIntervalMs);
    return () => this.stop();
  }

  stop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }

  private async reconcileTaskOnce(taskId: string): Promise<void> {
    const state = await this.store.read();
    const task = state.tasks[taskId];
    if (
      !task ||
      task.startPolicy.kind !== "afterTaskMerged" ||
      task.manualPaused ||
      task.taskWorkspaceId
    ) {
      return;
    }
    const project = state.projects[task.planeProjectId];
    const predecessor = state.tasks[task.startPolicy.predecessorTaskId];
    const integration = predecessor?.integrationJobId
      ? state.integrationJobs[predecessor.integrationJobId]
      : undefined;
    if (!project || !isMergedIntegration(integration)) {
      return;
    }
    if (
      !(await this.git.isAncestor(project.repoPath, integration.mergeCommit, project.mainBranch))
    ) {
      return;
    }
    const planeProject = state.planeCache.projects[task.planeProjectId];
    const workItem =
      state.planeCache.workItemsByProject[task.planeProjectId]?.[task.planeWorkItemId];
    if (!planeProject || !workItem) {
      await this.recordError(taskId, "Plane Project or Work Item is missing from the cache");
      return;
    }

    const branchName = buildBranchName(planeProject, workItem);
    const workspace = await this.paseo.createWorktreeWorkspace({
      repoPath: project.repoPath,
      title: `${planeProject.identifier}-${workItem.sequenceId} ${workItem.name}`,
      branchName,
      baseBranch: project.mainBranch,
      worktreeSlug: branchName.replace(/^humanboss\//, ""),
      firstPrompt: workItem.name,
    });

    try {
      await this.artifacts.materializeToWorkspace(taskId, workspace.cwd);
      const latest = await this.store.read();
      const latestTask = latest.tasks[taskId];
      if (!latestTask || latestTask.taskWorkspaceId) {
        return;
      }
      if (latestTask.manualPaused) {
        await this.recordWorkspace(taskId, workspace.workspaceId, workspace.cwd, branchName);
        return;
      }
      const agentId = await this.paseo.createAgent({
        provider: "codex",
        workspaceId: workspace.workspaceId,
        cwd: workspace.cwd,
        title: `执行 ${planeProject.identifier}-${workItem.sequenceId}`,
        purpose: "execution",
        initialPrompt: buildTaskAgentPrompt({
          goal: workItem.name,
          planningOnly: false,
          artifactDirectory: latestTask.artifactDirectory,
          additionalContext: `前置任务 ${latestTask.startPolicy.kind === "afterTaskMerged" ? latestTask.startPolicy.predecessorTaskId : ""} 已合入主线。请从最新 ${project.mainBranch} 开始执行。`,
        }),
        labels: { "humanboss.task-id": taskId },
      });
      const timestamp = this.now().toISOString();
      await this.store.mutate((draft) => {
        const current = draft.tasks[taskId];
        if (!current || current.taskWorkspaceId) {
          return;
        }
        current.taskWorkspaceId = workspace.workspaceId;
        current.taskWorkspaceCwd = workspace.cwd;
        current.taskBranch = branchName;
        current.agentIds.push(agentId);
        current.activeWriterAgentId = agentId;
        current.lastError = null;
        current.updatedAt = timestamp;
        draft.sessions[agentId] = {
          agentId,
          taskId,
          workspaceId: workspace.workspaceId,
          purpose: "execution",
          createdAt: timestamp,
          lastActivityAt: timestamp,
        };
      });
      await this.plane
        .addComment(
          task.planeProjectId,
          task.planeWorkItemId,
          "<p>Dependency merged into main; HumanBoss started execution.</p>",
        )
        .catch(() => undefined);
    } catch (error) {
      await this.recordWorkspace(taskId, workspace.workspaceId, workspace.cwd, branchName, error);
    }
  }

  private async recordWorkspace(
    taskId: string,
    workspaceId: string,
    cwd: string,
    branchName: string,
    error?: unknown,
  ): Promise<void> {
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      const task = draft.tasks[taskId];
      if (!task) {
        return;
      }
      task.taskWorkspaceId = workspaceId;
      task.taskWorkspaceCwd = cwd;
      task.taskBranch = branchName;
      task.lastError = error ? safeErrorMessage(error) : null;
      task.updatedAt = timestamp;
    });
  }

  private async recordError(taskId: string, message: string): Promise<void> {
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      const task = draft.tasks[taskId];
      if (!task) {
        return;
      }
      task.lastError = message;
      task.updatedAt = timestamp;
    });
  }
}

function isMergedIntegration(
  job: IntegrationJob | undefined,
): job is IntegrationJob & { status: "merged"; mergeCommit: string } {
  return job?.status === "merged" && Boolean(job.mergeCommit);
}

function buildBranchName(
  project: PlaneProjectCacheEntry,
  workItem: PlaneWorkItemCacheEntry,
): string {
  return `humanboss/${project.identifier.toLowerCase()}-${workItem.sequenceId}-${slugify(workItem.name)}`;
}

function slugify(value: string): string {
  const slug = value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "task";
}

function safeErrorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 1_000);
}
