import { readFile } from "node:fs/promises";
import type { PaseoAgentSnapshot, PaseoGateway, PaseoWorkspaceSnapshot } from "../paseo/gateway.js";
import { parsePlanDocument } from "../artifacts/plan-parser.js";
import type {
  HumanBossState,
  PlanDocument,
  PlanItem,
  ProjectRecord,
  TaskPhase,
  TaskRecord,
} from "../domain.js";
import { HumanBossStore } from "../store.js";

export class SnapshotService {
  constructor(
    private readonly store: HumanBossStore,
    private readonly paseo: PaseoGateway,
  ) {}

  async build(): Promise<HumanBossSnapshot> {
    const state = await this.store.read();
    const workspaces = await this.paseo.listWorkspaces();
    const workspaceById = new Map(workspaces.map((workspace) => [workspace.id, workspace]));
    const tasks = await Promise.all(
      Object.values(state.tasks).map((task) => this.taskSnapshot(task, state, workspaceById)),
    );
    return {
      revision: state.revision,
      projects: Object.values(state.projects),
      tasks,
    };
  }

  private async taskSnapshot(
    task: TaskRecord,
    state: HumanBossState,
    workspaceById: Map<string, PaseoWorkspaceSnapshot>,
  ) {
    let plan: ReturnType<typeof parsePlanDocument> | null = null;
    let planError: string | null = null;
    try {
      plan = parsePlanDocument(await readFile(task.planPath, "utf8"));
    } catch (error) {
      planError = error instanceof Error ? error.message : "Unable to parse plan.json";
    }
    const workspaces = task.workspaceIds
      .map((id) => workspaceById.get(id))
      .filter((item): item is PaseoWorkspaceSnapshot => Boolean(item));
    const sessions = (
      await Promise.all(workspaces.map((workspace) => this.paseo.listAgents(workspace.id)))
    ).flat();
    const workspacesWithAgents = workspaces.map((workspace) => {
      const snapshot = {
        id: workspace.id,
        title: workspace.title,
        cwd: workspace.cwd,
        agents: sessions.filter((session) => session.workspaceId === workspace.id),
      };
      if (workspace.projectId) Object.assign(snapshot, { projectId: workspace.projectId });
      return snapshot;
    });
    const phase = projectPhase(task, state, plan, sessions, planError);
    const snapshot: TaskSnapshot = {
      id: task.id,
      title: task.title,
      description: task.description,
      projectId: task.projectId,
      phase,
      startPolicy: task.startPolicy,
      workspaceIds: task.workspaceIds,
      workspaces: workspacesWithAgents,
      sessions,
      plan: plan?.document ?? null,
      progress: plan?.progress ?? { completed: 0, total: 0 },
      nextItem: plan?.nextItem ?? null,
      waitingBoss: plan?.waitingBoss ?? null,
      planError,
      autoMerge: task.autoMerge,
      priority: task.priority,
      labels: task.labels,
      plannedStart: task.plannedStart,
      plannedEnd: task.plannedEnd,
      lastError: task.lastError,
      updatedAt: task.updatedAt,
    };
    return snapshot;
  }
}

export interface TaskSnapshot {
  id: string;
  title: string;
  description: string | null;
  projectId: string;
  phase: TaskPhase;
  startPolicy: TaskRecord["startPolicy"];
  workspaceIds: string[];
  workspaces: PaseoWorkspaceSnapshot[];
  sessions: PaseoAgentSnapshot[];
  plan: PlanDocument | null;
  progress: { completed: number; total: number };
  nextItem: PlanItem | null;
  waitingBoss: PlanItem | null;
  planError: string | null;
  autoMerge: boolean;
  priority: TaskRecord["priority"];
  labels: string[];
  plannedStart: string | null;
  plannedEnd: string | null;
  lastError: string | null;
  updatedAt: string;
}

export interface HumanBossSnapshot {
  revision: number;
  projects: ProjectRecord[];
  tasks: TaskSnapshot[];
}

function projectPhase(
  task: TaskRecord,
  state: HumanBossState,
  plan: ReturnType<typeof parsePlanDocument> | null,
  sessions: PaseoAgentSnapshot[],
  planError: string | null,
): TaskPhase {
  if (task.lastError || planError) return "needs_attention";
  if (
    task.startPolicy.kind === "afterTaskMerged" &&
    !isMerged(state.tasks[task.startPolicy.predecessorTaskId], state)
  )
    return "waiting_dependency";
  if (!plan) return "planning";
  if (plan.waitingBoss) return "reviewable";
  const items = plan.document.milestones.flatMap((milestone) => milestone.items);
  if (
    items.length > 0 &&
    items.every((item) => item.status === "done") &&
    sessions.every((session) => session.status !== "running")
  )
    return "completed";
  return sessions.some((session) => session.status === "running")
    ? "executing"
    : "paused_or_waiting";
}

function isMerged(task: TaskRecord | undefined, state: HumanBossState): boolean {
  if (!task?.integrationJobId) return false;
  const job = state.integrationJobs[task.integrationJobId];
  return job?.status === "merged" && Boolean(job.mergeCommit);
}
