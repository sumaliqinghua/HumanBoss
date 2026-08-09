import { randomUUID } from "node:crypto";
import type { IntegrationJob, ProjectBinding, TaskBinding } from "../domain.js";
import type { PlaneGateway } from "../plane/gateway.js";
import type { PaseoGateway } from "../paseo/gateway.js";
import { HumanBossStore } from "../store.js";
import type { GitGateway } from "./git-gateway.js";

export interface IntegrationServiceOptions {
  store: HumanBossStore;
  paseo: PaseoGateway;
  git: GitGateway;
  plane: PlaneGateway;
  onTaskMerged?: (taskId: string) => Promise<void>;
  now?: () => Date;
  idFactory?: () => string;
}

export class IntegrationService {
  private readonly store: HumanBossStore;
  private readonly paseo: PaseoGateway;
  private readonly git: GitGateway;
  private readonly plane: PlaneGateway;
  private readonly onTaskMerged: (taskId: string) => Promise<void>;
  private readonly now: () => Date;
  private readonly idFactory: () => string;
  private readonly inFlight = new Map<string, Promise<void>>();

  constructor(options: IntegrationServiceOptions) {
    this.store = options.store;
    this.paseo = options.paseo;
    this.git = options.git;
    this.plane = options.plane;
    this.onTaskMerged = options.onTaskMerged ?? (async () => undefined);
    this.now = options.now ?? (() => new Date());
    this.idFactory = options.idFactory ?? randomUUID;
  }

