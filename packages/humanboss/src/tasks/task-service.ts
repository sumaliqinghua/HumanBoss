import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  StartPolicySchema,
  type AgentLaunchConfigSnapshot,
  type ProjectRecord,
  type StartPolicy,
  type TaskRecord,
} from "../domain.js";
import type { PaseoGateway } from "../paseo/gateway.js";
import { ArtifactService } from "../artifacts/artifact-service.js";
import { HumanBossStore } from "../store.js";

export interface CreateTaskInput {
  projectId: string;
  title: string;
  description?: string;
  startPolicy?: StartPolicy;
  autoMerge?: boolean;
  launchConfig?: Partial<AgentLaunchConfigSnapshot>;
}

export class TaskService {
  constructor(
    private readonly store: HumanBossStore,
    private readonly paseo: PaseoGateway,
    private readonly artifacts: ArtifactService,
  ) {}

  async createProject(
    input: Omit<ProjectRecord, "createdAt" | "updatedAt">,
  ): Promise<ProjectRecord> {
    const now = new Date().toISOString();
    const project: ProjectRecord = { ...input, createdAt: now, updatedAt: now };
    await this.store.mutate((state) => {
      state.projects[project.id] = project;
    });
    return project;
  }

  async syncPaseoProjects(): Promise<void> {
    const paseoProjects = await this.paseo.listProjects();
    if (paseoProjects.length === 0) return;
    await this.store.mutate((state) => {
      const now = new Date().toISOString();
      for (const project of paseoProjects) {
        const current = state.projects[project.id];
        state.projects[project.id] = {
          id: project.id,
          name: project.name,
          repoPath: project.repoPath,
          mainBranch: current?.mainBranch ?? "main",
          paseoServerId: current?.paseoServerId ?? "local",
          createdAt: current?.createdAt ?? now,
          updatedAt: now,
        };
      }
    });
  }

