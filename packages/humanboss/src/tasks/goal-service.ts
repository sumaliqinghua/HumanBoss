import type { ArtifactService } from "../artifacts/artifact-service.js";
import type { ProjectBinding, StartPolicy, TaskBinding } from "../domain.js";
import type { PlaneGateway, PlaneWorkItemSummary } from "../plane/gateway.js";
import type { PaseoGateway } from "../paseo/gateway.js";
import { HumanBossStore } from "../store.js";
import { buildTaskAgentPrompt } from "./agent-rules.js";

export interface CreateGoalInput {
  projectId: string;
  title: string;
  description?: string;
  startPolicy: StartPolicy;
  autoMerge?: boolean;
}

export interface GoalServiceOptions {
  store: HumanBossStore;
  plane: PlaneGateway;
  paseo: PaseoGateway;
  artifacts: ArtifactService;
  now?: () => Date;
}

export class GoalService {
  private readonly store: HumanBossStore;
  private readonly plane: PlaneGateway;
  private readonly paseo: PaseoGateway;
  private readonly artifacts: ArtifactService;
  private readonly now: () => Date;

  constructor(options: GoalServiceOptions) {
    this.store = options.store;
    this.plane = options.plane;
    this.paseo = options.paseo;
    this.artifacts = options.artifacts;
    this.now = options.now ?? (() => new Date());
  }

