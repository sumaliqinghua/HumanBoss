import type { SessionPurpose } from "../domain.js";

export interface PaseoAgentSnapshot {
  id: string;
  status: string;
  requiresAttention: boolean;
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
    provider: "codex";
    workspaceId: string;
    cwd: string;
    title: string;
    purpose: SessionPurpose;
    initialPrompt: string;
    modeId?: string;
    labels: Record<string, string>;
  }): Promise<string>;
  send(agentId: string, prompt: string): Promise<void>;
  cancelAndWait(agentId: string): Promise<void>;
  getAgent(agentId: string): Promise<PaseoAgentSnapshot>;
  subscribe(listener: (event: PaseoRuntimeEvent) => void): () => void;
}
