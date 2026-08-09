export type TaskPhase =
  | "discussing"
  | "planned"
  | "waiting_dependency"
  | "paused"
  | "executing"
  | "needs_boss"
  | "reviewable"
  | "integrating"
  | "merged"
  | "failed";

export type StartPolicy =
  | { kind: "immediate" }
  | { kind: "manual" }
  | { kind: "afterTaskMerged"; predecessorTaskId: string };

export interface PlanChecklistItem {
  text: string;
  checked: boolean;
  children: PlanChecklistItem[];
}

export interface PlanChecklist {
  items: PlanChecklistItem[];
  completed: number;
  total: number;
}

export interface TextArtifact {
  path: string;
  content: string;
  updatedAt: string;
}

export interface ArtifactSnapshot {
  prd: TextArtifact | null;
  plan: TextArtifact | null;
  assumptions: TextArtifact | null;
  review: TextArtifact | null;
  checklist: PlanChecklist;
}

export interface HumanBossProject {
  id: string;
  name: string;
  identifier: string;
  bound: boolean;
  binding: Record<string, unknown> | null;
}

export interface HumanBossTask {
  id: string;
  planeProjectId: string;
  planeWorkItemId: string;
  title: string;
  phase: TaskPhase;
  startPolicy: StartPolicy;
  manualPaused: boolean;
  workspaceId: string | null;
  activeWriterAgentId: string | null;
  agentIds: string[];
  branch: string | null;
  head: string | null;
  checklist: PlanChecklist;
  artifacts: ArtifactSnapshot;
  autoMerge: boolean;
  needsBoss: boolean;
  updatedAt: string;
}

export interface HumanBossSnapshot {
  revision: number;
  projects: HumanBossProject[];
  tasks: HumanBossTask[];
}