  async createTask(
    input: CreateTaskInput,
  ): Promise<{ taskId: string; workspaceId: string | null; agentId: string | null }> {
    const state = await this.store.read();
    const project = requireProject(state.projects[input.projectId], input.projectId);
    const taskId = `task_${randomUUID().slice(0, 8)}`;
    const artifactDirectory = this.artifacts.getTaskDirectory(taskId);
    await mkdir(artifactDirectory, { recursive: true });
    const now = new Date().toISOString();
    const task: TaskRecord = {
      id: taskId,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      projectId: project.id,
      workspaceIds: [],
      planPath: join(artifactDirectory, "plan.json"),
      artifactDirectory,
      launchConfig: {
        provider: input.launchConfig?.provider ?? "codex",
        model: input.launchConfig?.model ?? null,
        modeId: input.launchConfig?.modeId ?? null,
        thinkingOptionId: input.launchConfig?.thinkingOptionId ?? null,
        featureValues: input.launchConfig?.featureValues ?? {},
      },
      startPolicy: StartPolicySchema.parse(input.startPolicy ?? { kind: "immediate" }),
      autoMerge: input.autoMerge ?? false,
      integrationJobId: null,
      priority: "none",
      labels: [],
      plannedStart: null,
      plannedEnd: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.mutate((draft) => {
      draft.tasks[taskId] = task;
    });

    if (task.startPolicy.kind !== "immediate") return { taskId, workspaceId: null, agentId: null };
    try {
      return await this.startTask(taskId);
    } catch (error) {
      await this.store.mutate((draft) => {
        const current = draft.tasks[taskId];
        if (current) {
          current.lastError =
            error instanceof Error ? error.message : "Unable to create execution Workspace";
          current.updatedAt = new Date().toISOString();
        }
      });
      return { taskId, workspaceId: null, agentId: null };
    }
  }

  async startTask(
    taskId: string,
  ): Promise<{ taskId: string; workspaceId: string; agentId: string }> {
    const state = await this.store.read();
    const task = requireTask(state.tasks[taskId], taskId);
    const project = requireProject(state.projects[task.projectId], task.projectId);
    if (task.workspaceIds.length > 0) {
      const workspaceId = task.workspaceIds[0]!;
      const agents = await this.paseo.listAgents(workspaceId);
      const agentId = agents[0]?.id;
      if (!agentId) throw new Error(`Task ${taskId} has a Workspace but no Agent session`);
      return { taskId, workspaceId, agentId };
    }
    if (
      task.startPolicy.kind === "afterTaskMerged" &&
      !isMerged(state.tasks[task.startPolicy.predecessorTaskId], state)
    ) {
      throw new Error(
        `Task ${taskId} is waiting for predecessor ${task.startPolicy.predecessorTaskId} to merge`,
      );
    }
    const slug = `${task.id}-${slugify(task.title)}`;
    const workspace = await this.paseo.createWorktreeWorkspace({
      repoPath: project.repoPath,
      paseoProjectId: project.id,
      title: task.title,
      branchName: `humanboss/${slug}`,
      baseBranch: project.mainBranch,
      worktreeSlug: slug,
    });
    const agentId = await this.paseo.createAgent({
      provider: task.launchConfig.provider,
      workspaceId: workspace.workspaceId,
      cwd: workspace.cwd,
      title: task.title,
      purpose: "execution",
      initialPrompt: buildInitialPrompt(task),
      modeId: task.launchConfig.modeId ?? undefined,
      labels: { "humanboss.task-id": task.id },
    });
    await this.store.mutate((draft) => {
      const current = requireTask(draft.tasks[taskId], taskId);
      current.workspaceIds.push(workspace.workspaceId);
      current.updatedAt = new Date().toISOString();
    });
    return { taskId, workspaceId: workspace.workspaceId, agentId };
  }

  async attachWorkspace(taskId: string, workspaceId: string): Promise<TaskRecord> {
    const updated = await this.store.mutate(async (state) => {
      const task = requireTask(state.tasks[taskId], taskId);
      const project = requireProject(state.projects[task.projectId], task.projectId);
      const workspaces = await this.paseo.listWorkspaces(project.id);
      if (!workspaces.some((workspace) => workspace.id === workspaceId)) {
        throw new Error(`Workspace ${workspaceId} does not belong to Paseo Project ${project.id}`);
      }
      if (!task.workspaceIds.includes(workspaceId)) task.workspaceIds.push(workspaceId);
      task.updatedAt = new Date().toISOString();
    });
    return updated.tasks[taskId]!;
  }

  async startReadyDependencies(): Promise<void> {
    const state = await this.store.read();
    for (const task of Object.values(state.tasks)) {
      if (task.startPolicy.kind !== "afterTaskMerged" || task.workspaceIds.length > 0) continue;
      if (!isMerged(state.tasks[task.startPolicy.predecessorTaskId], state)) continue;
      try {
        await this.startTask(task.id);
      } catch (error) {
        await this.store.mutate((draft) => {
          const current = draft.tasks[task.id];
          if (current) {
            current.lastError =
              error instanceof Error ? error.message : "Unable to start dependent task";
            current.updatedAt = new Date().toISOString();
          }
        });
      }
    }
  }
}

function buildInitialPrompt(task: TaskRecord): string {
  return [
    `HumanBoss Task: ${task.title}`,
    task.description ?? "",
    `计划文件：${task.planPath}`,
    "请根据当前项目规则自行决定讨论、规划、执行和是否开启并行会话；更新 plan.json。到达 boss_acceptance 时填写验收命令与检查描述，并暂停等待老板。",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "task"
  );
}

function requireProject(project: ProjectRecord | undefined, projectId: string): ProjectRecord {
  if (!project) throw new Error(`Project ${projectId} does not exist`);
  return project;
}

function requireTask(task: TaskRecord | undefined, taskId: string): TaskRecord {
  if (!task) throw new Error(`Task ${taskId} does not exist`);
  return task;
}

function isMerged(
  task: TaskRecord | undefined,
  state: Awaited<ReturnType<HumanBossStore["read"]>>,
): boolean {
  if (!task?.integrationJobId) return false;
  return (
    state.integrationJobs[task.integrationJobId]?.status === "merged" &&
    Boolean(state.integrationJobs[task.integrationJobId]?.mergeCommit)
  );
}
