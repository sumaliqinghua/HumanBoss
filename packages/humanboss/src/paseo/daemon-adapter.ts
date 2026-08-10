import { DaemonClient, type DaemonClientConfig, type DaemonEvent } from "@getpaseo/client";
import type {
  PaseoAgentSnapshot,
  PaseoGateway,
  PaseoRuntimeEvent,
  PaseoWorkspaceSnapshot,
  PaseoProjectSnapshot,
} from "./gateway.js";

interface DriverWorkspaceSnapshot {
  id: string;
  projectId?: string;
  name?: string;
  title?: string | null;
  projectRootPath: string;
  cwd: string;
}

interface WorkspaceResponse {
  workspace: DriverWorkspaceSnapshot | null;
  error: string | null;
}

interface CreateWorkspaceInput {
  title: string;
  firstAgentContext?: { prompt: string; attachments: [] };
  source: {
    kind: "worktree";
    cwd: string;
    projectId?: string;
    action: "branch-off";
    refName: string;
    baseBranch: string;
    branchName: string;
    worktreeSlug: string;
  };
}

interface CreateAgentInput {
  provider: string;
  cwd: string;
  workspaceId: string;
  title: string;
  modeId?: string;
  initialPrompt: string;
  labels: Record<string, string>;
}

export interface PaseoDaemonDriver {
  connect(): Promise<void>;
  close(): Promise<void>;
  openProject(repoPath: string): Promise<WorkspaceResponse>;
  createWorkspace(input: CreateWorkspaceInput): Promise<WorkspaceResponse>;
  createAgent(input: CreateAgentInput): Promise<PaseoAgentSnapshot>;
  sendAgentMessage(agentId: string, prompt: string): Promise<void>;
  cancelAgent(agentId: string): Promise<void>;
  fetchAgent(agentId: string): Promise<PaseoAgentSnapshot | null>;
  fetchWorkspaces(): Promise<DriverWorkspaceSnapshot[]>;
  fetchAgents(): Promise<PaseoAgentSnapshot[]>;
  fetchProjects(): Promise<PaseoProjectSnapshot[]>;
  subscribeAgentUpdates(listener: (agent: PaseoAgentSnapshot) => void): () => void;
  subscribe(listener: (event: PaseoRuntimeEvent) => void): () => void;
}

export interface PaseoDaemonAdapterOptions {
  connectTimeoutMs?: number;
  cancellationPollIntervalMs?: number;
  cancellationTimeoutMs?: number;
}

export class PaseoDaemonAdapter implements PaseoGateway {
  private readonly connectTimeoutMs: number;
  private readonly cancellationPollIntervalMs: number;
  private readonly cancellationTimeoutMs: number;

  constructor(
    private readonly driver: PaseoDaemonDriver,
    options: PaseoDaemonAdapterOptions = {},
  ) {
    this.connectTimeoutMs = options.connectTimeoutMs ?? 10_000;
    this.cancellationPollIntervalMs = options.cancellationPollIntervalMs ?? 250;
    this.cancellationTimeoutMs = options.cancellationTimeoutMs ?? 30_000;
  }

