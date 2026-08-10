export interface PaseoAgentSnapshot {
  id: string;
  workspaceId?: string;
  title?: string;
  status: string;
  requiresAttention: boolean;
}

export interface PaseoWorkspaceSnapshot {
  id: string;
  title: string;
  cwd: string;
  archived?: boolean;
  projectId?: string;
  agents: PaseoAgentSnapshot[];
}

export interface PaseoProjectSnapshot {
  id: string;
  name: string;
  repoPath: string;
}

export type PaseoRuntimeEvent =
  | {
      type: "agent_update";
      agentId: string;
      agent: PaseoAgentSnapshot | null;
    }
  | {
      type: "workspace_update";
      workspaceId: string;
    }
  | {
      type: "project_update";
    }
  | {
      type: "runtime_event";
    };

export interface PaseoGateway {
  connect(): Promise<void>;
  close(): Promise<void>;
  ensureProjectWorkspace(input: { repoPath: string; title: string }): Promise<string>;
  createWorktreeWorkspace(input: {
    repoPath: string;
    paseoProjectId?: string;
    title: string;
    branchName: string;
    baseBranch: string;
    worktreeSlug: string;
    firstPrompt?: string;
  }): Promise<{ workspaceId: string; cwd: string }>;
  createAgent(input: {
    provider: string;
    workspaceId: string;
    cwd: string;
    title: string;
    purpose: string;
    initialPrompt: string;
    modeId?: string;
    labels: Record<string, string>;
  }): Promise<string>;
  send(agentId: string, prompt: string): Promise<void>;
  cancelAndWait(agentId: string): Promise<void>;
  getAgent(agentId: string): Promise<PaseoAgentSnapshot>;
  listProjects(): Promise<PaseoProjectSnapshot[]>;
  listWorkspaces(projectId?: string): Promise<PaseoWorkspaceSnapshot[]>;
  listAgents(workspaceId: string): Promise<PaseoAgentSnapshot[]>;
  subscribe(listener: (event: PaseoRuntimeEvent) => void): () => void;
}
