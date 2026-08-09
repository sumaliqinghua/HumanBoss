export type TaskPhase =
  | "planning"
  | "executing"
  | "paused_or_waiting"
  | "reviewable"
  | "completed"
  | "needs_attention"
  | "waiting_dependency";

export type StartPolicy =
  | { kind: "immediate" }
  | { kind: "manual" }
  | { kind: "afterTaskMerged"; predecessorTaskId: string };

export interface PlanItem {
  id: string;
  title: string;
  kind: "execution" | "boss_acceptance" | "decision";
  status: "todo" | "in_progress" | "done" | "blocked" | "waiting_boss" | "rejected";
  dependsOn: string[];
  description?: string;
  commands?: string[];
  urls?: string[];
  checks?: string[];
  knownLimitations?: string[];
}

export interface PlanMilestone {
  id: string;
  title: string;
  items: PlanItem[];
}

export interface PlanDocument {
  version: 1;
  revision: number;
  title: string;
  milestones: PlanMilestone[];
}

export interface PaseoWorkspace {
  id: string;
  title: string;
  cwd: string;
  projectId?: string;
  agents: PaseoAgent[];
}

export interface PaseoAgent {
  id: string;
  title?: string;
  workspaceId?: string;
  status: string;
  requiresAttention: boolean;
}

export interface HumanBossProject {
  id: string;
  name: string;
  repoPath: string;
  mainBranch: string;
  paseoServerId: string;
}

export interface HumanBossTask {
  id: string;
  title: string;
  description: string | null;
  projectId: string;
  phase: TaskPhase;
  startPolicy: StartPolicy;
  workspaceIds: string[];
  workspaces: PaseoWorkspace[];
  sessions: PaseoAgent[];
  plan: PlanDocument | null;
  progress: { completed: number; total: number };
  nextItem: PlanItem | null;
  waitingBoss: PlanItem | null;
  planError: string | null;
  autoMerge: boolean;
  priority: "none" | "low" | "medium" | "high" | "urgent";
  labels: string[];
  plannedStart: string | null;
  plannedEnd: string | null;
  lastError: string | null;
  updatedAt: string;
}

export interface HumanBossSnapshot {
  revision: number;
  projects: HumanBossProject[];
  tasks: HumanBossTask[];
}