  async connect(): Promise<void> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    try {
      await Promise.race([
        this.driver.connect(),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => {
            timedOut = true;
            reject(
              new Error(
                `Paseo daemon did not respond within ${this.connectTimeoutMs}ms. ` +
                  "Check that Paseo is running and HUMANBOSS_PASEO_URL points to its WebSocket address.",
              ),
            );
          }, this.connectTimeoutMs);
        }),
      ]);
    } catch (error) {
      if (timedOut) {
        await this.driver.close().catch(() => undefined);
      }
      throw error;
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  close(): Promise<void> {
    return this.driver.close();
  }

  async ensureProjectWorkspace(input: { repoPath: string; title: string }): Promise<string> {
    const response = await this.driver.openProject(input.repoPath);
    if (response.error) {
      throw new Error(`Paseo could not open project: ${response.error}`);
    }
    if (!response.workspace) {
      throw new Error("Paseo did not return a project Workspace");
    }
    return response.workspace.id;
  }

  async createWorktreeWorkspace(input: {
    repoPath: string;
    paseoProjectId?: string;
    title: string;
    branchName: string;
    baseBranch: string;
    worktreeSlug: string;
    firstPrompt?: string;
  }): Promise<{ workspaceId: string; cwd: string }> {
    const response = await this.driver.createWorkspace({
      title: input.title,
      ...(input.firstPrompt
        ? { firstAgentContext: { prompt: input.firstPrompt, attachments: [] } }
        : {}),
      source: {
        kind: "worktree",
        cwd: input.repoPath,
        ...(input.paseoProjectId ? { projectId: input.paseoProjectId } : {}),
        action: "branch-off",
        refName: input.baseBranch,
        baseBranch: input.baseBranch,
        branchName: input.branchName,
        worktreeSlug: input.worktreeSlug,
      },
    });
    if (response.error) {
      throw new Error(`Paseo could not create Worktree Workspace: ${response.error}`);
    }
    if (!response.workspace) {
      throw new Error("Paseo did not return the created Worktree Workspace");
    }
    return { workspaceId: response.workspace.id, cwd: response.workspace.cwd };
  }

  async createAgent(input: {
    provider: string;
    workspaceId: string;
    cwd: string;
    title: string;
    purpose: string;
    initialPrompt: string;
    modeId?: string;
    labels: Record<string, string>;
  }): Promise<string> {
    const agent = await this.driver.createAgent({
      provider: input.provider,
      cwd: input.cwd,
      workspaceId: input.workspaceId,
      title: input.title,
      ...(input.modeId ? { modeId: input.modeId } : {}),
      initialPrompt: input.initialPrompt,
      labels: {
        ...input.labels,
        "humanboss.purpose": input.purpose,
      },
    });
    return agent.id;
  }

  send(agentId: string, prompt: string): Promise<void> {
    return this.driver.sendAgentMessage(agentId, prompt);
  }

  async cancelAndWait(agentId: string): Promise<void> {
    await this.driver.cancelAgent(agentId);

    let stoppedByEvent = false;
    const unsubscribe = this.driver.subscribeAgentUpdates((agent) => {
      if (agent.id === agentId && agent.status !== "running") {
        stoppedByEvent = true;
      }
    });
    const deadline = Date.now() + this.cancellationTimeoutMs;

    try {
      while (Date.now() <= deadline) {
        if (stoppedByEvent) {
          return;
        }
        const agent = await this.driver.fetchAgent(agentId);
        if (agent && agent.status !== "running") {
          return;
        }
        if (Date.now() >= deadline) {
          break;
        }
        await delay(this.cancellationPollIntervalMs);
      }
    } finally {
      unsubscribe();
    }

    throw new Error(`Timed out waiting for Paseo to stop agent ${agentId}`);
  }

  async getAgent(agentId: string): Promise<PaseoAgentSnapshot> {
    const agent = await this.driver.fetchAgent(agentId);
    if (!agent) {
      throw new Error(`Paseo Agent ${agentId} was not found`);
    }
    return agent;
  }

  async listWorkspaces(projectId?: string): Promise<PaseoWorkspaceSnapshot[]> {
    const workspaces = await this.driver.fetchWorkspaces();
    return workspaces
      .filter((workspace) => !projectId || workspace.projectId === projectId)
      .map((workspace) => {
        const snapshot: PaseoWorkspaceSnapshot = {
          id: workspace.id,
          title: workspace.title ?? workspace.name ?? workspace.id,
          cwd: workspace.cwd,
          agents: [],
        };
        if (workspace.projectId) snapshot.projectId = workspace.projectId;
        return snapshot;
      });
  }

  async listProjects(): Promise<PaseoProjectSnapshot[]> {
    return this.driver.fetchProjects();
  }

  async listAgents(workspaceId: string): Promise<PaseoAgentSnapshot[]> {
    const agents = await this.driver.fetchAgents();
    return agents.filter((agent) => agent.workspaceId === workspaceId);
  }

  subscribe(listener: (event: PaseoRuntimeEvent) => void): () => void {
    return this.driver.subscribe(listener);
  }
}