  async createGoal(input: CreateGoalInput): Promise<{ taskId: string; agentId: string }> {
    const title = requireValue(input.title, "title");
    const state = await this.store.read();
    const project = requireProject(state.projects[input.projectId], input.projectId);
    const projectIdentifier = requireProjectIdentifier(
      state.planeCache.projects[input.projectId]?.identifier,
      input.projectId,
    );
    validatePredecessor(input.startPolicy, input.projectId, state.tasks);

    const workItem = await this.plane.createWorkItem(input.projectId, {
      name: title,
      ...(input.description ? { descriptionHtml: `<p>${escapeHtml(input.description)}</p>` } : {}),
    });
    const taskId = workItem.id;
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      draft.planeCache.workItemsByProject[input.projectId] ??= {};
      draft.planeCache.workItemsByProject[input.projectId]![workItem.id] = workItem;
      draft.tasks[taskId] = createTaskBinding({
        taskId,
        workItem,
        project,
        startPolicy: input.startPolicy,
        autoMerge: input.autoMerge ?? false,
        artifactDirectory: this.artifacts.getTaskDirectory(taskId),
        timestamp,
      });
    });

    try {
      const planningOnly = input.startPolicy.kind === "afterTaskMerged";
      const workspace = planningOnly
        ? {
            workspaceId: requirePlanningWorkspace(project),
            cwd: project.repoPath,
            branchName: null,
          }
        : await this.createTaskWorkspace(project, projectIdentifier, workItem, title);
      const agentId = await this.paseo.createAgent({
        provider: "codex",
        workspaceId: workspace.workspaceId,
        cwd: workspace.cwd,
        title: `讨论 ${displayWorkItem(projectIdentifier, workItem)}`,
        purpose: "discussion",
        initialPrompt: buildTaskAgentPrompt({
          goal: input.description ? `${title}\n\n${input.description}` : title,
          planningOnly,
          artifactDirectory: this.artifacts.getTaskDirectory(taskId),
        }),
        modeId: planningOnly ? "plan" : undefined,
        labels: { "humanboss.task-id": taskId },
      });
      await this.store.mutate((draft) => {
        const task = requireTask(draft.tasks[taskId], taskId);
        task.taskWorkspaceId = planningOnly ? null : workspace.workspaceId;
        task.taskWorkspaceCwd = planningOnly ? null : workspace.cwd;
        task.taskBranch = workspace.branchName;
        task.agentIds.push(agentId);
        task.activeWriterAgentId = planningOnly ? null : agentId;
        task.lastError = null;
        task.updatedAt = timestamp;
        draft.sessions[agentId] = {
          agentId,
          taskId,
          workspaceId: workspace.workspaceId,
          purpose: "discussion",
          createdAt: timestamp,
          lastActivityAt: timestamp,
        };
      });
      return { taskId, agentId };
    } catch (error) {
      await this.recordError(taskId, error);
      throw error;
    }
  }

  async startExecution(taskId: string, agentId?: string): Promise<{ agentId: string }> {
    const state = await this.store.read();
    const task = requireTask(state.tasks[taskId], taskId);
    if (task.manualPaused) {
      throw new Error(`Task ${taskId} is manually paused`);
    }
    if (!task.taskWorkspaceId) {
      if (task.startPolicy.kind === "afterTaskMerged") {
        throw new Error(
          `Task ${taskId} is waiting for predecessor ${task.startPolicy.predecessorTaskId}`,
        );
      }
      throw new Error(`Task ${taskId} has no execution Workspace`);
    }
    if (task.activeWriterAgentId && agentId && task.activeWriterAgentId !== agentId) {
      throw new Error(`Task ${taskId} is already owned by Agent ${task.activeWriterAgentId}`);
    }

    const selectedAgentId =
      agentId ??
      task.activeWriterAgentId ??
      findReusableAgent(task, state.sessions, task.taskWorkspaceId);
    if (selectedAgentId) {
      if (!task.agentIds.includes(selectedAgentId)) {
        throw new Error(`Agent ${selectedAgentId} is not attached to Task ${taskId}`);
      }
      await this.claimWriter(taskId, selectedAgentId);
      try {
        await this.paseo.send(
          selectedAgentId,
          "请重新读取 PRD.md、plan.md、assumptions.md 和当前 Git 状态，按已确认的 plan.md 开始或继续执行，并及时更新 checklist。",
        );
      } catch (error) {
        await this.releaseFailedClaim(taskId, selectedAgentId, error);
        throw error;
      }
      return { agentId: selectedAgentId };
    }

    const cwd = task.taskWorkspaceCwd;
    if (!cwd) {
      throw new Error(`Task ${taskId} is missing its Worktree directory`);
    }
    const project = requireProject(state.projects[task.planeProjectId], task.planeProjectId);
    const createdAgentId = await this.paseo.createAgent({
      provider: "codex",
      workspaceId: task.taskWorkspaceId,
      cwd,
      title: `执行 ${taskId}`,
      purpose: "execution",
      initialPrompt: buildTaskAgentPrompt({
        goal: `继续执行 Plane Work Item ${task.planeWorkItemId}`,
        planningOnly: false,
        artifactDirectory: task.artifactDirectory,
        additionalContext: `主线分支：${project.mainBranch}`,
      }),
      labels: { "humanboss.task-id": taskId },
    });
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      const current = requireTask(draft.tasks[taskId], taskId);
      if (current.activeWriterAgentId) {
        throw new Error(`Task ${taskId} is already owned by Agent ${current.activeWriterAgentId}`);
      }
      current.agentIds.push(createdAgentId);
      current.activeWriterAgentId = createdAgentId;
      current.lastError = null;
      current.updatedAt = timestamp;
      draft.sessions[createdAgentId] = {
        agentId: createdAgentId,
        taskId,
        workspaceId: current.taskWorkspaceId!,
        purpose: "execution",
        createdAt: timestamp,
        lastActivityAt: timestamp,
      };
    });
    return { agentId: createdAgentId };
  }

  private async createTaskWorkspace(
    project: ProjectBinding,
    projectIdentifier: string,
    workItem: PlaneWorkItemSummary,
    title: string,
  ): Promise<{ workspaceId: string; cwd: string; branchName: string }> {
    const identifier = displayWorkItem(projectIdentifier, workItem);
    const branchName = `humanboss/${identifier.toLowerCase()}-${slugify(title)}`;
    const workspace = await this.paseo.createWorktreeWorkspace({
      repoPath: project.repoPath,
      title: `${identifier} ${title}`,
      branchName,
      baseBranch: project.mainBranch,
      worktreeSlug: `${identifier.toLowerCase()}-${slugify(title)}`,
      firstPrompt: title,
    });
    return { ...workspace, branchName };
  }

  private async claimWriter(taskId: string, agentId: string): Promise<void> {
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      const task = requireTask(draft.tasks[taskId], taskId);
      if (task.activeWriterAgentId && task.activeWriterAgentId !== agentId) {
        throw new Error(`Task ${taskId} is already owned by Agent ${task.activeWriterAgentId}`);
      }
      task.activeWriterAgentId = agentId;
      task.lastError = null;
      task.updatedAt = timestamp;
    });
  }

  private async releaseFailedClaim(taskId: string, agentId: string, error: unknown): Promise<void> {
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      const task = requireTask(draft.tasks[taskId], taskId);
      if (task.activeWriterAgentId === agentId) {
        task.activeWriterAgentId = null;
      }
      task.lastError = safeErrorMessage(error);
      task.updatedAt = timestamp;
    });
  }

  private async recordError(taskId: string, error: unknown): Promise<void> {
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      const task = requireTask(draft.tasks[taskId], taskId);
      task.lastError = safeErrorMessage(error);
      task.updatedAt = timestamp;
    });
  }
}

