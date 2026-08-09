import type { HumanBossSnapshot, StartPolicy } from "./model";

const DEFAULT_URL = process.env.EXPO_PUBLIC_HUMANBOSS_URL ?? "http://127.0.0.1:6771";

export interface HumanBossApi {
  getSnapshot(): Promise<HumanBossSnapshot>;
  bindProject(
    projectId: string,
    input: { paseoServerId: string; repoPath: string; mainBranch: string },
  ): Promise<unknown>;
  createGoal(input: {
    projectId: string;
    title: string;
    description?: string;
    startPolicy: StartPolicy;
    autoMerge?: boolean;
  }): Promise<unknown>;
  updatePolicy(
    taskId: string,
    input: { startPolicy?: StartPolicy; autoMerge?: boolean },
  ): Promise<unknown>;
  startTask(taskId: string, agentId?: string): Promise<unknown>;
  pauseTask(taskId: string): Promise<unknown>;
  resumeTask(taskId: string, agentId?: string): Promise<unknown>;
  createInquiry(taskId: string, prompt: string): Promise<{ agentId: string }>;
  takeOver(input: {
    taskId: string;
    fromAgentId: string;
    toAgentId: string;
    prompt: string;
  }): Promise<unknown>;
  integrateTask(taskId: string): Promise<unknown>;
  subscribe(onRevision: (revision: number) => void): () => void;
}

export class HttpHumanBossApi implements HumanBossApi {
  constructor(private readonly baseUrl = DEFAULT_URL) {}

  getSnapshot(): Promise<HumanBossSnapshot> {
    return this.request("/api/v1/snapshot");
  }
  bindProject(
    projectId: string,
    input: { paseoServerId: string; repoPath: string; mainBranch: string },
  ) {
    return this.request(`/api/v1/projects/${encodeURIComponent(projectId)}/bind`, "POST", input);
  }
  createGoal(input: {
    projectId: string;
    title: string;
    description?: string;
    startPolicy: StartPolicy;
    autoMerge?: boolean;
  }) {
    return this.request("/api/v1/goals", "POST", input);
  }
  updatePolicy(taskId: string, input: { startPolicy?: StartPolicy; autoMerge?: boolean }) {
    return this.request(`/api/v1/tasks/${encodeURIComponent(taskId)}/policy`, "PATCH", input);
  }
  startTask(taskId: string, agentId?: string) {
    return this.request(`/api/v1/tasks/${encodeURIComponent(taskId)}/start`, "POST", { agentId });
  }
  pauseTask(taskId: string) {
    return this.request(`/api/v1/tasks/${encodeURIComponent(taskId)}/pause`, "POST", {});
  }
  resumeTask(taskId: string, agentId?: string) {
    return this.request(`/api/v1/tasks/${encodeURIComponent(taskId)}/resume`, "POST", { agentId });
  }
  createInquiry(taskId: string, prompt: string): Promise<{ agentId: string }> {
    return this.request(`/api/v1/tasks/${encodeURIComponent(taskId)}/inquiries`, "POST", {
      prompt,
    });
  }
  takeOver(input: { taskId: string; fromAgentId: string; toAgentId: string; prompt: string }) {
    const { taskId, ...body } = input;
    return this.request(`/api/v1/tasks/${encodeURIComponent(taskId)}/takeover`, "POST", body);
  }
  integrateTask(taskId: string) {
    return this.request(`/api/v1/tasks/${encodeURIComponent(taskId)}/integrate`, "POST", {});
  }
  subscribe(onRevision: (revision: number) => void): () => void {
    if (typeof EventSource === "undefined") return () => undefined;
    const source = new EventSource(`${this.baseUrl}/api/v1/events`);
    const listener = (event: MessageEvent) => {
      const payload = JSON.parse(event.data) as { revision?: number };
      if (typeof payload.revision === "number") onRevision(payload.revision);
    };
    source.addEventListener("snapshot", listener);
    source.addEventListener("task_changed", listener);
    return () => source.close();
  }

  private async request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error("HumanBoss request failed");
    return response.json() as Promise<T>;
  }
}