export class PaseoDaemonClientDriver implements PaseoDaemonDriver {
  private readonly client: DaemonClient;

  constructor(config: DaemonClientConfig) {
    this.client = new DaemonClient(config);
  }

  connect(): Promise<void> {
    return this.client.connect();
  }

  close(): Promise<void> {
    return this.client.close();
  }

  async openProject(repoPath: string): Promise<WorkspaceResponse> {
    const result = await this.client.openProject(repoPath);
    return {
      workspace: result.workspace ? mapWorkspace(result.workspace) : null,
      error: result.error,
    };
  }

  async createWorkspace(input: CreateWorkspaceInput): Promise<WorkspaceResponse> {
    const result = await this.client.createWorkspace(input);
    return {
      workspace: result.workspace ? mapWorkspace(result.workspace) : null,
      error: result.error,
    };
  }

  async createAgent(input: CreateAgentInput): Promise<PaseoAgentSnapshot> {
    return mapAgent(await this.client.createAgent(input));
  }

  sendAgentMessage(agentId: string, prompt: string): Promise<void> {
    return this.client.sendAgentMessage(agentId, prompt);
  }

  cancelAgent(agentId: string): Promise<void> {
    return this.client.cancelAgent(agentId);
  }

  async fetchAgent(agentId: string): Promise<PaseoAgentSnapshot | null> {
    const result = await this.client.fetchAgent({ agentId });
    return result ? mapAgent(result.agent) : null;
  }

  async fetchWorkspaces(): Promise<DriverWorkspaceSnapshot[]> {
    const result = await this.client.fetchWorkspaces();
    return result.entries.map(mapWorkspace);
  }

  async fetchAgents(): Promise<PaseoAgentSnapshot[]> {
    const result = await this.client.fetchAgents();
    return result.entries.map((entry) => mapAgent(entry.agent));
  }

  async fetchProjects(): Promise<PaseoProjectSnapshot[]> {
    const result = await this.client.listProjects();
    return result.projects.map((project) => ({
      id: project.projectId,
      name: project.projectDisplayName,
      repoPath: project.projectRootPath,
    }));
  }

  subscribeAgentUpdates(listener: (agent: PaseoAgentSnapshot) => void): () => void {
    return this.client.on("agent_update", (message) => {
      if (message.payload.kind === "upsert") {
        listener(mapAgent(message.payload.agent));
      }
    });
  }

  subscribe(listener: (event: PaseoRuntimeEvent) => void): () => void {
    return this.client.subscribe((event) => listener(mapRuntimeEvent(event)));
  }
}

function mapWorkspace(workspace: {
  id: string;
  projectId: string;
  name: string;
  title?: string | null;
  workspaceDirectory?: string;
  projectRootPath: string;
}): DriverWorkspaceSnapshot {
  return {
    id: workspace.id,
    projectId: workspace.projectId,
    name: workspace.name,
    title: workspace.title,
    projectRootPath: workspace.projectRootPath,
    cwd: workspace.workspaceDirectory ?? workspace.projectRootPath,
  };
}

function mapAgent(agent: {
  id: string;
  workspaceId?: string;
  title?: string | null;
  status: string;
  requiresAttention?: boolean;
}): PaseoAgentSnapshot {
  return {
    id: agent.id,
    ...(agent.workspaceId ? { workspaceId: agent.workspaceId } : {}),
    ...(agent.title ? { title: agent.title } : {}),
    status: agent.status,
    requiresAttention: agent.requiresAttention ?? false,
  };
}

export function mapRuntimeEvent(event: DaemonEvent): PaseoRuntimeEvent {
  if (event.type === "agent_update") {
    return {
      type: "agent_update",
      agentId: event.agentId,
      agent: event.payload.kind === "upsert" ? mapAgent(event.payload.agent) : null,
    };
  }
  if (event.type === "workspace_update") {
    return {
      type: "workspace_update",
      workspaceId: event.workspaceId,
    };
  }
  if (event.type === "project.update") {
    return { type: "project_update" };
  }
  return { type: "runtime_event" };
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, milliseconds)));
}