  async enqueue(taskId: string): Promise<{ jobId: string }> {
    const state = await this.store.read();
    const task = requireTask(state.tasks[taskId], taskId);
    const project = requireProject(state.projects[task.planeProjectId], task.planeProjectId);
    if (!task.autoMerge) {
      throw new Error(`Task ${taskId} does not have autoMerge enabled`);
    }
    const cwd = requireTaskCwd(task);
    if (!task.taskWorkspaceId) {
      throw new Error(`Task ${taskId} has no task Workspace`);
    }
    const existing = task.integrationJobId
      ? state.integrationJobs[task.integrationJobId]
      : undefined;
    if (existing?.status === "queued" || existing?.status === "running") {
      return { jobId: existing.id };
    }
    if (existing?.status === "merged") {
      throw new Error(`Task ${taskId} is already merged`);
    }
    if (task.activeWriterAgentId) {
      const writer = await this.paseo.getAgent(task.activeWriterAgentId);
      if (writer.status === "running") {
        throw new Error(`Task ${taskId} writer is still running`);
      }
    }

    const [sourceBranch, sourceCommit, baseCommit] = await Promise.all([
      this.git.getBranch(cwd),
      this.git.getHead(cwd),
      this.git.getHead(project.repoPath, project.mainBranch),
    ]);
    const jobId = this.idFactory();
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      const current = requireTask(draft.tasks[taskId], taskId);
      const currentJob = current.integrationJobId
        ? draft.integrationJobs[current.integrationJobId]
        : undefined;
      if (currentJob?.status === "queued" || currentJob?.status === "running") {
        throw new Error(`Task ${taskId} already has an unfinished integration job`);
      }
      draft.integrationJobs[jobId] = {
        id: jobId,
        taskId,
        projectId: project.id,
        sourceBranch,
        sourceCommit,
        baseCommit,
        agentId: null,
        status: "queued",
        mergeCommit: null,
        error: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      current.integrationJobId = jobId;
      current.lastError = null;
      current.updatedAt = timestamp;
    });
    return { jobId };
  }

  reconcileProject(projectId: string): Promise<void> {
    const existing = this.inFlight.get(projectId);
    if (existing) return existing;
    const operation = this.reconcileProjectOnce(projectId).finally(() => {
      this.inFlight.delete(projectId);
    });
    this.inFlight.set(projectId, operation);
    return operation;
  }

  private async reconcileProjectOnce(projectId: string): Promise<void> {
    const state = await this.store.read();
    const project = state.projects[projectId];
    if (!project) return;
    if (project.integrationLockJobId) {
      const running = state.integrationJobs[project.integrationLockJobId];
      if (!running) {
        await this.releaseMissingLock(projectId);
        return;
      }
      await this.reconcileRunning(project, running);
      return;
    }
    const queued = Object.values(state.integrationJobs)
      .filter((job) => job.projectId === projectId && job.status === "queued")
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt))[0];
    if (!queued) return;
    const mainStatus = await this.git.getStatusPorcelain(project.repoPath);
    if (mainStatus) {
      await this.failJob(queued.id, "main checkout is dirty");
      return;
    }
    const acquired = await this.acquire(projectId, queued.id);
    if (!acquired) return;
    try {
      const task = requireTask((await this.store.read()).tasks[queued.taskId], queued.taskId);
      const planningWorkspaceId = project.planningWorkspaceId;
      if (!planningWorkspaceId) {
        throw new Error(`Project ${projectId} has no main Workspace`);
      }
      const agentId = await this.paseo.createAgent({
        provider: "codex",
        workspaceId: planningWorkspaceId,
        cwd: project.repoPath,
        title: `合入 ${queued.sourceBranch}`,
        purpose: "integration",
        initialPrompt: buildIntegrationPrompt(project, task, queued),
        labels: { "humanboss.task-id": task.id },
      });
      const timestamp = this.now().toISOString();
      await this.store.mutate((draft) => {
        const job = draft.integrationJobs[queued.id];
        if (!job || job.status !== "running") return;
        job.agentId = agentId;
        job.updatedAt = timestamp;
        draft.sessions[agentId] = {
          agentId,
          taskId: task.id,
          workspaceId: planningWorkspaceId,
          purpose: "integration",
          createdAt: timestamp,
          lastActivityAt: timestamp,
        };
      });
    } catch (error) {
      await this.failJob(queued.id, safeError(error));
    }
  }

  private async reconcileRunning(project: ProjectBinding, job: IntegrationJob): Promise<void> {
    if (!job.agentId) {
      await this.failJob(job.id, "running integration job has no Agent");
      return;
    }
    const agent = await this.paseo.getAgent(job.agentId);
    if (agent.status === "running") return;
    if (agent.status !== "idle") {
      await this.failJob(job.id, `integration Agent stopped with status ${agent.status}`);
      return;
    }
    const mainStatus = await this.git.getStatusPorcelain(project.repoPath);
    if (mainStatus) {
      await this.failJob(job.id, "main checkout is dirty after integration");
      return;
    }
    const merged = await this.git.isAncestor(
      project.repoPath,
      job.sourceCommit,
      project.mainBranch,
    );
    if (!merged) {
      await this.failJob(job.id, "source commit is not on main");
      return;
    }
    const mergeCommit = await this.git.getHead(project.repoPath, project.mainBranch);
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      const currentJob = draft.integrationJobs[job.id];
      const currentProject = draft.projects[project.id];
      const task = draft.tasks[job.taskId];
      if (!currentJob || !currentProject || !task) return;
      currentJob.status = "merged";
      currentJob.mergeCommit = mergeCommit;
      currentJob.error = null;
      currentJob.updatedAt = timestamp;
      currentProject.integrationLockJobId = null;
      currentProject.updatedAt = timestamp;
      task.lastError = null;
      task.updatedAt = timestamp;
    });
    await this.plane
      .addComment(
        job.projectId,
        (await this.store.read()).tasks[job.taskId]!.planeWorkItemId,
        `<p>HumanBoss merged <code>${escapeHtml(job.sourceBranch)}</code> at <code>${escapeHtml(mergeCommit)}</code>.</p>`,
      )
      .catch(() => undefined);
    await this.onTaskMerged(job.taskId);
  }

  private async acquire(projectId: string, jobId: string): Promise<boolean> {
    let acquired = false;
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      const project = draft.projects[projectId];
      const job = draft.integrationJobs[jobId];
      if (!project || project.integrationLockJobId || !job || job.status !== "queued") return;
      project.integrationLockJobId = jobId;
      project.updatedAt = timestamp;
      job.status = "running";
      job.updatedAt = timestamp;
      acquired = true;
    });
    return acquired;
  }

  private async failJob(jobId: string, message: string): Promise<void> {
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      const job = draft.integrationJobs[jobId];
      if (!job) return;
      job.status = "failed";
      job.error = message;
      job.updatedAt = timestamp;
      const project = draft.projects[job.projectId];
      if (project?.integrationLockJobId === jobId) {
        project.integrationLockJobId = null;
        project.updatedAt = timestamp;
      }
      const task = draft.tasks[job.taskId];
      if (task) {
        task.lastError = message;
        task.updatedAt = timestamp;
      }
    });
  }

  private async releaseMissingLock(projectId: string): Promise<void> {
    await this.store.mutate((draft) => {
      const project = draft.projects[projectId];
      if (project) project.integrationLockJobId = null;
    });
  }
}

function buildIntegrationPrompt(
  project: ProjectBinding,
  task: TaskBinding,
  job: IntegrationJob,
): string {
  return [
    "你是独立的 HumanBoss Integration Agent，不继承执行 Agent 的会话上下文。",
    `Source branch: ${job.sourceBranch}`,
    `Source commit: ${job.sourceCommit}`,
    `Base commit: ${job.baseCommit}`,
    `Main branch: ${project.mainBranch}`,
    `Artifacts: ${task.artifactDirectory}`,
    "先确认主线 checkout 干净，再合并 source branch；可处理代码级冲突。",
    "读取 review.md 或发现项目的直接验证命令并执行。",
    "禁止 push、部署或修改远端；产品冲突或主线 dirty 时停止并解释。",
  ].join("\n");
}

function requireTask(task: TaskBinding | undefined, taskId: string): TaskBinding {
  if (!task) throw new Error(`Task ${taskId} does not exist`);
  return task;
}

function requireProject(project: ProjectBinding | undefined, projectId: string): ProjectBinding {
  if (!project) throw new Error(`Project ${projectId} is not bound`);
  return project;
}

function requireTaskCwd(task: TaskBinding): string {
  if (!task.taskWorkspaceCwd) throw new Error(`Task ${task.id} has no Worktree directory`);
  return task.taskWorkspaceCwd;
}

function safeError(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 1_000);
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!,
  );
}
