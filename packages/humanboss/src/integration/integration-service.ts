import { randomUUID } from "node:crypto";
import type { IntegrationJob, ProjectRecord, TaskRecord } from "../domain.js";
import type { PaseoGateway } from "../paseo/gateway.js";
import { GitGateway } from "./git-gateway.js";
import { HumanBossStore } from "../store.js";

export class IntegrationService {
  constructor(
    private readonly store: HumanBossStore,
    private readonly paseo: PaseoGateway,
    private readonly git: GitGateway,
    private readonly onTaskMerged: (taskId: string) => Promise<void>,
  ) {}

  async enqueue(taskId: string): Promise<IntegrationJob> {
    const state = await this.store.read();
    const task = requireTask(state.tasks[taskId], taskId);
    if (!task.autoMerge) throw new Error(`Task ${taskId} does not have autoMerge enabled`);
    const project = requireProject(state.projects[task.projectId], task.projectId);
    const active = Object.values(state.integrationJobs).find(
      (job) =>
        job.projectId === project.id && (job.status === "queued" || job.status === "running"),
    );
    if (active) throw new Error(`Project ${project.id} already has an active Integration Job`);
    const workspace = await firstWorkspace(this.paseo, task.workspaceIds);
    if (!workspace) throw new Error(`Task ${taskId} has no execution Workspace`);
    const sourceCommit = await this.git.head(workspace.cwd);
    const sourceBranch = await this.git.branch(workspace.cwd);
    const baseCommit = await this.git.head(project.repoPath, project.mainBranch);
    const job: IntegrationJob = {
      id: `integration_${randomUUID().slice(0, 8)}`,
      taskId,
      projectId: project.id,
      sourceBranch,
      sourceCommit,
      baseCommit,
      agentId: null,
      status: "queued",
      mergeCommit: null,
      error: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await this.store.mutate((draft) => {
      draft.integrationJobs[job.id] = job;
      draft.tasks[taskId]!.integrationJobId = job.id;
      draft.tasks[taskId]!.updatedAt = new Date().toISOString();
    });
    await this.start(project, task, job);
    return (await this.store.read()).integrationJobs[job.id]!;
  }

  async reconcile(): Promise<void> {
    const state = await this.store.read();
    for (const job of Object.values(state.integrationJobs)) {
      if (job.status === "queued")
        await this.start(
          requireProject(state.projects[job.projectId], job.projectId),
          requireTask(state.tasks[job.taskId], job.taskId),
          job,
        );
      if (job.status === "running") await this.checkRunning(job, state);
    }
  }

  private async start(
    project: ProjectRecord,
    task: TaskRecord,
    job: IntegrationJob,
  ): Promise<void> {
    if (job.agentId) return;
    if (!(await this.git.isClean(project.repoPath))) {
      await this.fail(job.id, "目标主线工作区不干净，未启动 Integration Agent");
      return;
    }
    const workspaceId = await this.paseo.ensureProjectWorkspace({
      repoPath: project.repoPath,
      title: `${project.name} · 集成`,
    });
    const agentId = await this.paseo.createAgent({
      provider: task.launchConfig.provider,
      workspaceId,
      cwd: project.repoPath,
      title: `集成 ${task.title}`,
      purpose: "integration",
      initialPrompt: `请将任务 ${task.id} 的分支 ${job.sourceBranch}（commit ${job.sourceCommit}）合入 ${project.mainBranch}。先运行必要检查；冲突、失败或主线不干净时停止并说明，不要 push。成功后保持主线提交可验证。`,
      modeId: task.launchConfig.modeId ?? undefined,
      labels: { "humanboss.integration-job-id": job.id, "humanboss.task-id": task.id },
    });
    await this.store.mutate((draft) => {
      const current = draft.integrationJobs[job.id]!;
      current.agentId = agentId;
      current.status = "running";
      current.updatedAt = new Date().toISOString();
    });
  }

  private async checkRunning(
    job: IntegrationJob,
    state: Awaited<ReturnType<HumanBossStore["read"]>>,
  ): Promise<void> {
    const project = requireProject(state.projects[job.projectId], job.projectId);
    const task = requireTask(state.tasks[job.taskId], job.taskId);
    const agent = job.agentId ? await this.paseo.getAgent(job.agentId).catch(() => null) : null;
    const mainHead = await this.git.head(project.repoPath, project.mainBranch).catch(() => null);
    if (mainHead && (await this.git.isAncestor(project.repoPath, job.sourceCommit, mainHead))) {
      await this.store.mutate((draft) => {
        const current = draft.integrationJobs[job.id]!;
        current.status = "merged";
        current.mergeCommit = mainHead;
        current.updatedAt = new Date().toISOString();
      });
      await this.onTaskMerged(task.id);
      return;
    }
    if (agent && agent.status !== "running" && !agent.requiresAttention) {
      await this.fail(
        job.id,
        `Integration Agent 已结束，但 ${job.sourceCommit} 尚未进入 ${project.mainBranch}`,
      );
    }
  }

  private async fail(jobId: string, message: string): Promise<void> {
    await this.store.mutate((draft) => {
      const job = draft.integrationJobs[jobId]!;
      job.status = "failed";
      job.error = message;
      job.updatedAt = new Date().toISOString();
      const task = draft.tasks[job.taskId];
      if (task) task.lastError = message;
    });
  }
}

async function firstWorkspace(paseo: PaseoGateway, ids: string[]) {
  const workspaces = await paseo.listWorkspaces();
  return ids.map((id) => workspaces.find((workspace) => workspace.id === id)).find(Boolean) ?? null;
}

function requireProject(project: ProjectRecord | undefined, id: string): ProjectRecord {
  if (!project) throw new Error(`Project ${id} does not exist`);
  return project;
}

function requireTask(task: TaskRecord | undefined, id: string): TaskRecord {
  if (!task) throw new Error(`Task ${id} does not exist`);
  return task;
}