function createTaskBinding(input: {
  taskId: string;
  workItem: PlaneWorkItemSummary;
  project: ProjectBinding;
  startPolicy: StartPolicy;
  autoMerge: boolean;
  artifactDirectory: string;
  timestamp: string;
}): TaskBinding {
  return {
    id: input.taskId,
    planeProjectId: input.project.planeProjectId,
    planeWorkItemId: input.workItem.id,
    startPolicy: input.startPolicy,
    manualPaused: false,
    planningWorkspaceId: input.project.planningWorkspaceId,
    taskWorkspaceId: null,
    taskWorkspaceCwd: null,
    taskBranch: null,
    agentIds: [],
    activeWriterAgentId: null,
    autoMerge: input.autoMerge,
    artifactDirectory: input.artifactDirectory,
    integrationJobId: null,
    lastError: null,
    createdAt: input.timestamp,
    updatedAt: input.timestamp,
  };
}

function validatePredecessor(
  policy: StartPolicy,
  projectId: string,
  tasks: Record<string, TaskBinding>,
): void {
  if (policy.kind !== "afterTaskMerged") {
    return;
  }
  const predecessor = tasks[policy.predecessorTaskId];
  if (!predecessor) {
    throw new Error(`Predecessor Task ${policy.predecessorTaskId} does not exist`);
  }
  if (predecessor.planeProjectId !== projectId) {
    throw new Error("Predecessor Task must belong to the same Plane Project");
  }
}

function findReusableAgent(
  task: TaskBinding,
  sessions: Record<string, { taskId: string; workspaceId: string }>,
  workspaceId: string,
): string | undefined {
  return task.agentIds.find((candidate) => {
    const session = sessions[candidate];
    return session?.taskId === task.id && session.workspaceId === workspaceId;
  });
}

function requirePlanningWorkspace(project: ProjectBinding): string {
  if (!project.planningWorkspaceId) {
    throw new Error(`Project ${project.id} has no planning Workspace`);
  }
  return project.planningWorkspaceId;
}

function requireProject(project: ProjectBinding | undefined, projectId: string): ProjectBinding {
  if (!project) {
    throw new Error(`Plane Project ${projectId} is not bound to a local project`);
  }
  return project;
}

function requireTask(task: TaskBinding | undefined, taskId: string): TaskBinding {
  if (!task) {
    throw new Error(`Task ${taskId} does not exist`);
  }
  return task;
}

function displayWorkItem(projectIdentifier: string, workItem: PlaneWorkItemSummary): string {
  return `${projectIdentifier}-${workItem.sequenceId}`;
}

function requireProjectIdentifier(identifier: string | undefined, projectId: string): string {
  if (!identifier) {
    throw new Error(`Plane Project ${projectId} is missing from the synchronized cache`);
  }
  return identifier;
}

function slugify(value: string): string {
  const slug = value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "task";
}

function requireValue(value: string, field: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`${field} must not be empty`);
  }
  return trimmed;
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!,
  );
}

function safeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, 1_000);
}
