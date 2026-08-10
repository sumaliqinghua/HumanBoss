import type { HumanBossSnapshot, StartPolicy } from "./model";

const DEFAULT_URL = process.env.EXPO_PUBLIC_HUMANBOSS_URL ?? "http://127.0.0.1:6771";

export interface HumanBossApi {
  getSnapshot(): Promise<HumanBossSnapshot>;
  createProject(input: {
    id: string;
    name: string;
    repoPath: string;
    mainBranch: string;
    paseoServerId: string;
  }): Promise<unknown>;
  createTask(input: {
    projectId: string;
    title: string;
    description?: string;
    startPolicy?: StartPolicy;
    autoMerge?: boolean;
  }): Promise<unknown>;
  startTask(taskId: string): Promise<unknown>;
  subscribe(onRevision: (revision: number) => void): () => void;
}

export class HttpHumanBossApi implements HumanBossApi {
  constructor(private readonly baseUrl = DEFAULT_URL) {}
  getSnapshot(): Promise<HumanBossSnapshot> {
    return this.request("/api/v1/snapshot");
  }
  createProject(input: {
    id: string;
    name: string;
    repoPath: string;
    mainBranch: string;
    paseoServerId: string;
  }) {
    return this.request("/api/v1/projects", "POST", input);
  }
  createTask(input: {
    projectId: string;
    title: string;
    description?: string;
    startPolicy?: StartPolicy;
    autoMerge?: boolean;
  }) {
    return this.request("/api/v1/tasks", "POST", input);
  }
  startTask(taskId: string) {
    return this.request(`/api/v1/tasks/${encodeURIComponent(taskId)}/start`, "POST");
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
    if (!response.ok) {
      let message = `HumanBoss request failed (${response.status})`;
      try {
        const payload = (await response.json()) as { error?: { message?: string } };
        message = payload.error?.message || message;
      } catch {
        // Keep the status-based fallback when the response is not JSON.
      }
      throw new Error(message);
    }
    return response.json() as Promise<T>;
  }
}
